import { useLayoutEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoundedBox } from '@react-three/drei';
import type { PartPanelProps, PartViewProps } from '../types';
import {
  COLS,
  RAIL_COLOR,
  RAIL_HOLES,
  RAIL_Z,
  RAILS,
  ROWS,
  ROW_Z,
  TOP_ROWS,
} from './model';
import { PartLabel } from '../kit';
import { useApp } from '../../state/store';
import { DataNote, PanelShell, Section, Specs } from '../../ui/panelKit';

interface HoleDef {
  suffix: string;
  x: number;
  z: number;
  rail?: string;
}

const HOLE_DEFS: HoleDef[] = (() => {
  const out: HoleDef[] = [];
  for (let col = 0; col < COLS; col++) {
    for (const row of ROWS) out.push({ suffix: `t:${col}:${row}`, x: col - (COLS - 1) / 2, z: ROW_Z[row] });
  }
  for (const rail of RAILS) {
    for (let i = 0; i < RAIL_HOLES; i++) {
      out.push({
        suffix: `r:${rail}:${i}`,
        x: i - (RAIL_HOLES - 1) / 2,
        z: RAIL_Z[rail],
        rail,
      });
    }
  }
  return out;
})();

const dummy = new THREE.Object3D();

export function BreadboardView({ part, selected, hovered, origin }: PartViewProps) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const completeWire = useApp((s) => s.completeWire);
  const setWirePreview = useApp((s) => s.setWirePreview);
  const tool = useApp((s) => s.tool);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    HOLE_DEFS.forEach((h, i) => {
      dummy.position.set(h.x, 1.225, h.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, []);

  const holeToRef = (suffix: string) => ({
    type: 'hole' as const,
    board: part.id,
    hole: `${part.id}:${suffix}`,
  });

  return (
    <group>
      {/* feet */}
      {[
        [-30, -8.5],
        [30, -8.5],
        [-30, 8.5],
        [30, 8.5],
      ].map(([x, z]) => (
        <mesh key={`${x}:${z}`} position={[x, 0.08, z]}>
          <cylinderGeometry args={[0.6, 0.7, 0.16, 12]} />
          <meshStandardMaterial color="#15181d" roughness={0.9} />
        </mesh>
      ))}

      <RoundedBox
        args={[66, 1.2, 22]}
        radius={0.28}
        smoothness={4}
        position={[0, 0.7, 0]}
        receiveShadow
        castShadow
      >
        <meshStandardMaterial color="#efe9db" roughness={0.72} metalness={0.02} />
      </RoundedBox>

      {/* top plate */}
      <RoundedBox args={[65.2, 0.12, 21.2]} radius={0.12} smoothness={3} position={[0, 1.25, 0]}>
        <meshStandardMaterial color="#f7f3e8" roughness={0.62} />
      </RoundedBox>

      {/* centre channel */}
      <mesh position={[0, 1.315, 0]}>
        <boxGeometry args={[64.6, 0.02, 1.1]} />
        <meshStandardMaterial color="#d9d2c2" roughness={0.9} />
      </mesh>

      {/* rail stripes */}
      {RAILS.map((rail) => (
        <mesh key={rail} position={[0, 1.313, RAIL_Z[rail]]}>
          <boxGeometry args={[49.2, 0.018, 0.28]} />
          <meshStandardMaterial color={RAIL_COLOR[rail]} roughness={0.5} />
        </mesh>
      ))}

      {/* 830 spring contacts */}
      <instancedMesh
        ref={ref}
        args={[undefined, undefined, HOLE_DEFS.length]}
        onPointerMove={(e) => {
          e.stopPropagation();
          if (e.instanceId == null) return;
          const h = HOLE_DEFS[e.instanceId];
          setWirePreview({ x: origin.x + h.x, z: origin.z + h.z });
        }}
        onPointerOut={() => setWirePreview(null)}
        onClick={(e) => {
          e.stopPropagation();
          if (e.instanceId == null) return;
          if (tool === 'erase') return;
          completeWire(holeToRef(HOLE_DEFS[e.instanceId].suffix));
        }}
      >
        <cylinderGeometry args={[0.175, 0.175, 0.09, 8]} />
        <meshStandardMaterial color="#24262a" roughness={0.95} metalness={0.05} />
      </instancedMesh>

      {/* rail signs */}
      {RAILS.map((rail) => (
        <PartLabel
          key={`${rail}-label`}
          text={rail.endsWith('+') ? '+' : '−'}
          position={[-25.9, 1.4, RAIL_Z[rail]]}
          color={rail.endsWith('+') ? '#e2453c' : '#3b82f6'}
          size={0.42}
        />
      ))}

      {/* row letters */}
      {TOP_ROWS.map((row) => (
        <PartLabel key={row} text={row} position={[-32.6, 1.36, ROW_Z[row]]} size={0.34} color="#8c8577" />
      ))}
      {['f', 'g', 'h', 'i', 'j'].map((row) => (
        <PartLabel key={row} text={row} position={[-32.6, 1.36, ROW_Z[row]]} size={0.34} color="#8c8577" />
      ))}

      {(selected || hovered) && (
        <PartLabel text="830-point breadboard" position={[0, 2.2, -11.4]} color="#cfe4ff" size={0.5} />
      )}
    </group>
  );
}

export function BreadboardPanel({ part }: PartPanelProps) {
  return (
    <PanelShell part={part} badge="830 tie points">
      <Section title="Connectivity">
        <div className="spec-table">
          <div className="spec-row">
            <span>Terminal strips</span>
            <strong>63 columns × 5 holes</strong>
          </div>
          <div className="spec-row">
            <span>Power rails</span>
            <strong>4 × 50 holes, continuous</strong>
          </div>
          <div className="spec-row">
            <span>Contact resistance</span>
            <strong>≈ 20 mΩ per spring</strong>
          </div>
        </div>
      </Section>
      <Section title="Datasheet limits">
        <Specs part={part} />
      </Section>
      <DataNote>
        A breadboard is not a set of ideal wires. Each spring contact adds about 20 mΩ and is rated 1 A. The
        simulator unions every hole in a strip and every rail, then adds the contact resistance to the wiring
        model.
      </DataNote>
    </PanelShell>
  );
}

export default { View: BreadboardView, Panel: BreadboardPanel };
