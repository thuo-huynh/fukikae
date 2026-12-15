//! Japanese text out of PDF files, through the pdfium library (loaded at run time).
use std::path::Path;
use std::sync::{Mutex, OnceLock};

use fukikae_core::document::{is_vertical, split_lines};
use pdfium_render::prelude::*;

#[derive(Debug, thiserror::Error)]
pub enum PdfError {
    #[error("pdfium library not found: {0}")]
    Library(String),
    #[error("cannot open the PDF: {0}")]
    Open(String),
    #[error("the PDF is written vertically")]
    Vertical,
    #[error("the PDF has no text layer")]
    NoText,
}

/// One Line of a PDF and the page it is on, from 1.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PdfLine {
    pub text: String,
    pub page: u32,
}

/// A handle to pdfium. The library binds once per process; later loads share it.
#[derive(Clone, Copy)]
pub struct Pdf {
    pdfium: &'static Pdfium,
}

static PDFIUM: OnceLock<Pdfium> = OnceLock::new();
static BINDING: Mutex<()> = Mutex::new(());

impl Pdf {
    /// Binds pdfium from `dir` (the folder holding pdfium.dll / libpdfium.so), else from the system.
    pub fn load(dir: Option<&Path>) -> Result<Pdf, PdfError> {
        let _guard = BINDING.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(p) = PDFIUM.get() {
            return Ok(Pdf { pdfium: p });
        }
        let bindings = match dir {
            Some(d) => Pdfium::bind_to_library(Pdfium::pdfium_platform_library_name_at_path(d)),
            None => Pdfium::bind_to_system_library(),
        }
        .map_err(|e| PdfError::Library(e.to_string()))?;
        Ok(Pdf { pdfium: PDFIUM.get_or_init(|| Pdfium::new(bindings)) })
    }

    /// Lines of every page in reading order. Vertical text and image-only PDFs are refused.
    pub fn lines(&self, path: &Path) -> Result<Vec<PdfLine>, PdfError> {
        let doc = self.pdfium.load_pdf_from_file(path, None).map_err(|e| PdfError::Open(e.to_string()))?;
        let mut points = Vec::new();
        let mut lines = Vec::new();
        for (i, page) in doc.pages().iter().enumerate() {
            let text = page.text().map_err(|e| PdfError::Open(e.to_string()))?;
            for ch in text.chars().iter() {
                let cjk = ch.unicode_char().is_some_and(|c| c as u32 >= 0x3000);
                // The origin comes from the text layer itself, so it does not depend on
                // having the PDF's font installed (glyph bounds do).
                if let (true, Ok((x, y))) = (cjk, ch.origin()) {
                    points.push((x.value, y.value));
                }
            }
            lines.extend(split_lines(&text.all()).into_iter().map(|text| PdfLine { text, page: i as u32 + 1 }));
        }
        // Layout first: a vertical page can come out of pdfium as glyphs without usable text.
        if is_vertical(&points) {
            return Err(PdfError::Vertical);
        }
        if lines.is_empty() {
            return Err(PdfError::NoText);
        }
        Ok(lines)
    }
}
