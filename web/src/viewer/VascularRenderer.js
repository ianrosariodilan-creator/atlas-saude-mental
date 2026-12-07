import * as THREE from 'three';

const ARTERY_COLORS = {
  art_aci: 0xef4444,
  art_aca: 0xf87171,
  art_acoa: 0xf59e0b,
  art_acm: 0xfb7185,
  art_acop: 0xfbbf24,
  art_acp: 0xdc2626,
  art_basilar: 0xb91c1c,
  art_vertebral: 0xe11d48,
  art_sca: 0xf43f5e,
  art_aica: 0xfb923c,
  art_pica: 0xfda4af,
};

const VEIN_COLORS = {
  ven_sss: 0x2563eb,
  ven_ssi: 0x3b82f6,
  ven_reto: 0x1d4ed8,
  ven_confluencia: 0x1e40af,
  ven_transverso: 0x2563eb,
  ven_sigmoide: 0x1d4ed8,
  ven_cavernoso: 0x6366f1,
  ven_petrosos: 0x4f46e5,
  ven_cerebrais_internas: 0x06b6d4,
  ven_galeno: 0x0891b2,
  ven_superficiais: 0x60a5fa,
};

function mirrorX(pts) {
  return pts.map(([x, y, z]) => [-x, y, z]);
}

function buildArterySpecs() {
  const aciRight = [
    [11, -6, -42],
    [9.5, -3, -29],
    [9, 4.5, -24],
    [9, 2, -16],
    [12, 4, -13],
  ];
  const acaRight = [
    [12, 4, -13],
    [3.2, 12, -12],
    [2.2, 26, -2],
    [2.2, 36, 12],
    [2.2, 22, 26],
    [2.2, -10, 32],
    [2.2, -40, 28],
  ];
  const acmRight = [
    [12, 4, -13],
    [24, 6, -12],
    [34, 6, -8],
    [42, 4, 2],
    [48, -6, 12],
    [52, -20, 22],
  ];
  const acopRight = [
    [9, 2, -16],
    [7.5, -5, -16.5],
    [6, -11, -17],
  ];
  const acpRight = [
    [0, -14, -17],
    [6, -11, -17],
    [14, -22, -16],
    [16, -38, -12],
    [12, -62, -4],
    [9, -86, 2],
  ];
  const vertRight = [
    [14, -36, -68],
    [9, -27, -56],
    [4, -22, -48],
    [0, -19, -43],
  ];
  const scaRight = [
    [1.4, -14.5, -19],
    [11, -22, -20],
    [18, -34, -22],
    [22, -52, -23],
    [18, -68, -25],
  ];
  const aicaRight = [
    [1.4, -16.5, -36],
    [13, -24, -39],
    [24, -40, -43],
    [30, -50, -45],
  ];
  const picaRight = [
    [8, -26, -55],
    [14, -36, -54],
    [16, -54, -52],
    [22, -68, -48],
  ];

  return [
    {
      id: 'art_aci',
      name: 'Artéria Carótida Interna (ACI)',
      radius: 1.55,
      segments: [
        { hemi: 'left', pts: mirrorX(aciRight) },
        { hemi: 'right', pts: aciRight },
      ],
    },
    {
      id: 'art_aca',
      name: 'Artéria Cerebral Anterior (ACA)',
      radius: 1.15,
      segments: [
        { hemi: 'left', pts: mirrorX(acaRight) },
        { hemi: 'right', pts: acaRight },
      ],
    },
    {
      id: 'art_acoa',
      name: 'Artéria Comunicante Anterior (ACoA)',
      radius: 1.05,
      segments: [
        {
          hemi: 'center',
          pts: [
            [-3.2, 12, -12],
            [0, 13.2, -11.8],
            [3.2, 12, -12],
          ],
        },
      ],
    },
    {
      id: 'art_acm',
      name: 'Artéria Cerebral Média (ACM)',
      radius: 1.35,
      segments: [
        { hemi: 'left', pts: mirrorX(acmRight) },
        { hemi: 'right', pts: acmRight },
      ],
    },
    {
      id: 'art_acop',
      name: 'Artéria Comunicante Posterior (ACoP)',
      radius: 0.95,
      segments: [
        { hemi: 'left', pts: mirrorX(acopRight) },
        { hemi: 'right', pts: acopRight },
      ],
    },
    {
      id: 'art_acp',
      name: 'Artéria Cerebral Posterior (ACP)',
      radius: 1.15,
      segments: [
        { hemi: 'left', pts: mirrorX(acpRight) },
        { hemi: 'right', pts: acpRight },
      ],
    },
    {
      id: 'art_basilar',
      name: 'Artéria Basilar',
      radius: 1.55,
      segments: [
        {
          hemi: 'center',
          pts: [
            [0, -19, -43],
            [0, -16, -34],
            [0, -15, -25],
            [0, -14, -17],
          ],
        },
      ],
    },
    {
      id: 'art_vertebral',
      name: 'Artéria Vertebral',
      radius: 1.25,
      segments: [
        { hemi: 'left', pts: mirrorX(vertRight) },
        { hemi: 'right', pts: vertRight },
      ],
    },
    {
      id: 'art_sca',
      name: 'Artéria Cerebelar Superior (ACS / SCA)',
      radius: 0.92,
      segments: [
        { hemi: 'left', pts: mirrorX(scaRight) },
        { hemi: 'right', pts: scaRight },
      ],
    },
    {
      id: 'art_aica',
      name: 'Artéria Cerebelar Anteroinferior (AICA)',
      radius: 0.85,
      segments: [
        { hemi: 'left', pts: mirrorX(aicaRight) },
        { hemi: 'right', pts: aicaRight },
      ],
    },
    {
      id: 'art_pica',
      name: 'Artéria Cerebelar Posteroinferior (PICA)',
      radius: 0.95,
      segments: [
        { hemi: 'left', pts: mirrorX(picaRight) },
        { hemi: 'right', pts: picaRight },
      ],
    },
  ];
}

function buildVeinSpecs() {
  const transversoRight = [
    [0, -96, -24],
    [26, -92, -26],
    [48, -74, -27],
    [56, -48, -29],
  ];
  const sigmoideRight = [
    [56, -48, -29],
    [54, -36, -38],
    [44, -32, -52],
    [32, -28, -66],
  ];
  const petrososSupRight = [
    [8.5, -3, -27],
    [34, -26, -28],
    [56, -48, -29],
  ];
  const petrososInfRight = [
    [8.5, -5, -29],
    [20, -18, -46],
    [32, -28, -64],
  ];
  const cerebIntRight = [
    [4, 4, 9],
    [3, -14, 12],
    [2, -32, 12],
    [0, -40, 11],
  ];
  const supAntRight = [
    [46, 26, 36],
    [28, 32, 54],
    [8, 30, 66],
    [0, 26, 68],
  ];
  const supMidRight = [
    [54, -8, 34],
    [36, -12, 58],
    [10, -16, 73],
    [0, -18, 75],
  ];
  const labbeRight = [
    [58, -14, -12],
    [58, -34, -18],
    [52, -56, -24],
    [48, -74, -27],
  ];

  return [
    {
      id: 'ven_sss',
      name: 'Seio Sagital Superior (SSS)',
      radius: 1.8,
      segments: [
        {
          hemi: 'center',
          pts: [
            [0, 62, 10],
            [0, 52, 42],
            [0, 16, 72],
            [0, -34, 74],
            [0, -76, 48],
            [0, -94, 4],
            [0, -96, -24],
          ],
        },
      ],
    },
    {
      id: 'ven_ssi',
      name: 'Seio Sagital Inferior (SSI)',
      radius: 1.0,
      segments: [
        {
          hemi: 'center',
          pts: [
            [0, 26, 16],
            [0, 0, 26],
            [0, -28, 25],
            [0, -48, 12],
          ],
        },
      ],
    },
    {
      id: 'ven_reto',
      name: 'Seio Reto',
      radius: 1.45,
      segments: [
        {
          hemi: 'center',
          pts: [
            [0, -48, 12],
            [0, -68, -4],
            [0, -84, -16],
            [0, -96, -24],
          ],
        },
      ],
    },
    {
      id: 'ven_confluencia',
      name: 'Confluência dos Seios (Tórcula de Herófilo)',
      radius: 3.4,
      isNodeBulb: true,
      segments: [{ hemi: 'center', pts: [[0, -96, -24]] }],
    },
    {
      id: 'ven_transverso',
      name: 'Seio Transverso',
      radius: 1.55,
      segments: [
        { hemi: 'left', pts: mirrorX(transversoRight) },
        { hemi: 'right', pts: transversoRight },
      ],
    },
    {
      id: 'ven_sigmoide',
      name: 'Seio Sigmoide (→ Veia Jugular Interna)',
      radius: 1.65,
      segments: [
        { hemi: 'left', pts: mirrorX(sigmoideRight) },
        { hemi: 'right', pts: sigmoideRight },
      ],
    },
    {
      id: 'ven_cavernoso',
      name: 'Seio Cavernoso',
      radius: 2.35,
      isCavernousChamber: true,
      segments: [
        {
          hemi: 'left',
          pts: [
            [-8.5, 9.0, -25.5],
            [-8.5, 2.0, -26.5],
            [-8.5, -5.0, -27.5],
          ],
        },
        {
          hemi: 'right',
          pts: [
            [8.5, 9.0, -25.5],
            [8.5, 2.0, -26.5],
            [8.5, -5.0, -27.5],
          ],
        },
        {
          hemi: 'center',
          pts: [
            [-8.5, -2.5, -27.0],
            [0.0, -3.5, -27.2],
            [8.5, -2.5, -27.0],
          ],
          radius: 0.9,
          noParticles: true,
        },
      ],
    },
    {
      id: 'ven_petrosos',
      name: 'Seios Petrosos (Superior e Inferior)',
      radius: 0.95,
      segments: [
        { hemi: 'left', pts: mirrorX(petrososSupRight) },
        { hemi: 'right', pts: petrososSupRight },
        { hemi: 'left', pts: mirrorX(petrososInfRight) },
        { hemi: 'right', pts: petrososInfRight },
      ],
    },
    {
      id: 'ven_cerebrais_internas',
      name: 'Veias Cerebrais Internas',
      radius: 0.9,
      segments: [
        { hemi: 'left', pts: mirrorX(cerebIntRight) },
        { hemi: 'right', pts: cerebIntRight },
      ],
    },
    {
      id: 'ven_galeno',
      name: 'Veia Magna de Galeno',
      radius: 1.35,
      segments: [
        {
          hemi: 'center',
          pts: [
            [0, -40, 11],
            [0, -45, 13],
            [0, -48, 12],
          ],
        },
      ],
    },
    {
      id: 'ven_superficiais',
      name: 'Veias Cerebrais Superficiais (Corticais)',
      radius: 0.85,
      segments: [
        { hemi: 'left', pts: mirrorX(supAntRight) },
        { hemi: 'right', pts: supAntRight },
        { hemi: 'left', pts: mirrorX(supMidRight) },
        { hemi: 'right', pts: supMidRight },
        { hemi: 'left', pts: mirrorX(labbeRight) },
        { hemi: 'right', pts: labbeRight },
      ],
    },
  ];
}

export class VascularRenderer {
  constructor(parentGroup) {
    this.group = new THREE.Group();
    this.group.name = 'morpho_vascular_group';
    parentGroup.add(this.group);

    this.meshesById = new Map();
    this.allMeshes = [];
    this.particles = [];
    this.centroids = {};
    this.submode = null; // 'willis' | 'territories' | 'venous' | 'cavernous' | null
    this.overlayArteries = false;
    this.hemiFilter = 'both';
    this.visible = false;
    this.elapsed = 0;

    this._buildAll();
    this.setVisible(false);
  }

  _buildAll() {
    const arterySpecs = buildArterySpecs();
    const veinSpecs = buildVeinSpecs();

    for (const spec of arterySpecs) {
      this._addVesselSpec(spec, 'artery', ARTERY_COLORS[spec.id] || 0xef4444);
    }
    for (const spec of veinSpecs) {
      this._addVesselSpec(spec, 'vein', VEIN_COLORS[spec.id] || 0x3b82f6);
    }
  }

  _addVesselSpec(spec, domain, colorHex) {
    const baseColor = new THREE.Color(colorHex);
    const meshes = [];
    const leftPts = [];
    const rightPts = [];
    const allPts = [];

    for (const seg of spec.segments) {
      const segRadius = seg.radius || spec.radius;
      let geometry = null;
      let curve = null;

      if (spec.isNodeBulb) {
        geometry = new THREE.SphereGeometry(segRadius, 22, 18);
        geometry.scale(1.25, 0.85, 0.95);
        geometry.translate(seg.pts[0][0], seg.pts[0][1], seg.pts[0][2]);
      } else {
        const vectors = seg.pts.map(([x, y, z]) => new THREE.Vector3(x, y, z));
        curve = new THREE.CatmullRomCurve3(vectors, false, 'catmullrom', 0.4);
        const tubularSegs = Math.max(24, vectors.length * 14);
        geometry = new THREE.TubeGeometry(curve, tubularSegs, segRadius, 14, false);
      }

      const material = new THREE.MeshStandardMaterial({
        color: baseColor.clone(),
        emissive: baseColor.clone(),
        emissiveIntensity: 0.24,
        roughness: 0.3,
        metalness: 0.12,
        transparent: Boolean(spec.isCavernousChamber),
        opacity: spec.isCavernousChamber ? 0.84 : 1.0,
      });

      const mesh = new THREE.Mesh(geometry, material);
      mesh.renderOrder = spec.isCavernousChamber ? 0.2 : 0;
      mesh.userData = {
        kind: 'vascular',
        domain,
        id: spec.id,
        name: spec.name,
        atlas: 'MNI152_2009c',
        hemisphere: seg.hemi,
        baseColor: baseColor.clone(),
        baseOpacity: spec.isCavernousChamber ? 0.84 : 1.0,
      };
      this.group.add(mesh);
      meshes.push(mesh);
      this.allMeshes.push(mesh);

      const midPt = curve
        ? curve.getPointAt(0.5)
        : new THREE.Vector3(seg.pts[0][0], seg.pts[0][1], seg.pts[0][2]);
      allPts.push(midPt);
      if (seg.hemi === 'left') leftPts.push(midPt);
      else if (seg.hemi === 'right') rightPts.push(midPt);

      if (curve && !seg.noParticles) {
        const pCount = domain === 'artery' ? 2 : 2;
        for (let k = 0; k < pCount; k++) {
          const pGeo = new THREE.SphereGeometry(Math.max(0.55, segRadius * 0.55), 8, 8);
          const pMat = new THREE.MeshBasicMaterial({
            color: domain === 'artery' ? 0xfef08a : 0xbae6fd,
            transparent: true,
            opacity: 0.82,
          });
          const pMesh = new THREE.Mesh(pGeo, pMat);
          pMesh.visible = false;
          this.group.add(pMesh);
          this.particles.push({
            mesh: pMesh,
            parentMesh: mesh,
            curve,
            t: k / pCount,
            speed: domain === 'artery' ? 0.26 : 0.16,
          });
        }
      }
    }

    this.meshesById.set(spec.id, meshes);

    const avg = (arr, fallback) => {
      const src = arr.length > 0 ? arr : fallback;
      const sum = src.reduce((acc, v) => acc.add(v), new THREE.Vector3());
      sum.divideScalar(Math.max(1, src.length));
      return {
        x: Number(sum.x.toFixed(2)),
        y: Number(sum.y.toFixed(2)),
        z: Number(sum.z.toFixed(2)),
      };
    };

    const center = avg(allPts, allPts);
    const left = leftPts.length > 0 ? avg(leftPts, allPts) : { x: -Math.max(0.8, Math.abs(center.x)), y: center.y, z: center.z };
    const right = rightPts.length > 0 ? avg(rightPts, allPts) : { x: Math.max(0.8, Math.abs(center.x)), y: center.y, z: center.z };

    this.centroids[spec.id] = {
      id: spec.id,
      name: spec.name,
      atlas: 'MNI152_2009c',
      left,
      right,
      center,
    };
  }

  getCentroidsMap() {
    return this.centroids;
  }

  getActiveIdsForSubmode(submode, overlayArteries = false) {
    const ids = new Set();
    if (!this.visible || !submode) return ids;
    if (submode === 'willis') {
      for (const id of Object.keys(ARTERY_COLORS)) ids.add(id);
    } else if (submode === 'territories') {
      if (overlayArteries) {
        for (const id of Object.keys(ARTERY_COLORS)) ids.add(id);
      }
    } else if (submode === 'venous') {
      for (const id of Object.keys(VEIN_COLORS)) ids.add(id);
    } else if (submode === 'cavernous') {
      ids.add('ven_cavernoso');
      ids.add('ven_petrosos');
      ids.add('art_aci');
    } else if (submode === 'lcr') {
      ids.add('ven_sss');
    }
    return ids;
  }

  setState({ visible = false, submode = null, overlayArteries = false, hemiFilter = 'both' } = {}) {
    this.visible = Boolean(visible);
    this.submode = submode;
    this.overlayArteries = Boolean(overlayArteries);
    this.hemiFilter = hemiFilter || 'both';
    this.group.visible = this.visible;

    const activeIds = this.getActiveIdsForSubmode(submode, overlayArteries);
    for (const mesh of this.allMeshes) {
      const sid = mesh.userData.id;
      const hemi = mesh.userData.hemisphere;
      const hemiOk = this.hemiFilter === 'both' || hemi === 'center' || hemi === this.hemiFilter;
      mesh.visible = this.visible && activeIds.has(sid) && hemiOk;
    }
    for (const p of this.particles) {
      p.mesh.visible = p.parentMesh.visible;
    }
  }

  setVisible(visible) {
    this.setState({
      visible,
      submode: this.submode,
      overlayArteries: this.overlayArteries,
      hemiFilter: this.hemiFilter,
    });
  }

  applyHighlight({ selectedId = null, hoveredId = null, highlightedIds = null, studyTargetId = null } = {}) {
    const hasFocus = Boolean(selectedId || hoveredId || (highlightedIds && highlightedIds.size > 0) || studyTargetId);
    for (const mesh of this.allMeshes) {
      if (!mesh.visible) continue;
      const sid = mesh.userData.id;
      const mat = mesh.material;
      const isSelected = sid === selectedId || sid === studyTargetId;
      const isHovered = sid === hoveredId || Boolean(highlightedIds?.has(sid));

      if (isSelected) {
        mat.color.copy(mesh.userData.baseColor).lerp(new THREE.Color(0xffffff), 0.28);
        mat.emissive.copy(mesh.userData.baseColor);
        mat.emissiveIntensity = 0.78;
        mat.transparent = false;
        mat.opacity = 1.0;
      } else if (isHovered) {
        mat.color.copy(mesh.userData.baseColor).lerp(new THREE.Color(0xffffff), 0.16);
        mat.emissive.copy(mesh.userData.baseColor);
        mat.emissiveIntensity = 0.52;
        mat.transparent = Boolean(mesh.userData.baseOpacity < 0.99);
        mat.opacity = Math.max(mesh.userData.baseOpacity, 0.92);
      } else if (hasFocus) {
        mat.color.copy(mesh.userData.baseColor);
        mat.emissive.copy(mesh.userData.baseColor);
        mat.emissiveIntensity = 0.1;
        mat.transparent = true;
        mat.opacity = 0.22;
      } else {
        mat.color.copy(mesh.userData.baseColor);
        mat.emissive.copy(mesh.userData.baseColor);
        mat.emissiveIntensity = 0.24;
        mat.transparent = Boolean(mesh.userData.baseOpacity < 0.99);
        mat.opacity = mesh.userData.baseOpacity;
      }
    }
  }

  getPickables() {
    if (!this.visible) return [];
    return this.allMeshes.filter((m) => m.visible);
  }

  update(dt, studyPulseId = null) {
    if (!this.visible) return;
    this.elapsed += dt;
    for (const p of this.particles) {
      if (!p.parentMesh.visible) {
        p.mesh.visible = false;
        continue;
      }
      p.mesh.visible = true;
      p.t = (p.t + dt * p.speed) % 1;
      const pos = p.curve.getPointAt(p.t);
      p.mesh.position.copy(pos);
      p.mesh.material.opacity = 0.68 + 0.24 * Math.sin(this.elapsed * 4 + p.t * 6.28);
    }

    if (studyPulseId) {
      const pulseIntensity = 0.45 + 0.5 * (0.5 + 0.5 * Math.sin(this.elapsed * 5.2));
      for (const mesh of this.meshesById.get(studyPulseId) || []) {
        if (mesh.visible) {
          mesh.material.emissiveIntensity = pulseIntensity;
        }
      }
    }
  }

  dispose() {
    for (const mesh of this.allMeshes) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    for (const p of this.particles) {
      p.mesh.geometry.dispose();
      p.mesh.material.dispose();
    }
    this.group.clear();
  }
}
