# Regras Invariantes do Projeto — Pós `neuro-rules.md`

Complemento obrigatório a `neuro-rules.md`. Toda nova sessão neste repositório deve respeitar estas regras sem precisar redescobri-las.

## 1. Pipeline Generator-First (Proibido editar JSON derivado diretamente)
- **Aula Guiada & Estudo Ativo:** editar `scripts/build_guided_study.py` → rodar `.\.venv\Scripts\python.exe scripts\build_guided_study.py` → gera `web/public/data/guided_study.json`.
  - É **PROIBIDO** deixar Markdown ou LaTeX (`**`, `` ` ``, `$`, `\`) nos textos de `guidedSteps` ou `activeStudyCards`; usar texto limpo e Unicode (`α₂`, `TNF-α`, `→`).
- **Psicofármacos:** editar `scripts/build_pharmacology.py` → rodar `.\.venv\Scripts\python.exe scripts\build_pharmacology.py` → gera `web/public/data/pharmacology.json`.
  - Exige **0 estruturas órfãs** e **0 vias órfãs** contra `web/public/data/problems_map.json` e `centroids.json`. Manter intactos os **31 IDs de intervenção** (compatibilidade `#sub=...&drug=...`).
- **Simulados em PDF:** editar `scripts/import_exams.py` → rodar `.\.venv\Scripts\python.exe scripts\import_exams.py` → gera `web/public/data/exams_bank.json` + `data/raw/simulados/audit_report.html`.
  - Capturar **exclusivamente** `PARTE I: QUESTÕES OBJETIVAS` + `GABARITO COMENTADO` (ignorar discursivas, cabeçalhos, rodapés `DILAN ROSARIO` e marcas d'água `σ`, `م`, `رم`).
  - **IDs imutáveis:** `exam.id`, `question.id` (`p<1-6>_<track>_q<NN>`) e gabaritos já publicados nunca podem ser renomeados para não invalidar históricos no Firestore.
- **Mapa de Problemas:** manter `data/problems_map.json` e `web/public/data/problems_map.json` idênticos.

## 2. Anatomia, Terminologia e Malhas Estáticas
- **Não regenerar** `web/public/models/mental_health_atlas.glb` nem `web/public/mri/*` em tarefas de texto, UI, provas ou farmacologia.
- **`vmpfc` vs. `ofc` vs. `acc`:** `vmpfc` (Medial OFC) e `ofc` (Lateral OFC) são malhas separadas; `acc` é 100% independente. `vmpfc` exibe a nota metodológica de parcelização.
- **Problema 6 (`p6_personalidade`):** usa apenas `borderline` e `outros_tp`. Links legados `#sub=antissocial` redirecionam via `urlState.js` para `outros_tp` (`tp='antissocial'`). Em `outros_tp`, usar sempre **"mecanismos neurofisiológicos compartilhados"** (nunca *"neurofisiologia generalizada"*).

## 3. UI, Modos Exclusivos e Medicamentos
- **Abas laterais em 2 estados fixos:** `#sidebar` e `#inspector` alternam **apenas** entre aberto e fechado via `#btn-toggle-left-panel` e `#btn-toggle-right-panel` (proibido arraste/redimensionamento livre). Ao entrar na **Aula Guiada**, ambas retraem automaticamente (permanecendo reabríveis pelos botões laterais) e restauram o estado anterior ao sair.
- **Seção de Medicamentos:** **proibido criar abas, modais ou tabelas extras** para farmacologia. Tudo fica dentro da seção `Simulador de Psicofármacos` no `InspectorPanel.js`, citando **no máximo 2 medicamentos exemplares por classe**.
- **Modo Estudo Ativo ("Sem Spoiler"):** mascara rótulos 3D, tooltips, busca rápida, legenda (`••••••••`), chips e dicas da RM 2D, e oculta integralmente `Desregulação Neuroquímica` + cards farmacológicos.
- **Isolamento de Via Neural:** clicar numa via oculta `brainstem_ref` e estruturas/vias não conectadas, mantém `cortex_glass` visível e torna os córtices conectados (`FROSTED_CORTICAL_IDS`) 100% opacos (`opaque_focus`).

## 4. Persistência Firebase & Ambiente Windows
- **Sincronização Não-Destrutiva (`web/src/utils/studyProgress.js`):**
  - Protocolo **Read-Before-Write obrigatório**: nunca gravar em `users/{uid}/progress/{activeStudy,questions}` antes da leitura remota (`hydratedRemoteStudy`/`hydratedRemoteQuestions`), sempre com `{ merge: true }` e mesclagem granular por `examId` / `questionId` / `subId` (`mergeStudyData` e `mergeQuestionsDocData`).
  - `"Refazer Prova"` aplica `resetAt` isoladamente apenas no `examId` escolhido.
- **PowerShell 5.1 & Build:** nunca encadear comandos com `&&` (usar `; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }`); usar `.\.venv\Scripts\python.exe` e `npm.cmd`; rodar `npm.cmd run build` em `web/` antes de servir/testar em `vite preview` (porta `4173`; login local de verificação: `dilan` / `atlas2026`).
