use reqwest::{Client, StatusCode};
use serde_json::{Value, json};
use std::collections::{BTreeMap, HashSet};

use crate::{domain::*, evm};

mod solana;

#[cfg(test)]
mod tests;

type Result<T> = std::result::Result<T, &'static str>;

const QUOTA: &str = "Alchemy rate limit reached. Try again shortly.";
const DENIED: &str = "Alchemy rejected this key or the network is disabled for this key.";
const INVALID: &str = "Alchemy returned incomplete or unreadable data.";

struct Rpc<'a> {
    client: &'a Client,
    url: String,
}

impl Rpc<'_> {
    // Never propagate request errors, URLs or upstream text. They may contain the key.
    async fn send(&self, body: Value) -> Result<Value> {
        let mut response = self
            .client
            .post(&self.url)
            .json(&body)
            .send()
            .await
            .map_err(|e| {
                if e.is_timeout() {
                    "Alchemy took too long to respond."
                } else {
                    "Could not connect to Alchemy."
                }
            })?;
        match response.status() {
            StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN => return Err(DENIED),
            StatusCode::TOO_MANY_REQUESTS => return Err(QUOTA),
            s if !s.is_success() => {
                return Err("Alchemy rejected the request. Check the API key and network.");
            }
            _ => {}
        }
        let mut bytes = vec![];
        while let Some(chunk) = response.chunk().await.map_err(|_| INVALID)? {
            if bytes.len() + chunk.len() > 12 * 1024 * 1024 {
                return Err("Response too large. Search for a specific transaction.");
            }
            bytes.extend_from_slice(&chunk);
        }
        serde_json::from_slice(&bytes).map_err(|_| INVALID)
    }

    async fn call(&self, method: &str, params: Value) -> Result<Value> {
        let mut result = self
            .send(json!({"jsonrpc":"2.0","id":1,"method":method,"params":params}))
            .await?;
        if let Some(code) = result["error"]["code"].as_i64() {
            return Err(match code {
                429 | -32005 => QUOTA,
                401 | 403 => DENIED,
                -32602 => "Invalid parameters or expired page. Run the search again.",
                _ => "Alchemy RPC error. Check your application permissions.",
            });
        }
        result.get_mut("result").map(Value::take).ok_or(INVALID)
    }

    // Batch responses are unordered. Match by ID and leave missing receipts unverified.
    async fn batch(&self, method: &str, params: Vec<Value>) -> Result<Vec<Value>> {
        let mut results = Vec::with_capacity(params.len());
        for group in params.chunks(16) {
            let reqs: Vec<_> = group
                .iter()
                .enumerate()
                .map(|(i, value)| json!({"jsonrpc":"2.0","id":i,"method":method,"params":value}))
                .collect();
            let response = self.send(Value::Array(reqs)).await?;
            let mut rows = vec![Value::Null; group.len()];
            for response in response.as_array().ok_or(INVALID)? {
                if let Some(id) = response["id"].as_u64()
                    && let Some(slot) = rows.get_mut(id as usize)
                {
                    *slot = response["result"].clone();
                }
            }
            results.extend(rows);
        }
        Ok(results)
    }
}

pub async fn load(client: &Client, net: Network, q: &Query) -> Result<Page> {
    let rpc = Rpc {
        client,
        url: format!("https://{}.g.alchemy.com/v2/{}", net.rpc, q.key),
    };
    let mut page = if net.id == SOLANA {
        solana::load(&rpc, net, q).await?
    } else {
        match q.kind {
            Kind::Transaction => transaction(&rpc, net, &q.value).await,
            Kind::Wallet | Kind::Token => history(&rpc, net, q).await,
        }?
    };
    // Classification is optional. Never drop a transfer because a code lookup failed.
    let addresses = candidates(&page, q);
    if !addresses.is_empty() {
        let classify = async {
            if net.id == SOLANA {
                solana::classify(&rpc, &addresses, &mut page).await;
            } else {
                classify_evm(&rpc, &addresses, &mut page).await;
            }
        };
        let _ = tokio::time::timeout(std::time::Duration::from_secs(3), classify).await;
    }
    Ok(page)
}

fn candidates(page: &Page, q: &Query) -> Vec<String> {
    let mut counts = BTreeMap::<&str, usize>::new();
    for tx in &page.items {
        let mut seen = HashSet::new();
        for m in &tx.moves {
            for address in [&m.from, &m.to] {
                if seen.insert(address) {
                    *counts.entry(address).or_default() += 1;
                }
            }
        }
    }
    if q.kind == Kind::Wallet && !page.items.is_empty() {
        counts.insert(&q.value, usize::MAX);
    }
    let mut ranked: Vec<_> = counts.into_iter().collect();
    ranked.sort_by_key(|(_, n)| std::cmp::Reverse(*n));
    ranked
        .into_iter()
        .take(12)
        .map(|(s, _)| s.to_owned())
        .collect()
}

async fn classify_evm(rpc: &Rpc<'_>, addresses: &[String], page: &mut Page) {
    let params = addresses
        .iter()
        .map(|address| json!([address, "latest"]))
        .collect();
    let Ok(result) = rpc.batch("eth_getCode", params).await else {
        return;
    };
    for (address, value) in addresses.iter().zip(result) {
        let Some(code) = value.as_str().and_then(|s| s.strip_prefix("0x")) else {
            continue;
        };
        if !code.len().is_multiple_of(2) || !code.bytes().all(|c| c.is_ascii_hexdigit()) {
            continue;
        }
        // EIP-7702 delegates execution without turning the account into a contract.
        let role =
            if code.is_empty() || (code.len() == 46 && code[..6].eq_ignore_ascii_case("ef0100")) {
                Entity::Wallet
            } else {
                Entity::Contract
            };
        page.entities.insert(address.clone(), role);
    }
}

fn transfer_params(net: Network, q: &Query, side: &str) -> Value {
    let mut params = json!({
        "fromBlock":"0x0","toBlock":"latest","order":"desc","withMetadata":true,
        "excludeZeroValue":true,"maxCount":"0x10","category":["erc20"]
    });
    let mut native = vec!["external"];
    if net.internal {
        native.push("internal");
    }
    if q.kind == Kind::Token {
        params["contractAddresses"] = json!([q.value]);
    } else {
        params[if side == "in" {
            "toAddress"
        } else {
            "fromAddress"
        }] = json!(q.value);
        if let Some(t) = &q.trace {
            if t.backward {
                params["toBlock"] = json!(format!("0x{:x}", t.block));
            } else {
                params["fromBlock"] = json!(format!("0x{:x}", t.block));
                params["order"] = json!("asc");
            }
            if let Some(token) = &t.token {
                params["contractAddresses"] = json!([token]);
            } else {
                params["category"] = json!(native);
            }
        } else {
            native.push("erc20");
            params["category"] = json!(native);
        }
    }
    if let Some(key) = q.pages.as_ref().and_then(|p| p.get(side)) {
        params["pageKey"] = json!(key);
    }
    params
}

fn transfer(net: Network, row: &Value) -> Option<(Activity, Movement)> {
    let hash = row["hash"].as_str()?.to_ascii_lowercase();
    if !is_hex(&hash, 32) {
        return None;
    }
    let id = row["uniqueId"].as_str()?.to_string();
    let contract = &row["rawContract"];
    let raw = evm::uint(&contract["value"])?.to_string();
    let (token, symbol, decimals) = match row["category"].as_str()? {
        "erc20" => (
            Some(evm::address(&contract["address"])?),
            evm::symbol(&row["asset"]),
            evm::number(&contract["decimal"]).and_then(|d| d.try_into().ok()),
        ),
        "internal" | "external" => (None, net.native.into(), Some(18)),
        _ => return None,
    };
    let movement = Movement {
        id,
        from: evm::address(&row["from"])?,
        to: evm::address(&row["to"])?,
        token,
        symbol,
        raw,
        decimals,
        ceiling: None,
    };
    let time = Timestamp::Iso(row["metadata"]["blockTimestamp"].as_str()?.into());
    let item = evm::basic_activity(net, hash, evm::number(&row["blockNum"])?, time);
    Some((item, movement))
}

async fn history(rpc: &Rpc<'_>, net: Network, q: &Query) -> Result<Page> {
    let mut page = Page::default();
    let mut by_hash = BTreeMap::new();
    let mut seen = HashSet::new();
    let sides: &[&str] = match (q.kind, &q.trace) {
        (Kind::Token, _) => &["token"],
        (_, Some(t)) if t.backward => &["in"],
        (_, Some(_)) => &["out"],
        _ => &["in", "out"],
    };
    let mut error = None;
    let mut successful = false;
    for &side in sides {
        if q.pages.as_ref().is_some_and(|p| !p.contains_key(side)) {
            continue;
        }
        let params = transfer_params(net, q, side);
        let response = match rpc.call("alchemy_getAssetTransfers", json!([params])).await {
            Ok(data) => data,
            Err(e) => {
                error = Some(e);
                page.warn(&format!("Partial history ({side}). {e}"));
                continue;
            }
        };
        let rows = response["transfers"].as_array().ok_or(INVALID)?;
        successful = true;
        if let Some(key) = response["pageKey"].as_str().filter(|s| !s.is_empty()) {
            page.next.insert(side.into(), key.into());
        }
        for row in rows {
            let Some((item, movement)) = transfer(net, row) else {
                page.warn("Some incomplete transfers were skipped.");
                continue;
            };
            if movement.raw == "0" || !seen.insert((item.hash.clone(), movement.id.clone())) {
                continue;
            }
            if q.kind == Kind::Token && movement.token.as_ref() != Some(&q.value) {
                continue;
            }
            if q.kind == Kind::Wallet && movement.from != q.value && movement.to != q.value {
                continue;
            }
            by_hash
                .entry(item.hash.clone())
                .or_insert(item)
                .moves
                .push(movement);
        }
    }
    if !successful {
        return Err(error.unwrap_or("These page details do not match the search."));
    }
    let hashes: Vec<_> = by_hash.keys().cloned().collect();
    let receipts = rpc
        .batch(
            "eth_getTransactionReceipt",
            hashes.iter().map(|h| json!([h])).collect(),
        )
        .await
        .unwrap_or_default();
    for (i, mut item) in by_hash.into_values().enumerate() {
        if !receipts
            .get(i)
            .is_some_and(|r| evm::apply_receipt(&mut item, net, r))
        {
            page.warn("Some receipts are unavailable. Transaction types and order within a block may be incomplete.");
        }
        page.items.push(item);
    }
    Ok(page)
}

async fn transaction(rpc: &Rpc<'_>, net: Network, hash: &str) -> Result<Page> {
    let mut page = Page::default();
    let tx = rpc.call("eth_getTransactionByHash", json!([hash])).await?;
    if tx.is_null() {
        return Ok(page);
    }
    if tx["blockNumber"].is_null() {
        return Err("Transaction awaiting confirmation.");
    }
    let block = evm::number(&tx["blockNumber"]).ok_or(INVALID)?;
    let (receipt, header) = tokio::try_join!(
        rpc.call("eth_getTransactionReceipt", json!([hash])),
        rpc.call("eth_getBlockByNumber", json!([tx["blockNumber"], false]))
    )?;
    let time = Timestamp::Unix(evm::number(&header["timestamp"]).ok_or(INVALID)?);
    let mut item = evm::basic_activity(net, hash.to_owned(), block, time);
    if !tx["hash"]
        .as_str()
        .is_some_and(|s| s.eq_ignore_ascii_case(hash))
        || !evm::apply_receipt(&mut item, net, &receipt)
        || tx["blockHash"].is_null()
        || tx["blockHash"] != receipt["blockHash"]
        || header["hash"] != receipt["blockHash"]
    {
        return Err(INVALID);
    }
    if item.status == Status::Success {
        let raw = evm::uint(&tx["value"]).ok_or(INVALID)?.to_string();
        if raw != "0" {
            item.moves.push(Movement {
                id: "external".into(),
                from: item.caller.clone().ok_or(INVALID)?,
                to: item.target.clone().ok_or(INVALID)?,
                token: None,
                symbol: net.native.into(),
                raw,
                decimals: Some(18),
                ceiling: None,
            });
        }
        if net.internal {
            // A contract may send ETH without any top-level value (e.g. Ronin).
            // Restrict the indexer to this block, then verify every transaction hash.
            let block_transfers = rpc
                .call(
                    "alchemy_getAssetTransfers",
                    json!([{
                        "fromBlock":tx["blockNumber"],"toBlock":tx["blockNumber"],
                        "category":["internal"],"withMetadata":true,
                        "excludeZeroValue":true,"maxCount":"0x3e8"
                    }]),
                )
                .await;
            match block_transfers {
                Ok(v) if v["transfers"].is_array() => {
                    if v["pageKey"].as_str().is_some_and(|p| !p.is_empty()) {
                        page.warn("Busy block. Some internal transfers may be missing.");
                    }
                    for row in v["transfers"].as_array().unwrap() {
                        if row["category"] == "internal"
                            && let Some((source, m)) = transfer(net, row)
                            && source.hash == hash
                            && source.block == block
                            && m.raw != "0"
                            && !item.moves.iter().any(|other| other.id == m.id)
                        {
                            item.moves.push(m);
                        }
                    }
                }
                _ => page.warn("Internal transfers are unavailable for this transaction."),
            }
        } else {
            page.warn("This network has no index of internal transfers.");
        }
        let mut tokens = Vec::new();
        for log in receipt["logs"].as_array().ok_or(INVALID)? {
            if let Some(m) = evm::token_move(log) {
                if let Some(token) = &m.token
                    && !tokens.contains(token)
                    && tokens.len() < 32
                {
                    tokens.push(token.clone());
                }
                item.moves.push(m);
            }
        }
        let meta = rpc
            .batch(
                "alchemy_getTokenMetadata",
                tokens.iter().map(|t| json!([t])).collect(),
            )
            .await
            .unwrap_or_default();
        for m in &mut item.moves {
            let Some(token) = &m.token else {
                continue;
            };
            if let Some(v) = tokens
                .iter()
                .position(|t| t == token)
                .and_then(|i| meta.get(i))
            {
                m.decimals = v["decimals"].as_u64().and_then(|d| d.try_into().ok());
                m.symbol = evm::symbol(&v["symbol"]);
            }
            if m.decimals.is_none() {
                page.warn(
                    "Unknown decimal precision. Affected amounts are shown in raw contract units.",
                );
            }
        }
        if item.actions.is_empty()
            && let Some(to) = &item.target
            && item.moves.iter().all(|m| m.token.is_none())
        {
            match rpc
                .call("eth_getCode", json!([to, tx["blockNumber"]]))
                .await
            {
                Ok(code) if code.as_str().is_some_and(|v| v.len() > 2) => {
                    item.actions.push(Action {
                        kind: Operation::Contract,
                        address: to.clone(),
                        evidence: "Contract code at the observed block".into(),
                        bridge: None,
                    });
                }
                Err(_) => page.warn("Recipient code is unavailable for this block."),
                _ => {}
            }
        }
    }
    page.items.push(item);
    Ok(page)
}
