import type { GestureFrame, GestureType, TrackedHand, TwoHandState } from '../types/tracking';
import { GestureRecognizer } from './gestureRecognizer';

const GESTURE_PRIORITY: Record<GestureType, number> = {
  FIST_RELEASE_BURST: 100,
  SWIPE: 90,
  TWO_HAND_MANIPULATE: 80,
  WRIST_ROTATE: 70,
  PINCH: 65,
  INDEX_CONSTRUCT: 55,
  TWO_FINGERS: 50,
  CLOSED_FIST: 40,
  OPEN_PALM: 25,
  NONE: 0,
};

/** Short activation delay (ms) for static postures to prevent twitchy switching */
const ACTIVATION_DELAY_MS = 85;
/** Brief hold time for transient impulses so downstream simulation catches them reliably */
const BURST_HOLD_MS = 180;
const SWIPE_HOLD_MS = 160;

/**
 * Temporal gesture state machine with debounce, hysteresis, and strict priority resolution.
 * Prioritizes active grabbing & two-handed manipulation over passive attraction.
 */
export class GestureStateMachine {
  private readonly recognizer = new GestureRecognizer();
  private committedGesture: GestureType = 'NONE';
  private pendingGesture: GestureType = 'NONE';
  private pendingSince = 0;
  private transientUntil = 0;
  private lastBurstOrigin = { x: 0, y: 0, z: 0 };
  private lastSwipeVec = { x: 0, y: 0, z: 0 };

  reset(): void {
    this.recognizer.reset();
    this.committedGesture = 'NONE';
    this.pendingGesture = 'NONE';
    this.pendingSince = 0;
    this.transientUntil = 0;
  }

  update(
    hands: TrackedHand[],
    sensitivity: number,
    handednessPref: 'right' | 'left',
    now = performance.now(),
  ): GestureFrame {
    let leftHand: TrackedHand | null = null;
    let rightHand: TrackedHand | null = null;
    for (const h of hands) {
      if (h.handedness === 'Left' && !leftHand) leftHand = h;
      else if (h.handedness === 'Right' && !rightHand) rightHand = h;
    }

    const prefSide = handednessPref === 'left' ? leftHand : rightHand;
    const altSide = handednessPref === 'left' ? rightHand : leftHand;
    const primaryHand = prefSide ?? altSide ?? null;
    const secondaryHand = primaryHand === leftHand ? rightHand : leftHand;

    const leftClass = leftHand ? this.recognizer.classifyHand(leftHand, sensitivity, now) : null;
    const rightClass = rightHand ? this.recognizer.classifyHand(rightHand, sensitivity, now) : null;

    // Pick highest-priority candidate
    let candidate: GestureType = 'NONE';
    let candidateConf = 0;
    let activeHand = primaryHand;
    let twoHandState: TwoHandState | null = null;

    if (this.recognizer.isTwoHandManipulate(leftHand, rightHand, leftClass, rightClass)) {
      candidate = 'TWO_HAND_MANIPULATE';
      candidateConf = Math.min(leftClass!.confidence, rightClass!.confidence);
      const l = leftHand!.worldPosition;
      const r = rightHand!.worldPosition;
      const dx = r.x - l.x;
      const dy = r.y - l.y;
      const dz = r.z - l.z;
      const dist = Math.hypot(dx, dy, dz) || 0.001;
      twoHandState = {
        leftPosition: { ...l },
        rightPosition: { ...r },
        midpoint: { x: (l.x + r.x) * 0.5, y: (l.y + r.y) * 0.5, z: (l.z + r.z) * 0.5 },
        distance: dist,
        axis: { x: dx / dist, y: dy / dist, z: dz / dist },
        leftVelocity: { ...leftHand!.velocity },
        rightVelocity: { ...rightHand!.velocity },
      };
    } else {
      // Single-hand or asymmetric pick by priority
      if (leftClass && (!rightClass || GESTURE_PRIORITY[leftClass.gesture] > GESTURE_PRIORITY[rightClass.gesture])) {
        candidate = leftClass.gesture;
        candidateConf = leftClass.confidence;
        activeHand = leftHand;
      } else if (rightClass) {
        candidate = rightClass.gesture;
        candidateConf = rightClass.confidence;
        activeHand = rightHand;
      }
    }

    // Immediate bypass for transient impulse gestures
    if (candidate === 'FIST_RELEASE_BURST' && activeHand) {
      this.committedGesture = 'FIST_RELEASE_BURST';
      this.transientUntil = now + BURST_HOLD_MS;
      this.lastBurstOrigin = { ...activeHand.worldPosition };
      this.pendingGesture = 'FIST_RELEASE_BURST';
      this.pendingSince = now;
    } else if (candidate === 'SWIPE' && activeHand) {
      this.committedGesture = 'SWIPE';
      this.transientUntil = now + SWIPE_HOLD_MS;
      this.lastSwipeVec = { ...activeHand.velocity };
      this.pendingGesture = 'SWIPE';
      this.pendingSince = now;
    } else if (now < this.transientUntil) {
      // Keep burst/swipe active for its hold duration
    } else {
      // Debounced transition for static postures
      if (candidate === this.committedGesture) {
        this.pendingGesture = candidate;
        this.pendingSince = now;
      } else {
        if (candidate !== this.pendingGesture) {
          this.pendingGesture = candidate;
          this.pendingSince = now;
        }
        const delay =
          GESTURE_PRIORITY[candidate] > GESTURE_PRIORITY[this.committedGesture]
            ? ACTIVATION_DELAY_MS * 0.75
            : ACTIVATION_DELAY_MS;
        if (now - this.pendingSince >= delay) {
          this.committedGesture = candidate;
        }
      }
    }

    const cursor = twoHandState
      ? twoHandState.midpoint
      : activeHand
        ? this.committedGesture === 'INDEX_CONSTRUCT'
          ? activeHand.indexTipPosition
          : this.committedGesture === 'PINCH' || this.committedGesture === 'WRIST_ROTATE'
            ? activeHand.pinchPosition
            : activeHand.worldPosition
        : { x: 0, y: 0, z: 0 };

    const fieldStrength =
      this.committedGesture === 'NONE'
        ? 0
        : this.committedGesture === 'CLOSED_FIST' || this.committedGesture === 'FIST_RELEASE_BURST'
          ? 1.0
          : this.committedGesture === 'TWO_HAND_MANIPULATE' || this.committedGesture === 'PINCH'
            ? 0.92
            : this.committedGesture === 'SWIPE'
              ? 0.88
              : 0.72;

    return {
      activeGesture: this.committedGesture,
      primaryHand: activeHand,
      secondaryHand: activeHand === leftHand ? rightHand : secondaryHand,
      leftHand,
      rightHand,
      confidence: candidate === 'NONE' ? 0 : Math.min(1, candidateConf),
      fieldStrength,
      worldCursor: { ...cursor },
      swipeVector: { ...this.lastSwipeVec },
      angularVelocity: activeHand ? activeHand.wristRollVelocity : 0,
      twoHandState,
      burstOrigin:
        this.committedGesture === 'FIST_RELEASE_BURST'
          ? { ...this.lastBurstOrigin }
          : null,
      isManualFallback: false,
      timestamp: now,
    };
  }
}
