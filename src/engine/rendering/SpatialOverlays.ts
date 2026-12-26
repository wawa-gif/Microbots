import * as THREE from 'three';
import type { GestureFrame, TrackedHand } from '../../types/tracking';
import type { ParticleBuffer } from '../particles/ParticleBuffer';
import { HAND_BONE_CONNECTIONS } from '../geometry/HandGeometrySampler';

const ACCENT_BLUE = 0x355cff;
const WIRE_DARK = 0x252525;
const TRACK_DIM = 0x707070;

/**
 * Renders subtle scientific overlays in 3D space:
 * - Thin #252525 bounding box around active swarm
 * - Subtle spatial axis crosshairs
 * - Tracking lines & #355CFF anchor control points
 * - Optional diagnostic 21-landmark hand skeletons and interaction radius wireframe
 */
export class SpatialOverlays {
  readonly group: THREE.Group;

  // Dynamic swarm bounding box
  private readonly bboxLines: THREE.LineSegments;
  private readonly bboxPositions: Float32Array;

  // Subtle world origin crosshair axes
  private readonly axisLines: THREE.LineSegments;

  // Tracking lines (hand -> swarm centroid, two-hand tether)
  private readonly trackLines: THREE.LineSegments;
  private readonly trackPositions: Float32Array;

  // Active control nodes (#355CFF blue accent points)
  private readonly anchorPoints: THREE.Points;
  private readonly anchorPositions: Float32Array;

  // Diagnostic hand skeleton lines & landmark nodes
  private readonly skeletonLines: THREE.LineSegments;
  private readonly skeletonPositions: Float32Array;
  private readonly landmarkPoints: THREE.Points;
  private readonly landmarkPositions: Float32Array;

  // Diagnostic interaction radius ring
  private readonly radiusSphere: THREE.LineSegments;

  constructor() {
    this.group = new THREE.Group();

    // 1. Dynamic Bounding Box (12 edges = 24 vertices)
    this.bboxPositions = new Float32Array(24 * 3);
    const bboxGeom = new THREE.BufferGeometry();
    bboxGeom.setAttribute('position', new THREE.BufferAttribute(this.bboxPositions, 3));
    const bboxMat = new THREE.LineBasicMaterial({
      color: WIRE_DARK,
      transparent: true,
      opacity: 0.75,
    });
    this.bboxLines = new THREE.LineSegments(bboxGeom, bboxMat);
    this.bboxLines.frustumCulled = false;
    this.group.add(this.bboxLines);

    // 2. Subtle reference floor grid / origin crosshair ticks
    const axisVerts = new Float32Array([
      -3.8, -2.8, 0, 3.8, -2.8, 0,
      0, -2.8, -3.8, 0, -2.8, 3.8,
      -0.25, 0, 0, 0.25, 0, 0,
      0, -0.25, 0, 0, 0.25, 0,
      0, 0, -0.25, 0, 0, 0.25,
    ]);
    const axisGeom = new THREE.BufferGeometry();
    axisGeom.setAttribute('position', new THREE.BufferAttribute(axisVerts, 3));
    const axisMat = new THREE.LineBasicMaterial({
      color: 0x1b1b1b,
      transparent: true,
      opacity: 0.9,
    });
    this.axisLines = new THREE.LineSegments(axisGeom, axisMat);
    this.group.add(this.axisLines);

    // 3. Spatial Tracking Lines (up to 6 segments)
    this.trackPositions = new Float32Array(12 * 3);
    const trackGeom = new THREE.BufferGeometry();
    trackGeom.setAttribute('position', new THREE.BufferAttribute(this.trackPositions, 3));
    trackGeom.setDrawRange(0, 0);
    const trackMat = new THREE.LineBasicMaterial({
      color: TRACK_DIM,
      transparent: true,
      opacity: 0.6,
    });
    this.trackLines = new THREE.LineSegments(trackGeom, trackMat);
    this.trackLines.frustumCulled = false;
    this.group.add(this.trackLines);

    // 4. Control Anchor Points (#355CFF)
    this.anchorPositions = new Float32Array(4 * 3);
    const anchorGeom = new THREE.BufferGeometry();
    anchorGeom.setAttribute('position', new THREE.BufferAttribute(this.anchorPositions, 3));
    anchorGeom.setDrawRange(0, 0);
    const anchorMat = new THREE.PointsMaterial({
      color: ACCENT_BLUE,
      size: 6.5,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.95,
      depthTest: false,
    });
    this.anchorPoints = new THREE.Points(anchorGeom, anchorMat);
    this.anchorPoints.frustumCulled = false;
    this.group.add(this.anchorPoints);

    // 5. Diagnostic Hand Skeletons (2 hands * 24 bones = 48 segments = 96 verts)
    this.skeletonPositions = new Float32Array(96 * 3);
    const skelGeom = new THREE.BufferGeometry();
    skelGeom.setAttribute('position', new THREE.BufferAttribute(this.skeletonPositions, 3));
    skelGeom.setDrawRange(0, 0);
    const skelMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
      depthTest: false,
    });
    this.skeletonLines = new THREE.LineSegments(skelGeom, skelMat);
    this.skeletonLines.frustumCulled = false;
    this.group.add(this.skeletonLines);

    // 6. Diagnostic Hand Landmarks (2 hands * 21 pts = 42 pts)
    this.landmarkPositions = new Float32Array(42 * 3);
    const lmGeom = new THREE.BufferGeometry();
    lmGeom.setAttribute('position', new THREE.BufferAttribute(this.landmarkPositions, 3));
    lmGeom.setDrawRange(0, 0);
    const lmMat = new THREE.PointsMaterial({
      color: ACCENT_BLUE,
      size: 4.5,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.95,
      depthTest: false,
    });
    this.landmarkPoints = new THREE.Points(lmGeom, lmMat);
    this.landmarkPoints.frustumCulled = false;
    this.group.add(this.landmarkPoints);

    // 7. Diagnostic Interaction Radius Wireframe
    const sphereGeom = new THREE.WireframeGeometry(new THREE.SphereGeometry(1, 14, 10));
    const sphereMat = new THREE.LineBasicMaterial({
      color: 0x303030,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    this.radiusSphere = new THREE.LineSegments(sphereGeom, sphereMat);
    this.radiusSphere.visible = false;
    this.group.add(this.radiusSphere);
  }

  update(
    buffer: ParticleBuffer,
    gesture: GestureFrame,
    showBoundingBox: boolean,
    showTrackingLines: boolean,
    showDiagnostics: boolean,
    interactionRadius: number,
  ): void {
    const bounds = buffer.computeBounds();

    // Update Bounding Box
    this.bboxLines.visible = showBoundingBox;
    this.axisLines.visible = showBoundingBox || showDiagnostics;
    if (showBoundingBox) {
      const pad = 0.2;
      const x0 = bounds.minX - pad;
      const y0 = bounds.minY - pad;
      const z0 = bounds.minZ - pad;
      const x1 = bounds.maxX + pad;
      const y1 = bounds.maxY + pad;
      const z1 = bounds.maxZ + pad;
      const bp = this.bboxPositions;
      const setEdge = (idx: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
        const o = idx * 6;
        bp[o] = ax; bp[o + 1] = ay; bp[o + 2] = az;
        bp[o + 3] = bx; bp[o + 4] = by; bp[o + 5] = bz;
      };
      // Bottom square
      setEdge(0, x0, y0, z0, x1, y0, z0);
      setEdge(1, x1, y0, z0, x1, y0, z1);
      setEdge(2, x1, y0, z1, x0, y0, z1);
      setEdge(3, x0, y0, z1, x0, y0, z0);
      // Top square
      setEdge(4, x0, y1, z0, x1, y1, z0);
      setEdge(5, x1, y1, z0, x1, y1, z1);
      setEdge(6, x1, y1, z1, x0, y1, z1);
      setEdge(7, x0, y1, z1, x0, y1, z0);
      // Verticals
      setEdge(8, x0, y0, z0, x0, y1, z0);
      setEdge(9, x1, y0, z0, x1, y1, z0);
      setEdge(10, x1, y0, z1, x1, y1, z1);
      setEdge(11, x0, y0, z1, x0, y1, z1);
      (this.bboxLines.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    }

    // Update Tracking Lines & Blue Anchor Points
    let trackVerts = 0;
    let anchorVerts = 0;
    const tp = this.trackPositions;
    const ap = this.anchorPositions;

    if (showTrackingLines && gesture.activeGesture !== 'NONE') {
      const p1 = gesture.primaryHand ? gesture.primaryHand.worldPosition : gesture.worldCursor;
      // Anchor 1
      ap[anchorVerts * 3] = p1.x;
      ap[anchorVerts * 3 + 1] = p1.y;
      ap[anchorVerts * 3 + 2] = p1.z;
      anchorVerts++;

      // Line from hand anchor to swarm centroid
      tp[trackVerts * 3] = p1.x;
      tp[trackVerts * 3 + 1] = p1.y;
      tp[trackVerts * 3 + 2] = p1.z;
      trackVerts++;
      tp[trackVerts * 3] = bounds.cx;
      tp[trackVerts * 3 + 1] = bounds.cy;
      tp[trackVerts * 3 + 2] = bounds.cz;
      trackVerts++;

      if (gesture.twoHandState) {
        const l = gesture.twoHandState.leftPosition;
        const r = gesture.twoHandState.rightPosition;
        // Two-hand stretch axis
        tp[trackVerts * 3] = l.x;
        tp[trackVerts * 3 + 1] = l.y;
        tp[trackVerts * 3 + 2] = l.z;
        trackVerts++;
        tp[trackVerts * 3] = r.x;
        tp[trackVerts * 3 + 1] = r.y;
        tp[trackVerts * 3 + 2] = r.z;
        trackVerts++;

        ap[anchorVerts * 3] = l.x;
        ap[anchorVerts * 3 + 1] = l.y;
        ap[anchorVerts * 3 + 2] = l.z;
        anchorVerts++;
        ap[anchorVerts * 3] = r.x;
        ap[anchorVerts * 3 + 1] = r.y;
        ap[anchorVerts * 3 + 2] = r.z;
        anchorVerts++;
      }
    }

    this.trackLines.geometry.setDrawRange(0, trackVerts);
    (this.trackLines.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    this.anchorPoints.geometry.setDrawRange(0, anchorVerts);
    (this.anchorPoints.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;

    // Update Optional 3D Diagnostics (hand skeleton + interaction radius sphere)
    let skelVerts = 0;
    let lmVerts = 0;
    if (showDiagnostics) {
      const hands: TrackedHand[] = [];
      if (gesture.leftHand && !gesture.leftHand.isSimulated) hands.push(gesture.leftHand);
      if (gesture.rightHand && !gesture.rightHand.isSimulated) hands.push(gesture.rightHand);

      const sp = this.skeletonPositions;
      const lp = this.landmarkPositions;

      for (const hand of hands) {
        if (hand.landmarks.length !== 21) continue;
        const map = (i: number): [number, number, number] => {
          const lm = hand.landmarks[i];
          return [(lm.x - 0.5) * 6.8, (0.5 - lm.y) * 5.2, -lm.z * 6.0];
        };

        for (let i = 0; i < 21; i++) {
          const [x, y, z] = map(i);
          lp[lmVerts * 3] = x;
          lp[lmVerts * 3 + 1] = y;
          lp[lmVerts * 3 + 2] = z;
          lmVerts++;
        }

        for (const [a, b] of HAND_BONE_CONNECTIONS) {
          const [ax, ay, az] = map(a);
          const [bx, by, bz] = map(b);
          sp[skelVerts * 3] = ax;
          sp[skelVerts * 3 + 1] = ay;
          sp[skelVerts * 3 + 2] = az;
          skelVerts++;
          sp[skelVerts * 3] = bx;
          sp[skelVerts * 3 + 1] = by;
          sp[skelVerts * 3 + 2] = bz;
          skelVerts++;
        }
      }

      // Show interaction radius around cursor
      this.radiusSphere.visible = true;
      this.radiusSphere.position.set(
        gesture.worldCursor.x,
        gesture.worldCursor.y,
        gesture.worldCursor.z,
      );
      this.radiusSphere.scale.setScalar(interactionRadius);
    } else {
      this.radiusSphere.visible = false;
    }

    this.skeletonLines.geometry.setDrawRange(0, skelVerts);
    (this.skeletonLines.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    this.landmarkPoints.geometry.setDrawRange(0, lmVerts);
    (this.landmarkPoints.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose(): void {
    this.group.traverse((obj) => {
      if (obj instanceof THREE.LineSegments || obj instanceof THREE.Points) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });
  }
}
