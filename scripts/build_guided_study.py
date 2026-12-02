"""Generate and validate web/public/data/guided_study.json for Rodada 3.

Creates scientifically rigorous guidedSteps and spoiler-free activeStudyCards for
Problems 1 to 5, plus preparation placeholders for Problem 6 (borderline, antissocial).
Validates 100% alignment against web/public/data/problems_map.json and centroids.json.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[1]
PROBLEMS_PATH = REPO_ROOT / "web" / "public" / "data" / "problems_map.json"
CENTROIDS_PATH = REPO_ROOT / "web" / "public" / "data" / "centroids.json"
OUT_PATH = REPO_ROOT / "web" / "public" / "data" / "guided_study.json"

VMPFC_METHODOLOGICAL_NOTE = (
    "Na literatura neurofuncional, o termo vmPFC frequentemente engloba áreas orbitofrontais mediais/giro reto, "
    "porções pré-frontais ventromediais adjacentes e trechos rostrais/subgenuais do córtex cingulado anterior (ACC). "
    "Neste atlas, adotou-se uma parcelização anatômico-funcional: o vmPFC é definido operacionalmente pela região "
    "Medial Orbitofrontal do CerebrA (integração emocional, decisão e regulação límbica), enquanto o OFC lateral "
    "(Lateral Orbitofrontal) é mantido separado (avaliação de resultados, atualização de expectativas e consequências "
    "das escolhas). O ACC permanece como estrutura integralmente independente e inalterada, evitando dupla contagem "
    "ou divisões arbitrárias de voxels sem fronteira citoarquitetônica confiável na grade de 1 mm e permitindo "
    "estudar suas relações funcionais com o vmPFC de forma clara."
)

# Baseline cards per structure (guarantees rich, spoiler-free hints & fallback coverage)
BASE_STUDY_CARDS: dict[str, dict[str, Any]] = {
    "dlpfc": {
        "promptHint": "Região neocortical da convexidade frontal lateral encarregada de memória de trabalho, controle atencional e modulação executiva top-down.",
        "physiologicalRole": "Coordena funções executivas, planejamento motor-cognitivo, flexibilidade mental e regulação cognitiva das emoções.",
        "forbiddenTerms": ["dorsolateral", "dlpfc"],
    },
    "vmpfc": {
        "promptHint": "Território pré-frontal medial e ventral próximo à linha média, voltado à integração visceroemocional, extinção do medo, valor subjetivo e regulação comportamental.",
        "physiologicalRole": "Integra estados emocionais e somáticos à tomada de decisão, medeia extinção do medo condicionado e aplica freio top-down sobre a amígdala em diálogo com o cíngulo anterior.",
        "forbiddenTerms": ["ventromedial", "vmpfc", "cpfvm", "orbitofrontal", "ofc"],
    },
    "ofc": {
        "promptHint": "Porção basal lateral sobre o teto das órbitas oculares especializada na avaliação de resultados, atualização de expectativas (aprendizagem reversa) e consequências das escolhas.",
        "physiologicalRole": "Codifica o valor esperado de recompensa ou punição e atualiza rapidamente contingências quando os desfechos mudam, orientando escolhas flexíveis.",
        "forbiddenTerms": ["orbitofrontal", "orbital", "ofc", "cof", "ventromedial", "vmpfc"],
    },
    "acc": {
        "promptHint": "Região cortical medial em arco acima do corpo caloso especializada em detecção de erro, conflito cognitivo e saliência emocional.",
        "physiologicalRole": "Monitora conflito de respostas, regula atenção executiva (porção dorsal) e modula dor emocional e afeto visceral (porção subgenual).",
        "forbiddenTerms": ["cingulado", "cca", "acc"],
    },
    "motor_sma": {
        "promptHint": "Faixa neocortical dorsal posterior frontal e medial superior que planeja, inicia e sequencia programas motores voluntários.",
        "physiologicalRole": "Gera comandos motores preparatórios e execução sequencial em alça direta/indireta com putâmen, pálido e tálamo.",
        "forbiddenTerms": ["motora suplementar", "córtex motor", "sma"],
    },
    "insula": {
        "promptHint": "Lobo cortical profundo oculto no sulco lateral, centro da interocepção visceral, consciência corporal, nojo e dor.",
        "physiologicalRole": "Mapeia o estado fisiológico interno (batimentos, respiração, vísceras) integrando sinais autonômicos à rede de saliência.",
        "forbiddenTerms": ["ínsula", "insula", "insular"],
    },
    "hippocampus": {
        "promptHint": "Estrutura arquicortical enrolada no lobo temporal medial essencial para memória episódica contextual e feedback negativo ao eixo do estresse.",
        "physiologicalRole": "Consolida memórias declarativas/espaciais e expressa receptores de glicocorticoides que freiam a liberação hipotalâmica de CRF.",
        "forbiddenTerms": ["hipocampo", "hipocampal"],
    },
    "amygdala": {
        "promptHint": "Complexo nuclear em forma de amêndoa no polo temporal anterior medial responsável por detecção rápida de ameaça e condicionamento de medo.",
        "physiologicalRole": "Atribui saliência emocional imediata a estímulos ambientais, recrutando respostas autonômicas (tronco), endócrinas (eixo HPA) e defensivas.",
        "forbiddenTerms": ["amígdala", "amigdala", "amigdaliana", "amigdalino"],
    },
    "thalamus": {
        "promptHint": "Grande massa diencefálica ovoide pareada que filtra e retransmite fluxos sensório-motores, associativos e límbicos ao neocórtex.",
        "physiologicalRole": "Atua como estação de relé e controle de ganho (gating) nas alças córtico-estriato-pálido-talâmicas.",
        "forbiddenTerms": ["tálamo", "talamo", "talâmico", "thalamus"],
    },
    "caudate": {
        "promptHint": "Núcleo arqueado em forma de C da divisão dorsal do estriado que acompanha o ventrículo lateral e participa do planejamento e hábitos cognitivos.",
        "physiologicalRole": "Recebe aferências associativas pré-frontais para seleção de regras cognitivas, flexibilidade comportamental e automatização de rotinas.",
        "forbiddenTerms": ["caudado", "caudate"],
    },
    "putamen": {
        "promptHint": "Porção lateral lentiforme da divisão dorsal do estriado fortemente conectada ao córtex sensório-motor e automatização motora.",
        "physiologicalRole": "Processa seleção e execução de programas motores aprendidos e hábitos comportamentais em paralelo ao fluxo nigroestriatal.",
        "forbiddenTerms": ["putâmen", "putamen"],
    },
    "accumbens": {
        "promptHint": "Núcleo da base ventral situado na confluência medial do estriado, alvo principal das projeções dopaminérgicas de recompensa e saliência.",
        "physiologicalRole": "Codifica valor hedônico antecipatório, erro de predição de recompensa e saliência motivacional via receptores D1/D2.",
        "forbiddenTerms": ["accumbens", "nac"],
    },
    "gpe": {
        "promptHint": "Segmento pálido lateral que recebe projeções GABAérgicas dos neurônios espinhosos médios D2 para frear a via indireta.",
        "physiologicalRole": "Controla tonicamente o núcleo subtalâmico na via indireta dos gânglios da base, permitindo supressão seletiva de ações concorrentes.",
        "forbiddenTerms": ["pálido externo", "palido externo", "gpe"],
    },
    "gpi": {
        "promptHint": "Segmento pálido medial que constitui a principal via de saída inibitória GABAérgica tônica em direção aos núcleos talâmicos.",
        "physiologicalRole": "Mantém freio inibitório basal sobre o tálamo; quando inibido pela via direta, desinibe programas corticais selecionados.",
        "forbiddenTerms": ["pálido interno", "palido interno", "gpi"],
    },
    "vep": {
        "promptHint": "Estação de saída límbica ventral aos segmentos pálidos clássicos que traduz sinais de recompensa do estriado ventral em ação motora.",
        "physiologicalRole": "Integra aferências do estriado ventral e projeta para tálamo mediodorsal e tronco mesencefálico regulando motivação e vigor.",
        "forbiddenTerms": ["pálido ventral", "palido ventral", "vep"],
    },
    "stn": {
        "promptHint": "Pequeno núcleo diencefálico biconvexo, único componente puramente glutamatérgico intrínseco dos gânglios da base.",
        "physiologicalRole": "Fornece excitação rápida sobre a saída palidal (via indireta e hiperdireta), aplicando freio global para interromper ações ou pensamentos.",
        "forbiddenTerms": ["subtalâmico", "subtalamico", "stn"],
    },
    "snc": {
        "promptHint": "Lâmina mesencefálica pigmentada por neuromelanina (grupo A9) cujos neurônios dopaminérgicos inervam maciçamente o estriado dorsal.",
        "physiologicalRole": "Modula a excitabilidade das vias direta (D1) e indireta (D2) no estriado dorsal para iniciação e fluidez motora.",
        "forbiddenTerms": ["substância negra", "substancia negra", "compacta", "snc"],
    },
    "snr": {
        "promptHint": "Divisão ventral mesencefálica rica em GABA que atua em paralelo ao segmento palidal interno como porta de saída dos gânglios da base.",
        "physiologicalRole": "Exerce controle inibitório tônico sobre o tálamo e colículo superior em alças oculomotoras, executivas e orbitofrontais.",
        "forbiddenTerms": ["substância negra", "substancia negra", "reticulata", "snr"],
    },
    "vta": {
        "promptHint": "Núcleo paramediano do mesencéfalo ventral (grupo A10) que origina simultaneamente feixes dopaminérgicos para estriado ventral e córtex frontal.",
        "physiologicalRole": "Sinaliza erro de predição de recompensa e saliência motivacional via projeções mesolímbica e mesocortical.",
        "forbiddenTerms": ["tegmentar ventral", "vta", "atv"],
    },
    "exa": {
        "promptHint": "Contínuo subcortical que engloba núcleos do leito da estria terminal, mediando ansiedade sustentada e disforia por estresse.",
        "physiologicalRole": "Integra CRF, dinorfina (receptor κ) e noradrenalina para sustentar respostas prolongadas de ameaça e afeto negativo.",
        "forbiddenTerms": ["amígdala estendida", "amigdala estendida", "bnst", "exa"],
    },
    "hypothalamus": {
        "promptHint": "Região diencefálica ventral ao tálamo que comanda homeostase, ritmos circadianos, peptídeos CRF/AVP e freio dopaminérgico TIDA.",
        "physiologicalRole": "Coordena o eixo hipotálamo-hipófise-adrenal (núcleo paraventricular) e a secreção tuberoinfundibular (núcleo arqueado).",
        "forbiddenTerms": ["hipotálamo", "hipotalamo", "hipotalâmico"],
    },
    "pituitary": {
        "promptHint": "Glândula endócrina na sela túrcica ligada por haste ao diencéfalo, responsável por secretar ACTH e prolactina.",
        "physiologicalRole": "Libera ACTH em resposta ao CRF e tem lactótrofos tonicamente freados por dopamina tuberoinfundibular (via receptores D2).",
        "forbiddenTerms": ["hipófise", "hipofise", "pituitária", "pituitaria"],
    },
    "raphe": {
        "promptHint": "Conjunto de núcleos ao longo da linha média do tronco encefálico que representa a principal fonte cerebral de serotonina (5-HT).",
        "physiologicalRole": "Projeta serotonina difusamente para córtex pré-frontal, sistema límbico e tronco, modulando humor, ansiedade, dor e impulsividade.",
        "forbiddenTerms": ["rafe", "raphe"],
    },
    "lc": {
        "promptHint": "Pequeno núcleo pontino dorsal azulado bilateral, principal origem das projeções noradrenérgicas (NA) centrais para todo o neuroeixo.",
        "physiologicalRole": "Regula vigília, atenção seletiva ao perigo, resposta simpática de alerta e modulação descendente da dor.",
        "forbiddenTerms": ["locus coeruleus", "coeruleus"],
    },
    "pag": {
        "promptHint": "Substância cinzenta que circunda o aqueduto cerebral no mesencéfalo, efetora de respostas defensivas primitivas, congelamento e analgesia.",
        "physiologicalRole": "Executa respostas rápidas de luta/fuga, imobilidade e modulação descendente de dor sob comando límbico.",
        "forbiddenTerms": ["periaquedutal", "pag"],
    },
    "lateral_ventricles": {
        "promptHint": "Par de amplas cavidades liquóricas telencefálicas em formato de C (cornos frontal, temporal e occipital) cuja dilatação é o achado estrutural mais replicado em neuroimagem de psicoses crônicas.",
        "physiologicalRole": "Produz e armazena líquido cefalorraquidiano (LCR) nos plexos coroides, drenando para a cavidade diencefálica mediana através dos forames interventriculares de Monro.",
        "forbiddenTerms": ["ventrículo", "ventriculo", "ventricular", "ventrículos", "ventriculos", "laterais"],
    },
    "third_ventricle": {
        "promptHint": "Estreita fenda liquórica mediana situada no diencéfalo entre os dois tálamos e acima do eixo hipotalâmico, comunicando as cavidades telencefálicas ao mesencéfalo.",
        "physiologicalRole": "Conduz o LCR vindo dos forames de Monro até a transição mesencefálica, banhando estruturas circunventriculares e núcleos hipotalâmicos neuroendócrinos.",
        "forbiddenTerms": ["ventrículo", "ventriculo", "ventricular", "terceiro", "3º"],
    },
    "fourth_ventricle": {
        "promptHint": "Cavidade liquórica romboide infratentorial situada entre ponte/bulbo anteriormente e cerebelo posteriormente, precedida pelo estreito canal mesencefálico cercado pela substância cinzenta periaquedutal.",
        "physiologicalRole": "Recebe o LCR mesencefálico e o direciona ao espaço subaracnóideo pelas aberturas de Luschka e Magendie, margeando núcleos monoaminérgicos do assoalho pontino (como o locus coeruleus).",
        "forbiddenTerms": ["ventrículo", "ventriculo", "ventricular", "quarto", "4º", "aqueduto"],
    },
}


# Per-submodule curated overrides matching Rodada 3 clinical scripts
SUBMODULE_CARD_DETAILS: dict[str, dict[str, dict[str, str]]] = {
    "tag": {
        "amygdala": {
            "promptHint": "Núcleo temporal medial cujo subnúcleo central (CeA) amplifica sinais de incerteza e ameaça, sustentando apreensão contínua.",
            "disorderAlteration": "Hiper-reatividade do núcleo central (CeA) gera estado sustentado de hipervigilância, preocupação antecipatória e ativação autonômica.",
            "biomarkerOrImaging": "fMRI mostra hiperativação amigdaliana diante de estímulos ambíguos e menor acoplamento funcional negativo com CPFvm.",
            "alteration": "O núcleo central da amígdala (CeA) torna-se hiper-reativo a estímulos ambíguos e imprevisíveis, disparando respostas de alerta crônicas e flutuantes mesmo sem perigo imediato, além de excitar o eixo HPA e o locus coeruleus.",
            "everydayExample": "No funcionamento normal, se o telefone toca tarde da noite, a amígdala dispara um susto rápido, mas desliga assim que você confirma que está tudo bem. No TAG, mesmo sem o telefone tocar, a simples possibilidade de algo dar errado mantém o alarme aceso em modo contínuo.",
            "clinicalSymptoms": "Ansiedade flutuante persistente, hipervigilância, sensação constante de estar 'no limite' ou com os 'nervos à flor da pele' e sobressalto exagerado.",
            "mediatorsAndFindings": "↑ Glutamato / Mioinositol na amígdala + ↓ GABA; polimorfismos de NPY (rs5574) e SLC6A4 associados à hiperativação em fMRI diante de incerteza.",
        },
        "vmpfc": {
            "promptHint": "Território pré-frontal medial e ventral próximo à linha média que perde eficiência no freio inibitório sobre o detector límbico de ameaça.",
            "disorderAlteration": "Hipofunção reduz o tônus inibitório GABAérgico frente ao aumento glutamatérgico, falhando em aplicar o freio top-down na ameaça e na extinção do medo.",
            "biomarkerOrImaging": "Conectividade funcional reduzida CPFvm–amígdala em fMRI em repouso e tarefas de extinção do medo.",
            "alteration": "Redução da eficiência regulatória top-down do córtex pré-frontal ventromedial (CPFvm) compromete a contextualização do risco real e a extinção do medo, deixando o alarme amigdaliano sem freio eficaz.",
            "everydayExample": "Ao lembrar de uma conta apertada no fim do mês, o CPF normal analisa o saldo, cria um plano e acalma a amígdala ('está resolvido'). No TAG, mesmo após conferir os números, o CPFvm falha em sustentar esse freio e a mente continua presa na ameaça.",
            "clinicalSymptoms": "Incapacidade de 'desligar' o estado de alerta após esclarecimento racional, preocupação antecipatória persistente e comportamentos sutis de checagem ou busca de reasseguramento.",
            "mediatorsAndFindings": "Falha inibitória GABAérgica / 5-HT no eixo CPFvm–Amígdala; menor acoplamento funcional negativo em fMRI e resposta terapêutica gradual com ISRS/IRSN (4–8 semanas).",
        },
        "dlpfc": {
            "promptHint": "Córtex frontal lateral executivo envolvido na memória de trabalho e na tentativa falha de controlar a alça cognitiva da preocupação.",
            "disorderAlteration": "Recrutamento ineficiente do controle executivo favorece ruminação ansiosa crônica na alça córtico-estriato-talâmica da preocupação.",
            "biomarkerOrImaging": "Desbalanço excitatório/inibitório pré-frontal com redução relativa da supressão cognitiva de estímulos ansiogênicos.",
            "alteration": "Falha no controle executivo top-down do córtex pré-frontal dorsolateral (CPFdl) e hiperativação da alça da preocupação (CPFdl → Caudado → Tálamo → CPFdl), mantendo cadeias verbais repetitivas de 'e se...?' diante da intolerância à incerteza.",
            "everydayExample": "No dia a dia saudável, após organizar uma pendência, o CPFdl muda o foco atencional para a próxima tarefa. No TAG, o CPFdl não encerra a alça: o pensamento salta em cadeia ('e se atrasar? e se surgir outro gasto?') gerando reler mensagens e procrastinação.",
            "clinicalSymptoms": "Preocupações migratórias incontroláveis (finanças, saúde, trabalho, família), dificuldade de concentração ('branco' na mente), indecisão e irritabilidade por sobrecarga cognitiva.",
            "mediatorsAndFindings": "Desbalanço Glutamato/GABA no circuito pré-frontal-estriatal; bloqueio do SERT por ISRS/IRSN restaura progressivamente a eficiência executiva top-down.",
        },
        "acc": {
            "promptHint": "Arco cortical medial acima do corpo caloso especializado em detectar conflito cognitivo e incerteza ameaçadora.",
            "disorderAlteration": "Hipermonitoramento de erro e incerteza contribui para vigilância ameaçadora e incapacidade de tolerar ambiguidade.",
            "biomarkerOrImaging": "Alterações na ativação do CCA rostral/dorsal durante tarefas de conflito emocional em fMRI.",
            "alteration": "O córtex cingulado anterior (ACC) mantém sinalização amplificada de conflito e monitoramento diante da incerteza, reforçando a percepção de ameaça pendente em paralelo à falha de extinção do CPFvm.",
            "everydayExample": "Em uma situação cotidiana ambígua (como aguardar o resultado de um exame de rotina), o ACC normal registra apenas espera neutra. No TAG, o ACC sinaliza erro ou perigo contínuo até haver certeza absoluta.",
            "clinicalSymptoms": "Intolerância à incerteza, dúvida persistente, hipervigilância cognitiva e necessidade frequente de checagem ou confirmação externa.",
            "mediatorsAndFindings": "Alteração de ativação em fMRI do ACC dorsal/rostral durante conflito emocional e redução da modulação GABAérgica/5-HT frontolímbica.",
        },
        "hippocampus": {
            "promptHint": "Estrutura arquicortical temporal medial que normalmente freia o eixo neuroendócrino do estresse, mas perde eficiência sob hipercortisolemia.",
            "disorderAlteration": "Embora normalmente freie o eixo do estresse, na ansiedade crônica perde eficiência na contextualização de segurança.",
            "biomarkerOrImaging": "Redução discreta da modulação contextual frente à ativação adrenocortical prolongada.",
            "alteration": "Embora o hipocampo normalmente exerça feedback negativo supressor sobre o eixo HPA via receptores de glicocorticoides, no TAG a hiperativação amigdaliana vence esse freio e o cortisol sustentado enfraquece a plasticidade hipocampal.",
            "everydayExample": "Normalmente o hipocampo contextualiza que você está seguro em casa e ajuda a desligar o estresse após um susto. No TAG, esse freio contextual falha e a exposição crônica ao cortisol prejudica a consolidação da atenção e da memória recente.",
            "clinicalSymptoms": "Queixas de esquecimento no trabalho, dificuldade de fixar leitura/aulas ('mente dispersa') e manutenção do estado de alerta mesmo em ambientes seguros.",
            "mediatorsAndFindings": "Cortisol elevado cronicamente reduz neuroplasticidade/BDNF hipocampal, enfraquecendo o freio sobre o núcleo paraventricular e associando-se à erosão acelerada de telômeros.",
        },
        "hypothalamus": {
            "promptHint": "Centro diencefálico cujo núcleo paraventricular secreta CRF e vasopressina (AVP) sob estímulo límbico sustentado.",
            "disorderAlteration": "Estimulação amigdaliana persistente sobre o núcleo paraventricular eleva CRF e vasopressina (AVP), mantendo alerta endócrino.",
            "biomarkerOrImaging": "Hiperatividade do eixo HPA (↑CRF/AVP e resposta alterada de cortisol ao despertar).",
            "alteration": "Estimulado continuamente pela amígdala hiper-reativa, o núcleo paraventricular do hipotálamo secreta CRF em sinergia com vasopressina (AVP), mantendo o eixo HPA ativo como se houvesse ameaça física crônica.",
            "everydayExample": "Esse eixo deveria ligar apenas em emergências agudas — como frear o carro para evitar uma batida — e desligar minutos depois. No TAG, preocupações cotidianas mantêm o comando hipotalâmico ativo por meses mesmo durante repouso ou sono.",
            "clinicalSymptoms": "Insônia (dificuldade para iniciar ou manter sono reparador), fadiga fácil, cansaço matinal e desregulação neurovegetativa persistente.",
            "mediatorsAndFindings": "↑ CRF + ↑ AVP (vasopressina atuando em sinergia para impedir o desligamento do eixo HPA), sustentando hipercortisolemia e sobrecarga alostática.",
        },
        "pituitary": {
            "promptHint": "Glândula endócrina selar que amplifica a secreção de ACTH sob comando sinérgico de CRF e vasopressina (AVP).",
            "disorderAlteration": "Secreção acentuada de ACTH em resposta ao CRF hipotalâmico sustenta hipercortisolismo flutuante e sintomas somáticos de estresse.",
            "biomarkerOrImaging": "Elevação de ACTH e cortisol livre associados à sobrecarga alostática.",
            "alteration": "A adeno-hipófise responde à ação sinérgica de CRF + AVP com liberação sustentada de ACTH para o córtex adrenal, dificultando a supressão do eixo HPA durante o estresse crônico.",
            "everydayExample": "Em vez de liberar apenas um pico breve de ACTH durante um imprevisto pontual, a hipófise mantém estímulo adrenocortical crônico enquanto o paciente permanece sentado trabalhando ou tentando dormir.",
            "clinicalSymptoms": "Cansaço contínuo, sono leve e fragmentado, sensação de exaustão física ao acordar e vulnerabilidade a sintomas somáticos de estresse crônico.",
            "mediatorsAndFindings": "Sinergia CRF + AVP na hipófise anterior → ↑ ACTH → ↑ Cortisol sustentado (e elevação de cortisol salivar em portadores do alelo S de SLC6A4 expostos a estresse).",
        },
        "lc": {
            "promptHint": "Núcleo noradrenérgico pontino dorsal responsável pela descarga simpática de alerta e sintomas autonômicos periféricos.",
            "disorderAlteration": "Hiperexcitabilidade noradrenérgica (↑NA) sustenta taquicardia, sudorese, tensão muscular e sobressalto exagerado.",
            "biomarkerOrImaging": "Sensibilização noradrenérgica periférica e central com menor variabilidade da frequência cardíaca (VFC).",
            "alteration": "O locus coeruleus aumenta o disparo noradrenérgico (↑NA) sob comando da amígdala hiper-reativa, amplificando o tônus simpático central e periférico de forma prolongada.",
            "everydayExample": "A descarga noradrenérgica prepara o corpo para reagir a uma freada brusca no trânsito. No TAG, esse disparo permanece elevado em situações banais, mantendo músculos e sistema autonômico em prontidão constante.",
            "clinicalSymptoms": "Tensão muscular crônica (nuca, ombros, mandíbula e cefaleia tensional), inquietação motora, palpitações, sudorese, tremores, boca seca e sintomas gastrointestinais (náuseas, epigastralgia, diarreia).",
            "mediatorsAndFindings": "↑ Noradrenalina (NA) / hiperatividade simpática com redução da variabilidade da frequência cardíaca (VFC); modulável por IRSN e agentes GABAérgicos (ex.: pregabalina).",
        },
        "insula": {
            "promptHint": "Córtex profundo no sulco lateral que lê os estados viscerais internos e os amplifica no transtorno ansioso.",
            "disorderAlteration": "Hiper-reatividade anterior converte sinais viscerais sutis (palpitações, aperto torácico) em percepção consciente de catástrofe somática.",
            "biomarkerOrImaging": "Hiperativação da ínsula anterior em fMRI associada a polimorfismos de SLC6A4 / 5-HTTLPR.",
            "alteration": "A ínsula anterior torna-se hiper-reativa aos sinais interoceptivos do próprio corpo, amplificando sensações viscerais leves e retroalimentando a amígdala com um sinal consciente de alarme somático.",
            "everydayExample": "Em um organismo equilibrado, sentir o coração acelerar após subir escadas ou o ombro tenso no fim do dia é logo ignorado. No TAG, a ínsula amplifica esse aperto no peito, tontura ou desconforto gástrico ('algo sério está acontecendo comigo').",
            "clinicalSymptoms": "Predomínio de queixas físicas na consulta inicial (dor cervical, cefaleia tensional, tontura, aperto epigástrico, palpitações) que frequentemente levam o paciente primeiro à UBS/clínico.",
            "mediatorsAndFindings": "Hiper-reatividade interoceptiva em fMRI modulada por SLC6A4 (5-HTTLPR-rs25531); impõe diagnóstico diferencial cuidadoso contra causas orgânicas (hipertireoidismo, arritmias, anemia).",
        },
        "raphe": {
            "promptHint": "Núcleos serotoninérgicos medianos do tronco cujo déficit modulador reduz a filtragem do estresse crônico.",
            "disorderAlteration": "Tônus serotoninérgico (↓5-HT) insuficiente reduz a modulação calmante sobre amígdala, ínsula e córtex pré-frontal.",
            "biomarkerOrImaging": "Polimorfismos no transportador de serotonina (SLC6A4/5-HTTLPR) e resposta terapêutica a ISRS/buspirona.",
            "alteration": "A redução do tônus serotoninérgico (↓5-HT) originado nos núcleos da rafe diminui a filtragem moduladora sobre a amígdala, a ínsula anterior e o córtex pré-frontal diante de estressores prolongados.",
            "everydayExample": "Normalmente, a modulação 5-HT ajuda o cérebro a amortecer aborrecimentos diários e encerrar reações corporais de estresse. Com o tônus serotoninérgico reduzido, pequenos desconfortos emocionais ou físicos desencadeiam apreensão prolongada.",
            "clinicalSymptoms": "Vulnerabilidade a estresse crônico, humor apreensivo/irritável e amplificação conjunta de preocupação psíquica e queixas somáticas.",
            "mediatorsAndFindings": "↓ 5-HT / variantes do SERT (SLC6A4 / 5-HTTLPR-rs25531; alelo S interage com trauma infantil elevando cortisol salivar); alvo direto dos ISRS/IRSN (1ª linha) e buspirona.",
        },
        "thalamus": {
            "promptHint": "Relé diencefálico que retransmite o circuito excitatório da preocupação entre estriado dorsal e córtex frontal.",
            "disorderAlteration": "Participa como relé excitatório da alça da preocupação conectando estriado dorsal ao córtex pré-frontal dorsolateral.",
            "biomarkerOrImaging": "Hipermetabolismo relativo no circuito tálamo-frontal durante preocupação induzida.",
            "alteration": "Atua como estação de retransmissão e ganho dentro da alça da preocupação (CPFdl → Caudado → Tálamo → CPFdl), mantendo a retroalimentação excitatória de pensamentos verbais repetitivos e sinais sensório-motores à amígdala.",
            "everydayExample": "Quando um problema está encerrado, o filtro talâmico reduz a passagem daquele sinal ao córtex executivo. No TAG, a alça permanece aberta e retroalimentando cenários de preocupação sem conseguir filtrar estímulos neutros.",
            "clinicalSymptoms": "Dificuldade de desviar o foco mental de preocupações cotidianas, hiperalerta a ruídos/ambientes incertos e fadiga mental ao final do dia.",
            "mediatorsAndFindings": "Aumento de conectividade/metabolismo tálamo-frontal em tarefas de preocupação; redução indireta da transmissão excitatória por moduladores α2δ (pregabalina) e ISRS.",
        },
        "caudate": {
            "promptHint": "Núcleo dorsal arqueado do estriado que mantém o ciclo verbal repetitivo da preocupação na alça pré-frontal.",
            "disorderAlteration": "Sustenta o ciclo cognitivo repetitivo da preocupação excessiva dentro da alça fronto-estriato-tálamo-cortical.",
            "biomarkerOrImaging": "Aumento de conectividade estriado-pré-frontal correlacionado ao escore de preocupação (PSWQ).",
            "alteration": "Integrado à alça córtico-estriato-tálamo-cortical associativa com o CPFdl e o tálamo, o núcleo caudado automatiza e sustenta o ciclo cognitivo repetitivo da preocupação e das rotinas de checagem.",
            "everydayExample": "Após conferir um boleto ou mensagem uma vez, o estriado normal encerra a rotina e passa adiante. No TAG, a alça fronto-estriatal mantém a rotina mental em loop, impulsionando releituras e checagens sutis.",
            "clinicalSymptoms": "Preocupação crônica repetitiva, ruminação antecipatória em cadeia ('e se...') e hábitos sutis de segurança ou procrastinação por medo de errar.",
            "mediatorsAndFindings": "Hiperconectividade funcional CPFdl–Caudado correlacionada à gravidade da preocupação (PSWQ) e sensível à restauração serotonérgica crônica.",
        },
    },
    "toc": {
        "ofc": {
            "promptHint": "Superfície cortical basal lateral acima das órbitas que, no transtorno obsessivo, fica hipermetabólica e dispara sinal persistente de erro e rigidez de contingência.",
            "alteration": 'Hipermetabolismo e hiperativação basal que se intensificam durante a exposição a gatilhos obsessivos, operando como um "detector de erro e perigo" hipersensível.',
            "everydayExample": 'No normal, o COF avalia que a mão já foi lavada ou a porta já foi trancada e encerra o alerta. No TOC, o COF continua emitindo o sinal de "risco não resolvido", disparando a via direta da alça CSTC.',
            "clinicalSymptoms": "Obsessões recorrentes e intrusivas (contaminação, medo de causar dano, simetria, escrúpulos morais/religiosos), dúvida patológica e necessidade de verificação ou neutralização.",
            "mediatorsAndFindings": "Hiperatividade glutamatérgica excitatória em direção ao estriado e déficit de modulação serotoninérgica (5-HT); normaliza parcialmente após resposta a ISRS em doses altas ou TCC/EPR.",
            "disorderAlteration": "Hipermetabolismo no OFC lateral dispara detecção aberrante de erro ('algo não está certo'), alimentando obsessões e projeções glutamatérgicas excitatórias para o estriado na via direta CSTC.",
            "biomarkerOrImaging": "Achado clássico de FDG-PET: hipermetabolismo orbitofrontal lateral reversível após ISRS em altas doses ou TCC/EPR.",
        },
        "vmpfc": {
            "promptHint": "Face cortical medial e ventral que falha na extinção de sinais de ameaça e na modulação afetiva do risco no transtorno obsessivo.",
            "alteration": "Opera em conjunto com o COF na valoração afetiva de risco e falha na sustentação do sinal de segurança após a verificação, mantendo o alerta visceral aberto; é recrutado na aprendizagem inibitória durante a EPR.",
            "everydayExample": "No normal, após conferir que a porta está trancada ou o gás fechado, o CPF ventromedial consolida a memória de segurança e desliga a angústia. No TOC, esse sinal de segurança não se sustenta, mantendo a dúvida patológica até que a EPR fortaleça novas conexões inibitórias.",
            "clinicalSymptoms": "Persistência da angústia frente a pensamentos intrusivos de dano ou falha moral/religiosa, necessidade de rituais mentais de neutralização e intolerância ao risco residual.",
            "mediatorsAndFindings": "Déficit na sinalização pré-frontal de extinção e modulação serotoninérgica (5-HT); fortalecido pela Exposição e Prevenção de Resposta (EPR) e por ISRS em doses elevadas.",
            "disorderAlteration": "Acompanha o cíngulo anterior na avaliação afetiva distorcida do perigo e dificuldade de extinção segura durante exposição a gatilhos.",
            "biomarkerOrImaging": "Alterações funcionais em fMRI durante tarefas de extinção de condicionamento e evocação de segurança.",
        },
        "acc": {
            "alteration": "Hiperativação na detecção de conflitos e monitoramento de erros, amplificando o desconforto emocional e a urgência diante de qualquer imperfeição ou ambiguidade.",
            "everydayExample": 'Ao digitar um e-mail simples, você revisa uma vez e envia tranquilo. No TOC, o CCA dispara um sinal constante de "algo está errado ou fora do lugar", levando a reler e reescrever a mesma frase dezenas de vezes.',
            "clinicalSymptoms": 'Angústia intensa associada às obsessões, perfeccionismo rígido, lentidão obsessiva e sensação subjetiva de incompletude ("ainda não está certo").',
            "mediatorsAndFindings": "Integra o polo cortical da alça CSTC junto ao COF; recebe modulação serotoninérgica dos núcleos da rafe e sinalização glutamatérgica excitatória.",
            "disorderAlteration": "Monitoramento exagerado de conflito e erro amplifica o senso urgente de risco, desconforto e incompletude.",
            "biomarkerOrImaging": "ERN (Error-Related Negativity) ampliada no EEG e hiperatividade em PET/fMRI.",
        },
        "caudate": {
            "alteration": 'Hiperatividade e falha na função de "filtro" cognitivo, permitindo que pensamentos intrusivos banais atravessem para a consciência como urgências prioritárias.',
            "everydayExample": "O cérebro humano gera dezenas de pensamentos estranhos por dia, e o núcleo caudado filtra e descarta 99% deles automaticamente. No TOC, esse filtro falha: um pensamento intrusivo fica preso em loop e exige uma resposta ritualística para ser encerrado.",
            "clinicalSymptoms": 'Intrusão persistente de pensamentos, imagens ou ânsias (urges) indesejadas e dificuldade extrema de "desengajar" a mente de uma ideia obsessiva.',
            "mediatorsAndFindings": "Principal porta de entrada estriatal da alça CSTC cognitiva; apresenta hiperatividade glutamatérgica (gene candidato SLC1A1/EAAT3) e hiper-responsividade dopaminérgica.",
            "disorderAlteration": "Recebe excesso de glutamato fronto-orbitofrontal (associado ao transportador EAAT3 / gene SLC1A1), disparando a via direta CSTC.",
            "biomarkerOrImaging": "Hipermetabolismo da cabeça do caudado no FDG-PET e associação genética com SLC1A1 (EAAT3).",
        },
        "putamen": {
            "alteration": "Hiperengajamento na formação e execução de rotinas motoras repetitivas, consolidando os rituais compulsivos como hábitos automáticos difíceis de interromper.",
            "everydayExample": "Amarrar o cadarço é uma rotina motora automática que começa e termina sem esforço. No TOC, o putâmen transforma atos como lavar as mãos, tocar objetos ou alinhar itens em sequências motoras rígidas e repetitivas.",
            "clinicalSymptoms": "Compulsões motoras visíveis (lavagem excessiva, checagem de fechaduras/gás, ordenação simétrica, rituais de toque ou repetição) e fenômenos sensoriais pré-motores.",
            "mediatorsAndFindings": "Hiperatividade da via direta sobre a indireta; vulnerável à disfunção dopaminérgica e a mecanismos autoimunes contra interneurônios colinérgicos estriatais nos quadros pediátricos PANDAS/PANS.",
            "disorderAlteration": "Integra a consolidação de sequências motoras repetitivas e hábitos compulsivos automatizados.",
            "biomarkerOrImaging": "Hiperconectividade estriato-cortical motora e aumento volumétrico relativo em subgrupos crônicos.",
        },
        "gpi": {
            "alteration": "Sofre inibição excessiva pela via direta hiperativa do estriado, perdendo sua capacidade fisiológica de manter o tálamo freado.",
            "everydayExample": "O GPi funciona como um portão fechado que impede impulsos desnecessários de chegarem ao córtex. No TOC, a via direta escancara esse portão antes da hora e o mantém aberto, deixando o circuito girando sem freio.",
            "clinicalSymptoms": 'Incapacidade de interromper um ritual depois de iniciado e sensação de ser "compelido" a completar a sequência até o fim.',
            "mediatorsAndFindings": "Núcleo de saída GABAérgico dos gânglios da base; sua hiperinibição (via direta) libera o tálamo para reexcitar continuamente o COF e o CCA.",
            "disorderAlteration": "Na via direta hiperativa, recebe inibição GABAérgica excessiva do estriado, deixando de frear o relé talâmico.",
            "biomarkerOrImaging": "Fluxo diminuído na saída pálido-talâmica dentro do modelo funcional de alça CSTC.",
        },
        "snr": {
            "alteration": "Assim como o GPi, sofre inibição excessiva pela via direta estriatal, contribuindo para a desinibição talâmica e a perpetuação de rotinas cognitivas e motoras rígidas.",
            "everydayExample": "Em conjunto com o GPi, a SNr filtra quais programas motores e cognitivos podem ser liberados ao tálamo. No TOC, esse filtro fica frouxo para as alças fronto-estriatais associadas às obsessões.",
            "clinicalSymptoms": "Rigidez comportamental, rituais de olhar/movimento e dificuldade de alternar o foco de atenção para fora do tema obsessivo.",
            "mediatorsAndFindings": "Via de saída GABAérgica dos gânglios da base para o tálamo, modulada pelo equilíbrio entre receptores dopaminérgicos D1 (via direta) e D2 (via indireta).",
            "disorderAlteration": "Opera em paralelo ao segmento interno pálido na desinibição da saída talâmico-orbitofrontal.",
            "biomarkerOrImaging": "Participação funcional na via direta excitatória em modelos neurocircuitais de CSTC.",
        },
        "thalamus": {
            "alteration": "Fica desinibido pela hiperatividade da via direta (GPi/SNr suprimidos) e dispara continuamente de volta para o COF e o CCA, fechando o ciclo vicioso da alça CSTC.",
            "everydayExample": "O tálamo funciona como a estação retransmissora que devolve ao córtex a confirmação de que uma ação foi concluída. No TOC, ele funciona como um eco preso em repetição, reenviando sem parar o sinal de alerta ao córtex frontal.",
            "clinicalSymptoms": 'Pensamentos intrusivos persistentes que "voltam à mente" segundos após terem sido neutralizados, consumindo mais de 1 hora por dia.',
            "mediatorsAndFindings": "Projeções tálamo-corticais glutamatérgicas excitatórias hiperativas fecham o loop de retroalimentação positiva com o COF e o CCA.",
            "disorderAlteration": "Fica desinibido e retroalimenta continuamente o córtex orbitofrontal e cingulado, fechando o ciclo obsessão-compulsão.",
            "biomarkerOrImaging": "PET demonstra normalização do hipermetabolismo tálamo-orbitofrontal após tratamento eficaz.",
        },
        "gpe": {
            "alteration": "Hipoatividade relativa dentro da via indireta (inibitória), enfraquecendo o circuito responsável por pausar e encerrar comportamentos e pensamentos repetitivos.",
            "everydayExample": 'Quando você confere que o fogão está desligado, o GPe participa da cadeia de freio que encerra a ação. No TOC, a hipofunção dessa rota impede o "sinal de encerramento", fazendo a dúvida recomeçar do zero.',
            "clinicalSymptoms": "Repetição exaustiva do mesmo comportamento de verificação ou limpeza sem atingir sensação de alívio duradouro.",
            "mediatorsAndFindings": "Estação intermediária GABAérgica da via indireta (Estriado → GPe → STN → GPi), subjugada pela hiperatividade da via direta no TOC.",
            "disorderAlteration": "Insuficiência da via indireta compromete a modulação inibitória necessária para encerrar o ritual motor/cognitivo.",
            "biomarkerOrImaging": "Desbalanço funcional entre vias direta (excitatória) e indireta (inibitória) na neuroimagem funcional.",
        },
        "stn": {
            "alteration": 'Redução da ativação excitatória sobre o GPi dentro da via indireta, diminuindo o "freio de emergência" comportamental dos gânglios da base.',
            "everydayExample": "O STN age como um freio rápido que bloqueia ações impulsivas ou repetitivas inadequadas. No TOC, esse freio perde eficiência diante da pressão da via direta, facilitando a execução compulsiva.",
            "clinicalSymptoms": "Dificuldade de resistir ao impulso de executar o ritual mesmo quando o paciente reconhece criticamente que o ato é exagerado ou absurdo (insight preservado).",
            "mediatorsAndFindings": "Núcleo glutamatérgico da via indireta; é inclusive um dos alvos neurocirúrgicos de Estimulação Cerebral Profunda (DBS) em casos graves e refratários de TOC.",
            "disorderAlteration": "Falha da via indireta impede o sinal de parada global de encerrar comportamentos repetitivos; alvo de DBS em casos refratários.",
            "biomarkerOrImaging": "Alvo validado de estimulação cerebral profunda (DBS) no TOC grave refratário.",
        },
        "raphe": {
            "alteration": "Deficiência funcional da modulação serotoninérgica sobre o COF e o estriado, reduzindo o freio sobre a hiper-reatividade da alça CSTC.",
            "everydayExample": "A serotonina ajuda o córtex pré-frontal a flexibilizar respostas e tolerar pequenas incertezas sem pânico. No TOC, essa modulação é insuficiente para conter a hiperatividade orbitofrontal-estriatal.",
            "clinicalSymptoms": "Intensidade elevada da angústia obsessiva e rigidez cognitiva; melhora clinicamente apenas após bloqueio potente e prolongado da recaptação de serotonina.",
            "mediatorsAndFindings": "Serotonina (5-HT); alvo exclusivo de ISRS em doses elevadas (60–80 mg/dia eq. fluoxetina, ensaio ≥12 semanas) e clomipramina, embora a ineficácia de agonistas parciais como buspirona prove a participação conjunta de glutamato e dopamina.",
            "disorderAlteration": "Desregulação serotoninérgica perde capacidade de modular a sensibilidade orbitofronto-estriatal (justificando ISRS em doses altas).",
            "biomarkerOrImaging": "Alteração na ligação de SERT em PET e resposta dose-dependente a inibidores de recaptação de serotonina.",
        },
        "accumbens": {
            "alteration": "Convergência corticolímbica hiper-reativa no estriado ventral que transforma o alívio momentâneo pós-compulsão em reforço negativo automático da alça CSTC.",
            "everydayExample": "Ao terminar de lavar ou conferir algo normalmente, você sente satisfação leve e muda de assunto. No TOC, o núcleo accumbens registra a queda brusca da angústia após o ritual como alívio potente, fortalecendo a compulsão na vez seguinte.",
            "clinicalSymptoms": "Urgência compulsiva crescente diante de gatilhos, ciclos de alívio fugaz seguidos de retorno rápido da dúvida e perda de tempo significativa (>1 h/dia).",
            "mediatorsAndFindings": "Integração dopaminérgica e glutamatérgica no estriado ventral; região-alvo clássica da cápsula anterior / estriado ventral (VC/VS) para DBS em TOC grave refratário.",
            "disorderAlteration": "Convergência corticolímbica no estriado ventral sustenta o reforço negativo temporário que alivia a ansiedade após o ritual.",
            "biomarkerOrImaging": "Alvo clássico da cápsula anterior / estriado ventral (VC/VS) em neuromodulação para TOC refratário.",
        },
        "vta": {
            "alteration": "Elevação do tônus dopaminérgico mesolímbico e estriatal que amplifica a saliência do alívio pós-ritual e acelera a passagem de atos voluntários para hábitos compulsivos.",
            "everydayExample": "A dopamina ajuda a reforçar comportamentos úteis do dia a dia. No TOC, o excesso de sinalização dopaminérgica nos gânglios da base cristaliza o ritual como resposta automática obrigatória, explicando por que agonistas dopaminérgicos podem agravar obsessões.",
            "clinicalSymptoms": "Rigidez crescente dos rituais compulsivos e resposta insuficiente apenas ao bloqueio serotoninérgico em cerca de um terço dos pacientes.",
            "mediatorsAndFindings": "Dopamina (DA ↑); justifica a potencialização farmacológica com doses baixas de antipsicóticos atípicos (risperidona 1–3 mg/dia ou aripiprazol 5–10 mg/dia) na falha parcial aos ISRS.",
            "disorderAlteration": "Elevação dopaminérgica nos gânglios da base reforça rituais compulsivos e explica potencialização eventual por antipsicóticos atípicos.",
            "biomarkerOrImaging": "Aumento de disponibilidade dopaminérgica estriatal em estudos PET com racloprida.",
        },
        "amygdala": {
            "alteration": "Hiper-reatividade límbica frente a gatilhos de contaminação, dano ou erro moral, injetando alarme visceral agudo antes que o paciente consiga acionar o freio cortical.",
            "everydayExample": "Ao encostar em um corrimão público, você pode sentir leve cautela e lavar as mãos quando oportuno. No TOC, a amígdala dispara repulsa ou pavor intenso imediato, alimentando a urgência insuportável do ritual de limpeza.",
            "clinicalSymptoms": "Ansiedade aguda, nojo intenso e medo desproporcional diante de gatilhos obsessivos, que diminuem progressivamente quando o paciente enfrenta o gatilho sem ritualizar na EPR.",
            "mediatorsAndFindings": "Hiperativação amigdaliana durante provocação de sintomas na fMRI; sofre habituação e regulação descendente eficaz com Terapia de Exposição e Prevenção de Resposta (EPR).",
            "disorderAlteration": "Injeta valência de medo, nojo e perigo imediato no circuito ventral, intensificando a urgência antes da compulsão.",
            "biomarkerOrImaging": "Hiper-reatividade amigdaliana durante provocação de sintomas em fMRI.",
        },
    },
    "tdm": {
        "dlpfc": {
            "alteration": "Hipometabolismo, redução volumétrica, diminuição dos corpos neuronais e perda de sinapses excitatórias, gerando desconexão frontolímbica (falha no freio inibitório top-down sobre a amígdala).",
            "everydayExample": "No normal, o CPFdl organiza prioridades, sustenta o raciocínio e freia a amígdala diante de frustrações. No TDM, o CPFdl fica hipoativo: tarefas simples como responder mensagens ou decidir uma compra parecem montanhas intransponíveis.",
            "clinicalSymptoms": "Prejuízo no raciocínio e julgamento, dificuldade acentuada de concentração, indecisão, lentidão cognitiva e incapacidade de conter emoções deprimidas e ruminações.",
            "mediatorsAndFindings": "Hipofunção de 5-HT e NA + supressão de BDNF pelo hipercortisolismo; ISRS/IRSN aumentam BDNF no CPF ao longo de 2–8 semanas, e o CPFdl é o principal alvo anatômico da EMTr na depressão resistente.",
            "disorderAlteration": "Hipoatividade pré-frontal por ↓BDNF e perda sináptica prejudica funções executivas e contenção da ruminação.",
            "biomarkerOrImaging": "Hipometabolismo em FDG-PET/fMRI à esquerda; alvo padrão da EMT repetitiva (rTMS).",
        },
        "vmpfc": {
            "alteration": "Redução volumétrica e perda da conectividade inibitória sobre a amígdala, alterando a atribuição de valor afetivo e dificultando o encerramento de estados emocionais negativos.",
            "everydayExample": "Após uma perda ou frustração, o CPFvm ajuda a integrar a experiência emocional e recuperar o equilíbrio. No TDM, essa regulação falha e o indivíduo fica preso a interpretações autodepreciativas.",
            "clinicalSymptoms": "Culpa excessiva ou inapropriada, baixa autoestima, desesperança e dificuldade de responder a incentivos emocionais positivos.",
            "mediatorsAndFindings": "Remodelamento sináptico disfuncional por cortisol crônico + déficit monoaminérgico; recupera plasticidade com aumento de BDNF induzido por antidepressivos e psicoterapia.",
            "disorderAlteration": "Perda dendrítica e hiperconectividade autorreferencial (junto à porção rostral/subgenual do ACC na DMN) sustentam ruminação depressiva e baixa regulação visceral.",
            "biomarkerOrImaging": "Redução de massa cinzenta ventromedial e hiperconectividade com a Rede de Modo Padrão (DMN) em fMRI.",
        },
        "ofc": {
            "alteration": "Redução volumétrica e desregulação do setor orbitofrontal lateral (sensível à não-recompensa e frustração), amplificando o impacto de perdas e enfraquecendo a atualização de valor positivo junto ao CPFvm.",
            "everydayExample": "Quando um plano falha no cotidiano, o córtex orbitofrontal recalibra expectativas e permite tentar outro caminho. No TDM, ele amplifica a frustração da não-recompensa e reforça a sensação de desamparo e fracasso.",
            "clinicalSymptoms": "Pessimismo frente a escolhas, hipersensibilidade a críticas ou frustrações, indecisão afetiva e anedonia antecipatória.",
            "mediatorsAndFindings": "Perda sináptica por hipercortisolismo crônico e queda de BDNF somadas à hiperconectividade lateral de não-recompensa; responde à restauração monoaminérgica e psicoterapia.",
            "disorderAlteration": "Desregulação lateral (modelo de Rolls) amplifica sensibilidade à não-recompensa e frustração, reforçando desamparo aprendido e anedonia decisória.",
            "biomarkerOrImaging": "Conectividade funcional aumentada do setor lateral não-recompensa com regiões de punição e perda de prazer antecipatório.",
        },
        "acc": {
            "alteration": "Hiperatividade metabólica acentuada (oposta à hipoatividade do CPFdl), operando junto à Rede de Modo Padrão (DMN) como centro gerador de tristeza profunda e autorreferência negativa.",
            "everydayExample": "Em uma tristeza passageira, a área 25 ativa-se brevemente e depois recua. No TDM, ela permanece hiperativa de forma sustentada, mantendo dor psíquica contínua mesmo sem gatilho imediato.",
            "clinicalSymptoms": "Humor deprimido profundo e pervasivo, dor psíquica intensa, ruminação incessante sobre falhas passadas e ideação suicida em quadros graves.",
            "mediatorsAndFindings": "Hiperconectividade com DMN e amígdala; sua normalização metabólica acompanha a resposta clínica a antidepressivos, psicoterapia ou ECT.",
            "disorderAlteration": "Hiperativação da porção subgenual (Cg25) e hiperconectividade da Rede de Modo Padrão (DMN) sustentam ruminação e dor emocional.",
            "biomarkerOrImaging": "Hipermetabolismo do CCA subgenual em PET (reduzido por antidepressivos, TCC e DBS).",
        },
        "hippocampus": {
            "alteration": "Modificações epigenéticas (NR3C1 / FKBP5) induzidas por estresse precoce ou crônico causam dessensibilização dos receptores de glicocorticoides (GR): o hipocampo deixa de perceber o cortisol alto, perde o feedback negativo do eixo HHA e sofre redução volumétrica (atrofia).",
            "everydayExample": 'O hipocampo consolida memórias e atua como o "termômetro" que detecta o cortisol alto e desliga o estresse. No TDM, esse termômetro quebra e a combinação de cortisol crônico + excitotoxicidade glutamatérgica encolhe sua capacidade funcional.',
            "clinicalSymptoms": 'Dificuldade de consolidar memórias, esquecimentos frequentes ("brancos"), prejuízo de aprendizado e maior tendência à cronicidade/recorrência dos episódios.',
            "mediatorsAndFindings": "Cortisol alto + excitação glutamatérgica (e ácido quinolínico em NMDA) suprimem o BDNF e a neurogênese adulta; ISRS/IRSN, exercício aeróbico, lítio, ECT e escetamina elevam o BDNF e restauram a plasticidade hipocampal.",
            "disorderAlteration": "Cortisol elevado cronicamente suprime BDNF e neurogênese, além de perder receptores GR funcionais (feedback negativo rompido).",
            "biomarkerOrImaging": "Metanálises ENIGMA mostram redução consistente do volume hipocampal proporcional à duração/episódios não tratados.",
        },
        "amygdala": {
            "alteration": "Sem o freio inibitório do CPFdl/CPFvm, entra em hiper-reatividade sustentada a estímulos negativos e estimula continuamente o eixo HHA (hipotálamo → hipófise → cortisol).",
            "everydayExample": "Ao ouvir uma notícia ruim, a amígdala reage e logo é acalmada pelo córtex pré-frontal. No TDM, ela fica descontrolada, amplificando estímulos negativos e ignorando estímulos positivos.",
            "clinicalSymptoms": "Emoções deprimidas persistentes, viés cognitivo negativo, irritabilidade, ansiedade comórbida e sensação de ameaça ou desamparo.",
            "mediatorsAndFindings": "Falha do controle top-down pré-frontal, hiperexcitabilidade glutamatérgica e déficit de 5-HT/GABA; antidepressivos promovem plasticidade adaptativa na conexão CPF–amígdala em 2–8 semanas.",
            "disorderAlteration": "Hiper-reatividade a estímulos negativos e ativação crônica do eixo do estresse por falha do controle pré-frontal.",
            "biomarkerOrImaging": "Hiperativação amigdaliana sustentada para faces tristes em fMRI.",
        },
        "insula": {
            "alteration": "Disfunção no processamento interoceptivo e na integração afetiva dos sinais corporais, amplificando a percepção de dor física, dor psíquica e mal-estar visceral.",
            "everydayExample": "Um cansaço ou tensão muscular após um dia cheio é interpretado normalmente como algo passageiro. No TDM, a ínsula amplifica esse sinal corporal e o funde ao humor deprimido, gerando sensação opressiva de peso e adoecimento.",
            "clinicalSymptoms": 'Somatização, dores difusas semelhantes à fibromialgia, sensação de "membros pesados" (leaden paralysis), aperto no peito e queixas gastrointestinais sem lesão orgânica proporcional.',
            "mediatorsAndFindings": "Sensibilizada por citocinas pró-inflamatórias (IL-6, TNF-α) e pela sobreposição anatômica entre os circuitos do humor e da dor (junto a CPF, CCA, amígdala, hipocampo e tálamo).",
            "disorderAlteration": "Integra a matriz dor-humor (junto a CPF, CCA, amígdala e tálamo), amplificando queixas álgicas, fadiga e desconforto visceral.",
            "biomarkerOrImaging": "Alterações metabólicas insulares associadas a resposta diferencial entre farmacoterapia e TCC.",
        },
        "accumbens": {
            "alteration": "Hiporresponsividade à antecipação e ao recebimento de recompensas por queda do tônus dopaminérgico mesolímbico.",
            "everydayExample": "Planejar um passeio ou ouvir sua música favorita ativa o núcleo accumbens e gera entusiasmo. No TDM, ele permanece silencioso diante dos mesmos estímulos.",
            "clinicalSymptoms": "Anedonia (perda marcada de interesse ou prazer em quase todas as atividades), apatia e falta de motivação para iniciar tarefas.",
            "mediatorsAndFindings": "Redução da sinalização dopaminérgica vinda da VTA e supressão inflamatória (citocinas) sobre a síntese e liberação de dopamina estriatal.",
            "disorderAlteration": "Redução da sinalização dopaminérgica no estriado ventral é o correlato central da anedonia e perda de prazer.",
            "biomarkerOrImaging": "Hipoativação do NAc em tarefas de recompensa na fMRI proporcional à gravidade da anedonia.",
        },
        "vta": {
            "alteration": "Redução do disparo fásico e tônico dos neurônios dopaminérgicos que projetam para o núcleo accumbens e o córtex pré-frontal.",
            "everydayExample": 'A VTA funciona como a "faísca" motivacional que impulsiona a busca por objetivos e recompensas. No TDM, essa faísca enfraquece e o impulso vital cai.',
            "clinicalSymptoms": "Perda de energia motivacional, desinteresse generalizado e dificuldade de sentir satisfação mesmo após conquistas reais.",
            "mediatorsAndFindings": "Dopamina (DA); bupropiona e duloxetina (que melhora a função do circuito mesolímbico paralelamente ao efeito analgésico) auxiliam na recuperação dessa via.",
            "disorderAlteration": "Hipofunção dopaminérgica mesolímbica compromete o disparo fásico de recompensa e motivação antecipatória.",
            "biomarkerOrImaging": "Resposta atenuada do circuito de recompensa em fMRI durante antecipação de ganho monetário.",
        },
        "vep": {
            "alteration": "Hipoatividade na conversão dos sinais vindos do núcleo accumbens em resposta hedônica e ação motora motivada.",
            "everydayExample": "Quando algo agradável acontece, o eixo VTA → Accumbens → Pálido Ventral traduz o estímulo em prazer sentido e disposição física. No TDM, essa etapa final fica embotada.",
            "clinicalSymptoms": "Embotamento do prazer consumatório (nada parece agradável) e inércia comportamental.",
            "mediatorsAndFindings": "Estação de saída da alça límbica de recompensa modulada por dopamina, opioides endógenos e GABA.",
            "disorderAlteration": "Transmite o sinal deficitário de recompensa do estriado ventral para vias motoras-motivacionais, agravando apatia e abulia.",
            "biomarkerOrImaging": "Acoplamento funcional reduzido com o estriado ventral em modelos de anedonia.",
        },
        "raphe": {
            "alteration": "Hipofunção da neurotransmissão serotoninérgica (5-HT) tanto nas projeções ascendentes (humor/cognição) quanto nas vias descendentes inibitórias da dor; agravada pela neuroinflamação.",
            "everydayExample": "A serotonina estabiliza o humor e funciona como um freio natural que abranda sinais de dor que sobem pela medula. No TDM, a queda de 5-HT deixa o humor vulnerável e aumenta a sensibilidade à dor física e psíquica.",
            "clinicalSymptoms": "Humor deprimido, irritabilidade, alterações de sono/apetite, ideação suicida, dores físicas e sintomas somáticos.",
            "mediatorsAndFindings": "Na inflamação, citocinas ativam IDO1 e desviam o triptofano para ácido quinolínico (reduzindo 5-HT e prejudicando a plasticidade via NMDA); ISRS (bloqueio de SERT) e IRSN (SERT + NET) restauram a sinalização e elevam BDNF (resposta inicial 2–4 sem; plena 6–8 sem).",
            "disorderAlteration": "Redução da transmissão 5-HT e desvio do triptofano pela enzima IDO1 (via das quinureninas) agravam humor depressivo e somatização álgica.",
            "biomarkerOrImaging": "Desbalanço triptofano → quinureninas (↓KYNA neuroprotetor, ↑ácido quinolínico agonista NMDA) e falha das vias descendentes da dor.",
        },
        "lc": {
            "alteration": "Redução do tamanho celular do núcleo e da atividade da tirosina hidroxilase, aumento de autorreceptores α₂ inibitórios e queda de receptores α₁ pós-sinápticos, enfraquecendo a energia cortical e as vias descendentes da dor.",
            "everydayExample": "O locus coeruleus fornece energia mental, atenção e analgesia descendente para enfrentar o dia. No TDM, sua hipofunção deixa o corpo sem energia e sem filtro adequado contra a dor.",
            "clinicalSymptoms": "Fadiga intensa, perda de energia, lentidão psicomotora, déficit de atenção e dor crônica / somatização.",
            "mediatorsAndFindings": "Noradrenalina (NA); quando há dor crônica e somatização, os IRSNs (duloxetina, venlafaxina — inibidores de SERT e NET) são preferenciais justamente por reforçarem diretamente a noradrenalina e a serotonina nas vias descendentes da dor.",
            "disorderAlteration": "Redução da população celular e da enzima tirosina hidroxilase (↓NA) contribui para fadiga, baixa energia e falha analgésica descendente.",
            "biomarkerOrImaging": "Achados neuropatológicos de redução de tirosina hidroxilase e menor tônus noradrenérgico central.",
        },
        "hypothalamus": {
            "alteration": "Hipersecreção sustentada de fator liberador de corticotrofina (CRF) em resposta ao estímulo amigdaliano contínuo e à falha do feedback negativo hipocampal (resistência de GR por NR3C1 / FKBP5).",
            "everydayExample": "O hipotálamo coordena os ritmos biológicos de sono, apetite, libido e resposta ao estresse. No TDM, perde o freio e mantém o comando de estresse ativado continuamente.",
            "clinicalSymptoms": "Insônia (especialmente despertar precoce na depressão melancólica) ou hipersonia (depressão atípica), alteração importante de apetite/peso e perda de libido.",
            "mediatorsAndFindings": "Liberação aumentada de CRF e vasopressina (AVP), além de desregulação circadiana dos núcleos supraquiasmáticos.",
            "disorderAlteration": "Alterações epigenéticas (NR3C1/FKBP5) por estresse precoce (ACEs) geram resistência a GR e hipersecreção contínua de CRF.",
            "biomarkerOrImaging": "Teste de supressão à dexametasona / DEX-CRH alterado, hipercortisolismo sustentado e ↓DHEA.",
        },
        "pituitary": {
            "alteration": "Estímulo persistente pelo CRF hipotalâmico e resistência ao freio dos glicocorticoides, mantendo secreção elevada de ACTH e hiperativação sustentada do córtex adrenal.",
            "everydayExample": "Na resposta saudável ao estresse, a hipófise libera ACTH por curto período e é freada pelo próprio cortisol. No TDM hiper-reativo, esse freio falha (não supressão no teste da dexametasona em 40–50% dos casos).",
            "clinicalSymptoms": "Sustenta o hipercortisolismo crônico responsável pela exaustão física, piora do sono, alterações metabólicas/imunes e supressão de BDNF no hipocampo e no CPF.",
            "mediatorsAndFindings": "Hipersecreção de ACTH → cortisol adrenal elevado (com ↓ DHEA); tende à normalização após remissão clínica com antidepressivos ou ECT.",
            "disorderAlteration": "Hiperestimulada por CRF, secreta ACTH elevado cronicamente, mantendo sobrecarga glicocorticoide sistêmica.",
            "biomarkerOrImaging": "Aumento volumétrico pituitário relativo em episódios graves e elevação de ACTH/cortisol.",
        },
        "caudate": {
            "alteration": "Hipoatividade dopaminérgica nigroestriatal associada à queda do tônus dopaminérgico mesolímbico, reduzindo a fluidez psicomotora e executiva no estriado dorsal.",
            "everydayExample": "Em condições habituais, o estriado dorsal sustenta a velocidade natural da fala, dos gestos e do raciocínio prático. Na depressão melancólica, esse engate perde impulso, tornando movimentos e respostas visivelmente lentos.",
            "clinicalSymptoms": "Retardo psicomotor marcado (fala lentificada, movimentos pesados, latência aumentada para responder) e lentificação cognitiva.",
            "mediatorsAndFindings": "Dopamina nigroestriatal (↓ DA); correlaciona-se à hipoativação estriatal dorsal e redução volumétrica em subtipos melancólicos com retardo motor.",
            "disorderAlteration": "Déficit dopaminérgico nigroestriatal associado contribui para retardo psicomotor e lentificação cognitiva.",
            "biomarkerOrImaging": "Redução volumétrica e hipoativação estriatal dorsal em subtipos melancólicos com retardo motor.",
        },
        "thalamus": {
            "alteration": "Sofre redução volumétrica progressiva decorrente da supressão crônica de BDNF (cortisol alto + excitação glutamatérgica) e integra a amplificação sobreposta da matriz dor-humor.",
            "everydayExample": "O tálamo filtra e encaminha sinais sensoriais e emocionais ao córtex em equilíbrio. No TDM crônico, além de sofrer retraimento estrutural, passa a repassar sinais de dor corporal acoplados ao sofrimento afetivo.",
            "clinicalSymptoms": "Menor eficiência no processamento cognitivo/sensorial e amplificação central de dores físicas difusas em associação ao humor deprimido.",
            "mediatorsAndFindings": "Supressão de BDNF por hipercortisolismo e excitotoxicidade glutamatérgica; compõe a matriz dor-humor ao lado de CPF, ínsula, CCA e amígdala.",
            "disorderAlteration": "Sofre redução volumétrica sob neurotoxicidade crônica e participa da sobreposição dor-humor na via espinotalâmica/límbica.",
            "biomarkerOrImaging": "Redução volumétrica talâmica em neuroimagem estrutural e alteração de processamento álgico central.",
        },
    },
    "tab": {
        "vmpfc": {
            "alteration": "Hipofunção modulatória top-down sobre a amígdala e vulnerabilidade à perda volumétrica com a recorrência dos episódios, mantendo alterações executivas e de tomada de decisão mesmo na eutimia.",
            "everydayExample": "No normal, o CPFvm/COF avalia riscos financeiros, sociais e afetivos antes de agir. Na mania do TAB, esse filtro falha e o paciente faz gastos excessivos ou decisões impulsivas sem medir consequências; na depressão, não consegue conter o pessimismo.",
            "clinicalSymptoms": "Impulsividade, perda do juízo crítico na mania (gastos, exposição a riscos, desinibição) e labilidade emocional ou rigidez cognitiva entre episódios.",
            "mediatorsAndFindings": "Desequilíbrio glutamato/GABA e vias intracelulares (IP3 / GSK-3β); o uso prolongado de lítio associa-se à preservação do volume do córtex pré-frontal em níveis próximos aos de controles saudáveis.",
            "disorderAlteration": "Desconexão frontolímbica persistente mesmo na eutimia compromete controle emocional sobre a amígdala; neuroproteção preserva seu volume.",
            "biomarkerOrImaging": "Afinamento cortical medial em ressonância estrutural, mitigado por neuroproteção (↑BDNF/Bcl-2 com lítio).",
        },
        "ofc": {
            "alteration": "Falha na avaliação de consequências futuras e na inibição de impulsos hedônicos durante a mania/hipomania, com vulnerabilidade estrutural cumulativa a cada novo episódio afetivo.",
            "everydayExample": "No cotidiano normal, o córtex orbitofrontal freia compras, investimentos ou comportamentos sociais de alto risco. Na mania do TAB, esse freio de consequências desliga e decisões temerárias parecem ótimas ideias; na depressão, predomina hipersensibilidade a perdas.",
            "clinicalSymptoms": "Gastos excessivos, negócios imprudentes, desinibição social/sexual na mania e prejuízo persistente na tomada de decisão mesmo na eutimia.",
            "mediatorsAndFindings": "Hipoativação orbitofrontal em tarefas de risco e desequilíbrio glutamato/GABA e IP3/GSK-3β; neuroproteção pelo lítio (↑ BDNF e Bcl-2) preserva a integridade pré-frontal.",
            "disorderAlteration": "Prejuízo na avaliação de consequências e atualização de risco favorece impulsividade hedônica, gastos e tomadas de decisão arriscadas na mania/hipomania.",
            "biomarkerOrImaging": "Hipoativação durante tarefas de tomada de decisão com risco (Iowa Gambling Task) em fMRI durante mania/eutimia.",
        },
        "acc": {
            "alteration": "Disfunção na integração entre cognição e emoção, alternando padrões de desregulação conforme a polaridade (hiperativação na dor afetiva depressiva/mista e perda de monitoramento de conflito/erro na mania).",
            "everydayExample": "Em uma discussão acalorada, o CCA detecta o conflito e ajuda você a frear o impulso de explodir. No TAB, especialmente em mania irritável ou estados mistos, esse monitoramento falha e a reação emocional sai desproporcional.",
            "clinicalSymptoms": "Irritabilidade marcante, distratibilidade, angústia disfórica nos estados mistos e dificuldade de monitorar o próprio comportamento durante a elevação do humor.",
            "mediatorsAndFindings": "Integra a desconexão frontolímbica junto ao CPFvm e à amígdala; responde à estabilização de membrana e neuroproteção por lítio, valproato e atípicos.",
            "disorderAlteration": "Perde modulação sobre a amígdala durante episódios de humor e estados mistos (coexistência de ativação e disforia elevando risco suicida).",
            "biomarkerOrImaging": "Redução de massa cinzenta em CCA anterior e conectividade alterada com estruturas límbicas.",
        },
        "amygdala": {
            "alteration": "Hiper-reatividade sustentada por falha do freio inibitório pré-frontal, amplificando tanto a reatividade emocional positiva/expansiva quanto a irritabilidade, a disforia e a tristeza profunda.",
            "everydayExample": "Um elogio ou uma contrariedade gera uma resposta emocional passageira e modulada. No TAB, a amígdala hiper-reativa amplifica o gatilho e desencadeia mudanças abruptas e intensas do estado afetivo.",
            "clinicalSymptoms": "Labilidade afetiva acentuada, humor expansivo ou explosivamente irritável na mania/estados mistos, e angústia/reatividade emocional intensa na depressão bipolar.",
            "mediatorsAndFindings": "Hiperexcitabilidade glutamatérgica e déficit inibitório GABAérgico; alvo funcional indireto do valproato (modulação GABA/iônica e GSK-3) e do lítio.",
            "disorderAlteration": "Hiper-reatividade límbica fásica por perda de freio pré-frontal explica labilidade afetiva extrema.",
            "biomarkerOrImaging": "fMRI mostra hiperativação amigdaliana diante de faces emocionais em mania, depressão bipolar e eutimia.",
        },
        "hippocampus": {
            "alteration": "Vulnerabilidade à neurotoxicidade pelo estresse crônico e episódios repetidos, com supressão de fatores neurotróficos (BDNF) e comprometimento do contexto emocional e da memória.",
            "everydayExample": "O hipocampo ajuda a consolidar memórias e a frear o eixo do estresse quando uma crise passa. No TAB com múltiplas recaídas sem tratamento, essa capacidade neuroplástica sofre desgaste cumulativo.",
            "clinicalSymptoms": "Queixas de memória e aprendizagem que podem persistir mesmo durante a eutimia, além de maior vulnerabilidade a recaídas diante de estressores ambientais.",
            "mediatorsAndFindings": "Supressão de BDNF em episódios ativos e hipercortisolismo; lítio (↑ BDNF, ↑ Bcl-2), valproato (indução de CREB) e exercício aeróbico promovem neuroproteção hipocampal.",
            "disorderAlteration": "Vulnerável à neuroprogressão por episódios recorrentes, estresse oxidativo e queda de fatores neurotróficos.",
            "biomarkerOrImaging": "Redução volumétrica atenuada por uso contínuo de lítio (↑BDNF / ↑Bcl-2).",
        },
        "accumbens": {
            "alteration": "Oscilação polarizada da responsividade à recompensa: hiper-reativo na mania/hipomania e hiporreativo na depressão bipolar.",
            "everydayExample": "Diante de uma oportunidade atraente, o núcleo accumbens gera motivação equilibrada. Na mania, ele supervaloriza qualquer recompensa imediata (impulsividade, euforia); na depressão bipolar, desliga e nada traz prazer.",
            "clinicalSymptoms": "Busca frenética por prazer/novidade, gastos impulsivos e hipersexualidade na mania; anedonia marcada e perda de interesse na depressão bipolar.",
            "mediatorsAndFindings": "Sinalização dopaminérgica mesolímbica vinda da VTA; bloqueio/modulação D2 por antipsicóticos atípicos contém a hiperativação na mania.",
            "disorderAlteration": "Hiper-responsivo a recompensas na mania (grandiosidade, busca de risco) e hiporresponsivo na fase depressiva.",
            "biomarkerOrImaging": "Hiperativação ventral estriatal na antecipação de recompensa em fMRI de pacientes em hipomania/mania.",
        },
        "caudate": {
            "alteration": "Desregulação da integração frontoestriatal de planejamento motor e cognitivo dirigido a objetivos, acelerando excessivamente na mania e lentificando na depressão.",
            "everydayExample": "Planejar e executar uma tarefa de cada vez depende do equilíbrio entre CPF e caudado. Na mania, o caudado hiperativado impulsiona o paciente a iniciar vários projetos simultâneos sem conseguir concluir nenhum; na depressão, trava a iniciativa.",
            "clinicalSymptoms": "Aumento persistente de atividade dirigida a objetivos, agitação psicomotora e aceleração na mania; retardo psicomotor e inércia na depressão bipolar.",
            "mediatorsAndFindings": "Recebe aferências dopaminérgicas e glutamatérgicas pré-frontais; modulado por antipsicóticos atípicos e estabilizadores do humor.",
            "disorderAlteration": "Participa da hiperexcitação psicomotora e impulsividade comportamental durante fases de elevação de energia.",
            "biomarkerOrImaging": "Alterações metabólicas e de conectividade fronto-estriatal em episódios afetivos.",
        },
        "vta": {
            "alteration": "Instabilidade no disparo dopaminérgico mesolímbico e mesocortical, com hiperatividade fásica na mania/hipomania e queda acentuada na fase depressiva.",
            "everydayExample": 'A VTA dosa a energia motivacional para perseguir metas de forma sustentável. No TAB, esse motor oscila entre "rotação máxima sem freio" (mania) e "motor desligado" (depressão).',
            "clinicalSymptoms": "Energia inesgotável, euforia, grandiosidade e até delírios na mania (TAB I); apatia, fadiga profunda e anedonia na depressão (TAB I e II).",
            "mediatorsAndFindings": "Dopamina (DA); alvo central dos antipsicóticos atípicos (antagonismo D2/5-HT2 ou agonismo parcial D2 como aripiprazol e cariprazina) na mania e na prevenção de viradas.",
            "disorderAlteration": "Oscilação extrema do disparo dopaminérgico (hiperatividade na mania/hipomania vs. hipofunção na depressão anérgica).",
            "biomarkerOrImaging": "Alterações na resposta de recompensa e sensibilidade a antidepressivos (risco de virada maníaca).",
        },
        "hypothalamus": {
            "alteration": "Instabilidade dos ritmos circadianos (núcleos supraquiasmáticos) e hiper-reatividade do eixo HHA frente a estressores e privação de sono, atuando como gatilho direto de novos episódios.",
            "everydayExample": "O hipotálamo garante que, após um dia ativo, o corpo sinta sono e recupere energia à noite. Na mania do TAB, o relógio desregula e o paciente dorme 2–3 horas sem sentir cansaço; na depressão bipolar, frequentemente surge hipersonia e hiperfagia.",
            "clinicalSymptoms": "Redução da necessidade de sono sem fadiga (sinal clássico de mania/hipomania), ou hipersonia, cochilos diurnos excessivos e ganho de peso na depressão bipolar atípica.",
            "mediatorsAndFindings": "Melatonina/ritmos circadianos e eixo CRF–ACTH–cortisol; o lítio (via inibição de GSK-3β, enzima ligada ao relógio molecular) ajuda a estabilizar a ritmicidade circadiana.",
            "disorderAlteration": "Disrupção dos ritmos circadianos (núcleo supraquiasmático / redução da necessidade de sono) é marcador prodrômico cardinal de mania.",
            "biomarkerOrImaging": "Dessincronização cronobiológica e variabilidade da secreção de melatonina e cortisol.",
        },
        "raphe": {
            "alteration": "Vulnerabilidade à desregulação afetiva e à hiperestimulação farmacológica: embora haja hipofunção serotoninérgica em fases depressivas, a elevação isolada de 5-HT sem estabilizador pode desencadear virada maníaca ou estado misto.",
            "everydayExample": "Na depressão unipolar, elevar 5-HT com um ISRS restaura gradualmente o humor. No TAB, o sistema serotoninérgico desprotegido pode empurrar o pêndulo longe demais, precipitando hipomania, mania ou agitação mista.",
            "clinicalSymptoms": "Virada maníaca induzida por antidepressivo, indução de ciclagem rápida (≥4 episódios/ano), irritabilidade e risco aumentado de suicidabilidade quando tratado erroneamente como TDM unipolar.",
            "mediatorsAndFindings": "Serotonina (5-HT); diretrizes (CANMAT/ISBD) contraindicam monoterapia antidepressiva no TAB e em episódios mistos — priorizando quetiapina, lurasidona, lítio e lamotrigina.",
            "disorderAlteration": "Suscetível à desestabilização por elevação serotoninérgica isolada sem cobertura de estabilizador do humor.",
            "biomarkerOrImaging": "Risco documentado de virada maníaca e ciclagem rápida com monoterapia ISRS/IRSN em depressão bipolar.",
        },
        "lc": {
            "alteration": "Alternância entre hiperativação noradrenérgica (na mania e nos estados mistos agitados) e hipofunção (na depressão bipolar anérgica/hipersônica).",
            "everydayExample": "O locus coeruleus ajusta o nível de alerta conforme a demanda do dia. Na mania/estado misto, mantém o cérebro em alerta acelerado e agitado; na depressão bipolar, derruba a energia física e o foco.",
            "clinicalSymptoms": "Fala pressionada, agitação psicomotora disfórica (presente em ~59,8% dos estados mistos do TAB) e irritabilidade na ativação; fadiga extrema e lentidão na fase depressiva.",
            "mediatorsAndFindings": "Noradrenalina (NA); na depressão bipolar, a quetiapina exerce efeito antidepressivo seguro porque seu metabólito norquetiapina inibe o transportador NET enquanto o bloqueio D2/5-HT2 protege contra a virada maníaca.",
            "disorderAlteration": "Hiperexcitação noradrenérgica nos episódios maníacos/mistos versus hipoativação na depressão anérgica.",
            "biomarkerOrImaging": "Norquetiapina modula NET com segurança sob bloqueio D2/5-HT2 concomitante.",
        },
    },
    "recompensa_craving": {
        "vta": {
            "alteration": "Alvo de disparos supranormais na fase de compulsão e intoxicação (Estágio 1), produzindo ondas dopaminérgicas muito superiores às recompensas naturais, seguidos de hipofunção tônica na abstinência (Estágio 2).",
            "everydayExample": "Ao comer um prato favorito, a VTA libera um pico moderado de dopamina que logo sofre habituação. Com drogas de abuso (por vias moleculares distintas como bloqueio de DAT ou retirada do freio GABAérgico), a VTA inunda o circuito de forma artificial e intensa.",
            "clinicalSymptoms": "Euforia aguda, saliência motivacional condicionada intensa pela substância e perda progressiva de interesse em recompensas cotidianas naturais (trabalho, lazer, vínculos).",
            "mediatorsAndFindings": "Dopamina (DA ↑ agudo → ↓ basal na abstinência); ponto de convergência de receptores nicotínicos α₄β₂ (tabaco), receptores μ opioides e desinibição GABA-A/NMDA (álcool).",
            "disorderAlteration": "Alvo de disparos supranormais na fase de compulsão/intoxicação (Estágio 1), seguido de hipofunção tônica na abstinência (Estágio 2).",
            "biomarkerOrImaging": "Sinalização fásica exagerada induzida por drogas supera amplamente recompensas naturais.",
        },
        "accumbens": {
            "alteration": "No Estágio 1 recebe picos supranormais de dopamina que desregulam o equilíbrio D1R/D2R; na cronicidade perde receptores D2 estriatais disponíveis e, no Estágio 3, recebe enxurrada glutamatérgica de fissura (craving).",
            "everydayExample": "Em um cérebro equilibrado, o núcleo accumbens registra o prazer de uma conquista e desacelera. Na adicção, a sobrecarga dopaminérgica grava um aprendizado associativo patológico que coloca a substância acima de qualquer outra meta.",
            "clinicalSymptoms": "Busca compulsiva de consumo (Estágio 1), anedonia frente a prazeres comuns durante a abstinência e vulnerabilidade imediata a pistas ambientais no Estágio 3.",
            "mediatorsAndFindings": "PET (Nora Volkow) demonstra redução persistente da disponibilidade de receptores D2 estriatais na adicção crônica; modulado por CB1 (cannabis), DAT (cocaína) e sinalização NMDA/GABA-A (álcool).",
            "disorderAlteration": "No Estágio 1 sofre sobrecarga dopaminérgica com desregulação do balanço D1R/D2R; no Estágio 3 recebe enxurrada glutamatérgica de craving.",
            "biomarkerOrImaging": "PET (Nora Volkow) demonstra redução persistente da disponibilidade de receptores D2 estriatais na adicção crônica.",
        },
        "vep": {
            "alteration": "Transduz a hiperestimulação do núcleo accumbens em saída hedônico-motora dirigida à busca e ao consumo compulsivo na fase inicial do ciclo.",
            "everydayExample": "Normalmente, o pálido ventral transforma prazer em ação motivada proporcional (levantar para buscar um café ou abraçar alguém). Na intoxicação repetida, passa a canalizar energia motora quase exclusivamente para obter a substância.",
            "clinicalSymptoms": "Escalamento da frequência de consumo, perda de tempo considerável obtendo ou usando a substância e priorização comportamental do uso apesar de prejuízos.",
            "mediatorsAndFindings": "Estação de saída do estriado ventral modulada por GABA, opioides endógenos e projeções dopaminérgicas da VTA.",
            "disorderAlteration": "Converte a hiperestimulação do estriado ventral na busca compulsiva inicial pelo reforço positivo da substância.",
            "biomarkerOrImaging": "Recrutado na via de saída hedônico-motora durante sensibilização a drogas.",
        },
        "exa": {
            "promptHint": "Sistema subcortical recrutado no Estágio 2 (abstinência/anti-recompensa) via CRF, dinorfina-receptor κ e substância P.",
            "alteration": 'No Estágio 2 (abstinência e afeto negativo), assume papel dominante ao hiperativar os sistemas de "anti-recompensa" e estresse cerebral (CRF, dinorfina–receptor κ, noradrenalina, substância P e vasopressina), sustentando a virada do reforço positivo para o reforço negativo.',
            "everydayExample": "Quando um adulto sem dependência fica um dia sem café ou doce, sente apenas incômodo leve. Na abstinência instalada da adicção, a amígdala estendida gera uma disforia física e psíquica intensa que leva o paciente a usar novamente apenas para aliviar o sofrimento.",
            "clinicalSymptoms": "Disforia aguda ou prolongada, irritabilidade, ansiedade intensa, anedonia, inquietação e recaída movida pela fuga da síndrome de abstinência.",
            "mediatorsAndFindings": "Hiperativação de CRF, dinorfina–receptor κ, substância P, vasopressina e eixo HHA combinada à hipofunção dopaminérgica basal.",
            "disorderAlteration": "Hiperativação do sistema de estresse cerebral (CRF, dinorfina-κ, NA, substância P, vasopressina) gera disforia que move o reforço negativo.",
            "biomarkerOrImaging": "Ativação do eixo HHA e marcadores de estresse na abstinência aguda/prolongada.",
        },
        "amygdala": {
            "alteration": "Associa fortemente emoções e pistas ambientais ao efeito da droga e reforça o circuito de estresse na abstinência (Estágio 2), além de enviar aferências glutamatérgicas de gatilho no craving (Estágio 3).",
            "everydayExample": "Passar diante de um bar, ver uma seringa ou reencontrar antigos parceiros de uso aciona imediatamente uma carga emocional condicionada na amígdala, acelerando o coração antes mesmo da decisão consciente.",
            "clinicalSymptoms": "Fissura emocional súbita diante de estresse ou lembranças condicionadas, irritabilidade e angústia antecipatória durante tentativas de abstinência.",
            "mediatorsAndFindings": "Projeções glutamatérgicas para o estriado e diálogo contínuo com a amígdala estendida e o eixo HHA; hiperativação em fMRI diante de pistas associadas à substância.",
            "disorderAlteration": "Associa estímulos ambientais e emocionais à droga, alimentando estresse na abstinência e gatilhos glutamatérgicos no craving.",
            "biomarkerOrImaging": "Hiperativação em fMRI diante de pistas associadas à substância.",
        },
        "lc": {
            "alteration": "Sofre hiperexcitabilidade noradrenérgica intensa na retirada de depressores do SNC — especialmente opioides e álcool — gerando tempestade autonômica simpática no Estágio 2.",
            "everydayExample": "Em uso normal, o locus coeruleus ajusta vigília e pressão arterial suavemente. Na abstinência de opioides (ou precipitada por naltrexona/buprenorfina fora do escore COWS) e no Delirium Tremens alcoólico, dispara sem freio.",
            "clinicalSymptoms": "Taquicardia, sudorese profusa, tremores grosseiros, midríase, náuseas/vômitos, dores intensas e agitação simpática grave (na abstinência de opioides e álcool/Delirium Tremens).",
            "mediatorsAndFindings": "Noradrenalina (↑↑ no rebote de abstinência) e equilíbrio α₂ adrenérgico; benzodiazépicos controlam o risco fatal no Delirium Tremens e agonistas α₂ (clonidina/lofexidina) atenuam o rebote opioide.",
            "disorderAlteration": "Disparo noradrenérgico intenso durante abstinência (especialmente opioides/álcool) produz ansiedade somática e hiperatividade simpática.",
            "biomarkerOrImaging": "Hiperexcitabilidade noradrenérgica suprimida clinicamente por agonistas α2 (clonidina/lofexidina).",
        },
        "caudate": {
            "alteration": "Assume gradualmente o controle comportamental na transição do uso voluntário para o hábito compulsivo automatizado (migração do estriado ventral para o estriado dorsal no Estágio 3).",
            "everydayExample": "No início, usar ou não usar ainda passa por uma escolha consciente. Quando o controle migra para o caudado dorsal, o ato diante de uma pista visual passa a rodar como um programa automático difícil de frear.",
            "clinicalSymptoms": "Uso automático em piloto automático, persistência do consumo apesar de saber das consequências graves e respostas rígidas a pistas ambientais (bar, objetos de preparo, horários).",
            "mediatorsAndFindings": "Estudos PET (Nora Volkow) demonstram liberação intensa de dopamina no estriado dorsal diante de pistas visuais da substância, proporcional à intensidade subjetiva de craving.",
            "disorderAlteration": "Assume o controle na transição do uso voluntário para o hábito compulsivo automatizado (estriado ventral → dorsal).",
            "biomarkerOrImaging": "Estudos PET (Volkow) mostram liberação de dopamina no estriado dorsal diante de pistas visuais proporcional ao craving.",
        },
        "putamen": {
            "alteration": "Consolida sequências motoras e rituais automáticos de procura, preparo e autoadministração da substância ao longo do deslocamento funcional estriado ventral → dorsal.",
            "everydayExample": "Assim como dirigir para o trabalho sem pensar em cada troca de marcha, o putâmen transforma o ritual de compra, preparo e consumo da droga em hábito motor automático disparado pelo gatilho.",
            "clinicalSymptoms": "Comportamento motor repetitivo e automatizado de busca e uso apesar de problemas físicos, laborais ou familiares recorrentes.",
            "mediatorsAndFindings": "Deslocamento funcional da resposta às pistas do estriado ventral (accumbens) para o estriado dorsal (caudado/putâmen) em neuroimagem PET/fMRI.",
            "disorderAlteration": "Fixa rotinas motoras automáticas de busca e consumo de substância mesmo diante de consequências adversas.",
            "biomarkerOrImaging": "Deslocamento funcional da resposta de pistas do estriado ventral para o estriado dorsal no PET/fMRI.",
        },
        "hippocampus": {
            "alteration": "Armazena memórias contextuais fortemente condicionadas à substância (lugares, horários, cheiros, pessoas) e dispara aferências glutamatérgicas diretas ao estriado diante de gatilhos no Estágio 3; também sofre neurotoxicidade alcoólica/tiâmica.",
            "everydayExample": "Voltar a uma rua ou festa onde você costumava usar faz o hipocampo recuperar instantaneamente a memória contextual do efeito da droga, acendendo fissura mesmo após meses em abstinência.",
            "clinicalSymptoms": "Recaídas precipitadas por retorno a ambientes prévios de uso; no alcoolismo crônico com déficit de tiamina, participa da amnésia anterógrada e confabulação da síndrome de Wernicke–Korsakoff.",
            "mediatorsAndFindings": "Projeções glutamatérgicas contextuais hipocampo → NAc em fMRI; vulnerabilidade à deficiência de vitamina B1 (tiamina IV urgente antes de glicose hipertônica na suspeita de Wernicke).",
            "disorderAlteration": "Envia aferências glutamatérgicas de memória contextual (lugares, pessoas, rituais) para o NAc disparando recaída no Estágio 3.",
            "biomarkerOrImaging": "Ativação hipocampal sincronizada a contextos prévios de consumo em fMRI.",
        },
        "insula": {
            "alteration": "Traduz sinais viscerais e somáticos em urgência consciente de fissura (craving) no Estágio 3, conectando sensações corporais (aperto no peito, saliva, inquietação) ao desejo imperativo de usar.",
            "everydayExample": "O cheiro de fumaça de cigarro ou a sensação de boca seca dispara na ínsula um desconforto físico urgente que pede alívio imediato (acender o cigarro ou buscar a dose).",
            "clinicalSymptoms": "Fissura visceral intensa e urgente (craving físico) frente a pistas internas ou externas, sobretudo na dependência de tabaco, álcool e estimulantes.",
            "mediatorsAndFindings": "Hiperativação insular diante de pistas proporcional ao escore subjetivo de craving; lesões focais na ínsula chegam a abolir abruptamente o desejo compulsivo por nicotina.",
            "disorderAlteration": "Codifica sinais interoceptivos viscerais de fissura; lesões insulares podem abolir abruptamente o craving por nicotina.",
            "biomarkerOrImaging": "Hiperativação insular diante de pistas de droga proporcional à intensidade subjetiva de craving.",
        },
        "ofc": {
            "alteration": "Hipofrontalidade lateral basal associada à baixa disponibilidade de receptores D2 estriatais (achado PET de Nora Volkow), prejudicando a aprendizagem reversa e gerando hiper-reatividade fásica diante de pistas no Estágio 3.",
            "everydayExample": "Mesmo após perder o emprego, a família ou ter um episódio grave no pronto-socorro, a falha no COF impede atualizar o valor negativo da droga no momento em que o gatilho aparece.",
            "clinicalSymptoms": "Persistência no consumo apesar de consequências clínicas, financeiras ou legais evidentes, somada à impulsividade decisória durante a fissura.",
            "mediatorsAndFindings": "Hipometabolismo basal em FDG-PET (Volkow) inversamente correlacionado à disponibilidade D2 no estriado, com disparo fásico diante de pistas da substância.",
            "disorderAlteration": "Hipofrontalidade lateral abole a atualização de expectativas (aprendizagem reversa), mantendo escolha compulsiva pela droga apesar de perdas graves.",
            "biomarkerOrImaging": "Hipometabolismo basal em FDG-PET (Volkow) correlacionado à baixa disponibilidade de D2 estriatal e hiperativação fásica diante de pistas.",
        },
        "vmpfc": {
            "alteration": "Prejuízo na extinção de associações emocionais droga–contexto e na ponderação afetiva de consequências de longo prazo, agravando a vulnerabilidade a recaídas induzidas por estresse no Estágio 3.",
            "everydayExample": "Após decidir parar de beber ou usar crack, o CPFvm deveria sustentar o valor afetivo dos projetos de vida e família frente ao impulso imediato — na hipofrontalidade do TUS, esse contrapeso perde força sob estresse.",
            "clinicalSymptoms": "Dificuldade de sustentar a meta de abstinência ou redução de danos em situações de frustração afetiva e vulnerabilidade aumentada na adolescência (córtex ainda em maturação).",
            "mediatorsAndFindings": "Redução volumétrica de massa cinzenta ventromedial associada a risco precoce de recaída; fortalecido por estratégias longitudinais no CAPS AD e Projeto Terapêutico Singular (PTS).",
            "disorderAlteration": "Falha de regulação emocional ventromedial compromete a extinção de associações droga–contexto e agrava vulnerabilidade ao estresse de recaída.",
            "biomarkerOrImaging": "Redução volumétrica de massa cinzenta ventromedial associada ao risco precoce de recaída.",
        },
        "dlpfc": {
            "alteration": "Hipofrontalidade executiva que compromete o controle inibitório top-down sobre o estriado dorsal e as pistas no Estágio 3 — sendo especialmente vulnerável na adolescência, quando o córtex pré-frontal ainda está amadurecendo.",
            "everydayExample": "Para recusar uma oferta em uma roda de amigos, você depende do CPFdl para dizer 'não' e sair da situação. Quando ele está hipofuncionante pelo ciclo da adicção (ou imaturo no adolescente), o piloto automático vence o plano racional.",
            "clinicalSymptoms": "Incapacidade de frear o impulso de consumo após contato com pistas, maior risco de gravidade quando o uso começa precocemente na adolescência e falhas no planejamento cotidiano.",
            "mediatorsAndFindings": "Hipoativação em tarefas Go/No-Go na fMRI e desbalanço executivo córtico-estriatal; também sofre bloqueio de CYP1A2 indireto ou agitação simpática/alucinógena em crises tóxicas específicas.",
            "disorderAlteration": "Falha do freio executivo top-down impossibilita inibir o impulso automático desencadeado pelas pistas no Estágio 3.",
            "biomarkerOrImaging": "Hipoativação durante tarefas de controle inibitório (Go/No-Go) em fMRI.",
        },
        "acc": {
            "alteration": "Prejuízo no monitoramento de conflito e detecção de erro reduz a percepção crítica do risco imediato frente ao craving no Estágio 3 (e participa das alterações perceptivas corticais serotoninérgicas 5-HT2A).",
            "everydayExample": "Normalmente, ao pensar em dirigir alcoolizado ou gastar todo o salário na substância, o CCA acende o sinal vermelho de conflito. Na hipofrontalidade da adicção, esse alarme falha.",
            "clinicalSymptoms": "Minimização do risco clínico durante o uso, exposição a situações fisicamente perigosas (direção sob efeito, sexo desprotegido) e dificuldade de autocrítica sobre o prejuízo.",
            "mediatorsAndFindings": "Hipometabolismo cingulado anterior e menor atividade relacionada a erros em fMRI; agonistas parciais 5-HT2A como o LSD modulam diretamente circuitos perceptivos corticais (ACC/COF/CPF).",
            "disorderAlteration": "Prejuízo no monitoramento de conflito e erro reduz a percepção de risco e autocontrole frente ao craving.",
            "biomarkerOrImaging": "Hipometabolismo cingulado anterior e menor atividade relacionada a erros em fMRI.",
        },
    },
    "esquizofrenia": {
        "caudate": {
            "alteration": "Principal foco do aumento pré-sináptico da síntese e liberação de dopamina (g = 0,7 em PET), especificamente em sua porção dorsal ligada ao CPFdl, gerando perda do filtro entre estímulos relevantes e banais.",
            "everydayExample": "No normal, o caudado dorsal ajuda a ignorar olhares casuais ou ruídos da rua. Na esquizofrenia, a hiperdopaminergia marca esses estímulos neutros com importância urgente (saliência aberrante), alimentando delírios.",
            "clinicalSymptoms": "Percepção delirante, delírios de autorreferência e persecutórios, além de vulnerabilidade a sintomas extrapiramidais (SEP) se a ocupação D2 por antipsicóticos ultrapassar 78–80%.",
            "mediatorsAndFindings": "Hiperatividade dopaminérgica pré-sináptica (e aumento de glutamato/Glx em ¹H-MRS); principal sítio onde o bloqueio D2 exerce o efeito antipsicótico.",
            "disorderAlteration": "Sub-região associativa dorsal onde ocorre o achado mais robusto em virgens de tratamento: ↑ síntese e liberação pré-sináptica de DA (g=0,7).",
            "biomarkerOrImaging": "18F-DOPA PET confirma hiperdopaminergia pré-sináptica no estriado associativo gerando atribuição aberrante de saliência (aberrant salience).",
        },
        "putamen": {
            "alteration": "Sua porção pré-comissural compõe, junto ao caudado dorsal, o estriado associativo hiperdopaminérgico na esquizofrenia; sua porção motora recebe a via nigroestriatal e media os SEP medicamentosos.",
            "everydayExample": "No normal, filtra associações cognitivo-motoras e garante movimentos fluidos. Na esquizofrenia, participa da atribuição aberrante de saliência e, sob bloqueio D2 excessivo, produz rigidez e bradicinesia.",
            "clinicalSymptoms": "Sintomas positivos (via estriado associativo) e efeitos motores adversos de antipsicóticos típicos (parkinsonismo, distonia aguda, acatisia e discinesia tardia).",
            "mediatorsAndFindings": "Dopamina (↑ síntese pré-sináptica) e glutamato/Glx elevados; atípicos com antagonismo 5-HT2A liberam dopamina compensatória local e protegem contra SEP.",
            "disorderAlteration": "Porção pré-comissural participa da elevação dopaminérgica associativa; ocupação >78–80% dos receptores D2 causa sintomas extrapiramidais (SEP).",
            "biomarkerOrImaging": "PET com [11C]racloprida define a janela terapêutica (60–75% resposta clínica vs. >78–80% risco de SEP).",
        },
        "accumbens": {
            "alteration": "Alvo clássico da via mesolímbica hiperativada nos sintomas positivos e sede de redução volumétrica estrutural (~3,69% em metanálises ENIGMA) e disfunção motivacional.",
            "everydayExample": "No normal, atribui valor motivacional proporcional a metas reais. Na esquizofrenia, disparos dopaminérgicos caóticos geram saliência aberrante, enquanto a resposta a recompensas reais do dia a dia fica embotada.",
            "clinicalSymptoms": "Delírios e alucinações durante surtos psicóticos, coexistindo com anedonia e perda de engajamento em recompensas cotidianas na fase residual.",
            "mediatorsAndFindings": "Dopamina mesolímbica (receptores D2) e aferências glutamatérgicas do hipocampo e CPF; bloqueio D2 excessivo aqui também pode gerar disforia subjetiva.",
            "disorderAlteration": "Hiperatividade dopaminérgica mesolímbica contribui para delírios e alucinações; metanálises ENIGMA mostram redução volumétrica (-3,69%).",
            "biomarkerOrImaging": "Metanálise ENIGMA: redução volumétrica de -3,69% do núcleo accumbens.",
        },
        "vta": {
            "alteration": "Origem simultânea de duas rotas com comportamento oposto na esquizofrenia: projeção hiperativa para o sistema límbico/estriado e projeção hipoativa para o córtex pré-frontal (via mesocortical).",
            "everydayExample": "A VTA calibra tanto o alerta para novidades quanto a energia do pensamento executivo. Na esquizofrenia, esse equilíbrio se rompe: excesso de sinal subcortical (psicose) com falta de sinal pré-frontal (apatia/cognição).",
            "clinicalSymptoms": "Coexistência de sintomas positivos (delírios, alucinações) com sintomas negativos (avolição, embotamento) e déficits executivos.",
            "mediatorsAndFindings": "Dopamina (DA), desregulada indiretamente pela hipofunção glutamatérgica NMDA descendente do CPF e do hipocampo.",
            "disorderAlteration": "Desbalanço de disparo dopaminérgico regulado por interneurônios NMDA corticais-hipocampais gera hiperatividade subcortical e déficit frontal.",
            "biomarkerOrImaging": "Desregulação córtico-tronco demonstrada em modelos de hipofunção NMDA (cetamina/fenciclidina).",
        },
        "dlpfc": {
            "alteration": "Hipoatividade da via mesocortical, redução volumétrica frontal (6–8%), poda sináptica excessiva (variantes do complemento C4) e hipofunção de interneurônios regulados por receptores NMDA.",
            "everydayExample": "No normal, o CPFdl mantém a linha lógica de um raciocínio e gerencia várias informações na memória de trabalho. Na esquizofrenia, essa coordenação falha e o discurso descarrila ou trava.",
            "clinicalSymptoms": "Déficits cognitivos pervasivos (memória operacional, atenção sustentada, velocidade de processamento, funções executivas), discurso desorganizado (descarrilamento, bloqueio do pensamento) e declínio funcional.",
            "mediatorsAndFindings": "Hipofunção dopaminérgica (D1) e glutamatérgica (NMDA), além de disfunção de tratos de substância branca pré-frontais (joelho do corpo caloso em DTI).",
            "disorderAlteration": "Disfunção mesocortical e hipofunção de receptores NMDA em interneurônios geram 'ruído' oscilatório gama, sintomas negativos e déficits executivos.",
            "biomarkerOrImaging": "Redução volumétrica dos lobos frontais (6–8%), alargamento ventricular e hipofrontalidade executiva em fMRI.",
        },
        "vmpfc": {
            "alteration": "Hipofunção da via mesocortical voltada à motivação, iniciativa afetiva e expressividade emocional, agravada por perda de conectividade frontolímbica.",
            "everydayExample": "No normal, o CPFvm gera o impulso espontâneo de iniciar conversas, demonstrar afeto e cuidar de si mesmo. Na esquizofrenia, esse motor afetivo-volitivo fica apagado.",
            "clinicalSymptoms": "Sintomas negativos nucleares — avolição (perda de vontade/iniciativa), embotamento afetivo (humor neutro/expressão facial e vocal reduzida), alogia e retração social.",
            "mediatorsAndFindings": "Déficit dopaminérgico mesocortical e hipofunção NMDA; responde melhor a antipsicóticos atípicos (bloqueio 5-HT2A / agonismo 5-HT1A) e reabilitação psicossocial do que a típicos.",
            "disorderAlteration": "Envolvida na disfunção dopaminérgica mesocortical límbica (VTA → CPFvm), associando-se especialmente a avolição, anedonia motivacional e embotamento afetivo.",
            "biomarkerOrImaging": "Redução volumétrica frontal (6–8%) acompanhada de alargamento dos ventrículos laterais e hipoativação de valoração hedônica.",
        },
        "ofc": {
            "alteration": "Hipofunção mesocortical e rigidez na atualização de contingências afetivas e sociais, somando-se ao CPF ventromedial na retração social e no prejuízo volitivo.",
            "everydayExample": "No cotidiano, o córtex orbitofrontal recalibra expectativas diante de feedback social e recompensas. Na esquizofrenia, essa flexibilidade diminui, contribuindo para apatia, retração e rigidez cognitiva.",
            "clinicalSymptoms": "Avolição, retração social, alogia e dificuldade de adaptar decisões conforme mudanças do contexto.",
            "mediatorsAndFindings": "Hipofunção dopaminérgica mesocortical e glutamatérgica NMDA acompanhada de redução estrutural frontal (6–8%); mais bem preservada por atípicos com antagonismo 5-HT2A.",
            "disorderAlteration": "Compromete atualização de expectativas e flexibilidade diante de mudanças de recompensa, contribuindo para persistência cognitiva rígida.",
            "biomarkerOrImaging": "Redução estrutural de massa cinzenta basal frontal e prejuízo em tarefas de aprendizagem reversa.",
        },
        "hippocampus": {
            "alteration": "Apresenta a maior redução volumétrica subcortical da esquizofrenia (~4,10% no consórcio ENIGMA), associada à hipofunção NMDA e à perda de interneurônios inibitórios, gerando hiperatividade excitatória anômala sobre a VTA.",
            "everydayExample": 'O hipocampo contextualiza memórias e ajuda a distinguir o que é imaginação interna do que é percepção externa. Na esquizofrenia, sua disfunção alimenta o "ruído" neural e a hiperatividade dopaminérgica subcortical.',
            "clinicalSymptoms": "Prejuízo importante de memória verbal, dificuldade de contextualização temporal/espacial e contribuição para memórias delirantes e alucinações.",
            "mediatorsAndFindings": "Hipofunção NMDA e desregulação GABA/glutamato; vulnerável a insultos neurodesenvolvimentais precoces (modelo two-hit).",
            "disorderAlteration": "Perda de interneurônios GABAérgicos (parvalbumina/NMDA) dirige hiperdopaminergia subcortical e exibe a maior redução volumétrica ENIGMA (-4,10%).",
            "biomarkerOrImaging": "Metanálise ENIGMA: redução média de -4,10% no volume hipocampal.",
        },
        "thalamus": {
            "alteration": 'Redução volumétrica estrutural (~2,74% em ENIGMA) e elevação de glutamina (¹H-MRS, g = 0,6), comprometendo sua função de "portão sensorial" (gating) entre os sentidos e o córtex.',
            "everydayExample": "O tálamo filtra estímulos sensoriais redundantes para não sobrecarregar o córtex. Na esquizofrenia, esse portão fica frouxo e o córtex recebe um bombardeio dessincronizado de sinais internos e externos.",
            "clinicalSymptoms": "Sobrecarga sensorial, fragmentação do pensamento, bloqueio associativo e distorções perceptivas/alucinatórias.",
            "mediatorsAndFindings": "Desequilíbrio glutamatérgico (↑ glutamina talâmica) secundário à hipofunção NMDA cortico-talâmica.",
            "disorderAlteration": "Falha de filtro tálamo-cortical com elevação de glutamina em espectroscopia e perda estrutural significativa (-2,74%).",
            "biomarkerOrImaging": "1H-MRS revela ↑glutamina no tálamo (e ↑Glx nos gânglios da base); ENIGMA mostra redução de -2,74% do volume talâmico.",
        },
        "snc": {
            "alteration": "Origem da via nigroestriatal (SNc → Caudado/Putâmen); embora não seja a causa primária da psicose, seus terminais no estriado sofrem impacto direto do bloqueio D2 pelos antipsicóticos.",
            "everydayExample": "A SNc fornece a dopamina necessária para movimentos suaves e coordenação motora automática. Quando bloqueada acima de 78–80% por um antipsicótico típico, simula um estado parkinsoniano.",
            "clinicalSymptoms": "Sintomas extrapiramidais (SEP) induzidos por fármacos: parkinsonismo (rigidez, tremor, bradicinesia), distonia aguda, acatisia e discinesia tardia (por hipersensibilidade D2 crônica).",
            "mediatorsAndFindings": "Dopamina (D2) em equilíbrio com acetilcolina estriatal; antipsicóticos atípicos (bloqueio 5-HT2A) e dissociação rápida de D2 reduzem drasticamente o risco de SEP.",
            "disorderAlteration": "Origina a via nigroestriatal preservada na fisiopatologia basal, mas vulnerável ao bloqueio excessivo D2 por antipsicóticos típicos.",
            "biomarkerOrImaging": "O antagonismo D2 >78–80% na projeção nigroestriatal desencadeia distonia, acatisia e parkinsonismo medicamentoso.",
        },
        "hypothalamus": {
            "alteration": "Origem da via tuberoinfundibular, que normalmente libera dopamina de forma tônica para inibir a secreção de prolactina pela hipófise; também integra o controle de apetite/metabolismo afetado por atípicos.",
            "everydayExample": "No normal, o hipotálamo mantém a prolactina baixa e o metabolismo regulado. Sob antipsicóticos com bloqueio D2 forte (ou H1/5-HT2C), perde o freio sobre a prolactina ou dispara o apetite.",
            "clinicalSymptoms": "Efeitos adversos endócrinos (hiperprolactinemia) e síndrome cardiometabólica (ganho de peso, dislipidemia e diabetes tipo 2 com olanzapina, clozapina e quetiapina).",
            "mediatorsAndFindings": "Dopamina (via tuberoinfundibular) e receptores H1, 5-HT2C e M3 (risco metabólico); lurasidona, aripiprazol e xanomelina/tróspio oferecem perfil metabólico mais seguro.",
            "disorderAlteration": "Nucleo arqueado libera dopamina tuberoinfundibular que inibe tonicamente a prolactina; bloqueio D2 rompe esse freio.",
            "biomarkerOrImaging": "Disfunção farmacológica da via tuberoinfundibular pelo bloqueio D2 leva à perda do controle tônico da prolactina.",
        },
        "pituitary": {
            "alteration": "Seus lactótrofos expressam receptores D2 que normalmente ficam freados pela dopamina hipotalâmica; quando bloqueados por antipsicóticos, passam a secretar prolactina em excesso.",
            "everydayExample": "Fora da gestação e amamentação, a hipófise mantém a prolactina suprimida. Com bloqueio D2 sustentado (típicos, risperidona, paliperidona), a glândula libera prolactina como se o freio tivesse sido solto.",
            "clinicalSymptoms": "Hiperprolactinemia manifestada por galactorreia, amenorreia/irregularidade menstrual, ginecomastia, disfunção sexual e risco de osteopenia no uso prolongado.",
            "mediatorsAndFindings": "Prolactina sob controle inibitório D2; a troca ou associação cuidadosa com agonista parcial D2 (aripiprazol) costuma normalizar os níveis hormonais.",
            "disorderAlteration": "Bloqueio D2 nos lactótrofos (especialmente risperidona/típicos) desencadeia hiperprolactinemia, galactorreia e amenorreia.",
            "biomarkerOrImaging": "Elevação sérica acentuada de prolactina proporcional à ocupação D2 hipofisária.",
        },
        "amygdala": {
            "alteration": "Apresenta redução volumétrica estrutural (~3,80% em metanálises ENIGMA) e leitura emocional distorcida, atribuindo hostilidade ou ameaça a expressões neutras.",
            "everydayExample": "Diante de um rosto neutro ou sério na rua, a amígdala saudável avalia o contexto sem pânico. Na esquizofrenia, a falha na decodificação socioemocional soma-se à saliência aberrante, reforçando desconfiança e retraimento.",
            "clinicalSymptoms": "Interpretação persecutória de intenções alheias, embotamento ou inadequação da resposta afetiva e retração interpessoal.",
            "mediatorsAndFindings": "Redução volumétrica média de -3,80% (ENIGMA) e acoplamento pré-frontal-amigdaliano alterado por hipofunção NMDA/mesocortical.",
            "disorderAlteration": "Atrofia estrutural límbica compromete leitura emocional e atribuição social adequada de ameaça/intenção.",
            "biomarkerOrImaging": "Metanálise ENIGMA: redução volumétrica amigdaliana média de -3,80%.",
        },
    },
    "catatonia": {
        "ofc": {
            "alteration": "Queda aguda da sinalização inibitória GABA-A e hiper-reatividade afetiva disfuncional, bloqueando a modulação emocional que permite transformar intenção em ação.",
            "everydayExample": 'No normal, o COF/CPFvm modula o medo ou a angústia para que você consiga reagir e pedir ajuda. Na catatonia, essa regulação trava e o organismo entra em "congelamento" comportamental extremo.',
            "clinicalSymptoms": "Negativismo intenso, mutismo, retraimento absoluto e paralisação diante de estados afetivos extremos (frequentemente secundários a depressão grave ou mania).",
            "mediatorsAndFindings": "Déficit de receptores GABA-A (documentado em [¹²³I]iomazenil SPECT orbitofrontal lateral) e desequilíbrio glutamatérgico; alvo central da reversão rápida pelo lorazepam.",
            "disorderAlteration": "Disfunção GABA-A lateral específica (modelo de Northoff) bloqueia a modulação emocional-motora na iniciação de movimentos e responde dramaticamente ao lorazepam.",
            "biomarkerOrImaging": "Redução da ligação de receptores GABA-A em [123I]iomazenil SPECT orbitofrontal lateral e normalização da conectividade após lorazepam.",
        },
        "vmpfc": {
            "alteration": "Desregulação emocional-autonômica medial por déficit GABA-A que opera em conjunto com o COF e o CCA no congelamento comportamental e bloqueio volitivo.",
            "everydayExample": "Em situações de estresse agudo, o CPF ventromedial ajuda a regular o estado autonômico para permitir resposta motora. Na catatonia, esse eixo trava em conjunto com o COF, mantendo mutismo e negativismo.",
            "clinicalSymptoms": "Estupor, negativismo, mutismo e retraimento profundo durante episódios graves de humor ou psicose.",
            "mediatorsAndFindings": "Hipofunção GABA-A frontomedial e hipoperfusão frontal-cingulada em SPECT agudo; reversível com lorazepam ou ECT.",
            "disorderAlteration": "Desregulação emocional-autonômica medial coopera com o cingulado anterior no negativismo e estupor catatônico (escala BFCRS).",
            "biomarkerOrImaging": "Hipoperfusão pré-frontal medial/cingulada observada em SPECT cerebral agudo.",
        },
        "acc": {
            "alteration": "Falha na interface entre motivação/vontade e comando motor, impedindo o acionamento voluntário da fala e dos gestos dirigidos.",
            "everydayExample": "Quando alguém faz uma pergunta, o CCA integra a intenção de responder e aciona a área motora da fala. Na catatonia, a vontade não atravessa para o sistema motor, gerando silêncio completo ou repetição automática.",
            "clinicalSymptoms": "Mutismo (ausência ou mínima resposta verbal), estupor, ambivalência e ecolalia (repetição automática da fala do examinador).",
            "mediatorsAndFindings": "Hipofunção GABAérgica frontomedial em conexão direta com a Área Motora Suplementar.",
            "disorderAlteration": "Envolvido no negativismo, mutismo e desconexão motivacional-motora em síndromes catatônicas ligadas a humor ou psicose.",
            "biomarkerOrImaging": "Hipoperfusão frontal-cingulada observada em SPECT cerebral agudo.",
        },
        "motor_sma": {
            "alteration": "Bloqueio da iniciação e da modulação postural voluntária por perda da sinalização GABA-A e redução do retorno excitatório talâmico.",
            "everydayExample": "No normal, você muda de postura confortavelmente e abaixa o braço se alguém o levantar. Na catatonia, a AMS trava o programa motor no meio da execução ou congela a postura imposta.",
            "clinicalSymptoms": "Catalepsia (manutenção passiva de posturas contra a gravidade), flexibilidade cérea, postura fixa, ambitendência, careteamento e ecopraxia (imitação automática de movimentos).",
            "mediatorsAndFindings": "Desequilíbrio GABA-A / glutamato no polo motor frontal da alça córtico-subcortical; avaliada sistematicamente pela escala BFCRS.",
            "disorderAlteration": "Bloqueio funcional na iniciação e modulação motora por déficit GABA-A produz estupor, catalepsia, flexibilidade cérea e mutismo.",
            "biomarkerOrImaging": "fMRI mostra hipoativação da área motora suplementar durante tentativa de movimento, revertida por lorazepam.",
        },
        "caudate": {
            "alteration": "Comprometimento da integração cognitivo-motora na entrada dos gânglios da base, dificultando a seleção e a alternância de programas comportamentais.",
            "everydayExample": "O caudado ajuda a trocar suavemente de uma ação para outra conforme o contexto muda. Na catatonia, o comportamento fica preso em repetição estéril ou completamente parado.",
            "clinicalSymptoms": "Estereotipias (movimentos repetitivos, frequentes e sem objetivo), maneirismos (caricaturas estranhas de ações comuns) e rigidez comportamental.",
            "mediatorsAndFindings": "Recebe aferências do COF/CCA; altamente sensível ao bloqueio D2 excessivo por antipsicóticos típicos durante a catatonia ativa.",
            "disorderAlteration": "Desbalanço GABA/glutamato estriatal interrompe o fluxo da alça motora frontal-subcortical.",
            "biomarkerOrImaging": "Alterações funcionais da alça estriado-tálamo-cortical sensíveis a moduladores GABA-A.",
        },
        "putamen": {
            "alteration": "Disfunção na alça sensório-motora estriatal, bloqueando a fluidez do movimento voluntário ou liberando atividade motora frenética descontextualizada.",
            "everydayExample": "No normal, o putâmen executa movimentos automáticos suaves ao caminhar ou comer. Na catatonia, o sistema motor trava em imobilidade rígida ou dispara em agitação sem finalidade.",
            "clinicalSymptoms": "Imobilidade/estupor grave, resistência motora involuntária (negativismo) ou agitação catatônica não influenciada por estímulos externos.",
            "mediatorsAndFindings": "Equilíbrio GABA, glutamato e dopamina; antipsicóticos típicos são contraindicados na fase ativa pelo risco de agravar o bloqueio motor e precipitar catatonia maligna.",
            "disorderAlteration": "Estação receptora principal da alça motora travada por déficit de transmissão GABA-A e hiperexcitabilidade glutamatérgica.",
            "biomarkerOrImaging": "Reversão sintomática rápida no teste diagnóstico com lorazepam EV/IM.",
        },
        "gpi": {
            "alteration": 'Hiperatividade inibitória sobre o tálamo motor, mantendo o "freio" fechado sobre os comandos que deveriam retornar à Área Motora Suplementar.',
            "everydayExample": "O GPi atua como um portão que se abre quando você decide se levantar. Na catatonia estuporosa, esse portão permanece trancado, bloqueando a execução motora.",
            "clinicalSymptoms": "Estupor profundo, acinesia (ausência de atividade psicomotora) e incapacidade de iniciar alimentação ou deglutição (gerando risco de desidratação e trombose).",
            "mediatorsAndFindings": "Núcleo de saída GABAérgico dos gânglios da base; modulado favoravelmente por benzodiazepínicos (lorazepam) e ECT.",
            "disorderAlteration": "Saída inibitória alterada mantém bloqueio do disparo motor talâmico para a área motora suplementar.",
            "biomarkerOrImaging": "Normalização da alça pálido-talâmica após benzodiazepínicos ou ECT.",
        },
        "gpe": {
            "alteration": "Desregulação da via indireta motora nos gânglios da base, contribuindo para o desequilíbrio entre freio excessivo (estupor/catalepsia) e perda de controle (agitação/estereotipias).",
            "everydayExample": "O GPe ajuda a calibrar a força do freio motor para que o movimento nem trave nem dispare sem controle. Na catatonia, essa calibração falha.",
            "clinicalSymptoms": "Alternância entre rigidez/imobilidade e movimentos repetitivos anormais ou agitação catatônica.",
            "mediatorsAndFindings": "Estação GABAérgica intermediária entre o estriado e o núcleo subtalâmico (STN) dentro da alça motora subcortical.",
            "disorderAlteration": "Desregulação inibitória na via indireta contribui para rigidez, posturas mantidas (catalepsia) e flexibilidade cérea.",
            "biomarkerOrImaging": "Envolvimento funcional nos circuitos pálido-subtalâmicos motores.",
        },
        "stn": {
            "alteration": "Hiperexcitação glutamatérgica sobre o GPi, reforçando o travamento inibitório global dos movimentos voluntários na catatonia estuporosa.",
            "everydayExample": "O STN funciona como um freio de emergência momentâneo quando você precisa parar de repente. Na catatonia, esse freio fica pressionado continuamente.",
            "clinicalSymptoms": "Travamento motor súbito, ambitendência e manutenção rígida de posturas desconfortáveis.",
            "mediatorsAndFindings": "Glutamato excitatório (NMDA); ajuda a explicar o papel adjuvante de antagonistas NMDA (amantadina e memantina) em quadros refratários ao lorazepam.",
            "disorderAlteration": "Hiperatividade relativa do freio subtalâmico pode reforçar o congelamento motor e acinesia.",
            "biomarkerOrImaging": "Participação na via indireta/hiperdireta da alça motora frontal-subcortical.",
        },
        "thalamus": {
            "alteration": "Sofre supressão inibitória sustentada vinda do GPi na alça motora, deixando de reenviar o sinal excitatório necessário para a Área Motora Suplementar executar ações voluntárias.",
            "everydayExample": "O tálamo fecha o circuito devolvendo ao córtex motor o sinal verde para agir. Na catatonia, o sinal verde fica bloqueado e o paciente permanece imóvel mesmo compreendendo o que ocorre ao redor.",
            "clinicalSymptoms": "Estupor (ausência de atividade psicomotora e de interação ativa com o ambiente), mutismo e, na catatonia maligna, evolução com instabilidade autonômica grave (febre, taquicardia, labilidade pressórica) exigindo ECT imediata.",
            "mediatorsAndFindings": "Alça tálamo-cortical glutamatérgica sob controle GABAérgico do GPi; reativada rapidamente após teste do lorazepam ou ECT.",
            "disorderAlteration": "Relé bloqueado impede reativação cortical motora e exige diagnóstico diferencial cuidadoso com Delirium.",
            "biomarkerOrImaging": "Diagnóstico diferencial clínico obrigatório (BFCRS ≥3/12 sinais vs. atenção flutuante aguda do Delirium).",
        },
        "dlpfc": {
            "alteration": "Disfunção executiva e de controle psicomotor em quadros catatônicos graves, especialmente quando há sobreposição com delirium ou síndrome confusional orgânica.",
            "everydayExample": "No normal, o CPFdl sustenta a atenção desperta e orienta a ação intencional. Em catatonias orgânicas ou mistas, a desorganização pré-frontal agrava o bloqueio motor ou a agitação sem propósito.",
            "clinicalSymptoms": "Catatonia associada a quadros clínicos agudos, encefalopatia ou coexistência com delirium (ponto de corte ≥4 sinais catatônicos na BFCRS).",
            "mediatorsAndFindings": "Rastreio diferencial obrigatório contra delirium e encefalite anti-NMDAR (LCR e EEG com extreme delta brush), sobretudo diante de intolerância grave a antipsicóticos.",
            "disorderAlteration": "Prejuízo cognitivo-motor acompanha quadros catatônicos secundários a condições orgânicas graves como encefalite autoimune.",
            "biomarkerOrImaging": "Rastreio obrigatório para Encefalite Anti-NMDAR (LCR, EEG 'extreme delta brush') diante de intolerância grave a antipsicóticos.",
        },
        "hippocampus": {
            "alteration": "Região límbica classicamente acometida nas causas orgânicas e autoimunes de catatonia, com destaque para a encefalite anti-receptor NMDA.",
            "everydayExample": "Embora a catatonia idiopática/afetiva envolva sobretudo a alça motora frontal-subcortical, um hipocampo inflamado por autoanticorpos pode inaugurar catatonia grave em dias.",
            "clinicalSymptoms": "Catatonia aguda ou subaguda (<3 meses) acompanhada de psicose polimórfica, discinesias orofaciais, crises epilépticas, disautonomia e intolerância grave a antipsicóticos.",
            "mediatorsAndFindings": "Anticorpos IgG anti-GluN1 (receptor NMDA) no líquor (pesquisar teratoma ovariano em mulheres jovens) e hipersinal FLAIR temporal medial eventual na RM.",
            "disorderAlteration": "Sítio clássico de inflamação límbica e autoanticorpos contra receptores NMDA em catatonias orgânicas secundárias.",
            "biomarkerOrImaging": "RM cerebral (hipersinal FLAIR temporal medial ocasional), anticorpos anti-GluN1 no líquor e catatonia maligna.",
        },
    },
    "tei_tod": {
        "vmpfc": {
            "alteration": "Hipometabolismo da glicose (PET), menor integridade neuronal (↓ N-acetil aspartato) e falha no controle inibitório top-down sobre a amígdala diante de frustração ou provocação.",
            "everydayExample": 'No normal, diante de um "não" ou de uma provocação no trânsito, o CPFvm avalia as consequências e freia a raiva em segundos. No TEI/TOD, esse freio falha e a resposta impulsiva ou desafiadora sai sem filtro.',
            "clinicalSymptoms": "Explosões agressivas desproporcionais e sem premeditação no TEI; dificuldade de aceitar limites, discussão frequente com autoridades e baixa tolerância à frustração no TOD.",
            "mediatorsAndFindings": "Hipofunção serotoninérgica pré-frontal (5-HT); lesões focais do vmPFC elevam especificamente a agressividade reativa/impulsiva (e não a instrumental).",
            "disorderAlteration": "Hipofunção reduz o freio inibitório top-down sobre a amígdala durante provocação afetiva, permitindo escalada reativa rápida.",
            "biomarkerOrImaging": "fMRI demonstra menor conectividade funcional CPFvm–amígdala em respostas à frustração e ameaça social.",
        },
        "ofc": {
            "alteration": "Hipometabolismo orbitofrontal lateral em FDG-PET e menor integridade neuronal (↓ N-acetil aspartato), prejudicando a modulação de frustração e avaliação de consequências sociais diante de limites ou bloqueio de recompensa.",
            "everydayExample": "Ao receber uma negativa de um professor ou colega, o córtex orbitofrontal recalibra o impulso imediato considerando o prejuízo futuro. No TOD/TEI, o freio orbitofrontal falha e o indivíduo escala a discussão ou explode antes de ponderar os riscos.",
            "clinicalSymptoms": "Discussões recorrentes e desafio ativo diante de figuras de autoridade (TOD), ou reação agressiva desproporcional a contrariedades triviais sem ganho premeditado (TEI).",
            "mediatorsAndFindings": "Hipofunção serotoninérgica orbitofrontal (5-HT) e menor N-acetil aspartato inversamente proporcional à frequência de atos violentos em estudos de neuroimagem.",
            "disorderAlteration": "Hipometabolismo reduz a avaliação de consequências futuras e o controle de frustração quando uma expectativa de recompensa é bloqueada.",
            "biomarkerOrImaging": "FDG-PET mostra hipometabolismo orbitofrontal lateral em adultos com agressividade impulsiva recorrente.",
        },
        "acc": {
            "alteration": "Disfunção no monitoramento de conflitos sociais e na regulação emocional cognitiva, dificultando a detecção do momento de recuar em uma discussão ou frustração.",
            "everydayExample": "Ao perceber que uma conversa está ficando tensa, o CCA sinaliza o conflito e ajuda a mudar de estratégia. No TOD/TEI, o cérebro não desacelera diante do conflito e escala o confronto.",
            "clinicalSymptoms": "Comportamento argumentativo persistente, ressentimento, culpa transferida a terceiros (TOD) e perda rápida da autocrítica durante episódios explosivos (TEI).",
            "mediatorsAndFindings": "Conecta o controle executivo do CPFvm às respostas afetivas da amígdala e da ínsula; alvo indireto do treino de regulação emocional na TCC.",
            "disorderAlteration": "Redução da regulação cognitiva sobre o conflito afetivo favorece explosões agressivas reativas imediatas.",
            "biomarkerOrImaging": "Menor acoplamento funcional entre CCA e regiões límbicas durante tarefas de frustração.",
        },
        "amygdala": {
            "alteration": "Hiper-reatividade sustentada a estímulos de frustração, provocação ou ameaça social percebida (com maior volume da amígdala direita correlacionado à agressividade reativa), sem contenção adequada do CPFvm.",
            "everydayExample": "Um comentário atravessado gera incômodo breve que logo se dissipa. No TEI/TOD, a amígdala hiper-reativa amplifica o gatilho como se fosse um ataque grave, disparando raiva imediata.",
            "clinicalSymptoms": "Perda frequente da calma, hipersensibilidade a contrariedades (TOD) e crises súbitas de fúria verbal ou física desproporcionais ao gatilho (TEI).",
            "mediatorsAndFindings": "Hiperativação corticolímbica potencializada pela interação entre alelos de baixa atividade da MAOA e maus-tratos na infância, somada à baixa inibição serotoninérgica (5-HT).",
            "disorderAlteration": "Hiper-reatividade intensa aciona resposta de ameaça desproporcional, associada a maior volume amigdalino direito.",
            "biomarkerOrImaging": "Maior volume amigdalino direito + hiperativação em fMRI para faces ameaçadoras.",
        },
        "exa": {
            "alteration": "Hiperativação dos circuitos de estresse agudo e afeto negativo, amplificando a tensão emocional imediatamente antes e durante os episódios de explosão agressiva.",
            "everydayExample": "Sob estresse cotidiano, a EXA eleva o alerta sem desencadear descontrole motor. No TEI, ela alimenta a sensação crescente de pressão interna e irritação que culmina na descarga explosiva.",
            "clinicalSymptoms": "Tensão pré-crise, agitação emocional intensa e reatividade explosiva perante estressores psicossociais banais.",
            "mediatorsAndFindings": "Integra sinalização de estresse (CRF/noradrenalina) entre a amígdala, o hipotálamo e a substância cinzenta periaquedutal (PAG), contribuindo para a hiperativação autonômica (↓ VFC).",
            "disorderAlteration": "Amplifica reatividade sustentada ao estresse e resposta defensiva autonômica imediata.",
            "biomarkerOrImaging": "Associação com menor variabilidade da frequência cardíaca (VFC) e hiperativação simpática.",
        },
        "insula": {
            "alteration": "Amplificação interoceptiva dos estados corporais de raiva, frustração e injustiça percebida, intensificando a urgência emocional no TOD e nas crises do TEI.",
            "everydayExample": "Sentir o rosto esquentar ou o coração acelerar em uma contrariedade normalmente serve apenas de aviso para se acalmar. No TOD/TEI, a ínsula amplifica esse desconforto visceral e alimenta a reação irritável ou opositora.",
            "clinicalSymptoms": 'Sensação física súbita de "sangue fervendo" ou aperto durante explosões (TEI) e irritabilidade corporal persistente diante de limites ou correções (TOD).',
            "mediatorsAndFindings": "Integrada à alça CPFvm/CCA ↔ Amígdala/Ínsula; sensível a mediadores inflamatórios elevados no TEI (PCR e IL-6).",
            "disorderAlteration": "Potencializa percepção visceral de raiva e excitação somática aguda durante conflitos interpessoais.",
            "biomarkerOrImaging": "Hiperativação insular correlacionada a escores de raiva reativa e marcadores inflamatórios (PCR/IL-6).",
        },
        "accumbens": {
            "alteration": "Desregulação no processamento de recompensa e frustração, gerando reação aversiva desproporcional quando um desejo imediato é bloqueado por regras ou figuras de autoridade.",
            "everydayExample": "Quando uma recompensa é adiada, o estriado ventral tolera a espera sob controle do CPF. No TOD, a frustração do bloqueio dispara oposição imediata, teimosia e busca de confronto.",
            "clinicalSymptoms": "Baixa tolerância à frustração, recusa ativa a pedidos/regras e conflitos recorrentes em casa ou na escola (especialmente quando há comorbidade com TDAH, presente em 30–50% dos casos).",
            "mediatorsAndFindings": "Modulado por catecolaminas (dopamina/noradrenalina) e serotonina; o manejo ambiental por treino parental (reforço positivo estruturado de comportamentos adequados) recalibra diretamente essa contingência de recompensa.",
            "disorderAlteration": "Disfunção na frustração frente ao bloqueio de recompensa reforça comportamento desafiador e teimosia opositora no TOD.",
            "biomarkerOrImaging": "Sensível à recalibração por treinamento parental estruturado e tratamento de comorbidade com TDAH.",
        },
        "pag": {
            "alteration": "Desinibição descendente pela amígdala hiper-reativa durante gatilhos de raiva ou ameaça percebida, executando o programa motor e autonômico de ataque reativo.",
            "everydayExample": "A PAG existe para defender o organismo em perigo físico real (luta ou fuga). No TEI, ela é acionada indevidamente por uma discussão banal, liberando gritos, quebra de objetos ou agressão física impulsiva.",
            "clinicalSymptoms": "Explosões comportamentais súbitas, intensas e breves no TEI (vias A1 e A2), acompanhadas de descarga simpática aguda (taquicardia, sudorese, tensão muscular).",
            "mediatorsAndFindings": "Via efetora Amígdala/EXA → PAG, responsável pela expressão motora e pela hiperativação autonômica (↓ variabilidade da frequência cardíaca) da agressividade reativa.",
            "disorderAlteration": "Recebe disparo excitatório rápido da amígdala, executando a resposta motora/autonômica da agressividade reativa.",
            "biomarkerOrImaging": "Acoplamento hiperativo amígdala–PAG somado à elevação de marcadores inflamatórios (PCR e IL-6 no TEI).",
        },
        "raphe": {
            "alteration": 'Hipofunção serotoninérgica (5-HT) e menor responsividade à estimulação serotoninérgica, reduzindo o "freio" químico sobre a impulsividade e a agressividade reativa.',
            "everydayExample": "A serotonina funciona como o intervalo de pausa que permite pensar antes de reagir a uma provocação. Quando está hipofuncionante, o estímulo vira explosão quase instantaneamente.",
            "clinicalSymptoms": "Impulsividade agressiva recorrente (TEI), pavio curto, irritabilidade frequente e dificuldade de conter respostas hostis (TOD/TEI).",
            "mediatorsAndFindings": "Evidência neuroquímica mais replicada na agressividade reativa (associada à disponibilidade de 5-HTT / 5-HTTLPR e interação com MAOA); fundamenta o uso de ISRS (ex.: fluoxetina) no TEI quando psicoterapia isolada não basta.",
            "disorderAlteration": "Hipofunção serotoninérgica (5-HT) e variantes como MAOA em interação com ciclo coercitivo de Patterson elevam a impulsividade.",
            "biomarkerOrImaging": "Interação gene-ambiente (variantes MAOA + adversidade precoce) e melhora da irritabilidade com ISRS.",
        },
    },
    "tc": {
        "amygdala": {
            "alteration": "Diferentemente do TEI/TOD reativo, no TC com traços frios-insensíveis (CU/LPE) ocorre hiporreatividade emocional a expressões de medo/sofrimento alheio e redução do volume e da densidade de massa cinzenta (sobretudo à direita), somadas à menor ativação amigdalina-hipocampal.",
            "everydayExample": "No normal, ver alguém com medo ou dor dispara imediatamente a amígdala, gerando empatia e freando a agressão. No TC com traços CU, a amígdala quase não reage ao sofrimento da vítima, permitindo agressão proativa ou intimidação sem culpa.",
            "clinicalSymptoms": "Insensibilidade/falta de empatia, ausência de remorso ou culpa, crueldade física contra pessoas ou animais, ausência de medo e baixo condicionamento a punições (especificador LPE).",
            "mediatorsAndFindings": "Expressa receptores de oxitocina (OXTR) — variações genéticas e metilação pré-natal/neonatal de OXTR comprometem a ativação corticolímbica e predizem traços CU; associa-se ainda à hiporreatividade basal de cortisol (HHA) e baixa condutância cutânea.",
            "disorderAlteration": "Ao contrário da agressividade reativa, há HIPO-reatividade a medo/sofrimento alheio e menor volume amigdalino (sobretudo à direita).",
            "biomarkerOrImaging": "fMRI mostra hiporreatividade amigdaliana a faces de medo + menor volume direito + alterações de metilação/sinalização de OXTR.",
        },
        "insula": {
            "alteration": "Hipoatividade no processamento interoceptivo da empatia afetiva e da aversão ao dano, reduzindo a ressonância emocional interna diante da dor ou angústia de outras pessoas.",
            "everydayExample": 'Ao ver alguém se machucar, a ínsula anterior normalmente gera um "aperto" visceral de desconforto compartilhado que inibe comportamentos cruéis. No TC com traços CU, esse sinal corporal empático está silenciado.',
            "clinicalSymptoms": "Afeto superficial ou deficiente (expressões emocionais percebidas como insinceras ou manipuladoras), frieza diante do prejuízo causado a terceiros e indiferença ao desempenho escolar/social.",
            "mediatorsAndFindings": "Atua em conjunto com a amígdala no circuito de empatia e medo; sua hipoatividade acompanha o perfil periférico de hipoatividade autonômica simpática (baixa FC de repouso e menor reflexo startle).",
            "disorderAlteration": "Hipoativação insular anterior reduz empatia afetiva vicária diante da dor do outro em traços frios-insensíveis (LPE/CU).",
            "biomarkerOrImaging": "Resposta atenuada da ínsula anterior ao observar sofrimento alheio em fMRI.",
        },
        "vmpfc": {
            "alteration": "Embora o metabolismo pré-frontal possa permanecer relativamente preservado durante atos predatórios planejados, existe disfunção no eixo vmPFC–amígdala (comprometendo o valor afetivo das decisões) e menor sensibilidade à punição no circuito COF ↔ Accumbens, além de redução de massa cinzenta frontal.",
            "everydayExample": "No normal, o COF/CPFvm antecipa o peso moral e prático de uma punição futura (ser expulso, preso ou perder vínculos) e bloqueia a transgressão. No TC, o cálculo ignora o custo afetivo/punitivo e prioriza o ganho imediato ou domínio.",
            "clinicalSymptoms": "Violações graves e repetitivas de normas e direitos (mentiras frequentes para obter vantagens, invasões, furtos, incêndio/destruição deliberada de propriedade) com persistência do comportamento mesmo após punições severas.",
            "mediatorsAndFindings": "Hipofunção serotoninérgica (5-HT) e menor conectividade com o córtex cingulado posterior na Rede de Modo Padrão (DMN: mPFC–PCC); principal substrato que faz a punição isolada falhar no manejo de traços CU.",
            "disorderAlteration": "Desconexão funcional entre CPFvm, ACC e amígdala (com conectividade reduzida na DMN) prejudica empatia afetiva, culpa e marcadores somáticos.",
            "biomarkerOrImaging": "Hipoconectividade no eixo CPFvm–amígdala e menor conectividade da Rede de Modo Padrão em traços frios-insensíveis (LPE).",
        },
        "ofc": {
            "alteration": "Metabolismo executivo pode estar preservado em atos calculados, mas há falha marcada na atualização do erro de predição de punição e na aprendizagem reversa no circuito COF ↔ Accumbens, além de perda de massa cinzenta ventral.",
            "everydayExample": "Após ser punido por um furto ou mentira, o córtex orbitofrontal saudável atualiza o risco negativo para evitar repetir o ato. No TC, essa atualização punitiva falha e o ganho imediato continua vencendo a decisão.",
            "clinicalSymptoms": "Repetição de mentiras instrumentais, furtos, evasões e violações sérias de normas apesar de consequências disciplinares ou legais recorrentes.",
            "mediatorsAndFindings": "Menor sinalização no erro de predição de punição em fMRI e hipofunção serotoninérgica (5-HT), reforçando a necessidade de reforço positivo estruturado no PMT adaptado.",
            "disorderAlteration": "Metabolismo executivo pode estar preservado em atos friamente planejados, mas há falha na atualização de punição e aprendizagem reversa.",
            "biomarkerOrImaging": "Resposta atenuada ao erro de predição de punição em fMRI e redução de massa cinzenta frontal ventral.",
        },
        "acc": {
            "alteration": "Redução volumétrica de massa cinzenta e disfunção na integração entre monitoramento de conflito moral, empatia cognitiva e autorregulação comportamental.",
            "everydayExample": "Quando estamos prestes a quebrar uma regra importante, o CCA gera um sinal interno de conflito que freia a ação. No TC, esse sinal de conflito normativo é fraco, facilitando a transgressão repetitiva.",
            "clinicalSymptoms": "Desrespeito persistente a regras sociais e parentais (sair à noite proibido antes dos 13 anos, fugas noturnas, absenteísmo escolar frequente) e falta de autocrítica sobre o dano causado.",
            "mediatorsAndFindings": "Conecta o controle executivo frontal aos circuitos límbicos e à DMN; na adolescência, intervenções multimodais (MST, TCC de resolução de problemas e suporte escolar) buscam compensar essa falha de monitoramento.",
            "disorderAlteration": "Redução de massa cinzenta e menor conectividade na Rede de Modo Padrão (DMN) comprometem culpa e cognição socioemocional.",
            "biomarkerOrImaging": "Redução estrutural de massa cinzenta no CCA e menor conectividade intrínseca da DMN.",
        },
        "accumbens": {
            "alteration": "Desequilíbrio no processamento de reforço no circuito COF ↔ Accumbens: hipervalorização de recompensas imediatas e busca de sensações diante de baixa sensibilidade à punição e ao medo.",
            "everydayExample": "Em um jovem sem TC, o risco de punição freia o desejo de ganhar algo fácil de forma ilícita. No TC, a atração pela recompensa imediata ou pela adrenalina (busca de sensações) domina a decisão, favorecendo furtos, roubos e uso precoce de drogas.",
            "clinicalSymptoms": "Busca intensa por novidade/risco, furto, roubo, uso precoce e intenso de substâncias (forte preditor de progressão do TC para TPA adulto) e desinteresse por metas de longo prazo (como desempenho escolar).",
            "mediatorsAndFindings": 'Modulado por catecolaminas (dopamina/noradrenalina) e serotonina; essa sensibilidade preservada à recompensa é justamente a "porta de entrada" clínica do PMT modificado para traços CU, que substitui punições ineficazes por sistemas de recompensa tangível e reforço positivo.',
            "disorderAlteration": "Insensibilidade à punição somada à busca de sensações exige foco clínico em reforço positivo estruturado.",
            "biomarkerOrImaging": "Perfil autonômico/HHA hipoativo associado: baixa FC de repouso, menor condutância cutânea, menor condicionamento ao medo e hipocortisolismo basal.",
        },
        "pag": {
            "alteration": "Funciona como a via efetora final de comportamentos agressivos e de dominação no tronco encefálico, podendo ser recrutada tanto em agressões impulsivas (no TC sem traços CU) quanto na execução de agressão instrumental/predatória.",
            "everydayExample": "Fisiologicamente, a PAG só entra em ação para autodefesa diante de ameaça física iminente. No TC, é acionada em contextos de intimidação, lutas físicas iniciadas deliberadamente ou coerção de vítimas.",
            "clinicalSymptoms": "Agressão grave a pessoas e animais (bullying, início frequente de brigas, uso de armas capazes de causar dano grave, roubo com confrontação, coerção sexual).",
            "mediatorsAndFindings": "Recebe projeções descendentes da amígdala e do CPFvm; em casos de agressividade grave e refratária às abordagens psicossociais, a risperidona (sob protocolo NICE CG158, reavaliação em 3–4 semanas) atua indiretamente contendo o comportamento agressivo.",
            "disorderAlteration": "Via efetora mesencefálica que executa comportamentos de agressão, intimidação ou ataque (reativos ou instrumentais) comandados pelo eixo amígdala–CPFvm.",
            "biomarkerOrImaging": "Atuação na saída motora agressiva; contenção indireta por intervenção psicossocial intensiva e, quando grave/refratária, protocolo estrito de risperidona (NICE CG158).",
        },
    },
    "borderline": {
        "amygdala": {
            "promptHint": "Núcleo límbico temporal cuja hiper-reatividade diante de rejeição social e gatilhos interpessoais dispara labilidade rápida e retorno lento ao basal.",
            "alteration": "Hiperativação acentuada diante de sinais de ameaça ou rejeição social percebida, com retorno lento à linha de base emocional e menor acoplamento inibitório com o córtex pré-frontal.",
            "everydayExample": 'Quando alguém demora horas para responder uma mensagem, o cérebro regulado pondera ("deve estar ocupado") e acalma o incômodo. No TPB, a amígdala dispara pânico de abandono ou raiva intensa imediata, mantendo a ativação alta por horas.',
            "clinicalSymptoms": "Labilidade afetiva rápida e reativa a gatilhos interpessoais (diferente dos episódios autônomos do TAB), medo intenso de abandono real ou imaginado e agressividade impulsiva.",
            "mediatorsAndFindings": "fMRI demonstra hiper-reatividade amigdaliana + falha top-down pré-frontal, com agressividade reativa modulada por níveis de testosterona de forma dependente do sexo; DBT fortalece o controle sobre esse eixo.",
            "disorderAlteration": "Hiperativação marcada diante de sinais emocionais e percepção de abandono, sustentando hipersensibilidade afetiva e agressividade impulsiva no TPB.",
            "biomarkerOrImaging": "fMRI mostra hiper-reatividade amigdaliana + menor acoplamento com CPF, modulada de forma dependente do sexo pela testosterona.",
        },
        "dlpfc": {
            "promptHint": "Região frontal lateral cuja hipoativação regulatória impede a reavaliação cognitiva e o controle executivo top-down em crises interpessoais.",
            "alteration": "Hipoativação durante tarefas de regulação cognitiva das emoções, comprometendo o freio executivo top-down sobre a hiper-reatividade da amígdala e facilitando descontrole impulsivo sob estresse.",
            "everydayExample": "Em uma discussão conjugal, o CPFdl reavalia o contexto antes de agir para evitar palavras ou atos destrutivos. No TPB em crise interpessoal, esse freio executivo sai do ar, abrindo espaço para explosões ou autolesão para aliviar a dor emocional.",
            "clinicalSymptoms": "Dificuldade acentuada de modular a raiva intensa e controlar impulsos agudos (autolesão não suicida [NSSI], comportamento suicida recorrente, gastos e direção imprudentes).",
            "mediatorsAndFindings": "Menor recrutamento frontal lateral em fMRI de reavaliação cognitiva; psicoterapias como DBT e TFP promovem melhora do controle executivo-emocional, enquanto benzodiazepínicos agravam a desinibição paradoxal (evitar BZD).",
            "disorderAlteration": "Hipoativação regulatória reduz o controle top-down sobre a reatividade límbica (via DLPFC/ACC ⊣ Amígdala), dificultando retorno emocional à linha de base.",
            "biomarkerOrImaging": "fMRI durante tarefas de reavaliação cognitiva mostra menor recrutamento frontal lateral em comparação a controles.",
        },
        "vmpfc": {
            "promptHint": "Face pré-frontal medial e ventral integrada à Rede em Modo Padrão (junto ao PCC) que sustenta estabilidade identitária, autoconceito e extinção afetiva.",
            "alteration": "Desconexão frontolímbica e disfunção como polo anterior da Rede em Modo Padrão (DMN, eixo mPFC–córtex cingulado posterior [PCC]), prejudicando o processamento autorreferencial e a estabilidade identitária.",
            "everydayExample": "Após um desentendimento pontual, uma pessoa sabe quem é e reconhece qualidades e defeitos no outro ao mesmo tempo. No TPB, a disfunção da DMN gera autoconceito fragmentado e visão polarizada em preto e branco (idealização vs. desvalorização).",
            "clinicalSymptoms": "Perturbação grave e persistente da identidade, instabilidade marcada do senso de self/valores, relacionamentos instáveis e intensos e sentimento crônico de vazio.",
            "mediatorsAndFindings": "Alterações da DMN (mPFC–PCC; nota anatômica: PCC e mPFC atuam em rede integrada autorreferencial) somadas à arquitetura poligênica do GWAS 2026 (Streit et al., Nature Genetics: 11 loci, 9 genes).",
            "disorderAlteration": "Desconexão frontolímbica e disfunção da DMN (mPFC–PCC) prejudicam o processamento autorreferencial/autobiográfico, gerando autoconceito fragmentado e vazio crônico.",
            "biomarkerOrImaging": "Alterações da DMN (mPFC–PCC) em fMRI de repouso + sobreposição genética no GWAS 2026 (Streit et al., Nature Genetics).",
        },
        "ofc": {
            "promptHint": "Superfície cortical basal lateral acima das órbitas associada à contenção de atos impulsivos, avaliação de consequências e aprendizagem de contingências interpessoais.",
            "alteration": "Disfunção fronto-orbitofrontal lateral que reduz a ponderação afetiva de risco imediato e enfraquece a contenção de atos impulsivos diante de dor emocional aguda ou rejeição.",
            "everydayExample": "Mesmo com raiva após um término ou crítica, o córtex orbitofrontal avalia consequências antes de quebrar algo ou enviar mensagens destrutivas. Na crise do TPB, a urgência emocional atropela esse filtro.",
            "clinicalSymptoms": "Impulsividade em pelo menos duas áreas potencialmente autolesivas (gastos, sexo inseguro, uso de substâncias, compulsão alimentar, direção temerária) e instabilidade interpessoal.",
            "mediatorsAndFindings": "Alteração de conectividade fronto-límbica e modulação dependente do sexo por testosterona na agressividade reativa; habilidades de tolerância ao mal-estar na DBT ajudam a recompor a pausa decisória.",
            "disorderAlteration": "Desregulação orbitofrontal lateral contribui para impulsividade aguda (NSSI, gastos, substâncias) diante de afeto negativo intenso.",
            "biomarkerOrImaging": "Conectividade fronto-estriatal alterada e modulação pela testosterona na agressividade reativa; DBT atua na restauração da regulação.",
        },
        "acc": {
            "promptHint": "Córtex medial em arco acima do corpo caloso que coordena regulação de conflito emocional junto à região executiva frontal lateral.",
            "alteration": "Hipoativação regulatória na resolução de conflitos emocionais e desconexão com a amígdala, dificultando conter a dor afetiva diante de frustrações ou críticas interpessoais.",
            "everydayExample": "Ao perceber que uma conversa está escalando para uma briga, o CCA ajuda a reconhecer o conflito e modular o tom. No TPB, a dor da rejeição ocupa todo o campo mental e impede o freio.",
            "clinicalSymptoms": "Raiva inadequada e intensa ou dificuldade em controlá-la, crises interpessoais frequentes e sofrimento subjetivo intenso diante de separação.",
            "mediatorsAndFindings": "Falha da alça fronto-cingulada (DLPFC/ACC ⊣ Amígdala) em neuroimagem funcional; sintomatologia aguda tende a remitir mais rápido ao longo de 10–16 anos que sintomas temperamentais (estudos MSAD/CLPS).",
            "disorderAlteration": "Hipoativação regulatória em tarefas emocionais e desconexão com a amígdala agravam a disfunção de dor emocional e conflito interpessoal.",
            "biomarkerOrImaging": "Neuroimagem funcional evidencia falha na modulação top-down fronto-cingulada sobre a amígdala.",
        },
        "hippocampus": {
            "promptHint": "Estrutura arquicortical temporal medial que contextualiza memórias autobiográficas e aplica retroalimentação negativa sobre o eixo do estresse.",
            "alteration": "Redução volumétrica bilateral comprometendo a contextualização segura de memórias autobiográficas e enfraquecendo o feedback negativo sobre o eixo HHA em contextos de estresse precoce.",
            "everydayExample": "Em situação de tensão atual, o hipocampo saudável diferencia o presente seguro de mágoas antigas. No TPB (sobretudo com história de trauma/ambiente invalidante), gatilhos atuais reativam memórias intrusivas e dissociação transitória.",
            "clinicalSymptoms": "Sintomas dissociativos graves e transitórios ou ideação paranoide relacionada ao estresse (Critério 9), memórias emocionais intrusivas e alta comorbidade com TEPT (25–58%).",
            "mediatorsAndFindings": "Atrofia volumétrica parcial ligada a hipercortisolismo e metilação de NR3C1 (porém trauma infantil não é condição necessária nem suficiente — o modelo é transacional entre temperamento herdado e ambiente).",
            "disorderAlteration": "Redução volumétrica compromete a memória contextual e o feedback negativo do estresse, favorecendo memórias intrusivas e hiperexcitabilidade.",
            "biomarkerOrImaging": "Morfometria estrutural confirma redução bilateral do volume hipocampal associada a trauma precoce e estresse crônico.",
        },
        "insula": {
            "promptHint": "Lobo cortical profundo oculto no sulco lateral que processa dor emocional, sensibilidade à rejeição e sinais viscerais de vazio ou angústia.",
            "alteration": "Hiper-reatividade interoceptiva anterior diante de rejeição social e conflito afetivo, amplificando a vivência visceral de vazio, angústia e dor psíquica.",
            "everydayExample": "Ser excluído de uma conversa gera incômodo social passageiro em controles. No TPB, a ínsula anterior dispara uma dor visceral quase física diante da menor percepção de exclusão.",
            "clinicalSymptoms": "Sentimentos crônicos de vazio (sintoma temperamental de remissão mais lenta no MSAD), hipersensibilidade à rejeição, dissociação somatoforme e alívio paradoxal buscado via NSSI.",
            "mediatorsAndFindings": "fMRI demonstra hiperativação da ínsula anterior em paradigmas de exclusão social (Cyberball); DBT e MBT treinam mentalização e regulação interoceptiva.",
            "disorderAlteration": "Hiper-reatividade interoceptiva anterior amplifica vivência subjetiva de rejeição social, dor afetiva e dissociação sob estresse.",
            "biomarkerOrImaging": "fMRI demonstra hiperativação insular durante paradigmas de exclusão social (Cyberball) no TPB.",
        },
        "accumbens": {
            "promptHint": "Núcleo ventral dos gânglios da base envolvido na busca impulsiva por alívio rápido e sensibilidade à recompensa interpessoal.",
            "alteration": "Alteração no processamento de recompensa e alívio afetivo imediato, reforçando condutas impulsivas de regulação rápida do mal-estar e elevada vulnerabilidade a adicções.",
            "everydayExample": "Quando surge tédio ou tristeza intensa, a maioria procura atividades saudáveis graduais. No TPB, a busca imediata de alívio ou estímulo no estriado ventral favorece álcool, drogas ou compras impulsivas.",
            "clinicalSymptoms": "Altíssima comorbidade com Transtornos por Uso de Substâncias (~73% ao longo da vida no estudo NESARC), compulsões e impulsividade potencialmente autolesiva.",
            "mediatorsAndFindings": "Sinalização dopaminérgica estriatal ventral e sobreposição poligênica compartilhada com TUS, TDAH e autolesão identificada no GWAS 2026 (Streit et al.).",
            "disorderAlteration": "Alterações na resposta estriatal ventral a recompensa e punição reforçam comportamentos impulsivos e alta comorbidade com TUS (~73% no NESARC).",
            "biomarkerOrImaging": "Sinalização estriatal alterada somada a fatores poligênicos compartilhados com TUS e autolesão (GWAS 2026).",
        },
        "exa": {
            "promptHint": "Sistema subcortical ligado ao estresse crônico e hipervigilância interpessoal prolongada após gatilhos traumáticos.",
            "alteration": "Recrutamento sustentado dos circuitos de estresse e hipervigilância interpessoal pós-rejeição, alimentando estados prolongados de ansiedade, disforia e reatividade traumática.",
            "everydayExample": "Após um conflito interpessoal resolvido, o alerta físico desliga. No TPB com sobreposição traumática, a amígdala estendida mantém o organismo em tensão basal crônica e expectativa de nova rejeição.",
            "clinicalSymptoms": "Ansiedade comórbida (presente em até 90% dos pacientes), comorbidade com TEPT (25–58%), hipervigilância relacional e reatividade disfórica sustentada.",
            "mediatorsAndFindings": "Mediadores de estresse (CRF/noradrenalina) acoplados ao eixo neuroendócrino; psicoterapias estruturadas (DBT, GPM, MBT, TFP) atuam reduzindo crises e busca por alívio disfuncional.",
            "disorderAlteration": "Recrutada em estados sustentados de angústia pós-rejeição e hiperexcitação traumática em comorbidade frequente com TEPT (25–58%).",
            "biomarkerOrImaging": "Acoplamento funcional alterado com o eixo neuroendócrino de estresse em ambientes invalidantes.",
        },
        "hypothalamus": {
            "promptHint": "Centro diencefálico que dispara CRF após estresse precoce crônico e ambientes invalidantes, mantendo hiperatividade neuroendócrina.",
            "alteration": "Hiperativação do eixo HHA (com elevação de CRF) em parcela dos pacientes expostos a trauma infantil ou ambientes familiares invalidantes, alterando a curva fisiológica do cortisol.",
            "everydayExample": "O hipotálamo calibra a resposta hormonal de acordo com a demanda do dia. No TPB marcado por estresse precoce, o sistema pode operar hiper-reativo ao acordar ou frente a estressores relacionais.",
            "clinicalSymptoms": "Exaustão neuroendócrina ao estresse agudo, alterações de sono, irritabilidade disfórica e amplificação somática das crises de abandono.",
            "mediatorsAndFindings": "Eixo HHA com alteração do cortisol ao despertar e metilação do gene NR3C1; nuance obrigatória: estresse precoce eleva risco, mas nasce da transação com temperamento herdado (~70% de herdabilidade latente).",
            "disorderAlteration": "Hiperativação persistente do eixo HHA secundária a adversidades infantis sustenta vulnerabilidade neuroendócrina ao estresse agudo.",
            "biomarkerOrImaging": "Alterações no cortisol ao despertar e metilação epigenética do receptor de glicocorticoides (NR3C1).",
        },
        "pituitary": {
            "promptHint": "Glândula endócrina selar que amplifica a resposta de ACTH e cortisol sob estresse precoce, elevando sobrecarga alostática.",
            "alteration": "Secreção aumentada de ACTH em resposta ao estímulo hipotalâmico crônico e à resistência relativa ao feedback glicocorticoide em subgrupos com trauma precoce.",
            "everydayExample": "Em estresse pontual, a hipófise modula o pulso hormonal e logo retorna ao basal. Sob ativação neuroendócrina persistente no TPB traumatizado, sustenta hipercortisolismo secundário e sobrecarga biológica.",
            "clinicalSymptoms": "Sustenta vulnerabilidade somática ao estresse crônico e comorbidade com depressão (~82–85%) e TEPT.",
            "mediatorsAndFindings": "Cortisol elevado secundário à ativação CRF → ACTH e metilação epigenética de NR3C1; sem fármaco específico para TPB, sendo a recuperação ligada ao vínculo psicoterápico seguro e estável.",
            "disorderAlteration": "Hiperestimulação pelo eixo HHA gera hipercortisolismo secundário e resposta alterada ao teste neuroendócrino em subgrupos traumatizados.",
            "biomarkerOrImaging": "Alteração na curva de cortisol ao despertar e associação com histórico de estresse precoce (sem ser condição necessária/suficiente).",
        },
        "raphe": {
            "promptHint": "Núcleos da linha média do tronco responsáveis pelo tônus serotoninérgico modulador de impulsividade, humor e agressividade reativa.",
            "alteration": "Redução funcional da sinalização serotoninérgica nas projeções ascendentes pré-frontais e amigdalianas, enfraquecendo a contenção de impulsos autolesivos e reatividade agressiva.",
            "everydayExample": "A serotonina ajuda a manter estabilidade de humor e pausa antes de reagir. Quando desregulada junto à falha pré-frontal no TPB, pequenas frustrações podem precipitar NSSI ou explosões interpessoais.",
            "clinicalSymptoms": "Autolesão não suicida (NSSI), risco elevado de suicídio (exige rastreio sistemático SAFE-T / ASARI e manejo não punitivo), comorbidade com TDM (~82–85%) e ansiedade (até 90%).",
            "mediatorsAndFindings": "Serotonina (5-HT) e DA na impulsividade (ocitocina permanece experimental); revisão Cochrane 2022 mostrou certeza muito baixa a baixa para fármacos — 1ª linha é psicoterapia (DBT/MBT/TFP/GPM) e APA 2023 exige regra em 3 etapas contra polifarmácia.",
            "disorderAlteration": "Redução funcional serotoninérgica contribui para irritabilidade, autolesão impulsiva e elevada comorbidade com depressão (~82–85%) e ansiedade (até 90%).",
            "biomarkerOrImaging": "Estudos PET/genéticos apontam menor síntese/ligação 5-HT pré-frontal; revisão Cochrane 2022 destaca psicoterapias (DBT/MBT/TFP/GPM) como 1ª linha.",
        },
    },
    "outros_tp": {
        "vmpfc": {
            "promptHint": "Território pré-frontal medial ventral que participa de marcadores afetivos, valoração moral e controle inibitório em múltiplos transtornos de personalidade.",
            "alteration": "Opera de forma compartilhada entre os Clusters A, B e C na integração entre emoção, normas morais e ameaça social, porém em direções opostas conforme o diagnóstico (desconexão afetiva no Antissocial vs. hiper-regulação rígida/evitação ansiosa no Cluster C).",
            "everydayExample": "No Cluster B (Antissocial), a desconexão CPFvm–amígdala enfraquece culpa e empatia moral diante de manipulação fria; no Cluster C (Evitativo/Dependente), a hipersensibilidade a crítica ou abandono trava a tomada de decisão autônoma.",
            "clinicalSymptoms": "Manipulação sem remorso (Antissocial), ameaça ao estatuto/admiração (Narcisista), teatralidade superficial (Histriônico) ou submissão e medo de rejeição (Dependente/Evitativo).",
            "mediatorsAndFindings": "Mecanismo compartilhado com forte variabilidade direcional (sem mecanismo único consensual); avaliação dimensional pela Secção III (AMPD) e CID-11 foca funcionamento do self e interpessoal.",
            "disorderAlteration": "Desconexão ou modulação atípica entre CPFvm e amígdala muda de sentido conforme o cluster (frieza moral no Antissocial vs. insegurança social no Grupo C).",
            "biomarkerOrImaging": "Achados de conectividade frontolímbica variam por perfil dimensional (AMPD / CID-11); herdabilidade geral dos TPs varia de 24% a 72%.",
        },
        "ofc": {
            "promptHint": "Superfície cortical basal lateral associada à avaliação de consequências futuras, atualização de punição e rigidez comportamental.",
            "alteration": "Regula o peso das consequências futuras, o risco social e o controle de frustração; apresenta prejuízo na atualização de punição no Antissocial e rigidez normativa egossintônica no TOCP.",
            "everydayExample": "Enquanto no Antissocial o COF ignora punições futuras por ganho imediato, no TOCP (4,32% no Ocidente) o indivíduo impõe regras rígidas perfeccionistas mesmo perdendo prazo e eficiência.",
            "clinicalSymptoms": "Desrespeito persistente a normas desde o TC prévio (Antissocial) versus perfeccionismo rígido, ordem e controle egossintônicos sem obsessões/compulsões focais (TOCP vs. TOC).",
            "mediatorsAndFindings": "Neuroimagem sugere hipofunção orbitofrontal em decisões morais/risco (Antissocial) vs. controle rígido de erro/ordem (TOCP); TCC e Terapia do Esquema são base no Grupo C.",
            "disorderAlteration": "Falha na atualização de consequências (Antissocial/Narcisista) ou controle rígido egossintônico (TOCP) refletindo direções opostas no mesmo eixo.",
            "biomarkerOrImaging": "Diferenças de conectividade frontal ventral nos Clusters B e C; nenhum fármaco aprovado especificamente para TOCP ou TP Antissocial.",
        },
        "dlpfc": {
            "promptHint": "Região frontal executiva ligada a flexibilidade cognitiva, planejamento motor/abstrato e vulnerabilidade do espectro esquizofrênico no Grupo A.",
            "alteration": "Mostra perfis contrastantes entre clusters: vulnerabilidade executivo-cognitiva leve do espectro esquizofrênico no TP Esquizotípico (Cluster A) versus controle executivo excessivamente rígido e perfeccionista no TOCP (Cluster C).",
            "everydayExample": "No Esquizotípico, o pensamento tende a associações excêntricas e mágicas sem psicose franca sustentada; no TOCP, o planejamento racional torna-se tão rígido em listas e detalhes que impede concluir a tarefa.",
            "clinicalSymptoms": "Pensamento mágico, fala excêntrica e desconforto na proximidade (Esquizotípico — herdabilidade 72%) versus perfeccionismo egossintônico incapacitante (TOCP — arquitetura genética parcialmente distinta de Evitativo/Dependente).",
            "mediatorsAndFindings": "Compartilhamento parcial de vulnerabilidade dopaminérgica/executiva com esquizofrenia no Esquizotípico vs. base psicoterapêutica (TCC / Terapia do Esquema) no Grupo C.",
            "disorderAlteration": "Disfunção executiva compartilhada com espectro esquizofrênico (Esquizotípico) em contraste com hipercontrole executivo egossintônico (TOCP).",
            "biomarkerOrImaging": "Esquizotípico possui a maior herdabilidade estimada do DSM-5 (72%) e comorbidade com psicose breve, esquizofreniforme e esquizofrenia.",
        },
        "acc": {
            "promptHint": "Arco cortical medial responsável por monitoramento de conflito moral, empatia e vigilância diante de crítica ou rejeição.",
            "alteration": "Participa do monitoramento de conflito social e moral em direções distintas: resposta atenuada ao dano alheio no Antissocial versus hipermonitoramento de crítica, erro ou hostilidade no Paranoide, Evitativo e TOCP.",
            "everydayExample": "Um comentário neutro pode passar despercebido no Esquizoide, acender suspeita imediata de má-fé no Paranoide (sem delírio fixo) ou desencadear autocrítica paralisante no Evitativo/TOCP.",
            "clinicalSymptoms": "Desconfiança rígida e rancor (Paranoide), inibição por medo de crítica (Evitativo), rigidez de regras (TOCP) ou indiferença ao sofrimento alheio (Antissocial).",
            "mediatorsAndFindings": "Rede fronto-cingulada compartilhada sem mecanismo único exclusivo; atenção à evolução clínica: sintomas de TP modulam-se por fatores genéticos e ambiente único não partilhado.",
            "disorderAlteration": "Monitoramento reduzido de conflito moral (Antissocial) oposto ao hipermonitoramento defensivo/perfeccionista (Paranoide, Evitativo, TOCP).",
            "biomarkerOrImaging": "Alterações cinguladas anteriores sobrepostas parcialmente a outros diagnósticos psiquiátricos (inclusive TPB).",
        },
        "amygdala": {
            "promptHint": "Complexo nuclear temporal anterior que calibra medo, vigilância de ameaça social e ressonância afetiva em múltiplos direcionamentos.",
            "alteration": "Exemplo paradigmático de que não existe mecanismo cerebral único: a amígdala tende à hiporresponsividade ao medo e sofrimento alheio no Antissocial, mas opera hipervigilante à ameaça ou rejeição no Paranoide, Evitativo e Dependente.",
            "everydayExample": "No Paranoide, a amígdala lê hostilidade rígida em gestos comuns (sem paranoia apenas transitória de crise como no TPB); no Evitativo, dispara medo intenso de rejeição apesar do desejo de vínculo; no Antissocial, falha em sentir apreensão diante de risco ou dor alheia.",
            "clinicalSymptoms": "Frieza sem remorso (Antissocial), desconfiança rígida e contra-ataques (Paranoide, h² 66%), medo intenso de crítica (Evitativo) ou ansiedade de separação com submissão passiva (Dependente, 0,78% no Ocidente).",
            "mediatorsAndFindings": "O contraste bidirecional na amígdala comprova por que falamos em mecanismos compartilhados operantes em direções distintas — e que alterações límbicas descritas no TPB não são exclusivas dele.",
            "disorderAlteration": "Polaridade bidirecional: hiporresponsiva ao medo/empatia no Antissocial versus hipervigilante à ameaça/rejeição no Paranoide, Evitativo e Dependente.",
            "biomarkerOrImaging": "Base neurofuncional diferencial entre manipulação fria (Antissocial), suspeita rígida (Paranoide) e fobia social/esquiva (Evitativo).",
        },
        "hippocampus": {
            "promptHint": "Estrutura arquicortical temporal medial ligada a memória contextual de ameaça, adaptação ao estresse e espectro cognitivo.",
            "alteration": "Integra o processamento contextual de experiências sociais e a retroalimentação sobre o eixo HHA, participando da vulnerabilidade cognitivo-perceptiva (Esquizotípico) e da memória de rejeição ou estresse crônico (Cluster C).",
            "everydayExample": "No Paranoide e no Esquizotípico, memórias sociais são codificadas com viés de suspeita ou significados excêntricos; no Evitativo, lembranças de humilhação reforçam a esquiva social contínua.",
            "clinicalSymptoms": "Rancor persistente (Paranoide), distorções perceptivas sutis (Esquizotípico), esquiva generalizada de interações (Evitativo) e vulnerabilidade sob estresse ambiental.",
            "mediatorsAndFindings": "Interage com o eixo HHA e fatores genéticos (ex.: 72% de herdabilidade no Esquizotípico e sobreposição genética direta entre TP Evitativo e Fobia Social, diferenciados pelo ambiente único).",
            "disorderAlteration": "Participa da contextualização de estressores e de memórias socioemocionais nos Clusters A, B e C.",
            "biomarkerOrImaging": "Acoplamento hipocampal com eixo HHA e redes córtico-estriatais conforme o perfil clínico.",
        },
        "insula": {
            "promptHint": "Região cortical profunda no sulco lateral encarregada de ressonância empática, interocepção e sensibilidade à avaliação social.",
            "alteration": "Media a ressonância afetiva frente ao outro e a sensibilidade visceral ao estatuto social: reduzida na frieza empática do Antissocial/Narcisista e atenuada na distância afetiva do Esquizoide.",
            "everydayExample": "Ao ver um colega constrangido ou magoado, a ínsula gera desconforto empático. No Narcisista (ferida central na ameaça ao estatuto) e no Antissocial, a empatia visceral cai; no Esquizoide, predomina indiferença afetiva genuína sem sofrimento pela solidão.",
            "clinicalSymptoms": "Falta de empatia (Narcisista, h² 24%, e Antissocial, h² 38%), frieza emocional sem anseio por intimidade (Esquizoide, h² 55–59%) ou busca exagerada de aceitação/atenção.",
            "mediatorsAndFindings": "Estudos de empatia à dor e avaliação interpessoal; no Narcisista, embora a literatura psicoterapêutica ainda seja escassa, estudo recente sugere benefício clínico com MBT.",
            "disorderAlteration": "Hipoatividade empática (Antissocial/Narcisista) e baixa ressonância emocional social (Esquizoide) contrastam com hipersensibilidade social (Evitativo).",
            "biomarkerOrImaging": "Modulação diferencial nos eixos de empatia, interocepção e resposta a crítica social.",
        },
        "accumbens": {
            "promptHint": "Estação ventral dos gânglios da base que processa motivação social, recompensa imediata e reforço por atenção ou estatuto.",
            "alteration": "Exibe perfis opostos de recompensa e saliência social: baixa motivação por recompensa social no Esquizoide, versus alta busca de recompensa imediata no Antissocial, busca contínua de atenção no Histriônico e busca de admiração no Narcisista.",
            "everydayExample": "Um ambiente social cheio de gente quase não desperta interesse no Esquizoide; já no Histriônico (busca de atenção com teatralidade) ou no Antissocial (ganho imediato/substâncias), o sistema de recompensa direciona intensamente o comportamento.",
            "clinicalSymptoms": "Ausência de desejo de proximidade (Esquizoide), busca teatral de atenção sem vazio crônico/NSSI grave (Histriônico), necessidade de admiração (Narcisista) e TUS comórbido no Antissocial (53% álcool; 37% outras drogas).",
            "mediatorsAndFindings": "Dopamina mesolímbica (VTA → NAc); polimorfismos dopaminérgicos no Antissocial e distinção clara de recompensa social reduzida no Esquizoide (sem o anseio doloroso de vínculo do Evitativo).",
            "disorderAlteration": "Saliência de recompensa reduzida no Esquizoide versus busca imediata/hedônica ou de atenção/estatuto no Grupo B.",
            "biomarkerOrImaging": "Antissocial: forte associação com TUS (álcool 53%, outras drogas 37%) e distúrbios do sono (~50%).",
        },
        "vta": {
            "promptHint": "Origem mesencefálica dopaminérgica que energiza motivação social, busca de recompensas e vulnerabilidade cognitivo-perceptiva.",
            "alteration": "Alimenta tanto a busca impulsiva de recompensa imediata (Grupo B — Antissocial/Histriônico) quanto a vulnerabilidade dopaminérgica compartilhada com o espectro esquizofrênico no TP Esquizotípico (Grupo A) e o desinteresse afiliativo no Esquizoide.",
            "everydayExample": "No Esquizotípico, oscilações dopaminérgicas favorecem ideias de referência sutis e pensamento mágico sem psicose crônica plena; no Antissocial, impulsionam busca de sensações apesar de punições.",
            "clinicalSymptoms": "Sintomas cognitivo-perceptivos leves e excentricidade (Esquizotípico), retraimento anedônico social (Esquizoide) ou impulsividade/TUS (Antissocial).",
            "mediatorsAndFindings": "Via dopaminérgica mesolímbica/mesocortical e variação interindividual modulada por fatores genéticos + ambiente único não partilhado.",
            "disorderAlteration": "Energização dopaminérgica elevada na busca de recompensa (Grupo B) e vulnerabilidade compartilhada de espectro no Esquizotípico (Grupo A).",
            "biomarkerOrImaging": "Espectro dopaminérgico compartilhado no Esquizotípico (comorbidade com psicose breve, esquizofreniforme e esquizofrenia).",
        },
        "raphe": {
            "promptHint": "Núcleos serotoninérgicos medianos do tronco cujo tônus alterado (e variantes MAOA/5-HT) modula impulsividade, humor e ansiedade.",
            "alteration": "Participa da modulação serotoninérgica transversal da impulsividade agressiva (Antissocial, em interação com polimorfismos de MAOA e triptofano-hidroxilase) e dos transtornos ansioso-depressivos altamente comórbidos no Cluster C.",
            "everydayExample": "Enquanto no Antissocial a disfunção 5-HT/MAOA associa-se a impulsividade sem culpa, no Evitativo ou Dependente a ansiedade comórbida (sobreposta à Fobia Social) leva à retração ou submissão.",
            "clinicalSymptoms": "Impulsividade agressiva (Antissocial), ansiedade social generalizada (Evitativo) e depressão/ansiedade comórbidas em múltiplos TPs.",
            "mediatorsAndFindings": "Sem fármaco aprovado específico para nenhum TP (nem Antissocial nem TOCP); fármacos são usados apenas para comorbidades confirmadas (depressão, ansiedade/Fobia Social, TUS).",
            "disorderAlteration": "Polimorfismos de 5-HT/MAOA na impulsividade (Grupo B) e vulnerabilidade afetiva/ansiosa compartilhada no Grupo C.",
            "biomarkerOrImaging": "Estudos genético-moleculares no TP Antissocial (h² ~38%) e sobreposição clínica com Fobia Social e depressão no Cluster C.",
        },
        "lc": {
            "promptHint": "Principal núcleo noradrenérgico do tronco encefálico regulando vigília, alerta de ameaça, resposta simpática e sono.",
            "alteration": "Calibra o nível de vigilância e alerta autonômico: elevado frente a ameaças percebidas ou críticas (Paranoide, Evitativo, Dependente) e associado à alta prevalência de insônia e distúrbios do sono (~50%) observada no Grupo C e no TP Antissocial.",
            "everydayExample": "No Paranoide, o sistema de alerta permanece em guarda constante interpretando intenções como hostis; no Evitativo, o alerta autonômico dispara diante de exposição social ou risco de rejeição.",
            "clinicalSymptoms": "Hipervigilância relacional (Paranoide), ansiedade social e esquiva (Evitativo), insônia crônica (~50% no Grupo C e distúrbios do sono ~50% no Antissocial).",
            "mediatorsAndFindings": "Noradrenalina (NA) e ativação simpática; manejo prioriza TCC no Cluster C e higiene do sono / abordagem de comorbidades sem benzodiazepínicos crônicos.",
            "disorderAlteration": "Alerta autonômico aumentado na desconfiança e ansiedade social (Paranoide/Grupo C) e envolvimento nos distúrbios do sono (~50%).",
            "biomarkerOrImaging": "Alta prevalência de distúrbios do sono/insônia (~50% no Grupo C e Antissocial) agravando disfunção interpessoal diurna.",
        },
        "hypothalamus": {
            "promptHint": "Centro integrador do eixo HHA que coordena resposta neuroendócrina ao estresse crônico e ritmos neurovegetativos entre os Clusters A, B e C.",
            "alteration": "Coordena o eixo de estresse neuroendócrino de modo heterogêneo: ativação persistente diante de ameaça social e ansiedade de separação (Paranoide, Evitativo, Dependente) versus menor reatividade autonômica/cortisol em perfis antissociais.",
            "everydayExample": "Diante de separação ou perda de suporte, o paciente Dependente aciona alerta intenso e reage com submissão passiva para manter cuidado (ao contrário da raiva explosiva do TPB).",
            "clinicalSymptoms": "Estresse somático e insônia no Grupo C, medo intenso de separação/insegurança (Dependente) e hipervigilância contínua (Paranoide).",
            "mediatorsAndFindings": "Eixo CRF–ACTH–cortisol interagindo com ambiente único não partilhado; no Cluster A, Paranoide também associa-se clinicamente a IMC elevado e coocorrência com Grupo B.",
            "disorderAlteration": "Heterogeneidade do eixo HHA entre hiper-reatividade ansiosa/de separação (Grupo C e Paranoide) e menor ativação aversiva (Antissocial).",
            "biomarkerOrImaging": "Associações epidemiológicas incluem insônia ~50% (Grupo C / Antissocial) e associação de Paranoide com IMC elevado.",
        },
        "pituitary": {
            "promptHint": "Glândula endócrina efetora do eixo HHA que traduz comandos hipotalâmicos em secreção de ACTH e cortisol durante estresse interpessoal.",
            "alteration": "Efetora neuroendócrina das diferenças de reatividade ao estresse entre clusters, respondendo de forma exacerbada em transtornos marcados por apreensão social (Evitativo/Dependente) e hipervigilância paranoide.",
            "everydayExample": "Enquanto estressores interpessoais crônicos mantêm carga neuroendócrina elevada no Evitativo e no Dependente, o manejo psicoterápico focado no funcionamento do self e interpessoal (AMPD / CID-11) reduz a sobrecarga.",
            "clinicalSymptoms": "Vulnerabilidade crônica ao estresse interpessoal, ansiedade somática e alta prevalência clínica (qualquer TP: 7,8% global / 12,16% no Ocidente, >24% na atenção primária e ≥40% em serviços especializados).",
            "mediatorsAndFindings": "Eixo HHA (ACTH/cortisol) como via adaptativa comum sem especificidade diagnóstica isolada — reforçando que os achados neurobiológicos são compartilhados entre diagnósticos e orientam avaliação dimensional.",
            "disorderAlteration": "Resposta neuroendócrina HHA proporcional ao grau de ameaça social e ansiedade de separação ou rejeição em cada TP.",
            "biomarkerOrImaging": "Prevalência comunitária: Cluster C ~5,0% (TOCP 4,32%; Dependente 0,78%), Cluster A ~3,8%, Cluster B ~2,8%.",
        },
    },
}


SUBSTANCE_COMPARISON_TUS: dict[str, Any] = {
    "mouseParty": {
        "title": "🐭 Veja na Sinapse: Mouse Party (University of Utah)",
        "buttonLabel": "🐭 Explorar sinapse no Mouse Party (Univ. of Utah) ↗",
        "url": "https://learn.genetics.utah.edu/content/addiction/mouse/",
        "description": "No Atlas 3D você vê o circuito macroscópico comum a todas as drogas. Para enxergar o nível microscópico — como cada substância manipula receptores e transportadores para elevar a dopamina — abra o simulador interativo Mouse Party (learn.genetics.utah.edu/content/addiction/mouse/).",
        "tip": "Dica: compare primeiro a Cocaína (bloqueio direto do DAT) com Heroína e Maconha (desligam o freio GABAérgico sobre a dopamina) e depois veja Álcool e LSD.",
    },
    "substances": [
        {
            "id": "alcool",
            "name": "Álcool",
            "shortName": "Álcool",
            "highlightStructures": ["vta", "accumbens", "vmpfc", "ofc", "hippocampus", "lc"],
            "highlightPathways": ["1. Mesolímbica (Intoxicação / DA)", "2. Estresse / Abstinência"],
            "synapseMechanism": "Potencializa GABA-A (inibição) e bloqueia NMDA (glutamato), desinibindo a liberação de DA na via VTA–NAc.",
            "acuteIntoxication": "Desinibição inicial → ataxia, lentificação e alteração de comportamento/sensório (sobreponível à Encefalopatia de Wernicke).",
            "withdrawalAndEmergencies": "6–48h: tremores, sudorese, taquicardia e convulsões (10–30%). Alucinose alcoólica (12–48h, lúcido com crítica) vs. Delirium Tremens (48–96h, confusão global, hiperatividade simpática, mortalidade 15–40% → 1–4% com BZD). Síndrome de Wernicke–Korsakoff: tiamina IV urgente.",
        },
        {
            "id": "cocaina_crack",
            "name": "Cocaína / Crack",
            "shortName": "Cocaína / Crack",
            "highlightStructures": ["vta", "accumbens", "vep", "caudate", "amygdala"],
            "highlightPathways": ["1. Mesolímbica (Intoxicação / DA)"],
            "synapseMechanism": "Bloqueia o transportador de dopamina (DAT) (e de NA/adrenalina), represando monoaminas na fenda; também bloqueia canais rápidos de Na⁺ cardíacos.",
            "acuteIntoxication": "Toxíndrome simpaticomimética: euforia/agitação, taquicardia, hipertensão, dor torácica (queixa nº 1 na emergência) e psicose paranoide.",
            "withdrawalAndEmergencies": "Abstinência: fase de crash (disforia, fadiga, hiperfagia, sonhos vívidos). Complicações: vasoespasmo coronariano α₁, trombose (TXA2), IAM, AVC/dissecção carotídea, arritmias e cocaetileno (com álcool); evitar betabloqueadores puros na intoxicação ativa.",
        },
        {
            "id": "opioides",
            "name": "Opioides",
            "shortName": "Opioides",
            "highlightStructures": ["vta", "accumbens", "lc", "exa"],
            "highlightPathways": ["1. Mesolímbica (Intoxicação / DA)", "2. Estresse / Abstinência"],
            "synapseMechanism": 'Liga-se a receptores opioides μ em interneurônios GABAérgicos na VTA, "desligando o freio" e inundando o NAc de dopamina.',
            "acuteIntoxication": "Tríade clássica da overdose: miose puntiforme, bradipneia (depressão respiratória fatal — reverter com naloxona) e coma; uso crônico gera hiperalgesia.",
            "withdrawalAndEmergencies": "Abstinência (rebote do locus coeruleus): dor intensa, vômitos, taquicardia e hiperatividade simpática — gravíssima se precipitada por antagonista (naltrexona) ou buprenorfina fora do momento COWS.",
        },
        {
            "id": "cannabis",
            "name": "Cannabis (Maconha)",
            "shortName": "Cannabis",
            "highlightStructures": ["vta", "accumbens", "hippocampus", "amygdala", "dlpfc"],
            "highlightPathways": ["1. Mesolímbica (Intoxicação / DA)"],
            "synapseMechanism": "Agonismo de receptores CB1 pré-sinápticos (modulação no NAc), reduzindo liberação de GABA inibitório e elevando dopamina.",
            "acuteIntoxication": "Alteração perceptiva/relaxamento ou ansiedade aguda, hiperemia conjuntival, xerostomia e hiperfagia.",
            "withdrawalAndEmergencies": "Abstinência (DSM-5): irritabilidade, ansiedade, insônia e perda de apetite (50–95% em usuários pesados). Complicações: psicose induzida e Síndrome de Hiperêmese Canabinoide (dessensibilização de TRPV1; alívio com banhos quentes).",
        },
        {
            "id": "tabaco",
            "name": "Tabaco (Nicotina)",
            "shortName": "Tabaco",
            "highlightStructures": ["vta", "accumbens", "insula", "dlpfc"],
            "highlightPathways": ["1. Mesolímbica (Intoxicação / DA)", "4. Gatilhos e Hipofrontalidade (Craving)"],
            "synapseMechanism": "Ativa receptores nicotínicos colinérgicos (α₄β₂) diretamente sobre neurônios dopaminérgicos da VTA.",
            "acuteIntoxication": "Sem entidade diagnóstica formal de intoxicação no DSM-5 (avaliação alinhada aos 11 critérios de Transtorno por Uso de Substâncias).",
            "withdrawalAndEmergencies": "Abstinência (DSM-5): fissura intensa, irritabilidade e bradicardia sinusal. Alerta crítico: hidrocarbonetos da fumaça (não a TRN) induzem CYP1A2 — ao parar de fumar, reduzir clozapina (30–50%), olanzapina (15–36%) e cafeína pela metade na 1ª semana.",
        },
        {
            "id": "lsd",
            "name": "Alucinógenos (LSD)",
            "shortName": "LSD",
            "highlightStructures": ["dlpfc", "vmpfc", "ofc", "acc", "insula"],
            "highlightPathways": ["4. Gatilhos e Hipofrontalidade (Craving)"],
            "synapseMechanism": "Agonismo parcial 5-HT2A (mimetiza a serotonina em circuitos corticais, modulando percepção sem a mesma via compulsiva clássica de DA).",
            "acuteIntoxication": "Ilusões perceptivas, sinestesia, distorção temporal/sensorial e risco de psicose aguda induzida.",
            "withdrawalAndEmergencies": "Sem síndrome de abstinência reconhecida no DSM-5. Complicação: Transtorno Perceptivo Persistente por Alucinógenos (flashbacks / HPPD) e quadros psicóticos agudos.",
        },
    ],
}


CLUSTER_COMPARISON_OUTROS_TP: dict[str, Any] = {
    "methodologicalNote": "Nota metodológica: falamos em mecanismos neurofisiológicos compartilhados (e nunca em neurofisiologia generalizada). Não existe um mecanismo cerebral único para todos os Transtornos de Personalidade: os mesmos sistemas operam em direções opostas ou distintas em cada diagnóstico, e muitas alterações descritas no TP Borderline não são exclusivas dele.",
    "clusters": [
        {
            "id": "cluster_a",
            "label": "Cluster A · Excêntrico / Estranho",
            "prevalence": "3,8%",
            "colorClass": "cluster-a",
            "disorders": [
                {
                    "id": "paranoide",
                    "name": "TP Paranoide",
                    "shortName": "Paranoide",
                    "highlightStructures": ["amygdala", "vmpfc", "ofc", "acc"],
                    "highlightPathways": ["Controle Frontolímbico e Regulação Emocional"],
                    "systemsLabel": "Amígdala, CPFvm/COF e CCA (vigilância rígida de ameaça)",
                    "clinicalCore": "Desconfiança rígida e invasiva de que os outros exploram, enganam ou prejudicam; guarda rancor persistente e reage com contra-ataques rápidos.",
                    "keyDifferential": "Sem delírios fixos bizarros ou sistematizados do Transtorno Delirante / Esquizofrenia; desconfiança rígida e estável (diferente da paranoia transitória reativa ao estresse no TPB).",
                    "heritabilityAndManagement": "Herdabilidade estimada em 66%; agregação familiar intragrupo A e associação com IMC elevado e coocorrência com Grupo B.",
                },
                {
                    "id": "esquizoide",
                    "name": "TP Esquizoide",
                    "shortName": "Esquizoide",
                    "highlightStructures": ["accumbens", "vta", "insula", "vmpfc", "ofc"],
                    "highlightPathways": ["Recompensa e Processamento Social"],
                    "systemsLabel": "Núcleo Accumbens, VTA, Ínsula e CPFvm/COF (baixa saliência social/recompensa)",
                    "clinicalCore": "Distanciamento social persistente, faixa emocional restrita/fria e ausência genuína de desejo de intimidade ou elogios.",
                    "keyDifferential": "Diferente do TP Evitativo: o Esquizoide não sofre nem anseia dolorosamente por aceitação; diferente do Esquizotípico: não apresenta distorções perceptivas ou pensamento mágico.",
                    "heritabilityAndManagement": "Herdabilidade de 55% a 59%; retraimento por desinteresse afetivo genuíno (sem necessidade de forçar socialização invasiva fora das demandas funcionais do paciente).",
                },
                {
                    "id": "esquizotipico",
                    "name": "TP Esquizotípico",
                    "shortName": "Esquizotípico",
                    "highlightStructures": ["dlpfc", "vta", "accumbens", "hippocampus"],
                    "highlightPathways": ["Recompensa e Processamento Social", "Controle Frontolímbico e Regulação Emocional"],
                    "systemsLabel": "CPFdl, VTA, Núcleo Accumbens e Hipocampo (espectro dopaminérgico/cognitivo)",
                    "clinicalCore": "Desconforto agudo em relações próximas acompanhado de pensamento mágico/excêntrico, ideias de referência e alterações perceptivas sutis.",
                    "keyDifferential": "Pertence ao espectro esquizofrênico sem atingir psicose franca sustentada (diferencia-se de Esquizofrenia pelo não preenchimento de fase ativa psicótica contínua).",
                    "heritabilityAndManagement": "Herdabilidade de 72% (a maior entre os TP do DSM-5); forte comorbidade com transtorno psicótico breve, esquizofreniforme, esquizofrenia e TUS.",
                },
            ],
        },
        {
            "id": "cluster_b",
            "label": "Cluster B · Dramático / Errático",
            "prevalence": "2,8%",
            "colorClass": "cluster-b",
            "disorders": [
                {
                    "id": "antissocial",
                    "name": "TP Antissocial",
                    "shortName": "Antissocial",
                    "highlightStructures": ["vmpfc", "ofc", "amygdala", "insula", "accumbens", "vta", "raphe"],
                    "highlightPathways": [
                        "Controle Frontolímbico e Regulação Emocional",
                        "Recompensa e Processamento Social",
                        "Sistemas Monoaminérgicos (5-HT / NA)",
                    ],
                    "systemsLabel": "COF/CPFvm, Amígdala, Ínsula, NAc/VTA e Rafe (empatia ↓, recompensa ↑, MAOA/5-HT)",
                    "clinicalCore": "Padrão invasivo de violação de direitos desde a adolescência (pré-requisito: Transtorno de Conduta antes dos 15 anos), manipulação fria, impulsividade e ausência de remorso.",
                    "keyDifferential": "Vs. TPB: sem pânico de abandono, vazio crônico nem busca desesperada de vínculo; diferencia-se também do Narcisista (ferida por estatuto) pela exploração instrumental fria.",
                    "heritabilityAndManagement": "Herdabilidade ~38%; comorbidade altíssima com TUS (53% álcool, 37% outras drogas) e distúrbios do sono (~50%). Sem fármaco específico (tratar comorbidades).",
                },
                {
                    "id": "histrionico",
                    "name": "TP Histriônico",
                    "shortName": "Histriônico",
                    "highlightStructures": ["amygdala", "accumbens", "vmpfc", "ofc"],
                    "highlightPathways": ["Recompensa e Processamento Social", "Controle Frontolímbico e Regulação Emocional"],
                    "systemsLabel": "Amígdala, Núcleo Accumbens e CPFvm/COF (reatividade emocional e reforço social)",
                    "clinicalCore": "Emotividade excessiva e busca incessante de atenção, com teatralidade, sugestionabilidade e afeto rapidamente mutável e superficial.",
                    "keyDifferential": "Vs. TPB: embora busque atenção e aprovação, não apresenta colapso identitário grave, vazio crônico profundo nem autolesão (NSSI) recorrente.",
                    "heritabilityAndManagement": "Herdabilidade de 31% em entrevistas (0,63 em modelos latentes); alta coocorrência intragrupo B e abordagem centrada em psicoterapia.",
                },
                {
                    "id": "narcisista",
                    "name": "TP Narcisista",
                    "shortName": "Narcisista",
                    "highlightStructures": ["vmpfc", "ofc", "insula", "amygdala", "accumbens"],
                    "highlightPathways": ["Recompensa e Processamento Social", "Controle Frontolímbico e Regulação Emocional"],
                    "systemsLabel": "CPFvm/COF, Ínsula, Amígdala e NAc (empatia reduzida e regulação de status)",
                    "clinicalCore": "Grandiosidade (em fantasia ou comportamento), necessidade constante de admiração, falta de empatia e hipersensibilidade defensiva a críticas.",
                    "keyDifferential": "Vs. TPB: a ferida nuclear decorre da ameaça ao estatuto/autoimagem grandiosa (não sentir-se admirado ou especial), e não do pânico de abandono.",
                    "heritabilityAndManagement": "Herdabilidade de 24%; literatura psicoterapêutica ainda escassa, mas estudo recente aponta possível benefício clínico com Terapia Baseada em Mentalização (MBT).",
                },
            ],
        },
        {
            "id": "cluster_c",
            "label": "Cluster C · Ansioso / Medroso",
            "prevalence": "5,0%",
            "colorClass": "cluster-c",
            "disorders": [
                {
                    "id": "evitativo",
                    "name": "TP Evitativo",
                    "shortName": "Evitativo",
                    "highlightStructures": ["amygdala", "vmpfc", "ofc", "acc", "hypothalamus", "pituitary"],
                    "highlightPathways": ["Controle Frontolímbico e Regulação Emocional", "Eixo HHA e Resposta ao Estresse"],
                    "systemsLabel": "Amígdala, CPFvm/COF, CCA e Eixo HHA (ameaça social e estresse)",
                    "clinicalCore": "Inibição social generalizada, sentimentos profundos de inadequação e hipersensibilidade à avaliação negativa ou rejeição, gerando grande sofrimento.",
                    "keyDifferential": "Deseja vínculo humano (diferente do Esquizoide) e evita aproximação por medo de humilhação em vez de buscar cuidado contínuo submisso (diferente do Dependente).",
                    "heritabilityAndManagement": "Forte sobreposição genética com Fobia Social (vulnerabilidade comum modulada pelo ambiente único); insônia ~50% no Grupo C. 1ª linha: TCC.",
                },
                {
                    "id": "dependente",
                    "name": "TP Dependente",
                    "shortName": "Dependente",
                    "highlightStructures": ["amygdala", "vmpfc", "ofc", "hypothalamus", "pituitary"],
                    "highlightPathways": ["Eixo HHA e Resposta ao Estresse", "Controle Frontolímbico e Regulação Emocional"],
                    "systemsLabel": "Amígdala, CPFvm/COF e Eixo HHA (ansiedade de separação e estresse)",
                    "clinicalCore": "Necessidade generalizada e excessiva de ser cuidado, gerando comportamento submisso/apegado, insegurança extrema e incapacidade de decidir sozinho.",
                    "keyDifferential": "Vs. TPB: ambos temem separação ou abandono, mas o TP Dependente responde com submissão passiva e concordância, não com raiva explosiva nem vazio agressivo.",
                    "heritabilityAndManagement": "Menos frequente no Ocidente (~0,78% na comunidade); elevada comorbidade com depressão, transtornos ansiosos e traços evitativos.",
                },
                {
                    "id": "tocp",
                    "name": "TP Obsessivo-Compulsivo (TOCP)",
                    "shortName": "TOCP",
                    "highlightStructures": ["vmpfc", "ofc", "dlpfc", "acc", "insula"],
                    "highlightPathways": ["Controle Frontolímbico e Regulação Emocional"],
                    "systemsLabel": "CPFvm/COF, CPFdl, CCA e Ínsula (controle executivo rígido e monitoramento)",
                    "clinicalCore": "Preocupação generalizada com ordem, perfeccionismo, controle mental/interpessoal e teimosia às custas da flexibilidade, abertura e eficiência.",
                    "keyDifferential": "Vs. TOC: traços rígidos no TOCP são egossintônicos (o indivíduo os vê como corretos e admiráveis), sem obsessões intrusivas angustiantes nem rituais compulsivos focais egodistônicos.",
                    "heritabilityAndManagement": "Mais prevalente no Ocidente (4,32% na comunidade); arquitetura genética parcialmente distinta do Evitativo/Dependente. Base em TCC e Terapia do Esquema (sem fármaco específico).",
                },
            ],
        },
    ],
}


GUIDED_STEPS: dict[str, list[dict[str, Any]]] = {
    "tag": [
        {
            "stepNumber": 1,
            "title": "Amígdala (Núcleo Central — CeA): O Detector de Ameaças Hipersensível",
            "badge": "Alarme Emocional",
            "highlightStructures": ["amygdala"],
            "highlightPathways": [],
            "cameraPreset": {"pos": [-116, 12, -104], "target": [0, -18, 4]},
            "keyPoints": [
                "O núcleo central da amígdala (CeA) é o motor da hiper-reatividade emocional no TAG.",
                "Diferente do pânico (crise súbita), aqui o alarme fica ligado de forma crônica e flutuante diante de incertezas.",
            ],
            "mechanism": "O núcleo central da amígdala (CeA) funciona como o detector de perigo do cérebro e mantém densas conexões com o córtex límbico, tálamo, hipocampo e hipotálamo. No TAG, esse núcleo entra em hiper-reatividade persistente frente a estímulos ambíguos ou imprevisíveis, disparando respostas de alerta mesmo sem ameaça imediata.",
            "everydayExample": "No funcionamento normal, se o telefone toca tarde da noite, a amígdala dispara um susto rápido, mas assim que você vê quem é e confirma que está tudo bem, o alarme desliga. No TAG, mesmo sem o telefone tocar, a simples possibilidade de algo dar errado mantém o alarme aceso em modo contínuo (ansiedade flutuante).",
            "symptomLinks": [
                {
                    "mediator": "Glutamato / Mioinositol na amígdala (↑) + GABA (↓)",
                    "effect": "Redução da sinalização inibitória GABAérgica favorece hiperexcitabilidade emocional, gerando estado constante de hipervigilância e sensação de estar 'no limite' ou com os 'nervos à flor da pele'.",
                },
                {
                    "mediator": "Polimorfismo NPY (rs5574) e SLC6A4",
                    "effect": "Associam-se à hiperativação amigdaliana e a traços de preocupação antecipatória.",
                },
            ],
            "narration": "O núcleo central da amígdala (CeA) funciona como detector de perigo e, no TAG, entra em hiper-reatividade persistente frente a estímulos ambíguos ou imprevisíveis, mantendo ansiedade flutuante mesmo sem ameaça imediata.",
            "keyTakeaway": "CeA hiper-reativa amplifica incerteza → motor da ansiedade flutuante no TAG.",
        },
        {
            "stepNumber": 2,
            "title": "CPFvm/CPFdl ⊣ Amígdala: Quando o Freio Racional Falha",
            "badge": "Falha Top-Down",
            "highlightStructures": ["vmpfc", "dlpfc", "acc", "amygdala"],
            "highlightPathways": ["Freio Frontolímbico (↓)", "Alça da Preocupação"],
            "cameraPreset": {"pos": [-146, 44, -168], "target": [0, 0, -16]},
            "keyPoints": [
                "O eixo fisiopatológico central do TAG é: amígdala hiperativa + falha do freio inibitório do CPF ventromedial e dorsolateral.",
                "A intolerância à incerteza mantém a cadeia de preocupações cotidianas e comportamentos sutis de segurança.",
            ],
            "mechanism": "Em condições fisiológicas, o córtex pré-frontal ventromedial (CPFvm) e o dorsolateral (CPFdl) exercem um freio inibitório (controle top-down) sobre a amígdala, contextualizando o risco real e encerrando o alerta. No TAG, essa modulação pré-frontal falha, deixando a alça da preocupação rodando sem conseguir frear o disparo amigdaliano.",
            "everydayExample": "Imagine lembrar de uma conta apertada para pagar no fim do mês. Em um pensamento normal, o córtex pré-frontal analisa o saldo, cria um plano de pagamento e acalma a amígdala ('está resolvido'). No TAG, mesmo após fazer as contas, o CPF não consegue sustentar esse freio: o medo da incerteza prevalece e a mente salta em cadeia ('e se atrasar? e se surgir outro gasto? e se eu perder o emprego?'), levando a reler mensagens, checar o extrato várias vezes ou procrastinar.",
            "symptomLinks": [
                {
                    "mediator": "Falha inibitória GABAérgica / 5-HT no eixo CPF–Amígdala",
                    "effect": "Sustenta dificuldade manifesta de controlar preocupações migratórias (finanças, saúde, trabalho, família), gerando indecisão, irritabilidade e dificuldade de concentração ('branco' na mente).",
                },
                {
                    "mediator": "ISRS / IRSN (1ª linha terapêutica)",
                    "effect": "Ao inibir a recaptação de serotonina (bloqueio do SERT), ajudam a restaurar gradualmente a eficiência do controle top-down do CPF sobre a amígdala (resposta plena em 4–8 semanas).",
                },
            ],
            "narration": "Em condições normais, CPFvm e CPFdl aplicam freio top-down sobre a amígdala; no TAG essa modulação falha frente à intolerância à incerteza, mantendo a alça da preocupação rodando continuamente.",
            "keyTakeaway": "Amígdala hiperativa + falha do freio inibitório CPFvm/CPFdl é o eixo central do TAG.",
        },
        {
            "stepNumber": 3,
            "title": "Eixo HPA (Hipotálamo–Hipófise–Adrenal) e Locus Coeruleus: Cortisol, AVP e Noradrenalina no Corpo",
            "badge": "Eixo HPA e Simpático",
            "highlightStructures": ["amygdala", "hippocampus", "hypothalamus", "pituitary", "lc"],
            "highlightPathways": ["Eixo HPA (CRF + AVP → Cortisol ↑)", "Projeção Noradrenérgica"],
            "cameraPreset": {"pos": [-118, -4, -96], "target": [0, -18, 12]},
            "keyPoints": [
                "O hipocampo normalmente freia o eixo HPA, mas no TAG a amígdala hiperativa vence esse freio e ativa o hipotálamo (CRF + AVP).",
                "A soma de cortisol sustentado + noradrenalina (locus coeruleus) explica o cansaço, a insônia e os sintomas autonômicos.",
            ],
            "mechanism": "Enquanto o hipocampo exerce controle supressor sobre o eixo HPA, a amígdala hiper-reativa estimula os neurônios parvocelulares do núcleo paraventricular do hipotálamo a secretar CRF em sinergia com a vasopressina (AVP). Essa dupla estimula a hipófise anterior (ACTH) e o córtex adrenal, sustentando a liberação de cortisol. Em paralelo, o locus coeruleus aumenta a descarga de noradrenalina (NA) e a hiperexcitação autonômica simpática.",
            "everydayExample": "O eixo HPA e a noradrenalina existem para emergências agudas — como frear bruscamente o carro para evitar uma batida — e deveriam desligar minutos depois. No TAG, preocupações cotidianas mantêm esse 'modo emergência' ligado por meses: o corpo reage como se estivesse em perigo físico real mesmo quando o paciente está sentado trabalhando ou tentando dormir.",
            "symptomLinks": [
                {
                    "mediator": "CRF + AVP (Vasopressina)",
                    "effect": "A AVP atua em sinergia com o CRF na hipófise durante o estresse crônico, potencializando a liberação de ACTH e impedindo que o eixo HPA se desligue facilmente.",
                },
                {
                    "mediator": "Cortisol elevado cronicamente",
                    "effect": "Fragmenta o sono (insônia ou sono inquieto e insatisfatório), gera fadigabilidade fácil e cansaço matinal, reduz a neuroplasticidade/BDNF no hipocampo (enfraquecendo ainda mais o freio do HPA e piorando atenção/memória) e gera sobrecarga biológica cumulativa (incluindo erosão acelerada de telômeros em estudos longitudinais).",
                },
                {
                    "mediator": "Noradrenalina (↑) / Hiperatividade Simpática",
                    "effect": "Produz tensão muscular crônica (nuca, ombros, mandíbula e cefaleia tensional), inquietação motora, palpitações, sudorese, tremores, boca seca e sintomas gastrointestinais (náuseas, desconforto epigástrico, diarreia).",
                },
            ],
            "narration": "A amígdala hiperativa vence o freio hipocampal e ativa hipotálamo (CRF + AVP) → hipófise (ACTH) → cortisol, enquanto o locus coeruleus eleva noradrenalina (NA), explicando fadiga, insônia e sintomas autonômicos.",
            "keyTakeaway": "Cortisol sustentado (CRF + AVP) + NA (locus coeruleus) traduzem preocupação em fadiga, insônia e tensão.",
        },
        {
            "stepNumber": 4,
            "title": "Ínsula Anterior e Núcleos da Rafe (5-HT): Como o Corpo Amplifica a Ansiedade",
            "badge": "Interocepção e 5-HT",
            "highlightStructures": ["insula", "amygdala", "raphe"],
            "highlightPathways": ["Projeção Serotoninérgica"],
            "cameraPreset": {"pos": [-138, 18, -112], "target": [-10, -10, 4]},
            "keyPoints": [
                "A ínsula lê os sinais de dentro do corpo (interocepção); no TAG ela fica hiper-reativa e amplifica desconfortos físicos.",
                "A queda do tônus serotoninérgico (núcleos da rafe) reduz a modulação do estresse e explica por que queixas somáticas levam o paciente primeiro à UBS/clínico.",
            ],
            "mechanism": "A ínsula anterior integra a percepção consciente dos estados viscerais e somáticos (interocepção), enquanto os núcleos da rafe fornecem modulação serotoninérgica (5-HT) estabilizadora sobre a resposta ao estresse. No TAG, a redução da atividade serotoninérgica (modulada por variantes do transportador SLC6A4 / 5-HTTLPR-rs25531) associa-se à hiper-reatividade da amígdala e da ínsula anterior.",
            "everydayExample": "Em um organismo equilibrado, sentir o coração acelerar após subir escadas ou perceber o ombro tenso no fim do dia é registrado como algo normal e logo ignorado. No TAG, a ínsula hiper-reativa amplia esse aperto no peito, a tontura ou o desconforto no estômago e envia um sinal de urgência de volta para a amígdala ('algo sério está acontecendo comigo'), fechando um ciclo entre sintoma físico e preocupação.",
            "symptomLinks": [
                {
                    "mediator": "Ínsula Anterior hiper-reativa",
                    "effect": "Explica a predominância de queixas físicas na consulta inicial (dor cervical, cefaleia tensional, tontura, aperto epigástrico), exigindo diagnóstico diferencial cuidadoso contra causas orgânicas (ex.: hipertireoidismo, arritmias, anemia) sem atribuir tudo automaticamente à ansiedade.",
                },
                {
                    "mediator": "Serotonina (↓ 5-HT) / SERT (SLC6A4)",
                    "effect": "Reduz o filtro modulador sobre estresse e medo; variantes como o alelo S interagem com trauma infantil e estresse crônico elevando o cortisol salivar.",
                },
            ],
            "narration": "A ínsula anterior amplifica sinais viscerais (interocepção) enquanto a queda do tônus 5-HT da rafe (SLC6A4/5-HTTLPR) reduz a modulação do estresse, retroalimentando queixas somáticas e alarme.",
            "keyTakeaway": "Ínsula hiper-reativa + ↓5-HT da Rafe fecham o ciclo entre desconforto físico e preocupação.",
        },
    ],
    "toc": [
        {
            "stepNumber": 1,
            "title": 'COF e CCA: O "Detector de Erros" Travado Aberto',
            "badge": "Detector de Erro",
            "highlightStructures": ["ofc", "vmpfc", "acc"],
            "highlightPathways": ["CSTC — Via Direta (Hiperativa)"],
            "cameraPreset": {"pos": [-116, 22, -176], "target": [0, 0, -28]},
            "keyPoints": [
                "O córtex orbitofrontal (COF) e o córtex cingulado anterior (CCA) funcionam como um radar de erro e risco; no TOC, eles entram em hipermetabolismo persistente.",
                'Esse sinal contínuo de "algo está errado ou incompleto" gera a urgência subjetiva que alimenta as obsessões.',
            ],
            "mechanism": "Em equilíbrio, o córtex orbitofrontal (COF) avalia consequências e risco de dano, enquanto o córtex cingulado anterior (CCA) monitora conflitos e detecta erros comportamentais. No TOC, exames de neuroimagem demonstram hipermetabolismo e hiperativação dessa dupla cortical, que dispara um sinal incessante de alerta e dúvida mesmo quando a tarefa já foi concluída corretamente.",
            "everydayExample": 'Ao sair de casa, você gira a chave, ouve o trinco bater e o seu COF/CCA desliga o alerta: "porta trancada, siga o dia". No TOC, o detector de erro não desliga após a checagem: o cérebro mantém a sensação visceral de que a porta ficou aberta ou o gás vazando, gerando pensamentos intrusivos indesejados e repetitivos ("e se entrarem e machucarem minha família?") que só aliviam temporariamente se o indivíduo voltar para conferir várias vezes.',
            "symptomLinks": [
                {
                    "mediator": "Hiperatividade Glutamatérgica Córtico-Estriatal (↑)",
                    "effect": "O glutamato excitatório amplifica o disparo do COF e do CCA em direção ao estriado, sustentando obsessões intrusivas, egodistônicas e repetitivas (contaminação, dúvida/dano, simetria, escrupulosidade).",
                },
                {
                    "mediator": "Fenômenos Sensoriais",
                    "effect": 'A hiperativação fronto-estriatal também produz desconfortos físico-táteis ou sensação de "incompletude" (not just right experiences) que precedem a necessidade de executar o ritual.',
                },
            ],
            "narration": "O córtex orbitofrontal (COF/vmPFC) e o cingulado anterior (CCA) entram em hipermetabolismo persistente, mantendo o detector de erros e risco travado aberto mesmo após a tarefa concluída.",
            "keyTakeaway": 'Hipermetabolismo de COF + CCA gera sinal contínuo de "algo está errado ou incompleto".',
        },
        {
            "stepNumber": 2,
            "title": "Alça CSTC: Desequilíbrio entre Via Direta (↑) e Via Indireta (↓)",
            "badge": "Alça CSTC Travada",
            "highlightStructures": ["ofc", "vmpfc", "caudate", "putamen", "gpi", "gpe", "stn", "snr", "thalamus"],
            "highlightPathways": ["CSTC — Via Direta (Hiperativa)", "CSTC — Via Indireta (Hipoativa)"],
            "cameraPreset": {"pos": [-132, 42, -124], "target": [0, 2, -6]},
            "keyPoints": [
                "O núcleo central da fisiopatologia do TOC é a hiperatividade da via direta (excitatória) sobre a via indireta (inibitória) na alça córtico-estriado-tálamo-cortical (CSTC).",
                "Sem o freio da via indireta, o tálamo reexcita continuamente o córtex pré-frontal, prendendo o paciente em um loop de pensamento e ritual.",
            ],
            "mechanism": "A alça CSTC conecta o córtex (COF/CCA) ao estriado (caudado e putâmen), passa pelos gânglios da base (GPi, GPe, STN, SNr) e retorna pelo tálamo ao córtex. Fisiologicamente, a via direta (Córtex → Estriado → GPi/SNr → Tálamo → Córtex) funciona como um acelerador que inicia rotinas motoras e cognitivas, enquanto a via indireta (Estriado → GPe → STN → GPi/SNr → Tálamo) funciona como o freio que encerra a rotina. No TOC, a via direta domina a indireta: o GPi/SNr fica excessivamente inibido e libera o tálamo para bombardear o COF de volta em retroalimentação positiva.",
            "everydayExample": 'Quando você lava as mãos após usar o transporte público, a via direta inicia o ato de ensaboar e, 20 segundos depois, a via indireta entra em ação para encerrar o comportamento. No TOC, o botão de "parar" da via indireta falha: mesmo com as mãos limpas e ressecadas, o tálamo continua reenviando o comando de alerta ao COF, compelindo o paciente a lavar repetidamente segundo regras rígidas ou contar mentalmente até neutralizar a angústia.',
            "symptomLinks": [
                {
                    "mediator": "Glutamato (↑) e Gene SLC1A1 (EAAT3)",
                    "effect": "Alterações no transportador neuronal de glutamato EAAT3 e hiperatividade excitatória mantêm o loop córtico-estriatal preso, explicando o benefício adjuvante de moduladores glutamatérgicos (como memantina e lamotrigina) em casos refratários.",
                },
                {
                    "mediator": "Sobreposição com Gânglios da Base e PANDAS/PANS",
                    "effect": "Como o circuito passa diretamente pelo estriado e pálido, o TOC apresenta forte sobreposição clínica com tiques/Síndrome de Tourette, coreia de Sydenham e subtipos pediátricos autoimunes pós-infecciosos (PANDAS/PANS), nos quais autoanticorpos atingem interneurônios colinérgicos estriatais.",
                },
            ],
            "narration": "A via direta excitatória domina a via indireta inibitória na alça CSTC: o GPi/SNr fica hiperinibido e desinibe o tálamo, que reexcita continuamente o córtex orbitofrontal.",
            "keyTakeaway": "Via direta (↑) > via indireta (↓) prende o loop córtico-estriado-tálamo-cortical.",
        },
        {
            "stepNumber": 3,
            "title": "Núcleos da Rafe (5-HT) e Dopamina Estriatal: Moduladores do Filtro",
            "badge": "5-HT e Dopamina",
            "highlightStructures": ["raphe", "ofc", "vmpfc", "caudate", "putamen"],
            "highlightPathways": ["Modulação Serotoninérgica"],
            "cameraPreset": {"pos": [-124, 18, -112], "target": [0, -10, 4]},
            "keyPoints": [
                "A serotonina (núcleos da rafe) modula a flexibilidade do COF e do estriado; por isso ISRS em doses altas e clomipramina são primeira linha no TOC.",
                "O excesso de dopamina nos gânglios da base reforça hábitos compulsivos e justifica a potencialização com antipsicóticos atípicos em baixa dose.",
            ],
            "mechanism": "Os núcleos da rafe projetam vias serotoninérgicas (5-HT) ascendentes para o córtex orbitofrontal e o estriado, ajudando a modular a sensibilidade ao erro e a flexibilidade cognitiva. Paralelamente, aferências dopaminérgicas nos gânglios da base e convergências corticolímbicas no estriado ventral reforçam a transição de comportamentos intencionais para hábitos rígidos e automáticos.",
            "everydayExample": "Se um quadro na parede estiver levemente torto, uma pessoa sem TOC pode notar, ajeitar uma vez (ou ignorar) e mudar o foco de atenção facilmente. No TOC, a baixa eficiência modulatória serotoninérgica no COF somada à hiperatividade dopaminérgica estriatal impede a troca de foco: o cérebro trata a assimetria como uma urgência insuportável e transforma o ato de alinhar objetos em um ritual obrigatório e repetitivo.",
            "symptomLinks": [
                {
                    "mediator": "Serotonina (5-HT)",
                    "effect": "A resposta clínica exige inibição potente e sustentada da recaptação de serotonina — com ISRS escalonados até doses elevadas (equivalentes a 60–80 mg/dia de fluoxetina) por um ensaio mínimo de 12 semanas, ou clomipramina como alternativa.",
                },
                {
                    "mediator": "Dopamina nos Gânglios da Base (↑)",
                    "effect": "Concentrações dopaminérgicas elevadas no estriado facilitam o engajamento compulsivo (e agonistas dopaminérgicos podem até induzir sintomas obsessivo-compulsivos); na falha parcial aos ISRS, doses baixas de antipsicóticos atípicos (risperidona 1–3 mg/dia ou aripiprazol 5–10 mg/dia) reduzem o disparo estriatal em cerca de um terço dos pacientes.",
                },
            ],
            "narration": "A queda de modulação serotoninérgica da Rafe reduz a flexibilidade do COF/estriado, enquanto o excesso dopaminérgico estriatal cristaliza o comportamento compulsivo.",
            "keyTakeaway": "5-HT regula o filtro fronto-estriatal (ISRS dose alta); ↑DA reforça hábitos (antipsicótico atípico em baixa dose).",
        },
        {
            "stepNumber": 4,
            "title": "Circuito do Hábito Compulsivo e Aprendizagem Inibitória (EPR)",
            "badge": "Reforço e EPR",
            "highlightStructures": ["ofc", "vmpfc", "acc", "caudate", "putamen", "thalamus"],
            "highlightPathways": ["CSTC — Via Direta (Hiperativa)", "Modulação Serotoninérgica"],
            "cameraPreset": {"pos": [-136, 36, -138], "target": [0, 0, -10]},
            "keyPoints": [
                "Cada ritual motor ou mental alivia a ansiedade por alguns minutos, mas reforça negativamente a alça CSTC e fortalece a crença obsessiva.",
                "A Exposição e Prevenção de Resposta (EPR) bloqueia o ritual e cria novas conexões inibitórias entre o córtex e o estriado.",
            ],
            "mechanism": "Toda vez que o paciente executa uma compulsão em resposta a uma obsessão disparada pelo COF/CCA, ocorre uma queda rápida da angústia. Esse alívio imediato funciona como reforço negativo dentro do estriado (caudado/putâmen), consolidando o ritual como um hábito motor ou mental automático e mantendo o indivíduo preso por mais de 1 hora por dia no ciclo obsessão → ansiedade → compulsão → alívio passageiro.",
            "everydayExample": 'Imagine ter um pensamento absurdo e passageiro, como "e se eu disser algo ofensivo no meio da igreja?". Uma pessoa sem TOC reconhece que é apenas um pensamento aleatório sem significado e segue em frente. No TOC, o indivíduo interpreta o pensamento como ameaça real ou falha moral grave e passa a repetir uma reza mental exata 10 vezes para "anular" o pensamento; na terapia por EPR, ele aprende a tolerar o pensamento sem executar a reza mental até que o próprio cérebro comprove que nenhum dano aconteceu.',
            "symptomLinks": [
                {
                    "mediator": "Compulsões Motoras e Mentais",
                    "effect": "Lavar, verificar, ordenar, contar ou rezar silenciosamente operam como comportamentos de segurança que aliviam o desconforto agudo à custa da cronificação do transtorno (com impacto grave e risco elevado de suicídio independente de comorbidades).",
                },
                {
                    "mediator": "Mecanismo da EPR (Habituação + Aprendizagem Inibitória)",
                    "effect": "Ao expor o paciente ao gatilho e impedir o ritual, a EPR promove tanto a habituação autonômica quanto o fortalecimento de circuitos pré-frontais de segurança que competem com o disparo obsessivo da alça CSTC.",
                },
            ],
            "narration": "O alívio imediato pós-ritual reforça negativamente a alça CSTC no estriado; a EPR impede a compulsão e consolida aprendizagem inibitória de segurança.",
            "keyTakeaway": "Compulsões reforçam negativamente a CSTC; a EPR bloqueia o ritual e treina novos circuitos inibitórios.",
        },
    ],
    "tdm": [
        {
            "stepNumber": 1,
            "title": "Desconexão Frontolímbica e DMN: Falha do Freio do CPF sobre a Amígdala e CCA Subgenual",
            "badge": "Desconexão Frontolímbica",
            "highlightStructures": ["dlpfc", "vmpfc", "ofc", "acc", "amygdala"],
            "highlightPathways": ["Via Serotoninérgica (↓)", "Via Noradrenérgica (↓)"],
            "cameraPreset": {"pos": [-134, 34, -172], "target": [0, 4, -22]},
            "keyPoints": [
                "Ocorre uma desconexão frontolímbica: o córtex pré-frontal dorsolateral (CPFdl) e o ventromedial (CPFvm) perdem o freio inibitório (top-down) sobre a amígdala e o CCA subgenual (área 25).",
                "Sem esse freio, a amígdala e a Rede de Modo Padrão (DMN) ficam hiperativas, gerando emoções deprimidas persistentes, ruminação e prejuízo no raciocínio e julgamento.",
            ],
            "mechanism": "Em equilíbrio, o CPFdl e o CPFvm/COF regulam o raciocínio, o julgamento e exercem um freio inibitório sobre a amígdala e o córtex cingulado anterior subgenual (área 25). No TDM, há hipofunção, redução volumétrica e perda de sinapses excitatórias no CPF, enquanto a amígdala, a área 25 e a DMN ficam hiperativas. O resultado é a perda do controle emocional e o aprisionamento em pensamentos negativos autorreferentes.",
            "everydayExample": 'Se você recebe uma crítica no trabalho, sente frustração por algumas horas, mas o CPFdl reavalia o contexto, freia a amígdala e você segue o dia. No TDM, esse freio falha: a amígdala descontrolada e o CCA subgenual mantêm a mente presa por semanas em ruminações de culpa, inutilidade e desesperança ("eu estraguei tudo, nunca vou melhorar"), enquanto tarefas simples parecem impossíveis de decidir.',
            "symptomLinks": [
                {
                    "mediator": "Serotonina (↓ 5-HT) e Noradrenalina (↓ NA)",
                    "effect": "A hipofunção nos núcleos da rafe e no locus coeruleus (menor tirosina hidroxilase e ↑ autorreceptores α₂ inibitórios) enfraquece o CPF, gerando humor deprimido persistente, dificuldade no raciocínio/julgamento, indecisão e déficit de concentração.",
                },
                {
                    "mediator": "ISRS (bloqueio de SERT) e IRSN (bloqueio de SERT + NET)",
                    "effect": "Embora elevem monoaminas rapidamente na fenda, a melhora clínica exige adaptações a jusante (↑ BDNF e recuperação da plasticidade entre CPF e amígdala), explicando a resposta inicial em 2–4 semanas e a melhora plena em 6–8 semanas.",
                },
            ],
            "narration": "Hipofunção de CPFdl e CPFvm/COF rompe o freio top-down sobre amígdala, CCA subgenual (área 25) e DMN, gerando humor deprimido persistente, ruminação e prejuízo executivo.",
            "keyTakeaway": "↓CPFdl/CPFvm + ↑Amígdala/Cg25/DMN = desconexão frontolímbica e ruminação negativa.",
        },
        {
            "stepNumber": 2,
            "title": "Via Mesolímbica (VTA → Accumbens → Pálido Ventral): A Base da Anedonia",
            "badge": "Anedonia (VTA–NAc)",
            "highlightStructures": ["vta", "accumbens", "vep"],
            "highlightPathways": ["Via Mesolímbica (↓ Anedonia)"],
            "cameraPreset": {"pos": [-118, 12, -112], "target": [0, -8, 2]},
            "keyPoints": [
                "A anedonia (perda de interesse ou prazer) é um dos dois sintomas cardinais do TDM e decorre da hipoatividade da via dopaminérgica mesolímbica (VTA → Núcleo Accumbens → Pálido Ventral).",
                "A hipoatividade dopaminérgica nigroestriatal associada explica também o retardo psicomotor na depressão melancólica.",
            ],
            "mechanism": "A Área Tegmentar Ventral (VTA) libera dopamina no Núcleo Accumbens, que se conecta ao Pálido Ventral para transformar estímulos positivos em motivação, iniciativa e sensação real de prazer. No TDM, o estresse crônico e a neuroinflamação suprimem o disparo dopaminérgico mesolímbico, silenciando o circuito de recompensa.",
            "everydayExample": "Encontrar amigos queridos, comer sua comida favorita ou concluir um projeto aciona a via VTA → Accumbens, gerando entusiasmo e satisfação. No TDM, o paciente realiza exatamente as mesmas atividades, mas o circuito não responde: a comida parece sem gosto, o lazer parece um esforço vazio e falta energia motivacional até para iniciar o dia (anedonia).",
            "symptomLinks": [
                {
                    "mediator": "Dopamina Mesolímbica (↓ DA)",
                    "effect": "Produz anedonia, apatia e perda da motivação dirigida a metas.",
                },
                {
                    "mediator": "Dopamina Nigroestriatal (↓ DA)",
                    "effect": "Gera retardo psicomotor (fala lentificada, movimentos pesados, latência para responder).",
                },
                {
                    "mediator": "Modulação Farmacológica",
                    "effect": "Agentes como bupropiona e duloxetina (que também reforça a função do circuito mesolímbico de recompensa) ajudam a reativar essa via.",
                },
            ],
            "narration": "A supressão do eixo dopaminérgico VTA → Núcleo Accumbens → Pálido Ventral silencia o circuito de recompensa (anedonia), enquanto ↓DA nigroestriatal explica o retardo psicomotor.",
            "keyTakeaway": "↓DA em VTA → Accumbens → Pálido Ventral gera anedonia; ↓DA nigroestriatal causa retardo.",
        },
        {
            "stepNumber": 3,
            "title": "Epigenética, Eixo HHA e Queda de BDNF: Cortisol + Glutamato Atrofiando o Hipocampo",
            "badge": "Epigenética, HHA e BDNF",
            "highlightStructures": ["amygdala", "hippocampus", "hypothalamus", "pituitary"],
            "highlightPathways": ["Eixo HHA (↑ Cortisol / ↓ BDNF)"],
            "cameraPreset": {"pos": [-112, -2, -98], "target": [0, -16, 4]},
            "keyPoints": [
                'Estressores na infância (ACEs) e estresse crônico causam dessensibilização epigenética dos receptores de glicocorticoides (GR) no hipocampo (NR3C1 / FKBP5): o hipocampo "não percebe" o excesso de cortisol e perde o feedback negativo.',
                "Cortisol crônico + excitação glutamatérgica suprimem o BDNF, provocando redução volumétrica do hipocampo (memória), do CPF (raciocínio/julgamento) e do tálamo.",
            ],
            "mechanism": "Em condições normais, o hipocampo detecta o cortisol alto via receptores GR e freia o hipotálamo (↓ CRF) e a hipófise (↓ ACTH). Após eventos estressores precoces ou crônicos, a amígdala hiperativa estimula continuamente o eixo HHA enquanto os receptores GR hipocampais sofrem dessensibilização. O eixo fica travado aberto (evidenciado pela não supressão no teste da dexametasona em 40–50% dos pacientes), agravado pela queda do hormônio neuroprotetor DHEA.",
            "everydayExample": 'Em uma semana intensa de provas ou trabalho, o cortisol sobe para dar energia e, no fim de semana, o hipocampo detecta esse pico e desliga o eixo para o cérebro se recuperar. No TDM, o "sensor" hipocampal quebra: o cortisol permanece elevado dia e noite, somando-se à excitotoxicidade glutamatérgica e impedindo o reparo neural.',
            "symptomLinks": [
                {
                    "mediator": "Cortisol crônico + ↓ DHEA + Excitação Glutamatérgica",
                    "effect": "Fragmentam o sono (insônia terminal / sono não reparador), alteram apetite/peso e geram fadiga persistente.",
                },
                {
                    "mediator": "Supressão do BDNF (fator de bem-estar e plasticidade neuronal)",
                    "effect": 'Leva à redução volumétrica do hipocampo (dificuldade de consolidar memórias e "brancos"), do CPF (prejuízo de raciocínio e julgamento) e do tálamo.',
                },
                {
                    "mediator": "Resgate da Neuroplasticidade (↑ BDNF)",
                    "effect": "ISRS e IRSN aumentam a expressão de BDNF no hipocampo e no CPF (reparando a plasticidade hipocampal e amigdaliana em semanas); em quadros resistentes, escetamina intranasal (NMDA → AMPA → mTORC1 → BDNF rápido), EMTr, ECT e exercício aeróbico atuam diretamente nessa via.",
                },
            ],
            "narration": "Dessensibilização epigenética de GR no hipocampo (NR3C1/FKBP5) trava o eixo HHA aberto; hipercortisolismo crônico e excitação glutamatérgica suprimem o BDNF e reduzem volume de hipocampo, CPF e tálamo.",
            "keyTakeaway": "Resistência GR (NR3C1/FKBP5) → ↑Cortisol + ↑Glu → ↓BDNF (resgatável por ISRS/IRSN, escetamina, ECT/EMTr).",
        },
        {
            "stepNumber": 4,
            "title": "Neuroinflamação, Via das Quinureninas e Somatização Álgica",
            "badge": "Inflamação, Quinureninas e Dor",
            "highlightStructures": ["insula", "raphe", "lc", "acc"],
            "highlightPathways": ["Via Serotoninérgica (↓)", "Via Noradrenérgica (↓)"],
            "cameraPreset": {"pos": [-136, 22, -104], "target": [0, -10, 10]},
            "keyPoints": [
                "Citocinas pró-inflamatórias (IL-6, TNF-α, IL-1β) ativam a enzima IDO1, desviando o triptofano da síntese de serotonina para o ácido quinolínico (excitotóxico em receptores NMDA → ↓ neuroplasticidade e aprendizado).",
                "A queda de serotonina e noradrenalina enfraquece as vias descendentes que abrandam a dor, fazendo o paciente sentir mais dor física, dor psíquica e sintomas somáticos — cenário em que os IRSNs são especialmente indicados.",
            ],
            "mechanism": "Estressores psicossociais ativam a microglia e elevam citocinas pró-inflamatórias, que induzem a enzima IDO1. Essa enzima desvia o triptofano para a via das quinureninas: cai a produção de serotonina e do ácido quinurênico (KYNA, neuroprotetor) e acumula-se ácido quinolínico, um agonista excitotóxico de receptores glutamatérgicos NMDA. Em paralelo, a hipofunção de 5-HT (rafe) e NA (locus coeruleus) desliga o freio descendente medular da dor, enquanto a ínsula amplifica a percepção corporal.",
            "everydayExample": 'No dia a dia normal, as vias descendentes de serotonina e noradrenalina funcionam como um "filtro analgésico" que abafa pequenas dores musculares e desconfortos viscerais. No TDM, esse filtro falha e a ínsula amplifica cada sinal interno: o paciente frequentemente procura a UBS primeiro por dor lombar, cefaleia difusa, dores semelhantes à fibromialgia, aperto no peito e sintomas gastrointestinais sem lesão orgânica proporcional.',
            "symptomLinks": [
                {
                    "mediator": "Via das Quinureninas (IDO1 ↑ → ↑ Ácido Quinolínico em NMDA)",
                    "effect": "Reduz a serotonina disponível e promove excitotoxicidade sináptica, prejudicando a neuroplasticidade e o aprendizado e gerando fadiga inflamatória e menor resposta a ISRS isolados.",
                },
                {
                    "mediator": "Déficit de 5-HT e NA nas Vias Descendentes + Ínsula Hiper-reativa",
                    "effect": "Abaixa o limiar nociceptivo, amplificando dor física, dor psíquica e somatização.",
                },
                {
                    "mediator": "Indicação Preferencial de IRSN (duloxetina, venlafaxina)",
                    "effect": "Ao inibir diretamente SERT e NET, os IRSNs restauram simultaneamente 5-HT e NA nas vias descendentes da dor, oferecendo vantagem clara quando há dor crônica e somatização associadas ao TDM.",
                },
            ],
            "narration": "Citocinas (IL-6, TNF-α, IL-1β) induzem IDO1 (ácido quinolínico em NMDA), enquanto ↓5-HT/NA descendentes e ínsula hiper-reativa amplificam dor física, psíquica e somatização.",
            "keyTakeaway": "Inflamação (IDO1 → á. quinolínico) + falha descendente 5-HT/NA explicam dor e preferência por IRSN.",
        },
    ],
    "tab": [
        {
            "stepNumber": 1,
            "title": "Desconexão Frontolímbica: Quando o Freio Pré-Frontal Falha nos Dois Polos",
            "badge": "Desconexão Frontolímbica",
            "highlightStructures": ["vmpfc", "ofc", "acc", "amygdala", "hippocampus"],
            "highlightPathways": ["Desconexão Frontolímbica"],
            "cameraPreset": {"pos": [-132, 26, -155], "target": [0, -6, -14]},
            "keyPoints": [
                "O eixo neurobiológico central do TAB é a desconexão frontolímbica: falha do córtex pré-frontal ventromedial/ventrolateral (CPFvm/COF) e do CCA em modular a amígdala e o hipocampo.",
                "Essa vulnerabilidade estrutural e funcional explica por que alterações cognitivas e labilidade afetiva podem persistir mesmo durante a eutimia (fora das crises).",
            ],
            "mechanism": "Em equilíbrio, o córtex pré-frontal ventromedial/orbitofrontal e o córtex cingulado anterior funcionam como um estabilizador emocional top-down, contendo oscilações exageradas da amígdala e integrando o contexto via hipocampo. No TAB, há perda da eficiência dessa modulação inibitória e instabilidade sináptica/neuroplástica: a amígdala fica hiper-reativa tanto a estímulos de recompensa/excitação (na mania) quanto a estímulos de ameaça/perda (na depressão e nos estados mistos).",
            "everydayExample": 'Quando uma pessoa sem TAB recebe uma promoção ou enfrenta um conflito, o humor sobe ou desce proporcionalmente ao evento, mas o CPF estabiliza o estado afetivo em poucas horas ou dias. No TAB, sem esse "amortecedor" frontolímbico, uma noite mal dormida ou um estressor cotidiano pode disparar uma ruptura fásica do estado basal — lançando o paciente em uma semana inteira de mania expansiva/irritável ou em semanas de depressão profunda.',
            "symptomLinks": [
                {
                    "mediator": "Instabilidade Glutamato/GABA e Segundos Mensageiros (IP3 / GSK-3β)",
                    "effect": "Desequilibra a excitabilidade neuronal frontolímbica e prejudica a neuroplasticidade sináptica, mantendo déficits de atenção e controle inibitório mesmo entre episódios.",
                },
                {
                    "mediator": "Neuroproteção pelo Lítio",
                    "effect": "Ao inibir IMPase (depleção de IP3) e GSK-3β, o lítio eleva BDNF e Bcl-2, sendo associado na neuroimagem à preservação do volume do córtex pré-frontal em patamares semelhantes aos de controles saudáveis.",
                },
            ],
            "narration": "A desconexão frontolímbica (falha de CPFvm/COF e CCA sobre amígdala e hipocampo) desestabiliza a regulação afetiva nos dois polos e pode persistir mesmo durante a eutimia.",
            "keyTakeaway": "Desconexão CPFvm/COF/CCA ↔ Amígdala + IP3/GSK-3β; lítio preserva volume do CPF (↑ BDNF/Bcl-2).",
        },
        {
            "stepNumber": 2,
            "title": "Via de Recompensa e Energia (VTA → Accumbens / Caudado): A Gangorra Mania vs. Depressão",
            "badge": "Recompensa e Polaridade",
            "highlightStructures": ["vta", "accumbens", "caudate", "vmpfc", "ofc"],
            "highlightPathways": ["Circuito de Recompensa / Energia"],
            "cameraPreset": {"pos": [-124, 24, -138], "target": [0, 2, -10]},
            "keyPoints": [
                'A via dopaminérgica VTA → Núcleo Accumbens / Caudado opera como um "acelerador de energia e recompensa": hiperativa na mania/hipomania e hipoativa na depressão bipolar.',
                "É fundamental distinguir a hiperatividade maníaca típica (euforia, grandiosidade e energia sem fadiga) da agitação depressiva/mista (disforia, irritabilidade e alto risco suicida).",
            ],
            "mechanism": "A Área Tegmentar Ventral (VTA) projeta dopamina para o Núcleo Accumbens e o Núcleo Caudado, regulando o impulso para metas, o senso de recompensa e a energia psicomotora, sob supervisão do CPFvm/COF. Na mania (TAB I, ≥7 dias ou hospitalização/psicose) e na hipomania (TAB II, ≥4 dias, sem psicose ou prejuízo grave), essa via entra em hiperativação dopaminérgica desfreada; na depressão bipolar, ocorre o colapso oposto da sinalização de recompensa.",
            "everydayExample": "Ter uma boa ideia de negócio deixa qualquer pessoa animada, mas o CPF avalia os riscos financeiros e você dorme normalmente para trabalhar no dia seguinte. Na mania, a hiperativação VTA → Accumbens/Caudado somada à falha do freio pré-frontal transforma a ideia em certeza grandiosa: o paciente compra estoques sem ter dinheiro, fala sem parar (fala pressionada/fuga de ideias) e inicia cinco projetos simultâneos; meses depois, na depressão bipolar, esse mesmo motor desliga completamente, gerando anedonia grave e apatia.",
            "symptomLinks": [
                {
                    "mediator": "Dopamina (↑↑ na Mania / ↓ na Depressão)",
                    "effect": "O excesso dopaminérgico gera grandiosidade, impulsividade, aumento de atividades dirigidas a objetivos e sintomas psicóticos (delírios são mais frequentes que alucinações na mania grave); a queda dopaminérgica produz anedonia e retardo psicomotor.",
                },
                {
                    "mediator": "Antipsicóticos Atípicos e Estabilizadores",
                    "effect": "Na mania aguda, lítio, divalproato e atípicos (quetiapina, risperidona, aripiprazol, asenapina, paliperidona, cariprazina — em monoterapia ou combinação) freiam a hiperativação dopaminérgica/glutamatérgica; na depressão bipolar aguda, quetiapina, lurasidona, lítio e lamotrigina são primeira linha.",
                },
            ],
            "narration": "O eixo dopaminérgico VTA → Núcleo Accumbens / Caudado oscila entre hiperativação desfreada na mania/hipomania e colapso na depressão bipolar, exigindo distinção cuidadosa frente a estados mistos agitados.",
            "keyTakeaway": "VTA → NAc/Caudado: ↑↑DA na mania/hipomania vs. ↓DA na depressão bipolar.",
        },
        {
            "stepNumber": 3,
            "title": "Hipotálamo (Ritmos Circadianos e Eixo HHA): Sono, Energia e Gatilhos de Virada",
            "badge": "Ritmo Circadiano e HHA",
            "highlightStructures": ["hypothalamus", "amygdala", "hippocampus"],
            "highlightPathways": ["Desconexão Frontolímbica"],
            "cameraPreset": {"pos": [-114, 4, -104], "target": [0, -14, 2]},
            "keyPoints": [
                "O hipotálamo (núcleos supraquiasmáticos e núcleo paraventricular) regula o relógio biológico e o eixo do estresse (HHA), sendo um ponto crítico de vulnerabilidade no TAB.",
                "A redução da necessidade de sono sem fadiga é um marcador clássico da mania/hipomania, enquanto a hipersonia e membros pesados (leaden paralysis) são pistas atípicas frequentes na depressão bipolar.",
            ],
            "mechanism": "O hipotálamo sincroniza o ciclo sono–vigília, a secreção hormonal e o eixo HHA em diálogo contínuo com a amígdala e o hipocampo. No TAB, há forte vulnerabilidade circadiana e neuroendócrina: a privação de sono e estressores ambientais desorganizam o relógio hipotalâmico e amplificam o disparo límbico, precipitando viradas de humor ou ciclagem rápida (≥4 episódios em 12 meses).",
            "everydayExample": 'Se uma pessoa sem TAB dorme apenas 2 horas em uma noite, acorda exausta, irritada e querendo compensar o sono no dia seguinte. Na mania ou hipomania, o paciente dorme 2 horas por noite durante dias seguidos e acorda sentindo-se "recarregado" e cheio de energia (redução da necessidade de sono, diferente de insônia com cansaço); já na fase depressiva bipolar, pode passar 12 horas dormindo e ainda sentir o corpo pesado.',
            "symptomLinks": [
                {
                    "mediator": "Desregulação Circadiana Hipotalâmica",
                    "effect": "Produz alternância entre redução da necessidade de sono sem fadiga (mania/hipomania) e hipersonia / hiperfagia (características atípicas frequentemente vistas na depressão do espectro bipolar).",
                },
                {
                    "mediator": "Cortisol (↑) e Estresse Ambiental",
                    "effect": "A hiperativação crônica do eixo HHA agrava a neurotoxicidade frontolímbica e hipocampal (↓ BDNF), tornando a regularidade de sono, rotina e psicoeducação pilares indispensáveis da manutenção.",
                },
            ],
            "narration": "A vulnerabilidade circadiana e do eixo HHA no hipotálamo conecta privação de sono e estresse ambiental a viradas maníacas, ciclagem rápida e sintomas neurovegetativos polares.",
            "keyTakeaway": "Redução da necessidade de sono sem fadiga (mania) vs. hipersonia atípica (depressão bipolar).",
        },
        {
            "stepNumber": 4,
            "title": "Núcleos da Rafe (5-HT) e Locus Coeruleus (NA): Estados Mistos e o Risco da Virada Maníaca",
            "badge": "Estados Mistos e Segurança",
            "highlightStructures": ["raphe", "lc", "amygdala", "acc", "vmpfc", "ofc"],
            "highlightPathways": ["Desconexão Frontolímbica"],
            "cameraPreset": {"pos": [-136, 20, -136], "target": [0, -6, -4]},
            "keyPoints": [
                "Alerta clínico máximo: a monoterapia antidepressiva é desaconselhada no TAB e na depressão com características mistas pelo risco de virada maníaca, ciclagem rápida, piora da agitação e suicidabilidade.",
                "Os estados mistos (sintomas depressivos + agitação/irritabilidade/ativação simultâneos) exigem estabilizadores do humor ou atípicos — e nunca antidepressivo isolado.",
            ],
            "mechanism": "Os núcleos da rafe (serotonina) e o locus coeruleus (noradrenalina) modulam o tônus afetivo, a vigilância e a excitabilidade da amígdala, do CCA e do CPFvm/COF. Em um cérebro com vulnerabilidade bipolar, forçar abruptamente o aumento de 5-HT e NA com um antidepressivo isolado (sem proteção de estabilizador de membrana/humor) desestabiliza o eixo frontolímbico e o estriado, podendo empurrar o paciente para mania, hipomania ou um estado misto agitado.",
            "everydayExample": "Em uma depressão unipolar pura, iniciar um ISRS ou IRSN gradualmente melhora o humor e a energia em semanas. Em um paciente com TAB (muitas vezes ainda sem diagnóstico porque só procurou médico na fase depressiva), o mesmo antidepressivo isolado pode desencadear em poucos dias agitação interna intensa, irritabilidade explosiva, noites sem dormir e pensamentos acelerados — ou uma virada maníaca franca.",
            "symptomLinks": [
                {
                    "mediator": "Hiperativação Monoaminérgica Desregulada (5-HT / NA)",
                    "effect": "Em estados mistos, a combinação de humor deprimido com alta ativação noradrenérgica gera agitação psicomotora disfórica (presente em quase 60% dos estados mistos do TAB), ansiedade extrema e risco elevado de comportamento suicida.",
                },
                {
                    "mediator": "Estratégias Seguras na Depressão Bipolar",
                    "effect": "A quetiapina atua com segurança porque seu metabólito norquetiapina bloqueia o transportador de noradrenalina (NET) sob a proteção do bloqueio D2/5-HT2; já a lamotrigina estabiliza canais de sódio e modula glutamato prevenindo recaídas depressivas (titulação lenta a partir de 25 mg/dia pelo risco de reações cutâneas graves).",
                },
            ],
            "narration": "Elevar isoladamente 5-HT (rafe) e NA (locus coeruleus) sem proteção estabilizadora no TAB precipita virada maníaca, ciclagem rápida ou estado misto agitado de alto risco.",
            "keyTakeaway": "Evitar monoterapia antidepressiva no TAB/misto; usar quetiapina, lurasidona, lítio ou lamotrigina.",
        },
    ],
    "recompensa_craving": [
        {
            "stepNumber": 1,
            "title": "Estágio 1: Compulsão e Intoxicação (VTA → Accumbens → Pálido Ventral)",
            "badge": "Estágio 1 · Reforço Positivo",
            "highlightStructures": ["vta", "accumbens", "vep"],
            "highlightPathways": ["1. Mesolímbica (Intoxicação / DA)"],
            "cameraPreset": {"pos": [-106, 12, -102], "target": [0, -10, -2]},
            "keyPoints": [
                "A via final comum do reforço positivo na adicção é o pico rápido e supranormal de dopamina na via mesolímbica (VTA → Núcleo Accumbens → Pálido Ventral).",
                "Esse disparo supera amplamente recompensas naturais e rompe o equilíbrio fisiológico dos receptores D1/D2 no estriado ventral, sequestrando a saliência motivacional.",
            ],
            "mechanism": "A Área Tegmentar Ventral (VTA) projeta dopamina para o Núcleo Accumbens e este aciona o Pálido Ventral para codificar prazer e impulso motor. Substâncias de abuso elevam a dopamina no estriado ventral em magnitude e velocidade muito maiores que estímulos naturais, hiperativando a via direta (D1R) e suprimindo o freio indireto (D2R), o que grava um aprendizado associativo extremamente potente.",
            "everydayExample": 'Comer seu prato favorito ou receber um elogio gera um pico fisiológico de dopamina que sofre habituação natural: na terceira porção o prazer estabiliza. Já a droga gera uma onda dopaminérgica artificialmente intensa que "sequestra" o sistema de prioridades, fazendo o cérebro tratar a substância — e qualquer pista ligada a ela — como urgência vital de sobrevivência.',
            "symptomLinks": [
                {
                    "mediator": "Dopamina Supranormal (VTA → NAc → Pálido Ventral) + D1R/D2R",
                    "effect": "Produz euforia inicial, saliência motivacional condicionada e perda progressiva do equilíbrio estriatal, levando ao consumo em quantidades ou períodos maiores que o pretendido.",
                },
                {
                    "mediator": "Ponte para o Passo 2 (Portas Moleculares Distintas)",
                    "effect": "Todas as substâncias com potencial aditivo convergem para essa mesma via VTA → NAc, mas cada classe entra na sinapse por alvos moleculares completamente diferentes (DAT, GABA-A/NMDA, receptores opioides μ, CB1, nicotínicos α₄β₂ ou 5-HT2A).",
                },
            ],
            "narration": "Picos rápidos e supranormais de dopamina na via mesolímbica (VTA → NAc → Pálido Ventral) superam em muito as recompensas naturais, produzindo euforia, saliência motivacional condicionada e desregulação do balanço D1R/D2R.",
            "keyTakeaway": "Picos supranormais de DA no NAc superam reforços naturais e desregulam D1R/D2R (via comum às drogas).",
        },
        {
            "stepNumber": 2,
            "title": "Intoxicação Aguda: Como Cada Substância Age Diferente (6 Drogas + Mouse Party)",
            "badge": "6 Substâncias · Sinapse",
            "hasSubstanceSelector": True,
            "highlightStructures": ["vta", "accumbens", "lc", "hippocampus", "vmpfc", "ofc"],
            "highlightPathways": ["1. Mesolímbica (Intoxicação / DA)"],
            "cameraPreset": {"pos": [-124, 18, -124], "target": [0, -8, -4]},
            "keyPoints": [
                "O circuito macroscópico de dependência é compartilhado, mas a porta molecular na sinapse — e as emergências agudas de intoxicação e abstinência — mudam radicalmente conforme a classe da droga.",
                "Use as 6 pílulas abaixo para destacar o alvo de cada substância no 3D e comparar mecanismo sináptico, intoxicação aguda e complicações clínicas graves (e explore a sinapse no Mouse Party).",
            ],
            "mechanism": "Cada substância chega ao aumento de dopamina no circuito VTA–Accumbens por uma rota sináptica própria: bloqueio direto da recaptação via DAT (cocaína/crack), desligamento de interneurônios inibitórios GABAérgicos via receptores μ (opioides) ou CB1 (cannabis), potencialização GABA-A + bloqueio NMDA (álcool), ativação direta de receptores colinérgicos α₄β₂ (nicotina) ou modulação cortical 5-HT2A (LSD).",
            "everydayExample": 'Dois pacientes dão entrada no pronto-socorro por "uso de substância": enquanto o usuário de cocaína/crack chega com dor torácica, hipertensão e vasoespasmo coronariano (toxíndrome simpaticomimética), o usuário de opioide chega com miose puntiforme, bradipneia fatal e coma — ambos dividem o circuito comum do vício no cérebro, mas exigem abordagens de emergência opostas.',
            "symptomLinks": [
                {
                    "mediator": "Portas Sinápticas Específicas (DAT vs. Freio GABA vs. Nicotínico/5-HT2A)",
                    "effect": "Define a síndrome clínica aguda: toxíndrome simpaticomimética (cocaína), depressão respiratória opioide (naloxona), desinibição/ataxia alcoólica (tiamina IV se suspeita de Wernicke) ou distorção sensorial por agonismo 5-HT2A (LSD).",
                },
                {
                    "mediator": "Neuroadaptações Específicas na Retirada",
                    "effect": "Explicam complicações graves como Delirium Tremens (48–96h pós-álcool), rebote simpático do locus coeruleus na abstinência de opioides, Síndrome de Hiperêmese Canabinoide (TRPV1) e indução de CYP1A2 pelos hidrocarbonetos da fumaça do tabaco.",
                },
            ],
            "narration": "Embora todas as drogas compartilhem o circuito macroscópico da adicção, cada substância usa uma porta sináptica distinta (DAT, μ-opioide, CB1, GABA-A/NMDA, α₄β₂ ou 5-HT2A), gerando quadros agudos específicos.",
            "keyTakeaway": "Via final comum em VTA–NAc, porém portas sinápticas e emergências clínicas totalmente distintas.",
        },
        {
            "stepNumber": 3,
            "title": "Estágio 2: Abstinência e Afeto Negativo (Amígdala Estendida + Locus Coeruleus + Amígdala)",
            "badge": "Estágio 2 · Reforço Negativo",
            "highlightStructures": ["exa", "lc", "amygdala", "accumbens"],
            "highlightPathways": ["2. Estresse / Abstinência"],
            "cameraPreset": {"pos": [-115, 2, -96], "target": [0, -16, 10]},
            "keyPoints": [
                'No Estágio 2 ocorre a virada clínica crucial do ciclo de Koob & Volkow: o consumo deixa de buscar euforia (reforço positivo) e passa a ser movido pela fuga da disforia e do mal-estar (reforço negativo).',
                'A hipofunção dopaminérgica basal soma-se à hiperativação do sistema de "anti-recompensa" na amígdala estendida (EXA), amígdala e locus coeruleus.',
            ],
            "mechanism": 'Com a exposição repetida, o cérebro reduz o tônus dopaminérgico basal e recruta os mediadores de estresse na amígdala estendida (EXA), na amígdala e no eixo HHA: fator liberador de corticotrofina (CRF), dinorfina atuando em receptores opioides κ, noradrenalina do locus coeruleus, substância P e vasopressina. Esse estado de "anti-recompensa" derruba o humor basal abaixo da linha de equilíbrio.',
            "everydayExample": "No início, a pessoa bebe ou usa estimulantes no fim de semana para ficar mais sociável e eufórica. Meses depois, o prazer da dose quase desaparece, mas acordar sem a substância traz ansiedade insuportável, tremores, insônia e vazio afetivo — ela passa a usar apenas para conseguir funcionar ou evitar a abstinência.",
            "symptomLinks": [
                {
                    "mediator": "CRF + Dinorfina–κ + Noradrenalina + Substância P + Vasopressina + Eixo HHA",
                    "effect": "Sustentam anedonia, ansiedade, irritabilidade e disforia profunda durante a retirada aguda ou prolongada, perpetuando o reforço negativo.",
                },
                {
                    "mediator": "Síndromes de Abstinência Específicas (Álcool, Opioides e Cocaína)",
                    "effect": "No álcool: tremores, sudorese e convulsões (6–48h), alucinose alcoólica (12–48h) e Delirium Tremens (48–96h; BZD reduz mortalidade de 15–40% para 1–4%); nos opioides: rebote noradrenérgico intenso do locus coeruleus; na cocaína: fase de crash com disforia, fadiga e hiperfagia.",
                },
            ],
            "narration": "Com o uso repetido, instala-se hipofunção dopaminérgica basal associada à hiperativação do sistema de estresse na Amígdala Estendida (CRF, dinorfina-κ, NA do LC, substância P, vasopressina) e eixo HHA.",
            "keyTakeaway": "Virada para reforço negativo: ↓DA basal + ↑EXA (CRF/dinorfina-κ) + rebote simpático do LC.",
        },
        {
            "stepNumber": 4,
            "title": "Estágio 3: Fissura (Craving), Hábito e Hipofrontalidade (Estriado Dorsal + Hipocampo/Ínsula + CPF)",
            "badge": "Estágio 3 · Hábito e Craving",
            "highlightStructures": ["accumbens", "caudate", "putamen", "hippocampus", "amygdala", "insula", "ofc", "vmpfc", "dlpfc", "acc"],
            "highlightPathways": [
                "3. Migração para Hábito (Estriado Dorsal)",
                "4. Gatilhos e Hipofrontalidade (Craving)",
            ],
            "cameraPreset": {"pos": [-152, 46, -162], "target": [0, 0, -14]},
            "keyPoints": [
                "No Estágio 3 o controle migra do estriado ventral (núcleo accumbens) para o estriado dorsal (caudado e putâmen), onde pistas visuais disparam dopamina proporcional à fissura (achado PET de Nora Volkow).",
                "Gatilhos glutamatérgicos (hipocampo, amígdala, ínsula) somados à hipofrontalidade (COF/CPFvm/CPFdl/CCA) — agravada no CPF ainda em maturação na adolescência — exigem cuidado longitudinal em rede (CAPS AD / PTS).",
            ],
            "mechanism": "O comportamento consolida-se como hábito motor automático no estriado dorsal (caudado e putâmen). Gatilhos contextuais (hipocampo), emocionais (amígdala) e interoceptivos (ínsula) inundam o estriado com glutamato excitatório. Ao mesmo tempo, o córtex orbitofrontal falha em atualizar consequências negativas (hipometabolismo associado à perda de receptores D2 estriatais), o CPFvm não extingue o condicionamento e o CPFdl/CCA perdem o freio executivo.",
            "everydayExample": 'Passar na frente de um bar, receber o pagamento no fim do mês ou sentir cheiro de fumaça dispara o "piloto automático": mesmo querendo sinceramente manter a abstinência, o indivíduo já se vê comprando ou usando antes de conseguir pensar nas perdas. Na adolescência, quando o córtex pré-frontal ainda está em maturação, essa desproporção entre impulso subcortical e freio cortical acelera gravemente a dependência — exigindo cuidado longitudinal centrado no território (CAPS AD, Projeto Terapêutico Singular/PTS e equipes ribeirinhas na rede amazônica).',
            "symptomLinks": [
                {
                    "mediator": "Estriado Dorsal (DA diante de Pistas) + Glutamato (Hipocampo / Ínsula / Amígdala)",
                    "effect": "Transforma gatilhos ambientais e sensações corporais (especialmente na ínsula) em fissura intensa (craving) e hábitos compulsivos automatizados que disparam recaída.",
                },
                {
                    "mediator": "Hipofrontalidade (COF/CPFvm/CPFdl/CCA) e Cuidado Longitudinal (CAPS AD / PTS)",
                    "effect": "Explica a persistência no uso apesar de graves prejuízos sociais/clínicos (11 critérios DSM-5) e fundamenta a combinação de terapias psicossociais territorializadas (PTS/CAPS AD, redução de danos, cuidado ribeirinho amazônico) e farmacoterapia específica (naltrexona/acamprosato/dissulfiram, metadona/buprenorfina, TRN/bupropiona/vareniclina).",
                },
            ],
            "narration": "A migração para o estriado dorsal (hábito), os gatilhos glutamatérgicos (hipocampo, amígdala, ínsula) e a hipofrontalidade (COF/CPFvm/CPFdl/CCA) fecham o Estágio 3 de fissura e recaída.",
            "keyTakeaway": "Estriado dorsal (hábito) + glutamato de gatilhos + hipofrontalidade = craving e recaída (abordagem no CAPS AD/PTS).",
        },
    ],
    "esquizofrenia": [
        {
            "stepNumber": 1,
            "title": "Estriado Associativo e Via Mesolímbica: Hiperdopaminergia Pré-Sináptica e Saliência Aberrante",
            "badge": "Sintomas Positivos",
            "highlightStructures": ["vta", "accumbens", "snc", "caudate", "putamen"],
            "highlightPathways": [
                "Mesolímbica (↑ Positivos)",
                "Nigroestriatal (SEP / Típicos)",
            ],
            "cameraPreset": {"pos": [-128, 42, -124], "target": [0, 4, -8]},
            "keyPoints": [
                "O achado neuroquímico mais robusto em exames PET de pacientes sem medicação é o aumento pré-sináptico da síntese e liberação de dopamina (g = 0,7) no estriado dorsal associativo (caudado dorsal + putâmen pré-comissural), além da hiperatividade clássica na via mesolímbica (VTA → Núcleo Accumbens).",
                "Essa hiperdopaminergia gera atribuição aberrante de saliência (aberrant salience), base neurobiológica dos sintomas positivos (delírios, alucinações e discurso desorganizado).",
            ],
            "mechanism": 'Em condições normais, o estriado associativo (caudado dorsal + putâmen pré-comissural) e o núcleo accumbens funcionam como um filtro que decide quais estímulos do ambiente merecem atenção e quais são irrelevantes. Na esquizofrenia, a liberação excessiva e desregulada de dopamina pré-sináptica faz o cérebro disparar sinais de "alerta máximo / significado especial" para ruídos e eventos completamente banais, que a consciência tenta explicar construindo delírios primários (muitas vezes a partir de humor delirante/Trema e percepção delirante) e alucinações (predominantemente auditivas em vigília clara).',
            "everydayExample": 'Você está no ônibus e um desconhecido olha na sua direção e tosse. Em um cérebro regulado, o estriado associativo filtra aquilo como irrelevante e você nem pensa mais no assunto. Na esquizofrenia, o disparo dopaminérgico aberrante marca aquela tosse como um "sinal codificado urgente": surge a certeza imediata e irredutível de que aquela pessoa faz parte de uma rede de vigilância dando um aviso sobre você (percepção delirante), frequentemente acompanhada por vozes em terceira pessoa comentando seus atos.',
            "symptomLinks": [
                {
                    "mediator": "Dopamina Pré-Sináptica (↑↑ no Estriado Associativo e Mesolímbico)",
                    "effect": "Origina delírios (persecutórios, autorreferência, controle/passividade) e alucinações (vozes comentadoras, diálogos, eco do pensamento).",
                },
                {
                    "mediator": "Alvo dos Antipsicóticos (Janela D2)",
                    "effect": 'O bloqueio de receptores D2 (janela ideal em PET de 60% a 75%) reduz os sintomas positivos; porém, pacientes refratários frequentemente não apresentam essa elevação dopaminérgica, sugerindo um subtipo "não dopaminérgico" responsivo à clozapina.',
                },
            ],
            "narration": "A hiperdopaminergia pré-sináptica no estriado dorsal associativo (g = 0,7 em PET) e na via mesolímbica gera saliência aberrante, originando delírios e alucinações.",
            "keyTakeaway": "PET: ↑DA pré-sináptica no estriado associativo (g = 0,7) + mesolímbica = sintomas positivos.",
        },
        {
            "stepNumber": 2,
            "title": "Via Mesocortical (VTA → CPFdl e CPFvm): Sintomas Negativos e Déficits Cognitivos",
            "badge": "Negativos e Cognição",
            "highlightStructures": ["vta", "dlpfc", "vmpfc", "ofc"],
            "highlightPathways": ["Mesocortical (↓ Negativos/Cognitivos)"],
            "cameraPreset": {"pos": [-140, 32, -155], "target": [0, 2, -12]},
            "keyPoints": [
                "A hipoatividade dopaminérgica na via mesocortical (VTA → Córtex Pré-Frontal) explica os sintomas negativos (CPF ventromedial) e os déficits cognitivos executivos (CPF dorsolateral).",
                "Lembrar do Critério A do DSM-5-TR: 2 sintomas negativos isolados não fecham esquizofrenia — é obrigatório haver pelo menos 1 sintoma positivo nuclear (delírio, alucinação ou discurso desorganizado) na fase ativa (≥ 1 mês dentro de ≥ 6 meses de perturbação contínua).",
            ],
            "mechanism": "A Área Tegmentar Ventral (VTA) envia projeções dopaminérgicas fundamentais para manter o tônus metabólico do córtex pré-frontal dorsolateral (CPFdl) e ventromedial/orbitofrontal (CPFvm/COF). Na esquizofrenia, a hipofunção dessa via — agravada por poda sináptica excessiva associada a variantes do sistema complemento C4 (modelo two-hit) e redução volumétrica frontal (6–8%) — compromete tanto a iniciativa emocional/motivacional quanto a memória operacional e a organização do pensamento.",
            "everydayExample": "Ao acordar em um dia comum, o CPFvm gera o impulso de levantar, tomar banho e conversar com a família, enquanto o CPFdl organiza a sequência lógica das tarefas e da fala. Na esquizofrenia, a hipofunção mesocortical gera avolição (perda da iniciativa para atividades básicas e autocuidado), embotamento afetivo (rosto e voz pouco expressivos, humor neutro), alogia (fala pobre em conteúdo) e dificuldade marcante de manter atenção sustentada ou planejar a rotina, levando ao declínio funcional acentuado (Critério B).",
            "symptomLinks": [
                {
                    "mediator": "Dopamina Mesocortical (↓ DA no CPFvm e CPFdl)",
                    "effect": "Gera sintomas negativos primários (avolição, embotamento afetivo, alogia, anedonia, retração social) e comprometimento cognitivo pervasivo.",
                },
                {
                    "mediator": "Típicos vs. Atípicos na Via Mesocortical",
                    "effect": "Antipsicóticos típicos de alta potência (bloqueio D2 puro) podem piorar a hipofunção pré-frontal e causar sintomas negativos secundários/disforia; já os atípicos (antagonismo 5-HT2A/D2 e agonismo parcial 5-HT1A ou D2) aumentam o tônus dopaminérgico pré-frontal, oferecendo melhor perfil sobre sintomas negativos e cognitivos.",
                },
            ],
            "narration": "A hipoatividade dopaminérgica mesocortical para o CPFvm (sintomas negativos) e CPFdl (déficits executivos/cognitivos), somada à poda sináptica C4, explica o declínio funcional na esquizofrenia.",
            "keyTakeaway": "↓DA no CPFvm (sintomas negativos) e no CPFdl (déficits cognitivos); atípicos poupam/ajudam a via.",
        },
        {
            "stepNumber": 3,
            "title": 'Hipofunção Glutamatérgica NMDA (CPF, Hipocampo e Tálamo): O "Ruído Cortical"',
            "badge": "Glutamato e NMDA",
            "highlightStructures": ["dlpfc", "hippocampus", "thalamus", "vta"],
            "highlightPathways": ["Hipofunção NMDA Córtico-Tronco"],
            "cameraPreset": {"pos": [-145, 36, -138], "target": [0, -6, 2]},
            "keyPoints": [
                "A hipofunção dos receptores glutamatérgicos NMDA explica simultaneamente sintomas positivos, negativos e cognitivos (reproduzidos em saudáveis por antagonistas NMDA como cetamina e PCP).",
                'A perda do freio interneuronal gera "ruído" cortical dessincronizado e desregula a dopamina subcortical, além de ser o alvo direto da encefalite autoimune anti-NMDAR (diferencial orgânico obrigatório).',
            ],
            "mechanism": "Projeções glutamatérgicas do córtex pré-frontal (CPFdl) e do hipocampo conectam-se ao tálamo e à VTA, dependendo de interneurônios inibitórios GABAérgicos ativados por receptores NMDA para manter a sincronização cortical. Na esquizofrenia, a hipofunção desses receptores NMDA remove o freio inibitório local, provocando excesso de glutamato/Glx nos gânglios da base e glutamina no tálamo, desorganizando o filtro sensorial talâmico e estimulando de forma caótica a liberação dopaminérgica subcortical.",
            "everydayExample": 'Em uma conversa em um café barulhento, o filtro tálamo-cortical sincronizado permite que você foque na voz do seu amigo e ignore o ruído de fundo, mantendo a linha de raciocínio. Com a hipofunção NMDA e o "ruído" cortical, o filtro sensorial falha: o pensamento perde a conexão lógica (afrouxamento associativo / descarrilamento), pode travar subitamente (bloqueio do pensamento) ou fragmentar-se em discurso incompreensível ("salada de palavras").',
            "symptomLinks": [
                {
                    "mediator": "Hipofunção NMDA + ↑ Glx (Gânglios da Base) e Glutamina (Tálamo)",
                    "effect": "Gera desorganização do pensamento/discurso, prejuízo de codificação preditiva e déficits de memória verbal/operacional (reforçados pela redução volumétrica do hipocampo de ~4,1% e do tálamo de ~2,7% em metanálises ENIGMA).",
                },
                {
                    "mediator": "Alerta de Diferencial Orgânico (Encefalite Anti-NMDAR)",
                    "effect": "Anticorpos IgG contra a subunidade GluN1 do receptor NMDA causam psicose polimórfica aguda/subaguda (<3 meses), catatonia, discinesias orofaciais, crises epilépticas e intolerância grave a antipsicóticos (frequentemente associada a teratoma ovariano em mulheres jovens).",
                },
            ],
            "narration": "A hipofunção NMDA em interneurônios remove o freio cortical, gerando ruído oscilatório, ↑Glx/glutamina no tálamo e estriado e desregulação dopaminérgica subcortical (além de exigir diferencial com encefalite anti-NMDAR e Delirium).",
            "keyTakeaway": "Hipofunção NMDA unifica positivos, negativos e cognitivos; descartar Delirium e encefalite anti-NMDAR.",
        },
        {
            "stepNumber": 4,
            "title": "Vias Nigroestriatal e Tuberoinfundibular: A Janela Terapêutica e os Efeitos Adversos",
            "badge": "Vias de Efeito Adverso",
            "highlightStructures": ["snc", "caudate", "putamen", "hypothalamus", "pituitary"],
            "highlightPathways": [
                "Nigroestriatal (SEP / Típicos)",
                "Tuberoinfundibular (Prolactina)",
            ],
            "cameraPreset": {"pos": [-112, 8, -98], "target": [0, -10, 4]},
            "keyPoints": [
                "As vias nigroestriatal (SNc → Caudado/Putâmen) e tuberoinfundibular (Hipotálamo → Hipófise) estão estruturalmente íntegras antes do tratamento, mas são atingidas pelo bloqueio D2 dos antipsicóticos.",
                "Ultrapassar 78% a 80% de ocupação D2 dispara sintomas extrapiramidais (SEP) e hiperprolactinemia, diferenciando o perfil de antipsicóticos típicos e atípicos.",
            ],
            "mechanism": "Na via nigroestriatal, a Substância Negra parte compacta (SNc) libera dopamina no caudado e no putâmen para coordenar movimentos suaves e equilibrar interneurônios colinérgicos. Na via tuberoinfundibular, o hipotálamo (núcleo arqueado) envia dopamina à hipófise anterior para manter a secreção de prolactina sob freio tônico constante. Quando um antipsicótico bloqueia D2 indiscriminadamente nessas duas rotas, surgem os efeitos motores e endócrinos clássicos.",
            "everydayExample": "Normalmente, você caminha com balanço natural dos braços e mantém níveis basais de prolactina. Se um paciente recebe doses altas de haloperidol (típico) ou risperidona acima de 6 mg/dia (ocupando >80% de D2), o bloqueio nigroestriatal produz rigidez, tremor, inquietação motora angustiante (acatisia), distonia aguda ou discinesia tardia; simultaneamente, remover o freio dopaminérgico na hipófise eleva a prolactina, causando galactorreia, amenorreia e disfunção sexual.",
            "symptomLinks": [
                {
                    "mediator": "Bloqueio D2 Nigroestriatal (>78–80%)",
                    "effect": "Causa SEP (distonia, parkinsonismo, acatisia, discinesia tardia) e risco de Síndrome Neuroléptica Maligna; nos atípicos, o antagonismo 5-HT2A libera dopamina compensatória nessa via, reduzindo drasticamente os SEP (mas H1/5-HT2C/M3 elevam risco cardiometabólico em olanzapina, clozapina e quetiapina).",
                },
                {
                    "mediator": "Bloqueio D2 Tuberoinfundibular",
                    "effect": "Eleva a prolactina (especialmente típicos, risperidona e paliperidona); opções como aripiprazol (agonista parcial D2) e a nova combinação muscarínica xanomelina/tróspio (fora do eixo D2) poupam essas vias.",
                },
            ],
            "narration": "Ultrapassar 78–80% de ocupação D2 nigroestriatal causa SEP e bloquear D2 tuberoinfundibular libera prolactina na hipófise, orientando a escolha entre típicos, atípicos e novos agentes fora do eixo D2.",
            "keyTakeaway": "Ocupação D2 > 78–80% dispara SEP; bloqueio tuberoinfundibular causa hiperprolactinemia.",
        },
    ],
    "catatonia": [
        {
            "stepNumber": 1,
            "title": 'Córtex Orbitofrontal (COF) e CCA: O "Congelamento Emocional"',
            "badge": "Síndrome Transdiagnóstica",
            "highlightStructures": ["ofc", "vmpfc", "acc"],
            "highlightPathways": ["Alça Motora (Déficit GABA-A)"],
            "cameraPreset": {"pos": [-124, 28, -168], "target": [0, 4, -20]},
            "keyPoints": [
                "No DSM-5-TR e na CID-11, a catatonia não é mais um subtipo da esquizofrenia: é uma síndrome psicomotora transdiagnóstica — frequentemente mais associada a transtornos do humor (depressão grave, mania) e condições médicas/encefalite anti-NMDAR do que à própria esquizofrenia.",
                'A disfunção no córtex orbitofrontal (COF/CPFvm) e no cingulado anterior (CCA) impede o processamento afetivo-volitivo, disparando um estado extremo de "congelamento" motor e emocional.',
            ],
            "mechanism": 'O córtex orbitofrontal/ventromedial e o córtex cingulado anterior conectam o estado emocional à intenção de agir e falar. Na catatonia, ocorre uma queda aguda da sinalização inibitória GABA-A nessas regiões frontais associada a hiperatividade glutamatérgica: o cérebro perde a capacidade de modular o terror, a angústia ou a intenção motora, bloqueando a transição entre "querer se mover" e "executar o movimento".',
            "everydayExample": "Ao ouvir seu nome em uma sala ou sentir desconforto numa cadeira, você imediatamente vira a cabeça, responde ou muda de posição. Na catatonia, mesmo acordado e muitas vezes consciente do ambiente ao redor, o paciente permanece imóvel e silencioso (estupor e mutismo), ou resiste sem motivo a qualquer comando (negativismo), preso em um travamento afetivo-motor.",
            "symptomLinks": [
                {
                    "mediator": "Déficit GABAérgico (↓ GABA-A) Frontolímbico",
                    "effect": "Explica a resposta dramática e rápida ao teste do lorazepam (benzodiazepínico que potencializa GABA-A, com reavaliação pela escala BFCRS em ~40 minutos).",
                },
                {
                    "mediator": "Critério Diagnóstico (DSM-5-TR)",
                    "effect": "Exige ≥ 3 de 12 sinais observados ao exame físico-neurológico (estupor, catalepsia, flexibilidade cérea, mutismo, negativismo, postura fixa, maneirismo, estereotipia, agitação não influenciada por estímulos, careteamento, ecolalia e ecopraxia).",
                },
            ],
            "narration": "A queda aguda da transmissão GABA-A no COF/CPFvm e CCA trava a integração afetivo-volitiva, caracterizando a catatonia como síndrome psicomotora transdiagnóstica (≥3/12 sinais).",
            "keyTakeaway": "Síndrome transdiagnóstica (≥3/12 sinais no DSM-5-TR / BFCRS); déficit GABA-A em COF/CCA.",
        },
        {
            "stepNumber": 2,
            "title": "Área Motora Suplementar (AMS) e Córtex Motor: Trava na Iniciação do Movimento",
            "badge": "Trava Motora Frontal",
            "highlightStructures": ["motor_sma", "acc", "ofc", "vmpfc"],
            "highlightPathways": ["Alça Motora (Déficit GABA-A)"],
            "cameraPreset": {"pos": [-118, 95, -145], "target": [0, 14, -8]},
            "keyPoints": [
                "A Área Motora Suplementar (AMS) é responsável por iniciar movimentos voluntários espontâneos e coordenar posturas.",
                "Na catatonia, a disfunção GABAérgica/glutamatérgica na AMS e no córtex motor trava tanto o início quanto o encerramento do movimento (gerando postura fixa, catalepsia, flexibilidade cérea e ambitendência).",
            ],
            "mechanism": "Em condições fisiológicas, a Área Motora Suplementar recebe o comando de intenção vindo do CCA e prepara os programas motores antes de enviá-los ao córtex motor primário e aos gânglios da base. Na catatonia, a desregulação da excitabilidade cortical na AMS impede o disparo motor voluntário espontâneo — ou, paradoxalmente, libera movimentos repetitivos sem propósito ou imitação automática.",
            "everydayExample": "Se um médico erguer seu braço durante o exame físico e soltá-lo, você o abaixa imediatamente. Na catatonia, a trava da AMS produz flexibilidade cérea (resistência inicial leve e uniforme ao movimento passivo, como dobrar uma vela de cera) seguida de catalepsia (o braço permanece suspenso no ar contra a gravidade por minutos) ou ambitendência (o paciente começa a estender a mão para cumprimentar, recua, tenta de novo e trava no meio do caminho).",
            "symptomLinks": [
                {
                    "mediator": "Disfunção GABA-A / Glutamato na AMS",
                    "effect": "Origina os sinais motores clássicos de exame físico — catalepsia, flexibilidade cérea, postura fixa, careteamento (grimacing), estereotipias, ecolalia e ecopraxia.",
                },
                {
                    "mediator": "Sinal de Alerta (Catatonia Maligna)",
                    "effect": "Quando a trava motora se acompanha de febre/hipertermia, taquicardia, labilidade pressórica, diaforese e rebaixamento da consciência, trata-se de emergência médica potencialmente fatal (risco de rabdomiólise, lesão renal aguda, TVP/TEP e CIVD).",
                },
            ],
            "narration": "A disfunção GABA-A/glutamato na Área Motora Suplementar bloqueia a iniciação e modulação postural, gerando catalepsia, flexibilidade cérea, postura fixa e ambitendência.",
            "keyTakeaway": "Trava da AMS gera catalepsia e flexibilidade cérea; disautonomia + febre indicam catatonia maligna.",
        },
        {
            "stepNumber": 3,
            "title": "Gânglios da Base e Tálamo (Estriado–Pálido–STN–Tálamo): O Freio Motor Travado",
            "badge": "Alça Subcortical",
            "highlightStructures": ["caudate", "putamen", "gpi", "gpe", "stn", "thalamus", "motor_sma"],
            "highlightPathways": ["Alça Motora (Déficit GABA-A)"],
            "cameraPreset": {"pos": [-126, 48, -110], "target": [0, 10, 4]},
            "keyPoints": [
                "A alça motora subcortical (Córtex/AMS → Caudado/Putâmen → GPi/GPe/STN → Tálamo → Córtex Motor) sofre bloqueio funcional, impedindo o retorno excitatório adequado do tálamo para o córtex motor.",
                "Regra de segurança crítica: evitar antipsicóticos típicos (bloqueio D2 potente) na catatonia ativa, pois agravam o bloqueio estriatal e podem precipitar catatonia maligna ou Síndrome Neuroléptica Maligna.",
            ],
            "mechanism": "Para que qualquer movimento flua, o estriado (caudado/putâmen) precisa modular o globo pálido (GPi/GPe) e o núcleo subtalâmico (STN) de modo a liberar o tálamo para reativar a Área Motora Suplementar. Na catatonia, a hiperinibição talâmica (ou desregulação aguda entre tônus GABAérgico, glutamatérgico e dopaminérgico nos gânglios da base) trava a alça motora — podendo manifestar-se tanto na forma estuporosa/acinética quanto na forma agitada/excitada (agitação frenética desconectada de estímulos externos).",
            "everydayExample": "A alça dos gânglios da base funciona como o câmbio de um carro, engatando e desengatando movimentos com suavidade. Na catatonia, o câmbio trava em ponto morto (estupor/imobilidade total, sem comer nem beber) ou trava acelerado sem direção (agitação catatônica frenética, sem propósito e sem resposta a quem tenta acalmar).",
            "symptomLinks": [
                {
                    "mediator": "Bloqueio Subcortical + Hipofunção Dopaminérgica Funcional",
                    "effect": "Explica a sobreposição clínica entre catatonia maligna e Síndrome Neuroléptica Maligna (por isso antipsicóticos típicos devem ser suspensos/evitados durante o quadro catatônico ativo).",
                },
                {
                    "mediator": "Diferencial com Delirium",
                    "effect": "Embora o DSM-5-TR restrinja o diagnóstico simultâneo durante delirium, em pacientes graves internados ambos frequentemente coexistem (corte de ≥ 4 sinais catatônicos apresenta alta sensibilidade e especificidade).",
                },
            ],
            "narration": "A alça estriado–pálido–STN–tálamo fica travada por hiperinibição talâmica e déficit GABA-A/DA funcional, contraindicando antipsicóticos típicos na catatonia ativa.",
            "keyTakeaway": "Evitar típicos (↑ risco de SNM/catatonia maligna); diferenciar/rastrear delirium coexistente (≥4 sinais).",
        },
        {
            "stepNumber": 4,
            "title": "Reversão Terapêutica: Benzodiazepínicos (GABA-A), ECT e Moduladores Glutamatérgicos",
            "badge": "Tratamento e Resgate",
            "highlightStructures": ["ofc", "vmpfc", "acc", "motor_sma", "thalamus", "gpi"],
            "highlightPathways": ["Alça Motora (Déficit GABA-A)"],
            "cameraPreset": {"pos": [-134, 58, -138], "target": [0, 8, -6]},
            "keyPoints": [
                "1ª linha imediata: benzodiazepínicos em doses tituladas (especialmente lorazepam — teste diagnóstico-terapêutico monitorado pela BFCRS), que restauram o tônus GABA-A na alça frontal-subcortical.",
                "Eletroconvulsoterapia (ECT): padrão-ouro em catatonia maligna, refratariedade ao lorazepam ou risco clínico iminente (desidratação, desnutrição, instabilidade autonômica); antagonistas NMDA (amantadina / memantina) são opções adjuvantes.",
            ],
            "mechanism": 'Ao se ligar aos receptores GABA-A no COF/CPFvm, CCA, Área Motora Suplementar e gânglios da base (GPi/tálamo), o lorazepam restabelece a inibição fisiológica perdida e "destrava" a alça motora córtico-subcortical. Quando há refratariedade ou disautonomia grave (catatonia maligna), a ECT promove uma recalibração rápida e profunda da transmissão GABAérgica, glutamatérgica e monoaminérgica em toda a rede fronto-estriado-talâmica.',
            "everydayExample": "Um paciente em estupor e mutismo há dias, sem falar nem se alimentar, recebe 1–2 mg de lorazepam (teste do lorazepam): em cerca de 30 a 40 minutos, a rigidez cede, o olhar se destrava e ele volta a conversar e se movimentar (queda marcante na pontuação da BFCRS). Paralelamente, a equipe sempre investiga e trata a causa de base (depressão grave, mania, esquizofrenia ou encefalite anti-NMDAR).",
            "symptomLinks": [
                {
                    "mediator": "Lorazepam (Modulador Alostérico Positivo GABA-A)",
                    "effect": "Reverte rapidamente estupor, mutismo, catalepsia e negativismo na maioria dos casos; exige titulação adequada e retirada gradual apenas após estabilização da doença de base.",
                },
                {
                    "mediator": "ECT e Antagonistas NMDA (Amantadina / Memantina)",
                    "effect": "A ECT salva vidas na catatonia maligna e refratária; amantadina e memantina reduzem o excesso glutamatérgico secundário nos circuitos motores quando a resposta aos benzodiazepínicos é parcial.",
                },
            ],
            "narration": "Lorazepam (modulador GABA-A) reverte agudamente a trava frontal-subcortical (teste avaliado pela BFCRS), enquanto a ECT é o padrão-ouro na catatonia maligna ou refratária.",
            "keyTakeaway": "Lorazepam (teste GABA-A pela BFCRS) é 1ª linha; ECT urgente na catatonia maligna/refratária.",
        },
    ],
    "tei_tod": [
        {
            "stepNumber": 1,
            "title": "CPFvm/COF e CCA ⊣ Amígdala: A Falha do Freio Top-Down",
            "badge": "Falha do Freio Top-Down",
            "highlightStructures": ["vmpfc", "ofc", "acc", "amygdala"],
            "highlightPathways": ["Falha de Controle Top-Down"],
            "cameraPreset": {"pos": [-134, 24, -172], "target": [0, -2, -18]},
            "keyPoints": [
                "Tanto o TOD quanto o TEI compartilham o perfil de agressividade reativa/impulsiva: falha do controle inibitório top-down do córtex pré-frontal ventromedial/orbitofrontal (CPFvm/COF) e do CCA sobre uma amígdala hiper-reativa.",
                "Diferente do Transtorno de Conduta com traços frios-insensíveis (agressão planejada/instrumental), aqui a agressão é quente, defensiva e impulsiva diante de frustração ou contrariedade.",
            ],
            "mechanism": "Em condições fisiológicas, o córtex pré-frontal ventromedial/orbitofrontal (CPFvm/COF) e o córtex cingulado anterior (CCA) avaliam o contexto social, detectam o conflito e enviam um freio inibitório para conter a amígdala. Na agressividade reativa do TEI e do TOD irritável, exames de PET mostram redução do metabolismo pré-frontal de glicose e menor integridade neuronal (↓ N-acetil aspartato, inversamente proporcional à frequência de atos violentos), liberando a amígdala (frequentemente com maior volume à direita) para disparar respostas emocionais desproporcionais.",
            "everydayExample": 'Imagine ser contrariado em uma fila ou receber um "não" de um professor ou pai. Em um cérebro regulado, a amígdala gera raiva por alguns segundos, mas o CPFvm entra em cena, calcula a consequência e freia o impulso — você respira fundo e resolve conversando. No TOD, esse freio falha em relações com figuras de autoridade, mantendo discussões constantes, desafio ativo e ressentimento; no TEI, a falha é tão abrupta que uma provocação mínima dispara uma explosão verbal ou física grosseiramente desproporcional em segundos.',
            "symptomLinks": [
                {
                    "mediator": "Hipometabolismo Pré-Frontal + Amígdala Hiper-reativa",
                    "effect": "Sustenta o núcleo clínico distinto dos dois quadros: no TOD, humor raivoso/irritável, oposição à autoridade e vindicatividade (≥ 4 de 8 sintomas por ≥ 6 meses, sem agressão física grave nem destruição deliberada); no TEI, explosões súbitas, não premeditadas e sem ganho material (Via A1: ≥ 2×/semana por 3 meses sem dano/lesão; ou Via A2: ≥ 3× em 12 meses com dano patrimonial ou lesão física, idade ≥ 6 anos).",
                },
                {
                    "mediator": "Lesões Focais do CPFvm (vmPFC)",
                    "effect": "Confirmam essa especificidade neurobiológica, pois elevam especificamente a agressividade reativa/afetiva, mas não a agressividade instrumental planejada.",
                },
            ],
            "narration": "A falha do freio inibitório top-down de CPFvm/COF (↓ metabolismo de glicose e ↓ NAA) e CCA sobre uma amígdala hiper-reativa explica a agressividade reativa/quente do TOD e do TEI.",
            "keyTakeaway": "CPFvm/COF e CCA ⊣ Amígdala falham: agressividade reativa (TEI/TOD) ≠ agressão planejada.",
        },
        {
            "stepNumber": 2,
            "title": "Amígdala, Amígdala Estendida (EXA) e PAG: O Gatilho da Explosão Impulsiva",
            "badge": "Circuito de Ameaça (PAG)",
            "highlightStructures": ["amygdala", "exa", "pag"],
            "highlightPathways": ["Circuito de Ameaça (↑)"],
            "cameraPreset": {"pos": [-116, 8, -104], "target": [0, -14, -4]},
            "keyPoints": [
                "Sem contenção pré-frontal, a amígdala e a amígdala estendida (EXA) acionam diretamente a substância cinzenta periaquedutal (PAG) no tronco encefálico — o centro executor da resposta automática de luta ou ataque reativo.",
                "Esse disparo explica por que as crises do TEI são acompanhadas de intensa hiperativação autonômica (taquicardia, tensão, ↓ variabilidade da frequência cardíaca) e sensação de perda súbita do controle.",
            ],
            "mechanism": "A amígdala e a amígdala estendida (EXA) integram a percepção de ameaça, injustiça ou estresse agudo e projetam sinais descendentes para a substância cinzenta periaquedutal (PAG) no mesencéfalo. A PAG coordena a saída comportamental e autonômica imediata de defesa/ataque. Quando o CPFvm não bloqueia essa cascata a tempo, o circuito Amígdala/EXA → PAG sequestra o comportamento motor e verbal antes que o raciocínio consiga intervir.",
            "everydayExample": "Se alguém esbarra no seu ombro na rua, você sente um susto rápido, olha para a pessoa e percebe que foi sem querer — a PAG nem chega a ser acionada. No TEI, o circuito Amígdala → EXA → PAG interpreta o esbarrão como ameaça imediata e dispara uma reação física ou verbal explosiva (quebrar objetos, gritar ou agredir) seguida frequentemente de arrependimento, vergonha ou prejuízo legal/interpessoal logo que a crise passa.",
            "symptomLinks": [
                {
                    "mediator": "Hiperativação Autonômica Simpática (↓ VFC)",
                    "effect": "Diferentemente do Transtorno de Conduta com traços frios-insensíveis (que tem hipoatividade autonômica basal), a agressividade reativa do TEI cursa com hiper-reatividade autonômica e disparo físico de luta durante a crise.",
                },
                {
                    "mediator": "Marcadores Inflamatórios no TEI (↑ PCR e IL-6)",
                    "effect": "Estudos associam o TEI à elevação de mediadores inflamatórios sistêmicos (proteína C-reativa e interleucina-6), que amplificam a reatividade corticolímbica ao estresse.",
                },
            ],
            "narration": "A ativação desinibida do eixo Amígdala/EXA → PAG desencadeia o programa motor-autonômico de ataque reativo com queda da VFC e elevação inflamatória associada (PCR e IL-6).",
            "keyTakeaway": "Amígdala/EXA → PAG explicam explosões reativas + hiperativação simpática (↓VFC, ↑PCR/IL-6).",
        },
        {
            "stepNumber": 3,
            "title": "Ínsula Anterior e Núcleo Accumbens: Frustração, Raiva Corporal e Rigidez Opositora",
            "badge": "Frustração e Afeto",
            "highlightStructures": ["insula", "accumbens", "acc", "vmpfc", "ofc"],
            "highlightPathways": ["Regulação Afetiva (CPFvm/CCA ↔ Amígdala/Ínsula)"],
            "cameraPreset": {"pos": [-138, 26, -142], "target": [0, 2, -10]},
            "keyPoints": [
                "A ínsula anterior traduz a contrariedade em desconforto físico visceral (raiva sentida no corpo), enquanto o núcleo accumbens processa a expectativa de recompensa e a frustração quando uma regra bloqueia o desejo.",
                "No TOD, a desregulação dessa alça gera baixa tolerância à frustração, irritabilidade frequente e padrão argumentativo/desafiador fortemente moldado pela dinâmica familiar e ambiental.",
            ],
            "mechanism": "A ínsula anterior integra estados interoceptivos (calor, aperto, tensão) à experiência subjetiva de injustiça e raiva, comunicando-se com o CCA e o CPFvm/COF. Paralelamente, o núcleo accumbens (estriado ventral) sinaliza frustração aguda quando uma recompensa esperada é negada ou atrasada por uma figura de autoridade. Em crianças e adolescentes com TOD, a imaturidade ou disfunção desse circuito de regulação afetiva transforma limites rotineiros em batalhas de poder repetitivas.",
            "everydayExample": "Quando um pai pede para desligar o videogame na hora de jantar, uma criança com regulação preservada reclama por um minuto, aceita a regra e vai comer. No TOD, a frustração disparada no eixo Accumbens ↔ Ínsula não é modulada pelo CPFvm: o jovem discute intensamente, recusa-se a cumprir o pedido, culpa os outros pelos próprios erros ou incomoda deliberadamente — padrão que define a gravidade do TOD conforme o número de contextos afetados (ligeira em 1 contexto, moderada em 2 e grave em ≥ 3 contextos).",
            "symptomLinks": [
                {
                    "mediator": "Três Dimensões do TOD",
                    "effect": "A disfunção afetivo-regulatória expressa-se nos domínios de humor raivoso/irritável, comportamento argumentativo/desafiador e índole vindicativa (pelo menos 2 vezes nos últimos 6 meses).",
                },
                {
                    "mediator": "Fator Ambiental e Psicossocial",
                    "effect": "Cerca de 50% da variância dos quadros disruptivos decorre de fatores ambientais/familiares (práticas parentais inconsistentes ou coercitivas), razão pela qual o treino parental estruturado e intervenções escolares são a base do tratamento no TOD.",
                },
            ],
            "narration": "A alça Ínsula ↔ Accumbens/CCA/CPFvm converte bloqueio de desejo e limites em raiva visceral e oposição ativa (3 dimensões do TOD), fortemente moduladas pelo ambiente familiar.",
            "keyTakeaway": "Ínsula + Accumbens guiam frustração corporal no TOD; treino parental é base terapêutica.",
        },
        {
            "stepNumber": 4,
            "title": "Núcleos da Rafe (5-HT), Interação MAOA e Diagnóstico Diferencial (TDDH e TDAH)",
            "badge": "5-HT, Genética e Manejo",
            "highlightStructures": ["raphe", "vmpfc", "ofc", "amygdala"],
            "highlightPathways": ["Modulação Serotoninérgica (↓)"],
            "cameraPreset": {"pos": [-128, 12, -124], "target": [0, -10, -2]},
            "keyPoints": [
                "A hipofunção serotoninérgica (núcleos da rafe) é o achado neuroquímico mais replicado na impulsividade e na agressividade reativa — fundamentando o uso de ISRS quando há indicação farmacológica no TEI.",
                "Regra de ouro diagnóstica (DSM-5-TR): o TDDH (irritabilidade basal crônica quase diária + explosões ≥ 3×/sem por ≥ 12 meses) tem precedência hierárquica obrigatória e anula o diagnóstico concomitante de TOD e TEI.",
            ],
            "mechanism": 'Os núcleos da rafe projetam serotonina (5-HT) para o CPFvm/COF e a amígdala, atuando como um "lubrificante" do freio inibitório pré-frontal que aumenta o tempo de pausa entre o impulso e a ação. Níveis reduzidos de 5-HT e hiporreatividade serotoninérgica (modulada por variantes do transportador 5-HTT/5-HTTLPR e pela interação entre alelos de baixa atividade da enzima MAOA e maus-tratos infantis, além de arquitetura poligênica/PGS) encurtam esse pavio, facilitando explosões impulsivas.',
            "everydayExample": "Em uma consulta pediátrica ou de adultos jovens, é essencial separar o mecanismo: no TDAH (comórbido em 30–50% dos quadros disruptivos), a criança descumpre regras por desatenção ou agitação motora sem desafio deliberado; no TDDH, o humor permanece cronicamente irritável entre as crises quase todos os dias (anulando TOD e TEI); no Transtorno Bipolar, a irritabilidade surge em episódios fásicos distintos do estado basal.",
            "symptomLinks": [
                {
                    "mediator": "Serotonina (↓ 5-HT) e MAOA (GxE)",
                    "effect": "A queda do tônus serotoninérgico reduz o limiar de agressividade reativa; no TEI, os ISRS (como fluoxetina) ajudam a restaurar o controle inibitório em associação à TCC de controle da raiva.",
                },
                {
                    "mediator": "Hierarquia Terapêutica",
                    "effect": "1ª linha sempre baseada em intervenções psicossociais (treino parental, TCC e suporte escolar); farmacoterapia reservada para comorbidades tratáveis (estimulantes no TDAH comórbido, que reduzem fortemente a impulsividade), ISRS (TEI/irritabilidade) ou antipsicóticos atípicos apenas em agressividade grave/refratária sob monitorização metabólica rigorosa.",
                },
            ],
            "narration": "A hipofunção serotoninérgica da Rafe (5-HT) e a interação MAOA × maus-tratos reduzem o intervalo entre impulso e explosão, exigindo diagnóstico diferencial com TDDH/TDAH/TAB.",
            "keyTakeaway": "↓5-HT + MAOA (GxE) sustentam impulsividade; TDDH anula TOD/TEI e 1ª linha é psicossocial.",
        },
    ],
    "tc": [
        {
            "stepNumber": 1,
            "title": 'Amígdala e Ínsula Anterior (↓): O Circuito do Medo e da Empatia "Desligado"',
            "badge": "Déficit de Empatia e Medo",
            "highlightStructures": ["amygdala", "insula"],
            "highlightPathways": ["Hipo-reatividade Empatia/Medo"],
            "cameraPreset": {"pos": [-124, 16, -138], "target": [0, -10, -8]},
            "keyPoints": [
                "Ao contrário do TEI/TOD reativo (amígdala hiperativa), o TC com traços frios-insensíveis (CU / LPE) caracteriza-se por hiporreatividade e menor volume da amígdala (sobretudo à direita) e hipoatividade da ínsula anterior.",
                'Sem o alarme emocional diante do sofrimento alheio ou do perigo, emergem a insensibilidade empática, a ausência de remorso/culpa e a agressividade proativa/instrumental ("a sangue frio").',
            ],
            "mechanism": 'Em um cérebro típico, ver alguém chorando ou com medo ativa rapidamente a amígdala e a ínsula anterior, gerando um desconforto empático automático que freia a agressão. No TC — especialmente no subtipo com o especificador "com emoções pró-sociais limitadas" (LPE / traços callous-unemotional) — ocorre hipoatividade amigdaliana e insular frente a estímulos emocionais, somada à hipoatividade autonômica basal (baixa frequência cardíaca em repouso, baixa condutância cutânea e menor reflexo de sobressalto/startle).',
            "everydayExample": "Se um adolescente empurra um colega durante uma brincadeira e percebe que o machucou, a amígdala e a ínsula disparam imediatamente culpa e empatia — ele para na hora e pede desculpas. No TC com traços CU, ver a expressão de dor ou medo na vítima não aciona esse freio emocional: o jovem pode intimidar, roubar com confrontação ou maltratar pessoas/animais de forma calculada para obter poder ou vantagem, sem demonstrar remorso genuíno depois.",
            "symptomLinks": [
                {
                    "mediator": "Oxitocina e Receptor OXTR (Epigenética)",
                    "effect": "Variações genéticas e metilação do DNA no gene OXTR já ao nascimento reduzem a ativação corticolímbica e comprometem a afiliação social, predizendo traços CU na adolescência (herdabilidade de 45% a 67% no TC com traços CU).",
                },
                {
                    "mediator": "Hiporreatividade Autonômica e do Eixo HHA (↓ Cortisol Basal)",
                    "effect": "Explica a ausência de medo e o baixo condicionamento aversivo — o corpo simplesmente não dispara o sinal físico de apreensão que normalmente contém comportamentos perigosos ou cruéis.",
                },
            ],
            "narration": "No TC com traços CU (LPE), a amígdala (menor volume direito) e a ínsula anterior ficam hiporreativas à dor alheia e ao medo, acompanhadas por hipoatividade autonômica e alterações epigenéticas de OXTR.",
            "keyTakeaway": "↓Amígdala/Ínsula + OXTR + baixa FC/cortisol basal = déficit empático e agressão a sangue frio.",
        },
        {
            "stepNumber": 2,
            "title": "COF/CPFvm e Núcleo Accumbens: Insensibilidade à Punição e Busca de Recompensa",
            "badge": "Reforço e Punição",
            "highlightStructures": ["vmpfc", "ofc", "accumbens", "amygdala"],
            "highlightPathways": ["Processamento Recompensa/Punição"],
            "cameraPreset": {"pos": [-116, 18, -156], "target": [0, -6, -18]},
            "keyPoints": [
                "A interação entre o córtex orbitofrontal/CPFvm e o núcleo accumbens apresenta menor sensibilidade à punição combinada a forte busca de sensações e recompensa imediata.",
                "Na prática clínica, isso explica por que punições isoladas falham no TC com traços CU — exigindo intervenções parentais baseadas em recompensa tangível e reforço positivo.",
            ],
            "mechanism": 'O córtex orbitofrontal/CPFvm calcula o peso das consequências negativas futuras (multa, expulsão, perda de confiança) e equilibra esse cálculo com o desejo de ganho imediato sinalizado pelo núcleo accumbens. No TC, a desconexão afetiva no eixo vmPFC–Amígdala enfraquece o sinal de "aviso de punição", enquanto o sistema de recompensa impulsiona comportamentos de alto risco (furto, fraude, invasão, fuga noturna, uso precoce de substâncias).',
            "everydayExample": "Se um jovem recebe uma suspensão escolar ou perde o celular por ter mentido e furtado, o circuito COF ↔ Accumbens registra o prejuízo e o faz evitar repetir o erro. No TC com traços CU, o castigo gera efeito efêmero ou nulo: diante de uma nova chance de ganho imediato, o cérebro supervaloriza a recompensa e subestima a punição, repetindo a violação de regras e direitos.",
            "symptomLinks": [
                {
                    "mediator": "Hipofunção Serotoninérgica (↓ 5-HT) e Escores Poligênicos (PGS)",
                    "effect": "Níveis reduzidos de 5-HT correlacionam-se tanto com agressividade reativa quanto instrumental; PGS elevados para comportamento antissocial e uso de substâncias (combinados a baixo PGS educacional) predizem trajetórias persistentes de início precoce.",
                },
                {
                    "mediator": "Impacto no Tratamento (PMT Adaptado)",
                    "effect": "Como o jovem com traços CU responde pouco ao castigo, o Treinamento de Manejo Parental (PMT) precisa ser intensificado com foco em recompensa tangível, reforço positivo imediato e parentalidade calorosa — fator ambiental comprovadamente capaz de reduzir traços CU mesmo diante de alto risco genético (estudos com crianças adotadas).",
                },
            ],
            "narration": "A falha do COF/CPFvm em atualizar punições somada à busca de sensações no núcleo accumbens torna castigos ineficazes, exigindo PMT focado em recompensa tangível e reforço positivo.",
            "keyTakeaway": "Insensibilidade à punição (COF ↔ Accumbens) → punições falham; usar PMT com reforço positivo.",
        },
        {
            "stepNumber": 3,
            "title": "CCA, CPFvm e Rede de Modo Padrão (DMN): Planejamento Frio vs. Déficit Socioemocional",
            "badge": "Agressão Instrumental e DMN",
            "highlightStructures": ["vmpfc", "ofc", "acc", "amygdala"],
            "highlightPathways": ["Hipo-reatividade Empatia/Medo"],
            "cameraPreset": {"pos": [-132, 28, -172], "target": [0, 0, -18]},
            "keyPoints": [
                "Diferente da violência impulsiva do TEI (com hipometabolismo frontal), na agressividade proativa/instrumental o metabolismo pré-frontal pode estar relativamente preservado durante atos planejados, mas há redução de massa cinzenta no CCA, córtex frontal/PCC e menor conectividade na DMN (mPFC–PCC).",
                "Essa combinação permite planejar ações transgressoras com frieza, sem o filtro moral e autorreferente que normalmente vincula o indivíduo às normas sociais.",
            ],
            "mechanism": "O córtex cingulado anterior (CCA) e o córtex pré-frontal medial integram a Rede de Modo Padrão (DMN, eixo mPFC–PCC), responsável pela autorreflexão moral, avaliação do impacto das próprias ações sobre os outros e cognição social. No TC, a redução da conectividade em repouso nessa rede e o menor volume de massa cinzenta frontal/cingulada comprometem o processamento socioemocional, ao mesmo tempo em que a preservação executiva relativa viabiliza condutas premeditadas (invasões, furtos planejados, manipulação, uso de armas).",
            "everydayExample": 'Antes de tomar uma decisão que pode prejudicar outra pessoa, a DMN e o CCA simulam mentalmente "como o outro vai se sentir e o que isso diz sobre mim?", freando o ato. No TC, essa simulação socioemocional é fraca ou ausente: o jovem foca apenas no objetivo prático imediato (mentir para obter favores, destruir propriedade deliberadamente ou coagir terceiros), preenchendo os 4 domínios do DSM-5 (≥ 3 de 15 critérios em 12 meses, sendo ≥ 1 nos últimos 6 meses).',
            "symptomLinks": [
                {
                    "mediator": "Início na Infância (<10 anos) vs. Adolescência",
                    "effect": "O início antes dos 10 anos associa-se a maior carga familiar, predomínio de agressividade física e pior prognóstico, enquanto o início na adolescência costuma ter menos agressão física.",
                },
                {
                    "mediator": "Trajetória para TPA",
                    "effect": "O TC antes dos 15 anos é pré-requisito obrigatório para o diagnóstico de Transtorno da Personalidade Antissocial (TPA) na idade adulta (≥ 18 anos); cerca de 25% a 40% dos jovens com TC evoluem para TPA (principais preditores: início ≤ 10 anos, variedade de sintomas e uso intenso de drogas ilícitas).",
                },
            ],
            "narration": "Preservação executiva relativa coexistindo com perda de massa cinzenta no CCA e menor conectividade da DMN (mPFC–PCC) explica o planejamento frio e a trajetória de risco para TPA.",
            "keyTakeaway": "↓DMN/CCA + execução preservada = atos instrumentais; TC <15 anos é pré-requisito para TPA.",
        },
        {
            "stepNumber": 4,
            "title": "Amígdala → PAG e Manejo Clínico Integrado (Psicossocial + Farmacologia)",
            "badge": "Saída Motora e Manejo",
            "highlightStructures": ["amygdala", "pag", "vmpfc", "ofc", "accumbens"],
            "highlightPathways": [
                "Hipo-reatividade Empatia/Medo",
                "Processamento Recompensa/Punição",
                "Saída Efetora (Amígdala → PAG)",
            ],
            "cameraPreset": {"pos": [-126, 12, -124], "target": [0, -10, -8]},
            "keyPoints": [
                "A PAG executa a saída comportamental agressiva; no TC ela pode ser acionada tanto de forma reativa (nos 60–70% sem traços CU) quanto instrumental/predatória (no subtipo com traços CU).",
                "Não existe medicação curativa para o TC: a 1ª linha é psicossocial (PMT, TCC, MST e intervenções escolares); a risperidona é reservada apenas para agressividade grave refratária sob protocolo rigoroso (NICE CG158).",
            ],
            "mechanism": "A substância cinzenta periaquedutal (PAG) recebe projeções da amígdala e do córtex pré-frontal medial para coordenar o comportamento de ataque e dominação. Como 60% a 70% das crianças com TC não apresentam traços CU, muitos casos mesclam impulsividade reativa, comorbidade com TDAH (30–50%) e ambientes familiares coercitivos — o que torna o mapeamento do subtipo e das comorbidades decisivo para a escolha terapêutica.",
            "everydayExample": "Diante de um adolescente de 14 anos com brigas graves, fugas e envolvimento com pares desviantes, simplesmente prescrever um antipsicótico sem atuar na família e na escola falha. A conduta baseada em evidências combina Terapia Multissistêmica (MST) ou PMT (interrompendo o ciclo coercitivo e substituindo pares desviantes), tratamento de comorbidades (como estimulantes se houver TDAH) e reserva a farmacoterapia antiagressiva para casos graves que colocam o jovem ou terceiros em risco.",
            "symptomLinks": [
                {
                    "mediator": "Risperidona (Protocolo NICE CG158)",
                    "effect": "Maior evidência para agressividade grave refratária no TC; iniciar apenas por especialista com avaliação basal, reavaliar em 3–4 semanas, suspender em 6 semanas se não houver resposta relevante e monitorar ganho de peso, glicemia, prolactina e sintomas extrapiramidais (SEP). Lítio é alternativa estudada com menor uso rotineiro.",
                },
                {
                    "mediator": "Alerta Farmacocinético (CYP2D6) e Comorbidades",
                    "effect": "Se houver associação com fluoxetina (ex.: comorbidade com TEI/depressão), lembrar que a fluoxetina inibe CYP2D6 e eleva o risco de toxicidade da risperidona; se houver TDAH comórbido, estimulantes (metilfenidato) são a primeira linha farmacológica.",
                },
            ],
            "narration": "A via Amígdala → PAG executa a agressão (reativa nos 60–70% sem CU ou instrumental nos casos CU); a base do manejo é PMT/MST, com risperidona restrita a casos graves refratários (NICE CG158).",
            "keyTakeaway": "1ª linha = PMT/MST + tratar TDAH; risperidona só em agressividade grave refratária (reavaliar 3–4 sem).",
        },
    ],
    "borderline": [
        {
            "stepNumber": 1,
            "title": "Disconectividade Frontolímbica: Amígdala Hiperativa vs. Falha do Freio Pré-Frontal",
            "badge": "Falha Top-Down · TPB",
            "highlightStructures": ["amygdala", "dlpfc", "vmpfc", "ofc", "acc"],
            "highlightPathways": [
                "Controle Top-Down DLPFC/ACC ⊣ Amígdala (↓)",
                "Desconexão Frontolímbica (↑ Reatividade)",
            ],
            "cameraPreset": {"pos": [-142, 42, -165], "target": [0, 0, -14]},
            "keyPoints": [
                "O eixo neurobiológico mais replicado no TPB combina hiperativação da amígdala diante de ameaça ou rejeição social com hipoativação regulatória do CPFdl (DLPFC), CCA (ACC) e CPFvm/COF (falha top-down).",
                "Diferente das viradas de humor autônomas do TAB, a labilidade afetiva do TPB é rápida, reativa a gatilhos interpessoais (medo de abandono) e apresenta retorno lento à linha de base.",
            ],
            "mechanism": "Em equilíbrio, o córtex pré-frontal dorsolateral, o cingulado anterior e o setor ventromedial/orbitofrontal exercem controle top-down para contextualizar ameaças sociais e frear a amígdala. No TPB, esse acoplamento inibitório falha: a amígdala dispara com intensidade exagerada e demora para desligar após qualquer sinal de rejeição, crítica ou distanciamento.",
            "everydayExample": 'Quando alguém demora algumas horas para responder uma mensagem, um cérebro regulado sente leve incômodo, mas o CPF contextualiza ("deve estar ocupado no trabalho") e encerra o alerta. No TPB, o freio falha: a amígdala interpreta o silêncio como abandono iminente, disparando pânico, raiva intensa ou esforços frenéticos para evitar rejeição, com retorno muito lento ao equilíbrio.',
            "symptomLinks": [
                {
                    "mediator": "Falha DLPFC/ACC/COF ⊣ Amígdala + Retorno Lento ao Basal",
                    "effect": "Gera labilidade afetiva rápida e reativa a gatilhos interpessoais, esforços desesperados para evitar abandono, raiva intensa e hipersensibilidade afetiva (distinção-chave frente ao TAB).",
                },
                {
                    "mediator": "Agressividade Impulsiva e Modulação por Testosterona",
                    "effect": "Impulsos de raiva e agressividade reativa no TPB mostram modulação dependente do sexo pela testosterona sobre o eixo CPF–amígdala.",
                },
            ],
            "narration": "A hiperativação da amígdala diante de rejeição social associada à hipoativação regulatória do DLPFC, ACC e CPFvm/COF sustenta labilidade rápida, pânico de abandono e retorno lento à linha de base.",
            "keyTakeaway": "Amígdala hiperativa + falha top-down CPF/ACC = labilidade reativa (≠ episódios autônomos do TAB).",
        },
        {
            "stepNumber": 2,
            "title": "Hipocampo, Ínsula e Rede em Modo Padrão (DMN): Vazio, Identidade e Ruminação",
            "badge": "DMN, Vazio e Identidade",
            "highlightStructures": ["hippocampus", "vmpfc", "ofc", "acc", "insula"],
            "highlightPathways": ["Desconexão Frontolímbica (↑ Reatividade)"],
            "cameraPreset": {"pos": [-134, 24, -142], "target": [0, -6, -8]},
            "keyPoints": [
                "A redução volumétrica do hipocampo (memória contextual e feedback do estresse) soma-se à disfunção da Rede em Modo Padrão (DMN: CPF medial e córtex cingulado posterior — PCC) e da ínsula anterior.",
                "Esse conjunto sustenta autoconceito fragmentado, visão polarizada em preto e branco, sentimento crônico de vazio e dissociação transitória sob estresse.",
            ],
            "mechanism": "O hipocampo contextualiza memórias autobiográficas, a ínsula anterior processa dor emocional/rejeição visceral e a DMN (cujo núcleo integra o CPF medial [mPFC] e o córtex cingulado posterior [PCC] — nota anatômica: embora o PCC fique fora da seleção principal subcortical, integra funcionalmente essa rede) organiza o senso contínuo de identidade. No TPB, a integração entre memória contextual, autoimagem e interocepção falha sob estresse agudo.",
            "everydayExample": "Após uma discussão pontual com um amigo, uma pessoa mantém noção estável de quem é e de que o vínculo continua existindo apesar do desacordo. No TPB, a disfunção da DMN e do hipocampo faz a imagem de si e do outro oscilar bruscamente entre idealização e desvalorização total, despertando sentimento crônico de vazio, memórias dolorosas intrusivas ou sensação de desligamento da realidade (dissociação).",
            "symptomLinks": [
                {
                    "mediator": "Disfunção DMN (mPFC–PCC) + Redução Hipocampal",
                    "effect": 'Sustenta perturbação persistente da identidade, instabilidade relacional ("preto e branco"), ruminação negativa e memórias emocionais intrusivas.',
                },
                {
                    "mediator": "Ínsula Anterior Hiper-reativa",
                    "effect": "Amplifica a percepção de exclusão social e dor afetiva visceral, alimentando o sentimento crônico de vazio e episódios dissociativos transitórios sob estresse agudo.",
                },
            ],
            "narration": "Redução hipocampal, ínsula hiper-reativa e disfunção da Rede em Modo Padrão (DMN: mPFC–PCC) sustentam vazio crônico, instabilidade identitária e dissociação transitória sob estresse.",
            "keyTakeaway": "DMN (mPFC–PCC) + hipocampo + ínsula = vazio crônico, visão polarizada e dissociação reativa.",
        },
        {
            "stepNumber": 3,
            "title": "Eixo HHA, Epigenética (NR3C1), Trauma Precoce e Genética (GWAS 2026)",
            "badge": "HHA, Epigenética e GWAS",
            "highlightStructures": ["amygdala", "hippocampus", "hypothalamus", "pituitary", "exa"],
            "highlightPathways": ["Eixo HHA / Trauma Precoce"],
            "cameraPreset": {"pos": [-112, -2, -98], "target": [0, -16, 4]},
            "keyPoints": [
                "Estresse precoce, trauma infantil e ambientes familiares invalidantes associam-se à hiperativação do eixo HHA, alteração do cortisol ao despertar, hipercortisolismo secundário e metilação do gene NR3C1 (receptor de glicocorticoides).",
                "Nuance científica obrigatória: adversidade infantil aumenta o risco, mas não é condição necessária nem suficiente — o TPB nasce da transação entre temperamento herdado (herdabilidade latente ~70%) e ambiente único.",
            ],
            "mechanism": "Sob trauma precoce ou invalidação crônica, a amígdala e a amígdala estendida (EXA) estimulam continuamente hipotálamo (CRF) e hipófise (ACTH), induzindo alterações epigenéticas (como metilação do NR3C1) no controle glicocorticoide. Entretanto, o desenvolvimento do TPB segue modelo transacional entre vulnerabilidade biológica herdada (↑ neuroticismo, ↓ amabilidade e conscienciosidade) e ambiente único não partilhado.",
            "everydayExample": "Duas pessoas expostas ao mesmo ambiente difícil respondem de modos muito diferentes — e indivíduos sem história de abuso grave também podem desenvolver TPB quando há alta sensibilidade temperamental herdada interagindo com desajuste afetivo no ambiente.",
            "symptomLinks": [
                {
                    "mediator": "Eixo HHA + Metilação de NR3C1 + Temperamento (Herdabilidade Latente ~70%)",
                    "effect": "Modula a sensibilidade basal ao estresse e explica por que trauma e ambiente invalidante operam em interação contínua, sem determinismo linear.",
                },
                {
                    "mediator": "GWAS 2026 (Streit et al., Nature Genetics)",
                    "effect": "Identificou 11 loci e 9 genes associados ao TPB (sobreposição genética com TEPT, TDM, TDAH, comportamento antissocial e autolesão); escores poligênicos explicam fração pequena da variância e não têm uso diagnóstico/preditivo individual.",
                },
            ],
            "narration": "O eixo HHA (NR3C1 / cortisol ao despertar) integra a vulnerabilidade ao estresse em um modelo transacional com herdabilidade latente ~70% e achados poligênicos (GWAS 2026: 11 loci, sem uso preditivo individual).",
            "keyTakeaway": "Trauma eleva risco sem ser necessário/suficiente; modelo transacional + GWAS 2026 (11 loci).",
        },
        {
            "stepNumber": 4,
            "title": "Monoaminas, Comorbidades, Psicoterapia (1ª Linha) e Prognóstico (MSAD / CLPS)",
            "badge": "Clínica, DBT e Prognóstico",
            "highlightStructures": ["raphe", "accumbens", "dlpfc", "amygdala", "vmpfc", "ofc"],
            "highlightPathways": [
                "Modulação Monoaminérgica e Impulsividade",
                "Controle Top-Down DLPFC/ACC ⊣ Amígdala (↓)",
            ],
            "cameraPreset": {"pos": [-148, 30, -150], "target": [0, -8, -4]},
            "keyPoints": [
                "Comorbidades são regra (depressão ~82–85%, ansiedade até 90%, TEPT 25–58%, TUS ~73% no NESARC, outro TP ~50%). 1ª linha terapêutica = psicoterapias estruturadas (DBT, MBT, TFP, GPM).",
                "Sem fármaco aprovado pela FDA (Cochrane 2022: certeza muito baixa a baixa; regra APA 2023 em 3 etapas; evitar benzodiazepínicos); nos estudos MSAD/CLPS, remissão sintomática >90% em 10–16 anos, porém recuperação funcional mais lenta (21%–60%).",
            ],
            "mechanism": "A redução funcional serotoninérgica (rafe) e a desregulação estriatal ventral (accumbens) contribuem para impulsividade aguda, NSSI e abuso de substâncias (enquanto a ocitocina segue apenas como alvo experimental sem via consensual). Psicoterapias estruturadas fortalecem diretamente a mentalização e o freio executivo pré-frontal, promovendo melhora clínica duradoura sem dependência de polifarmácia.",
            "everydayExample": "Ao atender um paciente que praticou autolesão após rejeição interpessoal, a conduta baseada em evidências oferece acolhimento não punitivo, rastreia risco de suicídio (SAFE-T / ASARI) e encaminha para DBT/GPM em vez de prescrever benzodiazepínico ou somar múltiplos psicofármacos crônicos sem alvo definido.",
            "symptomLinks": [
                {
                    "mediator": "Regra APA 2023 (3 Etapas) + Cochrane 2022 + Alerta BZD",
                    "effect": "1ª linha = DBT, MBT, TFP ou GPM; se usar fármaco para alvo agudo limitado ou comorbidade (TDM/TEPT), revisar diagnóstico, limitar tempo e planejar desprescrição (tapering). Evitar benzodiazepínicos (risco de desinibição paradoxal e NSSI).",
                },
                {
                    "mediator": "Prognóstico Longitudinal (MSAD e CLPS) + SAFE-T / ASARI",
                    "effect": "Remissão sintomática ultrapassa 90% em 10–16 anos (sintomas agudos como NSSI/impulsividade remetem mais rápido do que os temperamentais como vazio/medo de abandono); recuperação funcional fica em 50–60% (MSAD) e 21% (CLPS).",
                },
            ],
            "narration": "Serotonina/dopamina modulam impulsividade e TUS (~73%), mas o tratamento de 1ª linha é psicoterapia estruturada (DBT/MBT/TFP/GPM) com segurança contra polifarmácia/BZD e remissão sintomática >90% no longo prazo.",
            "keyTakeaway": "1ª linha = DBT/MBT/TFP/GPM (sem fármaco FDA; evitar BZD); MSAD >90% remissão sintomática.",
        },
    ],
    "outros_tp": [
        {
            "stepNumber": 1,
            "title": "Circuitos Frontolímbicos e Controle Inibitório (O Mesmo Eixo em Direções Opostas)",
            "badge": "Frontolímbico · Direções",
            "highlightStructures": ["dlpfc", "vmpfc", "ofc", "acc", "amygdala"],
            "highlightPathways": ["Controle Frontolímbico e Regulação Emocional"],
            "cameraPreset": {"pos": [-140, 32, -162], "target": [0, -4, -14]},
            "keyPoints": [
                "Não existe um mecanismo cerebral único consensual para todos os 10 TP: utilizamos o termo preciso mecanismos neurofisiológicos compartilhados (muitas alterações vistas no TPB também não são exclusivas dele).",
                "O mesmo eixo frontolímbico (CPF ↔ Amígdala) opera em direções opostas: hiporreatividade afetiva no Antissocial, hipervigilância de ameaça no Paranoide, sensibilidade à crítica no Evitativo e controle rígido no TOCP.",
            ],
            "mechanism": "O córtex pré-frontal (CPFvm/COF, CPFdl e CCA) e a amígdala compõem uma malha adaptativa comum de regulação emocional e decisão social. Em vez de um defeito único linear, cada transtorno desloca o ponto de equilíbrio em uma direção distinta: desligamento moral/afetivo diante de medo e sofrimento alheio (Antissocial) versus hiper-monitoramento defensivo e rigidez executiva (Paranoide, Evitativo e TOCP).",
            "everydayExample": "Imagine receber uma crítica silenciosa ou um olhar sério em uma reunião: no Antissocial, há pouca apreensão moral ou empática frente ao impacto nos outros; no Paranoide, acende suspeita rígida de complô; no Evitativo, dispara vergonha e esquiva dolorosa; no TOCP, gera hipercorreção obsessiva por perfeição.",
            "symptomLinks": [
                {
                    "mediator": "Direções Distintas do Eixo CPF ↔ Amígdala",
                    "effect": "Separa frieza instrumental sem remorso (Antissocial) de hipervigilância hostil rígida (Paranoide), medo doloroso de rejeição (Evitativo) e rigidez perfeccionista egossintônica (TOCP).",
                },
                {
                    "mediator": "Nota Metodológica Essencial",
                    "effect": "Alterações descritas em estudos do TPB (como conectividade frontolímbica) são frequentemente compartilhadas entre vários TPs e outros transtornos psiquiátricos, exigindo análise clínica contextual.",
                },
            ],
            "narration": "O eixo CPF (CPFvm/COF, CPFdl, CCA) ↔ Amígdala participa dos diferentes TPs em direções clínicas e neurofuncionais opostas — ilustrando mecanismos neurofisiológicos compartilhados sem mecanismo único exclusivo.",
            "keyTakeaway": "Mecanismos compartilhados (nunca generalizados): mesmo eixo CPF–Amígdala opera em direções opostas.",
        },
        {
            "stepNumber": 2,
            "title": "Sistemas Monoaminérgicos, Recompensa e Processamento Social",
            "badge": "5-HT, DA e Vínculo Social",
            "highlightStructures": ["raphe", "lc", "vta", "accumbens", "insula", "vmpfc", "ofc"],
            "highlightPathways": [
                "Sistemas Monoaminérgicos (5-HT / NA)",
                "Recompensa e Processamento Social",
            ],
            "cameraPreset": {"pos": [-126, 16, -124], "target": [0, -10, -2]},
            "keyPoints": [
                "Polimorfismos de MAOA e vias 5-HT/DA (núcleos da rafe e VTA → núcleo accumbens) associam-se à impulsividade e busca imediata de recompensa no Grupo B (especialmente TP Antissocial).",
                "No Grupo A, o TP Esquizotípico compartilha vulnerabilidade dopaminérgica/cognitivo-perceptiva com o espectro esquizofrênico, enquanto o Esquizoide (desinteresse genuíno) opõe-se ao Evitativo (desejo sofrido de vínculo).",
            ],
            "mechanism": "Os sistemas monoaminérgicos (serotonina na rafe e noradrenalina no locus coeruleus) e o circuito dopaminérgico/interoceptivo social (VTA → núcleo accumbens e ínsula) regulam impulsividade, saliência afiliativa e percepção afetiva. Alterações moleculares nesses sistemas ajudam a explicar contrastes profundos de busca de atenção/recompensa (Grupo B), retraimento afetivo (Esquizoide) e experiências perceptivas excêntricas (Esquizotípico).",
            "everydayExample": "Um sábado sem convites sociais traz alívio e tranquilidade ao paciente Esquizoide (baixo valor hedônico na interação, sem sofrimento), mas gera solidão intensa e dor emocional no Evitativo (que deseja aceitação, porém paralisa pelo medo de crítica).",
            "symptomLinks": [
                {
                    "mediator": "MAOA + 5-HT / DA (Grupo B) vs. Espectro Dopaminérgico (Esquizotípico)",
                    "effect": "Impulsiona busca de recompensa e altíssima comorbidade com TUS no Antissocial (53% álcool, 37% outras drogas) versus pensamento mágico e vulnerabilidade psicótica no Esquizotípico (h² 72%).",
                },
                {
                    "mediator": "Processamento Afetivo e Manejo Terapêutico",
                    "effect": "Sem fármaco aprovado específico para nenhum desses TPs: usar farmacoterapia apenas para comorbidades (depressão, Fobia Social, TUS, sono ~50%); TCC/Esquema destacam-se no Grupo C e MBT tem evidência inicial no Narcisista.",
                },
            ],
            "narration": "Vias 5-HT/NA (MAOA), DA (VTA → NAc) e ínsula modulam impulsividade/TUS no Cluster B, espectro perceptivo no Esquizotípico e a oposição clínica entre Esquizoide e Evitativo.",
            "keyTakeaway": "Esquizoide (sem desejo) ≠ Evitativo (deseja vínculo); Antissocial liga-se a MAOA/DA e TUS.",
        },
        {
            "stepNumber": 3,
            "title": "Eixo HHA, Estresse, Herdabilidade e Virada Dimensional (AMPD e CID-11)",
            "badge": "Herdabilidade, AMPD e CID-11",
            "highlightStructures": ["amygdala", "hippocampus", "hypothalamus", "pituitary"],
            "highlightPathways": ["Eixo HHA e Resposta ao Estresse"],
            "cameraPreset": {"pos": [-116, 4, -104], "target": [0, -14, 4]},
            "keyPoints": [
                "Todos os 10 TPs exibem herdabilidade estimada entre 24% e 72% (entrevistas), combinando fatores genéticos e ambiente único não partilhado, além de resposta adaptativa heterogênea ao estresse pelo eixo HHA.",
                "Evolução diagnóstica: da classificação categórica da Secção II do DSM-5 (Clusters A, B e C) para os modelos dimensionais AMPD (Secção III do DSM-5) e CID-11 (gravidade do self e funcionamento interpessoal).",
            ],
            "mechanism": "O eixo HHA (amígdala, hipocampo, hipotálamo e hipófise) adapta continuamente o organismo aos estressores sociais e à perda de suporte (por exemplo, ansiedade de separação no Dependente ou hipervigilância no Paranoide). Como categorias isoladas muitas vezes apresentam sobreposição elevada (~50% de outro TP associado e prevalência comunitária global de 7,8%, chegando a ≥40% em serviços especializados), os manuais contemporâneos convergem para dimensões de personalidade.",
            "everydayExample": "Em vez de depender apenas de caixas rígidas onde o mesmo paciente preenche critérios de dois ou três transtornos distintos, a Secção III (AMPD) do DSM-5 e a CID-11 avaliam quão comprometidos estão identidade, autodireção, empatia e intimidade (funcionamento do self e interpessoal) somados aos traços patológicos.",
            "symptomLinks": [
                {
                    "mediator": "Herdabilidade (24% a 72%) + Prevalência por Cluster",
                    "effect": "Na comunidade ocidental, Cluster C é o mais comum (5,0% — TOCP 4,32%; Dependente 0,78%), seguido por Cluster A (3,8%) e Cluster B (2,8%); prevalência sobe para >24% na atenção primária e ≥40% em serviços especializados.",
                },
                {
                    "mediator": "Transição DSM-5 (AMPD Secção III) e CID-11",
                    "effect": "Integra traços e gravidade dimensional do funcionamento do self e interpessoal, superando limites artificiais entre categorias sobrepostas.",
                },
            ],
            "narration": "Herdabilidade modesta a alta (24–72%), ambiente único, adaptação crônica do eixo HHA e alta prevalência clínica justificam a virada dimensional do AMPD (DSM-5 Secção III) e da CID-11.",
            "keyTakeaway": "Herdabilidade 24–72% + eixo HHA; Secção II (Clusters A/B/C) → AMPD e CID-11 dimensional.",
        },
        {
            "stepNumber": 4,
            "title": "Particularidades por Grupo e Diagnóstico Diferencial (Seletor dos 9 TP)",
            "badge": "Clusters A, B e C · 9 TP",
            "hasClusterSelector": True,
            "highlightStructures": ["vmpfc", "ofc", "acc", "amygdala", "insula", "accumbens", "vta"],
            "highlightPathways": [
                "Controle Frontolímbico e Regulação Emocional",
                "Recompensa e Processamento Social",
            ],
            "cameraPreset": {"pos": [-155, 52, -155], "target": [0, -6, -8]},
            "keyPoints": [
                "Compare nos 9 botões abaixo (Clusters A, B e C) o núcleo clínico, o diagnóstico diferencial frente ao TPB, os circuitos mais implicados no 3D e os dados de herdabilidade e manejo.",
                "Pistas clássicas de diferencial: desconfiança rígida (Paranoide), sem anseio de vínculo (Esquizoide), pensamento mágico (Esquizotípico), exploração sem remorso (Antissocial), ameaça ao estatuto (Narcisista), teatralidade (Histriônico), medo de crítica desejando vínculo (Evitativo), submissão passiva (Dependente) e controle egossintônico (TOCP).",
            ],
            "mechanism": "Cada grupo reúne padrões fenotípicos que recrutam com pesos próprios os quatro macro-sistemas compartilhados: vigilância corticolímbica ou vulnerabilidade de espectro esquizofrênico no Cluster A; recompensa imediata, empatia e estatuto/atenção no Cluster B; e apreensão social, eixo HHA e perfeccionismo egossintônico no Cluster C.",
            "everydayExample": "Ao distinguir TPB de outros diagnósticos de consultório: se o conflito gira em torno de ser especial e receber admiração, pense em Narcisista; se há manipulação fria sem remorso após TC prévio, em Antissocial; se o medo de perda gera submissão passiva e não explosão, em Dependente; se o perfeccionismo é valorizado pelo paciente sem rituais egodistônicos, em TOCP.",
            "symptomLinks": [
                {
                    "mediator": "Clusters A (3,8%), B (2,8%) e C (5,0%)",
                    "effect": "Selecione qualquer um dos 9 botões abaixo (ou no painel direito ao explorar livremente) para iluminar no modelo 3D as estruturas e macro-vias predominantes daquele TP.",
                },
                {
                    "mediator": "Manejo Clínico Baseado em Evidências",
                    "effect": "Psicoterapia como pilar central (TCC e Terapia do Esquema no Grupo C; MBT em estudo promissor no Narcisista; cuidado longitudinal em rede e tratamento restrito a comorbidades no Antissocial e demais TPs).",
                },
            ],
            "narration": "Os 9 demais Transtornos de Personalidade dos Clusters A, B e C distribuem-se diferencialmente sobre os 4 macro-sistemas compartilhados, com pistas diagnósticas precisas frente ao TPB.",
            "keyTakeaway": "Compare os 9 TP abaixo por Cluster A, B e C e observe seus alvos predominantes no 3D.",
        },
    ],
}


def build_and_validate() -> None:
    problems_map = json.loads(PROBLEMS_PATH.read_text(encoding="utf-8"))
    centroids = json.loads(CENTROIDS_PATH.read_text(encoding="utf-8"))

    valid_sids = {k for k in centroids.keys() if k not in ("cortex_glass", "brainstem_ref")}
    submodules_out: dict[str, Any] = {}

    for problem in problems_map["problems"]:
        for sub in problem["submodules"]:
            sid_sub = sub["id"]
            sub_structures = list(sub["structures"])
            pathway_names = {pw["name"] for pw in sub["pathways"]}

            steps = GUIDED_STEPS.get(sid_sub)
            assert steps, f"Missing GUIDED_STEPS for submodule '{sid_sub}'"

            for step in steps:
                for st_id in step["highlightStructures"]:
                    assert st_id in valid_sids, f"Invalid structure '{st_id}' in guided step {sid_sub}"
                    assert st_id in sub_structures, (
                        f"Structure '{st_id}' used in guided step {sid_sub} must exist in problems_map.json structures"
                    )
                for pw_name in step["highlightPathways"]:
                    assert pw_name in pathway_names, (
                        f"Pathway '{pw_name}' not found in problems_map.json for '{sid_sub}'"
                    )

            cards: dict[str, Any] = {}
            sub_overrides = SUBMODULE_CARD_DETAILS.get(sid_sub, {})
            for st_id in sub_structures:
                base = BASE_STUDY_CARDS[st_id]
                override = sub_overrides.get(st_id, {})
                prompt_hint = override.get("promptHint", base["promptHint"])
                anatomical_name = centroids[st_id]["name"]

                # Anti-spoiler validation: promptHint must never leak structure name or distinctive acronym
                low_hint = prompt_hint.lower()
                for term in base["forbiddenTerms"]:
                    assert not re.search(rf"\b{re.escape(term.lower())}\b", low_hint), (
                        f"Spoiler leak '{term}' in {sid_sub}.{st_id} promptHint: {prompt_hint}"
                    )

                for step in steps:
                    assert isinstance(step.get("keyPoints"), list) and len(step["keyPoints"]) >= 2, (
                        f"Missing keyPoints in {sid_sub} step {step.get('stepNumber')}"
                    )
                    for k in ("mechanism", "everydayExample"):
                        assert isinstance(step.get(k), str) and step[k].strip(), (
                            f"Missing {k} in {sid_sub} step {step.get('stepNumber')}"
                        )
                    assert isinstance(step.get("symptomLinks"), list) and len(step["symptomLinks"]) >= 1, (
                        f"Missing symptomLinks in {sid_sub} step {step.get('stepNumber')}"
                    )

                card_entry: dict[str, Any] = {
                    "promptHint": prompt_hint,
                    "anatomicalName": anatomical_name,
                    "physiologicalRole": override.get("physiologicalRole", base["physiologicalRole"]),
                    "disorderAlteration": override.get(
                        "disorderAlteration",
                        f"Participa da rede neurocircuitária alterada em {sub['label']}.",
                    ),
                    "biomarkerOrImaging": override.get(
                        "biomarkerOrImaging",
                        "Alterações funcionais e estruturais descritas em neuroimagem multimodal.",
                    ),
                }
                for ctx_key in ("alteration", "everydayExample", "clinicalSymptoms", "mediatorsAndFindings"):
                    if ctx_key not in override:
                        raise AssertionError(f"Missing required contextual field '{ctx_key}' in {sid_sub}.{st_id}")
                    card_entry[ctx_key] = override[ctx_key]
                if st_id == "vmpfc":
                    card_entry["methodologicalNote"] = VMPFC_METHODOLOGICAL_NOTE
                cards[st_id] = card_entry

            sub_payload: dict[str, Any] = {
                "status": "ready",
                "preparationNotice": None,
                "guidedSteps": steps,
                "activeStudyCards": cards,
            }
            if sid_sub == "recompensa_craving":
                assert len(SUBSTANCE_COMPARISON_TUS["substances"]) == 6
                for subst in SUBSTANCE_COMPARISON_TUS["substances"]:
                    for st_id in subst["highlightStructures"]:
                        assert st_id in valid_sids and st_id in sub_structures, (
                            f"Invalid substance structure '{st_id}' in {subst['id']}"
                        )
                    for pw_name in subst["highlightPathways"]:
                        assert pw_name in pathway_names, (
                            f"Invalid substance pathway '{pw_name}' in {subst['id']}"
                        )
                sub_payload["substanceComparison"] = SUBSTANCE_COMPARISON_TUS
            elif sid_sub == "outros_tp":
                disorders_all = [
                    d for cl in CLUSTER_COMPARISON_OUTROS_TP["clusters"] for d in cl["disorders"]
                ]
                assert len(disorders_all) == 9, f"Expected 9 disorders in outros_tp, got {len(disorders_all)}"
                for tp in disorders_all:
                    for st_id in tp["highlightStructures"]:
                        assert st_id in valid_sids and st_id in sub_structures, (
                            f"Invalid TP structure '{st_id}' in {tp['id']}"
                        )
                    for pw_name in tp["highlightPathways"]:
                        assert pw_name in pathway_names, (
                            f"Invalid TP pathway '{pw_name}' in {tp['id']}"
                        )
                sub_payload["clusterComparison"] = CLUSTER_COMPARISON_OUTROS_TP

            submodules_out[sid_sub] = sub_payload

    base_cards_out: dict[str, Any] = {}
    for st_id, base in BASE_STUDY_CARDS.items():
        low_hint = base["promptHint"].lower()
        for term in base["forbiddenTerms"]:
            assert not re.search(rf"\b{re.escape(term.lower())}\b", low_hint), (
                f"Spoiler leak '{term}' in base {st_id} promptHint: {base['promptHint']}"
            )
        base_entry: dict[str, Any] = {
            "promptHint": base["promptHint"],
            "anatomicalName": centroids[st_id]["name"],
            "physiologicalRole": base["physiologicalRole"],
        }
        if st_id == "vmpfc":
            base_entry["methodologicalNote"] = VMPFC_METHODOLOGICAL_NOTE
        base_cards_out[st_id] = base_entry

    payload = {
        "version": "1.0",
        "baseCards": base_cards_out,
        "submodules": submodules_out,
    }
    OUT_PATH.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")

    ready_count = sum(1 for v in submodules_out.values() if v["status"] == "ready")
    prep_count = sum(1 for v in submodules_out.values() if v["status"] == "in_preparation")
    total_steps = sum(len(v["guidedSteps"]) for v in submodules_out.values())
    total_cards = sum(len(v["activeStudyCards"]) for v in submodules_out.values())
    print(
        f"Wrote {OUT_PATH} cleanly: {ready_count} ready submodules ({total_steps} guidedSteps, "
        f"{total_cards} activeStudyCards), {prep_count} in_preparation placeholders."
    )


if __name__ == "__main__":
    build_and_validate()
