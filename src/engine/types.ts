// Shared types for the circuit model, simulation engine and UI.
// These types are intentionally serialisable so they can cross the
// UI <-> simulation-worker boundary without special handling.

export type PartKind =
  | 'breadboard'
  | 'resistor'
  | 'led'
  | 'npn'
  | 'capacitor'
  | 'inductor'
  | 'diode'
  | 'potentiometer'
  | 'button'
  | 'supply'
  | 'battery'
  | 'arduino'
  | 'multimeter'
  | 'scope';

export type ParamValue = number | string | boolean;

export type DamageType = 'open' | 'short' | 'burnt' | 'trip';

export interface PartInstance {
  id: string;
  kind: PartKind;
  /** Breadboard column for through-hole parts (0..62). */
  col: number;
  /** Breadboard row for through-hole parts (0..9 = a..j). */
  row: number;
  /** Which breadboard this through-hole part is plugged into. */
  boardId?: string;
  /** Bench position for instruments / boards. */
  bench?: { x: number; z: number };
  params: Record<string, ParamValue>;
  /** Deterministic seed used to draw this part's manufacturing spread. */
  seed: number;
  damage?: DamageType;
  /** Accumulated overstress in seconds, used by the failure model. */
  stress?: number;
  label?: string;
}

export type TerminalRef =
  | { type: 'hole'; board: string; hole: string }
  | { type: 'pin'; part: string; pin: string };

export interface Wire {
  id: string;
  a: TerminalRef;
  b: TerminalRef;
  color: string;
}

export interface Circuit {
  parts: PartInstance[];
  wires: Wire[];
  /** Schema version for saved projects. */
  version?: number;
}

export type DigitalPinState = 'high' | 'low' | 'input' | 'pullup' | 'unknown';

export interface PinSnapshot {
  state: DigitalPinState;
  /** Measured pin voltage from the last analog solution. */
  volts: number;
}

export interface PartReading {
  /** Current through the part's main branch, amps (signed). */
  current: number;
  /** Voltage across the part, volts. */
  voltage: number;
  /** Dissipated power, watts. */
  power: number;
  /** Datasheet-relative utilisation, 1 = at rating. */
  load: number;
}

export type WarningSeverity = 'info' | 'warn' | 'fault';

export interface Warning {
  id: string;
  severity: WarningSeverity;
  code: string;
  title: string;
  detail: string;
  partId?: string;
  netId?: string;
}

export interface ScopeChannelConfig {
  /** Part id of the oscilloscope. */
  scopeId: string;
  /** Net ids that CH1 / CH2 / GND probes land on. */
  ch1?: string;
  ch2?: string;
  gnd?: string;
  voltsPerDiv: number;
  timePerDiv: number;
  offset1: number;
  offset2: number;
  triggerLevel: number;
  triggerChannel: 1 | 2;
  running: boolean;
}

export interface ScopeSample {
  t: number;
  ch1: number;
  ch2: number;
}

export interface WaveChunk {
  t0: number;
  /** Sample spacing of the node/current arrays. */
  dt: number;
  /** Sample spacing of the scope channel arrays (finer). */
  chDt: number;
  ch1: Float32Array;
  ch2: Float32Array;
  /** Decimated node voltages for meter readout interpolation. */
  nodes: Record<string, Float32Array>;
  /** Part currents for the glow/flow animation. */
  currents: Record<string, Float32Array>;
}

export interface Snapshot {
  time: number;
  running: boolean;
  mode: 'dc' | 'transient' | 'idle';
  speed: number;
  nodes: Record<string, number>;
  pins: Record<string, PinSnapshot>;
  readings: Record<string, PartReading>;
  warnings: Warning[];
  serial: string;
  scope: {
    ch1Net?: string;
    ch2Net?: string;
    gndNet?: string;
  };
  /** Meter display, already formatted by the engine. */
  meters: Record<
    string,
    { value: number; unit: string; text: string; overRange: boolean; mode: string }
  >;
  supply: Record<string, { volts: number; amps: number; cc: boolean; tripped: boolean }>;
  avr: {
    loaded: boolean;
    running: boolean;
    flashBytes: number;
    pc: number;
    cycles: number;
    serialOpen: boolean;
  };
  damage: Record<string, DamageType>;
  simTime: number;
}

export interface EngineInit {
  type: 'init';
}

export interface EngineLoad {
  type: 'load';
  circuit: Circuit;
  scope?: ScopeChannelConfig;
  hex?: string;
  flashBytes?: number;
}

export interface EngineRun {
  type: 'run';
  running: boolean;
}

export interface EngineSpeed {
  type: 'speed';
  speed: number;
}

export interface EngineReset {
  type: 'reset';
}

export interface EngineUpdate {
  type: 'update';
  circuit: Circuit;
  scope?: ScopeChannelConfig;
}

export interface EngineHex {
  type: 'hex';
  hex: string;
  flashBytes: number;
}

export type ToEngine =
  | EngineInit
  | EngineLoad
  | EngineRun
  | EngineSpeed
  | EngineReset
  | EngineUpdate
  | EngineHex;

export type FromEngine =
  | { type: 'ready' }
  | { type: 'snapshot'; snapshot: Snapshot }
  | { type: 'wave'; chunk: WaveChunk }
  | { type: 'serial'; text: string }
  | { type: 'error'; message: string }
  | { type: 'log'; message: string };

/** Datasheet-backed component description used by the palette and inspector. */
export interface ParamSpec {
  key: string;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  default: number;
  options?: { label: string; value: number }[];
}

export interface SpecLine {
  label: string;
  value: string;
  note?: string;
}

export interface PinSpec {
  id: string;
  label: string;
  /** Offset in breadboard columns from the part origin. */
  dc: number;
  /** Offset in breadboard rows from the part origin. */
  dr: number;
  /** Bench-local position for instrument/board pins. */
  bx?: number;
  bz?: number;
  role?: string;
}

export interface PartSpec {
  kind: PartKind;
  name: string;
  short: string;
  category: 'Power' | 'Passive' | 'Semiconductor' | 'Input' | 'Output' | 'Board' | 'Instrument';
  description: string;
  manufacturer: string;
  partNumber: string;
  datasheet: string;
  /** Breadboard footprint width in columns. */
  width: number;
  pins: PinSpec[];
  defaults: Record<string, ParamValue>;
  params: ParamSpec[];
  specs: SpecLine[];
  /** Absolute maximum ratings used by the failure model. */
  limits: Record<string, number>;
  bodyColor: string;
  accentColor: string;
  bench?: { w: number; d: number; h: number };
}
