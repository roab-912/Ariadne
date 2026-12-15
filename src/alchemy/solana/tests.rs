use super::*;
use crate::{
    alchemy::tests::mock,
    demo::{sol_key, sol_signature},
};
use serde_json::json;

fn query(kind: Kind) -> Query {
    let mut q = crate::alchemy::tests::query(kind);
    q.chain = SOLANA;
    q.value = match kind {
        Kind::Wallet => sol_key(1),
        Kind::Transaction => sol_signature(3),
        Kind::Token => SOL_USDC.into(),
    };
    q
}

pub(in crate::alchemy) fn rpc_reply(req: &Value) -> Value {
    let params = &req["params"];
    match req["method"].as_str().unwrap() {
        "getTokenAccountsByOwner" if params[1]["programId"] == TOKEN => {
            json!({"value":[{"pubkey":sol_key(7)}]})
        }
        "getTokenAccountsByOwner" => json!({"value":[]}),
        "getSignaturesForAddress" if params[1]["before"].is_string() => json!([]),
        "getSignaturesForAddress" if params[0] == sol_key(7) => json!(
            (1..=4)
                .map(|id| json!({"signature":sol_signature(id),"err":null}))
                .collect::<Vec<_>>()
        ),
        "getSignaturesForAddress" => json!([{"signature":sol_signature(3),"err":null}]),
        "getMultipleAccounts" => {
            json!({"value":[{"owner":SYSTEM,"space":0,"executable":false},{"executable":true}]})
        }
        "getTransaction" => {
            assert_eq!(params[1]["encoding"], "jsonParsed");
            assert_eq!(params[1]["maxSupportedTransactionVersion"], 0);
            let balances = json!([
              {"accountIndex":2,"mint":SOL_USDC,"owner":sol_key(2),"uiTokenAmount":{"decimals":6}},
              {"accountIndex":3,"mint":SOL_USDC,"owner":sol_key(1),"uiTokenAmount":{"decimals":6}}
            ]);
            json!({"blockTime":1700000000,"slot":456,"meta":{"fee":5000,"err":null,"preTokenBalances":balances,
            "innerInstructions":[{"index":0,"instructions":[
                {"programId":TOKEN,"parsed":{"type":"transfer","info":{"amount":"9007199254740993","source":sol_key(6),"destination":sol_key(7)}}},
                {"programId":TOKEN_2022,"parsed":{"type":"transferChecked","info":{"mint":SOL_USDC,"tokenAmount":{"amount":"2000","decimals":6},"source":sol_key(6),"destination":sol_key(7)}}}
            ]}]},
            "transaction":{"signatures":[params[0]],"message":{"accountKeys":[{"pubkey":sol_key(2)},{"pubkey":sol_key(1)},{"pubkey":sol_key(6)},{"pubkey":sol_key(7)}],
                "instructions":[{"programId":SYSTEM,"parsed":{"type":"transfer","info":{"source":sol_key(1),"destination":sol_key(2),"lamports":2345}}}]
            }}})
        }
        _ => Value::Null,
    }
}

#[tokio::test]
async fn solana_rpc_preserves_raw_amounts_and_pages_by_token_account() {
    crate::setup_tls();
    let client = reqwest::Client::builder().no_proxy().build().unwrap();
    let rpc = mock(&client).await;
    let net = network(SOLANA).unwrap();
    let mut q = query(Kind::Wallet);
    let mut page = load(&rpc, net, &q).await.unwrap();
    assert_eq!(page.items.len(), 4);
    let tx = &page.items[0];
    assert_eq!(tx.fee.as_deref(), Some("5000"));
    assert_eq!(tx.moves.len(), 3);
    assert_eq!(tx.moves[0].decimals, Some(9));
    assert_eq!(tx.moves[1].raw, "9007199254740993");
    assert_eq!(tx.moves[1].to, sol_key(1));
    assert_eq!(tx.moves[2].from, sol_key(2));
    assert_eq!(tx.moves[2].symbol, "USDC");
    assert_eq!(page.next[&sol_key(7)], sol_signature(4));
    classify(&rpc, &[sol_key(1), sol_key(2)], &mut page).await;
    assert_eq!(page.entities[&sol_key(1)], Entity::Wallet);
    assert_eq!(page.entities[&sol_key(2)], Entity::Program);
    q.pages = Some(page.next);
    assert!(q.validate().is_ok());
    assert!(load(&rpc, net, &q).await.unwrap().items.is_empty());
    let token = load(&rpc, net, &query(Kind::Token)).await.unwrap();
    assert_eq!(token.items[0].moves.len(), 2);
    let transaction = load(&rpc, net, &query(Kind::Transaction)).await.unwrap();
    assert_eq!(transaction.items[0].hash, sol_signature(3));
}

#[test]
fn failed_and_mismatched_transactions_never_generate_movements() {
    let q = query(Kind::Transaction);
    let mut row = rpc_reply(&json!({"method":"getTransaction","params":tx_params(&q.value)}));
    let net = network(SOLANA).unwrap();
    let mut page = Page::default();
    assert!(decode(&row, &sol_signature(8), &q, net, &mut page).is_none());
    row["meta"]["err"] = json!({"InstructionError":[1,"failed"]});
    let tx = decode(&row, &q.value, &q, net, &mut page).unwrap();
    assert!(tx.moves.is_empty());
    assert_eq!(tx.status, Status::Failed);
}
