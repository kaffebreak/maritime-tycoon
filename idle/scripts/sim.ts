// Greedy bot to check pacing: buys whatever pays back fastest.
import { SHIPS } from '../src/data';
import * as G from '../src/game';

globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} } as unknown as Storage;

let s = G.newGame(Number(process.argv[2] ?? 0));
const marks: string[] = [];
const seen = new Set<string>();
const fmt = (x: number) => x.toExponential(2);
for (let t = 0; t < 3 * 3600; t++) {
  if (t < 1800) for (let k = 0; k < 4; k++) s = G.tap(s).state;
  s = G.tick(s, 1);
  for (let guard = 0; guard < 50; guard++) {
    const ips = Math.max(G.incomePerSec(s), 0.01);
    type Opt = { pay: number; cost: number; go: () => G.GameState; name: string };
    const opts: Opt[] = [];
    SHIPS.forEach((sh, i) => {
      const cost = G.shipCost(s, i);
      const gain = G.shipIncomeEach(s, i) * G.globalMult(s) * G.netIncomeMult(s);
      opts.push({ pay: cost / gain, cost, go: () => G.buyShip(s, i), name: sh.name });
      const u = G.nextShipUpgrade(s, i);
      if (u?.unlocked) {
        const g2 = s.ships[i] * G.shipIncomeEach(s, i) * G.globalMult(s) * G.netIncomeMult(s);
        opts.push({ pay: u.cost / Math.max(g2, 1e-9), cost: u.cost, go: () => G.buyShipUpgrade(s, i), name: u.name });
      }
    });
    for (const u of G.availableGlobalUpgrades(s)) {
      let gain = ips * 0.3;
      if (u.effect.type === 'income') gain = ips * (u.effect.mult - 1);
      if (u.effect.type === 'tap') gain = t < 1800 ? G.tapValue(s) * 4 * (u.effect.mult - 1) : 0;
      opts.push({ pay: u.cost / Math.max(gain, 1e-9), cost: u.cost, go: () => G.buyGlobalUpgrade(s, u.id), name: u.name });
    }
    opts.sort((a, b) => a.pay - b.pay);
    const best = opts[0];
    if (s.cash < best.cost) break;
    s = best.go();
  }
  SHIPS.forEach((sh, i) => {
    if (s.ships[i] > 0 && !seen.has(sh.id)) { seen.add(sh.id); marks.push(`${(t / 60).toFixed(1)}分 初${sh.name}`); }
  });
  if (t % 600 === 0) marks.push(`${t / 60}分 ips=${fmt(G.incomePerSec(s))} total=${fmt(s.totalEarned)} knowhow+${G.prestigeGain(s)} ships=${s.ships.join(',')}`);
}
console.log(marks.join('\n'));
