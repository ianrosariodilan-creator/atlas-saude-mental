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
  ven_cavernoso: 0x2563eb,
  ven_petrosos: 0x4f46e5,
  ven_cerebrais_internas: 0x06b6d4,
  ven_galeno: 0x0891b2,
  ven_superficiais: 0x60a5fa,
};

const NERVE_COLORS = {
  cn_iii: 0xfde047,
  cn_iv: 0xfef08a,
  cn_v1: 0xfbbf24,
  cn_v2: 0xf59e0b,
  cn_vi: 0xfacc15,
};

function mirrorX(pts) {
  return pts.map(([x, y, z]) => [-x, y, z]);
}

function buildArterySpecs() {
  const aciRight = [
    [11.2, -9.5, -42.0],
    [9.4, -6.0, -32.2],
    [8.6, -2.2, -26.8],
    [8.6, 4.2, -25.8],
    [9.2, 7.6, -22.6],
    [8.8, 4.6, -19.2],
    [9.0, 2.0, -16.0],
    [12.0, 4.0, -13.0],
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
          sideSign: -1,
          pts: [[-9.6, 2.0, -25.8]],
        },
        {
          hemi: 'right',
          sideSign: 1,
          pts: [[9.6, 2.0, -25.8]],
        },
        {
          hemi: 'center',
          pts: [
            [-5.8, 2.0, -29.8],
            [0.0, 2.0, -30.3],
            [5.8, 2.0, -29.8],
          ],
          radius: 0.72,
          noParticles: true,
        },
        {
          hemi: 'center',
          pts: [
            [-5.8, -2.4, -28.2],
            [0.0, -2.9, -28.6],
            [5.8, -2.4, -28.2],
          ],
          radius: 0.68,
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

function buildParasellarNerveSpecs() {
  const cn3Right = [
    [8.2, -12.5, -20.5],
    [11.8, -5.5, -21.2],
    [13.0, 2.0, -21.8],
    [12.6, 9.0, -22.2],
    [12.0, 15.0, -22.4],
  ];
  const cn4Right = [
    [12.4, -12.5, -23.2],
    [13.3, -5.5, -23.7],
    [13.7, 2.0, -24.1],
    [13.2, 9.0, -23.6],
    [12.5, 15.0, -23.1],
  ];
  const cn51Right = [
    [16.2, -10.8, -27.4],
    [15.1, -4.5, -27.1],
    [14.4, 2.0, -26.8],
    [13.8, 9.0, -25.5],
    [13.2, 15.0, -24.2],
  ];
  const cn52Right = [
    [16.2, -10.8, -28.2],
    [15.7, -4.5, -29.2],
    [15.2, 2.0, -29.8],
    [15.0, 8.5, -30.5],
    [14.8, 13.8, -31.4],
  ];
  const cn6Right = [
    [10.0, -12.5, -30.2],
    [10.4, -5.0, -29.2],
    [10.6, 2.0, -28.4],
    [10.8, 9.0, -26.8],
    [11.2, 15.0, -24.8],
  ];

  return [
    {
      id: 'cn_iii',
      name: 'NC III — Nervo Oculomotor',
      radius: 0.84,
      segments: [
        { hemi: 'left', pts: mirrorX(cn3Right), noParticles: true },
        { hemi: 'right', pts: cn3Right, noParticles: true },
      ],
    },
    {
      id: 'cn_iv',
      name: 'NC IV — Nervo Troclear',
      radius: 0.54,
      segments: [
        { hemi: 'left', pts: mirrorX(cn4Right), noParticles: true },
        { hemi: 'right', pts: cn4Right, noParticles: true },
      ],
    },
    {
      id: 'cn_v1',
      name: 'NC V1 — Nervo Oftálmico (Trigêmeo)',
      radius: 0.94,
      segments: [
        { hemi: 'left', pts: mirrorX(cn51Right), noParticles: true },
        { hemi: 'right', pts: cn51Right, noParticles: true },
      ],
    },
    {
      id: 'cn_v2',
      name: 'NC V2 — Nervo Maxilar (Trigêmeo)',
      radius: 0.90,
      segments: [
        { hemi: 'left', pts: mirrorX(cn52Right), noParticles: true },
        { hemi: 'right', pts: cn52Right, noParticles: true },
      ],
    },
    {
      id: 'cn_vi',
      name: 'NC VI — Nervo Abducente',
      radius: 0.64,
      segments: [
        { hemi: 'left', pts: mirrorX(cn6Right), noParticles: true },
        { hemi: 'right', pts: cn6Right, noParticles: true },
      ],
    },
  ];
}

function createCavernousChamberGeometry(sideSign) {
  const geom = new THREE.SphereGeometry(1, 30, 22);
  const pos = geom.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i);
    const uy = pos.getY(i);
    const uz = pos.getZ(i);

    const ny = uy;
    const nz = uz;
    const tZ = (nz + 1) * 0.5;
    const apTaper = Math.max(0.28, Math.sqrt(Math.max(0.08, 1 - 0.56 * ny * ny)));
    const xMed = 5.2 + 0.35 * (1 - ny * ny);
    const xLat = (14.6 - tZ * 2.2) * (0.85 + 0.15 * apTaper);
    const localSide = (sideSign * ux + 1) * 0.5;
    const x = sideSign * (xMed + localSide * (xLat - xMed));
    const y = 1.5 + ny * 8.1;
    const z = -25.6 + nz * 4.7 * (0.84 + 0.16 * apTaper);

    pos.setXYZ(i, x, y, z);
  }
  geom.computeVertexNormals();
  return geom;
}

function createSphenoidBoneHalfGeometry(sideSign) {
  const geom = new THREE.BoxGeometry(1, 1, 1, 16, 12, 12);
  const pos = geom.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i); // [-0.5, 0.5]
    const uy = pos.getY(i); // [-0.5, 0.5]
    const uz = pos.getZ(i); // [-0.5, 0.5]

    const tx = sideSign > 0 ? ux + 0.5 : 0.5 - ux; // 0 at midline -> 1 lateral
    const tz = uz + 0.5; // 0 bottom -> 1 top
    const xAbs = tx * 15.0;
    const y = 2.2 + uy * 13.8; // [-4.7, +9.1]

    const cornerRound = Math.sin(tx * Math.PI) * 1.4;
    const zBot = -39.6 - cornerRound + Math.pow(tx, 2.2) * 3.8;
    let zTop = -30.5 - Math.max(0, tx - 0.38) * 2.4;
    if (tx > 0.78) {
      const latBevel = (tx - 0.78) / 0.22;
      zTop -= latBevel * 1.1;
    }

    // Concave sella turcica cradling the pituitary
    const dxSella = xAbs / 5.4;
    const dySella = (y - 2.0) / 4.2;
    const r2Sella = dxSella * dxSella + dySella * dySella;
    if (r2Sella < 1.2) {
      const bowl = Math.max(0, 1 - r2Sella / 1.2);
      zTop -= bowl * 1.1;
    }

    // Dorsum sellae rising gently behind the pituitary
    if (y < -1.5 && xAbs < 6.0) {
      const dorsumMask = Math.min(1, (-1.5 - y) / 2.2) * (1 - xAbs / 6.0);
      zTop += dorsumMask * 4.2;
    }

    const z = zBot + tz * (zTop - zBot);
    pos.setXYZ(i, sideSign * xAbs, y, z);
  }
  geom.computeVertexNormals();
  return geom;
}

export class VascularRenderer {
  constructor(parentGroup) {
    this.group = new THREE.Group();
    this.group.name = 'morpho_vascular_group';
    parentGroup.add(this.group);

    this.meshesById = new Map();
    this.allMeshes = [];
    this.cavernousDecorMeshes = [];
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
    const nerveSpecs = buildParasellarNerveSpecs();

    for (const spec of arterySpecs) {
      this._addVesselSpec(spec, 'artery', ARTERY_COLORS[spec.id] || 0xef4444);
    }
    for (const spec of veinSpecs) {
      this._addVesselSpec(spec, 'vein', VEIN_COLORS[spec.id] || 0x3b82f6);
    }
    for (const spec of nerveSpecs) {
      this._addVesselSpec(spec, 'nerve', NERVE_COLORS[spec.id] || 0xfacc15);
    }

    this._buildSphenoidSinusComplex();
    this._buildCavernousDecor();
  }

  _addVesselSpec(spec, domain, colorHex) {
    const baseColor = new THREE.Color(colorHex);
    const meshes = [];
    const leftPts = [];
    const rightPts = [];
    const allPts = [];
    const isChamber = Boolean(spec.isCavernousChamber);

    for (const seg of spec.segments) {
      const segRadius = seg.radius || spec.radius;
      let geometry = null;
      let curve = null;

      if (isChamber && typeof seg.sideSign === 'number') {
        geometry = createCavernousChamberGeometry(seg.sideSign);
      } else if (spec.isNodeBulb) {
        geometry = new THREE.SphereGeometry(segRadius, 22, 18);
        geometry.scale(1.25, 0.85, 0.95);
        geometry.translate(seg.pts[0][0], seg.pts[0][1], seg.pts[0][2]);
      } else {
        const vectors = seg.pts.map(([x, y, z]) => new THREE.Vector3(x, y, z));
        curve = new THREE.CatmullRomCurve3(vectors, false, 'catmullrom', 0.4);
        const tubularSegs = Math.max(24, vectors.length * 14);
        geometry = new THREE.TubeGeometry(curve, tubularSegs, segRadius, 14, false);
      }

      const baseOpacity = isChamber ? (seg.hemi === 'center' ? 0.44 : 0.34) : 1.0;
      const material = new THREE.MeshStandardMaterial({
        color: baseColor.clone(),
        emissive: baseColor.clone(),
        emissiveIntensity: domain === 'nerve' ? 0.2 : 0.24,
        roughness: isChamber ? 0.16 : domain === 'nerve' ? 0.32 : 0.3,
        metalness: isChamber ? 0.06 : domain === 'nerve' ? 0.06 : 0.12,
        transparent: isChamber,
        opacity: baseOpacity,
        depthWrite: !isChamber,
        side: isChamber ? THREE.FrontSide : THREE.FrontSide,
      });

      const mesh = new THREE.Mesh(geometry, material);
      mesh.renderOrder = isChamber ? 0.42 : 0;
      mesh.userData = {
        kind: 'vascular',
        domain,
        id: spec.id,
        name: spec.name,
        atlas: 'MNI152_2009c',
        hemisphere: seg.hemi,
        baseColor: baseColor.clone(),
        baseOpacity,
        keepTransparent: isChamber,
      };
      this.group.add(mesh);
      meshes.push(mesh);
      this.allMeshes.push(mesh);

      let midPt = null;
      if (domain === 'nerve' && curve) {
        midPt = curve.getPointAt(0.5);
      } else if (isChamber && typeof seg.sideSign === 'number') {
        midPt = new THREE.Vector3(seg.sideSign * 10.2, 2.0, -25.6);
      } else {
        midPt = curve
          ? curve.getPointAt(0.5)
          : new THREE.Vector3(seg.pts[0][0], seg.pts[0][1], seg.pts[0][2]);
      }
      allPts.push(midPt);
      if (seg.hemi === 'left') leftPts.push(midPt);
      else if (seg.hemi === 'right') rightPts.push(midPt);

      if (curve && !seg.noParticles && !isChamber) {
        const pCount = 2;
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

  _buildSphenoidSinusComplex() {
    const sid = 'sphenoid_sinus';
    const name = 'Corpo do Esfenoide e Seio Esfenoidal';
    const boneColor = new THREE.Color(0xc9b08e);
    const mucosaColor = new THREE.Color(0xe06d85);
    const cavityColor = new THREE.Color(0x451220);
    const meshes = [];

    for (const [hemi, sideSign] of [
      ['left', -1],
      ['right', 1],
    ]) {
      const boneGeo = createSphenoidBoneHalfGeometry(sideSign);
      const boneMat = new THREE.MeshStandardMaterial({
        color: boneColor.clone(),
        emissive: boneColor.clone(),
        emissiveIntensity: 0.06,
        roughness: 0.78,
        metalness: 0.04,
      });
      const boneMesh = new THREE.Mesh(boneGeo, boneMat);
      boneMesh.userData = {
        kind: 'vascular',
        domain: 'bone',
        id: sid,
        name,
        atlas: 'MNI152_2009c',
        hemisphere: hemi,
        baseColor: boneColor.clone(),
        baseOpacity: 1.0,
      };
      this.group.add(boneMesh);
      meshes.push(boneMesh);
      this.allMeshes.push(boneMesh);

      // Paired sphenoidal sinus mucosal wall & dark pneumatic lumen visible on the coronal face
      const cx = sideSign * 3.85;
      const cy = 5.35;
      const cz = -35.8;

      const mucosaGeo = new THREE.CylinderGeometry(2.6, 2.8, 7.6, 18, 1, false);
      mucosaGeo.scale(1.0, 1.0, 0.88);
      mucosaGeo.translate(cx, cy, cz);
      const mucosaMat = new THREE.MeshStandardMaterial({
        color: mucosaColor.clone(),
        emissive: mucosaColor.clone(),
        emissiveIntensity: 0.2,
        roughness: 0.42,
        metalness: 0.05,
      });
      const mucosaMesh = new THREE.Mesh(mucosaGeo, mucosaMat);
      mucosaMesh.userData = {
        kind: 'vascular',
        domain: 'bone',
        id: sid,
        name,
        atlas: 'MNI152_2009c',
        hemisphere: hemi,
        baseColor: mucosaColor.clone(),
        baseOpacity: 1.0,
      };
      this.group.add(mucosaMesh);
      meshes.push(mucosaMesh);
      this.allMeshes.push(mucosaMesh);

      const lumenGeo = new THREE.CylinderGeometry(1.9, 2.05, 7.75, 16, 1, false);
      lumenGeo.scale(1.0, 1.0, 0.86);
      lumenGeo.translate(cx, cy + 0.05, cz);
      const lumenMat = new THREE.MeshStandardMaterial({
        color: cavityColor.clone(),
        emissive: cavityColor.clone(),
        emissiveIntensity: 0.14,
        roughness: 0.65,
        metalness: 0.02,
      });
      const lumenMesh = new THREE.Mesh(lumenGeo, lumenMat);
      lumenMesh.userData = {
        kind: 'vascular',
        domain: 'bone',
        id: sid,
        name,
        atlas: 'MNI152_2009c',
        hemisphere: hemi,
        baseColor: cavityColor.clone(),
        baseOpacity: 1.0,
      };
      this.group.add(lumenMesh);
      meshes.push(lumenMesh);
      this.allMeshes.push(lumenMesh);
    }

    this.meshesById.set(sid, meshes);
    this.centroids[sid] = {
      id: sid,
      name,
      atlas: 'MNI152_2009c',
      left: { x: -3.85, y: 3.0, z: -35.8 },
      right: { x: 3.85, y: 3.0, z: -35.8 },
      center: { x: 0.0, y: 3.0, z: -35.8 },
    };
  }

  _addCavernousDecorMesh(geometry, colorHex, { opacity = 1.0, hemi = 'center', roughness = 0.4 } = {}) {
    const mat = new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: colorHex,
      emissiveIntensity: 0.18,
      roughness,
      metalness: 0.06,
      transparent: opacity < 0.99,
      opacity,
      depthWrite: opacity >= 0.99,
    });
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.raycast = () => {};
    mesh.renderOrder = opacity < 0.99 ? 0.38 : 0;
    mesh.userData = { hemisphere: hemi, isDecor: true };
    mesh.visible = false;
    this.group.add(mesh);
    this.cavernousDecorMeshes.push(mesh);
  }

  _buildCavernousDecor() {
    // 1. Internal fibrous venous trabeculae inside each cavernous chamber
    const trabeculaeRight = [
      [[5.8, -3.5, -24.5], [8.5, -2.0, -23.0], [12.2, -1.5, -22.5]],
      [[5.6, 0.5, -23.2], [8.8, 1.5, -22.2], [12.8, 2.2, -23.0]],
      [[5.8, 4.2, -24.0], [9.2, 4.5, -23.2], [12.6, 4.2, -24.8]],
      [[6.0, -2.0, -28.6], [9.6, -1.0, -29.2], [13.4, -0.5, -28.8]],
      [[5.8, 2.2, -29.0], [9.8, 2.6, -29.6], [13.8, 2.8, -29.2]],
      [[6.2, 5.5, -27.8], [9.6, 6.2, -27.2], [12.8, 6.5, -26.8]],
      [[7.2, -4.2, -22.6], [7.6, 0.0, -24.5], [7.4, 5.0, -24.0]],
      [[11.4, -3.8, -23.4], [11.8, 1.2, -25.4], [11.6, 5.2, -26.6]],
      [[6.4, 2.0, -25.6], [8.8, 2.2, -24.0], [12.4, 2.2, -25.4]],
      [[6.5, 2.0, -28.0], [10.4, 2.0, -27.4], [13.5, 2.0, -28.2]],
    ];
    for (const [hemi, fn] of [
      ['left', mirrorX],
      ['right', (pts) => pts],
    ]) {
      for (const rawPts of trabeculaeRight) {
        const vecs = fn(rawPts).map(([x, y, z]) => new THREE.Vector3(x, y, z));
        const curve = new THREE.CatmullRomCurve3(vecs);
        const geo = new THREE.TubeGeometry(curve, 16, 0.21, 6, false);
        this._addCavernousDecorMesh(geo, 0xe0f2fe, { opacity: 0.5, hemi, roughness: 0.45 });
      }

      // Trigeminal (Gasserian) ganglion semilunar bulb posteriorly
      const sideSign = hemi === 'left' ? -1 : 1;
      const gasserGeo = new THREE.SphereGeometry(2.05, 18, 14);
      gasserGeo.scale(0.75, 1.45, 1.15);
      gasserGeo.translate(sideSign * 16.4, -11.2, -27.8);
      this._addCavernousDecorMesh(gasserGeo, 0xfbbf24, { opacity: 0.94, hemi, roughness: 0.35 });

      // Supraclinoid ACA A1 & ACM M1 continuation stubs for coronal silhouette
      const acaPts = fn([
        [12.0, 4.0, -13.0],
        [7.2, 8.8, -12.4],
        [3.2, 12.0, -12.0],
      ]).map(([x, y, z]) => new THREE.Vector3(x, y, z));
      const acaGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(acaPts), 14, 1.05, 10, false);
      this._addCavernousDecorMesh(acaGeo, 0xef4444, { opacity: 0.85, hemi, roughness: 0.32 });

      const acmPts = fn([
        [12.0, 4.0, -13.0],
        [17.5, 5.0, -12.5],
        [22.5, 5.6, -11.6],
      ]).map(([x, y, z]) => new THREE.Vector3(x, y, z));
      const acmGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(acmPts), 14, 1.18, 10, false);
      this._addCavernousDecorMesh(acmGeo, 0xef4444, { opacity: 0.85, hemi, roughness: 0.32 });
    }

    // Pituitary stalk (infundibulum) & diaphragma sellae ring
    const stalkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 2.0, -23.1),
      new THREE.Vector3(0, 2.3, -21.4),
      new THREE.Vector3(0, 2.7, -19.8),
    ]);
    this._addCavernousDecorMesh(new THREE.TubeGeometry(stalkCurve, 12, 0.62, 10, false), 0xf472b6, {
      opacity: 0.96,
      hemi: 'center',
    });

    const diagGeo = new THREE.TorusGeometry(4.4, 0.32, 10, 28);
    diagGeo.scale(1.18, 0.92, 0.55);
    diagGeo.translate(0, 2.0, -22.5);
    this._addCavernousDecorMesh(diagGeo, 0x94a3b8, { opacity: 0.52, hemi: 'center', roughness: 0.6 });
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
      ids.add('cn_iii');
      ids.add('cn_iv');
      ids.add('cn_v1');
      ids.add('cn_v2');
      ids.add('cn_vi');
      ids.add('sphenoid_sinus');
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
    const showCavDecor = this.visible && submode === 'cavernous';
    for (const dMesh of this.cavernousDecorMeshes) {
      const hemi = dMesh.userData.hemisphere;
      const hemiOk = this.hemiFilter === 'both' || hemi === 'center' || hemi === this.hemiFilter;
      dMesh.visible = showCavDecor && hemiOk;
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
      const keepTransparent = Boolean(mesh.userData.keepTransparent);

      if (isSelected) {
        mat.color.copy(mesh.userData.baseColor).lerp(new THREE.Color(0xffffff), 0.28);
        mat.emissive.copy(mesh.userData.baseColor);
        mat.emissiveIntensity = keepTransparent ? 0.62 : 0.78;
        if (keepTransparent) {
          mat.transparent = true;
          mat.depthWrite = false;
          mat.opacity = Math.max(mesh.userData.baseOpacity, 0.46);
        } else {
          mat.transparent = false;
          mat.depthWrite = true;
          mat.opacity = 1.0;
        }
      } else if (isHovered) {
        mat.color.copy(mesh.userData.baseColor).lerp(new THREE.Color(0xffffff), 0.16);
        mat.emissive.copy(mesh.userData.baseColor);
        mat.emissiveIntensity = 0.52;
        if (keepTransparent) {
          mat.transparent = true;
          mat.depthWrite = false;
          mat.opacity = Math.max(mesh.userData.baseOpacity, 0.4);
        } else {
          mat.transparent = Boolean(mesh.userData.baseOpacity < 0.99);
          mat.depthWrite = !mat.transparent;
          mat.opacity = Math.max(mesh.userData.baseOpacity, 0.92);
        }
      } else if (hasFocus) {
        mat.color.copy(mesh.userData.baseColor);
        mat.emissive.copy(mesh.userData.baseColor);
        mat.emissiveIntensity = 0.1;
        mat.transparent = true;
        mat.depthWrite = false;
        mat.opacity = keepTransparent ? 0.14 : 0.22;
      } else {
        mat.color.copy(mesh.userData.baseColor);
        mat.emissive.copy(mesh.userData.baseColor);
        mat.emissiveIntensity = mesh.userData.domain === 'nerve' ? 0.2 : 0.24;
        mat.transparent = Boolean(mesh.userData.baseOpacity < 0.99);
        mat.depthWrite = !mat.transparent;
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
    for (const dMesh of this.cavernousDecorMeshes) {
      dMesh.geometry.dispose();
      dMesh.material.dispose();
    }
    for (const p of this.particles) {
      p.mesh.geometry.dispose();
      p.mesh.material.dispose();
    }
    this.group.clear();
  }
}
