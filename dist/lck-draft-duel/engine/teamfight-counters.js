// Relative exposure of the champion's usual teamfight tools. Stoppable dashes,
// protected dashes and blinks are intentionally separate (e.g. Vi Q vs. R).
const exposure={
 dash:{
  Ahri:.8,Akali:.95,Ambessa:1,Belveth:1,Briar:.72,Camille:1,Diana:.95,Ekko:.77,Elise:.45,
  Fiora:.65,Fizz:.7,Gnar:.55,Gragas:.65,Gwen:.66,Hecarim:.56,Irelia:1,JarvanIV:.86,
  Jax:.85,Jayce:.34,Kaisa:.82,Kalista:.92,Kayn:.65,Kled:.55,Kindred:.6,KSante:.72,
  Leblanc:.95,LeeSin:1,Lucian:.56,MonkeyKing:.88,Nidalee:.58,Nilah:.85,Pantheon:.66,
  Qiyana:.86,Rakan:1,RekSai:.53,Rell:.97,Renekton:.91,Riven:.95,Samira:.92,Sejuani:.81,
  Shen:.81,Sylas:.93,Talon:.48,Tristana:.53,Tryndamere:.61,Urgot:.52,Vayne:.58,Vi:.56,
  Viego:.56,XinZhao:.86,Yasuo:1,Yone:.7,Yunara:.46,Zac:.92,Zeri:.58,
 },
 commit:{Malphite:1,Nocturne:1,Katarina:1,Zed:.85,MasterYi:.9,Olaf:.9,Naafiri:.9},
 missile:{
  Ahri:.72,Aphelios:.69,Ashe:1,Brand:.65,Caitlyn:.91,Draven:.82,Ezreal:1,Hwei:.61,
  Jayce:.9,Jhin:.75,Jinx:.86,Kaisa:.68,Kalista:.8,Leona:.58,Lux:.72,Morgana:.74,
  Nautilus:.71,Nidalee:.93,Rumble:.2,Sejuani:.75,Sivir:.86,Smolder:.65,Thresh:.7,
  Varus:1,Vex:.66,Xayah:.75,Zoe:.94,
 },
 burst:{
  Ahri:.6,Akali:.85,Annie:.92,Elise:.75,Fizz:.95,Katarina:.9,Kennen:.75,KhaZix:.93,
  Leblanc:1,Lissandra:.76,Nocturne:.72,Qiyana:.93,Rengar:1,Syndra:1,Talon:.92,Veigar:.95,
  Vex:.93,Vi:.67,Zed:1,Zoe:.84,
 },
 attacks:{
  Aphelios:.92,Ashe:.85,Caitlyn:.88,Draven:.94,Jinx:1,Kalista:.94,KogMaw:1,Lucian:.74,
  MasterYi:1,Tristana:.88,Tryndamere:1,Twitch:1,Varus:.68,Vayne:.97,Xayah:.83,Yunara:1,Zeri:.96,
 },
};
const responses={
 Poppy:['dash',1.15,3],Taliyah:['dash',.94,3],Cassiopeia:['dash',.68,3],Singed:['dash',.6,3],
 Janna:['commit',.94,6],Gragas:['commit',.63,6],Azir:['commit',.6,6],
 Braum:['missile',.84,3],Yasuo:['missile',.85,3],Samira:['missile',.54,3],
 Kindred:['burst',.85,6],Zilean:['burst',.71,6],Taric:['burst',.68,6],
 Renata:['attacks',.79,6],Jax:['attacks',.57,3],Shen:['attacks',.53,3],
};
const bottlenecks=new Set(['dragon','baron','elder','grubs','herald','siege']);
const threat=(kind,id)=>kind==='commit'?Math.max(exposure.commit[id]??0,(exposure.dash[id]??0)*.9):exposure[kind][id]??0;

// Combat modifiers, rather than a flat rating for owning a counter champion.
export function teamfightCounterEdge(blue,red,{minute,kind,health=()=>1}){
 if(Math.min(blue.length,red.length)<3||['solo-kill','duo-kill','gank','dive','skirmish'].includes(kind))return 0;
 const ready=p=>.45+health(p)*.55;
 const score=(own,opponent)=>{
  const groups=new Map();
  for(const p of own){
   const response=responses[p.champion];if(!response)continue;
   const [type,power,requiredLevel]=response;
   if((p.level??(minute>=6?6:3))<requiredLevel)continue;
   const threats=opponent.map(q=>threat(type,q.champion)*ready(q)).sort((a,b)=>b-a);
   const pressure=threats.reduce((total,value,index)=>total+value*.68**index,0);
   const terrain=bottlenecks.has(kind)&&(type==='dash'||type==='missile'||type==='attacks')?1.12:1;
   const value=power*pressure*terrain*ready(p);
   groups.set(type,[...(groups.get(type)??[]),value]);
  }
  const combined=[...groups.values()].reduce((total,values)=>total+values.sort((a,b)=>b-a).reduce((sum,value,i)=>sum+value*.4**i,0),0);
  return Math.min(3.1,combined)*(.72+Math.min(own.length,opponent.length)*.056);
 };
 return score(blue,red)-score(red,blue);
}
