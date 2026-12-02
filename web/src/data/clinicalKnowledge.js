export const PATHWAY_TYPE_LABELS = {
  dopamine: 'Via Dopaminérgica',
  serotonin: 'Via Serotoninérgica',
  noradrenaline: 'Via Noradrenérgica',
  glutamate_excitatory: 'Via Glutamatérgica (Excitatória)',
  gaba_inhibitory: 'Via GABAérgica / Controle Inibitório',
  hpa_endocrine: 'Eixo Neuroendócrino (HHA / Prolactina)',
};

export const ACTIVITY_META = {
  hyper: { badge: '↑ Hiperativa', short: '↑ Hiper', cssClass: 'act-hyper' },
  hypo: { badge: '↓ Hipoativa', short: '↓ Hipo', cssClass: 'act-hypo' },
  normal: { badge: '• Basal', short: '• Basal', cssClass: 'act-normal' },
};

export const STRUCTURE_KNOWLEDGE = {
  dlpfc: {
    system: 'Córtex Pré-Frontal Executivo',
    summary:
      'Regula funções executivas, memória de trabalho, flexibilidade cognitiva e controle atencional top-down sobre circuitos límbicos e estriatais.',
    clinical:
      'Hipoatividade no DLPFC associa-se a ruminação, prejuízo cognitivo na depressão maior, sintomas negativos/cognitivos da esquizofrenia e perda de controle inibitório na adicção.',
  },
  vmpfc: {
    system: 'Córtex Pré-Frontal Ventromedial (vmPFC)',
    summary:
      'Território pré-frontal medial e ventral associado à integração visceroemocional, avaliação de valor subjetivo, extinção do medo, tomada de decisão afetiva e regulação comportamental via freio top-down sobre a amígdala.',
    clinical:
      'Hipofunção do vmPFC compromete o freio frontolímbico no TAG, participa da ruminação/rede de modo padrão (DMN) no TDM e TAB, prejudica a extinção de gatilhos no TUS e explica perda de empatia afetiva e reatividade impulsiva em transtornos disruptivos e da personalidade.',
    methodologicalNote:
      'Na literatura neurofuncional, o termo vmPFC frequentemente engloba áreas orbitofrontais mediais/giro reto, porções pré-frontais ventromediais adjacentes e trechos rostrais/subgenuais do córtex cingulado anterior (ACC). Neste atlas, adotou-se uma parcelização anatômico-funcional: o vmPFC é definido operacionalmente pela região Medial Orbitofrontal do CerebrA (integração emocional, decisão e regulação límbica), enquanto o OFC lateral (Lateral Orbitofrontal) é mantido separado (avaliação de resultados, atualização de expectativas e consequências das escolhas). O ACC permanece como estrutura integralmente independente e inalterada, evitando dupla contagem ou divisões arbitrárias de voxels sem fronteira citoarquitetônica confiável na grade de 1 mm e permitindo estudar suas relações funcionais com o vmPFC de forma clara.',
  },
  ofc: {
    system: 'Córtex Orbitofrontal Lateral (OFC)',
    summary:
      'Região da superfície orbital lateral/anterior voltada à avaliação de resultados (reward vs. non-reward/punição), atualização dinâmica de expectativas (aprendizagem reversa) e processamento das consequências das escolhas.',
    clinical:
      'Hipermetabolismo do OFC dispara a alça direta CSTC no TOC (detecção aberrante de erro e rigidez cognitiva); déficit GABA-A orbitofrontal lateral participa da catatonia; e sua hipofunção ou alteração de conectividade sustenta impulsividade e insensibilidade a mudanças de contingência no TUS, TAB, TC e TP Antissocial.',
  },
  acc: {
    system: 'Córtex Cingulado Anterior',
    summary:
      'Monitora conflito cognitivo, detecção de erros, saliência afetiva e dor emocional, conectando áreas pré-frontais ao sistema límbico.',
    clinical:
      'Hiperatividade do CCA rostral/dorsal participa do monitoramento obsessivo no TOC, hipervigilância ansiosa no TAG e desregulação afetiva no TDM, TAB e Borderline.',
  },
  motor_sma: {
    system: 'Córtex Motor e Área Motora Suplementar',
    summary:
      'Planeja, inicia e sequencia atos motores voluntários em alça direta com putâmen, globo pálido e tálamo.',
    clinical:
      'Na catatonia, o bloqueio funcional da alça motora suplementar por déficit GABA-A produz estupor, mutismo, flexibilidade cérea ou agitação motora esteriotipada.',
  },
  insula: {
    system: 'Córtex Insular',
    summary:
      'Processa interocepção visceral, consciência corporal, nojo, empatia e leitura autonômica de ameaça ou fissura.',
    clinical:
      'Hiper-reatividade insular amplifica sintomas somáticos no TAG e craving no TUS; hipo-reatividade anterior relaciona-se a traços frios-insensíveis no Transtorno de Conduta.',
  },
  hippocampus: {
    system: 'Sistema Límbico / Memória Contextual',
    summary:
      'Consolida memória episódica e contextualização espaço-temporal de segurança/ameaça, além de exercer retroalimentação negativa sobre o eixo HHA.',
    clinical:
      'Hipercortisolemia crônica reduz neurogênese e BDNF hipocampais no TDM e TEPT/Borderline; interneurônios parvalbumina hipocampais contribuem para hiperdopaminergia subcortical na esquizofrenia.',
  },
  amygdala: {
    system: 'Sistema Límbico / Detecção de Ameaça',
    summary:
      'Núcleo central para detecção rápida de ameaça, condicionamento de medo, saliência emocional e resposta autonômica/endócrina ao estresse.',
    clinical:
      'Hiper-reatividade amigdaliana por falha de controle pré-frontal caracteriza TAG, TDM, Borderline e agressividade impulsiva (TEI/TOD); hipo-reatividade caracteriza traços frios-insensíveis.',
  },
  thalamus: {
    system: 'Relé Tálamo-Cortical',
    summary:
      'Filtra e retransmite fluxos motores, límbicos e associativos dos núcleos da base de volta ao córtex frontal.',
    clinical:
      'Desinibição talâmica na alça CSTC sustenta pensamentos intrusivos e compulsões no TOC; alterações de filtro tálamo-cortical participam da esquizofrenia e catatonia.',
  },
  caudate: {
    system: 'Estriado Dorsal Associativo',
    summary:
      'Recebe aferências pré-frontais e participa de planejamento cognitivo, troca de regras e consolidação de hábitos.',
    clinical:
      'Nó central da alça da preocupação (TAG) e da hiperatividade da via direta no TOC; bloqueio D2 estriatal dorsal por antipsicóticos típicos causa sintomas extrapiramidais.',
  },
  putamen: {
    system: 'Estriado Dorsal Motor',
    summary:
      'Integra projeções motoras e pré-motoras para execução automática de hábitos e controle postural/motor.',
    clinical:
      'Envolvido na migração do uso voluntário para hábito compulsivo no TUS, na alça motora da catatonia e no parkinsonismo medicamentoso por antagonismo D2 nigroestriatal.',
  },
  accumbens: {
    system: 'Estriado Ventral (Recompensa)',
    summary:
      'Principal alvo da via dopaminérgica mesolímbica (VTA → NAc), codificando saliência motivacional, prazer antecipatório e erro de predição de recompensa.',
    clinical:
      'Hipofunção gera anedonia no TDM; hiperestimulação aguda medeia intoxicação no TUS; hiperatividade dopaminérgica D2 contribui para sintomas positivos na esquizofrenia.',
  },
  gpe: {
    system: 'Globo Pálido Externo (Via Indireta)',
    summary:
      'Estação inibitória GABAérgica da via indireta estriato-pálido-subtalâmica, modulando o freio sobre programas motores e cognitivos.',
    clinical:
      'Hipoatividade funcional da via indireta (estriado → GPe → STN → GPi) reduz o freio inibitório no TOC e altera o tônus motor na catatonia.',
  },
  gpi: {
    system: 'Globo Pálido Interno (Saída dos Núcleos da Base)',
    summary:
      'Principal núcleo de saída inibitória tônica para o tálamo; sua inibição pela via direta libera o tálamo para ativar o córtex.',
    clinical:
      'No TOC, a via direta hiperativa inibe excessivamente o GPi, desinibindo o tálamo; na catatonia, o desbalanço GABAérgico trava a saída pálido-talâmica.',
  },
  vep: {
    system: 'Pálido Ventral (Saída Límbica)',
    summary:
      'Retransmite sinais hedônicos e motivacionais do núcleo accumbens para o tálamo mediodorsal e tronco, convertendo recompensa em ação.',
    clinical:
      'Acopla o déficit mesolímbico na anedonia depressiva e sustenta a busca motivada por drogas no ciclo da adicção.',
  },
  stn: {
    system: 'Núcleo Subtalâmico',
    summary:
      'Único núcleo glutamatérgico intrínseco dos núcleos da base; fornece sinal excitatório rápido de parada (“freio global”) sobre GPi/SNr.',
    clinical:
      'Componente crítico da via indireta hipoativa no TOC e da modulação motora na catatonia; alvo clássico de neuromodulação em TOC refratário grave.',
  },
  snc: {
    system: 'Substância Negra pars compacta (A9)',
    summary:
      'Origem da via dopaminérgica nigroestriatal para caudado e putâmen, modulando iniciação motora e plasticidade de hábitos.',
    clinical:
      'O bloqueio >75–80% dos receptores D2 nos alvos da SNc por antipsicóticos de 1ª geração desencadeia distonia, acatisia, parkinsonismo e discinesia tardia.',
  },
  snr: {
    system: 'Substância Negra pars reticulata',
    summary:
      'Núcleo de saída GABAérgica paralelo ao GPi, controlando tálamo e colículo superior em alças oculomotoras e associativas.',
    clinical:
      'Integra o circuito de saída da alça CSTC no TOC, influenciando a liberação de comportamentos repetitivos.',
  },
  vta: {
    system: 'Área Tegmentar Ventral (A10)',
    summary:
      'Origem das vias dopaminérgicas mesolímbica (para NAc) e mesocortical (para DLPFC/COF), regulando motivação, recompensa e cognição executiva.',
    clinical:
      'Na esquizofrenia, coexistem hiperatividade mesolímbica (delírios/alucinações) e hipoatividade mesocortical (sintomas negativos), moduladas por hipofunção NMDA cortical.',
  },
  exa: {
    system: 'Amígdala Estendida (BNST / SLEA)',
    summary:
      'Integra núcleos da estria terminal e substância inominada, mediando ansiedade sustentada, disforia e resposta ao estresse de abstinência.',
    clinical:
      'Recrutada por CRH e noradrenalina do Locus Coeruleus na fase de abstinência/afeto negativo do TUS, além de hipervigilância no TEI/TOD e Borderline.',
  },
  hypothalamus: {
    system: 'Controle Autonômico e Neuroendócrino',
    summary:
      'Núcleo paraventricular secreta CRH para o eixo HHA; núcleo arqueado libera dopamina tuberoinfundibular que inibe a secreção de prolactina.',
    clinical:
      'Hiperativação do eixo HHA eleva cortisol no TDM e Borderline; bloqueio D2 na via tuberoinfundibular por antipsicóticos causa hiperprolactinemia e galactorreia.',
  },
  pituitary: {
    system: 'Hipófise (Glândula Pituitária)',
    summary:
      'Adeno-hipófise responde ao CRH secretando ACTH (estresse/cortisol) e aos lactótrofos sob freio dopaminérgico TIDA.',
    clinical:
      'Alvo final da hiperatividade do eixo HHA na depressão melancólica/trauma e sítio da elevação de prolactina induzida por antipsicóticos bloqueadores D2.',
  },
  raphe: {
    system: 'Núcleos da Rafe (Serotonina 5-HT)',
    summary:
      'Principal fonte de projeções serotoninérgicas para córtex pré-frontal, amígdala, hipocampo e estriado, modulando humor, ansiedade e controle de impulsos.',
    clinical:
      'Alvo central de ISRS/IRSN e agonistas parciais 5-HT1A no TDM, TAG, TOC (doses mais altas) e controle da agressividade impulsiva.',
  },
  lc: {
    system: 'Locus Coeruleus (Noradrenalina NA)',
    summary:
      'Principal núcleo noradrenérgico do tronco encefálico, governando alerta, resposta simpática de luta/fuga e saliência ao estresse.',
    clinical:
      'Hiperatividade dispara sintomas autonômicos na ansiedade e abstinência de opioides/álcool (tratável com clonidina/guanfacina/IRSN); hipofunção contribui para fadiga e apatia no TDM.',
  },
  pag: {
    system: 'Substância Cinzenta Periaquedutal',
    summary:
      'Efetor mesencefálico de respostas defensivas primitivas, congelamento, dor e agressividade reativa comandado pela amígdala.',
    clinical:
      'Ativação excessiva do circuito amígdala → PAG explica explosões reativas e resposta de ameaça desproporcional no TEI e TOD.',
  },
  lateral_ventricles: {
    system: 'Sistema Ventricular / Circulação Liquórica (Telencéfalo)',
    summary:
      'Amplos reservatórios bilaterais em formato de C (cornos frontal, occipital e temporal, corpo e átrio) nos hemisférios cerebrais, abrigando os plexos coroides produtores de líquido cefalorraquidiano (LCR) que drena pelos forames interventriculares de Monro.',
    clinical:
      'O alargamento dos ventrículos laterais é um dos achados estruturais mais replicados pelo consórcio ENIGMA na esquizofrenia e em transtornos graves do humor (sinal indireto de redução parenquimatosa frontotemporal/periventricular), além de marcador cardinal nas hidrocefalias.',
  },
  third_ventricle: {
    system: 'Sistema Ventricular / Diencéfalo Mediano',
    summary:
      'Fenda liquórica mediana estreita situada entre os tálamos direito e esquerdo e acima do hipotálamo, recebendo o LCR dos forames de Monro e conduzindo-o caudalmente ao aqueduto cerebral.',
    clinical:
      'Margeia órgãos circunventriculares e núcleos hipotalâmicos; sua dilatação acompanha ventriculomegalia comunicante/obstrutiva (ex.: estenose de aqueduto) e também é descrita em subgrupos com psicoses crônicas e comprometimento neurocognitivo.',
  },
  fourth_ventricle: {
    system: 'Sistema Ventricular / Fossa Posterior e Aqueduto',
    summary:
      'Engloba o estreito aqueduto cerebral no mesencéfalo (circundado pela PAG) e a cavidade romboide entre ponte/bulbo anteriormente e cerebelo posteriormente, drenando para as cisternas subaracnóideas pelas aberturas de Luschka e Magendie.',
    clinical:
      'Relação topográfica direta com núcleos monoaminérgicos do assoalho romboide (como o locus coeruleus) e tratos autonômicos; obstruções no trajeto aquedutal ou aberturas de saída causam hidrocefalia triventricular ou tetraventricular.',
  },
  cortex_glass: {
    system: 'Referência Anatômica Cortical',
    summary: 'Envelope pial externo em vidro translúcido (CerebrA MNI152 2009c) para localização espacial.',
    clinical: 'Use o slider de opacidade e os planos de corte para expor núcleos subcorticais profundos.',
  },
  brainstem_ref: {
    system: 'Referência Anatômica do Tronco',
    summary: 'Contorno translúcido de mesencéfalo, ponte e bulbo situando VTA, SNc/SNr, Rafe, LC e PAG.',
    clinical: 'Permite visualizar os núcleos monoaminérgicos profundos em sua topografia real.',
  },
};

export const SUBMODULE_KNOWLEDGE = {
  tag: {
    pathophysiology:
      'No Transtorno de Ansiedade Generalizada (TAG), há falha do freio inibitório ventromedial (COF/CPFvm) sobre a amígdala e hiperativação da alça da preocupação (DLPFC → Caudado → Tálamo → DLPFC), somada à sensibilização noradrenérgica (LC) e modulação serotoninérgica alterada (Rafe).',
    clinical:
      'Primeira linha farmacológica: ISRS e IRSN (modulam Rafe/5-HT e LC/NA restaurando o tônus pré-frontal), além de pregabalina (canais de cálcio pré-sinápticos α2δ reduzindo glutamato límbico) e buspirona (5-HT1A).',
  },
  toc: {
    pathophysiology:
      'O TOC decorre de desequilíbrio nas alças córtico-estriato-tálamo-corticais (CSTC): hiperatividade da via direta excitatória (COF/CCA → Caudado → inibição do GPi → desinibição do Tálamo → COF) sem contraposição suficiente da via indireta inibitória (Caudado → GPe → STN → GPi).',
    clinical:
      'Tratamento farmacológico exige ISRS em doses plenas/altas (ou clomipramina) por 8–12 semanas para dessensibilizar alças orbitofronto-estriatais; antipsicóticos atípicos em baixa dose podem potencializar casos refratários.',
  },
  tdm: {
    pathophysiology:
      'O Transtorno Depressivo Maior envolve hipofunção monoaminérgica (serotonina da Rafe e noradrenalina do LC), redução da via mesolímbica de recompensa (VTA → NAc → Pálido Ventral, explicando anedonia), hiperatividade amigdaliana e hiperativação do eixo HHA (Hipotálamo → Hipófise → Cortisol, reduzindo BDNF no hipocampo).',
    clinical:
      'ISRS, IRSN, bupropiona (dopamina/noradrenalina para anedonia/fadiga), mirtazapina e vortioxetina restauram a neuroplasticidade sináptica; cetamina/escetamina atuam rapidamente na via glutamatérgica (NMDA/AMPA/BDNF).',
  },
  tab: {
    pathophysiology:
      'No Transtorno Afetivo Bipolar (TAB), coexiste desconexão frontolímbica (CPFvm/CCA ↔ Amígdala) com oscilações fásicas na sinalização dopaminérgica e energética (VTA → NAc → Caudado) e ritmos circadianos/hipotalâmicos.',
    clinical:
      'Estabilizadores do humor (lítio, valproato, lamotrigina) e antipsicóticos atípicos (quetiapina, lurasidona, aripiprazol, olanzapina) modulam vias intracelulares (GSK-3β/inositol) e tônus D2/5-HT2A; evitar monoterapia antidepressiva na mania/misto.',
  },
  recompensa_craving: {
    pathophysiology:
      'O ciclo da adicção (TUS) evolui em 3 estágios: (1) Intoxicação por picos rápidos de dopamina mesolímbica (VTA → NAc → VeP); (2) Abstinência/Estresse com recrutamento de noradrenalina (LC) e CRH na amígdala estendida (EXA/Amígdala); (3) Preocupação/Craving com migração para hábitos no estriado dorsal (Caudado/Putâmen) e hipofrontalidade (COF/DLPFC/Ínsula).',
    clinical:
      'Abordagens incluem naltrexona (reduz reforço opioide/álcool no NAc), acamprosato (estabiliza glutamato na abstinência), bupropiona/vareniclina (tabagismo) e metadona/buprenorfina em TUS por opioides.',
  },
  esquizofrenia: {
    pathophysiology:
      'Modelo integrativo das 4 vias dopaminérgicas + hipofunção de receptores NMDA em interneurônios corticais/hipocampais: (1) Mesolímbica hiperativa → sintomas positivos; (2) Mesocortical hipoativa → sintomas negativos/cognitivos; (3) Nigroestriatal preservada até bloqueio D2 → SEP; (4) Tuberoinfundibular sob bloqueio D2 → hiperprolactinemia.',
    clinical:
      'Antipsicóticos bloqueiam receptores D2 na via mesolímbica; atípicos (antagonismo 5-HT2A/D2 ou agonismo parcial D2 como aripiprazol) reduzem SEP nigroestriatais e hiperprolactinemia tuberoinfundibular; clozapina é padrão-ouro na esquizofrenia resistente.',
  },
  catatonia: {
    pathophysiology:
      'Na Catatonia, há redução severa da inibição GABA-A e disfunção do circuito motor frontal-subcortical (SMA/COF/CCA → Putâmen/Caudado → GPi/GPe/STN → Tálamo → SMA), gerando travamento da iniciação motora e alterações autonômicas.',
    clinical:
      'Resposta dramática e diagnóstica aos benzodiazepínicos (lorazepam — moduladores alostéricos positivos GABA-A) e à Eletroconvulsoterapia (ECT) em casos graves ou catatonia maligna; evitar antipsicóticos típicos durante o quadro agudo pelo risco de Síndrome Neuroléptica Maligna.',
  },
  tei_tod: {
    pathophysiology:
      'No TEI e TOD com agressividade impulsiva/reativa, a falha de controle top-down do COF/CPFvm sobre a amígdala permite disparo exagerado do circuito de ameaça (Amígdala → PAG) com baixa modulação serotoninérgica da Rafe.',
    clinical:
      'Psicoterapia cognitivo-comportamental e treino parental são base; ISRS podem reduzir irritabilidade e reatividade impulsiva no TEI ao potencializar o tônus 5-HT pré-frontal.',
  },
  tc: {
    pathophysiology:
      'No Transtorno de Conduta com traços frios-insensíveis (emoções pró-sociais limitadas), observa-se hipo-reatividade da amígdala e ínsula anterior a estímulos de sofrimento/medo alheio, associada a processamento atípico de punição/recompensa (COF/CPFvm ↔ NAc).',
    clinical:
      'Intervenções psicossociais precoces e estruturadas focadas em reforço positivo são centrais; farmacoterapia restringe-se a comorbidades (ex.: TDAH ou agressividade severa refratária).',
  },
  borderline: {
    pathophysiology:
      'No Transtorno da Personalidade Borderline (TPB), o eixo mais replicado combina hiperativação da amígdala (diante de rejeição social) com falha regulatória top-down de DLPFC, ACC e vmPFC/OFC, somada a redução hipocampal, alteração da DMN (mPFC–PCC) e hiperativação do eixo HHA/NR3C1 (herdabilidade ~70%, GWAS 2026 com 11 loci).',
    clinical:
      'Psicoterapias estruturadas (DBT, MBT, TFP, GPM) são a 1ª linha; não há fármaco aprovado pela FDA e a revisão Cochrane 2022 mostrou evidência muito baixa a baixa em desfechos primários (evitar benzodiazepínicos). Remissão sintomática >90% no MSAD em 10–16 anos, com recuperação funcional de 50–60% (MSAD) e 21% (CLPS).',
  },
  outros_tp: {
    pathophysiology:
      'Mecanismos neurofisiológicos compartilhados entre os demais Transtornos de Personalidade (Clusters A, B e C) envolvem quatro macro-sistemas (frontolímbico, monoaminas 5-HT/NA, recompensa/processamento social e eixo HHA), operando em direções distintas conforme o diagnóstico — não há um mecanismo cerebral único consensual para todos os TPs (herdabilidade entre 24% e 72%).',
    clinical:
      'Diferenciar os 9 TPs por núcleo clínico, diferencial com TPB e evolução dimensional DSM-5 Secção III (AMPD) / CID-11. Sem fármaco aprovado específico; TCC/Terapia do Esquema no Grupo C, MBT em estudo no Narcisista e farmacoterapia restrita a comorbidades confirmadas (ex.: TUS, depressão, ansiedade/Fobia Social).',
  },
};

export function getStructureInspectionData(userData, submodule) {
  const base = STRUCTURE_KNOWLEDGE[userData.id] || {
    system: 'Sistema Neuroanatômico',
    summary: 'Estrutura neuroanatômica mapeada no espaço MNI152 2009c.',
    clinical: 'Selecione um submódulo para visualizar a correlação clínica específica.',
  };

  const subKnowledge = submodule ? SUBMODULE_KNOWLEDGE[submodule.id] : null;
  const participatingPathways = submodule
    ? submodule.pathways.filter((pw) => pw.nodes.includes(userData.id))
    : [];

  return {
    title: userData.name,
    subtitle: base.system,
    atlas: userData.atlas,
    hemisphere:
      userData.hemisphere === 'left'
        ? 'Hemisfério Esquerdo (X < 0)'
        : userData.hemisphere === 'right'
        ? 'Hemisfério Direito (X > 0)'
        : 'Mediana / Bilateral',
    summary: base.summary,
    clinical: base.clinical,
    methodologicalNote: base.methodologicalNote || null,
    submoduleContext: subKnowledge
      ? {
          label: submodule.label,
          pathophysiology: subKnowledge.pathophysiology,
          clinical: subKnowledge.clinical,
        }
      : null,
    participatingPathways,
  };
}

export function getPathwayInspectionData(userData, submodule, centroids) {
  const subKnowledge = submodule ? SUBMODULE_KNOWLEDGE[submodule.id] : null;
  const typeLabel = PATHWAY_TYPE_LABELS[userData.pathwayType] || userData.pathwayType;
  const nodeLabels = (userData.nodes || []).map((id) => ({
    id,
    name: centroids?.[id]?.name || id,
  }));

  return {
    title: userData.name,
    subtitle: typeLabel,
    activity: userData.activity || 'normal',
    activityMeta: ACTIVITY_META[userData.activity || 'normal'] || ACTIVITY_META.normal,
    colorHex: userData.colorHex,
    hemisphere:
      userData.hemisphere === 'left'
        ? 'Projeção Esquerda'
        : userData.hemisphere === 'right'
        ? 'Projeção Direita'
        : 'Projeção Mediana / Bilateral',
    nodes: nodeLabels,
    submoduleContext: subKnowledge
      ? {
          label: submodule.label,
          pathophysiology: subKnowledge.pathophysiology,
          clinical: subKnowledge.clinical,
        }
      : null,
  };
}
