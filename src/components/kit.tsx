import { useEffect, useMemo, useRef } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';

export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

export const fmtA = (a: number) => {
  const x = Math.abs(a);
  if (x < 1e-6) return '0.00 µA';
  if (x < 1e-3) return `${(a * 1e6).toFixed(1)} µA`;
  if (x < 1) return `${(a * 1000).toFixed(2)} mA`;
  return `${a.toFixed(3)} A`;
};
export const fmtV = (v: number) => (Math.abs(v) < 10 ? `${v.toFixed(3)} V` : `${v.toFixed(2)} V`);
export const fmtW = (p: number) => (p < 1 ? `${(p * 1000).toFixed(1)} mW` : `${p.toFixed(2)} W`);
export const fmtOhm = (r: number) => {
  if (!Number.isFinite(r)) return 'OL';
  if (r < 1000) return `${r.toFixed(1)} Ω`;
  if (r < 1e6) return `${(r / 1000).toFixed(2)} kΩ`;
  return `${(r / 1e6).toFixed(2)} MΩ`;
};

/** A canvas-backed texture for crisp, offline LCD/OLED panels. */
export function useCanvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  deps: unknown[],
) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }, [width, height]);

  useEffect(() => {
    const canvas = texture.image as HTMLCanvasElement;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    draw(ctx, canvas.width, canvas.height);
    texture.needsUpdate = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => () => texture.dispose(), [texture]);
  return texture;
}

export function Display({
  width,
  height,
  texture,
  emissive = 0.25,
  position,
  rotation,
}: {
  width: number;
  height: number;
  texture: THREE.Texture;
  emissive?: number;
  position?: [number, number, number];
  rotation?: [number, number, number];
}) {
  return (
    <mesh position={position} rotation={rotation}>
      <planeGeometry args={[width, height]} />
      <meshStandardMaterial
        map={texture}
        emissiveMap={texture}
        emissive="#ffffff"
        emissiveIntensity={emissive}
        toneMapped={false}
        roughness={0.35}
      />
    </mesh>
  );
}

/**
 * A screen-facing text label drawn into a local canvas texture.
 *
 * Unlike drei's <Html>, this never creates a second React root in the DOM.
 * On a bench with dozens of labels that mattered: Html's portal cleanup
 * called root.unmount() during the initial render, producing a storm of
 * React 19 warnings and extra DOM work on every frame.
 */
export function PartLabel({
  text,
  position,
  color = '#dbe7f3',
  size = 0.55,
  background = true,
}: {
  text: string;
  position: [number, number, number];
  color?: string;
  size?: number;
  background?: boolean;
}) {
  // Fixed texel density keeps every label crisp regardless of world size.
  const fontPx = 44;
  const padX = background ? 18 : 4;
  const w = Math.max(48, Math.ceil(text.length * fontPx * 0.58 + padX * 2));
  const h = 64;
  const texture = useCanvasTexture(
    w,
    h,
    (ctx, cw, ch) => {
      ctx.clearRect(0, 0, cw, ch);
      if (background) {
        ctx.fillStyle = 'rgba(8, 13, 20, 0.74)';
        ctx.fillRect(0, 4, cw, ch - 8);
        ctx.strokeStyle = 'rgba(140, 180, 220, 0.26)';
        ctx.lineWidth = 2;
        ctx.strokeRect(1, 5, cw - 2, ch - 10);
      }
      ctx.font = `600 ${fontPx}px ui-sans-serif, system-ui, sans-serif`;
      ctx.fillStyle = color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
      ctx.shadowBlur = 4;
      ctx.fillText(text, cw / 2, ch / 2 + 1);
    },
    [text, color, background],
  );
  const worldH = size * 1.7;
  const worldW = (w / h) * worldH;
  return (
    <sprite position={position} scale={[worldW, worldH, 1]} renderOrder={12}>
      <spriteMaterial map={texture} transparent depthWrite={false} toneMapped={false} />
    </sprite>
  );
}

/** A lead wire between two local points. */
export function Lead({
  a,
  b,
  radius = 0.055,
  color = '#c9ced6',
  metalness = 0.85,
}: {
  a: [number, number, number];
  b: [number, number, number];
  radius?: number;
  color?: string;
  metalness?: number;
}) {
  const { pos, len, quat } = useMemo(() => {
    const va = new THREE.Vector3(...a);
    const vb = new THREE.Vector3(...b);
    const mid = va.clone().add(vb).multiplyScalar(0.5);
    const dir = vb.clone().sub(va);
    const length = dir.length();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    return { pos: mid, len: Math.max(1e-4, length), quat: q };
  }, [a[0], a[1], a[2], b[0], b[1], b[2]]);
  return (
    <mesh position={pos} quaternion={quat}>
      <cylinderGeometry args={[radius, radius, len, 8]} />
      <meshStandardMaterial color={color} metalness={metalness} roughness={0.3} />
    </mesh>
  );
}

/** Interactive rotary knob. Drag vertically, or scroll. */
export function Knob({
  value,
  min,
  max,
  onChange,
  label,
  color = '#aeb7c2',
  accent = '#8fd3ff',
  radius = 0.9,
  height = 0.55,
  step = 0,
  angleRange = Math.PI * 1.5,
  onCommit,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  label?: string;
  color?: string;
  accent?: string;
  radius?: number;
  height?: number;
  step?: number;
  angleRange?: number;
  onCommit?: (v: number) => void;
}) {
  const drag = useRef<{ y: number; v: number } | null>(null);
  const t = clamp((value - min) / Math.max(1e-9, max - min), 0, 1);
  const angle = -angleRange / 2 + t * angleRange;

  const quantize = (v: number) => {
    const q = step > 0 ? Math.round(v / step) * step : v;
    return clamp(Number(q.toFixed(6)), min, max);
  };

  const down = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    e.nativeEvent.stopImmediatePropagation();
    drag.current = { y: e.clientY, v: value };
    document.body.style.cursor = 'ns-resize';
    const move = (ev: PointerEvent) => {
      if (!drag.current) return;
      const dy = drag.current.y - ev.clientY;
      const next = quantize(drag.current.v + (dy / 160) * (max - min));
      onChange(next);
    };
    const up = () => {
      drag.current = null;
      document.body.style.cursor = '';
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      onCommit?.(value);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  return (
    <group>
      {/* tick ring */}
      <mesh position={[0, -height * 0.5 + 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[radius * 1.06, radius * 1.16, 40]} />
        <meshStandardMaterial color="#3a424d" roughness={0.8} metalness={0.2} />
      </mesh>
      <mesh position={[0, height * 0.5, 0]} onPointerDown={down} onWheel={(e) => { e.stopPropagation(); onChange(quantize(value + (e.deltaY < 0 ? 1 : -1) * (step || (max - min) / 100))); }}>
        <cylinderGeometry args={[radius, radius * 1.04, height, 40]} />
        <meshStandardMaterial color={color} metalness={0.55} roughness={0.32} />
      </mesh>
      {/* knurled top */}
      <mesh position={[0, height + 0.005, 0]}>
        <cylinderGeometry args={[radius * 0.92, radius * 0.92, 0.06, 40]} />
        <meshStandardMaterial color="#7b8794" metalness={0.6} roughness={0.28} />
      </mesh>
      {/* pointer */}
      <group rotation={[0, angle, 0]}>
        <mesh position={[0, height + 0.05, radius * 0.5]}>
          <boxGeometry args={[radius * 0.16, 0.05, radius * 0.62]} />
          <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={0.6} />
        </mesh>
        <mesh position={[0, height + 0.05, -radius * 0.5]}>
          <boxGeometry args={[radius * 0.1, 0.04, radius * 0.4]} />
          <meshStandardMaterial color="#3d4652" />
        </mesh>
      </group>
      {label ? (
        <PartLabel
          text={label}
          position={[0, height + radius * 0.55, radius * 0.9]}
          color="#9fb3c8"
          size={0.42}
          background={false}
        />
      ) : null}
    </group>
  );
}

/** A small indicator lamp used for pin activity / power. */
export function Lamp({
  on,
  color = '#57e389',
  position,
  radius = 0.16,
  intensity = 2,
}: {
  on: boolean;
  color?: string;
  position?: [number, number, number];
  radius?: number;
  intensity?: number;
}) {
  return (
    <mesh position={position}>
      <sphereGeometry args={[radius, 12, 10]} />
      <meshStandardMaterial
        color={on ? color : '#2a2f36'}
        emissive={on ? color : '#000000'}
        emissiveIntensity={on ? intensity : 0}
        roughness={0.3}
        metalness={0.1}
      />
    </mesh>
  );
}

/** A metal binding post / terminal for bench instruments. */
export function Post({
  position = [0, 0, 0],
  color = '#c8a24a',
  radius = 0.28,
  height = 0.35,
}: {
  position?: [number, number, number];
  color?: string;
  radius?: number;
  height?: number;
}) {
  return (
    <group position={position}>
      <mesh position={[0, height * 0.5, 0]}>
        <cylinderGeometry args={[radius * 0.55, radius * 0.75, height, 14]} />
        <meshStandardMaterial color="#20242a" metalness={0.7} roughness={0.35} />
      </mesh>
      <mesh position={[0, height + 0.1, 0]}>
        <cylinderGeometry args={[radius, radius, 0.22, 18]} />
        <meshStandardMaterial color={color} metalness={0.85} roughness={0.22} />
      </mesh>
      <mesh position={[0, height + 0.23, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[radius * 0.62, 0.06, 8, 16]} />
        <meshStandardMaterial color="#14171c" metalness={0.4} roughness={0.5} />
      </mesh>
    </group>
  );
}

/** Resistor colour bands from the as-built value. */
export function resistorBands(ohms: number): string[] {
  const digits = Math.round(ohms).toString().replace(/0+$/, '') || '0';
  const d = digits.slice(0, 2).padEnd(2, '0');
  const mult = Math.max(0, digits.length - 2);
  const palette = ['#111111', '#7a3b1d', '#d63b2f', '#f08a24', '#f2c53d', '#4fae4a', '#2f6bd6', '#8b4fb8', '#9a9a9a', '#f5f5f5'];
  return [palette[Number(d[0]) % 10], palette[Number(d[1]) % 10], palette[Math.min(9, mult + 1)], '#c9a24a'];
}

export function useHoverCursor(active: boolean) {
  useEffect(() => {
    if (!active) return;
    document.body.style.cursor = 'pointer';
    return () => {
      document.body.style.cursor = '';
    };
  }, [active]);
}

export type Vec2 = { x: number; z: number };

export function toLocal(p: Vec2, origin: Vec2): [number, number] {
  return [p.x - origin.x, p.z - origin.z];
}

export function orientation(a: [number, number], b: [number, number]) {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  return {
    len: Math.hypot(dx, dz),
    angle: Math.atan2(dz, dx),
    cx: (a[0] + b[0]) / 2,
    cz: (a[1] + b[1]) / 2,
  };
}

/** Draw a rounded rectangle path on a 2D canvas. */
export function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}
