export type SkillKind = 'note' | 'interval' | 'rhythm' | 'pattern';

export interface SkillRecord {
  key: string; // ex: 'note:fas4', 'interval:step', 'rhythm:8'
  kind: SkillKind;
  attempts: number;
  correct: number;
  independentCorrect: number;
  streak: number;
  mastery: number; // 0..100
  lastAt: number;
  nextReviewAt: number;
}

export interface LessonProgress {
  lessonId: string;
  completedRuns: number;
  bestAccuracy: number; // 0..100
  lastMode: string;
  lastPracticedAt: number;
}

export interface PrimaVistaState {
  version: 1;
  xp: number;
  totalNotesPracticed: number;
  preferredBpm: number;
  showFingerGuides: boolean;
  a4Hz: number;
  skills: Record<string, SkillRecord>;
  lessons: Record<string, LessonProgress>;
}

const STORAGE_KEY = 'primavista-state-v1';

export function createInitialState(): PrimaVistaState {
  return {
    version: 1,
    xp: 0,
    totalNotesPracticed: 0,
    preferredBpm: 64,
    showFingerGuides: true,
    a4Hz: 440,
    skills: {},
    lessons: {},
  };
}

export function loadState(): PrimaVistaState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw) as Partial<PrimaVistaState>;
    if (parsed?.version !== 1) return createInitialState();
    return {
      ...createInitialState(),
      ...parsed,
      skills: parsed.skills ?? {},
      lessons: parsed.lessons ?? {},
    };
  } catch {
    return createInitialState();
  }
}

export function saveState(state: PrimaVistaState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignora falha de quota em modo privado
  }
}

export function recordSkillAttempt(
  state: PrimaVistaState,
  key: string,
  kind: SkillKind,
  correct: boolean,
  assisted: boolean,
  now = Date.now(),
): PrimaVistaState {
  const prev: SkillRecord = state.skills[key] ?? {
    key,
    kind,
    attempts: 0,
    correct: 0,
    independentCorrect: 0,
    streak: 0,
    mastery: 0,
    lastAt: now,
    nextReviewAt: now,
  };

  const attempts = prev.attempts + 1;
  const correctCount = prev.correct + (correct ? 1 : 0);
  const independentCorrect = prev.independentCorrect + (correct && !assisted ? 1 : 0);
  const streak = correct ? prev.streak + 1 : 0;

  let delta = -18;
  if (correct) {
    delta = assisted ? 7 : 18 + Math.min(streak * 3, 12);
  }
  const mastery = Math.max(0, Math.min(100, prev.mastery + delta));

  // Intervalo de revisão espaçada simples (1h -> 6h -> 24h -> 72h)
  const delayHours = !correct ? 0.1 : assisted ? 1 : Math.min(72, Math.pow(2, Math.min(streak, 6)));
  const nextReviewAt = now + delayHours * 3600_000;

  return {
    ...state,
    xp: state.xp + (correct ? (assisted ? 5 : 10) : 2),
    totalNotesPracticed: state.totalNotesPracticed + 1,
    skills: {
      ...state.skills,
      [key]: {
        key,
        kind,
        attempts,
        correct: correctCount,
        independentCorrect,
        streak,
        mastery,
        lastAt: now,
        nextReviewAt,
      },
    },
  };
}

export function recordLessonRun(
  state: PrimaVistaState,
  lessonId: string,
  accuracy: number,
  mode: string,
  now = Date.now(),
): PrimaVistaState {
  const prev = state.lessons[lessonId];
  return {
    ...state,
    lessons: {
      ...state.lessons,
      [lessonId]: {
        lessonId,
        completedRuns: (prev?.completedRuns ?? 0) + 1,
        bestAccuracy: Math.max(prev?.bestAccuracy ?? 0, Math.round(accuracy)),
        lastMode: mode,
        lastPracticedAt: now,
      },
    },
  };
}

export function getDueReviewSkills(state: PrimaVistaState, now = Date.now()): SkillRecord[] {
  return Object.values(state.skills)
    .filter((s) => s.mastery < 80 || s.nextReviewAt <= now)
    .sort((a, b) => a.mastery - b.mastery || a.nextReviewAt - b.nextReviewAt);
}
