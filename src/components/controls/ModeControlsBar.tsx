import React, { useRef, useState } from 'react';
import { useSwarmStore } from '../../stores/useSwarmStore';
import {
  GEOMETRIC_PRIMITIVES,
  type BuiltInModelId,
  type PhysicsParams,
} from '../../types/swarm';
import { PHYSICS_PRESET_LIST } from '../../engine/physics/PhysicsPresets';
import type { SwarmEngine } from '../../engine/swarm/SwarmEngine';

interface ModeControlsBarProps {
  engine: SwarmEngine | null;
}

const BUILTIN_MODELS: Array<{ id: BuiltInModelId; label: string }> = [
  { id: 'torus_knot', label: 'TORUS KNOT' },
  { id: 'icosa_shell', label: 'ICOSAHEDRON' },
  { id: 'mobius_ribbon', label: 'MOBIUS' },
];

const PHYSICS_SLIDERS: Array<{
  key: keyof PhysicsParams;
  label: string;
  min: number;
  max: number;
  step: number;
}> = [
  { key: 'gravity', label: 'GRAVITY', min: -2.0, max: 2.0, step: 0.05 },
  { key: 'attractionStrength', label: 'ATTRACTION', min: 0.2, max: 8.0, step: 0.1 },
  { key: 'repulsionStrength', label: 'REPULSION', min: 0.2, max: 6.0, step: 0.1 },
  { key: 'particleMass', label: 'MASS', min: 0.3, max: 2.5, step: 0.05 },
  { key: 'damping', label: 'DAMPING', min: 0.78, max: 0.99, step: 0.005 },
  { key: 'turbulence', label: 'TURBULENCE', min: 0.0, max: 3.5, step: 0.05 },
  { key: 'cohesion', label: 'COHESION', min: 0.0, max: 2.5, step: 0.05 },
  { key: 'maxVelocity', label: 'MAX VELOCITY', min: 2.0, max: 14.0, step: 0.2 },
  { key: 'particleDensity', label: 'DENSITY', min: 0.3, max: 2.0, step: 0.05 },
  { key: 'interactionRadius', label: 'RADIUS', min: 0.8, max: 4.5, step: 0.1 },
  { key: 'vortexStrength', label: 'VORTEX', min: 0.0, max: 6.0, step: 0.1 },
];

export const ModeControlsBar: React.FC<ModeControlsBarProps> = ({ engine }) => {
  const mode = useSwarmStore((s) => s.mode);
  const constructTool = useSwarmStore((s) => s.constructTool);
  const setConstructTool = useSwarmStore((s) => s.setConstructTool);
  const undoDepth = useSwarmStore((s) => s.telemetry.undoDepth);
  const redoDepth = useSwarmStore((s) => s.telemetry.redoDepth);
  const reconstructModelName = useSwarmStore((s) => s.telemetry.reconstructModelName);
  const reconstructScale = useSwarmStore((s) => s.telemetry.reconstructScale);
  const reconstructDeform = useSwarmStore((s) => s.telemetry.reconstructDeform);
  const physicsParams = useSwarmStore((s) => s.physicsParams);
  const activePhysicsPreset = useSwarmStore((s) => s.activePhysicsPreset);
  const setPhysicsParam = useSwarmStore((s) => s.setPhysicsParam);
  const applyPhysicsPreset = useSwarmStore((s) => s.applyPhysicsPreset);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  if (mode === 'sandbox') return null;

  if (mode === 'mirror') {
    return (
      <div
        style={{
          position: 'fixed',
          top: '18px',
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 20,
          pointerEvents: 'none',
          textAlign: 'center',
          fontSize: '9px',
          color: '#808080',
          letterSpacing: '0.14em',
        }}
      >
        MIRROR RECONSTRUCTION — PROCEDURAL 21-LANDMARK HAND GEOMETRY
      </div>
    );
  }

  if (mode === 'construct') {
    return (
      <div
        style={{
          position: 'fixed',
          bottom: '56px',
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 20,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '4px',
          maxWidth: '94vw',
        }}
      >
        <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', justifyContent: 'center' }}>
          <button
            type="button"
            className={`swarm-btn ${constructTool === 'draw' ? 'accent-active' : ''}`}
            onClick={() => setConstructTool('draw')}
          >
            TOOL: DRAW
          </button>
          <button
            type="button"
            className={`swarm-btn ${constructTool === 'grab' ? 'accent-active' : ''}`}
            onClick={() => setConstructTool('grab')}
          >
            TOOL: GRAB
          </button>
          <button
            type="button"
            className="swarm-btn"
            onClick={() => engine?.connectStructures()}
          >
            CONNECT
          </button>
          <button
            type="button"
            className="swarm-btn"
            disabled={undoDepth === 0}
            onClick={() => engine?.undo()}
          >
            UNDO ({undoDepth})
          </button>
          <button
            type="button"
            className="swarm-btn"
            disabled={redoDepth === 0}
            onClick={() => engine?.redo()}
          >
            REDO ({redoDepth})
          </button>
        </div>

        <div style={{ display: 'flex', gap: '3px', flexWrap: 'wrap', justifyContent: 'center' }}>
          {GEOMETRIC_PRIMITIVES.map((shape) => (
            <button
              key={shape}
              type="button"
              className="swarm-btn"
              onClick={() => engine?.spawnPrimitive(shape)}
              style={{ padding: '3px 7px', fontSize: '9px' }}
            >
              {shape.toUpperCase()}
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (mode === 'reconstruct') {
    return (
      <div
        className="swarm-panel"
        style={{
          position: 'fixed',
          bottom: '56px',
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 20,
          padding: '8px 12px',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
          minWidth: '340px',
          maxWidth: '92vw',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '9px', gap: '12px' }}>
          <span style={{ color: '#808080' }}>MODEL</span>
          <span style={{ color: '#FFFFFF' }}>{reconstructModelName}</span>
        </div>

        <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
          <input
            ref={fileInputRef}
            type="file"
            accept=".obj,.glb,.gltf"
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file || !engine) return;
              setUploadError(null);
              void engine.loadModelFile(file).catch((err) => {
                setUploadError(err instanceof Error ? err.message : 'IMPORT FAILED');
              });
              e.target.value = '';
            }}
          />
          <button
            type="button"
            className="swarm-btn accent-active"
            onClick={() => fileInputRef.current?.click()}
          >
            IMPORT .OBJ/.GLB/.GLTF
          </button>
          {BUILTIN_MODELS.map((m) => (
            <button
              key={m.id}
              type="button"
              className="swarm-btn"
              onClick={() => {
                setUploadError(null);
                engine?.loadBuiltInModel(m.id);
              }}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
          <label style={{ flex: 1, fontSize: '9px', color: '#808080' }}>
            SCALE {reconstructScale.toFixed(2)}
            <input
              className="swarm-slider"
              type="range"
              min={0.4}
              max={2.2}
              step={0.05}
              value={reconstructScale}
              onChange={(e) => engine?.setReconstructScale(parseFloat(e.target.value))}
            />
          </label>
          <label style={{ flex: 1, fontSize: '9px', color: '#808080' }}>
            DEFORM {reconstructDeform.toFixed(2)}
            <input
              className="swarm-slider"
              type="range"
              min={0}
              max={1.4}
              step={0.05}
              value={reconstructDeform}
              onChange={(e) => engine?.setReconstructDeform(parseFloat(e.target.value))}
            />
          </label>
          <button
            type="button"
            className="swarm-btn"
            onClick={() => engine?.disassembleModel()}
          >
            DISASSEMBLE
          </button>
          <button
            type="button"
            className="swarm-btn"
            onClick={() => engine?.reconstructModel()}
          >
            RECONSTRUCT
          </button>
        </div>

        {uploadError && (
          <div style={{ fontSize: '9px', color: '#FFFFFF' }}>{uploadError}</div>
        )}
      </div>
    );
  }

  // Physics Mode control panel
  return (
    <div
      className="swarm-panel"
      style={{
        position: 'fixed',
        top: '156px',
        left: '20px',
        zIndex: 20,
        width: '236px',
        maxHeight: 'calc(100vh - 286px)',
        overflowY: 'auto',
        padding: '10px',
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
      }}
    >
      <div style={{ fontSize: '9px', color: '#FFFFFF', letterSpacing: '0.14em' }}>
        PHYSICS PARAMETERS
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '3px' }}>
        {PHYSICS_PRESET_LIST.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className={`swarm-btn ${activePhysicsPreset === preset.id ? 'active' : ''}`}
            onClick={() => applyPhysicsPreset(preset.id)}
            style={{ fontSize: '8px', padding: '3px 4px' }}
          >
            {preset.label}
          </button>
        ))}
      </div>

      <div className="swarm-divider" />

      {PHYSICS_SLIDERS.map((s) => (
        <div key={s.key} style={{ display: 'flex', flexDirection: 'column', gap: '1px' }}>
          <div
            className="tabular"
            style={{ display: 'flex', justifyContent: 'space-between', fontSize: '9px' }}
          >
            <span style={{ color: '#808080' }}>{s.label}</span>
            <span style={{ color: '#FFFFFF' }}>{physicsParams[s.key].toFixed(2)}</span>
          </div>
          <input
            className="swarm-slider"
            type="range"
            min={s.min}
            max={s.max}
            step={s.step}
            value={physicsParams[s.key]}
            onChange={(e) => setPhysicsParam(s.key, parseFloat(e.target.value))}
          />
        </div>
      ))}
    </div>
  );
};
