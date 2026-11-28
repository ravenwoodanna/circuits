import { RoundedBox } from '@react-three/drei';
import type { PartPanelProps, PartViewProps } from '../types';
import { Display, Lamp, PartLabel, useCanvasTexture } from '../kit';
import { PARTS } from '../../data/catalog';
import { useApp } from '../../state/store';
import {
  DataNote,
  PanelShell,
  PartWarnings,
  Readout,
  Section,
  Specs,
} from '../../ui/panelKit';

const spec = PARTS.arduino;

export function ArduinoView({ selected, hovered, snapshot }: PartViewProps) {
  const pins = snapshot?.pins ?? {};
  const d13 = pins.D13?.state === 'high';
  const tx = pins.D1?.state === 'high';
  const rx = pins.D0?.state === 'high';

  const texture = useCanvasTexture(
    1024,
    400,
    (ctx, w, h) => {
      ctx.fillStyle = '#0f7a5a';
      ctx.fillRect(0, 0, w, h);
      // copper texture
      ctx.strokeStyle = 'rgba(7, 80, 58, 0.7)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 34; i++) {
        ctx.beginPath();
        ctx.moveTo(0, 10 + i * 12);
        ctx.lineTo(w, 10 + i * 12 + (i % 3) * 6);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(240, 248, 255, 0.92)';
      ctx.font = '700 34px ui-monospace, Consolas, monospace';
      ctx.fillText('ARDUINO', 300, 90);
      ctx.font = '700 20px ui-monospace, Consolas, monospace';
      ctx.fillText('UNO', 300, 116);
      ctx.font = '600 13px ui-monospace, Consolas, monospace';
      ctx.fillText('DIGITAL (PWM~)', 250, 34);
      ctx.fillText('ANALOG IN', 250, 382);
      ctx.fillText('POWER', 44, 382);
      // pin labels
      for (const pin of spec.pins) {
        const x = ((pin.bx ?? 0) + 15) * (w / 30);
        const z = ((pin.bz ?? 0) + 6) * (h / 12);
        ctx.save();
        ctx.translate(x, z);
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(245, 250, 255, 0.95)';
        ctx.font = '600 11px ui-monospace, Consolas, monospace';
        ctx.fillText(pin.label, 0, pin.bz && pin.bz > 0 ? -7 : 12);
        ctx.restore();
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 2;
      ctx.strokeRect(20, 20, w - 40, h - 40);
    },
    [],
  );

  return (
    <group>
      <RoundedBox args={[30, 0.42, 12]} radius={0.12} smoothness={3} position={[0, 0.21, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#0f7a5a" roughness={0.55} metalness={0.08} />
      </RoundedBox>
      <Display
        width={29.4}
        height={11.4}
        texture={texture}
        position={[0, 0.43, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        emissive={0.06}
      />

      {/* headers */}
      {[-5.35, 5.35].map((z) => (
        <group key={z}>
          <mesh position={[0, 0.78, z]} castShadow>
            <boxGeometry args={[27.4, 0.72, 1.15]} />
            <meshStandardMaterial color="#14171c" roughness={0.6} />
          </mesh>
          {spec.pins.map((pin) => (
            <mesh key={pin.id} position={[pin.bx ?? 0, 1.18, pin.bz ?? z]}>
              <boxGeometry args={[0.19, 0.55, 0.19]} />
              <meshStandardMaterial color="#d8b34a" metalness={0.85} roughness={0.25} />
            </mesh>
          ))}
        </group>
      ))}

      {/* USB + power jack */}
      <mesh position={[-13.2, 0.86, -2.5]} castShadow>
        <boxGeometry args={[4.2, 1.25, 2.5]} />
        <meshStandardMaterial color="#b9c0c7" metalness={0.8} roughness={0.3} />
      </mesh>
      <mesh position={[-13.2, 0.9, 3.2]} castShadow>
        <boxGeometry args={[3.2, 1.35, 3]} />
        <meshStandardMaterial color="#14171c" roughness={0.65} />
      </mesh>
      <mesh position={[-10.4, 1.0, -4.3]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.42, 0.42, 0.2, 14]} />
        <meshStandardMaterial color="#c94a3f" roughness={0.5} />
      </mesh>
      {/* MCU + crystal */}
      <mesh position={[1.6, 0.66, 0]} castShadow>
        <boxGeometry args={[5.4, 0.34, 1.5]} />
        <meshStandardMaterial color="#111317" roughness={0.7} />
      </mesh>
      <mesh position={[7.2, 0.62, -1.8]} castShadow>
        <boxGeometry args={[2.2, 0.3, 0.9]} />
        <meshStandardMaterial color="#c9ced6" metalness={0.8} roughness={0.3} />
      </mesh>

      <Lamp on={d13} color="#f5c542" position={[-7.6, 1.02, 3.6]} radius={0.15} />
      <Lamp on={tx} color="#f5c542" position={[-10.2, 1.02, 3.2]} radius={0.13} />
      <Lamp on={rx} color="#f5c542" position={[-11.4, 1.02, 3.2]} radius={0.13} />
      <Lamp on={!!snapshot} color="#57e389" position={[10.6, 1.02, -3.4]} radius={0.13} />

      {(selected || hovered) && (
        <PartLabel
          text={snapshot?.avr.loaded ? `Uno · ${snapshot.avr.flashBytes} B · PC ${snapshot.avr.pc}` : 'Arduino Uno R3'}
          position={[0, 3.0, -6.6]}
          color="#cfe4ff"
          size={0.48}
        />
      )}
    </group>
  );
}

export function ArduinoPanel({ part, snapshot }: PartPanelProps) {
  const setDock = useApp((s) => s.setDock);
  const pins = snapshot?.pins ?? {};
  return (
    <PanelShell part={part} badge={snapshot?.avr.loaded ? 'firmware running' : 'no firmware'}>
      <Section
        title="Firmware"
        right={
          <button className="mini-toggle" onClick={() => setDock('code')}>
            Open code
          </button>
        }
      >
        <div className="readout-grid">
          <Readout label="Flash" value={`${snapshot?.avr.flashBytes ?? 0} B`} tone="muted" />
          <Readout label="Program counter" value={`0x${(snapshot?.avr.pc ?? 0).toString(16)}`} tone="muted" />
          <Readout label="Cycles" value={`${((snapshot?.avr.cycles ?? 0) / 1e6).toFixed(1)} M`} tone="muted" />
          <Readout label="Serial" value={snapshot?.avr.serialOpen ? 'open' : 'idle'} tone="muted" />
        </div>
      </Section>
      <Section title="Pin states">
        <div className="pin-grid">
          {Object.entries(pins).map(([pin, state]) => (
            <div key={pin} className={`pin-chip ${state.state}`}>
              <span>{pin}</span>
              <strong>{state.state}</strong>
              <em>{state.volts.toFixed(2)} V</em>
            </div>
          ))}
        </div>
      </Section>
      <Section title="Datasheet limits">
        <Specs part={part} />
      </Section>
      <PartWarnings part={part} snapshot={snapshot} />
      <DataNote>
        The ATmega328P is emulated cycle-accurately at 16 MHz. Each I/O pin is a 5 V source through 25 Ω, not an
        ideal logic level; inputs are high-Z and INPUT_PULLUP is 35 kΩ. That is why a missing base resistor shows
        up as a real overcurrent.
      </DataNote>
    </PanelShell>
  );
}

export default { View: ArduinoView, Panel: ArduinoPanel };
