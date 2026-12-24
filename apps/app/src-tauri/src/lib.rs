mod asset_cache;
mod market;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![
            asset_cache::get_cached_asset,
            asset_cache::get_cache_stats,
            asset_cache::clear_asset_cache,
            asset_cache::prefetch_assets,
            market::fetch_market_snapshot,
            market::fetch_market_prices,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
