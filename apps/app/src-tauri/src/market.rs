use reqwest::header::{ACCEPT, HeaderValue};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap};
use std::sync::OnceLock;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tokio::sync::Mutex;

const WFM_API_BASE: &str = "https://api.warframe.market/v2/orders/item";
const USER_AGENT: &str = "warframe-builder/0.2.1";
const MIN_INTERVAL: Duration = Duration::from_millis(350);
const REQUEST_TIMEOUT: Duration = Duration::from_secs(15);
const RETRY_BACKOFF: Duration = Duration::from_millis(1000);
const MAX_SLUG_LEN: usize = 128;

const ALLOWED_SNAPSHOT_PREFIXES: &[&str] = &[
    "https://raw.githubusercontent.com/ak1m1tsu/warframe-builder/",
    "https://cdn.jsdelivr.net/gh/ak1m1tsu/warframe-builder@",
];

static HTTP_CLIENT: OnceLock<Result<reqwest::Client, String>> = OnceLock::new();
static RATE_LIMITER: OnceLock<Mutex<Option<Instant>>> = OnceLock::new();

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MarketPriceRequest {
    pub slug: String,
    pub target_rank: Option<u32>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MarketPriceResult {
    pub slug: String,
    pub price: Option<u32>,
    pub sample_count: u32,
    pub used_rank: Option<u32>,
    pub is_fallback_rank: bool,
    pub ranks: Option<BTreeMap<String, u32>>,
    pub rank_samples: Option<BTreeMap<String, u32>>,
    pub fetched_at: u64,
    pub error: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct WfmOrdersResponse {
    #[allow(dead_code)]
    api_version: Option<String>,
    data: Option<Vec<WfmOrder>>,
    error: Option<serde_json::Value>,
}

#[derive(Debug, Clone, Deserialize)]
struct WfmOrder {
    #[serde(rename = "type")]
    order_type: String,
    platinum: u32,
    rank: Option<u32>,
    visible: Option<bool>,
    user: Option<WfmUser>,
}

#[derive(Debug, Clone, Deserialize)]
struct WfmUser {
    status: Option<String>,
}

fn now_epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis().min(u128::from(u64::MAX)) as u64)
        .unwrap_or(0)
}

fn error_result(slug: &str, fetched_at: u64, error: String) -> MarketPriceResult {
    MarketPriceResult {
        slug: slug.to_string(),
        price: None,
        sample_count: 0,
        used_rank: None,
        is_fallback_rank: false,
        ranks: None,
        rank_samples: None,
        fetched_at,
        error: Some(error),
    }
}

fn http_client() -> Result<&'static reqwest::Client, String> {
    match HTTP_CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .timeout(REQUEST_TIMEOUT)
            .user_agent(USER_AGENT)
            .build()
            .map_err(|e| format!("failed to build HTTP client: {e}"))
    }) {
        Ok(client) => Ok(client),
        Err(err) => Err(err.clone()),
    }
}

async fn sleep_blocking(duration: Duration) {
    if !duration.is_zero() {
        let _ = tokio::task::spawn_blocking(move || std::thread::sleep(duration)).await;
    }
}

async fn wait_rate_limit() {
    let slot = RATE_LIMITER.get_or_init(|| Mutex::new(None));
    let wait = {
        let mut guard = slot.lock().await;
        let now = Instant::now();
        let next_allowed = match *guard {
            Some(last) => last + MIN_INTERVAL,
            None => now,
        };
        let wait = next_allowed.saturating_duration_since(now);
        *guard = Some(now + wait);
        wait
    };
    sleep_blocking(wait).await;
}

pub(crate) fn is_valid_slug(slug: &str) -> bool {
    !slug.is_empty()
        && slug.len() <= MAX_SLUG_LEN
        && slug
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_')
}

pub(crate) fn is_allowed_snapshot_url(url: &str) -> bool {
    if !ALLOWED_SNAPSHOT_PREFIXES
        .iter()
        .any(|prefix| url.starts_with(prefix))
    {
        return false;
    }
    if url.contains("..")
        || url.contains('\\')
        || url
            .bytes()
            .any(|b| b.is_ascii_control() || b.is_ascii_whitespace())
    {
        return false;
    }
    true
}

fn filter_ingame_sell_orders(orders: &[WfmOrder]) -> Vec<&WfmOrder> {
    orders
        .iter()
        .filter(|order| {
            order.order_type == "sell"
                && order.visible.unwrap_or(true)
                && order
                    .user
                    .as_ref()
                    .and_then(|u| u.status.as_deref())
                    == Some("ingame")
                && order.platinum > 0
        })
        .collect()
}

fn median_lowest_five(prices: &mut [u32]) -> Option<(u32, u32)> {
    if prices.is_empty() {
        return None;
    }
    prices.sort_unstable();
    let slice = &prices[..prices.len().min(5)];
    let n = slice.len();
    let median = if n % 2 == 1 {
        slice[n / 2]
    } else {
        let a = u64::from(slice[n / 2 - 1]);
        let b = u64::from(slice[n / 2]);
        ((a + b + 1) / 2) as u32
    };
    Some((median, n as u32))
}

fn compute_price_result(
    slug: &str,
    orders: &[WfmOrder],
    target_rank: Option<u32>,
    fetched_at: u64,
) -> MarketPriceResult {
    let filtered = filter_ingame_sell_orders(orders);
    if filtered.is_empty() {
        return MarketPriceResult {
            slug: slug.to_string(),
            price: None,
            sample_count: 0,
            used_rank: None,
            is_fallback_rank: false,
            ranks: None,
            rank_samples: None,
            fetched_at,
            error: None,
        };
    }

    let has_rank_field = orders.iter().any(|o| o.rank.is_some());
    if target_rank.is_none() && !has_rank_field {
        let mut prices: Vec<u32> = filtered.iter().map(|o| o.platinum).collect();
        let (price, sample_count) = match median_lowest_five(&mut prices) {
            Some((p, c)) => (Some(p), c),
            None => (None, 0),
        };
        return MarketPriceResult {
            slug: slug.to_string(),
            price,
            sample_count,
            used_rank: None,
            is_fallback_rank: false,
            ranks: None,
            rank_samples: None,
            fetched_at,
            error: None,
        };
    }

    let mut grouped: BTreeMap<u32, Vec<u32>> = BTreeMap::new();
    for order in filtered {
        grouped
            .entry(order.rank.unwrap_or(0))
            .or_default()
            .push(order.platinum);
    }

    let mut ranks: BTreeMap<String, u32> = BTreeMap::new();
    let mut rank_samples: BTreeMap<String, u32> = BTreeMap::new();
    for (rank, mut prices) in grouped.clone() {
        if let Some((median, count)) = median_lowest_five(&mut prices) {
            let key = rank.to_string();
            ranks.insert(key.clone(), median);
            rank_samples.insert(key, count);
        }
    }

    let (used_rank, is_fallback_rank) = match target_rank {
        Some(target) => {
            if grouped.contains_key(&target) {
                (target, false)
            } else {
                let mut best: Option<u32> = None;
                for &r in grouped.keys() {
                    match best {
                        None => best = Some(r),
                        Some(current) if r.abs_diff(target) < current.abs_diff(target) => {
                            best = Some(r);
                        }
                        _ => {}
                    }
                }
                let chosen = best.unwrap_or(0);
                (chosen, chosen != target)
            }
        }
        None => {
            let chosen = if grouped.contains_key(&0) {
                0
            } else {
                *grouped.keys().next().unwrap_or(&0)
            };
            (chosen, false)
        }
    };

    let used_key = used_rank.to_string();
    let price = ranks.get(&used_key).copied();
    let sample_count = rank_samples.get(&used_key).copied().unwrap_or(0);

    MarketPriceResult {
        slug: slug.to_string(),
        price,
        sample_count,
        used_rank: Some(used_rank),
        is_fallback_rank,
        ranks: Some(ranks),
        rank_samples: Some(rank_samples),
        fetched_at,
        error: None,
    }
}

fn should_retry_status(status: reqwest::StatusCode) -> bool {
    status == reqwest::StatusCode::TOO_MANY_REQUESTS || status.is_server_error()
}

async fn fetch_orders_once(client: &reqwest::Client, url: &str) -> Result<Vec<WfmOrder>, (String, bool)> {
    wait_rate_limit().await;

    let response = client
        .get(url)
        .header("Platform", HeaderValue::from_static("pc"))
        .header("Language", HeaderValue::from_static("en"))
        .header(ACCEPT, HeaderValue::from_static("application/json"))
        .send()
        .await
        .map_err(|e| (format!("request failed: {e}"), false))?;

    let status = response.status();
    if !status.is_success() {
        return Err((format!("http status {status}"), should_retry_status(status)));
    }

    let bytes = response
        .bytes()
        .await
        .map_err(|e| (format!("failed to read response body: {e}"), false))?;

    let parsed: WfmOrdersResponse = serde_json::from_slice(&bytes)
        .map_err(|e| (format!("failed to parse market response: {e}"), false))?;

    if let Some(err) = parsed.error {
        return Err((format!("api error: {err}"), false));
    }

    Ok(parsed.data.unwrap_or_default())
}

async fn fetch_orders_for_slug(client: &reqwest::Client, slug: &str) -> Result<Vec<WfmOrder>, String> {
    let url = format!("{WFM_API_BASE}/{slug}");
    match fetch_orders_once(client, &url).await {
        Ok(orders) => Ok(orders),
        Err((_err, true)) => {
            sleep_blocking(RETRY_BACKOFF).await;
            fetch_orders_once(client, &url).await.map_err(|(e, _)| e)
        }
        Err((err, false)) => Err(err),
    }
}

#[tauri::command]
pub async fn fetch_market_snapshot(url: String) -> Result<String, String> {
    if !is_allowed_snapshot_url(&url) {
        return Err(format!("snapshot URL is not allowed: {url}"));
    }

    let client = http_client()?;
    let response = client
        .get(&url)
        .header(ACCEPT, HeaderValue::from_static("application/json"))
        .send()
        .await
        .map_err(|e| format!("failed to fetch market snapshot: {e}"))?;

    let status = response.status();
    if !status.is_success() {
        return Err(format!("market snapshot request failed with status {status}"));
    }

    let bytes = response
        .bytes()
        .await
        .map_err(|e| format!("failed to read market snapshot body: {e}"))?;

    String::from_utf8(bytes.to_vec())
        .map_err(|e| format!("market snapshot is not valid UTF-8: {e}"))
}

#[tauri::command]
pub async fn fetch_market_prices(
    requests: Vec<MarketPriceRequest>,
) -> Result<Vec<MarketPriceResult>, String> {
    if requests.is_empty() {
        return Ok(Vec::new());
    }

    let client = http_client()?;
    let mut cache: HashMap<String, (Result<Vec<WfmOrder>, String>, u64)> = HashMap::new();

    for req in &requests {
        if !is_valid_slug(&req.slug) || cache.contains_key(&req.slug) {
            continue;
        }
        let orders = fetch_orders_for_slug(client, &req.slug).await;
        let fetched_at = now_epoch_ms();
        cache.insert(req.slug.clone(), (orders, fetched_at));
    }

    let results = requests
        .into_iter()
        .map(|req| {
            if !is_valid_slug(&req.slug) {
                return error_result(&req.slug, now_epoch_ms(), "invalid slug".to_string());
            }
            match cache.get(&req.slug) {
                Some((Ok(orders), fetched_at)) => {
                    compute_price_result(&req.slug, orders, req.target_rank, *fetched_at)
                }
                Some((Err(err), fetched_at)) => error_result(&req.slug, *fetched_at, err.clone()),
                None => error_result(
                    &req.slug,
                    now_epoch_ms(),
                    "missing fetched result".to_string(),
                ),
            }
        })
        .collect();

    Ok(results)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_order(
        order_type: &str,
        platinum: u32,
        rank: Option<u32>,
        visible: Option<bool>,
        status: Option<&str>,
    ) -> WfmOrder {
        WfmOrder {
            order_type: order_type.to_string(),
            platinum,
            rank,
            visible,
            user: status.map(|s| WfmUser {
                status: Some(s.to_string()),
            }),
        }
    }

    #[test]
    fn median_lowest_five_handles_counts_and_rounding() {
        let mut empty: Vec<u32> = vec![];
        assert_eq!(median_lowest_five(&mut empty), None);

        let mut one = vec![42];
        assert_eq!(median_lowest_five(&mut one), Some((42, 1)));

        // (10 + 11) / 2 = 10.5 -> rounds up to 11
        let mut two_round_up = vec![11, 10];
        assert_eq!(median_lowest_five(&mut two_round_up), Some((11, 2)));

        let mut two_exact = vec![20, 10];
        assert_eq!(median_lowest_five(&mut two_exact), Some((15, 2)));

        let mut three = vec![30, 10, 20];
        assert_eq!(median_lowest_five(&mut three), Some((20, 3)));

        // Lowest four sorted: [10, 11, 12, 15] -> (11 + 12 + 1) / 2 = 12
        let mut four = vec![15, 10, 12, 11];
        assert_eq!(median_lowest_five(&mut four), Some((12, 4)));

        // Unsorted 5: [5, 10, 15, 20, 25] -> 15
        let mut five = vec![25, 10, 20, 5, 15];
        assert_eq!(median_lowest_five(&mut five), Some((15, 5)));

        // Unsorted 7: lowest 5 are [10, 12, 14, 16, 18] -> 14
        let mut seven = vec![100, 18, 12, 50, 10, 16, 14];
        assert_eq!(median_lowest_five(&mut seven), Some((14, 5)));
    }

    #[test]
    fn filter_ingame_sell_orders_is_strict() {
        let orders = vec![
            make_order("sell", 50, None, Some(true), Some("ingame")),
            make_order("sell", 40, None, None, Some("ingame")), // omitted visible defaults to true
            make_order("sell", 10, None, Some(true), Some("online")),
            make_order("sell", 10, None, Some(true), Some("offline")),
            make_order("buy", 50, None, Some(true), Some("ingame")),
            make_order("sell", 50, None, Some(false), Some("ingame")),
            make_order("sell", 0, None, Some(true), Some("ingame")),
            make_order("sell", 50, None, Some(true), None), // missing user
            WfmOrder {
                order_type: "sell".to_string(),
                platinum: 50,
                rank: None,
                visible: Some(true),
                user: Some(WfmUser { status: None }),
            },
        ];

        let filtered = filter_ingame_sell_orders(&orders);
        let prices: Vec<u32> = filtered.iter().map(|o| o.platinum).collect();
        assert_eq!(prices, vec![50, 40]);
    }

    #[test]
    fn compute_price_result_flat_item() {
        let orders = vec![
            make_order("sell", 90, None, Some(true), Some("ingame")),
            make_order("sell", 70, None, Some(true), Some("ingame")),
            make_order("sell", 80, None, Some(true), Some("ingame")),
            make_order("sell", 10, None, Some(true), Some("online")),
        ];
        let result = compute_price_result("ash_prime_set", &orders, None, 1234);
        assert_eq!(result.slug, "ash_prime_set");
        assert_eq!(result.price, Some(80));
        assert_eq!(result.sample_count, 3);
        assert_eq!(result.used_rank, None);
        assert!(!result.is_fallback_rank);
        assert_eq!(result.ranks, None);
        assert_eq!(result.rank_samples, None);
        assert_eq!(result.fetched_at, 1234);
        assert_eq!(result.error, None);
    }

    #[test]
    fn compute_price_result_ranked_exact_and_fallbacks() {
        let orders = vec![
            make_order("sell", 20, Some(0), Some(true), Some("ingame")),
            make_order("sell", 24, Some(0), Some(true), Some("ingame")),
            make_order("sell", 40, Some(3), Some(true), Some("ingame")),
            make_order("sell", 100, Some(7), Some(true), Some("ingame")),
            make_order("sell", 120, Some(10), Some(true), Some("ingame")),
        ];

        // Exact match
        let exact = compute_price_result("blind_rage", &orders, Some(7), 1);
        assert_eq!(exact.price, Some(100));
        assert_eq!(exact.sample_count, 1);
        assert_eq!(exact.used_rank, Some(7));
        assert!(!exact.is_fallback_rank);
        assert_eq!(
            exact.ranks,
            Some(BTreeMap::from([
                ("0".to_string(), 22),
                ("3".to_string(), 40),
                ("7".to_string(), 100),
                ("10".to_string(), 120),
            ]))
        );
        assert_eq!(
            exact.rank_samples,
            Some(BTreeMap::from([
                ("0".to_string(), 2),
                ("3".to_string(), 1),
                ("7".to_string(), 1),
                ("10".to_string(), 1),
            ]))
        );

        // Nearest lower (target 4 -> distance 1 to 3 vs 3 to 7)
        let lower = compute_price_result("blind_rage", &orders, Some(4), 1);
        assert_eq!(lower.used_rank, Some(3));
        assert_eq!(lower.price, Some(40));
        assert!(lower.is_fallback_rank);

        // Nearest higher (target 6 -> distance 1 to 7 vs 3 to 3)
        let higher = compute_price_result("blind_rage", &orders, Some(6), 1);
        assert_eq!(higher.used_rank, Some(7));
        assert_eq!(higher.price, Some(100));
        assert!(higher.is_fallback_rank);

        // Equidistant tie-break prefers lower (target 5 -> distance 2 to 3 and 2 to 7)
        let tie = compute_price_result("blind_rage", &orders, Some(5), 1);
        assert_eq!(tie.used_rank, Some(3));
        assert_eq!(tie.price, Some(40));
        assert!(tie.is_fallback_rank);

        // Target None on ranked item picks rank 0 with is_fallback_rank = false
        let no_target = compute_price_result("blind_rage", &orders, None, 1);
        assert_eq!(no_target.used_rank, Some(0));
        assert_eq!(no_target.price, Some(22));
        assert!(!no_target.is_fallback_rank);
    }

    #[test]
    fn compute_price_result_fallback_to_r0_and_empty_ingame() {
        let r0_only = vec![make_order("sell", 15, Some(0), Some(true), Some("ingame"))];
        let fallback = compute_price_result("serration", &r0_only, Some(10), 99);
        assert_eq!(fallback.price, Some(15));
        assert_eq!(fallback.sample_count, 1);
        assert_eq!(fallback.used_rank, Some(0));
        assert!(fallback.is_fallback_rank);

        let only_online = vec![make_order("sell", 15, Some(10), Some(true), Some("online"))];
        let empty = compute_price_result("serration", &only_online, Some(10), 99);
        assert_eq!(empty.price, None);
        assert_eq!(empty.sample_count, 0);
        assert_eq!(empty.used_rank, None);
        assert!(!empty.is_fallback_rank);
        assert_eq!(empty.ranks, None);
        assert_eq!(empty.rank_samples, None);
        assert_eq!(empty.error, None);
    }

    #[test]
    fn slug_and_snapshot_url_validation() {
        assert!(is_valid_slug("ash_prime_set"));
        assert!(is_valid_slug("arcane_energize"));
        assert!(is_valid_slug("a1_b2"));

        assert!(!is_valid_slug(""));
        assert!(!is_valid_slug("Ash_Prime"));
        assert!(!is_valid_slug("../secret"));
        assert!(!is_valid_slug("ash?foo=bar"));
        assert!(!is_valid_slug("ash-prime"));
        assert!(!is_valid_slug("ash prime"));
        assert!(!is_valid_slug(&"a".repeat(129)));

        assert!(is_allowed_snapshot_url(
            "https://raw.githubusercontent.com/ak1m1tsu/warframe-builder/market-data/prices.json"
        ));
        assert!(is_allowed_snapshot_url(
            "https://cdn.jsdelivr.net/gh/ak1m1tsu/warframe-builder@market-data/prices.json"
        ));

        assert!(!is_allowed_snapshot_url("https://evil.example/prices.json"));
        assert!(!is_allowed_snapshot_url(
            "https://raw.githubusercontent.com/other/warframe-builder/main/prices.json"
        ));
        assert!(!is_allowed_snapshot_url(
            "https://raw.githubusercontent.com/ak1m1tsu/warframe-builder/../other/prices.json"
        ));
        assert!(!is_allowed_snapshot_url(
            "http://raw.githubusercontent.com/ak1m1tsu/warframe-builder/main/prices.json"
        ));
    }

    #[test]
    fn deserializes_real_wfm_v2_envelope() {
        let json = r#"{
            "apiVersion": "0.25.0",
            "data": [
                {
                    "id": "abc123",
                    "type": "sell",
                    "platinum": 45,
                    "quantity": 1,
                    "rank": 10,
                    "visible": true,
                    "user": { "status": "ingame", "platform": "pc" }
                },
                {
                    "id": "def456",
                    "type": "sell",
                    "platinum": 120,
                    "quantity": 2,
                    "user": { "status": "online", "platform": "pc" }
                }
            ],
            "error": null
        }"#;

        let parsed: WfmOrdersResponse = serde_json::from_str(json).expect("valid v2 envelope");
        assert_eq!(parsed.api_version.as_deref(), Some("0.25.0"));
        assert!(parsed.error.is_none());
        let orders = parsed.data.expect("orders present");
        assert_eq!(orders.len(), 2);

        let result = compute_price_result("blind_rage", &orders, Some(10), 5000);
        assert_eq!(result.price, Some(45));
        assert_eq!(result.sample_count, 1);
        assert_eq!(result.used_rank, Some(10));
        assert!(!result.is_fallback_rank);
    }
}
