//! Tauri shell: window, file dialogs, asset protocol and thin commands over [`fukikae_api::Api`].
use std::path::{Path, PathBuf};
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use chrono::Utc;
use fukikae_api::{import, Api, ApiError, ClipDto, Grade, HomeDto, LibraryItemDto, LookupDto, ReviewCardDto, SavedWordDto, StudyDto};
use fukikae_media::Ffmpeg;
use serde::Serialize;
use fukikae_api::models::{model_list, ModelDto};
use fukikae_models::{Models, Registry};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_opener::OpenerExt;

type Res<T> = Result<T, ApiError>;

struct Paths {
    data: PathBuf,
    cache: PathBuf,
    dict: Option<PathBuf>,
}

struct App {
    /// `None` only while a backup is being restored.
    api: Mutex<Option<Api>>,
    paths: Paths,
    ffmpeg: Ffmpeg,
    models: Arc<Models>,
    /// Pause flag of each Model being downloaded.
    downloads: Arc<Mutex<HashMap<String, Arc<AtomicBool>>>>,
}

impl App {
    fn with<T>(&self, f: impl FnOnce(&Api) -> Res<T>) -> Res<T> {
        let guard = self.api.lock().unwrap_or_else(|p| p.into_inner());
        match guard.as_ref() {
            Some(api) => f(api),
            None => Err(ApiError::Store("đang khôi phục dữ liệu, thử lại sau giây lát".into())),
        }
    }
}

/// ffmpeg ships next to the executable in the installer (Tauri sidecar); in development it comes from PATH.
fn ffmpeg() -> Ffmpeg {
    let exe = |name: &str| std::env::current_exe().ok().and_then(|p| p.parent().map(|d| d.join(format!("{name}{}", std::env::consts::EXE_SUFFIX))));
    match (exe("ffmpeg"), exe("ffprobe")) {
        (Some(f), Some(p)) if f.exists() && p.exists() => Ffmpeg::new(f, p),
        _ => Ffmpeg::from_path(),
    }
}

/// Lets the webview load one video or PDF file. Only those extensions, so a crafted backup
/// cannot open other files to the asset protocol.
fn allow_media(app: &AppHandle, path: &str) {
    let p = Path::new(path);
    let ext = p.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
    if import::VIDEO_EXTS.contains(&ext.as_str()) || ext == "pdf" {
        let _ = app.asset_protocol_scope().allow_file(p);
    }
}

#[tauri::command(async)]
fn home(app: State<App>) -> Res<HomeDto> {
    app.with(|a| a.home(Utc::now()))
}

#[tauri::command(async)]
fn library(app: State<App>) -> Res<Vec<LibraryItemDto>> {
    app.with(|a| a.library())
}

/// Imports one video with its subtitle files. Probing and remuxing run without holding the database.
#[tauri::command(async)]
fn import_files(handle: AppHandle, app: State<App>, paths: Vec<PathBuf>) -> Res<i64> {
    let prepared = import::prepare(&app.ffmpeg, &paths, &app.paths.cache.join("media"))?;
    allow_media(&handle, &prepared.media_path.display().to_string());
    app.with(|a| a.add_import(prepared))
}

/// pdfium ships next to the executable; in development set FUKIKAE_PDFIUM to its folder.
fn pdf() -> Res<fukikae_doc::Pdf> {
    let beside = std::env::current_exe().ok().and_then(|p| p.parent().map(Path::to_path_buf));
    let dir = std::env::var_os("FUKIKAE_PDFIUM").map(PathBuf::from).or(beside);
    fukikae_doc::Pdf::load(dir.as_deref()).map_err(|_| ApiError::PdfLibrary)
}

#[tauri::command(async)]
fn import_pdf(handle: AppHandle, app: State<App>, path: PathBuf) -> Res<i64> {
    let pdf = pdf()?;
    let id = app.with(|a| a.add_pdf(&pdf, &path))?;
    allow_media(&handle, &path.display().to_string());
    Ok(id)
}

#[tauri::command(async)]
fn add_text(app: State<App>, title: String, text: String) -> Res<i64> {
    app.with(|a| a.add_text(&title, &text))
}

/// Checks the link, fetches captions without holding the database, then adds the Source.
#[tauri::command(async)]
fn add_youtube(app: State<App>, link: String) -> Res<i64> {
    let id = fukikae_api::youtube_id(&link)?;
    if let Some(existing) = app.with(|a| Ok(a.find_youtube(&id)?.filter(|&s| a.has_japanese(s).unwrap_or(false))))? {
        return Ok(existing);
    }
    let captions = fukikae_api::fetch_youtube(&id)?;
    app.with(|a| a.add_youtube(&id, captions))
}

#[tauri::command(async)]
fn attach_subtitles(app: State<App>, source_id: i64, paths: Vec<PathBuf>) -> Res<()> {
    app.with(|a| a.attach_subtitles(source_id, &paths))
}

#[tauri::command(async)]
fn dictation(app: State<App>, line_id: i64, typed: String) -> Res<fukikae_api::DictationDto> {
    app.with(|a| a.dictation(line_id, &typed))
}

#[tauri::command(async)]
fn save_recording(handle: AppHandle, app: State<App>, line_id: i64, webm: Vec<u8>) -> Res<fukikae_api::RecordingDto> {
    let r = app.with(|a| a.save_recording(line_id, &webm))?;
    allow_media(&handle, &r.path);
    Ok(r)
}

#[tauri::command(async)]
fn recordings(handle: AppHandle, app: State<App>, line_id: i64) -> Res<Vec<fukikae_api::RecordingDto>> {
    let rs = app.with(|a| a.recordings(line_id))?;
    for r in &rs {
        allow_media(&handle, &r.path);
    }
    Ok(rs)
}

#[tauri::command(async)]
fn delete_source(app: State<App>, id: i64) -> Res<()> {
    app.with(|a| a.delete_source(id))
}

#[tauri::command(async)]
fn study(handle: AppHandle, app: State<App>, id: i64) -> Res<StudyDto> {
    let view = app.with(|a| a.study(id))?;
    allow_media(&handle, &view.source.media_path);
    Ok(view)
}

#[tauri::command(async)]
fn clip(handle: AppHandle, app: State<App>, line_id: i64) -> Res<ClipDto> {
    let c = app.with(|a| a.clip(line_id))?;
    allow_media(&handle, &c.media_path);
    Ok(c)
}

#[tauri::command(async)]
fn set_progress(app: State<App>, source_id: i64, line_id: i64) -> Res<()> {
    app.with(|a| a.set_progress(source_id, line_id))
}

#[tauri::command(async)]
fn set_offset(app: State<App>, source_id: i64, offset_ms: i64) -> Res<()> {
    app.with(|a| a.set_offset(source_id, offset_ms))
}

#[tauri::command(async)]
fn correct_reading(app: State<App>, line_id: i64, word_idx: usize, reading: String) -> Res<()> {
    app.with(|a| a.correct_reading(line_id, word_idx, &reading))
}

#[tauri::command(async)]
fn set_translation(app: State<App>, line_id: i64, text: String) -> Res<()> {
    app.with(|a| a.set_learner_translation(line_id, &text))
}

#[tauri::command(async)]
fn lookup(app: State<App>, lemma: String, reading: String) -> Res<LookupDto> {
    app.with(|a| a.lookup(&lemma, &reading))
}

#[tauri::command(async)]
fn save_word(app: State<App>, lemma: String, reading: String, meaning_vi: String, line_id: i64, at_ms: Option<i64>) -> Res<i64> {
    app.with(|a| a.save_word(&lemma, &reading, &meaning_vi, line_id, at_ms))
}

#[tauri::command(async)]
fn saved_words(app: State<App>) -> Res<Vec<SavedWordDto>> {
    app.with(|a| a.saved_words())
}

#[tauri::command(async)]
fn set_meaning(app: State<App>, id: i64, meaning_vi: String) -> Res<()> {
    app.with(|a| a.set_meaning(id, &meaning_vi))
}

#[tauri::command(async)]
fn unsave(app: State<App>, id: i64) -> Res<()> {
    app.with(|a| a.unsave(id))
}

#[tauri::command(async)]
fn review_queue(app: State<App>) -> Res<Vec<ReviewCardDto>> {
    app.with(|a| a.review_queue(Utc::now()))
}

#[tauri::command(async)]
fn grade(app: State<App>, id: i64, grade: Grade) -> Res<()> {
    app.with(|a| a.grade(id, grade, Utc::now()))
}

#[tauri::command(async)]
fn settings(app: State<App>) -> Res<Vec<(String, String)>> {
    app.with(|a| a.settings())
}

#[tauri::command(async)]
fn set_setting(app: State<App>, key: String, value: String) -> Res<()> {
    app.with(|a| a.set_setting(&key, &value))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DataInfo {
    data_dir: String,
    has_dictionary: bool,
    version: &'static str,
}

#[tauri::command(async)]
fn data_info(app: State<App>) -> DataInfo {
    DataInfo { data_dir: app.paths.data.display().to_string(), has_dictionary: app.paths.dict.is_some(), version: env!("CARGO_PKG_VERSION") }
}

#[tauri::command(async)]
fn open_data_dir(handle: AppHandle, app: State<App>) -> Res<()> {
    handle.opener().open_path(app.paths.data.display().to_string(), None::<&str>).map_err(|e| ApiError::File { path: app.paths.data.display().to_string(), reason: e.to_string() })
}

#[tauri::command(async)]
fn export_backup(app: State<App>, to: PathBuf) -> Res<()> {
    app.with(|a| a.export(&to))
}

/// Closes the database, swaps in the backup, and opens it again.
#[tauri::command(async)]
fn restore_backup(app: State<App>, from: PathBuf) -> Res<()> {
    let mut guard = app.api.lock().unwrap_or_else(|p| p.into_inner());
    guard.take();
    let restored = Api::restore(&app.paths.data, &from);
    // Reopen whatever is in the folder now (the backup, or the old data if restore failed).
    // One retry covers a file Windows still holds for a moment.
    let reopened = Api::open(&app.paths.data, app.paths.dict.as_deref()).or_else(|_| {
        std::thread::sleep(std::time::Duration::from_millis(300));
        Api::open(&app.paths.data, app.paths.dict.as_deref())
    })?;
    *guard = Some(reopened);
    restored
}

#[tauri::command(async)]
fn models(app: State<App>) -> Vec<ModelDto> {
    model_list(&app.models)
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ModelProgress {
    id: String,
    done: u64,
    total: u64,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ModelDone {
    id: String,
    /// `None` when the Model is ready or was paused on purpose.
    error: Option<String>,
}

/// Starts (or resumes) a download in the background. Progress arrives as
/// `model-progress` events, the end as one `model-done` event.
#[tauri::command(async)]
fn model_download(handle: AppHandle, app: State<App>, id: String) -> Res<()> {
    let pause = Arc::new(AtomicBool::new(false));
    {
        let mut running = app.downloads.lock().unwrap_or_else(|p| p.into_inner());
        if running.contains_key(&id) {
            return Ok(());
        }
        running.insert(id.clone(), pause.clone());
    }
    let (models, downloads) = (app.models.clone(), app.downloads.clone());
    std::thread::spawn(move || {
        let mut last = 0u64;
        let res = models.download(
            &id,
            &mut |done, total| {
                // About two hundred events over a whole download.
                if done == total || done.saturating_sub(last) >= total / 200 {
                    last = done;
                    let _ = handle.emit("model-progress", ModelProgress { id: id.clone(), done, total });
                }
            },
            &pause,
        );
        downloads.lock().unwrap_or_else(|p| p.into_inner()).remove(&id);
        let error = match res.map_err(ApiError::from) {
            Ok(()) | Err(ApiError::ModelPaused) => None,
            Err(e) => Some(e.to_string()),
        };
        let _ = handle.emit("model-done", ModelDone { id, error });
    });
    Ok(())
}

#[tauri::command(async)]
fn model_pause(app: State<App>, id: String) {
    if let Some(flag) = app.downloads.lock().unwrap_or_else(|p| p.into_inner()).get(&id) {
        flag.store(true, Ordering::SeqCst);
    }
}

#[tauri::command(async)]
fn model_remove(app: State<App>, id: String) -> Res<()> {
    if app.downloads.lock().unwrap_or_else(|p| p.into_inner()).contains_key(&id) {
        return Err(ApiError::Setting("đang tải mô hình này, tạm dừng trước khi xoá".into()));
    }
    Ok(app.models.remove(&id)?)
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let data = app.path().app_data_dir()?;
            let cache = app.path().app_cache_dir()?;
            let dict = app
                .path()
                .resource_dir()
                .ok()
                .map(|d| d.join("dict.sqlite"))
                .filter(|p| p.exists())
                .or_else(|| std::env::var_os("FUKIKAE_DICT").map(PathBuf::from).filter(|p| p.exists()));
            let api = Api::open(&data, dict.as_deref())?;
            let models = Arc::new(Models::new(data.join("models"), Registry::builtin()));
            app.manage(App {
                api: Mutex::new(Some(api)),
                paths: Paths { data, cache, dict },
                ffmpeg: ffmpeg(),
                models,
                downloads: Arc::default(),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            home,
            library,
            import_files,
            delete_source,
            study,
            clip,
            set_progress,
            set_offset,
            correct_reading,
            set_translation,
            lookup,
            save_word,
            saved_words,
            set_meaning,
            unsave,
            review_queue,
            grade,
            settings,
            set_setting,
            data_info,
            open_data_dir,
            export_backup,
            restore_backup,
            import_pdf,
            add_text,
            add_youtube,
            attach_subtitles,
            dictation,
            save_recording,
            recordings,
            models,
            model_download,
            model_pause,
            model_remove,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Fukikae");
}
