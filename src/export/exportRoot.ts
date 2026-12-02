import type * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';

let root: THREE.Object3D | null = null;
export const setExportRoot = (r: THREE.Object3D | null) => {
  root = r;
};

export function download(name: string, data: BlobPart, mime: string) {
  const blob = new Blob([data], { type: mime });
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
