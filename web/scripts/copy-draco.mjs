import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const webRoot = path.resolve(__dirname, '..');

const candidates = [
  path.join(webRoot, 'node_modules', 'three', 'examples', 'jsm', 'libs', 'draco', 'gltf'),
  path.join(webRoot, 'node_modules', 'three', 'examples', 'jsm', 'libs', 'draco'),
];

const sourceDir = candidates.find((dir) => fs.existsSync(path.join(dir, 'draco_decoder.wasm')));
if (!sourceDir) {
  throw new Error(
    `Draco decoder directory not found under node_modules/three/examples/jsm/libs/draco. Checked:\n${candidates.join('\n')}`
  );
}

const destDir = path.join(webRoot, 'public', 'draco');
fs.mkdirSync(destDir, { recursive: true });

const requiredFiles = ['draco_decoder.js', 'draco_decoder.wasm', 'draco_wasm_wrapper.js'];
for (const filename of requiredFiles) {
  const src = path.join(sourceDir, filename);
  const dst = path.join(destDir, filename);
  if (!fs.existsSync(src)) {
    throw new Error(`Missing required Draco file: ${src}`);
  }
  fs.copyFileSync(src, dst);
}

console.log(`Copied Draco decoders (${requiredFiles.join(', ')}) to ${destDir}`);
