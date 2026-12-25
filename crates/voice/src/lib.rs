//! Offline Japanese speech with VOICEVOX CORE 0.16 (ADR 0007).
//!
//! The voice Model folder holds the core library, VOICEVOX's onnxruntime
//! build, the Open JTalk dictionary and one or more `.vvm` voice files, as
//! unpacked by the Model manager. Everything is loaded at run time, so the
//! app starts and works without them.

use std::ffi::{c_char, c_void, CStr, CString};
use std::path::{Path, PathBuf};

use libloading::Library;
use serde::Deserialize;

/// The voice used unless the learner picks another.
pub const DEFAULT_SPEAKER: &str = "四国めたん";

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("voice files missing: {0}")]
    Missing(&'static str),
    #[error("cannot load VOICEVOX: {0}")]
    Load(String),
    #[error("VOICEVOX: {0}")]
    Core(String),
    #[error("nothing to say")]
    Empty,
}

pub type Result<T> = std::result::Result<T, Error>;

#[derive(Debug, Clone, Deserialize)]
pub struct Style {
    pub name: String,
    pub id: u32,
    /// "talk", or one of the singing kinds, which cannot read text.
    #[serde(rename = "type", default)]
    kind: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Speaker {
    pub name: String,
    pub styles: Vec<Style>,
}

impl Speaker {
    /// The credit each VOICEVOX voice's terms require wherever it speaks.
    pub fn credit(&self) -> String {
        format!("VOICEVOX:{}", self.name)
    }
}

#[repr(C)]
struct LoadOrtOptions {
    filename: *const c_char,
}

#[repr(C)]
#[derive(Clone, Copy)]
struct InitOptions {
    acceleration_mode: i32,
    cpu_num_threads: u16,
}

#[repr(C)]
#[derive(Clone, Copy)]
struct TtsOptions {
    enable_interrogative_upspeak: bool,
}

type Code = i32;
type Ptr = *mut c_void;

struct Fns {
    default_ort_options: unsafe extern "C" fn() -> LoadOrtOptions,
    ort_load_once: unsafe extern "C" fn(LoadOrtOptions, *mut *const c_void) -> Code,
    open_jtalk_new: unsafe extern "C" fn(*const c_char, *mut Ptr) -> Code,
    open_jtalk_delete: unsafe extern "C" fn(Ptr),
    default_init_options: unsafe extern "C" fn() -> InitOptions,
    synthesizer_new: unsafe extern "C" fn(*const c_void, Ptr, InitOptions, *mut Ptr) -> Code,
    synthesizer_delete: unsafe extern "C" fn(Ptr),
    model_open: unsafe extern "C" fn(*const c_char, *mut Ptr) -> Code,
    model_delete: unsafe extern "C" fn(Ptr),
    load_model: unsafe extern "C" fn(Ptr, Ptr) -> Code,
    metas_json: unsafe extern "C" fn(Ptr) -> *mut c_char,
    json_free: unsafe extern "C" fn(*mut c_char),
    default_tts_options: unsafe extern "C" fn() -> TtsOptions,
    tts: unsafe extern "C" fn(Ptr, *const c_char, u32, TtsOptions, *mut usize, *mut *mut u8) -> Code,
    wav_free: unsafe extern "C" fn(*mut u8),
    error_message: unsafe extern "C" fn(Code) -> *const c_char,
}

pub struct Voice {
    fns: Fns,
    synthesizer: Ptr,
    open_jtalk: Ptr,
    speakers: Vec<Speaker>,
    // Last, so the library is unloaded after everything above is dropped.
    _lib: Library,
}

// VOICEVOX's synthesizer is safe to share between threads (its C API docs).
unsafe impl Send for Voice {}
unsafe impl Sync for Voice {}

#[cfg(windows)]
const CORE: &str = "voicevox_core.dll";
#[cfg(not(windows))]
const CORE: &str = "libvoicevox_core.so";
#[cfg(windows)]
const ORT: &str = "voicevox_onnxruntime.dll";
#[cfg(not(windows))]
const ORT: &str = "libvoicevox_onnxruntime.so.1.17.3";

/// Every file under `dir` (a few levels deep is enough for the Model layout).
fn walk(dir: &Path, depth: usize, out: &mut Vec<PathBuf>) {
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    for e in entries.flatten() {
        let p = e.path();
        if p.is_dir() {
            if depth > 0 {
                walk(&p, depth - 1, out);
            }
        } else {
            out.push(p);
        }
    }
}

fn named<'a>(files: &'a [PathBuf], name: &str) -> Option<&'a PathBuf> {
    files.iter().find(|p| p.file_name().is_some_and(|n| n == name))
}

fn cstr(p: &Path) -> Result<CString> {
    CString::new(p.to_string_lossy().as_bytes()).map_err(|_| Error::Load(format!("bad path {}", p.display())))
}

impl Voice {
    /// Loads VOICEVOX and every voice file in the Model folder.
    pub fn load(dir: &Path) -> Result<Voice> {
        let mut files = Vec::new();
        walk(dir, 3, &mut files);
        let core = named(&files, CORE).ok_or(Error::Missing("core library"))?;
        let ort = named(&files, ORT).ok_or(Error::Missing("onnxruntime"))?;
        let dict = named(&files, "sys.dic").and_then(|p| p.parent()).ok_or(Error::Missing("Open JTalk dictionary"))?;
        let vvms: Vec<_> = files.iter().filter(|p| p.extension().is_some_and(|e| e == "vvm")).collect();
        if vvms.is_empty() {
            return Err(Error::Missing("voice file"));
        }

        let lib = unsafe { Library::new(core) }.map_err(|e| Error::Load(e.to_string()))?;
        macro_rules! sym {
            ($name:literal) => {
                *unsafe { lib.get(concat!($name, "\0").as_bytes()) }.map_err(|e| Error::Load(format!("{}: {e}", $name)))?
            };
        }
        let fns = Fns {
            default_ort_options: sym!("voicevox_make_default_load_onnxruntime_options"),
            ort_load_once: sym!("voicevox_onnxruntime_load_once"),
            open_jtalk_new: sym!("voicevox_open_jtalk_rc_new"),
            open_jtalk_delete: sym!("voicevox_open_jtalk_rc_delete"),
            default_init_options: sym!("voicevox_make_default_initialize_options"),
            synthesizer_new: sym!("voicevox_synthesizer_new"),
            synthesizer_delete: sym!("voicevox_synthesizer_delete"),
            model_open: sym!("voicevox_voice_model_file_open"),
            model_delete: sym!("voicevox_voice_model_file_delete"),
            load_model: sym!("voicevox_synthesizer_load_voice_model"),
            metas_json: sym!("voicevox_synthesizer_create_metas_json"),
            json_free: sym!("voicevox_json_free"),
            default_tts_options: sym!("voicevox_make_default_tts_options"),
            tts: sym!("voicevox_synthesizer_tts"),
            wav_free: sym!("voicevox_wav_free"),
            error_message: sym!("voicevox_error_result_to_message"),
        };

        let check = |code: Code| -> Result<()> {
            if code == 0 {
                return Ok(());
            }
            let msg = unsafe { CStr::from_ptr((fns.error_message)(code)) }.to_string_lossy().into_owned();
            Err(Error::Core(msg))
        };

        let ort_path = cstr(ort)?;
        let mut ort_opts = unsafe { (fns.default_ort_options)() };
        ort_opts.filename = ort_path.as_ptr();
        let mut onnxruntime: *const c_void = std::ptr::null();
        check(unsafe { (fns.ort_load_once)(ort_opts, &mut onnxruntime) })?;

        let dict_path = cstr(dict)?;
        let mut open_jtalk: Ptr = std::ptr::null_mut();
        check(unsafe { (fns.open_jtalk_new)(dict_path.as_ptr(), &mut open_jtalk) })?;

        let mut synthesizer: Ptr = std::ptr::null_mut();
        let init = unsafe { (fns.default_init_options)() };
        // acceleration_mode 1 = CPU: GPU is left for later (ADR 0007).
        let init = InitOptions { acceleration_mode: 1, ..init };
        if let Err(e) = check(unsafe { (fns.synthesizer_new)(onnxruntime, open_jtalk, init, &mut synthesizer) }) {
            unsafe { (fns.open_jtalk_delete)(open_jtalk) };
            return Err(e);
        }
        let mut voice = Voice { fns, synthesizer, open_jtalk, speakers: Vec::new(), _lib: lib };

        for vvm in vvms {
            let path = cstr(vvm)?;
            let mut model: Ptr = std::ptr::null_mut();
            voice.check(unsafe { (voice.fns.model_open)(path.as_ptr(), &mut model) })?;
            let loaded = voice.check(unsafe { (voice.fns.load_model)(voice.synthesizer, model) });
            unsafe { (voice.fns.model_delete)(model) };
            loaded?;
        }
        let json = unsafe { (voice.fns.metas_json)(voice.synthesizer) };
        let text = unsafe { CStr::from_ptr(json) }.to_string_lossy().into_owned();
        unsafe { (voice.fns.json_free)(json) };
        voice.speakers = read_speakers(&text)?;
        Ok(voice)
    }

    fn check(&self, code: Code) -> Result<()> {
        if code == 0 {
            return Ok(());
        }
        let msg = unsafe { CStr::from_ptr((self.fns.error_message)(code)) }.to_string_lossy().into_owned();
        Err(Error::Core(msg))
    }

    pub fn speakers(&self) -> &[Speaker] {
        &self.speakers
    }

    /// The style to speak with when the learner wants `wanted`.
    pub fn style(&self, wanted: Option<u32>) -> u32 {
        pick_style(&self.speakers, wanted)
    }

    /// The speaker a style belongs to, for its credit line.
    pub fn speaker_of(&self, style: u32) -> Option<&Speaker> {
        self.speakers.iter().find(|s| s.styles.iter().any(|st| st.id == style))
    }

    /// Japanese text to a WAV file in memory.
    pub fn speak(&self, text: &str, style: u32) -> Result<Vec<u8>> {
        let text = text.trim();
        if text.is_empty() {
            return Err(Error::Empty);
        }
        let c = CString::new(text).map_err(|_| Error::Empty)?;
        let opts = unsafe { (self.fns.default_tts_options)() };
        let (mut len, mut wav) = (0usize, std::ptr::null_mut());
        self.check(unsafe { (self.fns.tts)(self.synthesizer, c.as_ptr(), style, opts, &mut len, &mut wav) })?;
        let out = unsafe { std::slice::from_raw_parts(wav, len) }.to_vec();
        unsafe { (self.fns.wav_free)(wav) };
        Ok(out)
    }
}

/// Reads the speaker list VOICEVOX gives, leaving out what only sings.
pub fn read_speakers(json: &str) -> Result<Vec<Speaker>> {
    let mut all: Vec<Speaker> = serde_json::from_str(json).map_err(|e| Error::Core(format!("speaker list: {e}")))?;
    for s in &mut all {
        s.styles.retain(|st| st.kind.as_deref().is_none_or(|k| k == "talk"));
    }
    all.retain(|s| !s.styles.is_empty());
    Ok(all)
}

/// `wanted` if a speaker has it, else the normal style of [`DEFAULT_SPEAKER`], else the first.
pub fn pick_style(speakers: &[Speaker], wanted: Option<u32>) -> u32 {
    let mut ids = speakers.iter().flat_map(|s| &s.styles).map(|s| s.id);
    if let Some(id) = ids.find(|id| Some(*id) == wanted) {
        return id;
    }
    let normal = speakers.iter().find(|s| s.name == DEFAULT_SPEAKER).and_then(|s| s.styles.iter().find(|st| st.name == "ノーマル").or(s.styles.first()));
    normal.or_else(|| speakers.first().and_then(|s| s.styles.first())).map_or(0, |s| s.id)
}

impl Drop for Voice {
    fn drop(&mut self) {
        unsafe {
            (self.fns.synthesizer_delete)(self.synthesizer);
            (self.fns.open_jtalk_delete)(self.open_jtalk);
        }
    }
}
