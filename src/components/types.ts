import type { ComponentType } from 'react';
import type { PartInstance, PartReading, Snapshot } from '../engine/types';

export interface PartViewProps {
  part: PartInstance;
  selected: boolean;
  hovered: boolean;
  reading?: PartReading;
  snapshot: Snapshot | null;
  /** World positions of this part's terminals. */
  pinWorlds: Record<string, { x: number; z: number }>;
  /** World position of the group origin. */
  origin: { x: number; z: number };
  /** Table height the part sits on (breadboard top for plugged parts). */
  baseY: number;
}

export interface PartPanelProps {
  part: PartInstance;
  reading?: PartReading;
  snapshot: Snapshot | null;
}

export interface ComponentModule {
  View: ComponentType<PartViewProps>;
  Panel: ComponentType<PartPanelProps>;
}

export function localPin(
  pinWorlds: Record<string, { x: number; z: number }>,
  origin: { x: number; z: number },
  id: string,
): [number, number] | null {
  const p = pinWorlds[id];
  return p ? [p.x - origin.x, p.z - origin.z] : null;
}
