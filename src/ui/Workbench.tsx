import { useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { ContactShadows, Line, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { Circuit, PartInstance, Wire } from '../engine/types';
import { PARTS } from '../data/catalog';
import { buildTopology, terminalId } from '../engine/topology';
import {
  holeWorld,
  nearestHoleLocal,
  parseHole,
  partPinHoles,
  ROWS,
} from '../components/breadboard/model';
import { REGISTRY } from '../components/registry';
import { useApp } from '../state/store';
import { benchPinWorld, terminalWorld } from './geometry';

function pinWorlds(part: PartInstance, circuit: Circuit): Record<string, { x: number; z: number }> {
  const spec = PARTS[part.kind];
  const out: Record<string, { x: number; z: number }> = {};
  if (spec.bench) {
    for (const pin of spec.pins) {
      const w = benchPinWorld(part, pin.id);
      if (w) out[pin.id] = { x: w.x, z: w.z };
    }
    return out;
  }
  const board = circuit.parts.find((p) => p.kind === 'breadboard');
  if (!board) return out;
  const holes = partPinHoles(part, board);
  for (const [pinId, hole] of Object.entries(holes)) {
    const w = holeWorld(hole, circuit.parts);
    if (w) out[pinId] = w;
  }
  return out;
}

function partOrigin(part: PartInstance, pins: Record<string, { x: number; z: number }>, circuit: Circuit) {
  if (part.bench) return { x: part.bench.x, z: part.bench.z };
  const values = Object.values(pins);
  if (values.length) {
    return {
      x: values.reduce((s, p) => s + p.x, 0) / values.length,
      z: values.reduce((s, p) => s + p.z, 0) / values.length,
    };
  }
  const board = circuit.parts.find((p) => p.kind === 'breadboard');
  return { x: board?.bench?.x ?? 0, z: board?.bench?.z ?? 0 };
}

function PartNode({ part, circuit }: { part: PartInstance; circuit: Circuit }) {
  const spec = PARTS[part.kind];
  const mod = REGISTRY[part.kind];
  const selected = useApp((s) => s.selectedId === part.id);
  const hovered = useApp((s) => s.hoverPart === part.id);
  const reading = useApp((s) => s.snapshot?.readings[part.id]);
  const snapshot = useApp((s) => s.snapshot);
  const tool = useApp((s) => s.tool);
  const setHoverPart = useApp((s) => s.setHoverPart);
  const selectPart = useApp((s) => s.selectPart);
  const setDragging = useApp((s) => s.setDragging);
  const moveBenchPart = useApp((s) => s.moveBenchPart);
  const plugPart = useApp((s) => s.plugPart);
  const { camera, raycaster, gl } = useThree();
  const [drag, setDrag] = useState<{ x: number; z: number } | null>(null);
  const dragRef = useRef<{ offX: number; offZ: number; moved: boolean } | null>(null);

  const pins = useMemo(() => pinWorlds(part, circuit), [part, circuit]);
  const origin = useMemo(() => partOrigin(part, pins, circuit), [part, pins, circuit]);
  const baseY = spec.bench ? 0 : 1.22;

  const shift = drag ? { x: drag.x - origin.x, z: drag.z - origin.z } : { x: 0, z: 0 };
  const movedPins = useMemo(() => {
    if (shift.x === 0 && shift.z === 0) return pins;
    const out: Record<string, { x: number; z: number }> = {};
    for (const [k, v] of Object.entries(pins)) out[k] = { x: v.x + shift.x, z: v.z + shift.z };
    return out;
  }, [pins, shift.x, shift.z]);

  const planePoint = (clientX: number, clientY: number, y: number) => {
    const rect = gl.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(ndc, camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -y);
    const out = new THREE.Vector3();
    return raycaster.ray.intersectPlane(plane, out) ? out : null;
  };

  const startDrag = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    e.nativeEvent.stopImmediatePropagation();
    selectPart(part.id);
    if (tool !== 'select' || e.button !== 0) return;
    const p = planePoint(e.nativeEvent.clientX, e.nativeEvent.clientY, baseY);
    if (!p) return;
    dragRef.current = { offX: p.x - origin.x, offZ: p.z - origin.z, moved: false };
    setDragging(true);
    const move = (ev: PointerEvent) => {
      if (!dragRef.current) return;
      const q = planePoint(ev.clientX, ev.clientY, baseY);
      if (!q) return;
      dragRef.current.moved = true;
      setDrag({ x: q.x - dragRef.current.offX, z: q.z - dragRef.current.offZ });
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      const d = dragRef.current;
      dragRef.current = null;
      setDragging(false);
      setDrag(null);
      if (!d || !d.moved) return;
      const q = planePoint(ev.clientX, ev.clientY, baseY);
      if (!q) return;
      if (spec.bench) {
        moveBenchPart(part.id, q.x - d.offX, q.z - d.offZ);
        return;
      }
      const board = circuit.parts.find((p) => p.kind === 'breadboard');
      if (!board) return;
      const firstPin = spec.pins[0];
      const first = pins[firstPin.id];
      if (!first) return;
      const dx = q.x - d.offX - origin.x;
      const dz = q.z - d.offZ - origin.z;
      const target = {
        x: first.x + dx - (board.bench?.x ?? 0),
        z: first.z + dz - (board.bench?.z ?? 0),
      };
      const hole = nearestHoleLocal(board.id, target.x, target.z);
      const parsed = hole ? parseHole(hole) : null;
      if (parsed && parsed.kind === 'terminal') {
        const rowIdx = ROWS.indexOf(parsed.row as (typeof ROWS)[number]);
        plugPart(part.id, board.id, parsed.col - firstPin.dc, rowIdx - firstPin.dr);
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const pos = drag ?? origin;

  return (
    <group
      position={[pos.x, baseY + (drag ? 0.55 : 0), pos.z]}
      onPointerDown={startDrag}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHoverPart(part.id);
      }}
      onPointerOut={() => setHoverPart(null)}
    >
      <mod.View
        part={part}
        selected={selected}
        hovered={hovered}
        reading={reading}
        snapshot={snapshot}
        pinWorlds={movedPins}
        origin={pos}
        baseY={baseY}
      />
      {selected && (
        <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[2.5, 2.72, 40]} />
          <meshBasicMaterial color="#8fd3ff" transparent opacity={0.75} depthWrite={false} />
        </mesh>
      )}
    </group>
  );
}

function WireNode({ wire, circuit, netCurrent }: { wire: Wire; circuit: Circuit; netCurrent: Record<string, number> }) {
  const selected = useApp((s) => s.selectedWireId === wire.id);
  const selectWire = useApp((s) => s.selectWire);
  const a = useMemo(() => terminalWorld(circuit, wire.a), [circuit, wire.a]);
  const b = useMemo(() => terminalWorld(circuit, wire.b), [circuit, wire.b]);
  const curve = useMemo(() => {
    if (!a || !b) return null;
    const lift = 1.4 + Math.min(5.5, a.distanceTo(b) * 0.16);
    const p1 = a.clone().lerp(b, 0.33);
    const p2 = a.clone().lerp(b, 0.66);
    p1.y = Math.max(a.y, b.y) + lift;
    p2.y = Math.max(a.y, b.y) + lift;
    return new THREE.CatmullRomCurve3([a, p1, p2, b]);
  }, [a, b]);
  const geo = useMemo(() => (curve ? new THREE.TubeGeometry(curve, 32, 0.13, 7, false) : null), [curve]);
  const dot = useRef<THREE.Mesh>(null);
  const phase = useRef(Math.random());

  const current = useMemo(() => {
    const key = terminalId(wire.a);
    const topo = buildTopology(circuit);
    const net = topo.terminalNet.get(key) ?? topo.terminalNet.get(terminalId(wire.b));
    return net ? netCurrent[net] ?? 0 : 0;
  }, [circuit, wire, netCurrent]);

  useFrame((_, delta) => {
    if (!dot.current || !curve) return;
    const mag = Math.abs(current);
    dot.current.visible = mag > 2e-4;
    if (!dot.current.visible) return;
    const speed = 0.08 + Math.min(1.4, mag * 4);
    phase.current = (phase.current + delta * speed) % 1;
    const p = curve.getPointAt(phase.current);
    dot.current.position.copy(p);
    const s = 0.7 + Math.min(1.4, mag * 8);
    dot.current.scale.setScalar(s);
  });

  if (!geo || !curve) return null;
  return (
    <group>
      <mesh geometry={geo} castShadow>
        <meshStandardMaterial
          color={wire.color}
          roughness={0.42}
          metalness={0.05}
          emissive={selected ? '#8fd3ff' : '#000000'}
          emissiveIntensity={selected ? 0.35 : 0}
        />
      </mesh>
      <mesh
        geometry={geo}
        onClick={(e) => {
          e.stopPropagation();
          selectWire(wire.id);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = '';
        }}
      >
        <meshBasicMaterial transparent opacity={0.001} depthWrite={false} />
      </mesh>
      <mesh ref={dot}>
        <sphereGeometry args={[0.16, 10, 8]} />
        <meshStandardMaterial color="#dff4ff" emissive="#8fd3ff" emissiveIntensity={3} toneMapped={false} />
      </mesh>
      {selected && (
        <Line
          points={curve.getPoints(40).map((p) => [p.x, p.y + 0.22, p.z] as [number, number, number])}
          color="#8fd3ff"
          lineWidth={2}
          dashed
          dashSize={0.5}
          gapSize={0.35}
        />
      )}
    </group>
  );
}

function BenchTerminal({ part, pinId }: { part: PartInstance; pinId: string }) {
  const w = benchPinWorld(part, pinId);
  const completeWire = useApp((s) => s.completeWire);
  const pin = PARTS[part.kind].pins.find((p) => p.id === pinId);
  const [hover, setHover] = useState(false);
  if (!w) return null;
  return (
    <group position={[w.x, w.y, w.z]}>
      <mesh
        onPointerDown={(e) => {
          e.stopPropagation();
          e.nativeEvent.stopImmediatePropagation();
        }}
        onClick={(e) => {
          e.stopPropagation();
          completeWire({ type: 'pin', part: part.id, pin: pinId });
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHover(true);
          document.body.style.cursor = 'crosshair';
        }}
        onPointerOut={() => {
          setHover(false);
          document.body.style.cursor = '';
        }}
      >
        <sphereGeometry args={[0.42, 12, 10]} />
        <meshBasicMaterial transparent opacity={0.001} depthWrite={false} />
      </mesh>
      {hover && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
          <ringGeometry args={[0.42, 0.56, 20]} />
          <meshBasicMaterial color="#8fd3ff" transparent opacity={0.9} depthWrite={false} />
        </mesh>
      )}
      {hover && pin ? (
        <Line
          points={[
            [0, 0.2, 0],
            [0, 0.9, 0],
          ]}
          color="#8fd3ff"
          lineWidth={1.5}
        />
      ) : null}
    </group>
  );
}

function Scene() {
  const circuit = useApp((s) => s.circuit);
  const snapshot = useApp((s) => s.snapshot);
  const wireStart = useApp((s) => s.wireStart);
  const wirePreview = useApp((s) => s.wirePreview);
  const dragging = useApp((s) => s.dragging);
  const selectedWireId = useApp((s) => s.selectedWireId);

  const netCurrent = useMemo(() => {
    const out: Record<string, number> = {};
    if (!snapshot) return out;
    const topo = buildTopology(circuit);
    for (const part of circuit.parts) {
      const r = snapshot.readings[part.id];
      if (!r) continue;
      for (const pin of PARTS[part.kind].pins) {
        const net = topo.partPins.get(part.id)?.[pin.id];
        if (!net) continue;
        out[net] = Math.max(out[net] ?? 0, Math.abs(r.current));
      }
    }
    return out;
  }, [circuit, snapshot]);

  const startWorld = useMemo(() => (wireStart ? terminalWorld(circuit, wireStart) : null), [circuit, wireStart]);

  return (
    <>
      <ambientLight intensity={0.55} />
      <hemisphereLight args={['#cfe6ff', '#10151c', 0.55]} />
      <directionalLight
        position={[28, 58, 26]}
        intensity={1.35}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-90}
        shadow-camera-right={90}
        shadow-camera-top={70}
        shadow-camera-bottom={-70}
      />
      <directionalLight position={[-40, 30, -24]} intensity={0.45} color="#8fb8ff" />
      <pointLight position={[0, 24, 0]} intensity={18} distance={90} decay={2} color="#d8ecff" />

      {/* bench mat */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.04, 0]} receiveShadow>
        <planeGeometry args={[220, 150]} />
        <meshStandardMaterial color="#0d141d" roughness={0.96} metalness={0.02} />
      </mesh>
      <gridHelper args={[220, 110, '#1b2838', '#131c27']} position={[0, -0.02, 0]} />

      {circuit.parts.map((part) => (
        <PartNode key={part.id} part={part} circuit={circuit} />
      ))}

      {circuit.wires.map((wire) => (
        <WireNode key={wire.id} wire={wire} circuit={circuit} netCurrent={netCurrent} />
      ))}

      {circuit.parts
        .filter((p) => PARTS[p.kind].bench)
        .flatMap((part) =>
          PARTS[part.kind].pins.map((pin) => (
            <BenchTerminal key={`${part.id}:${pin.id}`} part={part} pinId={pin.id} />
          )),
        )}

      {startWorld && wirePreview ? (
        <Line
          points={[
            [startWorld.x, startWorld.y, startWorld.z],
            [wirePreview.x, startWorld.y + 2.2, wirePreview.z],
          ]}
          color="#8fd3ff"
          lineWidth={2}
          dashed
          dashSize={0.6}
          gapSize={0.4}
        />
      ) : null}

      {wirePreview ? (
        <mesh position={[wirePreview.x, 1.33, wirePreview.z]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.28, 0.44, 20]} />
          <meshBasicMaterial color="#8fd3ff" transparent opacity={0.9} depthWrite={false} />
        </mesh>
      ) : null}

      <ContactShadows position={[0, 0.01, 0]} opacity={0.55} scale={150} blur={2.6} far={45} resolution={256} frames={1} />

      <OrbitControls
        makeDefault
        enabled={!dragging}
        target={[0, 0, 0]}
        minDistance={26}
        maxDistance={190}
        maxPolarAngle={Math.PI * 0.47}
        enableDamping
        dampingFactor={0.08}
      />
      {selectedWireId ? null : null}
    </>
  );
}

export function Workbench() {
  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ position: [0, 70, 64], fov: 42, near: 0.1, far: 420 }}
      gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping }}
      onPointerMissed={() => {
        useApp.getState().selectPart(null);
        useApp.getState().selectWire(null);
      }}
    >
      <color attach="background" args={['#080d14']} />
      <fog attach="fog" args={['#080d14', 150, 300]} />
      <Scene />
    </Canvas>
  );
}


