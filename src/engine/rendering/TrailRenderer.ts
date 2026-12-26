import * as THREE from 'three';
import type { ParticleBuffer } from '../particles/ParticleBuffer';

const MAX_TRAIL_SEGMENTS = 1800;

/**
 * Renders subtle monochrome motion trails for fast-moving microbots using a single LineSegments draw call.
 */
export class TrailRenderer {
  readonly lines: THREE.LineSegments;
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.LineBasicMaterial;

  constructor() {
    this.positions = new Float32Array(MAX_TRAIL_SEGMENTS * 2 * 3);
    this.colors = new Float32Array(MAX_TRAIL_SEGMENTS * 2 * 3);

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    this.geometry.setDrawRange(0, 0);

    this.material = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.lines = new THREE.LineSegments(this.geometry, this.material);
    this.lines.frustumCulled = false;
  }

  update(buffer: ParticleBuffer, enabled: boolean, maxSegments = MAX_TRAIL_SEGMENTS): void {
    this.lines.visible = enabled;
    if (!enabled) return;

    const n = buffer.activeCount;
    const pos = buffer.positions;
    const vel = buffer.velocities;
    const bright = buffer.brightness;

    const limit = Math.min(maxSegments, MAX_TRAIL_SEGMENTS);
    const stride = Math.max(1, Math.floor(n / limit));
    let seg = 0;

    for (let i = 0; i < n && seg < limit; i += stride) {
      const i3 = i * 3;
      const vx = vel[i3];
      const vy = vel[i3 + 1];
      const vz = vel[i3 + 2];
      const speedSq = vx * vx + vy * vy + vz * vz;
      if (speedSq < 0.35) continue;

      const x = pos[i3];
      const y = pos[i3 + 1];
      const z = pos[i3 + 2];
      const tailLen = Math.min(0.45, Math.sqrt(speedSq) * 0.065);

      const p6 = seg * 6;
      // Head (bright)
      this.positions[p6] = x;
      this.positions[p6 + 1] = y;
      this.positions[p6 + 2] = z;
      // Tail (dim)
      this.positions[p6 + 3] = x - vx * tailLen;
      this.positions[p6 + 4] = y - vy * tailLen;
      this.positions[p6 + 5] = z - vz * tailLen;

      const headLum = Math.min(0.85, bright[i] * 0.72);
      this.colors[p6] = headLum;
      this.colors[p6 + 1] = headLum;
      this.colors[p6 + 2] = headLum;
      this.colors[p6 + 3] = 0;
      this.colors[p6 + 4] = 0;
      this.colors[p6 + 5] = 0;

      seg++;
    }

    this.geometry.setDrawRange(0, seg * 2);
    (this.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
