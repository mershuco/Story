import {activeBattleAnnouncement} from './battle-announcements.js?v=4ca2d8035366';
import {objectiveIcon} from './broadcast-hud.js?v=4ca2d8035366';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clock=s=>`${Math.floor(s/60)}:${String(Math.floor(s%60)).padStart(2,'0')}`;
const buffs=side=>`<div class="power-play-team ${side}">${['baron','elder'].map(kind=>`<article class="power-play-card ${kind}" data-power-play="${side}:${kind}" hidden role="status"><div class="power-owner"></div>${objectiveIcon(kind)}<strong class="power-time"></strong><div class="power-progress"><i></i></div></article>`).join('')}</div>`;
export function powerPlayMarkup(){return `<section class="power-play-strip" aria-label="경기 알림">${buffs('blue')}<div class="combat-announcer" role="status" aria-atomic="true"></div>${buffs('red')}</section>`;}

export function paintBattleAnnouncement(c,set,scene,progress){
 const banner=document.querySelector('.combat-announcer');if(!banner)return;
 const notice=activeBattleAnnouncement(scene,progress),key=notice?`${scene.second}:${notice.at}:${notice.kind}`:'';
 if(banner.dataset.key===key)return;
 banner.dataset.key=key;
 if(!notice){banner.replaceChildren();return;}
 const {kill,kind,team}=notice;
 const name=(id,champion)=>c.state.players[id]?.name??c.E.database().champMap[champion]?.name??id;
 const portrait=(champion)=>`<img class="announcement-portrait" src="https://mershuco.github.io/Story/assets/champions/${esc(champion)}.png" alt="">`;
 const killer=kill?name(kill.killer,kill.killerChampion):null,victim=kill?name(kill.victim,kill.victimChampion):null;
 const text=notice.title??`${killer} 님이 ${victim} 님을 처치했습니다!`;
 const detail=kill&&notice.title?`${killer} → ${victim}`:notice.allocation
  ?Object.entries(notice.allocation).filter(([,n])=>n).map(([id,n])=>`${c.teamName(id)} ${n}`).join(' · ')
  :!kill?`${c.teamName(team)}${notice.soul?' · 드래곤 영혼 획득':''}`:'';
 banner.innerHTML=`<div class="combat-announcement ${team===set.blue?'blue':'red'}" data-announcement-kind="${kind}">
  ${kill?portrait(kill.killerChampion):objectiveIcon(notice.icon)}
  <div class="announcement-text"><strong>${esc(text)}</strong>${detail?`<small>${esc(detail)}</small>`:''}</div>
  ${kill?portrait(kill.victimChampion):''}</div>`;
}
export function powerPlayState(set,timeline,index,progress,second){
 const effective=progress>=.8?index:index-1,snapshot=timeline[effective]?.objectiveState;if(!snapshot)return [];
 const scene=timeline[index],prior=timeline[index-1],gold=id=>(prior?.gold?.[id]??2500)+((scene.gold?.[id]??2500)-(prior?.gold?.[id]??2500))*progress;
 const cards=[];for(const [side,n]of [['blue',0],['red',1]])for(const kind of ['baron','elder']){
  const [until,holders]=snapshot[kind]?.[n]??[0,0];if(!holders||until<=second)continue;
  const id=set[side],enemy=set[side==='blue'?'red':'blue'],captured=timeline.slice(0,effective+1).findLast(e=>e.objective?.kind===kind&&e.objective.team===id);if(!captured)continue;
  const duration=kind==='baron'?180:150,swing=scene===captured?0:Math.round(gold(id)-gold(enemy)-(captured.gold[id]-captured.gold[enemy]));cards.push({side,kind,team:id,holders,seconds:Math.max(0,Math.ceil(until-second)),fraction:Math.max(0,Math.min(1,(until-second)/duration)),gold:swing});
 }return cards;
}
export function paintPowerPlays(c,set,timeline,index,progress,second){
 const cards=powerPlayState(set,timeline,index,progress,second);
 for(const side of ['blue','red'])for(const kind of ['baron','elder']){const el=document.querySelector(`[data-power-play="${side}:${kind}"]`);if(!el)continue;const card=cards.find(x=>x.side===side&&x.kind===kind);el.hidden=!card;if(!card)continue;
  if(el.dataset.team!==card.team){
   el.dataset.team=card.team;
   el.querySelector('.power-owner').innerHTML=`<b>${esc(c.teamName(card.team))}</b><small>${kind==='baron'?'BARON POWER PLAY':'ELDER DRAGON'}</small>`;
  }
  el.querySelector('.power-time').textContent=clock(card.seconds);el.querySelector('.power-progress i').style.width=card.fraction*100+'%';el.setAttribute('aria-label',`${c.teamName(card.team)} ${kind==='baron'?'바론':'장로'} 강화 ${clock(card.seconds)} 남음 · ${card.holders}명 보유`);
 }
 const effective=progress>=.8?timeline[index]:timeline[Math.max(0,index-1)],bounty=effective?.rift?.bounty,banner=document.querySelector('[data-bounty-banner]');if(banner){banner.hidden=!bounty?.team;if(bounty?.team)banner.textContent=`오브젝트 현상금 활성 · ${c.teamName(bounty.team)} · 테두리가 표시된 적 포탑 파괴 시 추가 골드`;}
}
export function playbackIncrement(scene,progress,elapsed,speed){const length=3200+(scene?.announcementExtraMs??0);
 return elapsed/length*speed;}
