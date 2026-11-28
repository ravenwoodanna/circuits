import type { ReactNode } from 'react';
import { Lead, PartLabel, orientation } from './kit';

/** Shared axial through-hole body (resistor, inductor, diode). */
export function Axial({
  a,
  b,
  bodyLen,
  radius = 0.42,
  color,
  bands = [],
  stripe,
  y = 0.9,
  label,
  selected,
  hovered,
  children,
}: {
  a: [number, number];
  b: [number, number];
  bodyLen?: number;
  radius?: number;
  color: string;
  bands?: string[];
  stripe?: string;
  y?: number;
  label?: string;
  selected?: boolean;
  hovered?: boolean;
  children?: ReactNode;
}) {
  const o = orientation(a, b);
  const bl = Math.max(0.55, Math.min(o.len - 0.55, bodyLen ?? o.len - 1.1));
  const half = o.len / 2;
  return (
    <group position={[o.cx, y, o.cz]} rotation={[0, -o.angle, 0]}>
      <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[radius, radius, bl, 18]} />
        <meshStandardMaterial color={color} roughness={0.48} metalness={0.05} />
      </mesh>
      {/* rounded ends */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * (bl / 2 - 0.02), 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <sphereGeometry args={[radius, 14, 10]} />
          <meshStandardMaterial color={color} roughness={0.48} />
        </mesh>
      ))}
      {bands.map((c, i) => (
        <mesh
          key={`${c}-${i}`}
          position={[(i - (bands.length - 1) / 2) * (bl / (bands.length + 1.2)), 0, 0]}
          rotation={[0, 0, Math.PI / 2]}
        >
          <cylinderGeometry args={[radius * 1.035, radius * 1.035, bl / (bands.length + 2.4), 18]} />
          <meshStandardMaterial color={c} roughness={0.4} />
        </mesh>
      ))}
      {stripe ? (
        <mesh position={[bl / 2 - 0.16, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[radius * 1.04, radius * 1.04, 0.14, 18]} />
          <meshStandardMaterial color={stripe} roughness={0.4} />
        </mesh>
      ) : null}
      <Lead a={[-half, 0, 0]} b={[-bl / 2, 0, 0]} radius={0.045} />
      <Lead a={[bl / 2, 0, 0]} b={[half, 0, 0]} radius={0.045} />
      <Lead a={[-half, 0, 0]} b={[-half, -y, 0]} radius={0.045} />
      <Lead a={[half, 0, 0]} b={[half, -y, 0]} radius={0.045} />
      {children}
      {(selected || hovered) && label ? (
        <PartLabel text={label} position={[0, 0.85, 0]} color="#cfe4ff" size={0.44} />
      ) : null}
    </group>
  );
}

/** Three leads fanning from a TO-92-style body down to the board. */
export function To92({
  pins,
  y = 1.35,
  color = '#17181b',
  label,
  selected,
  hovered,
  children,
}: {
  pins: [number, number][];
  y?: number;
  color?: string;
  label?: string;
  selected?: boolean;
  hovered?: boolean;
  children?: ReactNode;
}) {
  const xs = pins.map((p) => p[0]);
  const zs = pins.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cz = (Math.min(...zs) + Math.max(...zs)) / 2;
  return (
    <group position={[cx, 0, cz]}>
      {pins.map(([x, z], i) => (
        <Lead key={i} a={[x - cx, 0.15, z - cz]} b={[x - cx, y, z - cz]} radius={0.045} />
      ))}
      <mesh position={[0, y + 0.65, 0]} castShadow>
        <cylinderGeometry args={[0.85, 0.85, 1.5, 20, 1, false, 0, Math.PI]} />
        <meshStandardMaterial color={color} roughness={0.55} metalness={0.05} />
      </mesh>
      <mesh position={[0, y + 0.65, -0.01]} rotation={[0, 0, 0]}>
        <boxGeometry args={[1.7, 1.5, 0.16]} />
        <meshStandardMaterial color="#25272c" roughness={0.62} />
      </mesh>
      <mesh position={[0, y + 1.35, 0]}>
        <cylinderGeometry args={[0.82, 0.82, 0.14, 20]} />
        <meshStandardMaterial color="#303338" roughness={0.5} />
      </mesh>
      {children}
      {(selected || hovered) && label ? (
        <PartLabel text={label} position={[0, y + 1.9, 0]} color="#cfe4ff" size={0.42} />
      ) : null}
    </group>
  );
}
