use super::*;
use crate::domain::{Kind, NETWORKS, SOL_USDC, SOLANA, Trace, is_base58, is_hex};

const NOW: u64 = 1780000000;
fn query() -> Query {
    serde_json::from_value(json!({"chain":56,"value":demo::WALLET,"kind":"wallet","demo":true}))
        .unwrap()
}

#[test]
fn validate_network_addresses_and_keys() {
    let mut q = query();
    assert!(domain::network(10).is_none());
    for net in NETWORKS.into_iter().filter(|n| n.id != SOLANA) {
        q.chain = net.id;
        assert_eq!(q.validate().unwrap().id, net.id);
        assert!(is_hex(net.spoke, 20));
        for tx in demo::load(&q, NOW).items {
            assert!(is_hex(&tx.hash, 32));
            assert_eq!(tx.chain, q.chain);
            for m in tx.moves {
                assert!(is_hex(&m.from, 20) && is_hex(&m.to, 20));
                assert!(m.token.is_none_or(|v| is_hex(&v, 20)));
            }
        }
    }
    q.chain = 999999;
    assert!(q.validate().is_err());
    q.chain = 1;
    q.kind = Kind::Transaction;
    assert!(q.validate().is_err());
    q.value = demo::hash(1);
    q.demo = false;
    assert!(q.validate().is_err());
    q.key = "http://example.org".into();
    assert!(q.validate().is_err());
    q.key = "Key-ok_1234".into();
    assert!(q.validate().is_ok());
    q.value = "0x".to_owned() + &"g".repeat(64);
    assert!(q.validate().is_err());
}

fn trace_query() -> Query {
    let mut q = query();
    let tx = demo::load(&q, NOW)
        .items
        .into_iter()
        .find(|t| t.hash == demo::hash(32))
        .unwrap();
    let m = &tx.moves[0];
    q.trace = Some(Trace {
        hash: tx.hash,
        block: tx.block,
        index: tx.index,
        token: m.token.clone(),
        backward: false,
        limit: m.raw.clone(),
    });
    q
}

#[test]
fn strictly_ordered_same_asset_candidates_in_both_directions() {
    let mut q = trace_query();
    let mut page = demo::load(&q, NOW);
    q.trace.as_mut().unwrap().limit = "20000000000000000000".into();
    page.restrict(&q);
    assert_eq!(page.items.len(), 2);
    for tx in &page.items {
        assert_eq!(tx.moves[0].ceiling.as_deref(), Some("20000000000000000000"));
        assert_eq!(tx.moves[0].raw, "50000000000000000000");
        assert_eq!(tx.moves[0].decimals, Some(18));
    }
    let trace = q.trace.as_mut().unwrap();
    trace.backward = true;
    trace.block = page.items[0].block;
    trace.hash = page.items[0].hash.clone();
    let mut page = demo::load(&q, NOW);
    page.restrict(&q);
    assert_eq!(page.items.len(), 1);
    assert_eq!(page.items[0].hash, demo::hash(32));
}

#[test]
fn same_block_requires_proof_of_order() {
    let q = trace_query();
    let mut page = demo::load(&q, NOW);
    let mut tx = page
        .items
        .iter()
        .find(|t| t.hash == demo::hash(33))
        .unwrap()
        .clone();
    tx.block = q.trace.as_ref().unwrap().block;
    page.items = [None, Some(16), Some(17), Some(18)]
        .map(|index| {
            let mut t = tx.clone();
            t.index = index;
            t
        })
        .to_vec();
    page.restrict(&q);
    assert_eq!(page.items.len(), 1);
    assert_eq!(page.items[0].index, Some(18));
}

#[tokio::test]
async fn split_and_join_conserve_value_even_when_the_anchor_is_capped() {
    setup_tls();
    let client = Client::new();
    for (limit, allocated) in [
        (
            "100000000000000000000",
            vec!["50000000000000000000", "50000000000000000000"],
        ),
        (
            "61000000000000000000",
            vec!["50000000000000000000", "11000000000000000000"],
        ),
    ] {
        let mut q = trace_query();
        q.trace.as_mut().unwrap().limit = limit.into();
        let net = q.validate().unwrap();
        let flow = flow::follow(&client, net, q, NOW).await.unwrap();
        let result = serde_json::to_value(flow).unwrap();
        assert_eq!(result["merges"][0]["paths"], 2);
        assert_eq!(result["merges"][0]["amount"], limit);
        for depth in [1, 2] {
            let amounts: Vec<_> = result["edges"]
                .as_array()
                .unwrap()
                .iter()
                .filter(|e| e["depth"] == depth)
                .map(|e| e["amount"].as_str().unwrap())
                .collect();
            assert_eq!(amounts, allocated);
        }
    }
}

#[tokio::test]
async fn solana_base58_preserves_case_and_supports_same_mint_tracing() {
    let mut q = query();
    q.chain = SOLANA;
    assert!(q.validate().is_err());
    q.value = demo::sol_key(1);
    let net = q.validate().unwrap();
    assert_eq!(q.value, demo::sol_key(1));
    let tx = demo::load(&q, NOW).items.remove(2);
    assert!(is_base58(&tx.hash, 64));
    assert_eq!(tx.moves[0].token.as_deref(), Some(SOL_USDC));
    q.trace = Some(Trace {
        hash: tx.hash,
        block: tx.block,
        index: None,
        backward: false,
        token: Some(SOL_USDC.into()),
        limit: tx.moves[0].raw.clone(),
    });
    assert!(q.validate().is_ok());
    let mut invalid = query();
    invalid.chain = SOLANA;
    invalid.kind = Kind::Transaction;
    invalid.value = demo::sol_signature(3);
    assert!(invalid.validate().is_ok());
    invalid.value = demo::sol_key(2);
    assert!(invalid.validate().is_err());
    invalid.value = "0".repeat(88);
    assert!(invalid.validate().is_err());
    setup_tls();
    let flow = flow::follow(&Client::new(), net, q, NOW).await.unwrap();
    let result = serde_json::to_value(flow).unwrap();
    assert_eq!(result["merges"][0]["amount"], "100000000");
}
