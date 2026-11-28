import type { PartPanelProps, PartViewProps } from '../types';
import { localPin } from '../types';
import type { PartInstance } from '../../engine/types';
import { asBuilt } from '../../engine/models';
import { PartLabel } from '../kit';
import { To92 } from '../shared';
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

export function NpnView({ selected, hovered, pinWorlds, origin }: PartViewProps) {
  const emitter = localPin(pinWorlds, origin, 'emitter');
  const base = localPin(pinWorlds, origin, 'base');
  const collector = localPin(pinWorlds, origin, 'collector');
  if (!emitter || !base || !collector) return null;
  return (
    <To92 pins={[emitter, base, collector]} label="2N3904" selected={selected} hovered={hovered}>
      <PartLabel text="2N3904" position={[0, 2.1, -0.1]} color="#c9cdd3" size={0.34} />
    </To92>
  );
}

export function NpnPanel({ part, reading, snapshot }: PartPanelProps) {
  const setParam = useApp((s) => s.setParam);
  const hfe = Math.round(asBuilt(part).value);
  return (
    <PanelShell part={part} badge={`hFE ${hfe} as-built`}>
      <Section title="Tuning">
        <ParamSlider
          label="DC current gain (nominal)"
          value={numParam(part, 'hfe', 200)}
          min={100}
          max={300}
          step={1}
          unit=""
          format={(v) => `hFE ${Math.round(v)}`}
          onChange={(v) => setParam(part.id, 'hfe', v)}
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
        The base–emitter junction is a diode: it conducts at about 0.65–0.85 V, so drive the base through a
        resistor or you will cook both the pin and the transistor. This part is from the 100–300 hFE bin and
        measures {hfe} here. Absolute maxima are 200 mA collector current and 625 mW dissipation at 25 °C,
        derated 5 mW/°C.
      </DataNote>
    </PanelShell>
  );
}

export default { View: NpnView, Panel: NpnPanel };
