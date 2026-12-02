import { ImportedAudioTrack } from '../types';

class AudioSyncManager {
  private audioEl: HTMLAudioElement | null = null;
  private ctx: AudioContext | null = null;
  private mediaSource: MediaElementAudioSourceNode | null = null;
  private gainNode: GainNode | null = null;
  private recordDest: MediaStreamAudioDestinationNode | null = null;

  private activeTrack: ImportedAudioTrack | null = null;
  private volume = 0.85;
  private muted = false;

  // Procedural offline groove timer for built-in demo dances
  private grooveTimer: number | null = null;
  private grooveStep = 0;

  private analyser: AnalyserNode | null = null;
  private freqData: Uint8Array<ArrayBuffer> | null = null;

  private ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.gainNode = this.ctx.createGain();
      this.gainNode.gain.value = this.muted ? 0 : this.volume;
      this.recordDest = this.ctx.createMediaStreamDestination();
      this.gainNode.connect(this.ctx.destination);
      if (this.recordDest) {
        this.gainNode.connect(this.recordDest);
      }
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 128;
      this.analyser.smoothingTimeConstant = 0.78;
      this.gainNode.connect(this.analyser);
      this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  getAudioEnergy(): { bass: number; mid: number; treble: number; beat: boolean } {
    if (!this.analyser || !this.freqData) {
      if (this.grooveTimer !== null) {
        const beatNow = this.grooveStep % 2 === 0;
        return { bass: beatNow ? 0.88 : 0.42, mid: 0.5, treble: 0.4, beat: beatNow };
      }
      return { bass: 0, mid: 0, treble: 0, beat: false };
    }
    this.analyser.getByteFrequencyData(this.freqData);
    let bassSum = 0;
    const bCount = Math.min(6, this.freqData.length);
    for (let i = 0; i < bCount; i++) bassSum += this.freqData[i];
    const bass = bassSum / (bCount * 255);

    let midSum = 0;
    const mCount = Math.min(18, this.freqData.length);
    for (let i = bCount; i < mCount; i++) midSum += this.freqData[i];
    const mid = midSum / (Math.max(1, mCount - bCount) * 255);

    let trebleSum = 0;
    for (let i = mCount; i < this.freqData.length; i++) trebleSum += this.freqData[i];
    const treble = trebleSum / (Math.max(1, this.freqData.length - mCount) * 255);

    const isBeat = bass > 0.52;
    return { bass, mid, treble, beat: isBeat };
  }

  async loadAudioFile(buffer: ArrayBuffer, name: string, mimeType = 'audio/mpeg'): Promise<ImportedAudioTrack> {
    this.stopProceduralGroove();
    if (this.audioEl) {
      this.audioEl.pause();
      URL.revokeObjectURL(this.audioEl.src);
    }

    const blob = new Blob([buffer], { type: mimeType || 'audio/mpeg' });
    const url = URL.createObjectURL(blob);

    const el = new Audio();
    el.src = url;
    el.loop = true;
    el.crossOrigin = 'anonymous';
    el.preload = 'auto';

    await new Promise<void>((resolve) => {
      const done = () => resolve();
      el.addEventListener('loadedmetadata', done, { once: true });
      el.addEventListener('error', done, { once: true });
      setTimeout(done, 1200);
    });

    this.ensureContext();
    if (this.ctx && this.gainNode) {
      try {
        this.mediaSource = this.ctx.createMediaElementSource(el);
        this.mediaSource.connect(this.gainNode);
      } catch {
        // Fallback if element source already attached
      }
    }

    this.audioEl = el;
    const track: ImportedAudioTrack = {
      id: `audio_${Date.now()}`,
      name,
      url,
      duration: Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 0,
      isProcedural: false,
    };
    this.activeTrack = track;
    return track;
  }

  getActiveTrack(): ImportedAudioTrack | null {
    return this.activeTrack;
  }

  clearExternalTrack() {
    if (this.audioEl) {
      this.audioEl.pause();
      URL.revokeObjectURL(this.audioEl.src);
      this.audioEl = null;
    }
    this.activeTrack = null;
  }

  setVolume(v: number) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.gainNode && this.ctx) {
      this.gainNode.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.02);
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.gainNode && this.ctx) {
      this.gainNode.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.02);
    }
  }

  syncPlayback(isPlaying: boolean, timelineSeconds: number, speed: number) {
    if (this.audioEl && this.activeTrack && !this.activeTrack.isProcedural) {
      this.ensureContext();
      this.audioEl.playbackRate = Math.max(0.25, Math.min(2.0, speed));
      const targetTime = this.audioEl.duration > 0 ? timelineSeconds % this.audioEl.duration : timelineSeconds;

      if (Math.abs(this.audioEl.currentTime - targetTime) > 0.25) {
        this.audioEl.currentTime = targetTime;
      }

      if (isPlaying && this.audioEl.paused) {
        this.audioEl.play().catch(() => {});
      } else if (!isPlaying && !this.audioEl.paused) {
        this.audioEl.pause();
      }
      this.stopProceduralGroove();
      return;
    }

    if (isPlaying && !this.muted && this.volume > 0.02) {
      this.startProceduralGroove(speed);
    } else {
      this.stopProceduralGroove();
    }
  }

  private startProceduralGroove(speed: number) {
    if (this.grooveTimer !== null) return;
    this.ensureContext();
    const stepMs = Math.max(120, Math.round(250 / Math.max(0.5, speed)));
    const bassNotes = [65.41, 65.41, 77.78, 87.31, 65.41, 98.0, 87.31, 77.78];

    const tick = () => {
      if (!this.ctx || !this.gainNode || this.muted) return;
      const t = this.ctx.currentTime;
      const idx = this.grooveStep % bassNotes.length;

      // Soft warm synth bass + gentle hi-hat pulse
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(bassNotes[idx], t);
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(g);
      g.connect(this.gainNode);
      osc.start(t);
      osc.stop(t + 0.19);

      if (this.grooveStep % 2 === 0) {
        const kick = this.ctx.createOscillator();
        const kg = this.ctx.createGain();
        kick.type = 'sine';
        kick.frequency.setValueAtTime(115, t);
        kick.frequency.exponentialRampToValueAtTime(36, t + 0.11);
        kg.gain.setValueAtTime(0.18, t);
        kg.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
        kick.connect(kg);
        kg.connect(this.gainNode);
        kick.start(t);
        kick.stop(t + 0.13);
      }

      this.grooveStep++;
    };

    tick();
    this.grooveTimer = window.setInterval(tick, stepMs);
  }

  stopProceduralGroove() {
    if (this.grooveTimer !== null) {
      clearInterval(this.grooveTimer);
      this.grooveTimer = null;
    }
  }

  getRecordingAudioTracks(): MediaStreamTrack[] {
    this.ensureContext();
    return this.recordDest ? this.recordDest.stream.getAudioTracks() : [];
  }
}

export const audioSyncManager = new AudioSyncManager();
