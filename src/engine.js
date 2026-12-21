// engine.js — day tick orchestration. Pure JS, runs in Node and browser.
import { settleWeek, settleMonth, addNotification, formNation } from './sim.js';
import { tickMilitary, declareWar } from './military.js';
import { resolveRevolutions } from './politics.js'; // WS3
import { checkEvents } from './events.js';
import { aiTick } from './ai.js';
import { tickPlays, tickWarSupport, tickFrontOrders, tickGeneralPopularity } from './diplomacy.js';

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
  if (state.date.d === 1) { settleMonth(state); resolveRevolutions(state, { formNation, declareWar }); } // WS3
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
