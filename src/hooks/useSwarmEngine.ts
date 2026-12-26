import { useEffect, useRef, useState } from 'react';
import { SwarmEngine } from '../engine/swarm/SwarmEngine';

/**
 * Safely mounts the imperative SwarmEngine inside React (StrictMode-resilient).
 */
export function useSwarmEngine(containerRef: React.RefObject<HTMLDivElement | null>): SwarmEngine | null {
  const [engine, setEngine] = useState<SwarmEngine | null>(null);
  const instanceRef = useRef<SwarmEngine | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const created = new SwarmEngine(el);
    instanceRef.current = created;
    setEngine(created);

    return () => {
      created.dispose();
      instanceRef.current = null;
      setEngine(null);
    };
  }, [containerRef]);

  return engine;
}
