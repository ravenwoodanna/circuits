import type { PartPanelProps, PartViewProps } from '../types';
import { localPin } from '../types';
import type { PartInstance } from '../../engine/types';
import { asBuilt } from '../../engine/models';
import { fmtOhm, resistorBands } from '../kit';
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

export function ResistorView({ part, selected, hovered, pinWorlds, origin }: PartViewProps) {
  const a = localPin(pinWorlds, origin, 'a');
  const b = localPin(pinWorlds, origin, 'b');
  if (!a || !b) return null;
  const value = asBuilt(part).value;
  return (
    <Axial
      a={a}
      b={b}
      color="#c9b48a"
      bands={resistorBands(value)}
      label={`${Math.round(value)} Ω`}
      selected={selected}
      hovered={hovered}
    />
  );
}

export function ResistorPanel({ part, reading, snapshot }: PartPanelProps) {
  const setParam = useApp((s) => s.setParam);
  const value = asBuilt(part).value;
  return (
    <PanelShell part={part} badge={`${Math.round(value)} Ω as-built`}>
      <Section title="Tuning">
        <ParamSlider
          label="Nominal resistance"
          value={numParam(part, 'resistance', 220)}
          min={1}
          max={1_000_000}
          step={1}
          unit="Ω"
          format={fmtOhm}
          onChange={(v) => setParam(part.id, 'resistance', v)}
        />
        <ParamSlider
          label="Tolerance band"
          value={numParam(part, 'tolerance', 5)}
          min={1}
          max={10}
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
        A 220 Ω resistor is never exactly 220 Ω: the as-built value is drawn inside the ±5 % band, and the
        colour bands shown on the body follow that actual value. Power above 0.25 W at 70 °C causes permanent
        drift and eventually an open circuit — derate linearly to 0 W at 155 °C.
      </DataNote>
    </PanelShell>
  );
}

export default { View: ResistorView, Panel: ResistorPanel };
