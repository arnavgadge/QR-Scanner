// Bundles the Electron main process and preload script (TypeScript, plus the shared pure modules
// from ../web/src) into build/. Native and Electron modules stay external.
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { build } from 'esbuild';

const common = {
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'cjs',
  sourcemap: true,
  logLevel: 'info',
  // Shared modules from the web app read Vite's import.meta.env; in the main process it is a
  // production build with no overrides (label size etc. fall back to their defaults).
  define: { 'import.meta.env': JSON.stringify({ DEV: false, PROD: true, MODE: 'production' }) },
  external: ['electron', 'better-sqlite3', 'onnxruntime-node', 'bufferutil', 'utf-8-validate'],
};

await build({ ...common, entryPoints: ['src/main/main.ts'], outfile: 'build/main/main.cjs' });
await build({
  ...common,
  entryPoints: ['src/preload/preload.ts'],
  outfile: 'build/main/preload.cjs',
});

mkdirSync('build', { recursive: true });
copyFileSync('build-resources/icon.png', 'build/icon.png');

// The camera reader's recognition model (ONNX, ~22 MB) and its character list (dict.txt) are not
// in git (see .gitignore). Take them from the ML folder, or from VICIMUS_OCR_MODEL (a folder
// holding rec.onnx and dict.txt; CI downloads them from the model release). Without the model the
// app still builds and runs; the "Scan with camera" button is simply not offered (and
// verify:bundle fails, so no installer is made without it).
const modelDir = process.env.VICIMUS_OCR_MODEL ?? '../../ml/models/run2_epoch09';
mkdirSync('build/ocr', { recursive: true });
if (existsSync(`${modelDir}/rec.onnx`)) {
  // The model's characters must be exactly the app's CHARSET (src/ocr/recognizer.ts), the same
  // check as dictionaryMatches() there: a retrained model with another alphabet fails the build.
  const charset = /export const CHARSET = '([^']+)'/.exec(
    readFileSync('src/ocr/recognizer.ts', 'utf8'),
  )?.[1];
  if (!charset) throw new Error('CHARSET not found in src/ocr/recognizer.ts');
  if (!existsSync(`${modelDir}/dict.txt`)) {
    throw new Error(`${modelDir}/dict.txt is missing: it must be shipped with rec.onnx`);
  }
  const lines = readFileSync(`${modelDir}/dict.txt`, 'utf8').replace(/\r/g, '').split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  if (lines.join('') !== charset || !lines.every((l) => l.length === 1)) {
    throw new Error(`${modelDir}/dict.txt does not match the app's characters ${charset}`);
  }
  copyFileSync(`${modelDir}/rec.onnx`, 'build/ocr/rec.onnx');
  copyFileSync(`${modelDir}/dict.txt`, 'build/ocr/dict.txt');
  console.log(`camera model: ${modelDir}/rec.onnx (+ dict.txt, ${charset.length} characters)`);
} else {
  console.warn(`camera model not found in ${modelDir}: camera reading will be unavailable`);
}
