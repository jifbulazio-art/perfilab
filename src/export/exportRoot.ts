import { toast } from '../ui/widgets';
import type * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';

let root: THREE.Object3D | null = null;
export const setExportRoot = (r: THREE.Object3D | null) => {
  root = r;
};

type DownloadsNs = { save: (r: { filename: string; data: Blob }) => Promise<unknown> } | null;
const hostClaude = (window as unknown as { claude?: { use: (n: string) => Promise<unknown> } }).claude;
let hosted: Promise<DownloadsNs> | null = hostClaude ? (hostClaude.use('downloads') as Promise<DownloadsNs>) : null;
const HOSTED_EXT = ['pdf', 'svg', 'csv', 'json', 'txt'];

/** Descarga un archivo. En la versión alojada en claude.ai usa la capacidad
 *  "downloads" (sólo algunos formatos); localmente, un enlace normal. */
export function download(name: string, data: BlobPart, mime: string) {
  const blob = new Blob([data], { type: mime });
  if (hosted) {
    const ext = name.split('.').pop()!.toLowerCase();
    hosted.then((ns) => {
      if (!ns) {
        hosted = null;
        return download(name, data, mime);
      }
      if (!HOSTED_EXT.includes(ext)) {
        toast(`El formato .${ext} no puede descargarse en la versión alojada. Ejecutá la app localmente (npm run dev) para exportarlo.`);
        return;
      }
      ns.save({ filename: name.replace(/[\\/:*?"<>|]/g, '-'), data: blob }).catch((e: { code?: string }) => e?.code !== 'declined' && toast(`No se pudo descargar (${e?.code ?? 'error'})`));
    });
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/** Exporta la geometría tal como se ve en el visor (unidades: mm). */
export async function export3D(format: 'glb' | 'stl' | 'obj', baseName: string): Promise<string | null> {
  if (!root) return 'El visor 3D no está activo: abrí la vista Diseño antes de exportar.';
  root.updateMatrixWorld(true);
  if (format === 'glb') {
    const ex = new GLTFExporter();
    const res = await ex.parseAsync(root, { binary: true });
    download(`${baseName}.glb`, res as ArrayBuffer, 'model/gltf-binary');
  } else if (format === 'stl') {
    const ex = new STLExporter();
    const res = ex.parse(root, { binary: true }) as DataView;
    download(`${baseName}.stl`, res.buffer as ArrayBuffer, 'model/stl');
  } else {
    const ex = new OBJExporter();
    download(`${baseName}.obj`, ex.parse(root), 'text/plain');
  }
  return null;
}
