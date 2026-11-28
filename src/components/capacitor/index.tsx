import type { PartPanelProps, PartViewProps } from '../types';
import { localPin } from '../types';
import type { PartInstance } from '../../engine/types';
import { Lead, PartLabel } from '../kit';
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

const numParam = (part: PartInstance, key: string, fallback: number) => {
  const v = part.params[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
};

export function CapacitorView({ selected, hovered, pinWorlds, origin }: PartViewProps) {
  const a = localPin(pinWorlds, origin, 'a');
  const b = localPin(pinWorlds, origin, 'b');
  if (!a || !b) return null;
  const cx = (a[0] + b[0]) / 2;
  const cz = (a[1] + b[1]) / 2;
  const y = 0.9;
  return (
    <group>
      <mesh position={[cx, y, cz]} castShadow>
        <cylinderGeometry args={[0.8, 0.8, 0.35, 24]} />
        <meshStandardMaterial color="#c9a24a" roughness={0.45} metalness={0.05} />
      </mesh>
      <Lead a={[a[0], y, a[1]]} b={[a[0], 0, a[1]]} radius={0.05} />
      <Lead a={[b[0], y, b[1]]} b={[b[0], 0, b[1]]} radius={0.05} />
      {(selected || hovered) && (
        <PartLabel text="104" position={[cx, y + 0.65, cz]} color="#cfe4ff" size={0.4} />
      )}
    </group>
  );
}

export function CapacitorPanel({ part, reading, snapshot }: PartPanelProps) {
  const setParam = useApp((s) => s.setParam);
  return (
    <PanelShell part={part} badge={`${numParam(part, 'capacitance', 100)} nF nominal`}>
      <Section title="Tuning">
        <ParamSlider
          label="Capacitance"
          value={numParam(part, 'capacitance', 100)}
          min={0.1}
          max={10_000}
          step={0.1}
          unit="nF"
          format={(v) => `${v} nF`}
          onChange={(v) => setParam(part.id, 'capacitance', v)}
        />
        <ParamSlider
          label="Voltage rating"
          value={numParam(part, 'voltage', 50)}
          min={6.3}
          max={100}
          step={1}
          unit="V"
          format={(v) => `${v} V`}
          onChange={(v) => setParam(part.id, 'voltage', v)}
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
        100 nF is only the nominal value at 0 V. X7R ceramic loses capacitance with applied DC bias and across
        temperature, and the ±10 % tolerance is measured under light-load conditions — in circuit the effective
        value can be much lower. The voltage rating is a maximum, not a target; exceeding it punches through the
        dielectric and shorts the part.
      </DataNote>
    </PanelShell>
  );
}

export default { View: CapacitorView, Panel: CapacitorPanel };
