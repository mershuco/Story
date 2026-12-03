const clamp=(x,min=0,max=1)=>Math.max(min,Math.min(max,x));
const patchMinor=patch=>Number(patch?.split('.')[1]??0);
const enemyOf=(s,team)=>s.teams.find(id=>id!==team);
const pick=(s,team,role)=>s.stats.find(p=>p.team===team&&p.role===role);
const alive=(s,p,at)=>p&&(s.respawnAt[p.player]??0)<=at;
const strength=(s,p)=>s.input.playerProfiles?.[p.player]??{};
export const roamingEnabled=s=>s.version>=22&&s.input.objectiveEra===2026&&Boolean(s.input.roaming);
export const supportProfile=(t,id)=>t.supports[id]??t.defaults.support;
export const carryProfile=(t,id)=>t.carries[id]??t.defaults.carry;
export const offMetaCarry=(t,id)=>Boolean(t.carries[id]&&t.carries[id].type!=='marksman');
export const roamingSupport=(t,id)=>supportProfile(t,id).roam>=.7;
export function roamingPatch(t,patch){
 const minor=patchMinor(patch),version=Object.keys(t.patches).map(Number).filter(n=>n<=minor).at(-1)??1;
 return {...t.patches[version],minor};
}

export function buildRoamingInput(t,patch,meta,picks,teamIds,adaptations){
 const stage=roamingPatch(t,patch);
 const duos=meta?.bottomDuos??[],patchDuos=duos.filter(r=>r.patchGames>0),sample=patchDuos.reduce((sum,r)=>sum+r.patchGames,0);
 const supportRate=sample?patchDuos.reduce((sum,r)=>sum+(roamingSupport(t,r.support)?r.patchGames:0),0)/sample:null;
 const context=sample?clamp((supportRate-.35)*.45,-.13,.24):0;
 return {minor:stage.minor,patch:stage,context,estimated:true,verifiedSamples:sample,adaptations,
  rules:stage.minor>=16?t.mechanics.from16:t.mechanics.before16,quest:t.mechanics.supportQuest,
  soloXpRatio:t.mechanics.soloXpRatio,counterBuild:t.mechanics.counterBuild,camille:t.mechanics.camilleShield,
  teams:Object.fromEntries(teamIds.map(id=>{
   const side=picks.filter(p=>p.team===id),support=side.find(p=>p.role==='SUP').champion,carry=side.find(p=>p.role==='BOT').champion;
   return [id,{support:supportProfile(t,support),carry:carryProfile(t,carry),ranged:t.mechanics.rangedSupports.includes(support),mr:t.mechanics.marksmanMr[carry]??null}];
  }))};
}

export function activeRoam(s,id,at=s.clock){
 const trip=s.supportRoams?.[id];
 return trip&&trip.start<=at&&at<trip.until?trip:null;
}
export function roamingParticipants(s,players,location,at){
 return players.filter(p=>{
  if(!alive(s,p,at))return false;
  const trip=activeRoam(s,p.team,at);
  if(!trip||!['SUP','JGL'].includes(p.role))return true;
  if(p.role==='SUP'&&at<trip.arrive)return false;
  if(p.role==='JGL'&&!trip.escort)return true;
  if(['top','grubs','herald','baron','upper'].includes(location))return trip.lane==='top'||trip.lane==='jungle';
  if(location==='dragon'||location==='elder')return false;
  return location===trip.lane||location==='mid'&&trip.lane==='jungle'&&p.role==='JGL';
 });
}
export function roamSnapshot(s){
 return Object.fromEntries(s.teams.flatMap(id=>{const trip=activeRoam(s,id);return trip?[[id,{lane:trip.lane,player:trip.support,jungle:trip.escort,arrived:s.clock>=trip.arrive}]]:[];}));
}
const sidePressure=(s,id,value)=>(id===s.teams[0]?1:-1)*value;

export function roamingDecision(s,id,{pressure,vision,objective}){
 if(!roamingEnabled(s)||s.clock<3.25||s.clock>=14.4||s.clock<(s.supportRoams[id]?.until??0)+.65)return null;
 if(objective?.[0]==='dragon'&&objective[1]-s.clock<.66)return null;
 const opponent=enemyOf(s,id),support=pick(s,id,'SUP'),bot=pick(s,id,'BOT'),jungle=pick(s,id,'JGL');
 if(!alive(s,support,s.clock)||!alive(s,bot,s.clock)||!alive(s,jungle,s.clock))return null;
 const settings=s.input.roaming,{support:kit,carry}=settings.teams[id],threat=settings.teams[opponent].support;
 const ours=s.macros[s.teams.indexOf(id)],enemy=s.macros[s.teams.indexOf(opponent)];
 const form=strength(s,support),mastery=clamp((form.mastery??55)/100),jungleSkill=clamp((strength(s,jungle).rating??75)/100);
 const adaptation=settings.adaptations[id]??.55,camille=camilleRoamFactor(settings,support);
 const safety=.43*carry.safety+.34*carry.clear+.23*carry.range;
 const priority=clamp(.5+sidePressure(s,id,pressure('bot'))/32);
 const wave=s.wavePressure[id].bot;
 const earlyPenalty=offLaneMultiplier(settings,support.level);
 const risk=clamp(.20+.42*(1-safety)+.15*threat.dive+.11*enemy.aggression
  -.2*priority-.10*wave+.09*(1-earlyPenalty)-(activeRoam(s,opponent)?.12:0),.08,.82);
 const targets=['mid','top','jungle'].map(lane=>{
  const jungleLane=lane==='jungle',lanePressure=sidePressure(s,id,pressure(lane==='top'?'top':'mid'));
  const visionEdge=(vision(id,lane)-vision(opponent,lane))/100;
  const window=clamp(.52-lanePressure/43, .14,.9);
  const tool=jungleLane?kit.jungle:lane==='top'?.66*kit.dive+.34*kit.cc:.7*kit.gank+.3*kit.cc;
  const upcoming=objective&&['grubs','herald'].includes(objective[0])&&objective[1]-s.clock<1.5&&lane!=='mid';
  const reward=(.57*tool+.16*jungleSkill+.11*ours.aggression+.10*window+.09*visionEdge+
    .06*kit.engage+.08*kit.lowResource+.13*settings.patch.jungleSynergy+(upcoming?.14:0))*camille;
  const cost=risk*(lane==='mid'?.87:1.06)+(lane==='mid'?.03:.10)+.19*(1-earlyPenalty)+.17*kit.peel*(1-safety);
  return {lane,risk,net:reward-cost,safety,tool,visionEdge};
 }).sort((a,b)=>b.net-a.net);
 const best=targets[0],tempo=settings.patch.roamingPreference+settings.context;
 if(best.net<=.08)return null;
 const coherence=.39+.30*adaptation+.16*jungleSkill+.15*mastery+clamp(form.activity??0,-1,1)*.04;
 return {...best,targets:targets.filter(t=>t.net>.08),probability:clamp((best.net-.08)*kit.roam**2.15*tempo*coherence*.83,.0,.48),
  support:support.player,escort:jungle.player,move:kit.move};
}

export function camilleRoamFactor(settings,p){
 if(settings.minor<16||p.role!=='SUP'||p.champion!=='Camille')return 1;
 const {before,after,levels}=settings.camille,index=levels.findLastIndex(n=>p.level>=n);
 return .78+.22*after[Math.max(0,index)]/before;
}
export function offLaneMultiplier(settings,level){return level<settings.rules.untilLevel?1-settings.rules.offLanePenalty:1;}
export function roamingTime(s,id,from,to){
 const trip=s.supportRoams?.[id];return trip?Math.max(0,Math.min(to,trip.until)-Math.max(from,trip.start)):0;
}
export function supportQuestValues(settings,p){
 const access=settings.teams[p.team],index=Number(access.ranged),progress=p.supportQuest??0;
 return {minion:settings.rules.questMinion[index],hit:(progress<settings.quest[0]?settings.rules.questHitFirst:settings.rules.questHitSecond)[index],
  completed:progress>=settings.quest[1]};
}
export function marksmanResistanceEdge(s){
 if(!roamingEnabled(s)||s.input.roaming.minor<16)return 0;
 const x=s.input.roaming;
 const edge=id=>{
  const champ=pick(s,id,'BOT'),{mr}=x.teams[id],exposure=x.teams[enemyOf(s,id)].carry.magic;
  if(!champ||!mr)return 0;
  const [base,rate,newBase,newRate]=mr;
  const level=.65*(champ.level-1)+.035*(champ.level*(champ.level+1)/2-1);
  const before=base+rate*level,after=newBase+newRate*level;
  return (1-(100+before)/(100+after))*exposure;
 };
 return edge(s.teams[0])-edge(s.teams[1]);
}

export function roamingStage(event,phase=''){
 if(event==='FST'&&phase)return /SEMI|FINAL/.test(phase)?'knockout':'groups';
 if(event==='MSI'&&phase)return /PI/.test(phase)?'play-in':'bracket';
 if(event==='WORLDS'&&phase)return /PI/.test(phase)?'play-in':/SWISS/.test(phase)?'swiss':'knockout';
 if(event==='LCK_CUP'&&phase)return /SEMI|FINAL|PO|PLAY/.test(phase)?'playoffs':'regular';
 return null;
}

export function roamDraftIntent(t,meta,patch,roll,mastery){
 if(!t||!meta)return null;
 const regular=roamingPatch(t,patch),sample=meta.bottomDuos.reduce((n,p)=>n+p.patchGames,0);
 if(!sample)return null;
 const count=pred=>meta.bottomDuos.reduce((n,p)=>n+(pred(p)?p.patchGames:0),0);
 const rawMage=count(p=>offMetaCarry(t,p.bot))/sample;
 const rawRoam=count(p=>roamingSupport(t,p.support))/sample;
 const candidates=meta.bottomDuos.filter(p=>p.patchGames&&offMetaCarry(t,p.bot));
 const comfort=candidates.length?Math.max(...candidates.map(p=>mastery(p.bot))):48;
 return {bias:regular.draftPriority,mage:roll[0]<clamp(rawMage*(.97+(comfort-48)/180),0,.56),
  roam:roll[1]<clamp(rawRoam,0,.91),mageRate:rawMage,roamRate:rawRoam};
}

export function objectiveTempo(s,location,dead){
 if(!roamingEnabled(s)||!['dragon','elder','baron'].includes(location))return 0;
 const speed=id=>{
  const bot=pick(s,id,'BOT'),kit=s.input.roaming.teams[id].carry;
  if(!bot||dead.includes(bot.player)||bot.role!=='BOT')return 0;
  return (kit.dps-.67)*(.75+.25*Math.min(1,bot.level/12));
 };
 return speed(s.teams[0])-speed(s.teams[1]);
}

// Estimated gold allocation to defensive items when the other team concentrates
// its damage in magic. Offense is traded away when they make that investment.
export function adaptiveResistanceEdge(s,participants,minute){
 if(!roamingEnabled(s))return 0;
 const settings=s.input.roaming,rules=settings.counterBuild;
 if(!rules||!participants||minute<rules.minimumMinute)return 0;
 const damage=[s.input.compositionBlue?.magicShare??.45,s.input.compositionRed?.magicShare??.45];
 const defense=id=>{
  const outgoing=damage[s.teams.indexOf(id)],incoming=damage[1-s.teams.indexOf(id)];
  if(incoming<rules.minimumMagicShare)return 0;
  const readiness=.66+(settings.adaptations[id]??.55)*.33;
  let value=0;
  for(const p of participants[id]){
   const front=['TOP','JGL','SUP'].includes(p.role);
   const threshold=front?rules.frontlineGold:rules.backlineGold;
   if(p.gold<threshold)continue;
   const mr=front?rules.frontlineMr:rules.backlineMr;
   const protection=incoming*mr/(140+mr)-rules.opportunityCost*(front?.65:1.25);
   value+=Math.max(0,protection)*readiness*(front?1.25:1+.15*outgoing);
  }
  return Math.min(.85,value*1.15);
 };
 return defense(s.teams[0])-defense(s.teams[1]);
}
