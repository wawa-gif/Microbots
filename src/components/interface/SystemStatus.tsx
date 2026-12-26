import React from 'react';
import { useSwarmStore } from '../../stores/useSwarmStore';

export const SystemStatus: React.FC = () => {
  const mode = useSwarmStore((s) => s.mode);
  const phase = useSwarmStore((s) => s.phase);
  const telemetry = useSwarmStore((s) => s.telemetry);

  const statusLabel =
    phase === 'boot' ? 'STANDBY' : phase === 'calibrating' ? 'CALIBRATING' : 'ACTIVE';

  const rowStyle: React.CSSProperties = {
    display: 'flex',
    justifyContent: 'space-between',
    gap: '18px',
    fontSize: '10px',
    lineHeight: '1.55',
  };

  return (
    <div
      style={{
        position: 'fixed',
        top: '18px',
        left: '20px',
        zIndex: 20,
        pointerEvents: 'none',
        minWidth: '176px',
        textShadow: '0 0 8px rgba(0, 0, 0, 0.95), 0 0 3px rgba(0, 0, 0, 1)',
      }}
    >
      <div style={{ color: '#FFFFFF', fontSize: '10px', letterSpacing: '0.14em' }}>
        SWARM / SYSTEM 001
      </div>
      <div className="swarm-divider" style={{ width: '100%' }} />

      <div style={rowStyle}>
        <span style={{ color: '#808080' }}>STATUS</span>
        <span style={{ color: '#FFFFFF' }}>{statusLabel}</span>
      </div>
      <div style={rowStyle}>
        <span style={{ color: '#808080' }}>UNITS</span>
        <span className="tabular" style={{ color: '#A0A0A0' }}>
          {telemetry.activeUnits.toLocaleString()}
        </span>
      </div>
      <div style={rowStyle}>
        <span style={{ color: '#808080' }}>TRACKING</span>
        <span
          style={{
            color:
              telemetry.trackingStatus === 'ONLINE'
                ? '#355CFF'
                : telemetry.trackingStatus === 'MANUAL'
                  ? '#A0A0A0'
                  : '#808080',
          }}
        >
          {telemetry.trackingStatus}
        </span>
      </div>
      <div style={rowStyle}>
        <span style={{ color: '#808080' }}>FPS</span>
        <span className="tabular" style={{ color: '#FFFFFF' }}>
          {telemetry.fps}
        </span>
      </div>
      <div style={rowStyle}>
        <span style={{ color: '#808080' }}>MODE</span>
        <span style={{ color: '#FFFFFF' }}>{mode.toUpperCase()}</span>
      </div>
      {telemetry.adaptiveNote && (
        <div style={{ marginTop: '4px', fontSize: '9px', color: '#808080' }}>
          {telemetry.adaptiveNote}
        </div>
      )}
    </div>
  );
};
