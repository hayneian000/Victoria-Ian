import {createGame} from '../src/sim.js'; import {initArmies} from '../src/military.js'; import {initDiplomacy} from '../src/diplomacy.js'; import {tickDay} from '../src/engine.js';
const s=createGame(null,11); initArmies(s); initDiplomacy(s);
for(let i=0;i<365;i++)tickDay(s);
const t=Date.now(); for(let i=0;i<730;i++)tickDay(s); console.log('ms/day',(Date.now()-t)/730,s.date);
