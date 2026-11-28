# CircuitLab — hands-on browser circuits bench

A browser-based Tinkercad-style circuits bench with **real SPICE simulation**
(ngspice 45.2 compiled to WebAssembly), **cycle-accurate Arduino emulation**
(avr8js), a hands-on breadboard, physical instruments, animated current and
datasheet-backed part models.

Everything runs in the browser. There is no simulation server and no backend.

## Run it

```bash
npm install
npm run dev            # http://127.0.0.1:5173
npm test               # vitest: engine + component-interface tests
npm run typecheck      # tsc --noEmit -p tsconfig.app.json
npm run build          # production bundle in dist/
```

The default bench is powered on as soon as the page loads: a 5 V bench supply,
an Arduino Uno running a precompiled blink/pot sketch, an LED driven through a
220 Ω resistor by a 2N3904, a DMM in series with the LED, and a scope on the
base/D13 node. A firmware compiler is available in the Code dock; the default
firmware is preflashed so the bench is interactive before compiling anything.

## Design goals (the brief this project was built to)

These were the requirements the project was started with, kept here so the
intent stays legible:

1. **All simulation in the browser.** No remote solve step, no server-side
   state. ngspice is embedded in `eecircuit-engine` as a WASM data URI; the
   AVR runs in `avr8js`; Arduino compilation uses `@horang-corp/avr-gcc-wasm`.
2. **Every component is self-contained.** A part owns its 3D view, its
   interactive controls, its inspector/panel UI, and its on/off simulation
   visuals. The core UI must not contain any component-specific UI.
3. **The breadboard is a component, not hardcoded core UI.** It supplies its
   own hole grid, hole grouping and plug-in mapping; connectivity is solved
   generically in the engine.
4. **The bench is physical.** Supply dials are interactive; the multimeter and
   oscilloscope are bench instruments with their own displays and controls.
5. **Parts are real devices.** Values, uncertainty/tolerance and failure
   modes come from datasheets (Yageo CFR-25, Kingbright WP7113SRD, onsemi
   2N3904, KEMET X7R, Bourns, Vishay 1N4148, Fluke 87V-class DMM, Rigol
   DS1054Z-class scope, Korad KA3005P-style PSU, Duracell MN1604).
6. **Practicality and visuals together.** Current animation is driven by
   solved branch currents; parameter sliders update the simulation quickly.
7. **The component interface must be tested, not just type-checked.** There is
   an explicit contract test that asserts what a component must define to work
   in *both* simulation space and visual space.

## Architecture at a glance

```
src/
  data/          catalogue, examples, precompiled default firmware
  engine/        types, topology, netlist, SPICE, AVR, measurements,
                 warnings/failure model, co-simulation loop
  sim/           React <-> engine host, browser firmware compiler
  state/         Zustand store (circuit, tools, selections, snapshots, waves)
  components/    one self-contained folder per part: View + Panel
                 + shared kit, breadboard model, registry
  ui/            generic shell only: Workbench (R3F scene), Palette,
                 Inspector, Dock, TopBar, panel primitives, geometry helpers
```

Key ideas, in one line each:

- **Data → engine:** `catalog.ts` pins/params/limits → `topology.ts` union-find
  of holes, pins and wires → `netlist.ts` ASCII ngspice deck → `spice.ts`.
- **Engine → UI:** `bench.ts` emits `Snapshot` (~30 fps), `WaveChunk` and
  serial text into the store; R3F reads those for instruments, lamps and
  animated current.
- **AVR ↔ SPICE:** the AVR is run ahead of analog time; digital output changes
  become PWL voltage sources in the next ngspice chunk; ADC inputs read the
  last solved node voltages.
- **Breadboard:** a real component whose `model.ts` maps part pins to hole ids
  and hole ids to world coordinates; no core file knows about hole 31:a.

Full detail is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Documentation

- [Architecture](docs/ARCHITECTURE.md) — layers, data flow, co-simulation,
  component contract, testing strategy.
- [Development log and decisions](docs/DEVELOPMENT_LOG.md) — everything in
  the brief, design decisions, debugging history and verification results.
- [Known gaps](docs/KNOWN_GAPS.md) — what is deliberately simplified or not
  implemented yet.

## Status

Working and verified: clean fresh load (0 console errors) with ngspice + AVR
live, 9/9 tests passing, production build succeeding, and browser-checked
Pause/Run, speed, tools, part panels, supply knob, DMM/scope panels, waveform
rendering, serial output, and in-browser Compile & flash.

This is a simulation **bench**, not an EDA tool: there is no schematic editor,
PCB layout or netlist export. See [Known gaps](docs/KNOWN_GAPS.md).
