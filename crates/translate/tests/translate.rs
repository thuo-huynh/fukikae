use std::path::PathBuf;

use fukikae_translate::{Error, Translator};

fn models() -> PathBuf {
    PathBuf::from(std::env::var("FUKIKAE_MODELS").expect("FUKIKAE_MODELS"))
}

fn onnxruntime() -> PathBuf {
    PathBuf::from(std::env::var("FUKIKAE_ORT").expect("FUKIKAE_ORT: path to the onnxruntime library"))
}

#[test]
fn a_folder_without_the_model_files_is_reported_missing() {
    let dir = std::env::temp_dir().join(format!("fk-tr-empty-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    assert!(matches!(Translator::load(&dir, &dir.join("no-ort")), Err(Error::Missing(_))));
}

#[test]
#[ignore = "needs the translation Model in $FUKIKAE_MODELS and onnxruntime in $FUKIKAE_ORT"]
fn japanese_lines_come_out_in_vietnamese() {
    let tr = Translator::load(&models().join("translation"), &onnxruntime()).unwrap();

    let garden = tr.translate("庭がとても静かで、きれいでした。").unwrap();
    let kyoto = tr.translate("今日は京都の古いお寺に行きました。").unwrap();

    println!("{garden}\n{kyoto}");
    assert!(garden.to_lowercase().contains("vườn"), "{garden}");
    assert!(kyoto.contains("Kyoto"), "{kyoto}");
    let k = kyoto.to_lowercase();
    assert!(k.contains("chùa") || k.contains("đền"), "a temple: {kyoto}");
}

#[test]
#[ignore = "needs the translation Model in $FUKIKAE_MODELS and onnxruntime in $FUKIKAE_ORT"]
fn an_empty_line_stays_empty() {
    let tr = Translator::load(&models().join("translation"), &onnxruntime()).unwrap();
    assert_eq!(tr.translate("  ").unwrap(), "");
}
