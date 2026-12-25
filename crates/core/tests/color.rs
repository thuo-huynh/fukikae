use fukikae_core::color::main_color;

fn picture(parts: &[([u8; 3], usize)]) -> Vec<u8> {
    parts.iter().flat_map(|(c, n)| std::iter::repeat_n(*c, *n).flatten()).collect()
}

#[test]
fn a_vivid_colour_wins_over_a_large_dull_background() {
    assert_eq!(main_color(&picture(&[([40, 42, 45], 800), ([120, 140, 120], 150), ([230, 90, 30], 50)])), Some([230, 90, 30]));
}

#[test]
fn a_picture_without_colour_has_no_main_colour() {
    assert_eq!(main_color(&picture(&[([0, 0, 0], 10), ([128, 128, 130], 10), ([255, 255, 255], 10)])), None);
    assert_eq!(main_color(&[]), None);
}
