# 0004 · IA opcional, desligada por padrão e com plano B

- **Status:** Aceito
- **Data:** 2026-12-08

## Contexto

Um modelo de IA sugere cenários melhores (negativos e de borda), mas envia a story para fora da empresa, pode estar indisponível e pode responder fora do formato.

## Decisão

- `IA_PROVIDER` vazio por padrão: a Atena usa regras determinísticas.
- Ligada, a story é mascarada antes do envio (e-mails, tokens, números longos, URLs).
- A resposta é validada; critério sem cobertura é completado pelas regras; qualquer falha volta para as regras.
- Cenários da IA saem marcados para revisão no `.feature`.

## Consequências

- O fluxo nunca quebra por causa da IA.
- Usar IA com dados corporativos é uma decisão consciente de quem configura, e depende da política da empresa.
- O provedor é trocável, isolado em `src/integracoes/ia.js`. Começou com Gemini e Claude; o [ADR 0022](0022-provedores-de-ia.md) ampliou para os provedores mais usados.
