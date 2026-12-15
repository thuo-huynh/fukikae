//! The Model manager as the window sees it (ADR 0007).

use fukikae_models::{Error, Models, Status};
use serde::Serialize;

use crate::ApiError;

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
}

fn purpose(id: &str) -> &'static str {
    match id {
        "speech" => "Tạo phụ đề tiếng Nhật cho video chưa có phụ đề.",
        "translation" => "Dịch máy câu tiếng Nhật sang tiếng Việt khi chưa có bản dịch.",
        "voice" => "Đọc to từ và câu cho PDF, văn bản và khi ôn tập.",
        _ => "",
    }
}

pub fn model_list(models: &Models) -> Vec<ModelDto> {
    models
        .registry()
        .models
        .iter()
        .map(|m| {
            let size = m.size();
            let (state, done) = match models.status(&m.id) {
                Ok(Status::Ready) => (ModelState::Ready, size),
                Ok(Status::Partial { done, .. }) => (ModelState::Partial, done),
                _ => (ModelState::Missing, 0),
            };
            ModelDto { id: m.id.clone(), name: m.name.clone(), purpose: purpose(&m.id).into(), size, done, state }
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
