import type { PartPanelProps, PartViewProps } from '../types';
import { localPin } from '../types';
import type { PartInstance } from '../../engine/types';
import { Axial } from '../shared';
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

export function DiodeView({ selected, hovered, pinWorlds, origin }: PartViewProps) {
  const a = localPin(pinWorlds, origin, 'anode');
  const b = localPin(pinWorlds, origin, 'cathode');
  if (!a || !b) return null;
  return (
    <Axial
      a={a}
      b={b}
      color="#1c1c1c"
      stripe="#d9d9d9"
      label="1N4148"
      selected={selected}
      hovered={hovered}
    />
  );
}

export function DiodePanel({ part, reading, snapshot }: PartPanelProps) {
  const setParam = useApp((s) => s.setParam);
  return (
    <PanelShell part={part} badge={`Vf ${numParam(part, 'vf', 0.72).toFixed(2)} V @ 10 mA`}>
      <Section title="Tuning">
        <ParamSlider
          label="Forward voltage @ 10 mA"
          value={numParam(part, 'vf', 0.72)}
          min={0.6}
          max={0.9}
          step={0.01}
          unit="V"
          format={(v) => `${v.toFixed(2)} V`}
          onChange={(v) => setParam(part.id, 'vf', v)}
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
        The 1N4148 is a real junction, not a 0.7 V source: forward current grows exponentially with voltage, so
        Vf rises logarithmically with current and falls with temperature. The slider sets the as-built Vf at
        10 mA; the simulator uses the diode equation around that point. Continuous current is 200 mA (500 mW) —
        exceeding it destroys the junction, and reverse recovery is about 4 ns.
      </DataNote>
    </PanelShell>
  );
}

export default { View: DiodeView, Panel: DiodePanel };
