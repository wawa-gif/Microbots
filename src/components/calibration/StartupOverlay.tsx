import React, { useEffect, useState } from 'react';
import { useSwarmStore } from '../../stores/useSwarmStore';
import type { SwarmEngine } from '../../engine/swarm/SwarmEngine';

const BOOT_LINES = [
  'INITIALIZING PARTICLE FIELD...',
  'ESTABLISHING CONTROL INTERFACE...',
  'AWAITING OPERATOR INPUT...',
];

interface StartupOverlayProps {
  engine: SwarmEngine | null;
}

export const StartupOverlay: React.FC<StartupOverlayProps> = ({ engine }) => {
  const phase = useSwarmStore((s) => s.phase);
  const calibration = useSwarmStore((s) => s.calibration);
  const cameraError = useSwarmStore((s) => s.telemetry.cameraError);
  const [visibleLines, setVisibleLines] = useState(0);
  const [showButton, setShowButton] = useState(false);

  useEffect(() => {
    if (phase !== 'boot') return;
    setVisibleLines(0);
    setShowButton(false);

    const timers = [
      window.setTimeout(() => setVisibleLines(1), 450),
      window.setTimeout(() => setVisibleLines(2), 1150),
      window.setTimeout(() => setVisibleLines(3), 1850),
      window.setTimeout(() => setShowButton(true), 2350),
    ];

    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [phase]);

  if (phase === 'active') return null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 40,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        pointerEvents: 'none',
        background:
          phase === 'boot'
            ? 'radial-gradient(circle at center, rgba(0,0,0,0.22) 0%, rgba(0,0,0,0.68) 100%)'
            : 'rgba(0,0,0,0.35)',
        transition: 'background 600ms ease',
      }}
    >
      <div
        style={{
          textAlign: 'center',
          pointerEvents: 'auto',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '20px',
          maxWidth: '460px',
          padding: '24px',
        }}
      >
        {/* Wordmark */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <h1
            style={{
              fontSize: '30px',
              fontWeight: 500,
              letterSpacing: '0.42em',
              color: '#FFFFFF',
              marginLeft: '0.42em',
            }}
          >
            SWARM
          </h1>
          <div
            style={{
              fontSize: '10px',
              letterSpacing: '0.28em',
              color: '#808080',
              marginLeft: '0.28em',
            }}
          >
            PROGRAMMABLE MATTER SYSTEM
          </div>
        </div>

        <div style={{ width: '160px', height: '1px', background: '#252525' }} />

        {phase === 'boot' && (
          <>
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
                minHeight: '58px',
                fontSize: '10px',
                color: '#A0A0A0',
                letterSpacing: '0.12em',
              }}
            >
              {BOOT_LINES.slice(0, visibleLines).map((line, i) => (
                <div key={line}>
                  {line}
                  {i === visibleLines - 1 && (
                    <span className="cursor-blink" style={{ marginLeft: '4px', color: '#FFFFFF' }}>
                      _
                    </span>
                  )}
                </div>
              ))}
            </div>

            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '12px',
                opacity: showButton ? 1 : 0,
                transform: showButton ? 'translateY(0)' : 'translateY(6px)',
                transition: 'opacity 450ms ease, transform 450ms ease',
              }}
            >
              <button
                type="button"
                className="swarm-btn"
                onClick={() => {
                  if (engine) void engine.initializeSystemWithCamera();
                }}
                style={{
                  padding: '10px 22px',
                  borderColor: '#FFFFFF',
                  color: '#FFFFFF',
                  fontSize: '11px',
                  letterSpacing: '0.16em',
                }}
              >
                [ INITIALIZE SYSTEM ]
              </button>

              <button
                type="button"
                onClick={() => engine?.enterManualMode()}
                style={{
                  fontSize: '9px',
                  color: '#808080',
                  letterSpacing: '0.14em',
                  borderBottom: '1px solid #252525',
                  paddingBottom: '2px',
                }}
              >
                CONTINUE WITH MOUSE / KEYBOARD
              </button>
            </div>
          </>
        )}

        {phase === 'calibrating' && (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '14px',
              width: '280px',
            }}
          >
            <div style={{ fontSize: '10px', color: '#FFFFFF', letterSpacing: '0.14em' }}>
              {calibration.message}
            </div>

            {/* Minimal hairline progress bar */}
            <div
              style={{
                width: '100%',
                height: '2px',
                background: '#252525',
                position: 'relative',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  left: 0,
                  top: 0,
                  bottom: 0,
                  width: `${Math.max(4, Math.round(calibration.progress * 100))}%`,
                  background: '#355CFF',
                  transition: 'width 120ms linear',
                }}
              />
            </div>

            <div style={{ fontSize: '9px', color: '#808080', letterSpacing: '0.1em' }}>
              LOCAL PROCESSING ONLY — NO FOOTAGE STORED
            </div>

            {cameraError && (
              <div style={{ fontSize: '9px', color: '#A0A0A0' }}>
                {cameraError}
              </div>
            )}

            <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
              <button
                type="button"
                className="swarm-btn"
                onClick={() => engine?.skipCalibration()}
              >
                SKIP CALIBRATION
              </button>
              <button
                type="button"
                className="swarm-btn"
                onClick={() => engine?.enterManualMode()}
              >
                USE MOUSE / KEYS
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
