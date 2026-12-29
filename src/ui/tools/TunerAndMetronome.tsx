import React, { useEffect, useRef, useState } from 'react';
import { MicrophonePitchTracker } from '../../audio/pitchDetector';
import { AudioTransport } from '../../audio/scheduler';
import {
  findClosestViolinString,
  frequencyToPitchReading,
  midiToFrequency,
  VIOLIN_STRINGS,
  type PitchReading,
  type ViolinStringId,
} from '../../core/music/theory';
import { IconMic, IconPlay, IconStop } from '../icons/Icons';
import { TunerMeter } from '../tuner/TunerMeter';

interface TunerAndMetronomeProps {
  a4Hz: number;
  defaultBpm: number;
  onChangeA4: (hz: number) => void;
  onChangeBpm: (bpm: number) => void;
  transport: AudioTransport | null;
}

export const TunerAndMetronome: React.FC<TunerAndMetronomeProps> = ({
  a4Hz,
  defaultBpm,
  onChangeA4,
  onChangeBpm,
  transport,
}) => {
  const [subTab, setSubTab] = useState<'tuner' | 'metronome'>('tuner');

  // Afinador
  const [selectedString, setSelectedString] = useState<ViolinStringId | 'auto'>('auto');
  const [tunerActive, setTunerActive] = useState(false);
  const [tunerError, setTunerError] = useState<string | null>(null);
  const [detectedFreq, setDetectedFreq] = useState<number | null>(null);
  const [reading, setReading] = useState<PitchReading | null>(null);
  const [centsOff, setCentsOff] = useState<number | null>(null);
  const [detectedStringName, setDetectedStringName] = useState<string>('Auto');

  // Metrônomo
  const [bpm, setBpm] = useState<number>(defaultBpm || 72);
  const [beatsPerBar, setBeatsPerBar] = useState<number>(4);
  const [subdivision, setSubdivision] = useState<1 | 2>(1);
  const [metronomeRunning, setMetronomeRunning] = useState(false);
  const [activeBeat, setActiveBeat] = useState<number>(-1);

  const tapTimesRef = useRef<number[]>([]);
  const freqWindowRef = useRef<number[]>([]);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const trackerRef = useRef<MicrophonePitchTracker | null>(null);
  const selectedStringRef = useRef(selectedString);
  selectedStringRef.current = selectedString;
  const a4Ref = useRef(a4Hz);
  a4Ref.current = a4Hz;
  const muteUntilRef = useRef<number>(0);

  const ensureWakeLock = async () => {
    if (!wakeLockRef.current && 'wakeLock' in navigator) {
      try {
        wakeLockRef.current = await navigator.wakeLock.request('screen');
      } catch {
        // ignora se o aparelho bloquear
      }
    }
  };

  const releaseWakeLockIfIdle = (nextTunerActive: boolean, nextMetronomeRunning: boolean) => {
    if (!nextTunerActive && !nextMetronomeRunning && wakeLockRef.current) {
      void wakeLockRef.current.release();
      wakeLockRef.current = null;
    }
  };

  useEffect(() => {
    trackerRef.current = new MicrophonePitchTracker();
    return () => {
      trackerRef.current?.stop();
      transport?.stop();
      if (wakeLockRef.current) {
        void wakeLockRef.current.release();
        wakeLockRef.current = null;
      }
    };
  }, [transport]);

  const stopTuner = () => {
    trackerRef.current?.stop();
    freqWindowRef.current = [];
    setTunerActive(false);
    setDetectedFreq(null);
    setReading(null);
    setCentsOff(null);
    if (selectedStringRef.current === 'auto') {
      setDetectedStringName('Auto');
    }
    releaseWakeLockIfIdle(false, metronomeRunning);
  };

  const startTuner = async () => {
    setTunerError(null);
    freqWindowRef.current = [];
    try {
      await trackerRef.current?.start(
        (detected) => {
          if (performance.now() < muteUntilRef.current) return;
          if (!detected || detected.confidence < 0.74) {
            if (!detected) {
              freqWindowRef.current = [];
              setDetectedFreq(null);
              setReading(null);
              setCentsOff(null);
              if (selectedStringRef.current === 'auto') {
                setDetectedStringName('Auto');
              }
            }
            return;
          }

          // Mediana móvel de 5 leituras para evitar tremor na agulha
          const win = freqWindowRef.current;
          win.push(detected.frequencyHz);
          if (win.length > 5) win.shift();
          const sorted = [...win].sort((a, b) => a - b);
          const smoothFreq = sorted[Math.floor(sorted.length / 2)];

          setDetectedFreq(smoothFreq);
          setReading(frequencyToPitchReading(smoothFreq, a4Ref.current));

          const sel = selectedStringRef.current;
          if (sel === 'auto') {
            const closest = findClosestViolinString(smoothFreq, a4Ref.current);
            setDetectedStringName(closest.stringInfo.name);
            setCentsOff(closest.centsOff);
          } else {
            const strInfo = VIOLIN_STRINGS[sel];
            const targetFreq = midiToFrequency(strInfo.openMidi, a4Ref.current);
            const cents = Math.round(1200 * Math.log2(smoothFreq / targetFreq));
            setDetectedStringName(strInfo.name);
            setCentsOff(cents);
          }
        },
        { profile: 'violin' },
      );
      setTunerActive(true);
      void ensureWakeLock();
    } catch {
      setTunerError('Não foi possível acessar o microfone.');
    }
  };

  const handleStringSelect = (id: ViolinStringId | 'auto') => {
    setSelectedString(id);
    freqWindowRef.current = [];
    if (id !== 'auto') {
      const str = VIOLIN_STRINGS[id];
      setDetectedStringName(str.name);
      muteUntilRef.current = performance.now() + 1800;
      void transport?.playReferenceNote(str.openMidi, 3.0, a4Hz);
    } else {
      setDetectedStringName('Auto');
    }
  };

  const restartMetronomeIfRunning = (nextBpm: number, nextBeats: number, nextSub: 1 | 2) => {
    if (!metronomeRunning) return;
    void transport?.startMetronome(
      nextBpm,
      nextBeats,
      (beatIdx) => setActiveBeat(beatIdx),
      nextSub,
    );
  };

  const toggleMetronome = async () => {
    if (metronomeRunning) {
      transport?.stop();
      setMetronomeRunning(false);
      setActiveBeat(-1);
      releaseWakeLockIfIdle(tunerActive, false);
      return;
    }
    setMetronomeRunning(true);
    void ensureWakeLock();
    await transport?.startMetronome(bpm, beatsPerBar, (beatIdx) => setActiveBeat(beatIdx), subdivision);
  };

  const commitBpm = (next: number) => {
    const clamped = Math.max(40, Math.min(180, next));
    setBpm(clamped);
    onChangeBpm(clamped);
    restartMetronomeIfRunning(clamped, beatsPerBar, subdivision);
  };

  const handleTapTempo = () => {
    const now = performance.now();
    const recent = tapTimesRef.current.filter((t) => now - t < 2500);
    recent.push(now);
    tapTimesRef.current = recent.slice(-5);
    if (recent.length >= 2) {
      const diffs = recent.slice(1).map((t, i) => t - recent[i]);
      const avgMs = diffs.reduce((a, b) => a + b, 0) / diffs.length;
      commitBpm(Math.round(60000 / avgMs));
    }
  };

  const tuningAdvice =
    centsOff === null
      ? 'Toque uma corda solta'
      : selectedString !== 'auto' && Math.abs(centsOff) > 150
        ? 'Corda errada ou oitava distante'
        : Math.abs(centsOff) <= 6
          ? '✓ Corda afinada!'
          : centsOff < 0
            ? 'Aperte leve (está grave)'
            : 'Solte leve (está agudo)';

  return (
    <section className="card tools-card">
      <div className="input-segmented" role="group" aria-label="Ferramentas de estudo">
        <button
          type="button"
          className={subTab === 'tuner' ? 'active' : ''}
          onClick={() => {
            if (metronomeRunning) {
              transport?.stop();
              setMetronomeRunning(false);
              setActiveBeat(-1);
              releaseWakeLockIfIdle(tunerActive, false);
            }
            setSubTab('tuner');
          }}
        >
          Afinador
        </button>
        <button
          type="button"
          className={subTab === 'metronome' ? 'active' : ''}
          onClick={() => {
            stopTuner();
            setSubTab('metronome');
          }}
        >
          Metrônomo
        </button>
      </div>

      {subTab === 'tuner' && (
        <div className="tools-body">
          <div className="card-head">
            <div>
              <span className="eyebrow">AFINADOR DE VIOLINO</span>
              <h2>Sol · Ré · Lá · Mi</h2>
            </div>
            <button
              type="button"
              className={`btn ${tunerActive ? 'danger' : 'primary'}`}
              onClick={() => (tunerActive ? stopTuner() : void startTuner())}
            >
              <IconMic size={16} /> {tunerActive ? 'Desligar' : 'Ligar'}
            </button>
          </div>

          {tunerError && <p className="error-text">{tunerError}</p>}

          <div className="tuner-strings-row" role="group" aria-label="Selecionar corda">
            <button
              type="button"
              className={`btn ${selectedString === 'auto' ? 'primary' : 'secondary'}`}
              onClick={() => handleStringSelect('auto')}
            >
              Auto
            </button>
            {VIOLIN_STRINGS.map((str) => (
              <button
                key={str.id}
                type="button"
                className={`btn ${selectedString === str.id ? 'primary' : 'secondary'}`}
                onClick={() => handleStringSelect(str.id)}
              >
                {str.name}
              </button>
            ))}
          </div>

          <TunerMeter
            active={tunerActive}
            reading={reading}
            targetSolfege={selectedString === 'auto' ? detectedStringName : VIOLIN_STRINGS[selectedString].name}
            centsFromTarget={centsOff}
            toleranceCents={6}
            promptText="Passe o arco numa corda solta…"
          />

          <div className="tuner-meta-footer">
            <strong>{tuningAdvice}</strong>
            <span>{detectedFreq ? `${detectedFreq.toFixed(1)} Hz` : `Lá = ${a4Hz} Hz`}</span>
          </div>

          <div className="a4-row">
            <span>Referência:</span>
            {[440, 442].map((hz) => (
              <button
                key={hz}
                type="button"
                className={`btn ${a4Hz === hz ? 'primary' : 'secondary'}`}
                onClick={() => onChangeA4(hz)}
              >
                Lá = {hz} Hz
              </button>
            ))}
          </div>
          <p className="muted-hint">
            Toque em qualquer corda (Sol, Ré, Lá, Mi) para ouvir 3 segundos do som real do violino e afinar de ouvido.
          </p>
        </div>
      )}

      {subTab === 'metronome' && (
        <div className="tools-body">
          <div className="metronome-bpm-display">
            <span className="eyebrow">METRÔNOMO</span>
            <strong>{bpm}</strong>
            <small>BPM</small>
          </div>

          {beatsPerBar > 0 && (
            <div className="metronome-dots" aria-hidden="true">
              {Array.from({ length: beatsPerBar }, (_, i) => (
                <span
                  key={i}
                  className={`m-dot ${activeBeat === i ? (i === 0 ? 'is-accent' : 'is-on') : ''}`}
                />
              ))}
            </div>
          )}

          <div className="metronome-steppers">
            <button type="button" className="btn secondary" onClick={() => commitBpm(bpm - 5)}>
              -5
            </button>
            <button type="button" className="btn secondary" onClick={() => commitBpm(bpm - 1)}>
              -1
            </button>
            <button type="button" className="btn secondary" onClick={() => commitBpm(bpm + 1)}>
              +1
            </button>
            <button type="button" className="btn secondary" onClick={() => commitBpm(bpm + 5)}>
              +5
            </button>
          </div>

          <input
            type="range"
            className="metronome-slider"
            min={40}
            max={180}
            value={bpm}
            aria-label="Velocidade em BPM"
            onChange={(ev) => setBpm(Number(ev.target.value))}
            onPointerUp={() => commitBpm(bpm)}
            onKeyUp={() => commitBpm(bpm)}
            onBlur={() => commitBpm(bpm)}
          />

          <button type="button" className="btn secondary" onClick={handleTapTempo}>
            Tap Tempo (bater ritmo)
          </button>

          <div className="a4-row">
            <span>Compasso:</span>
            {[
              [4, '4/4'],
              [3, '3/4'],
              [2, '2/4'],
              [0, 'Livre'],
            ].map(([beats, label]) => (
              <button
                key={label}
                type="button"
                className={`btn ${beatsPerBar === beats ? 'primary' : 'secondary'}`}
                onClick={() => {
                  const b = Number(beats);
                  setBeatsPerBar(b);
                  restartMetronomeIfRunning(bpm, b, subdivision);
                }}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="a4-row">
            <span>Subdivisão:</span>
            {[
              [1, '1× Pulso'],
              [2, '2× Colcheias'],
            ].map(([sub, label]) => (
              <button
                key={label}
                type="button"
                className={`btn ${subdivision === sub ? 'primary' : 'secondary'}`}
                onClick={() => {
                  const s = Number(sub) as 1 | 2;
                  setSubdivision(s);
                  restartMetronomeIfRunning(bpm, beatsPerBar, s);
                }}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            className={`btn ${metronomeRunning ? 'danger' : 'primary'} hero-cta`}
            onClick={() => void toggleMetronome()}
          >
            {metronomeRunning ? (
              <>
                <IconStop size={16} /> Parar Metrônomo
              </>
            ) : (
              <>
                <IconPlay size={16} /> Iniciar Metrônomo
              </>
            )}
          </button>
        </div>
      )}
    </section>
  );
};
