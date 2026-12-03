# 2026 비원딜과 서포터 로밍

경기별 원본 집계는 [roaming-observed.json](../../dist/data/season-2026/roaming-observed.json), 스킬셋과 로밍 모델 가중치는 [roaming-tuning.json](../../dist/data/season-2026/roaming-tuning.json)에 있다. 집계는 대회·단계·패치별로 구분한다. 전체 픽·밴·등장 비율은 세트 수를, 라인 기용 비율은 해당 포지션의 두 팀 슬롯 수를 분모로 삼는다. 픽과 밴을 모두 확인할 수 있는 경기만 등장 비율에 넣는다. 개별 비원딜 사례에는 확인 가능한 선수·팀·상대 대회·동료 서포터를 남겼다. AP 빌드 원딜은 챔피언의 분류를 바꾸지 않는다.

Oracle’s Elixir와 ChainCC의 출전 데이터를 합쳐 2,896세트를 집계했다. 지역과 대회는 LCK, LPL, LEC, LCS, LCP, CBLOL, First Stand, MSI, EWC 본선·예선, KeSPA Cup, 월즈를 포함한다. 겹치는 비월즈 표본 2,660세트의 포지션·선수·챔피언이 일치한다. 원본에 불완전한 LPL 기록과 지역 결선 138세트를 ChainCC에서 보완했다. 월즈는 기존 검증 범위를 재사용했다. 이는 공개 원본 수록 범위이며 각 대회 공식 전체 경기와 전수 대조한 수치가 아니다.

- 1월 16일 LCK CUP HLE–T1 2세트에서 Gumayusi의 직스와 Delight의 라칸을 확인했다. 세계 최초 여부는 확인하지 못했다.
- MSI 71세트에서 질문의 다섯 비원딜은 30/142픽이었다. 벨코즈와 탈리야가 각각 한 번 나와 합계는 32/142픽이다. 카밀과 바드는 각각 서포터 16픽과 15픽이다.
- EWC 본선 51세트에서 뽀삐는 6픽·38밴이며 픽은 정글 5, 서포터 1이다. 직스는 전체 16픽과 바텀 15픽, 신드라는 전체 19픽과 바텀 4픽이었다. 예선은 별도 그룹에 기록했다.
- KeSPA Cup은 26.14 30세트, 26.15 24세트, 26.16 7세트로 구분했다. 매니저의 메타 스크림과 듀얼에서 패치를 개별 선택할 수 있다.
- 26.12는 Esports Nations Cup 아시아·동남아/오세아니아 예선에서 사용됐다. 확보한 두 원본에는 검증 가능한 해당 패치의 참가자별 드래프트 표본이 없어, 경기 엔진은 26.11과 이어지는 별도 추정치를 사용한다. MSI 관측치를 이전 패치의 관측치로 채우지 않았다.

[Oracle’s Elixir](https://oracleselixir.com/tools/downloads) · [ChainCC](https://chaincc.lol/free/data/) · [26.12 아시아 예선](https://liquipedia.net/leagueoflegends/Esports_Nations_Cup/2026/Asia) · [KeSPA Cup 경기 목록](https://gol.gg/tournament/tournament-matchlist/KeSPA%20Cup%202026/)

## 게임에서 적용하는 범위

밴픽은 같은 대회·패치의 실제 포지션 기록을 사용하며, 표본이 충분한 대회 단계는 더 높은 가중치를 준다. 기록에서 뽑은 조합 성향에 선수 숙련도와 팀 합, 라인 상성, 피해 유형, 피어리스 소진 상태를 반영한다. 수동 배치는 밴픽 이후 정한다. 대회가 같은 패치를 사용해도 경기 표본을 분리한다.

로밍은 바텀 안전성·웨이브, 서포터의 역할별 능력, 정글 동행, 지형과 시야를 비교해 선택하는 시뮬레이션 행동이다. 실제 위치·시간대 로밍 빈도에 대한 관측 통계는 없다. 로밍이 시작되면 정글·서폿 합류를 기록하고 바텀 공백과 대응, 퀘스트 지연, 캠프·웨이브 경제, 시야와 오브젝트 참여 여부를 이어서 계산한다. 공격 또는 방어에 성공할 확률은 실제 참가자 수와 상황에 따라 변한다.

26.16 이전 타 라인 미니언 골드·경험치 패널티는 3레벨 미만에서 25%, 26.16부터 5레벨 미만에서 33%다. 26.16 서포터 스택의 미니언·챔피언·포탑 진행은 근접 18, 원거리 21이다. 대상 원딜의 마법 저항력은 기본 30과 성장 1.3에서 기본 33과 성장 1.1로 변경됐다. 트리스타나의 이전 기본값은 28이다. 카밀 보호막 비율의 레벨별 변경은 서포터 초반 로밍 판단에 반영한다. 챔피언의 실제 스킬 및 아이템을 프레임 단위로 재현하는 대신 상호작용에 따른 기대값으로 계산한다.

[라이엇 26.11](https://www.leagueoflegends.com/en-us/news/game-updates/league-of-legends-patch-26-11-notes/) · [라이엇 26.12](https://www.leagueoflegends.com/en-us/news/game-updates/league-of-legends-patch-26-12-notes/) · [라이엇 26.16](https://www.leagueoflegends.com/en-us/news/game-updates/league-of-legends-patch-26-16-notes/)
