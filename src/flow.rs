//! A bounded distribution hypothesis over subsequent, same-asset transfers.
//! Credits become available strictly after the receiving transaction. A debit
//! consumes the available credit once even when several paths meet.
use std::collections::{BTreeMap, HashSet};

use num_bigint::BigUint;
use reqwest::Client;
use serde::Serialize;

use crate::{alchemy, demo, domain::*};

const MAX_RECIPIENTS: usize = 6;

#[derive(Serialize)]
pub struct Edge {
    depth: u8,
    from: String,
    to: String,
    hash: String,
    id: String,
    block: u64,
    index: Option<u64>,
    time: Timestamp,
    raw: String,
    amount: String,
}

#[derive(Serialize)]
struct Merge {
    address: String,
    paths: usize,
    amount: String,
}

#[derive(Serialize, Default)]
pub struct Flow {
    edges: Vec<Edge>,
    entities: BTreeMap<String, Entity>,
    merges: Vec<Merge>,
    warnings: Vec<String>,
}

struct Credit {
    block: u64,
    index: Option<u64>,
    amount: BigUint,
}

impl Credit {
    fn available(&self, tx: &Activity) -> bool {
        self.block < tx.block
            || (self.block == tx.block
                && self
                    .index
                    .zip(tx.index)
                    .is_some_and(|(received, sent)| received < sent))
    }
}

fn integer(s: &str) -> BigUint {
    BigUint::parse_bytes(s.as_bytes(), 10).expect("validated integer")
}

impl Flow {
    fn warn(&mut self, message: &str) {
        if !self.warnings.iter().any(|w| w == message) {
            self.warnings.push(message.into());
        }
    }

    fn distribute(&mut self, mut page: Page, q: &Query, credits: Vec<Credit>, depth: u8) {
        page.restrict(q);
        self.entities.append(&mut page.entities);
        for warning in page.warnings {
            self.warn(&warning);
        }
        if !page.next.is_empty() {
            self.warn(
                "More transfers are available. Only the first page for each address was analyzed.",
            );
        }
        // Keep provider order for multiple logs in a transaction.
        page.items.sort_by_key(|t| (t.block, t.index));
        let mut available = BigUint::default();
        let mut incoming = credits.into_iter().peekable();
        let mut used = HashSet::new();
        for tx in page.items {
            while incoming.peek().is_some_and(|c| c.available(&tx)) {
                available += incoming.next().unwrap().amount;
            }
            if available == BigUint::default() {
                continue;
            }
            for m in tx.moves {
                if !used.insert((tx.hash.clone(), m.id.clone())) {
                    continue;
                }
                let amount = integer(&m.raw).min(available.clone());
                if amount == BigUint::default() {
                    continue;
                }
                available -= &amount;
                self.edges.push(Edge {
                    depth,
                    from: m.from,
                    to: m.to,
                    hash: tx.hash.clone(),
                    id: m.id,
                    block: tx.block,
                    index: tx.index,
                    time: tx.time.clone(),
                    raw: m.raw,
                    amount: amount.to_string(),
                });
            }
        }
    }

    fn identify_merges(&mut self) {
        let mut destinations = BTreeMap::<_, (HashSet<&str>, BigUint)>::new();
        for edge in self.edges.iter().filter(|e| e.depth == 2) {
            let (sources, amount) = destinations.entry(&edge.to).or_default();
            sources.insert(&edge.from);
            *amount += integer(&edge.amount);
        }
        self.merges = destinations
            .into_iter()
            .filter(|(_, (sources, _))| sources.len() > 1)
            .map(|(address, (sources, amount))| Merge {
                address: address.clone(),
                paths: sources.len(),
                amount: amount.to_string(),
            })
            .collect();
    }
}

async fn outgoing(
    client: &Client,
    net: Network,
    q: &Query,
    now: u64,
) -> Result<Page, &'static str> {
    if let Some(case) = q.case_id.as_deref().and_then(crate::cases::find) {
        Ok(case.load(q))
    } else if q.demo {
        Ok(demo::load(q, now))
    } else {
        alchemy::load(client, net, q).await
    }
}

pub async fn follow(
    client: &Client,
    net: Network,
    mut q: Query,
    now: u64,
) -> Result<Flow, &'static str> {
    let anchor = q.trace.as_ref().ok_or("Missing initial transfer.")?;
    if anchor.backward || q.pages.is_some() {
        return Err("Choose a transfer to follow.");
    }
    let mut flow = Flow::default();
    let credits = vec![Credit {
        block: anchor.block,
        index: anchor.index,
        amount: integer(&anchor.limit),
    }];
    let page = outgoing(client, net, &q, now).await?;
    flow.distribute(page, &q, credits, 1);

    // Query each intermediary just once, starting at its earliest credit.
    let mut branches = Vec::<(String, Trace, Vec<Credit>)>::new();
    for edge in &flow.edges {
        if edge.to == "0x0000000000000000000000000000000000000000" {
            continue;
        }
        let credit = Credit {
            block: edge.block,
            index: edge.index,
            amount: integer(&edge.amount),
        };
        if let Some((_, _, credits)) = branches.iter_mut().find(|(addr, _, _)| *addr == edge.to) {
            credits.push(credit);
        } else {
            let trace = Trace {
                hash: edge.hash.clone(),
                block: edge.block,
                index: edge.index,
                token: anchor.token.clone(),
                backward: false,
                limit: anchor.limit.clone(),
            };
            branches.push((edge.to.clone(), trace, vec![credit]));
        }
    }
    if branches.len() > MAX_RECIPIENTS {
        flow.warn("Only the first six recipients are followed in the second step.");
    }
    for (address, trace, credits) in branches.into_iter().take(MAX_RECIPIENTS) {
        q.value = address;
        q.trace = Some(trace);
        match outgoing(client, net, &q, now).await {
            Ok(page) => flow.distribute(page, &q, credits, 2),
            Err(message) => flow.warn(&format!("Incomplete path through {}. {message}", q.value)),
        }
    }
    flow.identify_merges();
    Ok(flow)
}
