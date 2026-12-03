import {MATCH_GOLD,combatHealth,structureGold,use2026Balance,plateGold} from './match-balance.js?v=39e359545a84';
import {nextBuilding,siegeBaseDamage,sideResourceEstimate,visionControl} from './rift-state.js?v=39e359545a84';
import {objectiveBountyAmount} from './objective-bounties.js?v=39e359545a84';

const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const other=(s,id)=>s.teams.find(team=>team!==id);
const UPPER=new Set(['grubs','herald','baron']);
const LANE_ROLES={top:['TOP','MID'],mid:['MID','SUP'],bot:['BOT','SUP']};
export const objectiveLocation=kind=>UPPER.has(kind)?kind:'dragon';

export function soulAtStake(s,kind){
 return kind==='dragon'&&s.teams.some(id=>s.dragons[id]>=3);
}
export function forcedObjective(s,id,kind,minute=s.clock){
 if(kind==='elder')return true;
 if(!soulAtStake(s,kind))return false;
 return !(minute<=30&&s.gold[other(s,id)]-s.gold[id]>=6500);
}
export function objectiveParticipants(s,roles=null,minute=s.clock){
 return Object.fromEntries(s.teams.map(id=>[id,s.stats.filter(p=>p.team===id&&(!roles||roles.includes(p.role))&&combatHealth(s,p,minute)>0)]));
}
export function estimateExchange(s,id,kind){
 const distant=UPPER.has(kind)?'bot':'top';
 const enemy=other(s,id);
 const expectedLoss=MATCH_GOLD.objective[kind]*(kind==='grubs'?3:1)+objectiveBountyAmount(s,enemy,kind)
  +({dragon:225,baron:375,grubs:30,herald:240,elder:700}[kind]??0);
 return [distant,'mid'].map(lane=>{
  const target=nextBuilding(s,id,lane), plan=sideResourceEstimate(s,id,lane), roles=LANE_ROLES[lane];
  const wave=s.wavePressure[id][lane];
  const path=lane===distant?1:.82;
  const estimate=siegeBaseDamage(s,id,{lane,roles,uncontested:true});
  const hit=wave>=.25&&target.kind!=='nexus'?estimate.base*.9*(.65+wave*.35)*path:0;
  const towerChance=hit>0?clamp((1.2-target.hp/hit)/.4,0,1):0;
  const towerReward=structureGold(target.kind,target.index,lane,use2026Balance(s))
   +objectiveBountyAmount(s,id,target.kind,target.index)
   +(!s.firstTowerClaimed&&['tower','nexusTower'].includes(target.kind)?(use2026Balance(s)?300:MATCH_GOLD.firstTower):0);
  const farmGold=plan.laners.length&&plan.ready>=.2?Math.round(Math.min(350,plan.minions*20.5+plan.campChance*90)):0;
  const expectedPlates=use2026Balance(s)&&hit>0
   ?[.85,1,1.15].reduce((total,multiplier)=>total+plateGold(s,target,Math.max(0,target.hp-hit*multiplier)),0)/3:0;
  const expectedGold=Math.round(farmGold+towerChance*towerReward+expectedPlates);
  return {lane,roles,resourceMaximum:350,farmGold,towerChance,towerReward,expectedGold,expectedLoss,netGold:expectedGold-expectedLoss,
   target:{kind:target.kind,index:target.index,hp:target.hp},damageScale:path};
 }).sort((a,b)=>b.expectedGold-a.expectedGold)[0];
}
export function evaluateObjective(s,id,preview){
 const kind=preview.kind,blue=id===s.teams[0],plan=preview.tradePlan[id],macro=s.macros[s.teams.indexOf(id)];
 const fight=blue?preview.fightChance:1-preview.fightChance,secure=blue?preview.secureChance:1-preview.secureChance;
 const forced=forcedObjective(s,id,kind,preview.minute);
 const exchangeValue=clamp(plan.netGold/1300,-.12,.14);
 const threshold=.32+exchangeValue+(macro.scaling-.6)*.08-(macro.aggression-.6)*.14-(macro.objective-.68)*.10
  -(soulAtStake(s,kind)?.12:0);
 const willingness=.72*fight+.28*secure;
 const tradeChance=forced?0:clamp((threshold+.05-willingness)/.10,0,1);
 return {fight,secure,threshold,tradeChance,forced};
}
export function respawnStall(s,p,preview,rng){
 if(p.stalled)return null;
 for(const id of s.teams){
  const onField=preview.participants[id];
  if(onField.length<2||onField.length>=preview.participants[other(s,id)].length||!onField.some(p=>p.role==='JGL'))continue;
  const seconds=s.stats.filter(p=>p.team===id&&(!preview.roles||preview.roles.includes(p.role)))
   .map(p=>((s.respawnAt[p.player]??0)-preview.minute)*60).filter(t=>t>0&&t<=18).sort((a,b)=>a-b)[0];
  if(!seconds||p.kind==='herald'&&preview.minute+(seconds+2)/60>19+55/60)continue;
  const pressure=preview.assessment[id].fight;
  if(rng()<clamp(.26+pressure*.4+(preview.assessment[id].forced?.2:0),0,.72))return {team:id,seconds:Math.ceil(seconds)+2};
 }
 return null;
}
export function canAttemptSteal(s,id,preview,rng){
 const onField=preview.participants[id],opponent=preview.participants[other(s,id)],a=preview.assessment[id];
 const jungler=onField.find(p=>p.role==='JGL');
 if(!jungler||onField.length<2||onField.length>=opponent.length||a.fight>.54)return false;
 const tools=preview.secure[id===s.teams[0]?'blueTools':'redTools'];
 const burst=tools.reduce((v,tool)=>Math.max(v,tool.value),0);
 const sight=visionControl(s,id,objectiveLocation(preview.kind))/100;
 const health=combatHealth(s,jungler,preview.minute);
 return health>.25&&rng()<clamp(.09+burst*.12+sight*.14+(a.forced?.14:0),.08,.65);
}
export function stealChance(s,id,preview){
 const blue=id===s.teams[0],a=preview.assessment[id],jungler=preview.participants[id].find(p=>p.role==='JGL');
 const self=blue?'blue':'red',enemy=blue?'red':'blue';
 const tools=preview.secure[self+'Tools'].reduce((n,tool)=>Math.max(n,tool.value),0);
 const smite=preview.secure[self+'Smite']-preview.secure[enemy+'Smite'];
 return clamp(.045+a.secure*.21+tools*.09+smite*.0012+visionControl(s,id,objectiveLocation(preview.kind))*.001
  +combatHealth(s,jungler,preview.minute)*.045,.05,.53);
}
