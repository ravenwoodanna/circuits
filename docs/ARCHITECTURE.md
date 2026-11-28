# Architecture

This document describes how CircuitLab is put together and, importantly, the
**contract a component must satisfy** to participate in both simulation and
visual space.

## 1. Layers

| Layer | Location | Responsibility |
| --- | --- | --- |
| Data | `src/data/` | Datasheet-backed catalogue (`catalog.ts`), known-good starting circuits (`examples.ts`), precompiled default firmware (`default.hex`) |
| Engine | `src/engine/` | Shared types, generic connectivity, ngspice netlist generation, WASM solver, AVR runtime, measurements, warnings, damage model, co-simulation loop |
| Sim host | `src/sim/` | One `BenchEngine` singleton per page, `requestAnimationFrame` driver, in-browser firmware compiler |
| State | `src/state/store.ts` | Zustand store: circuit, tools, selection, dock, snapshots, wave history, serial, logs, firmware |
| Components | `src/components/` | One folder per part, each exporting `View` and `Panel`; shared 3D kit; breadboard model; registry |
| Generic UI | `src/ui/` | Shell, R3F scene, palette, inspector, dock, top bar, panel primitives, pin-world geometry helpers |

The separation matters: **`src/ui/` contains no component-specific UI**. The
palette lists catalogue entries, the inspector renders `REGISTRY[kind].Panel`,
and the workbench renders `REGISTRY[kind].View`. Adding a part means adding a
catalogue entry and a component folder — not editing the shell.

## 2. Data model

`Circuit` is deliberately serialisable and small:

- `parts: PartInstance[]` — id, kind, breadboard `col`/`row`/`boardId` **or**
  bench `{x,z}`, editable `params`, deterministic `seed`, optional `damage`.
- `wires: Wire[]` — endpoints are `TerminalRef`s: either
  `{type:'pin', part, pin}` or `{type:'hole', board, hole}`.
- `version` — schema version for saved projects.

`PartSpec` in `catalog.ts` is the datasheet-facing description: pins, editable
parameters with ranges/defaults, spec table, absolute maximum ratings, colours
and optional bench dimensions. It is the single source of truth consumed by
the palette, the netlist builder, the inspector and the interface test.

## 3. Engine pipeline

### 3.1 Connectivity (`topology.ts`)

A union-find solver combines:

- breadboard terminal strips (columns a–e and f–j separately, in groups of 5),
- the four power rails,
- component pins mapped into holes by `partPinHoles()`,
- explicit wires.

The result is a set of electrical nets plus `partPins`, `netTerminals` and
hole-level groups. `holeWorld()` converts a fully-qualified hole id
(`bb1:t:31:a`) to world coordinates; the board component owns this mapping.

### 3.2 As-built values (`models.ts`)

Each part's nominal value is sampled inside its datasheet tolerance using a
deterministic PRNG seeded by `PartInstance.seed`. So a "220 Ω ±5 %" resistor
has one stable actual value for the life of that part; the LED Vf is binned,
the 2N3904 hFE is drawn from its 100–300 bin, X7R loses capacitance with bias,
the supply is ±0.5 %, and so on. This is what makes the readings differ from
ideal textbook values (5.004 V from a 5 V setting, 13.8 mA LED current, etc.).

### 3.3 Netlist (`netlist.ts`)

Generates an ASCII ngspice deck. Notable device models:

- resistor/cap/inductor/diode/LED/NPN with datasheet-derived parameters,
- potentiometer as a divider with wiper resistance,
- button as a near-open/0.1 Ω switch,
- supply with output resistance and current limiting; battery with internal
  resistance,
- DMM as a real shunt / 10 MΩ input / source for ohm and diode modes,
- scope probes as 1 MΩ ∥ 18 pF to ground,
- Arduino digital and analog pins as voltage sources through 25 Ω output
  resistance; inputs high-Z, pull-ups as 35 kΩ; 5 V through a 0.5 Ω polyfuse.

Pin events from the AVR become PWL sources in each transient chunk.

> Netlist comments must stay ASCII. A non-ASCII em dash in a generated comment
> was observed to hang ngspice under vitest.

### 3.4 Solver and co-simulation (`spice.ts`, `bench.ts`, `avr.ts`)

Constants in `bench.ts`:

```
CHUNK          = 0.05 s    analog time per ngspice run
STEP           = 25 µs     ngspice maximum timestep
BUFFER         = 0.12 s    solved-ahead waveform buffer
DECIMATE       = 8         200 µs stored point spacing
SCOPE_DECIMATE = 2         50 µs scope resolution
MAX_CHUNKS     = 90        ~4.5 s of history
```

Each rAF tick advances simulated playback. The AVR is run **~120 ms ahead** of
analog playback; the most recent solved node voltages are fed into the ADC,
and new pin transitions are written as PWL drivers into the next 50 ms analog
chunk. ngspice state (node voltages at the chunk boundary) is carried forward
so DMM/scope traces are continuous across chunks.

This is a practical co-simulation, not a cycle-synchronous hardware simulator:
digital edges are resolved at the granularity of the next analog chunk, and
the 25 µs timestep sets the analog resolution.

### 3.5 Readings, warnings and damage (`measure.ts`, `analysis.ts`)

- `computeReadings()` extracts branch currents, node voltages, power and
  datasheet-relative `load` for every part, plus meter readings and pin
  currents. ngspice device currents use `i(@r1[i])`, `i(@d1[id])`,
  `i(@q1[ic])`; `getVar()` accepts wrapped and unwrapped names.
- `analyze()` is a heuristic "magic smoke" rulebook: missing grounds, floating
  probe/meter connections, overcurrent/overpower/overvoltage, missing base
  resistor, LED without a series resistor, Arduino pin and total current,
  floating inputs, damaged parts.
- `evaluateStress()` accumulates time above rating and permanently fails parts
  as `open`, `short`, `burnt` or `trip`, with a per-kind threshold and failure
  mode.

Warnings are advisory heuristics, not a correctness proof of the netlist.

## 4. React ↔ engine boundary (`sim/engineHost.ts`)

- A single `BenchEngine` instance is created lazily. It survives React
  StrictMode's double mount and HMR.
- `boot()` loads the current circuit and hex once, then flips `simReady`.
- One rAF loop calls `e.step(dt)` with `dt` clamped to 50 ms, skipping frames
  while the engine is busy.
- **Structural** changes (add/remove part, wire) bump `structRev` and trigger
  `withIdle()` → `e.load()`. **Parameter** changes bump `paramRev` and are
  debounced 35 ms before `e.update()` to keep sliders fast. Firmware changes
  call `e.loadHex()`.
- Engine callbacks push `Snapshot`, `WaveChunk`, serial text and log lines into
  the Zustand store; views subscribe narrowly with selectors.

## 5. Component contract

A component is a folder under `src/components/<name>/` exporting a default
`ComponentModule` (`View` + `Panel`), declared in `registry.tsx` and catalogued
in `catalog.ts`.

### 5.1 What a component must define

**Simulation space**

- A `PartKind` key present in `PARTS`, `PALETTE` and `REGISTRY`.
- A `PartSpec` with at least one uniquely-identified pin (breadboard has none),
  labels, editable params with valid min/max/step/default, datasheet metadata
  and absolute-maximum ratings used by the warning/failure model.
- Pins must be reachable by the netlist builder: `dc`/`dr` offsets for
  through-hole parts, `bx`/`bz` offsets for bench parts.
- Deterministic use of `params` + `seed` so the as-built value is stable.

**Visual space**

- `View: ComponentType<PartViewProps>` — renders the part in the R3F scene.
  Props include the instance, selection/hover, reading, snapshot, world-space
  `pinWorlds`, `origin` and `baseY`.
- `Panel: ComponentType<PartPanelProps>` — renders the inspector contents from
  the same part/reading/snapshot.
- Every pin must resolve to a world position: bench posts via `benchPinWorld`,
  plugged pins via breadboard holes via `terminalWorld`. These helpers live in
  `src/ui/geometry.ts` so Fast Refresh can swap them without remounting the
  whole workbench.
- Interactive controls (knobs, sliders, buttons) call store actions such as
  `setParam`; the same action drives the engine update path.

`localPin()` converts a world pin position into a part-local `[x,z]` offset for
placing terminal posts and labels.

### 5.2 Shared kit

`src/components/kit.tsx` provides `Display`, `Knob`, `Lamp`, `Post`, `Lead`,
`PartLabel`, formatting helpers and `useCanvasTexture`. `panelKit.tsx` provides
the matching panel primitives (`Section`, `Readout`, `ParamSlider`, `Specs`,
`PartWarnings`, `DataNote`).

`PartLabel` and knob captions are canvas-textured **sprites**, not DOM overlays:
a bench can have dozens of labels, and drei's `<Html>` created a second React
root per label whose cleanup called `root.unmount()` during render (36 React 19
warnings on load). Sprites are local, cheap and face the camera automatically.

### 5.3 Breadboard as a component

`components/breadboard/model.ts` owns `COLS`, `ROWS`, rail definitions, hole
parsing/formatting, `holeGroup()`, `holeWorld()`, `nearestHoleLocal()` and
`partPinHoles()`. The engine imports this model for topology; the view imports
it for the 830 instanced holes; `Workbench` uses it for hit-testing. A
`TerminalRef.hole` is fully qualified (`bb1:t:10:a`) — do not double-prefix it.

## 6. Testing strategy

`src/engine/__tests__/engine.test.ts` checks real ngspice operating points
(resistor + LED current, missing base resistor warning, LED without resistor),
the AVR blink hex, and the full bench engine snapshot.

`src/components/__tests__/interface.test.ts` is the **contract test** the brief
asked for. It asserts that:

- the registry covers every `PartKind` and each module exports `View`/`Panel`,
- the catalogue and palette cover the same kinds,
- every part has unique, non-empty pins and complete, in-range param defaults,
- bench pins carry `bx`/`bz`, through-hole pins map to real holes, and
  **every pin resolves to a world position**,
- an unknown pin resolves to `null` rather than a made-up position.

This is intentionally more than a type-check: a part that looks valid to
TypeScript but cannot be wired or drawn fails the test.

## 7. Performance decisions learned the hard way

- `ContactShadows` must stay `resolution={256} frames={1}`. At 1024² with
  unlimited frames it stalls the main thread so badly the page appears hung.
- `BenchEngine.runAvrTo()` breaks when `avr.time <= before` — `runTo()` works in
  whole CPU cycles and cannot advance when the remaining gap is smaller than
  one cycle; without the guard the loop spins forever.
- Simulation updates are suspended while structural engine reloads are in
  flight (`withIdle`), and parameter updates are debounced rather than applied
  synchronously per slider event.
- Scope `timePerDiv` is in **milliseconds**; the visible window is 10 divisions.

## 8. Verification tooling

The browser was exercised with a small Chrome DevTools Protocol harness
(thrown away after use, not committed): fresh-load console capture, stack
capture for React warnings, and scripted interaction checks reading the Zustand
store. This is how the HMR noise was distinguished from real render-time
errors, and how Compile & flash was timed at ~10.4 s for 8366 B.

The `browse` tool is available in this environment and can attach to the
user's Chrome (Chrome DevTools MCP via `chrome-devtools-mcp@latest
--autoConnect` is another option). Headless CDP was used for repeatable runs.
