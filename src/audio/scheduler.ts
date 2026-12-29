import { midiToFrequency } from '../core/music/theory';

export type AudioSourceKind = 'loading' | 'iowa' | 'synth';

interface ManifestEntry {
  url: string;
  midi: number;
  string: string;
  duration: number;
}

export interface ScheduledStep {
  globalIndex: number;
  midi: number | null;
  beats: number;
}

export interface TransportCallbacks {
  onCountIn?: (beatNumber: number, totalCountIn: number) => void;
  onStep?: (globalIndex: number) => void;
  onFinish?: () => void;
}

/**
 * Motor de áudio e metrônomo com precisão de amostra (AudioContext.currentTime).
 * Usa gravações reais de violino da University of Iowa (quando presentes em ./audio/manifest.json)
 * e faz fallback suave para síntese de arco filtrada se estiver offline sem cache.
 */
export class AudioTransport {
  private ctx: AudioContext | null = null;
  private timerId: number | null = null;
  private running = false;
  private runId = 0;

  private manifest: Record<string, ManifestEntry> | null = null;
  private manifestPromise: Promise<Record<string, ManifestEntry> | null> | null = null;
  private buffers = new Map<number, AudioBuffer>();
  private loadingBuffers = new Map<number, Promise<AudioBuffer | null>>();
  private sourceKind: AudioSourceKind = 'loading';
  private onSourceChange?: (kind: AudioSourceKind) => void;

  setSourceListener(listener: (kind: AudioSourceKind) => void): void {
    this.onSourceChange = listener;
    listener(this.sourceKind);
  }

  private setSourceKind(kind: AudioSourceKind): void {
    if (this.sourceKind !== kind) {
      this.sourceKind = kind;
      this.onSourceChange?.(kind);
    }
  }

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext();
    }
    return this.ctx;
  }

  async initManifest(): Promise<Record<string, ManifestEntry> | null> {
    if (this.manifest) return this.manifest;
    if (!this.manifestPromise) {
      this.manifestPromise = fetch('./audio/manifest.json', { cache: 'no-cache' })
        .then(async (res) => {
          if (!res.ok) throw new Error('Manifest unavailable');
          const data = (await res.json()) as Record<string, ManifestEntry>;
          this.manifest = data;
          this.setSourceKind(Object.keys(data).length > 0 ? 'iowa' : 'synth');
          return data;
        })
        .catch(() => {
          this.setSourceKind('synth');
          return null;
        });
    }
    return this.manifestPromise;
  }

  async preloadNotes(midis: number[]): Promise<void> {
    const manifest = await this.initManifest();
    if (!manifest) return;
    const ctx = this.ensureContext();
    await Promise.all(
      [...new Set(midis)].map((midi) => this.loadBufferForMidi(ctx, manifest, midi)),
    );
  }

  private async loadBufferForMidi(
    ctx: AudioContext,
    manifest: Record<string, ManifestEntry>,
    midi: number,
  ): Promise<AudioBuffer | null> {
    const cached = this.buffers.get(midi);
    if (cached) return cached;

    const inflight = this.loadingBuffers.get(midi);
    if (inflight) return inflight;

    const entry = manifest[String(midi)];
    if (!entry) return null;

    const task = fetch(new URL(entry.url, document.baseURI).href)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((ab) => ctx.decodeAudioData(ab))
      .then((decoded) => {
        this.buffers.set(midi, decoded);
        this.setSourceKind('iowa');
        return decoded;
      })
      .catch(() => null)
      .finally(() => {
        this.loadingBuffers.delete(midi);
      });

    this.loadingBuffers.set(midi, task);
    return task;
  }

  async playReferenceNote(midi: number, durationSec = 0.95, a4Hz = 440): Promise<void> {
    const ctx = this.ensureContext();
    await ctx.resume();
    const manifest = await this.initManifest();
    if (manifest && !this.buffers.has(midi)) {
      await this.loadBufferForMidi(ctx, manifest, midi);
    }
    this.scheduleNote(ctx, midi, ctx.currentTime + 0.02, durationSec, a4Hz);
  }

  async playClick(accent = false): Promise<void> {
    const ctx = this.ensureContext();
    await ctx.resume();
    this.scheduleClick(ctx, ctx.currentTime + 0.01, accent);
  }

  async startSequence(
    steps: ScheduledStep[],
    options: {
      bpm: number;
      beatsPerMeasure: number;
      countInBeats: number;
      playNotes: boolean;
      playMetronome: boolean;
      a4Hz?: number;
    },
    callbacks: TransportCallbacks,
  ): Promise<void> {
    this.stop();
    const ctx = this.ensureContext();
    await ctx.resume();

    if (options.playNotes) {
      const midis = steps.map((s) => s.midi).filter((m): m is number => m !== null);
      await this.preloadNotes(midis);
    }

    this.running = true;
    const secPerBeat = 60 / options.bpm;
    const lookaheadSec = 0.12;
    let nextTime = ctx.currentTime + 0.08;

    let countInRemaining = options.countInBeats;
    let countInIndex = 0;
    let stepIdx = 0;
    let beatAccumulator = 0;
    let nextBeatTime = nextTime;

    const scheduleLoop = () => {
      if (!this.running) return;
      const horizon = ctx.currentTime + lookaheadSec;

      while (nextTime < horizon) {
        if (countInRemaining > 0) {
          const currentBeat = countInIndex + 1;
          if (options.playMetronome) {
            this.scheduleClick(ctx, nextTime, countInIndex === 0);
          }
          const delayMs = Math.max(0, (nextTime - ctx.currentTime) * 1000);
          window.setTimeout(() => {
            if (this.running) callbacks.onCountIn?.(currentBeat, options.countInBeats);
          }, delayMs);

          countInIndex++;
          countInRemaining--;
          nextTime += secPerBeat;
          nextBeatTime = nextTime;
          continue;
        }

        if (stepIdx >= steps.length) {
          const finishDelay = Math.max(0, (nextTime - ctx.currentTime) * 1000);
          window.setTimeout(() => {
            if (this.running) {
              this.stop();
              callbacks.onFinish?.();
            }
          }, finishDelay);
          return;
        }

        const step = steps[stepIdx];
        const stepDurSec = step.beats * secPerBeat;

        if (options.playMetronome) {
          while (nextBeatTime < nextTime + stepDurSec - 0.001) {
            const isDownbeat = Math.round(beatAccumulator) % options.beatsPerMeasure === 0;
            this.scheduleClick(ctx, nextBeatTime, isDownbeat);
            beatAccumulator += 1;
            nextBeatTime += secPerBeat;
          }
        }

        if (options.playNotes && step.midi !== null) {
          this.scheduleNote(
            ctx,
            step.midi,
            nextTime,
            Math.max(0.22, stepDurSec * 0.94),
            options.a4Hz ?? 440,
          );
        }

        const currentGlobal = step.globalIndex;
        const stepDelayMs = Math.max(0, (nextTime - ctx.currentTime) * 1000);
        window.setTimeout(() => {
          if (this.running) callbacks.onStep?.(currentGlobal);
        }, stepDelayMs);

        nextTime += stepDurSec;
        stepIdx++;
      }
    };

    scheduleLoop();
    this.timerId = window.setInterval(scheduleLoop, 25);
  }

  stop(): void {
    this.running = false;
    this.runId++;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  async startMetronome(
    bpm: number,
    beatsPerMeasure: number,
    onBeat: (beatIndex: number) => void,
    subdivision: 1 | 2 = 1,
  ): Promise<void> {
    this.stop();
    const currentRunId = this.runId;
    const ctx = this.ensureContext();
    await ctx.resume();

    this.running = true;
    const secPerSub = 60 / (bpm * subdivision);
    const lookaheadSec = 0.12;
    let nextTime = ctx.currentTime + 0.04;
    let subCount = 0;

    const tick = () => {
      if (!this.running || this.runId !== currentRunId) return;
      const horizon = ctx.currentTime + lookaheadSec;
      while (nextTime < horizon) {
        const isMainBeat = subCount % subdivision === 0;
        const mainBeatIndex = Math.floor(subCount / subdivision);
        const beatInBar = beatsPerMeasure > 0 ? mainBeatIndex % beatsPerMeasure : 0;

        if (isMainBeat) {
          const isAccent = beatsPerMeasure > 1 && beatInBar === 0;
          this.scheduleClick(ctx, nextTime, isAccent);

          const delayMs = Math.max(0, (nextTime - ctx.currentTime) * 1000);
          const reportedBeat = beatInBar;
          window.setTimeout(() => {
            if (this.running && this.runId === currentRunId) onBeat(reportedBeat);
          }, delayMs);
        } else {
          this.scheduleSubClick(ctx, nextTime);
        }

        subCount++;
        nextTime += secPerSub;
      }
    };

    tick();
    this.timerId = window.setInterval(tick, 25);
  }

  private scheduleNote(
    ctx: AudioContext,
    midi: number,
    atTime: number,
    durationSec: number,
    a4Hz: number,
  ): void {
    const buffer = this.buffers.get(midi);
    if (buffer) {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      if (a4Hz !== 440) {
        source.playbackRate.value = a4Hz / 440;
      }

      const gain = ctx.createGain();
      const fadeOut = Math.min(0.08, durationSec * 0.25);
      const stopAt = Math.min(atTime + buffer.duration, atTime + durationSec + fadeOut);
      gain.gain.setValueAtTime(0.001, atTime);
      gain.gain.linearRampToValueAtTime(0.95, atTime + 0.02);
      gain.gain.setValueAtTime(0.95, Math.max(atTime + 0.03, stopAt - fadeOut));
      gain.gain.exponentialRampToValueAtTime(0.001, stopAt);

      source.connect(gain);
      gain.connect(ctx.destination);
      source.start(atTime);
      source.stop(stopAt + 0.01);
      return;
    }

    this.scheduleWarmBowedSynth(ctx, midi, atTime, durationSec, a4Hz);
  }

  private scheduleClick(ctx: AudioContext, atTime: number, accent: boolean): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(accent ? 1150 : 780, atTime);
    gain.gain.setValueAtTime(0.001, atTime);
    gain.gain.linearRampToValueAtTime(accent ? 0.22 : 0.12, atTime + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.001, atTime + 0.05);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(atTime);
    osc.stop(atTime + 0.055);
  }

  private scheduleSubClick(ctx: AudioContext, atTime: number): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(560, atTime);
    gain.gain.setValueAtTime(0.001, atTime);
    gain.gain.linearRampToValueAtTime(0.06, atTime + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.001, atTime + 0.035);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(atTime);
    osc.stop(atTime + 0.04);
  }

  private scheduleWarmBowedSynth(
    ctx: AudioContext,
    midi: number,
    atTime: number,
    durationSec: number,
    a4Hz: number,
  ): void {
    const freq = midiToFrequency(midi, a4Hz);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(2600, freq * 5), atTime);
    filter.Q.value = 1.2;

    const master = ctx.createGain();
    filter.connect(master);
    master.connect(ctx.destination);

    master.gain.setValueAtTime(0.0001, atTime);
    master.gain.linearRampToValueAtTime(0.15, atTime + 0.075);
    master.gain.setValueAtTime(0.13, atTime + Math.max(0.09, durationSec - 0.08));
    master.gain.exponentialRampToValueAtTime(0.0001, atTime + durationSec);

    // Vibrato sutil para aproximar timbre de corda friccionada
    const vibrato = ctx.createOscillator();
    const vibratoGain = ctx.createGain();
    vibrato.frequency.setValueAtTime(5.4, atTime);
    vibratoGain.gain.setValueAtTime(freq * 0.004, atTime);
    vibrato.connect(vibratoGain);
    vibrato.start(atTime);
    vibrato.stop(atTime + durationSec + 0.02);

    const harmonics = [1, 0.42, 0.22, 0.11];
    harmonics.forEach((amp, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = i === 0 ? 'sawtooth' : 'sine';
      osc.frequency.setValueAtTime(freq * (i + 1), atTime);
      vibratoGain.connect(osc.frequency);
      g.gain.setValueAtTime(amp * (i === 0 ? 0.5 : 1), atTime);
      osc.connect(g);
      g.connect(filter);
      osc.start(atTime);
      osc.stop(atTime + durationSec + 0.02);
    });
  }
}
