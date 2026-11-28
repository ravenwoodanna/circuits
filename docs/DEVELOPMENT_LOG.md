# Development log and decisions

This record exists so the goals and the reasoning behind them remain clear
after the code has moved on. It is based on the brief given during development,
not reconstructed from the final source alone.

## 1. The brief (what was asked for, in the user's words and intent)

> Build a browser-based Tinkercad Circuits clone with real SPICE simulation,
> Arduino emulation, a hands-on breadboard bench, interactive instruments,
> animated current, datasheet-backed tolerances/faults, and safety warnings.

The requirements, expanded during the work:

- **All simulation runs in the browser.** No backend.
- **Each component is self-contained**: its own 3D view, interactive controls,
  panel UI, and simulation on/off visuals.
- **The breadboard is a component**, not hardcoded core UI. Do **not** write
  component UI inside core UI.
- **Power-supply dials work interactively**; the multimeter and scope are
  physical bench parts with their own displays.
- **Parts derive properties, uncertainty and faults from real datasheet values.**
- **Practicality and visuals together**: current animation and fast slider
  updates.
- The user explicitly authorized the `opencode/hy4-flash-free` subagent for
  basic implementation work.
- The user expects the dev server to show the **real app**, not the Vite
  template.
- The user insists the **core and component interface be properly tested** —
  what a component must define to work in both simulation and visual space,
  not just type-checking.

Later the user noted that a browse/Chrome DevTools MCP tool is installed and
can be used to drive their Chrome sessions directly.

## 2. Technology decisions

| Decision | Choice | Why |
| --- | --- | --- |
| Build tooling | Vite 8 + React 19 + TypeScript 7 | Fast HMR, modern React |
| 3D | Three.js 0.187 + `@react-three/fiber` 9 + `@react-three/drei` 10 | Declarative scene, shared primitives |
| State | Zustand 5 | Narrow selectors, cheap updates from the engine loop |
| SPICE | `eecircuit-engine@1.9.0` (ngspice 45.2 WASM) | Embedded as a base64 data URI; no network fetch at runtime |
| AVR | `avr8js@0.21.1` | Cycle-accurate ATmega328P emulation |
| Compiler | `@horang-corp/avr-gcc-wasm@0.2.0` | Real `avr-gcc` in the browser; assets served from `/avr/` |
| Architecture | One folder per part exporting `View`/`Panel`, registry maps `PartKind` → module | Satisfies "self-contained component" requirement |
| Instruments | PSU, DMM, scope, Uno and breadboard are bench parts | Satisfies "physical bench" requirement |

## 3. Co-simulation and modelling decisions

- AVR runs ahead of analog time; 50 ms ngspice chunks at 25 µs steps, driven
  by PWL pin sources with state carried across chunks.
- Arduino pins: 5 V through 25 Ω output resistance; inputs high-Z; pull-ups
  35 kΩ; 5 V rail through a 0.5 Ω resettable polyfuse.
- Default firmware is precompiled into `src/data/default.hex` so the bench is
  live before the user compiles anything (browser compilation takes ~10 s).
- Scope `timePerDiv` is interpreted in **milliseconds** with a 10-division
  window; default 100 ms/div.
- `Post.position` is optional and defaults to `[0,0,0]`.
- React StrictMode was removed during early debugging, then restored after the
  real freeze causes were fixed and verified clean.
- `ContactShadows` must stay `resolution={256} frames={1}`.

## 4. Debugging history (root causes, not guesses)

1. **Vite template on the dev server** — replaced the scaffolded app with the
   real bench shell.
2. **`ContactShadows` at 1024² with unlimited frames** — repeatedly rendered a
   large shadow pass and stalled the main thread. Reduced to 256² one-shot;
   minimal R3F Canvas rendered fine, full scene then loaded.
3. **`runAvrTo` infinite loop** — when `avr.time` was within one CPU cycle of
   the target, `runTo()` rounded down and made no progress, so the outer
   `while` never advanced. Added `before` check and a 1000-iteration guard.
   An isolated engine test then completed 20/20 steps at ~35 ms each (init
   ~473 ms).
4. **Analyzer false positives** — the second, unconnected Uno GND pin was
   counted as a separate ground, and every unused input was called floating.
   Ground check now requires a wired multi-terminal net; floating-input only
   warns when a pin is wired to an open hole with no component.
5. **LED "no series resistor" false fault** — the default circuit measures LED
   current through the DMM, which sits between the LED and the 220 Ω resistor.
   The check now looks through an in-series DMM.
6. **36 React console errors on every fresh load** — the stack pointed into
   drei's `<Html>`: its portal cleanup calls `root.unmount()` during render.
   Replaced both `Html` uses with canvas-textured sprites. Fresh load: 0 errors.
   StrictMode restored and re-verified with 0 errors.
7. **HMR-era noise** — "Attempted to synchronously unmount a root while React
   was already rendering" appeared after file edits; the underlying cause was
   item 6, not Vite itself. Temporary `window.__app` diagnostics and the
   `engine-test.html` page were removed before finishing.

Other constraints discovered along the way, kept as comments in code:

- Generated netlist comments must remain ASCII — a non-ASCII em dash hung
  ngspice under vitest.
- `TerminalRef.hole` is fully qualified (`boardId:suffix`); never prefix twice.
- `getVar()` accepts both wrapped and unwrapped ngspice device-current names.
- Moving cursor-related helpers out of `Workbench.tsx` into `ui/geometry.ts`
  and scope drawing into `components/scope/draw.ts` fixed Fast Refresh
  remounting the whole bench.

## 5. Tests added for the interface (explicit user request)

`src/components/__tests__/interface.test.ts` verifies, at runtime:

- registry covers all 14 `PartKind`s and each module exports `View` and `Panel`;
- catalogue and palette cover the same kinds;
- every part has unique non-empty pins, correct bench offsets or width, and
  complete in-range parameter defaults;
- every pin resolves to a world position (bench post or breadboard hole), and
  an unknown pin resolves to `null`.

That test caught a genuine bug: `benchPinWorld()` used to fall back to the part
origin for an unknown pin. It now returns `null`, and callers handle it.

## 6. Verification performed

- `npx tsc --noEmit -p tsconfig.app.json` — clean.
- `npx vitest run` — 9/9 tests passing (5 engine + 4 interface).
- `npm run build` — succeeds.
- Fresh-load browser check — `ngspice · AVR live`, 0 console errors, 0 warnings,
  LED ≈ 13.8 mA, base 4.06 mA, A0 ≈ 2.50 V, PSU ≈ 5.004 V, DMM in series.
- Scripted browser interactions — Pause/Run, speed selector, Wire/Select tools,
  PSU voltage 5.005 V → 7.007 V via its panel, DMM panel, scope 2D canvas
  drawing real pixels, 48 wave chunks, live serial output, and Compile & flash
  (8366 B in ~10.4 s).
- Screenshot of the real 3D bench (breadboard, Uno, PSU, DMM, scope, wires and
  live readings) confirmed the shell was not a placeholder.
