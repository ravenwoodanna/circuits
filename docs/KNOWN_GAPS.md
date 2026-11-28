# Known gaps

This is an honest list of what is simplified, missing or rough. Each item says
what the current behaviour is and what a fix would involve. Nothing here is a
secret — the goal is to keep the scope of the bench clear.

## Simulation fidelity

1. **Co-simulation is chunked, not cycle-synchronous.** The AVR is run ~120 ms
   ahead and digital edges become PWL sources in the next 50 ms ngspice chunk.
   Very short pulses can be missed or time-shifted relative to the analog
   solution. A fix would need event-driven co-simulation or much smaller
   chunks, at a significant CPU cost.
2. **Device models are compact, not full SPICE models.** LEDs use a datasheet
   Vf/bin plus a dynamic resistance, the 2N3904 uses a β/VBE model with
   saturation, X7R bias derating and inductor saturation are simplified.
   Reverse recovery, temperature-dependent SPICE parameters and breakdown
   behaviour mentioned in the catalogue text are **not** actually simulated.
3. **Only operating-point and transient analyses exist.** No AC sweep, noise,
   distortion or Fourier analysis despite the scope/spec language.
4. **One Arduino per circuit.** `netlist.ts` records a single `arduinoId`;
   `measure.ts` and `analysis.ts` assume it. Adding a second Uno requires
   reworking those paths.
5. **Jumper wires are ideal.** Breadboard contact resistance is modelled; the
   wires themselves have no resistance, inductance or crosstalk.
6. **Damage model is a time-above-rating heuristic.** `evaluateStress()`
   accumulates overload time and switches a part to `open`/`short`/`burnt`/
   `trip`. There is no package thermal resistance, no junction-temperature
   trajectory, and damage cannot be undone without resetting the bench.
7. **Warnings are heuristics, not proofs.** They are deliberately conservative
   to avoid false alarms on normal benches; unusual topologies can produce a
   false positive or miss a real hazard. The series-resistor check, for
   example, understands an in-series DMM but not an arbitrary chain of
   passives.

## Instruments

8. **Scope has two modelled channels** (`ch1`, `ch2`) even though the catalogue
   describes a 4-channel Rigol-class instrument.
9. **Trigger is simple.** `drawScope()` searches for a rising crossing on CH1;
   `triggerChannel` exists in `ScopeChannelConfig` but is not used. No falling
   edge, pulse-width or advanced trigger modes.
10. **DMM AC voltage uses the DC path.** The netlist treats `dcv` and `acv`
    with the same 10 MΩ input; there is no real RMS-to-DC conversion.
11. **Scope/ground clip loading is modelled as a fixed 1 MΩ ∥ 18 pF to the
    ground net,** which is realistic, but probe compensation and bandwidth-
    limiting are not.

## Editor and UX

12. **No persistence.** There is no save/load, localStorage or IndexedDB;
    `Circuit.version` exists but nothing serialises projects. A reload loses
    the current bench unless it is one of the examples.
13. **No undo/redo.** Structural edits and parameter changes are immediate;
    Reset or loading an example is the only way back.
14. **No drag-from-palette onto the board.** Parts are added with the `+`
    button and then dragged/positioned on the bench or breadboard.
15. **Multiple breadboards are not fully supported.** `terminalWorld()`
    resolves plugged pins against the first breadboard it finds; connectivity
    itself handles board ids, but the view/geometry path assumes one board.
16. **No schematic or PCB view.** This is a bench simulator, not an EDA tool;
    there is no netlist import/export either.
17. **Touch/mobile interaction is not tuned.** Pointer-based dragging, wheel
    zoom and the dense instrument panels are designed for a desktop mouse.
18. **WebGL is required.** There is no 2D fallback if WebGL is unavailable or
    the GPU is software-rendered and too slow.

## Performance and delivery

19. **Large production bundle.** `npm run build` emits ~21.6 MB of JS plus the
    ~13.8 MB compiler WASM asset. ngspice and the compiler dominate. Code
    splitting / lazy loading the compiler would reduce initial load.
20. **In-browser compilation takes ~10 s** for the default sketch. It is
    asynchronous, but there is no caching across reloads; the preflashed
    default firmware is what makes the first run feel instant.
21. **The engine runs on the main thread.** ngspice chunks are ~35 ms each in
    verification, which is acceptable but can cause dropped frames on slower
    machines. Moving the engine into a Web Worker with transferable wave
    buffers would help.

## Testing and CI

22. **No CI workflow.** Verification is manual/local: `npm run typecheck`,
    `npm test`, `npm run build`, plus scripted browser checks using a temporary
    Chrome DevTools Protocol harness (not committed).
23. **No component rendering or visual regression tests.** The committed tests
    cover engine behaviour and the component interface contract, but not that
    a `View` actually renders correctly or that a panel control updates the
    right parameter. Browser interaction checks were performed ad hoc.
24. **No accessibility audit.** Keyboard navigation and screen-reader support
    for the 3D bench, canvas instruments and custom sliders are unverified.

## Deliberate non-goals

- A Tinkercad-style cloud account, sharing or project gallery.
- Exact SPICE device-card parity with commercial simulators.
- Hardware-in-the-loop connection to a real Arduino or bench instrument.
