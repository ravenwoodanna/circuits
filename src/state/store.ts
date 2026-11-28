import { create } from 'zustand';
import type {
  Circuit,
  PartInstance,
  PartKind,
  Snapshot,
  TerminalRef,
  WaveChunk,
  Wire,
} from '../engine/types';
import { PARTS } from '../data/catalog';
import { COLS, ROWS, partPinHoles, type Rail } from '../components/breadboard/model';
import { DEFAULT_CIRCUIT, DEFAULT_CODE, type Example } from '../data/examples';
import { DEFAULT_FLASH_BYTES, DEFAULT_HEX } from '../data/firmware';

export type Tool = 'select' | 'wire' | 'erase';
export type DockTab = 'serial' | 'code' | 'scope' | 'warnings';

const WIRE_COLORS = ['#e2453c', '#20252e', '#39b86b', '#e8b63a', '#3b82f6', '#a855f7', '#f97316'];
let seq = 1;
const uid = (kind: string) => `${kind}_${Date.now().toString(36).slice(-4)}${seq++}`;

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

const BENCH_SLOTS: { x: number; z: number }[] = [
  { x: -44, z: 16 },
  { x: -44, z: -16 },
  { x: 44, z: 16 },
  { x: 44, z: -16 },
  { x: -54, z: 0 },
  { x: 54, z: 0 },
  { x: -44, z: 0 },
  { x: 44, z: 0 },
];

function specPinsFor(kind: PartKind) {
  return PARTS[kind].pins;
}

function holesFor(part: PartInstance, board: PartInstance | undefined): string[] {
  const map = partPinHoles(part, board);
  return Object.values(map);
}

function findBoardSpot(circuit: Circuit, kind: PartKind): { col: number; row: number; boardId?: string } {
  const board = circuit.parts.find((p) => p.kind === 'breadboard');
  if (!board) return { col: 20, row: 0 };
  const spec = PARTS[kind];
  const maxDc = spec.pins.reduce((m, p) => Math.max(m, p.dc), 0);
  const maxDr = spec.pins.reduce((m, p) => Math.max(m, p.dr), 0);
  const occupied = new Set<string>();
  for (const p of circuit.parts) {
    if (PARTS[p.kind].bench) continue;
    if ((p.boardId ?? board.id) !== board.id) continue;
    for (const h of holesFor(p, board)) occupied.add(h);
  }
  const rowChoices = [0, 5, 1, 6, 2, 7, 3, 8, 4, 9];
  for (const row of rowChoices) {
    if (row + maxDr >= ROWS.length) continue;
    for (let col = 2; col + maxDc < COLS - 2; col += 1) {
      const temp: PartInstance = { ...({} as PartInstance), id: 'tmp', kind, col, row, boardId: board.id, params: {}, seed: 1 };
      const holes = holesFor(temp, board);
      if (holes.length === 0) continue;
      if (!holes.some((h) => occupied.has(h))) return { col, row, boardId: board.id };
    }
  }
  return { col: 20, row: 0, boardId: board.id };
}

function findBenchSpot(circuit: Circuit): { x: number; z: number } {
  for (const slot of BENCH_SLOTS) {
    const clash = circuit.parts.some(
      (p) => p.bench && Math.hypot(p.bench.x - slot.x, p.bench.z - slot.z) < 9,
    );
    if (!clash) return slot;
  }
  const n = circuit.parts.filter((p) => p.bench).length;
  return { x: 60 + (n % 3) * 12, z: -20 + Math.floor(n / 3) * 12 };
}

export interface AppState {
  circuit: Circuit;
  selectedId: string | null;
  selectedWireId: string | null;
  hoverPart: string | null;
  tool: Tool;
  wireStart: TerminalRef | null;
  wirePreview: { x: number; z: number } | null;

  running: boolean;
  speed: number;
  simReady: boolean;
  snapshot: Snapshot | null;
  waves: WaveChunk[];
  serial: string;
  logs: string[];

  code: string;
  hex: string;
  flashBytes: number;
  compiling: boolean;
  compileError: string | null;

  dock: DockTab;
  paletteOpen: boolean;
  examplesOpen: boolean;
  booting: boolean;
  dragging: boolean;

  structRev: number;
  paramRev: number;

  addPart: (kind: PartKind) => void;
  removePart: (id: string) => void;
  selectPart: (id: string | null) => void;
  selectWire: (id: string | null) => void;
  setHoverPart: (id: string | null) => void;
  setParam: (id: string, key: string, value: number | string | boolean) => void;
  moveBenchPart: (id: string, x: number, z: number) => void;
  plugPart: (id: string, boardId: string, col: number, row: number) => void;
  rotatePart: (id: string) => void;

  setTool: (tool: Tool) => void;
  startWire: (ref: TerminalRef) => void;
  completeWire: (ref: TerminalRef) => void;
  cancelWire: () => void;
  setWirePreview: (p: { x: number; z: number } | null) => void;
  removeWire: (id: string) => void;

  setRunning: (v: boolean) => void;
  setSpeed: (v: number) => void;
  setSimReady: (v: boolean) => void;
  setSnapshot: (s: Snapshot) => void;
  pushWave: (w: WaveChunk) => void;
  appendSerial: (s: string) => void;
  clearSerial: () => void;
  log: (s: string) => void;

  setCode: (code: string) => void;
  setFirmware: (hex: string, flashBytes: number) => void;
  setCompiling: (v: boolean) => void;
  setCompileError: (v: string | null) => void;

  setDock: (d: DockTab) => void;
  togglePalette: () => void;
  setExamplesOpen: (v: boolean) => void;
  setBooting: (v: boolean) => void;
  setDragging: (v: boolean) => void;
  loadExample: (ex: Example) => void;
  resetBench: () => void;
}

export const useApp = create<AppState>((set, get) => ({
  circuit: clone(DEFAULT_CIRCUIT),
  selectedId: null,
  selectedWireId: null,
  hoverPart: null,
  tool: 'select',
  wireStart: null,
  wirePreview: null,

  running: true,
  speed: 1,
  simReady: false,
  snapshot: null,
  waves: [],
  serial: '',
  logs: [],

  code: DEFAULT_CODE,
  hex: DEFAULT_HEX,
  flashBytes: DEFAULT_FLASH_BYTES,
  compiling: false,
  compileError: null,

  dock: 'serial',
  paletteOpen: true,
  examplesOpen: false,
  booting: true,
  dragging: false,

  structRev: 0,
  paramRev: 0,

  addPart: (kind) => {
    const state = get();
    const spec = PARTS[kind];
    const id = uid(kind);
    const base: PartInstance = {
      id,
      kind,
      col: 0,
      row: 0,
      params: { ...spec.defaults },
      seed: seq * 37 + 11,
    };
    if (spec.bench) {
      base.bench = findBenchSpot(state.circuit);
    } else {
      const spot = findBoardSpot(state.circuit, kind);
      base.col = spot.col;
      base.row = spot.row;
      base.boardId = spot.boardId;
    }
    const circuit: Circuit = {
      ...state.circuit,
      parts: [...state.circuit.parts, base],
    };
    set({ circuit, selectedId: id, selectedWireId: null, structRev: state.structRev + 1, tool: 'select' });
  },

  removePart: (id) => {
    const state = get();
    const part = state.circuit.parts.find((p) => p.id === id);
    if (!part) return;
    const board = state.circuit.parts.find((p) => p.kind === 'breadboard');
    const holes = new Set(holesFor(part, board));
    const wires = state.circuit.wires.filter((w) => {
      const touchesPin = (r: TerminalRef) => r.type === 'pin' && r.part === id;
      const touchesHole = (r: TerminalRef) => r.type === 'hole' && holes.has(r.hole);
      return !touchesPin(w.a) && !touchesPin(w.b) && !touchesHole(w.a) && !touchesHole(w.b);
    });
    set({
      circuit: { ...state.circuit, parts: state.circuit.parts.filter((p) => p.id !== id), wires },
      selectedId: state.selectedId === id ? null : state.selectedId,
      structRev: state.structRev + 1,
    });
  },

  selectPart: (id) => set({ selectedId: id, selectedWireId: null }),
  selectWire: (id) => set({ selectedWireId: id, selectedId: null }),
  setHoverPart: (id) => set({ hoverPart: id }),

  setParam: (id, key, value) => {
    const state = get();
    const parts = state.circuit.parts.map((p) =>
      p.id === id ? { ...p, params: { ...p.params, [key]: value } } : p,
    );
    set({
      circuit: { ...state.circuit, parts },
      paramRev: state.paramRev + 1,
    });
  },

  moveBenchPart: (id, x, z) => {
    const state = get();
    const parts = state.circuit.parts.map((p) => (p.id === id ? { ...p, bench: { x, z } } : p));
    set({ circuit: { ...state.circuit, parts }, structRev: state.structRev + 1 });
  },

  plugPart: (id, boardId, col, row) => {
    const state = get();
    const parts = state.circuit.parts.map((p) => (p.id === id ? { ...p, boardId, col, row } : p));
    set({ circuit: { ...state.circuit, parts }, structRev: state.structRev + 1 });
  },

  rotatePart: (id) => {
    const state = get();
    const parts = state.circuit.parts.map((p) => {
      if (p.id !== id) return p;
      // Rotate the footprint 90 degrees by swapping the row band. Through-hole
      // parts stay on the same pins; this simply flips them to the other half.
      const row = p.row < 5 ? p.row + 5 : p.row - 5;
      return { ...p, row };
    });
    set({ circuit: { ...state.circuit, parts }, structRev: state.structRev + 1 });
  },

  setTool: (tool) =>
    set({
      tool,
      wireStart: tool === 'wire' ? get().wireStart : null,
      wirePreview: null,
      selectedWireId: tool === 'erase' ? get().selectedWireId : null,
    }),

  startWire: (ref) => set({ wireStart: ref }),
  completeWire: (ref) => {
    const state = get();
    const a = state.wireStart;
    if (!a) {
      set({ wireStart: ref });
      return;
    }
    const same =
      (a.type === 'pin' && ref.type === 'pin' && a.part === ref.part && a.pin === ref.pin) ||
      (a.type === 'hole' && ref.type === 'hole' && a.hole === ref.hole);
    if (same) {
      set({ wireStart: null, wirePreview: null });
      return;
    }
    const exists = state.circuit.wires.some((w) => {
      const eq = (x: TerminalRef, y: TerminalRef) =>
        (x.type === 'pin' && y.type === 'pin' && x.part === y.part && x.pin === y.pin) ||
        (x.type === 'hole' && y.type === 'hole' && x.hole === y.hole);
      return (eq(w.a, a) && eq(w.b, ref)) || (eq(w.a, ref) && eq(w.b, a));
    });
    if (exists) {
      set({ wireStart: null, wirePreview: null });
      return;
    }
    const wire: Wire = {
      id: uid('w'),
      a,
      b: ref,
      color: WIRE_COLORS[state.circuit.wires.length % WIRE_COLORS.length],
    };
    set({
      circuit: { ...state.circuit, wires: [...state.circuit.wires, wire] },
      wireStart: null,
      wirePreview: null,
      structRev: state.structRev + 1,
    });
  },
  cancelWire: () => set({ wireStart: null, wirePreview: null }),
  setWirePreview: (p) => set({ wirePreview: p }),

  removeWire: (id) => {
    const state = get();
    set({
      circuit: { ...state.circuit, wires: state.circuit.wires.filter((w) => w.id !== id) },
      selectedWireId: state.selectedWireId === id ? null : state.selectedWireId,
      structRev: state.structRev + 1,
    });
  },

  setRunning: (v) => set({ running: v }),
  setSpeed: (v) => set({ speed: v }),
  setSimReady: (v) => set({ simReady: v }),
  setSnapshot: (s) => set({ snapshot: s }),
  pushWave: (w) =>
    set((state) => {
      const waves = [...state.waves, w];
      return { waves: waves.length > 48 ? waves.slice(waves.length - 48) : waves };
    }),
  appendSerial: (s) =>
    set((state) => {
      const next = state.serial + s;
      return { serial: next.length > 60_000 ? next.slice(-30_000) : next };
    }),
  clearSerial: () => set({ serial: '' }),
  log: (s) =>
    set((state) => ({
      logs: [...state.logs.slice(-199), `${new Date().toLocaleTimeString()}  ${s}`],
    })),

  setCode: (code) => set({ code }),
  setFirmware: (hex, flashBytes) => set({ hex, flashBytes, compileError: null }),
  setCompiling: (v) => set({ compiling: v }),
  setCompileError: (v) => set({ compileError: v }),

  setDock: (d) => set({ dock: d }),
  togglePalette: () => set((s) => ({ paletteOpen: !s.paletteOpen })),
  setExamplesOpen: (v) => set({ examplesOpen: v }),
  setBooting: (v) => set({ booting: v }),
  setDragging: (v) => set({ dragging: v }),

  loadExample: (ex) => {
    const state = get();
    set({
      circuit: clone(ex.circuit),
      code: ex.code,
      hex: ex.useDefaultFirmware ? DEFAULT_HEX : state.hex,
      flashBytes: ex.useDefaultFirmware ? DEFAULT_FLASH_BYTES : state.flashBytes,
      selectedId: null,
      selectedWireId: null,
      tool: 'select',
      wireStart: null,
      wirePreview: null,
      examplesOpen: false,
      serial: '',
      waves: [],
      snapshot: null,
      structRev: state.structRev + 1,
      dock: 'serial',
    });
  },

  resetBench: () => {
    const state = get();
    set({
      circuit: clone(DEFAULT_CIRCUIT),
      code: DEFAULT_CODE,
      hex: DEFAULT_HEX,
      flashBytes: DEFAULT_FLASH_BYTES,
      selectedId: null,
      selectedWireId: null,
      tool: 'select',
      wireStart: null,
      serial: '',
      waves: [],
      snapshot: null,
      structRev: state.structRev + 1,
    });
  },
}));

export const RAIL_ORDER: Rail[] = ['top+', 'top-', 'bot-', 'bot+'];
export { specPinsFor };
