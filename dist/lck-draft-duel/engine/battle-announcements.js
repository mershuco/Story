import {DRAKES} from './objective-effects.js?v=84201acec732';

const MULTI=['','', '더블킬!', '트리플킬!', '쿼드라킬!', '펜타킬!'];
const MONSTERS={baron:'내셔 남작',elder:'장로 드래곤',herald:'협곡의 전령',grubs:'공허 유충'};
const REVEAL_OBJECTIVE=.8;
const clamp=(x,min,max)=>Math.min(max,Math.max(min,x));

export function killRevealProgress(scene,kill,index){
 return scene.lanePlayback?.deathAt[kill.victim]??(.48+.3*index/Math.max(1,scene.kills.length));
}

function recordCapture(objective,at){
 const {kind,team}=objective;
 const monster=kind==='dragon'?`${DRAKES[objective.dragonType]?.name??''} 드래곤`.trim():MONSTERS[kind];
 if(!monster||!team)return null;
 const split=kind==='grubs'&&Object.values(objective.allocation??{}).filter(Boolean).length>1;
 const steal=objective.steal&&!split;
 return {at,priority:20,kind:steal?'steal':'objective',team,icon:kind==='dragon'?objective.dragonType??'ocean':kind,
  title:`${monster} ${split?'분배':steal?'스틸!':'처치'}`,soul:objective.soul,allocation:split?objective.allocation:null};
}

// One chronological pass over the recorded highlights, shared by live play and replay.
export function attachBattleAnnouncements(scenes,{extendTiming=false}={}){
 const chains=new Map(),respawns=new Map();
 let hadKill=false;
 scenes.forEach((scene,sceneIndex)=>{
  const window=Math.max(0,(scene.endSecond??Math.min(scene.second+18,scenes[sceneIndex+1]?.second??Infinity))-scene.second);
  const kills=scene.kills.map((kill,i)=>({kill,at:killRevealProgress(scene,kill,i)})).sort((a,b)=>a.at-b.at);
  const track=[];
  for(const {kill,at} of kills){
   const {killer,victim,team}=kill,time=scene.second+window*at,prior=chains.get(killer);
   const limit=prior?.count===4?clamp(prior.earliestRespawn-prior.last,10,30):10;
   const continuing=prior&&prior.count<5&&time-prior.last<=limit;
   const count=continuing?prior.count+1:1,respawn=kill.respawnAtSecond??time+Math.min(65,15+(scene.minute??time/60)*.8);
   chains.delete(victim);
   chains.set(killer,{count,last:time,earliestRespawn:Math.min(continuing?prior.earliestRespawn:Infinity,respawn)});
   respawns.set(victim,respawn);
   const first=!hadKill;hadKill=true;
   const victimTeam=scene.actors?.find(actor=>actor.id===victim)?.team;
   const defenders=victimTeam?scene.actors.filter(actor=>actor.team===victimTeam):[];
   const ace=defenders.length===5&&defenders.every(actor=>(respawns.get(actor.id)??0)>time);
   const shutdown=!!kill.gold?.shutdown;
   const kind=count>1?'multi':first?'first-blood':ace?'ace':shutdown?'shutdown':'kill';
   track.push({at,team,kind,kill,count,priority:count>1?count+5:first||ace||shutdown?3:1,
    title:MULTI[count]||(first?'선취점!':ace?'적 팀 전멸!':shutdown?'제압!':null)});
  }
  if(scene.objective){
   const last=track.at(-1);
   const at=last?Math.min(.94,Math.max(.86,last.at+.1)):REVEAL_OBJECTIVE;
   const capture=recordCapture(scene.objective,at);
   if(capture)track.push(capture);
  }
  scene.announcements=track;
  if(extendTiming&&kills.length){
   scene.announcementExtraMs=Math.min(1000,350*(kills.length-1))+(track.at(-1)?.icon?550:0);
  }
 });
}

export function activeBattleAnnouncement(scene,progress){
 let active=null;
 for(const notice of scene.announcements??[]){
  if(notice.at>progress)break;
  if(!active||notice.priority>=active.priority)active=notice;
 }
 return active;
}
