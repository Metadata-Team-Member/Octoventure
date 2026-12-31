// Build-time, lossless shrinking of the embedded 3D models.
//
// The source .glb files in src/assets/models are never modified. Before Vite bundles the game,
// every model is rewritten with EXT_meshopt_compression (meshoptimizer, MIT) into
// node_modules/.cache/octoventure-models, and the Vite plugin below points the build at those copies.
//
// The compression is lossless on purpose: no quantization, no meshopt filters (which would
// re-encode normals to 8-bit octahedral and animation curves with exponential filters), no pruning,
// no deduplication and no reordering. Vertex data, normals, colours, UVs, skin weights, animations,
// node and material names all decode to exactly the same values as the source files, so the game
// looks and plays the same. Only the bytes on disk change.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const ROOT = resolve(here, '..');
export const SOURCE_DIR = join(ROOT, 'src/assets/models');
export const CACHE_DIR = join(ROOT, 'node_modules/.cache/octoventure-models');
const VERSION = 'lossless-meshopt-v1';

let pending = null;

async function compressAll() {
  const { NodeIO } = await import('@gltf-transform/core');
  const { ALL_EXTENSIONS, EXTMeshoptCompression } = await import('@gltf-transform/extensions');
  const { MeshoptEncoder, MeshoptDecoder } = await import('meshoptimizer');
  await MeshoptEncoder.ready;
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
  mkdirSync(CACHE_DIR, { recursive: true });
  let built = 0, reused = 0, srcBytes = 0, outBytes = 0;
  for (const name of readdirSync(SOURCE_DIR).filter((f) => f.endsWith('.glb')).sort()) {
    const src = readFileSync(join(SOURCE_DIR, name));
    const hash = createHash('sha256').update(VERSION).update(src).digest('hex').slice(0, 16);
    const out = join(CACHE_DIR, name);
    const stamp = out + '.sha';
    srcBytes += src.length;
    if (existsSync(out) && existsSync(stamp) && readFileSync(stamp, 'utf8') === hash) { reused++; outBytes += statSync(out).size; continue; }
    const doc = await io.read(join(SOURCE_DIR, name));
    // QUANTIZE method = no lossy filters; nothing was quantized beforehand, so the data is unchanged.
    doc.createExtension(EXTMeshoptCompression).setRequired(true)
      .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
    let bytes = Buffer.from(await io.writeBinary(doc));
    // Never ship a "compressed" copy that is not smaller.
    if (bytes.length >= src.length) bytes = src;
    writeFileSync(out, bytes);
    writeFileSync(stamp, hash);
    built++; outBytes += bytes.length;
  }
  return { built, reused, srcBytes, outBytes };
}

/** Compress all models (cached by content hash). Safe to call many times. */
export function optimizeModels() {
  pending ??= compressAll();
  return pending;
}

/** Vite plugin: build the compressed copies first, then serve them wherever a source .glb is imported. */
export function optimizeModelsPlugin() {
  return {
    name: 'octoventure-optimize-models',
    enforce: 'pre',
    async buildStart() {
      const r = await optimizeModels();
      console.log('models: ' + r.built + ' compressed, ' + r.reused + ' cached, ' + (r.srcBytes / 1e6).toFixed(2) + ' MB -> ' + (r.outBytes / 1e6).toFixed(2) + ' MB');
    },
    async resolveId(source, importer) {
      if (!source.split('?')[0].endsWith('.glb')) return null;
      const hit = await this.resolve(source, importer, { skipSelf: true });
      if (!hit) return null;
      const clean = hit.id.split('?')[0];
      if (!clean.startsWith(SOURCE_DIR + '/')) return null;
      const target = join(CACHE_DIR, clean.slice(SOURCE_DIR.length + 1));
      if (!existsSync(target)) return null;
      const query = hit.id.includes('?') ? hit.id.slice(hit.id.indexOf('?')) : '';
      return target + query;
    },
  };
}
