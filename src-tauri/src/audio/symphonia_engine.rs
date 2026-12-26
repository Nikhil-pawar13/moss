use std::fs::File;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU16, AtomicU32, AtomicU64, AtomicU8, Ordering};
use std::sync::Arc;
use std::thread::{self, JoinHandle};
use std::time::Duration;

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{SampleFormat, Stream, StreamConfig};
use crossbeam_channel::{bounded, unbounded, Receiver, Sender};
use ringbuf::traits::{Consumer, Observer, Producer, Split};
use ringbuf::{HeapCons, HeapProd, HeapRb};
use symphonia::core::audio::SampleBuffer;
use symphonia::core::codecs::{Decoder, DecoderOptions, CODEC_TYPE_NULL};
use symphonia::core::errors::Error as SymphoniaError;
use symphonia::core::formats::{FormatOptions, FormatReader, SeekMode, SeekTo};
use symphonia::core::io::MediaSourceStream;
use symphonia::core::meta::MetadataOptions;
use symphonia::core::probe::Hint;
use symphonia::core::units::Time;

use crate::audio::pipeline::{normalize_channels, perceptual_gain, AudioResampler};
use crate::audio::{AudioEngine, AudioEvent, AudioFormat, PlaybackState};
use crate::error::{AppError, AppResult};
use crate::providers::StreamSource;

/// Ring buffer holds ~0.75s of interleaved stereo float audio (safe cushion against ALSA/PipeWire jitter).
const RING_BUFFER_SECONDS_NUM: usize = 3;
const RING_BUFFER_SECONDS_DEN: usize = 4;
/// Mono PCM visualizer tap ring buffer capacity (Phase 5 FFT consumer hook).
const PCM_TAP_CAPACITY: usize = 4096;

enum EngineCommand {
    Load {
        path: PathBuf,
        start_ms: u64,
        auto_play: bool,
        reply: Sender<AppResult<u64>>,
    },
    Play {
        reply: Sender<AppResult<()>>,
    },
    Pause,
    Stop,
    Seek(u64),
    Shutdown,
}

struct SharedAudioState {
    state: AtomicU8,
    volume_bits: AtomicU32,
    muted: AtomicBool,
    playing_flag: AtomicBool,
    clear_ringbuf: AtomicBool,
    consumed_frames: AtomicU64,
    seek_base_ms: AtomicU64,
    output_sample_rate: AtomicU32,
    output_channels: AtomicU16,
    duration_ms: AtomicU64,
    tap_enabled: Arc<AtomicBool>,
}

impl SharedAudioState {
    fn new() -> Self {
        Self {
            state: AtomicU8::new(PlaybackState::Stopped.as_u8()),
            volume_bits: AtomicU32::new(1.0_f32.to_bits()),
            muted: AtomicBool::new(false),
            playing_flag: AtomicBool::new(false),
            clear_ringbuf: AtomicBool::new(false),
            consumed_frames: AtomicU64::new(0),
            seek_base_ms: AtomicU64::new(0),
            output_sample_rate: AtomicU32::new(48_000),
            output_channels: AtomicU16::new(2),
            duration_ms: AtomicU64::new(0),
            tap_enabled: Arc::new(AtomicBool::new(false)),
        }
    }

    fn set_state(&self, state: PlaybackState) {
        self.state.store(state.as_u8(), Ordering::Release);
        self.playing_flag
            .store(state == PlaybackState::Playing, Ordering::Release);
    }

    fn position_ms(&self) -> u64 {
        let base = self.seek_base_ms.load(Ordering::Acquire);
        let frames = self.consumed_frames.load(Ordering::Acquire);
        let rate = self.output_sample_rate.load(Ordering::Acquire) as u64;
        let pos = if rate > 0 {
            base.saturating_add(frames.saturating_mul(1000) / rate)
        } else {
            base
        };
        let dur = self.duration_ms.load(Ordering::Acquire);
        if dur > 0 {
            pos.min(dur)
        } else {
            pos
        }
    }
}

struct OpenedTrack {
    format: Box<dyn FormatReader>,
    decoder: Box<dyn Decoder>,
    track_id: u32,
    src_sample_rate: u32,
    src_channels: usize,
    duration_ms: u64,
    resampler: AudioResampler,
    sample_buf: Option<SampleBuffer<f32>>,
    eof_reached: bool,
    pending_out: Vec<f32>,
    pending_offset: usize,
}

fn open_symphonia_track(
    path: &Path,
    dst_sample_rate: u32,
    dst_channels: usize,
) -> AppResult<OpenedTrack> {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or_default();
    if AudioFormat::from_extension(ext).is_none() {
        return Err(AppError::Validation(format!(
            "Unsupported audio format '.{ext}'. Supported formats: mp3, wav, flac"
        )));
    }
    if !path.exists() || !path.is_file() {
        return Err(AppError::NotFound(format!(
            "Audio file not found: {}",
            path.display()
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

    let format = probed.format;
    let track = format
        .tracks()
        .iter()
        .find(|t| t.codec_params.codec != CODEC_TYPE_NULL)
        .ok_or_else(|| AppError::Audio("No supported audio track found".into()))?;

    let track_id = track.id;
    let src_sample_rate = track
        .codec_params
        .sample_rate
        .ok_or_else(|| AppError::Audio("Missing audio sample rate".into()))?;
    let src_channels = track.codec_params.channels.map(|c| c.count()).unwrap_or(2);
    let duration_ms = track
        .codec_params
        .n_frames
        .map(|frames| (frames as u128 * 1000 / src_sample_rate as u128) as u64)
        .unwrap_or(0);

    let decoder = symphonia::default::get_codecs()
        .make(&track.codec_params, &DecoderOptions::default())
        .map_err(|e| AppError::Audio(format!("Symphonia decoder init failed: {e}")))?;

    let resampler = AudioResampler::new(src_sample_rate, dst_sample_rate, dst_channels)?;

    Ok(OpenedTrack {
        format,
        decoder,
        track_id,
        src_sample_rate,
        src_channels,
        duration_ms,
        resampler,
        sample_buf: None,
        eof_reached: false,
        pending_out: Vec::new(),
        pending_offset: 0,
    })
}

fn seek_track(track: &mut OpenedTrack, target_ms: u64) -> AppResult<u64> {
    let clamped = if track.duration_ms > 0 {
        target_ms.min(track.duration_ms)
    } else {
        target_ms
    };
    let time = Time::new(clamped / 1000, ((clamped % 1000) as f64) / 1000.0);

    let seeked = track
        .format
        .seek(
            SeekMode::Accurate,
            SeekTo::Time {
                time,
                track_id: Some(track.track_id),
            },
        )
        .map_err(|e| AppError::Audio(format!("Seek failed: {e}")))?;

    track.decoder.reset();
    track.resampler.reset();
    track.eof_reached = false;
    track.pending_out.clear();
    track.pending_offset = 0;

    let actual_ms = if track.src_sample_rate > 0 {
        (seeked.actual_ts as u128 * 1000 / track.src_sample_rate as u128) as u64
    } else {
        clamped
    };
    Ok(actual_ms)
}

/// Real-time audio callback helpers: ZERO allocations, ZERO mutexes, ZERO I/O.
fn fill_output_slice(
    out: &mut [f32],
    cons: &mut HeapCons<f32>,
    shared: &SharedAudioState,
    channels: usize,
) {
    if shared.clear_ringbuf.swap(false, Ordering::AcqRel) {
        let mut discard = [0.0_f32; 256];
        while cons.pop_slice(&mut discard) > 0 {}
    }

    if !shared.playing_flag.load(Ordering::Acquire) {
        out.fill(0.0);
        return;
    }

    let read = cons.pop_slice(out);
    if read < out.len() {
        out[read..].fill(0.0);
    }

    let gain = if shared.muted.load(Ordering::Acquire) {
        0.0
    } else {
        perceptual_gain(f32::from_bits(shared.volume_bits.load(Ordering::Acquire)))
    };

    if (gain - 1.0).abs() > f32::EPSILON {
        for sample in &mut out[..read] {
            *sample *= gain;
        }
    }

    if channels > 0 && read > 0 {
        shared
            .consumed_frames
            .fetch_add((read / channels) as u64, Ordering::Release);
    }
}

fn open_output_stream(
    shared: Arc<SharedAudioState>,
    event_tx: Sender<AudioEvent>,
) -> AppResult<(Stream, HeapProd<f32>, u32, usize)> {
    let host = cpal::default_host();
    let device = host
        .default_output_device()
        .ok_or_else(|| AppError::Audio("No default audio output device found".into()))?;

    let default_cfg = device
        .default_output_config()
        .map_err(|e| AppError::Audio(format!("Failed to query output config: {e}")))?;

    let sample_rate = default_cfg.sample_rate().0;
    let channels = default_cfg.channels() as usize;
    let sample_format = default_cfg.sample_format();
    let config: StreamConfig = default_cfg.into();

    shared
        .output_sample_rate
        .store(sample_rate, Ordering::Release);
    shared
        .output_channels
        .store(channels as u16, Ordering::Release);

    let ring_capacity = (sample_rate as usize)
        .saturating_mul(channels)
        .saturating_mul(RING_BUFFER_SECONDS_NUM)
        / RING_BUFFER_SECONDS_DEN;
    let rb = HeapRb::<f32>::new(ring_capacity.max(8192));
    let (prod, mut cons) = rb.split();

    let err_tx = event_tx;
    let err_shared = Arc::clone(&shared);
    let err_fn = move |err: cpal::StreamError| {
        eprintln!("[moss-audio] cpal stream error: {err}");
        err_shared.set_state(PlaybackState::Paused);
        let _ = err_tx.send(AudioEvent::DeviceError(err.to_string()));
    };

    let stream = match sample_format {
        SampleFormat::F32 => device.build_output_stream(
            &config,
            move |data: &mut [f32], _| fill_output_slice(data, &mut cons, &shared, channels),
            err_fn,
            None,
        ),
        SampleFormat::I16 => {
            let mut scratch = vec![0.0_f32; 4096];
            device.build_output_stream(
                &config,
                move |data: &mut [i16], _| {
                    let needed = data.len();
                    if needed > scratch.len() {
                        // Fallback silent frames only if backend requests unexpectedly large chunk.
                        data.fill(0);
                        return;
                    }
                    fill_output_slice(&mut scratch[..needed], &mut cons, &shared, channels);
                    for (dst, src) in data.iter_mut().zip(&scratch[..needed]) {
                        *dst = (src.clamp(-1.0, 1.0) * i16::MAX as f32) as i16;
                    }
                },
                err_fn,
                None,
            )
        }
        SampleFormat::U16 => {
            let mut scratch = vec![0.0_f32; 4096];
            device.build_output_stream(
                &config,
                move |data: &mut [u16], _| {
                    let needed = data.len();
                    if needed > scratch.len() {
                        data.fill(u16::MAX / 2);
                        return;
                    }
                    fill_output_slice(&mut scratch[..needed], &mut cons, &shared, channels);
                    for (dst, src) in data.iter_mut().zip(&scratch[..needed]) {
                        *dst = (((src.clamp(-1.0, 1.0) + 1.0) * 0.5) * u16::MAX as f32) as u16;
                    }
                },
                err_fn,
                None,
            )
        }
        other => {
            return Err(AppError::Audio(format!(
                "Unsupported output sample format: {other:?}"
            )))
        }
    }
    .map_err(|e| AppError::Audio(format!("Failed to build output stream: {e}")))?;

    stream
        .play()
        .map_err(|e| AppError::Audio(format!("Failed to start output stream: {e}")))?;

    Ok((stream, prod, sample_rate, channels))
}

fn push_mono_tap(
    tap_enabled: &AtomicBool,
    tap_prod: &mut HeapProd<f32>,
    interleaved: &[f32],
    channels: usize,
) {
    if !tap_enabled.load(Ordering::Relaxed) || channels == 0 || interleaved.is_empty() {
        return;
    }
    for frame in interleaved.chunks_exact(channels) {
        let mono = frame.iter().copied().sum::<f32>() / channels as f32;
        let _ = tap_prod.try_push(mono);
    }
}

fn run_engine_thread(
    cmd_rx: Receiver<EngineCommand>,
    event_tx: Sender<AudioEvent>,
    shared: Arc<SharedAudioState>,
    mut tap_prod: HeapProd<f32>,
) {
    let mut output_stream: Option<Stream> = None;
    let mut ring_prod: Option<HeapProd<f32>> = None;
    let mut out_rate: u32 = 48_000;
    let mut out_channels: usize = 2;
    let mut current_track: Option<OpenedTrack> = None;
    let mut current_path: Option<PathBuf> = None;
    let mut ended_notified = false;

    let ensure_output = |stream_slot: &mut Option<Stream>,
                         prod_slot: &mut Option<HeapProd<f32>>,
                         rate_slot: &mut u32,
                         ch_slot: &mut usize|
     -> AppResult<()> {
        if stream_slot.is_some() && prod_slot.is_some() {
            return Ok(());
        }
        let (stream, prod, rate, ch) = open_output_stream(Arc::clone(&shared), event_tx.clone())?;
        *stream_slot = Some(stream);
        *prod_slot = Some(prod);
        *rate_slot = rate;
        *ch_slot = ch;
        Ok(())
    };

    loop {
        // Handle all pending commands immediately without blocking when playing.
        let timeout = if shared.state.load(Ordering::Acquire) == PlaybackState::Playing.as_u8() {
            Duration::from_millis(8)
        } else {
            Duration::from_millis(40)
        };

        match cmd_rx.recv_timeout(timeout) {
            Ok(EngineCommand::Load {
                path,
                start_ms,
                auto_play,
                reply,
            }) => {
                shared.clear_ringbuf.store(true, Ordering::Release);
                shared.consumed_frames.store(0, Ordering::Release);
                ended_notified = false;

                if let Err(err) =
                    ensure_output(&mut output_stream, &mut ring_prod, &mut out_rate, &mut out_channels)
                {
                    if auto_play {
                        shared.set_state(PlaybackState::Paused);
                        let _ = reply.send(Err(err));
                        continue;
                    }
                    // Allow hydrating track metadata paused even if output device is temporarily absent.
                    eprintln!("[moss-audio] output device unavailable during paused hydrate: {err}");
                }

                match open_symphonia_track(&path, out_rate, out_channels) {
                    Ok(mut track) => {
                        let actual_start = if start_ms > 0 {
                            seek_track(&mut track, start_ms).unwrap_or(start_ms)
                        } else {
                            0
                        };
                        let dur = track.duration_ms;
                        shared.duration_ms.store(dur, Ordering::Release);
                        shared.seek_base_ms.store(actual_start, Ordering::Release);
                        current_track = Some(track);
                        current_path = Some(path);

                        if auto_play {
                            shared.set_state(PlaybackState::Playing);
                        } else {
                            shared.set_state(PlaybackState::Paused);
                        }
                        let _ = reply.send(Ok(dur));
                    }
                    Err(err) => {
                        current_track = None;
                        current_path = None;
                        shared.duration_ms.store(0, Ordering::Release);
                        shared.seek_base_ms.store(0, Ordering::Release);
                        shared.set_state(PlaybackState::Stopped);
                        let _ = reply.send(Err(err));
                    }
                }
            }
            Ok(EngineCommand::Play { reply }) => {
                if let Err(err) =
                    ensure_output(&mut output_stream, &mut ring_prod, &mut out_rate, &mut out_channels)
                {
                    shared.set_state(PlaybackState::Paused);
                    let _ = reply.send(Err(err));
                    continue;
                }
                if let Some(stream) = output_stream.as_ref() {
                    if let Err(err) = stream.play() {
                        // Drop broken stream so next play re-opens default device cleanly.
                        output_stream = None;
                        ring_prod = None;
                        shared.set_state(PlaybackState::Paused);
                        let _ = reply.send(Err(AppError::Audio(format!(
                            "Failed to resume output stream: {err}"
                        ))));
                        continue;
                    }
                }
                // Re-open track resampler if output rate changed on device reconnect.
                if let Some(path) = current_path.clone() {
                    if current_track.is_none() {
                        let resume_ms = shared.position_ms();
                        if let Ok(mut reopened) = open_symphonia_track(&path, out_rate, out_channels)
                        {
                            let _ = seek_track(&mut reopened, resume_ms);
                            shared.seek_base_ms.store(resume_ms, Ordering::Release);
                            shared.consumed_frames.store(0, Ordering::Release);
                            current_track = Some(reopened);
                        }
                    }
                }
                if current_track.is_some() {
                    ended_notified = false;
                    shared.set_state(PlaybackState::Playing);
                    let _ = reply.send(Ok(()));
                } else {
                    let _ = reply.send(Err(AppError::Validation("No track loaded".into())));
                }
            }
            Ok(EngineCommand::Pause) => {
                let current_pos = shared.position_ms();
                shared.seek_base_ms.store(current_pos, Ordering::Release);
                shared.consumed_frames.store(0, Ordering::Release);
                shared.set_state(PlaybackState::Paused);
            }
            Ok(EngineCommand::Stop) => {
                shared.set_state(PlaybackState::Stopped);
                shared.clear_ringbuf.store(true, Ordering::Release);
                shared.consumed_frames.store(0, Ordering::Release);
                shared.seek_base_ms.store(0, Ordering::Release);
                shared.duration_ms.store(0, Ordering::Release);
                current_track = None;
                current_path = None;
                ended_notified = false;
            }
            Ok(EngineCommand::Seek(target_ms)) => {
                if let Some(track) = current_track.as_mut() {
                    shared.clear_ringbuf.store(true, Ordering::Release);
                    match seek_track(track, target_ms) {
                        Ok(actual_ms) => {
                            shared.seek_base_ms.store(actual_ms, Ordering::Release);
                            shared.consumed_frames.store(0, Ordering::Release);
                            ended_notified = false;
                        }
                        Err(err) => {
                            eprintln!("[moss-audio] seek error: {err}");
                        }
                    }
                }
            }
            Ok(EngineCommand::Shutdown) | Err(crossbeam_channel::RecvTimeoutError::Disconnected) => {
                shared.set_state(PlaybackState::Stopped);
                break;
            }
            Err(crossbeam_channel::RecvTimeoutError::Timeout) => {}
        }

        // Fill ring buffer while playing.
        if shared.state.load(Ordering::Acquire) != PlaybackState::Playing.as_u8() {
            continue;
        }

        let (Some(track), Some(prod)) = (current_track.as_mut(), ring_prod.as_mut()) else {
            continue;
        };

        // Drain any leftover decoded samples first.
        while track.pending_offset < track.pending_out.len() {
            let written = prod.push_slice(&track.pending_out[track.pending_offset..]);
            if written == 0 {
                break;
            }
            push_mono_tap(
                &shared.tap_enabled,
                &mut tap_prod,
                &track.pending_out[track.pending_offset..track.pending_offset + written],
                out_channels,
            );
            track.pending_offset += written;
        }

        if track.pending_offset < track.pending_out.len() {
            continue;
        }
        track.pending_out.clear();
        track.pending_offset = 0;

        // Decode more packets until the ring buffer is comfortably full or EOF.
        let mut packets_this_tick = 0usize;
        while prod.vacant_len() > 2048 && !track.eof_reached && packets_this_tick < 16 {
            packets_this_tick += 1;

            let packet = match track.format.next_packet() {
                Ok(p) => p,
                Err(SymphoniaError::IoError(ref e))
                    if e.kind() == std::io::ErrorKind::UnexpectedEof =>
                {
                    track.eof_reached = true;
                    if let Ok(flushed) = track.resampler.flush() {
                        if !flushed.is_empty() {
                            let written = prod.push_slice(&flushed);
                            push_mono_tap(
                                &shared.tap_enabled,
                                &mut tap_prod,
                                &flushed[..written],
                                out_channels,
                            );
                            if written < flushed.len() {
                                track.pending_out = flushed;
                                track.pending_offset = written;
                            }
                        }
                    }
                    break;
                }
                Err(SymphoniaError::ResetRequired) => {
                    track.decoder.reset();
                    continue;
                }
                Err(err) => {
                    eprintln!("[moss-audio] packet read error: {err}");
                    track.eof_reached = true;
                    let _ = event_tx.send(AudioEvent::DecodeError(err.to_string()));
                    break;
                }
            };

            if packet.track_id() != track.track_id {
                continue;
            }

            let decoded = match track.decoder.decode(&packet) {
                Ok(d) => d,
                Err(SymphoniaError::DecodeError(_)) => continue,
                Err(err) => {
                    eprintln!("[moss-audio] decode error: {err}");
                    continue;
                }
            };

            let spec = *decoded.spec();
            let buf = track
                .sample_buf
                .get_or_insert_with(|| SampleBuffer::<f32>::new(decoded.capacity() as u64, spec));
            buf.copy_interleaved_ref(decoded);

            let normalized = normalize_channels(buf.samples(), track.src_channels, out_channels);
            let resampled = match track.resampler.process_interleaved(&normalized) {
                Ok(s) => s,
                Err(err) => {
                    eprintln!("[moss-audio] resample error: {err}");
                    continue;
                }
            };

            if !resampled.is_empty() {
                let written = prod.push_slice(&resampled);
                push_mono_tap(
                    &shared.tap_enabled,
                    &mut tap_prod,
                    &resampled[..written],
                    out_channels,
                );
                if written < resampled.len() {
                    track.pending_out = resampled;
                    track.pending_offset = written;
                    break;
                }
            }
        }

        // Notify end-of-track once decoder reached EOF and ring buffer drained.
        if track.eof_reached && track.pending_offset >= track.pending_out.len() && prod.is_empty() {
            if !ended_notified {
                ended_notified = true;
                shared.set_state(PlaybackState::Stopped);
                let _ = event_tx.send(AudioEvent::Ended);
            }
        }
    }
}

/// Production local audio engine backed by Symphonia + `cpal` + lock-free `ringbuf` + `rubato`.
pub struct SymphoniaEngine {
    cmd_tx: Sender<EngineCommand>,
    event_rx: Option<Receiver<AudioEvent>>,
    shared: Arc<SharedAudioState>,
    /// Consumer side reserved for Phase 5 FFT visualizer hook.
    _tap_cons: Option<HeapCons<f32>>,
    worker: Option<JoinHandle<()>>,
}

impl SymphoniaEngine {
    pub fn new() -> Self {
        let (cmd_tx, cmd_rx) = unbounded();
        let (event_tx, event_rx) = unbounded();
        let shared = Arc::new(SharedAudioState::new());
        let tap_rb = HeapRb::<f32>::new(PCM_TAP_CAPACITY);
        let (tap_prod, tap_cons) = tap_rb.split();

        let thread_shared = Arc::clone(&shared);
        let worker = thread::Builder::new()
            .name("moss-audio-engine".into())
            .spawn(move || run_engine_thread(cmd_rx, event_tx, thread_shared, tap_prod))
            .expect("failed to spawn Moss audio engine thread");

        Self {
            cmd_tx,
            event_rx: Some(event_rx),
            shared,
            _tap_cons: Some(tap_cons),
            worker: Some(worker),
        }
    }
}

impl Default for SymphoniaEngine {
    fn default() -> Self {
        Self::new()
    }
}

impl Drop for SymphoniaEngine {
    fn drop(&mut self) {
        let _ = self.cmd_tx.send(EngineCommand::Shutdown);
        if let Some(worker) = self.worker.take() {
            let _ = worker.join();
        }
    }
}

impl AudioEngine for SymphoniaEngine {
    fn load(&mut self, path: &Path) -> AppResult<()> {
        self.load_source(StreamSource::LocalPath(path.to_path_buf()), 0, false)
    }

    fn load_source(
        &mut self,
        source: StreamSource,
        start_ms: u64,
        auto_play: bool,
    ) -> AppResult<()> {
        let StreamSource::LocalPath(path) = source;
        let (reply_tx, reply_rx) = bounded(1);
        self.cmd_tx
            .send(EngineCommand::Load {
                path,
                start_ms,
                auto_play,
                reply: reply_tx,
            })
            .map_err(|_| AppError::Audio("Audio engine thread disconnected".into()))?;

        reply_rx
            .recv()
            .map_err(|_| AppError::Audio("Audio engine load cancelled".into()))??;
        Ok(())
    }

    fn play(&mut self) -> AppResult<()> {
        let (reply_tx, reply_rx) = bounded(1);
        self.cmd_tx
            .send(EngineCommand::Play { reply: reply_tx })
            .map_err(|_| AppError::Audio("Audio engine thread disconnected".into()))?;

        reply_rx
            .recv()
            .map_err(|_| AppError::Audio("Audio engine play cancelled".into()))?
    }

    fn pause(&mut self) -> AppResult<()> {
        self.cmd_tx
            .send(EngineCommand::Pause)
            .map_err(|_| AppError::Audio("Audio engine thread disconnected".into()))?;
        Ok(())
    }

    fn stop(&mut self) -> AppResult<()> {
        self.cmd_tx
            .send(EngineCommand::Stop)
            .map_err(|_| AppError::Audio("Audio engine thread disconnected".into()))?;
        Ok(())
    }

    fn seek_ms(&mut self, position_ms: u64) -> AppResult<()> {
        self.cmd_tx
            .send(EngineCommand::Seek(position_ms))
            .map_err(|_| AppError::Audio("Audio engine thread disconnected".into()))?;
        Ok(())
    }

    fn set_volume(&mut self, volume: f32) -> AppResult<()> {
        if !(0.0..=1.0).contains(&volume) || !volume.is_finite() {
            return Err(AppError::Validation(
                "Volume must be a finite number between 0.0 and 1.0".into(),
            ));
        }
        self.shared
            .volume_bits
            .store(volume.to_bits(), Ordering::Release);
        Ok(())
    }

    fn set_muted(&mut self, muted: bool) {
        self.shared.muted.store(muted, Ordering::Release);
    }

    fn is_muted(&self) -> bool {
        self.shared.muted.load(Ordering::Acquire)
    }

    fn state(&self) -> PlaybackState {
        PlaybackState::from_u8(self.shared.state.load(Ordering::Acquire))
    }

    fn position_ms(&self) -> u64 {
        self.shared.position_ms()
    }

    fn duration_ms(&self) -> u64 {
        self.shared.duration_ms.load(Ordering::Acquire)
    }

    fn volume(&self) -> f32 {
        f32::from_bits(self.shared.volume_bits.load(Ordering::Acquire))
    }

    fn take_event_receiver(&mut self) -> Option<Receiver<AudioEvent>> {
        self.event_rx.take()
    }

    fn tap_enabled_flag(&self) -> Arc<AtomicBool> {
        Arc::clone(&self.shared.tap_enabled)
    }
}
