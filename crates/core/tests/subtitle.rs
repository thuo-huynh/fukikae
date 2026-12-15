use fukikae_core::subtitle::{parse, Cue, Format};

fn cue(start_ms: u64, end_ms: u64, text: &str) -> Cue {
    Cue { start_ms, end_ms, text: text.to_string() }
}

#[test]
fn srt_cues_keep_timing_and_join_multiline_text() {
    let srt = "1\n00:04:21,000 --> 00:04:26,500\n今日は京都の\n古いお寺に行きました。\n\n2\n00:04:27,010 --> 00:04:31,000\n朝早く行ったので、\n";
    let cues = parse(srt, Format::Srt).unwrap();
    assert_eq!(cues, vec![
        cue(261_000, 266_500, "今日は京都の\n古いお寺に行きました。"),
        cue(267_010, 271_000, "朝早く行ったので、"),
    ]);
}

#[test]
fn vtt_with_bom_crlf_header_and_cue_settings() {
    let vtt = "\u{feff}WEBVTT\r\nKind: captions\r\n\r\n00:01.500 --> 00:03.250 align:start position:10%\r\n庭がとても静かで、\r\n\r\nnote-id\r\n00:00:04.000 --> 00:00:06.000\r\nきれいでした。\r\n";
    let cues = parse(vtt, Format::Vtt).unwrap();
    assert_eq!(cues, vec![cue(1_500, 3_250, "庭がとても静かで、"), cue(4_000, 6_000, "きれいでした。")]);
}

#[test]
fn ass_dialogue_events_drop_override_tags_and_comments() {
    let ass = "[Script Info]\nTitle: test\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\nComment: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,ignore me\nDialogue: 0,0:00:01.00,0:00:03.50,Default,,0,0,0,,{\\an8\\i1}実は、{\\i0}ここに\\N来るのは三回目なんです。\nDialogue: 0,0:01:02.05,0:01:04.00,Default,,0,0,0,,毎回、新しい発見があります, ね\n";
    let cues = parse(ass, Format::Ass).unwrap();
    assert_eq!(cues, vec![
        cue(1_000, 3_500, "実は、ここに\n来るのは三回目なんです。"),
        cue(62_050, 64_000, "毎回、新しい発見があります, ね"),
    ]);
}

#[test]
fn text_without_cues_is_an_error() {
    assert!(parse("just some notes\n", Format::Srt).is_err());
}

#[test]
fn blank_lines_holding_spaces_still_separate_cues() {
    let srt = "1\n00:00:01,000 --> 00:00:02,000\nA\n \t\n2\n00:00:03,000 --> 00:00:04,000\nB\n";
    assert_eq!(parse(srt, Format::Srt).unwrap(), vec![cue(1_000, 2_000, "A"), cue(3_000, 4_000, "B")]);
}

#[test]
fn a_garbled_timestamp_is_skipped_not_a_crash() {
    let srt = "1\n00:00:01.éé --> 00:00:02,000\nA\n\n2\n00:00:03,000 --> 00:00:04,000\nB\n";
    assert_eq!(parse(srt, Format::Srt).unwrap(), vec![cue(3_000, 4_000, "B")]);
}

#[test]
fn formatting_tags_are_removed_from_srt_and_vtt_text() {
    let srt = "1\n00:00:01,000 --> 00:00:02,000\n{\\an8}<i>今日は</i><font color=\"#ffff00\">京都</font>\n";
    assert_eq!(parse(srt, Format::Srt).unwrap(), vec![cue(1_000, 2_000, "今日は京都")]);
    let vtt = "WEBVTT\n\n00:01.000 --> 00:02.000\n<c.yellow>静か</c><00:01.500>です\n";
    assert_eq!(parse(vtt, Format::Vtt).unwrap(), vec![cue(1_000, 2_000, "静かです")]);
}
