use std::{collections::HashMap, sync::LazyLock};

use num_bigint::BigUint;
use serde_json::Value;
use sha3::{Digest, Keccak256};

use crate::domain::*;

#[cfg(test)]
mod tests;

pub fn address(value: &Value) -> Option<String> {
    let v = value.as_str()?;
    is_hex(v, 20).then(|| v.to_ascii_lowercase())
}

pub fn number(value: &Value) -> Option<u64> {
    u64::from_str_radix(value.as_str()?.strip_prefix("0x")?, 16).ok()
}

pub fn uint(value: &Value) -> Option<BigUint> {
    let hex = value.as_str()?.strip_prefix("0x")?;
    if hex.len() > 64 || !hex.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    BigUint::parse_bytes(hex.as_bytes(), 16)
}

pub fn symbol(value: &Value) -> String {
    value
        .as_str()
        .filter(|s| {
            !s.is_empty()
                && s.len() <= 24
                && s.chars()
                    .all(|c| c.is_alphanumeric() || ".-_+$".contains(c))
        })
        .unwrap_or("ERC-20")
        .to_string()
}

fn topic(signature: &str) -> String {
    format!("0x{}", hex::encode(Keccak256::digest(signature)))
}

static TRANSFER: LazyLock<String> = LazyLock::new(|| topic("Transfer(address,address,uint256)"));
const DEPOSIT: &str = "FundsDeposited(bytes32,bytes32,uint256,uint256,uint256,uint256,uint32,uint32,uint32,bytes32,bytes32,bytes32,bytes)";
const FILL: &str = "FilledRelay(bytes32,bytes32,uint256,uint256,uint256,uint256,uint256,uint32,uint32,bytes32,bytes32,bytes32,bytes32,bytes32,(bytes32,bytes32,uint256,uint8))";

struct Signature {
    kind: Operation,
    name: &'static str,
    topics: usize,
    words: usize,
}

// Recognize ABI shapes, not a DEX brand. A compatible fork emits the same logs.
static EVENTS: LazyLock<HashMap<String, Signature>> = LazyLock::new(|| {
    use Operation::*;
    [
        (
            "Swap(address,uint256,uint256,uint256,uint256,address)",
            Swap,
            "Swap · V2",
            3,
            4,
        ),
        (
            "Swap(address,address,int256,int256,uint160,uint128,int24)",
            Swap,
            "Swap · V3",
            3,
            5,
        ),
        ("Mint(address,uint256,uint256)", Add, "Mint · V2", 2, 2),
        (
            "Burn(address,uint256,uint256,address)",
            Remove,
            "Burn · V2",
            3,
            2,
        ),
        (
            "Mint(address,address,int24,int24,uint128,uint256,uint256)",
            Add,
            "Mint · V3",
            4,
            4,
        ),
        (
            "Burn(address,int24,int24,uint128,uint256,uint256)",
            Remove,
            "Burn · V3",
            4,
            3,
        ),
        (DEPOSIT, Bridge, "Across · FundsDeposited", 4, 11),
        (FILL, Bridge, "Across · FilledRelay", 4, 15),
    ]
    .into_iter()
    .map(|(sig, kind, name, topics, words)| {
        (
            topic(sig),
            Signature {
                kind,
                name,
                topics,
                words,
            },
        )
    })
    .collect()
});

fn padded_address(word: &str) -> Option<String> {
    let word = word.strip_prefix("0x").unwrap_or(word);
    (word.len() == 64
        && word.starts_with("000000000000000000000000")
        && word.bytes().all(|b| b.is_ascii_hexdigit()))
    .then(|| format!("0x{}", &word[24..]).to_ascii_lowercase())
}

fn across(net: Network, topics: &[Value], data: &str, fill: bool) -> Option<Bridge> {
    let other = number(&topics[1])?;
    if other == net.id {
        return None;
    }
    let (origin, destination) = if fill {
        (other, net.id)
    } else {
        (net.id, other)
    };
    let word = |n: usize| &data[64 * n..64 * (n + 1)];
    let sender = padded_address(if fill { word(8) } else { topics[3].as_str()? })?;
    let recipient = padded_address(if fill { word(9) } else { word(7) })?;
    let deposit = uint(&topics[2])?.to_string();
    // The first four words describe the original token pair and amounts in both logs.
    let fingerprint = topic(&format!(
        "{origin}:{destination}:{deposit}:{sender}:{recipient}:{}",
        data[..256].to_ascii_lowercase()
    ));
    Some(Bridge {
        origin,
        destination,
        deposit,
        recipient,
        sender,
        fill,
        fingerprint,
    })
}

fn action(net: Network, log: &Value) -> Option<Action> {
    let address = address(&log["address"])?;
    let topics = log["topics"].as_array()?;
    let sig = EVENTS.get(&topics.first()?.as_str()?.to_ascii_lowercase())?;
    let data = log["data"].as_str()?.strip_prefix("0x")?;
    if topics.len() != sig.topics
        || !topics
            .iter()
            .all(|t| t.as_str().is_some_and(|s| is_hex(s, 32)))
        || !data.len().is_multiple_of(64)
        || data.len() < sig.words * 64
        || !data.bytes().all(|c| c.is_ascii_hexdigit())
    {
        return None;
    }
    let bridge = if sig.kind == Operation::Bridge {
        if address != net.spoke {
            return None;
        }
        Some(across(
            net,
            topics,
            data,
            sig.name.ends_with("FilledRelay"),
        )?)
    } else {
        if data.len() != sig.words * 64 {
            return None;
        }
        // A zero-liquidity Burn in V3 can be used to update fees.
        if sig.name == "Burn · V3" && data[..64].bytes().all(|b| b == b'0') {
            return None;
        }
        None
    };
    Some(Action {
        kind: sig.kind,
        address,
        evidence: sig.name.into(),
        bridge,
    })
}

pub fn token_move(log: &Value) -> Option<Movement> {
    let topics = log["topics"].as_array()?;
    // ERC-721 has an indexed tokenId (four topics), not a fungible value.
    if topics.len() != 3
        || !topics[0].as_str()?.eq_ignore_ascii_case(&TRANSFER)
        || !is_hex(log["data"].as_str()?, 32)
    {
        return None;
    }
    let raw = uint(&log["data"])?.to_string();
    if raw == "0" {
        return None;
    }
    Some(Movement {
        id: format!("log-{}", number(&log["logIndex"])?),
        from: padded_address(topics[1].as_str()?)?,
        to: padded_address(topics[2].as_str()?)?,
        token: Some(address(&log["address"])?),
        symbol: "ERC-20".into(),
        raw,
        decimals: None,
        ceiling: None,
    })
}

pub fn basic_activity(net: Network, hash: String, block: u64, time: Timestamp) -> Activity {
    Activity {
        chain: net.id,
        hash,
        block,
        time,
        index: None,
        caller: None,
        target: None,
        status: Status::Unverified,
        fee: None,
        actions: vec![],
        moves: vec![],
        protocol: None,
    }
}

pub fn apply_receipt(item: &mut Activity, net: Network, receipt: &Value) -> bool {
    if !receipt["transactionHash"]
        .as_str()
        .is_some_and(|h| h.eq_ignore_ascii_case(&item.hash))
        || number(&receipt["blockNumber"]) != Some(item.block)
    {
        return false;
    }
    item.index = number(&receipt["transactionIndex"]);
    item.caller = address(&receipt["from"]);
    item.target = address(&receipt["to"]).or_else(|| address(&receipt["contractAddress"]));
    item.fee = uint(&receipt["gasUsed"])
        .zip(uint(&receipt["effectiveGasPrice"]))
        .map(|(gas, price)| (gas * price).to_string());
    item.status = match number(&receipt["status"]) {
        Some(0) => {
            item.moves.clear();
            Status::Failed
        }
        Some(1) => Status::Success,
        _ => return false,
    };
    if item.status == Status::Failed {
        return true;
    }
    let Some(logs) = receipt["logs"].as_array() else {
        return false;
    };
    item.actions = logs.iter().filter_map(|log| action(net, log)).collect();
    if item.actions.iter().any(|a| a.kind == Operation::Bridge) {
        item.protocol = Some("Across".into());
    } else if net.id == 1
        && matches!(
            item.target.as_deref(),
            Some(
                "0xe592427a0aece92de3edee1f18e0157c05861564"
                    | "0x68b3465833fb72a70ecdf485e0e4c7bd8665fc45"
                    | "0xc36442b4a4522e871399cd717abdd847ab11fe88"
            )
        )
    {
        item.protocol = Some("Uniswap V3".into());
    }
    if item.actions.is_empty()
        && let Some(target) = &item.target
    {
        let creation = !receipt["contractAddress"].is_null();
        let complex = logs
            .iter()
            .any(|log| log["topics"][0].as_str() != Some(&TRANSFER))
            || logs.len() > 1;
        if creation || complex {
            item.actions.push(Action {
                kind: Operation::Contract,
                address: target.clone(),
                evidence: if creation {
                    "Création du contrat".into()
                } else {
                    "Journaux du contrat".into()
                },
                bridge: None,
            });
        }
    }
    true
}
