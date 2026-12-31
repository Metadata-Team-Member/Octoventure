// GLTFLoader with the meshopt decoder attached. The production build stores the embedded models
// with EXT_meshopt_compression (lossless); the decoder is bundled into the single file, so nothing
// is fetched from the network. Uncompressed models (Node tests) load exactly as before.
import { GLTFLoader as BaseGLTFLoader } from '../../node_modules/three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export class GLTFLoader extends BaseGLTFLoader {
  constructor(manager) {
    super(manager);
    this.setMeshoptDecoder(MeshoptDecoder);
  }
}
