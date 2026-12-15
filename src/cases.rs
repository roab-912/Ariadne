use crate::domain::*;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::sync::LazyLock;

#[cfg(test)]
mod tests;

#[derive(Serialize, Deserialize)]
pub struct Incident {
    id: String,
    name: String,
    date: String,
    wallet: String,
    focus: String,
    summary: String,
    source: String,
    publisher: String,
    #[serde(skip_serializing)]
    code_bytes: BTreeMap<String, usize>,
    #[serde(skip_serializing)]
    items: Vec<Activity>,
}

pub static CASES: LazyLock<Vec<Incident>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../data/cases.json")).expect("bundled case archive")
});

pub fn find(id: &str) -> Option<&'static Incident> {
    CASES.iter().find(|c| c.id == id)
}

impl Incident {
    pub fn load(&self, q: &Query) -> Page {
        let overview =
            q.overview && q.trace.is_none() && q.kind == Kind::Wallet && q.value == self.wallet;
        let mut page = Page::default();
        // eth_getCode at the first archived movement for each address.
        // The archived incident predates EIP-7702.
        for (address, size) in &self.code_bytes {
            page.entities.insert(
                address.clone(),
                if *size == 0 {
                    Entity::Wallet
                } else {
                    Entity::Contract
                },
            );
        }
        for item in &self.items {
            let mut item = item.clone();
            if !overview {
                item.moves.retain(|m| match q.kind {
                    Kind::Wallet => m.from == q.value || m.to == q.value,
                    Kind::Token => m.token.as_ref() == Some(&q.value),
                    Kind::Transaction => item.hash == q.value,
                });
            }
            if !item.moves.is_empty() {
                page.items.push(item);
            }
        }
        page
    }
}
