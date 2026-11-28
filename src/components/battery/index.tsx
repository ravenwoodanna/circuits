import type { PartPanelProps, PartViewProps } from '../types';
import { localPin } from '../types';
import type { PartInstance } from '../../engine/types';
import { asBuilt } from '../../engine/models';
import { RoundedBox } from '@react-three/drei';
import { PartLabel, fmtV } from '../kit';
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

export function BatteryView({ part, selected, hovered, pinWorlds, origin }: PartViewProps) {
  const pos = localPin(pinWorlds, origin, 'pos');
  const neg = localPin(pinWorlds, origin, 'neg');
  if (!pos || !neg) return null;

  const cx = (pos[0] + neg[0]) / 2;
  const cz = (pos[1] + neg[1]) / 2;
  const voltage = numParam(part, 'voltage', 9);

  return (
    <group>
      {/* 9 V block standing on the bench */}
      <RoundedBox args={[6.4, 8, 6.4]} radius={0.35} smoothness={4} position={[cx, 4, cz]} castShadow receiveShadow>
        <meshStandardMaterial color="#1f2a44" roughness={0.64} metalness={0.05} />
      </RoundedBox>

      {/* wrapped copper/gold top band */}
      <RoundedBox args={[5.5, 0.55, 5.5]} radius={0.2} smoothness={3} position={[cx, 7.85, cz]}>
        <meshStandardMaterial color="#c8a24a" roughness={0.32} metalness={0.72} />
      </RoundedBox>
      <mesh position={[cx, 7.55, cz]}>
        <boxGeometry args={[5.5, 0.32, 5.5]} />
        <meshStandardMaterial color="#141b2d" roughness={0.7} />
      </mesh>

      {/* snap terminals at the bench-local pin positions */}
      {[pos, neg].map(([x, z], i) => {
        const metal = i === 0 ? '#d8b34a' : '#b9bec6';
        return (
          <group key={i} position={[x, 8.1, z]}>
            <mesh position={[0, 0.12, 0]}>
              <cylinderGeometry args={[0.44, 0.52, 0.24, 18]} />
              <meshStandardMaterial color="#24272d" metalness={0.5} roughness={0.45} />
            </mesh>
            <mesh position={[0, 0.3, 0]}>
              <cylinderGeometry args={[0.32, 0.36, 0.14, 18]} />
              <meshStandardMaterial color={metal} metalness={0.85} roughness={0.24} />
            </mesh>
          </group>
        );
      })}

      <PartLabel text="9V" position={[cx, 4.6, cz - 3.3]} color="#f2f2ea" size={0.9} />
      <PartLabel text="+" position={[pos[0], 8.75, pos[1]]} color="#e2453c" size={0.5} />
      <PartLabel text="−" position={[neg[0], 8.75, neg[1]]} color="#8fd3ff" size={0.5} />
      {(selected || hovered) && (
        <PartLabel
          text={`${voltage.toFixed(1)} V open circuit`}
          position={[cx, 9.4, cz]}
          color="#dbe7f3"
          size={0.44}
        />
      )}
    </group>
  );
}

export function BatteryPanel({ part, reading, snapshot }: PartPanelProps) {
  const setParam = useApp((s) => s.setParam);
  const openCircuit = asBuilt(part).value;
  return (
    <PanelShell part={part} badge={`${fmtV(openCircuit)} open circuit`}>
      <Section title="Cell parameters">
        <ParamSlider
          label="Open-circuit voltage"
          value={numParam(part, 'voltage', 9)}
          min={7}
          max={9.6}
          step={0.1}
          unit="V"
          format={fmtV}
          onChange={(v) => setParam(part.id, 'voltage', v)}
        />
        <ParamSlider
          label="Internal resistance"
          value={numParam(part, 'internalR', 1.7)}
          min={0.5}
          max={5}
          step={0.1}
          unit="Ω"
          format={(v) => `${v.toFixed(1)} Ω`}
          onChange={(v) => setParam(part.id, 'internalR', v)}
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
        A 9 V alkaline is not an ideal source. Its internal resistance (about 1.7 Ω when fresh, rising as the
        cell drains) sits in series with the EMF, so the terminal voltage sags by I × R under load — a 300 mA
        draw drops roughly half a volt here. Capacity is about 550 mAh at low drain and continuous current
        should stay near or below 500 mA.
      </DataNote>
    </PanelShell>
  );
}

export default { View: BatteryView, Panel: BatteryPanel };
