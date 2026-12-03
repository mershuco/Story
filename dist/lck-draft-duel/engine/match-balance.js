// Match tuning for event-v19. Both game modes use the same economy and combat rules.
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const LEVEL_XP=[0,280,660,1140,1720,2400,3180,4060,5040,6120,7300,8580,9960,11440,13020,14700,16480,18360,20340,22420];
const XP_PER_MINUTE={TOP:[552,550],JGL:[496,555],MID:[565,555],BOT:[397,536],SUP:[343,402]};

export const MATCH_GOLD={
 passivePerMinute:122.4, firstBlood:100, firstTower:150, assistShare:.38,
 objective:{dragon:125,grubs:30,herald:100,baron:800,elder:625},
};
export function adjustedGoldLead(s,minute=s.clock){
 const [blue,red]=s.teams;
 const lead=s.gold[blue]-s.gold[red];
 if(s.version<19||minute<45)return lead;
 const carryGold=id=>s.stats.find(p=>p.team===id&&p.role==='BOT')?.gold??0;
 const carry=carryGold(blue)-carryGold(red);
 const carryLead=Math.abs(carry)>=4000?Math.sign(carry)*Math.min(5500,2600+(Math.abs(carry)-4000)*.55):0;
 return Math.sign(lead)*Math.max(0,Math.abs(lead)-6000)+carryLead;
}
export function use2026Balance(s){return s.version>=20&&s.input.objectiveEra===2026;}
export function plateGold(s,target,hpAfter){
 if(!use2026Balance(s)||target.kind!=='tower')return 0;
 const {hp,max,index}=target;
 const plates=[.1,.25,.45,.7,1].filter(limit=>(max-hp)/max<limit&&(max-hpAfter)/max>=limit).length;
 return plates*(index===0?120-10*clamp(Math.floor(s.clock)-10,0,4):120);
}
export function structureGold(kind,index,lane,seasonPlates=false){
 if(seasonPlates&&kind==='tower')return 125;
 if(kind==='tower')return index===0?375:index===1?(lane==='mid'?425:525):375;
 if(kind==='nexusTower')return 250;
 return kind==='inhibitor'?50:0;
}
function levelAt(p){return Math.min(p.topQuestComplete?20:18,LEVEL_XP.findLastIndex(required=>p.matchXP>=required)+1);}
export function gainFarmExperience(p,from,to,available,cs,quests=false){
 const curve=quests?{SUP:[302,355]}[p.role]:null;
 const [early,late]=curve??XP_PER_MINUTE[p.role];
 const laneShare=clamp((15-from)/Math.max(.001,to-from),0,1);
 // Experience comes primarily from being present for waves or camps.
 const pace=clamp(cs/Math.max(.25,available)/(p.role==='JGL'?7:p.role==='SUP'?1.1:9),0,1.15);
 const topQuest=quests&&p.role==='TOP',completion=topQuest&&!p.topQuestComplete&&to>=14;
 const bonusShare=p.topQuestComplete?1:completion?clamp((to-14)/Math.max(.001,to-from),0,1):0;
 p.matchXP=(p.matchXP??0)+available*(early*laneShare+late*(1-laneShare))*(.94+.08*pace)*(1+.125*bonusShare)+(completion?600:0);
 if(completion)p.topQuestComplete=true;
 p.level=levelAt(p);
}
export function gainCombatExperience(killer,assistants,victimLevel){
 const total=65+victimLevel*13;
 const grant=(player,amount)=>{player.matchXP=(player.matchXP??0)+amount;player.level=levelAt(player);};
 grant(killer,assistants.length?total*.7:total);
 for(const assistant of assistants)grant(assistant,total*.55/assistants.length);
}
export function combatHealth(s,p,minute=s.clock){
 if((s.respawnAt[p.player]??0)>minute)return 0;
 if((p.healthUntil??0)<=minute||(s.respawnAt[p.player]??0)>(p.healthAt??0))return 1;
 return p.combatHealth+(1-p.combatHealth)*clamp((minute-p.healthAt)/(p.healthUntil-p.healthAt),0,1);
}
export function setCombatHealth(s,participants,damage,killed){
 for(const p of participants){
  if(killed.has(p.player))continue;
  p.combatHealth=clamp(combatHealth(s,p)-damage,.16,.95);
  p.healthAt=s.clock;
  p.healthUntil=s.clock+(p.role==='SUP'?.85:.72);
 }
}
export function fightCasualties({rng,winnerSize,loserSize,edge,limited,objective,late,elder,baseFight}){
 if(!winnerSize||!loserSize)return [0,0];
 const probability=clamp(edge,.5,.98),dominance=clamp((probability-.5)/.42,0,1);
 const combatRoll=rng(),tradeRoll=rng();
 if(limited){
  const wins=Math.min(loserSize,combatRoll<.67-dominance*.18?1:2);
  return [wins,Math.min(winnerSize,tradeRoll<.55-dominance*.32?1:0)];
 }
 // A clean ace needs a rare decisive engage; a routine standoff favors trades.
 const decisive=(objective?.025:.009)+(baseFight?.016:0)+(late?.011:0)+dominance*.035+(elder?.03:0);
 if(loserSize===5&&winnerSize>=3&&combatRoll<decisive)return [5,Math.min(winnerSize,tradeRoll<.58-dominance*.37?1:0)];
 if(combatRoll<.11+dominance*.13)return [Math.min(loserSize,3+Number(tradeRoll<.27)),Math.min(winnerSize,tradeRoll<.71-dominance*.30?1:2)];
 const wins=Math.min(loserSize,combatRoll<.47?1:combatRoll<.83?2:3);
 const exchange=tradeRoll<.72-dominance*.30;
 return [wins,Math.min(winnerSize,Math.max(0,exchange?wins-Number(tradeRoll<.24&&wins>1):wins-1))];
}
