import { describe, expect, it } from 'vitest';
import { REGISTRY } from '../registry';
import { PALETTE, PARTS } from '../../data/catalog';
import type { Circuit, PartInstance, PartKind, TerminalRef } from '../../engine/types';
import { benchPinWorld, terminalWorld } from '../../ui/geometry';
import { partPinHoles } from '../breadboard/model';

/**
 * Contract test for the component interface.
 *
 * A part is only usable on the bench if it satisfies BOTH halves of the
 * contract:
 *
 *  - simulation: the catalogue describes every pin, and every pin has a
 *    stable id the netlist can refer to;
 *  - visual space: every pin resolves to a world position (a bench post or a
 *    breadboard hole), so wires, probes and current animation can attach to it.
 *
 * It also pins the registry to the catalogue: adding a PartKind without a
 * module, or a module without a View/Panel, fails here rather than at runtime.
 */

const KINDS: PartKind[] = [
  'breadboard',
  'resistor',
  'led',
  'npn',
  'capacitor',
  'inductor',
  'diode',
  'potentiometer',
  'button',
  'supply',
  'battery',
  'arduino',
  'multimeter',
  'scope',
];

const board: PartInstance = {
  id: 'bb1',
  kind: 'breadboard',
  col: 0,
  row: 0,
  params: {},
  seed: 1,
  bench: { x: 0, z: 0 },
};

function instance(kind: PartKind): PartInstance {
  const spec = PARTS[kind];
  const base = { id: `${kind}1`, kind, params: {}, seed: 7 };
  if (spec.bench) return { ...base, col: 0, row: 0, bench: { x: 40, z: 0 } };
  // Through-hole parts sit in the middle of the board, away from the edges.
  return { ...base, col: 30, row: 2, boardId: 'bb1' };
}

describe('component interface', () => {
  it('registry covers every part kind exactly once', () => {
    expect(Object.keys(REGISTRY).sort()).toEqual([...KINDS].sort());
    for (const kind of KINDS) {
      const mod = REGISTRY[kind];
      expect(mod, `missing registry module for ${kind}`).toBeTruthy();
      expect(typeof mod.View, `${kind}.View`).toBe('function');
      expect(typeof mod.Panel, `${kind}.Panel`).toBe('function');
    }
  });

  it('catalogue covers every part kind, including the palette', () => {
    expect(Object.keys(PARTS).sort()).toEqual([...KINDS].sort());
    expect([...PALETTE].sort()).toEqual([...KINDS].sort());
  });

  it('every part declares unique, non-empty pins and a complete default set', () => {
    for (const kind of KINDS) {
      const spec = PARTS[kind];
      expect(spec.kind).toBe(kind);
      expect(spec.name.length).toBeGreaterThan(0);
      expect(spec.partNumber.length).toBeGreaterThan(0);

      if (kind === 'breadboard') {
        expect(spec.pins).toHaveLength(0);
        continue;
      }

      expect(spec.pins.length, `${kind} must expose at least one pin`).toBeGreaterThan(0);
      const ids = spec.pins.map((p) => p.id);
      expect(new Set(ids).size, `${kind} pin ids must be unique`).toBe(ids.length);

      for (const pin of spec.pins) {
        expect(pin.id.length).toBeGreaterThan(0);
        expect(pin.label.length).toBeGreaterThan(0);
        if (spec.bench) {
          // Bench parts are wired by physical post, so they need bench offsets.
          expect(Number.isFinite(pin.bx), `${kind}.${pin.id} needs bx`).toBe(true);
          expect(Number.isFinite(pin.bz), `${kind}.${pin.id} needs bz`).toBe(true);
        }
      }

      // A parameter the panel can edit must have a default, and that default
      // must sit inside the range the panel offers.
      for (const param of spec.params) {
        expect(spec.defaults, `${kind} default for ${param.key}`).toHaveProperty(param.key);
        expect(param.default).toBeGreaterThanOrEqual(param.min);
        expect(param.default).toBeLessThanOrEqual(param.max);
        expect(param.step).toBeGreaterThan(0);
      }
    }
  });

  it('every pin resolves to a world position for wiring and animation', () => {
    const circuit: Circuit = { parts: [board], wires: [] };

    for (const kind of KINDS) {
      const spec = PARTS[kind];
      if (kind === 'breadboard') continue;

      const part = instance(kind);
      const refs: TerminalRef[] = spec.pins.map((pin) => ({ type: 'pin', part: part.id, pin: pin.id }));
      const test: Circuit = { parts: [board, part], wires: [] };

      // Through-hole parts must also land in real board holes.
      if (!spec.bench) {
        const holes = partPinHoles(part, board);
        expect(Object.keys(holes).sort(), `${kind} pin holes`).toEqual(
          spec.pins.map((p) => p.id).sort(),
        );
        for (const pin of spec.pins) {
          const hole = holes[pin.id];
          expect(hole, `${kind}.${pin.id} must map to a hole`).toBeTruthy();
          expect(terminalWorld(test, { type: 'hole', board: 'bb1', hole })).not.toBeNull();
        }
      } else {
        for (const pin of spec.pins) {
          const world = benchPinWorld(part, pin.id);
          expect(world, `${kind}.${pin.id} must resolve`).not.toBeNull();
          expect(Number.isFinite(world!.x)).toBe(true);
          expect(Number.isFinite(world!.y)).toBe(true);
          expect(Number.isFinite(world!.z)).toBe(true);
        }
      }

      for (const ref of refs) {
        const world = terminalWorld(test, ref);
        expect(world, `${kind}.${ref.type === 'pin' ? ref.pin : ''} must resolve`).not.toBeNull();
      }

      // Sanity: an unknown pin must not resolve to a made-up position.
      expect(terminalWorld(test, { type: 'pin', part: part.id, pin: '__nope__' })).toBeNull();
    }

    expect(circuit.parts).toHaveLength(1);
  });
});
