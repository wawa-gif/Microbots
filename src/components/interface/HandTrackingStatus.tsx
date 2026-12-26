import React from 'react';
import { useSwarmStore } from '../../stores/useSwarmStore';

export const HandTrackingStatus: React.FC = () => {
  const telemetry = useSwarmStore((s) => s.telemetry);
  const operatorDetected = telemetry.leftHandActive || telemetry.rightHandActive;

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
        right: '20px',
        zIndex: 20,
        pointerEvents: 'none',
        minWidth: '176px',
        textAlign: 'right',
        textShadow: '0 0 8px rgba(0, 0, 0, 0.95), 0 0 3px rgba(0, 0, 0, 1)',
      }}
    >
      <div
        style={{
          color: operatorDetected ? '#FFFFFF' : '#808080',
          fontSize: '10px',
          letterSpacing: '0.14em',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'flex-end',
          gap: '6px',
        }}
      >
        {operatorDetected && (
          <span
            style={{
              width: '5px',
              height: '5px',
              background: '#355CFF',
              display: 'inline-block',
            }}
          />
        )}
        {operatorDetected
          ? 'OPERATOR DETECTED'
          : telemetry.trackingStatus === 'MANUAL'
            ? 'MANUAL INTERFACE'
            : 'AWAITING HAND'}
      </div>
      <div className="swarm-divider" />

      <div style={rowStyle}>
        <span style={{ color: '#808080' }}>LEFT HAND</span>
        <span style={{ color: telemetry.leftHandActive ? '#FFFFFF' : '#404040' }}>
          {telemetry.leftHandActive ? 'ACTIVE' : 'IDLE'}
        </span>
      </div>
      <div style={rowStyle}>
        <span style={{ color: '#808080' }}>RIGHT HAND</span>
        <span style={{ color: telemetry.rightHandActive ? '#FFFFFF' : '#404040' }}>
          {telemetry.rightHandActive ? 'ACTIVE' : 'IDLE'}
        </span>
      </div>
      <div style={rowStyle}>
        <span style={{ color: '#808080' }}>GESTURE</span>
        <span style={{ color: telemetry.activeGesture !== 'NONE' ? '#FFFFFF' : '#808080' }}>
          {telemetry.activeGesture.replace(/_/g, ' ')}
        </span>
      </div>
      <div style={rowStyle}>
        <span style={{ color: '#808080' }}>CONFIDENCE</span>
        <span className="tabular" style={{ color: '#A0A0A0' }}>
          {telemetry.confidence}%
        </span>
      </div>
    </div>
  );
};
