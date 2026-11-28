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

const BANDS = ['#7a3b1d', '#111111', '#d63b2f']; // brown / black / red = 1 mH

const numParam = (part: PartInstance, key: string, fallback: number) => {
  const v = part.params[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
};

export function InductorView({ selected, hovered, pinWorlds, origin }: PartViewProps) {
  const a = localPin(pinWorlds, origin, 'a');
  const b = localPin(pinWorlds, origin, 'b');
  if (!a || !b) return null;
  return (
    <Axial
      a={a}
      b={b}
      color="#6b4a2b"
      bands={BANDS}
      label="1 mH"
      selected={selected}
      hovered={hovered}
    />
  );
}

export function InductorPanel({ part, reading, snapshot }: PartPanelProps) {
  const setParam = useApp((s) => s.setParam);
  return (
    <PanelShell part={part} badge={`${numParam(part, 'inductance', 1)} mH nominal`}>
      <Section title="Tuning">
        <ParamSlider
          label="Inductance"
          value={numParam(part, 'inductance', 1)}
          min={0.01}
          max={100}
          step={0.01}
          unit="mH"
          format={(v) => `${v} mH`}
          onChange={(v) => setParam(part.id, 'inductance', v)}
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
        The 1 mH choke is made of fine wire: its 4.2 Ω DC resistance is always in series with the inductance, so
        it dissipates power even at DC. Rated current is only 90 mA — near that point the ferrite core saturates,
        the inductance collapses and the winding overheats; overcurrent can short the winding.
      </DataNote>
    </PanelShell>
  );
}

export default { View: InductorView, Panel: InductorPanel };
