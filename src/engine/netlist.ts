import type {
  Circuit,
  DamageType,
  DigitalPinState,
  PartInstance,
  ScopeChannelConfig,
} from './types';
import { PARTS } from '../data/catalog';
import { buildTopology, pinNet, type Topology } from './topology';
import { asBuilt, diodeModel, ledModel, npnModel } from './models';

export interface PinEvent {
  t: number;
  state: DigitalPinState;
}

export interface NetlistOptions {
  circuit: Circuit;
  pinStates: Record<string, DigitalPinState>;
  pinEvents?: Record<string, PinEvent[]>;
  analysis: 'op' | 'tran';
  tstop?: number;
  step?: number;
  ic?: {
    nodeVoltages: Record<string, number>;
    inductorCurrents: Record<string, number>;
  };
  damaged?: Record<string, DamageType>;
  scope?: ScopeChannelConfig;
}

export interface ElementInfo {
  partId: string;
  kind: PartInstance['kind'];
  element: string;
  nodes: Record<string, string>;
  value: number;
  /** Extra element names for compound devices (pot halves, inductor DCR). */
  aux?: string[];
  model?: string;
}

export interface MeterInfo {
  partId: string;
  mode: string;
  vNet?: string;
  comNet?: string;
  shunt?: number;
  sourceVolts?: number;
  seriesOhms?: number;
  element?: string;
}

export interface ScopeInfo {
  partId: string;
  ch1?: string;
  ch2?: string;
  gnd?: string;
}

export interface NetlistResult {
  netlist: string;
  topo: Topology;
  elements: ElementInfo[];
  pins: Record<string, { net?: string; element?: string; r: number; state: DigitalPinState }>;
  meters: MeterInfo[];
  scope?: ScopeInfo;
  saveVars: string[];
  nodeNames: string[];
  hasDynamic: boolean;
  supplyIds: string[];
  arduinoId?: string;
}

const PIN_R = 25;
const PULLUP_R = 35_000;

function safe(id: string): string {
  return id.replace(/[^a-zA-Z0-9_]/g, '_');
}

function fmt(x: number): string {
  if (!Number.isFinite(x)) return '0';
  if (x === 0) return '0';
  const abs = Math.abs(x);
  if (abs >= 1e6 || abs < 1e-3) return x.toExponential(6);
  return String(Number(x.toPrecision(8)));
}

function pval(part: PartInstance, key: string, fallback: number): number {
  const v = part.params[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function isDamaged(damaged: Record<string, DamageType> | undefined, id: string, kind: DamageType): boolean {
  return damaged?.[id] === kind;
}

/**
 * Convert a physical breadboard circuit into an ngspice deck.
 *
 * Every Arduino pin is a Thevenin driver (5 V through 25 Ω), not an ideal
 * logic source. The supply has output resistance, the meter has burden
 * voltage, and the scope loads the node with 1 MΩ ∥ 18 pF. That is what makes
 * the simulation agree with a real bench.
 */
export function buildNetlist(opts: NetlistOptions): NetlistResult {
  const { circuit, pinStates, analysis } = opts;
  const topo = buildTopology(circuit);
  const lines: string[] = [];
  const models: string[] = [];
  const elements: ElementInfo[] = [];
  const save = new Set<string>();
  const meters: MeterInfo[] = [];
  let scope: ScopeInfo | undefined;
  let arduinoId: string | undefined;
  const supplyIds: string[] = [];
  let hasDynamic = false;
  const damaged = opts.damaged ?? {};

  lines.push('* CircuitLab live bench - generated netlist');
  lines.push(`* ${analysis === 'tran' ? 'transient' : 'operating point'} analysis`);

  const addSave = (v: string) => save.add(v);
  for (const name of topo.netTerminals.keys()) {
    if (name !== '0') addSave(`v(${name})`);
  }

  const pinResult: NetlistResult['pins'] = {};

  // ---------------------------------------------------------------- devices
  for (const part of circuit.parts) {
    const spec = PARTS[part.kind];
    const id = `p_${safe(part.id)}`;
    const p = topo.partPins.get(part.id) ?? {};
    const built = asBuilt(part);

    switch (part.kind) {
      case 'resistor': {
        const a = p.a;
        const b = p.b;
        if (!a || !b) break;
        if (isDamaged(damaged, part.id, 'open') || isDamaged(damaged, part.id, 'burnt')) {
          lines.push(`* ${part.id} failed open`);
          break;
        }
        const r = built.value;
        lines.push(`R_${id} ${a} ${b} ${fmt(r)}`);
        elements.push({ partId: part.id, kind: part.kind, element: `R_${id}`, nodes: { a, b }, value: r });
        addSave(`@R_${id}[i]`);
        break;
      }
      case 'capacitor': {
        const a = p.a;
        const b = p.b;
        if (!a || !b) break;
        if (isDamaged(damaged, part.id, 'short')) {
          lines.push(`R_${id}_shorted ${a} ${b} 0.05`);
          elements.push({ partId: part.id, kind: part.kind, element: `R_${id}_shorted`, nodes: { a, b }, value: 0.05 });
          break;
        }
        const c = built.value * 1e-9;
        lines.push(`C_${id} ${a} ${b} ${fmt(c)}`);
        elements.push({ partId: part.id, kind: part.kind, element: `C_${id}`, nodes: { a, b }, value: c });
        addSave(`@C_${id}[i]`);
        hasDynamic = true;
        break;
      }
      case 'inductor': {
        const a = p.a;
        const b = p.b;
        if (!a || !b) break;
        if (isDamaged(damaged, part.id, 'open')) break;
        const l = built.value * 1e-3;
        const mid = `mid_${id}`;
        lines.push(`L_${id} ${a} ${mid} ${fmt(l)}`);
        lines.push(`R_${id}_dcr ${mid} ${b} ${fmt(pval(part, 'dcr', 4.2))}`);
        elements.push({
          partId: part.id,
          kind: part.kind,
          element: `L_${id}`,
          nodes: { a, b },
          value: l,
          aux: [`R_${id}_dcr`],
        });
        addSave(`@L_${id}[i]`);
        hasDynamic = true;
        break;
      }
      case 'diode': {
        const a = p.anode;
        const k = p.cathode;
        if (!a || !k) break;
        if (isDamaged(damaged, part.id, 'open')) break;
        if (isDamaged(damaged, part.id, 'short')) {
          lines.push(`R_${id}_shorted ${a} ${k} 0.1`);
          break;
        }
        const m = diodeModel(built.value);
        const model = `M_${id}`;
        models.push(
          `.model ${model} D(Is=${fmt(m.is)} N=${fmt(m.n)} Rs=${fmt(m.rs)} Cjo=${fmt(m.cjo)} Tt=${fmt(m.tt)} Bv=${m.bv} Ibv=10u)`,
        );
        lines.push(`D_${id} ${a} ${k} ${model}`);
        elements.push({ partId: part.id, kind: part.kind, element: `D_${id}`, nodes: { anode: a, cathode: k }, value: built.value, model });
        addSave(`@D_${id}[id]`);
        break;
      }
      case 'led': {
        const a = p.anode;
        const k = p.cathode;
        if (!a || !k) break;
        if (isDamaged(damaged, part.id, 'open') || isDamaged(damaged, part.id, 'burnt')) {
          lines.push(`* ${part.id} LED failed open`);
          break;
        }
        if (isDamaged(damaged, part.id, 'short')) {
          lines.push(`R_${id}_shorted ${a} ${k} 0.1`);
          break;
        }
        const color = String(part.params.color ?? 'red');
        const m = ledModel(built.value, color);
        const model = `M_${id}`;
        models.push(
          `.model ${model} D(Is=${fmt(m.is)} N=${fmt(m.n)} Rs=${fmt(m.rs)} Cjo=${fmt(m.cjo)} Bv=${m.bv} Ibv=10u)`,
        );
        lines.push(`D_${id} ${a} ${k} ${model}`);
        elements.push({ partId: part.id, kind: part.kind, element: `D_${id}`, nodes: { anode: a, cathode: k }, value: built.value, model });
        addSave(`@D_${id}[id]`);
        hasDynamic = true;
        break;
      }
      case 'npn': {
        const c = p.collector;
        const b = p.base;
        const e = p.emitter;
        if (!c || !b || !e) break;
        if (isDamaged(damaged, part.id, 'short') || isDamaged(damaged, part.id, 'burnt')) {
          lines.push(`R_${id}_ce ${c} ${e} 2`);
          lines.push(`R_${id}_be ${b} ${e} 1e9`);
          break;
        }
        if (isDamaged(damaged, part.id, 'open')) break;
        const m = npnModel(built.value, pval(part, 'vbe', 0.75));
        const model = `M_${id}`;
        models.push(
          `.model ${model} NPN(Is=${fmt(m.is)} Bf=${fmt(m.bf)} Br=${fmt(m.br)} Vaf=${fmt(m.vaf)} Ikf=${fmt(m.ikf)} Rb=${fmt(m.rb)} Rc=${fmt(m.rc)} Cjc=${fmt(m.cjc)} Cje=${fmt(m.cje)} Tf=${fmt(m.tf)} Tr=${fmt(m.tr)} Xti=3 Eg=1.11 Ne=1.259 Ise=6.734f Xtb=1.5)`,
        );
        lines.push(`Q_${id} ${c} ${b} ${e} ${model}`);
        elements.push({ partId: part.id, kind: part.kind, element: `Q_${id}`, nodes: { collector: c, base: b, emitter: e }, value: built.value, model });
        addSave(`@Q_${id}[ic]`);
        addSave(`@Q_${id}[ib]`);
        addSave(`@Q_${id}[ie]`);
        break;
      }
      case 'potentiometer': {
        const a = p.a;
        const w = p.wiper;
        const b = p.b;
        if (!a || !w || !b) break;
        if (isDamaged(damaged, part.id, 'open')) break;
        const pos = Math.min(1, Math.max(0, pval(part, 'position', 0.5) / 100));
        const rEnd = built.value;
        const r1 = Math.max(0.5, rEnd * pos);
        const r2 = Math.max(0.5, rEnd * (1 - pos));
        lines.push(`R_${id}_a ${a} ${w} ${fmt(r1)}`);
        lines.push(`R_${id}_b ${w} ${b} ${fmt(r2)}`);
        elements.push({
          partId: part.id,
          kind: part.kind,
          element: `R_${id}_a`,
          nodes: { a, wiper: w, b },
          value: r1,
          aux: [`R_${id}_b`],
        });
        addSave(`@R_${id}_a[i]`);
        addSave(`@R_${id}_b[i]`);
        break;
      }
      case 'button': {
        const a = p.a;
        const b = p.b;
        if (!a || !b) break;
        if (isDamaged(damaged, part.id, 'open')) break;
        if (pval(part, 'pressed', 0) > 0.5) {
          lines.push(`R_${id} ${a} ${b} 0.1`);
          elements.push({ partId: part.id, kind: part.kind, element: `R_${id}`, nodes: { a, b }, value: 0.1 });
          addSave(`@R_${id}[i]`);
        }
        break;
      }
      case 'supply':
      case 'battery': {
        const pos = p.pos;
        const neg = p.neg;
        if (!pos || !neg) break;
        supplyIds.push(part.id);
        const enabled = part.kind === 'battery' || pval(part, 'enabled', 1) > 0.5;
        const tripped = isDamaged(damaged, part.id, 'trip');
        if (!enabled || tripped) {
          lines.push(`R_${id}_off ${pos} ${neg} 1e9`);
          break;
        }
        const rint =
          part.kind === 'supply'
            ? 0.05 * (1 + 0.2 * Math.abs(Math.sin(part.seed)))
            : pval(part, 'internalR', 1.7);
        const v = built.value;
        lines.push(`V_${id} ${id}_int ${neg} DC ${fmt(v)}`);
        lines.push(`R_${id}_out ${id}_int ${pos} ${fmt(rint)}`);
        elements.push({
          partId: part.id,
          kind: part.kind,
          element: `V_${id}`,
          nodes: { pos, neg },
          value: v,
          aux: [`R_${id}_out`],
        });
        addSave(`@V_${id}[i]`);
        break;
      }
      case 'arduino': {
        arduinoId = part.id;
        const v5 = built.value;
        // 5 V rail through the Uno's resettable polyfuse.
        const n5 = p['5V'];
        if (n5) {
          lines.push(`V_${id}_5v ${id}_5vsrc 0 DC ${fmt(v5)}`);
          lines.push(`R_${id}_5v ${id}_5vsrc ${n5} 0.5`);
          addSave(`@V_${id}_5v[i]`);
        }
        const n33 = p['3V3'];
        if (n33) {
          lines.push(`V_${id}_3v3 ${id}_3v3src 0 DC 3.3`);
          lines.push(`R_${id}_3v3 ${id}_3v3src ${n33} 1`);
          addSave(`@V_${id}_3v3[i]`);
        }
        const gnd = p.GND1 ?? p.GND2;
        if (gnd && gnd !== '0') {
          // The Uno's ground is bonded to its USB ground. If the user has not
          // wired it to the circuit ground, warn but keep a weak reference so
          // ngspice can solve.
          lines.push(`R_${id}_gndref ${gnd} 0 1e6`);
        }
        if (p.VIN) lines.push(`R_${id}_vin ${p.VIN} 0 10k`);

        for (const pin of spec.pins) {
          if (pin.role !== 'digital' && pin.role !== 'analog') continue;
          const net = p[pin.id];
          if (!net) continue;
          const state = pinStates[pin.id] ?? 'input';
          const events = opts.pinEvents?.[pin.id];
          const element = `V_${id}_${safe(pin.id)}`;
          const rElement = `R_${id}_${safe(pin.id)}`;
          const r = state === 'pullup' ? PULLUP_R : state === 'input' ? 1e9 : PIN_R;

          if (analysis === 'tran' && events && events.length > 0 && state !== 'input' && state !== 'pullup') {
            const pwl: string[] = [];
            let last = state === 'high' ? v5 : 0;
            pwl.push(`0 ${fmt(last)}`);
            for (const ev of events) {
              const v = ev.state === 'high' ? v5 : 0;
              if (ev.state === 'input' || ev.state === 'pullup') continue;
              pwl.push(`${fmt(ev.t)} ${fmt(v)}`);
              last = v;
            }
            if (pwl.length === 2) {
              lines.push(`${element} ${id}_${safe(pin.id)}src 0 DC ${fmt(last)}`);
            } else {
              lines.push(`${element} ${id}_${safe(pin.id)}src 0 PWL(${pwl.join(' ')})`);
            }
          } else {
            const v = state === 'high' || state === 'pullup' ? v5 : 0;
            lines.push(`${element} ${id}_${safe(pin.id)}src 0 DC ${fmt(v)}`);
          }
          lines.push(`${rElement} ${id}_${safe(pin.id)}src ${net} ${fmt(r)}`);
          addSave(`@${element}[i]`);
          pinResult[pin.id] = { net, element, r, state };
        }
        break;
      }
      case 'multimeter': {
        const vNet = p.v;
        const com = p.com;
        if (!vNet || !com) break;
        const mode = String(part.params.mode ?? 'dcv');
        const range = pval(part, 'range', 0);
        const m: MeterInfo = { partId: part.id, mode, vNet, comNet: com };
        if (mode === 'dcv' || mode === 'acv') {
          const el = `R_${id}_in`;
          lines.push(`${el} ${vNet} ${com} 10e6`);
          m.element = el;
          addSave(`@${el}[i]`);
        } else if (mode === 'dca') {
          const shunt = range === 2 ? 10 : range === 1 ? 0.01 : 0.1;
          const el = `R_${id}_shunt`;
          lines.push(`${el} ${vNet} ${com} ${fmt(shunt)}`);
          m.shunt = shunt;
          m.element = el;
          addSave(`@${el}[i]`);
        } else if (mode === 'ohm' || mode === 'cont') {
          const el = `V_${id}_src`;
          lines.push(`${el} ${id}_src ${com} DC 1`);
          lines.push(`R_${id}_series ${id}_src ${vNet} 1000`);
          m.sourceVolts = 1;
          m.seriesOhms = 1000;
          m.element = el;
          addSave(`@${el}[i]`);
        } else if (mode === 'diode') {
          const el = `V_${id}_src`;
          lines.push(`${el} ${id}_src ${com} DC 5`);
          lines.push(`R_${id}_series ${id}_src ${vNet} 4700`);
          m.sourceVolts = 5;
          m.seriesOhms = 4700;
          m.element = el;
          addSave(`@${el}[i]`);
        }
        meters.push(m);
        break;
      }
      case 'scope': {
        const ch1 = p.ch1;
        const ch2 = p.ch2;
        const gnd = p.gnd;
        if (gnd && gnd !== '0') lines.push(`R_${id}_gndref ${gnd} 0 1e6`);
        const ref = gnd ?? '0';
        if (ch1) {
          lines.push(`R_${id}_ch1 ${ch1} ${ref} 1e6`);
          lines.push(`C_${id}_ch1 ${ch1} ${ref} 18p`);
          addSave(`@R_${id}_ch1[i]`);
        }
        if (ch2) {
          lines.push(`R_${id}_ch2 ${ch2} ${ref} 1e6`);
          lines.push(`C_${id}_ch2 ${ch2} ${ref} 18p`);
          addSave(`@R_${id}_ch2[i]`);
        }
        scope = { partId: part.id, ch1, ch2, gnd };
        hasDynamic = true;
        break;
      }
    }
  }

  // Every net gets a weak leakage path to ground. This models air/PCB leakage
  // and, more importantly, keeps a floating base or open input numerically
  // well-defined instead of producing a singular matrix.
  for (const name of topo.netTerminals.keys()) {
    if (name !== '0') lines.push(`R_leak_${name} ${name} 0 1e9`);
  }

  if (models.length) lines.push(...models);

  const nodeNames = [...topo.netTerminals.keys()].filter((n) => n !== '0').sort();
  const saveVars = [...save];

  if (analysis === 'tran') {
    const tstop = opts.tstop ?? 0.05;
    const step = opts.step ?? 50e-6;
    if (opts.ic) {
      for (const [node, v] of Object.entries(opts.ic.nodeVoltages)) {
        if (node !== '0' && nodeNames.includes(node) && Number.isFinite(v)) {
          lines.push(`.ic v(${node})=${fmt(v)}`);
        }
      }
      for (const [el, i] of Object.entries(opts.ic.inductorCurrents)) {
        if (Number.isFinite(i)) lines.push(`.ic i(${el})=${fmt(i)}`);
      }
    }
    lines.push(`.tran ${fmt(step)} ${fmt(tstop)} 0 ${fmt(step)} uic`);
  } else {
    lines.push('.op');
  }

  lines.push(`.save ${saveVars.join(' ')}`);
  lines.push('.options reltol=0.001 abstol=1e-12 vntol=1e-6 gmin=1e-12');
  lines.push('.end');

  return {
    netlist: lines.join('\n'),
    topo,
    elements,
    pins: pinResult,
    meters,
    scope,
    saveVars,
    nodeNames,
    hasDynamic,
    supplyIds,
    arduinoId,
  };
}

/** Convenience for the UI: net a part pin is on. */
export function netFor(topo: Topology, partId: string, pinId: string): string | undefined {
  return pinNet(topo, partId, pinId);
}
