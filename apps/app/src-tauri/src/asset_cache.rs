use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::path::PathBuf;
use std::sync::Arc;
use tauri::{AppHandle, Manager};
use tokio::sync::Semaphore;

const PREFETCH_CONCURRENCY: usize = 6;

#[derive(Debug, Clone, Serialize)]
pub struct CacheStats {
    pub file_count: u64,
    pub total_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
pub struct PrefetchSummary {
    pub total: usize,
    pub downloaded: usize,
    pub skipped: usize,
    pub failed: usize,
}

enum PrefetchOutcome {
    Downloaded,
    Skipped,
    Failed,
}

fn cache_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let base = app
        .path()
        .app_cache_dir()
        .map_err(|e| format!("failed to resolve app cache dir: {e}"))?;
    Ok(base.join("assets"))
}

fn cache_key(url: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(url.as_bytes());
    let digest = hasher.finalize();
    let mut hex = String::with_capacity(digest.len() * 2);
    for byte in digest {
        use std::fmt::Write;
        let _ = write!(&mut hex, "{byte:02x}");
    }
    hex
}

fn mime_sidecar_path(dir: &std::path::Path, key: &str) -> PathBuf {
    dir.join(format!("{key}.mime"))
}

fn clean_content_type(header_val: &str) -> String {
    header_val
        .split(';')
        .next()
        .unwrap_or(header_val)
        .trim()
        .to_ascii_lowercase()
}

fn infer_mime(url: &str) -> &'static str {
    let without_query = url
        .split('?')
        .next()
        .unwrap_or(url)
        .split('#')
        .next()
        .unwrap_or(url);
    // Warframe PublicExport URLs append `!<hash>` after the file extension (e.g. `Ash.png!00_...`).
    let path = without_query
        .split('!')
        .next()
        .unwrap_or(without_query)
        .to_ascii_lowercase();
    if path.ends_with(".png") {
        "image/png"
    } else if path.ends_with(".webp") {
        "image/webp"
    } else if path.ends_with(".jpg") || path.ends_with(".jpeg") {
        "image/jpeg"
    } else if path.ends_with(".svg") {
        "image/svg+xml"
    } else if path.ends_with(".gif") {
        "image/gif"
    } else if path.ends_with(".json") {
        "application/json"
    } else {
        "application/octet-stream"
    }
}

/// Note: returning base64 `data:` URIs over IPC adds ~33% payload/heap overhead.
/// For large offline caches, a future improvement is serving cached bytes via a custom
/// Tauri protocol or `convertFileSrc` instead of encoding them into JS strings.
fn to_data_uri(mime: &str, bytes: &[u8]) -> String {
    let encoded = STANDARD.encode(bytes);
    format!("data:{mime};base64,{encoded}")
}

#[tauri::command]
pub async fn get_cached_asset(app: AppHandle, url: String) -> Result<String, String> {
    let dir = cache_dir(&app)?;
    tokio::fs::create_dir_all(&dir)
        .await
        .map_err(|e| format!("failed to create cache dir: {e}"))?;

    let key = cache_key(&url);
    let file_path = dir.join(&key);
    let sidecar_path = mime_sidecar_path(&dir, &key);
    let inferred = infer_mime(&url);

    if let Ok(bytes) = tokio::fs::read(&file_path).await {
        let cached_mime = tokio::fs::read_to_string(&sidecar_path)
            .await
            .ok()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());
        return Ok(to_data_uri(cached_mime.as_deref().unwrap_or(inferred), &bytes));
    }

    let response = reqwest::get(&url)
        .await
        .map_err(|e| format!("failed to download asset {url}: {e}"))?;

    if !response.status().is_success() {
        return Err(format!(
            "asset request failed with status {} for {url}",
            response.status()
        ));
    }

    let header_mime = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .map(clean_content_type)
        .filter(|s| !s.is_empty() && s != "application/octet-stream");

    let bytes = response
        .bytes()
        .await
        .map_err(|e| format!("failed to read asset bytes for {url}: {e}"))?;

    tokio::fs::write(&file_path, &bytes)
        .await
        .map_err(|e| format!("failed to write cached asset: {e}"))?;

    let final_mime = header_mime.as_deref().unwrap_or(inferred);
    let _ = tokio::fs::write(&sidecar_path, final_mime).await;
    Ok(to_data_uri(final_mime, &bytes))
}

#[tauri::command]
pub async fn get_cache_stats(app: AppHandle) -> Result<CacheStats, String> {
    let dir = cache_dir(&app)?;
    if !tokio::fs::try_exists(&dir).await.unwrap_or(false) {
        return Ok(CacheStats {
            file_count: 0,
            total_bytes: 0,
        });
    }

    let mut entries = tokio::fs::read_dir(&dir)
        .await
        .map_err(|e| format!("failed to read cache dir: {e}"))?;

    let mut file_count: u64 = 0;
    let mut total_bytes: u64 = 0;

    while let Some(entry) = entries
        .next_entry()
        .await
        .map_err(|e| format!("failed to iterate cache dir: {e}"))?
    {
        if let Ok(meta) = entry.metadata().await {
            if meta.is_file() {
                let is_sidecar = entry
                    .file_name()
                    .to_str()
                    .map(|n| n.ends_with(".mime"))
                    .unwrap_or(false);
                if !is_sidecar {
                    file_count += 1;
                    total_bytes += meta.len();
                }
            }
        }
    }

    Ok(CacheStats {
        file_count,
        total_bytes,
    })
}

#[tauri::command]
pub async fn clear_asset_cache(app: AppHandle) -> Result<(), String> {
    let dir = cache_dir(&app)?;
    if tokio::fs::try_exists(&dir).await.unwrap_or(false) {
        tokio::fs::remove_dir_all(&dir)
            .await
            .map_err(|e| format!("failed to remove cache dir: {e}"))?;
    }
    tokio::fs::create_dir_all(&dir)
        .await
        .map_err(|e| format!("failed to recreate cache dir: {e}"))?;
    Ok(())
}

#[tauri::command]
pub async fn prefetch_assets(
    app: AppHandle,
    urls: Vec<String>,
) -> Result<PrefetchSummary, String> {
    let total = urls.len();
    if total == 0 {
        return Ok(PrefetchSummary {
            total: 0,
            downloaded: 0,
            skipped: 0,
            failed: 0,
        });
    }

    let dir = cache_dir(&app)?;
    tokio::fs::create_dir_all(&dir)
        .await
        .map_err(|e| format!("failed to create cache dir: {e}"))?;

    let semaphore = Arc::new(Semaphore::new(PREFETCH_CONCURRENCY));
    let client = reqwest::Client::new();
    let mut handles = Vec::with_capacity(total);

    for url in urls {
        let permit = Arc::clone(&semaphore);
        let client = client.clone();
        let key = cache_key(&url);
        let file_path = dir.join(&key);
        let sidecar_path = mime_sidecar_path(&dir, &key);

        handles.push(tokio::spawn(async move {
            let Ok(_guard) = permit.acquire_owned().await else {
                return PrefetchOutcome::Failed;
            };

            if tokio::fs::try_exists(&file_path).await.unwrap_or(false) {
                return PrefetchOutcome::Skipped;
            }

            let response = match client.get(&url).send().await {
                Ok(resp) if resp.status().is_success() => resp,
                _ => return PrefetchOutcome::Failed,
            };

            let header_mime = response
                .headers()
                .get(reqwest::header::CONTENT_TYPE)
                .and_then(|v| v.to_str().ok())
                .map(clean_content_type)
                .filter(|s| !s.is_empty() && s != "application/octet-stream");

            let bytes = match response.bytes().await {
                Ok(b) => b,
                Err(_) => return PrefetchOutcome::Failed,
            };

            match tokio::fs::write(&file_path, &bytes).await {
                Ok(()) => {
                    if let Some(mime) = header_mime {
                        let _ = tokio::fs::write(&sidecar_path, mime).await;
                    }
                    PrefetchOutcome::Downloaded
                }
                Err(_) => PrefetchOutcome::Failed,
            }
        }));
    }

    let mut downloaded = 0usize;
    let mut skipped = 0usize;
    let mut failed = 0usize;

    for handle in handles {
        match handle.await {
            Ok(PrefetchOutcome::Downloaded) => downloaded += 1,
            Ok(PrefetchOutcome::Skipped) => skipped += 1,
            Ok(PrefetchOutcome::Failed) | Err(_) => failed += 1,
        }
    }

    Ok(PrefetchSummary {
        total,
        downloaded,
        skipped,
        failed,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn infer_mime_strips_warframe_hash_and_query() {
        assert_eq!(
            infer_mime(
                "https://content.warframe.com/PublicExport/Lotus/Interface/Icons/StoreIcons/Warframes/Ash.png!00_cSA7QDlPciC88gEa2uhekQ"
            ),
            "image/png"
        );
        assert_eq!(
            infer_mime("http://127.0.0.1:18765/art.png!00_hash?fresh=1#frag"),
            "image/png"
        );
        assert_eq!(
            infer_mime("https://content.warframe.com/PublicExport/Lotus/Cards/Mod.JPG!00_abc"),
            "image/jpeg"
        );
        assert_eq!(infer_mime("https://example.com/icon.webp?v=2"), "image/webp");
        assert_eq!(infer_mime("https://example.com/unknown"), "application/octet-stream");
    }

    #[test]
    fn clean_content_type_strips_charset() {
        assert_eq!(clean_content_type("image/png; charset=utf-8"), "image/png");
        assert_eq!(clean_content_type("  IMAGE/JPEG "), "image/jpeg");
    }
}
