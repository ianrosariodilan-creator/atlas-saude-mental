# Passagem de Bastão — Atlas Neuroanatômico 3D (CEP Saúde Mental)

**Objetivo deste documento:** dar continuidade imediata em novas sessões sem refazer investigações nem repetir erros já resolvidos. Complementa `.agent/rules/neuro-rules.md` e `.agent/rules/atlas-invariants.md`.

---

## 1. O Problema e Estado Atual Consolidado
Aplicação web estática (Three.js + Vite, compatível com GitHub Pages via `base: './'` e `import.meta.env.BASE_URL`) para estudo neuroanatômico, neurofuncional, psicofarmacológico e avaliativo dos **6 Problemas do CEP Saúde Mental**:
- **Malha 3D (`mental_health_atlas.glb`):** 28 estruturas anatômicas/ventriculares bilaterais em espaço **MNI152 2009c** (CerebrA + CIT168 p > 0.25 + AAN + Sistema Ventricular completo), além de `cortex_glass` e `brainstem_ref`.
- **Ressonância Magnética (RM 0,5 mm):** mosaicos WebP `8×8` (T1 e T2 em Axial, Coronal e Sagital) + contornos de segmentação 2D em modo **Lado a Lado (50/50)** e **Sobreposição 3D** com corte progressivo `+ → −`.
- **Currículo Clínico (6 Problemas / 11 Submódulos):**
  - P1: `tag`, `toc`
  - P2: `tdm`, `tab`
  - P3: `recompensa_craving` (TUS compartilhado + comparador 6 drogas + Mouse Party)
  - P4: `esquizofrenia`, `catatonia`
  - P5: `tei_tod`, `tc`
  - P6: `borderline`, `outros_tp` (Clusters A, B e C — 9 TPs)
- **Simulador de Psicofármacos (`pharmacology.json` v1.1):** 11 submódulos, 35 itens de desregulação neuroquímica (`neurotransmitterDysregulation`), 31 intervenções com trilha em 4 etapas, até 2 fármacos exemplares por classe, alertas 3D clicáveis e comparação `Fármaco Ativo ↔ Ver Basal`.
- **Provas & Simulados (`exams_bank.json` v1.1):** 19 provas (228 questões objetivas: `p1_geral`..`p6_geral`, `p1_neuro`..`p6_neuro`, `p1_manejo`..`p6_manejo` e `p3_intoxicacao_abstinencia`), 119 vínculos 3D diretos, risco `✂`, bandeirinha `🚩`, Caderno de Erros e modo recolhível `🧠 Ver no 3D`.
- **Autenticação & Sincronização:** trava de sessão única no Firebase (`authSession.js`, `firestore.rules`) com acesso de verificação local (`dilan` / `atlas2026` quando `.env` está ausente) e sincronismo não-destrutivo read-before-write em `users/{uid}/progress/{activeStudy,questions}` + fallback `localStorage`.

---

## 2. Comportamentos Esperados na Interface
1. **Abas Laterais Retráteis (2 Estados Fixos):** `#btn-toggle-left-panel` e `#btn-toggle-right-panel` alternam apenas aberto/fechado (sem drag). Ao abrir **Aula Guiada**, ambas retraem automaticamente (continuam acessíveis pelos botõezinhos laterais) e restauram o estado anterior ao sair.
2. **Aula Guiada (`GuidedTourBar.js`):** card inferior contínuo com Barra 1 fixa (passos + 5 botões `27×27 px`) + Barra 2 de âncoras com scroll-spy. Quando expandida, `AtlasViewer.setGuidedViewportObstruction()` desloca a câmera via `camera.setViewOffset` para centralizar o cérebro acima do card.
3. **Painel Direito Contextual (`InspectorPanel.js`):** na Visão Geral mostra *Relevância Psiquiátrica Geral*; dentro de submódulos substitui por *Papel no [Transtorno]* com 4 sub-blocos. Em Medicamentos, mostra *Desregulação Neuroquímica no Transtorno* (inclusive em `Basal`) e trilha em 4 etapas ao escolher um fármaco.
4. **Estudo Ativo ("Sem Spoiler"):** bloqueia todos os nomes, busca, tooltips, dicas RM 2D, desregulação neuroquímica e cards de fármacos; sorteia estrutura com etiqueta `???` e persiste `Dominei ✓` / `Revisar depois ↻`.
5. **Isolamento de Via:** selecionar via oculta o que não pertence a ela e deixa `FROSTED_CORTICAL_IDS` (`dlpfc`, `vmpfc`, `ofc`, `acc`, `motor_sma`, `insula`) 100% opacos (`opaque_focus`).
6. **Hub de Provas (`ExamOverlay.js`):** filtros combinados por Problema (`Todos`, `P1`–`P6`) e Trilha (`Todas`, `Geral`, `Neurofisiologia`, `Manejo Clínico`, `Intoxicação & Abstinência`); acertar questão no Caderno de Erros remove-a da fila automaticamente.

---

## 3. Arquivos que Importam (Fontes de Verdade vs. Gerados)

| Camada | Editar Aqui (Fonte de Verdade) | Arquivo Gerado / Não Editar à Mão |
| :--- | :--- | :--- |
| **Mapa 3D & Vias** | `data/problems_map.json` (espelhar em `web/public/data/`) | `web/public/data/problems_map.json` |
| **Aula Guiada & Cards** | `scripts/build_guided_study.py` | `web/public/data/guided_study.json` |
| **Psicofármacos** | `scripts/build_pharmacology.py` | `web/public/data/pharmacology.json` |
| **Simulados PDF → JSON** | `scripts/import_exams.py` (+ PDFs em `data/raw/simulados/`) | `web/public/data/exams_bank.json`, `data/raw/simulados/audit_report.html` |
| **Motor 3D & Rótulos** | `web/src/viewer/AtlasViewer.js`, `materials.js`, `pathways.js`, `LabelOverlay.js`, `MriSlice3D.js` | — |
| **UI & Widgets** | `web/index.html`, `web/src/main.js`, `web/src/styles.css`, `web/src/ui/{Sidebar,InspectorPanel,GuidedTourBar,ExamOverlay,MriSplitView,LoginView,substanceCompareWidget,clusterTpWidget}.js` | `web/dist/` (via `npm.cmd run build`) |
| **Estado, URL, Auth & Sync** | `web/src/utils/{studyProgress,urlState,assets}.js`, `web/src/authSession.js`, `web/src/firebase.js`, `firestore.rules` | — |

---

## 4. Restrições Críticas
- **Nunca** commitar `data/raw/` (inclui PDFs e `audit_report.html`), `.venv/`, `node_modules/`, `web/.env` ou `web/dist/`.
- **Nunca** usar caminhos absolutos `/` ao carregar `.glb`, `.json`, `.webp`, `.png` ou Draco (`web/public/draco/`); usar sempre `resolveAsset(...)` (`import.meta.env.BASE_URL`).
- **Nunca** alterar `exam.id`, `question.id` ou `intervention.id` já existentes.
- **Nunca** usar suavização Laplaciana nem misturar espaço FSL6/`fsaverage` (regra MNI152 2009c).

---

## 5. O que Já Foi Tentado: Funcionou vs. Não Funcionou (Armadilhas Evitadas)

### O que Funcionou
- **`camera.setViewOffset` dinâmico (`AtlasViewer.js`):** resolveu o corte/obstrução do cérebro pelo card da Aula Guiada mantendo `OrbitControls`, `Raycaster` e `LabelOverlay` sincronizados.
- **Sprite sheets WebP `8×8` (`≤ 3656 px`):** resolveu a resolução submilimétrica de 0,5 mm respeitando `MAX_TEXTURE_SIZE = 4096` sem estourar memória nem deploy estático.
- **Split na linha média em subgrade 0,5 mm (`_extract_midline_split_meshes`):** permitiu separar estruturas medianas (`third_ventricle`, `fourth_ventricle`) sem falhas em `X = 0`.
- **Importação de PDFs com `unicodedata.normalize("NFC")` + filtro de refutação de distratores:** garantiu `0` avisos em 19 PDFs (incluindo `p3_Intoxicação_Abstinência.pdf`) e evitou falsos vínculos 3D causados por alternativas incorretas.
- **Sync Read-Before-Write + `mergeQuestionsDocData` (`studyProgress.js`):** testado via `vite.createServer(...).ssrLoadModule` em Node; garante que novas provas ou logins em outro navegador nunca apagam questões antigas já feitas no Firestore.
- **Fallback para `pw.nodes` em `onViewIn3D` (`main.js`):** se uma questão aponta via canônica sem núcleo explícito, ilumina as estruturas da via automaticamente.

### O que Não Funcionou / Armadilhas Já Corrigidas
- **Flush cego antes de ler o Firestore (`setDoc` sem `{ merge: true }` antes de `getDoc`):** arriscava sobrescrever o progresso remoto com estado parcial se a rede oscilasse no boot. **Corrigido:** leitura (`getDoc`) sempre precede qualquer escrita.
- **Regex `"talâmic"` sem lookbehind negativo:** capturava `"hipotalâmica"` e `"subtalâmico"` acendendo o tálamo por engano. **Corrigido** com `(?<!hipo)(?<!hipo-)(?<!sub)(?<!sub-)talâmic`.
- **Substrings amplas no auto-vínculo 3D (`"mania"` casava com `"hipomania"`):** corrigido com âncoras/termos específicos (`recompensa|accumbens|\bvta\b|dopamin`).
- **Dividir `ACC` arbitrariamente junto de `vmPFC`/`OFC`:** impossível em 1 mm sem erro citoarquitetônico → mantido `acc` independente.
- **Suavização Laplaciana em núcleos pequenos (`STN`, `SN`):** encolhe/distorce geometrias pequenas → obrigatório `smooth_taubin(n_iter=50, pass_band=0.05)`.
- **Subagente `/browser` intermitente no host (`WEBVIEW_BROWSER_UNAVAILABLE`) e restarts de servidor:** quando acontecer, reportar bloqueio do browser ao usuário (nunca inventar evidência) e reiniciar `vite preview` se for testar localmente.

---

## 6. Prompt Curto para Abrir a Próxima Sessão

```text
Leia `.agent/PASSAGEM_DE_BASTAO.md`, `.agent/rules/neuro-rules.md` e `.agent/rules/atlas-invariants.md` antes de qualquer ação. Confirme entendimento em 3 linhas e aguarde minha próxima tarefa.
```
