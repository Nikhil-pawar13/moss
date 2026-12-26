use std::f32::consts::PI;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::Duration;

use ringbuf::traits::Consumer;
use ringbuf::HeapCons;
use rustfft::num_complex::Complex;
use rustfft::{Fft, FftPlanner};
use serde::Serialize;
use tauri::ipc::Channel;

pub const FFT_SIZE: usize = 1024;
pub const NUM_BANDS: usize = 40;
pub const WAVEFORM_POINTS: usize = 64;
pub const MIN_FREQ_HZ: f32 = 30.0;
pub const MAX_FREQ_HZ: f32 = 16_000.0;
const FRAME_INTERVAL_MS: u64 = 25; // ~40 Hz
const IDLE_INTERVAL_MS: u64 = 60;
const ATTACK_ALPHA: f32 = 0.65;
const RELEASE_ALPHA: f32 = 0.18;
const PEAK_DECAY: f32 = 0.022;
const DB_FLOOR: f32 = -62.0;
const DB_CEIL: f32 = -3.0;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VisualizerFrame {
    pub bands: Vec<f32>,
    pub peaks: Vec<f32>,
    pub waveform: Vec<f32>,
}

impl VisualizerFrame {
    pub fn silent() -> Self {
        Self {
            bands: vec![0.0; NUM_BANDS],
            peaks: vec![0.0; NUM_BANDS],
            waveform: vec![0.0; WAVEFORM_POINTS],
        }
    }
}

/// Returns `true` only when the visualizer tap is explicitly active and audio is playing.
pub fn should_process_fft(tap_enabled: bool, is_playing: bool) -> bool {
    tap_enabled && is_playing
}

/// Returns the logarithmic band edge frequencies `[f_0, ..., f_NUM_BANDS]` in Hz.
pub fn log_band_edges(min_hz: f32, max_hz: f32, bands: usize) -> Vec<f32> {
    let ratio = (max_hz / min_hz).powf(1.0 / bands as f32);
    (0..=bands).map(|i| min_hz * ratio.powi(i as i32)).collect()
}

/// Maps a frequency (Hz) to its corresponding logarithmic band index in `0..NUM_BANDS`.
pub fn frequency_to_band(freq_hz: f32, sample_rate: u32) -> usize {
    let nyquist = (sample_rate as f32 * 0.5).max(MIN_FREQ_HZ + 1.0);
    let max_hz = MAX_FREQ_HZ.min(nyquist);
    let clamped = freq_hz.clamp(MIN_FREQ_HZ, max_hz);
    let norm = (clamped / MIN_FREQ_HZ).ln() / (max_hz / MIN_FREQ_HZ).ln();
    ((norm * NUM_BANDS as f32).floor() as usize).min(NUM_BANDS - 1)
}

/// Real-time Hann-windowed FFT analyzer producing 40 log-spaced spectrum bands,
/// falling peak-hold caps, and a 64-point time-domain waveform slice.
pub struct FftAnalyzer {
    fft: Arc<dyn Fft<f32>>,
    window: Vec<f32>,
    window_sum: f32,
    buffer: Vec<Complex<f32>>,
    scratch: Vec<Complex<f32>>,
    prev_bands: Vec<f32>,
    peaks: Vec<f32>,
}

impl Default for FftAnalyzer {
    fn default() -> Self {
        Self::new()
    }
}

impl FftAnalyzer {
    pub fn new() -> Self {
        let mut planner = FftPlanner::<f32>::new();
        let fft = planner.plan_fft_forward(FFT_SIZE);
        let scratch_len = fft.get_inplace_scratch_len();

        let window: Vec<f32> = (0..FFT_SIZE)
            .map(|i| 0.5 * (1.0 - (2.0 * PI * i as f32 / (FFT_SIZE - 1) as f32).cos()))
            .collect();
        let window_sum: f32 = window.iter().copied().sum();

        Self {
            fft,
            window,
            window_sum: window_sum.max(1.0),
            buffer: vec![Complex::new(0.0, 0.0); FFT_SIZE],
            scratch: vec![Complex::new(0.0, 0.0); scratch_len],
            prev_bands: vec![0.0; NUM_BANDS],
            peaks: vec![0.0; NUM_BANDS],
        }
    }

    pub fn reset(&mut self) {
        self.prev_bands.fill(0.0);
        self.peaks.fill(0.0);
    }

    pub fn analyze(&mut self, samples: &[f32], sample_rate: u32) -> VisualizerFrame {
        let sr = sample_rate.max(8_000);
        let half = FFT_SIZE / 2;
        let bin_hz = sr as f32 / FFT_SIZE as f32;

        // Build downsampled 64-point waveform slice from latest samples.
        let mut waveform = vec![0.0_f32; WAVEFORM_POINTS];
        let step = (samples.len().max(1)) as f32 / WAVEFORM_POINTS as f32;
        let mut max_abs = 0.0_f32;
        for (i, dst) in waveform.iter_mut().enumerate() {
            let start = (i as f32 * step).floor() as usize;
            let s = samples.get(start).copied().unwrap_or(0.0).clamp(-1.0, 1.0);
            *dst = s;
            max_abs = max_abs.max(s.abs());
        }

        // Apply Hann window into FFT buffer (zero-pad if fewer than FFT_SIZE samples).
        for i in 0..FFT_SIZE {
            let s = samples.get(i).copied().unwrap_or(0.0);
            self.buffer[i] = Complex::new(s * self.window[i], 0.0);
        }

        // Fast silence path: avoid unnecessary dB noise when input is pure silence.
        if max_abs < 1e-6 && samples.iter().all(|&s| s.abs() < 1e-6) {
            self.prev_bands.fill(0.0);
            self.peaks.fill(0.0);
            return VisualizerFrame::silent();
        }

        self.fft
            .process_with_scratch(&mut self.buffer, &mut self.scratch);

        // Compute normalized single-sided magnitude spectrum.
        let mut mags = vec![0.0_f32; half + 1];
        for (k, m) in mags.iter_mut().enumerate().take(half + 1) {
            let c = self.buffer[k];
            *m = (2.0 * c.norm() / self.window_sum).max(0.0);
        }

        let max_hz = MAX_FREQ_HZ.min(sr as f32 * 0.5);
        let edges = log_band_edges(MIN_FREQ_HZ, max_hz, NUM_BANDS);
        let mut bands = vec![0.0_f32; NUM_BANDS];

        for b in 0..NUM_BANDS {
            let f_lo = edges[b];
            let f_hi = edges[b + 1];
            let k_lo = (f_lo / bin_hz).floor() as usize;
            let k_hi = (f_hi / bin_hz).ceil() as usize;

            let raw_mag = if k_hi > k_lo + 1 {
                let lo = k_lo.max(1).min(half);
                let hi = k_hi.max(lo).min(half);
                let mut peak = 0.0_f32;
                for &m in &mags[lo..=hi] {
                    peak = peak.max(m);
                }
                peak
            } else {
                // Linearly interpolate bin energy for narrow sub-bass/low bands.
                let f_mid = (f_lo * f_hi).sqrt();
                let pos = (f_mid / bin_hz).clamp(0.0, (half - 1) as f32);
                let i0 = pos.floor() as usize;
                let frac = pos - i0 as f32;
                mags[i0] * (1.0 - frac) + mags[i0 + 1] * frac
            };

            let normalized = if raw_mag <= 1e-7 {
                0.0
            } else {
                let db = 20.0 * raw_mag.log10();
                ((db - DB_FLOOR) / (DB_CEIL - DB_FLOOR)).clamp(0.0, 1.0)
            };

            let prev = self.prev_bands[b];
            let alpha = if normalized > prev {
                ATTACK_ALPHA
            } else {
                RELEASE_ALPHA
            };
            let smoothed = (prev + (normalized - prev) * alpha).clamp(0.0, 1.0);
            self.prev_bands[b] = smoothed;
            bands[b] = smoothed;

            if smoothed >= self.peaks[b] {
                self.peaks[b] = smoothed;
            } else {
                self.peaks[b] = (self.peaks[b] - PEAK_DECAY).max(smoothed).clamp(0.0, 1.0);
            }
        }

        VisualizerFrame {
            bands,
            peaks: self.peaks.clone(),
            waveform,
        }
    }
}

/// Manages the optional real-time FFT streaming worker thread gated by `tap_enabled`.
pub struct VisualizerController {
    tap_enabled: Arc<AtomicBool>,
    playing_flag: Arc<AtomicBool>,
    output_sample_rate: Arc<AtomicU32>,
    tap_cons_slot: Arc<Mutex<Option<HeapCons<f32>>>>,
    session_id: Arc<AtomicU64>,
    worker: Mutex<Option<JoinHandle<()>>>,
}

impl VisualizerController {
    pub fn new(
        tap_enabled: Arc<AtomicBool>,
        playing_flag: Arc<AtomicBool>,
        output_sample_rate: Arc<AtomicU32>,
        tap_cons_slot: Arc<Mutex<Option<HeapCons<f32>>>>,
    ) -> Self {
        Self {
            tap_enabled,
            playing_flag,
            output_sample_rate,
            tap_cons_slot,
            session_id: Arc::new(AtomicU64::new(0)),
            worker: Mutex::new(None),
        }
    }

    pub fn is_enabled(&self) -> bool {
        self.tap_enabled.load(Ordering::Acquire)
    }

    pub fn start(&self, on_frame: Channel<VisualizerFrame>) {
        // Bump session token so any previous loop exits cleanly.
        let my_session = self.session_id.fetch_add(1, Ordering::AcqRel) + 1;
        self.tap_enabled.store(true, Ordering::Release);

        // Drain any stale previous thread handle before spawning.
        if let Ok(mut slot) = self.worker.lock() {
            if let Some(prev) = slot.take() {
                let _ = prev.join();
            }
        }

        let tap_enabled = Arc::clone(&self.tap_enabled);
        let playing_flag = Arc::clone(&self.playing_flag);
        let sample_rate = Arc::clone(&self.output_sample_rate);
        let cons_slot = Arc::clone(&self.tap_cons_slot);
        let session_ref = Arc::clone(&self.session_id);

        let handle = thread::Builder::new()
            .name("moss-visualizer-fft".into())
            .spawn(move || {
                let mut analyzer = FftAnalyzer::new();
                let mut rolling = vec![0.0_f32; FFT_SIZE];
                let mut scratch = [0.0_f32; 2048];
                let mut sent_paused_zero = false;

                while session_ref.load(Ordering::Acquire) == my_session
                    && tap_enabled.load(Ordering::Acquire)
                {
                    let is_playing = playing_flag.load(Ordering::Acquire);
                    if !should_process_fft(true, is_playing) {
                        if !sent_paused_zero {
                            analyzer.reset();
                            rolling.fill(0.0);
                            let _ = on_frame.send(VisualizerFrame::silent());
                            sent_paused_zero = true;
                        }
                        thread::sleep(Duration::from_millis(IDLE_INTERVAL_MS));
                        continue;
                    }
                    sent_paused_zero = false;

                    let mut read_total = 0usize;
                    if let Ok(mut guard) = cons_slot.lock() {
                        if let Some(cons) = guard.as_mut() {
                            loop {
                                let n = cons.pop_slice(&mut scratch);
                                if n == 0 {
                                    break;
                                }
                                read_total += n;
                                if n >= FFT_SIZE {
                                    rolling.copy_from_slice(&scratch[n - FFT_SIZE..n]);
                                } else {
                                    rolling.copy_within(n..FFT_SIZE, 0);
                                    rolling[FFT_SIZE - n..FFT_SIZE].copy_from_slice(&scratch[..n]);
                                }
                            }
                        }
                    }

                    if read_total > 0 {
                        let sr = sample_rate.load(Ordering::Acquire);
                        let frame = analyzer.analyze(&rolling, sr);
                        if on_frame.send(frame).is_err() {
                            tap_enabled.store(false, Ordering::Release);
                            break;
                        }
                    }

                    thread::sleep(Duration::from_millis(FRAME_INTERVAL_MS));
                }
            });

        if let Ok(join) = handle {
            if let Ok(mut slot) = self.worker.lock() {
                *slot = Some(join);
            }
        }
    }

    pub fn stop(&self) {
        self.tap_enabled.store(false, Ordering::Release);
        self.session_id.fetch_add(1, Ordering::AcqRel);

        if let Ok(mut slot) = self.worker.lock() {
            if let Some(handle) = slot.take() {
                let _ = handle.join();
            }
        }

        // Flush any leftover unread samples so reopening starts crisp.
        if let Ok(mut guard) = self.tap_cons_slot.lock() {
            if let Some(cons) = guard.as_mut() {
                let mut discard = [0.0_f32; 512];
                while cons.pop_slice(&mut discard) > 0 {}
            }
        }
    }
}

impl Drop for VisualizerController {
    fn drop(&mut self) {
        self.stop();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn silence_produces_all_zero_bands_and_waveform() {
        let mut analyzer = FftAnalyzer::new();
        let silence = vec![0.0_f32; FFT_SIZE];
        let frame = analyzer.analyze(&silence, 48_000);

        assert_eq!(frame.bands.len(), NUM_BANDS);
        assert_eq!(frame.peaks.len(), NUM_BANDS);
        assert_eq!(frame.waveform.len(), WAVEFORM_POINTS);
        assert!(frame.bands.iter().all(|&b| b == 0.0));
        assert!(frame.peaks.iter().all(|&p| p == 0.0));
        assert!(frame.waveform.iter().all(|&w| w == 0.0));
    }

    #[test]
    fn pure_440hz_sine_peaks_in_expected_low_mid_band() {
        let sr = 48_000_u32;
        let samples: Vec<f32> = (0..FFT_SIZE)
            .map(|i| 0.8 * (2.0 * PI * 440.0 * i as f32 / sr as f32).sin())
            .collect();

        let mut analyzer = FftAnalyzer::new();
        let frame = analyzer.analyze(&samples, sr);

        assert!(frame.bands.iter().all(|&b| (0.0..=1.0).contains(&b)));
        let (peak_idx, &peak_val) = frame
            .bands
            .iter()
            .enumerate()
            .max_by(|a, b| a.1.partial_cmp(b.1).unwrap())
            .unwrap();

        let expected = frequency_to_band(440.0, sr);
        assert!(peak_val > 0.5, "440 Hz tone should produce strong band energy, got {peak_val}");
        assert!(
            peak_idx.abs_diff(expected) <= 1,
            "expected peak near band {expected} (440 Hz), got band {peak_idx}"
        );
    }

    #[test]
    fn tap_enabled_gating_prevents_fft_processing_when_disabled() {
        assert!(!should_process_fft(false, false));
        assert!(!should_process_fft(false, true));
        assert!(!should_process_fft(true, false));
        assert!(should_process_fft(true, true));
    }
}
