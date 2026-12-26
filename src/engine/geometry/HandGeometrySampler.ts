import type { NormalizedLandmark, TrackedHand } from '../../types/tracking';

/** Canonical MediaPipe 21-landmark bone pairs */
export const HAND_BONE_CONNECTIONS: ReadonlyArray<[number, number, number]> = [
  // [startIdx, endIdx, radius]
  // Thumb
  [0, 1, 0.14],
  [1, 2, 0.12],
  [2, 3, 0.10],
  [3, 4, 0.08],
  // Index
  [0, 5, 0.13],
  [5, 6, 0.10],
  [6, 7, 0.085],
  [7, 8, 0.072],
  // Middle
  [0, 9, 0.13],
  [9, 10, 0.105],
  [10, 11, 0.088],
  [11, 12, 0.074],
  // Ring
  [0, 13, 0.125],
  [13, 14, 0.098],
  [14, 15, 0.082],
  [15, 16, 0.07],
  // Pinky
  [0, 17, 0.115],
  [17, 18, 0.088],
  [18, 19, 0.074],
  [19, 20, 0.064],
  // Palm arch
  [5, 9, 0.11],
  [9, 13, 0.11],
  [13, 17, 0.10],
  [1, 5, 0.12],
];

const PALM_TRIANGLES: ReadonlyArray<[number, number, number]> = [
  [0, 1, 5],
  [0, 5, 9],
  [0, 9, 13],
  [0, 13, 17],
];

const FINGERTIPS = [4, 8, 12, 16, 20];

/**
 * Generates an animated synthetic 21-landmark hand when no webcam hand is detected
 * so Mirror Mode stays visually compelling even in manual fallback mode.
 */
export function buildSyntheticHandLandmarks(time: number, side: 1 | -1 = 1): NormalizedLandmark[] {
  const flex = 0.25 + 0.25 * Math.sin(time * 1.15);
  const wave = Math.sin(time * 0.7) * 0.04;
  const cx = side * 0.0 + wave;

  const mk = (x: number, y: number, z: number): NormalizedLandmark => ({
    x: cx + x * side,
    y,
    z,
  });

  const c = Math.cos(flex);
  const s = Math.sin(flex);

  return [
    mk(0.0, 0.42, 0.0), // 0 wrist
    // Thumb
    mk(-0.18, 0.30, 0.02),
    mk(-0.32, 0.16, 0.05),
    mk(-0.42, 0.02, 0.09),
    mk(-0.49 + flex * 0.14, -0.09, 0.13 + flex * 0.08),
    // Index
    mk(-0.16, 0.02, 0.0),
    mk(-0.18, -0.18 * c, 0.16 * s),
    mk(-0.19, -0.31 * c, 0.28 * s),
    mk(-0.20, -0.42 * c, 0.38 * s),
    // Middle
    mk(-0.04, 0.0, 0.0),
    mk(-0.04, -0.22 * c, 0.18 * s),
    mk(-0.04, -0.37 * c, 0.31 * s),
    mk(-0.04, -0.49 * c, 0.41 * s),
    // Ring
    mk(0.09, 0.02, 0.0),
    mk(0.10, -0.19 * c, 0.17 * s),
    mk(0.11, -0.33 * c, 0.29 * s),
    mk(0.12, -0.44 * c, 0.38 * s),
    // Pinky
    mk(0.20, 0.08, 0.0),
    mk(0.22, -0.08 * c, 0.14 * s),
    mk(0.24, -0.19 * c, 0.24 * s),
    mk(0.25, -0.28 * c, 0.31 * s),
  ];
}

function mapLandmarkToWorld(
  lm: NormalizedLandmark,
  isNormalizedImage: boolean,
  offsetX: number,
  scale: number,
): [number, number, number] {
  if (isNormalizedImage) {
    return [
      (lm.x - 0.5) * 6.8 + offsetX,
      (0.5 - lm.y) * 5.2,
      -lm.z * 6.0,
    ];
  }
  return [lm.x * scale + offsetX, -lm.y * scale, -lm.z * scale];
}

/**
 * Sample articulated 3D particle geometry for one or two tracked hands.
 */
export function sampleHandsGeometry(
  hands: TrackedHand[],
  count: number,
  time: number,
  outBuffer?: Float32Array,
): Float32Array {
  const out = outBuffer && outBuffer.length >= count * 3
    ? outBuffer
    : new Float32Array(count * 3);

  const liveHands = hands.filter((h) => !h.isSimulated && h.landmarks.length === 21);

  if (liveHands.length === 0) {
    const synth = buildSyntheticHandLandmarks(time, 1);
    sampleSingleHand(synth, false, 0, 3.3, count, 0, time, out);
    return out;
  }

  const perHand = Math.floor(count / liveHands.length);
  let cursor = 0;
  for (let h = 0; h < liveHands.length; h++) {
    const hand = liveHands[h];
    const handCount = h === liveHands.length - 1 ? count - cursor : perHand;
    sampleSingleHand(
      hand.landmarks,
      true,
      0,
      3.2,
      handCount,
      cursor,
      time,
      out,
    );
    cursor += handCount;
  }

  return out;
}

function sampleSingleHand(
  landmarks: NormalizedLandmark[],
  isImageSpace: boolean,
  offsetX: number,
  scale: number,
  count: number,
  startOffset: number,
  time: number,
  out: Float32Array,
): void {
  // Pre-transform 21 landmarks
  const pts: Array<[number, number, number]> = new Array(21);
  for (let i = 0; i < 21; i++) {
    pts[i] = mapLandmarkToWorld(landmarks[i], isImageSpace, offsetX, scale);
  }

  const boneCount = Math.floor(count * 0.68);
  const palmCount = Math.floor(count * 0.22);
  const tipCount = count - boneCount - palmCount;

  // Deterministic pseudo-random per particle index
  const hash = (n: number) => {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
  };

  let idx = startOffset;

  // 1. Cylindrical bone segments
  for (let i = 0; i < boneCount; i++) {
    const [aIdx, bIdx, radius] = HAND_BONE_CONNECTIONS[i % HAND_BONE_CONNECTIONS.length];
    const a = pts[aIdx];
    const b = pts[bIdx];
    const t = hash(i * 3.1 + 1.0);
    const angle = hash(i * 5.7 + 2.3) * Math.PI * 2 + time * 0.35;
    const taper = 1.0 - t * 0.18;
    const r = radius * taper * (0.7 + 0.35 * hash(i * 1.9));

    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const dz = b[2] - a[2];
    const len = Math.hypot(dx, dy, dz) + 1e-5;
    const ux = dx / len;
    const uy = dy / len;
    const uz = dz / len;

    // Build orthonormal basis (p, q) perpendicular to bone vector u
    const refX = Math.abs(uy) < 0.9 ? 0 : 1;
    const refY = Math.abs(uy) < 0.9 ? 1 : 0;
    const refZ = 0;
    let px = uy * refZ - uz * refY;
    let py = uz * refX - ux * refZ;
    let pz = ux * refY - uy * refX;
    const pLen = Math.hypot(px, py, pz) + 1e-5;
    px /= pLen;
    py /= pLen;
    pz /= pLen;
    const qx = uy * pz - uz * py;
    const qy = uz * px - ux * pz;
    const qz = ux * py - uy * px;

    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    const i3 = idx * 3;
    out[i3] = a[0] + dx * t + (px * ca + qx * sa) * r;
    out[i3 + 1] = a[1] + dy * t + (py * ca + qy * sa) * r;
    out[i3 + 2] = a[2] + dz * t + (pz * ca + qz * sa) * r;
    idx++;
  }

  // 2. Palm surface triangles
  for (let i = 0; i < palmCount; i++) {
    const [ia, ib, ic] = PALM_TRIANGLES[i % PALM_TRIANGLES.length];
    const a = pts[ia];
    const b = pts[ib];
    const c = pts[ic];
    let u = hash(i * 4.3 + 11.0);
    let v = hash(i * 7.1 + 17.0);
    if (u + v > 1) {
      u = 1 - u;
      v = 1 - v;
    }
    const w = 1 - u - v;
    const thickness = (hash(i * 2.9) - 0.5) * 0.18;
    const i3 = idx * 3;
    out[i3] = a[0] * w + b[0] * u + c[0] * v;
    out[i3 + 1] = a[1] * w + b[1] * u + c[1] * v;
    out[i3 + 2] = a[2] * w + b[2] * u + c[2] * v + thickness;
    idx++;
  }

  // 3. Dense luminous fingertip caps
  for (let i = 0; i < tipCount; i++) {
    const tip = pts[FINGERTIPS[i % FINGERTIPS.length]];
    const theta = hash(i * 8.3 + 23.0) * Math.PI * 2;
    const phi = Math.acos(2 * hash(i * 6.1 + 31.0) - 1);
    const r = 0.04 + 0.08 * hash(i * 3.7);
    const i3 = idx * 3;
    out[i3] = tip[0] + Math.sin(phi) * Math.cos(theta) * r;
    out[i3 + 1] = tip[1] + Math.sin(phi) * Math.sin(theta) * r;
    out[i3 + 2] = tip[2] + Math.cos(phi) * r;
    idx++;
  }
}
