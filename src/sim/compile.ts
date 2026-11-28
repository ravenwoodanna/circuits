import { compile } from '@horang-corp/avr-gcc-wasm';

export interface CompileResult {
  hex: string;
  flashBytes: number;
  fitsTarget: boolean;
  ms: number;
}

/**
 * Compile an Arduino sketch entirely in the browser. The compiler assets are
 * served from /avr/ (copied from @horang-corp/avr-gcc-wasm).
 */
export async function compileSketch(source: string): Promise<CompileResult> {
  const started = performance.now();
  const result = await compile({
    source,
    assetsBase: new URL('/avr/', window.location.origin).toString(),
  });
  return {
    hex: result.hex,
    flashBytes: result.flashBytes,
    fitsTarget: result.fitsTarget !== false,
    ms: performance.now() - started,
  };
}
