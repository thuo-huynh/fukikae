//! `build-dict <jmdict-eng.json> <Unihan_Readings.txt> <out.sqlite>`
//!
//! Sources: jmdict-simplified releases (jmdict-eng-*.json) and Unihan.zip from unicode.org.
fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let [jmdict, unihan, out] = args.as_slice() else {
        eprintln!("usage: build-dict <jmdict-eng.json> <Unihan_Readings.txt> <out.sqlite>");
        std::process::exit(2);
    };
    let out = std::path::Path::new(out);
    if out.exists() {
        eprintln!("{} already exists; pick a new path", out.display());
        std::process::exit(1);
    }
    if let Err(e) = fukikae_dict::build(jmdict.as_ref(), unihan.as_ref(), out) {
        eprintln!("build failed: {e}");
        std::process::exit(1);
    }
}
