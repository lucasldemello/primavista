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
  const [activeStringId, setActiveStringId] = useState<ViolinStringId | null>(null);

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
      setActiveStringId(null);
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
                setActiveStringId(null);
              }
            }
            return;
          }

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
            setActiveStringId(closest.stringInfo.id);
            setCentsOff(closest.centsOff);
          } else {
            const strInfo = VIOLIN_STRINGS[sel];
            const targetFreq = midiToFrequency(strInfo.openMidi, a4Ref.current);
            const cents = Math.round(1200 * Math.log2(smoothFreq / targetFreq));
            setActiveStringId(strInfo.id);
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
      setActiveStringId(str.id);
      muteUntilRef.current = performance.now() + 1800;
      void transport?.playReferenceNote(str.openMidi, 3.0, a4Hz);
    } else {
      setActiveStringId(null);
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

  const clampedCents = centsOff === null ? 0 : Math.max(-50, Math.min(50, centsOff));
  const orbLeftPct = 50 + clampedCents; // 0% (-50c) .. 100% (+50c)
  const inTune = centsOff !== null && Math.abs(centsOff) <= 6;

  const tuningAdvice = !tunerActive
    ? 'Ligue o afinador ou toque uma corda para ouvir'
    : centsOff === null
      ? 'Passe o arco em qualquer corda'
      : selectedString !== 'auto' && Math.abs(centsOff) > 150
        ? 'Corda diferente ou oitava distante'
        : inTune
          ? '✓ Corda afinada!'
          : centsOff < 0
            ? `Aperte a cravelha ↑ (${centsOff}c)`
            : `Afrouxe a cravelha ↓ (+${centsOff}c)`;

  const currentStringObj = activeStringId !== null ? VIOLIN_STRINGS[activeStringId] : null;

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
          <div className="tuner-head-row">
            <button
              type="button"
              className={`btn ${selectedString === 'auto' ? 'primary' : 'secondary'}`}
              onClick={() => handleStringSelect('auto')}
            >
              Auto {selectedString === 'auto' ? 'ON' : ''}
            </button>
            <button
              type="button"
              className={`btn ${tunerActive ? 'danger' : 'primary'}`}
              onClick={() => (tunerActive ? stopTuner() : void startTuner())}
            >
              <IconMic size={16} /> {tunerActive ? 'Desligar' : 'Ligar'}
            </button>
          </div>

          {tunerError && <p className="error-text">{tunerError}</p>}

          {/* Palco visual da agulha com grade sutil, bemol/sustenido e bolinha deslizante */}
          <div className="headstock-gauge-stage" aria-live="polite">
            <span className="gauge-accidental left">♭</span>
            <div className="gauge-center-line" />
            <span className="gauge-accidental right">♯</span>

            <div
              className={`gauge-orb ${inTune ? 'is-intune' : centsOff !== null ? 'is-detecting' : ''}`}
              style={{ left: `${orbLeftPct}%` }}
            >
              <strong>
                {currentStringObj
                  ? currentStringObj.name
                  : reading
                    ? reading.solfegeName
                    : '—'}
              </strong>
            </div>

            <div className={`gauge-status-pill ${inTune ? 'is-intune' : ''}`}>
              {tuningAdvice}
            </div>
          </div>

          {/* Cabeça / Voluta do violino com botões alinhados às 4 cravelhas reais */}
          <div className="headstock-layout">
            <div className="peg-col left">
              {[VIOLIN_STRINGS[1], VIOLIN_STRINGS[0]].map((str) => {
                const isSelected = selectedString === str.id || activeStringId === str.id;
                return (
                  <button
                    key={str.id}
                    type="button"
                    className={`peg-btn ${isSelected ? 'is-active' : ''} ${isSelected && inTune ? 'is-intune' : ''}`}
                    onClick={() => handleStringSelect(str.id)}
                  >
                    <strong>{str.name}</strong>
                    <small>{str.id === 1 ? 'Ré₄' : 'Sol₃'}</small>
                  </button>
                );
              })}
            </div>

            <svg
              viewBox="0 0 140 165"
              className="headstock-svg"
              aria-hidden="true"
            >
              {/* Voluta e cravelheiro em madeira envernizada */}
              <circle cx="70" cy="28" r="21" fill="#a85c26" stroke="#703812" strokeWidth="2" />
              <path
                d="M 70 28 m -11 0 a 11 11 0 1 1 22 0 a 8 8 0 1 1 -16 0 a 4 4 0 1 1 8 0"
                fill="none"
                stroke="#6b3410"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
              {/* Cravelhas esquerda (Ré em cima, Sol embaixo) */}
              <rect x="8" y="64" width="32" height="12" rx="6" fill={activeStringId === 1 ? '#18513f' : '#2b241e'} />
              <rect x="8" y="108" width="32" height="12" rx="6" fill={activeStringId === 0 ? '#18513f' : '#2b241e'} />
              {/* Cravelhas direita (Lá em cima, Mi embaixo) */}
              <rect x="100" y="64" width="32" height="12" rx="6" fill={activeStringId === 2 ? '#18513f' : '#2b241e'} />
              <rect x="100" y="108" width="32" height="12" rx="6" fill={activeStringId === 3 ? '#18513f' : '#2b241e'} />

              {/* Caixa de cravelhas */}
              <path d="M 46 46 L 94 46 L 98 148 L 42 148 Z" fill="#9c5120" stroke="#6b3410" strokeWidth="2" />
              <rect x="55" y="54" width="30" height="86" rx="5" fill="#1e1915" />
              {/* Pestana */}
              <rect x="40" y="146" width="60" height="7" rx="2.5" fill="#f3ead8" />
              {/* 4 cordas */}
              <line x1="59" x2="59" y1="112" y2="165" stroke={activeStringId === 0 ? '#e0914f' : '#d5cfc2'} strokeWidth="2.4" />
              <line x1="66" x2="66" y1="68" y2="165" stroke={activeStringId === 1 ? '#e0914f' : '#d5cfc2'} strokeWidth="2" />
              <line x1="74" x2="74" y1="68" y2="165" stroke={activeStringId === 2 ? '#e0914f' : '#d5cfc2'} strokeWidth="1.6" />
              <line x1="81" x2="81" y1="112" y2="165" stroke={activeStringId === 3 ? '#e0914f' : '#d5cfc2'} strokeWidth="1.2" />
            </svg>

            <div className="peg-col right">
              {[VIOLIN_STRINGS[2], VIOLIN_STRINGS[3]].map((str) => {
                const isSelected = selectedString === str.id || activeStringId === str.id;
                return (
                  <button
                    key={str.id}
                    type="button"
                    className={`peg-btn ${isSelected ? 'is-active' : ''} ${isSelected && inTune ? 'is-intune' : ''}`}
                    onClick={() => handleStringSelect(str.id)}
                  >
                    <strong>{str.name}</strong>
                    <small>{str.id === 2 ? 'Lá₄' : 'Mi₅'}</small>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="tuner-meta-footer">
            <span>{detectedFreq ? `${detectedFreq.toFixed(1)} Hz` : 'Toque na corda para ouvir (3s)'}</span>
            <div className="a4-mini-toggle">
              {[440, 442].map((hz) => (
                <button
                  key={hz}
                  type="button"
                  className={a4Hz === hz ? 'active' : ''}
                  onClick={() => onChangeA4(hz)}
                >
                  {hz} Hz
                </button>
              ))}
            </div>
          </div>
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
