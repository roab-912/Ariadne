use super::*;
use crate::demo::{USDC, WALLET, hash};
use serde_json::json;

fn word(v: u64) -> String {
    format!("0x{v:064x}")
}
fn padded(v: &str) -> String {
    format!("0x{:0>64}", &v[2..])
}
fn log(sig: &str, n: usize, words: usize) -> Value {
    let mut topics = vec![word(1); n];
    topics[0] = topic(sig);
    json!({"address":USDC,"topics":topics,"data":format!("0x{}",format!("{:064x}",1).repeat(words))})
}

#[test]
fn rejects_nfts_and_preserves_every_erc20_digit() {
    let mut event = json!({"address":USDC,
        "topics":["0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef",padded(WALLET),padded(USDC)],
        "data":format!("0x{}","f".repeat(64)), "logIndex":"0x1"});
    let m = token_move(&event).unwrap();
    assert_eq!(
        m.raw,
        "115792089237316195423570985008687907853269984665640564039457584007913129639935"
    );
    assert_eq!(m.from, WALLET);
    event["topics"].as_array_mut().unwrap().push(json!(word(4)));
    assert!(token_move(&event).is_none());
    assert_eq!(symbol(&json!("<img onerror=x>")), "ERC-20");
}

#[test]
fn swap_mint_burn_and_incomplete_logs() {
    use Operation::*;
    let net = NETWORKS[0];
    for (sig, n, w, op) in [
        (
            "Swap(address,uint256,uint256,uint256,uint256,address)",
            3,
            4,
            Swap,
        ),
        (
            "Swap(address,address,int256,int256,uint160,uint128,int24)",
            3,
            5,
            Swap,
        ),
        ("Mint(address,uint256,uint256)", 2, 2, Add),
        ("Burn(address,uint256,uint256,address)", 3, 2, Remove),
        (
            "Mint(address,address,int24,int24,uint128,uint256,uint256)",
            4,
            4,
            Add,
        ),
        (
            "Burn(address,int24,int24,uint128,uint256,uint256)",
            4,
            3,
            Remove,
        ),
    ] {
        assert_eq!(action(net, &log(sig, n, w)).unwrap().kind, op);
        assert!(action(net, &log(sig, n - 1, w)).is_none());
        assert!(action(net, &log(sig, n, w - 1)).is_none());
    }
    let mut poke = log("Burn(address,int24,int24,uint128,uint256,uint256)", 4, 3);
    poke["data"] = json!(format!("0x{}", "0".repeat(192)));
    assert!(action(net, &poke).is_none());
}

#[test]
fn across_requires_the_pool_and_matching_deposit_fields() {
    let eth = network(1).unwrap();
    let arb = network(42161).unwrap();
    let mut deposit = log(DEPOSIT, 4, 11);
    let mut fill = log(FILL, 4, 15);
    deposit["topics"][1] = json!(word(arb.id));
    assert!(action(eth, &deposit).is_none());
    deposit["address"] = json!(eth.spoke);
    fill["address"] = json!(arb.spoke);
    let d = action(eth, &deposit).unwrap().bridge.unwrap();
    let f = action(arb, &fill).unwrap().bridge.unwrap();
    assert!(!d.fill && f.fill);
    assert_eq!(d.fingerprint, f.fingerprint);
    fill["topics"][2] = json!(word(9));
    assert_ne!(
        d.fingerprint,
        action(arb, &fill).unwrap().bridge.unwrap().fingerprint
    );
    fill["topics"][2] = json!(word(1));
    fill["data"] = json!(format!("0x{}", "0".repeat(960)));
    assert_ne!(
        d.fingerprint,
        action(arb, &fill).unwrap().bridge.unwrap().fingerprint
    );
}

#[test]
fn failed_receipt_cannot_move_funds() {
    let net = NETWORKS[0];
    let mut item = basic_activity(net, hash(3), 42, Timestamp::Unix(1));
    let event = log("Transfer(address,address,uint256)", 3, 1);
    let mut m = event.clone();
    m["logIndex"] = json!("0x1");
    item.moves.push(token_move(&m).unwrap());
    assert!(apply_receipt(
        &mut item,
        net,
        &json!({
            "transactionHash":hash(3),"blockNumber":"0x2a","status":"0x0",
            "gasUsed":"0x5208","effectiveGasPrice":"0x2","logs":[event]
        })
    ));
    assert_eq!(item.status, Status::Failed);
    assert!(item.moves.is_empty() && item.actions.is_empty());
    assert_eq!(item.fee.as_deref(), Some("42000"));
}
