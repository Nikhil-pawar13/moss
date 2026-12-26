use std::fs::File;
use std::path::Path;

use rubato::{
    Resampler, SincFixedIn, SincInterpolationParameters, SincInterpolationType, WindowFunction,
};
use symphonia::core::audio::SampleBuffer;
use symphonia::core::codecs::{DecoderOptions, CODEC_TYPE_NULL};
use symphonia::core::errors::Error as SymphoniaError;
use symphonia::core::formats::FormatOptions;
use symphonia::core::io::MediaSourceStream;
use symphonia::core::meta::MetadataOptions;
use symphonia::core::probe::Hint;

use crate::audio::AudioFormat;
use crate::error::{AppError, AppResult};

const RESAMPLER_CHUNK_FRAMES: usize = 1024;

/// Perceptual volume curve (`volume^3`) mapping `[0.0, 1.0]` UI slider to linear gain.
pub fn perceptual_gain(volume: f32) -> f32 {
    if !volume.is_finite() {
        return 0.0;
    }
    let clamped = volume.clamp(0.0, 1.0);
    clamped * clamped * clamped
}

/// Normalizes interleaved `f32` PCM from `src_channels` to `dst_channels`.
pub fn normalize_channels(
    interleaved: &[f32],
    src_channels: usize,
    dst_channels: usize,
) -> Vec<f32> {
    if src_channels == 0 || dst_channels == 0 || interleaved.is_empty() {
        return Vec::new();
    }
    if src_channels == dst_channels {
        return interleaved.to_vec();
    }

    let frames = interleaved.len() / src_channels;
    let mut out = Vec::with_capacity(frames * dst_channels);

    for frame in interleaved.chunks_exact(src_channels) {
        match (src_channels, dst_channels) {
            (1, _) => {
                let s = frame[0];
                for _ in 0..dst_channels {
                    out.push(s);
                }
            }
            (_, 1) => {
                let sum: f32 = frame.iter().copied().sum();
                out.push(sum / src_channels as f32);
            }
            (n, 2) if n >= 3 => {
                // Downmix multi-channel (e.g. 5.1) cleanly into stereo L/R.
                let left = frame[0];
                let right = frame[1];
                let center = frame[2] * 0.7071;
                let surround_l = if n >= 5 { frame[4] * 0.5 } else { 0.0 };
                let surround_r = if n >= 6 { frame[5] * 0.5 } else { 0.0 };
                out.push((left + center + surround_l).clamp(-1.0, 1.0));
                out.push((right + center + surround_r).clamp(-1.0, 1.0));
            }
            _ => {
                for ch in 0..dst_channels {
                    out.push(frame.get(ch).copied().unwrap_or(frame[0]));
                }
            }
        }
    }

    out
}

/// Interleaved `f32` sample-rate converter backed by `rubato::SincFixedIn`.
/// Becomes a zero-overhead pass-through when `src_rate == dst_rate`.
pub struct AudioResampler {
    channels: usize,
    resampler: Option<SincFixedIn<f32>>,
    pending_in: Vec<Vec<f32>>,
}

impl AudioResampler {
    pub fn new(src_rate: u32, dst_rate: u32, channels: usize) -> AppResult<Self> {
        let channels = channels.max(1);
        if src_rate == 0 || dst_rate == 0 || src_rate == dst_rate {
            return Ok(Self {
                channels,
                resampler: None,
                pending_in: Vec::new(),
            });
        }

        let params = SincInterpolationParameters {
            sinc_len: 128,
            f_cutoff: 0.95,
            interpolation: SincInterpolationType::Linear,
            oversampling_factor: 128,
            window: WindowFunction::BlackmanHarris2,
        };

        let ratio = dst_rate as f64 / src_rate as f64;
        let resampler = SincFixedIn::<f32>::new(
            ratio,
            2.0,
            params,
            RESAMPLER_CHUNK_FRAMES,
            channels,
        )
        .map_err(|e| AppError::Audio(format!("Failed to initialize resampler: {e}")))?;

        Ok(Self {
            channels,
            resampler: Some(resampler),
            pending_in: vec![Vec::with_capacity(RESAMPLER_CHUNK_FRAMES * 2); channels],
        })
    }

    pub fn is_passthrough(&self) -> bool {
        self.resampler.is_none()
    }

    /// Processes interleaved samples and returns resampled interleaved output.
    pub fn process_interleaved(&mut self, input: &[f32]) -> AppResult<Vec<f32>> {
        let Some(resampler) = self.resampler.as_mut() else {
            return Ok(input.to_vec());
        };

        let frames = input.len() / self.channels;
        for f in 0..frames {
            let base = f * self.channels;
            for ch in 0..self.channels {
                self.pending_in[ch].push(input[base + ch]);
            }
        }

        let mut output_interleaved = Vec::new();
        while self.pending_in[0].len() >= RESAMPLER_CHUNK_FRAMES {
            let chunk: Vec<Vec<f32>> = self
                .pending_in
                .iter_mut()
                .map(|ch_buf| ch_buf.drain(..RESAMPLER_CHUNK_FRAMES).collect())
                .collect();

            let out_planar = resampler
                .process(&chunk, None)
                .map_err(|e| AppError::Audio(format!("Resampling failed: {e}")))?;

            let out_frames = out_planar.first().map(|c| c.len()).unwrap_or(0);
            output_interleaved.reserve(out_frames * self.channels);
            for f in 0..out_frames {
                for ch_out in &out_planar {
                    output_interleaved.push(ch_out[f]);
                }
            }
        }

        Ok(output_interleaved)
    }

    /// Drains any remaining buffered frames at EOF, padding with silence.
    pub fn flush(&mut self) -> AppResult<Vec<f32>> {
        let Some(resampler) = self.resampler.as_mut() else {
            return Ok(Vec::new());
        };

        let remaining = self.pending_in.first().map(|c| c.len()).unwrap_or(0);
        if remaining == 0 {
            return Ok(Vec::new());
        }

        let chunk: Vec<Vec<f32>> = self
            .pending_in
            .iter_mut()
            .map(|ch_buf| {
                let mut v: Vec<f32> = ch_buf.drain(..).collect();
                v.resize(RESAMPLER_CHUNK_FRAMES, 0.0);
                v
            })
            .collect();

        let out_planar = resampler
            .process(&chunk, None)
            .map_err(|e| AppError::Audio(format!("Resampler flush failed: {e}")))?;

        let out_frames = out_planar.first().map(|c| c.len()).unwrap_or(0);
        let mut output_interleaved = Vec::with_capacity(out_frames * self.channels);
        for f in 0..out_frames {
            for ch_out in &out_planar {
                output_interleaved.push(ch_out[f]);
            }
        }

        Ok(output_interleaved)
    }

    pub fn reset(&mut self) {
        if let Some(resampler) = self.resampler.as_mut() {
            resampler.reset();
        }
        for ch_buf in &mut self.pending_in {
            ch_buf.clear();
        }
    }
}

/// Validates and decodes an entire MP3/WAV/FLAC file via Symphonia into interleaved `f32`.
/// Returns `(samples, sample_rate, channels, duration_ms)`. Used in unit tests and verification.
pub fn decode_file_to_samples(path: &Path) -> AppResult<(Vec<f32>, u32, usize, u64)> {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or_default();
    if AudioFormat::from_extension(ext).is_none() {
        return Err(AppError::Validation(format!(
            "Unsupported audio format '.{ext}'. Supported formats: mp3, wav, flac"
        )));
    }

    let file = File::open(path)
        .map_err(|e| AppError::Audio(format!("Failed to open '{}': {e}", path.display())))?;
    let mss = MediaSourceStream::new(Box::new(file), Default::default());

    let mut hint = Hint::new();
    hint.with_extension(ext);

    let probed = symphonia::default::get_probe()
        .format(
            &hint,
            mss,
            &FormatOptions::default(),
            &MetadataOptions::default(),
        )
        .map_err(|e| AppError::Audio(format!("Symphonia probe failed: {e}")))?;

    let mut format = probed.format;
    let track = format
        .tracks()
        .iter()
        .find(|t| t.codec_params.codec != CODEC_TYPE_NULL)
        .ok_or_else(|| AppError::Audio("No supported audio track found".into()))?;

    let track_id = track.id;
    let sample_rate = track
        .codec_params
        .sample_rate
        .ok_or_else(|| AppError::Audio("Missing sample rate".into()))?;
    let channels = track
        .codec_params
        .channels
        .map(|c| c.count())
        .unwrap_or(2);
    let duration_ms = track
        .codec_params
        .n_frames
        .map(|frames| (frames as u128 * 1000 / sample_rate as u128) as u64)
        .unwrap_or(0);

    let mut decoder = symphonia::default::get_codecs()
        .make(&track.codec_params, &DecoderOptions::default())
        .map_err(|e| AppError::Audio(format!("Symphonia decoder init failed: {e}")))?;

    let mut samples = Vec::new();
    let mut sample_buf: Option<SampleBuffer<f32>> = None;

    loop {
        let packet = match format.next_packet() {
            Ok(p) => p,
            Err(SymphoniaError::IoError(ref e))
                if e.kind() == std::io::ErrorKind::UnexpectedEof =>
            {
                break;
            }
            Err(SymphoniaError::ResetRequired) => {
                decoder.reset();
                continue;
            }
            Err(e) => return Err(AppError::Audio(format!("Packet read error: {e}"))),
        };

        if packet.track_id() != track_id {
            continue;
        }

        let decoded = match decoder.decode(&packet) {
            Ok(d) => d,
            Err(SymphoniaError::DecodeError(_)) => continue,
            Err(e) => return Err(AppError::Audio(format!("Decode error: {e}"))),
        };

        let spec = *decoded.spec();
        let buf = sample_buf
            .get_or_insert_with(|| SampleBuffer::<f32>::new(decoded.capacity() as u64, spec));
        buf.copy_interleaved_ref(decoded);
        samples.extend_from_slice(buf.samples());
    }

    Ok((samples, sample_rate, channels, duration_ms))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn write_sine_wav(path: &Path, sample_rate: u32, frames: u32) {
        let channels: u16 = 2;
        let bits_per_sample: u16 = 16;
        let block_align = channels * (bits_per_sample / 8);
        let byte_rate = sample_rate * block_align as u32;
        let data_size = frames * block_align as u32;

        let mut buf = Vec::with_capacity((44 + data_size) as usize);
        buf.extend_from_slice(b"RIFF");
        buf.extend_from_slice(&(36 + data_size).to_le_bytes());
        buf.extend_from_slice(b"WAVE");
        buf.extend_from_slice(b"fmt ");
        buf.extend_from_slice(&16u32.to_le_bytes());
        buf.extend_from_slice(&1u16.to_le_bytes());
        buf.extend_from_slice(&channels.to_le_bytes());
        buf.extend_from_slice(&sample_rate.to_le_bytes());
        buf.extend_from_slice(&byte_rate.to_le_bytes());
        buf.extend_from_slice(&block_align.to_le_bytes());
        buf.extend_from_slice(&bits_per_sample.to_le_bytes());
        buf.extend_from_slice(b"data");
        buf.extend_from_slice(&data_size.to_le_bytes());

        for i in 0..frames {
            let t = i as f32 / sample_rate as f32;
            let sample = ((2.0 * std::f32::consts::PI * 440.0 * t).sin() * 12000.0) as i16;
            buf.extend_from_slice(&sample.to_le_bytes());
            buf.extend_from_slice(&sample.to_le_bytes());
        }
        fs::write(path, buf).unwrap();
    }

    #[test]
    fn perceptual_volume_curve_is_monotonic_and_clamped() {
        assert_eq!(perceptual_gain(-0.5), 0.0);
        assert_eq!(perceptual_gain(0.0), 0.0);
        assert!((perceptual_gain(0.5) - 0.125).abs() < 1e-6);
        assert_eq!(perceptual_gain(1.0), 1.0);
        assert_eq!(perceptual_gain(2.0), 1.0);
        assert_eq!(perceptual_gain(f32::NAN), 0.0);
    }

    #[test]
    fn channel_normalization_handles_mono_stereo_and_multichannel() {
        assert_eq!(normalize_channels(&[0.5, -0.5], 1, 2), vec![0.5, 0.5, -0.5, -0.5]);
        assert_eq!(normalize_channels(&[0.2, 0.8], 2, 1), vec![0.5]);
        let downmixed = normalize_channels(&[0.5, 0.4, 0.2, 0.0, 0.1, 0.1], 6, 2);
        assert_eq!(downmixed.len(), 2);
        assert!(downmixed[0] > 0.5 && downmixed[1] > 0.4);
    }

    #[test]
    fn resampler_converts_44100_to_48000_and_resets_cleanly() {
        let mut resampler = AudioResampler::new(44_100, 48_000, 2).unwrap();
        assert!(!resampler.is_passthrough());

        let input = vec![0.25_f32; 2048 * 2];
        let out = resampler.process_interleaved(&input).unwrap();
        assert!(!out.is_empty(), "resampler should emit converted frames");
        let flushed = resampler.flush().unwrap();
        let _ = flushed;
        resampler.reset();

        let passthrough = AudioResampler::new(48_000, 48_000, 2).unwrap();
        assert!(passthrough.is_passthrough());
    }

    #[test]
    fn symphonia_decodes_generated_wav_fixture() {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let path = std::env::temp_dir().join(format!("moss_symph_{}_{}.wav", std::process::id(), nanos));
        write_sine_wav(&path, 44_100, 4_410);

        let (samples, rate, ch, dur_ms) = decode_file_to_samples(&path).unwrap();
        assert_eq!(rate, 44_100);
        assert_eq!(ch, 2);
        assert_eq!(dur_ms, 100);
        assert_eq!(samples.len(), 4_410 * 2);
        assert!(samples.iter().any(|&s| s.abs() > 0.1), "decoded audio should contain non-silent sine");

        let _ = fs::remove_file(&path);
    }
}
