//! A closed set of fictional transactions. No user's search is sent to a provider here.
use sha3::{Digest, Keccak256};

use crate::{domain::*, evm};

pub const WALLET: &str = "0x7f3a90c2b6e4d815a39578b4b37a0cf81e2d9c4e";
pub const USDC: &str = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";
const DAI: &str = "0x6b175474e89094c44da98b954eedeac495271d0f";
const USDT: &str = "0xdac17f958d2ee523a2206206994597c13d831ec7";
const ARB_USDC: &str = "0xaf88d065e77c8cc2239327c5edb3a432268e5831";
const BASE_USDC: &str = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const OP_USDC: &str = "0x0b2c639c533813f4aa9d7837caf62653d097ff85";
const UNI: &str = "0x8ad599c3a0ff1de082011efddc58f1908eb6e6d8";
const AAVE: &str = "0x87870bca3f3fd6335c3f4ce8392d69350b4fa4e2";
const ALICE: &str = "0x9b21af312cdc81c1634bad14f00a38b518a682f1";
const BOB: &str = "0x4ea2eb80ccf8903db718e3bf983ab91ac965742d";
const CAROL: &str = "0x31c076d42f93ac15d44d2ae7b3525e34be0df04c";
const RELAY: &str = "0x85e45287ce986999c2ad332eb21031a214523ae0";

pub fn hash(id: u64) -> String {
    format!(
        "0x{}",
        hex::encode(Keccak256::digest(format!("ariadne-fixture-{id}")))
    )
}

fn movement(from: &str, to: &str, token: &str, amount: &str) -> Movement {
    let (symbol, decimals) = match token {
        "" => ("ETH", 18),
        "POL" => ("POL", 18),
        USDT => ("USDT", 6),
        DAI => ("DAI", 18),
        _ => ("USDC", 6),
    };
    let (integer, fraction) = amount.split_once('.').unwrap_or((amount, ""));
    let raw = format!("{integer}{fraction:0<decimals$}")
        .trim_start_matches('0')
        .to_string();
    Movement {
        id: String::new(),
        from: from.into(),
        to: to.into(),
        token: token.starts_with("0x").then(|| token.into()),
        symbol: symbol.into(),
        raw,
        decimals: Some(decimals as u8),
        ceiling: None,
    }
}

pub fn load(query: &Query, now: u64) -> Page {
    use Operation::*;
    let mut page = Page::default();
    let mut record =
        |id: u64, chain: u64, minutes: u64, op: Option<Operation>, mut moves: Vec<Movement>| {
            if query.chain != chain {
                return;
            }
            let hash = hash(id);
            if query.kind == Kind::Transaction && query.value != hash {
                return;
            }
            for (i, m) in moves.iter_mut().enumerate() {
                m.id = format!("{hash}-{i}");
            }
            let net = network(chain).unwrap();
            let time = Timestamp::Unix(now - minutes * 60);
            let mut item = evm::basic_activity(net, hash, 25_200_000 - minutes * 4, time);
            item.status = Status::Success;
            item.index = Some(17);
            item.fee = Some("280000000000000".into());
            item.caller = Some(moves[0].from.clone());
            item.target = Some(moves[0].to.clone());
            if let Some(kind) = op {
                let (protocol, address, evidence) = match kind {
                    Swap => ("Uniswap V3", UNI, "Swap · V3"),
                    Add => ("Uniswap V3", UNI, "Mint · V3"),
                    Remove => ("Uniswap V3", UNI, "Burn · V3"),
                    Contract => ("Aave V3", AAVE, "Supply"),
                    Bridge if chain == 1 => ("Across", net.spoke, "Across · FundsDeposited"),
                    Bridge => ("Across", net.spoke, "Across · FilledRelay"),
                };
                let bridge = (kind == Bridge).then(|| crate::domain::Bridge {
                    origin: 1,
                    destination: 42161,
                    deposit: "3579612".into(),
                    sender: WALLET.into(),
                    recipient: WALLET.into(),
                    fill: chain == 42161,
                    fingerprint: hash_for_bridge(),
                });
                item.target = Some(address.into());
                item.protocol = Some(protocol.into());
                item.actions.push(Action {
                    kind,
                    address: address.into(),
                    evidence: evidence.into(),
                    bridge,
                });
            }
            moves.retain(|m| match query.kind {
                Kind::Wallet => m.from == query.value || m.to == query.value,
                Kind::Token => m.token.as_ref() == Some(&query.value),
                Kind::Transaction => true,
            });
            if !moves.is_empty() {
                item.moves = moves;
                page.items.push(item);
            }
        };

    let m = movement;
    record(
        1,
        1,
        7,
        Some(Swap),
        vec![m(WALLET, UNI, "", "1.25"), m(UNI, WALLET, USDC, "4120.5")],
    );
    record(2, 8453, 58, None, vec![m(ALICE, WALLET, BASE_USDC, "2500")]);
    record(
        3,
        1,
        132,
        Some(Add),
        vec![m(WALLET, UNI, "", "0.8"), m(WALLET, UNI, USDC, "2636.8")],
    );
    record(
        4,
        42161,
        192,
        Some(Bridge),
        vec![m(RELAY, WALLET, ARB_USDC, "1499.32")],
    );
    record(
        5,
        1,
        193,
        Some(Bridge),
        vec![m(WALLET, network(1).unwrap().spoke, USDC, "1500")],
    );
    record(
        6,
        1,
        305,
        Some(Contract),
        vec![m(WALLET, AAVE, DAI, "3200")],
    );
    record(7, 10, 395, None, vec![m(WALLET, BOB, "", "0.35")]);
    record(8, 137, 980, None, vec![m(CAROL, WALLET, "POL", "850")]);
    record(
        9,
        1,
        1370,
        Some(Remove),
        vec![m(UNI, WALLET, "", "1.4"), m(UNI, WALLET, USDC, "4602")],
    );
    record(10, 1, 1740, None, vec![m(WALLET, BOB, USDC, "900")]);
    record(
        11,
        1,
        1965,
        Some(Swap),
        vec![m(WALLET, UNI, USDT, "5400"), m(UNI, WALLET, "", "1.66")],
    );
    record(
        12,
        42161,
        2770,
        None,
        vec![m(CAROL, WALLET, ARB_USDC, "430")],
    );
    record(13, 1, 3492, None, vec![m(ALICE, WALLET, USDC, "7950")]);
    record(
        14,
        1,
        3964,
        Some(Contract),
        vec![m(WALLET, AAVE, DAI, "1500")],
    );
    record(15, 1, 4056, None, vec![m(BOB, WALLET, "", "3.75")]);
    record(16, 137, 4120, None, vec![m(WALLET, CAROL, "POL", "400")]);
    record(
        17,
        8453,
        5010,
        None,
        vec![m(WALLET, ALICE, BASE_USDC, "250")],
    );
    record(18, 10, 6003, None, vec![m(CAROL, WALLET, "", "0.83")]);
    record(19, 1, 6742, None, vec![m(CAROL, WALLET, USDT, "7000")]);
    record(
        20,
        1,
        7440,
        Some(Swap),
        vec![m(WALLET, UNI, "", "0.9"), m(UNI, WALLET, USDC, "2912.45")],
    );
    record(
        21,
        42161,
        8480,
        None,
        vec![m(WALLET, BOB, ARB_USDC, "1100")],
    );
    record(22, 1, 8964, None, vec![m(ALICE, WALLET, DAI, "6000")]);
    record(
        23,
        1,
        9212,
        Some(Add),
        vec![m(WALLET, UNI, "", "2.1"), m(WALLET, UNI, USDC, "6870")],
    );
    record(24, 1, 9463, None, vec![m(BOB, WALLET, USDC, "10000")]);
    // Counterparties' subsequent/previous transactions are visible on a trace.
    record(25, 1, 1350, None, vec![m(BOB, CAROL, USDC, "750")]);
    record(26, 1, 1040, None, vec![m(CAROL, ALICE, USDC, "350")]);
    record(27, 1, 4345, None, vec![m(CAROL, ALICE, USDC, "8500")]);
    record(28, 8453, 103, None, vec![m(BOB, ALICE, BASE_USDC, "3000")]);
    record(29, 1, 83, None, vec![m(UNI, BOB, USDC, "3250")]);
    record(30, 1, 5, None, vec![m(UNI, CAROL, "", "0.91")]);
    record(31, 1, 2, None, vec![m(CAROL, BOB, "", "0.3")]);
    // A distribution and a convergence, using a distinct asset from the
    // other OP transactions so that both branches are easy to inspect.
    record(32, 10, 530, None, vec![m(RELAY, WALLET, OP_USDC, "100")]);
    record(33, 10, 520, None, vec![m(WALLET, ALICE, OP_USDC, "50")]);
    record(34, 10, 510, None, vec![m(WALLET, BOB, OP_USDC, "50")]);
    record(35, 10, 500, None, vec![m(ALICE, CAROL, OP_USDC, "50")]);
    record(36, 10, 490, None, vec![m(BOB, CAROL, OP_USDC, "50")]);
    page
}

fn hash_for_bridge() -> String {
    hash(3579612)
}
