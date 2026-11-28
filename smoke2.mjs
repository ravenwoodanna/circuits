import { Simulation } from "eecircuit-engine";
const net = `* test
V_p_psu p_psu_int 0 DC 4.9959451
R_p_psu_out p_psu_int n5 0.059092974
R_p_r1 n1 n2 220.6137
D_p_d1 n3 n4 M_p_d1
R_leak_n5 n5 0 1e9
R_leak_n1 n1 0 1e9
R_leak_n2 n2 0 1e9
R_leak_n3 n3 0 1e9
R_leak_n4 n4 0 1e9
.model M_p_d1 D(Is=4.067084e-19 N=1.8 Rs=6 Cjo=3.000000e-11 Bv=5 Ibv=10u)
.op
.save v(n5) v(n1) v(n2) v(n3) v(n4) @V_p_psu[i] @R_p_r1[i] @D_p_d1[id]
.options reltol=0.001 abstol=1e-12 vntol=1e-6 gmin=1e-12
.end
`;
const sim = new Simulation();
await sim.start();
sim.setNetList(net);
const t=Date.now();
const r = await sim.runSim();
console.log("ran in", Date.now()-t, r.data.map(d=>d.name));
console.log("err", sim.getError());
