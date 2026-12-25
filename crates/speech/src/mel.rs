//! What the encoder hears: 128 log-mel bands every 10 ms, normalized over the stretch.
//! The same steps as Cohere's `CohereAsrFeatureExtractor`, without its dither.

use std::f64::consts::PI;
use std::sync::Arc;

use realfft::{RealFftPlanner, RealToComplex};

pub const BANDS: usize = 128;
const HOP: usize = 160;
const N_FFT: usize = 512;
const WINDOW: usize = 400;
const PREEMPHASIS: f32 = 0.97;

pub struct Mel {
    fft: Arc<dyn RealToComplex<f32>>,
    window: Vec<f32>,
    /// Per band: its first FFT bin and the weights from there.
    filters: Vec<(usize, Vec<f32>)>,
}

/// Slaney's mel scale: linear below 1 kHz, logarithmic above.
fn mel_to_hz(m: f64) -> f64 {
    if m < 15.0 { m * 200.0 / 3.0 } else { 1000.0 * ((m - 15.0) * 6.4f64.ln() / 27.0).exp() }
}

fn hz_to_mel(f: f64) -> f64 {
    if f < 1000.0 { f * 3.0 / 200.0 } else { 15.0 + (f / 1000.0).ln() * 27.0 / 6.4f64.ln() }
}

impl Mel {
    pub fn new() -> Self {
        let top = hz_to_mel(8000.0);
        let edge = |i: usize| mel_to_hz(top * i as f64 / (BANDS + 1) as f64);
        let filters = (0..BANDS)
            .map(|b| {
                let (lo, mid, hi) = (edge(b), edge(b + 1), edge(b + 2));
                let weight = |bin: usize| {
                    let f = bin as f64 * 16_000.0 / N_FFT as f64;
                    ((f - lo) / (mid - lo)).min((hi - f) / (hi - mid)).max(0.0) * 2.0 / (hi - lo)
                };
                let bins: Vec<usize> = (0..=N_FFT / 2).filter(|&k| weight(k) > 0.0).collect();
                let first = bins.first().copied().unwrap_or(0);
                (first, bins.iter().map(|&k| weight(k) as f32).collect())
            })
            .collect();
        let window = (0..WINDOW).map(|i| (0.5 - 0.5 * (2.0 * PI * i as f64 / (WINDOW - 1) as f64).cos()) as f32).collect();
        Mel { fft: RealFftPlanner::<f32>::new().plan_fft_forward(N_FFT), window, filters }
    }

    /// `(frames, frames x BANDS values)`.
    pub fn features(&self, samples: &[f32]) -> (usize, Vec<f32>) {
        let frames = samples.len() / HOP;
        let mut out = Vec::with_capacity(frames * BANDS);
        let at = |i: i64| -> f32 {
            if i < 0 || i as usize >= samples.len() {
                return 0.0;
            }
            let i = i as usize;
            if i == 0 { samples[0] } else { samples[i] - PREEMPHASIS * samples[i - 1] }
        };
        let (mut input, mut spectrum) = (self.fft.make_input_vec(), self.fft.make_output_vec());
        // The window sits in the middle of the FFT frame, which is centered on the hop.
        let margin = (N_FFT - WINDOW) / 2;
        for t in 0..frames {
            input.fill(0.0);
            let from = (t * HOP) as i64 - (N_FFT / 2) as i64 + margin as i64;
            for (i, w) in self.window.iter().enumerate() {
                input[margin + i] = at(from + i as i64) * w;
            }
            self.fft.process(&mut input, &mut spectrum).expect("buffers come from the plan");
            for (first, weights) in &self.filters {
                let energy: f32 = weights.iter().zip(&spectrum[*first..]).map(|(w, c)| w * c.norm_sqr()).sum();
                out.push((energy + 2f32.powi(-24)).ln());
            }
        }
        normalize(&mut out, frames);
        (frames, out)
    }
}

fn normalize(values: &mut [f32], frames: usize) {
    if frames < 2 {
        return;
    }
    for band in 0..BANDS {
        let of_band = || values.iter().skip(band).step_by(BANDS).map(|&v| v as f64);
        let mean = of_band().sum::<f64>() / frames as f64;
        let deviation = (of_band().map(|v| (v - mean).powi(2)).sum::<f64>() / (frames - 1) as f64).sqrt();
        for v in values.iter_mut().skip(band).step_by(BANDS) {
            *v = ((*v as f64 - mean) / (deviation + 1e-5)) as f32;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Expected values come from a numpy copy of Cohere's own code.
    #[test]
    fn a_tone_and_a_sweep_give_the_values_of_the_original_front_end() {
        let samples: Vec<f32> = (0..16_000)
            .map(|i| {
                let t = i as f64 / 16_000.0;
                (0.3 * (2.0 * PI * 440.0 * t).sin() + 0.1 * (2.0 * PI * 3000.0 * t * t).sin()) as f32
            })
            .collect();
        let (frames, values) = Mel::new().features(&samples);
        assert_eq!((frames, values.len()), (100, 100 * BANDS));
        for (t, band, expected) in [(0, 0, 5.296), (10, 20, -0.677), (50, 64, -0.368), (99, 127, 5.85), (73, 100, 0.899), (30, 5, -0.322)] {
            let got = values[t * BANDS + band];
            assert!((got - expected).abs() < 0.02, "frame {t} band {band}: {got}, expected {expected}");
        }
    }
}
