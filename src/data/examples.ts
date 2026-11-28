import type { Circuit, PartInstance, TerminalRef } from '../engine/types';

const hole = (suffix: string): TerminalRef => ({ type: 'hole', board: 'bb1', hole: `bb1:${suffix}` });
const pin = (part: string, pinId: string): TerminalRef => ({ type: 'pin', part, pin: pinId });

function part(
  id: string,
  kind: PartInstance['kind'],
  seed: number,
  params: Record<string, string | number | boolean>,
  extra: Partial<PartInstance> = {},
): PartInstance {
  return { id, kind, col: 0, row: 0, params, seed, ...extra };
}

const board = part('bb1', 'breadboard', 11, {}, { bench: { x: 0, z: 0 } });

const uno = part('uno', 'arduino', 21, {}, { bench: { x: -44, z: 16 } });
const psu = part(
  'psu',
  'supply',
  31,
  { voltage: 5, currentLimit: 0.5, enabled: 1 },
  { bench: { x: -44, z: -16 } },
);
const dmm = part('dmm', 'multimeter', 41, { mode: 'dca', range: 0 }, { bench: { x: 42, z: -16 } });
const scope = part(
  'scope',
  'scope',
  51,
  { voltsPerDiv: 2, timePerDiv: 100, triggerLevel: 2.5 },
  { bench: { x: 44, z: 16 } },
);

const rbase = part('rbase', 'resistor', 61, { resistance: 1000, tolerance: 5 }, { col: 10, row: 0, boardId: 'bb1' });
const q1 = part('q1', 'npn', 71, { hfe: 200, vbe: 0.75 }, { col: 20, row: 5, boardId: 'bb1' });
const rled = part('rled', 'resistor', 81, { resistance: 220, tolerance: 5 }, { col: 28, row: 0, boardId: 'bb1' });
const d1 = part('d1', 'led', 91, { color: 'red', vf: 1.9, tolerance: 8 }, { col: 34, row: 0, boardId: 'bb1' });
const pot = part(
  'pot',
  'potentiometer',
  101,
  { resistance: 10000, position: 50 },
  { col: 6, row: 5, boardId: 'bb1' },
);

export const DEFAULT_CODE = `#include <Arduino.h>

// CircuitLab bench default firmware.
// The 10k pot on A0 sets the LED blink rate on D13.
const int LED = 13;
const int POT = A0;

void setup() {
  pinMode(LED, OUTPUT);
  Serial.begin(9600);
  Serial.println("CircuitLab bench ready");
}

void loop() {
  int v = analogRead(POT);
  int d = map(v, 0, 1023, 60, 500);

  digitalWrite(LED, HIGH);
  delay(d);
  digitalWrite(LED, LOW);
  delay(d);

  static unsigned long last = 0;
  if (millis() - last > 250) {
    last = millis();
    Serial.print("A0=");
    Serial.print(v);
    Serial.print("  blink=");
    Serial.print(1000.0 / (2 * d), 1);
    Serial.println(" Hz");
  }
}
`;

export const DEFAULT_CIRCUIT: Circuit = {
  version: 2,
  parts: [board, uno, psu, dmm, scope, rbase, q1, rled, d1, pot],
  wires: [
    { id: 'w1', a: pin('psu', 'pos'), b: hole('r:top+:0'), color: '#e2453c' },
    { id: 'w2', a: pin('psu', 'neg'), b: hole('r:top-:0'), color: '#20252e' },
    { id: 'w3', a: pin('uno', 'GND1'), b: hole('r:top-:2'), color: '#20252e' },
    { id: 'w4', a: hole('t:6:f'), b: hole('r:top+:2'), color: '#e2453c' },
    { id: 'w5', a: hole('t:8:f'), b: hole('r:top-:3'), color: '#20252e' },
    { id: 'w6', a: hole('t:7:f'), b: pin('uno', 'A0'), color: '#e8b63a' },
    { id: 'w7', a: hole('t:10:a'), b: pin('uno', 'D13'), color: '#39b86b' },
    { id: 'w8', a: hole('t:13:a'), b: hole('t:21:f'), color: '#39b86b' },
    { id: 'w9', a: hole('t:20:f'), b: hole('r:top-:4'), color: '#20252e' },
    { id: 'w10', a: hole('t:28:a'), b: hole('r:top+:3'), color: '#e2453c' },
    { id: 'w11', a: hole('t:31:a'), b: pin('dmm', 'v'), color: '#e8b63a' },
    { id: 'w12', a: pin('dmm', 'com'), b: hole('t:34:a'), color: '#e8b63a' },
    { id: 'w13', a: hole('t:35:a'), b: hole('t:22:f'), color: '#39b86b' },
    { id: 'w14', a: pin('scope', 'ch1'), b: hole('t:10:a'), color: '#39b86b' },
    { id: 'w15', a: pin('scope', 'gnd'), b: hole('r:top-:5'), color: '#20252e' },
  ],
};

export interface Example {
  id: string;
  name: string;
  blurb: string;
  circuit: Circuit;
  code: string;
  useDefaultFirmware?: boolean;
}

function ledBasics(): Circuit {
  return {
    version: 2,
    parts: [
      part('bb1', 'breadboard', 12, {}, { bench: { x: 0, z: 0 } }),
      part('psu', 'supply', 32, { voltage: 5, currentLimit: 0.5, enabled: 1 }, { bench: { x: -38, z: -14 } }),
      part('dmm', 'multimeter', 42, { mode: 'dca', range: 0 }, { bench: { x: 38, z: -14 } }),
      part('r1', 'resistor', 62, { resistance: 220, tolerance: 5 }, { col: 18, row: 0, boardId: 'bb1' }),
      part('d1', 'led', 92, { color: 'red', vf: 1.9, tolerance: 8 }, { col: 26, row: 0, boardId: 'bb1' }),
    ],
    wires: [
      { id: 'w1', a: pin('psu', 'pos'), b: hole('r:top+:0'), color: '#e2453c' },
      { id: 'w2', a: pin('psu', 'neg'), b: hole('r:top-:0'), color: '#20252e' },
      { id: 'w3', a: hole('t:18:a'), b: hole('r:top+:1'), color: '#e2453c' },
      { id: 'w4', a: hole('t:21:a'), b: pin('dmm', 'v'), color: '#e8b63a' },
      { id: 'w5', a: pin('dmm', 'com'), b: hole('t:26:a'), color: '#e8b63a' },
      { id: 'w6', a: hole('t:27:a'), b: hole('r:top-:1'), color: '#20252e' },
    ],
  };
}

function blankBench(): Circuit {
  return {
    version: 2,
    parts: [
      part('bb1', 'breadboard', 13, {}, { bench: { x: 0, z: 0 } }),
      part('psu', 'supply', 33, { voltage: 5, currentLimit: 0.5, enabled: 1 }, { bench: { x: -42, z: -16 } }),
      part('uno', 'arduino', 23, {}, { bench: { x: -44, z: 16 } }),
      part('dmm', 'multimeter', 43, { mode: 'dcv', range: 0 }, { bench: { x: 42, z: -16 } }),
      part('scope', 'scope', 53, { voltsPerDiv: 2, timePerDiv: 100, triggerLevel: 2.5 }, { bench: { x: 44, z: 16 } }),
    ],
    wires: [
      { id: 'w1', a: pin('psu', 'pos'), b: hole('r:top+:0'), color: '#e2453c' },
      { id: 'w2', a: pin('psu', 'neg'), b: hole('r:top-:0'), color: '#20252e' },
      { id: 'w3', a: pin('uno', 'GND1'), b: hole('r:top-:2'), color: '#20252e' },
    ],
  };
}

export const EXAMPLES: Example[] = [
  {
    id: 'transistor',
    name: 'NPN low-side switch',
    blurb: 'Uno D13 drives a 2N3904 through 1 kΩ. The pot on A0 sets the blink rate; the DMM reads LED current and the scope watches the base drive.',
    circuit: DEFAULT_CIRCUIT,
    code: DEFAULT_CODE,
    useDefaultFirmware: true,
  },
  {
    id: 'led',
    name: 'LED + series resistor',
    blurb: 'The simplest real LED circuit: 5 V, 220 Ω, and a red LED, with the DMM in series reading current. Delete the resistor to see the failure warnings.',
    circuit: ledBasics(),
    code: '// This example has no Arduino.\n// Press Run, then try deleting the 220 ohm resistor.\n',
  },
  {
    id: 'blank',
    name: 'Blank bench',
    blurb: 'A breadboard, a bench supply, an Uno, a DMM and a scope, wired only to power and ground. Build whatever you like.',
    circuit: blankBench(),
    code: DEFAULT_CODE,
    useDefaultFirmware: true,
  },
];
