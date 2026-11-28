import type { ComponentModule } from './types';
import type { PartKind } from '../engine/types';

import breadboard from './breadboard';
import resistor from './resistor';
import capacitor from './capacitor';
import inductor from './inductor';
import diode from './diode';
import led from './led';
import npn from './npn';
import potentiometer from './potentiometer';
import button from './button';
import battery from './battery';
import supply from './supply';
import arduino from './arduino';
import multimeter from './multimeter';
import scope from './scope';

export const REGISTRY: Record<PartKind, ComponentModule> = {
  breadboard,
  resistor,
  capacitor,
  inductor,
  diode,
  led,
  npn,
  potentiometer,
  button,
  battery,
  supply,
  arduino,
  multimeter,
  scope,
};
