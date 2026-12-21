// engine.js — day tick orchestration. Pure JS, runs in Node and browser.
import { settleWeek, settleMonth, addNotification, formNation, tickPrivateConstruction } from './sim.js';
import { tickMilitary, declareWar } from './military.js';
import { resolveRevolutions } from './politics.js'; // WS3
import { checkEvents } from './events.js';
import { aiTick } from './ai.js';
import { tickPlays, tickWarSupport, tickFrontOrders, tickGeneralPopularity, tickDiplomaticFocus } from './diplomacy.js';

const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

export function advanceDate(state) {
  state.day += 1;
  let { y, m, d } = state.date;
  d += 1;
  const dim = DAYS_IN_MONTH[m - 1] + (m === 2 && isLeap(y) ? 1 : 0);
  if (d > dim) { d = 1; m += 1; }
  if (m > 12) { m = 1; y += 1; }
  state.date = { y, m, d };
  if (y >= 1901 && !state.gameOver) {
    state.gameOver = true;
    addNotification(state, '1900: the century closes. Open the ledger for your final ranking — or keep playing into the sandbox.', 'major');
  }
}

// Advance one day. Economy settles weekly, pops/politics monthly,
// military daily, AI weekly, events checked every 3rd day.
export function tickDay(state) {
  advanceDate(state);
  tickMilitary(state);
  tickPlays(state);
  if (state.day % 7 === 0) {
    settleWeek(state);
    aiTick(state);
    tickWarSupport(state);
    tickFrontOrders(state);
    tickGeneralPopularity(state);
  }
  if (state.date.d === 1) {
    settleMonth(state); tickPrivateConstruction(state); resolveRevolutions(state, { formNation, declareWar }); // WS3
    tickDiplomaticFocus(state);
    if (state.date.m === 1 && state.player && state.nations[state.player]?.alive !== false) {
      // State of the Nation digest (round 4 legibility): yearly deltas.
      const n = state.nations[state.player];
      const pop = Object.values(state.provinces).filter(p => p.owner === state.player)
        .reduce((s, p) => s + (p.pop || 0), 0);
      const snap = { y: state.date.y, gdp: Math.round(n.gdp || 0), treasury: Math.round(n.treasury || 0),
        pop: Math.round(pop), prestige: Math.round(n.prestige || 0) };
      const prev = state.yearDigest;
      if (prev && prev.y === snap.y - 1) {
        const d = (k, unit = '') => `${snap[k] - prev[k] >= 0 ? '+' : ''}${snap[k] - prev[k]}${unit}`;
        addNotification(state, `State of the Nation ${snap.y}: GDP £${snap.gdp}k (${d('gdp')}), treasury £${snap.treasury}k (${d('treasury')}), population ${snap.pop}k (${d('pop', 'k')}), prestige ${snap.prestige} (${d('prestige')}).`, 'digest');
        (state.eventLog ||= []).push({ day: state.day, date: { ...state.date }, title: `State of the Nation ${snap.y}`,
          text: `GDP £${snap.gdp}k (${d('gdp')}), treasury £${snap.treasury}k (${d('treasury')}), population ${snap.pop}k (${d('pop', 'k')}), prestige ${snap.prestige} (${d('prestige')}).`,
          nation: state.player, eventId: 'year-digest' });
      }
      state.yearDigest = snap;
    }
  }
  // Events scan ~200 triggers x nations; windows are yearly and chances
  // monthly, so checking every 3rd day loses nothing but ~2/3 of the cost
  // (it was the single hottest daily call).
  if (state.day % 3 === 0) checkEvents(state);
  return state;
}

export function tickDays(state, n) {
  for (let i = 0; i < n; i++) tickDay(state);
  return state;
}
