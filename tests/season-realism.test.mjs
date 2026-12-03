import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import {observedSkillTrios,seasonChampionEvidence} from '../dist/season-meta-insights.js';
import {activeChampionSynergies} from '../dist/champion-synergy.js';
import {createMatchState,replayMatch,SIMULATION_MODEL} from '../dist/match-sim.js';
import {attackStructures,farmPlayers} from '../dist/rift-state.js';

const {records}=JSON.parse(fs.readFileSync(new URL('../dist/data/season-2026/draft-meta.json',import.meta.url)));
const roles=['TOP','JGL','MID','BOT','SUP'];
const teams=[['B',['Gnar','JarvanIV','Orianna','Jinx','Braum']],['R',['Ornn','Vi','Ahri','Xayah','Rakan']]];
const roster=teams.flatMap(([team,champs])=>roles.map((role,j)=>({team,role,player:team+role,champion:champs[j]})));
const input={seed:117,blue:'B',red:'R',bluePower:80,redPower:80,objectiveEra:2026,patch:'16.20.1',roster};

test('plate income is earned once per crossed threshold and support income is fully accounted for',()=>{
 const s=createMatchState(input,117);
 s.clock=13;
 const hit=forceDamage=>attackStructures(s,'B',{rng:()=>.5,forceDamage,consumeWave:false});
 assert.equal(hit(300).gold,90);
 assert.equal(hit(200).gold,0);
 s.clock=16;
 assert.equal(hit(200).gold,80);
 farmPlayers(s,16);
 assert(s.economy.B.supportItem>900);
 assert.equal(s.economy.B.plates,170);
 assert.equal(Object.values(s.economy.B).reduce((a,b)=>a+b,0),s.gold.B);
 assert.equal(s.stats.filter(p=>p.topQuestComplete).length,2);
});

test('selected tournament records support champion evidence and only actual legal same-role trios',()=>{
 const worlds=records.filter(g=>g.event==='WORLDS'),patch=worlds.at(-1).patch;
 const [id,role]=worlds[0].lineups[0][0];
 const evidence=seasonChampionEvidence(worlds,id,role,patch);
 assert.equal(evidence.knownBans,worlds.filter(g=>g.bans).length);
 assert(evidence.contestedPicks+evidence.bans<=evidence.knownBans);
 assert.equal(evidence.picks,evidence.patches.reduce((n,[,r])=>n+r.games,0));
 const trios=observedSkillTrios(worlds,{patch});
 assert(trios.length>0);
 for(const trio of trios){
  const played=worlds.flatMap(g=>g.lineups).filter(lineup=>trio.ids.every((champ,i)=>lineup.some(([id,role])=>id===champ&&role===trio.roles[i])));
  assert.equal(trio.games,played.length);
  assert.equal(trio.wins,played.filter(p=>p[0][3]).length);
 }
 const forbidden=trios[0].ids[0];
 assert(!observedSkillTrios(worlds,{patch,available:id=>id!==forbidden}).some(row=>row.ids.includes(forbidden)));
});

test('new skill interactions benefit the active midgame lineup and preserve v19 replays',()=>{
 const members=[['Vi','JGL'],['Rumble','TOP'],['Jinx','BOT'],['Milio','SUP']];
 const score=opts=>activeChampionSynergies(members,20,'baron',opts).score;
 assert(score({})>score({season2026:false}));
 const old=replayMatch({...input,model:'event-v19'});
 assert.equal(createHash('sha256').update(JSON.stringify(old)).digest('hex'),'e4911603f9f37948cf2dea9bef420f5756bfc9c9273f8d5f2acb9684c54ec03f');
 const latest=replayMatch({...input,model:SIMULATION_MODEL});
 assert.equal(latest.model,'event-v21');
 assert.equal(latest.events.at(-1).kind,'nexus');
});
