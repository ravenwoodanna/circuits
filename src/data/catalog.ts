import type { PartKind, PartSpec } from '../engine/types';

/**
 * Component catalogue.
 *
 * Every part is modelled on a real, widely-used device. The numbers in
 * `specs` / `limits` are taken from the manufacturer datasheet linked in
 * `datasheet`; the simulation adds the datasheet tolerance / spread on top of
 * the nominal value.  This is deliberately a small, opinionated catalogue:
 * one representative part per family rather than an unrealistically perfect
 * ideal component.
 */
export const PARTS: Record<PartKind, PartSpec> = {
  breadboard: {
    kind: 'breadboard',
    name: '830-Point Solderless Breadboard',
    short: 'Breadboard',
    category: 'Board',
    description:
      'BusBoard BB830 full-size solderless breadboard: 830 tie points, 63 columns of 5 holes, four power rails. Contacts are spring clips, not ideal wires — 20 mΩ contact resistance and a 1 A per-contact rating are included in the model.',
    manufacturer: 'BusBoard Prototype Systems',
    partNumber: 'BB830',
    datasheet: 'https://www.busboard.com/BB830',
    width: 0,
    pins: [],
    defaults: {},
    params: [],
    specs: [
      { label: 'Tie points', value: '830 (630 terminal + 200 rail)' },
      { label: 'Pitch', value: '2.54 mm (0.1")' },
      { label: 'Contact resistance', value: '≈ 20 mΩ' },
      { label: 'Current per contact', value: '1 A' },
      { label: 'Voltage', value: '50 V' },
    ],
    limits: { current: 1, voltage: 50 },
    bodyColor: '#f2efe6',
    accentColor: '#d8d2c4',
    bench: { w: 66, d: 22, h: 1.2 },
  },

  resistor: {
    kind: 'resistor',
    name: 'Carbon Film Resistor',
    short: 'Resistor',
    category: 'Passive',
    description:
      'Yageo CFR-25 1/4 W carbon film resistor. The workhorse through-hole resistor found in every starter kit. 5 % tolerance, 250 V working voltage, derated above 70 °C.',
    manufacturer: 'Yageo',
    partNumber: 'CFR-25JB-52-220R',
    datasheet: 'https://www.yageo.com/upload/media/product/productsearch/datasheet/PyR/CFR-25.pdf',
    width: 3,
    pins: [
      { id: 'a', label: '1', dc: 0, dr: 0 },
      { id: 'b', label: '2', dc: 3, dr: 0 },
    ],
    defaults: { resistance: 220, tolerance: 5, power: 0.25 },
    params: [
      { key: 'resistance', label: 'Resistance', unit: 'Ω', min: 1, max: 1_000_000, step: 1, default: 220 },
      { key: 'tolerance', label: 'Tolerance', unit: '%', min: 1, max: 10, step: 1, default: 5 },
    ],
    specs: [
      { label: 'Power rating', value: '0.25 W @ 70 °C', note: 'linear derating to 0 W at 155 °C' },
      { label: 'Tolerance', value: '±5 %' },
      { label: 'Max working voltage', value: '250 V' },
      { label: 'Temp. coefficient', value: '−350…+500 ppm/°C' },
      { label: 'Body', value: '6.3 × 2.3 mm carbon film' },
    ],
    limits: { power: 0.25, voltage: 250, tempco: 350 },
    bodyColor: '#c9b48a',
    accentColor: '#8a6b3f',
  },

  led: {
    kind: 'led',
    name: '5 mm Red LED',
    short: 'LED',
    category: 'Output',
    description:
      'Kingbright WP7113SRD super-bright red LED. Diffused 5 mm package, 60° viewing angle. Forward voltage is binned, not exact: expect 1.8–2.2 V at 20 mA. No internal series resistor — it will destroy itself across 5 V.',
    manufacturer: 'Kingbright',
    partNumber: 'WP7113SRD',
    datasheet: 'https://www.kingbrightusa.com/images/catalog/SPEC/WP7113SRD.pdf',
    width: 1,
    pins: [
      { id: 'anode', label: 'A', dc: 0, dr: 0, role: 'anode' },
      { id: 'cathode', label: 'K', dc: 1, dr: 0, role: 'cathode' },
    ],
    defaults: { color: 'red', vf: 1.9, tolerance: 8 },
    params: [
      { key: 'vf', label: 'Forward voltage', unit: 'V', min: 1.7, max: 2.3, step: 0.01, default: 1.9 },
      { key: 'tolerance', label: 'Bin spread', unit: '%', min: 1, max: 15, step: 1, default: 8 },
    ],
    specs: [
      { label: 'Forward current', value: '20 mA nominal, 30 mA max' },
      { label: 'Forward voltage', value: '1.85 V typ @ 20 mA', note: '2.5 V max, binned' },
      { label: 'Luminous intensity', value: '80 mcd typ @ 20 mA' },
      { label: 'Power dissipation', value: '75 mW' },
      { label: 'Reverse voltage', value: '5 V' },
      { label: 'Viewing angle', value: '60°' },
    ],
    limits: { current: 0.03, power: 0.075, reverse: 5 },
    bodyColor: '#e33b3b',
    accentColor: '#ff8a8a',
  },

  npn: {
    kind: 'npn',
    name: '2N3904 NPN Transistor',
    short: 'NPN',
    category: 'Semiconductor',
    description:
      'ON Semiconductor 2N3904, the classic TO-92 small-signal NPN. hFE is 100–300 at 10 mA, VBE(on) ≈ 0.65–0.85 V, and it saturates at VCE ≈ 0.2 V. The base is a diode to the emitter: drive it without a resistor and it will cook the Arduino pin or itself.',
    manufacturer: 'onsemi',
    partNumber: '2N3904',
    datasheet: 'https://www.onsemi.com/download/data-sheet/pdf/2n3904-d.pdf',
    width: 3,
    pins: [
      { id: 'emitter', label: 'E', dc: 0, dr: 0, role: 'emitter' },
      { id: 'base', label: 'B', dc: 1, dr: 0, role: 'base' },
      { id: 'collector', label: 'C', dc: 2, dr: 0, role: 'collector' },
    ],
    defaults: { hfe: 200, vbe: 0.75 },
    params: [
      { key: 'hfe', label: 'DC current gain', unit: '', min: 100, max: 300, step: 1, default: 200 },
    ],
    specs: [
      { label: 'VCEO / VCBO', value: '40 V / 60 V' },
      { label: 'Collector current', value: '200 mA continuous' },
      { label: 'Power dissipation', value: '625 mW @ 25 °C', note: 'derate 5 mW/°C' },
      { label: 'hFE', value: '100–300 @ 10 mA', note: '40 min @ 0.1 mA' },
      { label: 'VCE(sat)', value: '0.2 V typ @ 10 mA' },
      { label: 'VBE(sat)', value: '0.85 V typ, 0.95 V max' },
      { label: 'fT', value: '300 MHz' },
    ],
    limits: { current: 0.2, power: 0.625, vce: 40, vbeReverse: 6, tj: 150 },
    bodyColor: '#1c1c1c',
    accentColor: '#5a5a5a',
  },

  capacitor: {
    kind: 'capacitor',
    name: '100 nF Ceramic Capacitor',
    short: 'Capacitor',
    category: 'Passive',
    description:
      'KEMET C315 100 nF X7R multilayer ceramic. The standard 0.1 µF decoupling capacitor. X7R loses capacitance with DC bias and temperature; ±10 % tolerance is only the beginning.',
    manufacturer: 'KEMET',
    partNumber: 'C315C104K5R5TA',
    datasheet: 'https://www.kemet.com/en/us/capacitors/ceramic.html',
    width: 1,
    pins: [
      { id: 'a', label: '1', dc: 0, dr: 0 },
      { id: 'b', label: '2', dc: 1, dr: 0 },
    ],
    defaults: { capacitance: 100, voltage: 50 },
    params: [
      { key: 'capacitance', label: 'Capacitance', unit: 'nF', min: 0.1, max: 10_000, step: 0.1, default: 100 },
      { key: 'voltage', label: 'Voltage rating', unit: 'V', min: 6.3, max: 100, step: 1, default: 50 },
    ],
    specs: [
      { label: 'Capacitance', value: '100 nF ±10 %' },
      { label: 'Dielectric', value: 'X7R (−55…+125 °C)' },
      { label: 'Rated voltage', value: '50 V DC' },
      { label: 'Dissipation factor', value: '2.5 % max' },
      { label: 'Insulation resistance', value: '> 10 GΩ' },
    ],
    limits: { voltage: 50, current: 1 },
    bodyColor: '#c9a24a',
    accentColor: '#8d6b22',
  },

  inductor: {
    kind: 'inductor',
    name: '1 mH Axial Inductor',
    short: 'Inductor',
    category: 'Passive',
    description:
      'Bourns 78F 1 mH axial choke, ±5 %. Useful for filters and switching experiments. DCR is 4.2 Ω and the rated current is only 90 mA, so it is easy to saturate or overheat.',
    manufacturer: 'Bourns',
    partNumber: '78F102J-RC',
    datasheet: 'https://www.bourns.com/docs/Product-Datasheets/78F.pdf',
    width: 3,
    pins: [
      { id: 'a', label: '1', dc: 0, dr: 0 },
      { id: 'b', label: '2', dc: 3, dr: 0 },
    ],
    defaults: { inductance: 1, dcr: 4.2 },
    params: [
      { key: 'inductance', label: 'Inductance', unit: 'mH', min: 0.01, max: 100, step: 0.01, default: 1 },
    ],
    specs: [
      { label: 'Inductance', value: '1 mH ±5 %' },
      { label: 'DC resistance', value: '4.2 Ω max' },
      { label: 'Rated current', value: '90 mA' },
      { label: 'Self-resonant freq.', value: '1.4 MHz' },
    ],
    limits: { current: 0.09, power: 0.05 },
    bodyColor: '#6b4a2b',
    accentColor: '#b98a52',
  },

  diode: {
    kind: 'diode',
    name: '1N4148 Signal Diode',
    short: 'Diode',
    category: 'Semiconductor',
    description:
      'Vishay 1N4148 small-signal silicon diode. 100 V, 200 mA, fast. Forward drop is about 0.7 V at 10 mA; it is not a 0.7 V ideal source and it has a reverse recovery time.',
    manufacturer: 'Vishay',
    partNumber: '1N4148',
    datasheet: 'https://www.vishay.com/docs/81857/1n4148.pdf',
    width: 1,
    pins: [
      { id: 'anode', label: 'A', dc: 0, dr: 0, role: 'anode' },
      { id: 'cathode', label: 'K', dc: 1, dr: 0, role: 'cathode' },
    ],
    defaults: { vf: 0.72 },
    params: [{ key: 'vf', label: 'Vf @ 10 mA', unit: 'V', min: 0.6, max: 0.9, step: 0.01, default: 0.72 }],
    specs: [
      { label: 'Reverse voltage', value: '100 V' },
      { label: 'Forward current', value: '200 mA continuous' },
      { label: 'Forward voltage', value: '1.0 V max @ 10 mA' },
      { label: 'Power dissipation', value: '500 mW' },
      { label: 'Reverse recovery', value: '4 ns' },
    ],
    limits: { current: 0.2, power: 0.5, reverse: 100 },
    bodyColor: '#d4782a',
    accentColor: '#3a2414',
  },

  potentiometer: {
    kind: 'potentiometer',
    name: '10 kΩ Linear Pot',
    short: 'Pot',
    category: 'Input',
    description:
      'Bourns PTV09A 10 kΩ linear panel potentiometer. The three-terminal voltage divider every Arduino tutorial uses. Wiper contact resistance and ±20 % end-to-end tolerance are modelled.',
    manufacturer: 'Bourns',
    partNumber: 'PTV09A-4020F-B103',
    datasheet: 'https://www.bourns.com/docs/Product-Datasheets/PTV09A.pdf',
    width: 3,
    pins: [
      { id: 'a', label: '1', dc: 0, dr: 0 },
      { id: 'wiper', label: 'W', dc: 1, dr: 0 },
      { id: 'b', label: '3', dc: 2, dr: 0 },
    ],
    defaults: { resistance: 10000, position: 0.5 },
    params: [
      { key: 'resistance', label: 'End-to-end', unit: 'Ω', min: 100, max: 1_000_000, step: 100, default: 10000 },
      { key: 'position', label: 'Wiper', unit: '%', min: 0, max: 100, step: 1, default: 50 },
    ],
    specs: [
      { label: 'Resistance', value: '10 kΩ ±20 %' },
      { label: 'Taper', value: 'Linear' },
      { label: 'Power rating', value: '50 mW' },
      { label: 'Wiper current', value: '10 mA max' },
    ],
    limits: { power: 0.05, current: 0.01 },
    bodyColor: '#2b2b2b',
    accentColor: '#c0c0c0',
  },

  button: {
    kind: 'button',
    name: 'Tactile Pushbutton',
    short: 'Button',
    category: 'Input',
    description:
      'Omron B3F-1000 6 mm tactile switch. Normally open, 100 mΩ contact resistance when pressed, 50 mA / 24 V rating. Bounce is real; the Arduino needs debouncing.',
    manufacturer: 'Omron',
    partNumber: 'B3F-1000',
    datasheet: 'https://www.omron.com/global/en/products/b3f.pdf',
    width: 3,
    pins: [
      { id: 'a', label: '1', dc: 0, dr: 0 },
      { id: 'b', label: '2', dc: 2, dr: 0 },
    ],
    defaults: { pressed: 0 },
    params: [{ key: 'pressed', label: 'Pressed', unit: '', min: 0, max: 1, step: 1, default: 0 }],
    specs: [
      { label: 'Contact resistance', value: '100 mΩ max' },
      { label: 'Rating', value: '50 mA, 24 V DC' },
      { label: 'Travel', value: '0.25 mm' },
      { label: 'Bounce', value: '≈ 1–5 ms' },
    ],
    limits: { current: 0.05 },
    bodyColor: '#1b1b1b',
    accentColor: '#d9d9d9',
  },

  supply: {
    kind: 'supply',
    name: 'Bench Power Supply',
    short: 'PSU',
    category: 'Power',
    description:
      'Korad KA3005P-style single-output lab supply: 0–30 V, 0–5 A, 1 mV / 1 mA resolution, constant-voltage / constant-current crossover. This is the supply on a real bench, not an ideal battery symbol.',
    manufacturer: 'Korad',
    partNumber: 'KA3005P',
    datasheet: 'https://www.koradtechnology.com/upload/KA3005P.pdf',
    width: 0,
    pins: [
      { id: 'pos', label: '+', dc: 0, dr: 0, bx: 0, bz: -4.2, role: 'positive' },
      { id: 'neg', label: '−', dc: 0, dr: 0, bx: 0, bz: 4.2, role: 'negative' },
    ],
    defaults: { voltage: 5, currentLimit: 0.5, enabled: 1 },
    params: [
      { key: 'voltage', label: 'Voltage', unit: 'V', min: 0, max: 30, step: 0.1, default: 5 },
      { key: 'currentLimit', label: 'Current limit', unit: 'A', min: 0.01, max: 5, step: 0.01, default: 0.5 },
    ],
    specs: [
      { label: 'Output', value: '0–30 V / 0–5 A' },
      { label: 'Load regulation', value: '< 0.01 % + 2 mV' },
      { label: 'Ripple', value: '< 1 mVrms' },
      { label: 'Set resolution', value: '1 mV / 1 mA' },
      { label: 'Protection', value: 'CC mode, OVP, OTP' },
    ],
    limits: { voltage: 30, current: 5, power: 150 },
    bodyColor: '#3a3f46',
    accentColor: '#8fd3ff',
    bench: { w: 15, d: 18, h: 7 },
  },

  battery: {
    kind: 'battery',
    name: '9 V Alkaline Battery',
    short: '9V',
    category: 'Power',
    description:
      'Duracell MN1604 9 V alkaline. About 550 mAh at low drain and 1.5–2 Ω internal resistance when fresh. It sags badly under load and is not a 9.000 V ideal source.',
    manufacturer: 'Duracell',
    partNumber: 'MN1604',
    datasheet: 'https://www.duracell.com/wp-content/uploads/2016/03/MN1604_US_CT.pdf',
    width: 0,
    pins: [
      { id: 'pos', label: '+', dc: 0, dr: 0, bx: 0, bz: -2.5, role: 'positive' },
      { id: 'neg', label: '−', dc: 0, dr: 0, bx: 0, bz: 2.5, role: 'negative' },
    ],
    defaults: { voltage: 9, internalR: 1.7 },
    params: [
      { key: 'voltage', label: 'Open-circuit', unit: 'V', min: 7, max: 9.6, step: 0.1, default: 9 },
      { key: 'internalR', label: 'Internal R', unit: 'Ω', min: 0.5, max: 5, step: 0.1, default: 1.7 },
    ],
    specs: [
      { label: 'Nominal voltage', value: '9 V' },
      { label: 'Capacity', value: '550 mAh' },
      { label: 'Internal resistance', value: '≈ 1.7 Ω (fresh)' },
      { label: 'Max continuous', value: '≈ 500 mA' },
    ],
    limits: { voltage: 9.6, current: 0.5, power: 4.5 },
    bodyColor: '#1f2a44',
    accentColor: '#d8b34a',
    bench: { w: 7, d: 7, h: 10 },
  },

  arduino: {
    kind: 'arduino',
    name: 'Arduino Uno R3',
    short: 'Uno',
    category: 'Board',
    description:
      'Arduino Uno R3 with an ATmega328P running at 16 MHz. The ATmega is emulated cycle-accurately by avr8js; its pins drive the analog circuit through a 25 Ω output resistance. 40 mA absolute max per pin, 200 mA total, 500 mA resettable polyfuse on 5 V.',
    manufacturer: 'Arduino',
    partNumber: 'A000066',
    datasheet: 'https://docs.arduino.cc/resources/datasheets/A000066-datasheet.pdf',
    width: 0,
    pins: [
      { id: 'D13', label: '13', dc: 0, dr: 0, bx: -13.2, bz: -5.9, role: 'digital' },
      { id: 'D12', label: '12', dc: 0, dr: 0, bx: -11.4, bz: -5.9, role: 'digital' },
      { id: 'D11', label: '11', dc: 0, dr: 0, bx: -9.6, bz: -5.9, role: 'digital' },
      { id: 'D10', label: '10', dc: 0, dr: 0, bx: -7.8, bz: -5.9, role: 'digital' },
      { id: 'D9', label: '9', dc: 0, dr: 0, bx: -6.0, bz: -5.9, role: 'digital' },
      { id: 'D8', label: '8', dc: 0, dr: 0, bx: -4.2, bz: -5.9, role: 'digital' },
      { id: 'D7', label: '7', dc: 0, dr: 0, bx: -1.8, bz: -5.9, role: 'digital' },
      { id: 'D6', label: '6', dc: 0, dr: 0, bx: 0.0, bz: -5.9, role: 'digital' },
      { id: 'D5', label: '5', dc: 0, dr: 0, bx: 1.8, bz: -5.9, role: 'digital' },
      { id: 'D4', label: '4', dc: 0, dr: 0, bx: 3.6, bz: -5.9, role: 'digital' },
      { id: 'D3', label: '3', dc: 0, dr: 0, bx: 5.4, bz: -5.9, role: 'digital' },
      { id: 'D2', label: '2', dc: 0, dr: 0, bx: 7.2, bz: -5.9, role: 'digital' },
      { id: 'D1', label: 'TX', dc: 0, dr: 0, bx: 9.0, bz: -5.9, role: 'digital' },
      { id: 'D0', label: 'RX', dc: 0, dr: 0, bx: 10.8, bz: -5.9, role: 'digital' },
      { id: 'GND1', label: 'GND', dc: 0, dr: 0, bx: 12.6, bz: -5.9, role: 'ground' },
      { id: 'GND2', label: 'GND', dc: 0, dr: 0, bx: -13.2, bz: 5.9, role: 'ground' },
      { id: '5V', label: '5V', dc: 0, dr: 0, bx: -10.4, bz: 5.9, role: 'power' },
      { id: '3V3', label: '3.3V', dc: 0, dr: 0, bx: -8.6, bz: 5.9, role: 'power' },
      { id: 'VIN', label: 'VIN', dc: 0, dr: 0, bx: -6.8, bz: 5.9, role: 'power' },
      { id: 'A0', label: 'A0', dc: 0, dr: 0, bx: -3.4, bz: 5.9, role: 'analog' },
      { id: 'A1', label: 'A1', dc: 0, dr: 0, bx: -1.6, bz: 5.9, role: 'analog' },
      { id: 'A2', label: 'A2', dc: 0, dr: 0, bx: 0.2, bz: 5.9, role: 'analog' },
      { id: 'A3', label: 'A3', dc: 0, dr: 0, bx: 2.0, bz: 5.9, role: 'analog' },
      { id: 'A4', label: 'A4', dc: 0, dr: 0, bx: 3.8, bz: 5.9, role: 'analog' },
      { id: 'A5', label: 'A5', dc: 0, dr: 0, bx: 5.6, bz: 5.9, role: 'analog' },
    ],
    defaults: {},
    params: [],
    specs: [
      { label: 'MCU', value: 'ATmega328P @ 16 MHz' },
      { label: 'Flash / SRAM', value: '32 KB / 2 KB' },
      { label: 'Digital I/O', value: '14 (6 PWM)' },
      { label: 'Analog input', value: '6 × 10-bit ADC' },
      { label: 'DC per pin', value: '40 mA abs max, 20 mA recommended' },
      { label: 'DC total', value: '200 mA' },
      { label: '5 V polyfuse', value: '500 mA hold' },
    ],
    limits: { pinCurrent: 0.04, totalCurrent: 0.2, voltage: 5.5, adcBits: 10 },
    bodyColor: '#0f7a5a',
    accentColor: '#d7d7d7',
    bench: { w: 30, d: 12, h: 1.4 },
  },

  multimeter: {
    kind: 'multimeter',
    name: 'Digital Multimeter',
    short: 'DMM',
    category: 'Instrument',
    description:
      'Fluke 87V-class handheld DMM. 10 MΩ input on volts, fused current ranges with real burden voltage, diode/continuity test. Connect the COM and VΩmA probes like the real thing.',
    manufacturer: 'Fluke',
    partNumber: '87V',
    datasheet: 'https://assets.fluke.com/manuals/87v_umeng0000.pdf',
    width: 0,
    pins: [
      { id: 'com', label: 'COM', dc: 0, dr: 0, bx: -2.6, bz: -5.2, role: 'negative' },
      { id: 'v', label: 'VΩmA', dc: 0, dr: 0, bx: -2.6, bz: 5.2, role: 'positive' },
    ],
    defaults: { mode: 'dcv', range: 0 },
    params: [],
    specs: [
      { label: 'DC volts', value: '0.05 % + 1 digit' },
      { label: 'Input impedance', value: '10 MΩ' },
      { label: 'Current burden', value: '1.8 mV/mA (mA range)' },
      { label: 'Max voltage', value: '1000 V CAT III' },
      { label: 'Continuity', value: 'beeps < 50 Ω' },
    ],
    limits: { voltage: 1000, current: 10 },
    bodyColor: '#f0b429',
    accentColor: '#1c1c1c',
    bench: { w: 10, d: 16, h: 3 },
  },

  scope: {
    kind: 'scope',
    name: 'Digital Oscilloscope',
    short: 'Scope',
    category: 'Instrument',
    description:
      'Rigol DS1054Z-class 4-channel scope (two channels modelled). 1 MΩ ∥ 18 pF inputs, 8-bit vertical resolution. Use CH1/CH2 and the ground clip; a scope without a ground reference is just an expensive antenna.',
    manufacturer: 'Rigol',
    partNumber: 'DS1054Z',
    datasheet: 'https://www.rigolna.com/products/digital-oscilloscopes/ds1000z/',
    width: 0,
    pins: [
      { id: 'ch1', label: 'CH1', dc: 0, dr: 0, bx: -8.4, bz: -4.0, role: 'probe' },
      { id: 'ch2', label: 'CH2', dc: 0, dr: 0, bx: -8.4, bz: -1.2, role: 'probe' },
      { id: 'gnd', label: 'GND', dc: 0, dr: 0, bx: -8.4, bz: 4.2, role: 'ground' },
    ],
    defaults: { voltsPerDiv: 2, timePerDiv: 100, triggerLevel: 2.5 },
    params: [
      { key: 'voltsPerDiv', label: 'Volts/div', unit: 'V', min: 0.1, max: 10, step: 0.1, default: 2 },
      { key: 'timePerDiv', label: 'Time/div', unit: 'ms', min: 0.05, max: 500, step: 0.05, default: 100 },
      { key: 'triggerLevel', label: 'Trigger', unit: 'V', min: 0, max: 5, step: 0.1, default: 2.5 },
    ],
    specs: [
      { label: 'Bandwidth', value: '50 MHz' },
      { label: 'Sample rate', value: '1 GSa/s (single channel)' },
      { label: 'Input impedance', value: '1 MΩ ∥ 18 pF' },
      { label: 'Vertical resolution', value: '8 bit' },
      { label: 'Time base', value: '5 ns/div … 50 s/div' },
    ],
    limits: { voltage: 300, bandwidth: 50e6 },
    bodyColor: '#2a2f36',
    accentColor: '#7fe0c3',
    bench: { w: 22, d: 15, h: 8 },
  },
};

export const CATEGORIES: PartSpec['category'][] = [
  'Power',
  'Passive',
  'Semiconductor',
  'Input',
  'Output',
  'Board',
  'Instrument',
];

export const PALETTE: PartKind[] = [
  'breadboard',
  'supply',
  'battery',
  'resistor',
  'capacitor',
  'inductor',
  'potentiometer',
  'button',
  'led',
  'diode',
  'npn',
  'arduino',
  'multimeter',
  'scope',
];

/** Human-readable, datasheet-derived explanation of a part's spread. */
export function partToleranceNote(kind: PartKind): string {
  switch (kind) {
    case 'breadboard':
      return 'Spring contacts add about 20 mΩ per connection; each contact is rated 1 A.';
    case 'resistor':
      return 'As-built value is drawn inside the ±5 % band; power above 0.25 W causes permanent drift then open-circuit.';
    case 'led':
      return 'Forward voltage is binned (1.8–2.2 V). Above 30 mA the junction degrades; above 60 mA it fails open.';
    case 'npn':
      return 'hFE is drawn from the 100–300 bin. VBE has a −2 mV/°C tempco; Pd above 625 mW destroys the die.';
    case 'capacitor':
      return 'X7R loses capacitance under DC bias; exceeding 50 V punches through the dielectric (short).';
    case 'inductor':
      return 'DCR is 4.2 Ω and the core saturates near 90 mA; overcurrent causes a shorted winding.';
    case 'diode':
      return 'Forward drop rises with current; reverse recovery is 4 ns; > 200 mA or > 500 mW destroys it.';
    case 'potentiometer':
      return 'End-to-end value is ±20 %; the wiper has contact resistance and a 10 mA limit.';
    case 'button':
      return 'Contact resistance is 100 mΩ and the switch bounces for a few milliseconds.';
    case 'supply':
      return 'Output is ±0.5 % and folds into constant-current at the set limit; the model includes 50 mΩ output resistance.';
    case 'battery':
      return 'Internal resistance rises as the cell drains; a fresh MN1604 is about 1.7 Ω.';
    case 'arduino':
      return 'Pins have 25 Ω output resistance; 40 mA per pin or 200 mA total will damage the ATmega.';
    case 'multimeter':
      return '10 MΩ input on volts; current ranges add real burden voltage.';
    case 'scope':
      return '1 MΩ ∥ 18 pF loading; 8-bit vertical resolution.';
  }
}
