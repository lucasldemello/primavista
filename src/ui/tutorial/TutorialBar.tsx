import React from 'react';

export interface TutorialStep {
  id: 'score' | 'listen' | 'respond' | 'trail';
  title: string;
  body: string;
}

export const TUTORIAL_STEPS: readonly TutorialStep[] = [
  {
    id: 'score',
    title: '1. Olhe para a nota em verde na pauta',
    body: 'A pauta tem 5 linhas e 4 espaços (contados de baixo para cima). A nota destacada em verde é a que você vai ler agora.',
  },
  {
    id: 'listen',
    title: '2. Ouça o som real antes de tentar',
    body: 'Toque em "▶ Ouvir exercício" para escutar o violino no ritmo, ou clique direto em qualquer nota da pauta para ouvir só ela.',
  },
  {
    id: 'respond',
    title: '3. Responda com o violino ou tocando na tela',
    body: 'Com o violino em mãos, use "🎻 Tocar no violino" (microfone). Sem violino, toque na corda e dedo corretos no Espelho abaixo.',
  },
  {
    id: 'trail',
    title: '4. Avance na Trilha no seu tempo',
    body: 'Na aba "Trilha" você passa das cordas soltas para dedos, armaduras e músicas como Brilha, estrelinha, além de gerar novas partituras.',
  },
];

interface TutorialBarProps {
  stepIndex: number;
  onNext: () => void;
  onPrev: () => void;
  onClose: () => void;
}

export const TutorialBar: React.FC<TutorialBarProps> = ({
  stepIndex,
  onNext,
  onPrev,
  onClose,
}) => {
  const step = TUTORIAL_STEPS[stepIndex] ?? TUTORIAL_STEPS[0];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TUTORIAL_STEPS.length - 1;

  return (
    <aside className="card tutorial-bar" aria-label="Guia inicial do PrimaVista">
      <div className="tutorial-top">
        <span className="eyebrow">
          GUIA RÁPIDO · PASSO {stepIndex + 1} DE {TUTORIAL_STEPS.length}
        </span>
        <button type="button" className="tutorial-skip" onClick={onClose}>
          Fechar guia ✕
        </button>
      </div>

      <div className="tutorial-dots" aria-hidden="true">
        {TUTORIAL_STEPS.map((s, idx) => (
          <span key={s.id} className={idx <= stepIndex ? 'is-filled' : ''} />
        ))}
      </div>

      <h2>{step.title}</h2>
      <p className="subtitle">{step.body}</p>

      <div className="tutorial-actions">
        <button
          type="button"
          className="btn secondary"
          disabled={isFirst}
          onClick={onPrev}
        >
          ← Anterior
        </button>
        <button
          type="button"
          className="btn primary"
          onClick={isLast ? onClose : onNext}
        >
          {isLast ? 'Entendi, vamos praticar! ✓' : 'Próximo passo →'}
        </button>
      </div>
    </aside>
  );
};
