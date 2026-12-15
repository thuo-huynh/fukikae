use fukikae_store::{DocLine, NewSource, SourceKind, Store};

#[test]
fn a_document_track_keeps_its_pages_and_has_no_times() {
    let store = Store::open_in_memory().unwrap();
    let src = store
        .add_source(&NewSource { kind: SourceKind::Pdf, title: "N3 読解".into(), origin_uri: "C:/docs/n3.pdf".into(), media_path: Some("C:/docs/n3.pdf".into()), duration_ms: None })
        .unwrap();
    store
        .add_document_track(src, &[DocLine { text: "春が来た。".into(), page: Some(1) }, DocLine { text: "桜が咲く。".into(), page: Some(2) }])
        .unwrap();

    let lines = store.study_lines(src).unwrap();
    assert_eq!(lines.iter().map(|l| (l.ja.as_str(), l.page)).collect::<Vec<_>>(), vec![("春が来た。", Some(1)), ("桜が咲く。", Some(2))]);
    assert!(lines.iter().all(|l| l.start_ms == 0 && l.end_ms == 0));
    let lib = store.library().unwrap();
    assert_eq!((lib[0].kind, lib[0].line_count), (SourceKind::Pdf, 2));
}

#[test]
fn video_lines_have_no_page() {
    let store = Store::open_in_memory().unwrap();
    let src = store
        .add_source(&NewSource { kind: SourceKind::Text, title: "メモ".into(), origin_uri: String::new(), media_path: None, duration_ms: None })
        .unwrap();
    store.add_document_track(src, &[DocLine { text: "こんにちは。".into(), page: None }]).unwrap();
    assert_eq!(store.study_lines(src).unwrap()[0].page, None);
}
