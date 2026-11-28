import { Simulation } from 'eecircuit-engine';
import type { ResultType } from 'eecircuit-engine';

/**
 * Thin wrapper around ngspice (via eecircuit-engine, WASM).
 * One instance is reused for every analysis; loading a new netlist resets
 * the circuit but keeps the compiled WASM module warm.
 */
export class SpiceEngine {
  private sim = new Simulation();
  private started = false;
  lastInfo = '';
  lastError: string[] = [];

  async start() {
    if (this.started) return;
    await this.sim.start();
    this.started = true;
    this.lastInfo = this.sim.getInitInfo();
  }

  get initialized() {
    return this.started && this.sim.isInitialized();
  }

  async run(netlist: string): Promise<ResultType> {
    if (!this.started) await this.start();
    this.sim.setNetList(netlist);
    try {
      const result = await this.sim.runSim();
      this.lastInfo = this.sim.getInfo();
      this.lastError = this.sim.getError();
      return result;
    } catch (err) {
      this.lastError = this.sim.getError();
      throw err;
    }
  }

  get info() {
    return this.lastInfo;
  }

  get errors() {
    return this.lastError;
  }
}
