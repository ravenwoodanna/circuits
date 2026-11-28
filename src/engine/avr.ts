import {
  ADCReference,
  AVRADC,
  AVREEPROM,
  AVRIOPort,
  AVRSPI,
  AVRTimer,
  AVRUSART,
  CPU,
  EEPROMMemoryBackend,
  PinState,
  adcConfig,
  avrInstruction,
  eepromConfig,
  portBConfig,
  portCConfig,
  portDConfig,
  spiConfig,
  timer0Config,
  timer1Config,
  timer2Config,
  usart0Config,
} from 'avr8js';
import type { DigitalPinState } from './types';

export const F_CPU = 16_000_000;

export interface PinEventRecord {
  t: number;
  pin: string;
  state: DigitalPinState;
}

/** Parse Intel HEX into the AVR's 16-bit program-memory words. */
export function parseIntelHex(hex: string): { program: Uint16Array; flashBytes: number } {
  const bytes = new Uint8Array(0x10000);
  let base = 0;
  let max = 0;
  let flashBytes = 0;
  for (const raw of hex.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line[0] !== ':') continue;
    const len = parseInt(line.slice(1, 3), 16);
    const addr = parseInt(line.slice(3, 7), 16);
    const type = parseInt(line.slice(7, 9), 16);
    if (type === 0x00) {
      for (let i = 0; i < len; i++) {
        const b = parseInt(line.slice(9 + i * 2, 11 + i * 2), 16);
        bytes[base + addr + i] = b;
        max = Math.max(max, base + addr + i + 1);
        flashBytes++;
      }
    } else if (type === 0x01) break;
    else if (type === 0x02) base = parseInt(line.slice(9, 13), 16) << 4;
    else if (type === 0x04) base = parseInt(line.slice(9, 13), 16) << 16;
  }
  const words = Math.max(1, Math.ceil(max / 2));
  const program = new Uint16Array(0x8000);
  for (let i = 0; i < words; i++) {
    program[i] = bytes[i * 2] | (bytes[i * 2 + 1] << 8);
  }
  return { program, flashBytes };
}

const PIN_GROUPS = [
  { port: 'B' as const, pins: ['D8', 'D9', 'D10', 'D11', 'D12', 'D13'] },
  { port: 'C' as const, pins: ['A0', 'A1', 'A2', 'A3', 'A4', 'A5'] },
  { port: 'D' as const, pins: ['D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7'] },
];

const stateName = (s: PinState): DigitalPinState =>
  s === PinState.High ? 'high' : s === PinState.Low ? 'low' : s === PinState.InputPullUp ? 'pullup' : 'input';

export class AvrRuntime {
  readonly cpu: CPU;
  readonly ports: Record<'B' | 'C' | 'D', AVRIOPort>;
  readonly adc: AVRADC;
  readonly usart: AVRUSART;
  readonly flashBytes: number;
  readonly pinStates: Record<string, DigitalPinState> = {};
  readonly events: PinEventRecord[] = [];
  serial = '';

  constructor(hex: string) {
    const parsed = parseIntelHex(hex);
    this.flashBytes = parsed.flashBytes;
    this.cpu = new CPU(parsed.program, 2048);

    const portB = new AVRIOPort(this.cpu, portBConfig);
    const portC = new AVRIOPort(this.cpu, portCConfig);
    const portD = new AVRIOPort(this.cpu, portDConfig);
    this.ports = { B: portB, C: portC, D: portD };

    new AVRTimer(this.cpu, timer0Config);
    new AVRTimer(this.cpu, timer1Config);
    new AVRTimer(this.cpu, timer2Config);

    this.usart = new AVRUSART(this.cpu, usart0Config, F_CPU);
    this.usart.onByteTransmit = (b) => {
      this.serial += String.fromCharCode(b);
      if (this.serial.length > 20_000) this.serial = this.serial.slice(-10_000);
    };

    this.adc = new AVRADC(this.cpu, adcConfig);
    this.adc.avcc = 5;
    this.adc.aref = 5;

    new AVREEPROM(this.cpu, new EEPROMMemoryBackend(1024), eepromConfig);
    new AVRSPI(this.cpu, spiConfig, F_CPU);

    for (const group of PIN_GROUPS) {
      for (const pin of group.pins) this.pinStates[pin] = 'input';
    }

    for (const group of PIN_GROUPS) {
      const port = this.ports[group.port];
      const record = () => {
        const t = this.cpu.cycles / F_CPU;
        for (let i = 0; i < group.pins.length; i++) {
          const pin = group.pins[i];
          const next = stateName(port.pinState(i));
          if (this.pinStates[pin] !== next) {
            this.pinStates[pin] = next;
            this.events.push({ t, pin, state: next });
          }
        }
        if (this.events.length > 200_000) this.events.splice(0, 50_000);
      };
      port.addListener(record);
    }

    // Initial states (the constructor may have reset registers).
    for (const group of PIN_GROUPS) {
      for (let i = 0; i < group.pins.length; i++) {
        this.pinStates[group.pins[i]] = stateName(this.ports[group.port].pinState(i));
      }
    }
    this.events.push({ t: 0, pin: '*', state: 'input' });
  }

  get time(): number {
    return this.cpu.cycles / F_CPU;
  }

  setAnalogVoltages(byChannel: Record<number, number>) {
    for (const [ch, v] of Object.entries(byChannel)) {
      this.adc.channelValues[Number(ch)] = Math.max(0, Math.min(5, v));
    }
  }

  /** Run the AVR until `targetTime` seconds of virtual time. */
  runTo(targetTime: number) {
    const targetCycles = Math.floor(targetTime * F_CPU);
    let guard = 0;
    while (this.cpu.cycles < targetCycles) {
      avrInstruction(this.cpu);
      this.cpu.tick();
      if (++guard > 12_000_000) break;
    }
  }

  runFor(seconds: number) {
    this.runTo(this.time + seconds);
  }

  /** Take (and clear) serial text produced since the last call. */
  takeSerial(): string {
    const s = this.serial;
    this.serial = '';
    return s;
  }

  pinSnapshot(): Record<string, { state: DigitalPinState; volts: number }> {
    const out: Record<string, { state: DigitalPinState; volts: number }> = {};
    for (const [pin, state] of Object.entries(this.pinStates)) out[pin] = { state, volts: 0 };
    return out;
  }

  get serialOpen(): boolean {
    return this.usart.txEnable;
  }
}

export { ADCReference };
