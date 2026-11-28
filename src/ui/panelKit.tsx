import type { ReactNode } from 'react';
import type { PartInstance, PartReading, Snapshot } from '../engine/types';
import { PARTS } from '../data/catalog';
import { fmtA, fmtV, fmtW } from '../components/kit';

export function PanelShell({
  part,
  children,
  badge,
}: {
  part: PartInstance;
  children: ReactNode;
  badge?: string;
}) {
  const spec = PARTS[part.kind];
  return (
    <div className="inspector-body">
      <div className="part-head">
        <div className="part-head-main">
          <div className="part-kicker">{spec.category}</div>
          <h2>{spec.name}</h2>
          <div className="part-meta">
            {spec.manufacturer} · {spec.partNumber}
            {badge ? <span className="badge">{badge}</span> : null}
          </div>
        </div>
        <a className="datasheet" href={spec.datasheet} target="_blank" rel="noreferrer">
          Datasheet ↗
        </a>
      </div>
      <p className="part-desc">{spec.description}</p>
      {children}
    </div>
  );
}

export function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="panel-section">
      <div className="section-head">
        <h3>{title}</h3>
        {right}
      </div>
      {children}
    </section>
  );
}

export function ParamSlider({
  label,
  value,
  min,
  max,
  step,
  unit,
  onChange,
  format,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  onChange: (v: number) => void;
  format?: (v: number) => string;
}) {
  return (
    <label className="param">
      <div className="param-top">
        <span>{label}</span>
        <strong>{format ? format(value) : `${value}${unit ? ` ${unit}` : ''}`}</strong>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}

export function Readout({
  label,
  value,
  tone,
  sub,
}: {
  label: string;
  value: string;
  tone?: 'good' | 'warn' | 'fault' | 'muted';
  sub?: string;
}) {
  return (
    <div className={`readout ${tone ?? ''}`}>
      <div className="readout-label">{label}</div>
      <div className="readout-value">{value}</div>
      {sub ? <div className="readout-sub">{sub}</div> : null}
    </div>
  );
}

export function ReadingGrid({ reading }: { reading?: PartReading }) {
  if (!reading) {
    return <div className="empty-note">No live reading — connect the part and press Run.</div>;
  }
  const load = reading.load;
  const tone = load > 1.05 ? 'fault' : load > 0.8 ? 'warn' : 'good';
  return (
    <>
      <div className="readout-grid">
        <Readout label="Current" value={fmtA(reading.current)} tone="muted" />
        <Readout label="Voltage" value={fmtV(reading.voltage)} tone="muted" />
        <Readout label="Power" value={fmtW(reading.power)} tone={tone} />
        <Readout label="Rating" value={`${Math.round(load * 100)} %`} tone={tone} />
      </div>
      <div className="loadbar" title="Datasheet-relative utilisation">
        <div
          className={`loadbar-fill ${load > 1.05 ? 'fault' : load > 0.8 ? 'warn' : 'good'}`}
          style={{ width: `${Math.min(100, Math.max(0, load * 100))}%` }}
        />
        <div className="loadbar-mark" style={{ left: '100%' }} />
      </div>
    </>
  );
}

export function Specs({ part }: { part: PartInstance }) {
  const spec = PARTS[part.kind];
  return (
    <div className="spec-table">
      {spec.specs.map((s) => (
        <div className="spec-row" key={s.label}>
          <span>{s.label}</span>
          <strong>
            {s.value}
            {s.note ? <em>{s.note}</em> : null}
          </strong>
        </div>
      ))}
    </div>
  );
}

export function PartWarnings({ part, snapshot }: { part: PartInstance; snapshot: Snapshot | null }) {
  const warnings = (snapshot?.warnings ?? []).filter((w) => w.partId === part.id);
  if (!warnings.length) return null;
  return (
    <Section title="Bench warnings">
      <div className="warn-list">
        {warnings.map((w) => (
          <div className={`warn-row ${w.severity}`} key={w.id}>
            <span className="warn-dot" />
            <div>
              <strong>{w.title}</strong>
              <p>{w.detail}</p>
            </div>
          </div>
        ))}
      </div>
    </Section>
  );
}

export function DataNote({ children }: { children: ReactNode }) {
  return <div className="data-note">{children}</div>;
}
