import type { WaveChunk } from '../../engine/types';
import { fmtV } from '../kit';

export interface ScopeParams {
  voltsPerDiv: number;
  timePerDiv: number;
  triggerLevel: number;
}

export function waveEnd(waves: WaveChunk[]): number {
  const last = waves[waves.length - 1];
  if (!last) return 0;
  return last.t0 + Math.max(0, last.ch1.length - 1) * last.chDt;
}

export function sampleAt(waves: WaveChunk[], channel: 1 | 2, t: number): number {
  for (let i = waves.length - 1; i >= 0; i--) {
    const w = waves[i];
    const arr = channel === 1 ? w.ch1 : w.ch2;
    if (!arr.length) continue;
    const end = w.t0 + (arr.length - 1) * w.chDt;
    if (t < w.t0 || t > end) continue;
    const idx = Math.max(0, Math.min(arr.length - 1, Math.round((t - w.t0) / w.chDt)));
    return arr[idx] ?? 0;
  }
  return 0;
}

/** Find a rising trigger crossing so the trace does not swim across the screen. */
function triggerEnd(waves: WaveChunk[], windowSec: number, level: number): number {
  const end = waveEnd(waves);
  if (!waves.length) return end;
  const from = end - windowSec * 2.5;
  let best = -Infinity;
  for (const w of waves) {
    const arr = w.ch1;
    for (let i = 1; i < arr.length; i++) {
      const t = w.t0 + i * w.chDt;
      if (t < from) continue;
      const prev = arr[i - 1] ?? 0;
      const cur = arr[i] ?? 0;
      if (prev < level && cur >= level) best = t;
    }
  }
  if (!Number.isFinite(best)) return end;
  return Math.min(end, best + windowSec * 0.35);
}

const CH1 = '#63e6be';
const CH2 = '#ffd43b';

export function drawScope(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  waves: WaveChunk[],
  p: ScopeParams,
  opts: { ch1Label?: string; ch2Label?: string } = {},
) {
  const padX = w * 0.055;
  const padY = h * 0.08;
  const plotW = w - padX * 2;
  const plotH = h - padY * 2;
  const windowSec = Math.max(1e-6, (p.timePerDiv / 1000) * 10);
  const end = triggerEnd(waves, windowSec, p.triggerLevel);
  const start = end - windowSec;

  ctx.fillStyle = '#03100c';
  ctx.fillRect(0, 0, w, h);

  // graticule
  ctx.strokeStyle = 'rgba(99, 230, 190, 0.16)';
  ctx.lineWidth = Math.max(1, h / 420);
  for (let i = 0; i <= 10; i++) {
    const x = padX + (i / 10) * plotW;
    ctx.beginPath();
    ctx.moveTo(x, padY);
    ctx.lineTo(x, padY + plotH);
    ctx.stroke();
  }
  for (let j = 0; j <= 8; j++) {
    const y = padY + (j / 8) * plotH;
    ctx.beginPath();
    ctx.moveTo(padX, y);
    ctx.lineTo(padX + plotW, y);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(99, 230, 190, 0.34)';
  ctx.lineWidth = Math.max(1.2, h / 300);
  ctx.beginPath();
  ctx.moveTo(padX + plotW / 2, padY);
  ctx.lineTo(padX + plotW / 2, padY + plotH);
  ctx.moveTo(padX, padY + plotH / 2);
  ctx.lineTo(padX + plotW, padY + plotH / 2);
  ctx.stroke();

  const vToY = (v: number) => padY + plotH / 2 - (v / p.voltsPerDiv) * (plotH / 8);
  const tToX = (t: number) => padX + ((t - start) / windowSec) * plotW;

  const trace = (channel: 1 | 2, color: string) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.6, h / 220);
    ctx.lineJoin = 'round';
    ctx.beginPath();
    let started = false;
    for (const wv of waves) {
      const arr = channel === 1 ? wv.ch1 : wv.ch2;
      if (!arr.length) continue;
      for (let i = 0; i < arr.length; i++) {
        const t = wv.t0 + i * wv.chDt;
        if (t < start || t > end) continue;
        const x = tToX(t);
        const y = vToY(arr[i] ?? 0);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
    }
    ctx.stroke();
  };

  trace(1, CH1);
  trace(2, CH2);

  // trigger marker
  ctx.strokeStyle = 'rgba(255, 107, 107, 0.8)';
  ctx.setLineDash([h / 90, h / 90]);
  ctx.lineWidth = Math.max(1, h / 420);
  const ty = vToY(p.triggerLevel);
  ctx.beginPath();
  ctx.moveTo(padX, ty);
  ctx.lineTo(padX + plotW, ty);
  ctx.stroke();
  ctx.setLineDash([]);

  // labels
  const fs = Math.max(10, Math.round(h * 0.036));
  ctx.font = `600 ${fs}px ui-monospace, Consolas, monospace`;
  ctx.textAlign = 'left';
  ctx.fillStyle = CH1;
  ctx.fillText(`CH1 ${p.voltsPerDiv.toFixed(2)} V/div`, padX + 6, padY + fs + 2);
  ctx.fillStyle = CH2;
  ctx.fillText(`CH2 ${p.voltsPerDiv.toFixed(2)} V/div`, padX + 6, padY + fs * 2.25);
  ctx.fillStyle = 'rgba(99, 230, 190, 0.8)';
  ctx.textAlign = 'right';
  ctx.fillText(`${p.timePerDiv.toFixed(2)} ms/div`, padX + plotW - 6, padY + fs + 2);
  ctx.fillStyle = 'rgba(255, 107, 107, 0.9)';
  ctx.fillText(`TRIG ${p.triggerLevel.toFixed(2)} V`, padX + plotW - 6, padY + fs * 2.25);

  const lastT = waveEnd(waves);
  const v1 = sampleAt(waves, 1, lastT);
  const v2 = sampleAt(waves, 2, lastT);
  ctx.textAlign = 'left';
  ctx.fillStyle = CH1;
  ctx.fillText(`${opts.ch1Label ?? 'CH1'} ${fmtV(v1)}`, padX + 6, padY + plotH - 6);
  ctx.fillStyle = CH2;
  ctx.textAlign = 'right';
  ctx.fillText(`${opts.ch2Label ?? 'CH2'} ${fmtV(v2)}`, padX + plotW - 6, padY + plotH - 6);

  if (!waves.length) {
    ctx.fillStyle = 'rgba(220, 245, 236, 0.6)';
    ctx.font = `600 ${Math.round(h * 0.05)}px ui-monospace, Consolas, monospace`;
    ctx.textAlign = 'center';
    ctx.fillText('NO SIGNAL', w / 2, h / 2);
  }
}
