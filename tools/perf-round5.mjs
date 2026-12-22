#!/usr/bin/env node
// Round 5 perf: tick ms/day early (1836) vs late (1890s, observer fast-forward).
import { createGame } from '../src/sim.js';
import { tickDays } from '../src/engine.js';

function bench(state, days, label) {
  const t0 = performance.now();
  tickDays(state, days);
  const ms = performance.now() - t0;
  console.log(`${label}: ${days} days in ${ms.toFixed(0)}ms = ${(ms / days).toFixed(2)} ms/day, date ${state.date.y}-${state.date.m}-${state.date.d}`);
  return ms / days;
}
const early = createGame('WAL', 1836);
bench(early, 365, 'early 1836 (player WAL)');
const late = createGame('WAL', 1836);
late.player = null; // observer fast-forward to 1890
const t0 = performance.now();
while (late.date.y < 1846) tickDays(late, 365);
console.log(`observer fast-forward 1836->1846: ${((performance.now() - t0) / 1000).toFixed(1)}s`);
bench(late, 365, '1846 observer (10y evolved)');
late.date = { y: 1890, m: 1, d: 1 }; late.day += 44 * 365;
bench(late, 365, '1890 date-jumped (economy evolved to 1846, caveat)');
