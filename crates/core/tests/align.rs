use fukikae_core::align::pair_by_overlap;
use fukikae_core::subtitle::Cue;

fn cue(start_ms: u64, end_ms: u64, text: &str) -> Cue {
    Cue { start_ms, end_ms, text: text.into() }
}

#[test]
fn each_japanese_cue_gets_the_vietnamese_cue_it_overlaps_most() {
    let ja = vec![cue(0, 2_000, "A"), cue(2_000, 5_000, "B"), cue(9_000, 10_000, "C")];
    let vi = vec![cue(100, 1_900, "a"), cue(1_800, 2_600, "x"), cue(2_500, 5_200, "b")];
    // A overlaps a by 1800 and x by 200 -> a. B overlaps x by 600 and b by 2500 -> b. C overlaps nothing.
    assert_eq!(pair_by_overlap(&ja, &vi), vec![Some(0), Some(2), None]);
}
