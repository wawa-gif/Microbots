import React from 'react';
import { useSwarmStore } from '../../stores/useSwarmStore';
import type { RenderStyle } from '../../types/particle';

function fmtCoord(v: number): string {
  const s = v >= 0 ? '+' : '-';
  return `${s}${Math.abs(v).toFixed(3)}`;
}

const RENDER_OPTIONS: Array<{ id: RenderStyle; label: string }> = [
  { id: 'hybrid', label: 'HYBRID' },
  { id: 'ascii', label: 'ASCII' },
  { id: 'point_cloud', label: 'POINTS' },
];

export const SpatialInfo: React.FC = () => {
  const coords = useSwarmStore((s) => s.telemetry.coords);
  const fieldStrength = useSwarmStore((s) => s.telemetry.fieldStrength);
  const groupCount = useSwarmStore((s) => s.telemetry.groupCount);
  const renderStyle = useSwarmStore((s) => s.renderStyle);
  const setRenderStyle = useSwarmStore((s) => s.setRenderStyle);

  return (
    <div
      style={{
        position: 'fixed',
        bottom: '18px',
        left: '20px',
        zIndex: 20,
        display: 'flex',
        flexDirection: 'column',
        gap: '6px',
      }}
    >
      <div
        className="tabular"
        style={{
          pointerEvents: 'none',
          fontSize: '10px',
          lineHeight: '1.5',
          color: '#A0A0A0',
          textShadow: '0 0 8px rgba(0, 0, 0, 0.95), 0 0 3px rgba(0, 0, 0, 1)',
        }}
      >
        <div>X: {fmtCoord(coords.x)}</div>
        <div>Y: {fmtCoord(coords.y)}</div>
        <div>Z: {fmtCoord(coords.z)}</div>
        <div style={{ marginTop: '4px', color: '#808080' }}>
          FIELD STRENGTH: <span style={{ color: '#FFFFFF' }}>{fieldStrength.toFixed(2)}</span>
        </div>
        {groupCount > 1 && (
          <div style={{ color: '#808080' }}>
            GROUPS: <span style={{ color: '#FFFFFF' }}>{groupCount}</span>
          </div>
        )}
      </div>

      {/* Quick render mode switcher */}
      <div style={{ display: 'flex', gap: '4px', marginTop: '2px' }}>
        {RENDER_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            className={`swarm-btn ${renderStyle === opt.id ? 'active' : ''}`}
            onClick={() => setRenderStyle(opt.id)}
            style={{ padding: '3px 6px', fontSize: '9px' }}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
};
