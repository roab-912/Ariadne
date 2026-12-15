mod alchemy;
mod cases;
mod demo;
mod domain;
mod evm;
mod flow;

#[cfg(test)]
mod tests;

use std::time::{Duration, SystemTime, UNIX_EPOCH};

use axum::{
    Json, Router,
    extract::{DefaultBodyLimit, Request, State},
    http::{StatusCode, header},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use domain::{NETWORKS, Query};
use reqwest::Client;
use serde_json::{Value, json};

#[derive(Clone)]
struct App {
    client: Client,
    sample_time: u64,
}

async fn config() -> Json<Value> {
    Json(
        json!({"networks":NETWORKS,"solanaId":domain::SOLANA,"cases":*cases::CASES,"examples":{
            "solana":{"wallet":demo::sol_key(1),"token":domain::SOL_USDC,"transaction":demo::sol_signature(3),"split":demo::sol_signature(3)},
            "wallet":demo::WALLET, "token":demo::USDC,"transaction":demo::hash(1),"split":demo::hash(32)
        }}),
    )
}

fn error(status: StatusCode, message: &str) -> Response {
    (status, Json(json!({"message":message}))).into_response()
}

async fn activity(State(app): State<App>, Json(mut q): Json<Query>) -> Response {
    let net = match q.validate() {
        Ok(net) => net,
        Err(e) => return error(StatusCode::BAD_REQUEST, e),
    };
    let mut page = if let Some(case) = q.case_id.as_deref().and_then(cases::find) {
        case.load(&q)
    } else if q.demo {
        demo::load(&q, app.sample_time)
    } else {
        match tokio::time::timeout(Duration::from_secs(40), alchemy::load(&app.client, net, &q))
            .await
        {
            Ok(Ok(page)) => page,
            Ok(Err(e)) => return error(StatusCode::BAD_GATEWAY, e),
            Err(_) => {
                return error(
                    StatusCode::GATEWAY_TIMEOUT,
                    "Request timed out. Try searching a single network.",
                );
            }
        }
    };
    page.restrict(&q);
    Json(page).into_response()
}

async fn branches(State(app): State<App>, Json(mut q): Json<Query>) -> Response {
    let net = match q.validate() {
        Ok(net) => net,
        Err(e) => return error(StatusCode::BAD_REQUEST, e),
    };
    if q.trace.is_none() || q.trace.as_ref().is_some_and(|t| t.backward) || q.pages.is_some() {
        return error(StatusCode::BAD_REQUEST, "Select a transfer to follow.");
    }
    match tokio::time::timeout(
        Duration::from_secs(60),
        flow::follow(&app.client, net, q, app.sample_time),
    )
    .await
    {
        Ok(Ok(flow)) => Json(flow).into_response(),
        Ok(Err(e)) => error(StatusCode::BAD_GATEWAY, e),
        Err(_) => error(
            StatusCode::GATEWAY_TIMEOUT,
            "The calculation took more than a minute. Try again later.",
        ),
    }
}

async fn headers(req: Request, next: Next) -> Response {
    let mut response = next.run(req).await;
    let headers = response.headers_mut();
    headers.insert(header::CONTENT_SECURITY_POLICY,
        "default-src 'self'; connect-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'".parse().unwrap());
    headers.insert(header::X_CONTENT_TYPE_OPTIONS, "nosniff".parse().unwrap());
    headers.insert(header::REFERRER_POLICY, "no-referrer".parse().unwrap());
    headers.insert(header::CACHE_CONTROL, "no-store".parse().unwrap());
    response
}

macro_rules! asset {
    ($mime:literal,$path:literal) => {
        get(|| async {
            (
                [(header::CONTENT_TYPE, $mime)],
                include_bytes!(concat!("../web/", $path)).as_slice(),
            )
        })
    };
}

fn setup_tls() {
    // ring builds with the standard Rust/MSVC tools and lacks post-quantum groups.
    #[allow(deprecated)]
    let _ = rustls::crypto::ring::default_provider().install_default();
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    setup_tls();
    let client = Client::builder()
        .https_only(true)
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(Duration::from_secs(6))
        .timeout(Duration::from_secs(15))
        .build()?;
    let state = App {
        client,
        sample_time: SystemTime::now().duration_since(UNIX_EPOCH)?.as_secs(),
    };
    let router = Router::new()
        .route("/", asset!("text/html; charset=utf-8", "index.html"))
        .route("/style.css", asset!("text/css; charset=utf-8", "style.css"))
        .route(
            "/app.js",
            asset!("text/javascript; charset=utf-8", "app.js"),
        )
        .route(
            "/graphics.js",
            asset!("text/javascript; charset=utf-8", "graphics.js"),
        )
        .route(
            "/feed.js",
            asset!("text/javascript; charset=utf-8", "feed.js"),
        )
        .route(
            "/branches.js",
            asset!("text/javascript; charset=utf-8", "branches.js"),
        )
        .route(
            "/report.js",
            asset!("text/javascript; charset=utf-8", "report.js"),
        )
        .route(
            "/pdf.js",
            asset!("text/javascript; charset=utf-8", "pdf.js"),
        )
        .route(
            "/jspdf.umd.min.js",
            asset!("text/javascript; charset=utf-8", "assets/jspdf.umd.min.js"),
        )
        .route(
            "/inter-regular.ttf",
            asset!("font/ttf", "assets/inter-regular.ttf"),
        )
        .route(
            "/inter-bold.ttf",
            asset!("font/ttf", "assets/inter-bold.ttf"),
        )
        .route("/inter.woff2", asset!("font/woff2", "assets/inter.woff2"))
        .route(
            "/logos.json",
            asset!("application/json", "assets/logos.json"),
        )
        .route("/api/config", get(config))
        .route("/api/activity", post(activity))
        .route("/api/flow", post(branches))
        .layer(DefaultBodyLimit::max(8192))
        .layer(middleware::from_fn(headers))
        .with_state(state);
    let listener = tokio::net::TcpListener::bind("127.0.0.1:8787").await?;
    println!("Ariadne  →  http://{}/", listener.local_addr()?);
    axum::serve(listener, router).await?;
    Ok(())
}
