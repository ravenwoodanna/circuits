declare module '@horang-corp/avr-gcc-wasm' {
  export interface CompileOptions {
    source?: string;
    sensors?: string[];
    assetsBase?: string | URL;
  }

  export interface BuildResult {
    hex: string;
    flashBytes: number;
    fitsTarget?: boolean;
    timings?: Record<string, number>;
  }

  export function compile(options?: CompileOptions): Promise<BuildResult>;
  export function buildFirmware(options?: CompileOptions): Promise<BuildResult>;
  export function setAssetsBase(base: string | URL): void;
  export const SENSOR: Record<string, string>;
}
