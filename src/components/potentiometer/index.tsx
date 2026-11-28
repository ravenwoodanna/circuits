import type { PartPanelProps, PartViewProps } from '../types';
import { localPin } from '../types';
import type { PartInstance } from '../../engine/types';
import { asBuilt } from '../../engine/models';
import { Knob, Lead, PartLabel, fmtOhm } from '../kit';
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

export function PotentiometerView({ part, selected, hovered, pinWorlds, origin }: PartViewProps) {
  const setParam = useApp((s) => s.setParam);
  const a = localPin(pinWorlds, origin, 'a');
  const wiper = localPin(pinWorlds, origin, 'wiper');
  const b = localPin(pinWorlds, origin, 'b');
  if (!a || !wiper || !b) return null;

  const cx = (a[0] + b[0]) / 2;
  const cz = (a[1] + b[1]) / 2;
  const position = Number(part.params.position ?? 50);

  return (
    <group>
      {[a, wiper, b].map(([x, z], i) => (
        <Lead key={i} a={[x, 0, z]} b={[x, 0.75, z]} radius={0.05} />
      ))}

      <mesh position={[cx, 1.05, cz]} castShadow>
        <boxGeometry args={[3.4, 1.4, 2.2]} />
        <meshStandardMaterial color="#2853ad" roughness={0.42} metalness={0.08} />
      </mesh>
      <mesh position={[cx, 1.76, cz]}>
        <cylinderGeometry args={[0.79, 0.83, 0.14, 24]} />
        <meshStandardMaterial color="#1b3d85" roughness={0.5} metalness={0.15} />
      </mesh>

      <group position={[cx, 1.8, cz]}>
        <Knob
          value={position}
          min={0}
          max={100}
          step={1}
          radius={0.72}
          label="10k"
          onChange={(v) => setParam(part.id, 'position', Math.round(v))}
        />
      </group>

      {(selected || hovered) && (
        <PartLabel
          text={`${fmtOhm(asBuilt(part).value)} end-to-end · wiper ${Math.round(position)} %`}
          position={[cx, 3.25, cz]}
          color="#dbe7f3"
          size={0.44}
        />
      )}
    </group>
  );
}

export function PotentiometerPanel({ part, reading, snapshot }: PartPanelProps) {
  const setParam = useApp((s) => s.setParam);
  const built = asBuilt(part).value;
  const position = numParam(part, 'position', 50);
  return (
    <PanelShell part={part} badge={`${fmtOhm(built)} as-built`}>
      <Section title="Tuning">
        <ParamSlider
          label="Nominal end-to-end resistance"
          value={numParam(part, 'resistance', 10000)}
          min={100}
          max={1_000_000}
          step={100}
          unit="Ω"
          format={fmtOhm}
          onChange={(v) => setParam(part.id, 'resistance', v)}
        />
        <ParamSlider
          label="Wiper position"
          value={position}
          min={0}
          max={100}
          step={1}
          unit="%"
          format={(v) => `${Math.round(v)} % (from pin 1)`}
          onChange={(v) => setParam(part.id, 'position', Math.round(v))}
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
        The end-to-end resistance is only ±20 % — this one is {fmtOhm(built)} — and the wiper is a real contact,
        not an ideal tap. Keep wiper current at or below 10 mA and total dissipation at or below 50 mW; the
        partition between pin 1 and pin 3 follows the knob position linearly.
      </DataNote>
    </PanelShell>
  );
}

export default { View: PotentiometerView, Panel: PotentiometerPanel };
