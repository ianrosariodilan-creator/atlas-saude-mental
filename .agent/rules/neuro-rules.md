---
trigger: always_on
---

# Regras Obrigatórias — Atlas Neuroanatômico 3D (CEP Saúde Mental)

## 1. Alinhamento e Coordenadas
- Todas as malhas devem compartilhar a grade estereotáxica **MNI152 2009c** (CerebrA 2009c + CIT168_MNI152NLin2009cAsym).
- É PROIBIDO misturar arquivos em espaço MNI152NLin6Asym (FSL6) ou fsaverage.
- Aplicar a matriz afim 4x4 (IJK -> RAS) do cabeçalho NIfTI sobre os vértices gerados.
- No Three.js (Y-up), manter o motor padrão e aplicar UMA ÚNICA rotação de `-Math.PI / 2` (-90°) no eixo X do `THREE.Group` raiz.

## 2. Geração e Suavização de Malhas (Python)
- Extrair superfícies via Marching Cubes / Flying Edges (PyVista), dividindo hemisfério esquerdo (X < 0) e direito (X > 0) na linha média.
- Em mapas probabilísticos 4D do CIT168, aplicar limiar p > 0.25 antes da extração.
- OBRIGATÓRIO usar suavização **Taubin** (`smooth_taubin(n_iter=50, pass_band=0.05)`). É PROIBIDO usar suavização Laplaciana agressiva (encolhe núcleos pequenos como STN e SN).
- Aplicar decimação preservadora de topologia (Quadric), gravar metadados (`id`, `name`, `atlas`, `hemisphere`) no campo `extras` de cada nó glTF e otimizar com `@gltf-transform/cli` na ordem exata: `dedup` -> `weld` -> `draco`.

## 3. Renderização do "Córtex em Vidro" (Three.js)
- Estruturas internas (núcleos e regiões alvo): `transparent: false`, `depthWrite: true`, `renderOrder = 0`, `MeshStandardMaterial` sob mapeamento de tons ACES.
- Casca cortical em vidro: `transparent: true`, `depthWrite: false`, `renderOrder = 1`, `side: THREE.FrontSide` usando **shader Fresnel** (bordas iluminadas, centro quase invisível).
- Planos de corte (`THREE.Plane`) devem ser aplicados exclusivamente ao material da casca cortical, nunca cortando os núcleos internos.

## 4. Hospedagem Gratuita no GitHub Pages
- Configurar `base: './'` (ou variável de ambiente do nome do repositório) em `web/vite.config.js`.
- TODOS os carregamentos de `.glb`, `.json` e o `setDecoderPath` do `DRACOLoader` devem usar `import.meta.env.BASE_URL` (nunca caminhos absolutos começando com `/`).
- Copiar os arquivos do decodificador Draco de `node_modules/three/examples/jsm/libs/draco/` para `web/public/draco/` (sem depender de CDN externo).
- Nunca commitar arquivos de `data/raw/`, `.nii.gz`, `.venv/` ou `node_modules/`.