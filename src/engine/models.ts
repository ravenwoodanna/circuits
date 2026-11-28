import type { PartInstance } from './types';

const VT = 0.025852; // thermal voltage at 27 °C

/** Deterministic PRNG so a saved circuit always behaves the same way. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(seed: number): number {
  const r = mulberry32(seed);
  const u = Math.max(1e-9, r());
  const v = r();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const num = (v: unknown, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

export interface BuiltPart {
  kind: PartInstance['kind'];
  /** As-built value in SI units. */
  value: number;
  tolerance: number;
  detail: string;
}

/**
 * Draw the actual value of this physical part from its datasheet tolerance.
 * A 5 % resistor is not 220.000 Ω; this makes the bench honest.
 */
export function asBuilt(part: PartInstance): BuiltPart {
  const p = part.params;
  const g = gaussian(part.seed);
  const u = clamp(g / 2.2, -1, 1); // roughly uniform inside the band
  switch (part.kind) {
    case 'resistor': {
      const nominal = Math.max(0.01, num(p.resistance, 220));
      const tol = clamp(num(p.tolerance, 5), 0.1, 20);
      const value = nominal * (1 + (tol / 100) * u);
      return { kind: part.kind, value, tolerance: tol, detail: `${value.toFixed(1)} Ω actual (${nominal} Ω ±${tol}%)` };
    }
    case 'led': {
      const nominal = num(p.vf, 1.9);
      const spread = clamp(num(p.tolerance, 8), 0, 20) / 100;
      const vf = clamp(nominal * (1 + spread * u), 1.6, 3.4);
      return { kind: part.kind, value: vf, tolerance: spread * 100, detail: `Vf ${vf.toFixed(2)} V at 20 mA (binned)` };
    }
    case 'npn': {
      const hfe = clamp(num(p.hfe, 200) + 40 * u, 80, 320);
      return { kind: part.kind, value: hfe, tolerance: 40, detail: `hFE ${Math.round(hfe)} (2N3904 bin 100–300)` };
    }
    case 'capacitor': {
      const nominal = Math.max(0.001, num(p.capacitance, 100)); // nF
      const value = nominal * (1 + 0.1 * u);
      return { kind: part.kind, value, tolerance: 10, detail: `${value.toFixed(1)} nF actual (X7R ±10%)` };
    }
    case 'inductor': {
      const nominal = Math.max(0.001, num(p.inductance, 1)); // mH
      const value = nominal * (1 + 0.05 * u);
      return { kind: part.kind, value, tolerance: 5, detail: `${value.toFixed(2)} mH actual (±5%)` };
    }
    case 'diode': {
      const vf = clamp(num(p.vf, 0.72) + 0.02 * u, 0.55, 0.95);
      return { kind: part.kind, value: vf, tolerance: 3, detail: `Vf ${vf.toFixed(2)} V at 10 mA` };
    }
    case 'potentiometer': {
      const nominal = Math.max(10, num(p.resistance, 10000));
      const value = nominal * (1 + 0.2 * u);
      return { kind: part.kind, value, tolerance: 20, detail: `${(value / 1000).toFixed(1)} kΩ end-to-end (±20%)` };
    }
    case 'button': {
      const pressed = num(p.pressed, 0) > 0.5;
      return { kind: part.kind, value: pressed ? 0.1 : 1e9, tolerance: 0, detail: pressed ? 'closed (0.1 Ω)' : 'open' };
    }
    case 'supply': {
      const v = Math.max(0, num(p.voltage, 5));
      const actual = v * (1 + 0.005 * u);
      return { kind: part.kind, value: actual, tolerance: 0.5, detail: `${actual.toFixed(3)} V set, 50 mΩ output` };
    }
    case 'battery': {
      const v = num(p.voltage, 9);
      const actual = v * (1 + 0.02 * u);
      return { kind: part.kind, value: actual, tolerance: 2, detail: `${actual.toFixed(2)} V open circuit` };
    }
    case 'arduino': {
      return { kind: part.kind, value: 5 * (1 + 0.01 * u), tolerance: 1, detail: '5.00 V rail ±1%, 25 Ω pin drivers' };
    }
    case 'multimeter':
      return { kind: part.kind, value: 10e6, tolerance: 0.05, detail: '10 MΩ input' };
    case 'scope':
      return { kind: part.kind, value: 1e6, tolerance: 1, detail: '1 MΩ ∥ 18 pF' };
    case 'breadboard':
      return { kind: part.kind, value: 0.02, tolerance: 0, detail: '20 mΩ per spring contact' };
  }
}

export interface LedModel {
  is: number;
  n: number;
  rs: number;
  cjo: number;
  bv: number;
  vf: number;
}

export function ledModel(vf: number, color: string): LedModel {
  const red = color === 'red' || !color;
  const green = color === 'green';
  const blue = color === 'blue' || color === 'white';
  const n = blue ? 2.6 : green ? 2.05 : red ? 1.8 : 2.1;
  const rs = blue ? 10 : green ? 8 : red ? 6 : 7;
  const ifwd = 0.02;
  const is = ifwd / Math.exp((vf - ifwd * rs) / (n * VT));
  return { is, n, rs, cjo: 30e-12, bv: blue ? 5 : 5, vf };
}

export function diodeModel(vf: number) {
  const n = 1.75;
  const rs = 0.5;
  const is = 0.01 / Math.exp((vf - 0.01 * rs) / (n * VT));
  return { is, n, rs, cjo: 4e-12, tt: 20e-9, bv: 100 };
}

export function npnModel(hfe: number, vbe = 0.75) {
  // ON Semi 2N3904 SPICE model, with the gain and VBE adjusted to the
  // as-built part. VBE is referenced at IC = 4 mA.
  const is0 = 6.734e-15;
  const is = is0 * Math.exp((0.70 - vbe) / VT);
  return {
    is,
    bf: hfe,
    br: 0.7371,
    vaf: 74.03,
    ikf: 0.06678,
    rb: 10,
    rc: 1,
    cjc: 3.638e-12,
    cje: 4.493e-12,
    tf: 301.2e-12,
    tr: 239.5e-9,
  };
}

export function zenerLikeModel(vf: number) {
  return diodeModel(vf);
}
