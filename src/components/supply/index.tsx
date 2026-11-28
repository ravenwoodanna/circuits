import { RoundedBox } from '@react-three/drei';
import type { PartPanelProps, PartViewProps } from '../types';
import { localPin } from '../types';
import { Display, Knob, Lamp, PartLabel, Post, useCanvasTexture } from '../kit';
import { useApp } from '../../state/store';
import {
  DataNote,
  ParamSlider,
  PanelShell,
  PartWarnings,
  Readout,
  Section,
  Specs,
} from '../../ui/panelKit';

export function SupplyView({ part, selected, hovered, pinWorlds, origin, snapshot }: PartViewProps) {
  const setParam = useApp((s) => s.setParam);
  const voltage = Number(part.params.voltage ?? 5);
  const limit = Number(part.params.currentLimit ?? 0.5);
  const enabled = Number(part.params.enabled ?? 1) > 0.5;
  const live = snapshot?.supply[part.id];
  const outV = live?.volts ?? 0;
  const outA = live?.amps ?? 0;
  const cc = !!live?.cc;

  const texture = useCanvasTexture(
    512,
    160,
    (ctx, w, h) => {
      ctx.fillStyle = '#051018';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#1f3a4a';
      ctx.lineWidth = 4;
      ctx.strokeRect(4, 4, w - 8, h - 8);

      ctx.textAlign = 'left';
      ctx.fillStyle = enabled ? '#9fe4ff' : '#334a55';
      ctx.font = '700 58px ui-monospace, Consolas, monospace';
      ctx.fillText(`${(enabled ? outV : voltage).toFixed(2)}`, 26, 72);
      ctx.font = '700 28px ui-monospace, Consolas, monospace';
      ctx.fillText('V', 236, 72);

      ctx.fillStyle = enabled ? '#7fd4a8' : '#334a55';
      ctx.font = '700 34px ui-monospace, Consolas, monospace';
      ctx.fillText(`${(enabled ? outA : 0).toFixed(3)}`, 300, 72);
      ctx.font = '700 20px ui-monospace, Consolas, monospace';
      ctx.fillText('A', 420, 72);

      ctx.fillStyle = '#6f8ea3';
      ctx.font = '600 18px ui-monospace, Consolas, monospace';
      ctx.fillText(`SET ${voltage.toFixed(2)} V   LIM ${limit.toFixed(2)} A`, 26, 116);

      ctx.textAlign = 'right';
      ctx.fillStyle = !enabled ? '#6f8ea3' : cc ? '#ff7b6b' : '#57e389';
      ctx.font = '700 22px ui-monospace, Consolas, monospace';
      ctx.fillText(!enabled ? 'OFF' : cc ? 'CC' : 'CV', w - 26, 42);

      ctx.fillStyle = '#3f5868';
      ctx.font = '600 14px ui-monospace, Consolas, monospace';
      ctx.fillText('KORAD KA3005P', w - 26, 136);
    },
    [voltage, limit, enabled, outV, outA, cc],
  );

  const pos = localPin(pinWorlds, origin, 'pos') ?? [0, -4.2];
  const neg = localPin(pinWorlds, origin, 'neg') ?? [0, 4.2];

  return (
    <group>
      <RoundedBox args={[15, 7, 18]} radius={0.38} smoothness={4} position={[0, 3.5, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#3a4048" roughness={0.42} metalness={0.4} />
      </RoundedBox>
      {/* front fascia */}
      <mesh position={[0, 3.5, 9.02]}>
        <planeGeometry args={[14.2, 6.2]} />
        <meshStandardMaterial color="#262c33" roughness={0.6} metalness={0.15} />
      </mesh>
      <mesh position={[0, 6.72, 9.03]}>
        <planeGeometry args={[14.2, 0.12]} />
        <meshStandardMaterial color="#8fd3ff" emissive="#8fd3ff" emissiveIntensity={0.35} />
      </mesh>
      {/* top panel */}
      <mesh position={[0, 7.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[14.3, 17.3]} />
        <meshStandardMaterial color="#2d333b" roughness={0.55} metalness={0.2} />
      </mesh>
      <Display
        width={11}
        height={3.44}
        texture={texture}
        position={[0, 7.035, -4.5]}
        rotation={[-Math.PI / 2, 0, 0]}
        emissive={enabled ? 0.45 : 0.05}
      />

      <group position={[-3.9, 7.02, 3.1]}>
        <Knob
          value={voltage}
          min={0}
          max={30}
          step={0.1}
          onChange={(v) => setParam(part.id, 'voltage', Number(v.toFixed(1)))}
          label="Voltage"
          accent="#8fd3ff"
          radius={1.05}
          height={0.62}
        />
      </group>
      <group position={[3.9, 7.02, 3.1]}>
        <Knob
          value={limit}
          min={0.01}
          max={5}
          step={0.01}
          onChange={(v) => setParam(part.id, 'currentLimit', Number(v.toFixed(2)))}
          label="Current"
          accent="#57e389"
          radius={1.05}
          height={0.62}
        />
      </group>

      <Lamp on={enabled && !cc} color="#57e389" position={[0, 7.16, 0.1]} radius={0.17} />
      <Lamp on={enabled && cc} color="#ff5b4a" position={[1.1, 7.16, 0.1]} radius={0.17} />

      <mesh
        position={[0, 7.1, 1.1]}
        onPointerDown={(e) => {
          e.stopPropagation();
          e.nativeEvent.stopImmediatePropagation();
          setParam(part.id, 'enabled', enabled ? 0 : 1);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = '';
        }}
      >
        <boxGeometry args={[2.2, 0.16, 0.9]} />
        <meshStandardMaterial
          color={enabled ? '#3d7f5c' : '#633230'}
          emissive={enabled ? '#57e389' : '#ff5b4a'}
          emissiveIntensity={0.25}
        />
      </mesh>

      <group position={[pos[0], 7.02, pos[1]]}>
        <Post color="#d94a4a" radius={0.34} height={0.42} />
      </group>
      <group position={[neg[0], 7.02, neg[1]]}>
        <Post color="#3a6fd8" radius={0.34} height={0.42} />
      </group>
      <PartLabel text="+" position={[pos[0] + 0.85, 7.55, pos[1]]} color="#ff9b91" size={0.4} />
      <PartLabel text="−" position={[neg[0] + 0.85, 7.55, neg[1]]} color="#9bbcff" size={0.4} />

      {(selected || hovered) && (
        <PartLabel
          text={`PSU ${voltage.toFixed(1)} V · ${limit.toFixed(2)} A`}
          position={[0, 8.6, -9]}
          color="#cfe4ff"
          size={0.5}
        />
      )}
    </group>
  );
}

export function SupplyPanel({ part, snapshot }: PartPanelProps) {
  const setParam = useApp((s) => s.setParam);
  const voltage = Number(part.params.voltage ?? 5);
  const limit = Number(part.params.currentLimit ?? 0.5);
  const enabled = Number(part.params.enabled ?? 1) > 0.5;
  const live = snapshot?.supply[part.id];

  return (
    <PanelShell part={part} badge={enabled ? `${(live?.volts ?? voltage).toFixed(2)} V out` : 'output off'}>
      <Section
        title="Output"
        right={
          <button
            className={`mini-toggle ${enabled ? 'on' : ''}`}
            onClick={() => setParam(part.id, 'enabled', enabled ? 0 : 1)}
          >
            {enabled ? 'ON' : 'OFF'}
          </button>
        }
      >
        <ParamSlider
          label="Voltage"
          value={voltage}
          min={0}
          max={30}
          step={0.1}
          unit="V"
          onChange={(v) => setParam(part.id, 'voltage', v)}
          format={(v) => `${v.toFixed(1)} V`}
        />
        <ParamSlider
          label="Current limit"
          value={limit}
          min={0.01}
          max={5}
          step={0.01}
          unit="A"
          onChange={(v) => setParam(part.id, 'currentLimit', v)}
          format={(v) => `${(v * 1000).toFixed(0)} mA`}
        />
      </Section>
      <Section title="Live output">
        <div className="readout-grid">
          <Readout label="Terminal V" value={`${(live?.volts ?? 0).toFixed(3)} V`} tone="muted" />
          <Readout
            label="Current"
            value={`${((live?.amps ?? 0) * 1000).toFixed(1)} mA`}
            tone={live?.cc ? 'fault' : 'good'}
          />
          <Readout label="Mode" value={!enabled ? 'OFF' : live?.cc ? 'CC' : 'CV'} tone={live?.cc ? 'warn' : 'muted'} />
          <Readout label="Set" value={`${voltage.toFixed(1)} V`} tone="muted" />
        </div>
      </Section>
      <Section title="Datasheet limits">
        <Specs part={part} />
      </Section>
      <PartWarnings part={part} snapshot={snapshot} />
      <DataNote>
        This is a real bench supply, not an ideal source: 50 mΩ output resistance, a current-limit crossover, and
        CV/CC indication. Turn the current limit below the load demand and the output voltage collapses into CC.
      </DataNote>
    </PanelShell>
  );
}

export default { View: SupplyView, Panel: SupplyPanel };
