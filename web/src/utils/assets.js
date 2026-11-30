/**
 * Resolve public asset URLs relative to Vite's `import.meta.env.BASE_URL`
 * so GitHub Pages deployments work under any subpath without leading `/`.
 * @param {string} relPath
 * @returns {string}
 */
export function resolveAsset(relPath) {
  const base = import.meta.env.BASE_URL || './';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const cleanRel = relPath.replace(/^\/+/, '');
  return `${normalizedBase}${cleanRel}`;
}
