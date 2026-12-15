use std::collections::BTreeMap;

use num_bigint::BigUint;
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Serialize)]
pub struct Network {
    pub id: u64,
    pub name: &'static str,
    pub explorer: &'static str,
    pub native: &'static str,
    #[serde(skip)]
    pub rpc: &'static str,
    #[serde(skip)]
    pub internal: bool,
    #[serde(skip)]
    pub spoke: &'static str,
}

pub const NETWORKS: [Network; 5] = [
    Network {
        id: 1,
        name: "Ethereum",
        native: "ETH",
        rpc: "eth-mainnet",
        internal: true,
        explorer: "https://etherscan.io",
        spoke: "0x5c7bcd6e7de5423a257d81b442095a1a6ced35c5",
    },
    Network {
        id: 42161,
        name: "Arbitrum",
        native: "ETH",
        rpc: "arb-mainnet",
        internal: false,
        explorer: "https://arbiscan.io",
        spoke: "0xe35e9842fceaca96570b734083f4a58e8f7c5f2a",
    },
    Network {
        id: 8453,
        name: "Base",
        native: "ETH",
        rpc: "base-mainnet",
        internal: true,
        explorer: "https://basescan.org",
        spoke: "0x09aea4b2242abc8bb4bb78d537a67a245a7bec64",
    },
    Network {
        id: 137,
        name: "Polygon",
        native: "POL",
        rpc: "polygon-mainnet",
        internal: true,
        explorer: "https://polygonscan.com",
        spoke: "0x9295ee1d8c5b022be115a2ad3c30c72e34e7f096",
    },
    Network {
        id: 10,
        name: "Optimism",
        native: "ETH",
        rpc: "opt-mainnet",
        internal: false,
        explorer: "https://optimistic.etherscan.io",
        spoke: "0x6f26bf09b1c792e3228e5467807a900a503c0281",
    },
];

pub fn network(id: u64) -> Option<Network> {
    NETWORKS.iter().copied().find(|n| n.id == id)
}

pub fn is_hex(value: &str, bytes: usize) -> bool {
    value.len() == 2 + bytes * 2
        && value.starts_with("0x")
        && value[2..].bytes().all(|b| b.is_ascii_hexdigit())
}

#[derive(Deserialize, PartialEq, Eq, Clone, Copy)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Wallet,
    Token,
    Transaction,
}

pub type Cursors = BTreeMap<String, String>;

#[derive(Deserialize)]
pub struct Query {
    pub chain: u64,
    pub kind: Kind,
    pub value: String,
    #[serde(default)]
    pub demo: bool,
    pub case_id: Option<String>,
    #[serde(default)]
    pub overview: bool,
    #[serde(default)]
    pub key: String,
    pub pages: Option<Cursors>,
    pub trace: Option<Trace>,
}

#[derive(Deserialize)]
pub struct Trace {
    pub hash: String,
    pub block: u64,
    pub index: Option<u64>,
    pub token: Option<String>,
    pub backward: bool,
    pub limit: String,
}

impl Query {
    pub fn validate(&mut self) -> Result<Network, &'static str> {
        let net = network(self.chain).ok_or("Réseau inconnu.")?;
        self.value = self.value.trim().to_ascii_lowercase();
        let tx = self.kind == Kind::Transaction;
        if !is_hex(&self.value, if tx { 32 } else { 20 }) {
            return Err(if tx {
                "Un hash doit commencer par 0x suivi de 64 caractères hexadécimaux."
            } else {
                "Une adresse doit commencer par 0x suivi de 40 caractères hexadécimaux."
            });
        }
        if let Some(id) = &self.case_id
            && (self.chain != 1 || self.demo || crate::cases::find(id).is_none())
        {
            return Err("Dossier ou réseau incompatible.");
        }
        if !self.demo
            && self.case_id.is_none()
            && (!(8..=128).contains(&self.key.len())
                || !self
                    .key
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_'))
        {
            return Err("Indiquez une clé API Alchemy valide pour ce réseau.");
        }
        if let Some(trace) = &self.trace
            && (self.kind != Kind::Wallet
                || !is_hex(&trace.hash, 32)
                || trace.token.as_deref().is_some_and(|s| !is_hex(s, 20))
                || !(1..=78).contains(&trace.limit.len())
                || !trace.limit.bytes().all(|c| c.is_ascii_digit())
                || trace.limit.starts_with('0'))
        {
            return Err("Point de départ du traçage invalide.");
        }
        if let Some(pages) = &self.pages
            && (tx
                || pages.is_empty()
                || pages.iter().any(|(k, v)| {
                    !matches!(k.as_str(), "in" | "out" | "token") || v.is_empty() || v.len() > 1024
                }))
        {
            return Err("Pagination invalide. Relancez la recherche.");
        }
        Ok(net)
    }
}

#[derive(Serialize, Default)]
pub struct Page {
    pub items: Vec<Activity>,
    pub next: Cursors,
    pub warnings: Vec<String>,
}

impl Page {
    pub fn warn(&mut self, warning: &str) {
        if !self.warnings.iter().any(|s| s == warning) {
            self.warnings.push(warning.to_owned());
        }
    }

    // One hop at a time. Each edge has its own upper bound, not a balance
    // that can be added to the other candidates or a proof of provenance.
    pub fn restrict(&mut self, query: &Query) {
        let Some(t) = &query.trace else { return };
        let limit = BigUint::parse_bytes(t.limit.as_bytes(), 10).expect("validated amount");
        self.items.retain_mut(|tx| {
            if tx.chain != query.chain || tx.hash == t.hash || tx.status == Status::Failed {
                return false;
            }
            let order = if tx.block == t.block {
                tx.index.zip(t.index).map(|(a, b)| a.cmp(&b))
            } else {
                Some(tx.block.cmp(&t.block))
            };
            if !order.is_some_and(|o| if t.backward { o.is_lt() } else { o.is_gt() }) {
                return false;
            }
            tx.moves.retain_mut(|m| {
                let owner = if t.backward { &m.to } else { &m.from };
                if *owner != query.value || m.token != t.token || m.from == m.to {
                    return false;
                }
                let amount = BigUint::parse_bytes(m.raw.as_bytes(), 10).expect("integer transfer");
                m.ceiling = Some(amount.min(limit.clone()).to_string());
                true
            });
            !tx.moves.is_empty()
        });
    }
}

#[derive(Clone, Serialize, Deserialize)]
pub struct Movement {
    pub id: String,
    pub from: String,
    pub to: String,
    pub token: Option<String>,
    pub symbol: String,
    pub raw: String,
    pub decimals: Option<u8>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ceiling: Option<String>,
}

#[derive(Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Status {
    Success,
    Failed,
    Unverified,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Timestamp {
    Iso(String),
    Unix(u64),
}

#[derive(Clone, Serialize, Deserialize)]
pub struct Activity {
    pub chain: u64,
    pub hash: String,
    pub block: u64,
    pub index: Option<u64>,
    pub time: Timestamp,
    pub caller: Option<String>,
    pub target: Option<String>,
    pub status: Status,
    pub fee: Option<String>,
    pub actions: Vec<Action>,
    pub moves: Vec<Movement>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub protocol: Option<String>,
}

#[derive(Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Operation {
    Swap,
    Add,
    Remove,
    Bridge,
    Contract,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct Action {
    pub kind: Operation,
    pub address: String,
    pub evidence: String,
    pub bridge: Option<Bridge>,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct Bridge {
    pub origin: u64,
    pub destination: u64,
    pub deposit: String,
    pub recipient: String,
    pub sender: String,
    pub fill: bool,
    pub fingerprint: String,
}
