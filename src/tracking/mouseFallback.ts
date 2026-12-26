import type { Vector3Like } from '../types/particle';
import type { GestureFrame, GestureType, TrackedHand, TwoHandState } from '../types/tracking';
import type { AppMode, ConstructTool } from '../types/swarm';

export interface MouseFallbackCallbacks {
  onOrbitCamera: (dYaw: number, dPitch: number) => void;
  onZoomCamera: (delta: number) => void;
  onModeShortcut: (mode: AppMode) => void;
  onToggleCinematic: () => void;
  onResetSwarm: () => void;
  onUndo: () => void;
  onRedo: () => void;
}

/**
 * Full-parity mouse & keyboard fallback synthesizing the exact same GestureFrame
 * structure as MediaPipe hand tracking so every mode and gesture works without a webcam.
 */
export class MouseFallbackController {
  private readonly element: HTMLElement;
  private readonly callbacks: MouseFallbackCallbacks;

  private pointerActive = false;
  private leftDown = false;
  private rightDown = false;
  private lastScreenX = 0;
  private lastScreenY = 0;
  private ndcX = 0;
  private ndcY = 0;
  private depthZ = 0;

  private worldPos: Vector3Like = { x: 0, y: 0, z: 0 };
  private prevWorldPos: Vector3Like = { x: 0, y: 0, z: 0 };
  private velocity: Vector3Like = { x: 0, y: 0, z: 0 };

  private keys = new Set<string>();
  private fistDownAt = 0;
  private burstUntil = 0;
  private swipeUntil = 0;
  private splitUntil = 0;
  private swipeVec: Vector3Like = { x: 1, y: 0, z: 0 };
  private rollAngle = 0;
  private rollVel = 0;

  private mode: AppMode = 'sandbox';
  private constructTool: ConstructTool = 'draw';

  private readonly onPointerMoveBound: (e: PointerEvent) => void;
  private readonly onPointerDownBound: (e: PointerEvent) => void;
  private readonly onPointerUpBound: (e: PointerEvent) => void;
  private readonly onWheelBound: (e: WheelEvent) => void;
  private readonly onContextMenuBound: (e: MouseEvent) => void;
  private readonly onKeyDownBound: (e: KeyboardEvent) => void;
  private readonly onKeyUpBound: (e: KeyboardEvent) => void;

  constructor(element: HTMLElement, callbacks: MouseFallbackCallbacks) {
    this.element = element;
    this.callbacks = callbacks;

    this.onPointerMoveBound = this.handlePointerMove.bind(this);
    this.onPointerDownBound = this.handlePointerDown.bind(this);
    this.onPointerUpBound = this.handlePointerUp.bind(this);
    this.onWheelBound = this.handleWheel.bind(this);
    this.onContextMenuBound = (e) => e.preventDefault();
    this.onKeyDownBound = this.handleKeyDown.bind(this);
    this.onKeyUpBound = this.handleKeyUp.bind(this);

    element.addEventListener('pointermove', this.onPointerMoveBound);
    element.addEventListener('pointerdown', this.onPointerDownBound);
    window.addEventListener('pointerup', this.onPointerUpBound);
    element.addEventListener('wheel', this.onWheelBound, { passive: false });
    element.addEventListener('contextmenu', this.onContextMenuBound);
    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
  }

  setModeContext(mode: AppMode, constructTool: ConstructTool): void {
    this.mode = mode;
    this.constructTool = constructTool;
  }

  private updateNDC(clientX: number, clientY: number): void {
    const rect = this.element.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    this.ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndcY = -(((clientY - rect.top) / rect.height) * 2 - 1);
    this.worldPos.x = this.ndcX * 3.8;
    this.worldPos.y = this.ndcY * 2.7;
    this.worldPos.z = this.depthZ;
  }

  private handlePointerMove(e: PointerEvent): void {
    this.pointerActive = true;
    const dx = e.clientX - this.lastScreenX;
    const dy = e.clientY - this.lastScreenY;

    if (this.rightDown) {
      this.callbacks.onOrbitCamera(-dx * 0.006, -dy * 0.005);
    }

    this.lastScreenX = e.clientX;
    this.lastScreenY = e.clientY;
    this.updateNDC(e.clientX, e.clientY);

    // Shift + fast flick triggers swipe dispersal
    if (e.shiftKey && Math.hypot(dx, dy) > 22) {
      this.swipeVec.x = dx * 0.28;
      this.swipeVec.y = -dy * 0.28;
      this.swipeVec.z = 0;
      this.swipeUntil = performance.now() + 180;
    }
  }

  private handlePointerDown(e: PointerEvent): void {
    this.pointerActive = true;
    this.lastScreenX = e.clientX;
    this.lastScreenY = e.clientY;
    this.updateNDC(e.clientX, e.clientY);

    if (e.button === 0) this.leftDown = true;
    if (e.button === 2) this.rightDown = true;
  }

  private handlePointerUp(e: PointerEvent): void {
    if (e.button === 0) this.leftDown = false;
    if (e.button === 2) this.rightDown = false;
  }

  private handleWheel(e: WheelEvent): void {
    e.preventDefault();
    if (e.shiftKey) {
      this.callbacks.onZoomCamera(e.deltaY * 0.005);
    } else {
      this.depthZ = Math.max(-2.6, Math.min(2.6, this.depthZ - e.deltaY * 0.0022));
      this.worldPos.z = this.depthZ;
    }
  }

  private handleKeyDown(e: KeyboardEvent): void {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    const key = e.key.toLowerCase();

    // Undo / Redo
    if ((e.ctrlKey || e.metaKey) && key === 'z') {
      e.preventDefault();
      if (e.shiftKey) this.callbacks.onRedo();
      else this.callbacks.onUndo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && key === 'y') {
      e.preventDefault();
      this.callbacks.onRedo();
      return;
    }

    if (key === '1') { this.callbacks.onModeShortcut('sandbox'); return; }
    if (key === '2') { this.callbacks.onModeShortcut('construct'); return; }
    if (key === '3') { this.callbacks.onModeShortcut('mirror'); return; }
    if (key === '4') { this.callbacks.onModeShortcut('reconstruct'); return; }
    if (key === '5') { this.callbacks.onModeShortcut('physics'); return; }
    if (key === 'h') { this.callbacks.onToggleCinematic(); return; }
    if (key === 'r' && !e.ctrlKey && !e.metaKey) { this.callbacks.onResetSwarm(); return; }

    if (key === 'c' && !this.keys.has('c')) {
      this.fistDownAt = performance.now();
    }
    if (key === 's' && !this.keys.has('s')) {
      this.splitUntil = performance.now() + 260;
    }
    if (key === 'd' && !this.keys.has('d')) {
      this.swipeVec.x = Math.abs(this.velocity.x) > 0.3 ? this.velocity.x * 1.6 : 6.5;
      this.swipeVec.y = Math.abs(this.velocity.y) > 0.3 ? this.velocity.y * 1.6 : 1.2;
      this.swipeVec.z = 0;
      this.swipeUntil = performance.now() + 200;
    }

    this.keys.add(key);
  }

  private handleKeyUp(e: KeyboardEvent): void {
    const key = e.key.toLowerCase();
    if (key === 'c' && this.keys.has('c')) {
      const held = performance.now() - this.fistDownAt;
      if (held >= 240) {
        this.burstUntil = performance.now() + 220;
      }
    }
    this.keys.delete(key);
  }

  sampleFrame(dt: number, now = performance.now()): GestureFrame {
    const safeDt = Math.max(0.008, Math.min(0.05, dt));
    const vx = (this.worldPos.x - this.prevWorldPos.x) / safeDt;
    const vy = (this.worldPos.y - this.prevWorldPos.y) / safeDt;
    const vz = (this.worldPos.z - this.prevWorldPos.z) / safeDt;

    this.velocity.x = this.velocity.x * 0.65 + vx * 0.35;
    this.velocity.y = this.velocity.y * 0.65 + vy * 0.35;
    this.velocity.z = this.velocity.z * 0.65 + vz * 0.35;

    this.prevWorldPos.x = this.worldPos.x;
    this.prevWorldPos.y = this.worldPos.y;
    this.prevWorldPos.z = this.worldPos.z;

    const qDown = this.keys.has('q');
    const eDown = this.keys.has('e');
    const targetRollVel = qDown ? 2.8 : eDown ? -2.8 : 0;
    this.rollVel = this.rollVel * 0.7 + targetRollVel * 0.3;
    this.rollAngle += this.rollVel * safeDt;

    let gesture: GestureType = 'NONE';
    let twoHandState: TwoHandState | null = null;
    let burstOrigin: Vector3Like | null = null;

    if (now < this.burstUntil) {
      gesture = 'FIST_RELEASE_BURST';
      burstOrigin = { ...this.worldPos };
    } else if (now < this.swipeUntil) {
      gesture = 'SWIPE';
    } else if (this.keys.has('t')) {
      gesture = 'TWO_HAND_MANIPULATE';
      const spreadX = Math.max(0.55, Math.abs(this.worldPos.x) + 0.65);
      const tiltY = this.worldPos.y * 0.65;
      const leftPos = { x: -spreadX, y: -tiltY, z: this.depthZ };
      const rightPos = { x: spreadX, y: tiltY, z: this.depthZ };
      const dx = rightPos.x - leftPos.x;
      const dy = rightPos.y - leftPos.y;
      const dist = Math.hypot(dx, dy) || 1;
      twoHandState = {
        leftPosition: leftPos,
        rightPosition: rightPos,
        midpoint: { x: 0, y: 0, z: this.depthZ },
        distance: dist,
        axis: { x: dx / dist, y: dy / dist, z: 0 },
        leftVelocity: { x: -this.velocity.x * 0.5, y: -this.velocity.y * 0.5, z: 0 },
        rightVelocity: { x: this.velocity.x * 0.5, y: this.velocity.y * 0.5, z: 0 },
      };
    } else if (now < this.splitUntil) {
      gesture = 'TWO_FINGERS';
    } else if (this.keys.has('c')) {
      gesture = 'CLOSED_FIST';
    } else if (this.leftDown) {
      if (this.mode === 'construct' && this.constructTool === 'draw') {
        gesture = 'INDEX_CONSTRUCT';
      } else if (qDown || eDown) {
        gesture = 'WRIST_ROTATE';
      } else {
        gesture = 'PINCH';
      }
    } else if (qDown || eDown) {
      gesture = 'WRIST_ROTATE';
    } else if (this.keys.has('a')) {
      gesture = 'OPEN_PALM';
    } else if (this.pointerActive && this.mode === 'sandbox') {
      // Gentle cursor hover attraction in Sandbox feels immediately alive
      gesture = 'NONE';
    }

    const active = gesture !== 'NONE';
    const synthHand: TrackedHand | null = this.pointerActive || active
      ? {
          handedness: 'Right',
          landmarks: [],
          worldLandmarks: [],
          palmCenter: { x: (this.ndcX + 1) * 0.5, y: (1 - this.ndcY) * 0.5, z: 0 },
          palmSize: 0.14,
          worldPosition: { ...this.worldPos },
          velocity: { ...this.velocity },
          speed: Math.hypot(this.velocity.x, this.velocity.y, this.velocity.z),
          fingerExtensions: gesture === 'CLOSED_FIST' ? [0.1, 0.1, 0.1, 0.1, 0.1] : [0.9, 0.9, 0.9, 0.9, 0.9],
          pinchDistance: gesture === 'PINCH' || gesture === 'WRIST_ROTATE' ? 0.12 : 0.85,
          pinchPosition: { ...this.worldPos },
          indexTipPosition: { ...this.worldPos },
          palmNormal: { x: 0, y: 0, z: 1 },
          wristRoll: this.rollAngle,
          wristRollVelocity: this.rollVel,
          confidence: active ? 1.0 : 0.0,
          isSimulated: true,
        }
      : null;

    return {
      activeGesture: gesture,
      primaryHand: synthHand,
      secondaryHand: null,
      leftHand: twoHandState ? synthHand : null,
      rightHand: synthHand,
      confidence: active ? 1.0 : 0,
      fieldStrength:
        gesture === 'NONE'
          ? 0
          : gesture === 'CLOSED_FIST' || gesture === 'FIST_RELEASE_BURST'
            ? 1.0
            : gesture === 'PINCH' || gesture === 'TWO_HAND_MANIPULATE'
              ? 0.92
              : 0.72,
      worldCursor: { ...this.worldPos },
      swipeVector: { ...this.swipeVec },
      angularVelocity: this.rollVel,
      twoHandState,
      burstOrigin,
      isManualFallback: true,
      timestamp: now,
    };
  }

  dispose(): void {
    this.element.removeEventListener('pointermove', this.onPointerMoveBound);
    this.element.removeEventListener('pointerdown', this.onPointerDownBound);
    window.removeEventListener('pointerup', this.onPointerUpBound);
    this.element.removeEventListener('wheel', this.onWheelBound);
    this.element.removeEventListener('contextmenu', this.onContextMenuBound);
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
  }
}
