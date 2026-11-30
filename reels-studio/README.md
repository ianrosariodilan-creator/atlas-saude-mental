# Atlas Neuroanatômico 3D — Estúdio Reels (9:16)

Pasta isolada para gerar vídeos verticais (`1080×1920`, `9:16`, apenas visuais e sem áudio) reutilizando diretamente as malhas MNI152 2009c, o motor Three.js (`AtlasViewer`, `PathwayRenderer`, `MriSlice3D`) e as fatias de RM T1 (`MriSplitView`) de `../web/`, **sem modificar nenhum arquivo do Atlas original**.

## Como usar

1. **Instalar dependências** (apenas dentro de `reels-studio/`):
   ```powershell
   npm.cmd install
   ```
2. **Pré-visualizar interativamente no navegador** (com barra de play/pause e scrubber):
   ```powershell
   npm.cmd run dev
   ```
3. **Renderizar o Reel completo do TAG em MP4 (`1080×1920`, 30 fps)**:
   ```powershell
   npm.cmd run render:tag
   ```
   O vídeo será salvo em `reels-studio/output/tag_reels_1080x1920.mp4`.
4. **Criar novos episódios** (ex.: TOC, TDM, TAB, TUS):
   Basta criar um novo JSON em `reels-studio/episodes/<nome>.json` apontando para o `submoduleId` de `web/public/data/problems_map.json` e rodar:
   ```powershell
   npm.cmd run render -- ./episodes/<nome>.json
   ```

---

## Texto Clínico Completo Utilizado no Episódio 1 — TAG

### A. Essência Clínica para Prova
- Expectativa apreensiva flutuante e incontrolável sobre múltiplos domínios cotidianos, mantida pela **intolerância à incerteza**, associada a sintomas somáticos (tensão muscular, fadiga, sono prejudicado, hiperatividade autonômica).
- **DSM-5-TR:** exige duração **≥ 6 meses** e **≥ 3 de 6 sintomas** em adultos (**≥ 1** em crianças).
- **CID-11 (6B00):** exige **"pelo menos vários meses"**, sem contagem numérica fixa de sintomas.

### B. Caminho Neurobiológico do TAG
1. **Falha de freio do CPFvm e CPFdl** (↓ controle inibitório GABAérgico top-down + hiperatividade na alça da preocupação CPFdl–Caudado–Tálamo).
2. **Hiperatividade da Amígdala (CeA) + Ínsula Anterior** (detecção exagerada de ameaça + amplificação interoceptiva de sinais viscerais).
3. **Perda do controle supressor do Hipocampo** sobre o eixo do estresse.
4. **Ativação do Hipotálamo (CRF + AVP)** → **Eixo HPA (Cortisol elevado via Hipófise/ACTH)** + **Hiperexcitação Simpática (Locus Coeruleus / ↑ NA)**.

### C. O que Identificar no Corte Axial (Neuroimagem)
- **Corte Axial Inferior (nível do mesencéfalo e lobo temporal medial):**
  - **Amígdala:** estrutura ovoide na porção anteromedial do lobo temporal, imediatamente anterior à cabeça do Hipocampo (`Z ≈ -20 mm`).
  - **Hipotálamo:** paredes laterais e assoalho do **3º ventrículo** (`Z ≈ -10 mm`).
- **Corte Axial Médio-Superior (nível da fissura lateral/de Sylvius e cornos frontais):**
  - **CPFvm:** face medial e inferior do polo frontal (`Z ≈ -18 mm`).
  - **Ínsula Anterior:** córtex profundo oculto no fundo do sulco lateral/de Sylvius, lateral ao estriado (`Z ≈ 0 mm`).
  - **CPFdl:** convexidade lateral do lobo frontal (`Z ≈ +29 mm`).

### D. Trilhas Farmacológicas no TAG (Estrutura → NT → Classe → Fármaco → Alvo → Tempo)

| Trilha | Estrutura afetada | Neurotransmissor | Classe | Princípio ativo | Receptor / Alvo molecular | Tempo de resposta / manutenção |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1ª Linha (Controle de Base)** | Circuito Amígdala ↔ CPFvm/CPFdl e Hipocampo | Déficit de Serotonina (**5-HT**) e desregulação/↑ de Noradrenalina (**NA**) | **ISRS / IRSN** | Escitalopram, Sertralina, Fluoxetina, Paroxetina, Venlafaxina, Duloxetina | Inibição de **SERT** (e **NET** nos IRSN) + dessensibilização gradual de autorreceptores **5-HT1A** pré-sinápticos → restaura freio do CPFvm sobre a CeA | Avaliação plena em **4–8 semanas** (até **12 sem.**). Manutenção **≥ 6–12 meses** após remissão + desmame lento. *(Atenção: piora ansiosa transitória nas sem. 1–2).* |
| **Alternativa 1ª / 2ª Linha (Modulador de Ca²⁺)** | Terminais pré-sinápticos límbicos, amígdala e córtex | Excesso de **Glutamato** e **NA** sinápticos | **Gabapentinoide (Ligante α2δ)** | Pregabalina | Ligação à subunidade **α2δ** dos canais de Ca²⁺ dependentes de voltagem → reduz influxo de Ca²⁺ e liberação excitatória | Início mais rápido (**1–2 semanas**); útil quando há dor somática/insônia associada. |
| **2ª Linha / Adjuvante não sedativo** | Rafe, hipocampo e circuito frontolímbico | Baixo tônus **5-HT** | **Azapirona** | Buspirona | **Agonista parcial 5-HT1A** (pré e pós-sináptico) | **2–4 semanas**; sem tolerância, sem sedação e sem potencial de abuso. |
| **Adjuvante de Curto Prazo (Ponte Aguda)** | Complexo Amígdala–Córtex Pré-Frontal | Déficit funcional de freio **GABAérgico** | **Benzodiazepínico (BZD)** | Clonazepam, Diazepam | Modulador alostérico positivo (**PAM**) do receptor **GABA-A** (↑ frequência de abertura do canal de Cl⁻) | Ação em **minutos a horas**. Restrito a **ponte curta (2–4 semanas)** pelo risco de tolerância, dependência, sedação e déficit executivo no **CPFdl**. |
