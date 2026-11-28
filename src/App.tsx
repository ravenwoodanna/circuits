import { useEffect } from 'react';
import './App.css';
import { Workbench } from './ui/Workbench';
import { TopBar } from './ui/TopBar';
import { Palette } from './ui/Palette';
import { Inspector } from './ui/Inspector';
import { Dock } from './ui/Dock';
import { useSimulation } from './sim/engineHost';
import { useApp } from './state/store';
import { EXAMPLES } from './data/examples';
import { PARTS } from './data/catalog';

function BenchHud() {
  const tool = useApp((s) => s.tool);
  const selectedId = useApp((s) => s.selectedId);
  const circuit = useApp((s) => s.circuit);
  const snapshot = useApp((s) => s.snapshot);
  const wireStart = useApp((s) => s.wireStart);
  const selected = circuit.parts.find((p) => p.id === selectedId);

  const hint =
    tool === 'wire'
      ? wireStart
        ? 'Now click the second hole or terminal.'
        : 'Click a breadboard hole or instrument terminal to start a wire.'
      : tool === 'erase'
        ? 'Click a wire to remove it.'
        : selected
          ? `${PARTS[selected.kind].name} — drag to move, use its panel to tune it.`
          : 'Drag parts to move them. Click a part to open its datasheet panel.';

  return (
    <div className="bench-hud">
      <div className="hud-hint">{hint}</div>
      <div className="hud-meta">
        <span>{(snapshot?.simTime ?? 0).toFixed(2)} s sim</span>
        <span>{snapshot?.avr.loaded ? `AVR ${snapshot.avr.flashBytes} B` : 'AVR idle'}</span>
        <span>orbit: drag · zoom: wheel</span>
      </div>
    </div>
  );
}

function BootOverlay() {
  return (
    <div className="boot-overlay">
      <div className="boot-card">
        <div className="boot-spinner" />
        <div>
          <h2>Starting the bench</h2>
          <p>Loading ngspice 45.2 (WebAssembly), the ATmega328P emulator and the default firmware.</p>
          <div className="boot-steps">
            <span>ngspice</span>
            <span>avr8js</span>
            <span>netlist</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function ExamplesModal() {
  const setExamplesOpen = useApp((s) => s.setExamplesOpen);
  const loadExample = useApp((s) => s.loadExample);
  return (
    <div className="modal-backdrop" onClick={() => setExamplesOpen(false)}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <div className="part-kicker">Start from a known-good bench</div>
            <h2>Examples</h2>
          </div>
          <button className="ghost-btn" onClick={() => setExamplesOpen(false)}>
            Close
          </button>
        </div>
        <div className="example-grid">
          {EXAMPLES.map((ex) => (
            <button key={ex.id} className="example-card" onClick={() => loadExample(ex)}>
              <strong>{ex.name}</strong>
              <p>{ex.blurb}</p>
              <span>Load example →</span>
            </button>
          ))}
        </div>
        <p className="modal-foot">
          Loading an example resets the breadboard, wires, scope and firmware to a consistent state. Your current
          bench is replaced.
        </p>
      </div>
    </div>
  );
}

function App() {
  useSimulation();
  const paletteOpen = useApp((s) => s.paletteOpen);
  const booting = useApp((s) => s.booting);
  const simReady = useApp((s) => s.simReady);
  const examplesOpen = useApp((s) => s.examplesOpen);
  const cancelWire = useApp((s) => s.cancelWire);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancelWire();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cancelWire]);

  return (
    <div className="app-shell">
      <TopBar />
      <div className={`stage ${paletteOpen ? '' : 'palette-closed'}`}>
        {paletteOpen ? <Palette /> : null}
        <main className="bench-wrap">
          <Workbench />
          <BenchHud />
          {booting ? <BootOverlay /> : null}
          {!booting && !simReady ? (
            <div className="engine-offline">
              Simulation engine did not start. Open the warnings tab and check the engine log.
            </div>
          ) : null}
        </main>
        <Inspector />
      </div>
      <Dock />
      {examplesOpen ? <ExamplesModal /> : null}
    </div>
  );
}

export default App;
