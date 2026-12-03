import {championCombatProfile,combatLabels,PHASE_MINUTES} from './champion-combat.js?v=d81d82851b23';
import {championLaneCounter} from './lane-counters.js?v=d81d82851b23';
import {championSynergy,synergyKey} from './champion-synergy.js?v=d81d82851b23';

const addResult=(map,key,win)=>{
 const row=map.get(key)??{games:0,wins:0};
 row.games++;row.wins+=win;map.set(key,row);return row;
};

export function seasonChampionEvidence(records,id,role,patch){
 const byPatch=new Map(),byRole=new Map(),bySet=new Map(),opponents=new Map();
 let picks=0,wins=0,bans=0,knownBans=0,contestedPicks=0;
 for(const game of records){
  const sides=game.lineups;
  if(game.bans){
   knownBans++;
   if(game.bans.includes(id))bans++;
   if(sides.some(lineup=>lineup.some(([champion])=>champion===id)))contestedPicks++;
  }
  for(let side=0;side<sides.length;side++){
   const pick=sides[side].find(([champion])=>champion===id);
   if(!pick)continue;
   const [,position,,won]=pick;
   addResult(byRole,position,won);
   if(position!==role)continue;
   picks++;wins+=won;
   addResult(byPatch,game.patch,won);addResult(bySet,game.set,won);
   const rival=sides[1-side].find(([,position])=>position===role)?.[0];
   if(rival)addResult(opponents,rival,won);
  }
 }
 const matchups=[...opponents].map(([champion,result])=>({champion,...result,
  edge:championLaneCounter({champion:id,role},{champion,role})})).sort((a,b)=>b.games-a.games||a.champion.localeCompare(b.champion));
 const patches=[...byPatch].sort(([a],[b])=>b.localeCompare(a,undefined,{numeric:true}));
 return {picks,wins,bans,knownBans,contestedPicks,byRole,bySet,patches,matchups,current:byPatch.get(patch)};
}

export function championInsightMarkup(c,view,id,role){
 const {E,esc}=c,details=seasonChampionEvidence(view.records,id,role,view.patch);
 const {picks,wins,bans,knownBans,contestedPicks,byRole,bySet,patches,matchups,current}=details;
 const profile=championCombatProfile(id),labels=combatLabels(id);
 const rate=(w,n)=>Math.round(100*w/n)+'%';
 const stat=(name,value)=>'<div><dt>'+esc(name)+'</dt><dd>'+esc(value)+'</dd></div>';
 const name=id=>E.database().champMap[id]?.name??id;
 return `<details class="season-champion-insight"><summary>${esc(name(id))} · 상세 분석</summary>
  <dl class="season-insight-data">
   ${stat('대회 실전',picks?`${picks}픽 · ${wins}승 (${rate(wins,picks)})${picks<5?' · 소표본':''}`:'이 라인 출전 기록 없음')}
   ${stat('현재 패치',current?`${current.games}픽 · ${current.wins}승`:'이 라인 출전 기록 없음')}
   ${stat('전 포지션 픽·밴',knownBans?`${knownBans}세트 기준 ${contestedPicks}픽 · ${bans}밴 (${rate(bans+contestedPicks,knownBans)})`:'확인된 밴 기록 없음')}
   ${byRole.size?stat('출전 포지션',[...byRole].sort(([,a],[,b])=>b.games-a.games).map(([r,v])=>r+' '+v.games+'픽').join(' · ')):''}
   ${bySet.size>1?stat('세트별 픽',[...bySet].sort(([a],[b])=>a-b).map(([n,v])=>n+'세트 '+v.games+'픽').join(' · ')):''}
   ${patches.length>1?stat('패치별 픽·승',patches.map(([v,r])=>E.patchLabel(v)+' '+r.games+'픽 '+r.wins+'승').join(' · ')):''}
   ${matchups.length?stat('같은 라인 맞대결',matchups.slice(0,4).map(r=>name(r.champion)+' '+r.wins+'승 '+(r.games-r.wins)+'패'+(r.edge?' ('+(r.edge>0?'상성 우세':'상성 열세')+')':'')).join(' · ')):''}
  </dl>
  <div class="season-insight-profile"><strong>게임 내 전력 곡선</strong><span>${esc(labels.join(' · ')||'균형형')}</span>
   <div class="season-insight-curve">${profile.curve.map((value,i)=>`<div><meter min="0" max="5" value="${value}" aria-label="${PHASE_MINUTES[i]}분 전력"></meter><small>${PHASE_MINUTES[i]}분</small></div>`).join('')}</div>
  </div></details>`;
}

export function observedSkillTrios(records,{patch,champion='',picked=[],available=()=>true}={}){
 const results=new Map();
 for(const game of records)for(const lineup of game.lineups){
  const members=[...lineup].sort(([a],[b])=>a.localeCompare(b));
  for(let i=0;i<members.length-2;i++)for(let j=i+1;j<members.length-1;j++)for(let k=j+1;k<members.length;k++){
   const triple=[members[i],members[j],members[k]],ids=triple.map(([id])=>id);
   if((champion&&!ids.includes(champion))||!ids.every(id=>picked.includes(id)||available(id)))continue;
   const links=[[i,j],[i,k],[j,k]].map(([a,b])=>championSynergy(synergyKey(members[a][0],members[b][0]))).filter(Boolean);
   if(links.length<2)continue;
   const key=triple.map(([id,role])=>id+':'+role).join('/');
   const result=addResult(results,key,triple[0][3]);
   Object.assign(result,{key,ids,roles:triple.map(([,role])=>role),links,have:ids.filter(id=>picked.includes(id)).length,
    patchGames:(result.patchGames??0)+Number(game.patch===patch)});
  }
 }
 return [...results.values()].sort((a,b)=>b.have-a.have||b.patchGames-a.patchGames||b.games-a.games||a.key.localeCompare(b.key));
}
