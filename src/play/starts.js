// The saves to start from (P, "Start from"), so that each question of Era 1 can be tried without playing up to it. They are made
// when they're asked for, with the game's own rules: the second one really lives through a first night in which the walls went up late.
import * as rooms from './rooms.js';
import * as heat from './heat.js';
import { createBuild } from './build.js';
import { createSim } from './sim.js';
import { gift } from './goods.js';
import { giveOrder, tell, whenIs } from './era1.js';

export const HUT = { i: 4, j: -8, w: 8, d: 12, h: 4 };                 // metres from the station's store, in the free ground east of it
const AT = { bloomery: [1, 8], crusher: [1, 1], press: [5, 5], assembler: [4, 1] };

// Foundations and one of each machine, then four walls, a roof and a door. -> the building's corner and its floor, or throws with the reason
// what: 'floor', 'walls', or both
export function workshop({ G, N, build, sim, land }, { mat = 'timber', hut = HUT, what = 'floor walls' } = {}) {
  const s = G.stores[0], x = s.i + hut.i, y = s.j + hut.j, x1 = x + hut.w - 0.05, y1 = y + hut.d - 0.05, must = (plan, what) => { if (!plan?.ok) throw new Error(`${what}: ${plan?.why ?? 'no plan'}`); const ids = plan.machine ? sim.place(plan) : build.place(plan); if (!ids?.length) throw new Error(`${what}: ${ids?.said ?? 'not placed'}`); return ids; };
  const g = land.height(x + hut.w / 2, y + hut.d / 2), floor = what.includes('floor'); if (floor) must(build.plan('foundation', { x: x + 0.05, y: y + 0.05, z: g }, { x: x1, y: y1, z: g }, { mat: 'timber', lift: 0, turn: 0 }), 'foundations');
  const z = G.frames[0].z, o = { mat, height: hut.h, lift: 0, turn: 0 }; if (floor) for (const [kind, [u, v]] of Object.entries(AT)) must(build.plan(kind, { x: x + u + 0.5, y: y + v + 0.5, z }, null, { turn: 0, lift: 0 }), kind);
  if (!what.includes('walls')) return { x, y, z, ...hut }; must(build.plan('wall', { x: x + 0.05, y: y + 0.05, z }, { x: x1, y: y1, z }, o), 'walls');
  must(build.plan('roof', { x: x + 0.05, y: y + 0.05, z: z + hut.h }, { x: x1, y: y1, z: z + hut.h }, o), 'roof'); must(build.plan('door', { x: x + hut.w / 2 + 0.5, y, z: z + 0.5 }, null, o), 'door');
  return { x, y, z, ...hut };
}
function secondFurnace(game) {
  const { N, land, outdoors, ctx } = game, G = game.fresh(); let sim = null; const pay = (...a) => sim.pay(...a), give = (...a) => sim.give(...a), build = createBuild(G, N, land, { pay, give }); G.name = 'Second furnace';
  sim = createSim({ G, N, build, rooms, heat, outdoors, land, deposits: ctx?.layout?.deposits ?? [] }); gift(G, N, { timber: 900, rubiginite: 420, charcoal: 220, rod: 40 });
  const C = N.CLOCK, all = { G, N, build, sim, land }, until = (t) => { for (let i = 0; G.t < t && i < 1e5; i++) sim.advance(C.step_s); }; workshop(all, { what: 'floor' }); until(whenIs(1, 23, C)); const hut = workshop(all, { what: 'walls' }); until(whenIs(2, 7.75, C));
  const ten = N.ORDERS.findIndex((o) => o.id === 'ten'); if (G.orders.at <= ten) {                                       // the ten frames were made and sent: their thanks are here
    const o = N.ORDERS[ten]; gift(G, N, o.gift.store); for (const [k, n] of Object.entries(o.gift.crates)) G.crates[k] = (G.crates[k] ?? 0) + n; G.orders.done.push({ id: o.id, t: G.t, day: 2, met: true });
    tell(G, C, `Ten frames received. Sent with thanks: a bloomery and a press in their crates, 600 kg timber in the store. ${giveOrder(G, N, ten + 1) ?? ''}`.trim());
  }
  gift(G, N, { rubiginite: 300, charcoal: 150 }); G.undo = []; G.heat = sim.heat.save(); G.me = { x: hut.x + hut.w / 2 + 3, y: hut.y - 9, yaw: 340, pitch: -4 }; return G;
}
export const STARTS = [
  { id: 'evening', name: 'First evening', what: 'the arrival: day 1, 16:30, everything in crates', make: (game) => { const G = game.fresh(); G.name = 'First evening'; return G; } },
  { id: 'furnace', name: 'Second furnace', what: 'the next morning: a workshop at work, a second bloomery and press in their crates', make: secondFurnace },
];
