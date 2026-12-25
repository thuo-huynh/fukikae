//! Pasted text as a Source.
use fukikae_api::{Api, ApiError, KindDto};

fn api(name: &str) -> Api {
    let d = std::env::temp_dir().join(format!("fukikae-api-doc-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&d);
    let mut api = Api::open(&d).unwrap();
    api.load_words(std::env::var("FUKIKAE_UNIDIC").unwrap().as_ref()).expect("run scripts/fetch-unidic.sh");
    api
}

#[test]
fn pasted_text_becomes_a_text_source_with_lines() {
    let api = api("paste");
    let id = api.add_text("", "春が来た。\n桜が咲いて\nいる。\n\nきれいですね！").unwrap();

    let study = api.study(id).unwrap();
    assert_eq!(study.source.kind, KindDto::Text);
    assert_eq!(study.source.title, "春が来た。");
    assert_eq!(study.lines.iter().map(|l| l.ja.as_str()).collect::<Vec<_>>(), vec!["春が来た。", "桜が咲いている。", "きれいですね！"]);
    assert!(!study.lines[0].words.is_empty());
}

#[test]
fn a_given_title_is_kept() {
    let api = api("title");
    let id = api.add_text("  Bài đọc N4  ", "毎日日本語を勉強します。").unwrap();
    assert_eq!(api.study(id).unwrap().source.title, "Bài đọc N4");
}

#[test]
fn text_with_no_japanese_is_refused() {
    let api = api("nojp");
    assert!(matches!(api.add_text("", "Hello, this is English only."), Err(ApiError::NoJapaneseText)));
    assert!(matches!(api.add_text("", "   "), Err(ApiError::NoJapaneseText)));
    assert!(api.library().unwrap().is_empty());
}

fn pdf() -> fukikae_doc::Pdf {
    let dir = std::env::var_os("FUKIKAE_PDFIUM").map(std::path::PathBuf::from);
    fukikae_doc::Pdf::load(dir.as_deref()).expect("pdfium library (set FUKIKAE_PDFIUM)")
}

fn fixture(name: &str) -> std::path::PathBuf {
    std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../doc/tests/fixtures").join(name)
}

#[test]
fn a_pdf_becomes_a_pdf_source_titled_by_its_file_name() {
    let api = api("pdf");
    let id = api.add_pdf(&pdf(), &fixture("horizontal.pdf")).unwrap();
    let study = api.study(id).unwrap();
    assert_eq!((study.source.kind, study.source.title.as_str()), (KindDto::Pdf, "horizontal"));
    assert!(study.source.media_path.ends_with("horizontal.pdf"));
    assert_eq!(study.lines.iter().map(|l| l.page).collect::<Vec<_>>(), vec![Some(1), Some(1), Some(2)]);
}

#[test]
fn vertical_and_image_only_pdfs_explain_themselves() {
    let api = api("pdf-bad");
    let r = api.add_pdf(&pdf(), &fixture("vertical.pdf"));
    assert!(matches!(r, Err(ApiError::PdfVertical)), "{r:?}");
    assert!(matches!(api.add_pdf(&pdf(), &fixture("image-only.pdf")), Err(ApiError::PdfNoText)));
    assert!(api.library().unwrap().is_empty());
}

#[test]
fn subtitle_files_cannot_replace_a_documents_lines() {
    let api = api("doc-attach");
    let id = api.add_text("", "春が来た。").unwrap();
    let d = std::env::temp_dir().join(format!("fukikae-doc-attach-{}.srt", std::process::id()));
    std::fs::write(&d, "1\n00:00:00,000 --> 00:00:01,000\nこんにちは。\n").unwrap();
    assert!(matches!(api.attach_subtitles(id, &[d]), Err(ApiError::SubtitlesOnDocument)));
    assert_eq!(api.study(id).unwrap().lines[0].ja, "春が来た。");
}

#[test]
fn dictation_checks_an_answer_against_a_line_by_reading() {
    let api = api("dictation");
    let id = api.add_text("", "庭がとても静かでした。").unwrap();
    let line = api.study(id).unwrap().lines[0].id;
    let full = api.dictation(line, "にわがとてもしずかでした").unwrap();
    assert_eq!(full.correct, full.total);
    let part = api.dictation(line, "にわがとても").unwrap();
    assert!(part.correct < part.total && part.correct >= 2);
    assert!(part.chunks.iter().any(|c| !c.ok));
}
