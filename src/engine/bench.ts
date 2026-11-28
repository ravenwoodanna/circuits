import type {
  Circuit,
  DamageType,
  DigitalPinState,
  PartReading,
  Snapshot,
  Warning,
  WaveChunk,
} from './types';
import { PARTS } from '../data/catalog';
import { AvrRuntime } from './avr';
import { SpiceEngine } from './spice';
import { buildNetlist, type NetlistResult, type PinEvent } from './netlist';
import { computeMeters, computeReadings, indexSpice, type SpiceIndex } from './measure';
import { analyze } from './analysis';

const CHUNK = 0.05; // seconds of analog time per ngspice run
const STEP = 25e-6; // ngspice max timestep
const BUFFER = 0.12; // keep this much solved audio... er, waveform ahead of playback
const DECIMATE = 8; // store/display one point per 200 us
const SCOPE_DECIMATE = 2; // scope gets 50 us resolution
const MAX_CHUNKS = 90; // ~4.5 s of history

interface InternalChunk {
  t0: number;
  dt: number;
  chDt?: number;
  nodes: Record<string, Float32Array>;
  currents: Record<string, Float32Array>;
  loads: Record<string, Float32Array>;
  powers: Record<string, Float32Array>;
  voltages: Record<string, Float32Array>;
  ch1: Float32Array;
  ch2: Float32Array;
}

export interface BenchCallbacks {
  onSnapshot?: (s: Snapshot) => void;
  onWave?: (w: WaveChunk) => void;
  onSerial?: (text: string) => void;
  onLog?: (text: string) => void;
}

interface IcState {
  nodeVoltages: Record<string, number>;
  inductorCurrents: Record<string, number>;
}

/**
 * The bench engine owns one AVR and one ngspice instance.
 *
 * It runs the AVR ahead by a small buffer, records every pin transition, then
 * asks ngspice for a transient solution over that window with PWL pin drivers.
 * Analog results feed back into the AVR's ADC with one-buffer latency, which
 * is the same compromise a real-time co-simulation makes.
 */
export class BenchEngine {
  private spice = new SpiceEngine();
  private circuit: Circuit = { parts: [], wires: [] };
  private avr: AvrRuntime | null = null;
  private hex = '';
  private netlist: NetlistResult | null = null;
  private callbacks: BenchCallbacks = {};

  running = false;
  speed = 1;
  playTime = 0;
  avrTime = 0;
  solvedTime = 0;
  initialized = false;
  busy = false;

  private chunks: InternalChunk[] = [];
  private lastNodeV: Record<string, number> = { '0': 0 };
  private lastIc: IcState = { nodeVoltages: {}, inductorCurrents: {} };
  private damage: Record<string, DamageType> = {};
  private stress: Record<string, number> = {};
  private warnings: Warning[] = [];
  private serialTotal = '';
  private pinTimeline: Record<string, { t: number; state: DigitalPinState }[]> = {};
  private eventCursor = 0;
  private lastSnapshotAt = 0;
  private lastError = '';
  private analogNets: Record<number, string | undefined> = {};
  private dirty = true;

  constructor(callbacks: BenchCallbacks = {}) {
    this.callbacks = callbacks;
  }

  private log(msg: string) {
    this.callbacks.onLog?.(msg);
  }

  async init(circuit: Circuit, hex?: string) {
    await this.spice.start();
    this.circuit = circuit;
    if (hex !== undefined) this.hex = hex;
    this.resetRuntime();
    this.initialized = true;
    await this.runInitialOp();
    this.emitSnapshot(true);
  }

  private resetRuntime() {
    this.playTime = 0;
    this.avrTime = 0;
    this.solvedTime = 0;
    this.chunks = [];
    this.lastNodeV = { '0': 0 };
    this.lastIc = { nodeVoltages: {}, inductorCurrents: {} };
    this.damage = {};
    this.stress = {};
    this.warnings = [];
    this.serialTotal = '';
    this.pinTimeline = {};
    this.eventCursor = 0;
    this.lastError = '';
    this.avr = null;
    if (this.hex) {
      try {
        this.avr = new AvrRuntime(this.hex);
        for (const [pin, state] of Object.entries(this.avr.pinStates)) {
          this.pinTimeline[pin] = [{ t: 0, state }];
        }
      } catch (err) {
        this.lastError = `AVR load failed: ${String(err)}`;
        this.log(this.lastError);
      }
    }
    this.dirty = true;
  }

  async load(circuit: Circuit, hex?: string) {
    this.circuit = circuit;
    if (hex !== undefined && hex !== this.hex) {
      this.hex = hex;
      this.resetRuntime();
      this.dirty = true;
    } else {
      this.damage = {};
      this.stress = {};
      this.playTime = 0;
      this.avrTime = 0;
      this.solvedTime = 0;
      this.chunks = [];
      this.warnings = [];
      this.serialTotal = '';
      this.pinTimeline = {};
      this.eventCursor = 0;
      if (this.avr) {
        for (const [pin, state] of Object.entries(this.avr.pinStates)) {
          this.pinTimeline[pin] = [{ t: 0, state }];
        }
      }
      this.dirty = true;
    }
    await this.runInitialOp();
    this.emitSnapshot(true);
  }

  async loadHex(hex: string, flashBytes: number) {
    void flashBytes;
    this.hex = hex;
    this.resetRuntime();
    this.playTime = 0;
    this.avrTime = 0;
    this.solvedTime = 0;
    this.chunks = [];
    this.warnings = [];
    await this.runInitialOp();
    this.emitSnapshot(true);
  }

  setRunning(running: boolean) {
    this.running = running;
  }

  setSpeed(speed: number) {
    this.speed = Math.max(0.05, Math.min(5, speed));
  }

  async reset() {
    this.running = false;
    this.resetRuntime();
    await this.runInitialOp();
    this.emitSnapshot(true);
  }

  async update(circuit: Circuit) {
    this.circuit = circuit;
    this.dirty = true;
    // Keep the AVR state and the history already played, but restart the
    // analog solution at the current playback position with fresh ICs.
    this.chunks = this.chunks.filter((c) => c.t0 < this.playTime - 1e-9);
    this.solvedTime = this.playTime;
    this.lastIc = {
      nodeVoltages: { ...this.currentNodesAt(this.playTime) },
      inductorCurrents: { ...this.lastIc.inductorCurrents },
    };
    if (!this.avr) {
      await this.runInitialOp();
    } else {
      await this.runInitialOp(true);
    }
    this.emitSnapshot(true);
  }

  private async runInitialOp(keepTime = false) {
    const pinStates = this.currentPinStates(this.playTime);
    const nl = buildNetlist({
      circuit: this.circuit,
      pinStates,
      analysis: 'op',
      damaged: this.damage,
    });
    this.netlist = nl;
    this.analogNets = this.buildAnalogNets(nl);
    try {
      const result = await this.spice.run(nl.netlist);
      const index = indexSpice(result.data as { name: string; values: number[] }[]);
      const m = computeReadings(nl, index, 0);
      this.opIndex = index;
      this.lastNodeV = m.nodeV;
      this.lastIc = this.buildIc(nl, index, 0, m.nodeV);
      this.warnings = analyze({
        circuit: this.circuit,
        netlist: nl,
        readings: m.readings,
        pinCurrents: m.pinCurrents,
        nodeV: m.nodeV,
        pinStates,
        damage: this.damage,
      });
      this.lastError = '';
    } catch (err) {
      this.lastError = String(err);
      this.log(`ngspice OP failed: ${this.lastError}`);
      this.warnings = [
        {
          id: 'sim-error',
          severity: 'fault',
          code: 'sim-error',
          title: 'Simulation could not converge',
          detail: this.lastError,
        },
      ];
    }
    if (!keepTime) {
      this.playTime = 0;
      this.avrTime = this.avr?.time ?? 0;
      this.solvedTime = 0;
    }
    this.dirty = false;
  }

  private buildAnalogNets(nl: NetlistResult): Record<number, string | undefined> {
    const out: Record<number, string | undefined> = {};
    const id = nl.arduinoId;
    if (!id) return out;
    const pins = nl.topo.partPins.get(id) ?? {};
    for (let ch = 0; ch < 6; ch++) out[ch] = pins[`A${ch}`];
    return out;
  }

  private buildIc(nl: NetlistResult, index: SpiceIndex, i: number, nodeV: Record<string, number>): IcState {
    const inductorCurrents: Record<string, number> = {};
    for (const el of nl.elements) {
      if (el.kind === 'inductor') {
        const vals = index.values.get(`@${el.element}[i]`.toLowerCase());
        if (vals) inductorCurrents[el.element] = vals[i] ?? 0;
      }
    }
    return { nodeVoltages: { ...nodeV }, inductorCurrents };
  }

  private currentPinStates(t: number): Record<string, DigitalPinState> {
    const out: Record<string, DigitalPinState> = {};
    for (const [pin, timeline] of Object.entries(this.pinTimeline)) {
      out[pin] = stateAt(timeline, t);
    }
    return out;
  }

  /** Run the AVR forward, feeding it the most recent analog node voltages. */
  private runAvrTo(target: number) {
    if (!this.avr) return;
    const avr = this.avr;
    let guard = 0;
    while (avr.time < target - 1e-9) {
      const before = avr.time;
      const byChannel: Record<number, number> = {};
      for (const [ch, net] of Object.entries(this.analogNets)) {
        byChannel[Number(ch)] = net ? (this.lastNodeV[net] ?? 0) : 0;
      }
      avr.setAnalogVoltages(byChannel);
      avr.runTo(Math.min(target, avr.time + 0.01));
      this.ingestEvents();
      const serial = avr.takeSerial();
      if (serial) {
        this.serialTotal += serial;
        if (this.serialTotal.length > 8000) this.serialTotal = this.serialTotal.slice(-4000);
        this.callbacks.onSerial?.(serial);
      }
      // `runTo` works in whole CPU cycles; if the remaining gap is smaller than
      // one cycle it cannot advance and the loop would spin forever.
      if (avr.time <= before || ++guard > 1000) break;
    }
    this.avrTime = avr.time;
  }

  private ingestEvents() {
    if (!this.avr) return;
    const events = this.avr.events;
    for (let i = this.eventCursor; i < events.length; i++) {
      const ev = events[i];
      if (ev.pin === '*') continue;
      const timeline = this.pinTimeline[ev.pin] ?? (this.pinTimeline[ev.pin] = []);
      if (timeline.length && timeline[timeline.length - 1].state === ev.state) continue;
      timeline.push({ t: ev.t, state: ev.state });
    }
    this.eventCursor = events.length;
  }

  private collectPinEvents(t0: number, t1: number): Record<string, PinEvent[]> {
    const out: Record<string, PinEvent[]> = {};
    for (const [pin, timeline] of Object.entries(this.pinTimeline)) {
      const evs: PinEvent[] = [];
      for (const e of timeline) {
        if (e.t > t0 + 1e-12 && e.t <= t1 + 1e-12) evs.push({ t: Math.max(1e-9, e.t - t0), state: e.state });
      }
      if (evs.length) out[pin] = evs;
    }
    return out;
  }

  /** Split a chunk if a pin changes direction (input <-> output), because the
   * Thevenin resistance changes and PWL alone cannot represent that. */
  private nextModeChange(t0: number, t1: number): number | null {
    let best: number | null = null;
    for (const timeline of Object.values(this.pinTimeline)) {
      for (const e of timeline) {
        if (e.t <= t0 + 1e-12) continue;
        if (e.t > t1 + 1e-12) break;
        const prev = stateAt(timeline, e.t - 1e-12);
        const wasOutput = prev === 'high' || prev === 'low';
        const isOutput = e.state === 'high' || e.state === 'low';
        if (wasOutput !== isOutput) {
          if (best === null || e.t < best) best = e.t;
        }
      }
    }
    return best;
  }

  async step(dtWall: number) {
    if (!this.initialized || this.busy) return;
    this.busy = true;
    try {
      if (!this.running) {
        this.emitSnapshot();
        return;
      }
      const dt = Math.max(0, Math.min(dtWall, 0.05)) * this.speed;
      const target = this.playTime + dt;
      if (this.avr) {
        const want = Math.min(target + BUFFER, this.playTime + 0.45);
        if (want > this.avrTime) this.runAvrTo(want);
        let guard = 0;
        while (
          this.solvedTime + 1e-9 < Math.min(this.avrTime, target + BUFFER) &&
          guard++ < 20
        ) {
          await this.solveNextChunk();
          if (!this.running) break;
        }
        this.playTime = Math.max(this.playTime, Math.min(target, this.solvedTime));
      } else {
        this.playTime = target;
        if (this.dirty) await this.runInitialOp(true);
        this.pushDcSample();
      }
      this.emitSnapshot();
    } finally {
      this.busy = false;
    }
  }

  private async solveNextChunk() {
    if (!this.netlist) return;
    const t0 = this.solvedTime;
    let t1 = Math.min(t0 + CHUNK, this.avrTime);
    const modeChange = this.nextModeChange(t0, t1);
    if (modeChange !== null) t1 = Math.min(t1, modeChange + 1e-9);
    if (t1 - t0 < 1e-9) {
      t1 = Math.min(t0 + STEP, this.avrTime);
      if (t1 <= t0) return;
    }
    const pinStates = this.currentPinStates(t0);
    const pinEvents = this.collectPinEvents(t0, t1);
    const nl = buildNetlist({
      circuit: this.circuit,
      pinStates,
      pinEvents,
      analysis: 'tran',
      tstop: t1 - t0,
      step: STEP,
      ic: this.lastIc,
      damaged: this.damage,
    });
    this.netlist = nl;
    this.analogNets = this.buildAnalogNets(nl);
    try {
      const result = await this.spice.run(nl.netlist);
      const index = indexSpice(result.data as { name: string; values: number[] }[]);
      if (!index.points) return;
      this.ingestChunk(nl, index, t0, t1);
      this.lastError = '';
    } catch (err) {
      this.lastError = String(err);
      this.log(`ngspice transient failed: ${this.lastError}`);
      this.running = false;
      this.warnings = [
        {
          id: 'sim-error',
          severity: 'fault',
          code: 'sim-error',
          title: 'Transient simulation failed to converge',
          detail: `${this.lastError}. This usually means a short with no resistance, or a floating node. Check the wiring and add a resistor.`,
        },
      ];
    }
  }

  private ingestChunk(nl: NetlistResult, index: SpiceIndex, t0: number, t1: number) {
    const points = index.points;
    const stepCount = Math.max(1, Math.floor((points - 1) / DECIMATE) + 1);
    const dt = ((t1 - t0) / Math.max(1, points - 1)) * DECIMATE;
    const nodes: Record<string, Float32Array> = {};
    const currents: Record<string, Float32Array> = {};
    const loads: Record<string, Float32Array> = {};
    const powers: Record<string, Float32Array> = {};
    const voltages: Record<string, Float32Array> = {};
    const ch1 = new Float32Array(stepCount);
    const ch2 = new Float32Array(stepCount);
    const scope = nl.scope;
    const chDt = ((t1 - t0) / Math.max(1, points - 1)) * SCOPE_DECIMATE;
    const peak: Record<string, PartReading> = {};

    for (let s = 0; s < stepCount; s++) {
      const i = Math.min(points - 1, s * DECIMATE);
      const nodeV = nodeVoltagesFrom(index, i);
      for (const [name, v] of Object.entries(nodeV)) {
        if (!nodes[name]) nodes[name] = new Float32Array(stepCount);
        nodes[name][s] = v;
      }
      const m = computeReadings(nl, index, i);
      for (const [id, r] of Object.entries(m.readings)) {
        if (!currents[id]) {
          currents[id] = new Float32Array(stepCount);
          loads[id] = new Float32Array(stepCount);
          powers[id] = new Float32Array(stepCount);
          voltages[id] = new Float32Array(stepCount);
        }
        currents[id][s] = r.current;
        loads[id][s] = r.load;
        powers[id][s] = r.power;
        voltages[id][s] = r.voltage;
        const p = peak[id];
        if (!p || r.load > p.load) {
          peak[id] = r;
        } else if (p && r.power > p.power) {
          p.power = r.power;
        }
      }
      ch1[s] = scope?.ch1 ? (nodeV[scope.ch1] ?? 0) - (scope.gnd ? (nodeV[scope.gnd] ?? 0) : 0) : 0;
      ch2[s] = scope?.ch2 ? (nodeV[scope.ch2] ?? 0) - (scope.gnd ? (nodeV[scope.gnd] ?? 0) : 0) : 0;
    }

    const last = points - 1;
    const lastNodeV = nodeVoltagesFrom(index, last);
    this.lastNodeV = lastNodeV;
    this.lastIc = this.buildIc(nl, index, last, lastNodeV);

    const chunk: InternalChunk = { t0, dt, nodes, currents, loads, powers, voltages, ch1, ch2 };
    chunk.chDt = chDt;
    this.chunks.push(chunk);
    if (this.chunks.length > MAX_CHUNKS) this.chunks.shift();

    this.evaluateStress(nl, peak, t1 - t0);

    // Send a decimated view to the UI.
    const ui: WaveChunk = {
      t0,
      dt,
      chDt,
      ch1: decimate(ch1, 1),
      ch2: decimate(ch2, 1),
      nodes: Object.fromEntries(Object.entries(nodes).map(([k, v]) => [k, decimate(v, 1)])),
      currents: Object.fromEntries(Object.entries(currents).map(([k, v]) => [k, decimate(v, 1)])),
    };
    // Scope channels get the finer resolution directly from the raw arrays.
    ui.ch1 = this.scopeArray(index, nl, 1);
    ui.ch2 = this.scopeArray(index, nl, 2);
    this.callbacks.onWave?.(ui);

    this.solvedTime = t1;
    this.dirty = false;
  }

  private scopeArray(index: SpiceIndex, nl: NetlistResult, channel: 1 | 2): Float32Array {
    const scope = nl.scope;
    const net = channel === 1 ? scope?.ch1 : scope?.ch2;
    if (!net) return new Float32Array(0);
    const gnd = scope?.gnd;
    const out = new Float32Array(Math.max(1, Math.floor((index.points - 1) / SCOPE_DECIMATE) + 1));
    for (let s = 0; s < out.length; s++) {
      const i = Math.min(index.points - 1, s * SCOPE_DECIMATE);
      const v = index.values.get(`v(${net})`.toLowerCase())?.[i] ?? 0;
      const g = gnd ? (index.values.get(`v(${gnd})`.toLowerCase())?.[i] ?? 0) : 0;
      out[s] = v - g;
    }
    return out;
  }

  private evaluateStress(nl: NetlistResult, peak: Record<string, PartReading>, dt: number) {
    let damagedNow = false;
    for (const part of this.circuit.parts) {
      const r = peak[part.id];
      if (!r) continue;
      const load = r.load;
      if (load > 1.02) {
        const rate = load > 2 ? 5 : 1;
        this.stress[part.id] = (this.stress[part.id] ?? 0) + dt * rate;
      } else {
        this.stress[part.id] = Math.max(0, (this.stress[part.id] ?? 0) - dt * 0.5);
      }
      const limit = stressLimit(part.kind);
      if ((this.stress[part.id] ?? 0) > limit && !this.damage[part.id]) {
        const d = failureMode(part.kind);
        this.damage[part.id] = d;
        damagedNow = true;
        this.log(`${PARTS[part.kind].short} ${part.id} failed ${d}`);
      }
    }
    if (damagedNow) this.dirty = true;

    const pinStates = this.currentPinStates(this.solvedTime);
    this.warnings = analyze({
      circuit: this.circuit,
      netlist: nl,
      readings: peak,
      pinCurrents: Object.fromEntries(
        Object.entries(peak)
          .filter(([id]) => id.startsWith('arduino:') && id !== 'arduino:5V')
          .map(([id, r]) => [id.slice(8), r.current]),
      ),
      nodeV: this.lastNodeV,
      pinStates,
      damage: this.damage,
    });
  }

  private pushDcSample() {
    if (!this.netlist) return;
    const t0 = Math.floor(this.playTime / 0.05) * 0.05;
    if (this.chunks.some((c) => Math.abs(c.t0 - t0) < 1e-9)) return;
    const readings = computeReadings(this.netlist, this.opIndex, 0);
    const dt = 0.05;
    const nodes: Record<string, Float32Array> = {};
    for (const [k, v] of Object.entries(this.lastNodeV)) nodes[k] = new Float32Array([v, v]);
    const currents: Record<string, Float32Array> = {};
    const loads: Record<string, Float32Array> = {};
    const powers: Record<string, Float32Array> = {};
    const voltages: Record<string, Float32Array> = {};
    for (const [id, r] of Object.entries(readings.readings)) {
      currents[id] = new Float32Array([r.current, r.current]);
      loads[id] = new Float32Array([r.load, r.load]);
      powers[id] = new Float32Array([r.power, r.power]);
      voltages[id] = new Float32Array([r.voltage, r.voltage]);
    }
    this.chunks.push({
      t0,
      dt,
      nodes,
      currents,
      loads,
      powers,
      voltages,
      ch1: new Float32Array(2),
      ch2: new Float32Array(2),
    });
    if (this.chunks.length > MAX_CHUNKS) this.chunks.shift();
  }

  private opIndex: SpiceIndex = { names: [], values: new Map(), points: 1 };

  private currentNodesAt(t: number): Record<string, number> {
    const c = this.findChunk(t);
    if (!c) return { ...this.lastNodeV };
    const s = clampIndex(c, t);
    const out: Record<string, number> = {};
    for (const [k, arr] of Object.entries(c.nodes)) out[k] = arr[s] ?? 0;
    return out;
  }

  private findChunk(t: number): InternalChunk | null {
    for (let i = this.chunks.length - 1; i >= 0; i--) {
      const c = this.chunks[i];
      const end = c.t0 + c.dt * (Math.max(0, c.ch1.length - 1));
      if (t >= c.t0 - 1e-9 && t <= end + 1e-9) return c;
    }
    return this.chunks.length ? this.chunks[this.chunks.length - 1] : null;
  }

  private emitSnapshot(force = false) {
    const now = performance.now();
    if (!force && now - this.lastSnapshotAt < 33) return;
    this.lastSnapshotAt = now;
    if (!this.netlist) return;

    const t = this.playTime;
    const chunk = this.findChunk(t);
    const nodeV = chunk ? this.nodeValues(chunk, t) : { ...this.lastNodeV };
    const readings: Record<string, PartReading> = {};
    if (chunk) {
      const s = clampIndex(chunk, t);
      for (const [id, arr] of Object.entries(chunk.currents)) {
        readings[id] = {
          current: arr[s] ?? 0,
          voltage: chunk.voltages[id]?.[s] ?? 0,
          power: chunk.powers[id]?.[s] ?? 0,
          load: chunk.loads[id]?.[s] ?? 0,
        };
      }
    }
    const meters = computeMeters(this.netlist, nodeV);
    const pins: Snapshot['pins'] = {};
    for (const [pin, state] of Object.entries(this.currentPinStates(t))) {
      const net = this.netlist.pins[pin]?.net;
      pins[pin] = { state, volts: net ? (nodeV[net] ?? 0) : 0 };
    }
    const supply: Snapshot['supply'] = {};
    for (const part of this.circuit.parts) {
      if (part.kind !== 'supply' && part.kind !== 'battery') continue;
      const r = readings[part.id];
      const limit = part.kind === 'supply' ? Number(part.params.currentLimit ?? 0.5) : 0.5;
      supply[part.id] = {
        volts: r?.voltage ?? 0,
        amps: r?.current ?? 0,
        cc: !!r && Math.abs(r.current) > limit * 0.99,
        tripped: this.damage[part.id] === 'trip',
      };
    }

    const snapshot: Snapshot = {
      time: t,
      running: this.running,
      mode: this.avr ? 'transient' : 'dc',
      speed: this.speed,
      nodes: nodeV,
      pins,
      readings,
      warnings: this.warnings,
      serial: this.serialTotal,
      scope: {
        ch1Net: this.netlist.scope?.ch1,
        ch2Net: this.netlist.scope?.ch2,
        gndNet: this.netlist.scope?.gnd,
      },
      meters,
      supply,
      avr: {
        loaded: !!this.avr,
        running: this.running,
        flashBytes: this.avr?.flashBytes ?? 0,
        pc: this.avr?.cpu.pc ?? 0,
        cycles: this.avr?.cpu.cycles ?? 0,
        serialOpen: this.avr?.serialOpen ?? false,
      },
      damage: this.damage,
      simTime: t,
    };
    this.callbacks.onSnapshot?.(snapshot);
  }

  private nodeValues(chunk: InternalChunk, t: number): Record<string, number> {
    const s = clampIndex(chunk, t);
    const out: Record<string, number> = { '0': 0 };
    for (const [k, arr] of Object.entries(chunk.nodes)) out[k] = arr[s] ?? 0;
    return out;
  }

  get error() {
    return this.lastError;
  }
}

function stateAt(timeline: { t: number; state: DigitalPinState }[], t: number): DigitalPinState {
  let lo = 0;
  let hi = timeline.length - 1;
  let ans: DigitalPinState = 'input';
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (timeline[mid].t <= t + 1e-12) {
      ans = timeline[mid].state;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

function nodeVoltagesFrom(index: SpiceIndex, i: number): Record<string, number> {
  const out: Record<string, number> = { '0': 0 };
  for (const [name, vals] of index.values) {
    if (name.startsWith('v(') && name.endsWith(')')) {
      out[name.slice(2, -1)] = vals[i] ?? 0;
    }
  }
  return out;
}

function decimate(arr: Float32Array, factor: number): Float32Array {
  if (factor <= 1) return arr;
  const out = new Float32Array(Math.ceil(arr.length / factor));
  for (let i = 0; i < out.length; i++) out[i] = arr[i * factor] ?? 0;
  return out;
}

function clampIndex(chunk: InternalChunk, t: number): number {
  if (chunk.dt <= 0) return 0;
  return Math.max(0, Math.min(chunk.ch1.length - 1, Math.round((t - chunk.t0) / chunk.dt)));
}

function stressLimit(kind: string): number {
  switch (kind) {
    case 'led':
      return 0.35;
    case 'resistor':
      return 0.8;
    case 'npn':
      return 0.5;
    case 'diode':
      return 0.6;
    case 'capacitor':
      return 0.05;
    case 'inductor':
      return 1.0;
    case 'potentiometer':
      return 1.0;
    case 'supply':
      return 2.0;
    case 'battery':
      return 3.0;
    default:
      return 5;
  }
}

function failureMode(kind: string): DamageType {
  switch (kind) {
    case 'led':
    case 'diode':
    case 'resistor':
    case 'inductor':
    case 'potentiometer':
      return 'open';
    case 'npn':
    case 'capacitor':
      return 'short';
    case 'supply':
      return 'trip';
    default:
      return 'burnt';
  }
}

export { CHUNK, STEP, BUFFER };

