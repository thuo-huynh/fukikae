use std::cell::RefCell;
use std::path::PathBuf;

use fukikae_translate::{prompt, Error, Session, Tone, Translator};

/// A Model that gives these answers in turn, and the prompts it was given.
fn scripted<'a>(answers: &'a [&'a str], asked: &'a RefCell<Vec<String>>) -> impl Fn(&str, usize) -> Result<String, Error> + 'a {
    move |prompt, _| {
        let mut asked = asked.borrow_mut();
        asked.push(prompt.to_string());
        answers.get(asked.len() - 1).map(|a| a.to_string()).ok_or_else(|| Error::Server("no more answers".into()))
    }
}

fn texts(out: Vec<Result<String, Error>>) -> Vec<String> {
    out.into_iter().map(|r| r.unwrap_or_else(|e| format!("ERR {e}"))).collect()
}

#[test]
fn a_sentence_is_asked_whole_and_comes_back_as_its_lines() {
    let asked = RefCell::default();
    let mut s = Session::new(Tone::Spoken, scripted(&["Nhưng mà, | sai cũng không sao đâu."], &asked));
    assert_eq!(texts(s.sentence(&["でもね、", "間違えても全然大丈夫です。"])), ["Nhưng mà,", "sai cũng không sao đâu."]);
    assert!(asked.borrow()[0].ends_with("でもね、 | 間違えても全然大丈夫です。"));
    assert!(asked.borrow()[0].contains("spoken Vietnamese"));
}

#[test]
fn the_next_sentence_knows_the_one_before() {
    let asked = RefCell::default();
    let mut s = Session::new(Tone::Written, scripted(&["Tôi đã đến một ngôi chùa.", "Khu vườn rất đẹp."], &asked));
    s.sentence(&["お寺に行きました。"]);
    s.sentence(&["庭がきれいでした。"]);
    assert!(!asked.borrow()[0].contains("Background"));
    assert!(asked.borrow()[1].contains("お寺に行きました。 => Tôi đã đến một ngôi chùa."));
    assert!(!asked.borrow()[1].contains("spoken"), "a document is not somebody talking");
}

#[test]
fn an_answer_with_the_wrong_number_of_parts_is_asked_again_line_by_line() {
    let asked = RefCell::default();
    let mut s = Session::new(Tone::Spoken, scripted(&["Gộp thành một câu.", "Nhưng mà,", "không sao đâu."], &asked));
    assert_eq!(texts(s.sentence(&["でもね、", "大丈夫です。"])), ["Nhưng mà,", "không sao đâu."]);
}

#[test]
fn repeating_the_sentence_before_is_not_a_translation() {
    let asked = RefCell::default();
    let mut s = Session::new(Tone::Spoken, scripted(&["Bạn khỏe không?", "Bạn khỏe không?", "Hẹn gặp lại nhé."], &asked));
    s.sentence(&["元気ですか？"]);
    assert_eq!(texts(s.sentence(&["また会いましょう。"])), ["Hẹn gặp lại nhé."]);
    assert!(!asked.borrow()[2].contains("Background"), "asked again without what misled it");
}

#[test]
fn a_lost_server_fails_every_line_without_asking_on() {
    let asked = RefCell::default();
    let mut s = Session::new(Tone::Spoken, scripted(&[], &asked));
    assert!(s.sentence(&["でもね、", "大丈夫です。"]).iter().all(|r| matches!(r, Err(Error::Server(_)))));
    assert_eq!(asked.borrow().len(), 1);
}

#[test]
fn japanese_or_endless_answers_are_refused_but_quoted_words_are_fine() {
    assert!(!prompt::usable("元気ですか？", "元気ですか？"));
    assert!(!prompt::usable("はい。", &"vâng ".repeat(40)));
    assert!(prompt::usable("「は」と「が」の違い", "Sự khác nhau giữa 「は」 và 「が」"));
}

#[test]
fn a_bar_in_the_text_is_not_a_delimiter() {
    assert!(prompt::ask(&["A｜B", "C"], None, Tone::Spoken).ends_with("A/B | C"));
    assert_eq!(prompt::cut("một | hai", 1).unwrap(), ["một hai"]);
}

#[test]
fn a_folder_without_the_model_files_is_reported_missing() {
    let dir = std::env::temp_dir().join(format!("fk-tr-empty-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    assert!(matches!(Translator::load(&dir), Err(Error::Missing(_))));
}

/// Prints the translations too, so a person can judge how they read.
#[test]
#[ignore = "needs the translation Models in $FUKIKAE_MODELS"]
fn a_video_reads_as_vietnamese_with_every_line_in_place() {
    let sentences: &[&[&str]] = &[
        &["Bite size Japaneseのレイラです。"],
        &["元気ですか？"],
        &["今日のエピソードでは、", "「自然な日本語って何？」ということについて", "みなさんと一緒に、考えてみたいなと思っています。"],
        &["私も今、英語の勉強、頑張ってるんだけど", "なかなかうまくならなくて、", "ちょっと落ち込むこともあるんですよね。"],
        &["「不自然な日本語は恥ずかしい」って", "みなさんも、絶対思ってますよね？"],
        &["でもね、", "間違えても全然大丈夫です。"],
        &["この間、友達とカフェに行ったんですけど、", "隣の人がすごく大きい声で電話してて、", "うるさいなあって思っちゃいました。"],
        &["そしたら友達が「まあまあ、落ち着いて」って。"],
        &["部長、こちらの資料をご確認いただけますでしょうか。"],
        &["今日は京都の古いお寺に行きました。"],
        &["庭がとても静かできれいでした。"],
        &["「は」と「が」の違い、", "難しいですよね。"],
    ];
    let models = PathBuf::from(std::env::var("FUKIKAE_MODELS").expect("FUKIKAE_MODELS"));
    let ids: Vec<&str> = ["translation", "translation-best"].into_iter().filter(|id| models.join(id).exists()).collect();
    assert!(!ids.is_empty());
    for id in ids {
        let tr = Translator::load(&models.join(id)).unwrap();
        let started = std::time::Instant::now();
        let mut session = tr.session(Tone::Spoken);
        let mut vi = Vec::new();
        for s in sentences {
            for (ja, r) in s.iter().zip(session.sentence(s)) {
                let r = r.unwrap_or_else(|e| panic!("{id}: {ja}: {e}"));
                println!("{id} | {ja} -> {r}");
                vi.push(r);
            }
        }
        println!("{id}: {} lines in {:.1} s", vi.len(), started.elapsed().as_secs_f32());
        assert!(vi[1].contains("khỏe"), "{}", vi[1]);
        assert!(vi.iter().any(|l| l.contains("Kyoto")));
        let mut different = vi.clone();
        different.sort();
        different.dedup();
        assert_eq!(different.len(), vi.len(), "no Line repeats another");
    }
}
