import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MicrophonePitchTracker, PitchNoteGate } from './audio/pitchDetector';
import { AudioTransport, type AudioSourceKind } from './audio/scheduler';
import {
  CURRICULUM_LESSONS,
  expandPlaybackSteps,
  flattenPlayableEvents,
  generateSightReadingLesson,
  type LessonSpec,
  type PracticeMode,
} from './core/curriculum/lessons';
import {
  createInitialState,
  getDueReviewSkills,
  loadState,
  recordLessonRun,
  recordSkillAttempt,
  saveState,
  type PrimaVistaState,
} from './core/mastery/store';
import {
  describeFingering,
  describeInterval,
  describeStaffPosition,
  KEY_SIGNATURES,
  matchViolinPitch,
  VIOLIN_STRINGS,
  type KeySignatureId,
  type NoteSpec,
  type PitchReading,
  type ViolinStringId,
} from './core/music/theory';
import { ViolinFingerboard, type FingerboardTap } from './ui/fingerboard/ViolinFingerboard';
import {
  IconBulb,
  IconChart,
  IconCheck,
  IconClose,
  IconHelp,
  IconMic,
  IconMoon,
  IconPlay,
  IconSliders,
  IconSparkles,
  IconStop,
  IconSun,
  IconTouch,
  IconTrail,
  IconTuner,
  IconVoice,
} from './ui/icons/Icons';
import { VexScore, type StepOutcome } from './ui/notation/VexScore';
import { TunerAndMetronome } from './ui/tools/TunerAndMetronome';
import { TunerMeter } from './ui/tuner/TunerMeter';
import { TutorialBar, TUTORIAL_STEPS } from './ui/tutorial/TutorialBar';

type HomeTab = 'trail' | 'generator' | 'tools' | 'progress';
type Screen = 'home' | 'session';
type FeedbackTone = 'neutral' | 'correct' | 'wrong';

export const App: React.FC = () => {
  const [state, setState] = useState<PrimaVistaState>(() => loadState());
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('primavista-theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  const [screen, setScreen] = useState<Screen>('home');
  const [homeTab, setHomeTab] = useState<HomeTab>('trail');
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [lesson, setLesson] = useState<LessonSpec>(() => {
    const nextUnfinished = CURRICULUM_LESSONS.find((l) => !loadState().lessons[l.id]);
    return nextUnfinished ?? CURRICULUM_LESSONS[0];
  });
  const [mode, setMode] = useState<PracticeMode>('fingerboard');
  const [bpm, setBpm] = useState<number>(state.preferredBpm || CURRICULUM_LESSONS[0].defaultBpm);
  const [cursorIndex, setCursorIndex] = useState<number>(0);
  const [outcomes, setOutcomes] = useState<Record<number, StepOutcome>>({});
  const [exerciseCompleted, setExerciseCompleted] = useState<{
    accuracy: number;
    correctCount: number;
    totalCount: number;
  } | null>(null);

  const [tutorialOpen, setTutorialOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem('primavista-tutorial-done') !== 'true';
    } catch {
      return true;
    }
  });
  const [tutorialStep, setTutorialStep] = useState<number>(0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [countInText, setCountInText] = useState<string>('');
  const [feedbackMsg, setFeedbackMsg] = useState<string>('Toque a nota destacada na pauta.');
  const [feedbackTone, setFeedbackTone] = useState<FeedbackTone>('neutral');
  const [assistedStep, setAssistedStep] = useState<boolean>(false);
  const [showMicHelpFingerboard, setShowMicHelpFingerboard] = useState<boolean>(false);
  const [audioSource, setAudioSource] = useState<AudioSourceKind>('loading');

  // Microfone & afinação
  const [micActive, setMicActive] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [pitchReading, setPitchReading] = useState<PitchReading | null>(null);
  const [centsToTarget, setCentsToTarget] = useState<number | null>(null);
  const [holdProgress, setHoldProgress] = useState<number>(0);
  const [reattackPending, setReattackPending] = useState<boolean>(false);
  const [lastTapFeedback, setLastTapFeedback] = useState<{
    tap: FingerboardTap;
    correct: boolean;
  } | null>(null);

  // Gerador PrimaVista
  const [genKey, setGenKey] = useState<KeySignatureId>('D');
  const [genMeter, setGenMeter] = useState<'4/4' | '3/4' | '2/4'>('4/4');
  const [genStrings, setGenStrings] = useState<ViolinStringId[]>([1, 2]);
  const [genEighths, setGenEighths] = useState<boolean>(false);
  const [genMaxLeap, setGenMaxLeap] = useState<number>(2);

  // Wake Lock para uso na estante do violino
  const [wakeLockOn, setWakeLockOn] = useState(false);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);

  const transportRef = useRef<AudioTransport | null>(null);
  const micTrackerRef = useRef<MicrophonePitchTracker | null>(null);
  const pitchGateRef = useRef<PitchNoteGate>(new PitchNoteGate());
  const playbackMuteUntilRef = useRef<number>(0);
  const hadMistakeOnCurrentRef = useRef<boolean>(false);
  const tapTimerRef = useRef<number | null>(null);

  const flatEvents = useMemo(() => flattenPlayableEvents(lesson), [lesson]);
  const playableCount = useMemo(
    () => flatEvents.filter((item) => item.note !== null).length,
    [flatEvents],
  );
  const completedCount = useMemo(() => Object.keys(outcomes).length, [outcomes]);

  const currentItem = flatEvents[cursorIndex] ?? null;
  const currentNote: NoteSpec | null = currentItem?.note ?? null;
  const nextPlayableIndex = useMemo(() => {
    for (let i = cursorIndex + 1; i < flatEvents.length; i++) {
      if (flatEvents[i]?.note) return i;
    }
    return null;
  }, [flatEvents, cursorIndex]);
  const prevPlayableNote: NoteSpec | null = useMemo(() => {
    for (let i = cursorIndex - 1; i >= 0; i--) {
      if (flatEvents[i]?.note) return flatEvents[i].note;
    }
    return null;
  }, [flatEvents, cursorIndex]);

  useEffect(() => {
    saveState(state);
  }, [state]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('primavista-theme', theme);
    } catch {
      // ignora
    }
  }, [theme]);

  useEffect(() => {
    const transport = new AudioTransport();
    transportRef.current = transport;
    transport.setSourceListener(setAudioSource);
    void transport.initManifest();

    micTrackerRef.current = new MicrophonePitchTracker();
    return () => {
      transport.stop();
      micTrackerRef.current?.stop();
      void wakeLockRef.current?.release();
    };
  }, []);

  useEffect(() => {
    const midis = flatEvents
      .map((item) => item.note?.midi)
      .filter((m): m is number => typeof m === 'number');
    void transportRef.current?.preloadNotes(midis);
  }, [flatEvents]);

  const stopTransport = useCallback(() => {
    transportRef.current?.stop();
    setIsPlaying(false);
    setCountInText('');
  }, []);

  const stopMicrophone = useCallback(() => {
    micTrackerRef.current?.stop();
    pitchGateRef.current.reset();
    setMicActive(false);
    setPitchReading(null);
    setCentsToTarget(null);
    setHoldProgress(0);
    setReattackPending(false);
    if (wakeLockRef.current) {
      void wakeLockRef.current.release();
      wakeLockRef.current = null;
      setWakeLockOn(false);
    }
  }, []);

  const openLessonSession = useCallback(
    (nextLesson: LessonSpec, nextMode?: PracticeMode) => {
      stopTransport();
      setLesson(nextLesson);
      if (nextMode) {
        if (nextMode !== 'mic' && nextMode !== 'solfege') stopMicrophone();
        setMode(nextMode);
      }
      setBpm(nextLesson.defaultBpm);
      setCursorIndex(0);
      setOutcomes({});
      setExerciseCompleted(null);
      setSettingsOpen(false);
      setAssistedStep(false);
      hadMistakeOnCurrentRef.current = false;
      pitchGateRef.current.reset();
      setShowMicHelpFingerboard(false);
      setLastTapFeedback(null);
      setFeedbackTone('neutral');
      const firstNote = flattenPlayableEvents(nextLesson)[0]?.note;
      setFeedbackMsg(
        firstNote ? `Nota 1: ${describeStaffPosition(firstNote)}` : nextLesson.goal,
      );
      setScreen('session');
    },
    [stopMicrophone, stopTransport],
  );

  const exitSession = useCallback(() => {
    stopTransport();
    stopMicrophone();
    setSettingsOpen(false);
    setScreen('home');
  }, [stopMicrophone, stopTransport]);

  const restartExercise = useCallback(() => {
    stopTransport();
    setCursorIndex(0);
    setOutcomes({});
    setExerciseCompleted(null);
    setAssistedStep(false);
    hadMistakeOnCurrentRef.current = false;
    setLastTapFeedback(null);
    setFeedbackTone('neutral');
    setFeedbackMsg(lesson.goal);
  }, [lesson.goal, stopTransport]);

  const advanceCursor = useCallback(
    (wasCorrect: boolean, skillKey: string, skillKind: 'note' | 'interval' | 'rhythm') => {
      setOutcomes((prev) => ({ ...prev, [cursorIndex]: wasCorrect ? 'correct' : 'wrong' }));
      setState((prev) => recordSkillAttempt(prev, skillKey, skillKind, wasCorrect, assistedStep));
      hadMistakeOnCurrentRef.current = false;

      let nextIdx = cursorIndex + 1;
      while (nextIdx < flatEvents.length && flatEvents[nextIdx].note === null) {
        nextIdx++;
      }

      if (nextIdx >= flatEvents.length) {
        const totalEvaluated = Object.keys(outcomes).length + 1;
        const correctCount =
          Object.values(outcomes).filter((v) => v === 'correct').length + (wasCorrect ? 1 : 0);
        const accuracy = Math.round((correctCount / Math.max(1, totalEvaluated)) * 100);
        setState((prev) => recordLessonRun(prev, lesson.id, accuracy, mode));
        setExerciseCompleted({ accuracy, correctCount, totalCount: totalEvaluated });
        setFeedbackTone('correct');
        setFeedbackMsg(`Exercício concluído com ${accuracy}% de acerto!`);
        setAssistedStep(false);
      } else {
        setCursorIndex(nextIdx);
        setAssistedStep(false);
      }
    },
    [assistedStep, cursorIndex, flatEvents, lesson.id, mode, outcomes],
  );

  const currentNoteRef = useRef<NoteSpec | null>(currentNote);
  currentNoteRef.current = currentNote;
  const advanceRef = useRef(advanceCursor);
  advanceRef.current = advanceCursor;
  const modeRef = useRef(mode);
  modeRef.current = mode;

  const playTargetReference = useCallback(
    (note: NoteSpec, asVoice: boolean) => {
      const midiToPlay = asVoice && note.midi >= 69 ? note.midi - 12 : note.midi;
      playbackMuteUntilRef.current = performance.now() + 900;
      void transportRef.current?.playReferenceNote(midiToPlay, 0.9, state.a4Hz);
    },
    [state.a4Hz],
  );

  const startMicrophone = async (targetMode: 'mic' | 'solfege' = 'mic') => {
    setMicError(null);
    const profile = targetMode === 'solfege' ? 'voice' : 'violin';
    micTrackerRef.current?.setProfile(profile);
    pitchGateRef.current.reset();
    setHoldProgress(0);
    setReattackPending(false);

    if (targetMode === 'solfege' && currentNoteRef.current) {
      playTargetReference(currentNoteRef.current, true);
    }

    if (micActive) {
      setMode(targetMode);
      setFeedbackTone('neutral');
      setFeedbackMsg(
        targetMode === 'solfege'
          ? 'Solfejo ativo: cante em "Lá" ou "Hummm" (qualquer oitava).'
          : 'Microfone ativo: toque a nota verde no violino.',
      );
      return;
    }

    try {
      await micTrackerRef.current?.start(
        (detected) => {
          const target = currentNoteRef.current;
          const nowMs = performance.now();
          if (nowMs < playbackMuteUntilRef.current) {
            return;
          }
          if (!detected) {
            setPitchReading(null);
            setCentsToTarget(null);
            setHoldProgress(0);
            setReattackPending(false);
            if (target) {
              pitchGateRef.current.evaluate({
                nowMs,
                targetMidi: target.midi,
                matched: false,
                confidence: 0,
                rms: 0,
                minConfidence: 1,
              });
            }
            return;
          }
          if (!target) return;

          const activeMode = modeRef.current;
          const isSolfege = activeMode === 'solfege';
          const match = matchViolinPitch(
            detected.frequencyHz,
            target.midi,
            isSolfege ? 65 : 35,
            state.a4Hz,
            isSolfege,
          );
          setPitchReading(match.reading);
          setCentsToTarget(match.centsFromTarget);

          if (activeMode !== 'mic' && activeMode !== 'solfege') return;

          const gate = pitchGateRef.current.evaluate({
            nowMs,
            targetMidi: target.midi,
            matched: match.matched,
            confidence: detected.confidence,
            rms: detected.rms,
            minConfidence: isSolfege ? 0.55 : 0.68,
            holdMs: 110,
          });

          setHoldProgress(gate.holdProgress);
          setReattackPending(gate.status === 'wait-reattack');

          if (gate.status === 'accept') {
            setHoldProgress(0);
            setReattackPending(false);
            setFeedbackTone('correct');
            setFeedbackMsg(
              `${target.solfege} afinado (${match.centsFromTarget > 0 ? '+' : ''}${match.centsFromTarget} cents)`,
            );
            advanceRef.current(true, `note:${target.id}`, 'note');
          } else if (gate.status === 'wait-reattack') {
            setFeedbackTone('neutral');
            setFeedbackMsg(
              isSolfege
                ? `Separe a próxima nota (${target.solfege})…`
                : `Troque o arco para o próximo ${target.solfege}…`,
            );
          } else if (gate.status === 'wrong-note') {
            setFeedbackTone('wrong');
            setFeedbackMsg(
              isSolfege
                ? `Ouvindo ${match.reading.solfegeName} — cante mais ${match.centsFromTarget < 0 ? 'agudo ↑' : 'grave ↓'} para ${target.solfege}.`
                : `Ouvindo ${match.reading.solfegeName} — para ${target.solfege}, tente ${describeFingering(target.fingerings[0])}.`,
            );
          }
        },
        { profile },
      );

      if (!wakeLockOn && 'wakeLock' in navigator) {
        try {
          wakeLockRef.current = await navigator.wakeLock.request('screen');
          setWakeLockOn(true);
        } catch {
          // ignora se o dispositivo bloquear wakeLock
        }
      }

      setMicActive(true);
      setMode(targetMode);
      setFeedbackTone('neutral');
      setFeedbackMsg(
        targetMode === 'solfege'
          ? 'Solfejo ativo: cante em "Lá" ou "Hummm" (qualquer oitava).'
          : 'Microfone ativo: toque a nota verde no violino.',
      );
    } catch {
      setMicError('Não foi possível abrir o microfone. Use o Espelho na tela.');
    }
  };

  const handleListenScore = async (withNotes: boolean) => {
    if (isPlaying) {
      stopTransport();
      return;
    }
    const beatsPerMeasure = Number(lesson.timeSignature.split('/')[0]);
    setIsPlaying(true);
    setOutcomes({});
    setExerciseCompleted(null);
    setCursorIndex(0);

    await transportRef.current?.startSequence(
      expandPlaybackSteps(lesson),
      {
        bpm,
        beatsPerMeasure,
        countInBeats: beatsPerMeasure,
        playNotes: withNotes,
        playMetronome: true,
        a4Hz: state.a4Hz,
      },
      {
        onCountIn: (beat, total) => setCountInText(`Contagem: ${beat}/${total}`),
        onStep: (gIdx) => {
          setCountInText('');
          setCursorIndex(gIdx);
        },
        onFinish: () => {
          setIsPlaying(false);
          setCountInText('');
          setCursorIndex(0);
        },
      },
    );
  };

  const handleFingerboardTap = (tap: FingerboardTap) => {
    if (!currentNote || exerciseCompleted) return;
    const isCorrect = currentNote.fingerings.some(
      (f) =>
        f.stringId === tap.stringId &&
        f.finger === tap.finger &&
        f.placement === tap.placement,
    );

    if (tapTimerRef.current !== null) {
      window.clearTimeout(tapTimerRef.current);
    }
    setLastTapFeedback({ tap, correct: isCorrect });
    tapTimerRef.current = window.setTimeout(() => {
      setLastTapFeedback(null);
    }, 650);

    if (isCorrect) {
      void transportRef.current?.playReferenceNote(currentNote.midi, 0.8, state.a4Hz);
      const firstTry = !hadMistakeOnCurrentRef.current;
      setFeedbackTone('correct');
      setFeedbackMsg(`${currentNote.solfege} · ${describeFingering(currentNote.fingerings[0])}`);
      advanceCursor(firstTry, `note:${currentNote.id}`, 'note');
    } else {
      const semitones: Record<string, number> = {
        '0:open': 0,
        '1:low': 1,
        '1:normal': 2,
        '2:low': 3,
        '2:high': 4,
        '3:normal': 5,
        '3:high': 6,
        '4:normal': 7,
      };
      const tappedMidi =
        VIOLIN_STRINGS[tap.stringId].openMidi + (semitones[`${tap.finger}:${tap.placement}`] ?? 0);
      void transportRef.current?.playReferenceNote(tappedMidi, 0.45, state.a4Hz);

      hadMistakeOnCurrentRef.current = true;
      const hint = currentNote.fingerings[0]
        ? describeFingering(currentNote.fingerings[0])
        : describeStaffPosition(currentNote);
      setFeedbackTone('wrong');
      setFeedbackMsg(`Quase! Toque em ${hint} (${currentNote.solfege}).`);
      setState((prev) =>
        recordSkillAttempt(prev, `note:${currentNote.id}`, 'note', false, assistedStep),
      );
    }
  };

  const handleIntervalAnswer = (choice: 'same' | 'step-up' | 'step-down' | 'leap-up' | 'leap-down') => {
    if (!currentNote || !prevPlayableNote) return;
    const diff = currentNote.staffStep - prevPlayableNote.staffStep;
    const expected: typeof choice =
      diff === 0
        ? 'same'
        : diff === 1
          ? 'step-up'
          : diff === -1
            ? 'step-down'
            : diff > 1
              ? 'leap-up'
              : 'leap-down';

    const ok = choice === expected;
    setFeedbackTone(ok ? 'correct' : 'wrong');
    setFeedbackMsg(
      ok
        ? `${describeInterval(prevPlayableNote, currentNote)} → ${currentNote.solfege}`
        : `De ${prevPlayableNote.solfege} para ${currentNote.solfege}: ${describeInterval(prevPlayableNote, currentNote).toLowerCase()}.`,
    );
    advanceCursor(ok, `interval:${expected}`, 'interval');
  };

  const handleRhythmTap = () => {
    if (!currentItem) return;
    void transportRef.current?.playClick(true);
    setFeedbackTone('correct');
    setFeedbackMsg(
      currentNote
        ? `Pulso marcado (${currentNote.solfege} · ${currentItem.event.beats}t)`
        : 'Pausa marcada',
    );
    advanceCursor(true, `rhythm:${currentItem.event.duration}`, 'rhythm');
  };

  const toggleWakeLock = async () => {
    if (wakeLockOn) {
      await wakeLockRef.current?.release();
      wakeLockRef.current = null;
      setWakeLockOn(false);
      return;
    }
    try {
      if ('wakeLock' in navigator) {
        wakeLockRef.current = await navigator.wakeLock.request('screen');
        setWakeLockOn(true);
      }
    } catch {
      setWakeLockOn(false);
    }
  };

  const dueSkills = useMemo(() => getDueReviewSkills(state), [state]);

  const lessonsByPhase = useMemo(() => {
    const grouped = new Map<number, { title: string; items: LessonSpec[] }>();
    for (const item of CURRICULUM_LESSONS) {
      if (!grouped.has(item.phase)) {
        grouped.set(item.phase, { title: item.phaseTitle, items: [] });
      }
      grouped.get(item.phase)!.items.push(item);
    }
    return [...grouped.entries()];
  }, []);

  const progressPct = Math.min(100, Math.round((completedCount / Math.max(1, playableCount)) * 100));
  const lessonIndex = CURRICULUM_LESSONS.findIndex((item) => item.id === lesson.id);
  const nextLesson =
    lessonIndex >= 0 && lessonIndex + 1 < CURRICULUM_LESSONS.length
      ? CURRICULUM_LESSONS[lessonIndex + 1]
      : null;

  const closeTutorial = () => {
    setTutorialOpen(false);
    try {
      localStorage.setItem('primavista-tutorial-done', 'true');
    } catch {
      // ignora
    }
  };

  if (screen === 'session') {
    return (
      <div className="session-shell">
        <header className="session-topbar">
          <button
            type="button"
            className="icon-btn"
            onClick={exitSession}
            aria-label="Sair do exercício e voltar para a Trilha"
          >
            <IconClose size={20} />
          </button>

          <div className="session-progress-wrap" aria-label={`Nota ${Math.min(completedCount + 1, playableCount)} de ${playableCount}`}>
            <div className="session-progress-track">
              <div className="session-progress-fill" style={{ width: `${progressPct}%` }} />
            </div>
            <span className="session-progress-count">
              {completedCount}/{playableCount}
            </span>
          </div>

          <div className="session-top-actions">
            <button
              type="button"
              className={`icon-btn ${isPlaying ? 'is-active' : ''}`}
              onClick={() => handleListenScore(true)}
              aria-label={isPlaying ? 'Parar áudio' : 'Ouvir exercício'}
              title={isPlaying ? 'Parar áudio' : 'Ouvir exercício'}
            >
              {isPlaying ? <IconStop size={18} /> : <IconPlay size={18} />}
            </button>
            {currentNote && !exerciseCompleted && (
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  setAssistedStep(true);
                  void transportRef.current?.playReferenceNote(currentNote.midi, 0.9, state.a4Hz);
                  setFeedbackTone('neutral');
                  setFeedbackMsg(
                    `Dica: ${currentNote.solfege} · ${describeFingering(currentNote.fingerings[0])}`,
                  );
                }}
                aria-label="Ouvir e ver dica da nota atual"
                title="Ouvir e ver dica"
              >
                <IconBulb size={18} />
              </button>
            )}
            <button
              type="button"
              className={`icon-btn ${settingsOpen ? 'is-active' : ''}`}
              onClick={() => setSettingsOpen((v) => !v)}
              aria-label="Ajustar velocidade e opções"
              title="Ajustes"
            >
              <IconSliders size={18} />
            </button>
          </div>
        </header>

        {settingsOpen && (
          <section className="card session-settings-popover">
            <div className="settings-row-inline">
              <strong>{lesson.title}</strong>
              <span className={`audio-badge source-${audioSource}`}>
                {audioSource === 'iowa' ? 'Violino real' : 'Som de apoio'}
              </span>
            </div>
            <label className="bpm-control">
              <span>Velocidade: {bpm} BPM</span>
              <input
                type="range"
                min={40}
                max={120}
                value={bpm}
                onChange={(ev) => {
                  const nextBpm = Number(ev.target.value);
                  setBpm(nextBpm);
                  setState((prev) => ({ ...prev, preferredBpm: nextBpm }));
                }}
              />
            </label>
            <label className="toggle-guide">
              <input
                type="checkbox"
                checked={state.showFingerGuides}
                onChange={(ev) =>
                  setState((prev) => ({ ...prev, showFingerGuides: ev.target.checked }))
                }
              />
              Mostrar números dos dedos (0–4)
            </label>
            <div className="settings-chips">
              <button
                type="button"
                className="btn secondary"
                onClick={() => handleListenScore(false)}
              >
                Só metrônomo
              </button>
              <button
                type="button"
                className={`btn secondary ${mode === 'interval' ? 'is-selected' : ''}`}
                onClick={() => {
                  stopMicrophone();
                  setMode('interval');
                  setSettingsOpen(false);
                }}
              >
                Intervalos
              </button>
              <button
                type="button"
                className={`btn secondary ${mode === 'rhythm' ? 'is-selected' : ''}`}
                onClick={() => {
                  stopMicrophone();
                  setMode('rhythm');
                  setSettingsOpen(false);
                }}
              >
                Só ritmo
              </button>
              <button type="button" className="btn secondary" onClick={toggleWakeLock}>
                {wakeLockOn ? 'Tela acesa: ON' : 'Manter tela acesa'}
              </button>
              <button type="button" className="btn secondary" onClick={restartExercise}>
                Recomeçar
              </button>
            </div>
            <small className="muted-hint">
              {KEY_SIGNATURES[lesson.keySignature].label} — {KEY_SIGNATURES[lesson.keySignature].handPatternHint}
            </small>
          </section>
        )}

        <main className="session-stage">
          <div className="session-lesson-meta">
            <span className="session-lesson-title">{lesson.title}</span>
            {countInText ? (
              <span className="session-countin">{countInText}</span>
            ) : !exerciseCompleted ? (
              <span className="score-color-legend">
                <i className="dot-now" /> Atual <i className="dot-next" /> Próxima
              </span>
            ) : null}
          </div>

          <VexScore
            lesson={lesson}
            activeGlobalIndex={cursorIndex}
            nextGlobalIndex={exerciseCompleted ? null : nextPlayableIndex}
            outcomes={outcomes}
            showFingers={state.showFingerGuides || assistedStep}
            showAnchorMarks={false}
            onSelectNoteIndex={(gIdx) => {
              setCursorIndex(gIdx);
              const item = flatEvents[gIdx];
              if (item?.note) {
                setAssistedStep(true);
                void transportRef.current?.playReferenceNote(item.note.midi, 0.9, state.a4Hz);
                setFeedbackTone('neutral');
                setFeedbackMsg(
                  `${item.note.solfege} · ${describeFingering(item.note.fingerings[0])}`,
                );
              }
            }}
          />

          <div className={`session-feedback tone-${feedbackTone}`} role="status">
            <span>{feedbackMsg}</span>
          </div>

          {exerciseCompleted ? (
            <section className="card completion-card" aria-live="polite">
              <div className="completion-badge">
                <IconCheck size={20} /> Exercício concluído
              </div>
              <h2>
                {exerciseCompleted.correctCount} de {exerciseCompleted.totalCount} notas (
                {exerciseCompleted.accuracy}%)
              </h2>
              <div className="completion-actions">
                {nextLesson ? (
                  <button
                    type="button"
                    className="btn primary"
                    onClick={() => openLessonSession(nextLesson)}
                  >
                    Próxima: {nextLesson.title} →
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn primary"
                    onClick={() => {
                      const generated = generateSightReadingLesson({
                        keySignature: genKey,
                        timeSignature: genMeter,
                        focusStrings: genStrings,
                        allowEighths: genEighths,
                        maxLeapSteps: genMaxLeap,
                        measureCount: 4,
                      });
                      openLessonSession(generated);
                    }}
                  >
                    Gerar nova leitura →
                  </button>
                )}
                <div className="completion-row-secondary">
                  <button type="button" className="btn secondary" onClick={restartExercise}>
                    Repetir
                  </button>
                  <button type="button" className="btn secondary" onClick={exitSession}>
                    Voltar à Trilha
                  </button>
                </div>
              </div>
            </section>
          ) : (
            <section className="session-input-area">
              <div className="input-segmented" role="group" aria-label="Modo de resposta">
                <button
                  type="button"
                  className={mode === 'fingerboard' ? 'active' : ''}
                  onClick={() => {
                    stopMicrophone();
                    setMode('fingerboard');
                  }}
                >
                  <IconTouch size={16} /> Espelho
                </button>
                <button
                  type="button"
                  className={mode === 'mic' ? 'active' : ''}
                  onClick={() => {
                    void startMicrophone('mic');
                  }}
                >
                  <IconMic size={16} /> Violino
                </button>
                <button
                  type="button"
                  className={mode === 'solfege' ? 'active' : ''}
                  onClick={() => {
                    void startMicrophone('solfege');
                  }}
                >
                  <IconVoice size={16} /> Solfejo
                </button>
              </div>

              {mode === 'fingerboard' && (
                <div className="session-fingerboard-wrap">
                  <ViolinFingerboard
                    targetNote={currentNote}
                    showGuide={state.showFingerGuides || assistedStep}
                    interactive={true}
                    lastFeedback={lastTapFeedback}
                    onTapPosition={handleFingerboardTap}
                  />
                </div>
              )}

              {(mode === 'mic' || mode === 'solfege') && (
                <div className="card session-mic-card">
                  <div className="card-head">
                    <strong>
                      {!micActive
                        ? 'Microfone desligado'
                        : mode === 'solfege'
                          ? 'Ouvindo sua voz (qualquer oitava)'
                          : 'Ouvindo seu violino'}
                    </strong>
                    <button
                      type="button"
                      className={`btn ${micActive ? 'danger' : 'primary'}`}
                      onClick={() => (micActive ? stopMicrophone() : void startMicrophone(mode))}
                    >
                      {micActive ? 'Desligar' : 'Ligar'}
                    </button>
                  </div>
                  {micError && <p className="error-text">{micError}</p>}
                  <TunerMeter
                    active={micActive}
                    reading={pitchReading}
                    targetSolfege={currentNote?.solfege}
                    centsFromTarget={centsToTarget}
                    toleranceCents={mode === 'solfege' ? 65 : 35}
                    holdProgress={holdProgress}
                    reattackPending={reattackPending}
                    reattackLabel={
                      mode === 'solfege'
                        ? '↺ Separe a próxima nota'
                        : '↺ Troque o arco para a próxima nota'
                    }
                    promptText={
                      mode === 'solfege'
                        ? 'Cante em "Lá" ou "Hummm"…'
                        : 'Toque uma nota no violino…'
                    }
                    onTapPlayReference={() => {
                      if (currentNote) {
                        setAssistedStep(true);
                        playTargetReference(currentNote, mode === 'solfege');
                      }
                    }}
                  />
                  <div className="mic-stand-actions">
                    <button
                      type="button"
                      className="btn secondary"
                      onClick={() => setShowMicHelpFingerboard((v) => !v)}
                    >
                      {showMicHelpFingerboard ? 'Esconder espelho' : 'Ver dedo'}
                    </button>
                    {currentNote && (
                      <button
                        type="button"
                        className="btn secondary"
                        onClick={() => {
                          setAssistedStep(true);
                          setHoldProgress(0);
                          setReattackPending(false);
                          pitchGateRef.current.reset();
                          setFeedbackTone('neutral');
                          setFeedbackMsg(`Pulou ${currentNote.solfege}.`);
                          advanceCursor(false, `note:${currentNote.id}`, 'note');
                        }}
                      >
                        Pular nota →
                      </button>
                    )}
                  </div>
                  {showMicHelpFingerboard && (
                    <ViolinFingerboard
                      targetNote={currentNote}
                      showGuide={true}
                      interactive={false}
                    />
                  )}
                </div>
              )}

              {mode === 'interval' && (
                <div className="card session-alt-card">
                  <p className="muted-hint">
                    {prevPlayableNote
                      ? `De ${prevPlayableNote.solfege} para a nota verde:`
                      : 'Toque na pauta ou avance para comparar intervalos:'}
                  </p>
                  <div className="interval-buttons">
                    <button type="button" className="btn secondary" onClick={() => handleIntervalAnswer('leap-up')}>
                      ↑ Saltou (terça+)
                    </button>
                    <button type="button" className="btn secondary" onClick={() => handleIntervalAnswer('step-up')}>
                      ↗ Subiu 1 degrau
                    </button>
                    <button type="button" className="btn secondary" onClick={() => handleIntervalAnswer('same')}>
                      → Mesma nota
                    </button>
                    <button type="button" className="btn secondary" onClick={() => handleIntervalAnswer('step-down')}>
                      ↘ Desceu 1 degrau
                    </button>
                    <button type="button" className="btn secondary" onClick={() => handleIntervalAnswer('leap-down')}>
                      ↓ Caiu (terça+)
                    </button>
                  </div>
                </div>
              )}

              {mode === 'rhythm' && (
                <div className="card session-alt-card">
                  <p className="muted-hint">
                    Marque o pulso ({currentItem?.event.beats ?? 1} tempo(s)):
                  </p>
                  <button type="button" className="btn primary tap-pad" onClick={handleRhythmTap}>
                    Bater Pulso
                  </button>
                </div>
              )}
            </section>
          )}
        </main>
      </div>
    );
  }

  return (
    <div className="home-shell">
      <header className="topbar">
        <div className="brand">
          <span className="clef-mark" aria-hidden="true">𝄞</span>
          <div>
            <strong>PrimaVista</strong>
            <small>Leitura para violino</small>
          </div>
        </div>
        <div className="topbar-stats">
          <span className="pill xp-pill">{state.xp} XP</span>
          <button
            type="button"
            className={`icon-btn ${tutorialOpen ? 'is-active' : ''}`}
            onClick={() => {
              setHomeTab('trail');
              setTutorialStep(0);
              setTutorialOpen((v) => !v);
            }}
            aria-label="Abrir guia rápido"
            title="Guia rápido"
          >
            <IconHelp size={18} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
            aria-label="Alternar tema claro ou noturno"
            title="Tema"
          >
            {theme === 'light' ? <IconMoon size={18} /> : <IconSun size={18} />}
          </button>
        </div>
      </header>

      <main className="home-content">
        {homeTab === 'trail' && (
          <>
            {tutorialOpen && (
              <TutorialBar
                stepIndex={tutorialStep}
                onPrev={() => setTutorialStep((s) => Math.max(0, s - 1))}
                onNext={() => setTutorialStep((s) => Math.min(TUTORIAL_STEPS.length - 1, s + 1))}
                onClose={closeTutorial}
              />
            )}

            <section className="card hero-lesson-card">
              <div className="hero-meta">
                <span className="eyebrow">CONTINUAR ESTUDO</span>
                <span className={`audio-badge source-${audioSource}`}>
                  {audioSource === 'iowa' ? 'Violino real' : 'Som de apoio'}
                </span>
              </div>
              <h1>{lesson.title}</h1>
              <p className="subtitle">{lesson.subtitle}</p>
              <button
                type="button"
                className="btn primary hero-cta"
                onClick={() => openLessonSession(lesson)}
              >
                <IconPlay size={16} /> Praticar agora
              </button>
            </section>

            <section className="trail-list">
              {lessonsByPhase.map(([phase, group]) => (
                <div key={phase} className="phase-block">
                  <h2>{group.title}</h2>
                  <div className="lesson-grid">
                    {group.items.map((item) => {
                      const prog = state.lessons[item.id];
                      const isCurrent = item.id === lesson.id;
                      return (
                        <article
                          key={item.id}
                          className={`lesson-tile ${isCurrent ? 'selected' : ''}`}
                        >
                          <div className="lesson-tile-meta">
                            <span>{item.timeSignature}</span>
                            <span>{KEY_SIGNATURES[item.keySignature].sharpsOrFlats}</span>
                          </div>
                          <h3>{item.title}</h3>
                          <p>{item.subtitle}</p>
                          <div className="lesson-tile-foot">
                            <small className={prog ? 'is-done' : ''}>
                              {prog
                                ? `✓ Melhor: ${prog.bestAccuracy}%`
                                : 'Novo exercício'}
                            </small>
                            <button
                              type="button"
                              className={`btn ${isCurrent ? 'primary' : 'secondary'}`}
                              onClick={() => openLessonSession(item)}
                            >
                              {prog ? 'Rever' : 'Iniciar'}
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </div>
              ))}
            </section>
          </>
        )}

        {homeTab === 'generator' && (
          <section className="card generator-card">
            <span className="eyebrow">LEITURA À PRIMEIRA VISTA</span>
            <h1>Gerador PrimaVista</h1>
            <p className="subtitle">
              Monte partituras inéditas dentro dos limites escolhidos para treinar leitura real sem decorar.
            </p>
            <div className="generator-form">
              <label>
                Armadura de clave
                <select value={genKey} onChange={(ev) => setGenKey(ev.target.value as KeySignatureId)}>
                  {Object.values(KEY_SIGNATURES).map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.label}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Compasso
                <select
                  value={genMeter}
                  onChange={(ev) => setGenMeter(ev.target.value as '4/4' | '3/4' | '2/4')}
                >
                  <option value="4/4">4/4 (Quaternário)</option>
                  <option value="3/4">3/4 (Ternário)</option>
                  <option value="2/4">2/4 (Binário)</option>
                </select>
              </label>

              <label>
                Dificuldade dos saltos
                <select
                  value={genMaxLeap}
                  onChange={(ev) => setGenMaxLeap(Number(ev.target.value))}
                >
                  <option value={1}>Só notas vizinhas</option>
                  <option value={2}>Notas vizinhas + terças</option>
                  <option value={4}>Saltos maiores (troca de corda)</option>
                </select>
              </label>

              <fieldset className="string-checks">
                <legend>Cordas</legend>
                {VIOLIN_STRINGS.map((str) => (
                  <label key={str.id}>
                    <input
                      type="checkbox"
                      checked={genStrings.includes(str.id)}
                      onChange={(ev) => {
                        if (ev.target.checked) {
                          setGenStrings((prev) => [...prev, str.id].sort());
                        } else if (genStrings.length > 1) {
                          setGenStrings((prev) => prev.filter((id) => id !== str.id));
                        }
                      }}
                    />
                    {str.name}
                  </label>
                ))}
              </fieldset>

              <label className="toggle-guide">
                <input
                  type="checkbox"
                  checked={genEighths}
                  onChange={(ev) => setGenEighths(ev.target.checked)}
                />
                Incluir colcheias
              </label>
            </div>

            <button
              type="button"
              className="btn primary hero-cta"
              onClick={() => {
                const generated = generateSightReadingLesson({
                  keySignature: genKey,
                  timeSignature: genMeter,
                  focusStrings: genStrings,
                  allowEighths: genEighths,
                  maxLeapSteps: genMaxLeap,
                  measureCount: 4,
                });
                openLessonSession(generated);
              }}
            >
              <IconPlay size={16} /> Gerar partitura e praticar
            </button>
          </section>
        )}

        {homeTab === 'tools' && (
          <TunerAndMetronome
            a4Hz={state.a4Hz}
            defaultBpm={state.preferredBpm || 72}
            onChangeA4={(hz) => setState((prev) => ({ ...prev, a4Hz: hz }))}
            onChangeBpm={(nextBpm) => setState((prev) => ({ ...prev, preferredBpm: nextBpm }))}
            transport={transportRef.current}
          />
        )}

        {homeTab === 'progress' && (
          <section className="card progress-card">
            <span className="eyebrow">SEU HISTÓRICO</span>
            <h1>Meu Progresso</h1>
            <div className="stats-row">
              <div className="stat-box">
                <strong>{state.totalNotesPracticed}</strong>
                <span>Notas praticadas</span>
              </div>
              <div className="stat-box">
                <strong>{Object.keys(state.lessons).length}</strong>
                <span>Lições feitas</span>
              </div>
              <div className="stat-box">
                <strong>{dueSkills.length}</strong>
                <span>Para revisar</span>
              </div>
            </div>

            <h2>Pontos para reforçar</h2>
            {dueSkills.length === 0 ? (
              <p className="muted-hint">Tudo em dia por aqui. Continue na Trilha quando quiser.</p>
            ) : (
              <ul className="skill-list">
                {dueSkills.slice(0, 8).map((sk) => (
                  <li key={sk.key}>
                    <span>{sk.key}</span>
                    <span>Domínio: {sk.mastery}%</span>
                    <span>
                      Sem apoio: {sk.independentCorrect}/{sk.attempts}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <p className="credits-note">
              Áudio real de violino: University of Iowa Electronic Music Studios (Leonid Iogansen).
            </p>

            <button
              type="button"
              className="btn danger"
              onClick={() => {
                if (window.confirm('Zerar todo o progresso salvo neste aparelho?')) {
                  setState(createInitialState());
                }
              }}
            >
              Zerar progresso local
            </button>
          </section>
        )}
      </main>

      <nav className="bottom-nav" aria-label="Navegação principal">
        <button
          type="button"
          className={homeTab === 'trail' ? 'active' : ''}
          onClick={() => setHomeTab('trail')}
        >
          <IconTrail size={20} />
          <span>Trilha</span>
        </button>
        <button
          type="button"
          className={homeTab === 'generator' ? 'active' : ''}
          onClick={() => setHomeTab('generator')}
        >
          <IconSparkles size={20} />
          <span>Gerador</span>
        </button>
        <button
          type="button"
          className={homeTab === 'tools' ? 'active' : ''}
          onClick={() => setHomeTab('tools')}
        >
          <IconTuner size={20} />
          <span>Afinador</span>
        </button>
        <button
          type="button"
          className={homeTab === 'progress' ? 'active' : ''}
          onClick={() => setHomeTab('progress')}
        >
          <IconChart size={20} />
          <span>Progresso</span>
        </button>
      </nav>
    </div>
  );
};
