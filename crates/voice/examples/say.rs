//! `cargo run -p fukikae-voice --example say -- <model dir> <out.wav> <text>`
fn main() {
    let a: Vec<String> = std::env::args().collect();
    let voice = fukikae_voice::Voice::load(std::path::Path::new(&a[1])).expect("load");
    let wav = voice.speak(&a[3], voice.default_style()).expect("speak");
    std::fs::write(&a[2], wav).expect("write");
}
