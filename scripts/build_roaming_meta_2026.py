"""Build verified patch/stage draft metrics and observed bot lane pairings."""
import collections as C
import csv
import gzip
import hashlib
import json
import re
import sys
from pathlib import Path

from build_draft_meta_2026 import EXPECTED, ROLES, ROOT, SOURCE, event, norm

ROAM_REGIONS = {'LCK', 'LPL', 'LEC', 'LCS', 'LCP', 'CBLOL'}
SPECIAL = {'FST', 'MSI', 'EWC', 'KeSPA Cup', 'WLDs'}
TARGET = ROOT / 'dist/data/season-2026'
MARKSMEN = set('Aphelios Ashe Caitlyn Corki Draven Ezreal Jhin Jinx Kaisa Kalista KogMaw Lucian MissFortune Samira Senna Sivir Smolder Tristana Twitch Varus Vayne Xayah Yunara Zeri'.split())

def scope(row):
 league, date, playoff = row['league'], row['date'], row['playoffs']=='1'
 if league == 'EWC':
  return ('EWC' if playoff else 'EWC_QUALIFIERS', 'main' if playoff else 'qualifier', 'INT')
 if league == 'KeSPA Cup':
  stage = 'groups' if date[:10]<='2026-07-28' else 'playoffs'
  return 'KESPA',stage,'LCK'
 if league in ('FST', 'MSI', 'WLDs'):
  if league=='WLDs' and date<'2026-10-15':return None
  stage = ('groups' if date[:10]<'2026-03-21' else 'knockout') if league=='FST' else (
   ('play-in' if date[:10]<='2026-07-01' else 'bracket') if league=='MSI' else
   ('play-in' if date[:10]<='2026-10-18' else 'swiss' if date[:10]<'2026-11-01' else 'knockout'))
  return ('WORLDS' if league=='WLDs' else league), stage, 'INT'
 key=event(row)
 return (key or league+' '+(row['split'] or 'Qualifier'), 'playoffs' if playoff else 'regular',league)

def patch(s):
 major,minor=s.split('.')[:2]
 return f'{int(major)}.{int(minor)}.1'

def build(source,chain,chain_teams):
 raw=source.read_bytes()
 digest=hashlib.sha256(raw).hexdigest()
 if digest!=EXPECTED:raise ValueError('Unreviewed Oracle’s Elixir source')
 names=json.loads((ROOT/'research/mastery-champion-names.json').read_text())
 aliases={norm(v):ch['id'] for ch in names for v in (ch['id'],ch['nameEn'])}
 base=json.loads((TARGET/'draft-meta.json').read_text())
 groups=C.defaultdict(list)
 for r in csv.DictReader(raw.decode('utf-8-sig').splitlines()):
  if int(r['year'])==2026 and r['league'] in ROAM_REGIONS|SPECIAL and scope(r):
   groups[r['gameid']].append(r)
 audit=C.Counter(); games=[]; lookup={}
 for gid,rows in sorted(groups.items()):
  p=[r for r in rows if r['position'] in ROLES]
  t=[r for r in rows if r['position']=='team']
  audit['oracleScanned']+=1
  if (len(p)!=10 or len(t)!=2 or len({(r['side'],r['position']) for r in p})!=10
      or any(r['datacompleteness']!='complete' or not r['patch'] for r in rows)
      or any(norm(r['champion']) not in aliases for r in p)):
   audit['oracleExcluded']+=1
   continue
  row=t[0]
  ban_ids={aliases.get(norm(r['ban'+str(i)])) for r in t for i in range(1,6)}-{None}
  lineups=[[[aliases[norm(r['champion'])],ROLES[r['position']],r['playername'],int(r['result'])] for r in p if r['side']==side] for side in ('Blue','Red')]
  if len({r[0] for side in lineups for r in side})!=10 or ban_ids.intersection(r[0] for side in lineups for r in side):
   audit['oracleExcluded']+=1
   continue
  tournament,stage,region=scope(row)
  g=dict(id=gid,event=tournament,stage=stage,region=region,patch=patch(row['patch']),date=row['date'],set=int(row['game']),
         bans=sorted(ban_ids) if len(ban_ids)==10 else None,lineups=lineups,teams=[r['teamname'] for side in ('Blue','Red') for r in t if r['side']==side],source='oracle')
  lookup[(gid,row['date'])]=g;games.append(g)
 with gzip.open(chain,'rt',encoding='utf-8-sig') as handle:
  grouped=C.defaultdict(list); world_teams=C.defaultdict(dict)
  for r in csv.DictReader(handle):
   if r['league']=='WLDs':world_teams[r['game_id'],r['date']][r['side']]=r['team_name']
   if r['year']=='2026' and r['league'] in (ROAM_REGIONS|SPECIAL)-{'WLDs'} and r['position'] in ROLES:
    grouped[r['game_id'],r['date']].append(r)
 with gzip.open(chain_teams,'rt',encoding='utf-8-sig') as handle:
  chain_index=C.defaultdict(list)
  for r in csv.DictReader(handle):
   key=r['game_id'],r['date']
   if key in grouped and key not in lookup:chain_index[key].append(r)
 for key,rows in grouped.items():
  if key in lookup:
   game=lookup[key]
   if sorted((r['side'],ROLES[r['position']],aliases.get(norm(r['champion'])) or '',r['playername'].lower()) for r in rows)==sorted(
    (side,r,c,p.lower()) for side,line in zip(('Blue','Red'),game['lineups']) for c,r,p,_ in line):
    audit['chainCrosschecked']+=1
   else:audit['chainMismatched']+=1
   continue
  team_rows=chain_index.get(key,[])
  if (len(rows)!=10 or len(team_rows)!=2 or len({(r['side'],r['position']) for r in rows})!=10
      or any(not r['patch'] or norm(r['champion']) not in aliases for r in rows)):
   audit['chainExcluded']+=1;continue
  tournament,stage,region=scope(rows[0])
  lineups=[[[aliases[norm(r['champion'])],ROLES[r['position']],r['playername'],int(str(r['result']).upper() in ('TRUE','1'))] for r in rows if r['side']==side] for side in ('Blue','Red')]
  ban_ids={aliases.get(norm(r['ban'+str(i)])) for r in team_rows for i in range(1,6)}-{None}
  picks={r[0] for lineup in lineups for r in lineup}
  if len(picks)!=10 or picks&ban_ids:
   audit['chainExcluded']+=1;continue
  gid,date=key
  games.append(dict(id=gid,event=tournament,stage=stage,region=region,patch=patch(rows[0]['patch']),date=date,
   set=int(team_rows[0]['game_number']),bans=sorted(ban_ids) if len(ban_ids)==10 else None,lineups=lineups,
   teams=[r['team_name'] for side in ('Blue','Red') for r in team_rows if r['side']==side],source='chain'))
  audit['chainSupplement']+=1
 for world in base['records']:
  if world['event']!='WORLDS' or world['bans'] is not None:continue
  scope_key,stage,region=scope({'league':'WLDs','date':world['date'],'playoffs':'0'})
  names_for_game=world_teams[world['id'],world['date']]
  games.append({**world,'event':scope_key,'stage':stage,'region':region,
   'teams':[names_for_game.get(side) for side in ('Blue','Red')],'source':'chain'})
 enc=json.loads((ROOT/'research/2026/enc26-asia-sample.json').read_text())
 games.extend({**g,'source':'rft'} for g in enc['records'])
 rows=C.defaultdict(list); examples=[]; extra=[]
 for g in sorted(games,key=lambda g:(g['date'],g['id'])):
  rows[g['event'],g['stage'],g['patch'],g['region']].append(g)
  if g['event'] in ('EWC','KESPA','ENC_ASIA'):extra.append({k:g[k] for k in ['id','event','stage','patch','date','set','bans','lineups']})
  for side,lineup in enumerate(g['lineups']):
   bot=next(p for p in lineup if p[1]=='BOT')
   if bot[0] in MARKSMEN:continue
   support=next(p for p in lineup if p[1]=='SUP')
   examples.append(dict(id=g['id'],date=g['date'],set=g['set'],patch=g['patch'],event=g['event'],stage=g['stage'],
      team=g['teams'][side] if g['teams'] else None,champion=bot[0],player=bot[2],support=support[0],supportPlayer=support[2],win=bot[3],source=g['source']))
 reports=[]
 for (tournament,stage,version,region),sets in sorted(rows.items()):
  picks=C.Counter();bans=C.Counter();knownPicks=C.Counter();roles=C.Counter();wins=C.Counter();duos=C.Counter()
  known=sum(g['bans'] is not None for g in sets)
  for g in sets:
   bans.update(g['bans'] or ())
   for lineup in g['lineups']:
    for c,r,_,won in lineup:
     picks[c]+=1;roles[c,r]+=1;wins[c,r]+=won
     if g['bans'] is not None:knownPicks[c]+=1
    duos[(next(p[0] for p in lineup if p[1]=='BOT'),next(p[0] for p in lineup if p[1]=='SUP'))]+=1
  n=len(sets)
  rates=lambda k,n:round(k/n,5) if n else None
  champions=[]
  for cid in sorted(picks.keys()|bans.keys()):
   for role in [r for r in ROLES.values() if roles[cid,r]] or [None]:
    champions.append({'championId':cid,'championRole':role,'pickCount':picks[cid],'banCount':bans[cid] if known else None,
      'rolePickCount':roles[cid,role],'pickRate':rates(picks[cid],n),'banRate':rates(bans[cid],known),
      'presenceRate':rates(bans[cid]+knownPicks[cid],known),'rolePickRate':rates(roles[cid,role],2*n) if role else None,
      'winRate':rates(wins[cid,role],roles[cid,role])})
  reports.append(dict(season=2026,patch=version,tournament=tournament,tournamentStage=stage,region=region,
    totalGames=n,banKnownGames=known,firstDate=min(g['date'] for g in sets),lastDate=max(g['date'] for g in sets),verified=True,estimated=False,
    source=sorted({g['source'] for g in sets}),champions=champions,bottomDuos=[[a,b,n] for (a,b),n in sorted(duos.items())]))
 return dict(season=2026,source=SOURCE,sha256=digest,audit=dict(audit),scope='Complete rows in the pinned sources; full tournament completeness and actual support routes not inferred.',
  coverageNotes={'16.12.1':{'verifiedPatchUse':True,'verifiedChampionData':True,'verifiedGameCount':len(enc['records']),'scoreboard':enc['source'],
    'event':'Esports Nations Cup Asia and SEA/Oceania Qualifiers','source':'https://liquipedia.net/leagueoflegends/Esports_Nations_Cup/2026/Asia'}},
  supplementSource='https://chaincc.lol/free/data/',stages={g['id']:g['stage'] for g in games},reports=reports,nonMarksmanGames=examples,extraDraftRecords=extra)

if __name__=='__main__':
 payload=build(Path(sys.argv[1]),Path(sys.argv[2]),Path(sys.argv[3]))
 (TARGET/'roaming-observed.json').write_text(json.dumps(payload,ensure_ascii=False,separators=(',',':'))+'\n')
 print(len(payload['reports']),sum(r['totalGames'] for r in payload['reports']),len(payload['nonMarksmanGames']),len(payload['extraDraftRecords']),payload['audit'])
