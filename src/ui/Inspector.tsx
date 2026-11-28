import { PARTS } from '../data/catalog';
import { REGISTRY } from '../components/registry';
import { fmtA, fmtV } from '../components/kit';
import { useApp } from '../state/store';

function BenchOverview() {
  const snapshot = useApp((s) => s.snapshot);
  const circuit = useApp((s) => s.circuit);
  const simReady = useApp((s) => s.simReady);
  const logs = useApp((s) => s.logs);
  const warnings = snapshot?.warnings ?? [];
  const parts = circuit.parts.length;
  const wires = circuit.wires.length;

  return (
    <div className="inspector-body">
      <div className="part-head">
        <div className="part-head-main">
          <div className="part-kicker">Bench overview</div>
          <h2>Nothing selected</h2>
          <div className="part-meta">
            {parts} parts · {wires} wires
          </div>
        </div>
      </div>

      <div className="overview-grid">
        <div className={`overview-stat ${simReady ? 'good' : 'warn'}`}>
          <span>Engine</span>
          <strong>{simReady ? 'running' : 'booting'}</strong>
        </div>
        <div className="overview-stat">
          <span>Sim time</span>
          <strong>{(snapshot?.simTime ?? 0).toFixed(2)} s</strong>
        </div>
        <div className="overview-stat">
          <span>AVR</span>
          <strong>{snapshot?.avr.loaded ? `${snapshot.avr.flashBytes} B` : 'no flash'}</strong>
        </div>
        <div className="overview-stat">
          <span>Supply</span>
          <strong>{fmtV(snapshot?.supply.psu?.volts ?? 0)}</strong>
        </div>
      </div>

      {warnings.length ? (
        <section className="panel-section">
          <div className="section-head">
            <h3>Bench warnings</h3>
          </div>
          <div className="warn-list">
            {warnings.slice(0, 6).map((w) => (
              <div className={`warn-row ${w.severity}`} key={w.id}>
                <span className="warn-dot" />
                <div>
                  <strong>{w.title}</strong>
                  <p>{w.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : (
        <section className="panel-section">
          <div className="section-head">
            <h3>Getting started</h3>
          </div>
          <ol className="tips">
            <li>Select a part on the bench to open its datasheet panel.</li>
            <li>Use the Wire tool: click a hole, then a terminal or another hole.</li>
            <li>Turn the supply voltage knob and watch the current dots.</li>
            <li>Click the scope or DMM to change ranges and modes.</li>
          </ol>
        </section>
      )}

      <section className="panel-section">
        <div className="section-head">
          <h3>Live readings</h3>
        </div>
        <div className="readout-grid">
          {circuit.parts
            .filter((p) => !PARTS[p.kind].bench)
            .slice(0, 6)
            .map((part) => {
              const r = snapshot?.readings[part.id];
              return (
                <div className="readout" key={part.id}>
                  <div className="readout-label">
                    {PARTS[part.kind].short} {part.id}
                  </div>
                  <div className="readout-value">{fmtA(r?.current ?? 0)}</div>
                  <div className="readout-sub">{fmtV(r?.voltage ?? 0)}</div>
                </div>
              );
            })}
        </div>
      </section>

      {logs.length ? (
        <section className="panel-section">
          <div className="section-head">
            <h3>Engine log</h3>
          </div>
          <pre className="engine-log">{logs.slice(-6).join('\n')}</pre>
        </section>
      ) : null}
    </div>
  );
}

export function Inspector() {
  const circuit = useApp((s) => s.circuit);
  const selectedId = useApp((s) => s.selectedId);
  const selectedWireId = useApp((s) => s.selectedWireId);
  const snapshot = useApp((s) => s.snapshot);
  const removePart = useApp((s) => s.removePart);
  const removeWire = useApp((s) => s.removeWire);
  const rotatePart = useApp((s) => s.rotatePart);
  const selectPart = useApp((s) => s.selectPart);

  const part = circuit.parts.find((p) => p.id === selectedId);
  const wire = circuit.wires.find((w) => w.id === selectedWireId);

  if (wire) {
    const label = (ref: typeof wire.a) => {
      if (ref.type === 'hole') return ref.hole;
      const end = circuit.parts.find((p) => p.id === ref.part);
      return end ? `${PARTS[end.kind].short} ${ref.pin}` : ref.pin;
    };
    return (
      <aside className="inspector">
        <div className="inspector-body">
          <div className="part-head">
            <div className="part-head-main">
              <div className="part-kicker">Wire</div>
              <h2>Connection</h2>
              <div className="part-meta">Click a terminal to inspect the part at either end.</div>
            </div>
          </div>
          <section className="panel-section">
            <div className="section-head">
              <h3>Endpoints</h3>
            </div>
            <div className="spec-table">
              <div className="spec-row">
                <span>A</span>
                <strong>{label(wire.a)}</strong>
              </div>
              <div className="spec-row">
                <span>B</span>
                <strong>{label(wire.b)}</strong>
              </div>
              <div className="spec-row">
                <span>Colour</span>
                <strong>
                  <span className="wire-swatch" style={{ background: wire.color }} />
                  {wire.color}
                </strong>
              </div>
            </div>
            <button className="danger-btn" onClick={() => removeWire(wire.id)}>
              Remove wire
            </button>
          </section>
        </div>
      </aside>
    );
  }

  if (!part) {
    return (
      <aside className="inspector">
        <BenchOverview />
      </aside>
    );
  }

  const spec = PARTS[part.kind];
  const mod = REGISTRY[part.kind];
  const reading = snapshot?.readings[part.id];
  const Panel = mod.Panel;

  return (
    <aside className="inspector">
      <div className="inspector-actions">
        <button className="ghost-btn" onClick={() => selectPart(null)}>
          ← Bench
        </button>
        {!spec.bench ? (
          <button className="ghost-btn" onClick={() => rotatePart(part.id)} title="Move to the other half of the board">
            Rotate
          </button>
        ) : null}
        <button className="danger-btn small" onClick={() => removePart(part.id)}>
          Delete
        </button>
      </div>
      <Panel part={part} reading={reading} snapshot={snapshot} />
    </aside>
  );
}
