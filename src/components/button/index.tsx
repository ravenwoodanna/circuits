import type { PartPanelProps, PartViewProps } from '../types';
import { localPin } from '../types';
import type { PartInstance } from '../../engine/types';
import { asBuilt } from '../../engine/models';
import { Lead, PartLabel } from '../kit';
import { useApp } from '../../state/store';
import {
  DataNote,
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

const CORNERS: [number, number][] = [
  [-0.82, -0.82],
  [0.82, -0.82],
  [-0.82, 0.82],
  [0.82, 0.82],
];

export function ButtonView({ part, selected, hovered, pinWorlds, origin }: PartViewProps) {
  const setParam = useApp((s) => s.setParam);
  const a = localPin(pinWorlds, origin, 'a');
  const b = localPin(pinWorlds, origin, 'b');
  if (!a || !b) return null;

  const pressed = numParam(part, 'pressed', 0) > 0.5;
  const cx = (a[0] + b[0]) / 2;
  const cz = (a[1] + b[1]) / 2;
  const capY = pressed ? 1.36 : 1.48;

  return (
    <group>
      <Lead a={[a[0], 0, a[1]]} b={[a[0], 0.65, a[1]]} radius={0.05} />
      <Lead a={[b[0], 0, b[1]]} b={[b[0], 0.65, b[1]]} radius={0.05} />

      {/* switch housing */}
      <mesh position={[cx, 0.6, cz]} castShadow>
        <boxGeometry args={[2.4, 1.2, 2.4]} />
        <meshStandardMaterial color="#1b1b1b" roughness={0.62} metalness={0.05} />
      </mesh>
      <mesh position={[cx, 1.22, cz]}>
        <boxGeometry args={[2.15, 0.08, 2.15]} />
        <meshStandardMaterial color="#5c626a" metalness={0.7} roughness={0.34} />
      </mesh>

      {/* guide posts and the compressed spring under the cap */}
      {CORNERS.map(([dx, dz], i) => (
        <mesh key={i} position={[cx + dx, 1.33, cz + dz]}>
          <cylinderGeometry args={[0.11, 0.13, 0.22, 10]} />
          <meshStandardMaterial color="#9299a2" metalness={0.8} roughness={0.3} />
        </mesh>
      ))}
      {[0, 1, 2].map((i) => (
        <mesh
          key={i}
          position={[cx, 1.27 + i * (pressed ? 0.045 : 0.075), cz]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <torusGeometry args={[0.36, 0.042, 6, 18]} />
          <meshStandardMaterial color="#aeb5be" metalness={0.78} roughness={0.3} />
        </mesh>
      ))}

      {/* pressable cap */}
      <mesh
        position={[cx, capY, cz]}
        castShadow
        onPointerDown={(e) => {
          e.stopPropagation();
          setParam(part.id, 'pressed', 1);
        }}
        onPointerUp={(e) => {
          e.stopPropagation();
          setParam(part.id, 'pressed', 0);
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          setParam(part.id, 'pressed', 0);
        }}
      >
        <cylinderGeometry args={[0.72, 0.76, 0.22, 28]} />
        <meshStandardMaterial
          color={pressed ? '#d83a34' : '#262a31'}
          emissive={pressed ? '#e33b3b' : '#000000'}
          emissiveIntensity={pressed ? 0.45 : 0}
          roughness={0.38}
          metalness={0.1}
        />
      </mesh>
      <mesh position={[cx, capY + 0.12, cz]} rotation={[-Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.59, 0.035, 6, 24]} />
        <meshStandardMaterial color={pressed ? '#f2837c' : '#4c525b'} metalness={0.5} roughness={0.35} />
      </mesh>

      {(selected || hovered) && (
        <PartLabel text={pressed ? 'closed' : 'open'} position={[cx, 2.25, cz]} color="#dbe7f3" size={0.44} />
      )}
    </group>
  );
}

export function ButtonPanel({ part, reading, snapshot }: PartPanelProps) {
  const setParam = useApp((s) => s.setParam);
  const pressed = numParam(part, 'pressed', 0) > 0.5;
  return (
    <PanelShell part={part} badge={asBuilt(part).detail}>
      <Section title="Actuation" right={<span>{pressed ? 'contacts closed' : 'contacts open'}</span>}>
        <button
          type="button"
          aria-pressed={pressed}
          onClick={() => setParam(part.id, 'pressed', pressed ? 0 : 1)}
          style={{
            background: pressed ? '#4a2424' : '#242930',
            color: pressed ? '#ff9d95' : '#dbe7f3',
            border: `1px solid ${pressed ? '#d83a34' : '#3d4652'}`,
            borderRadius: 7,
            padding: '8px 16px',
            font: '600 12px ui-sans-serif, system-ui, sans-serif',
            cursor: 'pointer',
          }}
        >
          Pressed — click to toggle
        </button>
      </Section>
      <Section title="Live readings">
        <ReadingGrid reading={reading} />
      </Section>
      <PartWarnings part={part} snapshot={snapshot} />
      <Section title="Datasheet limits">
        <Specs part={part} />
      </Section>
      <DataNote>
        A tactile switch is not a clean logic signal: the contacts bounce for about 1–5 ms on each transition,
        so debounce it in code. Closed contact resistance is around 100 mΩ, not zero, and the part is rated
        50 mA / 24 V DC with only 0.25 mm of travel.
      </DataNote>
    </PanelShell>
  );
}

export default { View: ButtonView, Panel: ButtonPanel };
