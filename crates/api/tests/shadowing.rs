//! Shadowing Recordings: saved under the data folder, newest three per Line.
use fukikae_api::Api;

#[test]
fn a_fourth_recording_removes_the_oldest_file() {
    let d = std::env::temp_dir().join(format!("fukikae-api-shadow-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&d);
    let api = Api::open(&d, None).unwrap();
    let id = api.add_text("", "春が来た。").unwrap();
    let line = api.study(id).unwrap().lines[0].id;

    let saved: Vec<_> = (0..4u8).map(|i| api.save_recording(line, &[i; 16]).unwrap()).collect();
    let kept = api.recordings(line).unwrap();
    assert_eq!(kept.len(), 3);
    assert_eq!(kept[0].path, saved[3].path, "newest first");
    assert!(!std::path::Path::new(&saved[0].path).exists(), "oldest file deleted");
    assert_eq!(std::fs::read(&kept[0].path).unwrap(), vec![3u8; 16]);
    assert!(kept[0].path.starts_with(d.to_str().unwrap()));
}

#[test]
fn recordings_survive_reopening_and_go_with_their_source() {
    let d = std::env::temp_dir().join(format!("fukikae-api-shadow2-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&d);
    let (id, line, path) = {
        let api = Api::open(&d, None).unwrap();
        let id = api.add_text("", "春が来た。").unwrap();
        let line = api.study(id).unwrap().lines[0].id;
        let r = api.save_recording(line, b"webm").unwrap();
        (id, line, r.path)
    };
    let api = Api::open(&d, None).unwrap();
    assert_eq!(api.recordings(line).unwrap()[0].path, path);
    api.delete_source(id, std::path::Path::new("cache")).unwrap();
    assert!(!std::path::Path::new(&path).exists());
}
