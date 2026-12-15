use fukikae_media::{MediaInfo, Playback};

fn info(format: &str, v: &str, a: &str) -> MediaInfo {
    MediaInfo { format: format.into(), video_codec: Some(v.into()), audio_codec: Some(a.into()), duration_ms: None, subtitles: vec![] }
}

#[test]
fn what_each_common_file_needs_before_webview2_can_play_it() {
    assert_eq!(info("mov,mp4,m4a,3gp,3g2,mj2", "h264", "aac").playback(), Playback::Direct);
    assert_eq!(info("matroska,webm", "vp9", "opus").playback(), Playback::Direct, "a real .webm");
    assert_eq!(info("matroska,webm", "h264", "aac").playback(), Playback::Remux, "typical .mkv");
    assert_eq!(info("matroska,webm", "h264", "flac").playback(), Playback::TranscodeAudio);
    assert_eq!(info("mov,mp4,m4a,3gp,3g2,mj2", "h264", "ac3").playback(), Playback::TranscodeAudio);
    assert_eq!(info("mov,mp4,m4a,3gp,3g2,mj2", "hevc", "aac").playback(), Playback::Unsupported, "copying HEVC would not help");
}
