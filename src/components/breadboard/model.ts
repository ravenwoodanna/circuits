import type { PartInstance } from '../../engine/types';
import { PARTS } from '../../data/catalog';

/**
 * Breadboard component model.
 *
 * This module owns everything that is true about a physical 830-point
 * breadboard: its hole grid, which holes are internally common, and how a
 * through-hole part's pins land in it. The rest of the app treats the board
 * as just another component.
 */

export const COLS = 63;
export const TOP_ROWS = ['a', 'b', 'c', 'd', 'e'] as const;
export const BOTTOM_ROWS = ['f', 'g', 'h', 'i', 'j'] as const;
export const ROWS = [...TOP_ROWS, ...BOTTOM_ROWS] as const;
export const RAIL_HOLES = 50;
export const RAILS = ['top+', 'top-', 'bot-', 'bot+'] as const;
export type Rail = (typeof RAILS)[number];

export const ROW_Z: Record<string, number> = {
  a: -6.2,
  b: -5.2,
  c: -4.2,
  d: -3.2,
  e: -2.2,
  f: 2.2,
  g: 3.2,
  h: 4.2,
  i: 5.2,
  j: 6.2,
};
export const RAIL_Z: Record<Rail, number> = {
  'top+': -9.6,
  'top-': -8.4,
  'bot-': 8.4,
  'bot+': 9.6,
};
export const BOARD_W = COLS + 3;
export const BOARD_D = 22;

export const RAIL_COLOR: Record<Rail, string> = {
  'top+': '#d94a4a',
  'top-': '#3a6fd8',
  'bot-': '#3a6fd8',
  'bot+': '#d94a4a',
};

export function makeHole(boardId: string, suffix: string): string {
  return `${boardId}:${suffix}`;
}

export function terminalHole(boardId: string, col: number, row: string): string {
  return makeHole(boardId, `t:${col}:${row}`);
}

export function railHole(boardId: string, rail: Rail, index: number): string {
  return makeHole(boardId, `r:${rail}:${index}`);
}

export type ParsedHole =
  | { boardId: string; kind: 'terminal'; col: number; row: string }
  | { boardId: string; kind: 'rail'; rail: Rail; index: number }
  | null;

export function parseHole(hole: string): ParsedHole {
  const parts = hole.split(':');
  if (parts.length < 3) return null;
  const boardId = parts[0];
  const kind = parts[1];
  if (kind === 'r') {
    const rail = parts[2] as Rail;
    const index = Number(parts[3]);
    if (!RAILS.includes(rail) || !Number.isInteger(index)) return null;
    return { boardId, kind: 'rail', rail, index };
  }
  if (kind === 't') {
    const col = Number(parts[2]);
    const row = parts[3];
    if (!Number.isInteger(col) || !row || !ROWS.includes(row as (typeof ROWS)[number])) return null;
    return { boardId, kind: 'terminal', col, row };
  }
  return null;
}

export function holeSuffix(hole: string): string {
  const i = hole.indexOf(':');
  return i >= 0 ? hole.slice(i + 1) : hole;
}

export function holeCoordLocal(hole: string): { x: number; z: number } | null {
  const p = parseHole(hole);
  if (!p) return null;
  if (p.kind === 'rail') {
    return { x: (p.index - (RAIL_HOLES - 1) / 2) * 1.0, z: RAIL_Z[p.rail] };
  }
  return { x: p.col - (COLS - 1) / 2, z: ROW_Z[p.row] };
}

/** Which holes are electrically common on this breadboard. */
export function holeGroup(hole: string): string {
  const p = parseHole(hole);
  if (!p) return hole;
  if (p.kind === 'rail') return `${p.boardId}:rail:${p.rail}`;
  return `${p.boardId}:strip:${p.col}:${p.row <= 'e' ? 'top' : 'bot'}`;
}

/** Nearest hole in board-local coordinates. Returns the full hole id. */
export function nearestHoleLocal(boardId: string, x: number, z: number): string | null {
  let best: { suffix: string; d: number } | null = null;
  for (const rail of RAILS) {
    if (Math.abs(z - RAIL_Z[rail]) > 0.8) continue;
    const idx = Math.round(x + (RAIL_HOLES - 1) / 2);
    if (idx < 0 || idx >= RAIL_HOLES) continue;
    const d = Math.hypot(x - ((idx - (RAIL_HOLES - 1) / 2) * 1.0), z - RAIL_Z[rail]);
    if (d < 0.62 && (!best || d < best.d)) best = { suffix: `r:${rail}:${idx}`, d };
  }
  if (Math.abs(x) <= (COLS - 1) / 2 + 0.6) {
    const col = Math.round(x + (COLS - 1) / 2);
    if (col >= 0 && col < COLS) {
      for (const row of ROWS) {
        const d = Math.hypot(x - (col - (COLS - 1) / 2), z - ROW_Z[row]);
        if (d < 0.62 && (!best || d < best.d)) best = { suffix: `t:${col}:${row}`, d };
      }
    }
  }
  return best ? makeHole(boardId, best.suffix) : null;
}

export function boardCenter(board: PartInstance): { x: number; z: number } {
  return { x: board.bench?.x ?? 0, z: board.bench?.z ?? 0 };
}

/** World position of a hole, including the board's placement. */
export function holeWorld(hole: string, boards: PartInstance[]): { x: number; z: number } | null {
  const p = parseHole(hole);
  if (!p) return null;
  const board = boards.find((b) => b.id === p.boardId);
  if (!board) return null;
  const c = boardCenter(board);
  const local = holeCoordLocal(hole);
  if (!local) return null;
  return { x: c.x + local.x, z: c.z + local.z };
}

/** Pin offsets for a through-hole part, expressed as full hole ids. */
export function partPinHoles(part: PartInstance, board: PartInstance | undefined): Record<string, string> {
  const spec = PARTS[part.kind];
  if (spec.bench || !board) return {};
  const out: Record<string, string> = {};
  for (const pin of spec.pins) {
    const col = part.col + pin.dc;
    const rowIdx = part.row + pin.dr;
    if (col < 0 || col >= COLS || rowIdx < 0 || rowIdx >= ROWS.length) continue;
    out[pin.id] = terminalHole(board.id, col, ROWS[rowIdx]);
  }
  return out;
}

/** All hole ids for one board (used by connectivity and hit testing). */
export function* allHoles(boardId: string): Generator<string> {
  for (let col = 0; col < COLS; col++) {
    for (const row of TOP_ROWS) yield terminalHole(boardId, col, row);
    for (const row of BOTTOM_ROWS) yield terminalHole(boardId, col, row);
  }
  for (const rail of RAILS) {
    for (let i = 0; i < RAIL_HOLES; i++) yield railHole(boardId, rail, i);
  }
}

export const BOARD_TOTAL_HOLES = COLS * 10 + RAILS.length * RAIL_HOLES;
