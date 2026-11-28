import * as THREE from 'three';
import type { Circuit, PartInstance, TerminalRef } from '../engine/types';
import { PARTS } from '../data/catalog';
import { holeWorld, partPinHoles } from '../components/breadboard/model';

/**
 * World position of a bench part's terminal post.
 *
 * Returns null for an unknown pin instead of silently collapsing to the part
 * origin: a wrong wire endpoint must fail visibly, not draw to a made-up spot.
 */
export function benchPinWorld(part: PartInstance, pinId: string): { x: number; y: number; z: number } | null {
  const spec = PARTS[part.kind];
  const pin = spec.pins.find((p) => p.id === pinId);
  if (!pin) return null;
  const x = (part.bench?.x ?? 0) + (pin.bx ?? 0);
  const z = (part.bench?.z ?? 0) + (pin.bz ?? 0);
  const y = (spec.bench?.h ?? 1) + 0.55;
  return { x, y, z };
}

/** Resolve any wire endpoint to a world point (bench post or breadboard hole). */
export function terminalWorld(circuit: Circuit, ref: TerminalRef): THREE.Vector3 | null {
  if (ref.type === 'hole') {
    const w = holeWorld(ref.hole, circuit.parts);
    return w ? new THREE.Vector3(w.x, 1.31, w.z) : null;
  }
  const part = circuit.parts.find((p) => p.id === ref.part);
  if (!part) return null;
  if (PARTS[part.kind].bench) {
    const w = benchPinWorld(part, ref.pin);
    return w ? new THREE.Vector3(w.x, w.y, w.z) : null;
  }
  const board = circuit.parts.find((p) => p.kind === 'breadboard');
  const holes = board ? partPinHoles(part, board) : {};
  const hole = holes[ref.pin];
  if (!hole) return null;
  const w = holeWorld(hole, circuit.parts);
  return w ? new THREE.Vector3(w.x, 1.31, w.z) : null;
}
