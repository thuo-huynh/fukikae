//! The main colour of a picture, for an accent that follows the video.

/// `pixels` is RGB, three bytes each. Colours are grouped by hue and weighed by how vivid they
/// are; the answer is the average of the heaviest group. `None` for a picture without colour.
pub fn main_color(pixels: &[u8]) -> Option<[u8; 3]> {
    const HUES: usize = 24;
    let mut groups = [([0f64; 3], 0f64); HUES];
    for p in pixels.as_chunks::<3>().0 {
        let [r, g, b] = [p[0], p[1], p[2]].map(|v| f64::from(v) / 255.0);
        let (max, min) = (r.max(g).max(b), r.min(g).min(b));
        let chroma = max - min;
        // Greys, and what is too dark for its hue to be seen.
        if chroma < 0.12 || max < 0.2 {
            continue;
        }
        let hue = if max == r { (g - b) / chroma } else if max == g { 2.0 + (b - r) / chroma } else { 4.0 + (r - g) / chroma };
        let group = &mut groups[((hue.rem_euclid(6.0) / 6.0) * HUES as f64) as usize % HUES];
        let weight = chroma * chroma;
        for (sum, v) in group.0.iter_mut().zip([r, g, b]) {
            *sum += v * weight;
        }
        group.1 += weight;
    }
    let (sum, weight) = groups.into_iter().max_by(|a, b| a.1.total_cmp(&b.1))?;
    // A few stray pixels are not the picture's colour.
    (weight > pixels.len() as f64 / 3.0 * 0.002).then(|| sum.map(|v| (v / weight * 255.0).round() as u8))
}
