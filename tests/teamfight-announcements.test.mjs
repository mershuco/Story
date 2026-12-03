import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {teamfightCounterEdge} from '../dist/teamfight-counters.js';
import {attachBattleAnnouncements,activeBattleAnnouncement,killRevealProgress} from '../dist/battle-announcements.js';
import {compositionProfile} from '../dist/composition.js';
import {createMatchState,objectivePreview,replayMatch} from '../dist/match-sim.js';

const roles=['TOP','JGL','MID','BOT','SUP'],champions=Object.fromEntries(JSON.parse(readFileSync(new URL('../dist/data/season-2026/champions.json',import.meta.url))).map(x=>[x.id,x]));
const team=(side,list)=>list.map((champion,j)=>({team:side,role:roles[j],champion,player:side+roles[j],level:11}));
const blue=team('B',['Poppy','Maokai','Hwei','Jinx','Braum']);
const red=team('R',['Camille','LeeSin','Ahri','Kaisa','Rakan']);
const opts={minute:24,kind:'baron'};

test('anti-dash responds to live stoppable dashes, with limited effects for immune engages and blinks',()=>{
 const antiDash=blue.filter(p=>p.champion!=='Braum');
 const immune=team('R',['Malphite','Nocturne','Kassadin','Ezreal','Soraka']);
 const edge=(a,b,options={})=>teamfightCounterEdge(a,b,{...opts,...options});
 assert(edge(antiDash,red)>1.8);
 assert.equal(edge(antiDash,immune),0);
 assert.equal(edge(red,antiDash),-edge(antiDash,red));
 assert.equal(edge(antiDash.slice(1),red),0);
 assert.equal(edge(antiDash,red,{kind:'gank'}),0);
 assert(edge(antiDash,red,{health:p=>p.champion==='Poppy'?.3:1})<edge(antiDash,red));
});

test('projectile protection, burst saves and attack counters depend on the threats present',()=>{
 const basic=team('B',['Ornn','Braum','Kindred','Ashe','Renata']);
 const opponent=team('R',['Jayce','Rengar','Syndra','Varus','Brand']);
 const edge=teamfightCounterEdge(basic,opponent,opts);
 assert(edge>0&&edge<=3.1);
 assert(teamfightCounterEdge(basic.map(p=>({...p,level:4})),opponent,opts)<edge);
 assert(teamfightCounterEdge(basic,opponent,{...opts,kind:'skirmish'})===0);
});

test('objective fight estimates use the counters only in the current simulation model',()=>{
 const input={seed:227,blue:'B',red:'R',bluePower:80,redPower:80,objectiveEra:2026,patch:'16.20.1',
  roster:[...blue,...red],compositionBlue:compositionProfile(blue,champions),compositionRed:compositionProfile(red,champions)};
 const old=replayMatch({...input,model:'event-v20'});
 assert.equal(createHash('sha256').update(JSON.stringify(old)).digest('hex'),'1741b3bad879be71d522a80367087c1b2b6af94fc16601582e23ef1d74bee629');
 const setup=model=>{const s=createMatchState({...input,model},8);s.clock=24;s.pending={kind:'baron',minute:24,roles:null};for(const p of s.stats)p.level=11;return s;};
 const previous=setup('event-v20'),current=setup('event-v21');
 for(const s of [previous,current]){s.vision=structuredClone(previous.vision);s.drakeStacks=structuredClone(previous.drakeStacks);}
 assert(objectivePreview(current).fightChance>objectivePreview(previous).fightChance+.025);
 assert(!('teamfightCounters' in objectivePreview(current)));
});

const kill=(killer,victim,options={})=>({killer,victim,team:'B',...options});
const scene=(second,kills=[],objective=null,endSecond=second+6)=>({second,kills,objective,endSecond});
test('alerts follow kill reveals, continue for the same killer within the window, and end at death or timeout',()=>{
 const scenes=[
  scene(100,[kill('a','1'),kill('b','2'),kill('a','3')]),
  scene(107,[kill('a','4')]),
  scene(140,[kill('a','5'),kill('x','a',{team:'R'}),kill('a','6')]),
 ];
 attachBattleAnnouncements(scenes);
 const [first,next,last]=scenes;
 assert.equal(activeBattleAnnouncement(first,.3),null);
 assert.equal(activeBattleAnnouncement(first,.48).kind,'first-blood');
 assert.equal(activeBattleAnnouncement(first,.76).title,'더블킬!');
 assert.equal(activeBattleAnnouncement(next,.61).title,'트리플킬!');
 assert.deepEqual(last.announcements.map(a=>a.count),[1,1,1]);
});

test('quadra can become penta after ten seconds when defeated opponents are still dead',()=>{
 const four=[1,2,3,4].map(v=>kill('a',String(v),{respawnAtSecond:138}));
 const scenes=[scene(100,four),scene(122,[kill('a','5')])];
 attachBattleAnnouncements(scenes);
 assert.equal(activeBattleAnnouncement(scenes[0],1).title,'쿼드라킬!');
 assert.equal(activeBattleAnnouncement(scenes[1],1).title,'펜타킬!');
 four[0].respawnAtSecond=113;
 attachBattleAnnouncements(scenes);
 assert.equal(activeBattleAnnouncement(scenes[1],1).count,1);
});

test('captured objectives announce their actual owner, preserve revealed kills and distinguish split grubs',()=>{
 const fight=scene(100,[kill('a','1'),kill('a','2')],{kind:'baron',team:'R',steal:true});
 const grubs=scene(120,[],{kind:'grubs',team:'B',steal:true,allocation:{B:2,R:1}});
 const dragon=scene(140,[],{kind:'dragon',team:'B',dragonType:'mountain',soul:true});
 attachBattleAnnouncements([fight,grubs,dragon]);
 assert.equal(killRevealProgress(fight,fight.kills[1],1),.63);
 assert.equal(activeBattleAnnouncement(fight,.76).title,'더블킬!');
 assert.equal(activeBattleAnnouncement(fight,1).kind,'steal');
 assert.equal(activeBattleAnnouncement(fight,1).team,'R');
 assert.equal(activeBattleAnnouncement(grubs,1).title,'공허 유충 분배');
 assert.equal(activeBattleAnnouncement(dragon,.8).icon,'mountain');
 assert.equal(activeBattleAnnouncement(dragon,.8).soul,true);
});
