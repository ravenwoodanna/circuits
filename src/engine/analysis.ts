import type { Circuit, DamageType, DigitalPinState, PartReading, Warning } from './types';
import type { NetlistResult } from './netlist';
import { PARTS } from '../data/catalog';

export interface AnalysisInput {
  circuit: Circuit;
  netlist: NetlistResult;
  readings: Record<string, PartReading>;
  pinCurrents: Record<string, number>;
  nodeV: Record<string, number>;
  pinStates: Record<string, DigitalPinState>;
  damage?: Record<string, DamageType>;
}

const pinTerminals = (netlist: NetlistResult, net: string | undefined) =>
  (net && netlist.topo.netTerminals.get(net)) || [];

function hasArduinoPin(netlist: NetlistResult, net: string | undefined, arduinoId: string | undefined): boolean {
  if (!net || !arduinoId) return false;
  return pinTerminals(netlist, net).some((t) => t === `pin:${arduinoId}:D9` || t.startsWith(`pin:${arduinoId}:D`) || t === `pin:${arduinoId}:5V`);
}

function hasResistorPin(netlist: NetlistResult, net: string | undefined, circuit: Circuit): boolean {
  if (!net) return false;
  const resistorIds = new Set(circuit.parts.filter((p) => p.kind === 'resistor' || p.kind === 'potentiometer').map((p) => p.id));
  return pinTerminals(netlist, net).some((t) => {
    if (!t.startsWith('pin:')) return false;
    const [, id] = t.split(':');
    return resistorIds.has(id);
  });
}

/** True when a resistor limits current on this net, including through a meter
 *  placed in series (the classic "measure LED current with the DMM" setup). */
function hasSeriesResistor(netlist: NetlistResult, net: string | undefined, circuit: Circuit): boolean {
  if (hasResistorPin(netlist, net, circuit)) return true;
  for (const meter of netlist.meters) {
    if (meter.mode !== 'dca') continue;
    const other = net === meter.vNet ? meter.comNet : net === meter.comNet ? meter.vNet : undefined;
    if (other && hasResistorPin(netlist, other, circuit)) return true;
  }
  return false;
}

/**
 * The "magic smoke" rulebook. Every warning corresponds to something that
 * would actually damage a part or invalidate a measurement on a real bench.
 */
export function analyze(input: AnalysisInput): Warning[] {
  const { circuit, netlist, readings, pinCurrents, pinStates, damage } = input;
  const warnings: Warning[] = [];
  const seen = new Set<string>();
  const push = (w: Omit<Warning, 'id'>) => {
    const key = `${w.code}:${w.partId ?? ''}:${w.netId ?? ''}`;
    if (seen.has(key)) return;
    seen.add(key);
    warnings.push({ ...w, id: key });
  };

  const byId = new Map(circuit.parts.map((p) => [p.id, p]));
  const arduinoId = netlist.arduinoId;
  const ground = netlist.topo;

  // ---------------------------------------------------------- connectivity
  if (ground.groundCandidates.length === 0) {
    push({
      severity: 'fault',
      code: 'no-ground',
      title: 'No ground reference',
      detail:
        'Nothing in the circuit is tied to a supply negative or the Uno GND. A real bench has no defined 0 V, so every measurement is meaningless. Add a ground wire.',
    });
  } else {
    // Only count ground pins that are actually wired into the circuit. An
    // unused second GND pin on the Uno forms its own one-terminal net and must
    // not be mistaken for a second, untied ground.
    const connectedGroundNets = new Set<string>();
    for (const g of ground.groundCandidates) {
      const name = ground.terminalNet.get(`pin:${g.partId}:${g.pin}`);
      if (!name) continue;
      if ((ground.netTerminals.get(name)?.length ?? 0) > 1) connectedGroundNets.add(name);
    }
    if (connectedGroundNets.size > 1) {
      push({
        severity: 'warn',
        code: 'grounds-not-tied',
        title: 'Grounds are not tied together',
        detail:
          'The supply negative and the Arduino GND are on different nets. Connect them with a wire; otherwise the Arduino pins have no return path.',
      });
    }
    if (arduinoId) {
      const g1 = netlist.topo.partPins.get(arduinoId)?.GND1;
      const g2 = netlist.topo.partPins.get(arduinoId)?.GND2;
      const arduinoGnd = g1 ?? g2;
      if (arduinoGnd && arduinoGnd !== '0') {
        push({
          severity: 'warn',
          code: 'arduino-gnd-floating',
          title: 'Arduino GND is not connected to the circuit ground',
          detail:
            'The Uno GND pin is on a different net from the supply return. Tie the Uno GND to the breadboard ground rail.',
          partId: arduinoId,
        });
      }
    }
  }

  for (const part of circuit.parts) {
    if (part.kind === 'scope') {
      const pins = netlist.topo.partPins.get(part.id);
      if (!pins?.ch1 && !pins?.ch2) {
        push({
          severity: 'info',
          code: 'scope-unconnected',
          title: 'Oscilloscope has no probe connected',
          detail: 'Wire CH1 or CH2 to the node you want to look at, and clip the scope ground to circuit ground.',
          partId: part.id,
        });
      } else if (!pins?.gnd) {
        push({
          severity: 'warn',
          code: 'scope-gnd-floating',
          title: 'Scope ground clip is not connected',
          detail: 'A scope needs its ground clip on the circuit 0 V reference. Without it the trace floats.',
          partId: part.id,
        });
      }
    }
    if (part.kind === 'multimeter') {
      const pins = netlist.topo.partPins.get(part.id);
      if (!pins?.v || !pins?.com) {
        push({
          severity: 'info',
          code: 'meter-unconnected',
          title: 'Multimeter probes are not connected',
          detail: 'Connect COM and VΩmA to measure a real node. The meter loads the circuit like the real instrument.',
          partId: part.id,
        });
      }
    }
  }

  // ------------------------------------------------------------- supplies
  for (const part of circuit.parts) {
    if (part.kind !== 'supply' && part.kind !== 'battery') continue;
    const r = readings[part.id];
    if (!r) continue;
    const limit = part.kind === 'supply' ? Number(part.params.currentLimit ?? 0.5) : 0.5;
    const enabled = part.kind === 'battery' || Number(part.params.enabled ?? 1) > 0.5;
    if (!enabled) continue;
    if (Math.abs(r.current) > limit * 1.02) {
      push({
        severity: Math.abs(r.current) > limit * 2 ? 'fault' : 'warn',
        code: part.kind === 'supply' ? 'supply-cc' : 'battery-overcurrent',
        title: part.kind === 'supply' ? 'Supply is current-limiting (CC mode)' : 'Battery is overloaded',
        detail:
          part.kind === 'supply'
            ? `The load is drawing ${(Math.abs(r.current) * 1000).toFixed(1)} mA, above the ${(limit * 1000).toFixed(0)} mA limit. The output voltage collapses — this is a short or far too low a resistance.`
            : `The 9 V battery is delivering ${(Math.abs(r.current) * 1000).toFixed(0)} mA. Its internal resistance makes the terminal voltage sag; sustained overload will destroy the cell.`,
        partId: part.id,
      });
    } else if (Math.abs(r.current) > limit * 0.85) {
      push({
        severity: 'info',
        code: 'supply-near-limit',
        title: 'Supply is near its current limit',
        detail: `${(Math.abs(r.current) * 1000).toFixed(0)} mA of a ${(limit * 1000).toFixed(0)} mA limit.`,
        partId: part.id,
      });
    }
  }

  // ---------------------------------------------------------- semiconductors
  for (const part of circuit.parts) {
    const r = readings[part.id];
    if (!r) continue;
    switch (part.kind) {
      case 'led': {
        if (r.current > 0.03) {
          push({
            severity: r.current > 0.06 ? 'fault' : 'warn',
            code: 'led-overcurrent',
            title: r.current > 0.06 ? 'LED is being destroyed' : 'LED over its 30 mA rating',
            detail: `The LED is passing ${(r.current * 1000).toFixed(1)} mA (datasheet max 30 mA, 75 mW). At this current the junction degrades within seconds and then fails open. Add a series resistor.`,
            partId: part.id,
          });
        }
        if (r.voltage < -5) {
          push({
            severity: 'warn',
            code: 'led-reverse',
            title: 'LED is reverse-biased beyond 5 V',
            detail: `Reverse voltage is ${r.voltage.toFixed(1)} V; the WP7113SRD is only rated to 5 V. Check the anode/cathode orientation.`,
            partId: part.id,
          });
        }
        const anode = netlist.topo.partPins.get(part.id)?.anode;
        const cathode = netlist.topo.partPins.get(part.id)?.cathode;
        const seriesResistor =
          hasSeriesResistor(netlist, anode, circuit) || hasSeriesResistor(netlist, cathode, circuit);
        if (!seriesResistor && r.current > 0.01) {
          push({
            severity: 'fault',
            code: 'led-no-resistor',
            title: 'LED has no series resistor',
            detail:
              'The LED is tied directly between a source and ground (or an Arduino pin). A diode is not a resistor: current rises exponentially and the LED or the pin will fail. Put 220 Ω–1 kΩ in series.',
            partId: part.id,
          });
        }
        break;
      }
      case 'resistor': {
        if (r.power > 0.25) {
          push({
            severity: r.power > 0.5 ? 'fault' : 'warn',
            code: 'resistor-overpower',
            title: r.power > 0.5 ? 'Resistor is burning up' : 'Resistor over 1/4 W rating',
            detail: `Dissipating ${(r.power * 1000).toFixed(0)} mW in a 250 mW CFR-25. It will drift, discolour, and eventually open. Use a larger value or a higher-power part.`,
            partId: part.id,
          });
        }
        break;
      }
      case 'npn': {
        if (Math.abs(r.current) > 0.2) {
          push({
            severity: 'fault',
            code: 'npn-overcurrent',
            title: 'Transistor collector current over 200 mA',
            detail: `IC = ${(Math.abs(r.current) * 1000).toFixed(0)} mA. The 2N3904 absolute maximum is 200 mA; the bond wire will fail.`,
            partId: part.id,
          });
        }
        if (r.power > 0.625) {
          push({
            severity: r.power > 1.0 ? 'fault' : 'warn',
            code: 'npn-overpower',
            title: 'Transistor over 625 mW',
            detail: `PD = ${(r.power * 1000).toFixed(0)} mW. Derate 5 mW/°C above 25 °C; the TO-92 will overheat.`,
            partId: part.id,
          });
        }
        if (Math.abs(r.voltage) > 40) {
          push({
            severity: 'fault',
            code: 'npn-overvoltage',
            title: 'Transistor VCE over 40 V',
            detail: `VCE = ${Math.abs(r.voltage).toFixed(1)} V; the 2N3904 is rated 40 V. Avalanche breakdown will destroy it.`,
            partId: part.id,
          });
        }
        const base = netlist.topo.partPins.get(part.id)?.base;
        if (hasArduinoPin(netlist, base, arduinoId)) {
          push({
            severity: 'fault',
            code: 'missing-base-resistor',
            title: 'Transistor base has no resistor',
            detail:
              'The base is tied directly to an Arduino output or 5 V. The base-emitter junction is a forward diode: it clamps the pin near 0.75 V and draws far more than the 40 mA pin rating. Add 1 kΩ–10 kΩ in series.',
            partId: part.id,
          });
        }
        break;
      }
      case 'diode': {
        if (Math.abs(r.current) > 0.2) {
          push({
            severity: 'warn',
            code: 'diode-overcurrent',
            title: '1N4148 over 200 mA',
            detail: `IF = ${(Math.abs(r.current) * 1000).toFixed(0)} mA; the 1N4148 is rated 200 mA continuous.`,
            partId: part.id,
          });
        }
        break;
      }
      case 'capacitor': {
        const rating = Number(part.params.voltage ?? 50);
        if (Math.abs(r.voltage) > rating) {
          push({
            severity: 'fault',
            code: 'capacitor-overvoltage',
            title: 'Capacitor over its voltage rating',
            detail: `${Math.abs(r.voltage).toFixed(1)} V across a ${rating} V X7R. The dielectric will punch through and short.`,
            partId: part.id,
          });
        }
        break;
      }
      case 'inductor': {
        if (Math.abs(r.current) > 0.09) {
          push({
            severity: 'warn',
            code: 'inductor-overcurrent',
            title: 'Inductor over its 90 mA rating',
            detail: `The 78F choke is carrying ${(Math.abs(r.current) * 1000).toFixed(0)} mA. The core saturates and the winding overheats.`,
            partId: part.id,
          });
        }
        break;
      }
      case 'potentiometer': {
        if (r.power > 0.05) {
          push({
            severity: 'warn',
            code: 'pot-overpower',
            title: 'Potentiometer over 50 mW',
            detail: `The wiper track is dissipating ${(r.power * 1000).toFixed(0)} mW. It will become noisy and then open.`,
            partId: part.id,
          });
        }
        break;
      }
    }
  }

  // ---------------------------------------------------------------- Arduino
  if (arduinoId) {
    const total = Object.values(pinCurrents).reduce((s, x) => s + Math.abs(x), 0);
    for (const [pin, cur] of Object.entries(pinCurrents)) {
      if (Math.abs(cur) > 0.04) {
        push({
          severity: 'fault',
          code: 'arduino-pin-overcurrent',
          title: `Arduino ${pin} over 40 mA`,
          detail: `Pin ${pin} is sourcing/sinking ${(Math.abs(cur) * 1000).toFixed(1)} mA. The ATmega328P absolute maximum is 40 mA; the output driver will latch up or fail.`,
          partId: arduinoId,
        });
      } else if (Math.abs(cur) > 0.02) {
        push({
          severity: 'warn',
          code: 'arduino-pin-near-limit',
          title: `Arduino ${pin} above the 20 mA recommended current`,
          detail: `Pin ${pin} is at ${(Math.abs(cur) * 1000).toFixed(1)} mA. It will work, but outside the guaranteed VOH/VOL spec.`,
          partId: arduinoId,
        });
      }
    }
    if (total > 0.2) {
      push({
        severity: 'fault',
        code: 'arduino-total-overcurrent',
        title: 'Arduino total pin current over 200 mA',
        detail: `All I/O pins together are carrying ${(total * 1000).toFixed(0)} mA. The ATmega328P package limit is 200 mA.`,
        partId: arduinoId,
      });
    }
    const rail = readings['arduino:5V'];
    if (rail && Math.abs(rail.current) > 0.5) {
      push({
        severity: 'warn',
        code: 'arduino-5v-fuse',
        title: 'Uno 5 V polyfuse is about to trip',
        detail: `The 5 V rail is delivering ${(Math.abs(rail.current) * 1000).toFixed(0)} mA. The resettable fuse holds 500 mA; above that it heats and opens.`,
        partId: arduinoId,
      });
    }
    for (const [pin, state] of Object.entries(pinStates)) {
      if (state === 'input') {
        const net = netlist.pins[pin]?.net;
        if (net) {
          const self = `pin:${arduinoId}:${pin}`;
          const others = pinTerminals(netlist, net).filter((t) => t !== self);
          // A pin with no external connection is simply unused, which is
          // normal. Warn only when it is wired to something that still leaves
          // it floating (an open breadboard hole) with no component to hold it.
          const wiredToHole = others.some((t) => t.startsWith('hole:'));
          const wiredToPart = others.some((t) => t.startsWith('pin:'));
          if (wiredToHole && !wiredToPart) {
            push({
              severity: 'info',
              code: 'floating-input',
              title: `Arduino ${pin} is floating`,
              detail: `Pin ${pin} is configured as an input but only connects to an open hole. A floating CMOS input reads noise. Use a pull-up/pull-down or INPUT_PULLUP.`,
              partId: arduinoId,
              netId: net,
            });
          }
        }
      }
    }
  }

  // ---------------------------------------------------------------- damage
  if (damage) {
    for (const [id, d] of Object.entries(damage)) {
      const part = byId.get(id);
      if (!part) continue;
      push({
        severity: 'fault',
        code: 'part-damaged',
        title: `${PARTS[part.kind].short} failed (${d})`,
        detail:
          d === 'open'
            ? 'The part is open-circuit. Replace it on the bench and re-run.'
            : d === 'short'
              ? 'The part is short-circuited. Replace it.'
              : d === 'trip'
                ? 'The supply tripped into protection. Remove the fault and reset it.'
                : 'The part is burnt. Replace it.',
        partId: id,
      });
    }
  }

  return warnings.sort((a, b) => {
    const rank = { fault: 0, warn: 1, info: 2 };
    return rank[a.severity] - rank[b.severity];
  });
}
