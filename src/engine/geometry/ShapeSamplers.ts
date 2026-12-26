import type { GeometricPrimitive } from '../../types/swarm';

/**
 * Deterministic PRNG for clean repeatable point cloud sampling.
 */
function createRng(seed = 1337): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Generates an organic multi-shell Fibonacci sphere with gentle radial undulation.
 */
export function sampleOrganicSphere(
  count: number,
  radius = 2.05,
  time = 0,
  targetOut?: Float32Array,
): Float32Array {
  const out = targetOut && targetOut.length >= count * 3
    ? targetOut
    : new Float32Array(count * 3);

  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const t = i / Math.max(1, count - 1);
    const y = 1 - t * 2;
    const ringR = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * i;

    // 78% outer shell, 22% subtle inner core for volumetric density
    const shell = i % 5 === 0 ? 0.58 + 0.34 * ((i * 73) % 100) / 100 : 1.0;
    const wave =
      1.0 +
      0.08 * Math.sin(y * 4.5 + time * 1.1) * Math.cos(theta * 3.0 - time * 0.7) +
      0.04 * Math.sin(theta * 6.0 + y * 5.0 + time * 1.6);

    const r = radius * shell * wave;
    const i3 = i * 3;
    out[i3] = Math.cos(theta) * ringR * r;
    out[i3 + 1] = y * r;
    out[i3 + 2] = Math.sin(theta) * ringR * r;
  }

  return out;
}

/**
 * Generates crisp 3D point clouds for all 8 construction geometric building blocks.
 */
export function samplePrimitive(
  shape: GeometricPrimitive,
  count: number,
  scale = 1.65,
  offset: { x: number; y: number; z: number } = { x: 0, y: 0, z: 0 },
): Float32Array {
  const out = new Float32Array(count * 3);
  const rand = createRng(shape.length * 919 + count);
  const ox = offset.x;
  const oy = offset.y;
  const oz = offset.z;

  switch (shape) {
    case 'sphere': {
      const golden = Math.PI * (3 - Math.sqrt(5));
      for (let i = 0; i < count; i++) {
        const y = 1 - (i / Math.max(1, count - 1)) * 2;
        const r = Math.sqrt(Math.max(0, 1 - y * y));
        const theta = golden * i;
        const i3 = i * 3;
        out[i3] = ox + Math.cos(theta) * r * scale;
        out[i3 + 1] = oy + y * scale;
        out[i3 + 2] = oz + Math.sin(theta) * r * scale;
      }
      break;
    }

    case 'cube': {
      const half = scale * 0.82;
      for (let i = 0; i < count; i++) {
        const face = i % 6;
        // Slight edge bias makes wireframe silhouette razor-sharp
        const u = (rand() - 0.5) * 2;
        const v = (rand() - 0.5) * 2;
        const edgeBias = i % 9 === 0 ? (rand() > 0.5 ? 0.99 : -0.99) : u;
        const i3 = i * 3;
        if (face === 0) {
          out[i3] = ox + half;
          out[i3 + 1] = oy + edgeBias * half;
          out[i3 + 2] = oz + v * half;
        } else if (face === 1) {
          out[i3] = ox - half;
          out[i3 + 1] = oy + edgeBias * half;
          out[i3 + 2] = oz + v * half;
        } else if (face === 2) {
          out[i3] = ox + edgeBias * half;
          out[i3 + 1] = oy + half;
          out[i3 + 2] = oz + v * half;
        } else if (face === 3) {
          out[i3] = ox + edgeBias * half;
          out[i3 + 1] = oy - half;
          out[i3 + 2] = oz + v * half;
        } else if (face === 4) {
          out[i3] = ox + edgeBias * half;
          out[i3 + 1] = oy + v * half;
          out[i3 + 2] = oz + half;
        } else {
          out[i3] = ox + edgeBias * half;
          out[i3 + 1] = oy + v * half;
          out[i3 + 2] = oz - half;
        }
      }
      break;
    }

    case 'pyramid': {
      const h = scale * 1.15;
      const base = scale * 0.95;
      const apex = [0, h, 0];
      const corners = [
        [-base, -h * 0.55, -base],
        [base, -h * 0.55, -base],
        [base, -h * 0.55, base],
        [-base, -h * 0.55, base],
      ];
      for (let i = 0; i < count; i++) {
        const i3 = i * 3;
        if (i % 5 === 0) {
          // Square base
          out[i3] = ox + (rand() - 0.5) * 2 * base;
          out[i3 + 1] = oy - h * 0.55;
          out[i3 + 2] = oz + (rand() - 0.5) * 2 * base;
        } else {
          const face = i % 4;
          const a = corners[face];
          const b = corners[(face + 1) % 4];
          let s = Math.sqrt(rand());
          const t = rand();
          if (s < 0.04) s = 0.04;
          const x = (1 - s) * apex[0] + s * ((1 - t) * a[0] + t * b[0]);
          const y = (1 - s) * apex[1] + s * ((1 - t) * a[1] + t * b[1]);
          const z = (1 - s) * apex[2] + s * ((1 - t) * a[2] + t * b[2]);
          out[i3] = ox + x;
          out[i3 + 1] = oy + y;
          out[i3 + 2] = oz + z;
        }
      }
      break;
    }

    case 'cylinder': {
      const r = scale * 0.68;
      const h = scale * 1.65;
      for (let i = 0; i < count; i++) {
        const i3 = i * 3;
        const theta = rand() * Math.PI * 2;
        if (i % 6 === 0) {
          const rr = Math.sqrt(rand()) * r;
          const capY = i % 12 === 0 ? h * 0.5 : -h * 0.5;
          out[i3] = ox + Math.cos(theta) * rr;
          out[i3 + 1] = oy + capY;
          out[i3 + 2] = oz + Math.sin(theta) * rr;
        } else {
          out[i3] = ox + Math.cos(theta) * r;
          out[i3 + 1] = oy + (rand() - 0.5) * h;
          out[i3 + 2] = oz + Math.sin(theta) * r;
        }
      }
      break;
    }

    case 'torus': {
      const majorR = scale * 0.92;
      const minorR = scale * 0.34;
      for (let i = 0; i < count; i++) {
        const u = rand() * Math.PI * 2;
        const v = rand() * Math.PI * 2;
        const c = majorR + minorR * Math.cos(v);
        const i3 = i * 3;
        out[i3] = ox + c * Math.cos(u);
        out[i3 + 1] = oy + minorR * Math.sin(v);
        out[i3 + 2] = oz + c * Math.sin(u);
      }
      break;
    }

    case 'helix': {
      const r = scale * 0.68;
      const height = scale * 2.1;
      const turns = 3.5;
      for (let i = 0; i < count; i++) {
        const strand = i % 2;
        const t = i / Math.max(1, count - 1);
        const angle = t * turns * Math.PI * 2 + strand * Math.PI;
        const jitterR = (rand() - 0.5) * 0.12;
        const i3 = i * 3;
        if (i % 14 === 0) {
          // Cross-rungs linking the double helix
          const lerp = rand() * 2 - 1;
          out[i3] = ox + Math.cos(angle) * r * lerp;
          out[i3 + 1] = oy + (t - 0.5) * height;
          out[i3 + 2] = oz + Math.sin(angle) * r * lerp;
        } else {
          out[i3] = ox + Math.cos(angle) * (r + jitterR);
          out[i3 + 1] = oy + (t - 0.5) * height + (rand() - 0.5) * 0.05;
          out[i3 + 2] = oz + Math.sin(angle) * (r + jitterR);
        }
      }
      break;
    }

    case 'plane': {
      const side = scale * 2.0;
      const grid = Math.ceil(Math.sqrt(count));
      for (let i = 0; i < count; i++) {
        const gx = (i % grid) / Math.max(1, grid - 1) - 0.5;
        const gz = Math.floor(i / grid) / Math.max(1, grid - 1) - 0.5;
        const i3 = i * 3;
        out[i3] = ox + gx * side;
        out[i3 + 1] = oy + (rand() - 0.5) * 0.03;
        out[i3 + 2] = oz + gz * side;
      }
      break;
    }

    case 'wave': {
      const width = scale * 2.35;
      const depth = scale * 1.9;
      const grid = Math.ceil(Math.sqrt(count));
      for (let i = 0; i < count; i++) {
        const u = (i % grid) / Math.max(1, grid - 1) - 0.5;
        const v = Math.floor(i / grid) / Math.max(1, grid - 1) - 0.5;
        const x = u * width;
        const z = v * depth;
        const y =
          Math.sin(x * 1.9) * Math.cos(z * 1.7) * scale * 0.38 +
          Math.sin((x + z) * 1.3) * scale * 0.16;
        const i3 = i * 3;
        out[i3] = ox + x;
        out[i3 + 1] = oy + y;
        out[i3 + 2] = oz + z;
      }
      break;
    }
  }

  return out;
}
