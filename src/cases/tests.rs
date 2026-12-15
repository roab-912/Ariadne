use super::*;
use serde_json::json;
use std::collections::{BTreeMap, HashSet};

#[test]
fn archive_contains_unique_ethereum_events() {
    assert_eq!(CASES.len(), 1);
    let mut hashes = HashSet::new();
    let mut ids = HashSet::new();
    for case in CASES.iter() {
        assert!(is_hex(&case.wallet, 20));
        assert!(case.items.iter().any(|t| t.hash == case.focus));
        assert!(
            case.items
                .windows(2)
                .all(|p| (p[0].block, p[0].index) < (p[1].block, p[1].index))
        );
        for tx in &case.items {
            assert!(is_hex(&tx.hash, 32) && hashes.insert(&tx.hash));
            assert_eq!(tx.status, Status::Success);
            assert_eq!(tx.chain, 1);
            assert!(tx.target.as_ref().is_some_and(|s| is_hex(s, 20)));
            assert!(tx.caller.as_ref().is_some_and(|s| is_hex(s, 20)));
            for m in &tx.moves {
                for address in [&m.from, &m.to] {
                    if address != "0x0000000000000000000000000000000000000000" {
                        assert!(case.code_bytes.contains_key(address));
                    }
                }
                assert!(ids.insert(&m.id));
                assert!(is_hex(&m.from, 20) && is_hex(&m.to, 20));
                assert!(m.token.as_ref().is_none_or(|s| is_hex(s, 20)));
                assert!(m.raw.parse::<u128>().unwrap() > 0);
            }
        }
    }
    assert_eq!(hashes.len(), 20);
}

#[test]
fn ronin_records_two_branches_and_distinct_assets() {
    let case = find("ronin").unwrap();
    let mut q: Query = serde_json::from_value(
        json!({"case_id":"ronin","chain":1,"kind":"wallet","value":case.wallet}),
    )
    .unwrap();
    assert!(q.validate().is_ok());
    let wallet = case.load(&q);
    assert_eq!(wallet.items.len(), 14);
    assert_eq!(wallet.entities[&case.wallet], Entity::Wallet);
    assert_eq!(
        wallet.entities[&wallet.items[0].moves[0].from],
        Entity::Contract
    );
    let mut split = BTreeMap::<&str, u128>::new();
    let mut back = 0u128;
    for m in wallet.items.iter().flat_map(|t| &t.moves) {
        if m.from == case.wallet && m.token.as_deref() == Some(crate::demo::USDC) {
            *split.entry(&m.to).or_default() += m.raw.parse::<u128>().unwrap();
        }
        if m.to == case.wallet && m.token.is_none() && split.contains_key(m.from.as_str()) {
            back += m.raw.parse::<u128>().unwrap();
        }
    }
    assert_eq!(
        split.values().copied().collect::<Vec<_>>(),
        [14500000000000, 11000000000000]
    );
    assert_eq!(back, 8564680189130746195534);
    q.overview = true;
    assert_eq!(case.load(&q).items.len(), 20);
    q.chain = 10;
    assert!(q.validate().is_err());
}
