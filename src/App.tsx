import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MicrophonePitchTracker } from './audio/pitchDetector';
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
import { VexScore, type StepOutcome } from './ui/notation/VexScore';
import { TunerMeter } from './ui/tuner/TunerMeter';
import { TutorialBar, TUTORIAL_STEPS } from './ui/tutorial/TutorialBar';

type Tab = 'practice' | 'trail' | 'progress';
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
  const [tab, setTab] = useState<Tab>('practice');
  const [lesson, setLesson] = useState<LessonSpec>(CURRICULUM_LESSONS[0]);
  const [mode, setMode] = useState<PracticeMode>('fingerboard'); // Começa amigável sem pedir permissão de mic logo de cara
  const [bpm, setBpm] = useState<number>(state.preferredBpm || CURRICULUM_LESSONS[0].defaultBpm);
  const [cursorIndex, setCursorIndex] = useState<number>(0);
  const [outcomes, setOutcomes] = useState<Record<number, StepOutcome>>({});
  const [isPlaying, setIsPlaying] = useState(false);
  const [countInText, setCountInText] = useState<string>('');
  const [feedbackMsg, setFeedbackMsg] = useState<string>(
    'Olhe a nota em verde na pauta. Clique em "Ouvir" ou toque no espelho do violino abaixo.',
  );
  const [feedbackTone, setFeedbackTone] = useState<FeedbackTone>('neutral');
  const [assistedStep, setAssistedStep] = useState<boolean>(false);
  const [showMicHelpFingerboard, setShowMicHelpFingerboard] = useState<boolean>(false);
  const [audioSource, setAudioSource] = useState<AudioSourceKind>('loading');

  // Microfone & afinação
  const [micActive, setMicActive] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [pitchReading, setPitchReading] = useState<PitchReading | null>(null);
  const [centsToTarget, setCentsToTarget] = useState<number | null>(null);
  const [lastTapFeedback, setLastTapFeedback] = useState<{
    tap: FingerboardTap;
    correct: boolean;
  } | null>(null);

  // Gerador PrimaVista (dentro da aba Trilha/Explorar)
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
  const stablePitchRef = useRef<{ midi: number; since: number } | null>(null);

  const flatEvents = useMemo(() => flattenPlayableEvents(lesson), [lesson]);
  const playableCount = useMemo(
    () => flatEvents.filter((item) => item.note !== null).length,
    [flatEvents],
  );
  const completedCount = useMemo(() => Object.keys(outcomes).length, [outcomes]);

  const currentItem = flatEvents[cursorIndex] ?? null;
  const currentNote: NoteSpec | null = currentItem?.note ?? null;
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
    setMicActive(false);
    setPitchReading(null);
    setCentsToTarget(null);
    stablePitchRef.current = null;
  }, []);

  const selectLesson = useCallback(
    (nextLesson: LessonSpec, nextMode?: PracticeMode) => {
      stopTransport();
      setLesson(nextLesson);
      if (nextMode) {
        if (nextMode !== 'mic') stopMicrophone();
        setMode(nextMode);
      }
      setBpm(nextLesson.defaultBpm);
      setCursorIndex(0);
      setOutcomes({});
      setExerciseCompleted(null);
      setAssistedStep(false);
      setShowMicHelpFingerboard(false);
      setLastTapFeedback(null);
      setFeedbackTone('neutral');
      setFeedbackMsg(nextLesson.goal);
      setTab('practice');
    },
    [stopMicrophone, stopTransport],
  );

  const restartExercise = useCallback(() => {
    stopTransport();
    setCursorIndex(0);
    setOutcomes({});
    setExerciseCompleted(null);
    setAssistedStep(false);
    setLastTapFeedback(null);
    setFeedbackTone('neutral');
    setFeedbackMsg(lesson.goal);
  }, [lesson.goal, stopTransport]);

  const advanceCursor = useCallback(
    (wasCorrect: boolean, skillKey: string, skillKind: 'note' | 'interval' | 'rhythm') => {
      setOutcomes((prev) => ({ ...prev, [cursorIndex]: wasCorrect ? 'correct' : 'wrong' }));
      setState((prev) => recordSkillAttempt(prev, skillKey, skillKind, wasCorrect, assistedStep));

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

  const startMicrophone = async () => {
    setMicError(null);
    try {
      await micTrackerRef.current?.start((detected) => {
        if (!detected) {
          setPitchReading(null);
          setCentsToTarget(null);
          stablePitchRef.current = null;
          return;
        }
        const target = currentNoteRef.current;
        if (!target) return;

        const match = matchViolinPitch(detected.frequencyHz, target.midi, 35, state.a4Hz);
        setPitchReading(match.reading);
        setCentsToTarget(match.centsFromTarget);

        if (modeRef.current !== 'mic') return;

        if (match.matched && detected.confidence > 0.72) {
          const now = performance.now();
          const st = stablePitchRef.current;
          if (!st || st.midi !== target.midi) {
            stablePitchRef.current = { midi: target.midi, since: now };
          } else if (now - st.since >= 95) {
            stablePitchRef.current = null;
            setFeedbackTone('correct');
            setFeedbackMsg(
              `✓ Isso! ${target.solfege} afinado (${match.centsFromTarget > 0 ? '+' : ''}${match.centsFromTarget} cents)`,
            );
            advanceRef.current(true, `note:${target.id}`, 'note');
          }
        } else {
          stablePitchRef.current = null;
        }
      });
      setMicActive(true);
      setMode('mic');
      setFeedbackTone('neutral');
      setFeedbackMsg('Estou ouvindo! Toque no violino a nota destacada em verde.');
    } catch {
      setMicError('Não consegui abrir seu microfone. Confira a permissão ou use o modo "Sem violino".');
    }
  };

  const toggleMicrophone = async () => {
    if (micActive) {
      stopMicrophone();
      return;
    }
    await startMicrophone();
  };

  const handleListenScore = async (withNotes: boolean) => {
    if (isPlaying) {
      stopTransport();
      return;
    }
    const beatsPerMeasure = Number(lesson.timeSignature.split('/')[0]);
    setIsPlaying(true);
    setOutcomes({});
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
        onCountIn: (beat, total) => setCountInText(`Prepare-se: ${beat} de ${total}`),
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
    if (!currentNote) return;
    const isCorrect = currentNote.fingerings.some(
      (f) =>
        f.stringId === tap.stringId &&
        f.finger === tap.finger &&
        f.placement === tap.placement,
    );
    setLastTapFeedback({ tap, correct: isCorrect });
    void transportRef.current?.playReferenceNote(currentNote.midi, 0.85, state.a4Hz);

    if (isCorrect) {
      setFeedbackTone('correct');
      setFeedbackMsg(
        `✓ Acertou! ${currentNote.solfege} (${describeFingering(currentNote.fingerings[0])})`,
      );
      advanceCursor(true, `note:${currentNote.id}`, 'note');
    } else {
      const hint = currentNote.fingerings[0]
        ? describeFingering(currentNote.fingerings[0])
        : describeStaffPosition(currentNote);
      setFeedbackTone('wrong');
      setFeedbackMsg(`Quase! Essa nota na pauta é ${currentNote.solfege} — tente em ${hint}.`);
      setState((prev) =>
        recordSkillAttempt(prev, `note:${currentNote.id}`, 'note', false, assistedStep),
      );
      setOutcomes((prev) => ({ ...prev, [cursorIndex]: 'wrong' }));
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
        ? `✓ Isso mesmo! ${describeInterval(prevPlayableNote, currentNote)} → ${currentNote.solfege}.`
        : `Olhando com calma: de ${prevPlayableNote.solfege} para ${currentNote.solfege}, ${describeInterval(prevPlayableNote, currentNote).toLowerCase()}.`,
    );
    advanceCursor(ok, `interval:${expected}`, 'interval');
  };

  const handleRhythmTap = () => {
    if (!currentItem) return;
    void transportRef.current?.playClick(true);
    setFeedbackTone('correct');
    setFeedbackMsg(
      currentNote
        ? `✓ Tempo marcado (${currentNote.solfege} · ${currentItem.event.beats}t).`
        : '✓ Pausa marcada.',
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
  const activeTutorialId = tutorialOpen ? TUTORIAL_STEPS[tutorialStep]?.id : null;

  const closeTutorial = () => {
    setTutorialOpen(false);
    try {
      localStorage.setItem('primavista-tutorial-done', 'true');
    } catch {
      // ignora
    }
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="clef-mark" aria-hidden="true">𝄞</span>
          <div>
            <strong>PrimaVista</strong>
            <small>Violino · Sol, Ré, Lá, Mi</small>
          </div>
        </div>
        <div className="topbar-stats">
          <span className="pill xp-pill">{state.xp} XP</span>
          <button
            type="button"
            className={`pill-btn ${tutorialOpen ? 'active' : ''}`}
            onClick={() => {
              setTab('practice');
              setTutorialStep(0);
              setTutorialOpen((v) => !v);
            }}
            title="Abrir ou fechar o guia rápido de uso"
          >
            ? Guia
          </button>
          <button
            type="button"
            className="pill-btn"
            onClick={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
            aria-label="Alternar tema claro ou noturno"
          >
            {theme === 'light' ? '🌙' : '☀️'}
          </button>
        </div>
      </header>

      <nav className="main-nav" aria-label="Navegação principal">
        {(
          [
            ['practice', 'Aprender'],
            ['trail', 'Trilha'],
            ['progress', 'Progresso'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`${tab === id ? 'active' : ''} ${
              id === 'trail' && activeTutorialId === 'trail' ? 'tutorial-focus-ring' : ''
            }`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </nav>

      {tab === 'practice' && (
        <main className="practice-layout">
          {tutorialOpen && (
            <TutorialBar
              stepIndex={tutorialStep}
              onPrev={() => setTutorialStep((s) => Math.max(0, s - 1))}
              onNext={() => setTutorialStep((s) => Math.min(TUTORIAL_STEPS.length - 1, s + 1))}
              onClose={closeTutorial}
            />
          )}

          <section className="card score-card">
            <div className="lesson-header-simple">
              <div>
                <span className="eyebrow">
                  {lessonIndex >= 0
                    ? `LIÇÃO ${lessonIndex + 1} DE ${CURRICULUM_LESSONS.length} · ${lesson.phaseTitle}`
                    : lesson.phaseTitle}
                </span>
                <h1>{lesson.title}</h1>
                <p className="subtitle">{lesson.subtitle}</p>
              </div>
              <div className="lesson-header-actions">
                <span className={`audio-badge source-${audioSource}`}>
                  {audioSource === 'iowa'
                    ? '🎻 Violino real'
                    : audioSource === 'loading'
                      ? 'Carregando áudio…'
                      : '🎹 Som de apoio'}
                </span>
                <button
                  type="button"
                  className="btn-link"
                  onClick={restartExercise}
                  title="Voltar para a 1ª nota deste exercício"
                >
                  ↺ Recomeçar
                </button>
              </div>
            </div>

            <div className="lesson-progress-strip">
              <div className="lesson-progress-meta">
                <span>
                  Passo {Math.min(completedCount + 1, playableCount)} de {playableCount}
                </span>
                {currentNote && (
                  <span className="current-note-pill">
                    Nota atual: <strong>{describeStaffPosition(currentNote)}</strong>
                  </span>
                )}
              </div>
              <div className="lesson-progress-track">
                <div className="lesson-progress-fill" style={{ width: `${progressPct}%` }} />
              </div>
            </div>

            <div
              className={`simple-mode-bar ${activeTutorialId === 'listen' ? 'tutorial-focus-ring' : ''}`}
              role="group"
              aria-label="Como responder"
            >
              <button
                type="button"
                className={mode === 'fingerboard' ? 'active' : ''}
                onClick={() => {
                  stopMicrophone();
                  setMode('fingerboard');
                }}
              >
                📱 Tocar na tela
              </button>
              <button
                type="button"
                className={mode === 'mic' ? 'active' : ''}
                onClick={() => {
                  setMode('mic');
                  if (!micActive) void startMicrophone();
                }}
              >
                🎻 Tocar no violino
              </button>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => handleListenScore(true)}
              >
                {isPlaying ? '■ Parar som' : '▶ Ouvir exercício'}
              </button>
              {currentNote && (
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => {
                    setAssistedStep(true);
                    void transportRef.current?.playReferenceNote(currentNote.midi, 0.95, state.a4Hz);
                    setFeedbackTone('neutral');
                    setFeedbackMsg(
                      `Dica: essa nota é ${currentNote.solfege} · ${describeFingering(currentNote.fingerings[0])}`,
                    );
                  }}
                >
                  💡 Ouvir e ver dica
                </button>
              )}
            </div>

            {countInText && <div className="count-in-banner">{countInText}</div>}

            <div className={activeTutorialId === 'score' ? 'tutorial-focus-ring' : ''}>
              <VexScore
                lesson={lesson}
                activeGlobalIndex={cursorIndex}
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
                      `${item.note.solfege} · ${describeStaffPosition(item.note)} · ${describeFingering(item.note.fingerings[0])}`,
                    );
                  }
                }}
              />
            </div>

            <div className={`live-feedback tone-${feedbackTone}`} role="status">
              <span>{feedbackMsg}</span>
            </div>

            <details className="advanced-drawer">
              <summary>⚙ Ajustar velocidade, ritmo e opções</summary>
              <div className="advanced-grid">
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

                <div className="advanced-actions">
                  <button
                    type="button"
                    className="btn secondary"
                    onClick={() => handleListenScore(false)}
                  >
                    ⏱ Só metrônomo
                  </button>
                  <button
                    type="button"
                    className={`btn secondary ${mode === 'interval' ? 'is-selected' : ''}`}
                    onClick={() => {
                      stopMicrophone();
                      setMode('interval');
                    }}
                  >
                    Treinar intervalos
                  </button>
                  <button
                    type="button"
                    className={`btn secondary ${mode === 'rhythm' ? 'is-selected' : ''}`}
                    onClick={() => {
                      stopMicrophone();
                      setMode('rhythm');
                    }}
                  >
                    Treinar só ritmo
                  </button>
                  <button
                    type="button"
                    className="btn secondary"
                    onClick={toggleWakeLock}
                  >
                    {wakeLockOn ? 'Tela sempre acesa: ON' : 'Manter tela acesa'}
                  </button>
                </div>

                <div className="key-badge">
                  <strong>{KEY_SIGNATURES[lesson.keySignature].label}</strong>
                  <small>{KEY_SIGNATURES[lesson.keySignature].handPatternHint}</small>
                </div>
              </div>
            </details>
          </section>

          {/* Tela de Conclusão clara quando o exercício termina, ou área de resposta ativa */}
          {exerciseCompleted ? (
            <section className="card completion-card" aria-live="polite">
              <span className="eyebrow">EXERCÍCIO CONCLUÍDO ✓</span>
              <h2>Muito bem! Você terminou este trecho.</h2>
              <p className="subtitle">
                Acertou <strong>{exerciseCompleted.correctCount}</strong> de{' '}
                <strong>{exerciseCompleted.totalCount}</strong> notas ({exerciseCompleted.accuracy}% de precisão).
              </p>
              <div className="completion-actions">
                {nextLesson ? (
                  <button
                    type="button"
                    className="btn primary"
                    onClick={() => selectLesson(nextLesson)}
                  >
                    Próxima lição: {nextLesson.title} →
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
                      selectLesson(generated);
                    }}
                  >
                    Gerar nova leitura →
                  </button>
                )}
                <button type="button" className="btn secondary" onClick={restartExercise}>
                  ↺ Repetir este exercício
                </button>
                <button type="button" className="btn-link" onClick={() => setTab('trail')}>
                  Escolher outro na Trilha
                </button>
              </div>
            </section>
          ) : (
            <>
              {mode === 'mic' && (
                <section
                  className={`card focused-response-card ${activeTutorialId === 'respond' ? 'tutorial-focus-ring' : ''}`}
                >
                  <div className="card-head">
                    <h2>Toque a nota verde no seu violino</h2>
                    <button
                      type="button"
                      className={`btn ${micActive ? 'danger' : 'primary'}`}
                      onClick={toggleMicrophone}
                    >
                      {micActive ? 'Desligar microfone' : 'Ligar microfone'}
                    </button>
                  </div>
                  {micError && <p className="error-text">{micError}</p>}
                  <TunerMeter
                    active={micActive}
                    reading={pitchReading}
                    targetSolfege={currentNote?.solfege}
                    centsFromTarget={centsToTarget}
                  />
                  <div className="mic-help-row">
                    <button
                      type="button"
                      className="btn-link"
                      onClick={() => setShowMicHelpFingerboard((v) => !v)}
                    >
                      {showMicHelpFingerboard ? 'Esconder espelho do violino' : 'Não lembro onde pôr o dedo (ver espelho)'}
                    </button>
                  </div>
                  {showMicHelpFingerboard && (
                    <div className="mic-fingerboard-collapse">
                      <ViolinFingerboard
                        targetNote={currentNote}
                        showGuide={true}
                        interactive={false}
                      />
                    </div>
                  )}
                </section>
              )}

              {mode === 'fingerboard' && (
                <section
                  className={`card focused-response-card ${activeTutorialId === 'respond' ? 'tutorial-focus-ring' : ''}`}
                >
                  <ViolinFingerboard
                    targetNote={currentNote}
                    showGuide={state.showFingerGuides || assistedStep}
                    interactive={true}
                    lastFeedback={lastTapFeedback}
                    onTapPosition={handleFingerboardTap}
                  />
                </section>
              )}

              {mode === 'interval' && (
                <section className="card focused-response-card">
                  <h2>Leitura por Degraus e Saltos</h2>
                  <p className="muted-hint">
                    {prevPlayableNote
                      ? `Comparando a nota anterior (${prevPlayableNote.solfege}) com a nota destacada agora:`
                      : 'Toque a primeira nota no espelho ou avance pela partitura para comparar saltos.'}
                  </p>
                  <div className="interval-buttons">
                    <button type="button" className="btn secondary" onClick={() => handleIntervalAnswer('leap-up')}>
                      ↑ Saltou (terça ou mais)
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
                      ↓ Caiu (terça ou mais)
                    </button>
                  </div>
                </section>
              )}

              {mode === 'rhythm' && (
                <section className="card focused-response-card">
                  <h2>Marcar Pulso e Ritmo</h2>
                  <p className="muted-hint">
                    Bata o botão no tempo da nota destacada ({currentItem?.event.beats ?? 1} tempo(s)).
                  </p>
                  <button type="button" className="btn primary tap-pad" onClick={handleRhythmTap}>
                    Bater Pulso / Nota
                  </button>
                </section>
              )}
            </>
          )}
        </main>
      )}

      {tab === 'trail' && (
        <main className="practice-layout">
          <section className="card">
            <h1>Trilha Passo a Passo</h1>
            <p className="subtitle">
              Comece na Fase 1 e avance no seu tempo. Tudo conversa com o mesmo progresso.
            </p>
            <div className="trail-list">
              {lessonsByPhase.map(([phase, group]) => (
                <section key={phase} className="phase-block">
                  <h2>{group.title}</h2>
                  <div className="lesson-grid">
                    {group.items.map((item) => {
                      const prog = state.lessons[item.id];
                      return (
                        <article
                          key={item.id}
                          className={`lesson-tile ${item.id === lesson.id ? 'selected' : ''}`}
                        >
                          <div className="lesson-tile-meta">
                            <span>{item.timeSignature}</span>
                            <span>{KEY_SIGNATURES[item.keySignature].sharpsOrFlats}</span>
                          </div>
                          <h3>{item.title}</h3>
                          <p>{item.subtitle}</p>
                          <div className="lesson-tile-foot">
                            <small>
                              {prog
                                ? `Melhor: ${prog.bestAccuracy}% · ${prog.completedRuns}x`
                                : 'Ainda não praticada'}
                            </small>
                            <button
                              type="button"
                              className="btn primary"
                              onClick={() => selectLesson(item)}
                            >
                              Praticar
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          </section>

          <section className="card generator-card">
            <h2>Gerador de Leitura Inédita</h2>
            <p className="subtitle">
              Quando já conhecer as notas da sua fase, gere partituras novas para ler sem decorar.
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
                selectLesson(generated);
              }}
            >
              Gerar partitura e praticar →
            </button>
          </section>
        </main>
      )}

      {tab === 'progress' && (
        <main className="card progress-card">
          <h1>Seu Progresso</h1>
          <div className="stats-row">
            <div className="stat-box">
              <strong>{state.totalNotesPracticed}</strong>
              <span>Notas praticadas</span>
            </div>
            <div className="stat-box">
              <strong>{Object.keys(state.lessons).length}</strong>
              <span>Lições iniciadas</span>
            </div>
            <div className="stat-box">
              <strong>{dueSkills.length}</strong>
              <span>Para revisar</span>
            </div>
          </div>

          <h2>Pontos para reforçar</h2>
          {dueSkills.length === 0 ? (
            <p className="muted-hint">
              Tudo em dia por aqui! Continue na trilha quando quiser.
            </p>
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
        </main>
      )}
    </div>
  );
};
