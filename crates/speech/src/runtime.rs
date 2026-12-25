//! onnxruntime, loaded once from the file that comes with the Model.

use std::path::{Path, PathBuf};
use std::sync::Mutex;

use ort::environment::Environment;

use crate::{Error, Result};

/// onnxruntime allows one environment per process, so it stays even when the Model is
/// removed and downloaded again.
static ENVIRONMENT: Mutex<Option<(PathBuf, Environment)>> = Mutex::new(None);

pub fn environment(library: &Path) -> Result<Environment> {
    let mut kept = ENVIRONMENT.lock().unwrap_or_else(|p| p.into_inner());
    if let Some((_, env)) = kept.as_ref() {
        return Ok(env.clone());
    }
    let failed = |e: String| Error::Runtime(e);
    let env = ort::init_from(library)
        .map_err(|e| failed(e.to_string()))?
        .with_name("fukikae")
        .build()
        .map_err(|e| failed(e.to_string()))?;
    *kept = Some((library.to_path_buf(), env.clone()));
    Ok(env)
}

/// Whether the library in use comes from this folder. Windows does not delete a loaded DLL.
pub fn in_use(dir: &Path) -> bool {
    ENVIRONMENT.lock().unwrap_or_else(|p| p.into_inner()).as_ref().is_some_and(|(library, _)| library.starts_with(dir))
}
