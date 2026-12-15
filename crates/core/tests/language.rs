use fukikae_core::language::{detect, Lang};

#[test]
fn japanese_subtitles_are_detected_as_japanese() {
    assert_eq!(detect("今日は京都の古いお寺に行きました。朝早く行ったので、人が少なかったです。"), Some(Lang::Ja));
}

#[test]
fn vietnamese_subtitles_are_detected_as_vietnamese() {
    assert_eq!(detect("Hôm nay mình đã đến một ngôi chùa cổ ở Kyoto."), Some(Lang::Vi));
}

#[test]
fn japanese_with_romaji_names_is_still_japanese() {
    assert_eq!(detect("YouTubeで見たKyotoの動画です。NHKのニュースも。"), Some(Lang::Ja));
}

#[test]
fn plain_english_is_neither() {
    assert_eq!(detect("The garden was very quiet and beautiful."), None);
}
