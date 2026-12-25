//! Prints the captions of a video or sound file, one `start<TAB>end<TAB>text` per Line:
//! `cargo run --release -p fukikae-speech --example hear -- <speech Model folder> <file>`
use std::path::Path;
use std::sync::atomic::AtomicBool;
use std::time::Instant;

use fukikae_core::analyze::Analyzer;
use fukikae_core::lines::rough_phrases;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let [dir, file] = args.as_slice() else { panic!("usage: hear <speech Model folder> <file>") };
    let audio = fukikae_media::Ffmpeg::from_path().speech_audio(Path::new(file)).unwrap();
    let recognizer = fukikae_speech::Recognizer::load(Path::new(dir)).unwrap();
    let analyzer = std::env::var("FUKIKAE_UNIDIC").ok().and_then(|d| Analyzer::open(d.as_ref()).ok());
    let phrases = |t: &str| analyzer.as_ref().map_or_else(|| rough_phrases(t), |a| a.phrase_starts(t));
    let started = Instant::now();
    let lines = recognizer.transcribe(&audio, &phrases, |_| {}, &AtomicBool::new(false)).unwrap();
    for l in &lines {
        println!("{}\t{}\t{}", l.start_ms, l.end_ms, l.text);
    }
    eprintln!("{} s of audio in {:.1} s", audio.len() / 16_000, started.elapsed().as_secs_f32());
}
