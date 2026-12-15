use super::*;
use crate::demo::{USDC, WALLET, hash};
use axum::{Json, Router, routing::post};

pub(super) fn query(kind: Kind) -> Query {
    Query {
        kind,
        value: WALLET.into(),
        chain: 1,
        key: "NotARealKey".into(),
        demo: false,
        case_id: None,
        overview: false,
        pages: None,
        trace: None,
    }
}

fn movement(hash: &str, id: &str) -> Value {
    json!({"blockNum":"0x2a","hash":hash,"uniqueId":id,"category":"erc20",
        "from":WALLET,"to":WALLET,"rawContract":{"address":USDC,"value":"0x20000000000001","decimal":"0x6"},
        "value":0.0,"asset":"USDC","metadata":{"blockTimestamp":"2021-08-10T09:51:02.000Z"}})
}

fn receipt(tx: &str) -> Value {
    let owner = format!("0x{:0>64}", &WALLET[2..]);
    json!({"transactionHash":tx,"blockHash":hash(99),"blockNumber":"0x2a","transactionIndex":"0x10",
    "from":WALLET,"to":USDC,"status":"0x1","logs":[{
        "address":USDC,"logIndex":"0x3","data":format!("0x{:064x}",1234567),
        "topics":["0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef",owner,owner]
    }]})
}

fn reply(req: &Value) -> Value {
    let p = &req["params"][0];
    let result = match req["method"].as_str().unwrap() {
        "alchemy_getAssetTransfers" if p["category"] == json!(["internal"]) => {
            assert_eq!(p["fromBlock"], p["toBlock"]);
            let mut rows = vec![
                movement(&hash(1), "internal-1"),
                movement(&hash(2), "internal-2"),
            ];
            for row in &mut rows {
                row["category"] = json!("internal");
            }
            json!({"transfers":rows})
        }
        "alchemy_getAssetTransfers" if p["pageKey"] == "next" => {
            json!({"transfers":[movement(&hash(3),"three")]})
        }
        "alchemy_getAssetTransfers" if p["fromAddress"] == WALLET => {
            json!({"transfers":[movement(&hash(1),"one"),movement(&hash(1),"two")]})
        }
        "alchemy_getAssetTransfers" => {
            json!({"pageKey":"next","transfers":[movement(&hash(1),"one"),movement(&hash(2),"other")]})
        }
        "eth_getTransactionByHash" => {
            json!({"hash":p,"value":"0x1","blockNumber":"0x2a","blockHash":hash(99)})
        }
        "eth_getTransactionReceipt" => receipt(p.as_str().unwrap()),
        "eth_getBlockByNumber" => json!({"timestamp":"0x2b","hash":hash(99)}),
        "alchemy_getTokenMetadata" => json!({"symbol":"USDC","decimals":6}),
        "eth_getCode" if p == WALLET => json!("0x"),
        "eth_getCode" if p == USDC => json!("0x60806040"),
        "eth_getCode" => json!(format!("0xef0100{}", &WALLET[2..])),
        "getTransaction"
        | "getTokenAccountsByOwner"
        | "getSignaturesForAddress"
        | "getMultipleAccounts" => super::solana::tests::rpc_reply(req),
        _ => return json!({"error":{"code":-32602,"message":"ConfidentialURL/NotARealKey"}}),
    };
    json!({"jsonrpc":"2.0","id":req["id"],"result":result})
}

pub(super) async fn mock(client: &Client) -> Rpc<'_> {
    let app = Router::new().route(
        "/",
        post(|Json(req): Json<Value>| async move {
            Json(match req {
                Value::Array(requests) => Value::Array(requests.iter().rev().map(reply).collect()),
                _ => reply(&req),
            })
        }),
    );
    let socket = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", socket.local_addr().unwrap());
    tokio::spawn(async move { axum::serve(socket, app).await.unwrap() });
    Rpc { client, url }
}

#[tokio::test]
async fn merge_paginate_and_align_unordered_receipts() {
    crate::setup_tls();
    let client = Client::builder().no_proxy().build().unwrap();
    let rpc = mock(&client).await;
    let mut q = query(Kind::Wallet);
    let mut page = history(&rpc, NETWORKS[0], &q).await.unwrap();
    assert_eq!(page.items.len(), 2);
    assert!(page.items.iter().all(|t| t.status == Status::Success));
    let first = page.items.iter().find(|t| t.hash == hash(1)).unwrap();
    assert_eq!(first.moves.len(), 2);
    assert_eq!(first.moves[0].raw, "9007199254740993");
    assert_eq!(page.next.len(), 1);
    q.pages = Some(std::mem::take(&mut page.next));
    let more = history(&rpc, NETWORKS[0], &q).await.unwrap();
    assert_eq!(more.items.len(), 1);
    assert_eq!(more.items[0].hash, hash(3));
    assert!(more.next.is_empty());
    assert!(
        !rpc.call("unknown", json!([]))
            .await
            .unwrap_err()
            .contains(&q.key)
    );
}

#[tokio::test]
async fn transaction_decodes_native_and_erc20() {
    crate::setup_tls();
    let client = Client::builder().no_proxy().build().unwrap();
    let rpc = mock(&client).await;
    let page = transaction(&rpc, NETWORKS[0], &hash(1)).await.unwrap();
    let moves = &page.items[0].moves;
    assert_eq!(moves.len(), 3);
    assert_eq!(moves[0].symbol, "ETH");
    assert_eq!(moves[1].id, "internal-1");
    assert_eq!(moves[2].symbol, "USDC");
    assert_eq!(moves[2].raw, "1234567");
    assert_eq!(moves[2].decimals, Some(6));
}

#[test]
fn filters_match_chain_and_asset() {
    let mut q = query(Kind::Token);
    q.value = USDC.into();
    let p = transfer_params(NETWORKS[0], &q, "token");
    assert_eq!(p["contractAddresses"], json!([USDC]));
    assert_eq!(p["category"], json!(["erc20"]));
    assert!(p["toAddress"].is_null());
    let mut q = query(Kind::Wallet);
    for n in NETWORKS.into_iter().filter(|n| n.id != SOLANA) {
        let p = transfer_params(n, &q, "in");
        assert_eq!(p["toAddress"], WALLET);
        assert_eq!(
            p["category"]
                .as_array()
                .unwrap()
                .contains(&json!("internal")),
            n.internal
        );
    }
    q.trace = Some(Trace {
        hash: hash(1),
        block: 42,
        index: None,
        token: Some(USDC.to_string()),
        backward: false,
        limit: "1".into(),
    });
    let p = transfer_params(NETWORKS[0], &q, "out");
    assert_eq!(p["order"], "asc");
    assert_eq!(p["fromBlock"], "0x2a");
    assert_eq!(p["contractAddresses"], json!([USDC]));
}

#[tokio::test]
async fn bnb_history_and_transaction_use_bsc_units() {
    crate::setup_tls();
    let client = Client::builder().no_proxy().build().unwrap();
    let rpc = mock(&client).await;
    let net = network(56).unwrap();
    let page = transaction(&rpc, net, &hash(1)).await.unwrap();
    let tx = &page.items[0];
    assert_eq!(tx.chain, 56);
    assert_eq!(tx.moves[0].symbol, "BNB");
    assert_eq!(tx.moves[0].decimals, Some(18));
    let mut q = query(Kind::Token);
    q.chain = 56;
    q.value = USDC.into();
    let tokens = history(&rpc, net, &q).await.unwrap();
    assert_eq!(tokens.items[0].chain, 56);
    assert_eq!(tokens.items[0].moves[0].token.as_deref(), Some(USDC));
}

#[tokio::test]
async fn classification_uses_code_and_keeps_delegated_accounts() {
    crate::setup_tls();
    let client = Client::builder().no_proxy().build().unwrap();
    let rpc = mock(&client).await;
    let mut page = Page::default();
    let delegated = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    classify_evm(
        &rpc,
        &[WALLET.into(), USDC.into(), delegated.into()],
        &mut page,
    )
    .await;
    assert_eq!(page.entities[USDC], Entity::Contract);
    assert_eq!(page.entities[WALLET], Entity::Wallet);
    assert_eq!(page.entities[delegated], Entity::Wallet);
}
