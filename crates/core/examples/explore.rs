//! Prints raw UniDic columns for sample sentences. Dev aid for tuning Grammar role rules.
use std::borrow::Cow;
use lindera::{dictionary::load_dictionary, mode::Mode, segmenter::Segmenter};
fn main() {
    let d = load_dictionary("embedded://unidic").unwrap();
    let s = Segmenter::new(Mode::Normal, d, None);
    for text in ["今日は京都の古いお寺に行きました。", "庭がとても静かで、きれいでした。", "実は、ここに来るのは三回目なんです。", "次は秋に来たいと思っています。","朝早く行ったので、人が少なかったです。"] {
        let mut toks = s.segment(Cow::Borrowed(text)).unwrap();
        for t in toks.iter_mut() { let d = t.details().join(","); println!("{}\t{}", t.surface.as_ref(), d); }
        println!();
    }
}
