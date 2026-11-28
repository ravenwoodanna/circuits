import { useEffect, useRef, useState } from 'react';
import { useApp } from '../state/store';
import { ScopeCanvas } from '../components/scope';
import { compileSketch } from '../sim/compile';
import { fmtA, fmtV } from '../components/kit';
import type { DockTab } from '../state/store';

const TABS: { id: DockTab; label: string }[] = [
  { id: 'serial', label: 'Serial' },
  { id: 'code', label: 'Code' },
  { id: 'scope', label: 'Scope' },
  { id: 'warnings', label: 'Warnings' },
];

function SerialView() {
  const serial = useApp((s) => s.serial);
  const clearSerial = useApp((s) => s.clearSerial);
  const ref = useRef<HTMLPreElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [serial]);
  return (
    <div className="dock-pane serial-pane">
      <div className="dock-toolbar">
        <span>9600 baud · ATmega328P USART</span>
        <button className="ghost-btn small" onClick={clearSerial}>
          Clear
        </button>
      </div>
      <pre ref={ref} className="serial-out">
        {serial || 'Waiting for Serial.begin() and the first Serial.print()…'}
      </pre>
    </div>
  );
}

function CodeView() {
  const code = useApp((s) => s.code);
  const setCode = useApp((s) => s.setCode);
  const compiling = useApp((s) => s.compiling);
  const setCompiling = useApp((s) => s.setCompiling);
  const compileError = useApp((s) => s.compileError);
  const setCompileError = useApp((s) => s.setCompileError);
  const setFirmware = useApp((s) => s.setFirmware);
  const flashBytes = useApp((s) => s.flashBytes);
  const setDock = useApp((s) => s.setDock);
  const log = useApp((s) => s.log);

  const run = async () => {
    setCompiling(true);
    setCompileError(null);
    try {
      const result = await compileSketch(code);
      setFirmware(result.hex, result.flashBytes);
      log(`Compiled ${result.flashBytes} B in ${Math.round(result.ms)} ms`);
      setDock('serial');
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setCompileError(message);
      log(`Compile failed: ${message}`);
    } finally {
      setCompiling(false);
    }
  };

  return (
    <div className="dock-pane code-pane">
      <textarea
        className="code-editor"
        value={code}
        spellCheck={false}
        onChange={(e) => setCode(e.target.value)}
        aria-label="Arduino sketch"
      />
      <div className="code-side">
        <div className="code-stat">
          <span>Firmware</span>
          <strong>{flashBytes} B</strong>
        </div>
        <div className="code-stat">
          <span>Toolchain</span>
          <strong>avr-gcc WASM</strong>
        </div>
        <button className="run-btn wide" onClick={() => void run()} disabled={compiling}>
          {compiling ? 'Compiling…' : 'Compile & flash'}
        </button>
        <p className="code-hint">
          Compilation happens in a Web Worker in this browser. The default firmware is already flashed, so the
          bench works before you compile anything.
        </p>
        {compileError ? <pre className="compile-error">{compileError}</pre> : null}
      </div>
    </div>
  );
}

function ScopeDock() {
  const snapshot = useApp((s) => s.snapshot);
  const waves = useApp((s) => s.waves);
  const last = waves[waves.length - 1];
  const last1 = last?.ch1.length ? last.ch1[last.ch1.length - 1] : 0;
  const last2 = last?.ch2.length ? last.ch2[last.ch2.length - 1] : 0;
  return (
    <div className="dock-pane scope-pane">
      <div className="scope-main">
        <ScopeCanvas height={210} />
      </div>
      <div className="scope-side">
        <div className="scope-channel ch1">
          <span>CH1</span>
          <strong>{fmtV(last1)}</strong>
          <em>{snapshot?.scope.ch1Net ?? 'unconnected'}</em>
        </div>
        <div className="scope-channel ch2">
          <span>CH2</span>
          <strong>{fmtV(last2)}</strong>
          <em>{snapshot?.scope.ch2Net ?? 'unconnected'}</em>
        </div>
        <div className="scope-channel">
          <span>GND</span>
          <strong>{snapshot?.scope.gndNet ?? '—'}</strong>
          <em>{waves.length} buffered chunks</em>
        </div>
        <div className="scope-note">Probe CH1 to D13 or the base node. Adjust V/div and ms/div on the scope.</div>
      </div>
    </div>
  );
}

function WarningsView() {
  const snapshot = useApp((s) => s.snapshot);
  const warnings = snapshot?.warnings ?? [];
  const selectPart = useApp((s) => s.selectPart);
  if (!warnings.length) {
    return (
      <div className="dock-pane warnings-pane">
        <div className="empty-note">
          No warnings. The analyser watches for shorts, missing base resistors, pin overcurrent, reverse
          polarity and datasheet overstress.
        </div>
      </div>
    );
  }
  return (
    <div className="dock-pane warnings-pane">
      {warnings.map((w) => (
        <button
          key={w.id}
          className={`warning-card ${w.severity}`}
          onClick={() => {
            if (w.partId) selectPart(w.partId);
          }}
        >
          <span className="warn-dot" />
          <span>
            <strong>{w.title}</strong>
            <em>{w.detail}</em>
          </span>
          <span className="warning-code">{w.code}</span>
        </button>
      ))}
    </div>
  );
}

export function Dock() {
  const dock = useApp((s) => s.dock);
  const setDock = useApp((s) => s.setDock);
  const warnings = useApp((s) => s.snapshot?.warnings.length ?? 0);
  const [collapsed, setCollapsed] = useState(false);

  return (
    <section className={`dock ${collapsed ? 'collapsed' : ''}`}>
      <div className="dock-tabs">
        {TABS.map((t) => (
          <button
            key={t.id}
            className={`dock-tab ${dock === t.id ? 'on' : ''}`}
            onClick={() => {
              setDock(t.id);
              setCollapsed(false);
            }}
          >
            {t.label}
            {t.id === 'warnings' && warnings ? <span className="tab-badge">{warnings}</span> : null}
          </button>
        ))}
        <div className="dock-spacer" />
        <span className="dock-status">{fmtA(0).replace('0.00 µA', '')}browser ngspice · avr8js</span>
        <button className="dock-collapse" onClick={() => setCollapsed(!collapsed)} title="Collapse dock">
          {collapsed ? '▲' : '▼'}
        </button>
      </div>
      {!collapsed ? (
        <div className="dock-body">
          {dock === 'serial' ? <SerialView /> : null}
          {dock === 'code' ? <CodeView /> : null}
          {dock === 'scope' ? <ScopeDock /> : null}
          {dock === 'warnings' ? <WarningsView /> : null}
        </div>
      ) : null}
    </section>
  );
}
