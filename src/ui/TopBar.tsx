import { useApp } from '../state/store';
import type { Tool } from '../state/store';

const TOOLS: { id: Tool; label: string; hint: string }[] = [
  { id: 'select', label: 'Select', hint: 'Move parts and turn knobs' },
  { id: 'wire', label: 'Wire', hint: 'Click a hole or terminal, then a second one' },
  { id: 'erase', label: 'Erase', hint: 'Click a wire to remove it' },
];

export function TopBar() {
  const running = useApp((s) => s.running);
  const setRunning = useApp((s) => s.setRunning);
  const speed = useApp((s) => s.speed);
  const setSpeed = useApp((s) => s.setSpeed);
  const tool = useApp((s) => s.tool);
  const setTool = useApp((s) => s.setTool);
  const resetBench = useApp((s) => s.resetBench);
  const setExamplesOpen = useApp((s) => s.setExamplesOpen);
  const togglePalette = useApp((s) => s.togglePalette);
  const paletteOpen = useApp((s) => s.paletteOpen);
  const simReady = useApp((s) => s.simReady);
  const snapshot = useApp((s) => s.snapshot);
  const setDock = useApp((s) => s.setDock);
  const warnings = snapshot?.warnings ?? [];

  return (
    <header className="topbar">
      <div className="brand">
        <div className="brand-mark" aria-hidden>
          <span />
          <span />
          <span />
        </div>
        <div className="brand-text">
          <strong>CircuitLab</strong>
          <em>hands-on bench</em>
        </div>
      </div>

      <div className="transport">
        <button
          className={`run-btn ${running ? 'running' : ''}`}
          onClick={() => setRunning(!running)}
          title={running ? 'Pause the simulation' : 'Run the simulation'}
        >
          <span className="run-glyph">{running ? '❚❚' : '▶'}</span>
          {running ? 'Pause' : 'Run'}
        </button>
        <button className="ghost-btn" onClick={resetBench} title="Reset the bench to the default circuit">
          ⟲ Reset
        </button>
        <label className="speed">
          <span>Speed</span>
          <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
            <option value={0.25}>0.25×</option>
            <option value={0.5}>0.5×</option>
            <option value={1}>1×</option>
            <option value={2}>2×</option>
            <option value={4}>4×</option>
          </select>
        </label>
      </div>

      <div className="tools" role="group" aria-label="Bench tool">
        {TOOLS.map((t) => (
          <button
            key={t.id}
            className={`tool-btn ${tool === t.id ? 'on' : ''}`}
            onClick={() => setTool(t.id)}
            title={t.hint}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="top-actions">
        <button className="ghost-btn" onClick={() => setExamplesOpen(true)}>
          Examples
        </button>
        <button className={`ghost-btn ${paletteOpen ? 'on' : ''}`} onClick={togglePalette}>
          Parts
        </button>
        <button
          className={`status-pill ${simReady ? 'live' : 'boot'}`}
          onClick={() => setDock(warnings.length ? 'warnings' : 'serial')}
          title="Simulation status"
        >
          <span className="status-dot" />
          {simReady ? 'ngspice · AVR live' : 'engine booting'}
        </button>
        {warnings.length ? (
          <button className="warn-pill" onClick={() => setDock('warnings')}>
            {warnings.length} warning{warnings.length === 1 ? '' : 's'}
          </button>
        ) : null}
      </div>
    </header>
  );
}
