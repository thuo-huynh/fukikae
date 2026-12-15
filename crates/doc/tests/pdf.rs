//! Needs the pdfium library: set FUKIKAE_PDFIUM to the folder that holds it.
use std::path::{Path, PathBuf};

use fukikae_doc::{Pdf, PdfError};

fn pdf() -> Pdf {
    let dir = std::env::var_os("FUKIKAE_PDFIUM").map(PathBuf::from);
    Pdf::load(dir.as_deref()).expect("pdfium library (set FUKIKAE_PDFIUM)")
}

fn fixture(name: &str) -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures").join(name)
}

#[test]
fn a_horizontal_pdf_gives_lines_with_their_pages() {
    let lines = pdf().lines(&fixture("horizontal.pdf")).unwrap();
    let got: Vec<_> = lines.iter().map(|l| (l.text.as_str(), l.page)).collect();
    assert_eq!(got, vec![("春が来ました。", 1), ("桜が咲いています。", 1), ("散歩に行きましょう！", 2)]);
}

#[test]
fn a_vertical_pdf_is_refused() {
    assert!(matches!(pdf().lines(&fixture("vertical.pdf")), Err(PdfError::Vertical)));
}

#[test]
fn a_pdf_without_text_is_refused() {
    assert!(matches!(pdf().lines(&fixture("image-only.pdf")), Err(PdfError::NoText)));
}

#[test]
fn a_missing_file_is_an_open_error() {
    assert!(matches!(pdf().lines(Path::new("/nope/missing.pdf")), Err(PdfError::Open(_))));
}
