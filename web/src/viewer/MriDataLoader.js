import * as THREE from 'three';
import { resolveAsset } from '../utils/assets.js';

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load MRI image: ${url}`));
    img.src = url;
  });
}

/**
 * Lazy-loading cached asset loader for MNI152 2009c T1/T2 MRI sprite sheets,
 * segmentation masks, and Three.js textures. Uses import.meta.env.BASE_URL exclusively.
 */
class MriDataLoader {
  constructor() {
    this.metaPromise = null;
    this.meta = null;
    this.sheetPromises = new Map();
    this.textures = new Map();
    this.segPixels = new Map();
  }

  async getMeta() {
    if (this.meta) return this.meta;
    if (!this.metaPromise) {
      this.metaPromise = fetch(resolveAsset('mri/mri_meta.json')).then((resp) => {
        if (!resp.ok) throw new Error(`Failed to load mri_meta.json (${resp.status})`);
        return resp.json();
      });
    }
    this.meta = await this.metaPromise;
    return this.meta;
  }

  getPageAndLocalIndex(planeMeta, sliceIndex) {
    const perSheet = planeMeta?.tiles_per_sheet || planeMeta?.slices_mm?.length || 1;
    const safeIdx = Math.max(0, sliceIndex);
    return {
      pageIndex: Math.floor(safeIdx / perSheet),
      localIndex: safeIdx % perSheet,
    };
  }

  async getSheetImage(modality, plane, pageIndex = 0) {
    const meta = await this.getMeta();
    const planeMeta = meta.planes?.[plane];
    if (!planeMeta) throw new Error(`Unknown MRI plane: ${plane}`);
    const entry = planeMeta.files?.[modality];
    if (!entry) throw new Error(`Unknown MRI modality "${modality}" for plane "${plane}"`);

    const isPaged = Array.isArray(entry);
    const resolvedPage = isPaged ? pageIndex : 0;
    const filename = isPaged ? entry[resolvedPage] : entry;
    if (!filename) {
      throw new Error(`Missing MRI page ${resolvedPage} for "${modality}" on "${plane}"`);
    }

    const key = `${modality}:${plane}:${resolvedPage}`;
    if (!this.sheetPromises.has(key)) {
      this.sheetPromises.set(key, loadImage(resolveAsset(`mri/${filename}`)));
    }
    return this.sheetPromises.get(key);
  }

  async getTexture(modality, plane, pageIndex = 0) {
    const key = `${modality}:${plane}:${pageIndex}`;
    if (this.textures.has(key)) return this.textures.get(key);

    const img = await this.getSheetImage(modality, plane, pageIndex);
    const tex = new THREE.Texture(img);
    tex.flipY = false;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.NoColorSpace;
    tex.needsUpdate = true;

    this.textures.set(key, tex);
    return tex;
  }

  async getSegmentationData(plane, sheetKey = 'seg') {
    const cacheKey = `${sheetKey}:${plane}`;
    if (this.segPixels.has(cacheKey)) return this.segPixels.get(cacheKey);
    const meta = await this.getMeta();
    if (!meta.planes?.[plane]?.files?.[sheetKey]) return null;
    const img = await this.getSheetImage(sheetKey, plane);
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const result = {
      width: canvas.width,
      height: canvas.height,
      data: imageData.data,
    };
    this.segPixels.set(cacheKey, result);
    return result;
  }

  async getSegmentationSheets(plane) {
    const [seg, seg_morpho] = await Promise.all([
      this.getSegmentationData(plane, 'seg'),
      this.getSegmentationData(plane, 'seg_morpho'),
    ]);
    return { seg, seg_morpho };
  }

  disposeTextures() {
    for (const tex of this.textures.values()) {
      tex.dispose();
    }
    this.textures.clear();
  }
}

export const mriDataLoader = new MriDataLoader();
