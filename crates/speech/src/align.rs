//! When each label of a known text is said: CTC forced alignment.

/// For each of `labels`, its first frame and the frame after its last. `scores` holds
/// `classes` log-probabilities per frame. `None` when the text cannot fit the frames.
pub fn align(scores: &[f32], classes: usize, blank: usize, labels: &[usize]) -> Option<Vec<(usize, usize)>> {
    let frames = scores.len() / classes;
    if labels.is_empty() || frames == 0 {
        return None;
    }
    // States: blank, label 1, blank, label 2, ... blank.
    let states = 2 * labels.len() + 1;
    let class = |s: usize| if s % 2 == 1 { labels[s / 2] } else { blank };
    // A blank between two labels may be left out unless they are the same.
    let skips = |s: usize| s % 2 == 1 && s >= 3 && class(s) != class(s - 2);
    let score = |t: usize, s: usize| scores[t * classes + class(s)];

    let mut best = vec![f32::NEG_INFINITY; states];
    best[0] = score(0, 0);
    best[1] = score(0, 1);
    let mut steps = vec![0u8; frames * states];
    for t in 1..frames {
        let mut next = vec![f32::NEG_INFINITY; states];
        for s in 0..states {
            let mut from = (best[s], 0u8);
            if s >= 1 && best[s - 1] > from.0 {
                from = (best[s - 1], 1);
            }
            if skips(s) && best[s - 2] > from.0 {
                from = (best[s - 2], 2);
            }
            next[s] = from.0 + score(t, s);
            steps[t * states + s] = from.1;
        }
        best = next;
    }
    let mut s = if best[states - 1] > best[states - 2] { states - 1 } else { states - 2 };
    if best[s] == f32::NEG_INFINITY {
        return None;
    }
    let mut spans = vec![(usize::MAX, 0); labels.len()];
    for t in (0..frames).rev() {
        if s % 2 == 1 {
            let span = &mut spans[s / 2];
            *span = (t, span.1.max(t + 1));
        }
        s -= steps[t * states + s] as usize;
    }
    Some(spans)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Three classes, 0 is blank; the named class of each frame is by far the likeliest.
    fn frames(likely: &[usize]) -> Vec<f32> {
        likely.iter().flat_map(|&l| (0..3).map(move |c| if c == l { -0.1 } else { -5.0 })).collect()
    }

    #[test]
    fn labels_get_the_frames_where_they_are_heard() {
        assert_eq!(align(&frames(&[0, 1, 1, 0, 0, 2, 0]), 3, 0, &[1, 2]), Some(vec![(1, 3), (5, 6)]));
    }

    #[test]
    fn neighbouring_labels_need_no_silence_between_them() {
        assert_eq!(align(&frames(&[1, 2, 2]), 3, 0, &[1, 2]), Some(vec![(0, 1), (1, 3)]));
    }

    #[test]
    fn the_same_label_twice_is_told_apart_by_the_silence_between() {
        assert_eq!(align(&frames(&[1, 0, 1]), 3, 0, &[1, 1]), Some(vec![(0, 1), (2, 3)]));
    }

    #[test]
    fn a_text_longer_than_the_audio_cannot_be_aligned() {
        assert_eq!(align(&frames(&[1, 2]), 3, 0, &[1, 2, 1]), None);
        assert_eq!(align(&frames(&[1, 1]), 3, 0, &[1, 1]), None);
        assert_eq!(align(&[], 3, 0, &[1]), None);
    }
}
