import type { GestureType, TrackingStatus } from './tracking';

export type AppPhase = 'boot' | 'calibrating' | 'active';

export type AppMode = 'sandbox' | 'construct' | 'mirror' | 'reconstruct' | 'physics';

export type GeometricPrimitive =
  | 'sphere'
  | 'cube'
  | 'pyramid'
  | 'cylinder'
  | 'torus'
  | 'helix'
  | 'plane'
  | 'wave';

export const GEOMETRIC_PRIMITIVES: GeometricPrimitive[] = [
  'sphere',
  'cube',
  'pyramid',
  'cylinder',
  'torus',
  'helix',
  'plane',
  'wave',
];

export type BuiltInModelId = 'torus_knot' | 'icosa_shell' | 'mobius_ribbon';

export type PhysicsPresetId =
  | 'zero_gravity'
  | 'magnetic_field'
  | 'fluid_matter'
  | 'vortex'
  | 'organic_swarm'
  | 'chaotic_matter';

export interface PhysicsParams {
  gravity: number;
  attractionStrength: number;
  repulsionStrength: number;
  particleMass: number;
  damping: number;
  turbulence: number;
  cohesion: number;
  maxVelocity: number;
  particleDensity: number;
  interactionRadius: number;
  vortexStrength: number;
}

export interface VisualEffectsConfig {
  filmGrain: boolean;
  dithering: boolean;
  trails: boolean;
  glitch: boolean;
  boundingBox: boolean;
  trackingLines: boolean;
}

export type ConstructTool = 'draw' | 'grab';

export interface SavedCreation {
  id: string;
  name: string;
  createdAt: number;
  mode: AppMode;
  particleCount: number;
  positions: number[];
  groupIds: number[];
}

export interface SwarmTelemetry {
  fps: number;
  activeUnits: number;
  trackingStatus: TrackingStatus;
  leftHandActive: boolean;
  rightHandActive: boolean;
  activeGesture: GestureType;
  confidence: number;
  coords: { x: number; y: number; z: number };
  fieldStrength: number;
  groupCount: number;
  undoDepth: number;
  redoDepth: number;
  reconstructModelName: string;
  reconstructScale: number;
  reconstructDeform: number;
  reconstructAssembled: boolean;
  cameraError: string | null;
  adaptiveNote: string | null;
}
