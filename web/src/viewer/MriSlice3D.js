import * as THREE from 'three';

/**
 * Renders both:
 * 1) The 3D textured MRI slice plane (`Sobreposição 3D` mode) inside `brainRootGroup`
 *    at renderOrder = 0.75 so solid nuclei (0) stay opaque and Fresnel glass (1) remains visible.
 * 2) The thin cyan section frame (`Lado a Lado` mode) showing exact slice position on the 3D brain.
 */
export class MriSlice3D {
  constructor(parentGroup) {
    this.group = new THREE.Group();
    this.group.name = 'mri_slice_3d_group';
    parentGroup.add(this.group);

    this.sliceMesh = null;
    this.guideGroup = new THREE.Group();
    this.guideGroup.visible = false;
    this.group.add(this.guideGroup);

    this._initSliceMesh();
    this._initGuideFrame();
  }

  _initSliceMesh() {
    const geo = new THREE.PlaneGeometry(1, 1);
    this.sliceMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: null },
        uGrid: { value: new THREE.Vector2(1, 1) },
        uTile: { value: new THREE.Vector2(0, 0) },
        uOpacity: { value: 0.85 },
        uBrightness: { value: 1.0 },
        uContrast: { value: 1.0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform vec2 uGrid;
        uniform vec2 uTile;
        uniform float uOpacity;
        uniform float uBrightness;
        uniform float uContrast;
        varying vec2 vUv;

        void main() {
          vec2 localUv = vec2(clamp(vUv.x, 0.002, 0.998), clamp(1.0 - vUv.y, 0.002, 0.998));
          vec2 uv = (uTile + localUv) / uGrid;
          float raw = texture2D(uMap, uv).r;

          // Discard air/background outside the intracranial mask
          if (raw < 0.018) discard;

          float val = (raw - 0.5) * uContrast + 0.5;
          val = clamp(val * uBrightness, 0.0, 1.0);

          gl_FragColor = vec4(vec3(val), uOpacity);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    this.sliceMesh = new THREE.Mesh(geo, this.sliceMaterial);
    this.sliceMesh.renderOrder = 0.75;
    this.sliceMesh.visible = false;
    this.group.add(this.sliceMesh);
  }

  _initGuideFrame() {
    const borderPts = [
      new THREE.Vector3(-0.5, -0.5, 0),
      new THREE.Vector3(0.5, -0.5, 0),
      new THREE.Vector3(0.5, 0.5, 0),
      new THREE.Vector3(-0.5, 0.5, 0),
    ];
    const lineGeo = new THREE.BufferGeometry().setFromPoints(borderPts);
    const lineMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    const borderLine = new THREE.LineLoop(lineGeo, lineMat);
    borderLine.renderOrder = 1.2;

    const veilGeo = new THREE.PlaneGeometry(1, 1);
    const veilMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.06,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const veilMesh = new THREE.Mesh(veilGeo, veilMat);
    veilMesh.renderOrder = 1.15;

    this.guideGroup.add(veilMesh);
    this.guideGroup.add(borderLine);
  }

  _positionTransform(obj, plane, planeMeta, sliceMm) {
    const [cx, cy] = planeMeta.center_ras;
    obj.position.set(0, 0, 0);
    obj.quaternion.identity();
    obj.scale.set(planeMeta.phys_w, planeMeta.phys_h, 1);

    if (plane === 'axial') {
      obj.position.set(cx, cy, sliceMm);
    } else if (plane === 'coronal') {
      obj.position.set(cx, sliceMm, cy);
      obj.rotation.x = Math.PI / 2;
    } else if (plane === 'sagittal') {
      obj.position.set(sliceMm, cx, cy);
      const m = new THREE.Matrix4().makeBasis(
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(0, 0, 1),
        new THREE.Vector3(1, 0, 0)
      );
      obj.quaternion.setFromRotationMatrix(m);
    }
  }

  hideAll() {
    this.sliceMesh.visible = false;
    this.guideGroup.visible = false;
  }

  update({
    visibleMode, // 'off' | 'overlay' | 'guide'
    plane,
    planeMeta,
    sliceIndex,
    localIndex = null,
    sliceMm,
    texture,
    opacity = 0.85,
    brightness = 1.0,
    contrast = 1.0,
  }) {
    if (visibleMode === 'off' || !planeMeta) {
      this.hideAll();
      return;
    }

    if (visibleMode === 'guide') {
      this.sliceMesh.visible = false;
      this.guideGroup.visible = true;
      this._positionTransform(this.guideGroup, plane, planeMeta, sliceMm);
      return;
    }

    // 'overlay' mode
    this.guideGroup.visible = false;
    if (!texture) {
      this.sliceMesh.visible = false;
      return;
    }

    const tileIdx = localIndex ?? sliceIndex;
    const col = tileIdx % planeMeta.cols;
    const row = Math.floor(tileIdx / planeMeta.cols);

    this.sliceMaterial.uniforms.uMap.value = texture;
    this.sliceMaterial.uniforms.uGrid.value.set(planeMeta.cols, planeMeta.rows);
    this.sliceMaterial.uniforms.uTile.value.set(col, row);
    this.sliceMaterial.uniforms.uOpacity.value = opacity;
    this.sliceMaterial.uniforms.uBrightness.value = brightness;
    this.sliceMaterial.uniforms.uContrast.value = contrast;

    this._positionTransform(this.sliceMesh, plane, planeMeta, sliceMm);
    this.sliceMesh.visible = true;
  }

  dispose() {
    this.sliceMesh.geometry.dispose();
    this.sliceMaterial.dispose();
    for (const child of this.guideGroup.children) {
      child.geometry.dispose();
      child.material.dispose();
    }
  }
}
