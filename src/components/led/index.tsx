import type { PartPanelProps, PartViewProps } from '../types';
import { localPin } from '../types';
import type { PartInstance } from '../../engine/types';
import { asBuilt } from '../../engine/models';
import { Lead, PartLabel, fmtV } from '../kit';
import { useApp } from '../../state/store';
import {
  DataNote,
  ParamSlider,
  PanelShell,
  PartWarnings,
  ReadingGrid,
  Section,
  Specs,
} from '../../ui/panelKit';

const LED_COLORS: Record<string, string> = {
  red: '#e33b3b',
  green: '#3fbf5f',
  blue: '#3b6fe3',
  white: '#f2f2ea',
};
const COLOR_KEYS = ['red', 'green', 'blue', 'white'] as const;

const numParam = (part: PartInstance, key: string, fallback: number) => {
  const v = part.params[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
};

function colorKey(part: PartInstance): string {
  const v = part.params.color;
  return typeof v === 'string' && v in LED_COLORS ? v : 'red';
}

export function LedView({ part, selected, hovered, reading, snapshot, pinWorlds, origin }: PartViewProps) {
  const anode = localPin(pinWorlds, origin, 'anode');
  const cathode = localPin(pinWorlds, origin, 'cathode');
  if (!anode || !cathode) return null;

  const key = colorKey(part);
  const color = LED_COLORS[key];
  const cx = (anode[0] + cathode[0]) / 2;
  const cz = (anode[1] + cathode[1]) / 2;
  const current = snapshot?.running ? Math.max(0, reading?.current ?? 0) : 0;
  const lit = Math.min(1, current * 60);

  return (
    <group>
      <Lead a={[anode[0], 0, anode[1]]} b={[anode[0], 1.15, anode[1]]} radius={0.05} />
      <Lead a={[cathode[0], 0, cathode[1]]} b={[cathode[0], 1.15, cathode[1]]} radius={0.05} />

      {/* diffused 5 mm epoxy dome: short barrel + hemispherical top */}
      <mesh position={[cx, 1.4, cz]} castShadow>
        <cylinderGeometry args={[1.02, 0.92, 0.65, 24]} />
        <meshStandardMaterial
          color={color}
          roughness={0.32}
          metalness={0.02}
          transparent
          opacity={0.93}
          emissive={color}
          emissiveIntensity={lit * 0.5}
        />
      </mesh>
      <mesh position={[cx, 1.95, cz]} castShadow>
        <sphereGeometry args={[1.02, 24, 18]} />
        <meshStandardMaterial
          color={color}
          roughness={0.28}
          metalness={0.02}
          transparent
          opacity={0.9}
          emissive={color}
          emissiveIntensity={lit * 0.85}
        />
      </mesh>
      {/* translucent outer glow */}
      <mesh position={[cx, 1.9, cz]}>
        <sphereGeometry args={[1.38, 18, 14]} />
        <meshBasicMaterial
          color={color}
          transparent
          opacity={0.035 + lit * 0.2}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <pointLight
        position={[cx, 2.1, cz]}
        color={color}
        intensity={Math.min(4, current * 80)}
        distance={11}
        decay={2}
      />

      {(selected || hovered) && (
        <PartLabel
          text={`${key} LED · Vf ${fmtV(asBuilt(part).value)}`}
          position={[cx, 3.35, cz]}
          color="#dbe7f3"
          size={0.44}
        />
      )}
    </group>
  );
}

export function LedPanel({ part, reading, snapshot }: PartPanelProps) {
  const setParam = useApp((s) => s.setParam);
  const key = colorKey(part);
  const vf = asBuilt(part).value;
  return (
    <PanelShell part={part} badge={`${key} · Vf ${fmtV(vf)} binned`}>
      <Section title="Emitting colour">
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {COLOR_KEYS.map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={c === key}
              onClick={() => setParam(part.id, 'color', c)}
              style={{
                background: LED_COLORS[c],
                color: c === 'white' ? '#20242a' : '#ffffff',
                border: c === key ? '2px solid #eaf2ff' : '1px solid rgba(255, 255, 255, 0.28)',
                borderRadius: 7,
                padding: '5px 12px',
                font: '600 11px ui-sans-serif, system-ui, sans-serif',
                textTransform: 'capitalize',
                cursor: 'pointer',
                opacity: c === key ? 1 : 0.72,
              }}
            >
              {c}
            </button>
          ))}
        </div>
      </Section>
      <Section title="Tuning">
        <ParamSlider
          label="Forward voltage (nominal)"
          value={numParam(part, 'vf', 1.9)}
          min={1.7}
          max={2.3}
          step={0.01}
          unit="V"
          format={fmtV}
          onChange={(v) => setParam(part.id, 'vf', v)}
        />
        <ParamSlider
          label="Bin spread"
          value={numParam(part, 'tolerance', 8)}
          min={1}
          max={15}
          step={1}
          unit="%"
          format={(v) => `±${v} %`}
          onChange={(v) => setParam(part.id, 'tolerance', v)}
        />
      </Section>
      <Section title="Live readings">
        <ReadingGrid reading={reading} />
      </Section>
      <PartWarnings part={part} snapshot={snapshot} />
      <Section title="Datasheet limits">
        <Specs part={part} />
      </Section>
      <DataNote>
        Forward voltage is binned, not exact — this one measures {fmtV(vf)} at 20 mA. There is no internal series
        resistor: put one in the circuit or the LED will try to draw the whole supply. Above 30 mA the junction
        degrades quickly; above 60 mA it fails open. Reverse voltage is limited to 5 V.
      </DataNote>
    </PanelShell>
  );
}

export default { View: LedView, Panel: LedPanel };
