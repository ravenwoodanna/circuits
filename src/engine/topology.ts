import type { Circuit, PartInstance, TerminalRef } from './types';
import { PARTS } from '../data/catalog';
import {
  allHoles,
  holeGroup,
  partPinHoles,
  terminalHole,
  type ParsedHole,
} from '../components/breadboard/model';

/**
 * Generic connectivity solver. The breadboard component supplies the hole
 * topology; this module unions breadboard strips, component pins and wires
 * into electrical nets.
 */

class UnionFind {
  private parent = new Map<string, string>();
  add(x: string) {
    if (!this.parent.has(x)) this.parent.set(x, x);
  }
  find(x: string): string {
    this.add(x);
    let root = x;
    while (this.parent.get(root) !== root) root = this.parent.get(root)!;
    let cur = x;
    while (this.parent.get(cur) !== root) {
      const next = this.parent.get(cur)!;
      this.parent.set(cur, root);
      cur = next;
    }
    return root;
  }
  union(a: string, b: string) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }
}

export interface Topology {
  union: UnionFind;
  /** terminal id -> net id ("0" or "nN") */
  terminalNet: Map<string, string>;
  netTerminals: Map<string, string[]>;
  /** partId -> pinId -> net id */
  partPins: Map<string, Record<string, string>>;
  groundNet: string;
  groundSource: string | null;
  groundCandidates: { partId: string; pin: string; net: string }[];
  netCount: number;
  boards: PartInstance[];
}

export function terminalId(ref: TerminalRef): string {
  // `ref.hole` is already the fully-qualified hole id (`boardId:suffix`),
  // supplied by the breadboard component. Keep the board id as a fallback for
  // older saved projects that stored only the suffix.
  if (ref.type === 'hole') {
    const hole = ref.hole.includes(':') ? ref.hole : `${ref.board}:${ref.hole}`;
    return `hole:${hole}`;
  }
  return `pin:${ref.part}:${ref.pin}`;
}

function boardFor(part: PartInstance, boards: PartInstance[]): PartInstance | undefined {
  if (PARTS[part.kind].bench || part.bench || !part.boardId) return undefined;
  return boards.find((b) => b.id === part.boardId);
}

/**
 * Build the electrical connectivity of a physical breadboard circuit.
 * Wires and breadboard strips are ideal shorts; component pins land in holes;
 * the resulting nets feed ngspice.
 */
export function buildTopology(circuit: Circuit): Topology {
  const uf = new UnionFind();
  const boards = circuit.parts.filter((p) => p.kind === 'breadboard');

  // Breadboard strips and rails, supplied by the breadboard component model.
  for (const board of boards) {
    for (const hole of allHoles(board.id)) {
      uf.add(`hole:${hole}`);
      const group = holeGroup(hole);
      const anchor = `group:${group}`;
      uf.add(anchor);
      uf.union(`hole:${hole}`, anchor);
    }
  }

  // Component pins and their physical insertion into the board.
  for (const part of circuit.parts) {
    const spec = PARTS[part.kind];
    const board = boardFor(part, boards);
    const pinHoles = partPinHoles(part, board);
    for (const pin of spec.pins) {
      const terminal = `pin:${part.id}:${pin.id}`;
      uf.add(terminal);
      if (pinHoles[pin.id]) uf.union(terminal, `hole:${pinHoles[pin.id]}`);
    }
  }

  // Wires.
  for (const wire of circuit.wires) {
    const a = terminalId(wire.a);
    const b = terminalId(wire.b);
    uf.add(a);
    uf.add(b);
    uf.union(a, b);
  }

  // Collect roots and pick a ground reference.
  const allTerminals: string[] = [];
  for (const part of circuit.parts) {
    for (const pin of PARTS[part.kind].pins) allTerminals.push(`pin:${part.id}:${pin.id}`);
  }
  for (const wire of circuit.wires) {
    allTerminals.push(terminalId(wire.a), terminalId(wire.b));
  }

  const rootTerminals = new Map<string, string[]>();
  for (const t of allTerminals) {
    const r = uf.find(t);
    if (!rootTerminals.has(r)) rootTerminals.set(r, []);
    rootTerminals.get(r)!.push(t);
  }

  const groundCandidates: { partId: string; pin: string; net: string; priority: number }[] = [];
  for (const part of circuit.parts) {
    const spec = PARTS[part.kind];
    for (const pin of spec.pins) {
      const role = pin.role ?? '';
      let isGround = false;
      if (part.kind === 'supply' || part.kind === 'battery') isGround = role === 'negative';
      else if (part.kind === 'arduino') isGround = role === 'ground';
      if (!isGround) continue;
      const root = uf.find(`pin:${part.id}:${pin.id}`);
      groundCandidates.push({
        partId: part.id,
        pin: pin.id,
        net: root,
        priority: part.kind === 'supply' || part.kind === 'battery' ? 0 : 1,
      });
    }
  }
  groundCandidates.sort((a, b) => a.priority - b.priority);

  // Assign net ids. Ground is "0"; others n1, n2 ... deterministic.
  const netNames = new Map<string, string>();
  let groundRoot: string | null = groundCandidates[0]?.net ?? null;
  if (!groundRoot && rootTerminals.size > 0) {
    groundRoot = [...rootTerminals.entries()].sort((a, b) => b[1].length - a[1].length)[0][0];
  }
  const otherRoots = [...rootTerminals.keys()].filter((r) => r !== groundRoot).sort();
  if (groundRoot) netNames.set(groundRoot, '0');
  otherRoots.forEach((r, i) => netNames.set(r, `n${i + 1}`));

  const terminalNet = new Map<string, string>();
  const netTerminals = new Map<string, string[]>();
  for (const [root, terminals] of rootTerminals) {
    const name = netNames.get(root);
    if (!name) continue;
    netTerminals.set(name, terminals);
    for (const t of terminals) terminalNet.set(t, name);
  }

  const partPins = new Map<string, Record<string, string>>();
  for (const part of circuit.parts) {
    const pins: Record<string, string> = {};
    for (const pin of PARTS[part.kind].pins) {
      const net = terminalNet.get(`pin:${part.id}:${pin.id}`);
      if (net) pins[pin.id] = net;
    }
    partPins.set(part.id, pins);
  }

  return {
    union: uf,
    terminalNet,
    netTerminals,
    partPins,
    groundNet: '0',
    groundSource: groundCandidates[0] ? `${groundCandidates[0].partId}.${groundCandidates[0].pin}` : null,
    groundCandidates,
    netCount: netTerminals.size,
    boards,
  };
}

export function pinNet(topo: Topology, partId: string, pinId: string): string | undefined {
  return topo.partPins.get(partId)?.[pinId];
}

export { terminalHole, holeGroup, type ParsedHole };
