import { useEffect, useMemo, useRef } from 'react';
import type { PartPanelProps, PartViewProps } from '../types';
import { localPin } from '../types';
import type { PartInstance } from '../../engine/types';
import { RoundedBox } from '@react-three/drei';
import { Display, Knob, Lamp, PartLabel, Post, fmtV, useCanvasTexture } from '../kit';
import { useApp } from '../../state/store';
import { drawScope, sampleAt, waveEnd, type ScopeParams } from './draw';
import {
  DataNote,
  ParamSlider,
  PanelShell,
  PartWarnings,
  Readout,
  Section,
  Specs,
} from '../../ui/panelKit';

const CH1 = '#63e6be';
const CH2 = '#ffd43b';

const numParam = (part: PartInstance, key: string, fallback: number) => {
  const v = part.params[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
};

const paramsOf = (part: PartInstance): ScopeParams => ({
  voltsPerDiv: Math.max(0.01, numParam(part, 'voltsPerDiv', 2)),
  timePerDiv: Math.max(0.01, numParam(part, 'timePerDiv', 100)),
  triggerLevel: numParam(part, 'triggerLevel', 2.5),
});

export function ScopeCanvas({ partId, height = 300 }: { partId?: string; height?: number }) {
  const parts = useApp((s) => s.circuit.parts);
  const waves = useApp((s) => s.waves);
  const ref = useRef<HTMLCanvasElement>(null);
  const part = parts.find((p) => p.kind === 'scope' && (!partId || p.id === partId));

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !part) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawScope(ctx, canvas.width, canvas.height, waves, paramsOf(part));
  }, [waves, part]);

  if (!part) return <div className="empty-note">Add an oscilloscope to the bench.</div>;
  return (
    <canvas
      ref={ref}
      className="scope-canvas"
      width={1000}
      height={500}
      style={{ height, width: '100%' }}
    />
  );
}

export function ScopeView({ part, selected, hovered, pinWorlds, origin }: PartViewProps) {
  const setParam = useApp((s) => s.setParam);
  const waves = useApp((s) => s.waves);
  const p = paramsOf(part);

  const texture = useCanvasTexture(
    1024,
    512,
    (ctx, w, h) => drawScope(ctx, w, h, waves, p),
    [waves, p.voltsPerDiv, p.timePerDiv, p.triggerLevel],
  );

  const ch1 = localPin(pinWorlds, origin, 'ch1') ?? [-8.4, -4.0];
  const ch2 = localPin(pinWorlds, origin, 'ch2') ?? [-8.4, -1.2];
  const gnd = localPin(pinWorlds, origin, 'gnd') ?? [-8.4, 4.2];

  return (
    <group>
      <RoundedBox args={[22, 8, 15]} radius={0.42} smoothness={4} position={[0, 4, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#2a2f36" roughness={0.44} metalness={0.28} />
      </RoundedBox>
      {/* top panel */}
      <mesh position={[0, 8.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[21.2, 14.2]} />
        <meshStandardMaterial color="#23282e" roughness={0.6} metalness={0.15} />
      </mesh>
      <Display
        width={14}
        height={7}
        texture={texture}
        position={[1.4, 8.04, -3.2]}
        rotation={[-Math.PI / 2, 0, 0]}
        emissive={0.5}
      />
      <mesh position={[1.4, 8.06, -3.2]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[14.5, 7.5]} />
        <meshStandardMaterial color="#0a1210" roughness={0.35} transparent opacity={0.35} />
      </mesh>

      {[
        { pos: [9.35, 8.03, 2.0] as [number, number, number], label: 'V/div', value: p.voltsPerDiv, min: 0.1, max: 10, step: 0.1, key: 'voltsPerDiv', color: CH1 },
        { pos: [9.35, 8.03, 4.2] as [number, number, number], label: 'Time', value: p.timePerDiv, min: 0.05, max: 500, step: 0.05, key: 'timePerDiv', color: '#8fd3ff' },
        { pos: [9.35, 8.03, 6.2] as [number, number, number], label: 'Trig', value: p.triggerLevel, min: 0, max: 5, step: 0.1, key: 'triggerLevel', color: '#ff6b6b' },
      ].map((k) => (
        <group key={k.key} position={k.pos}>
          <Knob
            value={k.value}
            min={k.min}
            max={k.max}
            step={k.step}
            radius={0.68}
            height={0.48}
            label={k.label}
            accent={k.color}
            onChange={(v) => setParam(part.id, k.key, Number(v.toFixed(2)))}
          />
        </group>
      ))}

      <group position={[ch1[0], 8.03, ch1[1]]}>
        <Post color={CH1} radius={0.34} height={0.32} />
      </group>
      <group position={[ch2[0], 8.03, ch2[1]]}>
        <Post color={CH2} radius={0.34} height={0.32} />
      </group>
      <group position={[gnd[0], 8.03, gnd[1]]}>
        <Post color="#20252e" radius={0.34} height={0.32} />
      </group>
      <PartLabel text="CH1" position={[ch1[0] + 0.9, 8.6, ch1[1]]} color={CH1} size={0.28} />
      <PartLabel text="CH2" position={[ch2[0] + 0.9, 8.6, ch2[1]]} color={CH2} size={0.28} />
      <PartLabel text="GND" position={[gnd[0] + 0.9, 8.6, gnd[1]]} color="#9fb3c8" size={0.28} />

      <Lamp on={!!waves.length} color="#57e389" position={[-8.9, 8.16, 6.6]} radius={0.14} />
      <PartLabel text="RIGOL DS1054Z" position={[6.4, 8.2, -7.0]} color="#7fe0c3" size={0.36} />

      {(selected || hovered) && (
        <PartLabel
          text={`${p.timePerDiv.toFixed(2)} ms/div · ${p.voltsPerDiv.toFixed(2)} V/div`}
          position={[0, 9.4, -8.0]}
          color="#cfe4ff"
          size={0.46}
        />
      )}
    </group>
  );
}

export function ScopePanel({ part, snapshot }: PartPanelProps) {
  const setParam = useApp((s) => s.setParam);
  const waves = useApp((s) => s.waves);
  const p = paramsOf(part);

  const latest = useMemo(() => {
    const end = waveEnd(waves);
    return {
      ch1: sampleAt(waves, 1, end),
      ch2: sampleAt(waves, 2, end),
    };
  }, [waves]);

  return (
    <PanelShell part={part} badge={`${p.timePerDiv.toFixed(2)} ms/div`}>
      <ScopeCanvas partId={part.id} height={240} />
      <Section title="Vertical & timebase">
        <ParamSlider
          label="Volts / division"
          value={p.voltsPerDiv}
          min={0.1}
          max={10}
          step={0.1}
          unit="V"
          format={(v) => `${v.toFixed(2)} V`}
          onChange={(v) => setParam(part.id, 'voltsPerDiv', v)}
        />
        <ParamSlider
          label="Time / division"
          value={p.timePerDiv}
          min={0.05}
          max={500}
          step={0.05}
          unit="ms"
          format={(v) => `${v.toFixed(2)} ms`}
          onChange={(v) => setParam(part.id, 'timePerDiv', v)}
        />
        <ParamSlider
          label="Trigger level"
          value={p.triggerLevel}
          min={0}
          max={5}
          step={0.1}
          unit="V"
          format={(v) => `${v.toFixed(2)} V`}
          onChange={(v) => setParam(part.id, 'triggerLevel', v)}
        />
      </Section>
      <Section title="Probes">
        <div className="readout-grid">
          <Readout label="CH1" value={fmtV(latest.ch1)} tone="good" sub={snapshot?.scope.ch1Net ?? 'unconnected'} />
          <Readout label="CH2" value={fmtV(latest.ch2)} tone="warn" sub={snapshot?.scope.ch2Net ?? 'unconnected'} />
          <Readout label="Ground" value={snapshot?.scope.gndNet ?? 'unconnected'} tone="muted" />
          <Readout label="Buffer" value={`${waves.length} chunks`} tone="muted" />
        </div>
      </Section>
      <PartWarnings part={part} snapshot={snapshot} />
      <Section title="Datasheet limits">
        <Specs part={part} />
      </Section>
      <DataNote>
        Each probe is 1 MΩ in parallel with 18 pF, and both channels share one ground clip. The trace is drawn
        from the same transient solution the rest of the bench uses — the scope does not guess or smooth the
        waveform. Connect the ground clip to the circuit's reference before trusting a reading.
      </DataNote>
    </PanelShell>
  );
}

export default { View: ScopeView, Panel: ScopePanel };
