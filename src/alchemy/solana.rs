//! Solana RPC. Read explicit instructions, never infer transfers from balance
//! changes (rent, fees and multiple programs can affect the same account).
use super::{INVALID, Result, Rpc};
use crate::domain::*;
use serde_json::{Value, json};
use std::collections::{BTreeMap, BTreeSet};

#[cfg(test)]
pub(super) mod tests;

const SYSTEM: &str = "11111111111111111111111111111111";
const TOKEN: &str = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022: &str = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const COMPUTE: &str = "ComputeBudget111111111111111111111111111111";
const ATA: &str = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";
const WRAPPED: &str = "So11111111111111111111111111111111111111112";
const MAX_ACCOUNTS: usize = 6;

fn key(v: &Value) -> Option<&str> {
    v.as_str().filter(|s| is_base58(s, 32))
}
fn tx_params(signature: &str) -> Value {
    json!([signature,{"encoding":"jsonParsed","commitment":"finalized","maxSupportedTransactionVersion":0}])
}

// An incoming SPL payment can mention the recipient's token account without
// listing the wallet itself. Read both program families, bounded per request.
async fn accounts(rpc: &Rpc<'_>, q: &Query, page: &mut Page) -> Vec<String> {
    let mut list = vec![q.value.clone()];
    if q.trace.as_ref().is_some_and(|t| t.token.is_none()) || q.kind != Kind::Wallet {
        return list;
    }
    let filters = if let Some(token) = q.trace.as_ref().and_then(|t| t.token.as_ref()) {
        vec![json!({"mint":token})]
    } else {
        vec![json!({"programId":TOKEN}), json!({"programId":TOKEN_2022})]
    };
    let mut tokens = BTreeSet::new();
    for filter in filters {
        let response = rpc
            .call(
                "getTokenAccountsByOwner",
                json!([q.value, filter, account_options()]),
            )
            .await;
        let Some(rows) = response.as_ref().ok().and_then(|r| r["value"].as_array()) else {
            page.warn("Incomplete list of SPL accounts. Some incoming transfers may be missing.");
            continue;
        };
        for row in rows {
            if let Some(address) = key(&row["pubkey"]) {
                tokens.insert(address.to_owned());
            }
        }
    }
    if tokens.len() > MAX_ACCOUNTS {
        page.warn("Only the first six SPL accounts in address order are included alongside the wallet. Search by mint or signature to narrow the results.");
    }
    list.extend(tokens.into_iter().take(MAX_ACCOUNTS));
    list
}

async fn signatures(rpc: &Rpc<'_>, q: &Query, page: &mut Page) -> Result<Vec<String>> {
    let sources = accounts(rpc, q, page).await;
    let mut signatures = BTreeSet::new();
    let mut ok = false;
    for address in sources {
        if q.pages.as_ref().is_some_and(|p| !p.contains_key(&address)) {
            continue;
        }
        let limit = if address == q.value { 12 } else { 4 };
        let mut options = json!({"limit":limit,"commitment":"finalized"});
        if let Some(t) = &q.trace {
            options[if t.backward { "before" } else { "until" }] = json!(t.hash);
        }
        if let Some(cursor) = q.pages.as_ref().and_then(|p| p.get(&address)) {
            options["before"] = json!(cursor);
        }
        let response = match rpc
            .call("getSignaturesForAddress", json!([address, options]))
            .await
        {
            Ok(data) => data,
            Err(e) if address == q.value => return Err(e),
            Err(_) => {
                page.warn("Part of the SPL account history is unavailable.");
                continue;
            }
        };
        let rows = response.as_array().ok_or(INVALID)?;
        ok = true;
        for row in rows {
            let hash = row["signature"]
                .as_str()
                .filter(|s| is_base58(s, 64))
                .ok_or(INVALID)?;
            if row["err"].is_null() {
                signatures.insert(hash.to_owned());
            }
        }
        if rows.len() == limit {
            page.next.insert(
                address,
                rows[limit - 1]["signature"]
                    .as_str()
                    .ok_or(INVALID)?
                    .to_owned(),
            );
        }
    }
    if !ok {
        return Err("The Solana accounts have changed since the last page. Run the search again.");
    }
    if q.trace.as_ref().is_some_and(|t| !t.backward) && !page.next.is_empty() {
        page.warn("Solana returns the most recent transactions first. Earlier outgoing transfers may be missing from this trace.");
    }
    Ok(signatures.into_iter().collect())
}

pub(super) async fn load(rpc: &Rpc<'_>, net: Network, q: &Query) -> Result<Page> {
    let mut page = Page::default();
    if q.kind == Kind::Transaction {
        let row = rpc.call("getTransaction", tx_params(&q.value)).await?;
        if !row.is_null() {
            let tx = decode(&row, &q.value, q, net, &mut page).ok_or(INVALID)?;
            page.items.push(tx);
        }
    } else {
        let hashes = signatures(rpc, q, &mut page).await?;
        let results = rpc
            .batch(
                "getTransaction",
                hashes.iter().map(|h| tx_params(h)).collect(),
            )
            .await?;
        for (hash, row) in hashes.iter().zip(results) {
            let Some(mut item) = decode(&row, hash, q, net, &mut page) else {
                page.warn("Some Solana transactions are unavailable or could not be decoded.");
                continue;
            };
            // A program invocation can involve third-party transfers. Keep
            // those as context only when looking at the program itself.
            let invoked = q.kind == Kind::Wallet
                && q.trace.is_none()
                && item.actions.iter().any(|a| a.address == q.value);
            if !invoked {
                item.moves.retain(|m| match q.kind {
                    Kind::Wallet => m.from == q.value || m.to == q.value,
                    Kind::Token => m.token.as_ref() == Some(&q.value),
                    _ => false,
                });
            }
            if invoked || !item.moves.is_empty() {
                page.items.push(item);
            }
        }
    }
    Ok(page)
}

fn account_options() -> Value {
    json!({"encoding":"base64","dataSlice":{"offset":0,"length":0},"commitment":"finalized"})
}

pub(super) async fn classify(rpc: &Rpc<'_>, addresses: &[String], page: &mut Page) {
    let Ok(data) = rpc
        .call("getMultipleAccounts", json!([addresses, account_options()]))
        .await
    else {
        return;
    };
    let Some(rows) = data["value"].as_array() else {
        return;
    };
    if rows.len() != addresses.len() {
        return;
    }
    for (address, row) in addresses.iter().zip(rows) {
        let role = if row["executable"] == true {
            Entity::Program
        } else if row["owner"] == SYSTEM && row["space"] == 0 {
            Entity::Wallet
        } else if (row["owner"] == TOKEN || row["owner"] == TOKEN_2022) && row["space"] == 165 {
            Entity::TokenAccount
        } else {
            continue;
        };
        page.entities.insert(address.clone(), role);
    }
}

struct Balance<'a> {
    owner: Option<&'a str>,
    mint: &'a str,
    decimals: u8,
}

fn balances<'a>(meta: &'a Value, keys: &'a [Value]) -> BTreeMap<&'a str, Balance<'a>> {
    let mut result = BTreeMap::new();
    for field in ["preTokenBalances", "postTokenBalances"] {
        for row in meta[field].as_array().into_iter().flatten() {
            if let Some(account) = row["accountIndex"]
                .as_u64()
                .and_then(|i| keys.get(i as usize))
                .and_then(|k| key(&k["pubkey"]))
                && let Some(mint) = key(&row["mint"])
                && let Some(decimals) = row["uiTokenAmount"]["decimals"]
                    .as_u64()
                    .and_then(|n| u8::try_from(n).ok())
            {
                result.entry(account).or_insert(Balance {
                    owner: key(&row["owner"]),
                    mint,
                    decimals,
                });
            }
        }
    }
    result
}

fn transfer(
    ix: &Value,
    id: String,
    balances: &BTreeMap<&str, Balance<'_>>,
    query: &Query,
) -> Option<Movement> {
    let program = ix["programId"].as_str()?;
    let info = &ix["parsed"]["info"];
    let mut from = key(&info["source"])?;
    let mut to = key(&info["destination"])?;
    let (token, symbol, raw, decimals) = if program == SYSTEM {
        (None, "SOL", info["lamports"].as_u64()?, 9)
    } else {
        let src = balances.get(from);
        let dst = balances.get(to);
        let mint = key(&info["mint"]).or_else(|| src.or(dst).map(|bal| bal.mint))?;
        let amount = &info["tokenAmount"];
        let decimals = amount["decimals"]
            .as_u64()
            .and_then(|d| u8::try_from(d).ok())
            .or_else(|| src.or(dst).map(|b| b.decimals))?;
        if [src, dst]
            .into_iter()
            .flatten()
            .any(|b| b.mint != mint || b.decimals != decimals)
        {
            return None;
        }
        let raw = amount["amount"]
            .as_str()
            .or_else(|| info["amount"].as_str())?
            .parse::<u64>()
            .ok()?;
        // Never substitute the authority (it may be a delegate) for the owner.
        if from != query.value {
            from = src.and_then(|b| b.owner).unwrap_or(from);
        }
        if to != query.value {
            to = dst.and_then(|b| b.owner).unwrap_or(to);
        }
        let symbol = match mint {
            SOL_USDC => "USDC",
            WRAPPED => "wSOL",
            _ => "SPL",
        };
        (Some(mint.to_owned()), symbol, raw, decimals)
    };
    Some(Movement {
        id,
        from: from.into(),
        to: to.into(),
        token,
        symbol: symbol.into(),
        raw: raw.to_string(),
        decimals: Some(decimals),
        ceiling: None,
    })
}

fn decode(row: &Value, hash: &str, q: &Query, net: Network, page: &mut Page) -> Option<Activity> {
    let tx = &row["transaction"];
    if tx["signatures"][0].as_str() != Some(hash) {
        return None;
    }
    let meta = &row["meta"];
    let failed = !meta.get("err")?.is_null();
    let msg = &tx["message"];
    let keys = msg["accountKeys"].as_array()?;
    let mut item = crate::evm::basic_activity(
        net,
        hash.to_owned(),
        row["slot"].as_u64()?,
        Timestamp::Unix(row["blockTime"].as_u64()?),
    );
    item.caller = Some(key(&keys.first()?["pubkey"])?.into());
    item.fee = meta["fee"].as_u64().map(|n| n.to_string());
    item.status = if failed {
        Status::Failed
    } else {
        Status::Success
    };
    if failed {
        return Some(item);
    }
    let balances = balances(meta, keys);
    let mut read = |ix: &Value, id: String| {
        let Some(program) = key(&ix["programId"]) else {
            return;
        };
        if !matches!(program, SYSTEM | TOKEN | TOKEN_2022 | COMPUTE | ATA)
            && !item.actions.iter().any(|a| a.address == program)
        {
            item.actions.push(Action {
                kind: Operation::Contract,
                address: program.into(),
                evidence: "Solana program invoked".into(),
                bridge: None,
            });
            page.entities.insert(program.to_owned(), Entity::Program);
        }
        let kind = ix["parsed"]["type"].as_str();
        if !matches!(
            (program, kind),
            (SYSTEM, Some("transfer" | "transferWithSeed"))
                | (
                    TOKEN | TOKEN_2022,
                    Some("transfer" | "transferChecked" | "transferCheckedWithFee")
                )
        ) {
            return;
        }
        match transfer(ix, id, &balances, q) {
            Some(m) if m.raw != "0" => item.moves.push(m),
            Some(_) => {}
            None => page.warn("An incomplete Solana instruction was skipped."),
        }
        if kind == Some("transferCheckedWithFee") {
            page.warn("SPL amounts are shown before fees.");
        }
    };
    let inner = meta["innerInstructions"].as_array();
    for (index, ix) in msg["instructions"].as_array()?.iter().enumerate() {
        read(ix, format!("ix-{index}"));
        if let Some(group) = inner.and_then(|all| all.iter().find(|group| group["index"] == index))
            && let Some(rows) = group["instructions"].as_array()
        {
            for (i, instruction) in rows.iter().enumerate() {
                read(instruction, format!("ix-{index}-{i}"));
            }
        }
    }
    item.target = item
        .actions
        .first()
        .map(|a| a.address.clone())
        .or_else(|| item.moves.first().map(|m| m.to.clone()));
    Some(item)
}
