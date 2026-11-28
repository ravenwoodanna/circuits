import type { PartReading } from './types';
import type { NetlistResult } from './netlist';

export interface SpiceIndex {
  names: string[];
  values: Map<string, number[]>;
  time?: number[];
  points: number;
}

/** Normalise ngspice's lower-cased variable names into a lookup table. */
export function indexSpice(data: { name: string; values: number[] }[]): SpiceIndex {
  const values = new Map<string, number[]>();
  const names: string[] = [];
  for (const d of data) {
    const key = d.name.toLowerCase();
    names.push(key);
    values.set(key, d.values);
  }
  return { names, values, time: values.get('time'), points: data[0]?.values.length ?? 0 };
}

export function nodeVoltages(index: SpiceIndex, i: number): Record<string, number> {
  const out: Record<string, number> = { '0': 0 };
  for (const [name, vals] of index.values) {
    if (name.startsWith('v(') && name.endsWith(')')) {
      const node = name.slice(2, -1);
      out[node] = vals[i] ?? 0;
    }
  }
  return out;
}

export function getVar(index: SpiceIndex, name: string, i: number): number {
  const key = name.toLowerCase();
  // ngspice reports device operating-point variables wrapped in i(...),
  // e.g. i(@r1[i]). Accept both spellings.
  return (index.values.get(key) ?? index.values.get(`i(${key})`))?.[i] ?? 0;
}

export interface Measurement {
  readings: Record<string, PartReading>;
  nodeV: Record<string, number>;
  pinCurrents: Record<string, number>;
}

export function computeReadings(netlist: NetlistResult, index: SpiceIndex, i: number): Measurement {
  const nodeV = nodeVoltages(index, i);
  const readings: Record<string, PartReading> = {};
  const pinCurrents: Record<string, number> = {};

  for (const el of netlist.elements) {
    const n = el.nodes;
    const id = el.partId;
    switch (el.kind) {
      case 'resistor': {
        const v = (nodeV[n.a] ?? 0) - (nodeV[n.b] ?? 0);
        const cur = v / Math.max(el.value, 1e-9);
        readings[id] = { current: cur, voltage: v, power: Math.abs(v * cur), load: Math.abs(v * cur) / 0.25 };
        break;
      }
      case 'capacitor': {
        const v = (nodeV[n.a] ?? 0) - (nodeV[n.b] ?? 0);
        const cur = getVar(index, `@${el.element}[i]`, i);
        readings[id] = { current: cur, voltage: v, power: 0, load: Math.abs(v) / 50 };
        break;
      }
      case 'inductor': {
        const v = (nodeV[n.a] ?? 0) - (nodeV[n.b] ?? 0);
        const cur = getVar(index, `@${el.element}[i]`, i);
        const p = cur * cur * 4.2;
        readings[id] = { current: cur, voltage: v, power: p, load: Math.max(Math.abs(cur) / 0.09, p / 0.05) };
        break;
      }
      case 'diode':
      case 'led': {
        const v = (nodeV[n.anode] ?? 0) - (nodeV[n.cathode] ?? 0);
        const cur = getVar(index, `@${el.element}[id]`, i);
        const p = Math.max(0, v) * Math.max(0, cur);
        const isLed = el.kind === 'led';
        readings[id] = {
          current: cur,
          voltage: v,
          power: p,
          load: isLed ? Math.max(Math.abs(cur) / 0.03, p / 0.075) : Math.max(Math.abs(cur) / 0.2, p / 0.5),
        };
        break;
      }
      case 'npn': {
        const ic = getVar(index, `@${el.element}[ic]`, i);
        const ib = getVar(index, `@${el.element}[ib]`, i);
        const vce = (nodeV[n.collector] ?? 0) - (nodeV[n.emitter] ?? 0);
        const vbe = (nodeV[n.base] ?? 0) - (nodeV[n.emitter] ?? 0);
        const p = Math.abs(vce * ic) + Math.abs(vbe * ib);
        readings[id] = {
          current: ic,
          voltage: vce,
          power: p,
          load: Math.max(Math.abs(ic) / 0.2, p / 0.625, Math.abs(vce) / 40),
        };
        break;
      }
      case 'potentiometer': {
        const ia = getVar(index, `@${el.element}[i]`, i);
        const ib = el.aux ? getVar(index, `@${el.aux[0]}[i]`, i) : 0;
        const vAw = (nodeV[n.a] ?? 0) - (nodeV[n.wiper] ?? 0);
        const vWb = (nodeV[n.wiper] ?? 0) - (nodeV[n.b] ?? 0);
        const p = Math.abs(vAw * ia) + Math.abs(vWb * ib);
        readings[id] = { current: ia, voltage: vAw + vWb, power: p, load: p / 0.05 };
        break;
      }
      case 'button': {
        const v = (nodeV[n.a] ?? 0) - (nodeV[n.b] ?? 0);
        const cur = getVar(index, `@${el.element}[i]`, i);
        readings[id] = { current: cur, voltage: v, power: Math.abs(v * cur), load: Math.abs(cur) / 0.05 };
        break;
      }
      case 'supply':
      case 'battery': {
        const v = (nodeV[n.pos] ?? 0) - (nodeV[n.neg] ?? 0);
        const cur = -getVar(index, `@${el.element}[i]`, i);
        readings[id] = {
          current: cur,
          voltage: v,
          power: Math.abs(v * cur),
          load: Math.abs(cur) / (el.kind === 'supply' ? 5 : 0.5),
        };
        break;
      }
    }
  }

  // Arduino pin currents and 5 V rail current.
  for (const [pin, info] of Object.entries(netlist.pins)) {
    if (!info.element) continue;
    const cur = -getVar(index, `@${info.element}[i]`, i);
    pinCurrents[pin] = cur;
    readings[`arduino:${pin}`] = {
      current: cur,
      voltage: nodeV[info.net ?? ''] ?? 0,
      power: Math.abs(cur * 5),
      load: Math.abs(cur) / 0.04,
    };
  }
  if (netlist.arduinoId) {
    const safeId = netlist.arduinoId.replace(/[^a-zA-Z0-9_]/g, '_');
    const cur = -getVar(index, `@v_p_${safeId}_5v[i]`, i);
    readings['arduino:5V'] = {
      current: cur,
      voltage: 5,
      power: Math.abs(cur * 5),
      load: Math.abs(cur) / 0.5,
    };
  }

  // Meters.
  for (const m of netlist.meters) {
    const v = (nodeV[m.vNet ?? ''] ?? 0) - (nodeV[m.comNet ?? ''] ?? 0);
    let cur = 0;
    if (m.shunt) cur = v / m.shunt;
    else if (m.element) cur = getVar(index, `@${m.element}[i]`, i);
    readings[m.partId] = {
      current: cur,
      voltage: v,
      power: Math.abs(v * cur),
      load: Math.abs(v) / 1000,
    };
  }

  return { readings, nodeV, pinCurrents };
}

export interface MeterDisplay {
  value: number;
  unit: string;
  text: string;
  overRange: boolean;
  mode: string;
}

export function computeMeters(netlist: NetlistResult, nodeV: Record<string, number>): Record<string, MeterDisplay> {
  const out: Record<string, MeterDisplay> = {};
  for (const m of netlist.meters) {
    const v = (nodeV[m.vNet ?? ''] ?? 0) - (nodeV[m.comNet ?? ''] ?? 0);
    let value = 0;
    let unit = 'V';
    let text = '';
    let overRange = false;
    const mode = m.mode;
    if (mode === 'dcv' || mode === 'acv') {
      value = v;
      unit = 'V';
      overRange = Math.abs(v) > 1000;
      text = overRange ? 'OL' : `${v.toFixed(Math.abs(v) < 10 ? 3 : 1)} V`;
    } else if (mode === 'dca') {
      const shunt = m.shunt ?? 0.1;
      value = v / shunt;
      unit = 'A';
      const abs = Math.abs(value);
      overRange = abs > 10;
      text = overRange
        ? 'OL'
        : abs < 0.001
          ? `${(value * 1e6).toFixed(0)} µA`
          : abs < 1
            ? `${(value * 1000).toFixed(2)} mA`
            : `${value.toFixed(3)} A`;
    } else if (mode === 'ohm' || mode === 'cont') {
      const rser = m.seriesOhms ?? 1000;
      const vsrc = m.sourceVolts ?? 1;
      const r = v >= vsrc ? Infinity : (rser * v) / (vsrc - v);
      value = r;
      unit = 'Ω';
      overRange = !Number.isFinite(r) || r > 2e6 || r < 0;
      if (mode === 'cont') {
        text = overRange ? 'OPEN' : r < 50 ? `${r.toFixed(1)} Ω  BEEP` : `${r.toFixed(0)} Ω`;
      } else {
        text = overRange ? 'OL' : r < 1000 ? `${r.toFixed(1)} Ω` : `${(r / 1000).toFixed(2)} kΩ`;
      }
    } else if (mode === 'diode') {
      value = v;
      unit = 'V';
      overRange = v > 4.9;
      text = overRange ? 'OL' : `${v.toFixed(3)} V`;
    }
    out[m.partId] = { value, unit, text, overRange, mode };
  }
  return out;
}

export function totalPinCurrent(pinCurrents: Record<string, number>): number {
  return Object.values(pinCurrents).reduce((s, x) => s + Math.abs(x), 0);
}
