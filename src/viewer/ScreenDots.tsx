import { useMemo } from 'react';
import * as THREE from 'three';
import type { Vec3 } from '../domain/types';

// Puntos de tamaño fijo en pantalla (no crecen al acercar la cámara), siempre visibles.

let disc: THREE.Texture | null = null;
function discTexture() {
  if (disc) return disc;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(32, 32, 26, 0, Math.PI * 2);
  g.fill();
  // borde oscuro para que se vea sobre fondos claros
  g.lineWidth = 7;
  g.strokeStyle = 'rgba(0,0,0,0.85)';
  g.stroke();
  disc = new THREE.CanvasTexture(c);
  return disc;
}

export default function ScreenDots({ points, color, size = 6, opacity = 1, order = 9 }: { points: Vec3[]; color: string; size?: number; opacity?: number; order?: number }) {
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3));
    return g;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(points)]);
  if (!points.length) return null;
  return (
    <points geometry={geo} raycast={() => null} userData={{ noPick: true }} renderOrder={order}>
      <pointsMaterial color={color} size={size} sizeAttenuation={false} map={discTexture()} transparent opacity={opacity} alphaTest={0.2} depthTest={false} depthWrite={false} />
    </points>
  );
}
