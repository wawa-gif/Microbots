import React from 'react';
import { useSwarmStore } from '../../stores/useSwarmStore';
import type { AppMode } from '../../types/swarm';
import type { SwarmEngine } from '../../engine/swarm/SwarmEngine';

const MODES: Array<{ id: AppMode; index: string; label: string }> = [
  { id: 'sandbox', index: '01', label: 'SANDBOX' },
  { id: 'construct', index: '02', label: 'CONSTRUCT' },
  { id: 'mirror', index: '03', label: 'MIRROR' },
  { id: 'reconstruct', index: '04', label: 'RECONSTRUCT' },
  { id: 'physics', index: '05', label: 'PHYSICS' },
];

interface ModeNavProps {
  engine: SwarmEngine | null;
}

export const ModeNav: React.FC<ModeNavProps> = ({ engine }) => {
  const mode = useSwarmStore((s) => s.mode);

  return (
    <nav
      aria-label="Application Modes"
      style={{
        position: 'fixed',
        bottom: '18px',
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 20,
        display: 'flex',
        gap: '4px',
        flexWrap: 'wrap',
        justifyContent: 'center',
      }}
    >
      {MODES.map((m) => {
        const active = mode === m.id;
        return (
          <button
            key={m.id}
            type="button"
            className={`swarm-btn ${active ? 'active' : ''}`}
            onClick={() => engine?.setMode(m.id)}
            style={{
              padding: '5px 10px',
              display: 'flex',
              gap: '6px',
              alignItems: 'center',
            }}
          >
            <span style={{ color: active ? '#355CFF' : '#606060' }}>{m.index}</span>
            <span>{m.label}</span>
          </button>
        );
      })}
    </nav>
  );
};
