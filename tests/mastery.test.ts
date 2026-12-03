import { describe, expect, it } from 'vitest';
import {
  createInitialState,
  getDueReviewSkills,
  recordLessonRun,
  recordSkillAttempt,
} from '../src/core/mastery/store';

describe('Motor de Domínio Unificado', () => {
  it('valoriza acertos independentes mais do que acertos com apoio', () => {
    let s1 = createInitialState();
    s1 = recordSkillAttempt(s1, 'note:fas4', 'note', true, false, 1000);

    let s2 = createInitialState();
    s2 = recordSkillAttempt(s2, 'note:fas4', 'note', true, true, 1000);

    expect(s1.skills['note:fas4'].mastery).toBeGreaterThan(s2.skills['note:fas4'].mastery);
    expect(s1.skills['note:fas4'].independentCorrect).toBe(1);
    expect(s2.skills['note:fas4'].independentCorrect).toBe(0);
  });

  it('coloca habilidades erradas na fila imediata de revisão e registra melhor acurácia', () => {
    let state = createInitialState();
    state = recordSkillAttempt(state, 'note:fa4', 'note', false, false, 10_000);
    state = recordLessonRun(state, 'f3-fa-sustenido-vs-natural', 75, 'fingerboard', 10_000);

    const due = getDueReviewSkills(state, 50_000);
    expect(due.map((d) => d.key)).toContain('note:fa4');
    expect(state.lessons['f3-fa-sustenido-vs-natural'].bestAccuracy).toBe(75);
  });
});
