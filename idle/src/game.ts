// Pure game logic. No React, no DOM, so it can be simulated in Node.
import {
  COST_GROWTH, GLOBAL_UPGRADES, SHIPS, SHIP_UPGRADE_TIERS, type Phase,
} from './data';

export type ContractMode = 'spot' | 'charter';

export interface GameState {
  version: 1;
  cash: number;
  totalEarned: number; // this run
  allTimeEarned: number;
  knowhow: number; // prestige points
  ships: number[]; // owned count per SHIPS index
  shipUpgrades: number[]; // number of tiers bought per ship
  globalUpgrades: string[];
  contract: ContractMode;
  contractLockedUntil: number; // game seconds
  charterRate: number; // rate locked in when the charter was signed
  time: number; // game seconds since this run started (market clock)
  marketNoise: number;
  marketPhase: number; // random offset so each run differs
  fuelPhase: number;
  history: number[]; // freight index samples
  boostUntil: number; // ad boost (game seconds)
  eventBoostUntil: number;
  eventBoostMult: number;
  taps: number; // containers loaded by hand
  loadCount: number; // containers on the ship at the berth
  departures: number; // ships sent off from the berth
  lastSaved: number; // wall clock ms
}

// A time charter locks a rate between today's spot and the long-run average.
export const LONG_RUN_RATE = 1.25;
export const CHARTER_LOCK = 180; // seconds
export const AD_BOOST_SECONDS = 15 * 60;
export const KNOWHOW_BONUS = 0.04; // +4% per point
export const FLEET_MILESTONE = 25; // every 25 ships of a type doubles that type
export const HISTORY_STEP = 5; // seconds per history sample
export const HISTORY_LEN = 120;

export function newGame(knowhow = 0, allTimeEarned = 0): GameState {
  return {
    version: 1,
    cash: 0,
    totalEarned: 0,
    allTimeEarned,
    knowhow,
    ships: SHIPS.map(() => 0),
    shipUpgrades: SHIPS.map(() => 0),
    globalUpgrades: [],
    contract: 'spot',
    contractLockedUntil: 0,
    charterRate: 1,
    time: 0,
    marketNoise: 0,
    marketPhase: Math.random() * 1000,
    fuelPhase: Math.random() * 1000,
    history: [],
    boostUntil: 0,
    eventBoostUntil: 0,
    eventBoostMult: 1,
    taps: 0,
    loadCount: 0,
    departures: 0,
    lastSaved: Date.now(),
  };
}

// ---- Market ----

// Freight index: a slow shipping cycle (~10 min) plus a shorter wave and noise.
export function freightIndex(s: GameState): number {
  const t = s.time + s.marketPhase;
  const v = 1.25
    + 0.75 * Math.sin((2 * Math.PI * t) / 600)
    + 0.25 * Math.sin((2 * Math.PI * t) / 170 + 1.3)
    + s.marketNoise;
  return Math.min(2.8, Math.max(0.4, v));
}

export function marketPhase(s: GameState): Phase {
  const now = freightIndex(s);
  const before = freightIndex({ ...s, time: s.time - 20 });
  const rising = now >= before;
  if (now < 0.8) return rising ? 'recovery' : 'bust';
  if (now > 1.85) return rising ? 'peak' : 'crash';
  return rising ? (now > 1.3 ? 'boom' : 'recovery') : 'crash';
}

// Bunker price index, its own cycle.
export function fuelIndex(s: GameState): number {
  const t = s.time + s.fuelPhase;
  return 1 + 0.25 * Math.sin((2 * Math.PI * t) / 420) + 0.08 * Math.sin((2 * Math.PI * t) / 97);
}

// Second-hand ship prices follow the freight market.
export function shipPriceIndex(s: GameState): number {
  return 0.55 + 0.45 * freightIndex(s);
}

export function rateIndex(s: GameState): number {
  return s.contract === 'charter' ? s.charterRate : freightIndex(s);
}

export function fuelShare(s: GameState): number {
  let share = 0.4 * fuelIndex(s);
  for (const id of s.globalUpgrades) {
    const u = GLOBAL_UPGRADES.find((g) => g.id === id);
    if (u?.effect.type === 'fuel') share *= 1 - u.effect.cut;
  }
  return share;
}

// ---- Income ----

export function globalMult(s: GameState): number {
  let m = 1 + s.knowhow * KNOWHOW_BONUS;
  for (const id of s.globalUpgrades) {
    const u = GLOBAL_UPGRADES.find((g) => g.id === id);
    if (u?.effect.type === 'income') m *= u.effect.mult;
  }
  return m;
}

export function boostMult(s: GameState): number {
  let m = 1;
  if (s.time < s.boostUntil) m *= 2;
  if (s.time < s.eventBoostUntil) m *= s.eventBoostMult;
  return m;
}

export function fleetBonusLevel(s: GameState, i: number): number {
  return Math.floor(s.ships[i] / FLEET_MILESTONE);
}

export function shipIncomeEach(s: GameState, i: number): number {
  return SHIPS[i].baseIncome * 2 ** (s.shipUpgrades[i] + fleetBonusLevel(s, i));
}

// Gross freight per second before fuel and market: what the fleet "could" earn.
export function baseIncome(s: GameState): number {
  let sum = 0;
  for (let i = 0; i < SHIPS.length; i++) sum += s.ships[i] * shipIncomeEach(s, i);
  return sum * globalMult(s);
}

export function netIncomeMult(s: GameState): number {
  return rateIndex(s) * (1 - fuelShare(s)) * boostMult(s);
}

export function incomePerSec(s: GameState): number {
  return baseIncome(s) * netIncomeMult(s);
}

export function tapMult(s: GameState): number {
  let m = 1;
  for (const id of s.globalUpgrades) {
    const u = GLOBAL_UPGRADES.find((g) => g.id === id);
    if (u?.effect.type === 'tap') m *= u.effect.mult;
  }
  return m;
}

export function tapValue(s: GameState): number {
  return (1 + 0.05 * incomePerSec(s)) * tapMult(s) * (1 + s.knowhow * KNOWHOW_BONUS);
}

// ---- Costs ----

export function shipCost(s: GameState, i: number, count = 1): number {
  const base = SHIPS[i].baseCost * shipPriceIndex(s);
  const n = s.ships[i];
  // geometric series for buying several at once
  return (base * COST_GROWTH ** n * (COST_GROWTH ** count - 1)) / (COST_GROWTH - 1);
}

export function maxAffordable(s: GameState, i: number): number {
  const base = SHIPS[i].baseCost * shipPriceIndex(s) * COST_GROWTH ** s.ships[i];
  if (s.cash < base) return 0;
  return Math.floor(Math.log((s.cash * (COST_GROWTH - 1)) / base + 1) / Math.log(COST_GROWTH));
}

export interface ShipUpgradeOffer {
  ship: number;
  tier: number;
  name: string;
  cost: number;
  unlocked: boolean;
}

export function nextShipUpgrade(s: GameState, i: number): ShipUpgradeOffer | null {
  const tier = s.shipUpgrades[i];
  const t = SHIP_UPGRADE_TIERS[tier];
  if (!t) return null;
  return {
    ship: i, tier, name: t.name, cost: SHIPS[i].baseCost * t.mult, unlocked: s.ships[i] >= t.at,
  };
}

export function availableGlobalUpgrades(s: GameState) {
  return GLOBAL_UPGRADES.filter(
    (u) => !s.globalUpgrades.includes(u.id) && (!u.requires || s.globalUpgrades.includes(u.requires)),
  );
}

// ---- Actions (mutate a copy) ----

function earn(s: GameState, amount: number) {
  s.cash += amount;
  s.totalEarned += amount;
  s.allTimeEarned += amount;
}

export function tick(s: GameState, dt: number): GameState {
  const n = { ...s };
  earn(n, incomePerSec(n) * dt);
  const prevSample = Math.floor(n.time / HISTORY_STEP);
  n.time += dt;
  // AR(1) noise that drifts slowly
  n.marketNoise = n.marketNoise * Math.exp(-dt / 60) + (Math.random() - 0.5) * 0.04 * Math.sqrt(dt);
  if (Math.floor(n.time / HISTORY_STEP) !== prevSample) {
    n.history = [...n.history, freightIndex(n)].slice(-HISTORY_LEN);
  }
  if (n.contract === 'charter' && n.time >= n.contractLockedUntil) {
    // charter ends, ship goes back to the spot market
    n.contract = 'spot';
  }
  return n;
}

// Each tap loads one container onto the ship at the berth and earns a handling fee.
// When the ship is full it sails and pays its freight.
export const BERTH_CAPACITY = 12;
export const DEPARTURE_BONUS = 10; // freight = this many handling fees

export function tap(s: GameState): { state: GameState; gained: number; freight: number } {
  const n = { ...s };
  const gained = tapValue(n);
  earn(n, gained);
  n.taps += 1;
  n.loadCount += 1;
  let freight = 0;
  if (n.loadCount >= BERTH_CAPACITY) {
    freight = gained * DEPARTURE_BONUS * rateIndex(n);
    earn(n, freight);
    n.loadCount = 0;
    n.departures += 1;
  }
  return { state: n, gained, freight };
}

export function buyShip(s: GameState, i: number, count = 1): GameState {
  const cost = shipCost(s, i, count);
  if (count < 1 || s.cash < cost) return s;
  const ships = [...s.ships];
  ships[i] += count;
  return { ...s, cash: s.cash - cost, ships };
}

export function sellShip(s: GameState, i: number): GameState {
  if (s.ships[i] < 1) return s;
  const ships = [...s.ships];
  ships[i] -= 1;
  // sell at current second-hand price, minus broker commission
  const price = SHIPS[i].baseCost * shipPriceIndex(s) * COST_GROWTH ** ships[i] * 0.9;
  return { ...s, cash: s.cash + price, ships };
}

export function sellPrice(s: GameState, i: number): number {
  if (s.ships[i] < 1) return 0;
  return SHIPS[i].baseCost * shipPriceIndex(s) * COST_GROWTH ** (s.ships[i] - 1) * 0.9;
}

export function buyShipUpgrade(s: GameState, i: number): GameState {
  const offer = nextShipUpgrade(s, i);
  if (!offer || !offer.unlocked || s.cash < offer.cost) return s;
  const shipUpgrades = [...s.shipUpgrades];
  shipUpgrades[i] += 1;
  return { ...s, cash: s.cash - offer.cost, shipUpgrades };
}

export function buyGlobalUpgrade(s: GameState, id: string): GameState {
  const u = availableGlobalUpgrades(s).find((g) => g.id === id);
  if (!u || s.cash < u.cost) return s;
  return { ...s, cash: s.cash - u.cost, globalUpgrades: [...s.globalUpgrades, id] };
}

export function charterOffer(s: GameState): number {
  return 0.5 * freightIndex(s) + 0.5 * LONG_RUN_RATE;
}

export function setContract(s: GameState, mode: ContractMode): GameState {
  if (mode === s.contract) return s;
  if (mode === 'spot') return s; // can't break a charter early
  return {
    ...s, contract: 'charter', charterRate: charterOffer(s), contractLockedUntil: s.time + CHARTER_LOCK,
  };
}

export function startAdBoost(s: GameState): GameState {
  return { ...s, boostUntil: Math.max(s.time, s.boostUntil) + AD_BOOST_SECONDS };
}

export function startEventBoost(s: GameState, mult: number, seconds: number): GameState {
  return { ...s, eventBoostMult: mult, eventBoostUntil: s.time + seconds };
}

export function addCash(s: GameState, amount: number): GameState {
  const n = { ...s };
  earn(n, amount);
  return n;
}

// ---- Prestige ----

export const PRESTIGE_UNIT = 1e6;

export function knowhowFromRun(totalEarned: number): number {
  return Math.floor(Math.cbrt(totalEarned / PRESTIGE_UNIT));
}

export function prestigeGain(s: GameState): number {
  return knowhowFromRun(s.totalEarned);
}

export function prestige(s: GameState): GameState {
  const gain = prestigeGain(s);
  if (gain < 1) return s;
  return newGame(s.knowhow + gain, s.allTimeEarned);
}

// ---- Offline ----

export const OFFLINE_CAP_SECONDS = 8 * 3600;
export const OFFLINE_RATE = 0.5;

// Offline: long-run average market at half speed.
export function offlineEarnings(s: GameState, seconds: number): number {
  const secs = Math.min(seconds, OFFLINE_CAP_SECONDS);
  if (secs < 60) return 0;
  return baseIncome(s) * LONG_RUN_RATE * (1 - fuelShare(s)) * OFFLINE_RATE * secs;
}

// ---- Save ----

const KEY = 'chiisana-kaiun-ou-save';

export function save(s: GameState) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...s, lastSaved: Date.now() }));
  } catch {
    /* storage full or blocked: ignore */
  }
}

export function load(): GameState | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GameState;
    if (parsed.version !== 1) return null;
    const fresh = newGame();
    // pad arrays if ships were added in an update
    parsed.ships = SHIPS.map((_, i) => parsed.ships[i] ?? 0);
    parsed.shipUpgrades = SHIPS.map((_, i) => parsed.shipUpgrades[i] ?? 0);
    return { ...fresh, ...parsed };
  } catch {
    return null;
  }
}

export function clearSave() {
  localStorage.removeItem(KEY);
}
