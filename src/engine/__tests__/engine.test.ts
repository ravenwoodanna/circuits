import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import type { Circuit, PartInstance } from '../types';
import { buildNetlist } from '../netlist';
import { SpiceEngine } from '../spice';
import { computeReadings, indexSpice } from '../measure';
import { analyze } from '../analysis';
import { AvrRuntime } from '../avr';
import { BenchEngine } from '../bench';

const here = dirname(fileURLToPath(import.meta.url));

function part(id: string, kind: PartInstance['kind'], col: number, row: number, params: Record<string, unknown> = {}, extra: Partial<PartInstance> = {}): PartInstance {
  return {
    id,
    kind,
    col,
    row,
    boardId: 'bb1',
    params: params as PartInstance['params'],
    seed: id.length * 7 + 3,
    ...extra,
  };
}

function board(): PartInstance {
  return { id: 'bb1', kind: 'breadboard', col: 0, row: 0, params: {}, seed: 1, bench: { x: 0, z: 0 } };
}

function supply(): PartInstance {
  return {
    id: 'psu',
    kind: 'supply',
    col: 0,
    row: 0,
    params: { voltage: 5, currentLimit: 0.5, enabled: 1 },
    seed: 2,
    bench: { x: -30, z: 0 },
  };
}

const hole = (suffix: string) => ({ type: 'hole' as const, board: 'bb1', hole: `bb1:${suffix}` });
const pin = (partId: string, pinId: string) => ({ type: 'pin' as const, part: partId, pin: pinId });

function ledCircuit(): Circuit {
  return {
    parts: [board(), supply(), part('r1', 'resistor', 10, 0, { resistance: 220, tolerance: 5 }), part('d1', 'led', 16, 0, { color: 'red', vf: 1.9, tolerance: 8 })],
    wires: [
      { id: 'w1', a: pin('psu', 'pos'), b: hole('r:top+:0'), color: '#f00' },
      { id: 'w2', a: pin('psu', 'neg'), b: hole('r:top-:0'), color: '#000' },
      { id: 'w3', a: hole('t:10:a'), b: hole('r:top+:1'), color: '#f00' },
      { id: 'w4', a: hole('t:13:a'), b: hole('t:16:a'), color: '#0a0' },
      { id: 'w5', a: hole('t:17:a'), b: hole('r:top-:1'), color: '#000' },
    ],
  };
}

function npnDirectBaseCircuit(): Circuit {
  return {
    parts: [
      board(),
      { id: 'uno', kind: 'arduino', col: 0, row: 0, params: {}, seed: 9, bench: { x: 20, z: 0 } },
      part('q1', 'npn', 20, 5, { hfe: 200, vbe: 0.75 }),
      part('r2', 'resistor', 26, 0, { resistance: 220, tolerance: 5 }),
      part('d2', 'led', 32, 0, { color: 'red', vf: 1.9, tolerance: 8 }),
    ],
    wires: [
      { id: 'w1', a: pin('uno', '5V'), b: hole('r:top+:0'), color: '#f00' },
      { id: 'w2', a: pin('uno', 'GND1'), b: hole('r:top-:0'), color: '#000' },
      { id: 'w3', a: hole('t:26:a'), b: hole('r:top+:1'), color: '#f00' },
      { id: 'w4', a: hole('t:29:a'), b: hole('t:32:a'), color: '#0a0' },
      { id: 'w5', a: hole('t:33:a'), b: hole('t:22:f'), color: '#0a0' },
      { id: 'w6', a: hole('t:20:f'), b: hole('r:top-:1'), color: '#000' },
      { id: 'w7', a: hole('t:21:f'), b: pin('uno', 'D9'), color: '#ff0' },
    ],
  };
}

describe('SPICE operating point', () => {
  it('runs a resistor + LED from a 5 V supply at the expected current', async () => {
    const spice = new SpiceEngine();
    const nl = buildNetlist({ circuit: ledCircuit(), pinStates: {}, analysis: 'op' });
    const result = await spice.run(nl.netlist);
    const index = indexSpice(result.data as { name: string; values: number[] }[]);
    const m = computeReadings(nl, index, 0);

    const led = m.readings.d1;
    expect(led).toBeTruthy();
    // 5 V - ~1.9 V across a 220 ohm resistor: 12-15 mA.
    expect(led.current).toBeGreaterThan(0.011);
    expect(led.current).toBeLessThan(0.016);
    expect(led.voltage).toBeGreaterThan(1.6);
    expect(led.voltage).toBeLessThan(2.3);
  }, 30_000);

  it('warns when an NPN base is tied straight to an Arduino pin', async () => {
    const spice = new SpiceEngine();
    const pinStates = { D9: 'high' as const };
    const nl = buildNetlist({ circuit: npnDirectBaseCircuit(), pinStates, analysis: 'op' });
    const result = await spice.run(nl.netlist);
    const index = indexSpice(result.data as { name: string; values: number[] }[]);
    const m = computeReadings(nl, index, 0);
    const warnings = analyze({
      circuit: npnDirectBaseCircuit(),
      netlist: nl,
      readings: m.readings,
      pinCurrents: m.pinCurrents,
      nodeV: m.nodeV,
      pinStates,
    });
    const codes = warnings.map((w) => w.code);
    expect(codes).toContain('missing-base-resistor');
    expect(codes).toContain('arduino-pin-overcurrent');
    // The transistor should be hard on, not floating.
    expect(m.readings.q1.current).toBeGreaterThan(0.001);
  }, 30_000);

  it('warns about an LED across the supply with no resistor', async () => {
    const circuit: Circuit = {
      parts: [board(), supply(), part('d3', 'led', 10, 0, { color: 'red', vf: 1.9, tolerance: 8 })],
      wires: [
        { id: 'w1', a: pin('psu', 'pos'), b: hole('r:top+:0'), color: '#f00' },
        { id: 'w2', a: pin('psu', 'neg'), b: hole('r:top-:0'), color: '#000' },
        { id: 'w3', a: hole('t:10:a'), b: hole('r:top+:1'), color: '#f00' },
        { id: 'w4', a: hole('t:11:a'), b: hole('r:top-:1'), color: '#000' },
      ],
    };
    const spice = new SpiceEngine();
    const nl = buildNetlist({ circuit, pinStates: {}, analysis: 'op' });
    const result = await spice.run(nl.netlist);
    const index = indexSpice(result.data as { name: string; values: number[] }[]);
    const m = computeReadings(nl, index, 0);
    const warnings = analyze({
      circuit,
      netlist: nl,
      readings: m.readings,
      pinCurrents: m.pinCurrents,
      nodeV: m.nodeV,
      pinStates: {},
    });
    const codes = warnings.map((w) => w.code);
    expect(codes).toContain('led-no-resistor');
    expect(codes).toContain('led-overcurrent');
  }, 30_000);
});

describe('AVR runtime', () => {
  it('runs the blink sketch and toggles D13, printing serial', () => {
    const hex = readFileSync(join(here, 'blink.hex'), 'utf8');
    const avr = new AvrRuntime(hex);
    avr.runFor(0.55);

    const d13 = avr.events.filter((e) => e.pin === 'D13');
    const states = new Set(d13.map((e) => e.state));
    expect(states.has('high')).toBe(true);
    expect(states.has('low')).toBe(true);
    expect(avr.serial).toContain('boot');
    expect(avr.flashBytes).toBeGreaterThan(1000);
  }, 30_000);
});

describe('Bench engine', () => {
  it('solves a DC bench and reports LED current', async () => {
    let snap: import('../types').Snapshot | null = null;
    const engine = new BenchEngine({ onSnapshot: (s) => (snap = s) });
    await engine.init(ledCircuit());
    engine.setRunning(true);
    await engine.step(0.02);
    // Snapshot emission is throttled to ~30 fps; let the next frame through.
    await new Promise((r) => setTimeout(r, 40));
    await engine.step(0.001);
    expect(snap).not.toBeNull();
    expect(snap!.readings.d1?.current).toBeGreaterThan(0.01);
    expect(snap!.mode).toBe('dc');
  }, 60_000);
});
