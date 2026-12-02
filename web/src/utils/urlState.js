const VALID_VIEWS = new Set(['anterolateral', 'frontal', 'left', 'right', 'superior', 'deep']);
const VALID_HEMIS = new Set(['left', 'right', 'both']);
const VALID_LABEL_MODES = new Set(['hidden', 'hover', 'all']);
const VALID_MRI = new Set(['off', 't1', 't2']);
const VALID_MRI_PLANES = new Set(['axial', 'coronal', 'sagittal']);
const VALID_MRI_MODES = new Set(['split', 'overlay']);

/**
 * Parse `#sub=esquizofrenia&view=lateral&hemi=both&labels=all&struct=stn&mri=t1&mriPlane=axial&mriMode=split&mriSlice=0`
 */
export function parseHashState() {
  const raw = (window.location.hash || '').replace(/^#/, '');
  if (!raw) return {};

  const params = new URLSearchParams(raw);
  const state = {};

  const subRaw = params.get('sub');
  if (subRaw === 'antissocial') {
    state.sub = 'outros_tp';
    state.tp = 'antissocial';
  } else if (subRaw) {
    state.sub = subRaw;
  }

  const tp = params.get('tp');
  if (tp && !state.tp) state.tp = tp;

  const viewRaw = params.get('view');
  if (viewRaw) {
    const normalizedView = viewRaw === 'lateral' ? 'left' : viewRaw;
    if (VALID_VIEWS.has(normalizedView)) state.view = normalizedView;
  }

  const hemi = params.get('hemi');
  if (hemi && VALID_HEMIS.has(hemi)) state.hemi = hemi;

  const labels = params.get('labels');
  if (labels && VALID_LABEL_MODES.has(labels)) state.labels = labels;

  const struct = params.get('struct');
  if (struct) state.struct = struct;

  const drug = params.get('drug');
  if (drug) state.drug = drug;

  const mri = params.get('mri');
  if (mri && VALID_MRI.has(mri)) state.mri = mri;

  const mriPlane = params.get('mriPlane');
  if (mriPlane && VALID_MRI_PLANES.has(mriPlane)) state.mriPlane = mriPlane;

  const mriMode = params.get('mriMode');
  if (mriMode && VALID_MRI_MODES.has(mriMode)) state.mriMode = mriMode;

  const mriSlice = params.get('mriSlice');
  if (mriSlice !== null && !Number.isNaN(Number(mriSlice))) {
    state.mriSlice = Math.round(Number(mriSlice));
  }

  state.ventriclesOnly = params.get('ventricles') === '1';

  return state;
}

/**
 * Write viewer state to URL hash cleanly without adding browser history noise.
 */
export function writeHashState({
  sub,
  view,
  hemi,
  labels,
  struct,
  drug,
  mri,
  mriPlane,
  mriMode,
  mriSlice,
  ventriclesOnly,
}) {
  const params = new URLSearchParams();
  params.set('sub', sub || 'free');
  if ((!sub || sub === 'free') && ventriclesOnly) {
    params.set('ventricles', '1');
  }
  if (sub && sub !== 'free' && drug) {
    params.set('drug', drug);
  }
  if (view && VALID_VIEWS.has(view)) {
    params.set('view', view === 'left' ? 'lateral' : view);
  }
  if (hemi && VALID_HEMIS.has(hemi)) {
    params.set('hemi', hemi);
  }
  if (labels && VALID_LABEL_MODES.has(labels)) {
    params.set('labels', labels);
  }
  if (struct) {
    params.set('struct', struct);
  }

  params.set('mri', mri && VALID_MRI.has(mri) ? mri : 'off');
  if (mri && mri !== 'off') {
    if (mriPlane && VALID_MRI_PLANES.has(mriPlane)) params.set('mriPlane', mriPlane);
    if (mriMode && VALID_MRI_MODES.has(mriMode)) params.set('mriMode', mriMode);
    if (typeof mriSlice === 'number' && !Number.isNaN(mriSlice)) {
      params.set('mriSlice', String(Math.round(mriSlice)));
    }
  }

  const nextHash = `#${params.toString()}`;
  if (window.location.hash !== nextHash) {
    window.history.replaceState(null, '', nextHash);
  }
}
