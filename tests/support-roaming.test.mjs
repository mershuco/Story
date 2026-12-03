import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as E from '../dist/engine.js';
import {buildRoamingInput,adaptiveResistanceEdge,roamingParticipants,offLaneMultiplier,supportQuestValues,roamingDecision,camilleRoamFactor} from '../dist/support-roaming.js';
import {createMatchState,replayMatch,SIMULATION_MODEL} from '../dist/match-sim.js';
import {farmPlayers} from '../dist/rift-state.js';
import {buildTimeline} from '../dist/timeline.js';

const load=k=>JSON.parse(fs.readFileSync(new URL('../dist/data/season-2026/'+k+'.json',import.meta.url)));
const tuning=load('roaming-tuning'),observed=load('roaming-observed');
const byRole=(report,id,role)=>report.champions.find(x=>x.championId===id&&x.championRole===role)?.rolePickCount??0;
const roles=['TOP','JGL','MID','BOT','SUP'];
const teams=['B','R'];
const lineups=[['Ornn','Vi','Orianna','Ziggs','Bard'],['Gnar','JarvanIV','Ahri','Caitlyn','Lulu']];
const roster=teams.flatMap((team,i)=>roles.map((role,j)=>({team,role,player:team+role,champion:lineups[i][j]})));
const input={seed:99,blue:'B',red:'R',bluePower:80,redPower:80,objectiveEra:2026,roster};
const era=minor=>{
 const patch='16.'+minor+'.1';
 return {...input,patch,roaming:buildRoamingInput(tuning,patch,null,roster,teams,{B:.55,R:.55})};
};
const own=(s,role)=>s.stats.find(p=>p.team==='B'&&p.role===role);

test('real MSI and EWC data preserve raw counts and position-specific picks',()=>{
 const msi=observed.reports.filter(r=>r.tournament==='MSI'),ewc=observed.reports.find(r=>r.tournament==='EWC');
 assert.equal(msi.reduce((n,r)=>n+r.totalGames,0),71);
 for(const [id,expected] of [['Ziggs',15],['Mel',10],['Cassiopeia',3],['Syndra',1],['Seraphine',1],['Velkoz',1],['Taliyah',1]])
  assert.equal(msi.reduce((n,r)=>n+byRole(r,id,'BOT'),0),expected);
 for(const [id,expected] of [['Camille',16],['Bard',15],['Poppy',1]])
  assert.equal(msi.reduce((n,r)=>n+byRole(r,id,'SUP'),0),expected);
 assert.equal(ewc.totalGames,51);
 const enc=observed.reports.find(r=>r.tournament==='ENC_ASIA');
 assert.equal(enc.totalGames,3);
 assert.equal(enc.banKnownGames,0);
 assert.equal(byRole(enc,'Mel','BOT'),1);
 assert.equal(ewc.champions.find(c=>c.championId==='Poppy').banCount,38);
 assert.equal(byRole(ewc,'Poppy','SUP'),1);
 assert.equal(byRole(ewc,'Syndra','BOT'),4);
 assert.deepEqual([...new Set(observed.reports.filter(r=>r.tournament==='KESPA').map(r=>r.patch))],['16.14.1','16.15.1','16.16.1']);
 assert(observed.nonMarksmanGames.some(g=>g.date.startsWith('2026-01-16')&&g.player==='Gumayusi'&&g.champion==='Ziggs'));
});

test('26.16 restrictions are level-, role-, attack range- and patch-aware',()=>{
 const before=era(15).roaming,after=era(16).roaming;
 assert.deepEqual([offLaneMultiplier(before,2),offLaneMultiplier(before,3),offLaneMultiplier(after,4),offLaneMultiplier(after,5)],[.75,1,.6699999999999999,1]);
 const p={champion:'Camille',team:'B',role:'SUP',level:4};
 assert(camilleRoamFactor(after,p)<1);
 assert.equal(camilleRoamFactor(after,{...p,role:'TOP'}),1);
 assert.equal(camilleRoamFactor(before,p),1);
 assert.deepEqual(supportQuestValues(after,p),{minion:21,hit:21,completed:false});
});

test('magic-heavy lineups invite a conditional defensive item response',()=>{
 const s=createMatchState(era(16),9);
 s.input.compositionBlue={magicShare:.4};s.input.compositionRed={magicShare:.75};
 const groups=Object.fromEntries(teams.map(t=>[t,s.stats.filter(p=>p.team===t)]));
 assert.equal(adaptiveResistanceEdge(s,groups,20),0);
 for(const p of s.stats)p.gold=9400;
 assert(adaptiveResistanceEdge(s,groups,20)>0);
 assert.equal(adaptiveResistanceEdge(s,groups,12),0);
 s.input.compositionRed.magicShare=.49;
 assert.equal(adaptiveResistanceEdge(s,groups,20),0);
});
test('leaving lane gives solo carry XP while reducing support gold and presence',()=>{
 const present=createMatchState(era(16),8),away=structuredClone(present);
 for(const s of [present,away])s.clock=6;
 away.supportRoams.B={start:5,arrive:5.4,until:6.2,lane:'mid',safety:.8,risk:.45,support:'BSUP',escort:'BJGL'};
 farmPlayers(present,1);farmPlayers(away,1);
 assert(own(away,'BOT').matchXP>own(present,'BOT').matchXP);
 assert(own(away,'SUP').gold<own(present,'SUP').gold);
 assert(own(away,'SUP').matchXP<own(present,'SUP').matchXP);
 assert.deepEqual(roamingParticipants(away,[own(away,'SUP'),own(away,'BOT'),own(away,'JGL')],'bot',6).map(p=>p.role),['BOT']);
 assert.equal(roamingParticipants(away,[own(away,'SUP')],'mid',6).length,1);
});

test('peak patch generates more departures than earlier and restricted patches on identical drafts',()=>{
 const counts=[9,15,16].map(minor=>Array.from({length:32},(_,i)=>replayMatch({...era(minor),seed:i+81,model:SIMULATION_MODEL})).reduce((n,g)=>n+g.events.filter(e=>e.kind==='support-roam').length,0));
 assert(counts[1]>counts[0]&&counts[1]>counts[2],counts);
 const sample=[...Array(24).keys()].map(i=>({...era(15),seed:i+9,model:SIMULATION_MODEL})).map(i=>[i,replayMatch(i)]).find(([,g])=>g.events.some(e=>e.kind==='support-roam-impact'));
 assert(sample);
 const [replay,result]=sample;
 assert.deepEqual(replayMatch(replay),result);
 const picks=roster.map(({player,...p})=>p);
 const track=buildTimeline({...result,simulationVersion:22,picks,blue:'B',red:'R',number:1});
 const trip=track.find(e=>e.kind==='support-roam');
 assert(trip.actors.find(p=>p.role==='SUP'&&p.team===trip.team).path.length>=3);
 assert(result.events.every((e,i)=>!i||e.second>result.events[i-1].second));
 assert(!replayMatch({...replay,model:'event-v21'}).events.some(e=>e.roams));
});

test('the EWC and KeSPA practice path keeps its selected patch and league schedule',()=>{
 const data=Object.fromEntries(['teams','players','champions','mastery','meta','international','season'].map(k=>[k,load(k)]));
 E.configure({...data,roamingTuning:tuning,draftMeta:{records:[...load('draft-meta').records,...observed.extraDraftRecords]}});
 const s=E.newGame('T1',11),match=E.createMetaScrim(s,'KESPA:16.15.1','HLE'),draft=E.newDraft(s,match);
 assert.equal(draft.patch,'16.15.1');
 assert.equal(s.date,data.season.startDate);
 assert(match.exhibition);
 assert(!E.scheduled(s).includes(match));
 assert.equal(E.createMetaScrim(s,'KESPA:16.15.1','HLE'),match);
 assert.equal(E.metaScrimOptions().length,5);
 assert.equal(E.newDraft(s,E.createMetaScrim(s,'ENC_ASIA:16.12.1','HLE')).patch,'16.12.1');
 assert.equal(E.createMetaScrim(s,'EWC:16.13.1','HLE').competition,'EWC');
});
