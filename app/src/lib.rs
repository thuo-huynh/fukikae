//! Tauri shell: window, file dialogs, asset protocol and thin commands over [`fukikae_api::Api`].
use std::path::{Path, PathBuf};
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{Receiver, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex, Weak};
use std::time::Duration;

use chrono::Utc;
use fukikae_api::{import, Api, ApiError, ClipDto, Grade, HomeDto, LibraryItemDto, LookupDto, ReviewCardDto, SavedWordDto, StudyDto};
use serde::Serialize;
use fukikae_api::models::{model_list, AutoDto, AutoState, ModelDto};
use fukikae_api::{parts, CaptionMedia};
use fukikae_models::{Models, Plan, Registry};
use fukikae_speech::Heard;
use fukikae_translate::{Error as TranslateError, Tone};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_opener::OpenerExt;

mod desktop;
mod installer_look;
mod log;
use log::Step;

type Res<T> = Result<T, ApiError>;

struct Paths {
    data: PathBuf,
    cache: PathBuf,
}

impl Paths {
    /// Opens the database, with its covers and the dictionaries already downloaded.
    fn api(&self, models: &Models) -> Res<Api> {
        let mut api = Api::open(&self.data)?.with_covers(self.covers());
        // A dictionary that does not open must not keep the learner from their library.
        if let Err(e) = api.load_parts(models) {
            log::error(&format!("dictionaries: {e}"));
        }
        Ok(api)
    }

    /// Pictures of the library.
    fn covers(&self) -> PathBuf {
        self.cache.join("covers")
    }

    /// Playable copies of the learner's videos.
    fn media(&self) -> PathBuf {
        self.cache.join("media")
    }
}

struct App {
    /// `None` only while a backup is being restored.
    api: Mutex<Option<Api>>,
    paths: Paths,
    models: Arc<Models>,
    /// Pause flag of each Model being downloaded.
    downloads: Downloads,
    /// The automatic download of the Models, and how to make it look again.
    auto: Arc<Mutex<AutoDto>>,
    wake: Sender<()>,
    /// Asks for the covers that are missing.
    covers: Sender<()>,
    /// Loaded once on first use, then kept for the session.
    engines: Arc<Engines>,
    /// Set while the window is shrunk.
    full_place: Mutex<Option<FullPlace>>,
    /// Cancel flag of each running Job, by (kind, Source).
    jobs: Arc<Mutex<HashMap<JobKey, Arc<AtomicBool>>>>,
}

/// A Job kind ("captions", "translate", "convert") and its Source.
type JobKey = (String, i64);

#[derive(Default)]
struct Engines {
    /// Only while a Job makes captions: it takes one to three GB of memory.
    speech: Mutex<Weak<fukikae_speech::Recognizer>>,
    /// Only while a Job translates: its server takes more than a GB of memory.
    translator: Mutex<Weak<fukikae_translate::Translator>>,
    voice: Mutex<Option<Arc<fukikae_voice::Voice>>>,
}

const SPEECH_NAME: &str = "mô hình tạo phụ đề (Cohere Transcribe, khoảng 1,4 GB)";
const TRANSLATION_NAME: &str = "mô hình dịch máy (Hy-MT2, khoảng 1,1 GB)";
const VOICE_NAME: &str = "giọng đọc (VOICEVOX, khoảng 90 MB)";

/// The most accurate speech Model on this computer.
fn speech_folder(models: &Models) -> Option<PathBuf> {
    models.ready("speech").or_else(|| models.ready("speech-light"))
}

/// The best translation Model on this computer.
fn translation_folder(models: &Models) -> Option<PathBuf> {
    models.ready("translation-best").or_else(|| models.ready("translation"))
}

impl Engines {
    /// Returns the loaded engine, loading it from its Model folder the first time.
    fn get<T>(slot: &Mutex<Option<Arc<T>>>, load: impl FnOnce() -> Res<T>) -> Res<Arc<T>> {
        let mut g = slot.lock().unwrap_or_else(|p| p.into_inner());
        if let Some(e) = g.as_ref() {
            return Ok(e.clone());
        }
        let e = Arc::new(load()?);
        *g = Some(e.clone());
        Ok(e)
    }

    fn speech(&self, models: &Models) -> Res<Arc<fukikae_speech::Recognizer>> {
        let mut slot = self.speech.lock().unwrap_or_else(|p| p.into_inner());
        if let Some(r) = slot.upgrade() {
            return Ok(r);
        }
        let dir = speech_folder(models).ok_or_else(|| ApiError::ModelMissing(SPEECH_NAME.into()))?;
        let r = Arc::new(fukikae_speech::Recognizer::load(&dir).map_err(|e| ApiError::ModelDisk(e.to_string()))?);
        *slot = Arc::downgrade(&r);
        Ok(r)
    }

    fn translator(&self, models: &Models) -> Res<Arc<fukikae_translate::Translator>> {
        let mut slot = self.translator.lock().unwrap_or_else(|p| p.into_inner());
        if let Some(t) = slot.upgrade() {
            return Ok(t);
        }
        let dir = translation_folder(models).ok_or_else(|| ApiError::ModelMissing(TRANSLATION_NAME.into()))?;
        let t = Arc::new(fukikae_translate::Translator::load(&dir).map_err(|e| ApiError::ModelDisk(e.to_string()))?);
        *slot = Arc::downgrade(&t);
        Ok(t)
    }

    fn voice(&self, models: &Models) -> Res<Arc<fukikae_voice::Voice>> {
        Self::get(&self.voice, || {
            let dir = models.ready("voice").ok_or_else(|| ApiError::ModelMissing(VOICE_NAME.into()))?;
            fukikae_voice::Voice::load(&dir).map_err(|e| ApiError::ModelDisk(e.to_string()))
        })
    }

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

/// yt-dlp (ADR 0009). It runs from a copy of the downloaded Part, because `-U` changes the file.
/// A newer download replaces the copy. In development it comes from PATH.
fn ytdlp(paths: &Paths, models: &Models) -> Res<Option<fukikae_api::YtDlp>> {
    let name = format!("yt-dlp{}", std::env::consts::EXE_SUFFIX);
    if !cfg!(windows) {
        let on_path = std::env::var_os("PATH").and_then(|p| std::env::split_paths(&p).map(|d| d.join(&name)).find(|p| p.is_file()));
        return Ok(on_path.map(|exe| fukikae_api::YtDlp { exe, ffmpeg_dir: None }));
    }
    let ffmpeg_dir = parts::ffmpeg_dir(models);
    let copy = paths.data.join("tools").join(&name);
    let modified = |p: &Path| std::fs::metadata(p).and_then(|m| m.modified()).ok();
    let Some(downloaded) = parts::ytdlp(models) else {
        // Left by an earlier version of the app.
        return if copy.exists() { Ok(Some(fukikae_api::YtDlp { exe: copy, ffmpeg_dir })) } else { Err(parts::missing("ytdlp")) };
    };
    if modified(&copy).is_none() || modified(&downloaded) > modified(&copy) {
        let copied = std::fs::create_dir_all(paths.data.join("tools")).and_then(|_| std::fs::copy(&downloaded, &copy));
        if copied.is_err() {
            return Ok(Some(fukikae_api::YtDlp { exe: downloaded, ffmpeg_dir }));
        }
    }
    Ok(Some(fukikae_api::YtDlp { exe: copy, ffmpeg_dir }))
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
    let prepared = import::prepare(&parts::ffmpeg(&app.models)?, &paths, &app.paths.media())?;
    allow_media(&handle, &prepared.media_path.display().to_string());
    let id = app.with(|a| a.add_import(prepared))?;
    let _ = app.covers.send(());
    Ok(id)
}

#[tauri::command(async)]
fn import_pdf(handle: AppHandle, app: State<App>, path: PathBuf) -> Res<i64> {
    let pdf = fukikae_doc::Pdf::load(Some(&parts::pdf(&app.models)?)).map_err(|e| ApiError::PdfLibrary(e.to_string()))?;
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
    let tool = ytdlp(&app.paths, &app.models)?;
    log::info(&format!("add YouTube {id} with {}", tool.as_ref().map(|t| t.exe.display().to_string()).unwrap_or_else(|| "the built-in reader".into())));
    let mut refused = |why: &str| log::error(&format!("YouTube {id} refused {why}"));
    let captions = fukikae_api::fetch_youtube(&id, tool.as_ref(), &app.paths.cache.join("youtube-captions"), &mut refused).inspect_err(|e| log::error(&format!("YouTube {id}: {e}")))?;
    log::info(&format!("YouTube {id}: ja={:?} vi={}", captions.ja.as_ref().map(|(k, c)| (k, c.len())), captions.vi.is_some()));
    let source = app.with(|a| a.add_youtube(&id, captions))?;
    let _ = app.covers.send(());
    Ok(source)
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
    for ((_, source), cancel) in app.jobs.lock().unwrap_or_else(|p| p.into_inner()).iter() {
        if *source == id {
            cancel.store(true, Ordering::SeqCst);
        }
    }
    app.with(|a| a.delete_source(id, &app.paths.media()))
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

/// Finds Sources, Lines and Saved words.
#[tauri::command(async)]
fn search(app: State<App>, text: String) -> Res<fukikae_api::FoundDto> {
    app.with(|a| a.search(&text, 6))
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

/// "#RRGGBB" as a window colour.
fn color(hex: &str) -> Option<tauri::window::Color> {
    let n = u32::from_str_radix(hex.strip_prefix('#').filter(|h| h.len() == 6)?, 16).ok()?;
    let [_, r, g, b] = n.to_be_bytes();
    Some(tauri::window::Color(r, g, b, 255))
}

/// The background shown before the page draws. The last one is kept in a small file so the
/// next start has it before the database opens; losing the file costs one frame.
#[tauri::command(async)]
fn paint_window(window: tauri::WebviewWindow, app: State<App>, color: String) -> Res<()> {
    if let Some(c) = self::color(&color) {
        let _ = window.set_background_color(Some(c));
        let _ = std::fs::write(app.paths.data.join(WINDOW_COLOR), &color);
    }
    Ok(())
}

/// The colours the next setup.exe wears.
#[tauri::command(async)]
fn save_installer_look(app: State<App>, look: installer_look::InstallerLook) -> Res<()> {
    if let Some(text) = look.ini() {
        // Losing it costs the installer its colours, nothing else.
        let _ = std::fs::write(app.paths.data.join(installer_look::FILE), text);
    }
    Ok(())
}

/// The size of everything in the window. The window itself keeps its size.
#[tauri::command(async)]
fn set_zoom(window: tauri::WebviewWindow, percent: u32) -> Res<()> {
    window.set_zoom(f64::from(percent.clamp(80, 150)) / 100.0).map_err(|e| ApiError::Store(e.to_string()))
}

/// Where the window was before it was shrunk.
struct FullPlace {
    position: tauri::PhysicalPosition<i32>,
    size: tauri::PhysicalSize<u32>,
    maximized: bool,
}

/// Size and smallest size of each style of the small window, at 100 %. The smallest square and wide
/// ones still give a 16:9 player 200 px of height, the least YouTube allows. 32 px of each height
/// is the strip with the window's buttons.
fn mini_size(style: &str) -> Option<([f64; 2], [f64; 2])> {
    match style {
        "strip" => Some(([760.0, 160.0], [600.0, 136.0])),
        "square" => Some(([400.0, 502.0], [360.0, 432.0])),
        "wide" => Some(([800.0, 362.0], [660.0, 332.0])),
        _ => None,
    }
}

fn window_error(e: tauri::Error) -> ApiError {
    ApiError::Store(format!("không đổi được cửa sổ: {e}"))
}

/// Shrinks the app's own window, so the video goes on without loading again. Called again it
/// changes the style, keeping the lower right corner where it is.
#[tauri::command(async)]
fn mini_window(window: tauri::WebviewWindow, app: State<App>, style: String) -> Res<()> {
    let (size, least) = mini_size(&style).ok_or_else(|| ApiError::Setting(format!("mini_style = {style}")))?;
    let (zoom, on_top) = app.with(|a| Ok((a.setting("ui_scale")?.parse::<f64>().unwrap_or(100.0) / 100.0, a.setting("mini_on_top")? == "on")))?;
    let mut full = app.full_place.lock().unwrap_or_else(|p| p.into_inner());
    let work = window.current_monitor().map_err(window_error)?.map(|m| *m.work_area());
    // The lower right corner the learner left the small window at.
    let corner = match *full {
        Some(_) => {
            let (at, size) = (window.outer_position().map_err(window_error)?, window.outer_size().map_err(window_error)?);
            Some((at.x + size.width as i32, at.y + size.height as i32))
        }
        None => None,
    };
    if full.is_none() {
        let maximized = window.is_maximized().map_err(window_error)?;
        if window.is_fullscreen().map_err(window_error)? {
            window.set_fullscreen(false).map_err(window_error)?;
        }
        if maximized {
            window.unmaximize().map_err(window_error)?;
        }
        *full = Some(FullPlace { position: window.outer_position().map_err(window_error)?, size: window.inner_size().map_err(window_error)?, maximized });
    }
    window.set_min_size(Some(tauri::LogicalSize::new(least[0] * zoom, least[1] * zoom))).map_err(window_error)?;
    let scale = window.scale_factor().map_err(window_error)?;
    let new: tauri::PhysicalSize<u32> = tauri::LogicalSize::new(size[0] * zoom, size[1] * zoom).to_physical(scale);
    window.set_size(new).map_err(window_error)?;
    if let Some(work) = work {
        let outer = window.outer_size().map_err(window_error)?;
        let gap = (16.0 * scale) as i32;
        let (right, bottom) = corner.unwrap_or((work.position.x + work.size.width as i32 - gap, work.position.y + work.size.height as i32 - gap));
        let x = (right - outer.width as i32).max(work.position.x);
        let y = (bottom - outer.height as i32).max(work.position.y);
        window.set_position(tauri::PhysicalPosition::new(x, y)).map_err(window_error)?;
    }
    window.set_always_on_top(on_top).map_err(window_error)
}

/// Gives the window back its size and place.
#[tauri::command(async)]
fn full_window(window: tauri::WebviewWindow, app: State<App>) -> Res<()> {
    let Some(full) = app.full_place.lock().unwrap_or_else(|p| p.into_inner()).take() else { return Ok(()) };
    window.set_always_on_top(false).map_err(window_error)?;
    // Place first: on a monitor with another scale Windows resizes the window when it arrives.
    window.set_position(full.position).map_err(window_error)?;
    window.set_size(full.size).map_err(window_error)?;
    let least = window.config().app.windows.first().map(|w| (w.min_width.unwrap_or(0.0), w.min_height.unwrap_or(0.0)));
    window.set_min_size(least.map(|(w, h)| tauri::LogicalSize::new(w, h))).map_err(window_error)?;
    if full.maximized {
        window.maximize().map_err(window_error)?;
    }
    Ok(())
}

const WINDOW_COLOR: &str = "window-color.txt";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DataInfo {
    data_dir: String,
    version: &'static str,
}

#[tauri::command(async)]
fn data_info(app: State<App>) -> DataInfo {
    DataInfo { data_dir: app.paths.data.display().to_string(), version: env!("CARGO_PKG_VERSION") }
}

#[tauri::command(async)]
fn open_data_dir(handle: AppHandle, app: State<App>) -> Res<()> {
    handle.opener().open_path(app.paths.data.display().to_string(), None::<&str>).map_err(|e| ApiError::File { path: app.paths.data.display().to_string(), reason: e.to_string() })
}

#[tauri::command(async)]
fn open_logs(handle: AppHandle) -> Res<()> {
    let dir = log::dir().ok_or_else(|| ApiError::Store("chưa có nhật ký".into()))?;
    handle.opener().open_path(dir.display().to_string(), None::<&str>).map_err(|e| ApiError::File { path: dir.display().to_string(), reason: e.to_string() })
}

/// Where people suggest features and report bugs (web/app/gop-y). The version goes along with what they write.
const FEEDBACK: &str = concat!("https://torii-app-lovat.vercel.app/gop-y/moi?ban=", env!("CARGO_PKG_VERSION"));

#[tauri::command(async)]
fn open_feedback(handle: AppHandle) -> Res<()> {
    handle.opener().open_url(FEEDBACK, None::<&str>).map_err(|e| ApiError::File { path: FEEDBACK.into(), reason: e.to_string() })
}

/// Steps that were still running when the app last closed: it was killed or crashed.
#[tauri::command]
fn interrupted() -> Vec<String> {
    log::interrupted_steps()
}

#[tauri::command(async)]
fn export_backup(app: State<App>, to: PathBuf) -> Res<()> {
    app.with(|a| a.export(&to))
}

/// Writes one of the learner's own themes to a file they chose.
#[tauri::command(async)]
fn export_theme(app: State<App>, id: String, to: PathBuf) -> Res<()> {
    app.with(|a| a.export_theme(&id, &to))
}

/// Adds the theme in a file and returns its id.
#[tauri::command(async)]
fn import_theme(app: State<App>, from: PathBuf) -> Res<String> {
    app.with(|a| a.import_theme(&from))
}

/// Closes the database, swaps in the backup, and opens it again.
#[tauri::command(async)]
fn restore_backup(app: State<App>, from: PathBuf) -> Res<()> {
    let mut guard = app.api.lock().unwrap_or_else(|p| p.into_inner());
    guard.take();
    let restored = Api::restore(&app.paths.data, &from);
    // Reopen whatever is in the folder now (the backup, or the old data if restore failed).
    // One retry covers a file Windows still holds for a moment.
    let reopened = app.paths.api(&app.models).or_else(|_| {
        std::thread::sleep(std::time::Duration::from_millis(300));
        app.paths.api(&app.models)
    })?;
    *guard = Some(reopened);
    let _ = app.covers.send(());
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

type Downloads = Arc<Mutex<HashMap<String, Arc<AtomicBool>>>>;

/// Runs one download to its end. The caller has put `id` and `pause` in `downloads`.
/// Progress arrives as `model-progress` events and at `progress`.
fn run_download(handle: &AppHandle, models: &Models, downloads: &Downloads, id: &str, pause: &AtomicBool, progress: &mut dyn FnMut(u64)) -> Result<(), fukikae_models::Error> {
    loop {
        let mut last = 0u64;
        let res = models.download(
            id,
            &mut |done, total| {
                // About two hundred events over a whole download.
                if done == total || done.saturating_sub(last) >= total / 200 {
                    last = done;
                    let _ = handle.emit("model-progress", ModelProgress { id: id.to_string(), done, total });
                    progress(done);
                }
            },
            pause,
        );
        if res.is_ok() {
            settle(handle, models, id);
        }
        let mut running = downloads.lock().unwrap_or_else(|p| p.into_inner());
        // Paused, but the pause was taken back meanwhile: go on.
        if matches!(res, Err(fukikae_models::Error::Paused)) && !pause.load(Ordering::SeqCst) {
            continue;
        }
        running.remove(id);
        return res;
    }
}

/// Puts a Part that has arrived to use, without a restart.
fn settle(handle: &AppHandle, models: &Models, id: &str) {
    let app = handle.state::<App>();
    let used = parts::prepare(models, id).and_then(|()| match app.api.lock().unwrap_or_else(|p| p.into_inner()).as_mut() {
        Some(api) => api.load_parts(models),
        // A backup is being restored: the database opens again with every Part.
        None => Ok(false),
    });
    match used {
        Ok(true) => log::info(&format!("{id} in use")),
        Ok(false) => {}
        Err(e) => log::error(&format!("{id}: {e}")),
    }
    if id == "ffmpeg" {
        let _ = app.covers.send(());
    }
}

/// Starts (or resumes) one download now, whatever the automatic queue is doing.
/// The end arrives as one `model-done` event.
#[tauri::command(async)]
fn model_download(handle: AppHandle, app: State<App>, id: String) -> Res<()> {
    app.models.release(&id)?;
    let pause = Arc::new(AtomicBool::new(false));
    {
        let mut running = app.downloads.lock().unwrap_or_else(|p| p.into_inner());
        if let Some(flag) = running.get(&id) {
            // Resume pressed while a pause is still winding down: cancel the pause.
            flag.store(false, Ordering::SeqCst);
            return Ok(());
        }
        running.insert(id.clone(), pause.clone());
    }
    let (models, downloads, wake) = (app.models.clone(), app.downloads.clone(), app.wake.clone());
    std::thread::spawn(move || {
        let res = run_download(&handle, &models, &downloads, &id, &pause, &mut |_| {});
        let error = match res.map_err(ApiError::from) {
            Ok(()) | Err(ApiError::ModelPaused) => None,
            Err(e) => Some(e.to_string()),
        };
        let _ = handle.emit("model-done", ModelDone { id, error });
        let _ = wake.send(());
    });
    Ok(())
}

/// Pauses one Model. The automatic queue leaves it alone until the learner resumes it.
#[tauri::command(async)]
fn model_pause(app: State<App>, id: String) -> Res<()> {
    app.models.hold(&id)?;
    if let Some(flag) = app.downloads.lock().unwrap_or_else(|p| p.into_inner()).get(&id) {
        flag.store(true, Ordering::SeqCst);
    }
    let _ = app.wake.send(());
    Ok(())
}

/// Where the automatic download stands; changes arrive as `model-auto` events.
#[tauri::command(async)]
fn model_auto(app: State<App>) -> AutoDto {
    app.auto.lock().unwrap_or_else(|p| p.into_inner()).clone()
}

/// Pauses every download, until resumed (also after a restart).
#[tauri::command(async)]
fn model_auto_pause(app: State<App>) -> Res<()> {
    app.models.pause_auto()?;
    for flag in app.downloads.lock().unwrap_or_else(|p| p.into_inner()).values() {
        flag.store(true, Ordering::SeqCst);
    }
    let _ = app.wake.send(());
    Ok(())
}

/// Goes on after a pause, a failure, or once the learner freed some space.
#[tauri::command(async)]
fn model_auto_resume(app: State<App>) -> Res<()> {
    app.models.resume_auto()?;
    let _ = app.wake.send(());
    Ok(())
}

/// Downloads every Part and Model that is missing and not held, one after another (ADR 0010).
/// Lives as long as the app; `woken` tells it that something changed.
fn auto_download(handle: AppHandle, models: Arc<Models>, downloads: Downloads, status: Arc<Mutex<AutoDto>>, woken: Receiver<()>) {
    let publish = |dto: AutoDto| {
        let mut now = status.lock().unwrap_or_else(|p| p.into_inner());
        if *now != dto {
            *now = dto.clone();
            let _ = handle.emit("model-auto", dto);
        }
    };
    let state = |s: AutoState| AutoDto::new(s, &models);
    let mut network_failures = 0u32;
    let mut corrupt = 0u32;
    // The app closed between a download and its last step.
    settle(&handle, &models, "dictionary");
    loop {
        while woken.try_recv().is_ok() {}
        let pause = Arc::new(AtomicBool::new(false));
        let plan = models.plan(models.free_space());
        // The queue starts only when no download the learner asked for is running.
        let other = {
            let mut running = downloads.lock().unwrap_or_else(|p| p.into_inner());
            let other = running.keys().next().cloned();
            if let (None, Plan::Download(id)) = (&other, &plan) {
                running.insert(id.clone(), pause.clone());
            }
            other
        };
        // How long to wait for a wake-up; `None` waits until there is one.
        let wait = match (plan, other) {
            (Plan::Nothing, _) => {
                publish(state(AutoState::Idle));
                None
            }
            (Plan::Paused, _) => {
                publish(state(AutoState::Paused));
                None
            }
            (_, Some(id)) => {
                publish(AutoDto { id: Some(id), ..state(AutoState::Downloading) });
                Some(2)
            }
            (Plan::NoSpace { short_by }, None) => {
                publish(AutoDto { short_by, ..state(AutoState::NoSpace) });
                Some(30)
            }
            (Plan::Download(id), None) => {
                let start = AutoDto { id: Some(id.clone()), ..state(AutoState::Downloading) };
                let own = match models.status(&id) {
                    Ok(fukikae_models::Status::Partial { done, .. }) => done,
                    _ => 0,
                };
                let others = start.done.saturating_sub(own);
                // After a dropped connection the bar says "downloading" again once bytes arrive.
                if network_failures == 0 {
                    publish(start.clone());
                }
                let mut moved = false;
                let res = run_download(&handle, &models, &downloads, &id, &pause, &mut |done| {
                    moved |= done > own;
                    publish(AutoDto { done: others + done, ..start.clone() });
                });
                if moved {
                    network_failures = 0;
                }
                let _ = handle.emit("model-done", ModelDone { id: id.clone(), error: None });
                match res {
                    Ok(()) => {
                        log::info(&format!("model {id} ready"));
                        corrupt = 0;
                        Some(0)
                    }
                    Err(fukikae_models::Error::Paused) => Some(0),
                    Err(fukikae_models::Error::Network(e)) => {
                        network_failures += 1;
                        log::error(&format!("model {id}: {e}, trying again"));
                        publish(state(AutoState::WaitingNetwork));
                        Some((5 * u64::from(network_failures)).min(60))
                    }
                    Err(fukikae_models::Error::Corrupt(e)) if corrupt < 2 => {
                        corrupt += 1;
                        log::error(&format!("model {id}: {e} arrived damaged, downloading it again"));
                        Some(5)
                    }
                    Err(e) => {
                        corrupt = 0;
                        let e = ApiError::from(e);
                        log::error(&format!("model {id}: {e}"));
                        publish(AutoDto { error: Some(e.to_string()), ..state(AutoState::Failed) });
                        None
                    }
                }
            }
        };
        let closed = match wait {
            Some(0) => false,
            Some(s) => matches!(woken.recv_timeout(Duration::from_secs(s)), Err(RecvTimeoutError::Disconnected)),
            None => woken.recv().is_err(),
        };
        if closed {
            return;
        }
    }
}

/// Makes the covers that are missing, one at a time, whenever `woken` says a Source was added.
/// A cover that fails is left for the next start of the app: the library shows a plain one.
fn make_covers(handle: AppHandle, models: Arc<Models>, woken: Receiver<()>) {
    // The window and the learner's first clicks come before covers of older Sources.
    std::thread::sleep(Duration::from_secs(3));
    let mut failed = std::collections::HashSet::new();
    loop {
        while woken.try_recv().is_ok() {}
        // Without ffmpeg there is nothing to do yet; `settle` wakes this up when it has arrived.
        if let Ok(ffmpeg) = parts::ffmpeg(&models) {
            for job in with_api(&handle, |a| a.missing_covers()).unwrap_or_default() {
                if failed.contains(&job.source_id) {
                    continue;
                }
                match job.make(&ffmpeg) {
                    Ok(()) => {
                        let _ = handle.emit("cover-ready", job.source_id);
                    }
                    Err(e) => {
                        log::error(&format!("cover of source {}: {e}", job.source_id));
                        failed.insert(job.source_id);
                    }
                }
            }
        }
        if woken.recv().is_err() {
            return;
        }
    }
}

/// The main colour of a Source's cover, for an accent that follows the video.
#[tauri::command(async)]
fn cover_color(app: State<App>, source_id: i64) -> Res<Option<String>> {
    // A cover not there yet is no error: the theme's own accent stays.
    let Ok(ffmpeg) = parts::ffmpeg(&app.models) else { return Ok(None) };
    app.with(|a| a.cover_color(source_id, &ffmpeg))
}

#[tauri::command(async)]
fn model_remove(app: State<App>, id: String) -> Res<()> {
    if app.downloads.lock().unwrap_or_else(|p| p.into_inner()).contains_key(&id) {
        return Err(ApiError::Busy("Đang tải mô hình này. Tạm dừng trước khi xoá.".into()));
    }
    if app.models.registry().models.iter().any(|m| m.part && m.id == id) {
        return Err(ApiError::Busy("Torii cần phần này để chạy nên không xoá được.".into()));
    }
    let job = match id.as_str() {
        "speech" | "speech-light" => Some("captions"),
        "translation" | "translation-best" => Some("translate"),
        _ => None,
    };
    if job.is_some_and(|k| app.jobs.lock().unwrap_or_else(|p| p.into_inner()).keys().any(|(kind, _)| kind == k)) {
        return Err(ApiError::Busy("Mô hình này đang được dùng. Dừng việc đang chạy trước khi xoá.".into()));
    }
    // The libraries of VOICEVOX and of the captions stay loaded until the app closes
    // (unloading them is unsafe, and Windows will not delete a loaded DLL).
    if app.models.ready(&id).is_some_and(|dir| fukikae_speech::in_use(&dir)) {
        return Err(ApiError::Busy("Phần tạo phụ đề đã được dùng. Đóng và mở lại Torii rồi xoá.".into()));
    }
    if id == "voice" && app.engines.voice.lock().unwrap_or_else(|p| p.into_inner()).is_some() {
        return Err(ApiError::Busy("Giọng đọc đang được dùng. Đóng và mở lại Torii rồi xoá.".into()));
    }
    // Held first, so the automatic queue does not fetch it again.
    app.models.hold(&id)?;
    app.models.remove(&id)?;
    let _ = app.wake.send(());
    Ok(())
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct JobProgress {
    kind: &'static str,
    /// "audio" while a YouTube audio stream downloads (bytes), else "work".
    phase: &'static str,
    source_id: i64,
    done: u64,
    total: u64,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct JobDone {
    kind: &'static str,
    source_id: i64,
    /// `None` when the Job finished or was cancelled.
    error: Option<String>,
}

/// Runs `work` on its own thread as the one Job of `kind` for a Source, then emits `job-done`.
fn spawn_job(handle: AppHandle, app: &App, kind: &'static str, source_id: i64, work: impl FnOnce(&AppHandle, Arc<AtomicBool>, &Step) -> Res<()> + Send + 'static) {
    let cancel = Arc::new(AtomicBool::new(false));
    {
        let mut jobs = app.jobs.lock().unwrap_or_else(|p| p.into_inner());
        if jobs.contains_key(&(kind.to_string(), source_id)) {
            return;
        }
        jobs.insert((kind.to_string(), source_id), cancel.clone());
    }
    let jobs = app.jobs.clone();
    std::thread::spawn(move || {
        let label = match kind {
            "captions" => "tạo phụ đề",
            "translate" => "dịch máy",
            "convert" => "chuyển video sang H.264",
            other => other,
        };
        let step = Step::begin(&format!("{kind}-{source_id}"), &format!("{label}, bài {source_id}"));
        // A panic is logged by the hook; it must still end the Job so the UI does not wait forever.
        let res = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| work(&handle, cancel, &step)))
            .unwrap_or_else(|_| Err(ApiError::Media("Lỗi không mong muốn, chi tiết trong nhật ký (Cài đặt, Mở thư mục nhật ký).".into())));
        jobs.lock().unwrap_or_else(|p| p.into_inner()).remove(&(kind.to_string(), source_id));
        match &res {
            Err(ApiError::Cancelled) => log::info(&format!("{kind} {source_id}: stopped")),
            Err(e) => log::error(&format!("{kind} {source_id}: {e}")),
            Ok(()) => {}
        }
        drop(step);
        let error = res.err().filter(|e| !matches!(e, ApiError::Cancelled)).map(|e| e.to_string());
        let _ = handle.emit("job-done", JobDone { kind, source_id, error });
    });
}

fn with_api<T>(handle: &AppHandle, f: impl FnOnce(&Api) -> Res<T>) -> Res<T> {
    handle.state::<App>().with(f)
}

/// Captions from speech for a video without Japanese subtitles (spec 5.7).
#[tauri::command(async)]
fn make_captions(handle: AppHandle, app: State<App>, source_id: i64) -> Res<()> {
    if speech_folder(&app.models).is_none() {
        return Err(ApiError::ModelMissing(SPEECH_NAME.into()));
    }
    let (models, engines, ffmpeg) = (app.models.clone(), app.engines.clone(), parts::ffmpeg(&app.models)?);
    spawn_job(handle, &app, "captions", source_id, move |h, cancel, step| {
        // Audio and model first, so a failure there leaves no empty Track behind.
        let media = with_api(h, |a| a.caption_media(source_id))?;
        let audio = match media {
            CaptionMedia::File(path) => {
                step.set("đọc âm thanh từ video bằng ffmpeg");
                ffmpeg.speech_audio(Path::new(&path)).map_err(|e| ApiError::Media(e.to_string()))?
            }
            CaptionMedia::Youtube(id) => {
                // Only the audio stream, kept just long enough to decode it (ADR 0008).
                let state = h.state::<App>();
                let dir = state.paths.cache.join("youtube-audio");
                let mut last = 0u64;
                let tool = ytdlp(&state.paths, &state.models)?;
                step.set(&format!("lấy âm thanh YouTube {id} bằng {}", tool.as_ref().map(|t| t.exe.display().to_string()).unwrap_or_else(|| "bộ đọc có sẵn".into())));
                let file = fukikae_api::youtube_audio(
                    &id,
                    tool.as_ref(),
                    &dir,
                    &mut |done, total| {
                        if done == total || done.saturating_sub(last) >= total / 100 {
                            last = done;
                            let _ = h.emit("job-progress", JobProgress { kind: "captions", phase: "audio", source_id, done, total });
                        }
                    },
                    &cancel,
                )?;
                step.set(&format!("đọc âm thanh {} bằng ffmpeg", file.display()));
                let audio = ffmpeg.speech_audio(&file).map_err(|e| ApiError::Media(e.to_string()));
                let _ = std::fs::remove_file(&file);
                audio?
            }
        };
        let total = audio.len() as u64 * 1000 / 16_000;
        step.set(&format!("nạp mô hình tạo phụ đề ({} giây âm thanh)", total / 1000));
        let recognizer = engines.speech(&models)?;
        step.set("đang nghe");
        let job = with_api(h, |a| a.begin_captions(source_id))?;
        let mut failed: Option<ApiError> = None;
        let stop = cancel.clone();
        let phrases = |text: &str| with_api(h, |a| Ok(a.phrase_starts(text))).unwrap_or_default();
        let mut done = 0;
        let res = recognizer.transcribe(
            &audio,
            &phrases,
            |heard| {
                match heard {
                    Heard::Line(_) if failed.is_some() => return,
                    Heard::Line(l) => {
                        if let Err(e) = with_api(h, |a| a.add_caption(job.track_id, l.start_ms, l.end_ms, &l.text)) {
                            failed = Some(e);
                            stop.store(true, Ordering::SeqCst);
                            return;
                        }
                    }
                    Heard::Upto(ms) => done = ms.min(total),
                }
                let _ = h.emit("job-progress", JobProgress { kind: "captions", phase: "work", source_id, done, total });
            },
            &cancel,
        );
        let ended = with_api(h, |a| a.end_captions(source_id, job.track_id));
        if let Some(e) = failed {
            return Err(e);
        }
        match res {
            Ok(_) | Err(fukikae_speech::Error::Cancelled) => ended,
            Err(e) => Err(ApiError::Media(e.to_string())),
        }
    });
    Ok(())
}

/// True for a local video the window cannot play yet (HEVC and other old or new codecs).
#[tauri::command(async)]
fn needs_conversion(app: State<App>, source_id: i64) -> Res<bool> {
    let files = app.with(|a| a.video_files(source_id))?;
    // Without ffmpeg the window just tries; the UI asks again when ffmpeg has arrived.
    Ok(parts::ffmpeg(&app.models).is_ok_and(|f| files.need_conversion(&f)))
}

/// Re-encodes a local video to H.264 in the cache, then plays that copy (ADR 0011).
#[tauri::command(async)]
fn convert_video(handle: AppHandle, app: State<App>, source_id: i64) -> Res<()> {
    let files = app.with(|a| a.video_files(source_id))?;
    let ffmpeg = parts::ffmpeg(&app.models)?;
    spawn_job(handle, &app, "convert", source_id, move |h, cancel, _| {
        let cache = h.state::<App>().paths.media();
        let mut last = 0u64;
        let copy = files.convert(
            &ffmpeg,
            &cache,
            &mut |done, total| {
                if done == total || done.saturating_sub(last) >= total / 200 {
                    last = done;
                    let _ = h.emit("job-progress", JobProgress { kind: "convert", phase: "work", source_id, done, total });
                }
            },
            &cancel,
        )?;
        with_api(h, |a| a.set_media_path(source_id, &copy)).inspect_err(|_| {
            // The Source was deleted meanwhile.
            let _ = std::fs::remove_file(&copy);
        })
    });
    Ok(())
}

/// Machine translation of every Line that has no Vietnamese yet, or with `again` of every
/// Line the learner did not translate (spec 5.6).
#[tauri::command(async)]
fn translate_source(handle: AppHandle, app: State<App>, source_id: i64, again: bool) -> Res<()> {
    if translation_folder(&app.models).is_none() {
        return Err(ApiError::ModelMissing(TRANSLATION_NAME.into()));
    }
    let (models, engines) = (app.models.clone(), app.engines.clone());
    spawn_job(handle, &app, "translate", source_id, move |h, cancel, step| {
        let (todo, spoken) = with_api(h, |a| Ok((a.to_translate(source_id, again)?, a.is_spoken(source_id)?)))?;
        if todo.is_empty() {
            return Ok(());
        }
        step.set("nạp mô hình dịch máy");
        let translator = engines.translator(&models)?;
        let total = todo.iter().map(Vec::len).sum::<usize>() as u64;
        step.set(&format!("dịch {total} câu"));
        let mut session = translator.session(if spoken { Tone::Spoken } else { Tone::Written });
        let (mut done, mut skipped) = (0, 0);
        for sentence in &todo {
            if cancel.load(Ordering::SeqCst) {
                break;
            }
            let ja: Vec<&str> = sentence.iter().map(|(_, ja)| ja.as_str()).collect();
            for ((line, _), vi) in sentence.iter().zip(session.sentence(&ja)) {
                match vi {
                    Ok(vi) => with_api(h, |a| a.add_machine_translation(*line, &vi))?,
                    // One Line the model cannot handle must not stop the rest.
                    Err(e @ TranslateError::Unusable(_)) => {
                        log::error(&format!("translate line {line}: {e}"));
                        skipped += 1;
                    }
                    Err(e) => {
                        log::error(&format!("translate line {line}: {e}"));
                        return Err(ApiError::Busy("Mô hình dịch máy đã dừng giữa chừng, có thể do thiếu RAM. Đóng bớt chương trình khác rồi dịch lại.".into()));
                    }
                }
            }
            done += sentence.len() as u64;
            let _ = h.emit("job-progress", JobProgress { kind: "translate", phase: "work", source_id, done, total });
        }
        if skipped > 0 {
            return Err(ApiError::Busy(format!("{skipped} câu không dịch được. Bạn có thể tự ghi bản dịch cho các câu đó.")));
        }
        Ok(())
    });
    Ok(())
}

#[tauri::command(async)]
fn cancel_job(app: State<App>, kind: String, source_id: i64) {
    if let Some(flag) = app.jobs.lock().unwrap_or_else(|p| p.into_inner()).get(&(kind, source_id)) {
        flag.store(true, Ordering::SeqCst);
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Speech {
    /// A WAV file in the cache, playable through the asset protocol.
    path: String,
    /// "VOICEVOX:<voice>", shown wherever the voice speaks.
    credit: String,
}

/// Speaks Japanese text with VOICEVOX. The WAV is cached by text and voice.
#[tauri::command(async)]
fn speak(handle: AppHandle, app: State<App>, text: String) -> Res<Speech> {
    let _step = Step::begin("voice", "đọc bằng VOICEVOX");
    let voice = app.engines.voice(&app.models).inspect_err(|e| log::error(&format!("voice: {e}")))?;
    // Empty while the learner has not picked a voice.
    let style = voice.style(app.with(|a| a.setting("voice"))?.parse().ok());
    let credit = voice.speaker_of(style).map(|s| s.credit()).unwrap_or_else(|| "VOICEVOX".into());
    let dir = app.paths.cache.join("voice");
    let mut h: u64 = 0xcbf29ce484222325;
    for b in text.trim().as_bytes().iter().chain(&style.to_le_bytes()) {
        h ^= *b as u64;
        h = h.wrapping_mul(0x100000001b3);
    }
    let path = dir.join(format!("{h:016x}.wav"));
    if !path.exists() {
        let wav = voice.speak(&text, style).map_err(|e| ApiError::ModelDisk(e.to_string()))?;
        std::fs::create_dir_all(&dir).map_err(|e| ApiError::ModelDisk(e.to_string()))?;
        std::fs::write(&path, wav).map_err(|e| ApiError::ModelDisk(e.to_string()))?;
    }
    let _ = handle.asset_protocol_scope().allow_file(&path);
    Ok(Speech { path: path.display().to_string(), credit })
}

#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct VoiceStyle {
    id: u32,
    speaker: String,
    style: String,
    /// The one used when the learner has not picked any.
    default: bool,
}

/// Every voice in the downloaded Model.
#[tauri::command(async)]
fn voices(app: State<App>) -> Res<Vec<VoiceStyle>> {
    let _step = Step::begin("voice", "nạp giọng đọc VOICEVOX");
    let voice = app.engines.voice(&app.models)?;
    let usual = voice.style(None);
    Ok(voice.speakers().iter().flat_map(|s| s.styles.iter().map(move |st| VoiceStyle { id: st.id, speaker: s.name.clone(), style: st.name.clone(), default: st.id == usual })).collect())
}

pub fn run() {
    tauri::Builder::default()
        // First, so a second start ends before it touches the data.
        .plugin(tauri_plugin_single_instance::init(|handle, args, _| {
            if !args.iter().any(|a| a == desktop::HIDDEN) {
                desktop::open(handle);
            }
        }))
        .plugin(tauri_plugin_autostart::Builder::new().arg(desktop::HIDDEN).build())
        .on_window_event(desktop::on_window_event)
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let data = app.path().app_data_dir()?;
            log::init(&data);
            if let Some(window) = app.get_webview_window("main") {
                let last = std::fs::read_to_string(data.join(WINDOW_COLOR)).ok();
                let _ = window.set_background_color(Some(last.as_deref().and_then(color).unwrap_or(tauri::window::Color(11, 10, 14, 255))));
            }
            let cache = app.path().app_cache_dir()?;
            let paths = Paths { data, cache };
            let models = Arc::new(Models::new(paths.data.join("models"), Registry::builtin()));
            let api = paths.api(&models)?;
            // Only pictures the app made itself live there.
            let _ = app.asset_protocol_scope().allow_directory(paths.covers(), false);
            let auto = Arc::new(Mutex::new(AutoDto::new(AutoState::Idle, &models)));
            let (wake, woken) = std::sync::mpsc::channel();
            let downloads = Downloads::default();
            let (covers, covers_woken) = std::sync::mpsc::channel();
            {
                let (handle, models) = (app.handle().clone(), models.clone());
                std::thread::spawn(move || make_covers(handle, models, covers_woken));
            }
            app.manage(App {
                api: Mutex::new(Some(api)),
                paths,
                models: models.clone(),
                downloads: downloads.clone(),
                auto: auto.clone(),
                wake,
                covers,
                engines: Arc::default(),
                full_place: Mutex::default(),
                jobs: Arc::default(),
            });
            let handle = app.handle().clone();
            std::thread::spawn(move || auto_download(handle, models, downloads, auto, woken));
            desktop::start(app.handle());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            open_logs,
            open_feedback,
            interrupted,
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
            search,
            saved_words,
            set_meaning,
            unsave,
            review_queue,
            grade,
            settings,
            set_setting,
            paint_window,
            save_installer_look,
            set_zoom,
            mini_window,
            full_window,
            data_info,
            open_data_dir,
            export_backup,
            export_theme,
            import_theme,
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
            model_auto,
            model_auto_pause,
            model_auto_resume,
            needs_conversion,
            convert_video,
            make_captions,
            translate_source,
            cancel_job,
            speak,
            voices,
            cover_color,
            desktop::follow_windows,
        ])
        .build(tauri::generate_context!())
        .expect("error while running Torii")
        .run(|_, event| {
            // Closing the window while a Job runs is not a crash.
            if let tauri::RunEvent::Exit = event {
                log::closed_normally();
            }
        });
}
