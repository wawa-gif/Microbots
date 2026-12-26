import React, { useEffect, useRef } from 'react';
import { useSwarmStore } from '../../stores/useSwarmStore';
import { HAND_BONE_CONNECTIONS } from '../../engine/geometry/HandGeometrySampler';
import type { SwarmEngine } from '../../engine/swarm/SwarmEngine';

interface CameraPreviewProps {
  engine: SwarmEngine | null;
}

/**
 * Optional monochrome corner webcam preview with real-time 21-landmark skeleton overlay.
 * Hidden by default after calibration.
 */
export const CameraPreview: React.FC<CameraPreviewProps> = ({ engine }) => {
  const show = useSwarmStore((s) => s.showCameraPreview);
  const mirror = useSwarmStore((s) => s.mirrorCamera);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!show || !engine) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = 220;
    const h = 165;
    canvas.width = w;
    canvas.height = h;
    let raf = 0;

    const draw = () => {
      raf = requestAnimationFrame(draw);
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);

      const video = engine.handTracker.getVideoElement();
      if (video && video.readyState >= 2) {
        ctx.save();
        ctx.filter = 'grayscale(100%) contrast(125%) brightness(75%)';
        if (mirror) {
          ctx.translate(w, 0);
          ctx.scale(-1, 1);
        }
        ctx.drawImage(video, 0, 0, w, h);
        ctx.restore();
      } else {
        ctx.fillStyle = '#404040';
        ctx.font = '9px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('CAMERA OFFLINE', w / 2, h / 2);
      }

      // Draw live 2D MediaPipe skeletons
      const hands = engine.handTracker.getLatestHands();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1;
      for (const hand of hands) {
        if (hand.landmarks.length !== 21) continue;
        ctx.beginPath();
        for (const [a, b] of HAND_BONE_CONNECTIONS) {
          const la = hand.landmarks[a];
          const lb = hand.landmarks[b];
          ctx.moveTo(la.x * w, la.y * h);
          ctx.lineTo(lb.x * w, lb.y * h);
        }
        ctx.stroke();

        ctx.fillStyle = '#355CFF';
        for (let i = 0; i < 21; i++) {
          const lm = hand.landmarks[i];
          ctx.fillRect(lm.x * w - 1.5, lm.y * h - 1.5, 3, 3);
        }
      }
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [show, engine, mirror]);

  if (!show) return null;

  return (
    <div
      className="swarm-panel"
      style={{
        position: 'fixed',
        bottom: '84px',
        right: '20px',
        zIndex: 25,
        padding: '4px',
      }}
    >
      <div
        style={{
          fontSize: '8.5px',
          color: '#808080',
          marginBottom: '3px',
          display: 'flex',
          justifyContent: 'space-between',
        }}
      >
        <span>OPTICAL INPUT</span>
        <span>LOCAL</span>
      </div>
      <canvas
        ref={canvasRef}
        style={{ width: '220px', height: '165px', display: 'block', border: '1px solid #252525' }}
      />
    </div>
  );
};
