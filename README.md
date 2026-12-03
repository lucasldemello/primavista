# PrimaVista — Leitura de Partituras para Violino

App offline-first para aprender a **ler partitura de verdade** aplicada ao violino (cordas **Sol, Ré, Lá, Mi**).

## O que resolve em relação a flashcards comuns

1. **Notas-âncora + Leitura Relativa:** fixa as 4 cordas soltas como referência e ensina o olho a ler graus conjuntos e saltos de terça.
2. **Fôrmas da Mão Esquerda e Armaduras:** cobre tanto o padrão `2º–3º juntos` (Fá♯/Dó♯) quanto `1º–2º juntos` (Fá♮/Dó♮), evitando vícios.
3. **Ritmo e Cursor em Tempo Real:** metrônomo de alta precisão (`AudioContext.currentTime`) com cursor correndo na pauta.
4. **Entrada múltipla:**
   - **Microfone (YIN Pitch Detection):** toque no violino de verdade com feedback de nota e afinação.
   - **Espelho do Violino:** toque na corda e dedo direto na tela para estudo silencioso.
   - **Ritmo / Intervalos:** treino isolado de pulso e leitura relativa.
5. **Distribuição gratuita (R$ 0):** gera APK Android assinado via GitHub Actions/Releases e também funciona como PWA no iPhone e PC.

## Desenvolvimento

```bash
npm install
npm run dev
npm test
npm run build
```

## Gerar APK Android sem Play Store

```bash
npm run build
npx cap add android
npx cap sync android
```

O workflow em `.github/workflows/android-apk.yml` compila e publica o APK automaticamente nos **GitHub Releases** quando você cria uma tag `v*` (ex.: `v0.1.0`).
