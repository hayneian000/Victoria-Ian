#!/usr/bin/env node
// R6 diagnosis: snapshot rank-score decomposition at 1836/1860/1880/1900.
import { createGame, rankings } from '../src/sim.js';
import { initArmies } from '../src/military.js';
import { initDiplomacy } from '../src/diplomacy.js';
import { tickDay } from '../src/engine.js';
const seed = Number(process.argv[2] || 11);
const s = createGame(null, seed); initArmies(s); initDiplomacy(s);
const IDS = ['GBR','FRA','RUS','AUS','PRU','GER','ITA','USA','QIN','NLD','JPN','OTT','SPA','ROM'];
function snap(label){
  const ranks = rankings(s); const byId = Object.fromEntries(ranks.map(r=>[r.id,r]));
  console.log(`\n== seed ${seed} ${label} top12: ` + ranks.slice(0,12).map(r=>`${r.rank}:${r.id}(${r.totalScore.toFixed(0)})`).join(' '));
  for (const id of IDS){
    const r = byId[id]; const n = s.nations[id]; if(!r||!n) continue;
    const pres = n.prestige*0.75, ind = 55*(1-Math.exp(-r.industryScore/85)),
      mil = Math.sqrt(Math.max(0,r.militaryScore))*6.5, gdp = 38*(1-Math.exp(-Math.max(0,n.gdp||0)/20000));
    const brig = Object.values(s.armies||{}).filter(a=>a.nation===id).reduce((a,x)=>a+(x.brigades||[]).length,0);
    console.log(`${id} rank${r.rank} score${r.totalScore.toFixed(1)} [pres${pres.toFixed(1)} ind${ind.toFixed(1)}(raw${r.industryScore.toFixed(0)}) mil${mil.toFixed(1)}(raw${r.militaryScore.toFixed(1)},${brig}brig) gdp${gdp.toFixed(1)}] GDP${Math.round(n.gdp||0)} pop${Math.round(r.pop)}k prov${r.provinces} pres${Math.round(n.prestige)} lit${Math.round(n.literacy||0)} tech${n.techs.length} treas${Math.round(n.treasury)} bal${Math.round(n.weeklyBalance||0)} rad${Math.round(n.radicals||0)} sol${(n.solAvg||0).toFixed(1)}`);
  }
}
let t=Date.now(); snap('1836');
for (const yr of [1860,1880,1900]){ while(s.date.y<yr) tickDay(s); snap(String(yr)); console.log(`  elapsed ${((Date.now()-t)/1000).toFixed(1)}s`); }
