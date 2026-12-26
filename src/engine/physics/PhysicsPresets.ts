import type { PhysicsParams, PhysicsPresetId } from '../../types/swarm';

export interface PhysicsPresetDef {
  id: PhysicsPresetId;
  label: string;
  params: PhysicsParams;
}

export const PHYSICS_PRESETS: Record<PhysicsPresetId, PhysicsPresetDef> = {
  zero_gravity: {
    id: 'zero_gravity',
    label: 'ZERO GRAVITY',
    params: {
      gravity: 0.0,
      attractionStrength: 1.6,
      repulsionStrength: 1.1,
      particleMass: 1.0,
      damping: 0.96,
      turbulence: 0.35,
      cohesion: 0.4,
      maxVelocity: 5.5,
      particleDensity: 0.55,
      interactionRadius: 2.3,
      vortexStrength: 0.0,
    },
  },
  magnetic_field: {
    id: 'magnetic_field',
    label: 'MAGNETIC FIELD',
    params: {
      gravity: 0.0,
      attractionStrength: 4.8,
      repulsionStrength: 2.4,
      particleMass: 0.85,
      damping: 0.9,
      turbulence: 0.5,
      cohesion: 1.2,
      maxVelocity: 8.5,
      particleDensity: 1.1,
      interactionRadius: 2.8,
      vortexStrength: 0.85,
    },
  },
  fluid_matter: {
    id: 'fluid_matter',
    label: 'FLUID MATTER',
    params: {
      gravity: -0.45,
      attractionStrength: 2.8,
      repulsionStrength: 3.1,
      particleMass: 1.1,
      damping: 0.88,
      turbulence: 0.95,
      cohesion: 1.45,
      maxVelocity: 6.2,
      particleDensity: 1.25,
      interactionRadius: 2.2,
      vortexStrength: 0.25,
    },
  },
  vortex: {
    id: 'vortex',
    label: 'VORTEX',
    params: {
      gravity: 0.0,
      attractionStrength: 2.4,
      repulsionStrength: 1.2,
      particleMass: 0.9,
      damping: 0.93,
      turbulence: 0.65,
      cohesion: 0.7,
      maxVelocity: 9.2,
      particleDensity: 0.9,
      interactionRadius: 2.6,
      vortexStrength: 4.2,
    },
  },
  organic_swarm: {
    id: 'organic_swarm',
    label: 'ORGANIC SWARM',
    params: {
      gravity: 0.0,
      attractionStrength: 3.2,
      repulsionStrength: 1.65,
      particleMass: 1.0,
      damping: 0.915,
      turbulence: 0.58,
      cohesion: 0.85,
      maxVelocity: 7.4,
      particleDensity: 0.95,
      interactionRadius: 2.4,
      vortexStrength: 0.2,
    },
  },
  chaotic_matter: {
    id: 'chaotic_matter',
    label: 'CHAOTIC MATTER',
    params: {
      gravity: 0.0,
      attractionStrength: 2.0,
      repulsionStrength: 3.6,
      particleMass: 0.72,
      damping: 0.94,
      turbulence: 2.85,
      cohesion: 0.25,
      maxVelocity: 11.5,
      particleDensity: 0.7,
      interactionRadius: 2.9,
      vortexStrength: 1.3,
    },
  },
};

export const PHYSICS_PRESET_LIST: PhysicsPresetDef[] = [
  PHYSICS_PRESETS.zero_gravity,
  PHYSICS_PRESETS.magnetic_field,
  PHYSICS_PRESETS.fluid_matter,
  PHYSICS_PRESETS.vortex,
  PHYSICS_PRESETS.organic_swarm,
  PHYSICS_PRESETS.chaotic_matter,
];
