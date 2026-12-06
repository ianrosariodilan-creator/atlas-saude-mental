---
name: passagem-de-bastao
description: >-
  Use this skill whenever the user asks to create or update a session handoff summary
  ("passagem de bastão", "passagem de batão", "resumo para nova sessão", "regras fixas
  para próxima conversa", or "/passagem-de-bastao"). Distills fixed rules, expected
  behaviors, key source files, constraints, and what worked vs. failed traps into
  `.agent/PASSAGEM_DE_BASTAO.md` and `.agent/rules/atlas-invariants.md` without bloat.
---

# Passagem de Bastão (Handoff Curado de Sessão)

Protocolo para gerar uma transferência de contexto enxuta, precisa e de alto sinal entre conversas deste repositório (`atlas-saude-mental`), preservando apenas conhecimento durável e não trivial.

## O que NUNCA Salvar (Filtro Anti-Ruído)
- Logs brutos de terminal, hashes transitórios de build (`index-XXXX.js`), IDs de tasks ou contagens de linha voláteis.
- Resumos passo a passo do que é óbvio lendo uma única função ou explicações genéricas de Three.js/Vite/Python.
- Conteúdo que já esteja integralmente coberto em `.agent/rules/neuro-rules.md` (apenas referenciar, sem duplicar).

## O que SEMPRE Incluir
1. **O Problema e Estado Atual:** o que a aplicação entrega hoje, contagens/versões canônicas vigentes (`exams_bank.json`, `pharmacology.json`, `guided_study.json`, `problems_map.json`) e o problema em aberto (se houver).
2. **Comportamentos Esperados:** interações e invariantes de UX que não podem regredir.
3. **Arquivos que Importam:** separação explícita entre **Fontes de Verdade** (onde editar) e **Arquivos Gerados** (nunca editar manualmente).
4. **Restrições Rígidas:** regras de negócio, IDs imutáveis, regras de build estático/Firebase/PowerShell.
5. **O que Já Foi Tentado (Funcionou vs. Falhou/Armadilhas):** decisões arquiteturais validadas e bugs sutilmente evitados para não repetir tentativas erradas.
6. **Prompt Curto de Abertura:** bloco pronto para o usuário colar na nova conversa.

## Procedimento de Execução

1. **Ler o estado atual da memória:**
   - Leia [`.agent/PASSAGEM_DE_BASTAO.md`](../../PASSAGEM_DE_BASTAO.md) (se existir).
   - Leia [`.agent/rules/neuro-rules.md`](../rules/neuro-rules.md) e [`.agent/rules/atlas-invariants.md`](../rules/atlas-invariants.md).
2. **Coletar apenas o delta real da sessão:**
   - Liste somente arquivos modificados/criados na conversa atual, novos scripts geradores, novas regras de UX/dados, erros encontrados e soluções comprovadas.
   - Confirme nomes exatos de arquivos, símbolos e números diretamente nos arquivos antes de escrever.
3. **Consolidar e enxugar (Consolidate, Don't Append):**
   - Atualize `.agent/PASSAGEM_DE_BASTAO.md` **substituindo** fatos antigos superados pelo estado vigente (não empilhe seções históricas repetidas).
   - Se surgiram novas **regras fixas permanentes** aplicáveis a todas as sessões futuras, adicione-as de forma telegráfica em `.agent/rules/atlas-invariants.md` (mantendo o arquivo compacto, bem abaixo do limite de 24 KB).
4. **Entregar ao usuário no chat:**
   - Apresente um resumo direto em português com as 5 categorias acima + o bloco de abertura da próxima sessão + links clicáveis `file:///` para os arquivos atualizados.
