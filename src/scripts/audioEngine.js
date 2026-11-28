/**
 * Real HTML5 + Web Audio DSP engine for local audio files.
 * - 5-band Equalizer (60Hz, 230Hz, 910Hz, 3.6kHz, 14kHz) + Bass shelf
 * - Mid/Side Stereo Enhancer + Bass-preserving Voice Remover
 * - Clip-safe Echo, warm low-passed Reverb, smooth Flanger, lush Chorus
 * - Clean native Speed (rate+pitch), native Tempo (rate only), and AudioWorklet Pitch shifter
 * - Stereo Balance, Volume Normalization, Output Limiter, and Pause/Seek Sound Fading
 */

const EQ_FREQS = [60, 230, 910, 3600, 14000];

export const EQ_PRESETS = {
  flat: [0, 0, 0, 0, 0],
  'bass-boost': [6, 4.5, -1, 1.5, 2.5],
  vocal: [-2, 0.5, 4.5, 4, 1.5],
  electronic: [5, 2.5, -1.5, 3.5, 5],
  treble: [-1, 0, 1.5, 4.5, 6],
};

export const DEFAULT_SFX = {
  echo: 0,
  reverb: 0,
  flanger: 0,
  chorus: 0,
  bassDb: 0,
  stereoEnhance: 0,
  speed: 1.0,
  tempo: 1.0,
  pitchSemis: 0,
  voiceRemover: false,
  fadePause: true,
  fadeSeek: true,
};

const PITCH_WORKLET_CODE = `
class AuraPitchProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'pitchRatio', defaultValue: 1, minValue: 0.4, maxValue: 2.5, automationRate: 'k-rate' }];
  }
  constructor() {
    super();
    this.bufSize = 4096;
    this.mask = this.bufSize - 1;
    this.grain = 1440;
    this.buffers = [new Float32Array(this.bufSize), new Float32Array(this.bufSize)];
    this.writeIdx = 0;
    this.phase = 0;
  }
  readLinear(buf, idx) {
    const base = Math.floor(idx);
    const i0 = base & this.mask;
    const i1 = (base + 1) & this.mask;
    const frac = idx - base;
    return buf[i0] * (1 - frac) + buf[i1] * frac;
  }
  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    if (!input || input.length === 0 || !output || output.length === 0) return true;
    const ratio = parameters.pitchRatio[0];
    const frames = output[0].length;
    const chCount = Math.min(input.length, output.length, 2);

    if (Math.abs(ratio - 1) < 0.002) {
      for (let c = 0; c < chCount; c++) {
        output[c].set(input[c]);
      }
      for (let i = 0; i < frames; i++) {
        for (let c = 0; c < chCount; c++) {
          this.buffers[c][this.writeIdx] = input[c][i];
        }
        this.writeIdx = (this.writeIdx + 1) & this.mask;
      }
      return true;
    }

    const phaseStep = (1 - ratio) / this.grain;
    for (let i = 0; i < frames; i++) {
      for (let c = 0; c < chCount; c++) {
        this.buffers[c][this.writeIdx] = input[c][i];
      }

      let p1 = this.phase - Math.floor(this.phase);
      if (p1 < 0) p1 += 1;
      let p2 = p1 + 0.5;
      if (p2 >= 1) p2 -= 1;

      const d1 = p1 * this.grain;
      const d2 = p2 * this.grain;
      const w1 = 0.5 * (1 - Math.cos(6.28318530718 * p1));
      const w2 = 0.5 * (1 - Math.cos(6.28318530718 * p2));

      for (let c = 0; c < chCount; c++) {
        const s1 = this.readLinear(this.buffers[c], this.writeIdx - d1 - 8);
        const s2 = this.readLinear(this.buffers[c], this.writeIdx - d2 - 8);
        output[c][i] = s1 * w1 + s2 * w2;
      }

      this.writeIdx = (this.writeIdx + 1) & this.mask;
      this.phase += phaseStep;
      if (this.phase >= 1) this.phase -= 1;
      else if (this.phase < 0) this.phase += 1;
    }
    return true;
  }
}
registerProcessor('aura-pitch-processor', AuraPitchProcessor);
`;

function createReverbImpulse(ctx, seconds = 1.7, decay = 2.6) {
  const length = Math.floor(ctx.sampleRate * seconds);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      lp = lp * 0.65 + white * 0.35; // Smooth high-end tail
      data[i] = lp * Math.pow(1 - i / length, decay);
    }
  }
  return impulse;
}

export class AudioEngine {
  constructor() {
    this.audio = new Audio();
    this.audio.crossOrigin = 'anonymous';
    this.audio.preload = 'metadata';
    this.volume = 0.7;
    this.muted = false;
    this.audio.volume = this.volume;
    this.currentTrack = null;
    this.onTimeUpdate = null;
    this.onEnded = null;
    this.onStateChange = null;
    this.onDurationReady = null;

    this.audioCtx = null;
    this.sourceNode = null;
    this.dspInitPromise = null;
    this.dspReady = false;
    this._pauseTimer = null;

    // DSP Nodes
    this.eqFilters = [];
    this.bassFilter = null;
    this.pitchNode = null;
    this.midFullGain = null;
    this.midLowGain = null;
    this.sideGain = null;

    this.dryGain = null;
    this.echoDelay = null;
    this.echoFeedback = null;
    this.echoWet = null;
    this.reverbWet = null;
    this.flangerFeedback = null;
    this.flangerWet = null;
    this.chorusWet = null;

    this.pannerNode = null;
    this.compressorNode = null;
    this.fadeGainNode = null;

    // State
    this.soundEnabled = true;
    this.eqGains = [...EQ_PRESETS['bass-boost']];
    this.balance = 0;
    this.normalize = true;
    this.playbackSpeed = 1.0;
    this.sfx = { ...DEFAULT_SFX };

    this.audio.addEventListener('timeupdate', () => {
      if (this.onTimeUpdate) {
        this.onTimeUpdate(this.audio.currentTime, this.getDuration());
      }
    });

    this.audio.addEventListener('loadedmetadata', () => {
      if (this.onDurationReady && Number.isFinite(this.audio.duration)) {
        this.onDurationReady(this.audio.duration);
      }
    });

    this.audio.addEventListener('ended', () => {
      if (this.onEnded) this.onEnded();
    });

    this.audio.addEventListener('play', () => {
      if (this.onStateChange) this.onStateChange(true);
    });

    this.audio.addEventListener('pause', () => {
      if (this.onStateChange) this.onStateChange(false);
    });
  }

  get isPlaying() {
    return !this.audio.paused;
  }

  getDuration() {
    if (Number.isFinite(this.audio.duration) && this.audio.duration > 0) {
      return this.audio.duration;
    }
    return this.currentTrack?.durationSecs || 0;
  }

  async resolveSource(track) {
    if (track.objectUrl) return track.objectUrl;
    if (track.streamUrl) return track.streamUrl;
    if (track.filePath) {
      if (window.__TAURI_INTERNALS__) {
        try {
          const { convertFileSrc } = await import('@tauri-apps/api/core');
          return convertFileSrc(track.filePath);
        } catch {
          // fallback below
        }
      }
      return `/api/stream?path=${encodeURIComponent(track.filePath)}`;
    }
    return '';
  }

  async loadTrack(track, { startTime = 0, autoplay = true } = {}) {
    if (!track) return;
    if (this._pauseTimer) {
      clearTimeout(this._pauseTimer);
      this._pauseTimer = null;
    }
    this.currentTrack = track;
    const src = await this.resolveSource(track);
    if (!src) return;

    const targetHref = new URL(src, window.location.href).href;
    if (this.audio.src !== targetHref && this.audio.src !== src) {
      this.audio.src = src;
    }

    this.applyRateAndPitch();

    const seekWhenReady = () => {
      if (startTime > 0 && Number.isFinite(this.audio.duration)) {
        this.audio.currentTime = Math.min(startTime, Math.max(0, this.audio.duration - 0.5));
      }
    };

    if (this.audio.readyState >= 1) {
      seekWhenReady();
    } else {
      this.audio.addEventListener('loadedmetadata', seekWhenReady, { once: true });
    }

    if (autoplay) {
      await this.play();
    }
  }

  async ensureDspGraph() {
    if (this.dspReady) {
      if (this.audioCtx && this.audioCtx.state === 'suspended') {
        await this.audioCtx.resume().catch(() => {});
      }
      return;
    }
    if (this.dspInitPromise) {
      await this.dspInitPromise;
      return;
    }

    this.dspInitPromise = (async () => {
      try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        this.audioCtx = new Ctx();
        if (this.audioCtx.state === 'suspended') {
          await this.audioCtx.resume().catch(() => {});
        }
        this.sourceNode = this.audioCtx.createMediaElementSource(this.audio);

        // 1. 5-Band EQ
        let prev = this.sourceNode;
        this.eqFilters = EQ_FREQS.map((freq, idx) => {
          const filter = this.audioCtx.createBiquadFilter();
          filter.type = idx === 0 ? 'lowshelf' : idx === EQ_FREQS.length - 1 ? 'highshelf' : 'peaking';
          filter.frequency.value = freq;
          filter.Q.value = 1.05;
          prev.connect(filter);
          prev = filter;
          return filter;
        });

        // 2. Extra Bass shelf
        this.bassFilter = this.audioCtx.createBiquadFilter();
        this.bassFilter.type = 'lowshelf';
        this.bassFilter.frequency.value = 105;
        prev.connect(this.bassFilter);
        prev = this.bassFilter;

        // 3. Real-Time Pitch Shifter (AudioWorklet, passthrough when pitchRatio === 1)
        if (this.audioCtx.audioWorklet) {
          try {
            const blob = new Blob([PITCH_WORKLET_CODE], { type: 'application/javascript' });
            const url = URL.createObjectURL(blob);
            await this.audioCtx.audioWorklet.addModule(url);
            URL.revokeObjectURL(url);
            this.pitchNode = new AudioWorkletNode(this.audioCtx, 'aura-pitch-processor', {
              numberOfInputs: 1,
              numberOfOutputs: 1,
              outputChannelCount: [2],
            });
            prev.connect(this.pitchNode);
            prev = this.pitchNode;
          } catch (workletErr) {
            console.warn('Pitch worklet unavailable:', workletErr);
          }
        }

        // 4. Mid/Side Matrix (Stereo Enhancer + Bass-preserving Voice Remover)
        const msSplitter = this.audioCtx.createChannelSplitter(2);
        prev.connect(msSplitter);

        const midSum = this.audioCtx.createGain();
        midSum.gain.value = 0.5;
        msSplitter.connect(midSum, 0);
        msSplitter.connect(midSum, 1);

        const sideDiff = this.audioCtx.createGain();
        sideDiff.gain.value = 0.5;
        const rInv = this.audioCtx.createGain();
        rInv.gain.value = -1;
        msSplitter.connect(sideDiff, 0);
        msSplitter.connect(rInv, 1);
        rInv.connect(sideDiff);

        this.midFullGain = this.audioCtx.createGain();
        midSum.connect(this.midFullGain);

        const midLowpass = this.audioCtx.createBiquadFilter();
        midLowpass.type = 'lowpass';
        midLowpass.frequency.value = 160;
        this.midLowGain = this.audioCtx.createGain();
        midSum.connect(midLowpass);
        midLowpass.connect(this.midLowGain);

        this.sideGain = this.audioCtx.createGain();
        sideDiff.connect(this.sideGain);

        const sideNeg = this.audioCtx.createGain();
        sideNeg.gain.value = -1;
        this.sideGain.connect(sideNeg);

        const msMerger = this.audioCtx.createChannelMerger(2);
        this.midFullGain.connect(msMerger, 0, 0);
        this.midLowGain.connect(msMerger, 0, 0);
        this.sideGain.connect(msMerger, 0, 0);
        this.midFullGain.connect(msMerger, 0, 1);
        this.midLowGain.connect(msMerger, 0, 1);
        sideNeg.connect(msMerger, 0, 1);

        // 5. Effects Bus with wet-compensated dry gain
        const fxSum = this.audioCtx.createGain();
        this.dryGain = this.audioCtx.createGain();
        this.dryGain.gain.value = 1;
        msMerger.connect(this.dryGain);
        this.dryGain.connect(fxSum);

        // Echo (warm filtered delay)
        this.echoDelay = this.audioCtx.createDelay(1.0);
        this.echoDelay.delayTime.value = 0.31;
        const echoTone = this.audioCtx.createBiquadFilter();
        echoTone.type = 'lowpass';
        echoTone.frequency.value = 3200;
        this.echoFeedback = this.audioCtx.createGain();
        this.echoWet = this.audioCtx.createGain();
        msMerger.connect(this.echoDelay);
        this.echoDelay.connect(echoTone);
        echoTone.connect(this.echoFeedback);
        this.echoFeedback.connect(this.echoDelay);
        echoTone.connect(this.echoWet);
        this.echoWet.connect(fxSum);

        // Reverb (low-passed tail)
        const reverbConvolver = this.audioCtx.createConvolver();
        reverbConvolver.buffer = createReverbImpulse(this.audioCtx, 1.7, 2.5);
        const reverbTone = this.audioCtx.createBiquadFilter();
        reverbTone.type = 'lowpass';
        reverbTone.frequency.value = 5800;
        this.reverbWet = this.audioCtx.createGain();
        msMerger.connect(reverbConvolver);
        reverbConvolver.connect(reverbTone);
        reverbTone.connect(this.reverbWet);
        this.reverbWet.connect(fxSum);

        // Flanger (highpassed & smooth feedback)
        const flangerHp = this.audioCtx.createBiquadFilter();
        flangerHp.type = 'highpass';
        flangerHp.frequency.value = 140;
        const flangerDelay = this.audioCtx.createDelay(0.05);
        flangerDelay.delayTime.value = 0.005;
        const flangerLfo = this.audioCtx.createOscillator();
        flangerLfo.frequency.value = 0.38;
        const flangerDepth = this.audioCtx.createGain();
        flangerDepth.gain.value = 0.0032;
        flangerLfo.connect(flangerDepth);
        flangerDepth.connect(flangerDelay.delayTime);
        flangerLfo.start();
        this.flangerFeedback = this.audioCtx.createGain();
        this.flangerWet = this.audioCtx.createGain();
        msMerger.connect(flangerHp);
        flangerHp.connect(flangerDelay);
        flangerDelay.connect(this.flangerFeedback);
        this.flangerFeedback.connect(flangerDelay);
        flangerDelay.connect(this.flangerWet);
        this.flangerWet.connect(fxSum);

        // Chorus (highpassed lush LFO delay)
        const chorusHp = this.audioCtx.createBiquadFilter();
        chorusHp.type = 'highpass';
        chorusHp.frequency.value = 120;
        const chorusDelay = this.audioCtx.createDelay(0.08);
        chorusDelay.delayTime.value = 0.022;
        const chorusLfo = this.audioCtx.createOscillator();
        chorusLfo.frequency.value = 1.15;
        const chorusDepth = this.audioCtx.createGain();
        chorusDepth.gain.value = 0.005;
        chorusLfo.connect(chorusDepth);
        chorusDepth.connect(chorusDelay.delayTime);
        chorusLfo.start();
        this.chorusWet = this.audioCtx.createGain();
        msMerger.connect(chorusHp);
        chorusHp.connect(chorusDelay);
        chorusDelay.connect(this.chorusWet);
        this.chorusWet.connect(fxSum);

        // 6. Balance + Normalization + Output Safety Limiter + Master Fade
        this.pannerNode = this.audioCtx.createStereoPanner();
        fxSum.connect(this.pannerNode);

        this.compressorNode = this.audioCtx.createDynamicsCompressor();
        this.pannerNode.connect(this.compressorNode);

        const safetyLimiter = this.audioCtx.createDynamicsCompressor();
        safetyLimiter.threshold.value = -1.5;
        safetyLimiter.knee.value = 3;
        safetyLimiter.ratio.value = 12;
        safetyLimiter.attack.value = 0.002;
        safetyLimiter.release.value = 0.1;
        this.compressorNode.connect(safetyLimiter);

        this.fadeGainNode = this.audioCtx.createGain();
        this.fadeGainNode.gain.value = 1;
        safetyLimiter.connect(this.fadeGainNode);
        this.fadeGainNode.connect(this.audioCtx.destination);

        this.dspReady = true;
        this.syncAllDspNodes();
      } catch (err) {
        console.warn('Web Audio DSP fallback to native audio element:', err?.message || err);
      }
    })();

    await this.dspInitPromise;
  }

  setParam(param, value) {
    if (!param) return;
    if (this.audioCtx) {
      param.setTargetAtTime(value, this.audioCtx.currentTime, 0.015);
    } else {
      param.value = value;
    }
  }

  syncAllDspNodes() {
    const active = this.soundEnabled;
    this.eqFilters.forEach((f, i) => {
      this.setParam(f.gain, active ? this.eqGains[i] : 0);
    });
    if (this.bassFilter) {
      this.setParam(this.bassFilter.gain, active ? this.sfx.bassDb : 0);
    }
    if (this.pannerNode) {
      this.setParam(this.pannerNode.pan, active ? this.balance : 0);
    }

    if (this.midFullGain && this.midLowGain && this.sideGain) {
      if (!active) {
        this.setParam(this.midFullGain.gain, 1);
        this.setParam(this.midLowGain.gain, 0);
        this.setParam(this.sideGain.gain, 1);
      } else if (this.sfx.voiceRemover) {
        this.setParam(this.midFullGain.gain, 0.04);
        this.setParam(this.midLowGain.gain, 0.85);
        this.setParam(this.sideGain.gain, 1.3);
      } else {
        const w = this.sfx.stereoEnhance / 100;
        this.setParam(this.midFullGain.gain, 1 - w * 0.15);
        this.setParam(this.midLowGain.gain, 0);
        this.setParam(this.sideGain.gain, 1 + w * 1.4);
      }
    }

    const e = active ? this.sfx.echo / 100 : 0;
    const rv = active ? this.sfx.reverb / 100 : 0;
    const fl = active ? this.sfx.flanger / 100 : 0;
    const ch = active ? this.sfx.chorus / 100 : 0;

    if (this.dryGain) {
      const wetLoad = Math.min(0.45, (e + rv + fl + ch) * 0.12);
      this.setParam(this.dryGain.gain, 1 - wetLoad);
    }
    if (this.echoWet) {
      this.setParam(this.echoWet.gain, e * 0.52);
      this.setParam(this.echoFeedback.gain, e * 0.42);
    }
    if (this.reverbWet) {
      this.setParam(this.reverbWet.gain, rv * 0.55);
    }
    if (this.flangerWet) {
      this.setParam(this.flangerWet.gain, fl * 0.46);
      this.setParam(this.flangerFeedback.gain, fl * 0.35);
    }
    if (this.chorusWet) {
      this.setParam(this.chorusWet.gain, ch * 0.48);
    }

    this.applyCompressorState();
    this.applyRateAndPitch();
  }

  applyCompressorState() {
    if (!this.compressorNode) return;
    if (this.soundEnabled && this.normalize) {
      this.compressorNode.threshold.value = -20;
      this.compressorNode.knee.value = 18;
      this.compressorNode.ratio.value = 5;
      this.compressorNode.attack.value = 0.005;
      this.compressorNode.release.value = 0.18;
    } else {
      this.compressorNode.threshold.value = 0;
      this.compressorNode.ratio.value = 1;
    }
  }

  applyRateAndPitch() {
    const active = this.soundEnabled;
    const speed = active ? (this.sfx.speed || 1) : 1;
    const tempo = active ? (this.sfx.tempo || 1) : 1;
    const pitchSemis = active ? (this.sfx.pitchSemis || 0) : 0;

    const totalRate = Math.max(0.5, Math.min(2.2, this.playbackSpeed * speed * tempo));

    // Native crystal-clear resampling when Speed moves without separate Tempo/Pitch
    if (Math.abs(pitchSemis) < 0.01 && Math.abs(tempo - 1) < 0.005 && Math.abs(this.playbackSpeed - 1) < 0.005) {
      this.audio.preservesPitch = Math.abs(speed - 1) < 0.005;
      this.audio.playbackRate = totalRate;
      if (this.pitchNode) {
        this.setParam(this.pitchNode.parameters.get('pitchRatio'), 1);
      }
      return;
    }

    // Otherwise preserve pitch in HTML5 element and apply exact pitch ratio cleanly in AudioWorklet
    this.audio.preservesPitch = true;
    this.audio.playbackRate = totalRate;
    if (this.pitchNode) {
      const pitchRatio = Math.max(0.45, Math.min(2.2, Math.pow(2, pitchSemis / 12) * speed));
      this.setParam(this.pitchNode.parameters.get('pitchRatio'), pitchRatio);
    }
  }

  setSoundEnabled(enabled) {
    this.soundEnabled = Boolean(enabled);
    this.syncAllDspNodes();
  }

  setEqGains(gainsDb) {
    this.eqGains = gainsDb.map((g) => Math.max(-12, Math.min(12, Number(g) || 0)));
    this.syncAllDspNodes();
  }

  setBalance(val) {
    this.balance = Math.max(-1, Math.min(1, Number(val) || 0));
    this.syncAllDspNodes();
  }

  setNormalization(enabled) {
    this.normalize = Boolean(enabled);
    this.applyCompressorState();
  }

  setPlaybackRate(rate) {
    this.playbackSpeed = Math.max(0.5, Math.min(2, Number(rate) || 1));
    this.applyRateAndPitch();
  }

  setSfx(nextSfx) {
    this.sfx = { ...this.sfx, ...nextSfx };
    this.syncAllDspNodes();
  }

  async setOutputDevice(deviceId) {
    if (typeof this.audio.setSinkId === 'function' && deviceId) {
      try {
        await this.audio.setSinkId(deviceId);
      } catch (err) {
        console.warn('Could not switch output device:', err?.message || err);
      }
    }
  }

  async play() {
    if (this._pauseTimer) {
      clearTimeout(this._pauseTimer);
      this._pauseTimer = null;
    }
    await this.ensureDspGraph();
    if (!this.audio.src && this.currentTrack) {
      await this.loadTrack(this.currentTrack, { autoplay: true });
      return;
    }
    try {
      if (this.fadeGainNode && this.audioCtx) {
        const now = this.audioCtx.currentTime;
        this.fadeGainNode.gain.cancelScheduledValues(now);
        if (this.sfx.fadePause) {
          this.fadeGainNode.gain.setValueAtTime(0.01, now);
          this.fadeGainNode.gain.linearRampToValueAtTime(1, now + 0.16);
        } else {
          this.fadeGainNode.gain.setValueAtTime(1, now);
        }
      }
      await this.audio.play();
    } catch (err) {
      console.warn('Could not start playback:', err);
    }
  }

  pause() {
    if (this._pauseTimer) {
      clearTimeout(this._pauseTimer);
      this._pauseTimer = null;
    }
    if (this.fadeGainNode && this.audioCtx && this.sfx.fadePause && !this.audio.paused) {
      const now = this.audioCtx.currentTime;
      this.fadeGainNode.gain.cancelScheduledValues(now);
      this.fadeGainNode.gain.setValueAtTime(this.fadeGainNode.gain.value, now);
      this.fadeGainNode.gain.linearRampToValueAtTime(0.001, now + 0.11);
      this._pauseTimer = setTimeout(() => {
        this._pauseTimer = null;
        this.audio.pause();
        if (this.fadeGainNode && this.audioCtx) {
          this.fadeGainNode.gain.setValueAtTime(1, this.audioCtx.currentTime);
        }
      }, 115);
      return;
    }
    this.audio.pause();
  }

  async togglePlay() {
    if (this.audio.paused && !this._pauseTimer) {
      await this.play();
    } else {
      this.pause();
    }
  }

  seek(seconds) {
    if (!Number.isFinite(seconds)) return;
    const max = this.getDuration() || seconds;
    const clamped = Math.max(0, Math.min(seconds, max));
    if (this.fadeGainNode && this.audioCtx && this.sfx.fadeSeek && !this.audio.paused) {
      const now = this.audioCtx.currentTime;
      this.fadeGainNode.gain.cancelScheduledValues(now);
      this.fadeGainNode.gain.setValueAtTime(1, now);
      this.fadeGainNode.gain.linearRampToValueAtTime(0.15, now + 0.05);
      this.audio.currentTime = clamped;
      this.fadeGainNode.gain.linearRampToValueAtTime(1, now + 0.15);
      return;
    }
    this.audio.currentTime = clamped;
  }

  setVolume(val01) {
    this.volume = Math.max(0, Math.min(1, val01));
    if (this.volume > 0 && this.muted) {
      this.muted = false;
    }
    this.audio.volume = this.muted ? 0 : this.volume;
  }

  toggleMute() {
    this.muted = !this.muted;
    this.audio.volume = this.muted ? 0 : this.volume;
    return this.muted;
  }
}
