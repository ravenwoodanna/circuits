import { useEffect, useRef } from 'react';
import { BenchEngine } from '../engine/bench';
import { useApp } from '../state/store';

/**
 * One bench engine per page. The engine is deliberately a singleton so that
 * React StrictMode's double-mount does not create two ngspice instances.
 */
let engine: BenchEngine | null = null;
let bootPromise: Promise<void> | null = null;
let suspended = false;

function getEngine(): BenchEngine {
  if (engine) return engine;
  engine = new BenchEngine({
    onSnapshot: (s) => useApp.getState().setSnapshot(s),
    onWave: (w) => useApp.getState().pushWave(w),
    onSerial: (t) => useApp.getState().appendSerial(t),
    onLog: (m) => useApp.getState().log(m),
  });
  return engine;
}

async function boot(): Promise<void> {
  const e = getEngine();
  if (bootPromise) return bootPromise;
  bootPromise = (async () => {
    try {
      await e.init(useApp.getState().circuit, useApp.getState().hex);
      useApp.getState().setSimReady(true);
    } catch (err) {
      useApp.getState().log(`Simulation failed to start: ${String(err)}`);
    } finally {
      useApp.getState().setBooting(false);
    }
  })();
  return bootPromise;
}

async function waitIdle(e: BenchEngine): Promise<void> {
  let n = 0;
  while (e.busy && n++ < 600) {
    await new Promise((r) => setTimeout(r, 4));
  }
}

/** Run a structural change without racing the transient solver. */
async function withIdle(fn: (e: BenchEngine) => Promise<void>): Promise<void> {
  suspended = true;
  const e = getEngine();
  try {
    await waitIdle(e);
    await fn(e);
  } finally {
    suspended = false;
  }
}

export function useSimulation() {
  const structRev = useApp((s) => s.structRev);
  const paramRev = useApp((s) => s.paramRev);
  const hex = useApp((s) => s.hex);
  const flashBytes = useApp((s) => s.flashBytes);
  const running = useApp((s) => s.running);
  const speed = useApp((s) => s.speed);

  const lastStruct = useRef(structRev);
  const lastParam = useRef(paramRev);
  const lastHex = useRef(hex);

  useEffect(() => {
    void boot();
  }, []);

  useEffect(() => {
    const e = getEngine();
    e.setRunning(useApp.getState().running);
    e.setSpeed(useApp.getState().speed);

    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (suspended || e.busy) return;
      void e.step(dt);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    if (structRev === lastStruct.current) return;
    lastStruct.current = structRev;
    lastHex.current = hex;
    void withIdle(async (e) => {
      await e.load(useApp.getState().circuit, useApp.getState().hex);
    });
  }, [structRev, hex]);

  useEffect(() => {
    if (paramRev === lastParam.current) return;
    lastParam.current = paramRev;
    const timer = setTimeout(() => {
      void withIdle(async (e) => {
        await e.update(useApp.getState().circuit);
      });
    }, 35);
    return () => clearTimeout(timer);
  }, [paramRev]);

  useEffect(() => {
    if (hex === lastHex.current) return;
    lastHex.current = hex;
    void withIdle(async (e) => {
      await e.loadHex(hex, flashBytes);
    });
  }, [hex, flashBytes]);

  useEffect(() => {
    getEngine().setRunning(running);
  }, [running]);

  useEffect(() => {
    getEngine().setSpeed(speed);
  }, [speed]);
}
