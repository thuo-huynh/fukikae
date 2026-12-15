//! Pairs a Vietnamese Track to a Japanese Track by time.
use crate::subtitle::Cue;

/// For each Japanese cue, the index of the Vietnamese cue with the largest time overlap.
/// Both slices must be sorted by start time. A cue with no overlap gets `None`.
pub fn pair_by_overlap(ja: &[Cue], vi: &[Cue]) -> Vec<Option<usize>> {
    let mut first = 0; // first vi cue that can still overlap
    ja.iter()
        .map(|j| {
            while first < vi.len() && vi[first].end_ms <= j.start_ms {
                first += 1;
            }
            vi[first..]
                .iter()
                .enumerate()
                .take_while(|(_, v)| v.start_ms < j.end_ms)
                .map(|(i, v)| (first + i, overlap(j, v)))
                .filter(|&(_, o)| o > 0)
                .max_by_key(|&(i, o)| (o, std::cmp::Reverse(i)))
                .map(|(i, _)| i)
        })
        .collect()
}

fn overlap(a: &Cue, b: &Cue) -> u64 {
    a.end_ms.min(b.end_ms).saturating_sub(a.start_ms.max(b.start_ms))
}
