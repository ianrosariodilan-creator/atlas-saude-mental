"""Generate and validate web/public/data/pharmacology.json for the Psychopharmacology Simulator.

Validates 100% alignment of every submoduleId, structureId, and pathwayName against
web/public/data/problems_map.json and web/public/data/centroids.json (0 orphans),
including per-submodule `neurotransmitterDysregulation` and per-intervention 4-step
clinical reasoning fields (`neurotransmittersModulated`, `targetReceptors`,
`clinicalFunctionInDisorder`, `remissionWindow`).
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[1]
PROBLEMS_PATH = REPO_ROOT / "web" / "public" / "data" / "problems_map.json"
CENTROIDS_PATH = REPO_ROOT / "web" / "public" / "data" / "centroids.json"
OUT_PATH = REPO_ROOT / "web" / "public" / "data" / "pharmacology.json"

VALID_STATUS_TYPES = {"first_line", "second_line", "adjunct", "emergency", "caution_avoid"}
VALID_ACTIVITIES = {"hyper", "hypo", "normal"}
VALID_SEVERITIES = {"warning", "danger"}
VALID_NT_CODES = {"5-HT", "DA", "GLU", "NA", "GABA"}
VALID_NT_DIRECTIONS = {"hyper", "hypo", "dysregulated"}

SUBMODULE_DYSREGULATION: dict[str, list[dict[str, str]]] = {
    "esquizofrenia": [
        {
            "nt": "Dopamina (DA)",
            "code": "DA",
            "direction": "dysregulated",
            "directionLabel": "↑ Mesolímbica/Estriado · ↓ Mesocortical",
            "circuitAndRole": "Hiperatividade pré-sináptica no estriado associativo e via mesolímbica coexistindo com hipoatividade mesocortical no córtex pré-frontal.",
            "clinicalManifestation": "Atribuição aberrante de saliência, delírios e alucinações (excesso subcortical) somados a embotamento afetivo, avolição e déficit cognitivo (déficit cortical).",
        },
        {
            "nt": "Glutamato",
            "code": "GLU",
            "direction": "hypo",
            "directionLabel": "↓ Função NMDA Cortical",
            "circuitAndRole": "Hipofunção de receptores NMDA em interneurônios inibitórios gera \"ruído\" oscilatório pré-frontal e desregula secundariamente a dopamina subcortical.",
            "clinicalManifestation": "Sintomas negativos e cognitivos precoces com amplificação secundária da hiperdopaminergia estriatal.",
        },
        {
            "nt": "Serotonina (5-HT)",
            "code": "5-HT",
            "direction": "dysregulated",
            "directionLabel": "Desregulação Cortical 5-HT2A",
            "circuitAndRole": "Modula indiretamente a liberação de dopamina e glutamato no córtex (alvo complementar dos antipsicóticos atípicos).",
            "clinicalManifestation": "Desequilíbrio córtico-límbico que potencializa sintomas positivos e prejuízo afetivo/cognitivo.",
        },
    ],
    "toc": [
        {
            "nt": "Serotonina (5-HT)",
            "code": "5-HT",
            "direction": "hypo",
            "directionLabel": "↓ Modulação na Alça CSTC",
            "circuitAndRole": "Falha da projeção da rafe em amortecer o \"detector de erro\" hiperativo no córtex orbitofrontal (COF) e cingulado anterior (CCA).",
            "clinicalManifestation": "Perpetuação de pensamentos intrusivos egodistônicos (obsessões) e urgência ansiosa por rituais compensatórios.",
        },
        {
            "nt": "Glutamato",
            "code": "GLU",
            "direction": "hyper",
            "directionLabel": "↑ Excitação COF → Estriado",
            "circuitAndRole": "Hiperatividade glutamatérgica nas projeções fronto-estriatais superativa a via direta da alça CSTC frente à via indireta.",
            "clinicalManifestation": "Travamento comportamental em ciclos compulsivos repetitivos de checagem, limpeza ou simetria.",
        },
    ],
    "tag": [
        {
            "nt": "Serotonina (5-HT)",
            "code": "5-HT",
            "direction": "hypo",
            "directionLabel": "↓ Freio Rafe → Límbico",
            "circuitAndRole": "Redução do tônus serotoninérgico na amígdala e no CPF prejudica o controle da expectativa apreensiva e amplifica a percepção visceral na ínsula.",
            "clinicalManifestation": "Preocupação excessiva, persistente e difícil de controlar acompanhada de hiperpercepção somática.",
        },
        {
            "nt": "Noradrenalina (NA)",
            "code": "NA",
            "direction": "hyper",
            "directionLabel": "↑ Alerta e Tônus Simpático",
            "circuitAndRole": "Hiperatividade do Locus Coeruleus (LC) projeta descarga noradrenérgica sustentada sobre tronco, sistema autonômico e córtex.",
            "clinicalManifestation": "Hipervigilância, tensão muscular, palpitações, sudorese e inquietação motora.",
        },
        {
            "nt": "GABA",
            "code": "GABA",
            "direction": "hypo",
            "directionLabel": "↓ Inibição GABA-A na Amígdala",
            "circuitAndRole": "Queda do principal freio inibitório local nos circuitos amigdalo-corticais mantém o alarme ansioso continuamente ativado.",
            "clinicalManifestation": "Incapacidade de desacelerar o estado de ameaça basal mesmo na ausência de perigo imediato.",
        },
    ],
    "tei_tod": [
        {
            "nt": "Serotonina (5-HT)",
            "code": "5-HT",
            "direction": "hypo",
            "directionLabel": "↓ Controle de Impulsos (SERT)",
            "circuitAndRole": "Níveis reduzidos de 5-HT e alterações no SERT enfraquecem o freio pré-frontal ventromedial/orbitofrontal sobre a amígdala e PAG.",
            "clinicalManifestation": "Impulsividade e agressividade reativa/explosiva desproporcional diante de contrariedades no TEI.",
        },
        {
            "nt": "Dopamina (DA)",
            "code": "DA",
            "direction": "hypo",
            "directionLabel": "↓ Controle Executivo (TOD/TDAH)",
            "circuitAndRole": "Hipofunção pré-frontal (especialmente no TOD com TDAH comórbido) e alteração da MAOA comprometem atenção, controle inibitório e processamento de recompensa.",
            "clinicalManifestation": "Baixa tolerância à frustração, desatenção executiva e condutas opositivo-desafiadoras persistentes.",
        },
        {
            "nt": "Noradrenalina (NA)",
            "code": "NA",
            "direction": "dysregulated",
            "directionLabel": "⇅ Desregulação Executiva/Autonômica",
            "circuitAndRole": "Falha na modulação catecolaminérgica pré-frontal e autonômica (MAOA / Locus Coeruleus) reduz a contenção diante de frustrações.",
            "clinicalManifestation": "Irritabilidade reativa rápida e dificuldade de frear respostas verbais ou motoras impulsivas.",
        },
    ],
    "tdm": [
        {
            "nt": "Serotonina (5-HT)",
            "code": "5-HT",
            "direction": "hypo",
            "directionLabel": "↓ Tônus Corticolímbico",
            "circuitAndRole": "Déficit funcional (agravado pelo desvio do triptofano para quinureninas na inflamação) enfraquece a regulação corticolímbica e as vias inibitórias da dor.",
            "clinicalManifestation": "Humor deprimido, ruminação negativa e falha na inibição descendente da dor (somatização álgica).",
        },
        {
            "nt": "Noradrenalina (NA)",
            "code": "NA",
            "direction": "hypo",
            "directionLabel": "↓ Energia e Filtro da Dor",
            "circuitAndRole": "Redução do tônus do Locus Coeruleus reduz a ativação executiva no DLPFC e o filtro descendente da dor.",
            "clinicalManifestation": "Fadiga, perda de iniciativa, déficit de concentração e queixas álgicas difusas.",
        },
        {
            "nt": "Dopamina (DA)",
            "code": "DA",
            "direction": "hypo",
            "directionLabel": "↓ Via Mesolímbica e Nigroestriatal",
            "circuitAndRole": "Hipofunção das projeções VTA → núcleo accumbens e estriado dorsal reduz o sinal de recompensa e iniciativa motora.",
            "clinicalManifestation": "Anedonia marcada, apatia motivacional e lentificação/retardo psicomotor.",
        },
        {
            "nt": "Glutamato",
            "code": "GLU",
            "direction": "dysregulated",
            "directionLabel": "⇅ Disfunção NMDA / ↓ BDNF",
            "circuitAndRole": "Desregulação sináptica e neurotoxicidade por ácido quinolínico em receptores NMDA reduzem expressão de BDNF e plasticidade dendrítica no CPF e hipocampo.",
            "clinicalManifestation": "Prejuízo cognitivo, atrofia de espinhas dendríticas e depressão resistente ao tratamento (alvo da esketamina).",
        },
    ],
    "borderline": [
        {
            "nt": "Serotonina (5-HT)",
            "code": "5-HT",
            "direction": "hypo",
            "directionLabel": "↓ Controle Afetivo/Impulsivo",
            "circuitAndRole": "Hipofunção frontolímbica (associada a variantes de MAOA e 5-HT) reduz o freio do CPFvm/CCA sobre a amígdala hiper-reativa.",
            "clinicalManifestation": "Labilidade afetiva intensa, impulsividade interpessoal e baixa tolerância ao medo de abandono.",
        },
        {
            "nt": "Dopamina (DA)",
            "code": "DA",
            "direction": "dysregulated",
            "directionLabel": "⇅ Instabilidade Mesolímbica",
            "circuitAndRole": "Oscilação dopaminérgica frontolímbica desestabiliza a avaliação de valor e recompensa frente a estressores emocionais.",
            "clinicalManifestation": "Impulsividade, busca imediata de alívio/recompensa e sintomas cognitivo-perceptivos transitórios sob estresse.",
        },
        {
            "nt": "Glutamato",
            "code": "GLU",
            "direction": "hyper",
            "directionLabel": "↑ Excitabilidade Límbica",
            "circuitAndRole": "Excesso relativo de sinalização excitatória frente ao GABA amplifica a hiper-reatividade da amígdala e ínsula.",
            "clinicalManifestation": "Respostas emocionais explosivas ou de dor psíquica aguda após gatilhos relacionais.",
        },
        {
            "nt": "GABA",
            "code": "GABA",
            "direction": "hypo",
            "directionLabel": "↓ Freio Inibitório Frontolímbico",
            "circuitAndRole": "Redução do tônus GABAérgico dificulta a desaceleração emocional top-down após a ativação límbica.",
            "clinicalManifestation": "Retorno lento à linha de base emocional após crises afetivas.",
        },
    ],
    "tab": [
        {
            "nt": "Dopamina (DA)",
            "code": "DA",
            "direction": "dysregulated",
            "directionLabel": "⇅ Oscilação Fásica de Energia",
            "circuitAndRole": "Hiperatividade fásica na via mesolímbica (VTA → NAc) durante mania/hipomania contrastando com hipofunção nos episódios depressivos bipolares.",
            "clinicalManifestation": "Euforia, grandiosidade, redução da necessidade de sono e aceleração na mania vs. anedonia e lentificação no polo depressivo.",
        },
        {
            "nt": "Glutamato",
            "code": "GLU",
            "direction": "hyper",
            "directionLabel": "↑ Excitabilidade & Estresse Celular",
            "circuitAndRole": "Excitotoxicidade relativa e hiperatividade glutamatérgica frontolímbica contribuem para instabilidade sináptica e progressão episódica.",
            "clinicalManifestation": "Ciclagem de humor, irritabilidade mista e vulnerabilidade neuroestrutural ao longo das recorrências.",
        },
        {
            "nt": "GABA",
            "code": "GABA",
            "direction": "hypo",
            "directionLabel": "↓ Contenção Córtico-Límbica",
            "circuitAndRole": "Redução do tônus inibitório frontolímbico enfraquece a modulação sobre oscilações afetivas e impulsividade.",
            "clinicalManifestation": "Desinibição comportamental, fala pressionada e instabilidade emocional.",
        },
    ],
    "recompensa_craving": [
        {
            "nt": "Dopamina (DA)",
            "code": "DA",
            "direction": "dysregulated",
            "directionLabel": "↑ Pico na Intoxicação · ↓ Basal",
            "circuitAndRole": "Picos suprafisiológicos fásicos na via mesolímbica (VTA → NAc) seguidos de downregulation de receptores D2 e hipodopaminergia tônica.",
            "clinicalManifestation": "Euforia inicial (reforço positivo) seguida de anedonia e perda de prazer em recompensas naturais.",
        },
        {
            "nt": "Noradrenalina (NA)",
            "code": "NA",
            "direction": "hyper",
            "directionLabel": "↑ Antirrecompensa na Abstinência",
            "circuitAndRole": "Hiperativação do Locus Coeruleus e da amígdala estendida (CRF/dinorfina) durante a retirada da substância.",
            "clinicalManifestation": "Disforia intensa, tremores, taquicardia, sudorese e fissura por alívio (reforço negativo).",
        },
        {
            "nt": "GABA",
            "code": "GABA",
            "direction": "hypo",
            "directionLabel": "↓ Freio na Retirada Crônica",
            "circuitAndRole": "Neuroadaptação compensatória reduz receptores GABA-A funcionais após exposição repetida a álcool, benzodiazepínicos ou opioides indiretos.",
            "clinicalManifestation": "Hiperexcitabilidade neural, ansiedade grave, convulsões e risco de Delirium Tremens.",
        },
        {
            "nt": "Glutamato",
            "code": "GLU",
            "direction": "hyper",
            "directionLabel": "↑ Gatilhos e Migração p/ Hábito",
            "circuitAndRole": "Projeções glutamatérgicas de hipocampo/OFC/amígdala para NAc e estriado dorsal disparam frente a pistas contextuais.",
            "clinicalManifestation": "Craving automático induzido por gatilhos e comportamento compulsivo de busca mesmo diante de prejuízos.",
        },
    ],
    "catatonia": [
        {
            "nt": "GABA",
            "code": "GABA",
            "direction": "hypo",
            "directionLabel": "↓ Déficit GABA-A Frontomotor",
            "circuitAndRole": "Redução severa da inibição GABA-A no córtex orbitofrontal e área motora suplementar (SMA) trava a alça estriato-pálido-talâmica.",
            "clinicalManifestation": "Estupor, mutismo, flexibilidade cérea, negativismo e ecolalia rapidamente responsivos ao lorazepam.",
        },
        {
            "nt": "Dopamina (DA)",
            "code": "DA",
            "direction": "hypo",
            "directionLabel": "↓ Saída Motora Nigroestriatal",
            "circuitAndRole": "Queda do tônus dopaminérgico motor torna o circuito extremamente vulnerável a bloqueadores D2 típicos.",
            "clinicalManifestation": "Acinesia, rigidez postural e risco elevado de conversão para catatonia maligna/SNM com antipsicóticos típicos.",
        },
        {
            "nt": "Glutamato",
            "code": "GLU",
            "direction": "hyper",
            "directionLabel": "↑ Excesso NMDA Relativo",
            "circuitAndRole": "Desequilíbrio excitatório frente ao déficit GABAérgico perpetua a inibição excessiva da saída talâmica motora.",
            "clinicalManifestation": "Manutenção da rigidez motora e refratariedade parcial em quadros graves (onde antagonistas NMDA podem atuar como resgate).",
        },
    ],
    "tc": [
        {
            "nt": "Serotonina (5-HT)",
            "code": "5-HT",
            "direction": "hypo",
            "directionLabel": "↓ Modulação na Agressividade Grave",
            "circuitAndRole": "Menor modulação serotoninérgica pré-frontal reduz o freio comportamental nos casos graves refratários.",
            "clinicalManifestation": "Quebras graves de regras e agressões explosivas em contexto de alta gravidade clínica.",
        },
        {
            "nt": "Dopamina (DA)",
            "code": "DA",
            "direction": "dysregulated",
            "directionLabel": "⇅ Viés de Recompensa vs. Punição",
            "circuitAndRole": "Alteração na sinalização de erro de predição entre estriado ventral (accumbens) e córtex orbitofrontal.",
            "clinicalManifestation": "Insensibilidade à punição e busca instrumental de ganho/domínio com baixa empatia afetiva.",
        },
        {
            "nt": "Noradrenalina (NA)",
            "code": "NA",
            "direction": "hypo",
            "directionLabel": "↓ Hipoativação Autonômica (CU)",
            "circuitAndRole": "Hipoatividade basal da amígdala, ínsula anterior e resposta autonômica simpática nos traços frios-insensíveis (LPE/CU).",
            "clinicalManifestation": "Baixa resposta de medo/sobressalto diante de ameaças e insensibilidade ao sofrimento alheio.",
        },
    ],
    "outros_tp": [
        {
            "nt": "Serotonina (5-HT)",
            "code": "5-HT",
            "direction": "hypo",
            "directionLabel": "↓ Controle Frontolímbico Compartilhado",
            "circuitAndRole": "Redução da modulação serotoninérgica córtico-amigdaliana associada a impulsividade no Cluster B (incl. TP Antissocial) e hipervigilância ansiosa no Cluster C.",
            "clinicalManifestation": "Agressividade impulsiva no Antissocial ou rigidez/evitação ansiosa nas comorbidades do Cluster C (Fobia Social/TDM).",
        },
        {
            "nt": "Dopamina (DA)",
            "code": "DA",
            "direction": "dysregulated",
            "directionLabel": "⇅ Saliência e Recompensa Imediata",
            "circuitAndRole": "Desconto temporal acentuado no estriado ventral (Cluster B / Antissocial) ou alteração associativa no espectro esquizotípico (Cluster A).",
            "clinicalManifestation": "Busca imediata de estímulos sem medir consequências no Antissocial, ou ideação de referência/excentricidade no Esquizotípico.",
        },
        {
            "nt": "Noradrenalina (NA)",
            "code": "NA",
            "direction": "dysregulated",
            "directionLabel": "↓ Basal (Antissocial) vs. ↑ Alerta (Cluster C)",
            "circuitAndRole": "O mesmo sistema noradrenérgico opera em direções opostas: hipoarousal autonômico no TP Antissocial e hiper-reatividade ao estresse no Cluster C.",
            "clinicalManifestation": "Frieza fisiológica e busca de risco (Antissocial) versus medo de rejeição, apreensão social e insônia (~50% no Grupo C).",
        },
    ],
}


SUBMODULE_INTERVENTIONS: dict[str, list[dict[str, Any]]] = {
    "tag": [
        {
            "id": "isrs_irsn_tag",
            "name": "ISRS (Fluoxetina, Escitalopram) / IRSN (Venlafaxina, Duloxetina)",
            "classLabel": "1ª Linha · ISRS / IRSN",
            "statusType": "first_line",
            "primaryTargets": ["raphe", "lc", "amygdala", "vmpfc", "dlpfc"],
            "pathwayEffects": [
                {
                    "pathwayName": "Projeção Serotoninérgica",
                    "newActivity": "normal",
                    "effectLabel": "↑ Tônus 5-HT sustentado (inibição de SERT / dessensibilização 5-HT1A)",
                },
                {
                    "pathwayName": "Freio Frontolímbico (↓)",
                    "newActivity": "normal",
                    "effectLabel": "Restaura controle top-down do vmPFC sobre a amígdala",
                },
                {
                    "pathwayName": "Projeção Noradrenérgica",
                    "newActivity": "normal",
                    "effectLabel": "Atenua hiperexcitação autonômica do Locus Coeruleus",
                },
            ],
            "adverseAlerts": [
                {
                    "structureId": "amygdala",
                    "severity": "warning",
                    "title": "Ativação ansiosa transitória inicial",
                    "detail": "Piora paradoxal de ansiedade/insônia nas primeiras 1–2 semanas — iniciar em dose baixa (ex.: metade da dose habitual) e titular devagar.",
                }
            ],
            "neurotransmittersModulated": "Serotonina (5-HT) e Noradrenalina (NA)",
            "targetReceptors": "Transportador SERT (ISRS) ou SERT + NET (IRSN)",
            "clinicalFunctionInDisorder": "O ISRS restaura o freio inibitório pré-frontal sobre a amígdala hiper-reativa, reduzindo a expectativa apreensiva crônica, a hipervigilância e a preocupação incontrolável no médio e longo prazo. O IRSN controla de forma sustentada a ansiedade psíquica (via 5-HT) e estabiliza a hiperexcitação autonômica e tensão muscular (via NA), sem o risco de dependência dos benzodiazepínicos.",
            "remissionWindow": "4 a 6 semanas para resposta consolidada (neuroadaptação sináptica e dessensibilização 5-HT1A); otimização até 8–12 semanas.",
            "mechanism": "Inibição seletiva da recaptação de serotonina (ISRS: ex. fluoxetina, escitalopram) ou dupla recaptação 5-HT/NA (IRSN: ex. venlafaxina, duloxetina), promovendo dessensibilização progressiva de autorreceptores 5-HT1A somatodendríticos, neuroplasticidade pré-frontal e restauração do freio inibitório sobre o núcleo central da amígdala.",
            "dosingAndLatency": "Avaliação plena da resposta em 4–8 semanas (otimização de dose até 12 semanas). Manutenção mínima de 6–12 meses após remissão completa, seguida de desmame lento ao longo de 3–6+ meses para prevenir síndrome de descontinuação e recaída.",
            "monitoringAndInteractions": "Avaliar ativação ansiosa inicial, sangramento com AINEs/anticoagulantes, hiponatremia (SIADH em idosos) e prolongamento de QTc em doses elevadas (escitalopram); nos IRSNs (venlafaxina), monitorar pressão arterial. Contraindicada associação com IMAOs (risco de síndrome serotoninérgica).",
            "susRenameNote": "SUS / RENAME 2024: Fluoxetina disponível no Componente Básico da Assistência Farmacêutica (CBAF — UBS); escitalopram, venlafaxina e duloxetina dependem de pactuação em listas municipais/estaduais (REMUME/RESME) ou aquisição própria.",
        },
        {
            "id": "bzd_tag",
            "name": "Benzodiazepínicos (Clonazepam / Diazepam)",
            "classLabel": "Adjuvante Curto Prazo · Ponte Aguda",
            "statusType": "adjunct",
            "primaryTargets": ["amygdala", "vmpfc"],
            "pathwayEffects": [
                {
                    "pathwayName": "Freio Frontolímbico (↓)",
                    "newActivity": "hyper",
                    "effectLabel": "Potencialização GABA-A aguda (alívio rápido, efeito apenas sintomático)",
                }
            ],
            "adverseAlerts": [
                {
                    "structureId": "dlpfc",
                    "severity": "danger",
                    "title": "Evitar monoterapia ou uso crônico (>2–4 semanas)",
                    "detail": "Alto risco de tolerância, dependência física, sedação, déficit cognitivo/atenção executiva, quedas em idosos, interação grave com álcool e risco em tendência suicida ou TUS.",
                }
            ],
            "neurotransmittersModulated": "Ácido gama-aminobutírico (GABA)",
            "targetReceptors": "Sítio alostérico benzodiazepínico do receptor GABA-A",
            "clinicalFunctionInDisorder": "Funcionar apenas como \"ponte\" de alívio imediato (curto prazo) para crises agudas de ansiedade e sintomas físicos autonômicos enquanto o ISRS/IRSN ainda não atingiu efeito pleno.",
            "remissionWindow": "Benzodiazepínico: minutos a horas (ação direta em canal iônico GABA-A). Não promove remissão sustentada isolado; usar por no máximo 2 a 4 semanas até o ISRS/IRSN assumir (4 a 6 semanas).",
            "mechanism": "Modulação alostérica positiva dos receptores GABA-A ionotrópicos (aumento da frequência de abertura dos canais de Cl⁻), gerando hiperpolarização neuronal imediata em circuitos amigdalocortical e autonômico.",
            "dosingAndLatency": "Início de ação em minutos a horas. Utilizar exclusivamente como ponte curta (2–4 semanas) na fase aguda inicial enquanto se aguarda a latência do ISRS/IRSN, com plano prévio de redução gradual.",
            "monitoringAndInteractions": "Risco fatal de depressão respiratória quando combinado a álcool, opioides ou outros depressores do SNC. Evitar em idosos (critérios de Beers) e em pacientes com histórico de Transtorno por Uso de Substâncias. Nota NICE: desaconselha antipsicóticos (ex.: quetiapina) de rotina no TAG na Atenção Primária.",
            "susRenameNote": "SUS / RENAME 2024: Diazepam e clonazepam padronizados no CBAF (dispensação mediante Notificação de Receita B azul).",
        },
    ],
    "toc": [
        {
            "id": "isrs_toc",
            "name": "ISRS em Doses Elevadas (Fluoxetina, Sertralina 60–80 mg eq.)",
            "classLabel": "1ª Linha · Dose Alta + EPR",
            "statusType": "first_line",
            "primaryTargets": ["raphe", "ofc", "vmpfc", "acc", "caudate"],
            "pathwayEffects": [
                {
                    "pathwayName": "Modulação Serotoninérgica",
                    "newActivity": "normal",
                    "effectLabel": "Dessensibilização 5-HT orbitofrontal-estriatal em doses elevadas",
                },
                {
                    "pathwayName": "CSTC — Via Direta (Hiperativa)",
                    "newActivity": "normal",
                    "effectLabel": "Atenua hipermetabolismo COF → Caudado → Tálamo",
                },
            ],
            "adverseAlerts": [
                {
                    "structureId": "ofc",
                    "severity": "warning",
                    "title": "Latência longa — não abandonar antes de 12 semanas",
                    "detail": "A resposta antiobsessiva demanda 2–3× a dose antidepressiva habitual e pelo menos 12 semanas totais de ensaio adequado antes de declarar falha.",
                }
            ],
            "neurotransmittersModulated": "Serotonina (5-HT)",
            "targetReceptors": "Transportador de serotonina (SERT)",
            "clinicalFunctionInDisorder": "Frear a hiperatividade da alça córtico-estriado-tálamo-cortical (CSTC) e o \"alarme de erro\" do COF/CCA, reduzindo a frequência das obsessões e a urgência dos rituais compulsivos (exige dose alta e maior tempo de neuroadaptação).",
            "remissionWindow": "8 a 12 semanas (exige dose alta e remodelamento lento da alça CSTC).",
            "mechanism": "Inibição potente e sustentada da recaptação de serotonina na projeção da rafe para o córtex orbitofrontal, cingulado anterior e estriado dorsal, normalizando progressivamente a hiperatividade glutamatérgica da via direta da alça CSTC.",
            "dosingAndLatency": "Os ISRS (ex.: fluoxetina, sertralina) têm eficácia equivalente no TOC, porém exigem doses 2–3× maiores que no TDM: titular por 4–6 semanas até dose máxima tolerada e sustentar por mais 6–8 semanas (ensaio mínimo de 12 semanas).",
            "monitoringAndInteractions": "Monitorar tolerabilidade GI/sexual, ativação e risco de síndrome serotoninérgica ou alargamento de QTc em doses altas (especialmente se associado a citalopram/escitalopram). Combinar obrigatoriamente com Terapia de Exposição e Prevenção de Respostas (EPR) quando disponível.",
            "susRenameNote": "SUS / RENAME 2024: Fluoxetina disponível no CBAF (UBS), permitindo escalonamento gradual até 60–80 mg/dia associado à EPR na RAPS.",
        },
        {
            "id": "clomipramina_toc",
            "name": "Clomipramina (Tricíclico)",
            "classLabel": "2ª Linha · Tricíclico Serotoninérgico",
            "statusType": "second_line",
            "primaryTargets": ["raphe", "ofc", "vmpfc", "caudate"],
            "pathwayEffects": [
                {
                    "pathwayName": "CSTC — Via Direta (Hiperativa)",
                    "newActivity": "normal",
                    "effectLabel": "Reduz disparo obsessivo via potente inibição SERT (+ desmetilclomipramina)",
                },
                {
                    "pathwayName": "Modulação Serotoninérgica",
                    "newActivity": "normal",
                    "effectLabel": "Eleva disponibilidade sináptica de 5-HT no circuito CSTC",
                },
            ],
            "adverseAlerts": [
                {
                    "structureId": "thalamus",
                    "severity": "warning",
                    "title": "Pior tolerabilidade e toxicidade vs. ISRS",
                    "detail": "Efeitos anticolinérgicos intensos, sedação, redução do limiar convulsivo e cardiotoxicidade em superdosagem — reservar para 2ª linha ou associação cautelosa em dose baixa.",
                }
            ],
            "neurotransmittersModulated": "Serotonina (5-HT) e Noradrenalina (NA, via metabólito)",
            "targetReceptors": "Transportador SERT (bloqueio potente) e NET",
            "clinicalFunctionInDisorder": "Alternativa tricíclica com bloqueio muito potente do SERT (2ª linha pelo perfil anticolinérgico/cardiovascular) para desativar a hiperatividade da alça CSTC quando há falha ou resposta parcial aos ISRS.",
            "remissionWindow": "10 a 12 semanas (remodelamento gradual da alça CSTC após atingir dose-alvo de 150–250 mg/dia).",
            "mechanism": "Antidepressivo tricíclico com mais potente inibição da recaptação de serotonina entre os ADTs, associada a bloqueio muscarínico M1, histaminérgico H1, alfa-1 adrenérgico e canais de sódio rápidos.",
            "dosingAndLatency": "Titulação gradual (25 mg até 150–250 mg/dia; nunca ultrapassar 250 mg/dia pelo risco de convulsão), mantendo ensaio por 10–12 semanas. Meta-análises em rede mostram eficácia equivalente — e não superior — aos ISRS.",
            "monitoringAndInteractions": "ECG basal e de seguimento (risco de bloqueio de condução e arritmias); evitar associação em dose plena com ISRS inibidores de CYP2D6 (fluoxetina ou paroxetina) sem dosagem sérica/ECG pelo risco tóxico.",
            "susRenameNote": "SUS / RENAME 2024: Clomipramina padronizada no Componente Básico da Assistência Farmacêutica (CBAF — UBS).",
        },
        {
            "id": "potenc_atipico_toc",
            "name": "Potencialização: Risperidona (1–3 mg) / Aripiprazol (5–10 mg)",
            "classLabel": "2ª Linha · Potencialização de ISRS",
            "statusType": "second_line",
            "primaryTargets": ["caudate", "putamen", "gpi"],
            "pathwayEffects": [
                {
                    "pathwayName": "CSTC — Via Direta (Hiperativa)",
                    "newActivity": "normal",
                    "effectLabel": "Bloqueio D2 estriatal atenua amplificação dopaminérgica da via direta",
                }
            ],
            "adverseAlerts": [
                {
                    "structureId": "caudate",
                    "severity": "warning",
                    "title": "Reavaliar após ≥8 semanas (evitar quetiapina/olanzapina)",
                    "detail": "Cerca de 33% dos refratários respondem. Quetiapina e olanzapina não demonstraram benefício consistente para potencialização no TOC.",
                }
            ],
            "neurotransmittersModulated": "Dopamina (DA) e Serotonina (5-HT)",
            "targetReceptors": "Receptor D2 e receptor 5-HT2A (em baixa dose)",
            "clinicalFunctionInDisorder": "Potencializar o ISRS em dose máxima no TOC refratário, atenuando a facilitação dopaminérgica estriatal que amplifica a via direta da alça CSTC e reduzindo a rigidez dos rituais.",
            "remissionWindow": "Reavaliação objetiva em ≥8 semanas após adição ao ISRS (suspender se não houver resposta clínica).",
            "mechanism": "Adição de antagonista 5-HT2A/D2 (risperidona) ou agonista parcial D2/5-HT1A (aripiprazol) em baixa dose a um ISRS em dose máxima, modulando o tônus dopaminérgico estriatal que facilita a via direta CSTC.",
            "dosingAndLatency": "Adicionar após falha parcial/ausente a ≥12 semanas de ISRS em dose antiobsessiva: risperidona 1–3 mg/dia ou aripiprazol 5–10 mg/dia. Reavaliar objetivamente (Y-BOCS) em ≥8 semanas e suspender se ineficaz.",
            "monitoringAndInteractions": "Monitorar SEP/acatisia, prolactina (risperidona) e perfil metabólico. Atenção à interação CYP2D6: fluoxetina e paroxetina elevam níveis séricos de risperidona e aripiprazol.",
            "susRenameNote": "SUS / RENAME 2024: Risperidona disponível via Componente Especializado da Assistência Farmacêutica (CEAF — protocolo de esquizofrenia/autismo; uso no TOC pode requerer fluxo específico/aquisição).",
        },
        {
            "id": "glutamato_toc",
            "name": "Moduladores Glutamatérgicos (Memantina / Lamotrigina)",
            "classLabel": "Adjuvante · Refratariedade",
            "statusType": "adjunct",
            "primaryTargets": ["ofc", "vmpfc", "caudate", "stn"],
            "pathwayEffects": [
                {
                    "pathwayName": "CSTC — Via Direta (Hiperativa)",
                    "newActivity": "normal",
                    "effectLabel": "Reduz hiperatividade glutamatérgica córtico-estriatal e via hiperdireta",
                }
            ],
            "adverseAlerts": [
                {
                    "structureId": "stn",
                    "severity": "warning",
                    "title": "Evidência adjuvante na refratariedade",
                    "detail": "Dados promissores como adjuvantes ao ISRS; resultados ainda preliminares para moduladores experimentais. Considerar neuromodulação (TMS profunda / DBS em casos graves resistentes).",
                }
            ],
            "neurotransmittersModulated": "Glutamato (GLU)",
            "targetReceptors": "Receptor NMDA (memantina) e canais de Na⁺ pré-sinápticos (lamotrigina)",
            "clinicalFunctionInDisorder": "Reduzir o excesso de disparo excitatório glutamatérgico entre o córtex orbitofrontal, o estriado e o núcleo subtalâmico como adjuvante em pacientes com TOC refratário.",
            "remissionWindow": "8 a 12 semanas de associação adjuvante ao ISRS após titulação lenta.",
            "mechanism": "Antagonismo não competitivo de receptores NMDA (memantina) ou bloqueio de canais de Na⁺ reduzindo liberação pré-sináptica de glutamato (lamotrigina) nas projeções excitatórias do córtex orbitofrontal para o estriado e núcleo subtalâmico.",
            "dosingAndLatency": "Uso adjuvante ao ISRS em casos refratários após falha a ISRS + EPR + potencialização antipsicótica: memantina 10–20 mg/dia ou lamotrigina com titulação lenta (iniciar 25 mg/dia). Avaliação clínica em 8–12 semanas.",
            "monitoringAndInteractions": "Com lamotrigina, seguir rigorosamente escalonamento lento (25 mg → 50 mg → alvo) pelo risco de farmacodermias graves (Stevens-Johnson/NET). Ajustar memantina na insuficiência renal.",
            "susRenameNote": None,
        },
    ],
    "tdm": [
        {
            "id": "irsn_tdm",
            "name": "ISRS (Fluoxetina, Sertralina) / IRSN (Venlafaxina, Duloxetina)",
            "classLabel": "1ª Linha · Monoaminérgico",
            "statusType": "first_line",
            "primaryTargets": ["raphe", "lc", "dlpfc", "vmpfc", "hippocampus", "insula"],
            "pathwayEffects": [
                {
                    "pathwayName": "Via Serotoninérgica (↓)",
                    "newActivity": "normal",
                    "effectLabel": "Restaura transmissão 5-HT e plasticidade hipocampal/límbica",
                },
                {
                    "pathwayName": "Via Noradrenérgica (↓)",
                    "newActivity": "normal",
                    "effectLabel": "IRSN reforça controle atencional pré-frontal e vias álgicas descendentes",
                },
                {
                    "pathwayName": "Via Mesolímbica (↓ Anedonia)",
                    "newActivity": "normal",
                    "effectLabel": "Melhora indireta de motivação e energia (adjuvância DA em SNRI/bupropiona)",
                },
            ],
            "adverseAlerts": [
                {
                    "structureId": "vmpfc",
                    "severity": "warning",
                    "title": "Rastreio obrigatório de bipolaridade e biomarcador inflamatório",
                    "detail": "Descartar TAB / episódios mistos antes de prescrever monoterapia antidepressiva. Citocinas inflamatórias elevadas (IL-6 / TNF-α) predizem menor resposta a ISRS.",
                }
            ],
            "neurotransmittersModulated": "Serotonina (5-HT) e Noradrenalina (NA)",
            "targetReceptors": "Transportador SERT (ISRS) e SERT + NET (IRSN)",
            "clinicalFunctionInDisorder": "O ISRS reverte o humor deprimido, a ruminação negativa e a disfunção frontolímbica, estimulando neuroplasticidade (↑ BDNF) para recuperar o equilíbrio emocional. O IRSN trata simultaneamente o humor deprimido, a falta de energia/iniciativa (via NA) e as queixas físicas/álgicas da somatização (restaurando as vias inibitórias descendentes da dor).",
            "remissionWindow": "Início em 2 a 4 semanas; remissão em 6 a 8 semanas (cascatas CREB/BDNF e neurogênese hipocampal).",
            "mechanism": "Bloqueio da recaptação de 5-HT (ISRS: ex. fluoxetina, sertralina) ou dupla recaptação 5-HT/NA (IRSN: ex. venlafaxina, duloxetina), desencadeando cascatas intracelulares via AMPc–CREB, expressão de BDNF e neurogênese no hipocampo e córtex pré-frontal.",
            "dosingAndLatency": "Resposta inicial a partir de 2–4 semanas e avaliação plena em 6–8 semanas (adaptações sinápticas a jusante e ↑BDNF explicam a latência). IRSNs restauram vias descendentes inibitórias da dor (5-HT/NA), sendo vantajosos no TDM com dor crônica ou somatização álgica.",
            "monitoringAndInteractions": "Monitorar risco suicida nas primeiras semanas em jovens (<25 anos), pressão arterial (venlafaxina >150 mg/dia) e hepatotoxicidade/náusea (duloxetina). Nunca associar a IMAOs.",
            "susRenameNote": "SUS / RENAME 2024: Fluoxetina (ISRS) disponível no CBAF (UBS); nortriptilina e amitriptilina também constam no CBAF para TDM ou dor neuropática.",
        },
        {
            "id": "escetamina_tdm",
            "name": "Escetamina Intranasal / Atípicos (Mirtazapina)",
            "classLabel": "Emergência / TRD · Ação Rápida",
            "statusType": "emergency",
            "primaryTargets": ["dlpfc", "vmpfc", "hippocampus", "acc"],
            "pathwayEffects": [
                {
                    "pathwayName": "Via Serotoninérgica (↓)",
                    "newActivity": "normal",
                    "effectLabel": "Sinaptogênese rápida mTORC1/BDNF resgata redes corticolímbicas",
                },
                {
                    "pathwayName": "Via Mesolímbica (↓ Anedonia)",
                    "newActivity": "normal",
                    "effectLabel": "Melhora rápida de anedonia e ideação suicida nas primeiras 24h",
                },
                {
                    "pathwayName": "Eixo HHA (↑ Cortisol / ↓ BDNF)",
                    "newActivity": "normal",
                    "effectLabel": "Reverte atrofia dendrítica e déficit de BDNF induzidos por estresse",
                },
            ],
            "adverseAlerts": [
                {
                    "structureId": "insula",
                    "severity": "warning",
                    "title": "Administração estritamente supervisionada",
                    "detail": "Risco de dissociação transitória, picos hipertensivos, náusea, efeitos psicotomiméticos agudos e potencial de abuso — observar por ≥2 horas pós-dose.",
                }
            ],
            "neurotransmittersModulated": "Glutamato (GLU), Serotonina (5-HT) e Noradrenalina (NA)",
            "targetReceptors": "Receptor NMDA (esketamina), α2 e 5-HT2/5-HT1A (atípicos)",
            "clinicalFunctionInDisorder": "Acelerar a dessensibilização autorreceptora (5-HT1A) nos atípicos e, na forma resistente (TRD) ou com risco suicida agudo, usar a esketamina (antagonista NMDA) para desbloquear a transmissão glutamatérgica e reativar rapidamente a sinaptogênese e o BDNF.",
            "remissionWindow": "Esketamina: melhora clínica em 4 a 24 horas (indução de 4 semanas); antidepressivos atípicos orais: início em 1–2 semanas e remissão em 4 a 6 semanas.",
            "mechanism": "Antagonismo do receptor NMDA em interneurônios GABAérgicos pela esketamina → desinibição e pulso de glutamato → ativação de receptores AMPA → cascata mTORC1 e liberação rápida de BDNF → sinaptogênese em espinhas dendríticas no CPF e hipocampo.",
            "dosingAndLatency": "Indicada na Depressão Resistente ao Tratamento (TRD) e no TDM com ideação e intenção suicida aguda (sempre associada a antidepressivo oral). Indução: 56–84 mg intranasal 2×/semana por 4 semanas. Melhora detectável já em 4 horas e significativa na escala MADRS em 24 horas.",
            "monitoringAndInteractions": "Aferir PA antes e 40 min após aplicação; contraindicada em aneurismas vasculares, hemorragia intracerebral prévia ou hipertensão não controlada. Nota clínica: a ECT mantém-se padrão-ouro em risco suicida iminente, depressão psicótica, catatonia, inanição e gestação grave (resposta 60–80%).",
            "susRenameNote": None,
        },
    ],
    "tab": [
        {
            "id": "litio_tab",
            "name": "Lítio (Estabilizador Multialvo)",
            "classLabel": "1ª Linha · Mania, Depressão & Manutenção",
            "statusType": "first_line",
            "primaryTargets": ["vmpfc", "ofc", "acc", "hippocampus", "amygdala", "hypothalamus"],
            "pathwayEffects": [
                {
                    "pathwayName": "Desconexão Frontolímbica",
                    "newActivity": "normal",
                    "effectLabel": "Neuroproteção (↑Bcl-2/BDNF/VEGF) restaura volume e acoplamento CPFvm–Amígdala",
                },
                {
                    "pathwayName": "Circuito de Recompensa / Energia",
                    "newActivity": "normal",
                    "effectLabel": "Estabiliza sinalização intracelular e oscilação fásica dopaminérgica",
                },
            ],
            "adverseAlerts": [
                {
                    "structureId": "hypothalamus",
                    "severity": "warning",
                    "title": "Índice terapêutico estreito e monitorização endócrino-renal",
                    "detail": "Litemia de vale 0,6–1,2 mEq/L (alvo 0,8–1,0; idosos 0,4–0,8); dosar eGFR, TSH e cálcio anuais. Evitar tiazídicos (↑ até 4×) e AINEs; neurotoxicidade grave >1,6 mEq/L; cautela no 1º trim. gestacional (Ebstein 4–12%).",
                }
            ],
            "neurotransmittersModulated": "Dopamina (DA), Glutamato (GLU) e segundos mensageiros intracelulares",
            "targetReceptors": "Inibição de IMPase (via IP3/PKC) e GSK-3β (neuroproteção Bcl-2/BDNF)",
            "clinicalFunctionInDisorder": "Estabilizar tanto a mania aguda quanto a depressão bipolar e prevenir novas viradas de humor na manutenção, exercendo neuroproteção pré-frontal/hipocampal e forte redução do risco suicida.",
            "remissionWindow": "1 a 3 semanas na mania aguda após atingir litemia terapêutica (0,6–1,2 mEq/L); prevenção contínua de recaídas na manutenção.",
            "mechanism": "Inibição incompetitiva da inositol monofosfatase (IMPase → ↓ mio-inositol, IP3 e PKC) combinada à inibição direta de GSK-3β, induzindo fatores neurotróficos e antiapoptóticos (↑Bcl-2, VEGF e BDNF), preservação do volume do CPF e forte efeito antissuicida.",
            "dosingAndLatency": "1ª linha na mania aguda, depressão bipolar (TAB I; 2ª linha no TAB II) e manutenção no TAB I e II. Iniciar 300–600 mg/dia em doses divididas ou noturna, ajustando por litemia de vale (12h após última dose, após 5 dias em dose estável); resposta antimaníaca plena em 1–3 semanas.",
            "monitoringAndInteractions": "Controle rigoroso de função renal (creatinina/TFGe), tireoide (TSH/T4L — hipotireoidismo comum), paratireoide/cálcio e hidratação. Diuréticos tiazídicos, IECA/BRA e AINEs reduzem depuração renal e precipitam intoxicação lítica.",
            "susRenameNote": "SUS / RENAME 2024: Carbonato de lítio 300 mg padronizado no CBAF (disponível nas UBS e CAPS).",
        },
        {
            "id": "valproato_tab",
            "name": "Valproato / Divalproato",
            "classLabel": "1ª Linha · Mania Aguda & Manutenção",
            "statusType": "first_line",
            "primaryTargets": ["vmpfc", "ofc", "amygdala", "accumbens"],
            "pathwayEffects": [
                {
                    "pathwayName": "Circuito de Recompensa / Energia",
                    "newActivity": "normal",
                    "effectLabel": "Forte controle antimaníaco e modulação GABAérgica/iônica",
                },
                {
                    "pathwayName": "Desconexão Frontolímbica",
                    "newActivity": "normal",
                    "effectLabel": "Reduz hiperexcitabilidade límbica (inibição GSK-3 e indução CREB)",
                },
            ],
            "adverseAlerts": [
                {
                    "structureId": "amygdala",
                    "severity": "danger",
                    "title": "ALTA TERATOGENICIDADE — Restringir em idade fértil",
                    "detail": "11% de malformações maiores (defeitos de tubo neural) + 30–40% de déficit neurodesenvolvimental/TEA. Risco raro de hepatotoxicidade fulminante e pancreatite hemorrágica.",
                }
            ],
            "neurotransmittersModulated": "GABA e Glutamato (GLU)",
            "targetReceptors": "Canais de Na⁺/Ca²⁺ tipo T, GABA-transaminase, GAD e GSK-3/HDAC",
            "clinicalFunctionInDisorder": "Conter rapidamente episódios de mania aguda (incluindo estados mistos e ciclagem rápida) elevando o freio GABAérgico e reduzindo a hiperexcitabilidade elétrica frontolímbica.",
            "remissionWindow": "Nível sérico alvo em ~3 dias com dose de ataque; controle antimaníaco em 1 a 2 semanas.",
            "mechanism": "Potencia neurotransmissão GABAérgica (inibe GABA-transaminase e estimula GAD), bloqueia canais de sódio dependentes de voltagem e canais de cálcio tipo T, inibe GSK-3 e histona desacetilase (HDAC), induzindo transcrição via CREB.",
            "dosingAndLatency": "1ª linha na mania aguda (incluindo mania mista e ciclagem rápida) e manutenção no TAB I; menor eficácia na depressão bipolar aguda. Ataque oral de 20–30 mg/kg/dia atinge nível sérico alvo (50–150 mg/L) em ~3 dias.",
            "monitoringAndInteractions": "Hemograma (plaquetopenia), TGO/TGP e amilase se dor abdominal; contraindicado em gestantes e hepatopatia significativa. Inibe UGT/CYP: dobra níveis de lamotrigina (exige redução à metade da dose de lamotrigina).",
            "susRenameNote": "SUS / RENAME 2024: Ácido valproico / valproato de sódio disponível no CBAF (UBS e CAPS).",
        },
        {
            "id": "quetiapina_lurasidona_tab",
            "name": "Quetiapina / Lurasidona",
            "classLabel": "1ª Linha · Depressão Bipolar",
            "statusType": "first_line",
            "primaryTargets": ["vmpfc", "ofc", "accumbens", "caudate", "vta"],
            "pathwayEffects": [
                {
                    "pathwayName": "Circuito de Recompensa / Energia",
                    "newActivity": "normal",
                    "effectLabel": "Antagonismo 5-HT2A/D2 (+ norquetiapina/NET ou 5-HT7) estabiliza polo afetivo",
                },
                {
                    "pathwayName": "Desconexão Frontolímbica",
                    "newActivity": "normal",
                    "effectLabel": "Resgata regulação pré-frontal sem induzir virada maníaca",
                },
            ],
            "adverseAlerts": [
                {
                    "structureId": "hypothalamus",
                    "severity": "warning",
                    "title": "Monitorar ganho ponderal, síndrome metabólica e sedação",
                    "detail": "Efeito cardiometabólico e sedativo acentuado sobretudo com quetiapina (bloqueio H1/5-HT2C); lurasidona tem menor impacto ponderal, mas exige administração com alimentos (≥350 kcal).",
                }
            ],
            "neurotransmittersModulated": "Dopamina (DA), Serotonina (5-HT) e Noradrenalina (NA, norquetiapina)",
            "targetReceptors": "Receptores D2, 5-HT2A, 5-HT1A/5-HT7 e transportador NET (norquetiapina)",
            "clinicalFunctionInDisorder": "Tratar a depressão bipolar aguda e estabilizar a regulação frontolímbica e de energia sem desencadear virada maníaca ou ciclagem rápida.",
            "remissionWindow": "Início de melhora em 1 a 2 semanas; resposta plena na depressão bipolar em 4 a 6 semanas.",
            "mechanism": "Na quetiapina, a eficácia antidepressiva é mediada pelo metabólito ativo norquetiapina (inibição de NET + agonismo parcial 5-HT1A + antagonismo 5-HT2C/D2). A lurasidona combina antagonismo D2/5-HT2A/5-HT7 e agonismo parcial 5-HT1A.",
            "dosingAndLatency": "1ª linha na depressão bipolar aguda: quetiapina (300 mg/dia) no TAB I e II (também aprovada na mania aguda em 400–800 mg/dia e manutenção); lurasidona (20–120 mg/dia) no TAB I isolada ou associada a lítio/divalproato.",
            "monitoringAndInteractions": "Rastreio periódico de peso, circunferência abdominal, glicemia de jejum/HbA1c e perfil lipídico. Lurasidona interage fortemente com inibidores/indutores de CYP3A4.",
            "susRenameNote": "SUS / RENAME 2024: Quetiapina consta no Componente Especializado (CEAF) — protocolo clínico de esquizofrenia/TAB.",
        },
        {
            "id": "lamotrigina_tab",
            "name": "Lamotrigina",
            "classLabel": "1ª Linha · Manutenção / Polo Depressivo",
            "statusType": "first_line",
            "primaryTargets": ["vmpfc", "ofc", "acc", "hippocampus"],
            "pathwayEffects": [
                {
                    "pathwayName": "Desconexão Frontolímbica",
                    "newActivity": "normal",
                    "effectLabel": "Estabiliza transmissão glutamatérgica excitatória e previne recaída depressiva",
                }
            ],
            "adverseAlerts": [
                {
                    "structureId": "vmpfc",
                    "severity": "danger",
                    "title": "Titulação lenta obrigatória a partir de 25 mg/dia",
                    "detail": "Prevenir Síndrome de Stevens-Johnson (SSJ) e Necrólise Epidérmica Tóxica (NET); suspender imediatamente ao primeiro sinal de rash febril ou mucoso. Reduzir escala pela metade se associada a valproato.",
                }
            ],
            "neurotransmittersModulated": "Glutamato (GLU)",
            "targetReceptors": "Canais de sódio dependentes de voltagem pré-sinápticos",
            "clinicalFunctionInDisorder": "Prevenir recaídas predominantes do polo depressivo na manutenção do TAB e reduzir a excitabilidade glutamatérgica frontolímbica (sem ação na mania aguda).",
            "remissionWindow": "6 a 8 semanas devido à titulação lenta obrigatória até a dose-alvo de manutenção (200 mg/dia).",
            "mechanism": "Bloqueio seletivo de canais de sódio sensíveis à voltagem em neurônios pré-sinápticos excitatórios, reduzindo liberação excessiva de glutamato e aspartato em redes frontolímbicas e hipocampais sem efeito antimaníaco agudo relevante.",
            "dosingAndLatency": "1ª linha na depressão bipolar (TAB I) e na manutenção do TAB para prevenção predominante de recaídas do polo depressivo (ineficaz na mania aguda). Escalonamento padrão: 25 mg/dia (sem. 1–2) → 50 mg/dia (sem. 3–4) → 100 mg/dia → alvo 200 mg/dia.",
            "monitoringAndInteractions": "Valproato duplica a meia-vida da lamotrigina (exige início com 25 mg em dias alternados); carbamazepina e contraceptivos orais com estrogênio reduzem níveis séricos pela metade.",
            "susRenameNote": "SUS / RENAME 2024: Lamotrigina disponível via Componente Especializado (CEAF — principalmente epilepsias refratárias; avaliar fluxo local para TAB).",
        },
        {
            "id": "monoterapia_ad_tab",
            "name": "⚠ Monoterapia Antidepressiva (Evitar)",
            "classLabel": "Contraindicado / Alerta Crítico",
            "statusType": "caution_avoid",
            "primaryTargets": ["vta", "accumbens", "amygdala"],
            "pathwayEffects": [
                {
                    "pathwayName": "Circuito de Recompensa / Energia",
                    "newActivity": "hyper",
                    "effectLabel": "DESESTABILIZAÇÃO: risco de virada maníaca/hipomaníaca e ciclagem rápida",
                },
                {
                    "pathwayName": "Desconexão Frontolímbica",
                    "newActivity": "hypo",
                    "effectLabel": "Agrava instabilidade afetiva, agitação mista e impulsividade",
                },
            ],
            "adverseAlerts": [
                {
                    "structureId": "accumbens",
                    "severity": "danger",
                    "title": "CONTRAINDICADA EM MONOTERAPIA no TAB e estados mistos",
                    "detail": "Alto risco de virada maníaca (ainda maior com tricíclicos e IMAOs), indução de ciclagem rápida, agitação psicomotora e comportamento suicida.",
                }
            ],
            "neurotransmittersModulated": "Serotonina (5-HT), Noradrenalina (NA) e Dopamina (DA)",
            "targetReceptors": "Transportadores SERT / NET sem proteção estabilizadora D2/IMPase",
            "clinicalFunctionInDisorder": "NÃO deve ser usada em monoterapia no TAB: sem um estabilizador de humor ou antipsicótico antimaníaco associado, desestabiliza o circuito de recompensa e precipita virada maníaca ou estados mistos disfóricos.",
            "remissionWindow": "Risco de virada maníaca ou agitação mista pode surgir já nos primeiros dias a semanas após início isolado.",
            "mechanism": "A elevação monoaminérgica sem proteção estabilizadora do humor ou bloqueio antimaníaco desregula o tônus dopaminérgico mesolímbico e precipita transição fásica para hipomania/mania ou estados mistos disfóricos.",
            "dosingAndLatency": "Evitar completamente em monoterapia no TAB I, TAB II e depressão com sintomas mistos. Quando estritamente necessária em depressão bipolar pura refratária (preferência relativa por bupropiona ou fluoxetina), associar obrigatoriamente a estabilizador do humor ou agente antimaníaco em dose terapêutica.",
            "monitoringAndInteractions": "Suspender antidepressivo imediatamente diante de sinais prodrômicos de ativação (redução da necessidade de sono, aceleração psicomotora, irritabilidade crescente ou grandiosidade).",
            "susRenameNote": None,
        },
    ],
    "recompensa_craving": [
        {
            "id": "naltrexona_tus",
            "name": "Naltrexona (Álcool — 1ª Linha)",
            "classLabel": "1ª Linha · Transtorno por Uso de Álcool",
            "statusType": "first_line",
            "primaryTargets": ["vta", "accumbens", "vep"],
            "pathwayEffects": [
                {
                    "pathwayName": "1. Mesolímbica (Intoxicação / DA)",
                    "newActivity": "normal",
                    "effectLabel": "Atenua liberação secundária de DA e prazer hedônico pelo álcool",
                }
            ],
            "adverseAlerts": [
                {
                    "structureId": "lc",
                    "severity": "danger",
                    "title": "Exige 7–14 dias livre de opioides (abstinência precipitada)",
                    "detail": "Desloca rapidamente agonistas μ precipitando abstinência noradrenérgica severa. Evitar em hepatite aguda/falência hepática, mas segura na cirrose compensada (Child-Pugh A e B).",
                }
            ],
            "neurotransmittersModulated": "Peptídeos Opioides Endógenos e Dopamina (DA)",
            "targetReceptors": "Antagonista competitivo dos receptores opioides μ e κ",
            "clinicalFunctionInDisorder": "Bloquear o prazer hedônico secundário ao álcool no núcleo accumbens/VTA, reduzindo a fissura por recompensa e a progressão para episódios de beber pesado.",
            "remissionWindow": "Bloqueio receptor imediato nas primeiras doses; redução progressiva do beber pesado ao longo de 4 a 12 semanas.",
            "mechanism": "Antagonista competitivo dos receptores opioides μ (e κ) no estriado ventral e VTA, bloqueando o reforço positivo mediado por β-endorfinas endógenas liberadas pelo álcool sobre interneurônios da via mesolímbica.",
            "dosingAndLatency": "50 mg/dia VO (pode iniciar mesmo antes da abstinência total para reduzir episódios de beber pesado) ou 380 mg IM a cada 28 dias (formulação de depósito). Reduz fissura de recompensa e recaída em consumo pesado.",
            "monitoringAndInteractions": "Transaminases (TGO/TGP) basais e periódicas; rastreio obrigatório de uso recente de opioides (analgésicos ou ilícitos) antes do início; ineficaz para analgesia opioide aguda durante vigência do bloqueio.",
            "susRenameNote": "SUS / RENAME 2024: Disponibilidade variável conforme pactuação estadual/municipal para CAPS AD; verificar fluxo local da RAPS.",
        },
        {
            "id": "acamprosato_tus",
            "name": "Acamprosato (Álcool — 1ª Linha)",
            "classLabel": "1ª Linha · Manutenção da Abstinência",
            "statusType": "first_line",
            "primaryTargets": ["exa", "amygdala", "accumbens", "ofc", "vmpfc"],
            "pathwayEffects": [
                {
                    "pathwayName": "4. Gatilhos e Hipofrontalidade (Craving)",
                    "newActivity": "normal",
                    "effectLabel": "Atenua hiperexcitabilidade glutamatérgica crônica pós-abstinência",
                },
                {
                    "pathwayName": "2. Estresse / Abstinência",
                    "newActivity": "normal",
                    "effectLabel": "Alivia disforia residual e hiperreatividade glutamatérgica na EXA",
                },
            ],
            "adverseAlerts": [
                {
                    "structureId": "exa",
                    "severity": "warning",
                    "title": "Escolha na hepatopatia grave; atenção à função renal",
                    "detail": "Iniciar 5–7 dias após a última dose de álcool. Excreção 100% renal: escolha segura em Child-Pugh C, porém contraindicado se ClCr ≤30 mL/min; efeito adverso mais comum: diarreia transitória.",
                }
            ],
            "neurotransmittersModulated": "Glutamato (GLU) e GABA",
            "targetReceptors": "Modulador alostérico negativo NMDA / mGluR5 e receptor GABA-A",
            "clinicalFunctionInDisorder": "Restaurar a homeostase excitatório-inibitória após a retirada do álcool, aliviando a disforia residual, a hiperexcitabilidade na amígdala estendida e o risco de recaída em pacientes desintoxicados.",
            "remissionWindow": "Equilíbrio estável em 5 a 7 dias após início pós-desintoxicação; manutenção contínua por 6 a 12 meses.",
            "mechanism": "Modulador alostérico negativo de receptores glutamatérgicos NMDA e mGluR5 e modulador GABA-A, restaurando a homeostase excitatório-inibitória (E/I) descompensada após a retirada crônica do etanol.",
            "dosingAndLatency": "666 mg VO 3×/dia (2 comprimidos de 333 mg 8/8h; ajustar para 333 mg 3×/dia se ClCr 30–50 mL/min). Mais eficaz na manutenção da abstinência em pacientes já desintoxicados. (Nota: dissulfiram 200 mg/dia inibe ALDH2 com reação aversiva por acetaldeído em 10–30 min, porém com menor evidência em metanálises).",
            "monitoringAndInteractions": "Aferir creatinina / ClCr antes da prescrição; ausência de metabolismo hepático ou interações CYP relevantes, facilitando associação segura em polimedicação.",
            "susRenameNote": None,
        },
        {
            "id": "bzd_tiamina_dt",
            "name": "Benzodiazepínicos (Diazepam / Lorazepam) + Tiamina IV",
            "classLabel": "Emergência · Síndrome de Abstinência / DT",
            "statusType": "emergency",
            "primaryTargets": ["lc", "exa", "amygdala", "hippocampus"],
            "pathwayEffects": [
                {
                    "pathwayName": "2. Estresse / Abstinência",
                    "newActivity": "normal",
                    "effectLabel": "Substitui freio GABAérgico e contém tempestade autonômica do LC",
                }
            ],
            "adverseAlerts": [
                {
                    "structureId": "hippocampus",
                    "severity": "danger",
                    "title": "Prevenir Encefalopatia de Wernicke / Korsakoff",
                    "detail": "Tiamina 500 mg IV 8/8h por 3–5 dias! Em hipoglicemia aguda não atrasar glicose (administrar tiamina simultaneamente ou logo após). NÃO usar fenitoína para convulsões de abstinência alcoólica.",
                }
            ],
            "neurotransmittersModulated": "GABA, Noradrenalina (NA, redução secundária) e metabolismo B1",
            "targetReceptors": "Receptor GABA-A + reposição de pirofosfato de tiamina",
            "clinicalFunctionInDisorder": "Substituir agudamente o freio GABAérgico perdido na abstinência alcoólica, contendo convulsões e tempestade noradrenérgica do Delirium Tremens enquanto a tiamina previne lesão hipocampal/mamilo-talâmica (Wernicke).",
            "remissionWindow": "Minutos a horas para controle autonômico (CIWA-Ar); ciclo agudo de 3 a 7 dias reduzindo mortalidade do DT para 1–4%.",
            "mechanism": "Benzodiazepínicos mimetizam o tônus inibitório GABA-A agudamente depletado na retirada do álcool, contendo descarga noradrenérgica (LC) e excitotoxicidade glutamatérgica; a tiamina (B1) preserva coenzimas energéticas hipocampais e mamilo-talâmicas.",
            "dosingAndLatency": "Diazepam 10–20 mg VO/IV guiado por protocolo de sintomas (escala CIWA-Ar ≥8–10); preferir lorazepam em hepatopatia avançada/idosos. Essa conduta reduz mortalidade do Delirium Tremens de 15–40% para 1–4%.",
            "monitoringAndInteractions": "Monitorização contínua de nível de consciência, frequência cardíaca/PA, eletrólitos (Mg²⁺, K⁺, PO₄³⁻) e hidratação; fenitoína é ineficaz nas crises convulsivas da abstinência alcoólica.",
            "susRenameNote": "SUS / RENAME 2024: Diazepam (VO e injetável) e cloridrato de tiamina disponíveis na rede hospitalar de urgência/CAPS AD.",
        },
        {
            "id": "buprenorfina_metadona",
            "name": "Buprenorfina / Metadona (Opioides)",
            "classLabel": "1ª Linha · Transtorno por Uso de Opioides",
            "statusType": "first_line",
            "primaryTargets": ["vta", "accumbens", "lc", "exa"],
            "pathwayEffects": [
                {
                    "pathwayName": "1. Mesolímbica (Intoxicação / DA)",
                    "newActivity": "normal",
                    "effectLabel": "Estabiliza tônus opioide tônico sem picos euforizantes rápidos",
                },
                {
                    "pathwayName": "2. Estresse / Abstinência",
                    "newActivity": "normal",
                    "effectLabel": "Suprime rebote noradrenérgico do Locus Coeruleus na abstinência",
                },
            ],
            "adverseAlerts": [
                {
                    "structureId": "lc",
                    "severity": "danger",
                    "title": "Buprenorfina: iniciar SOMENTE em abstinência objetiva (COWS)",
                    "detail": "Como agonista parcial μ de alta afinidade (e antagonista κ), desloca agonistas plenos residuais e precipita abstinência noradrenérgica intensa se dada precocemente.",
                }
            ],
            "neurotransmittersModulated": "Sistema Opioide Endógeno, Dopamina (DA) e Noradrenalina (NA)",
            "targetReceptors": "Agonista pleno μ (metadona) ou agonista parcial μ / antagonista κ (buprenorfina)",
            "clinicalFunctionInDisorder": "Estabilizar os receptores opioides com farmacocinética lenta e sustentada, suprimindo tanto a fissura mesolímbica quanto o rebote noradrenérgico físico do Locus Coeruleus na abstinência de opioides.",
            "remissionWindow": "Alívio da abstinência em horas na titulação inicial (COWS ≥8–12); estabilização plena e retenção em 1 a 2 semanas.",
            "mechanism": "Metadona (agonista μ pleno de longa meia-vida e fraco antagonista NMDA) e buprenorfina (agonista parcial μ com efeito teto respiratório e antagonismo κ anti-disforia) ocupam receptores opioides de modo estável, suprimindo fissura e abstinência.",
            "dosingAndLatency": "Terapia de manutenção padrão-ouro no Transtorno por Uso de Opioides (ao lado da naltrexona de depósito após desintoxicação completa). Buprenorfina sublingual iniciada somente quando COWS ≥8–12.",
            "monitoringAndInteractions": "Com metadona: vigilância obrigatória de intervalo QTc (ECG basal e interações CYP3A4/2B6) e risco de depressão respiratória na titulação inicial ou associação com benzodiazepínicos.",
            "susRenameNote": "SUS / RENAME 2024: Metadona disponível no componente hospitalar/especializado para dor e manejo em CAPS AD; buprenorfina tem acesso restrito conforme pactuação.",
        },
        {
            "id": "tabagismo_cocaina_alertas",
            "name": "Tabagismo (Bupropiona / Vareniclina) & Alerta CYP1A2 / Cocaína",
            "classLabel": "Adjuvante · Tabagismo & Urgência Toxicológica",
            "statusType": "adjunct",
            "primaryTargets": ["vta", "accumbens", "dlpfc", "ofc", "vmpfc"],
            "pathwayEffects": [
                {
                    "pathwayName": "4. Gatilhos e Hipofrontalidade (Craving)",
                    "newActivity": "normal",
                    "effectLabel": "Reduz fissura nicotínica (α4β2/DA/NA) e apoia controle pré-frontal",
                }
            ],
            "adverseAlerts": [
                {
                    "structureId": "dlpfc",
                    "severity": "danger",
                    "title": "CESSAÇÃO DO FUMO (CYP1A2) & Intoxicação por Cocaína",
                    "detail": "Hidrocarbonetos da fumaça — não a nicotina — induzem CYP1A2 (satura ~5 cig/dia). Ao parar de fumar, reduzir Clozapina em 30–50%, Olanzapina em 15–36% e cafeína pela metade na 1ª sem.! Na intoxicação aguda por cocaína: usar BZD e evitar betabloqueadores puros (risco α1 sem oposição).",
                }
            ],
            "neurotransmittersModulated": "Acetilcolina (ACh nicotínica), Dopamina (DA) e Noradrenalina (NA)",
            "targetReceptors": "Receptor nicotínico α4β2 (vareniclina) e DAT/NET + nAChR (bupropiona)",
            "clinicalFunctionInDisorder": "Atenuar a fissura nicotínica e os sintomas de abstinência durante a cessação do tabagismo, enquanto alerta para o ajuste imediato de clozapina/olanzapina (CYP1A2) e manejo seguro da intoxicação por cocaína.",
            "remissionWindow": "Iniciar 1–2 semanas antes do dia D de parada; ciclo padrão de 12 semanas articulado ao PTS.",
            "mechanism": "Bupropiona (inibidor DAT/NET + antagonista nicotínico) e vareniclina (agonista parcial α4β2) modulam liberação dopaminérgica na via mesolímbica e resgatam controle executivo pré-frontal.",
            "dosingAndLatency": "Tabagismo: bupropiona 150–300 mg/dia ou vareniclina 1 mg 12/12h (ou TRN combinada: adesivo + goma) por 12 semanas, sempre articulados ao Projeto Terapêutico Singular (PTS) territorializado no CAPS AD / RAPS.",
            "monitoringAndInteractions": "Monitorar toxicidade súbita de clozapina/olanzapina nos dias imediatos após cessação do cigarro (mesmo usando adesivo de nicotina). Contraindicar bupropiona em história de convulsão ou bulimia/anorexia.",
            "susRenameNote": "SUS / RENAME 2024: Adesivos e gomas de nicotina (TRN) e cloridrato de bupropiona 150 mg padronizados pelo Programa Nacional de Controle do Tabagismo (PNCT / UBS / CAPS AD).",
        },
    ],
    "esquizofrenia": [
        {
            "id": "haloperidol_esq",
            "name": "Haloperidol (Típico — 1ª Geração)",
            "classLabel": "1ª Linha · Antipsicótico Típico (Bloqueio D2)",
            "statusType": "first_line",
            "primaryTargets": ["accumbens", "caudate", "putamen"],
            "pathwayEffects": [
                {
                    "pathwayName": "Mesolímbica (↑ Positivos)",
                    "newActivity": "normal",
                    "effectLabel": "Bloqueio D2 (janela PET 60–75%) → ↓ delírios e alucinações",
                },
                {
                    "pathwayName": "Mesocortical (↓ Negativos/Cognitivos)",
                    "newActivity": "hypo",
                    "effectLabel": "Acentua hipofunção dopaminérgica cortical (risco de negativos secundários)",
                },
                {
                    "pathwayName": "Nigroestriatal (SEP / Típicos)",
                    "newActivity": "hypo",
                    "effectLabel": "Bloqueio D2 estriatal dorsal desencadeia SEP quando >78–80%",
                },
                {
                    "pathwayName": "Tuberoinfundibular (Prolactina)",
                    "newActivity": "hyper",
                    "effectLabel": "Perda do freio D2 hipofisário → ↑ secreção de prolactina",
                },
            ],
            "adverseAlerts": [
                {
                    "structureId": "caudate",
                    "severity": "danger",
                    "title": "Risco de SEP (>78–80% D2) e Síndrome Neuroléptica Maligna",
                    "detail": "Distonia aguda, acatisia, parkinsonismo e discinesia tardia. Risco de SNM (hipertermia, rigidez 'cano de chumbo', disautonomia e CPK >4×). Contraindicado em Doença de Parkinson e Demência por Corpos de Lewy.",
                },
                {
                    "structureId": "pituitary",
                    "severity": "warning",
                    "title": "Hiperprolactinemia por bloqueio D2 tuberoinfundibular",
                    "detail": "Galactorreia, amenorreia, disfunção sexual e osteopenia crônica pela desinibição tônica dos lactótrofos hipofisários.",
                },
            ],
            "neurotransmittersModulated": "Dopamina (DA)",
            "targetReceptors": "Receptor dopaminérgico D2 (antagonismo potente de lenta dissociação)",
            "clinicalFunctionInDisorder": "Reduzir a hiperatividade dopaminérgica subcortical/mesolímbica (via D2) para controlar sintomas positivos (delírios, alucinações e agitação psicótica), mantendo atenção ao risco de SEP (>78–80% de ocupação D2) e sintomas negativos secundários.",
            "remissionWindow": "1 a 2 semanas para redução inicial dos sintomas positivos; ensaio completo de 4 a 6 semanas.",
            "mechanism": "Antagonismo potente e de lenta dissociação em receptores dopaminérgicos D2 pós-sinápticos em todas as quatro vias dopaminérgicas cerebrais, com baixa afinidade por 5-HT2A.",
            "dosingAndLatency": "Janela PET ótima de 60–75% (65–80%) de ocupação D2 (tipicamente 2–5 mg/dia no primeiro episódio; 5–10 mg/dia na manutenção). No Delirium (APA 2024): reservar apenas para agitação severa com risco físico (0,25–1 mg VO/IM, teto 5 mg/24h em idosos; evitar via IV sem ECG pelo risco de QTc/Torsades).",
            "monitoringAndInteractions": "Examinar rigorosamente sinais extrapiramidais (AIMS/SAS) em toda consulta e ECG antes de uso parenteral ou doses altas.",
            "susRenameNote": "SUS / RENAME 2024: Haloperidol (comprimidos, solução oral, injetável e decanoato de depósito) padronizado no CBAF (UBS / CAPS).",
        },
        {
            "id": "risperidona_esq",
            "name": "Risperidona (Atípico — 2ª Geração)",
            "classLabel": "1ª Linha · Antipsicótico Atípico (5-HT2A/D2)",
            "statusType": "first_line",
            "primaryTargets": ["accumbens", "dlpfc", "caudate"],
            "pathwayEffects": [
                {
                    "pathwayName": "Mesolímbica (↑ Positivos)",
                    "newActivity": "normal",
                    "effectLabel": "Bloqueio D2 mesolímbico controla sintomas positivos",
                },
                {
                    "pathwayName": "Mesocortical (↓ Negativos/Cognitivos)",
                    "newActivity": "normal",
                    "effectLabel": "Bloqueio 5-HT2A facilita liberação compensatória de DA pré-frontal",
                },
                {
                    "pathwayName": "Tuberoinfundibular (Prolactina)",
                    "newActivity": "hyper",
                    "effectLabel": "Eleva prolactina de forma dose-independente relativa",
                },
            ],
            "adverseAlerts": [
                {
                    "structureId": "putamen",
                    "severity": "warning",
                    "title": "Nuance PET: perda de atipicidade ≥6 mg/dia (~82% D2)",
                    "detail": "Acima de 6 mg/dia a ocupação estriatal ultrapassa ~80% com alto risco de SEP; manter idealmente em torno de 4 mg/dia (janela de 70–80% D2).",
                },
                {
                    "structureId": "pituitary",
                    "severity": "warning",
                    "title": "Eleva prolactina mesmo em baixas dosagens",
                    "detail": "Maior taxa de hiperprolactinemia entre os atípicos orais comuns (associada ao metabólito paliperidona).",
                },
            ],
            "neurotransmittersModulated": "Dopamina (DA) e Serotonina (5-HT)",
            "targetReceptors": "Receptor D2 e receptor 5-HT2A",
            "clinicalFunctionInDisorder": "Reduzir a hiperatividade dopaminérgica subcortical/mesolímbica (via D2) para controlar sintomas positivos (delírios e alucinações), enquanto o antagonismo 5-HT2A equilibra a transmissão cortical e reduz efeitos motores em doses de 2–4 mg/dia.",
            "remissionWindow": "1 a 2 semanas para sintomas positivos e agitação; ensaio completo de 4 a 6 semanas.",
            "mechanism": "Antagonismo combinado 5-HT2A/D2 com razão in vitro de 10–20:1; o bloqueio 5-HT2A cortical e nigroestriatal libera dopamina compensatória suficiente para preservar vias mesocortical e nigroestriatal em doses médias (≤4–6 mg/dia).",
            "dosingAndLatency": "Alvo usual de 2–6 mg/dia (janela ideal em torno de 4 mg/dia). Melhora de agitação em dias; efeito antipsicótico pleno avaliado em 4–6 semanas.",
            "monitoringAndInteractions": "Vigiar prolactina sintomática, hipotensão ortostática (bloqueio α1 inicial), ganho de peso moderado e SEP em doses ≥6 mg/dia. Fluoxetina e paroxetina (CYP2D6) aumentam exposição sérica.",
            "susRenameNote": "SUS / RENAME 2024: Risperidona (1 mg, 2 mg, 3 mg) disponível pelo Componente Especializado (CEAF — PCDT de Esquizofrenia).",
        },
        {
            "id": "aripiprazol_lurasidona",
            "name": "Aripiprazol (Agonista Parcial D2 — Baixo Risco Metabólico)",
            "classLabel": "1ª Linha · Baixo Risco Cardiometabólico",
            "statusType": "first_line",
            "primaryTargets": ["accumbens", "dlpfc", "vmpfc", "ofc"],
            "pathwayEffects": [
                {
                    "pathwayName": "Mesolímbica (↑ Positivos)",
                    "newActivity": "normal",
                    "effectLabel": "Reduz hiperatividade D2 funcional sem bloqueio silencioso completo",
                },
                {
                    "pathwayName": "Mesocortical (↓ Negativos/Cognitivos)",
                    "newActivity": "normal",
                    "effectLabel": "Agonismo parcial D2 / 5-HT1A preserva ou melhora cognição e afeto",
                },
                {
                    "pathwayName": "Nigroestriatal (SEP / Típicos)",
                    "newActivity": "normal",
                    "effectLabel": "Preserva tônus motor basal (raro parkinsonismo)",
                },
                {
                    "pathwayName": "Tuberoinfundibular (Prolactina)",
                    "newActivity": "normal",
                    "effectLabel": "Poupa lactótrofos (aripiprazol pode até normalizar prolactina)",
                },
            ],
            "adverseAlerts": [
                {
                    "structureId": "caudate",
                    "severity": "warning",
                    "title": "Atenção à acatisia; perfil cardiometabólico favorável",
                    "detail": "Aripiprazol apresenta incidência notável de acatisia/inquietude motora na titulação. Lurasidona destaca-se por não ter afinidade relevante por H1/M1 (mínimo ganho ponderal/sedação).",
                }
            ],
            "neurotransmittersModulated": "Dopamina (DA) e Serotonina (5-HT)",
            "targetReceptors": "Receptor D2 (agonismo parcial / antagonismo), 5-HT2A e 5-HT1A",
            "clinicalFunctionInDisorder": "Reduzir a hiperatividade dopaminérgica mesolímbica para controlar delírios e alucinações enquanto o agonismo parcial D2/5-HT1A e antagonismo 5-HT2A equilibram a transmissão pré-frontal, protegem cognição e evitam ganho metabólico ou hiperprolactinemia.",
            "remissionWindow": "1 a 2 semanas para sintomas positivos iniciais; ensaio completo de 4 a 6 semanas.",
            "mechanism": "Aripiprazol atua como agonista parcial D2 (~25–30% de atividade intrínseca) e 5-HT1A com antagonismo 5-HT2A, atuando como 'estabilizador dopaminérgico' regional; lurasidona combina antagonismo D2/5-HT2A/5-HT7 e agonismo parcial 5-HT1A.",
            "dosingAndLatency": "Aripiprazol 10–30 mg/dia; Lurasidona 40–160 mg/dia (sempre após refeição ≥350 kcal para absorção adequada). Avaliação plena em 4–6 semanas.",
            "monitoringAndInteractions": "Rastrear acatisia precocemente (considerar propranolol ou redução de velocidade de titulação). Aripiprazol metabolizado por CYP2D6/3A4; lurasidona por CYP3A4.",
            "susRenameNote": None,
        },
        {
            "id": "clozapina_esq",
            "name": "Clozapina (Refratariedade / Risco Suicida)",
            "classLabel": "2ª Linha · Padrão-Ouro na Resistência",
            "statusType": "second_line",
            "primaryTargets": ["accumbens", "dlpfc", "vmpfc", "ofc", "hippocampus"],
            "pathwayEffects": [
                {
                    "pathwayName": "Mesolímbica (↑ Positivos)",
                    "newActivity": "normal",
                    "effectLabel": "Eficácia superior (~20% resistentes) com rápida dissociação de D2",
                },
                {
                    "pathwayName": "Mesocortical (↓ Negativos/Cognitivos)",
                    "newActivity": "normal",
                    "effectLabel": "Ação 5-HT2A/α2/M4 reduz sintomas negativos, suicídio (-24%) e polidipsia",
                },
                {
                    "pathwayName": "Nigroestriatal (SEP / Típicos)",
                    "newActivity": "normal",
                    "effectLabel": "Mínimo SEP e proteção contra discinesia tardia (dissociação rápida)",
                },
            ],
            "adverseAlerts": [
                {
                    "structureId": "hypothalamus",
                    "severity": "danger",
                    "title": "AGRANULOCITOSE, MIOCARDITE & RISCO METABÓLICO/CYP1A2",
                    "detail": "AGRANULOCITOSE (1,37%): ANC obrigatório (suspender se <1.000/μL) mesmo pós-extinção do REMS pela FDA em jun/2025! MIOCARDITE (2–3%, mortalidade 10–50%) nas 4–6 sem.: troponina/PCR semanais (evitar titulação rápida e valproato). Alto risco metabólico (H1/5-HT2C/M3) e forte interação CYP1A2 com tabagismo.",
                }
            ],
            "neurotransmittersModulated": "Dopamina (DA), Serotonina (5-HT), Glutamato (GLU) e Acetilcolina",
            "targetReceptors": "Receptor D2 (dissociação rápida), 5-HT2A/2C, M1–M5 e modulação NMDA",
            "clinicalFunctionInDisorder": "Resgatar a esquizofrenia resistente após falha a 2 antipsicóticos, controlando sintomas positivos refratários, reduzindo sintomas negativos e diminuindo de forma singular o risco de suicídio (-24%) e a polidipsia psicogênica.",
            "remissionWindow": "Titulação lenta em 2–4 semanas; avaliação plena da resposta na refratariedade em 6 a 12 semanas (podendo estender até 6 meses).",
            "mechanism": "Baixa afinidade e dissociação rápida de D2 ('hit-and-run') combinada a potente bloqueio 5-HT2A/2C, α1/α2, M1–M5 (M4 parcial), H1 e modulação glutamatérgica/NMDA indireta.",
            "dosingAndLatency": "Padrão-ouro após falha a 2 antipsicóticos em dose/tempo adequados (não atrasar >3 anos!). Reduz eventos suicidas em 24% (estudo InterSePT) e trata polidipsia psicogênica (~300 mg/dia). Titulação lenta obrigatória: iniciar 12,5 mg à noite e subir gradualmente até 300–450 mg/dia.",
            "monitoringAndInteractions": "Hemograma (ANC) semanal nas 18 primeiras semanas e mensal depois (suspender se ANC <1.000/μL); troponina + PCR semanais nas 4–6 semanas iniciais; profilaxia ativa de constipação (risco de íleo paralítico); reduzir dose em 30–50% se o paciente parar de fumar (CYP1A2).",
            "susRenameNote": "SUS / RENAME 2024: Clozapina padronizada no Componente Especializado (CEAF — PCDT de Esquizofrenia) mediante protocolo de hemogramas.",
        },
        {
            "id": "xanomelina_trospio",
            "name": "Xanomelina / Tróspio (Muscarínico Não-D2)",
            "classLabel": "Adjuvante / Novo Mecanismo Muscarínico",
            "statusType": "adjunct",
            "primaryTargets": ["dlpfc", "hippocampus", "vta", "accumbens"],
            "pathwayEffects": [
                {
                    "pathwayName": "Mesolímbica (↑ Positivos)",
                    "newActivity": "normal",
                    "effectLabel": "Modulação M4 pré-sináptica reduz liberação mesolímbica de DA sem bloqueio D2",
                },
                {
                    "pathwayName": "Nigroestriatal (SEP / Típicos)",
                    "newActivity": "normal",
                    "effectLabel": "Ausência de bloqueio D2 direto preserva estriado dorsal",
                },
                {
                    "pathwayName": "Tuberoinfundibular (Prolactina)",
                    "newActivity": "normal",
                    "effectLabel": "Sem hiperprolactinemia (não antagoniza D2 hipofisário)",
                },
                {
                    "pathwayName": "Hipofunção NMDA Córtico-Tronco",
                    "newActivity": "normal",
                    "effectLabel": "Agonismo M1/M4 melhora circuitos cognitivos corticais e hipocampais",
                },
            ],
            "adverseAlerts": [],
            "neurotransmittersModulated": "Acetilcolina (ACh) e Dopamina (DA, redução a montante)",
            "targetReceptors": "Receptores muscarínicos centrais M1 e M4 (xanomelina) + bloqueio periférico (tróspio)",
            "clinicalFunctionInDisorder": "Reduzir indiretamente a liberação mesolímbica de dopamina a montante no VTA para controlar sintomas positivos e melhorar a cognição cortical sem antagonizar D2, evitando SEP, acatisia e hiperprolactinemia.",
            "remissionWindow": "Resposta clínica observada entre 2 e 5 semanas de tratamento contínuo.",
            "mechanism": "Combinação de xanomelina (agonista muscarínico central seletivo M1/M4 que reduz liberação mesolímbica de dopamina a montante no VTA e melhora processamento cortical) com cloreto de tróspio (antagonista muscarínico que não cruza a barreira hematoencefálica, mitigando efeitos colinérgicos periféricos).",
            "dosingAndLatency": "Primeiro antipsicótico aprovado sem bloqueio direto de receptores D2. Titulação progressiva em 2×/dia em jejum (≥1h antes ou ≥2h após refeição); resposta observada já nas semanas 2–5 em ensaios EMERGENT.",
            "monitoringAndInteractions": "Baixo risco de ganho ponderal (equivalente ao placebo), sedação (NNH=83) e acatisia (NNH=68). Vigiar dispepsia, náuseas, constipação ou retenção urinária; contraindicado em retenção urinária e glaucoma de ângulo fechado não tratado.",
            "susRenameNote": None,
        },
    ],
    "catatonia": [
        {
            "id": "lorazepam_cat",
            "name": "Lorazepam / Diazepam (1ª Linha — BAP 2023)",
            "classLabel": "1ª Linha · Resgate GABA-A",
            "statusType": "first_line",
            "primaryTargets": ["motor_sma", "gpi", "thalamus", "ofc", "vmpfc"],
            "pathwayEffects": [
                {
                    "pathwayName": "Alça Motora (Déficit GABA-A)",
                    "newActivity": "normal",
                    "effectLabel": "Restaura inibição GABA-A orbitofrontal/motora e destrava saída pálido-talâmica",
                }
            ],
            "adverseAlerts": [
                {
                    "structureId": "motor_sma",
                    "severity": "warning",
                    "title": "Teste terapêutico (BFCRS aos 40 min) e alta tolerância paradoxal",
                    "detail": "Redução >50% na Bush-Francis aos 40 min confirma catatonia sem sedação excessiva. Na gestação manter ≤4 mg/dia e priorizar ECT; sempre realizar desmame gradual.",
                }
            ],
            "neurotransmittersModulated": "Ácido gama-aminobutírico (GABA)",
            "targetReceptors": "Receptor GABA-A (sítio benzodiazepínico de alta afinidade)",
            "clinicalFunctionInDisorder": "Corrigir o déficit inibitório GABA-A orbitofrontal e na área motora suplementar, destravando imediatamente a alça motora pálido-talâmica para reverter estupor, mutismo, negativismo e rigidez.",
            "remissionWindow": "15 a 40 minutos no teste diagnóstico-terapêutico (queda >50% na BFCRS); consolidação em dias a 1–2 semanas.",
            "mechanism": "Modulação alostérica positiva de alta potência nos receptores GABA-A, corrigindo o déficit inibitório frontal (SMA/OFC/vmPFC) e restabelecendo a alternância excitação/inibição da alça motora estriato-pálido-talâmica.",
            "dosingAndLatency": "Desafio diagnóstico-terapêutico com lorazepam 1–2 mg VO/IM/IV (resposta dramática em 15–40 minutos). Titular conforme resposta clínica até remissão completa dos sinais motores. Se refratário ou na catatonia maligna → ECT imediata; sem resposta a ambos → amantadina ou memantina (antagonistas NMDA).",
            "monitoringAndInteractions": "Monitorar frequência respiratória, hidratação/estado nutricional e sinais vitais (febre/disautonomia indicam catatonia maligna). Não suspender abruptamente após resolução pelo risco de recidiva imediata.",
            "susRenameNote": "SUS / RENAME 2024: Lorazepam 2 mg e diazepam injetável constam no CBAF / rede hospitalar (usar diazepam IV se lorazepam parenteral indisponível).",
        },
        {
            "id": "tipico_catatonia_alerta",
            "name": "⚠ Antipsicótico Típico na Catatonia Ativa (Evitar)",
            "classLabel": "Contraindicado / Alerta Crítico",
            "statusType": "caution_avoid",
            "primaryTargets": ["putamen", "caudate", "gpi"],
            "pathwayEffects": [
                {
                    "pathwayName": "Alça Motora (Déficit GABA-A)",
                    "newActivity": "hypo",
                    "effectLabel": "Bloqueio D2 agudo agrava acinesia, rigidez e travamento motor",
                }
            ],
            "adverseAlerts": [
                {
                    "structureId": "putamen",
                    "severity": "danger",
                    "title": "EVITAR TÍPICOS DE ALTA POTÊNCIA na catatonia ativa",
                    "detail": "Risco elevado de agravamento psicomotor, conversão para catatonia maligna e Síndrome Neuroléptica Maligna (SNM); atenção redobrada à intolerância neuroléptica grave na Encefalite Anti-NMDAR.",
                }
            ],
            "neurotransmittersModulated": "Dopamina (DA — bloqueio deletério na alça motora)",
            "targetReceptors": "Receptor D2 nigroestriatal (antagonismo de alta potência)",
            "clinicalFunctionInDisorder": "NÃO iniciar na catatonia ativa: soma bloqueio D2 motor à alça já travada pelo déficit GABA-A, agravando a acinesia e precipitando catatonia maligna ou Síndrome Neuroléptica Maligna.",
            "remissionWindow": "Agrava o quadro em horas a dias após exposição; só considerar manutenção antipsicótica cautelosa após resolução plena da catatonia.",
            "mechanism": "O antagonismo D2 nigroestriatal intenso reduz abruptamente a atividade da via direta motora já travada pelo déficit GABA-A, somando acinesia dopaminérgica à imobilidade catatônica e precipitando disautonomia maligna.",
            "dosingAndLatency": "Não iniciar antipsicótico típico durante catatonia ativa. Aguardar resolução do episódio com benzodiazepínico/ECT antes de reintroduzir terapia de manutenção de base (preferindo clozapina se catatonia recorrente pós-SNM ou esquizofrenia refratária).",
            "monitoringAndInteractions": "Se houver febre, instabilidade autonômica, diaforese ou elevação de CPK, suspender imediatamente qualquer bloqueador D2, hidratar vigorosamente e acionar protocolo de ECT.",
            "susRenameNote": None,
        },
    ],
    "tei_tod": [
        {
            "id": "fluoxetina_tei",
            "name": "ISRS (Fluoxetina) & Anticonvulsivantes (Divalproato) no TEI",
            "classLabel": "1ª Linha · Transtorno Explosivo Intermitente",
            "statusType": "first_line",
            "primaryTargets": ["raphe", "vmpfc", "ofc", "amygdala"],
            "pathwayEffects": [
                {
                    "pathwayName": "Modulação Serotoninérgica (↓)",
                    "newActivity": "normal",
                    "effectLabel": "Eleva tônus 5-HT inibitório sobre impulsividade reativa",
                },
                {
                    "pathwayName": "Falha de Controle Top-Down",
                    "newActivity": "normal",
                    "effectLabel": "Fortalece freio pré-frontal (vmPFC/OFC) em gatilhos interpessoais",
                },
                {
                    "pathwayName": "Circuito de Ameaça (↑)",
                    "newActivity": "normal",
                    "effectLabel": "Atenua disparo explosivo Amígdala → PAG",
                },
            ],
            "adverseAlerts": [
                {
                    "structureId": "vmpfc",
                    "severity": "warning",
                    "title": "Inibidor potente CYP2D6 & expectativa realista de remissão",
                    "detail": "Fluoxetina eleva níveis plasmáticos e toxicidade de antipsicóticos (ex.: risperidona) se associada! Remissão completa/parcial do TEI ocorre em <50% mesmo com resposta clínica relevante.",
                }
            ],
            "neurotransmittersModulated": "Serotonina (5-HT) e equilíbrio GABA/Na⁺ (anticonvulsivantes)",
            "targetReceptors": "Transportador SERT (ISRS) e canais de sódio/GABA (anticonvulsivantes)",
            "clinicalFunctionInDisorder": "O ISRS eleva o tônus serotoninérgico pré-frontal para conter a impulsividade, enquanto os anticonvulsivantes estabilizam a excitabilidade elétrica neuronal para reduzir a frequência e gravidade das explosões de raiva.",
            "remissionWindow": "ISRS e anticonvulsivantes: redução das explosões a partir de 2 a 4 semanas; ensaio completo em até 12 semanas.",
            "mechanism": "Potenciação da neurotransmissão serotoninérgica a partir dos núcleos da rafe para o córtex orbitofrontal/ventromedial e amígdala (reduzindo disparo defensivo da PAG), associada à estabilização iônica/GABAérgica quando se emprega anticonvulsivante (ex. divalproato).",
            "dosingAndLatency": "Fluoxetina 20–60 mg/dia; redução na frequência e intensidade das explosões de agressividade (escala OAS-M) já observada a partir da semana 2 (66% de melhora vs. 29% placebo em 12 semanas). Combinar com TCC focada em gestão da raiva; divalproato é 2ª linha com evidência menos consistente.",
            "monitoringAndInteractions": "Vigiar interação CYP2D6 (evitar associação descuidada de fluoxetina com risperidona ou tricíclicos sem ajuste) e ativação comportamental inicial em jovens.",
            "susRenameNote": "SUS / RENAME 2024: Fluoxetina 20 mg e ácido valproico/valproato disponíveis no CBAF (UBS e CAPS).",
        },
        {
            "id": "metilfenidato_alfa2",
            "name": "Metilfenidato e Clonidina / Guanfacina (Comorbidade TDAH + TOD)",
            "classLabel": "1ª Linha · Comorbidade TDAH + TOD",
            "statusType": "first_line",
            "primaryTargets": ["vmpfc", "ofc", "acc", "amygdala"],
            "pathwayEffects": [
                {
                    "pathwayName": "Falha de Controle Top-Down",
                    "newActivity": "normal",
                    "effectLabel": "Otimiza catecolaminas pré-frontais (D1/α2A) e autorregulação executiva",
                }
            ],
            "adverseAlerts": [
                {
                    "structureId": "acc",
                    "severity": "warning",
                    "title": "Alerta AACAP: efeito adverso vs. REBOTE VESPERTINO",
                    "detail": "Distinguir irritabilidade genuína induzida pelo pico plasmático (suspender/trocar) do fenômeno de wearing-off / rebote no declínio plasmático da tarde (pode beneficiar-se de pequena dose de liberação imediata ao fim da tarde).",
                }
            ],
            "neurotransmittersModulated": "Dopamina (DA) e Noradrenalina (NA)",
            "targetReceptors": "Transportadores DAT e NET (metilfenidato) e receptor α2A (clonidina/guanfacina)",
            "clinicalFunctionInDisorder": "Tratar o TDAH comórbido fortalecendo o controle executivo e inibitório do CPF (via DAT e NET), reduzindo impulsividade, desatenção, baixa tolerância à frustração e condutas opositivo-desafiadoras.",
            "remissionWindow": "Metilfenidato: minutos a dias (bloqueio direto DAT/NET). Alfa-2 agonistas: 2 a 4 semanas após titulação.",
            "mechanism": "Metilfenidato inibe DAT/NET elevando dopamina e noradrenalina fásica/tônica no córtex pré-frontal; clonidina e guanfacina atuam como agonistas α2A adrenérgicos pós-sinápticos pré-frontais (fortalecendo conexões do DLPFC/ACC) e pré-sinápticos (reduzindo descarga simpática).",
            "dosingAndLatency": "Tratar o TDAH comórbido (presente em 30–50% dos casos de TOD) é a 1ª linha farmacológica e reduz globalmente o comportamento opositor e agressivo; alfa-2 agonistas são adjuvantes úteis (especialmente com tiques). No TOD isolado sem comorbidade, não há fármaco específico indicado (1ª linha = Treinamento Parental / PMT).",
            "monitoringAndInteractions": "Aferir peso, altura, FC e PA periodicamente. Nunca suspender clonidina/guanfacina abruptamente pelo risco de hipertensão rebote.",
            "susRenameNote": None,
        },
    ],
    "tc": [
        {
            "id": "risperidona_tc",
            "name": "Risperidona (Agressividade Grave Refratária — NICE CG158)",
            "classLabel": "2ª Linha · Uso Especializado Restrito",
            "statusType": "second_line",
            "primaryTargets": ["accumbens", "amygdala", "vmpfc", "ofc"],
            "pathwayEffects": [
                {
                    "pathwayName": "Processamento Recompensa/Punição",
                    "newActivity": "normal",
                    "effectLabel": "Atenua descontrole impulsivo/agressivo grave refratário às terapias",
                }
            ],
            "adverseAlerts": [
                {
                    "structureId": "accumbens",
                    "severity": "danger",
                    "title": "Protocolo NICE CG158: iniciar só após falha psicossocial",
                    "detail": "Prescrição apenas por especialista após falha de PMT/MST. Reavaliar obrigatoriamente em 3–4 semanas e SUSPENDER às 6 semanas se sem resposta! Vigiar ganho ponderal/diabetes, prolactina (+10 ng/mL), sonolência (25%) e SEP (6%).",
                }
            ],
            "neurotransmittersModulated": "Dopamina (DA) e Serotonina (5-HT)",
            "targetReceptors": "Receptor D2 e receptor 5-HT2A",
            "clinicalFunctionInDisorder": "Atenuar a agressividade explosiva grave refratária após falha das terapias parentais/familiares (PMT/MST), sem modificar o núcleo de frieza afetiva dos traços callous-unemotional.",
            "remissionWindow": "Reavaliação obrigatória em 3 a 4 semanas; suspender na semana 6 se não houver benefício clínico objetivo.",
            "mechanism": "Antagonismo 5-HT2A/D2 reduz hiper-reatividade subcortical e desinibição comportamental associadas à agressividade explosiva grave refratária, sem tratar diretamente o déficit de empatia afetiva dos traços frios-insensíveis (CU).",
            "dosingAndLatency": "Maior nível de evidência para agressividade severa no Transtorno de Conduta (ensaio clínico de 48 semanas até 1,5 mg/dia com resposta de 71% vs. 22% no placebo, NNT=2). Lítio é alternativa estudada em ensaios clínicos, porém menos usada pelo perfil de segurança. Em traços CU, priorizar intervenção parental (PMT) focada em recompensa.",
            "monitoringAndInteractions": "Controle rigoroso antes e durante o uso: peso, IMC, glicemia, lipídios, prolactina clínica e escala de SEP. Interromper às 6 semanas se ausência de benefício clínico claro.",
            "susRenameNote": "SUS / RENAME 2024: Risperidona disponível via CEAF (avaliação especializada em CAPSi/ambulatório infantojuvenil).",
        }
    ],
    "borderline": [
        {
            "id": "atipico_baixa_dose_tpb",
            "name": "Tratamento Sintoma-Dirigido (ISRS, Atípico Baixa Dose, Estabilizador)",
            "classLabel": "Adjuvante · Alvo Sintomático Limitado",
            "statusType": "adjunct",
            "primaryTargets": ["amygdala", "dlpfc", "acc"],
            "pathwayEffects": [
                {
                    "pathwayName": "Desconexão Frontolímbica (↑ Reatividade)",
                    "newActivity": "normal",
                    "effectLabel": "Atenuação sintomática transitória de hiper-reatividade afetiva e sintomas cognitivo-perceptivos",
                }
            ],
            "adverseAlerts": [
                {
                    "structureId": "amygdala",
                    "severity": "warning",
                    "title": "SEM FÁRMACO APROVADO PELA FDA (1ª Linha = Psicoterapia)",
                    "detail": "DBT, MBT, TFP e GPM são a 1ª linha. Cochrane 2022: certeza de evidência muito baixa a baixa em desfechos primários. Pesar benefícios pontuais (ex.: quetiapina em baixa dose) contra ganho ponderal/risco metabólico e planejar desprescrição (tapering) se ineficaz.",
                }
            ],
            "neurotransmittersModulated": "Serotonina (5-HT), Dopamina (DA) e canais iônicos / Glutamato",
            "targetReceptors": "SERT (ISRS), D2 / 5-HT2A em baixa dose (atípicos) e canais de Na⁺ (estabilizadores)",
            "clinicalFunctionInDisorder": "Sem fármaco aprovado para curar o transtorno, entram como adjuvantes pontuais à psicoterapia: ISRS (ex. fluoxetina, sertralina) para labilidade afetiva/impulsividade (SERT), antipsicóticos em baixa dose (ex. quetiapina, risperidona) para raiva aguda ou sintomas cognitivo-perceptivos transitórios (D2) e estabilizadores do humor (ex. lamotrigina, valproato) para amortecer oscilações impulsivas (canais de sódio).",
            "remissionWindow": "1 a 8 semanas conforme a classe (atípico: dias a 2 sem.; ISRS/estabilizador: 4 a 8 sem.); reavaliação obrigatória em 8 a 12 semanas.",
            "mechanism": "Antagonismo moderado D2/5-HT2A, inibição SERT ou bloqueio de canais de Na⁺ reduz transitoriamente reatividade amigdaliana, impulsividade e sintomas cognitivo-perceptivos sob estresse agudo, sem modificar o curso nuclear do TPB.",
            "dosingAndLatency": "Diretriz APA 2023: uso estritamente limitado no tempo para sintomas cognitivo-perceptivos ou desregulação afetiva grave, diferenciando comorbidades reais (TDM, TEPT, TDAH). Ensaio de 52 semanas com lamotrigina não mostrou superioridade sustentada sobre placebo — evitar polifarmácia crônica.",
            "monitoringAndInteractions": "Monitorar peso, glicemia, lipídios e sonolência; aplicar revisão periódica estruturada com desprescrição programada (tapering) caso não haja ganho claro em 8–12 semanas.",
            "susRenameNote": "SUS / RENAME 2024: Fluoxetina no CBAF e risperidona/quetiapina via CEAF (mediante justificativa/comorbidade ou protocolo regional); base do cuidado no CAPS é psicossocial (PTS).",
        },
        {
            "id": "bzd_tpb_alerta",
            "name": "⚠ Benzodiazepínicos no TPB (Evitar)",
            "classLabel": "Contraindicado / Alerta Crítico",
            "statusType": "caution_avoid",
            "primaryTargets": ["dlpfc", "vmpfc", "ofc", "amygdala"],
            "pathwayEffects": [
                {
                    "pathwayName": "Controle Top-Down DLPFC/ACC ⊣ Amígdala (↓)",
                    "newActivity": "hypo",
                    "effectLabel": "DESINIBIÇÃO PARADOXAL: reduz controle executivo e agrava impulsividade / NSSI",
                }
            ],
            "adverseAlerts": [
                {
                    "structureId": "dlpfc",
                    "severity": "danger",
                    "title": "EVITAR BENZODIAZEPÍNICOS NO TPB",
                    "detail": "Risco elevado de desinibição comportamental (piora de impulsividade, explosões interpessoais e autolesão não suicida [NSSI]), além de dependência física/psicológica e letalidade em overdose mista.",
                }
            ],
            "neurotransmittersModulated": "GABA (sedação cortical pré-frontal deletéria)",
            "targetReceptors": "Sítio benzodiazepínico do receptor GABA-A",
            "clinicalFunctionInDisorder": "NÃO utilizar no TPB: a redução do controle pré-frontal pela sedação GABA-A provoca desinibição paradoxal, agravando impulsividade, agressividade interpessoal e risco de autolesão (NSSI).",
            "remissionWindow": "Desinibição paradoxal pode ocorrer horas após a dose ou ao longo das primeiras semanas; em uso prévio crônico, realizar desmame lento colaborativo.",
            "mechanism": "A sedação cortical pré-frontal induzida pelo agonismo alostérico GABA-A enfraquece ainda mais o controle inibitório top-down sobre impulsos emocionais agudos desencadeados por medo de abandono ou rejeição.",
            "dosingAndLatency": "Evitar início no manejo ambulatorial ou em crises recorrentes de TPB. Seguir rigorosamente as 3 etapas da APA 2023 contra polifarmácia: (1) revisão clínica e diagnóstica diferencial → (2) alvo sintomático específico e temporário → (3) tapering colaborativo planejado.",
            "monitoringAndInteractions": "Se o paciente já faz uso crônico prévio (ex. clonazepam ou diazepam), planejar desmame lento colaborativo aliado ao fortalecimento de habilidades de tolerância ao mal-estar (DBT).",
            "susRenameNote": None,
        },
    ],
    "outros_tp": [
        {
            "id": "comorbidades_outros_tp",
            "name": "Manejo Direcionado a Comorbidades (ISRS / Suporte ao TUS)",
            "classLabel": "Adjuvante · Restrito a Comorbidades",
            "statusType": "adjunct",
            "primaryTargets": ["ofc", "vmpfc", "accumbens", "raphe", "amygdala"],
            "pathwayEffects": [
                {
                    "pathwayName": "Recompensa e Processamento Social",
                    "newActivity": "normal",
                    "effectLabel": "Modulação indireta ao tratar TUS comórbido (no Antissocial: álcool 53%, outras drogas 37%)",
                },
                {
                    "pathwayName": "Sistemas Monoaminérgicos (5-HT / NA)",
                    "newActivity": "normal",
                    "effectLabel": "Apoio sintomático quando há Fobia Social (sobreposta ao Evitativo), TDM ou ansiedade confirmada",
                },
                {
                    "pathwayName": "Eixo HHA e Resposta ao Estresse",
                    "newActivity": "normal",
                    "effectLabel": "Atenuação indireta da hipervigilância e insônia (~50% no Grupo C) em associação psicoterápica",
                },
            ],
            "adverseAlerts": [
                {
                    "structureId": "vmpfc",
                    "severity": "warning",
                    "title": "Nenhum medicamento aprovado para TP Antissocial, TOCP ou demais TPs",
                    "detail": "Base terapêutica é psicoterápica (TCC / Terapia do Esquema no Grupo C, como Evitativo e TOCP; MBT promissora em estudo para Narcisista). Restringir fármacos a comorbidades confirmadas (TUS, depressão, ansiedade/Fobia Social), evitando benzodiazepínicos e polifarmácia.",
                }
            ],
            "neurotransmittersModulated": "Serotonina (5-HT), Noradrenalina (NA) e sistemas do TUS comórbido",
            "targetReceptors": "SERT / NET (em TDM ou Fobia Social comórbidos) ou receptores opioides/NMDA (TUS)",
            "clinicalFunctionInDisorder": "Não existe fármaco modificador dos traços nucleares nos Clusters A, B ou C: os medicamentos entram apenas para tratar comorbidades clínicas confirmadas (depressão, Fobia Social no Evitativo, TUS no Antissocial ou sintomas psicóticos breves no Esquizotípico).",
            "remissionWindow": "4 a 8 semanas para resposta de comorbidades ansiosas/depressivas; acompanhamento longitudinal psicoterápico como base.",
            "mechanism": "Não existe psicofármaco modificador da estrutura de personalidade nos Clusters A, B ou C; o manejo farmacológico atua exclusivamente em comorbidades de eixo clínico (TUS, depressão, transtornos de ansiedade e distúrbios do sono).",
            "dosingAndLatency": "Priorizar TCC e Terapia do Esquema nos transtornos do Cluster C (Evitativo e TOCP) e rastrear sistematicamente comorbidades no Cluster B/A (ex.: TUS, risco psicótico transitório no Esquizotípico e sono ~50%), utilizando a avaliação dimensional (AMPD Secção III / CID-11).",
            "monitoringAndInteractions": "Rigorosa vigilância ao risco de desvio, abuso ou associação perigosa com álcool/drogas no Cluster B, e evitar benzodiazepínicos prolongados na ansiedade crônica do Cluster C.",
            "susRenameNote": "SUS / RENAME 2024: Cuidado longitudinal articulado entre UBS, CAPS e CAPS AD para comorbidades confirmadas (TUS, TDM e transtornos ansiosos).",
        }
    ],
}


def build_and_validate() -> None:
    problems_map = json.loads(PROBLEMS_PATH.read_text(encoding="utf-8"))
    centroids = json.loads(CENTROIDS_PATH.read_text(encoding="utf-8"))

    valid_sids = {k for k in centroids.keys() if k not in ("cortex_glass", "brainstem_ref")}
    submodules_by_id: dict[str, dict[str, Any]] = {}
    for prob in problems_map["problems"]:
        for sub in prob["submodules"]:
            submodules_by_id[sub["id"]] = sub

    assert set(SUBMODULE_INTERVENTIONS.keys()) == set(submodules_by_id.keys()), (
        f"Submodule keys mismatch in interventions: {set(SUBMODULE_INTERVENTIONS.keys()) ^ set(submodules_by_id.keys())}"
    )
    assert set(SUBMODULE_DYSREGULATION.keys()) == set(submodules_by_id.keys()), (
        f"Submodule keys mismatch in dysregulation: {set(SUBMODULE_DYSREGULATION.keys()) ^ set(submodules_by_id.keys())}"
    )

    seen_ids: set[str] = set()
    total_interventions = 0
    total_dysreg = 0
    submodules_out: dict[str, Any] = {}

    for sub_id, sub_meta in submodules_by_id.items():
        sub_structures = set(sub_meta["structures"])
        sub_pathways = {pw["name"] for pw in sub_meta["pathways"]}

        dys_items = SUBMODULE_DYSREGULATION[sub_id]
        assert len(dys_items) >= 2, f"Expected >=2 dysregulation entries in {sub_id}"
        for nt_item in dys_items:
            assert nt_item.get("code") in VALID_NT_CODES, (
                f"Invalid NT code '{nt_item.get('code')}' in {sub_id}"
            )
            assert nt_item.get("direction") in VALID_NT_DIRECTIONS, (
                f"Invalid NT direction '{nt_item.get('direction')}' in {sub_id}"
            )
            for req_nt in ("nt", "directionLabel", "circuitAndRole", "clinicalManifestation"):
                assert isinstance(nt_item.get(req_nt), str) and nt_item[req_nt].strip(), (
                    f"Missing or empty '{req_nt}' in {sub_id}.neurotransmitterDysregulation"
                )
            total_dysreg += 1

        items = SUBMODULE_INTERVENTIONS[sub_id]
        assert len(items) >= 1, f"Empty interventions list in {sub_id}"

        for item in items:
            iid = item["id"]
            assert iid not in seen_ids, f"Duplicate intervention id '{iid}'"
            seen_ids.add(iid)
            assert item["statusType"] in VALID_STATUS_TYPES, (
                f"Invalid statusType '{item['statusType']}' in {iid}"
            )

            for sid in item["primaryTargets"]:
                assert sid in valid_sids, f"Invalid global structure '{sid}' in {iid}.primaryTargets"
                assert sid in sub_structures, (
                    f"Orphan structure '{sid}' in {sub_id}.{iid}.primaryTargets (not in problems_map.json)"
                )

            for pe in item["pathwayEffects"]:
                assert pe["pathwayName"] in sub_pathways, (
                    f"Orphan pathwayName '{pe['pathwayName']}' in {sub_id}.{iid}.pathwayEffects"
                )
                assert pe["newActivity"] in VALID_ACTIVITIES, (
                    f"Invalid newActivity '{pe['newActivity']}' in {sub_id}.{iid}"
                )

            for al in item["adverseAlerts"]:
                sid = al["structureId"]
                assert sid in valid_sids, f"Invalid global structure '{sid}' in {iid}.adverseAlerts"
                assert sid in sub_structures, (
                    f"Orphan alert structure '{sid}' in {sub_id}.{iid}.adverseAlerts (not in problems_map.json)"
                )
                assert al["severity"] in VALID_SEVERITIES, (
                    f"Invalid severity '{al['severity']}' in {sub_id}.{iid}"
                )

            for req_field in (
                "name",
                "classLabel",
                "neurotransmittersModulated",
                "targetReceptors",
                "clinicalFunctionInDisorder",
                "remissionWindow",
                "mechanism",
                "dosingAndLatency",
                "monitoringAndInteractions",
            ):
                assert isinstance(item.get(req_field), str) and item[req_field].strip(), (
                    f"Missing or empty '{req_field}' in {sub_id}.{iid}"
                )
            assert item["susRenameNote"] is None or (
                isinstance(item["susRenameNote"], str) and item["susRenameNote"].strip()
            ), f"Invalid susRenameNote in {sub_id}.{iid}"

            total_interventions += 1

        submodules_out[sub_id] = {
            "neurotransmitterDysregulation": dys_items,
            "interventions": items,
        }

    payload = {
        "version": "1.1",
        "submodules": submodules_out,
    }
    OUT_PATH.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
    print(
        f"Wrote {OUT_PATH} cleanly: {len(submodules_out)} submodules, "
        f"{total_dysreg} NT dysregulation items, {total_interventions} interventions, "
        "0 orphan structures, 0 orphan pathways."
    )


if __name__ == "__main__":
    build_and_validate()
