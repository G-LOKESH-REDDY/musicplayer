use base64::{engine::general_purpose::STANDARD, Engine as _};
use lofty::file::AudioFile;
use lofty::prelude::{Accessor, TaggedFileExt};
use lofty::tag::ItemKey;
use serde::Serialize;
use std::path::{Path, PathBuf};
use tauri::window::{Color, Effect, EffectsBuilder};
use tauri::Manager;
use walkdir::WalkDir;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrackMetadata {
    pub path: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub folder_name: String,
    pub duration_secs: u64,
    pub cover_data_url: Option<String>,
    pub lyrics: Option<String>,
}

const AUDIO_EXTENSIONS: &[&str] = &["mp3", "wav", "flac", "ogg", "m4a", "aac", "opus"];

fn is_audio_file(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|ext| AUDIO_EXTENSIONS.contains(&ext.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

fn extract_metadata(path: &Path) -> TrackMetadata {
    let fallback_title = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("Unknown Track")
        .to_string();

    let mut title = fallback_title;
    let mut artist = String::from("Unknown Artist");
    let mut album = String::from("Local Library");
    let mut duration_secs: u64 = 0;
    let mut cover_data_url: Option<String> = None;
    let mut lyrics: Option<String> = None;

    if let Ok(tagged_file) = lofty::read_from_path(path) {
        duration_secs = tagged_file.properties().duration().as_secs();

        if let Some(tag) = tagged_file
            .primary_tag()
            .or_else(|| tagged_file.first_tag())
        {
            if let Some(t) = tag.title() {
                if !t.trim().is_empty() {
                    title = t.trim().to_string();
                }
            }
            if let Some(a) = tag.artist() {
                if !a.trim().is_empty() {
                    artist = a.trim().to_string();
                }
            }
            if let Some(al) = tag.album() {
                if !al.trim().is_empty() {
                    album = al.trim().to_string();
                }
            }
            if let Some(lyr) = tag.get_string(&ItemKey::Lyrics) {
                if !lyr.trim().is_empty() {
                    lyrics = Some(lyr.trim().to_string());
                }
            }
            if let Some(pic) = tag.pictures().first() {
                let mime = pic
                    .mime_type()
                    .map(|m| m.as_str())
                    .unwrap_or("image/jpeg");
                let encoded = STANDARD.encode(pic.data());
                cover_data_url = Some(format!("data:{};base64,{}", mime, encoded));
            }
        }

        if lyrics.is_none() {
            for tag in tagged_file.tags() {
                if let Some(lyr) = tag.get_string(&ItemKey::Lyrics) {
                    if !lyr.trim().is_empty() {
                        lyrics = Some(lyr.trim().to_string());
                        break;
                    }
                }
            }
        }
    }

    if lyrics.is_none() {
        let lrc_path = path.with_extension("lrc");
        if lrc_path.is_file() {
            if let Ok(raw_lrc) = std::fs::read_to_string(&lrc_path) {
                if !raw_lrc.trim().is_empty() {
                    lyrics = Some(raw_lrc.trim().to_string());
                }
            }
        }
    }

    let folder_name = path
        .parent()
        .and_then(|p| p.file_name())
        .and_then(|s| s.to_str())
        .unwrap_or("Local Music")
        .to_string();

    TrackMetadata {
        path: path.to_string_lossy().to_string(),
        title,
        artist,
        album,
        folder_name,
        duration_secs,
        cover_data_url,
        lyrics,
    }
}

#[tauri::command]
fn scan_default_music_dirs() -> Vec<TrackMetadata> {
    let mut dirs_to_scan = Vec::new();
    if let Ok(home) = std::env::var("USERPROFILE") {
        let home_path = PathBuf::from(home);
        for sub in ["Music", "Downloads"] {
            let candidate = home_path.join(sub);
            if candidate.exists() {
                dirs_to_scan.push(candidate.to_string_lossy().to_string());
            }
        }
    }
    let d_music = PathBuf::from("D:\\Music");
    if d_music.exists() {
        dirs_to_scan.push(d_music.to_string_lossy().to_string());
    }
    scan_audio_paths(dirs_to_scan)
}

#[tauri::command]
fn scan_audio_paths(paths: Vec<String>) -> Vec<TrackMetadata> {
    let mut results = Vec::new();
    for raw in paths {
        let p = PathBuf::from(&raw);
        if p.is_file() && is_audio_file(&p) {
            results.push(extract_metadata(&p));
        } else if p.is_dir() {
            for entry in WalkDir::new(&p)
                .follow_links(false)
                .max_depth(6)
                .into_iter()
                .filter_map(|e| e.ok())
            {
                let ep = entry.path();
                if ep.is_file() && is_audio_file(ep) {
                    results.push(extract_metadata(ep));
                }
            }
        }
    }
    results
}

fn apply_native_backdrop(window: &tauri::WebviewWindow, blur_px: u32, opacity_pct: u32) {
    #[cfg(target_os = "windows")]
    {
        if blur_px == 0 || opacity_pct >= 100 {
            let _ = window.set_effects(None);
            return;
        }

        let tint_alpha = ((opacity_pct.min(99) as f32 / 100.0) * 215.0).round() as u8;
        let effect = EffectsBuilder::new()
            .effect(Effect::Acrylic)
            .color(Color(0, 0, 0, tint_alpha))
            .build();
        let _ = window.set_effects(Some(effect));
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = (window, blur_px, opacity_pct);
    }
}

#[tauri::command]
fn set_window_backdrop(window: tauri::WebviewWindow, blur_px: u32, opacity_pct: u32) {
    apply_native_backdrop(&window, blur_px, opacity_pct);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            if let Some(main_win) = app.get_webview_window("main") {
                apply_native_backdrop(&main_win, 32, 8);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            scan_audio_paths,
            scan_default_music_dirs,
            set_window_backdrop
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
