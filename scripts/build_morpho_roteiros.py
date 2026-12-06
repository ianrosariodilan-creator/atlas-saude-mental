"""Generate and validate web/public/data/morpho_roteiros.json for Modo Morfo (Roteiro 1).

Follows .agent/rules/atlas-invariants.md strictly:
- Generator-first: never hand-edit web/public/data/morpho_roteiros.json
- Clean Unicode text only (NO Markdown ** or ` or LaTeX $ / \\ in guidedSteps or activeStudyCards)
- Zero orphan structure IDs across centroids.json, morpho_r1_centroids.json, and 3D vascular IDs
- Spoiler-free validation (no forbiddenTerms leaked inside promptHint)
"""

from __future__ import annotations

import json
import re
import unicodedata
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[1]
CENTROIDS_PATH = REPO_ROOT / "web" / "public" / "data" / "centroids.json"
MORPHO_CENTROIDS_PATH = REPO_ROOT / "web" / "public" / "data" / "morpho_r1_centroids.json"
PHARMA_PATH = REPO_ROOT / "web" / "public" / "data" / "pharmacology.json"
OUT_PATH = REPO_ROOT / "web" / "public" / "data" / "morpho_roteiros.json"

FORBIDDEN_MARKUP_RE = re.compile(r"(\*\*|`|(?<!\w)\$|\\)")


def _strip_accents(text: str) -> str:
    return "".join(
        ch for ch in unicodedata.normalize("NFD", text.lower()) if unicodedata.category(ch) != "Mn"
    )


def _assert_clean_text(text: str, ctx: str) -> None:
    if FORBIDDEN_MARKUP_RE.search(text):
        raise ValueError(f"Forbidden Markdown/LaTeX syntax in {ctx}: {text!r}")


# ---------------------------------------------------------------------------
# 1. Vascular Catalog (11 Arteries + 9 Territories + 11 Venous Structures)
# ---------------------------------------------------------------------------

ARTERIAL_VESSELS: list[dict[str, Any]] = [
    {
        "id": "art_aci",
        "name": "Artéria Carótida Interna (ACI)",
        "group": "willis",
        "subGroup": "Circulação Anterior",
        "provenanceBadge": "MNI152 2009c · Esquemático Estereotáxico",
        "origin": "Bifurcação da artéria carótida comum no pescoço; penetra o canal carotídeo, atravessa o seio cavernoso e emerge intraduralmente.",
        "branchesOrDrainage": "Origina a artéria oftálmica, artéria comunicante posterior (ACoP), coroideia anterior e bifurca-se nos ramos terminais: ACA e ACM.",
        "territory": "Supre quase todo o telencéfalo anterior e médio, globo ocular/órbita e comunica-se com a circulação posterior via ACoP.",
        "clinicalKey": "No segmento cavernoso relaciona-se intimamente ao NC VI (no interior do seio) e ao plexo simpático; estenose ou dissecção causa déficit hemisférico e amaurose fugaz.",
        "relatedTerritoryIds": ["terr_aca", "terr_acm"],
    },
    {
        "id": "art_aca",
        "name": "Artéria Cerebral Anterior (ACA)",
        "group": "willis",
        "subGroup": "Circulação Anterior",
        "provenanceBadge": "MNI152 2009c · Esquemático Estereotáxico",
        "origin": "Ramo terminal medial da artéria carótida interna (ACI); dirige-se medialmente sobre o nervo óptico até a fissura inter-hemisférica.",
        "branchesOrDrainage": "Une-se à ACA contralateral pela artéria comunicante anterior (ACoA) e continua sobre o corpo caloso (artéria pericalosa e ramos frontais/parietais mediais).",
        "territory": "Face medial dos lobos frontal e parietal (até o sulco parieto-occipital), corpo caloso, giros retos/orbitofrontais mediais e área motora/sensitiva do membro inferior.",
        "clinicalKey": "Oclusão causa hemiparesia e hipoestesia predominantes no membro inferior contralateral, além de abulia/disfunção executiva frontal medial.",
        "relatedTerritoryIds": ["terr_aca"],
    },
    {
        "id": "art_acoa",
        "name": "Artéria Comunicante Anterior (ACoA)",
        "group": "willis",
        "subGroup": "Circulação Anterior",
        "provenanceBadge": "MNI152 2009c · Esquemático Estereotáxico",
        "origin": "Curto vaso anastomótico mediano que conecta as duas artérias cerebrais anteriores (segmentos A1 esquerdo e direito) na cisterna quiasmática.",
        "branchesOrDrainage": "Fecha o arco anterior do polígono de Willis e emite pequenos ramos perfurantes para o quiasma óptico, lâmina terminal e hipotálamo anterior.",
        "territory": "Ponte hemodinâmica crucial que permite fluxo colateral entre os hemisférios esquerdo e direito quando há oclusão proximal carotídea.",
        "clinicalKey": "Sítio mais comum de aneurismas saculares do polígono de Willis; ruptura causa hemorragia subaracnoide e possível compressão do quiasma óptico.",
        "relatedTerritoryIds": ["terr_aca"],
    },
    {
        "id": "art_acm",
        "name": "Artéria Cerebral Média (ACM)",
        "group": "willis",
        "subGroup": "Circulação Anterior",
        "provenanceBadge": "MNI152 2009c · Esquemático Estereotáxico",
        "origin": "Maior ramo terminal (lateral) da artéria carótida interna (ACI); percorre o sulco lateral (de Sylvius) sobre a ínsula.",
        "branchesOrDrainage": "Emite ramos perfurantes lenticuloestriados profundos ainda no segmento proximal e divide-se em troncos corticais para a convexidade lateral.",
        "territory": "Quase toda a face lateral dos hemisférios (córtex motor e sensitivo de face e membro superior, áreas da linguagem, ínsula) além de putâmen, pálido e cápsula interna.",
        "clinicalKey": "Vaso mais acometido no AVC isquêmico; produz hemiparesia e hipoestesia braquiofacial contralateral, afasia (hemisfério dominante) ou heminegligência.",
        "relatedTerritoryIds": ["terr_acm"],
    },
    {
        "id": "art_acop",
        "name": "Artéria Comunicante Posterior (ACoP)",
        "group": "willis",
        "subGroup": "Anastomose Anterior-Posterior",
        "provenanceBadge": "MNI152 2009c · Esquemático Estereotáxico",
        "origin": "Emerge da face posterior da artéria carótida interna (ACI) supraclinoide e cursa posteriormente abaixo do trato óptico.",
        "branchesOrDrainage": "Anastomosa-se diretamente com a artéria cerebral posterior (ACP), ligando os sistemas carotídeo (anterior) e vertebrobasilar (posterior).",
        "territory": "Mantém colateralidade entre circulação anterior e posterior e origina ramos talamotuberais para tálamo anterior e hipotálamo.",
        "clinicalKey": "Aneurisma na junção ACI–ACoP comprime classicamente o NC III (nervo oculomotor), gerando ptose, olho desviado para baixo/fora e midríase.",
        "relatedTerritoryIds": ["terr_acp"],
    },
    {
        "id": "art_acp",
        "name": "Artéria Cerebral Posterior (ACP)",
        "group": "willis",
        "subGroup": "Circulação Posterior",
        "provenanceBadge": "MNI152 2009c · Esquemático Estereotáxico",
        "origin": "Forma os dois ramos terminais da bifurcação da artéria basilar na cisterna interpeduncular, recebendo conexão da ACoP.",
        "branchesOrDrainage": "Contorna o pedúnculo cerebral do mesencéfalo emitindo ramos perfurantes talâmicos/mesencefálicos e ramos corticais occipitotemporais.",
        "territory": "Lobo occipital (córtex visual primário), face inferior e medial do lobo temporal, hipocampo, tálamo e parte do mesencéfalo.",
        "clinicalKey": "Oclusão cortical produz hemianopsia homônima contralateral (frequentemente poupando a mácula por colateralidade da ACM).",
        "relatedTerritoryIds": ["terr_acp", "terr_mesencefalo"],
    },
    {
        "id": "art_basilar",
        "name": "Artéria Basilar",
        "group": "willis",
        "subGroup": "Circulação Posterior",
        "provenanceBadge": "MNI152 2009c · Esquemático Estereotáxico",
        "origin": "Formada pela confluência das duas artérias vertebrais ao nível do sulco bulbopontino; ascende no sulco basilar anterior à ponte.",
        "branchesOrDrainage": "Origina ramos pontinos paramedianos/circunferenciais, AICA, artéria cerebelar superior (ACS) e termina bifurcando-se nas duas ACPs.",
        "territory": "Ponte, porções do mesencéfalo e todo o cerebelo/lobo occipital indiretamente através de seus ramos cerebelares e terminais.",
        "clinicalKey": "Trombose da artéria basilar é emergência neurológica grave, podendo causar síndrome do encarceramento (locked-in) por isquemia pontina ventral bilateral.",
        "relatedTerritoryIds": ["terr_ponte", "terr_mesencefalo", "terr_cerebelo_sca", "terr_cerebelo_aica"],
    },
    {
        "id": "art_vertebral",
        "name": "Artéria Vertebral",
        "group": "willis",
        "subGroup": "Circulação Posterior",
        "provenanceBadge": "MNI152 2009c · Esquemático Estereotáxico",
        "origin": "Ramo da artéria subclávia; sobe pelos forames transversos cervicais C6–C1 e entra no crânio pelo forame magno.",
        "branchesOrDrainage": "Antes de se fundirem para formar a artéria basilar, originam a PICA e contribuem para a artéria espinhal anterior e posterior.",
        "territory": "Bulbo (medula oblonga), face posteroinferior do cerebelo (via PICA) e medula espinal cervical alta.",
        "clinicalKey": "Dissecção ou oclusão vertebral produz síndromes bulbares (como Wallenberg se acometer a PICA ou território dorsolateral).",
        "relatedTerritoryIds": ["terr_bulbo", "terr_cerebelo_pica"],
    },
    {
        "id": "art_sca",
        "name": "Artéria Cerebelar Superior (ACS / SCA)",
        "group": "willis",
        "subGroup": "Tronco e Cerebelo",
        "provenanceBadge": "MNI152 2009c · Esquemático Estereotáxico",
        "origin": "Último ramo colateral da artéria basilar antes de sua bifurcação terminal nas artérias cerebrais posteriores (ACP).",
        "branchesOrDrainage": "Contorna a transição pontomesencefálica (abaixo do NC III) em direção à face superior do cerebelo e núcleos cerebelares profundos.",
        "territory": "Face superior do cerebelo, pedúnculo cerebelar superior, vérmis superior e tegmento pontino dorsolateral/mesencéfalo caudal.",
        "clinicalKey": "Oclusão causa ataxia ipsilateral de marcha e membros, disartria e tremor intencional.",
        "relatedTerritoryIds": ["terr_cerebelo_sca", "terr_ponte"],
    },
    {
        "id": "art_aica",
        "name": "Artéria Cerebelar Anteroinferior (AICA)",
        "group": "willis",
        "subGroup": "Tronco e Cerebelo",
        "provenanceBadge": "MNI152 2009c · Esquemático Estereotáxico",
        "origin": "Emerge do terço inferior da artéria basilar e cursa lateralmente em direção ao ângulo pontocerebelar.",
        "branchesOrDrainage": "Origina frequentemente a artéria do labirinto (auditiva interna) para o meato acústico interno e irriga o flóculo/pedúnculo cerebelar médio.",
        "territory": "Porção anteroinferior do cerebelo, pedúnculo cerebelar médio e ponte lateral caudal.",
        "clinicalKey": "Oclusão provoca vertigem intensa, surdez ipsilateral súbita (isquemia labiríntica), paralisia facial periférica e ataxia.",
        "relatedTerritoryIds": ["terr_cerebelo_aica", "terr_ponte"],
    },
    {
        "id": "art_pica",
        "name": "Artéria Cerebelar Posteroinferior (PICA)",
        "group": "willis",
        "subGroup": "Tronco e Cerebelo",
        "provenanceBadge": "MNI152 2009c · Esquemático Estereotáxico",
        "origin": "Maior ramo da porção intracraniana da artéria vertebral; contorna a face lateral do bulbo antes de subir pelas tonsilas cerebelares.",
        "branchesOrDrainage": "Emite ramos medulares laterais e divide-se em ramos medial (vérmis inferior) e lateral (hemisfério cerebelar posteroinferior).",
        "territory": "Face posteroinferior do cerebelo, tonsila, vérmis inferior, plexo coroide do 4º ventrículo e região dorsolateral do bulbo.",
        "clinicalKey": "Clássica na síndrome bulbar lateral (de Wallenberg): vertigem, disfagia, rouquidão, ataxia ipsilateral, síndrome de Horner e perda termoalgésica cruzada.",
        "relatedTerritoryIds": ["terr_cerebelo_pica", "terr_bulbo"],
    },
]

VASCULAR_TERRITORIES: list[dict[str, Any]] = [
    {
        "id": "terr_aca",
        "name": "Território Cerebral da ACA",
        "group": "territories",
        "territoryRegion": "cerebro",
        "provenanceBadge": "MNI152 2009c · CerebrA",
        "origin": "Irrigado pela Artéria Cerebral Anterior (ACA), com colateralidade contralateral pela ACoA.",
        "branchesOrDrainage": "Ramos pericaloso, calosomarginal e frontopolares na fissura inter-hemisférica.",
        "territory": "Face medial dos lobos frontal e parietal, giro do cíngulo, pré-cúneo e área sensório-motora do membro inferior.",
        "clinicalKey": "Isquemia gera fraqueza e perda sensitiva predominantes no membro inferior contralateral, além de abulia/apatia frontal.",
        "relatedVesselIds": ["art_aca", "art_acoa", "art_aci"],
    },
    {
        "id": "terr_acm",
        "name": "Território Cerebral da ACM",
        "group": "territories",
        "territoryRegion": "cerebro",
        "provenanceBadge": "MNI152 2009c · CerebrA",
        "origin": "Irrigado pela Artéria Cerebral Média (ACM), continuação direta mais calibrosa da ACI.",
        "branchesOrDrainage": "Ramos corticais da convexidade lateral (sulco lateral) + perfurantes lenticuloestriadas profundas.",
        "territory": "Convexidade lateral frontal, parietal e temporal, ínsula, áreas de Broca/Wernicke e núcleos lentiforme/caudado.",
        "clinicalKey": "Síndrome isquêmica mais frequente: hemiparesia/hipoestesia braquiofacial contralateral, desvio do olhar e afasia ou heminegligência.",
        "relatedVesselIds": ["art_acm", "art_aci"],
    },
    {
        "id": "terr_acp",
        "name": "Território Cerebral da ACP",
        "group": "territories",
        "territoryRegion": "cerebro",
        "provenanceBadge": "MNI152 2009c · CerebrA",
        "origin": "Irrigado pela Artéria Cerebral Posterior (ACP), ramo terminal da basilar conectado à ACoP.",
        "branchesOrDrainage": "Ramos temporais inferiores, parieto-occipitais, calcarinos e perfurantes talamogeniculadas/posteriores.",
        "territory": "Lobo occipital (córtex calcarino), face inferior/medial do lobo temporal, hipocampo e tálamo.",
        "clinicalKey": "Oclusão causa hemianopsia homônima contralateral (com preservação macular frequente) e, se talâmica, síndrome sensitiva contralateral.",
        "relatedVesselIds": ["art_acp", "art_acop", "art_basilar"],
    },
    {
        "id": "terr_mesencefalo",
        "name": "Território do Mesencéfalo (ACP e Topo da Basilar)",
        "group": "territories",
        "territoryRegion": "tronco",
        "provenanceBadge": "MNI152 2009c · CerebrA",
        "origin": "Irrigado por ramos perfurantes paramedianos do topo da basilar e ramos circunferenciais da ACP e ACS (SCA).",
        "branchesOrDrainage": "Ramos interpedunculares paramedianos (pedúnculo e fascículo do NC III) e quadrigeminais dorsais.",
        "territory": "Pedúnculos cerebrais, substância negra, núcleo rubro, tegmento mesencefálico e colículos.",
        "clinicalKey": "Lesão ventral paramediana (síndrome de Weber) associa paralisia ipsilateral do NC III a hemiparesia contralateral.",
        "relatedVesselIds": ["art_basilar", "art_acp", "art_sca"],
    },
    {
        "id": "terr_ponte",
        "name": "Território da Ponte (Basilar, AICA e SCA)",
        "group": "territories",
        "territoryRegion": "tronco",
        "provenanceBadge": "MNI152 2009c · CerebrA",
        "origin": "Irrigado pelos ramos pontinos paramedianos e circunferenciais curtos da artéria basilar, além de AICA (caudal) e ACS/SCA (rostral).",
        "branchesOrDrainage": "Ramos paramedianos para a base da ponte e ramos circunferenciais longos (AICA/SCA) para o tegmento lateral.",
        "territory": "Base da ponte (tratos corticoespinais e núcleos pontinos), pedúnculo cerebelar médio e tegmento pontino.",
        "clinicalKey": "Oclusão basilar paramediana bilateral provoca tetraplegia com preservação da consciência e olhar vertical (síndrome do encarceramento).",
        "relatedVesselIds": ["art_basilar", "art_aica", "art_sca"],
    },
    {
        "id": "terr_bulbo",
        "name": "Território do Bulbo (Vertebral, Espinhal Ant. e PICA)",
        "group": "territories",
        "territoryRegion": "tronco",
        "provenanceBadge": "MNI152 2009c · CerebrA",
        "origin": "Território dividido em medial (artéria espinhal anterior / vertebral) e dorsolateral (PICA / vertebral).",
        "branchesOrDrainage": "Ramos paramedianos bulbares e ramos circunferenciais da PICA sobre a oliva e corpo restiforme.",
        "territory": "Pirâmides bulbares e lemnisco medial (via medial), núcleo ambíguo, trato espinotalâmico e pedúnculo cerebelar inferior (via lateral).",
        "clinicalKey": "Isquemia medial gera síndrome de Dejerine (hemiparesia + desvio da língua ipsilateral); isquemia lateral pela PICA causa síndrome de Wallenberg.",
        "relatedVesselIds": ["art_vertebral", "art_pica"],
    },
    {
        "id": "terr_cerebelo_sca",
        "name": "Território Cerebelar Superior (ACS / SCA)",
        "group": "territories",
        "territoryRegion": "cerebelo",
        "provenanceBadge": "MNI152 2009c · CerebrA",
        "origin": "Irrigado pela Artéria Cerebelar Superior (ACS / SCA), nascida no segmento distal da artéria basilar.",
        "branchesOrDrainage": "Ramos hemisféricos superiores e vermianos superiores acima da fissura horizontal.",
        "territory": "Toda a face superior dos hemisférios cerebelares, vérmis superior e núcleo denteado.",
        "clinicalKey": "Infarto cursa com ataxia ipsilateral intensa, dismetria e disartria; raramente apresenta vertigem isolada.",
        "relatedVesselIds": ["art_sca", "art_basilar"],
    },
    {
        "id": "terr_cerebelo_aica",
        "name": "Território Cerebelar Anteroinferior (AICA)",
        "group": "territories",
        "territoryRegion": "cerebelo",
        "provenanceBadge": "MNI152 2009c · CerebrA",
        "origin": "Irrigado pela Artéria Cerebelar Anteroinferior (AICA), ramo do terço proximal da artéria basilar.",
        "branchesOrDrainage": "Ramos para o flóculo, pedúnculo cerebelar médio e artéria do labirinto.",
        "territory": "Região anteroinferior lateral do cerebelo e pedúnculo cerebelar médio (menor dos 3 territórios cerebelares).",
        "clinicalKey": "Diferencia-se da PICA pela associação frequente com hipoacusia/zumbido ipsilateral e paralisia facial periférica.",
        "relatedVesselIds": ["art_aica", "art_basilar"],
    },
    {
        "id": "terr_cerebelo_pica",
        "name": "Território Cerebelar Posteroinferior (PICA)",
        "group": "territories",
        "territoryRegion": "cerebelo",
        "provenanceBadge": "MNI152 2009c · CerebrA",
        "origin": "Irrigado pela Artéria Cerebelar Posteroinferior (PICA), maior ramo da artéria vertebral intracraniana.",
        "branchesOrDrainage": "Ramo medial (vérmis inferior e tonsila) e ramo lateral (face suboccipital do hemisfério cerebelar).",
        "territory": "Face posteroinferior e inferior dos hemisférios cerebelares, tonsilas e vérmis inferior.",
        "clinicalKey": "Infartos extensos de PICA geram edema na fossa posterior com risco de compressão do 4º ventrículo e hidrocefalia obstrutiva aguda.",
        "relatedVesselIds": ["art_pica", "art_vertebral"],
    },
]

VENOUS_STRUCTURES: list[dict[str, Any]] = [
    {
        "id": "ven_sss",
        "name": "Seio Sagital Superior (SSS)",
        "group": "venous",
        "subGroup": "Seios Durais da Abóbada",
        "provenanceBadge": "MNI152 2009c · Esquemático Estereotáxico",
        "origin": "Situado na margem superior aderida da foice do cérebro; recebe sangue das veias cerebrais superiores e granulações aracnoideas (reabsorção de LCR).",
        "branchesOrDrainage": "Cursa de anterior (crista galli) para posterior até desembocar na Confluência dos Seios (geralmente continuando preferencialmente ao seio transverso direito).",
        "territory": "Drena a convexidade dorsomedial e superior de ambos os hemisférios cerebrais, além de escoar o líquido cefalorraquidiano.",
        "clinicalKey": "Principal sítio de trombose venosa cerebral (TVC), causando hipertensão intracraniana, cefaleia progressiva, papiledema e infartos venosos bilaterais.",
        "relatedVesselIds": ["ven_superficiais", "ven_confluencia"],
    },
    {
        "id": "ven_ssi",
        "name": "Seio Sagital Inferior (SSI)",
        "group": "venous",
        "subGroup": "Seios Durais Medianos",
        "provenanceBadge": "MNI152 2009c · Esquemático Estereotáxico",
        "origin": "Localizado na borda livre inferior da foice do cérebro, logo acima do corpo caloso; recebe veias da face medial do cíngulo e corpo caloso.",
        "branchesOrDrainage": "Cursa posteriormente e une-se diretamente à Veia Magna de Galeno na borda anterior do tentório para formar o Seio Reto.",
        "territory": "Drena a porção medial profunda dos hemisférios (giro do cíngulo e corpo caloso) e a própria foice do cérebro.",
        "clinicalKey": "Integra a transição anatômica entre a drenagem da foice do cérebro e o sistema venoso profundo via seio reto.",
        "relatedVesselIds": ["ven_galeno", "ven_reto"],
    },
    {
        "id": "ven_reto",
        "name": "Seio Reto",
        "group": "venous",
        "subGroup": "Seios Durais Medianos",
        "provenanceBadge": "MNI152 2009c · Esquemático Estereotáxico",
        "origin": "Forma-se na junção da Veia Magna de Galeno com o Seio Sagital Inferior, percorrendo a linha de união entre a foice do cérebro e a tenda do cerebelo.",
        "branchesOrDrainage": "Desce obliquamente para trás até desembocar na Confluência dos Seios (frequentemente drenando preferencialmente ao seio transverso esquerdo).",
        "territory": "Via final obrigatória de todo o sistema venoso cerebral profundo (tálamo, núcleos da base, ventrículos) e do vérmis cerebelar superior.",
        "clinicalKey": "Trombose do seio reto e sistema profundo produz edema talâmico bilateral simétrico e rebaixamento rápido da consciência.",
        "relatedVesselIds": ["ven_galeno", "ven_ssi", "ven_confluencia"],
    },
    {
        "id": "ven_confluencia",
        "name": "Confluência dos Seios (Tórcula de Herófilo)",
        "group": "venous",
        "subGroup": "Seios Durais Posteriores",
        "provenanceBadge": "MNI152 2009c · Esquemático Estereotáxico",
        "origin": "Câmara venosa junto à protuberância occipital interna onde convergem o Seio Sagital Superior, o Seio Reto e o seio occipital.",
        "branchesOrDrainage": "Distribui todo o retorno venoso supra e infratentorial bilateralmente para os Seios Transversos esquerdo e direito.",
        "territory": "Marco anatômico de convergência entre a drenagem superficial (SSS) e profunda (Seio Reto) antes dos seios transversos.",
        "clinicalKey": "Frequentemente assimétrica (SSS tende ao transverso direito; Seio Reto ao esquerdo); ponto de referência crítico em acessos cirúrgicos occipitais e suboccipitais.",
        "relatedVesselIds": ["ven_sss", "ven_reto", "ven_transverso"],
    },
    {
        "id": "ven_transverso",
        "name": "Seio Transverso",
        "group": "venous",
        "subGroup": "Seios Durais Posteriores",
        "provenanceBadge": "MNI152 2009c · Esquemático Estereotáxico",
        "origin": "Emerge lateralmente da Confluência dos Seios acompanhando a inserção occipital do tentório; recebe veias temporo-occipitais inferiores (incl. Labbé) e cerebelares.",
        "branchesOrDrainage": "Ao atingir a borda posterior da porção petrosa do osso temporal, recebe o Seio Petroso Superior e continua-se como Seio Sigmoide.",
        "territory": "Drena o fluxo combinado vindo da confluência dos seios, face lateral/inferior do lobo temporal e face superior/lateral do cerebelo.",
        "clinicalKey": "Hipoplasia unilateral (especialmente à esquerda) é variação anatômica comum e não deve ser confundida com trombose em angiorressonância.",
        "relatedVesselIds": ["ven_confluencia", "ven_sigmoide", "ven_petrosos"],
    },
    {
        "id": "ven_sigmoide",
        "name": "Seio Sigmoide (→ Veia Jugular Interna)",
        "group": "venous",
        "subGroup": "Via Final de Saída Craniana",
        "provenanceBadge": "MNI152 2009c · Esquemático Estereotáxico",
        "origin": "Continuação em S do Seio Transverso na fossa posterior após receber o Seio Petroso Superior; escava o osso temporal atrás da mastoide.",
        "branchesOrDrainage": "Recebe tributárias cerebelares/pontinas e atravessa o forame jugular, onde se une ao Seio Petroso Inferior para formar o bulbo da Veia Jugular Interna.",
        "territory": "Via final comum de escoamento venoso encefálico, cerebelar e do tronco encefálico para fora da cavidade craniana.",
        "clinicalKey": "Relação estreita com as células da mastoide explica risco de tromboflebite séptica do seio sigmoide secundária a mastoidites.",
        "relatedVesselIds": ["ven_transverso", "ven_petrosos"],
    },
    {
        "id": "ven_cavernoso",
        "name": "Seio Cavernoso",
        "group": "venous",
        "subGroup": "Base do Crânio / Região Paraselar",
        "provenanceBadge": "MNI152 2009c · Esquemático Estereotáxico",
        "origin": "Plexo venoso dural pareado situado lateralmente à sela túrcica e hipófise, recebendo veias oftálmicas superior/inferior, veia cerebral média superficial e seio esfenoparietal.",
        "branchesOrDrainage": "Comunica-se com o lado oposto pelos seios intercavernosos e drena posteriormente pelos Seios Petrosos Superior e Inferior (rumo aos seios transverso/sigmoide e jugular interna).",
        "territory": "Drena órbita/face média (via veias oftálmicas sem válvulas), base frontal/temporal e hipófise; abriga ACI + NC VI no lúmen e NC III, IV, V1, V2 na parede lateral.",
        "clinicalKey": "Trombose séptica por infecções da face (triângulo perigoso) causa quemose, proptose, oftalmoplegia (paralisia precoce do NC VI) e déficit sensitivo V1/V2.",
        "relatedVesselIds": ["ven_petrosos", "art_aci"],
    },
    {
        "id": "ven_petrosos",
        "name": "Seios Petrosos (Superior e Inferior)",
        "group": "venous",
        "subGroup": "Drenagem da Base e Fossa Posterior",
        "provenanceBadge": "MNI152 2009c · Esquemático Estereotáxico",
        "origin": "Partem da face posterior do Seio Cavernoso e recebem veias do tronco encefálico (como a veia petrosa superior de Dandy) e do cerebelo.",
        "branchesOrDrainage": "O Seio Petroso Superior drena para a junção transverso-sigmoide; o Seio Petroso Inferior desce pelo clivus/plexo basilar até a Veia Jugular Interna no forame jugular.",
        "territory": "Conectam a drenagem anterior da base do crânio (seio cavernoso) e a drenagem venosa do tronco encefálico e cerebelo anterior à saída jugular.",
        "clinicalKey": "Amostragem bilateral do seio petroso inferior é exame padrão-ouro na confirmação da doença de Cushing hipofisária.",
        "relatedVesselIds": ["ven_cavernoso", "ven_transverso", "ven_sigmoide"],
    },
    {
        "id": "ven_cerebrais_internas",
        "name": "Veias Cerebrais Internas",
        "group": "venous",
        "subGroup": "Sistema Venoso Profundo",
        "provenanceBadge": "MNI152 2009c · Esquemático Estereotáxico",
        "origin": "Formam-se junto ao forame interventricular (de Monro) pela união da veia talamoestriada superior com a veia septal anterior.",
        "branchesOrDrainage": "Caminham posteriormente lado a lado no teto do terceiro ventrículo (tela coroideia) e se fundem sob o esplênio do corpo caloso para formar a Veia Magna de Galeno.",
        "territory": "Drenam os núcleos da base (caudado, putâmen), tálamo dorsal, cápsula interna, fórnix e plexos coroides.",
        "clinicalKey": "O ângulo venoso entre talamoestriada e cerebral interna é marcador clássico do forame de Monro em angiografia venosa.",
        "relatedVesselIds": ["ven_galeno"],
    },
    {
        "id": "ven_galeno",
        "name": "Veia Magna de Galeno",
        "group": "venous",
        "subGroup": "Sistema Venoso Profundo",
        "provenanceBadge": "MNI152 2009c · Esquemático Estereotáxico",
        "origin": "Tronco venoso único e curto formado na cisterna da lâmina quadrigêmea pela união das duas Veias Cerebrais Internas (recebendo também as veias basais de Rosenthal, mesencefálicas e cerebelares superiores).",
        "branchesOrDrainage": "Curva-se para cima atrás do esplênio do corpo caloso e une-se ao Seio Sagital Inferior para originar o Seio Reto.",
        "territory": "Confluência principal do sistema venoso profundo telencefálico/diencefálico, além de drenar o mesencéfalo dorsal e a face superior do cerebelo.",
        "clinicalKey": "Malformações aneurismáticas da veia de Galeno em recém-nascidos causam shunt arteriovenoso de alto débito com insuficiência cardíaca e hidrocefalia.",
        "relatedVesselIds": ["ven_cerebrais_internas", "ven_ssi", "ven_reto"],
    },
    {
        "id": "ven_superficiais",
        "name": "Veias Cerebrais Superficiais (Corticais)",
        "group": "venous",
        "subGroup": "Sistema Venoso Superficial",
        "provenanceBadge": "MNI152 2009c · Esquemático Estereotáxico",
        "origin": "Rede venosa subaracnoideia da convexidade cortical, organizada em veias cerebrais superiores (em ponte), veia cerebral média superficial e anastomóticas (Trolard e Labbé).",
        "branchesOrDrainage": "Veias superiores drenam para o Seio Sagital Superior; inferiores (Labbé) para o Seio Transverso; média superficial para o Seio Cavernoso/esfenoparietal.",
        "territory": "Drenam todo o córtex cerebral da convexidade e substância branca subcortical adjacente.",
        "clinicalKey": "As veias em ponte atravessam o espaço subdural em ângulo reto ao entrar no SSS; seu estiramento por trauma (especialmente em idosos) causa hematoma subdural.",
        "relatedVesselIds": ["ven_sss", "ven_transverso", "ven_cavernoso"],
    },
]

CAVERNOUS_CORONAL_SCHEMA: dict[str, Any] = {
    "title": "Corte Coronal do Seio Cavernoso — Relações Vasculares e Neurais",
    "provenanceBadge": "Esquemático Anatômico (Parede Lateral vs. Interior)",
    "clinicalPearl": "Por atravessar o interior do lúmen venoso ao lado da Artéria Carótida Interna (sem a proteção da parede dural lateral), o NC VI (abducente) costuma ser o primeiro nervo acometido na trombose do seio cavernoso ou em aneurismas do sifão carotídeo.",
    "items": [
        {
            "id": "cav_pituitary",
            "label": "Hipófise (Sela Túrcica)",
            "group": "Relação Medial",
            "summary": "Localizada medialmente entre os dois seios cavernosos, na fossa hipofisária do osso esfenoide.",
            "detail": "Adenomas hipofisários com expansão lateral comprimem a parede medial do seio cavernoso e podem invadi-lo, gerando oftalmoplegia dolorosa.",
            "focus3dId": "pituitary",
        },
        {
            "id": "cav_sphenoid",
            "label": "Seio Esfenoidal (Corpo do Esfenoide)",
            "group": "Relação Inferior / Medial",
            "summary": "Cavidade pneumatizada situada inferomedialmente ao seio cavernoso e abaixo da sela túrcica.",
            "detail": "Sinusites esfenoidais graves podem propagar infecção diretamente pela parede óssea fina para o seio cavernoso; é a via do acesso cirúrgico transesfenoidal.",
            "focus3dId": "ven_cavernoso",
        },
        {
            "id": "cav_chiasm",
            "label": "Quiasma Óptico",
            "group": "Relação Superior",
            "summary": "Cruza logo acima da hipófise e do diafragma da sela, superomedialmente aos seios cavernosos.",
            "detail": "Por estar fora do seio cavernoso (acima), lesões suprasselares causam hemianopsia bitemporal antes de atingir o interior cavernoso.",
            "focus3dId": "optic_chiasm",
        },
        {
            "id": "cav_lumen",
            "label": "Lúmen Venoso Trabeculado",
            "group": "Estrutura do Seio",
            "summary": "Compartimento dural preenchido por trabéculas venosas que recebe veias oftálmicas, veia cerebral média superficial e seio esfenoparietal.",
            "detail": "Comunica-se bilateralmente via seios intercavernosos e drena posteriormente pelos seios petrosos superior e inferior rumo à veia jugular interna.",
            "focus3dId": "ven_cavernoso",
        },
        {
            "id": "cav_ica",
            "label": "Artéria Carótida Interna (Segmento Cavernoso)",
            "group": "Interior do Seio",
            "summary": "Atravessa o interior do seio cavernoso envolta pelo plexo simpático carotídeo interno e banhada pelo sangue venoso.",
            "detail": "Ruptura traumática ou aneurismática dentro do seio cria fístula carotidocavernosa (exoftalmia pulsátil e sopro orbitário).",
            "focus3dId": "art_aci",
        },
        {
            "id": "cav_cn6",
            "label": "NC VI — Nervo Abducente",
            "group": "Interior do Seio",
            "summary": "Único nervo craniano situado dentro do lúmen venoso do seio cavernoso, imediatamente inferolateral à Artéria Carótida Interna.",
            "detail": "Inerva o músculo reto lateral (abdução do olho). Por estar livre no interior ao lado da ACI, sua paresia (estrabismo convergente / diplopia horizontal) é sinal precoce.",
            "focus3dId": "ven_cavernoso",
        },
        {
            "id": "cav_cn3",
            "label": "NC III — Nervo Oculomotor",
            "group": "Parede Lateral (1º — Superior)",
            "summary": "Ocupa a porção mais superior da parede lateral dural do seio cavernoso.",
            "detail": "Lesão provoca ptose palpebral, olho desviado para baixo e para fora e midríase (comprometimento parassimpático pupilar).",
            "focus3dId": "ven_cavernoso",
        },
        {
            "id": "cav_cn4",
            "label": "NC IV — Nervo Troclear",
            "group": "Parede Lateral (2º)",
            "summary": "Cursa na parede lateral logo abaixo do NC III e acima da divisão oftálmica do trigêmeo (V1).",
            "detail": "Inerva o músculo oblíquo superior; déficit dificulta olhar para baixo e para dentro (ex.: descer escadas).",
            "focus3dId": "ven_cavernoso",
        },
        {
            "id": "cav_cn5_1",
            "label": "NC V1 — Ramo Oftálmico (Trigêmeo)",
            "group": "Parede Lateral (3º)",
            "summary": "Posiciona-se na parede lateral abaixo do NC IV; segue para a fissura orbital superior.",
            "detail": "Responsável pela sensibilidade da fronte, pálpebra superior e córnea (reflexo corneano aferente).",
            "focus3dId": "ven_cavernoso",
        },
        {
            "id": "cav_cn5_2",
            "label": "NC V2 — Ramo Maxilar (Trigêmeo)",
            "group": "Parede Lateral (4º — Inferior)",
            "summary": "Ocupa a porção mais inferior da parede lateral, dirigindo-se posteriormente para o forame redondo.",
            "detail": "Conduz sensibilidade da região malar/maxilar e lábio superior (o ramo V3 mandibular não entra no seio cavernoso).",
            "focus3dId": "ven_cavernoso",
        },
    ],
}


def _build_r1_especifico() -> dict[str, Any]:
    all_vessels = ARTERIAL_VESSELS + VASCULAR_TERRITORIES + VENOUS_STRUCTURES
    vessel_cards: dict[str, dict[str, Any]] = {}

    click_prompts: dict[str, str] = {
        "art_aci": "Clique na Artéria Carótida Interna (ACI)",
        "art_aca": "Clique na Artéria Cerebral Anterior (ACA)",
        "art_acoa": "Clique na Artéria Comunicante Anterior (ACoA)",
        "art_acm": "Clique na Artéria Cerebral Média (ACM)",
        "art_acop": "Clique na Artéria Comunicante Posterior (ACoP)",
        "art_acp": "Clique na Artéria Cerebral Posterior (ACP)",
        "art_basilar": "Clique na Artéria Basilar",
        "art_vertebral": "Clique na Artéria Vertebral",
        "art_sca": "Clique na Artéria Cerebelar Superior (ACS / SCA)",
        "art_aica": "Clique na Artéria Cerebelar Anteroinferior (AICA)",
        "art_pica": "Clique na Artéria Cerebelar Posteroinferior (PICA)",
        "terr_aca": "Clique no Território Cerebral da ACA",
        "terr_acm": "Clique no Território Cerebral da ACM",
        "terr_acp": "Clique no Território Cerebral da ACP",
        "terr_mesencefalo": "Clique no Território Vascular do Mesencéfalo",
        "terr_ponte": "Clique no Território Vascular da Ponte",
        "terr_bulbo": "Clique no Território Vascular do Bulbo",
        "terr_cerebelo_sca": "Clique no Território Cerebelar Superior (SCA)",
        "terr_cerebelo_aica": "Clique no Território Cerebelar Anteroinferior (AICA)",
        "terr_cerebelo_pica": "Clique no Território Cerebelar Posteroinferior (PICA)",
        "ven_sss": "Clique no Seio Sagital Superior (SSS)",
        "ven_ssi": "Clique no Seio Sagital Inferior (SSI)",
        "ven_reto": "Clique no Seio Reto",
        "ven_confluencia": "Clique na Confluência dos Seios (Tórcula)",
        "ven_transverso": "Clique no Seio Transverso",
        "ven_sigmoide": "Clique no Seio Sigmoide (rumo à Jugular Interna)",
        "ven_cavernoso": "Clique no Seio Cavernoso",
        "ven_petrosos": "Clique nos Seios Petrosos (Superior/Inferior)",
        "ven_cerebrais_internas": "Clique nas Veias Cerebrais Internas",
        "ven_galeno": "Clique na Veia Magna de Galeno",
        "ven_superficiais": "Clique nas Veias Cerebrais Superficiais",
    }

    prompt_hints: dict[str, tuple[str, list[str]]] = {
        "art_aci": ("Principal tronco anterior que atravessa o seio cavernoso e se bifurca nas artérias cerebrais anterior e média.", ["carotida", "aci"]),
        "art_aca": ("Vaso pareado que entra na fissura inter-hemisférica para irrigar a face medial dos lobos frontal e parietal.", ["cerebral anterior", "aca"]),
        "art_acoa": ("Pequena anastomose mediana na cisterna quiasmática que liga as circulações esquerdas e direitas na frente do polígono.", ["comunicante anterior", "acoa"]),
        "art_acm": ("Maior ramo terminal lateral que percorre o sulco lateral suprindo convexidade cortical e cápsula interna.", ["cerebral media", "acm"]),
        "art_acop": ("Ponte vascular anteroposterior que liga o sistema carotídeo à artéria cerebral posterior abaixo do trato óptico.", ["comunicante posterior", "acop"]),
        "art_acp": ("Ramo terminal da bifurcação basilar que contorna o mesencéfalo rumo ao lobo occipital e tálamo.", ["cerebral posterior", "acp"]),
        "art_basilar": ("Tronco mediano único formado na transição bulbopontina que ascende adiante da ponte.", ["basilar"]),
        "art_vertebral": ("Par arterial que entra pelo forame magno, emite o ramo posteroinferior cerebelar e se funde na linha média.", ["vertebral"]),
        "art_sca": ("Último ramo colateral antes da bifurcação terminal posterior, voltado ao teto cerebelar.", ["cerebelar superior", "acs", "sca"]),
        "art_aica": ("Ramo do terço inferior do tronco pontino que segue para o ângulo pontocerebelar e meato acústico.", ["anteroinferior", "aica"]),
        "art_pica": ("Maior ramo intracraniano pré-basilar que contorna o bulbo dorsolateral rumo às tonsilas cerebelares.", ["posteroinferior", "pica"]),
        "terr_aca": ("Faixa cortical medial frontal e parietal incluindo o giro do cíngulo e área do membro inferior.", ["aca", "cerebral anterior"]),
        "terr_acm": ("Ampla convexidade lateral fronto-parieto-temporal, ínsula e núcleos lentiforme e caudado.", ["acm", "cerebral media"]),
        "terr_acp": ("Território posterior que abrange o córtex calcarino visual, lobo temporal inferior e tálamo.", ["acp", "cerebral posterior"]),
        "terr_mesencefalo": ("Porção mais rostral do tronco encefálico junto aos pedúnculos cerebrais e colículos.", ["mesencefalo"]),
        "terr_ponte": ("Região ventral abaulada intermediária do tronco suprida por ramos circunferenciais e paramedianos medianos.", ["ponte"]),
        "terr_bulbo": ("Segmento mais caudal do tronco encefálico que contém as pirâmides e olivas.", ["bulbo"]),
        "terr_cerebelo_sca": ("Face dorsal voltada ao tentório nos hemisférios cerebelares e parte alta do vérmis.", ["superior", "sca", "acs"]),
        "terr_cerebelo_aica": ("Região lateral anterior baixa do cerebelo próxima ao ângulo pontocerebelar e flóculo.", ["anteroinferior", "aica"]),
        "terr_cerebelo_pica": ("Porção suboccipital caudal e tonsilar do cerebelo na face voltada ao forame magno.", ["posteroinferior", "pica"]),
        "ven_sss": ("Grande canal venoso dural na margem superior da foice do cérebro onde ocorrem granulações aracnoideas.", ["sagital superior", "sss"]),
        "ven_ssi": ("Canal venoso fino na borda livre inferior da foice do cérebro acima do corpo caloso.", ["sagital inferior", "ssi"]),
        "ven_reto": ("Canal venoso oblíquo na junção da foice do cérebro com a tenda do cerebelo.", ["seio reto", "reto"]),
        "ven_confluencia": ("Dilatação mediana junto à protuberância occipital interna onde convergem os fluxos supra e infratentoriais.", ["confluencia", "torcula"]),
        "ven_transverso": ("Par de canais durais laterais inseridos ao longo da borda occipital do tentório.", ["transverso"]),
        "ven_sigmoide": ("Segmento dural em forma de S atrás da mastoide que marca a saída craniana principal do retorno venoso.", ["sigmoide", "jugular"]),
        "ven_cavernoso": ("Plexo venoso dural pareado lateral à sela túrcica e hipófise na base do crânio.", ["cavernoso"]),
        "ven_petrosos": ("Pares de canais venosos ao longo da pirâmide petrosa ligando a região paraselar à saída jugular.", ["petroso", "petrosos"]),
        "ven_cerebrais_internas": ("Par de veias profundas no teto do 3º ventrículo que drenam tálamo e núcleos da base.", ["cerebrais internas"]),
        "ven_galeno": ("Tronco venoso profundo único atrás do esplênio do corpo caloso que desemboca no seio reto.", ["galeno", "veia magna"]),
        "ven_superficiais": ("Rede venosa cortical da convexidade que inclui veias em ponte e anastomóticas principais.", ["superficiais", "corticais"]),
    }

    for item in all_vessels:
        sid = item["id"]
        hint_text, forbidden = prompt_hints[sid]
        vessel_cards[sid] = {
            "anatomicalName": item["name"],
            "promptHint": hint_text,
            "physiologicalRole": f"{item['origin']} {item['branchesOrDrainage']}",
            "disorderAlteration": item["territory"],
            "biomarkerOrImaging": item["clinicalKey"],
            "forbiddenTerms": forbidden,
            "clickPrompt": click_prompts[sid],
        }

    guided_steps = [
        {
            "step": 1,
            "submode": "willis",
            "badge": "Item 1a · Polígono",
            "title": "1a. Polígono de Willis — Circulação Anterior e Posterior",
            "keyTakeaway": "O Polígono de Willis conecta o sistema carotídeo anterior (ACI → ACA + ACoA + ACM) ao sistema vertebrobasilar posterior (Vertebrais → Basilar → ACP) via ACoPs.",
            "narration": "O Polígono de Willis anastomosa o sistema carotídeo anterior (ACI → ACA + ACoA + ACM) ao sistema vertebrobasilar posterior (Vertebrais → Basilar → ACP) por meio das artérias comunicantes posteriores (ACoP), garantindo fluxo colateral na base do encéfalo.",
            "highlightStructures": ["art_aci", "art_aca", "art_acoa", "art_acm", "art_acop", "art_acp", "art_basilar", "art_vertebral"],
            "highlightPathways": [],
            "structureIds": ["art_aci", "art_aca", "art_acoa", "art_acm", "art_acop", "art_acp", "art_basilar", "art_vertebral"],
            "pathwayNames": [],
            "cameraPreset": "inferior_willis",
        },
        {
            "step": 2,
            "submode": "willis",
            "badge": "Item 1a · Fossa Posterior",
            "title": "1a. Ramos do Tronco e Cerebelo (SCA, AICA e PICA)",
            "keyTakeaway": "A vertebral origina a PICA antes da basilar; a basilar emite a AICA (caudal) e a SCA (rostral) antes de bifurcar-se nas ACPs.",
            "narration": "Na fossa posterior, cada artéria vertebral emite a PICA antes de formar a artéria basilar; ao ascender pela ponte, a basilar origina a AICA (terço inferior) e a artéria cerebelar superior (ACS/SCA) imediatamente antes de bifurcar-se nas ACPs.",
            "highlightStructures": ["art_vertebral", "art_pica", "art_basilar", "art_aica", "art_sca", "art_acp"],
            "highlightPathways": [],
            "structureIds": ["art_vertebral", "art_pica", "art_basilar", "art_aica", "art_sca", "art_acp"],
            "pathwayNames": [],
            "cameraPreset": "inferior_willis",
        },
        {
            "step": 3,
            "submode": "territories",
            "territoryRegion": "cerebro",
            "badge": "Item 1b · Cérebro",
            "title": "1b. Territórios Vasculares do Cérebro (ACA, ACM e ACP)",
            "keyTakeaway": "ACA supre face medial (membro inferior), ACM supre convexidade lateral e núcleos da base (face/membro superior) e ACP supre occipital e tálamo.",
            "narration": "A ACA irriga a face medial frontal e parietal (membro inferior); a ACM domina a convexidade lateral, ínsula e núcleos lentiforme/caudado (face e membro superior); e a ACP supre o lobo occipital visual, temporal inferior/medial e tálamo.",
            "highlightStructures": ["terr_aca", "terr_acm", "terr_acp"],
            "highlightPathways": [],
            "structureIds": ["terr_aca", "terr_acm", "terr_acp"],
            "pathwayNames": [],
            "cameraPreset": "anterolateral",
        },
        {
            "step": 4,
            "submode": "territories",
            "territoryRegion": "tronco_cerebelo",
            "badge": "Item 1b · Fossa Posterior",
            "title": "1b. Territórios do Tronco Encefálico e Cerebelo",
            "keyTakeaway": "Tronco divide-se por nível (ACP/basilar no mesencéfalo, basilar/AICA/SCA na ponte, vertebral/PICA no bulbo) e cerebelo em SCA, AICA e PICA.",
            "narration": "No tronco, ramos paramedianos e circunferenciais distribuem-se por nível: Mesencéfalo (ACP e topo da basilar), Ponte (basilar, AICA e SCA) e Bulbo (vertebral, espinhal anterior e PICA). No cerebelo, as faces dividem-se em SCA (superior), AICA (anteroinferior) e PICA (posteroinferior).",
            "highlightStructures": ["terr_mesencefalo", "terr_ponte", "terr_bulbo", "terr_cerebelo_sca", "terr_cerebelo_aica", "terr_cerebelo_pica"],
            "highlightPathways": [],
            "structureIds": ["terr_mesencefalo", "terr_ponte", "terr_bulbo", "terr_cerebelo_sca", "terr_cerebelo_aica", "terr_cerebelo_pica"],
            "pathwayNames": [],
            "cameraPreset": "left",
        },
        {
            "step": 5,
            "submode": "venous",
            "badge": "Item 2 · Drenagem Venosa",
            "title": "2. Drenagem Venosa — Sistemas Superficial, Profundo e Seios Durais",
            "keyTakeaway": "SSS (superficial) e Veia de Galeno + SSI → Seio Reto (profundo) convergem na Confluência dos Seios → Transverso → Sigmoide → Jugular Interna.",
            "narration": "Veias cerebrais superficiais drenam ao Seio Sagital Superior (e transverso/cavernoso); veias cerebrais internas unem-se à Veia Magna de Galeno (recebendo fluxo profundo, mesencefálico e cerebelar superior) e ao Seio Sagital Inferior formando o Seio Reto. Tudo converge na Tórcula → Seios Transversos → Sigmoides → Veias Jugulares Internas.",
            "highlightStructures": ["ven_superficiais", "ven_sss", "ven_cerebrais_internas", "ven_galeno", "ven_ssi", "ven_reto", "ven_confluencia", "ven_transverso", "ven_sigmoide"],
            "highlightPathways": [],
            "structureIds": ["ven_superficiais", "ven_sss", "ven_cerebrais_internas", "ven_galeno", "ven_ssi", "ven_reto", "ven_confluencia", "ven_transverso", "ven_sigmoide"],
            "pathwayNames": [],
            "cameraPreset": "anterolateral",
        },
        {
            "step": 6,
            "submode": "cavernous",
            "badge": "Item 3 · Seio Cavernoso",
            "title": "3. Seio Cavernoso — Localização e Relações Vasculares e Neurais",
            "keyTakeaway": "Lateral à sela túrcica/hipófise: parede lateral traz NC III, IV, V1 e V2; o interior abriga Artéria Carótida Interna e NC VI (abducente).",
            "narration": "Situado lateralmente à sela túrcica/hipófise e acima do seio esfenoidal, o seio cavernoso recebe veias oftálmicas e drena pelos seios petrosos superior/inferior. Sua parede lateral abriga, de cima para baixo, NC III, NC IV, NC V1 e NC V2; o interior contém a Artéria Carótida Interna e o NC VI (abducente).",
            "highlightStructures": ["ven_cavernoso", "ven_petrosos", "art_aci", "pituitary", "optic_chiasm"],
            "highlightPathways": [],
            "structureIds": ["ven_cavernoso", "ven_petrosos", "art_aci", "pituitary", "optic_chiasm"],
            "pathwayNames": [],
            "cameraPreset": "cavernous_focus",
        },
    ]

    return {
        "id": "r1_especifico",
        "label": "Específico do Roteiro",
        "shortTitle": "Vascularização e Seio Cavernoso",
        "description": "Itens 1, 2 e 3 do Roteiro 1: Polígono de Willis, territórios vasculares (cérebro, tronco e cerebelo), drenagem venosa e seio cavernoso.",
        "pharmacologySubmoduleId": None,
        "structures": [item["id"] for item in all_vessels],
        "studyPriorityIds": [
            "art_aci", "art_aca", "art_acoa", "art_acm", "art_acop", "art_acp",
            "art_basilar", "art_vertebral", "art_sca", "art_aica", "art_pica",
            "terr_aca", "terr_acm", "terr_acp", "terr_mesencefalo", "terr_ponte", "terr_bulbo",
            "terr_cerebelo_sca", "terr_cerebelo_aica", "terr_cerebelo_pica",
            "ven_sss", "ven_ssi", "ven_reto", "ven_confluencia", "ven_transverso",
            "ven_sigmoide", "ven_cavernoso", "ven_petrosos", "ven_cerebrais_internas",
            "ven_galeno", "ven_superficiais",
        ],
        "pathways": [],
        "submodes": [
            {"id": "willis", "label": "1. Polígono de Willis", "title": "1a. Polígono de Willis & Artérias Principais"},
            {"id": "territories", "label": "2. Territórios Vasculares", "title": "1b. Territórios (Cérebro, Tronco e Cerebelo)"},
            {"id": "venous", "label": "3. Drenagem Venosa", "title": "2. Drenagem Venosa e Seios Durais"},
            {"id": "cavernous", "label": "4. Seio Cavernoso", "title": "3. Seio Cavernoso (3D + Corte Coronal)"},
        ],
        "arterialVessels": ARTERIAL_VESSELS,
        "vascularTerritories": VASCULAR_TERRITORIES,
        "venousStructures": VENOUS_STRUCTURES,
        "cavernousCoronalSchema": CAVERNOUS_CORONAL_SCHEMA,
        "guidedSteps": guided_steps,
        "activeStudyCards": vessel_cards,
    }


def _build_r1_toc() -> dict[str, Any]:
    structures = ["ofc", "vmpfc", "acc", "caudate", "putamen", "gpe", "gpi", "stn", "snr", "thalamus", "raphe"]
    pathways = [
        {
            "name": "CSTC — Via Direta (Hiperativa)",
            "nodes": ["ofc", "caudate", "gpi", "thalamus", "ofc"],
            "type": "glutamate_excitatory",
            "activity": "hyper",
        },
        {
            "name": "CSTC — Via Indireta (Hipoativa)",
            "nodes": ["caudate", "gpe", "stn", "gpi", "thalamus"],
            "type": "gaba_inhibitory",
            "activity": "hypo",
        },
        {
            "name": "Modulação Serotoninérgica",
            "nodes": ["raphe", "ofc", "vmpfc", "caudate"],
            "type": "serotonin",
            "activity": "hypo",
        },
    ]
    mri_presets = [
        {
            "id": "toc_axial_striatum",
            "label": "Axial Estriado-Talâmico (Z = +6 mm)",
            "description": "Mostra cabeça do núcleo caudado, putâmen, globo pálido e tálamo na alça CSTC.",
            "modality": "t1",
            "plane": "axial",
            "sliceMm": 6,
            "mode": "split",
            "highlightStructures": ["caudate", "putamen", "gpi", "gpe", "thalamus"],
        },
        {
            "id": "toc_coronal_ofc",
            "label": "Coronal Orbitofrontal e Caudado (Y = +28 mm)",
            "description": "Evidencia o córtex orbitofrontal lateral (OFC), vmPFC medial e cíngulo anterior acima do estriado anterior.",
            "modality": "t1",
            "plane": "coronal",
            "sliceMm": 28,
            "mode": "split",
            "highlightStructures": ["ofc", "vmpfc", "acc", "caudate"],
        },
        {
            "id": "toc_sagittal_cstc",
            "label": "Sagital Paramidiano Cíngulo-OFC (X = -6 mm)",
            "description": "Mostra a relação longitudinal entre córtex orbitofrontal, cíngulo anterior e tálamo.",
            "modality": "t1",
            "plane": "sagittal",
            "sliceMm": -6,
            "mode": "split",
            "highlightStructures": ["acc", "vmpfc", "thalamus"],
        },
    ]
    guided_steps = [
        {
            "step": 1,
            "badge": "TOC · Item 4",
            "title": "Item 4 · Córtex Orbitofrontal (OFC) no TOC",
            "keyTakeaway": "O OFC lateral hipermetabólico opera como detector de erro hipersensível, alimentando a dúvida obsessiva.",
            "narration": "O córtex orbitofrontal lateral avalia consequências e risco das ações. No TOC, apresenta hipermetabolismo basal e durante gatilhos, emitindo um alarme persistente de erro ('algo ainda está contaminado ou errado') que dispara a cascata compulsiva.",
            "highlightStructures": ["ofc", "vmpfc", "acc"],
            "highlightPathways": [],
            "structureIds": ["ofc", "vmpfc", "acc"],
            "pathwayNames": [],
            "cameraPreset": "frontal",
        },
        {
            "step": 2,
            "badge": "TOC · Item 5",
            "title": "Item 5 · Via Córtico-Estriado-Tálamo-Cortical (CSTC)",
            "keyTakeaway": "Via direta hiperativa desinibe o tálamo em loop excitatório enquanto a via indireta hipoativa falha em frear o ritual.",
            "narration": "A via direta (OFC/ACC → Caudado → GPi/SNr → Tálamo → OFC) fica hiperativa, inibindo o GPi/SNr e desinibindo o tálamo, que reexcita o córtex em loop. A via indireta (Caudado → GPe → STN → GPi) fica hipoativa e não consegue aplicar o freio para encerrar o ritual.",
            "highlightStructures": ["ofc", "caudate", "gpi", "gpe", "stn", "thalamus"],
            "highlightPathways": ["CSTC — Via Direta (Hiperativa)", "CSTC — Via Indireta (Hipoativa)"],
            "structureIds": ["ofc", "caudate", "gpi", "gpe", "stn", "thalamus"],
            "pathwayNames": ["CSTC — Via Direta (Hiperativa)", "CSTC — Via Indireta (Hipoativa)"],
            "cameraPreset": "anterolateral",
        },
        {
            "step": 3,
            "badge": "TOC · Item 6",
            "title": "Item 6 · Núcleos da Base Relacionados ao TOC",
            "keyTakeaway": "Caudado filtra intrusões, putâmen automatiza rituais motores, GPi/SNr liberam o tálamo e STN aplica o freio indireto.",
            "narration": "Nos núcleos da base destacam-se o núcleo caudado (filtro cognitivo de intrusões), o putâmen (consolidação de rituais motores), o globo pálido externo/interno, a substância negra reticulata e o núcleo subtalâmico (freio da via indireta e alvo de DBS em TOC refratário).",
            "highlightStructures": ["caudate", "putamen", "gpe", "gpi", "stn", "snr"],
            "highlightPathways": [],
            "structureIds": ["caudate", "putamen", "gpe", "gpi", "stn", "snr"],
            "pathwayNames": [],
            "cameraPreset": "deep",
        },
        {
            "step": 4,
            "badge": "TOC · Item 7",
            "title": "Item 7 · Correlação Neurorradiológica e Modulação",
            "keyTakeaway": "RM T1 localiza estriado, tálamo e OFC; FDG-PET evidencia hipermetabolismo fronto-estriatal reversível com ISRS + EPR.",
            "narration": "Use os cortes de RM T1 (Axial Z = +6 mm e Coronal Y = +28 mm) para identificar caudado, putâmen, tálamo e giro orbitofrontal. Estudos funcionais (FDG-PET/fMRI) mostram hipermetabolismo orbitofrontal-estriatal que atenua após ISRS em doses elevadas e EPR.",
            "highlightStructures": ["ofc", "caudate", "putamen", "thalamus", "raphe"],
            "highlightPathways": ["Modulação Serotoninérgica"],
            "structureIds": ["ofc", "caudate", "putamen", "thalamus", "raphe"],
            "pathwayNames": ["Modulação Serotoninérgica"],
            "cameraPreset": "anterolateral",
        },
    ]

    cards = {
        "ofc": {
            "anatomicalName": "Córtex Orbitofrontal Lateral (OFC)",
            "promptHint": "Superfície cortical basal acima das órbitas que, neste transtorno, fica hipermetabólica e dispara detecção persistente de erro.",
            "physiologicalRole": "Avalia consequências, punições e mudanças de contingência para flexibilizar escolhas.",
            "disorderAlteration": "Hiperativação alimenta obsessões de contaminação, dano ou simetria e excita o estriado via glutamato.",
            "biomarkerOrImaging": "Hipermetabolismo no FDG-PET atenuado após resposta a ISRS em dose alta ou Terapia de Exposição e Prevenção de Resposta (EPR).",
            "forbiddenTerms": ["orbitofrontal", "ofc", "cof"],
            "clickPrompt": "Clique no Córtex Orbitofrontal Lateral (OFC)",
        },
        "vmpfc": {
            "anatomicalName": "Córtex Pré-Frontal Ventromedial (vmPFC)",
            "promptHint": "Porção cortical medial e ventral associada à valoração afetiva e consolidação da extinção segura após verificação.",
            "physiologicalRole": "Consolida sinais de segurança e regula respostas emocionais junto ao cíngulo anterior.",
            "disorderAlteration": "Falha em sustentar o sinal de encerramento do perigo, mantendo dúvida patológica.",
            "biomarkerOrImaging": "Alterações funcionais em fMRI durante tarefas de extinção e EPR.",
            "forbiddenTerms": ["ventromedial", "vmpfc", "cpfvm"],
            "clickPrompt": "Clique no Córtex Pré-Frontal Ventromedial (vmPFC)",
        },
        "acc": {
            "anatomicalName": "Córtex Cingulado Anterior (ACC)",
            "promptHint": "Arco cortical medial acima do corpo caloso especializado em monitoramento de conflito e sensação de incompletude.",
            "physiologicalRole": "Detecta erros, conflito de resposta e urgência emocional.",
            "disorderAlteration": "Dispara sinal contínuo de que algo não está completo ou correto.",
            "biomarkerOrImaging": "Negatividade relacionada ao erro (ERN) ampliada no EEG e hiperatividade em fMRI/PET.",
            "forbiddenTerms": ["cingulado", "acc", "cca"],
            "clickPrompt": "Clique no Córtex Cingulado Anterior (ACC)",
        },
        "caudate": {
            "anatomicalName": "Núcleo Caudado",
            "promptHint": "Divisão arqueada do estriado dorsal junto ao ventrículo lateral que atua como filtro cognitivo da alça CSTC.",
            "physiologicalRole": "Filtra pensamentos e seleciona rotinas cognitivas vindas do córtex frontal.",
            "disorderAlteration": "Recebe excesso de glutamato do OFC e dispara a via direta da alça CSTC.",
            "biomarkerOrImaging": "Hipermetabolismo da cabeça do caudado no FDG-PET (visível no corte axial Z = +6 mm).",
            "forbiddenTerms": ["caudado", "caudate"],
            "clickPrompt": "Clique no Núcleo Caudado",
        },
        "putamen": {
            "anatomicalName": "Putâmen",
            "promptHint": "Núcleo lateral lentiforme do estriado dorsal voltado à automatização de hábitos e rituais motores.",
            "physiologicalRole": "Executa sequências motoras aprendidas em paralelo ao córtex motor.",
            "disorderAlteration": "Transforma atos como lavar ou alinhar objetos em hábitos motores repetitivos rígidos.",
            "biomarkerOrImaging": "Identificável lateralmente à cápsula interna no corte axial T1 (Z = +6 mm).",
            "forbiddenTerms": ["putamen", "putâmen"],
            "clickPrompt": "Clique no Putâmen",
        },
        "gpe": {
            "anatomicalName": "Globo Pálido Externo (GPe)",
            "promptHint": "Segmento pálido lateral da via indireta que modula o núcleo subtalâmico para encerrar rotinas.",
            "physiologicalRole": "Estação intermediária GABAérgica responsável pelo controle inibitório indireto.",
            "disorderAlteration": "Subjugado pela via direta hiperativa, contribuindo para falha do sinal de parada.",
            "biomarkerOrImaging": "Núcleo lentiforme medial ao putâmen na RM estrutural.",
            "forbiddenTerms": ["palido externo", "pálido externo", "gpe"],
            "clickPrompt": "Clique no Globo Pálido Externo (GPe)",
        },
        "gpi": {
            "anatomicalName": "Globo Pálido Interno (GPi)",
            "promptHint": "Principal saída inibitória medial dos núcleos da base que normalmente mantém o tálamo freado.",
            "physiologicalRole": "Aplica freio GABAérgico tônico sobre o relé talâmico.",
            "disorderAlteration": "Na via direta hiperativa, é excessivamente inibido pelo estriado e libera o tálamo.",
            "biomarkerOrImaging": "Integra a saída pálido-talâmica da alça CSTC.",
            "forbiddenTerms": ["palido interno", "pálido interno", "gpi"],
            "clickPrompt": "Clique no Globo Pálido Interno (GPi)",
        },
        "stn": {
            "anatomicalName": "Núcleo Subtalâmico (STN)",
            "promptHint": "Pequeno núcleo glutamatérgico biconvexo da via indireta que aplica o freio global comportamental.",
            "physiologicalRole": "Excita GPi/SNr para interromper ações ou pensamentos repetitivos em curso.",
            "disorderAlteration": "Hipoatividade funcional relativa na via indireta reduz a interrupção de compulsões; alvo de DBS.",
            "biomarkerOrImaging": "Alvo estereotáxico validado de estimulação cerebral profunda em TOC grave refratário.",
            "forbiddenTerms": ["subtalamico", "subtalâmico", "stn"],
            "clickPrompt": "Clique no Núcleo Subtalâmico (STN)",
        },
        "snr": {
            "anatomicalName": "Substância Negra pars reticulata (SNr)",
            "promptHint": "Divisão ventral mesencefálica que atua em paralelo ao GPi como porta de saída GABAérgica para o tálamo.",
            "physiologicalRole": "Filtra e libera programas cognitivos e oculomotores ao tálamo.",
            "disorderAlteration": "Recebe hiperinibição pela via direta, perpetuando a desinibição tálamo-orbitofrontal.",
            "biomarkerOrImaging": "Componente mesencefálico paralelo ao GPi na via direta.",
            "forbiddenTerms": ["substancia negra", "substância negra", "reticulata", "snr"],
            "clickPrompt": "Clique na Substância Negra pars reticulata (SNr)",
        },
        "thalamus": {
            "anatomicalName": "Tálamo",
            "promptHint": "Grande massa ovoide diencefálica que fica desinibida e reexcita o córtex frontal fechando o loop CSTC.",
            "physiologicalRole": "Retransmite fluxos dos núcleos da base de volta ao córtex pré-frontal.",
            "disorderAlteration": "Sem o freio do GPi/SNr, reenvia continuamente sinais excitatórios para OFC e ACC.",
            "biomarkerOrImaging": "Claramente delimitado medialmente à cápsula interna no corte axial Z = +6 mm.",
            "forbiddenTerms": ["talamo", "tálamo"],
            "clickPrompt": "Clique no Tálamo",
        },
        "raphe": {
            "anatomicalName": "Núcleos da Rafe",
            "promptHint": "Núcleos medianos do tronco encefálico que fornecem o tônus serotoninérgico modulador para OFC e estriado.",
            "physiologicalRole": "Fonte central de serotonina (5-HT) para o circuito fronto-estriatal.",
            "disorderAlteration": "Modulação 5-HT insuficiente não contém a hiperatividade glutamatérgica CSTC.",
            "biomarkerOrImaging": "Alvo dos ISRS em doses elevadas (60–80 mg eq. fluoxetina) e clomipramina.",
            "forbiddenTerms": ["rafe", "raphe"],
            "clickPrompt": "Clique nos Núcleos da Rafe",
        },
    }

    return {
        "id": "r1_toc",
        "label": "TOC — Roteiro",
        "shortTitle": "Transtorno Obsessivo Compulsivo",
        "description": "Itens 4 a 7 do Roteiro 1: Córtex Orbitofrontal, via CSTC, núcleos da base no TOC, psicofármacos e correlação neurorradiológica.",
        "pharmacologySubmoduleId": "toc",
        "structures": structures,
        "studyPriorityIds": ["ofc", "acc", "caudate", "putamen", "gpe", "gpi", "stn", "thalamus"],
        "pathways": pathways,
        "mriPresets": mri_presets,
        "guidedSteps": guided_steps,
        "activeStudyCards": cards,
    }


def _build_r1_tag() -> dict[str, Any]:
    structures = [
        "amygdala",
        "hippocampus",
        "hypothalamus",
        "insula",
        "lc",
        "pag",
        "exa",
        "acc",
        "vmpfc",
        "dlpfc",
        "thalamus",
        "pituitary",
        "raphe",
    ]
    structure_name_overrides = {
        "exa": "Núcleo Próprio da Estria Terminal (BNST / Amígdala Estendida)",
    }
    pathways = [
        {
            "name": "Freio Frontolímbico (↓)",
            "nodes": ["vmpfc", "acc", "amygdala"],
            "type": "gaba_inhibitory",
            "activity": "hypo",
        },
        {
            "name": "Via da Resposta ao Medo (Amígdala → Hipotálamo / PAG / LC)",
            "nodes": ["amygdala", "hypothalamus", "pag", "lc"],
            "type": "glutamate_excitatory",
            "activity": "hyper",
        },
        {
            "name": "Ansiedade Antecipatória Sustentada (Amígdala → BNST → Hipotálamo)",
            "nodes": ["amygdala", "exa", "hypothalamus"],
            "type": "glutamate_excitatory",
            "activity": "hyper",
        },
        {
            "name": "Alça da Preocupação",
            "nodes": ["dlpfc", "acc", "thalamus", "dlpfc"],
            "type": "glutamate_excitatory",
            "activity": "hyper",
        },
        {
            "name": "Projeção Serotoninérgica",
            "nodes": ["raphe", "amygdala", "pag", "vmpfc"],
            "type": "serotonin",
            "activity": "hypo",
        },
        {
            "name": "Projeção Noradrenérgica",
            "nodes": ["lc", "amygdala", "insula", "dlpfc"],
            "type": "noradrenaline",
            "activity": "hyper",
        },
        {
            "name": "Eixo HPA (CRF + AVP → Cortisol ↑)",
            "nodes": ["amygdala", "hippocampus", "hypothalamus", "pituitary"],
            "type": "hpa_endocrine",
            "activity": "hyper",
        },
    ]

    anxiety_comparison = {
        "title": "Item 2 · Diferenciação Neurofuncional (TAG × Fobias × Pânico)",
        "syndromes": [
            {
                "id": "tag_antecipatoria",
                "label": "TAG (Ansiedade Antecipatória)",
                "clinicalPattern": "Preocupação difusa, crônica e incontrolável sobre múltiplos eventos futuros, tensão muscular e hipervigilância sustentada.",
                "keyMechanism": "Recrutamento prolongado do BNST (núcleo próprio da estria terminal) + alça da preocupação (DLPFC/ACC/Tálamo) com falha crônica do freio do vmPFC sobre a amígdala.",
                "highlightStructures": ["exa", "vmpfc", "dlpfc", "acc", "thalamus", "amygdala"],
                "highlightPathways": [
                    "Ansiedade Antecipatória Sustentada (Amígdala → BNST → Hipotálamo)",
                    "Alça da Preocupação",
                    "Freio Frontolímbico (↓)",
                ],
            },
            {
                "id": "fobias_esquiva",
                "label": "Fobias (Medo Condicionado e Esquiva)",
                "clinicalPattern": "Medo intenso e imediato diante de estímulo/situação específica com comportamento ativo de fuga ou esquiva.",
                "keyMechanism": "Aprendizado associativo hiperativo na amígdala basolateral e falha na extinção contextual mediada por hipocampo e vmPFC, reforçando circuitos de esquiva.",
                "highlightStructures": ["amygdala", "hippocampus", "vmpfc", "insula"],
                "highlightPathways": ["Freio Frontolímbico (↓)", "Projeção Serotoninérgica"],
            },
            {
                "id": "panico_autonomico",
                "label": "Transtorno do Pânico (Crises Autonômicas Súbitas)",
                "clinicalPattern": "Surtos abruptos de pavor intenso (pico em minutos) com taquicardia, dispneia, tontura, sudorese e sensação de morte iminente.",
                "keyMechanism": "Descarga aguda da amígdala central sobre a substância cinzenta periaquedutal (PAG — resposta de fuga/asfixia), hipotálamo e locus coeruleus (tempestade noradrenérgica), amplificada pela ínsula.",
                "highlightStructures": ["amygdala", "pag", "lc", "hypothalamus", "insula"],
                "highlightPathways": [
                    "Via da Resposta ao Medo (Amígdala → Hipotálamo / PAG / LC)",
                    "Projeção Noradrenérgica",
                ],
            },
        ],
    }

    hpa_autonomic_block = {
        "title": "Item 4 · Eixo HHA e Sistema Nervoso Autônomo Simpático",
        "hpaSummary": "A hiperativação amigdaliana e do BNST estimula o núcleo paraventricular do hipotálamo a secretar CRF e AVP, elevando ACTH na adeno-hipófise e cortisol adrenal; o estresse crônico reduz o feedback negativo dos receptores de glicocorticoides no hipocampo.",
        "sympatheticSummary": "Em paralelo, projeções da amígdala para o hipotálamo lateral e o locus coeruleus (NA ↑) ativam o SNA simpático (tronco → medula adrenal e órgãos-alvo), gerando taquicardia, sudorese, tremor, tensão muscular e aperto torácico/epigástrico amplificados pela ínsula.",
    }

    mri_presets = [
        {
            "id": "tag_coronal_limbic",
            "label": "Coronal Límbico: Amígdala, Hipocampo e Ínsula (Y = -6 mm)",
            "description": "Demonstra a amígdala no polo temporal medial abaixo do núcleo lentiforme e o córtex insular oculto no sulco lateral.",
            "modality": "t1",
            "plane": "coronal",
            "sliceMm": -6,
            "mode": "split",
            "highlightStructures": ["amygdala", "hippocampus", "insula"],
        },
        {
            "id": "tag_axial_bnst",
            "label": "Axial BNST, Hipotálamo e Ínsula (Z = -2 mm)",
            "description": "Localiza a região do núcleo próprio da estria terminal (BNST / amígdala estendida), hipotálamo e ínsula.",
            "modality": "t1",
            "plane": "axial",
            "sliceMm": -2,
            "mode": "split",
            "highlightStructures": ["exa", "hypothalamus", "insula"],
        },
        {
            "id": "tag_sagittal_hpa",
            "label": "Sagital Mediano: ACC, Hipotálamo, Hipófise e PAG (X = -2 mm)",
            "description": "Exibe na linha média o cíngulo anterior, eixo hipotálamo-hipofisário na sela túrcica e substância cinzenta periaquedutal no mesencéfalo.",
            "modality": "t1",
            "plane": "sagittal",
            "sliceMm": -2,
            "mode": "split",
            "highlightStructures": ["acc", "vmpfc", "hypothalamus", "pituitary", "pag"],
        },
    ]

    guided_steps = [
        {
            "step": 1,
            "badge": "TAG · Item 1",
            "title": "Item 1 · Principais Estruturas nos Transtornos de Ansiedade",
            "keyTakeaway": "Rede ansiosa integra amígdala, BNST, hipocampo, hipotálamo, ínsula, LC e PAG sob modulação de ACC e córtex pré-frontal.",
            "narration": "O circuito da ansiedade reúne amígdala (alarme imediato), núcleo próprio da estria terminal — BNST (ansiedade sustentada), hipocampo (contexto), hipotálamo (HHA/autonômico), ínsula (interocepção), locus coeruleus e PAG (tronco), regulados pelo ACC e córtex pré-frontal.",
            "highlightStructures": ["amygdala", "exa", "hippocampus", "hypothalamus", "insula", "lc", "pag", "acc", "vmpfc"],
            "highlightPathways": [],
            "structureIds": ["amygdala", "exa", "hippocampus", "hypothalamus", "insula", "lc", "pag", "acc", "vmpfc"],
            "pathwayNames": [],
            "cameraPreset": "anterolateral",
        },
        {
            "step": 2,
            "badge": "TAG · Item 2",
            "title": "Item 2 · TAG vs. Fobias vs. Transtorno do Pânico",
            "keyTakeaway": "TAG envolve ansiedade antecipatória (BNST + alça pré-frontal); fobias envolvem medo condicionado/esquiva; pânico envolve crises súbitas PAG/LC.",
            "narration": "No TAG predomina ansiedade antecipatória sustentada (BNST + alça da preocupação pré-frontal); nas fobias, medo condicionado e esquiva ligados à amígdala e hipocampo; no pânico, crises autonômicas súbitas disparadas pelo eixo amígdala → PAG/LC/hipotálamo com amplificação insular.",
            "highlightStructures": ["exa", "amygdala", "hippocampus", "pag", "lc", "insula", "vmpfc"],
            "highlightPathways": ["Ansiedade Antecipatória Sustentada (Amígdala → BNST → Hipotálamo)"],
            "structureIds": ["exa", "amygdala", "hippocampus", "pag", "lc", "insula", "vmpfc"],
            "pathwayNames": ["Ansiedade Antecipatória Sustentada (Amígdala → BNST → Hipotálamo)"],
            "cameraPreset": "anterolateral",
        },
        {
            "step": 3,
            "badge": "TAG · Item 3",
            "title": "Item 3 · Via Neuroanatômica da Resposta ao Medo",
            "keyTakeaway": "Amígdala central projeta para hipotálamo (autonômico/HHA), PAG (defesa/fuga/pânico) e locus coeruleus (descarga noradrenérgica).",
            "narration": "Diante de ameaça, o núcleo central da amígdala projeta diretamente para o hipotálamo (ativação simpática/endócrina), para a substância cinzenta periaquedutal — PAG (congelamento, fuga ou resposta de pânico) e para o locus coeruleus no tronco encefálico (hiperalerta noradrenérgico).",
            "highlightStructures": ["amygdala", "hypothalamus", "pag", "lc"],
            "highlightPathways": ["Via da Resposta ao Medo (Amígdala → Hipotálamo / PAG / LC)", "Projeção Noradrenérgica"],
            "structureIds": ["amygdala", "hypothalamus", "pag", "lc"],
            "pathwayNames": ["Via da Resposta ao Medo (Amígdala → Hipotálamo / PAG / LC)", "Projeção Noradrenérgica"],
            "cameraPreset": "deep",
        },
        {
            "step": 4,
            "badge": "TAG · Item 4",
            "title": "Item 4 · Eixo HHA e Sistema Nervoso Autônomo Simpático",
            "keyTakeaway": "HHA eleva cortisol (CRF → ACTH → cortisol com perda do freio hipocampal) enquanto o SNA simpático dispara taquicardia, sudorese e tensão.",
            "narration": "A amígdala e o BNST estimulam o hipotálamo (CRF + AVP) → hipófise anterior (ACTH) → córtex adrenal (cortisol), enquanto o hipocampo perde parte do freio por feedback negativo. Simultaneamente, o SNA simpático produz taquicardia, sudorese, midríase e tensão muscular.",
            "highlightStructures": ["amygdala", "exa", "hippocampus", "hypothalamus", "pituitary", "insula"],
            "highlightPathways": ["Eixo HPA (CRF + AVP → Cortisol ↑)"],
            "structureIds": ["amygdala", "exa", "hippocampus", "hypothalamus", "pituitary", "insula"],
            "pathwayNames": ["Eixo HPA (CRF + AVP → Cortisol ↑)"],
            "cameraPreset": "deep",
        },
        {
            "step": 5,
            "badge": "TAG · Item 5",
            "title": "Item 5 · Neurotransmissores (GABA, Glutamato, 5-HT, NA) e Fármacos",
            "keyTakeaway": "Déficit de GABA/5-HT e excesso de glutamato/NA sustentam a ansiedade; ISRS/IRSN reequilibram em 4–6 semanas e BZD atuam como ponte.",
            "narration": "GABA reduzido e glutamato aumentado facilitam hiperexcitabilidade amigdaliana; queda de serotonina (rafe) reduz o freio frontolímbico e excesso de noradrenalina (LC) gera hipervigilância. ISRS/IRSN restauram o tônus 5-HT/NA em 4–6 semanas; benzodiazepínicos potencializam GABA-A apenas como ponte aguda.",
            "highlightStructures": ["raphe", "lc", "amygdala", "vmpfc", "dlpfc"],
            "highlightPathways": ["Freio Frontolímbico (↓)", "Projeção Serotoninérgica", "Projeção Noradrenérgica"],
            "structureIds": ["raphe", "lc", "amygdala", "vmpfc", "dlpfc"],
            "pathwayNames": ["Freio Frontolímbico (↓)", "Projeção Serotoninérgica", "Projeção Noradrenérgica"],
            "cameraPreset": "anterolateral",
        },
        {
            "step": 6,
            "badge": "TAG · Item 6",
            "title": "Item 6 · Correlação Neurorradiológica na TAG",
            "keyTakeaway": "Coronal Y = -6 mm mostra amígdala/hipocampo/ínsula; Axial Z = -2 mm localiza BNST/hipotálamo; Sagital X = -2 mm exibe hipófise e PAG.",
            "narration": "Nos cortes de RM T1 (Coronal Y = -6 mm, Axial Z = -2 mm e Sagital X = -2 mm), identifique a amígdala no polo temporal medial, o hipocampo, a ínsula no sulco lateral, o hipotálamo/hipófise e a PAG ao redor do aqueduto mesencefálico.",
            "highlightStructures": ["amygdala", "hippocampus", "insula", "hypothalamus", "pituitary", "pag"],
            "highlightPathways": [],
            "structureIds": ["amygdala", "hippocampus", "insula", "hypothalamus", "pituitary", "pag"],
            "pathwayNames": [],
            "cameraPreset": "anterolateral",
        },
    ]

    cards = {
        "amygdala": {
            "anatomicalName": "Amígdala",
            "promptHint": "Complexo nuclear em amêndoa no polo temporal medial que inicia a resposta rápida ao medo e recruta tronco e hipotálamo.",
            "physiologicalRole": "Detecta ameaças, consolida medo condicionado e ativa respostas defensivas e autonômicas.",
            "disorderAlteration": "Hiper-reativa por déficit de freio frontolímbico no TAG, fobias e crises de pânico.",
            "biomarkerOrImaging": "Hiperativação em fMRI de faces ameaçadoras e identificação no corte coronal T1 (Y = -6 mm).",
            "forbiddenTerms": ["amigdala", "amígdala"],
            "clickPrompt": "Clique na Amígdala",
        },
        "exa": {
            "anatomicalName": "Núcleo Próprio da Estria Terminal (BNST / Amígdala Estendida)",
            "promptHint": "Estrutura subcortical estendida entre amígdala e estriado ventral responsável por sustentar ansiedade antecipatória difusa.",
            "physiologicalRole": "Integra CRF e noradrenalina para manter vigilância prolongada diante de ameaças incertas.",
            "disorderAlteration": "Diferencia a ansiedade sustentada do TAG do medo fásico agudo.",
            "biomarkerOrImaging": "Visualizada próxima à comissura anterior no corte axial T1 (Z = -2 mm).",
            "forbiddenTerms": ["estria terminal", "bnst", "amigdala estendida", "amígdala estendida"],
            "clickPrompt": "Clique no Núcleo Próprio da Estria Terminal (BNST)",
        },
        "hippocampus": {
            "anatomicalName": "Hipocampo",
            "promptHint": "Estrutura arquicortical temporal medial que contextualiza o medo e aplica feedback negativo ao cortisol.",
            "physiologicalRole": "Distingue contextos seguros de perigosos e inibe o eixo HHA via receptores de glicocorticoides.",
            "disorderAlteration": "Estresse crônico compromete seu controle contextual (generalização da esquiva e hipercortisolismo).",
            "biomarkerOrImaging": "Localizado no lobo temporal medial no corte coronal T1 (Y = -6 mm).",
            "forbiddenTerms": ["hipocampo", "hipocampal"],
            "clickPrompt": "Clique no Hipocampo",
        },
        "hypothalamus": {
            "anatomicalName": "Hipotálamo",
            "promptHint": "Centro diencefálico ventral que integra a saída simpática e dispara o eixo endócrino CRF → ACTH → cortisol.",
            "physiologicalRole": "Comanda homeostase, resposta autonômica simpática e secreção de CRF/AVP.",
            "disorderAlteration": "Recebe hiperestímulo da amígdala e BNST nas crises ansiosas e no estresse crônico.",
            "biomarkerOrImaging": "Identificável abaixo do tálamo e acima da hipófise no corte sagital X = -2 mm.",
            "forbiddenTerms": ["hipotalamo", "hipotálamo"],
            "clickPrompt": "Clique no Hipotálamo",
        },
        "insula": {
            "anatomicalName": "Ínsula",
            "promptHint": "Lobo cortical oculto no sulco lateral que transforma batimentos e desconforto visceral em percepção consciente de alarme.",
            "physiologicalRole": "Mapeia interocepção visceral e sinais somáticos do sistema nervoso autônomo.",
            "disorderAlteration": "Amplifica taquicardia, dispneia e aperto torácico no TAG e no transtorno do pânico.",
            "biomarkerOrImaging": "Claramente visível na profundidade do sulco lateral no corte coronal Y = -6 mm.",
            "forbiddenTerms": ["insula", "ínsula"],
            "clickPrompt": "Clique na Ínsula",
        },
        "lc": {
            "anatomicalName": "Locus Coeruleus (LC)",
            "promptHint": "Pequeno núcleo pontino dorsal bilateral, principal origem da descarga noradrenérgica central de alerta.",
            "physiologicalRole": "Modula vigília, atenção ao perigo e ativação simpática via noradrenalina.",
            "disorderAlteration": "Hiperdisparo noradrenérgico sustenta hipervigilância, tremores e crises autonômicas.",
            "biomarkerOrImaging": "Região pontina dorsal adjacente ao assoalho do 4º ventrículo.",
            "forbiddenTerms": ["locus", "coeruleus", "ceruleo"],
            "clickPrompt": "Clique no Locus Coeruleus (LC)",
        },
        "pag": {
            "anatomicalName": "Substância Cinzenta Periaquedutal (PAG)",
            "promptHint": "Anel cinzento mesencefálico ao redor do aqueduto cerebral que executa respostas motoras e autonômicas de pânico e congelamento.",
            "physiologicalRole": "Coordena respostas defensivas imediatas (luta, fuga, congelamento) e modulação descendente da dor.",
            "disorderAlteration": "Ativada diretamente pela amígdala na resposta ao medo e nas crises súbitas de pânico com sensação de sufocamento.",
            "biomarkerOrImaging": "Circunda o aqueduto mesencefálico no corte sagital mediano X = -2 mm.",
            "forbiddenTerms": ["periaquedutal", "pag"],
            "clickPrompt": "Clique na Substância Cinzenta Periaquedutal (PAG)",
        },
        "acc": {
            "anatomicalName": "Córtex Cingulado Anterior (ACC)",
            "promptHint": "Região cortical medial em arco sobre o corpo caloso que monitora conflito emocional e regula a reatividade límbica.",
            "physiologicalRole": "Integra avaliação afetiva, detecção de ameaça e modulação descendente.",
            "disorderAlteration": "Conectividade alterada com amígdala e ínsula mantém estado de hipervigilância.",
            "biomarkerOrImaging": "Destaca-se na face medial do corte sagital X = -2 mm.",
            "forbiddenTerms": ["cingulado", "acc", "cca"],
            "clickPrompt": "Clique no Córtex Cingulado Anterior (ACC)",
        },
        "vmpfc": {
            "anatomicalName": "Córtex Pré-Frontal Ventromedial (vmPFC)",
            "promptHint": "Córtex medial ventral encarregado de aplicar o freio GABAérgico sobre a amígdala e extinguir o medo.",
            "physiologicalRole": "Inibe a amígdala quando o perigo cessa e medeia extinção do medo condicionado.",
            "disorderAlteration": "Hipofunção impede desligar o alarme ansioso mesmo em ambiente seguro.",
            "biomarkerOrImaging": "Hipoatividade na extinção do medo em estudos de fMRI.",
            "forbiddenTerms": ["ventromedial", "vmpfc", "cpfvm"],
            "clickPrompt": "Clique no Córtex Pré-Frontal Ventromedial (vmPFC)",
        },
        "dlpfc": {
            "anatomicalName": "Córtex Pré-Frontal Dorsolateral (DLPFC)",
            "promptHint": "Córtex executivo da convexidade frontal lateral envolvido na alça verbal da preocupação e reavaliação cognitiva.",
            "physiologicalRole": "Sustenta atenção executiva e controle cognitivo consciente das emoções.",
            "disorderAlteration": "Engajado de forma ineficiente na tentativa de controlar preocupações antecipatórias repetitivas.",
            "biomarkerOrImaging": "Ativação alterada durante tarefas de preocupação induzida.",
            "forbiddenTerms": ["dorsolateral", "dlpfc", "cpfdl"],
            "clickPrompt": "Clique no Córtex Pré-Frontal Dorsolateral (DLPFC)",
        },
        "thalamus": {
            "anatomicalName": "Tálamo",
            "promptHint": "Relé diencefálico pareado que retransmite sinais sensoriais de ameaça à amígdala e sustenta a alça pré-frontal.",
            "physiologicalRole": "Filtra e retransmite estímulos sensório-motores e associativos ao córtex e sistema límbico.",
            "disorderAlteration": "Mantém a alça da preocupação aberta e via tálamo-amigdaliana rápida para perigo.",
            "biomarkerOrImaging": "Massa cinzenta central visível em planos axial, coronal e sagital.",
            "forbiddenTerms": ["talamo", "tálamo"],
            "clickPrompt": "Clique no Tálamo",
        },
        "pituitary": {
            "anatomicalName": "Hipófise",
            "promptHint": "Glândula na sela túrcica que secreta ACTH em resposta ao CRF hipotalâmico no eixo do estresse.",
            "physiologicalRole": "Converte o estímulo neuroendócrino hipotalâmico em liberação sistêmica de ACTH.",
            "disorderAlteration": "Amplifica a resposta de cortisol na ativação prolongada do eixo HHA.",
            "biomarkerOrImaging": "Identificada na sela túrcica no corte sagital mediano X = -2 mm.",
            "forbiddenTerms": ["hipofise", "hipófise", "pituitaria", "pituitária"],
            "clickPrompt": "Clique na Hipófise",
        },
        "raphe": {
            "anatomicalName": "Núcleos da Rafe",
            "promptHint": "Núcleos medianos do tronco encefálico responsáveis pela modulação serotoninérgica calmante sobre amígdala e PAG.",
            "physiologicalRole": "Liberam serotonina (5-HT) para atenuar reatividade defensiva e sustentar plasticidade frontal.",
            "disorderAlteration": "Tônus serotoninérgico reduzido facilita hiper-reatividade ansiosa; alvo dos ISRS/IRSN.",
            "biomarkerOrImaging": "Núcleos medianos do tronco integrados aos circuitos de 5-HT.",
            "forbiddenTerms": ["rafe", "raphe"],
            "clickPrompt": "Clique nos Núcleos da Rafe",
        },
    }

    return {
        "id": "r1_tag",
        "label": "TAG — Roteiro",
        "shortTitle": "Transtorno de Ansiedade Generalizada",
        "description": "Itens 1 a 6 do Roteiro 1: estruturas da ansiedade (incl. PAG e BNST), TAG vs. fobias vs. pânico, via do medo, eixo HHA/SNA, psicofármacos e RM.",
        "pharmacologySubmoduleId": "tag",
        "structures": structures,
        "structureNameOverrides": structure_name_overrides,
        "studyPriorityIds": ["amygdala", "exa", "hippocampus", "hypothalamus", "insula", "lc", "pag", "acc", "vmpfc"],
        "pathways": pathways,
        "anxietySyndromesComparison": anxiety_comparison,
        "hpaAutonomicBlock": hpa_autonomic_block,
        "mriPresets": mri_presets,
        "guidedSteps": guided_steps,
        "activeStudyCards": cards,
    }


def validate_output(data: dict[str, Any]) -> None:
    centroids = json.loads(CENTROIDS_PATH.read_text(encoding="utf-8"))
    morpho_centroids = json.loads(MORPHO_CENTROIDS_PATH.read_text(encoding="utf-8"))
    pharma = json.loads(PHARMA_PATH.read_text(encoding="utf-8"))

    vascular_ids = (
        {v["id"] for v in data["roteiros"][0]["submodules"][0]["arterialVessels"]}
        | {v["id"] for v in data["roteiros"][0]["submodules"][0]["venousStructures"]}
    )
    known_ids = set(centroids.keys()) | set(morpho_centroids.keys()) | vascular_ids

    for rot in data["roteiros"]:
        for sub in rot["submodules"]:
            sid_sub = sub["id"]
            for sid in sub["structures"]:
                if sid not in known_ids:
                    raise ValueError(f"Orphan structure id {sid!r} in {sid_sub}")
            for pw in sub.get("pathways", []):
                for nid in pw["nodes"]:
                    if nid not in known_ids:
                        raise ValueError(f"Orphan pathway node {nid!r} in {sid_sub}")
            if sub.get("pharmacologySubmoduleId"):
                psub = sub["pharmacologySubmoduleId"]
                if psub not in pharma["submodules"]:
                    raise ValueError(f"Unknown pharmacologySubmoduleId {psub!r}")

            for step in sub.get("guidedSteps", []):
                _assert_clean_text(step["badge"], f"{sid_sub}.guidedStep.badge")
                _assert_clean_text(step["title"], f"{sid_sub}.guidedStep.title")
                _assert_clean_text(step["keyTakeaway"], f"{sid_sub}.guidedStep.keyTakeaway")
                _assert_clean_text(step["narration"], f"{sid_sub}.guidedStep.narration")
                for sid in step.get("highlightStructures", []):
                    if sid not in known_ids:
                        raise ValueError(f"Orphan guidedStep structure {sid!r} in {sid_sub}")

            for card_id, card in sub.get("activeStudyCards", {}).items():
                if card_id not in known_ids:
                    raise ValueError(f"Orphan activeStudyCard {card_id!r} in {sid_sub}")
                for field in ("anatomicalName", "promptHint", "physiologicalRole", "disorderAlteration", "biomarkerOrImaging", "clickPrompt"):
                    _assert_clean_text(card[field], f"{sid_sub}.card[{card_id}].{field}")
                hint_norm = _strip_accents(card["promptHint"])
                for term in card.get("forbiddenTerms", []):
                    if _strip_accents(term) in hint_norm:
                        raise ValueError(f"Spoiler leak in {sid_sub}.card[{card_id}]: {term!r} found in {card['promptHint']!r}")


def build_morpho_roteiros() -> None:
    if not MORPHO_CENTROIDS_PATH.exists():
        raise FileNotFoundError(f"Run scripts/build_morpho_glb.py first: missing {MORPHO_CENTROIDS_PATH}")

    data = {
        "version": "1.0",
        "roteiros": [
            {
                "id": "roteiro_1",
                "title": "Roteiro 1 — Vascularização, TOC e TAG",
                "relatedProblemId": "p1_ansiedade_toc",
                "submodules": [
                    _build_r1_especifico(),
                    _build_r1_toc(),
                    _build_r1_tag(),
                ],
            }
        ],
    }

    validate_output(data)
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")

    total_cards = sum(len(s["activeStudyCards"]) for s in data["roteiros"][0]["submodules"])
    total_steps = sum(len(s["guidedSteps"]) for s in data["roteiros"][0]["submodules"])
    print(f"Generated {OUT_PATH}")
    print(f"Validated 0 orphan IDs, 0 markup leaks, 0 spoiler leaks.")
    print(f"Summary: 3 submodules, {total_steps} guidedSteps, {total_cards} activeStudyCards.")


if __name__ == "__main__":
    build_morpho_roteiros()
