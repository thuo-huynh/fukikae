//! The Model manager as the window sees it (ADR 0007).

use fukikae_models::{Error, Models, Status};
use serde::Serialize;

use crate::{parts, ApiError};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ModelState {
    Missing,
    Partial,
    Ready,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelDto {
    pub id: String,
    pub name: String,
    /// What the learner gets from it, in Vietnamese.
    pub purpose: String,
    /// Download size on this system, in bytes.
    pub size: u64,
    /// Bytes already downloaded.
    pub done: u64,
    pub state: ModelState,
    /// The app needs it: always downloaded, never removed.
    pub part: bool,
    /// Removed or paused by the learner: not downloaded automatically.
    pub held: bool,
}

fn purpose(id: &str) -> &'static str {
    match id {
        "words" => "Tách câu thành từ, ghi furigana và tô màu ngữ pháp.",
        "dictionary" => "Tra nghĩa từ, không cần mạng.",
        "ytdlp" => "Lấy phụ đề và âm thanh của video YouTube.",
        "pdf" => "Đọc chữ trong file PDF.",
        "ffmpeg" => "Mở và chuyển định dạng video trên máy, làm ảnh bìa.",
        "speech" => "Tạo phụ đề tiếng Nhật cho video chưa có phụ đề. Cần khoảng 3 GB RAM trống khi chạy.",
        "speech-light" => "Bản nhẹ cho máy yếu: chỉ cần khoảng 1,5 GB RAM trống và nhanh hơn khoảng 4 lần, nhưng nghe sai nhiều hơn. App chỉ dùng nó khi không có bản chính, nên muốn dùng thì xoá bản chính.",
        "translation" => "Dịch máy câu tiếng Nhật sang tiếng Việt khi chưa có bản dịch.",
        "translation-best" => "Dịch hay nhất, câu văn như người nói. Cần khoảng 6 GB RAM trống và dịch chậm hơn khoảng 6 lần. Có bản này thì app dùng nó thay bản dịch nhẹ.",
        "voice" => "Đọc to từ và câu cho PDF, văn bản và khi ôn tập.",
        _ => "",
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum AutoState {
    /// Every Model is ready, or was removed or paused one by one.
    Idle,
    Downloading,
    /// The network dropped; the download goes on by itself.
    WaitingNetwork,
    NoSpace,
    Paused,
    Failed,
}

/// The automatic download of the Models (ADR 0010), shown as one bar.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AutoDto {
    pub state: AutoState,
    /// The Model being downloaded.
    pub id: Option<String>,
    pub done: u64,
    pub total: u64,
    /// With `NoSpace`: bytes to free.
    pub short_by: u64,
    /// With `Failed`: a sentence for the learner.
    pub error: Option<String>,
}

impl AutoDto {
    pub fn new(state: AutoState, models: &Models) -> Self {
        let (done, total) = models.auto_bytes();
        AutoDto { state, id: None, done, total, short_by: 0, error: None }
    }
}

pub fn model_list(models: &Models) -> Vec<ModelDto> {
    models
        .registry()
        .models
        .iter()
        // On Linux some Parts come from the system.
        .filter(|m| m.local_files().next().is_some())
        .map(|m| {
            let size = m.size();
            let (state, done) = match models.status(&m.id) {
                // Downloaded, but a last step is still running.
                Ok(Status::Ready) if m.id == "dictionary" && parts::dictionary(models).is_none() => (ModelState::Partial, size),
                Ok(Status::Ready) => (ModelState::Ready, size),
                Ok(Status::Partial { done, .. }) => (ModelState::Partial, done),
                _ => (ModelState::Missing, 0),
            };
            ModelDto { id: m.id.clone(), name: m.name.clone(), purpose: purpose(&m.id).into(), size, done, state, part: m.part, held: models.held(&m.id) }
        })
        .collect()
}

impl From<Error> for ApiError {
    fn from(e: Error) -> Self {
        match e {
            Error::Paused => ApiError::ModelPaused,
            Error::Network(m) => ApiError::ModelNetwork(m),
            Error::Corrupt(name) => ApiError::ModelCorrupt(name),
            Error::Io(e) => ApiError::ModelDisk(e.to_string()),
            Error::Unpack(name, m) => ApiError::ModelDisk(format!("{name}: {m}")),
            Error::Unknown(id) | Error::NotPinned(id) => ApiError::ModelMissing(id),
        }
    }
}
