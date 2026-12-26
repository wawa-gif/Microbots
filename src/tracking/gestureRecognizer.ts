import type { GestureType, TrackedHand } from '../types/tracking';

export interface PerHandClassification {
  gesture: GestureType;
  confidence: number;
}

interface HysteresisMemory {
  pinching: boolean;
  wasFist: boolean;
  fistEnteredAt: number;
  lastGesture: GestureType;
}

/**
 * Pure geometric gesture classifier normalized to the operator's calibrated palmSize.
 * Uses hysteresis bands to eliminate flicker near gesture boundaries.
 */
export class GestureRecognizer {
  private readonly memory: Record<'Left' | 'Right', HysteresisMemory> = {
    Left: { pinching: false, wasFist: false, fistEnteredAt: 0, lastGesture: 'NONE' },
    Right: { pinching: false, wasFist: false, fistEnteredAt: 0, lastGesture: 'NONE' },
  };

  reset(): void {
    for (const side of ['Left', 'Right'] as const) {
      this.memory[side] = {
        pinching: false,
        wasFist: false,
        fistEnteredAt: 0,
        lastGesture: 'NONE',
      };
    }
  }

  classifyHand(
    hand: TrackedHand,
    sensitivity = 1.0,
    now = performance.now(),
  ): PerHandClassification {
    const mem = this.memory[hand.handedness];
    const sens = Math.max(0.5, Math.min(1.8, sensitivity));
    const ext = hand.fingerExtensions; // [thumb, index, middle, ring, pinky]

    const pinchEnter = 0.36 * sens;
    const pinchExit = 0.48 * sens;
    const swipeThreshold = 5.4 / sens;
    const rollThreshold = 1.45 / sens;

    // 1. Update pinch hysteresis
    if (mem.pinching) {
      if (hand.pinchDistance > pinchExit) {
        mem.pinching = false;
      }
    } else if (hand.pinchDistance < pinchEnter) {
      mem.pinching = true;
    }

    const indexUp = ext[1] > 0.62;
    const middleUp = ext[2] > 0.60;
    const ringUp = ext[3] > 0.56;
    const pinkyUp = ext[4] > 0.56;
    const thumbUp = ext[0] > 0.52;

    const indexDown = ext[1] < 0.46;
    const middleDown = ext[2] < 0.46;
    const ringDown = ext[3] < 0.46;
    const pinkyDown = ext[4] < 0.46;

    const isOpenPalm = indexUp && middleUp && ringUp && pinkyUp;
    const isClosedFist = indexDown && middleDown && ringDown && pinkyDown && !mem.pinching;

    // 2. Rapid Fist Release -> Burst detection
    if (mem.wasFist && isOpenPalm) {
      const fistDuration = now - mem.fistEnteredAt;
      mem.wasFist = false;
      if (fistDuration >= 160) {
        mem.lastGesture = 'FIST_RELEASE_BURST';
        return { gesture: 'FIST_RELEASE_BURST', confidence: Math.min(1, hand.confidence * 1.0) };
      }
    }

    if (isClosedFist) {
      if (!mem.wasFist) {
        mem.wasFist = true;
        mem.fistEnteredAt = now;
      }
      mem.lastGesture = 'CLOSED_FIST';
      const curlScore = 1 - (ext[1] + ext[2] + ext[3] + ext[4]) / 4;
      return {
        gesture: 'CLOSED_FIST',
        confidence: Math.min(1, hand.confidence * (0.65 + curlScore * 0.35)),
      };
    } else if (!isOpenPalm) {
      // Keep fist flag briefly if transitioning through semi-open
      if (now - mem.fistEnteredAt > 900 && ext[1] > 0.55 && ext[2] > 0.55) {
        mem.wasFist = false;
      }
    }

    // 3. Deliberate fast swipe -> Disperse
    if (hand.speed > swipeThreshold && !mem.pinching) {
      mem.lastGesture = 'SWIPE';
      const speedConf = Math.min(1, hand.speed / (swipeThreshold * 1.5));
      return { gesture: 'SWIPE', confidence: Math.min(1, hand.confidence * (0.6 + speedConf * 0.4)) };
    }

    // 4. Pinch (with optional Wrist Rotate override while pinching)
    if (mem.pinching) {
      if (Math.abs(hand.wristRollVelocity) > rollThreshold) {
        mem.lastGesture = 'WRIST_ROTATE';
        return { gesture: 'WRIST_ROTATE', confidence: hand.confidence };
      }
      mem.lastGesture = 'PINCH';
      const pinchScore = Math.max(0.5, 1 - hand.pinchDistance / pinchExit);
      return {
        gesture: 'PINCH',
        confidence: Math.min(1, hand.confidence * (0.55 + pinchScore * 0.45)),
      };
    }

    // 5. Index Finger Only -> Construct
    if (indexUp && !middleUp && !ringUp && !pinkyUp) {
      mem.lastGesture = 'INDEX_CONSTRUCT';
      return { gesture: 'INDEX_CONSTRUCT', confidence: Math.min(1, hand.confidence * 0.94) };
    }

    // 6. Two Fingers (Peace / Split)
    if (indexUp && middleUp && !ringUp && !pinkyUp) {
      mem.lastGesture = 'TWO_FINGERS';
      return { gesture: 'TWO_FINGERS', confidence: Math.min(1, hand.confidence * 0.92) };
    }

    // 7. Open Palm -> Summon
    if (isOpenPalm) {
      mem.lastGesture = 'OPEN_PALM';
      const openness = (ext[0] + ext[1] + ext[2] + ext[3] + ext[4]) / (thumbUp ? 5 : 4.2);
      return {
        gesture: 'OPEN_PALM',
        confidence: Math.min(1, hand.confidence * Math.min(1, 0.55 + openness * 0.45)),
      };
    }

    mem.lastGesture = 'NONE';
    return { gesture: 'NONE', confidence: hand.confidence * 0.5 };
  }

  /**
   * Determines whether two simultaneously tracked hands qualify for TWO_HAND_MANIPULATE.
   */
  isTwoHandManipulate(
    left: TrackedHand | null,
    right: TrackedHand | null,
    leftClass: PerHandClassification | null,
    rightClass: PerHandClassification | null,
  ): boolean {
    if (!left || !right || !leftClass || !rightClass) return false;
    const valid = new Set<GestureType>([
      'OPEN_PALM',
      'PINCH',
      'CLOSED_FIST',
      'WRIST_ROTATE',
    ]);
    return valid.has(leftClass.gesture) && valid.has(rightClass.gesture);
  }
}
