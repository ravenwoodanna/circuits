import type { PartPanelProps, PartViewProps } from '../types';
import { localPin } from '../types';
import type { PartInstance } from '../../engine/types';
import { RoundedBox } from '@react-three/drei';
import { Display, Knob, Lamp, PartLabel, Post, fmtA, fmtV, useCanvasTexture } from '../kit';
import { useApp } from '../../state/store';
import {
  DataNote,
  PanelShell,
  PartWarnings,
  Readout,
  ReadingGrid,
  Section,
  Specs,
} from '../../ui/panelKit';

const MODES: { id: string; label: string }[] = [
  { id: 'dcv', label: 'DC V' },
  { id: 'acv', label: 'AC V' },
  { id: 'dca', label: 'DC A' },
  { id: 'ohm', label: 'Ω' },
  { id: 'cont', label: 'Cont' },
  { id: 'diode', label: 'Diode' },
];

const RANGES = ['10 A', 'mA', 'µA'];

const numParam = (part: PartInstance, key: string, fallback: number) => {
  const v = part.params[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
};

const modeLabel = (mode: string) => MODES.find((m) => m.id === mode)?.label ?? mode.toUpperCase();

export function MultimeterView({ part, selected, hovered, pinWorlds, origin, snapshot }: PartViewProps) {
  const setParam = useApp((s) => s.setParam);
  const meter = snapshot?.meters[part.id];
  const mode = String(part.params.mode ?? 'dcv');
  const range = numParam(part, 'range', 0);
  const text = meter?.text ?? '---';
  const overRange = !!meter?.overRange;

  const texture = useCanvasTexture(
    512,
    300,
    (ctx, w, h) => {
      ctx.fillStyle = '#c9d3b4';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#8d9a7a';
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, w - 6, h - 6);

      ctx.fillStyle = '#26301f';
      ctx.textAlign = 'left';
      ctx.font = '700 26px ui-monospace, Consolas, monospace';
      ctx.fillText(modeLabel(mode), 26, 46);

      ctx.textAlign = 'right';
      ctx.font = '600 20px ui-monospace, Consolas, monospace';
      ctx.fillText(mode === 'dca' ? RANGES[range] ?? '10 A' : 'AUTO', w - 26, 46);

      ctx.textAlign = 'right';
      ctx.fillStyle = overRange ? '#8c2a1d' : '#1b2417';
      ctx.font = '700 104px ui-monospace, Consolas, monospace';
      ctx.fillText(text, w - 26, 186);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#4a5842';
      ctx.font = '600 18px ui-monospace, Consolas, monospace';
      ctx.fillText(overRange ? 'OVER RANGE' : 'TRUE RMS', 26, 246);
      ctx.fillText('FLUKE 87V', 26, 274);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#4a5842';
      ctx.font = '600 15px ui-monospace, Consolas, monospace';
      ctx.fillText(snapshot?.running ? 'LIVE' : 'HOLD', w - 26, 274);
    },
    [text, mode, range, overRange, snapshot?.running],
  );

  const com = localPin(pinWorlds, origin, 'com') ?? [-2.6, -5.2];
  const v = localPin(pinWorlds, origin, 'v') ?? [-2.6, 5.2];

  return (
    <group>
      <RoundedBox args={[10, 3, 16]} radius={0.55} smoothness={4} position={[0, 1.5, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#e0a516" roughness={0.52} metalness={0.04} />
      </RoundedBox>
      {/* protective rubber holster */}
      <mesh position={[0, 1.62, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[10.3, 16.3]} />
        <meshStandardMaterial color="#1d1d1f" roughness={0.85} />
      </mesh>
      <mesh position={[0, 1.63, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[8.9, 14.9]} />
        <meshStandardMaterial color="#e8ad1c" roughness={0.5} />
      </mesh>

      {/* LCD */}
      <mesh position={[1.3, 1.72, -3.7]}>
        <boxGeometry args={[6.9, 0.22, 4.1]} />
        <meshStandardMaterial color="#141714" roughness={0.7} />
      </mesh>
      <Display
        width={6.5}
        height={3.7}
        texture={texture}
        position={[1.3, 1.84, -3.7]}
        rotation={[-Math.PI / 2, 0, 0]}
        emissive={0.35}
      />

      {/* rotary selector */}
      <group position={[2.55, 1.66, 3.55]}>
        <mesh position={[0, 0.06, 0]}>
          <cylinderGeometry args={[1.55, 1.62, 0.12, 32]} />
          <meshStandardMaterial color="#24272b" roughness={0.6} metalness={0.2} />
        </mesh>
        <Knob
          value={MODES.findIndex((m) => m.id === mode) < 0 ? 0 : MODES.findIndex((m) => m.id === mode)}
          min={0}
          max={MODES.length - 1}
          step={1}
          radius={1.05}
          height={0.62}
          color="#2e3238"
          accent="#f5c542"
          onChange={(n) => setParam(part.id, 'mode', MODES[Math.round(n)]?.id ?? 'dcv')}
        />
        {MODES.map((m, i) => {
          const a = -Math.PI * 0.75 + (i / (MODES.length - 1)) * Math.PI * 1.5;
          return (
            <PartLabel
              key={m.id}
              text={m.label}
              position={[Math.cos(a) * 2.1, 0.28, Math.sin(a) * 2.1]}
              color={m.id === mode ? '#ffe27a' : '#4c4430'}
              size={0.26}
            />
          );
        })}
      </group>

      {/* probe jacks */}
      <group position={[com[0], 1.63, com[1]]}>
        <Post color="#1c1c1c" radius={0.36} height={0.34} />
      </group>
      <group position={[v[0], 1.63, v[1]]}>
        <Post color="#c9382f" radius={0.36} height={0.34} />
      </group>
      <PartLabel text="COM" position={[com[0] + 0.9, 2.2, com[1]]} color="#aeb7c2" size={0.3} />
      <PartLabel text="VΩmA" position={[v[0] + 1.0, 2.2, v[1]]} color="#e2453c" size={0.3} />

      <Lamp
        on={!!snapshot?.running && !overRange}
        color={overRange ? '#ff5b4a' : '#57e389'}
        position={[4.1, 1.9, -1.0]}
        radius={0.14}
      />

      <PartLabel text="FLUKE 87V" position={[-2.8, 1.85, 6.3]} color="#3b3524" size={0.42} />
      {(selected || hovered) && (
        <PartLabel
          text={`${modeLabel(mode)} · ${text}`}
          position={[0, 4.1, -8.2]}
          color="#ffe9a8"
          size={0.5}
        />
      )}
    </group>
  );
}

export function MultimeterPanel({ part, reading, snapshot }: PartPanelProps) {
  const setParam = useApp((s) => s.setParam);
  const meter = snapshot?.meters[part.id];
  const mode = String(part.params.mode ?? 'dcv');
  const range = numParam(part, 'range', 0);

  return (
    <PanelShell part={part} badge={meter ? `${modeLabel(mode)} ${meter.text}` : 'not connected'}>
      <Section title="Function">
        <div className="mode-grid">
          {MODES.map((m) => (
            <button
              key={m.id}
              className={`mode-btn ${mode === m.id ? 'on' : ''}`}
              onClick={() => setParam(part.id, 'mode', m.id)}
            >
              {m.label}
            </button>
          ))}
        </div>
        {mode === 'dca' ? (
          <div className="mode-grid ranges">
            {RANGES.map((r, i) => (
              <button
                key={r}
                className={`mode-btn ${range === i ? 'on' : ''}`}
                onClick={() => setParam(part.id, 'range', i)}
              >
                {r}
              </button>
            ))}
          </div>
        ) : null}
      </Section>

      <Section title="Display">
        <div className={`dmm-lcd ${meter?.overRange ? 'over' : ''}`}>
          <span className="dmm-mode">{modeLabel(mode)}</span>
          <strong>{meter?.text ?? '---'}</strong>
          <em>{snapshot?.running ? 'LIVE' : 'HOLD'}</em>
        </div>
      </Section>

      <Section title="Probe readings">
        <div className="readout-grid">
          <Readout label="Between probes" value={fmtV(meter?.value ?? 0)} tone="muted" />
          <Readout label="Through meter" value={fmtA(reading?.current ?? 0)} tone="muted" />
          <Readout label="Burden" value={fmtV(reading?.voltage ?? 0)} tone="muted" />
          <Readout label="Range" value={mode === 'dca' ? RANGES[range] ?? '10 A' : 'auto'} tone="muted" />
        </div>
        <ReadingGrid reading={reading} />
      </Section>

      <PartWarnings part={part} snapshot={snapshot} />
      <Section title="Datasheet limits">
        <Specs part={part} />
      </Section>
      <DataNote>
        The meter is a real load, not an ideal observer. On volts it is 10 MΩ; on current it inserts a shunt and
        the burden voltage is what you see across it. Connect COM to the negative side and VΩmA to the positive
        side — reversing them on a current range reads a negative value, exactly like the real instrument.
      </DataNote>
    </PanelShell>
  );
}

export default { View: MultimeterView, Panel: MultimeterPanel };
