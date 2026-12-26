import { FilesetResolver, HandLandmarker, type NormalizedLandmark as MpLandmark } from '@mediapipe/tasks-vision';
import type { Handedness, NormalizedLandmark, TrackedHand } from '../types/tracking';
import type { CameraDeviceInfo } from '../stores/useSwarmStore';

const MEDIAPIPE_VERSION = '0.10.35';
const WASM_CDN = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`;
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

interface HandFilterState {
  landmarks: NormalizedLandmark[];
  worldPos: { x: number; y: number; z: number };
  wristRoll: number;
  lastTimestamp: number;
  initialized: boolean;
}

function dist3(a: NormalizedLandmark, b: NormalizedLandmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

function dist2(a: NormalizedLandmark, b: NormalizedLandmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function unwrapAngle(prev: number, next: number): number {
  let diff = next - prev;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return prev + diff;
}

/**
 * Local-only MediaPipe HandLandmarker wrapper.
 * - Detects up to 2 hands (21 landmarks each)
 * - Runs completely in browser (no footage uploaded or stored)
 * - GPU delegate with automatic CPU fallback
 * - Palm-calibrated relative depth & temporal landmark smoothing
 * - Throttled to ~30 Hz for smooth 60 FPS WebGL rendering
 */
export class HandTracker {
  private landmarker: HandLandmarker | null = null;
  private video: HTMLVideoElement | null = null;
  private stream: MediaStream | null = null;
  private lastVideoTime = -1;
  private lastDetectMs = 0;
  private minDetectIntervalMs = 33; // ~30 Hz default

  private ready = false;
  private initializing = false;
  private mirror = true;
  private calibratedPalmSize = 0.14;
  private lastHands: TrackedHand[] = [];
  private disposed = false;

  private readonly filters: Record<Handedness, HandFilterState> = {
    Left: {
      landmarks: [],
      worldPos: { x: 0, y: 0, z: 0 },
      wristRoll: 0,
      lastTimestamp: 0,
      initialized: false,
    },
    Right: {
      landmarks: [],
      worldPos: { x: 0, y: 0, z: 0 },
      wristRoll: 0,
      lastTimestamp: 0,
      initialized: false,
    },
  };

  setMirror(mirror: boolean): void {
    this.mirror = mirror;
  }

  setDetectInterval(ms: number): void {
    this.minDetectIntervalMs = Math.max(25, Math.min(100, ms));
  }

  setCalibratedPalmSize(size: number): void {
    if (size > 0.04 && size < 0.5) {
      this.calibratedPalmSize = size;
    }
  }

  isReady(): boolean {
    return this.ready;
  }

  getVideoElement(): HTMLVideoElement | null {
    return this.video;
  }

  getLatestHands(): TrackedHand[] {
    return this.lastHands;
  }

  async listCameras(): Promise<CameraDeviceInfo[]> {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices
      .filter((d) => d.kind === 'videoinput')
      .map((d, idx) => ({
        deviceId: d.deviceId,
        label: d.label || `CAMERA ${idx + 1}`,
      }));
  }

  async initialize(deviceId?: string): Promise<CameraDeviceInfo[]> {
    if (this.initializing) return [];
    this.initializing = true;
    this.disposed = false;

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('WEBCAM API UNAVAILABLE');
      }

      // 1. Acquire local webcam stream
      const videoConstraints: MediaTrackConstraints = {
        width: { ideal: 640 },
        height: { ideal: 480 },
        facingMode: 'user',
      };
      if (deviceId) {
        videoConstraints.deviceId = { exact: deviceId };
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: videoConstraints,
        audio: false,
      });

      if (this.disposed) {
        stream.getTracks().forEach((t) => t.stop());
        return [];
      }

      this.stopStream();
      this.stream = stream;

      const video = document.createElement('video');
      video.srcObject = stream;
      video.playsInline = true;
      video.muted = true;
      await video.play();
      this.video = video;

      // 2. Load MediaPipe HandLandmarker (if not yet loaded)
      if (!this.landmarker) {
        const vision = await FilesetResolver.forVisionTasks(WASM_CDN);
        try {
          this.landmarker = await HandLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: MODEL_URL,
              delegate: 'GPU',
            },
            runningMode: 'VIDEO',
            numHands: 2,
            minHandDetectionConfidence: 0.55,
            minHandPresenceConfidence: 0.55,
            minTrackingConfidence: 0.5,
          });
        } catch {
          // Graceful fallback to CPU delegate if WebGL delegate fails
          this.landmarker = await HandLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: MODEL_URL,
              delegate: 'CPU',
            },
            runningMode: 'VIDEO',
            numHands: 2,
            minHandDetectionConfidence: 0.55,
            minHandPresenceConfidence: 0.55,
            minTrackingConfidence: 0.5,
          });
        }
      }

      if (this.disposed) {
        this.dispose();
        return [];
      }

      this.ready = true;
      return await this.listCameras();
    } finally {
      this.initializing = false;
    }
  }

  /**
   * Throttled detection call safe to invoke every animation frame.
   */
  detect(now = performance.now()): TrackedHand[] {
    if (!this.ready || !this.landmarker || !this.video) return this.lastHands;
    if (this.video.readyState < 2) return this.lastHands;

    if (now - this.lastDetectMs < this.minDetectIntervalMs) {
      return this.lastHands;
    }
    if (this.video.currentTime === this.lastVideoTime) {
      return this.lastHands;
    }

    this.lastDetectMs = now;
    this.lastVideoTime = this.video.currentTime;

    let result;
    try {
      result = this.landmarker.detectForVideo(this.video, now);
    } catch {
      return this.lastHands;
    }

    const detected: TrackedHand[] = [];
    const seenSides = new Set<Handedness>();

    for (let i = 0; i < result.landmarks.length; i++) {
      const rawLms = result.landmarks[i];
      const rawWorld = result.worldLandmarks?.[i] ?? rawLms;
      const handednessInfo = result.handednesses?.[i]?.[0];
      let side: Handedness =
        handednessInfo?.categoryName === 'Left' ? 'Left' : 'Right';
      if (this.mirror) {
        side = side === 'Left' ? 'Right' : 'Left';
      }
      if (seenSides.has(side)) {
        side = side === 'Left' ? 'Right' : 'Left';
      }
      seenSides.add(side);

      const confidence = handednessInfo?.score ?? 0.8;
      const hand = this.buildTrackedHand(side, rawLms, rawWorld, confidence, now);
      detected.push(hand);
    }

    // Reset filter state for hands absent from frame
    for (const side of ['Left', 'Right'] as const) {
      if (!seenSides.has(side)) {
        this.filters[side].initialized = false;
      }
    }

    this.lastHands = detected;
    return detected;
  }

  private buildTrackedHand(
    side: Handedness,
    rawLms: MpLandmark[],
    rawWorld: MpLandmark[],
    confidence: number,
    now: number,
  ): TrackedHand {
    const f = this.filters[side];
    const alpha = 0.42;

    // Mirror X when selfie mirror is enabled
    const mirrorLm = (lm: MpLandmark): NormalizedLandmark => ({
      x: this.mirror ? 1 - lm.x : lm.x,
      y: lm.y,
      z: lm.z,
    });

    const smoothed: NormalizedLandmark[] = new Array(21);
    if (!f.initialized || f.landmarks.length !== 21) {
      for (let i = 0; i < 21; i++) {
        smoothed[i] = mirrorLm(rawLms[i]);
      }
    } else {
      for (let i = 0; i < 21; i++) {
        const m = mirrorLm(rawLms[i]);
        const prev = f.landmarks[i];
        // Slight velocity-adaptive smoothing (faster when moving quickly)
        const jump = Math.hypot(m.x - prev.x, m.y - prev.y);
        const k = Math.min(0.82, alpha + jump * 2.2);
        smoothed[i] = {
          x: prev.x + (m.x - prev.x) * k,
          y: prev.y + (m.y - prev.y) * k,
          z: prev.z + (m.z - prev.z) * k,
        };
      }
    }
    f.landmarks = smoothed;

    // Palm reference metrics
    const wrist = smoothed[0];
    const indexMcp = smoothed[5];
    const middleMcp = smoothed[9];
    const ringMcp = smoothed[13];
    const pinkyMcp = smoothed[17];

    const palmCenter = {
      x: (wrist.x + indexMcp.x + middleMcp.x + ringMcp.x + pinkyMcp.x) / 5,
      y: (wrist.y + indexMcp.y + middleMcp.y + ringMcp.y + pinkyMcp.y) / 5,
      z: (wrist.z + indexMcp.z + middleMcp.z + ringMcp.z + pinkyMcp.z) / 5,
    };

    const palmSize = Math.max(0.05, dist2(wrist, middleMcp));

    // Estimate relative Z depth from apparent palm size vs calibrated baseline
    const relDepth = Math.max(
      -2.5,
      Math.min(2.5, ((palmSize - this.calibratedPalmSize) / this.calibratedPalmSize) * 2.6),
    );

    const worldPos = {
      x: (palmCenter.x - 0.5) * 6.8,
      y: (0.5 - palmCenter.y) * 5.0,
      z: relDepth,
    };

    const dt = f.initialized ? Math.max(0.016, Math.min(0.12, (now - f.lastTimestamp) / 1000)) : 0.033;
    const vx = f.initialized ? (worldPos.x - f.worldPos.x) / dt : 0;
    const vy = f.initialized ? (worldPos.y - f.worldPos.y) / dt : 0;
    const vz = f.initialized ? (worldPos.z - f.worldPos.z) / dt : 0;
    const speed = Math.hypot(vx, vy, vz);

    // Palm normal via cross product (indexMcp - wrist) x (pinkyMcp - wrist)
    const v1x = indexMcp.x - wrist.x;
    const v1y = indexMcp.y - wrist.y;
    const v1z = indexMcp.z - wrist.z;
    const v2x = pinkyMcp.x - wrist.x;
    const v2y = pinkyMcp.y - wrist.y;
    const v2z = pinkyMcp.z - wrist.z;
    let nx = v1y * v2z - v1z * v2y;
    let ny = v1z * v2x - v1x * v2z;
    let nz = v1x * v2y - v1y * v2x;
    const nLen = Math.hypot(nx, ny, nz) || 1;
    nx /= nLen;
    ny /= nLen;
    nz /= nLen;

    // Wrist roll angle from knuckles axis (indexMcp -> pinkyMcp)
    const rawRoll = Math.atan2(pinkyMcp.y - indexMcp.y, pinkyMcp.x - indexMcp.x);
    const unwrappedRoll = f.initialized ? unwrapAngle(f.wristRoll, rawRoll) : rawRoll;
    const wristRollVelocity = f.initialized ? (unwrappedRoll - f.wristRoll) / dt : 0;

    // Finger extension ratios (0..1) using tip-to-wrist vs mcp-to-wrist normalized lengths
    const fingerExt = (tipIdx: number, pipIdx: number, mcpIdx: number): number => {
      const tipD = dist3(smoothed[tipIdx], wrist);
      const pipD = dist3(smoothed[pipIdx], wrist);
      const mcpD = dist3(smoothed[mcpIdx], wrist);
      const span = Math.max(0.01, (pipD + mcpD) * 0.65);
      return Math.max(0, Math.min(1, (tipD / span - 0.62) / 0.85));
    };

    const thumbExt = Math.max(
      0,
      Math.min(1, (dist2(smoothed[4], pinkyMcp) / palmSize - 0.65) / 0.72),
    );
    const fingerExtensions: [number, number, number, number, number] = [
      thumbExt,
      fingerExt(8, 6, 5),
      fingerExt(12, 10, 9),
      fingerExt(16, 14, 13),
      fingerExt(20, 18, 17),
    ];

    const pinchDistance = dist2(smoothed[4], smoothed[8]) / palmSize;
    const pinchMid = {
      x: (smoothed[4].x + smoothed[8].x) * 0.5,
      y: (smoothed[4].y + smoothed[8].y) * 0.5,
    };
    const pinchPosition = {
      x: (pinchMid.x - 0.5) * 6.8,
      y: (0.5 - pinchMid.y) * 5.0,
      z: relDepth,
    };

    const indexTipPosition = {
      x: (smoothed[8].x - 0.5) * 6.8,
      y: (0.5 - smoothed[8].y) * 5.0,
      z: relDepth,
    };

    f.worldPos = worldPos;
    f.wristRoll = unwrappedRoll;
    f.lastTimestamp = now;
    f.initialized = true;

    return {
      handedness: side,
      landmarks: smoothed,
      worldLandmarks: rawWorld.map((w) => ({
        x: this.mirror ? -w.x : w.x,
        y: w.y,
        z: w.z,
      })),
      palmCenter,
      palmSize,
      worldPosition: worldPos,
      velocity: { x: vx, y: vy, z: vz },
      speed,
      fingerExtensions,
      pinchDistance,
      pinchPosition,
      indexTipPosition,
      palmNormal: { x: nx, y: ny, z: nz },
      wristRoll: unwrappedRoll,
      wristRollVelocity,
      confidence,
      isSimulated: false,
    };
  }

  private stopStream(): void {
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.video) {
      this.video.srcObject = null;
      this.video = null;
    }
  }

  dispose(): void {
    this.disposed = true;
    this.ready = false;
    this.stopStream();
    if (this.landmarker) {
      this.landmarker.close();
      this.landmarker = null;
    }
    this.lastHands = [];
  }
}
