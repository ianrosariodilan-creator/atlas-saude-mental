import * as THREE from 'three';

/**
 * Large target cortical regions rendered as translucent frosted glass (~45% opacity + rim highlight)
 * so deep basal ganglia, thalamus, and internal pathways remain unobstructed.
 */
export const VENTRICULAR_IDS = ['lateral_ventricles', 'third_ventricle', 'fourth_ventricle'];

export const FROSTED_CORTICAL_IDS = new Set([
  'dlpfc',
  'vmpfc',
  'ofc',
  'acc',
  'motor_sma',
  'insula',
  'r2_lobe_frontal',
  'r2_lobe_temporal',
  'r2_cingulate_full',
  'r3_sfg',
  'r3_mfg',
  'r3_stg',
  'r5_pcc_precuneus',
]);

/**
 * Distinct anatomical colors per functional group for solid deep & cortical structures.
 */
export const STRUCTURE_COLORS = {
  // Prefrontal & Cortical (Frosted target shell)
  dlpfc: 0x38bdf8,
  vmpfc: 0x0ea5e9,
  ofc: 0x06d6a0,
  acc: 0x6366f1,
  motor_sma: 0x2dd4bf,
  insula: 0x14b8a6,

  // Ventricular System (CSF luminous crystalline cyan, solid renderOrder 0)
  lateral_ventricles: 0x67e8f9,
  third_ventricle: 0x22d3ee,
  fourth_ventricle: 0x06b6d4,

  // Limbic & Memory (Solid)
  hippocampus: 0xa855f7,
  amygdala: 0xf43f5e,
  exa: 0xfb7185,

  // Basal Ganglia & Thalamus (Solid)
  thalamus: 0x818cf8,
  caudate: 0xf59e0b,
  putamen: 0xd97706,
  accumbens: 0xfbbf24,
  gpe: 0xeab308,
  gpi: 0xca8a04,
  vep: 0xfde047,
  stn: 0xf97316,

  // Midbrain & Brainstem Monoaminergic Nuclei (Solid)
  vta: 0xf59e0b,
  snc: 0xd97706,
  snr: 0xb45309,
  raphe: 0x3b82f6,
  lc: 0x10b981,
  pag: 0xef4444,

  // Neuroendocrine Axis (Solid)
  hypothalamus: 0xec4899,
  pituitary: 0xf472b6,

  // Modo Morfo — Roteiro 1 (Territories & Parasellar)
  terr_aca: 0x0ea5e9,
  terr_acm: 0xf59e0b,
  terr_acp: 0xa855f7,
  terr_mesencefalo: 0xf43f5e,
  terr_ponte: 0xf97316,
  terr_bulbo: 0x10b981,
  terr_cerebelo_sca: 0x06b6d4,
  terr_cerebelo_aica: 0x3b82f6,
  terr_cerebelo_pica: 0xec4899,
  optic_chiasm: 0xfef08a,

  // Modo Morfo — Roteiro 2 (Macroscopia, Límbico & Papez)
  r2_lobe_frontal: 0x3b82f6,
  r2_gyrus_precentral: 0xef4444,
  r2_gyrus_postcentral: 0x10b981,
  r2_lobe_temporal: 0xf59e0b,
  r2_mesencefalo: 0xa855f7,
  r2_ponte: 0xec4899,
  r2_bulbo: 0x14b8a6,
  r2_cerebelo: 0xf97316,
  r2_cingulate_full: 0x06b6d4,
  r2_parahippocampal: 0x84cc16,
  mammillary: 0xfb7185,

  // Modo Morfo — Roteiro 3 (Giros Frontotemporais & Divisões Ventriculares)
  r3_sfg: 0x3b82f6,
  r3_mfg: 0x0ea5e9,
  r3_ifg: 0x6366f1,
  r3_ofc_gyri: 0x10b981,
  r3_stg: 0xf59e0b,
  r3_heschl: 0xef4444,
  r3_mtg: 0xf97316,
  r3_itg_fusiform: 0xa855f7,
  r3_flv: 0x67e8f9,
  r3_lv_body: 0x22d3ee,
  r3_olv_atrium: 0x06b6d4,
  r3_tlv: 0x38bdf8,

  // Modo Morfo — Roteiro 4 (Subdivisões CPF & Temporal Medial)
  r4_ifg_orbitalis: 0x818cf8,
  r4_temporal_pole: 0xf59e0b,
  r4_entorhinal: 0x10b981,
  r4_parahippocampal_gyrus: 0x84cc16,

  // Modo Morfo — Roteiro 5 (Joelho do Corpo Caloso, Rede DMN PCC & HCP1065)
  r5_cc_genu: 0xfef08a,
  r5_pcc_precuneus: 0x38bdf8,
  hcp_cc_genu: 0xef4444,
  hcp_cingulum: 0x22c55e,
  hcp_uf: 0x10b981,
  hcp_atr: 0x60a5fa,
  hcp_fornix: 0xfacc15,
};

/**
 * Fresnel translucent glass shader material for the outer cortical shell (`cortex_glass`).
 * Supports Three.js local clipping planes strictly on the cortex only.
 */
export function createCortexGlassMaterial(initialOpacity = 0.55) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uBaseColor: { value: new THREE.Color(0x1e3a5f) },
      uRimColor: { value: new THREE.Color(0x7dd3fc) },
      uOpacity: { value: initialOpacity },
      uFresnelPower: { value: 2.6 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <clipping_planes_pars_vertex>
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vNormalView = normalize(normalMatrix * normal);
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPosition.xyz;
        gl_Position = projectionMatrix * mvPosition;
        #include <clipping_planes_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <clipping_planes_pars_fragment>
      uniform vec3 uBaseColor;
      uniform vec3 uRimColor;
      uniform float uOpacity;
      uniform float uFresnelPower;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        #include <clipping_planes_fragment>
        vec3 N = normalize(vNormalView);
        vec3 V = normalize(vViewPos);
        float ndotv = clamp(abs(dot(N, V)), 0.0, 1.0);
        float fresnel = pow(1.0 - ndotv, uFresnelPower);
        vec3 color = mix(uBaseColor, uRimColor, fresnel);
        float alpha = clamp((0.03 + 0.88 * fresnel) * uOpacity, 0.0, 0.95);
        gl_FragColor = vec4(color, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    clipping: true,
    clippingPlanes: [],
  });
}

/**
 * Subtle translucent reference envelope for `brainstem_ref` so internal brainstem nuclei remain visible.
 */
export function createBrainstemRefMaterial() {
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0x64748b),
    emissive: new THREE.Color(0x0f172a),
    roughness: 0.45,
    metalness: 0.05,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    side: THREE.FrontSide,
  });
}

/**
 * Translucent frosted finish (~45% opacity with highlighted rim) for large cortical target structures
 * so underlying basal ganglia and internal pathways stay clearly visible.
 */
export function createFrostedCorticalMaterial(structureId) {
  const baseColor = new THREE.Color(STRUCTURE_COLORS[structureId] ?? 0x38bdf8);
  const rimColor = baseColor.clone().lerp(new THREE.Color(0xffffff), 0.45);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: baseColor },
      uRimColor: { value: rimColor },
      uOpacityScale: { value: 1.0 },
      uHighlight: { value: 0.0 },
      uMinAlpha: { value: 0.0 },
      uAlertColor: { value: new THREE.Color(0xf59e0b) },
      uAlertMix: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <clipping_planes_pars_vertex>
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vNormalView = normalize(normalMatrix * normal);
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPosition.xyz;
        gl_Position = projectionMatrix * mvPosition;
        #include <clipping_planes_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <clipping_planes_pars_fragment>
      uniform vec3 uColor;
      uniform vec3 uRimColor;
      uniform float uOpacityScale;
      uniform float uHighlight;
      uniform float uMinAlpha;
      uniform vec3 uAlertColor;
      uniform float uAlertMix;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        #include <clipping_planes_fragment>
        vec3 N = normalize(vNormalView);
        vec3 V = normalize(vViewPos);
        vec3 L = normalize(vec3(-0.45, 0.75, 0.55));
        float diffuse = 0.58 + 0.42 * max(dot(N, L), 0.0);
        float ndotv = clamp(abs(dot(N, V)), 0.0, 1.0);
        float fresnel = pow(1.0 - ndotv, 2.0);

        vec3 bodyColor = uColor * diffuse;
        vec3 color = mix(bodyColor, uRimColor, fresnel * 0.68) + uRimColor * (uHighlight * 0.42);
        color = mix(color, uAlertColor * (0.85 + 0.55 * fresnel), clamp(uAlertMix, 0.0, 1.0));
        float baseAlpha = mix(0.54, 0.86, fresnel);
        float alpha = uMinAlpha >= 0.999
          ? 1.0
          : clamp(max(max(uMinAlpha, (baseAlpha + uHighlight * 0.22) * uOpacityScale), uAlertMix * 0.72), 0.06, 0.98);

        gl_FragColor = vec4(color, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    clipping: true,
    clippingPlanes: [],
  });
  material.userData.isFrostedShader = true;
  return material;
}

/**
 * Solid MeshStandardMaterial for deep subcortical & brainstem nuclei under ACES tone mapping.
 * Never receives clipping planes and always renders opaque at renderOrder = 0.
 */
export function createStructureMaterial(structureId) {
  if (FROSTED_CORTICAL_IDS.has(structureId)) {
    return createFrostedCorticalMaterial(structureId);
  }
  const baseColor = new THREE.Color(STRUCTURE_COLORS[structureId] ?? 0x94a3b8);
  const material = new THREE.MeshStandardMaterial({
    color: baseColor,
    emissive: baseColor.clone(),
    emissiveIntensity: 0.14,
    roughness: 0.34,
    metalness: 0.08,
    transparent: false,
    opacity: 1.0,
    depthWrite: true,
    side: THREE.FrontSide,
  });
  material.userData.baseEmissiveHex = baseColor.getHex();
  material.userData.baseEmissiveIntensity = 0.14;
  material.userData.baseTransparent = false;
  material.userData.baseOpacity = 1.0;
  material.userData.baseDepthWrite = true;
  return material;
}

/**
 * Translucent territory material for Modo Morfo (vascular territories of cerebrum, brainstem, cerebellum).
 */
export function createMorphoTerritoryMaterial(structureId) {
  const baseColor = new THREE.Color(STRUCTURE_COLORS[structureId] ?? 0x38bdf8);
  const material = new THREE.MeshStandardMaterial({
    color: baseColor,
    emissive: baseColor.clone(),
    emissiveIntensity: 0.16,
    roughness: 0.42,
    metalness: 0.05,
    transparent: true,
    opacity: 0.66,
    depthWrite: true,
    side: THREE.FrontSide,
  });
  material.userData.baseEmissiveHex = baseColor.getHex();
  material.userData.baseEmissiveIntensity = 0.16;
  material.userData.baseTransparent = true;
  material.userData.baseOpacity = 0.66;
  material.userData.baseDepthWrite = true;
  return material;
}

/**
 * Unified visual state controller: 'default' | 'hovered' | 'selected' | 'target' | 'opaque_focus' | 'ghost'.
 */
export function setMaterialVisualState(material, state) {
  if (!material) return;

  if (material.userData?.isFrostedShader && material.uniforms) {
    const wasTransparent = material.transparent;
    if (state === 'opaque_focus') {
      material.uniforms.uOpacityScale.value = 1.0;
      material.uniforms.uHighlight.value = 0.28;
      material.uniforms.uMinAlpha.value = 1.0;
      material.transparent = false;
      material.depthWrite = true;
      material.userData.currentVisualState = state;
      if (wasTransparent !== false) {
        material.needsUpdate = true;
      }
      return;
    }

    if (state === 'selected') {
      material.uniforms.uOpacityScale.value = 1.25;
      material.uniforms.uHighlight.value = 0.6;
      material.uniforms.uMinAlpha.value = 0.92;
      material.depthWrite = true;
    } else if (state === 'hovered') {
      material.uniforms.uOpacityScale.value = 1.12;
      material.uniforms.uHighlight.value = 0.35;
      material.uniforms.uMinAlpha.value = 0.72;
      material.depthWrite = false;
    } else if (state === 'target') {
      material.uniforms.uOpacityScale.value = 1.14;
      material.uniforms.uHighlight.value = 0.34;
      material.uniforms.uMinAlpha.value = 0.66;
      material.depthWrite = false;
    } else if (state === 'ghost') {
      material.uniforms.uOpacityScale.value = 0.48;
      material.uniforms.uHighlight.value = 0.0;
      material.uniforms.uMinAlpha.value = 0.0;
      material.depthWrite = false;
    } else {
      material.uniforms.uOpacityScale.value = 1.0;
      material.uniforms.uHighlight.value = 0.0;
      material.uniforms.uMinAlpha.value = 0.0;
      material.depthWrite = false;
    }
    material.transparent = true;
    material.userData.currentVisualState = state;
    if (wasTransparent !== true) {
      material.needsUpdate = true;
    }
    return;
  }

  if (!('emissiveIntensity' in material)) return;

  const baseHex = material.userData.baseEmissiveHex ?? material.color.getHex();
  material.emissive.setHex(baseHex);

  const baseEmissive = material.userData.baseEmissiveIntensity ?? 0.14;
  const baseTransparent = material.userData.baseTransparent ?? false;
  const baseOpacity = material.userData.baseOpacity ?? 1.0;
  const baseDepthWrite = material.userData.baseDepthWrite ?? true;

  let targetTransparent = baseTransparent;
  let targetOpacity = baseOpacity;
  let targetDepthWrite = baseDepthWrite;
  let targetEmissive = baseEmissive;

  if (state === 'selected') {
    targetEmissive = Math.max(0.88, baseEmissive + 0.68);
    targetOpacity = Math.max(baseOpacity, 0.95);
    targetTransparent = baseTransparent;
    targetDepthWrite = baseDepthWrite;
  } else if (state === 'hovered' || state === 'opaque_focus') {
    targetEmissive = Math.max(0.55, baseEmissive + 0.36);
    targetOpacity = state === 'opaque_focus' ? 1.0 : Math.max(baseOpacity, 0.92);
    targetTransparent = baseTransparent;
    targetDepthWrite = baseDepthWrite;
  } else if (state === 'target') {
    targetEmissive = Math.max(0.46, baseEmissive + 0.3);
    targetOpacity = Math.max(baseOpacity, 0.95);
    targetTransparent = baseTransparent;
    targetDepthWrite = baseDepthWrite;
  } else if (state === 'ghost') {
    targetTransparent = true;
    targetOpacity = 0.28;
    targetDepthWrite = false;
    targetEmissive = 0.05;
  }

  const transparentChanged = material.transparent !== targetTransparent;
  material.transparent = targetTransparent;
  material.opacity = targetOpacity;
  material.depthWrite = targetDepthWrite;
  material.emissiveIntensity = targetEmissive;
  material.userData.currentVisualState = state;
  if (transparentChanged) {
    material.needsUpdate = true;
  }
}

/**
 * Apply or clear an adverse-reaction pulse ('warning' amber or 'danger' red)
 * while preserving opaque depthWrite=true on solid internal structures.
 */
export function applyMaterialAlertPulse(material, severityOrNull, pulse01 = 0) {
  if (!material) return;
  const alertHex = severityOrNull === 'danger' ? 0xef4444 : 0xf59e0b;

  if (material.userData?.isFrostedShader && material.uniforms) {
    if (!severityOrNull) {
      material.uniforms.uAlertMix.value = 0.0;
      return;
    }
    material.uniforms.uAlertColor.value.setHex(alertHex);
    material.uniforms.uAlertMix.value = 0.34 + 0.44 * pulse01;
    return;
  }

  if (!('emissive' in material)) return;
  if (!severityOrNull) {
    const baseHex = material.userData.baseEmissiveHex ?? material.color.getHex();
    material.emissive.setHex(baseHex);
    return;
  }

  material.emissive.setHex(alertHex);
  if (material.userData.currentVisualState !== 'ghost') {
    material.emissiveIntensity = 0.45 + 0.65 * pulse01;
  }
}

export function setMaterialHighlight(material, state) {
  setMaterialVisualState(material, state);
}

/**
 * Apply or clear a synchronized MRI section plane across internal meshes (used only in Split MRI mode).
 * Outside Split MRI mode (plane === null), meshes strictly revert to FrontSide and empty clippingPlanes.
 */
export function applyMriSectionClipping(meshes, planeOrNull) {
  const planes = planeOrNull ? [planeOrNull] : [];
  const targetSide = planeOrNull ? THREE.DoubleSide : THREE.FrontSide;

  for (const mesh of meshes) {
    const mat = mesh.material;
    if (!mat) continue;
    const sideChanged = mat.side !== targetSide;
    mat.clippingPlanes = planes;
    mat.side = targetSide;
    if (sideChanged) {
      mat.needsUpdate = true;
    }
  }
}
