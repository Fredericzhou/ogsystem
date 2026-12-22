# Team Site 涓汉鎵ц鐗堬細鍙墽琛屼笌楠屾敹鏂规

> **瀹炴柦鍩虹嚎锛堝凡纭锛?*锛氶噰鐢?Task / Run / Schedule 鐨勬蹇靛垎灞傦紝閲囩敤鍚庣棰嗗煙銆佸簲鐢ㄦ湇鍔°€佹寔涔呭寲銆丄PI銆乀eam Site 鍓嶇浜斿眰缁撴瀯銆傛棩甯镐氦浜掓敹鏁涘埌鈥滀竴涓墽琛屽伐浣滃彴 + 涓€涓?Task 璇︽儏鎺у埗闈㈡澘 + 涓€涓珮绾ф娊灞夆€濄€傛湰鏂规鍙湇鍔′釜浜烘湰鍦版墽琛岀鐞嗭紝涓嶅紩鍏ユ暟鎹簱銆佺櫥褰曘€佸浜哄崗浣滄垨閫氱敤宸ヤ綔娴佹鏋躲€?

## 0. 鍒嗗眰鍜屾ā鍧楀寲鍩虹嚎

### 0.1 浜斿眰鑱岃矗

| 灞?| 璐熻矗鍐呭 | 涓嶈礋璐ｅ唴瀹?|
| --- | --- | --- |
| 棰嗗煙灞?| Task銆丷un銆丼chedule 鏁版嵁妯″瀷锛涚姸鎬佽縼绉伙紱鎭㈠濂戠害锛涘箓绛夐敭瑙勫垯 | HTTP銆丏OM銆佹枃浠惰矾寰勬嫾鎺ャ€侀〉闈㈠竷灞€ |
| 搴旂敤灞?| 鍒涘缓/鍚姩/鏆傚仠/缁х画/鍙栨秷/閲嶈瘯 Task锛沘ttempt 鍏宠仈锛涙仮澶嶅垽鏂紱璁″垝鍒版湡澶勭悊 | 鐩存帴娓叉煋椤甸潰銆侀噸澶嶅畾涔夌姸鎬佽縼绉?|
| 鎸佷箙鍖栧眰 | `project.json`銆乣.ogs/runs/<runId>/`銆乣.site/schedules.json` 鐨勮鍐欍€乻chema 鏍￠獙銆佸啓閿併€佸師瀛愭浛鎹?| 鍐冲畾鎸夐挳銆佹敼鍙樹笟鍔＄姸鎬佽涔?|
| API 灞?| 璺敱鍙傛暟鏍￠獙銆佽皟鐢ㄥ簲鐢ㄦ湇鍔°€佽繑鍥?DTO 鍜?`allowedActions`銆侀敊璇爜鍏煎 | 淇濆瓨绗簩濂楃姸鎬併€佸湪璺敱涓疄鐜颁笟鍔℃祦绋?|
| Team Site 鍓嶇灞?| 宸ヤ綔鍙般€乀ask 璇︽儏銆佺粍浠剁粍鍚堛€佽矾鐢卞拰 API 璋冪敤銆佸搷搴斿紡甯冨眬 | 鐩存帴璇诲啓鏂囦欢銆佸鍒跺悗绔姸鎬佹満銆佸垱寤虹浜屼釜 API client |

渚濊禆鏂瑰悜鍥哄畾涓猴細

```text
Team Site UI -> API -> 搴旂敤灞?-> 棰嗗煙灞?
                         |
                         -> 鎸佷箙鍖栧眰
```

棰嗗煙灞備笉渚濊禆 API銆佹祻瑙堝櫒鎴栨枃浠剁郴缁燂紱鎸佷箙鍖栧眰涓嶅悜鍓嶇鏆撮湶鍐呴儴鏂囦欢缁撴瀯銆俈isualizer 淇濇寔鐜版湁鐙珛妯″潡锛屼笉鎺ョ Team Site 鐨?Task 鐘舵€佸拰鎸夐挳鏉冮檺銆?

### 0.2 妯″潡杈圭晫

鍚庣鍙寜鑱岃矗鎷嗗垎锛屼笉鎸夋瘡涓瓧娈垫垨姣忎釜鎸夐挳鎷嗘垚灏忔ā鍧椼€傜涓€闃舵鐨勭ǔ瀹氳竟鐣屽涓嬶細

```text
apps/team-site/domain/
  task.mjs              # Task 妯″瀷鍜?Task 杩佺Щ
  run.mjs               # Run 妯″瀷鍜?Run 杩佺Щ
  execution-state.mjs   # 鍏变韩鐘舵€佸绾﹀拰 allowedActions
  schedule.mjs          # 杞婚噺璁″垝妯″瀷鍜?occurrence 瑙勫垯

apps/team-site/application/
  task-service.mjs      # Task 鍒涘缓銆佸惎鍔ㄣ€佹殏鍋溿€佺户缁€佸彇娑堛€侀噸璇?
  run-service.mjs       # Run 鍏宠仈銆佹仮澶嶆牎楠屻€乤ttempt 璇诲彇
  schedule-service.mjs  # 鍒版湡鎵弿銆乵issed銆佸箓绛夊拰鍐茬獊澶勭悊

apps/team-site/persistence/
  project-store.mjs     # project.json 鍜?taskRecords
  run-store.mjs         # .ogs/runs/<runId>/ 璇佹嵁鍜岀姸鎬?
  schedule-store.mjs    # .site/schedules.json
  atomic-write.mjs      # 鍐欓攣銆佷复鏃舵枃浠躲€佸師瀛愭浛鎹㈠拰鎭㈠

apps/team-site/http/
  task-routes.mjs
  run-routes.mjs
  schedule-routes.mjs
```

瀹為檯鏂囦欢鍚嶅彲浠ラ€傞厤鐜版湁浠ｇ爜锛涙ā鍧楄亴璐ｅ拰渚濊禆鍏崇郴涓嶈兘鏀瑰彉銆傚凡鏈?`task.mjs`銆乣run.mjs`銆乣contracts.mjs` 搴斾紭鍏堝湪鍘熶綅缃紨杩涳紝鍙湁鑱岃矗宸茬粡绋冲畾涓旀媶鍒嗚兘鍑忓皯鑰﹀悎鏃舵墠绉诲姩鏂囦欢銆傜姝㈠缓绔嬬浜屽 Task/Run 鐘舵€佸鍣ㄣ€佺浜屽 API client 鎴栫浜屽璺敱鍣ㄣ€?

### 0.3 鍓嶇妯″潡杈圭晫

Team Site 鍙媶 `apps/team-site/public/app`锛岀淮鎸佷笁绫诲墠绔ā鍧楋細

- `core/`锛氱幇鏈?router銆丄PI 灏佽銆佸叏灞€椤甸潰鐘舵€佸拰 i18n銆?
- `views/`锛氬伐浣滃彴銆乀ask 璇︽儏銆侀」鐩拰璁剧疆椤甸潰鐨勯〉闈㈢紪鎺掋€?
- `components/`锛歍ask 琛屻€佹搷浣滄爮銆乤ttempt 鍒楄〃銆佽鍒掔紪杈戝櫒銆佹椂闂寸嚎鍜岄珮绾ф娊灞夌瓑鍙鐢ㄨ鍥鹃儴浠躲€?

缁勪欢鍙帴鏀舵暟鎹拰鍥炶皟锛屼笉鐩存帴鍐冲畾鐘舵€佽縼绉伙紱椤甸潰鍙皟鐢ㄤ竴涓?API 灏佽銆傜粍浠舵暟閲忎互澶嶇敤涓烘潯浠讹紝鍗曟浣跨敤涓旀病鏈夌嫭绔嬭亴璐ｇ殑浠ｇ爜淇濈暀鍦ㄦ墍灞?view 涓紝閬垮厤涓轰簡妯″潡鍖栦骇鐢熺浜屽鍓嶇銆?

### 0.4 浜や簰鏀舵暃鍘熷垯

- 宸ヤ綔鍙版槸鍞竴鏃ュ父鍏ュ彛锛岃礋璐ｆ壘 Task銆佸垱寤?Task 鍜屾煡鐪嬪緟澶勭悊椤广€?
- Task 璇︽儏鏄敮涓€鏃ュ父鎺у埗涓績锛屾墍鏈夊紑濮嬨€佹殏鍋溿€佺户缁€佸彇娑堝拰閲嶈瘯閮藉湪椤堕儴鎿嶄綔鏍忓畬鎴愩€?
- Schedule 閰嶇疆鍐呭祵 Task 璇︽儏锛屼笉鎻愪緵鐙珛椤跺眰璁″垝涓績銆?
- Run 娣遍摼鎺ョ户缁繚鐣欙紝榛樿浠?Task 璇︽儏鐨勯珮绾ф娊灞夋墦寮€锛涢珮绾т俊鎭寘鎷椂闂寸嚎銆乧heckpoint銆佹棩蹇椼€佽瘉鎹拰 attempt 宸紓銆?
- 姣忎釜鐘舵€佸彧鎻愪緵涓€涓富鎿嶄綔锛屾寜閽敱鍚庣 `allowedActions` 鐢熸垚銆?
- 涓嶅鍔犻灞忔暟鎹ぇ灞忋€佸灞傚脊绐椼€佸鏉傛棩鍘嗘垨鐙珛鐨勨€滆繍琛屾帶鍒堕〉鈥濄€?

涓婅堪鍘熷垯鏄粨鏋勭害鏉燂紝涓嶆槸瑙嗚鍋忓ソ锛涗换浣曟柊澧為〉闈㈡垨妯″潡閮藉繀椤诲湪鏈枃浠剁殑鑼冨洿杈圭晫鍜岄獙鏀堕」涓櫥璁般€?

## 1. 鐩爣

鎶?Team Site 鏀舵暃涓轰釜浜烘湰鍦版墽琛岀鐞嗗伐鍏凤紝鏀寔锛?

- 鍒涘缓鍜屾煡鐪?Task
- 鍚姩銆佹殏鍋溿€佺户缁€佸彇娑?
- 浠?checkpoint 缁х画褰撳墠 Run
- 澶辫触鍚庡垱寤烘柊鐨勯噸璇?Run
- 鏌ョ湅 Task 鐨勫叏閮?Run attempts
- 鏌ョ湅杈撳叆銆佺姸鎬併€佽緭鍑哄拰璇佹嵁宸紓
- 鏈嶅姟閲嶅惎鍚庡垽鏂摢浜?Run 鍙互缁х画
- 鍗曟銆佹瘡鏃ャ€佹瘡鍛ㄥ畾鏃跺惎鍔?

鏈柟妗堜紭鍏堜繚璇佹墽琛岄棴鐜拰闀挎湡缁存姢锛屼笉鎵╁睍涓哄浜哄崗浣滃钩鍙版垨閫氱敤宸ヤ綔娴佸钩鍙般€?

## 2. 鑼冨洿杈圭晫

### 绾冲叆鑼冨洿

- `apps/team-site` 鐨勪釜浜轰换鍔＄晫闈㈠拰 API
- Team Site 褰撳墠鐨勬枃浠舵寔涔呭寲妯″瀷
- Project Task 涓?Project Run 鐨勫叧鑱?
- 鏈湴鏆傚仠銆佹仮澶嶃€侀噸璇曞拰瀹氭椂鍚姩
- Team Site 椤甸潰鎷嗗垎

### 鏄庣‘涓嶅仛

- 鐧诲綍銆佺鎴峰拰澶氫汉鍗忎綔
- 鏁版嵁搴撱€佽繙绋嬪璞″瓨鍌ㄥ拰澶氬疄渚嬮儴缃?
- 閫氱敤 Cron 缂栬緫鍣ㄥ拰鏃ュ巻鎷栨嫿
- 鑷姩琛ユ墽琛屽拰澶嶆潅渚濊禆璋冨害
- Team Site 涓?Visualizer 鐨勫叡浜?UI 缁勪欢搴?
- Visualizer 鍓嶇閲嶆瀯
- 棣栧睆鏁版嵁澶у睆鍜屽鏉傚浘璋变氦浜?
- 璁¤垂銆侀厤棰濄€佷紒涓氶€氱煡鍜?SaaS 绠＄悊鍚庡彴

## 3. 褰撳墠鏁版嵁浜嬪疄

褰撳墠 Team Site 宸叉湁 Task 妯″瀷锛?

- Task 鎸佷箙鍖栧湪椤圭洰 `.site/project.json` 鐨?`taskRecords[]`
- Task 閫氳繃 `currentRunId` 鎸囧悜褰撳墠 Run
- Task 閫氳繃 `runIds[]` 淇濈暀鍘嗗彶 attempts
- Run 璇佹嵁浣嶄簬椤圭洰 `.ogs/runs/<runId>/`
- Task API 浣嶄簬 `/api/v2/projects/:projectId/tasks`
- Run API 浣嶄簬 `/api/v2/projects/:projectId/tasks/:taskId/runs/:runId/...`

绗竴闃舵缁х画浣跨敤杩欎釜妯″瀷锛屼笉鏂板缓鏁版嵁搴擄紝涔熶笉鎷嗘垚鐙珛浠诲姟鏂囦欢鐩綍銆?

## 4. 鐜扮姸鐘舵€佹満鍜屽吋瀹圭瓥鐣?

### Team Site 褰撳墠鏉冨▉鐘舵€?

褰撳墠 Team Site 鐨勭姸鎬佹潵婧愭槸锛?

- Task锛歚apps/team-site/domain/task.mjs`
- Run锛歚apps/team-site/domain/run.mjs` 鍜?`apps/team-site/domain/contracts.mjs`
- Run 鐘舵€佹枃浠讹細`.ogs/runs/<runId>/control/state.json`
- Task 鐘舵€佹姇褰憋細`.site/project.json` 鐨?`taskRecords[]`

褰撳墠 Task 鐘舵€佷负锛?

```text
queued, planning, ready, running, pause_requested, paused,
waiting_review, cancel_requested, completed, failed, cancelled, deleted
```

褰撳墠 Run 鐘舵€佷负锛?

```text
planning, ready, running, pause_requested, paused,
waiting_review, cancel_requested, completed, failed, cancelled
```

`starting`銆乣stopping`銆乣stopped`銆乣reviewing` 绛夊悕绉板鏋滃嚭鐜板湪 Runtime銆乂isualizer 鎴?Studio Simulation 鎶曞奖涓紝灞炰簬涓婂眰鏄剧ず鐘舵€侊紝涓嶈兘鐩存帴瑕嗙洊 Team Site 鐨勬潈濞佺姸鎬併€傝繘鍏?Phase 1 鍓嶅繀椤婚€愪竴鐧昏鏉ユ簮鍜屾槧灏勶細

| 涓婂眰鐘舵€?| Team Site 鏄犲皠 | 澶勭悊鏂瑰紡 |
| --- | --- | --- |
| starting | planning / ready / running | 渚濇嵁 Run 鏉冨▉鐘舵€佹樉绀?|
| stopping | cancel_requested | 鏄剧ず涓哄彇娑堣姹備腑 |
| stopped | cancelled 鎴?Studio 涓撳睘缁堟€?| 鐢辫繍琛岄鍩熷喅瀹氾紝涓嶈兘鍐欏叆 Task |
| reviewing | waiting_review | 缁熶竴鏄剧ず涓虹瓑寰呭鏍?|

濡傛灉鐜扮姸浠ｇ爜纭浜嗕笉鍚屽惈涔夛紝蹇呴』鍏堟洿鏂拌繖寮犺〃鍜屽绾︽祴璇曪紝鍐嶄慨鏀圭姸鎬佸疄鐜般€?

### 杩佺Щ鍏煎瑙勫垯

1. 涓嶅垹闄ょ幇鏈夌姸鎬佸悕銆?
2. 涓嶇洿鎺ユ妸 Runtime/Visualizer 鐨勬樉绀虹姸鎬佸啓鍏?Task銆?
3. 鏂板鐘舵€佸墠蹇呴』鎻愪緵鏃ф暟鎹鍙栨槧灏勫拰杩佺Щ娴嬭瘯銆?
4. API 淇濈暀鐜版湁璺敱鍜岄敊璇爜锛涙柊瀛楁鍙兘鍚戝悗鍏煎鍦板鍔犮€?
5. 鍓嶇鎸夐挳鐢卞悗绔繑鍥炵殑 `allowedActions` 鐢熸垚锛屽悗绔粛鏄渶缁堟牎楠屾柟銆?

## 5. 鏈€灏忛鍩熸ā鍨?

### Task

```text
taskId
taskNumber
input
teamVersionId
status
currentRunId
runIds[]
createdAt
updatedAt
completedAt?
lastError?
outputSummary?
deletedAt?
```

### Run

```text
runId
taskId
attemptNumber
status
mode
startedAt
finishedAt?
checkpoint?
inputSnapshot
materialSnapshot
outputSummary?
failure?
```

### Schedule

Schedule 鏄嫭绔嬭鍒掑璞★紝涓嶅姞鍏?Task 鐘舵€佹満锛?

```text
scheduleId
taskId
enabled
kind: once | daily | weekly
timezone
runAt?
weekday?
timeOfDay?
nextRunAt
lastRunId?
lastResult?
lastOccurrenceKey?
missedPolicy: skip
```

绗竴鐗堝彲浠ユ寔涔呭寲鍒伴」鐩?`.site/schedules.json`锛屼娇鐢ㄧ幇鏈夐」鐩啓閿併€?

## 6. 鍏变韩鐘舵€佸绾?

鏂板涓€涓交閲忛鍩熸ā鍧楋細

```text
apps/team-site/domain/execution-state.mjs
```

璇ユā鍧楀彧鎻愪緵闈欐€佸绾︼紝涓嶅缓璁鹃€氱敤鐘舵€佹満妗嗘灦锛?

```js
canTransitionTask(from, to)
canTransitionRun(from, to)
getAllowedActions(entity)
getStatusLabel(status)
```

### 瑙勫垯

- 鍓嶇涓嶅鍒剁姸鎬佽縼绉诲垽鏂?
- API 杩斿洖 `allowedActions`
- 鎸夐挳鐢?`allowedActions` 鐢熸垚
- 鍚庣鍐嶆鏍￠獙杩佺Щ锛屽墠绔牎楠屼笉鑳芥浛浠ｅ悗绔牎楠?
- 鈥滅户缁綋鍓?Run鈥濆拰鈥滈噸璇曚换鍔♀€濆繀椤讳娇鐢ㄤ笉鍚?API
- `scheduled` 浣滀负 Schedule 鐘舵€侊紝涓嶄綔涓?Task 鐘舵€?

## 7. 瀹炴柦闃舵

### Phase 0锛氱幇鐘剁洏鐐瑰拰鍩虹嚎鍐荤粨

Phase 0 瀹屾垚鍓嶄笉淇敼鐘舵€佹満鍜屾仮澶嶈涔夈€?

### 浜や粯鐗?

1. 閫愰」鍒楀嚭 Team Site銆丷untime銆乂isualizer銆丼tudio Simulation 鐨勭姸鎬佹潵婧愩€?
2. 璁板綍姣忎釜鐘舵€佺殑鎸佷箙鍖栦綅缃€佹樉绀哄悕绉般€佸厑璁歌縼绉诲拰 API 閿欒鐮併€?
3. 纭 `task.mjs`銆乣run.mjs`銆乣contracts.mjs` 涓?Runtime 鐘舵€佷箣闂寸殑鏄犲皠銆?
4. 璁板綍褰撳墠鏈嶅姟閲嶅惎鎭㈠琛屼负锛氶仐鐣欐椿鍔?Project Run 鏍囪涓?`failed`锛岄敊璇爜涓?`RUNNER_RESTARTED`銆?
5. 鍥哄寲褰撳墠 Team Site 璺敱銆丄PI 鍓嶇紑銆丼PA 鏋勫缓浜х墿鍜岀Щ鍔ㄧ smoke 鍩虹嚎銆?

### Phase 0 楠屾敹

- 鐘舵€佹竻鍗曟病鏈夋湭褰掑睘鐨?`starting`銆乣stopping`銆乣reviewing` 鎴?`stopped`銆?
- 姣忎釜鐘舵€侀兘鏈夊敮涓€鏉冨▉鏉ユ簮銆?
- 鐜版湁 Team Site 鍜屽叏閲忔祴璇曢€氳繃銆?
- 鍩虹嚎璁板綍杩涘叆鏈枃浠舵垨鍏宠仈鐨勬祴璇曞す鍏枫€?

### Phase 1锛氬浐鍖?Task銆丷un 鍜屾墽琛屾帶鍒?

Phase 1 鐨勫墠缃潯浠舵槸锛歍ask 宸叉湁鎸佷箙鍖栬褰曘€乀ask 涓?Run 鐨勫叧鑱斿瓧娈靛凡鏄庣‘銆佸叡浜姸鎬佸绾﹀凡纭畾銆傛病鏈夎繖涓変釜鏉′欢锛屼笉杩涘叆椤甸潰鏀归€狅紱鍚﹀垯椤甸潰鍙兘鏄剧ず涓€娆℃€?Run 蹇収锛屾棤娉曟敮鎸佺户缁€侀噸璇曘€乤ttempt 鍘嗗彶鍜岄噸鍚悗鐨勫垽鏂€?

### 浠诲姟

1. 涓虹幇鏈?`taskRecords` 澧炲姞绋冲畾 schema 鏍￠獙銆?
2. 鍥哄寲 Task 涓?Run 鐨勫綊灞炲叧绯汇€?
3. 灏?Task 鍜?Run 鐨勮縼绉昏鍒欓泦涓埌鍏变韩鐘舵€佹ā鍧椼€?
4. 涓?Task API 杩斿洖 `allowedActions`銆?
5. 缁熶竴鍚姩銆佹殏鍋溿€佺户缁€佸彇娑堝拰閲嶈瘯鐨勯敊璇爜銆?
6. 淇濊瘉 Task 鍐欏叆浣跨敤椤圭洰鍐欓攣鍜屽師瀛愭枃浠舵浛鎹€?
7. 淇濈暀鏃ц矾鐢憋紝鏂板椤甸潰鍙皟鐢ㄧ幇鏈?API銆?

### 椤甸潰

- 鎵ц宸ヤ綔鍙帮細Task 鍒楄〃銆佸綋鍓嶆墽琛屻€侀渶瑕佸鐞嗙殑浠诲姟
- Task 璇︽儏闈㈡澘锛氬綋鍓?Run銆丷un attempts銆佽緭鍑烘憳瑕佸拰璁″垝
- 楂樼骇鎶藉眽锛歊un 鏃堕棿绾裤€乧heckpoint銆佸師濮嬫棩蹇楀拰璇佹嵁

Run 鍙互淇濈暀娣遍摼鎺ワ紝浣嗘棩甯告煡鐪嬪拰鎺у埗閮戒粠 Task 璇︽儏瀹屾垚銆?

### 楠屾敹

- 鍒涘缓 Task 鍚庨噸鍚湇鍔★紝Task 浠嶅瓨鍦ㄣ€?
- Task 鍚姩鍚庣敓鎴?Run锛宍currentRunId` 鍜?`runIds[]` 姝ｇ‘鏇存柊銆?
- 杩愯涓偣鍑绘殏鍋滐紝鐘舵€佹寜 `running -> pause_requested -> paused` 鏀舵暃銆?
- 鏆傚仠 Run 鐐瑰嚮缁х画锛屼粛浣跨敤鍘?`runId`銆?
- 澶辫触 Task 鐐瑰嚮閲嶈瘯锛屽垱寤烘柊 `runId`锛屾棫 Run 淇濇寔鍙銆?
- 宸插畬鎴?Task 涓嶆樉绀烘殏鍋滃拰缁х画鎸夐挳銆?
- 鍚庣鎷掔粷闈炴硶鐘舵€佽縼绉伙紝鍓嶇涓嶆樉绀洪潪娉曟搷浣溿€?

### Phase 2锛氶噸鍚仮澶嶇瓥鐣ュ拰 attempt 宸紓

### 浠诲姟

1. 淇濈暀褰撳墠鏈嶅姟閲嶅惎瑙勫垯锛氶仐鐣欐椿鍔?Project Run 鏍囪涓?`failed`锛岄敊璇爜涓?`RUNNER_RESTARTED`銆?
2. 鍙湁 Run 鐘舵€佷粛涓?`paused` 鎴?`waiting_review`锛屼笖鎭㈠濂戠害妫€鏌ラ€氳繃鏃讹紝鎵嶅厑璁哥户缁師 `runId`銆傛湇鍔￠噸鍚笉鏄洿鎺ョ殑鎭㈠鍒ゆ柇鏉′欢锛涘惎鍔ㄦ仮澶嶉€昏緫蹇呴』閫氳繃 Run 鐨勮繍琛屼唬闄?owner token 鍒ゆ柇璇?Run 鏄惁宸茶鎺ョ鎴栨爣璁颁负 `RUNNER_RESTARTED`銆?
3. 瀵瑰凡琚噸鍚仮澶嶉€昏緫鏍囪涓?`failed` 鐨?Run锛屽彧鍏佽閫氳繃 Task 鍒涘缓鏂伴噸璇?Run銆?
4. 鍦?Run 璇︽儏鏄剧ず鎭㈠缁撹鍜岄樆濉炲師鍥犮€?
5. 澧炲姞 attempt 鍒楄〃銆?
6. 澧炲姞 attempt 瀵规瘮瑙嗗浘銆?

### 鎭㈠濂戠害

缁х画褰撳墠 Run 蹇呴』鍚屾椂婊¤冻锛?

- Run 鏉冨▉鐘舵€佸厑璁告仮澶嶃€?
- Run owner 涓?Task銆丳roject銆乀eamVersion 瀹屽叏鍖归厤銆?
- checkpoint銆丷un state銆乸lan 鍜岃緭鍏ュ揩鐓у瓨鍦ㄤ笖鍙銆?
- project/team digest 涓?Run 蹇収涓€鑷达紝鎴?Runtime 鏄庣‘鍏佽璇ョ被婕傜Щ銆?
- 杩愯鎺у埗閿佸彲浠ュ畨鍏ㄨ幏鍙栥€?
- Run 鐨勮繍琛屼唬闄?owner token 涓庡綋鍓嶆湇鍔℃帴绠¤褰曚竴鑷达紝涓旀病鏈夎鍚姩鎭㈠閫昏緫鏍囪涓?`RUNNER_RESTARTED`銆?
- Runtime 鐨?`assertResumeAllowed` 鍜岄」鐩仮澶嶅氨缁鏌ラ€氳繃銆?

鎭㈠澶辫触鏃跺繀椤昏繑鍥為樆濉炲師鍥狅紝骞惰浆涓衡€滃垱寤洪噸璇?Run鈥濓紝涓嶈兘闈欓粯鏀瑰啓鍘?Run銆?

### attempt 瀵规瘮瀛楁

- 杈撳叆鏂囨湰
- TeamVersion
- 鎵ц妯″紡
- 鏉愭枡蹇収
- 澶辫触瑙掕壊鎴栭樁娈?
- 杈撳嚭鎽樿
- 缁撴潫鐘舵€?
- 寮€濮嬪拰缁撴潫鏃堕棿

### 楠屾敹

- 鏈嶅姟閲嶅惎鍚庯紝閬楃暀娲诲姩 Run 鏄剧ず涓哄け璐ワ紝鍘熷洜鏄?`RUNNER_RESTARTED`銆?
- 杩愯浠ｉ檯/owner token 鏍￠獙閫氳繃涓旀仮澶嶅绾﹂€氳繃鐨?Run 鏄剧ず鈥滅户缁綋鍓?Run鈥濄€?
- 宸茶閲嶅惎鏍囪澶辫触鎴栨仮澶嶅绾︿笉閫氳繃鐨?Run 鏄剧ず鈥滃垱寤洪噸璇?Run鈥濆強鍘熷洜銆?
- 涓ゆ attempt 鍙互鏌ョ湅杈撳叆鍜岃緭鍑哄樊寮傘€?
- 閲嶈瘯涓嶄細淇敼鏃?Run 鐨勭姸鎬併€佽瘉鎹拰杈撳嚭銆?
- 閲嶅鎻愪氦鍚屼竴閲嶈瘯璇锋眰涓嶄細鍒涘缓閲嶅 attempt銆?

### Phase 3锛氳交閲忔湰鍦拌皟搴?

### 浠诲姟

1. 鏂板 schemaVersion 涓?`1` 鐨?`.site/schedules.json`銆?
2. 鏂板 Schedule 鍒涘缓銆佷慨鏀广€佸惎鐢ㄣ€佹殏鍋滃拰鍒犻櫎 API銆?
3. 澧炲姞鍗曟銆佹瘡鏃ャ€佹瘡鍛ㄨ鍒掋€?
4. 鏈嶅姟鍚姩鍜屽浐瀹氶棿闅旀鏌ュ埌鏈熻鍒掋€?
5. 鍒版湡璁″垝浣跨敤 Task 鍚姩骞傜瓑閿€?
6. 璁板綍 `lastRunId`銆乣lastResult` 鍜?missed 浜嬩欢銆?

### 绗竴鐗堣鍒?

- 鏈嶅姟杩愯鏃跺埌鐐癸紝鍚姩涓€娆?Task銆?
- 鏈嶅姟鏈繍琛屽鑷撮敊杩囨椂闂达紝鍚姩鍚庢爣璁颁负 `missed` 骞惰烦杩囥€?
- 涓嶈嚜鍔ㄨˉ鎵ц銆?
- 浣跨敤 IANA 鏃跺尯淇濆瓨璁″垝锛屽疄闄呮墽琛屾椂闂寸粺涓€淇濆瓨涓?UTC銆?
- DST 涓嶅瓨鍦ㄧ殑鏈湴鏃堕棿椤哄欢鍒颁笅涓€涓湁鏁堟椂闂达紱閲嶅鐨勬湰鍦版椂闂翠娇鐢ㄧ涓€娆″嚭鐜扮殑鏃堕棿锛屽苟璁板綍瀹為檯 UTC 鏃堕棿銆?
- 姣忔璁″垝鍙戠敓浣跨敤骞傜瓑閿?`schedule:<scheduleId>:<occurrenceAtUtc>`銆?
- 鍚屼竴涓?Schedule 涓嶅緱閲嶅鍒涘缓鍚屼竴 occurrence 鐨?Run銆?
- Task 宸叉湁娲诲姩 Run 鏃讹紝璁″垝璁板綍涓?`blocked`锛屾帹杩涗笅涓€娆?occurrence锛屼笉瑕嗙洊褰撳墠 Run銆?
- 鍚屼竴 Project 鐨勪笉鍚?Schedule 鍏变韩鐜版湁 Project 鎵ц妲藉拰鍐欓攣銆?
- 鐢ㄦ埛鍙互鎵嬪姩鈥滅珛鍗虫墽琛屸€濅竴娆★紝涓嶄慨鏀瑰師璁″垝銆?

### Schedule occurrence 鎵ц璁板綍

姣忎釜 occurrence 蹇呴』淇濈暀鍙仮澶嶇殑鎵ц闃舵锛岃嚦灏戝寘鎷細

```text
pending -> launching -> started
                    \-> blocked | missed | failed
```

- 鍒版湡鎵弿鍏堜互鍚屼竴 Project 鍐欓攣灏?occurrence 鍘熷瓙璁板綍涓?`pending`锛屽啀鎺ㄨ繘鍒?`launching`锛涗笉寰楀湪娌℃湁 occurrence 璁板綍鐨勬儏鍐典笅鐩存帴鍚姩 Task銆?
- `launching` 蹇呴』淇濆瓨骞傜瓑閿€佸皾璇曟椂闂村拰鏈嶅姟杩愯浠ｉ檯/owner token銆傚惎鍔?Task 鎴愬姛鍚庡啓鍏?`started`銆乣lastRunId` 鍜屽疄闄?UTC 鎵ц鏃堕棿銆?
- 濡傛灉杩涚▼鍦?`pending` 鎴?`launching` 闃舵宕╂簝锛屾湇鍔″惎鍔ㄥ悗鐨勬仮澶嶆壂鎻忓繀椤讳緷鎹箓绛夐敭鍜?Task/Run 璁板綍閲嶆斁鎴栨敹鏁涜 occurrence锛涗笉鑳戒粎鍑€滃凡鍐欏叆 occurrence鈥濆氨鍒ゅ畾宸茬粡鎵ц锛屼篃涓嶈兘鏃犳潯浠跺啀娆″垱寤?Run銆?
- `blocked`銆乣missed` 鍜?`failed` 閮藉繀椤讳繚瀛樺師鍥犲拰鏈€缁堝垽瀹氭椂闂达紱杩欎簺缁堟€佷笉寰楄鏅€氬埌鏈熸壂鎻忛噸澶嶆墽琛屻€?

### 璋冨害鎸佷箙鍖栧拰杩佺Щ

- `schedules.json` 蹇呴』鍖呭惈 `schemaVersion`銆?
- 鍙敮鎸佸凡鐭?schemaVersion锛涙湭鏉ョ増鏈彧璇诲苟鎶ュ憡鍗囩骇閿欒锛屼笉鑷姩瑕嗙洊銆?
- 鏃х増鏈€氳繃鏄惧紡杩佺Щ鍑芥暟鍗囩骇锛屽苟鍏堝啓鍏ヤ复鏃舵枃浠跺啀鍘熷瓙鏇挎崲銆?
- 骞跺彂鍒涘缓銆佷慨鏀瑰拰鍒版湡鎵弿浣跨敤鍚屼竴涓?Project 鍐欓攣銆?
- 鍒版湡鎵弿浣跨敤 occurrence 鐨?`pending -> launching -> started` 璁板綍鍜屽悓涓€骞傜瓑閿崗璋冨啓鍏ヤ笌鍚姩锛涜繘绋嬪穿婧冨悗鎸夐樁娈垫仮澶嶏紝閬垮厤閲嶅鍚姩鎴栧皢鏈惎鍔ㄧ殑 occurrence 璇涓哄凡鎵ц銆?

### 楠屾敹

- 鍒涘缓鍗曟璁″垝锛屽埌鐐瑰彧鍚姩涓€娆°€?
- 姣忔棩鍜屾瘡鍛ㄨ鍒掍細璁＄畻姝ｇ‘鐨勪笅涓€娆℃墽琛屾椂闂淬€?
- 鏆傚仠璁″垝鍚庝笉鍐嶅惎鍔?Task銆?
- 鏈嶅姟鍋滄鏈熼棿閿欒繃鏃堕棿锛岄噸鍚悗鍙褰?missed锛屼笉鑷姩琛ヨ窇銆?
- Task 姝ｅ湪杩愯鏃讹紝璁″垝涓嶄細閲嶅棰勭暀 Run銆?
- 璁″垝鎵ц璁板綍鍙互浠?Task 璇︽儏璺宠浆鍒板搴?Run銆?

### Phase 4锛歍eam Site 鍓嶇鎷嗗垎

Phase 4 鍙湪 Phase 1 鍜?Phase 2 鐨?API 濂戠害绋冲畾鍚庡紑濮嬨€傛媶鍒嗙殑鐩爣鏄檷浣庡崟鏂囦欢澶嶆潅搴︼紝涓嶆敼鍙橀鍩熸ā鍨嬨€丄PI 璺敱鎴栫姸鎬佹潈濞佹潵婧愩€?

### 鑼冨洿

鍙媶鍒?`apps/team-site/public/app`锛屼笉鏀归€?Visualizer銆?

```text
apps/team-site/public/app/
鈹溾攢鈹€ core/
鈹?  鈹溾攢鈹€ router.js
鈹?  鈹溾攢鈹€ api.js
鈹?  鈹溾攢鈹€ state.js
鈹?  鈹斺攢鈹€ i18n.js
鈹溾攢鈹€ components/
鈹?  鈹溾攢鈹€ task-list.js
鈹?  鈹溾攢鈹€ task-row.js
鈹?  鈹溾攢鈹€ action-bar.js
鈹?  鈹溾攢鈹€ run-timeline.js
鈹?  鈹溾攢鈹€ attempt-list.js
鈹?  鈹溾攢鈹€ schedule-editor.js
鈹?  鈹斺攢鈹€ advanced-drawer.js
鈹溾攢鈹€ views/
鈹?  鈹溾攢鈹€ workbench.js
鈹?  鈹溾攢鈹€ task-detail.js
鈹?  鈹溾攢鈹€ project-detail.js
鈹?  鈹溾攢鈹€ team-library.js
鈹?  鈹斺攢鈹€ settings.js
鈹斺攢鈹€ styles/
    鈹溾攢鈹€ tokens.css
    鈹溾攢鈹€ base.css
    鈹溾攢鈹€ components.css
    鈹斺攢鈹€ views.css
```

### 椤甸潰鍘熷垯

- 宸ヤ綔鍙版槸鍞竴鏃ュ父鎵ц鍏ュ彛銆?
- `/history` 閲嶅畾鍚戝埌宸ヤ綔鍙扮殑鍘嗗彶绛涢€夈€?
- Task 璇︽儏鏄敮涓€鏃ュ父鎺у埗涓績銆?
- Run 璇︽儏淇濈暀娣遍摼鎺ワ紝榛樿鍦?Task 璇︽儏鐨勯珮绾ф娊灞変腑鎵撳紑銆?
- Schedule 璁″垝鍐呭祵 Task 璇︽儏锛涜鍒掓暟閲忚緝灏戞椂涓嶆彁渚涚嫭绔嬮《灞傞〉闈€?
- 鍥捐氨鍜屽師濮嬫棩蹇楁斁鍏ラ珮绾ф娊灞夈€?
- 姣忎釜鐘舵€佸彧淇濈暀涓€涓富鎿嶄綔銆?
- 鏆傚仠銆佺户缁€佸彇娑堛€侀噸璇曞浐瀹氬湪 Task 璇︽儏椤堕儴銆?
- 涓嶅鍔犻灞忓浘琛ㄣ€佸鏉備华琛ㄧ洏鍜屽灞傚脊绐椼€?

### 椤甸潰浜や簰缁撴瀯

```text
鎵ц宸ヤ綔鍙?
鈹溾攢鈹€ Task 鍒楄〃
鈹斺攢鈹€ Task 璇︽儏闈㈡澘
    鈹溾攢鈹€ 褰撳墠鎵ц
    鈹溾攢鈹€ 鎿嶄綔鏍忥細寮€濮?/ 鏆傚仠 / 缁х画 / 鍙栨秷 / 閲嶈瘯
    鈹溾攢鈹€ 鎵ц鏃堕棿绾?
    鈹溾攢鈹€ Run attempts
    鈹溾攢鈹€ 杈撳嚭鎽樿
    鈹溾攢鈹€ 璁″垝锛氬崟娆?/ 姣忔棩 / 姣忓懆
    鈹斺攢鈹€ 楂樼骇鎶藉眽锛歝heckpoint / 鏃ュ織 / 璇佹嵁 / 鍥捐氨
```

甯哥敤娴佺▼涓嶈法椤甸潰锛?

- 鍒涘缓骞跺紑濮嬩换鍔★細宸ヤ綔鍙?-> 鏂板缓浠诲姟 -> 寮€濮?
- 鏆傚仠鍜岀户缁細Task 璇︽儏 -> 鏆傚仠 -> 缁х画褰撳墠 Run
- 澶辫触閲嶈瘯锛歍ask 璇︽儏 -> 鏌ョ湅鍘熷洜 -> 閲嶈瘯浠诲姟
- 娣诲姞璁″垝锛歍ask 璇︽儏 -> 璁″垝 -> 娣诲姞璁″垝

鍙湁 Project銆乀eam銆丼tudio 鍜岃缃睘浜庡伐浣滀笂涓嬫枃鎴栭珮绾ч厤缃叆鍙ｃ€?

### 鐜版湁椤圭洰鍜屼换鍔￠〉闈㈢殑绱у噾鍖栧崌绾?

淇濈暀鐜版湁璺敱鍜岄〉闈㈣亴璐ｏ紝浼樺厛鍦ㄧ幇鏈夐〉闈㈠唴鍘嬬缉淇℃伅瀵嗗害锛?

| 椤甸潰 | 淇濈暀 | 鍗囩骇鏂瑰紡 |
| --- | --- | --- |
| `/projects` 椤圭洰鍒楄〃 | 鎼滅储銆佺姸鎬佺瓫閫夈€佸洟闃熺瓫閫夈€佹帓搴忋€佸垱寤洪」鐩?| 浠庡ぇ鍗＄墖鏀逛负绱у噾琛屾垨绱у噾鍗＄墖锛涙瘡琛屽彧鏄剧ず椤圭洰鍚嶃€佺姸鎬併€佷换鍔℃暟銆佹渶鍚庢洿鏂版椂闂村拰涓€涓€滄墦寮€椤圭洰鈥濅富鎿嶄綔 |
| `/projects/:id` 椤圭洰宸ヤ綔鍙?| 椤圭洰姒傚喌銆乀asks & Runs銆丱utputs銆丮aterials銆乀eam & Settings | 淇濈暀鐜版湁鏍囩椤碉紱榛樿鎵撳紑 Tasks & Runs锛涢」鐩爣棰樸€佺姸鎬佸拰鏈€杩戞洿鏂版椂闂村浐瀹氬湪绱у噾鎽樿鏍忥紝閬垮厤鍦ㄦ瘡涓尯鍧楅噸澶嶉」鐩拰鍥㈤槦淇℃伅 |
| Tasks & Runs | 鏂板浠诲姟銆佷换鍔＄姸鎬併€丷un 杩涘害鍜屾搷浣?| 浠诲姟琛屽彧鏄剧ず缂栧彿銆佷换鍔℃憳瑕併€佸洟闃熺増鏈€佺姸鎬併€佹渶杩?Run 鍜屾洿鏂版椂闂达紱闀胯緭鍏ャ€佽緭鍑哄拰浜嬩欢榛樿鎶樺彔锛涢€変腑浠诲姟鍚庡湪鍚岄〉璇︽儏闈㈡澘鏌ョ湅瀹屾暣淇℃伅 |
| `/projects/:id/runs/:runId` | Run 娣遍摼鎺ュ拰璇婃柇淇℃伅 | 缁х画鏀寔鐩存帴鎵撳紑锛涙棩甯稿叆鍙ｄ粠 Task 璇︽儏鐨勯珮绾ф娊灞夎繘鍏ワ紝涓嶆柊澧炵浜屼釜 Run 鎺у埗鏍?|
| `/projects/:id/teams` | 鍥㈤槦鎸傝浇閰嶇疆 | 淇濈暀涓洪」鐩厤缃〉锛涗笉鎶婂洟闃熼厤缃鍒跺埌浠诲姟鍒楄〃 |
| `/history` | 鍘嗗彶杩愯璁块棶 | 閲嶅畾鍚戝埌宸ヤ綔鍙板巻鍙茬瓫閫夛紝淇濈暀鏃ч摼鎺ュ彲鐢?|

浠诲姟璇︽儏闈㈡澘鍙互閲囩敤褰撳墠椤甸潰鍙充晶鎶藉眽銆佷笅鏂瑰睍寮€鍖烘垨绛変环鐨勫悓椤靛尯鍩燂紝鐢辩幇鏈夊竷灞€鍐冲畾锛涘畠蹇呴』婊¤冻浠ヤ笅杈圭晫锛?

- 涓嶅垱寤烘柊鐨勯《灞傝矾鐢憋紝涓嶇寮€椤圭洰宸ヤ綔鍙板嵆鍙畬鎴愬紑濮嬨€佹殏鍋溿€佺户缁€佸彇娑堝拰閲嶈瘯銆?
- 椤堕儴鍙繚鐣欏綋鍓?Task 鐨勪竴涓搷浣滄爮锛屾寜閽敱 `allowedActions` 鐢熸垚銆?
- 璁″垝閰嶇疆鏀惧湪 Task 璇︽儏鐨勨€滆鍒掆€濆尯锛屼笉鍦ㄩ」鐩垪琛ㄣ€佷晶鏍忓拰鐙珛椤甸潰閲嶅鍑虹幇銆?
- 杈撳叆鍜岃緭鍑洪粯璁ゆ樉绀烘憳瑕侊紝瀹屾暣鏂囨湰銆乤ttempt 宸紓銆乧heckpoint銆佹棩蹇楀拰璇佹嵁鏀惧叆鈥滈珮绾т俊鎭€濇姌鍙犲尯銆?
- 椤圭洰鍒楄〃鍜屼换鍔″垪琛ㄤ笉寰椾负鍚屼竴瀵硅薄閲嶅鏄剧ず涓夋浠ヤ笂鐩稿悓鐨勫悕绉般€佺姸鎬佸拰鏃堕棿銆?

#### 绱у噾鍖栫殑鍙獙璇佹爣鍑?

- 妗岄潰瑙嗗彛 `1440x900` 鎵撳紑 `/projects` 鏃讹紝棣栧睆鑳界湅鍒伴」鐩垪琛ㄣ€佹悳绱?绛涢€夊拰鍒涘缓椤圭洰鍏ュ彛锛涢」鐩涓嶉渶瑕佹í鍚戞粴鍔ㄣ€?
- 绉诲姩瑙嗗彛 `390x844` 鎵撳紑 `/projects` 鍜?`/projects/:id` 鏃讹紝涓嶅嚭鐜伴〉闈㈢骇妯悜婊氬姩锛涗换鍔′富鎿嶄綔鍙湪涓€灞忓唴瑙﹁揪鎴栭€氳繃涓€娆″睍寮€瑙﹁揪銆?
- 椤圭洰鍒楄〃姣忚鍙繚鐣欎竴涓富鎿嶄綔锛涗换鍔¤鍙繚鐣欎竴涓富鐘舵€佸拰涓€涓富鎿嶄綔锛屼笉鍑虹幇閲嶅鐨?Run 鎺у埗鏍忋€?
- 浠诲姟鎽樿瓒呰繃涓夎鏃堕粯璁ゆ埅鏂紝灞曞紑鍚庡彲璇诲彇瀹屾暣鍐呭锛涙姌鍙犵姸鎬佷笉褰卞搷鐘舵€併€佹洿鏂版椂闂村拰涓绘搷浣滅殑璇诲彇銆?
- 浠庨」鐩垪琛ㄦ墦寮€椤圭洰銆佷粠浠诲姟鍒楄〃鎵撳紑璇︽儏銆佷粠璇︽儏鎵撳紑 Run 娣遍摼鎺ワ紝鍧囦笉浜х敓绗簩濂楄矾鐢辨垨绗簩濂?API 璋冪敤鍏ュ彛銆?
- 鍒涘缓浠诲姟銆佹墦寮€浠诲姟璇︽儏銆佹煡鐪?attempt銆侀厤缃鍒掑拰鍙戣捣閲嶈瘯鏃讹紝椤甸潰涓嶄細閲嶅鍒涘缓鐩稿悓鐨?Task 鎴?Run銆?

### 娴忚鍣ㄦā鎷熺敤鎴烽獙鏀?

娴忚鍣ㄩ獙鏀朵娇鐢?browser use 鎴栫瓑浠风殑鍙娴忚鍣ㄨ嚜鍔ㄥ寲鎵ц锛岃鐩栨闈㈠拰绉诲姩瑙嗗彛銆傞獙鏀惰褰曞繀椤讳繚瀛橈細鎿嶄綔姝ラ銆佹渶缁?URL銆佸叧閿?DOM 鏂囨湰鎴栧彲璁块棶鍚嶇О銆佹埅鍥俱€佹帶鍒跺彴閿欒鍜屽け璐ヨ姹傘€?

#### 娴嬭瘯鍓嶇疆

1. 鍚姩鏈湴 Team Site 鏈嶅姟锛岃褰曞疄闄呯鍙ｃ€?
2. 鍑嗗涓€涓祴璇?Project锛屾寕杞借嚦灏戜竴涓彲杩愯鐨?TeamVersion銆?
3. 鍑嗗涓夋潯鍙瘑鍒殑 Task锛歚queued`銆乣running` 鎴?`paused`銆乣failed`锛涜嚦灏戞湁涓ゆ attempt 鍜屼竴涓彲鏌ョ湅鐨?Run 娣遍摼鎺ャ€?
4. 鍑嗗涓€涓崟娆?Schedule锛涙祴璇曟暟鎹繀椤讳娇鐢ㄧ嫭绔嬩复鏃?Project锛岄獙鏀剁粨鏉熷悗鍒犻櫎銆?
5. 娴忚鍣ㄥ垎鍒娇鐢?`1440x900` 鍜?`390x844` 瑙嗗彛锛岃瑷€鍥哄畾涓轰腑鏂囷紝閬垮厤鏂囨鍙樺寲褰卞搷鏂█銆?

#### 娴忚鍣ㄩ獙鏀剁敤渚?

| 缂栧彿 | 鐢ㄦ埛鎿嶄綔 | 鍙獙璇佹柇瑷€ |
| --- | --- | --- |
| B1 椤圭洰鍒楄〃 | 鎵撳紑 `/projects`锛岃緭鍏ラ」鐩悕锛屽垏鎹㈢姸鎬?鍥㈤槦绛涢€夛紝鎸夋渶杩戞洿鏂版帓搴?| 鍒楄〃鍙樉绀哄尮閰嶉」鐩紱姣忚鏈夐」鐩悕銆佺姸鎬併€佷换鍔℃暟銆佹洿鏂版椂闂村拰涓€涓墦寮€鍏ュ彛锛涙棤妯悜婊氬姩 |
| B2 椤圭洰宸ヤ綔鍙?| 鐐瑰嚮椤圭洰锛屼繚鎸侀粯璁?Tasks & Runs锛屽垏鎹?Outputs銆丮aterials銆乀eam & Settings 鍐嶈繑鍥?| 椤圭洰鎽樿涓嶉噸澶嶅爢鍙狅紱鏍囩椤靛彧鍒囨崲鍚屼竴宸ヤ綔鍙板尯鍩燂紱杩斿洖 Tasks & Runs 鍚庝换鍔″垪琛ㄥ拰绛涢€夌姸鎬佸彲璇?|
| B3 鏌ョ湅浠诲姟 | 鐐瑰嚮涓€鏉′换鍔＄殑鎽樿鎴栬鎯呭叆鍙?| 鍚岄〉鎵撳紑 Task 璇︽儏鍖哄煙锛涙樉绀轰换鍔¤緭鍏ユ憳瑕併€佸綋鍓?Run銆乤ttempt銆佺姸鎬佸拰涓绘搷浣滐紱URL 涓嶆柊澧炵嫭绔?Task 鎺у埗椤?|
| B4 鎵ц鎺у埗 | 瀵?`running/paused/failed` 浠诲姟鍒嗗埆鎵ц鏆傚仠銆佺户缁綋鍓?Run銆侀噸璇曚换鍔?| 鍙嚭鐜板悗绔?`allowedActions` 鍏佽鐨勬寜閽紱鏆傚仠鍚庣姸鎬佹敹鏁涗负 `paused`锛涚户缁繚鎸佸師 `runId`锛涢噸璇曠敓鎴愭柊 attempt锛屾棫 Run 鍙 |
| B5 鏌ョ湅宸紓 | 鍦?Task 璇︽儏鎵撳紑涓や釜 attempt 鐨勫姣?| 杈撳叆銆乀eamVersion銆佹墽琛屾ā寮忋€佽緭鍑烘憳瑕併€佺姸鎬佸拰鏃堕棿宸紓鍙锛涘叧闂珮绾т俊鎭悗涓绘搷浣滀粛鍙 |
| B6 閰嶇疆璁″垝 | 鍦?Task 璇︽儏鎵撳紑鈥滆鍒掆€濓紝鍒涘缓鍗曟璁″垝锛屼繚瀛樺悗鍒锋柊椤甸潰 | 璁″垝鍑虹幇鍦ㄥ悓涓€ Task 璇︽儏锛涙樉绀哄惎鐢ㄧ姸鎬併€佷笅涓€娆℃椂闂村拰鏈€杩戠粨鏋滐紱涓嶅嚭鐜扮嫭绔?Schedule 椤跺眰鍏ュ彛 |
| B7 娣遍摼鎺?| 浠?Task 璇︽儏鎵撳紑 Run 娣遍摼鎺ワ紝鍒锋柊鍚庤繑鍥為」鐩?| Run 璇︽儏鍙洿鎺ユ墦寮€锛涜繑鍥炲悗浠嶅洖鍒板悓涓€ Project 鍜?Task锛涙病鏈夌浜屼釜鎺у埗鏍忔垨閲嶅璇锋眰瀵艰嚧鐨勯噸澶?Run |
| B8 绉诲姩瑙嗗彛 | 灏嗚鍙ｅ垏鎹负 `390x844`锛岄噸澶?B2銆丅3銆丅4銆丅6 | 鏃犻〉闈㈢骇妯悜婊氬姩锛涢《閮ㄤ富鎿嶄綔鍙鎴栦竴娆″睍寮€鍙锛涙娊灞夊彲鍏抽棴锛涚劍鐐逛笉浼氳惤鍒板睆骞曞 |
| B9 鍒锋柊鍜岄噸鍚姇褰?| 鍦ㄤ换鍔¤鎯呭埛鏂伴〉闈紱瀵规椿鍔?Run 閲嶅惎鏈嶅姟鍚庡啀娆℃墦寮€椤圭洰 | Task 鍜?attempt 浠嶅瓨鍦紱娲诲姩 Run 鎸夋棦瀹氳鍒欐樉绀?`failed/RUNNER_RESTARTED`锛涢〉闈㈠彧缁欏嚭鈥滃垱寤洪噸璇?Run鈥?|

#### E2E-1锛氳仈缃戠爺绌?Team 鐨勪釜浜烘墽琛岄棴鐜?

闄?B1-B9 鐨勯〉闈㈤獙鏀跺锛屽繀椤讳娇鐢ㄤ竴涓湡瀹炲彲杩愯鐨?TeamVersion 涓茶仈楠岃瘉 Task銆丷un銆乤ttempt銆丼chedule銆侀噸鍚仮澶嶅拰璇佹嵁灞曠ず銆傝妗堜緥涓嶄娇鐢ㄦ娊璞＄殑绌?Harness锛屽繀椤婚獙璇?Harness 鐨勮仈缃戞悳绱㈣兘鍔涚‘瀹炲弬涓庝簡 Run銆?

**妗堜緥锛氱珵鍝佹儏鎶ョ爺绌朵笌鍛ㄦ姤 Team**

- TeamVersion锛歚case.market-intel-websearch.v1`
- Harness锛歄penCode锛堜紭鍏堬級鎴?CodeBuddy ACP锛坄hy4flash-free`锛?
- 蹇呭宸ュ叿锛歚websearch`锛涘杈撳嚭闇€瑕佹墦寮€鏉ユ簮椤甸潰锛屽悓鏃跺惎鐢?`webfetch`
- 蹇呭璧勬簮绛栫暐锛歚network` 宸插惎鐢紝宸ュ叿鍚屾椂鍑虹幇鍦ㄥ喕缁撶殑 allowlist 鍜?adapter 鐨?`verifiedTools` 涓?
- 瑙掕壊锛歊esearcher锛堟悳绱㈠苟璁板綍鏉ユ簮锛夈€乂erifier锛堝鏍告潵婧愬拰鏃ユ湡锛夈€乄riter锛堢敓鎴愪腑鏂囨憳瑕侊級
- 鍥哄畾杈撳叆锛歚璋冩煡 2026 骞翠腑鍥?AI 缂栫▼鍔╂墜甯傚満鐨勪笁涓繎鏈熷彉鍖栵紝缁欏嚭鏉ユ簮 URL銆佸彂甯冩棩鏈熴€佸叧閿瘉鎹拰涓嶇‘瀹氭€э紱涓嶅緱鍑┖琛ュ叏鏈悳绱㈠埌鐨勪簨瀹炪€俙
- 鏈熸湜浜х墿锛歚market-intel-brief.md` 鎴栫瓑浠风殑 Run 杈撳嚭鎽樿锛屽叾涓寘鍚悳绱㈡煡璇€佹潵婧?URL銆佸彂甯冩棩鏈熴€佽瘉鎹憳褰曘€佺粨璁哄拰闄愬埗

璇?TeamVersion 鐨?Harness 閰嶇疆蹇呴』鎶?`websearch` 鑳藉姏澹版槑涓哄彲鐢ㄥ伐鍏凤紱涓嶈兘浠呭洜涓虹綉缁滄潈闄愪负 allow 鎴栭厤缃簡 `network` 灏辫涓烘悳绱㈣兘鍔涢€氳繃銆傝兘鍔涗緷鎹?[Harness 宸ュ叿涓庢潈闄愭槧灏勭煩闃礭(harness-tool-permission-matrix.md) 鍒ゅ畾锛歄penCode 涓?CodeBuddy ACP 褰撳墠鍧囨湁 `websearch` 鐨勭湡瀹為獙璇佺粨璁猴紝CodeBuddy 杩樺凡楠岃瘉 `webfetch`銆傝嫢褰撳墠閫夊畾 Harness 鏃犳硶鍚姩鎴?`websearch` 鏈€氳繃 adapter 楠岃瘉锛孍2E-1 蹇呴』璁颁负闃诲锛屼笉寰楃敤鈥滄ā鎷熸悳绱㈢粨鏋溾€濆垽瀹氶€氳繃銆?

**绔埌绔楠ゅ拰鏂█**

1. 鍦ㄧ嫭绔嬩复鏃?Project 涓寕杞戒笂杩?TeamVersion锛岃褰?`projectId`銆乣teamVersionId` 鍜?Harness 鑳藉姏蹇収銆?
2. 浠庡伐浣滃彴鍒涘缓骞跺惎鍔?Task锛岀‘璁ょ敓鎴?`run-1`锛屼笖 `currentRunId = run-1`銆乣runIds = [run-1]`銆?
3. 鍦?Run 浜嬩欢銆丠arness 瀹¤鎴栫瓑浠疯瘉鎹腑纭瀹為檯璋冪敤杩?`websearch`锛涜嚦灏戜繚瀛樻煡璇㈡枃鏈€佸伐鍏疯皟鐢ㄧ粨鏋滄憳瑕佸拰鏉ユ簮 URL銆傝嫢鍚敤 `webfetch`锛屽悓鏃朵繚瀛樻姄鍙栨垚鍔?澶辫触鐘舵€併€?
4. 纭 Writer 杈撳嚭鍖呭惈鏉ユ簮鍜屼笉纭畾鎬ц鏄庯紝Run 璇︽儏鑳芥煡鐪嬭緭鍑恒€佹椂闂寸嚎鍜岃瘉鎹紱涓嶈兘鍙樉绀衡€滆仈缃戞垚鍔熲€濇爣绛俱€?
5. 杩愯涓殏鍋滐紝鍒锋柊椤甸潰鍚庣户缁綋鍓?Run锛岀‘璁ょ姸鎬佺粡杩?`pause_requested -> paused`锛屽苟涓?`runId` 浠嶄负 `run-1`銆?
6. 鍒堕€犱竴娆″彲閲嶅鐨勪笟鍔″け璐ワ紝鍙戣捣閲嶈瘯锛岀‘璁ょ敓鎴?`run-2`锛宍run-1` 鐨勭姸鎬併€佽瘉鎹拰杈撳嚭鍙锛沘ttempt 瀵规瘮鑳界湅鍒拌緭鍏ャ€乀eamVersion銆佹墽琛屾ā寮忋€佽緭鍑哄拰鏃堕棿宸紓銆?
7. 鍦?Task 璇︽儏鍒涘缓涓€涓瘡鏃?Schedule锛屼娇鐢ㄥ彲鎺ф祴璇曟椂閽熸垨鏄惧紡鍒版湡鎵弿瑙﹀彂绗竴涓?occurrence锛岀‘璁ゅ彧鍒涘缓涓€涓柊鐨?`run-3`锛屽苟涓庤 occurrence 寤虹珛鍏宠仈锛涙祴璇?Harness 搴斾繚鎸佽 Run 澶勪簬鍙瀵熺殑娲诲姩闃舵锛岀洿鍒颁笅涓€姝ュ畬鎴愩€?
8. 鍦?`run-3` 浠嶅浜庢椿鍔ㄧ姸鎬佹椂鎺ㄨ繘鍒拌 Schedule 鐨勪笅涓€涓?occurrence锛岀‘璁?occurrence 璁板綍涓?`blocked`锛屼笉瑕嗙洊娲诲姩 Run锛屼篃涓嶄骇鐢熼噸澶?attempt銆?
9. 鍋滄鏈嶅姟璺ㄨ繃璇?Schedule 鐨勫彟涓€涓鍒掓椂闂达紝閲嶅惎鍚庣‘璁?occurrence 涓?`missed`锛屼笉鑷姩琛ヨ窇銆?
10. 瀵规椿鍔ㄧ殑 `run-3` 鎵ц鏈嶅姟閲嶅惎锛岀‘璁ら仐鐣?Run 鏄剧ず `failed/RUNNER_RESTARTED`锛岄〉闈㈠彧鎻愪緵鈥滃垱寤洪噸璇?Run鈥濓紱闅忓悗閲嶈瘯鐢熸垚 `run-4`锛屽苟淇濈暀鍓嶄笁涓?attempt 鐨勫彧璇昏瘉鎹€?
11. 鍦?`1440x900` 鍜?`390x844` 瑙嗗彛閲嶅鏍稿績鎺у埗鍜岄珮绾ф娊灞夋搷浣滐紝淇濆瓨鍏ㄨ繃绋嬫埅鍥俱€乁RL銆佸叧閿?DOM/鍙闂悕绉般€佹帶鍒跺彴閿欒鍜屽け璐ヨ姹傝褰曘€?

**E2E-1 閫氳繃鏉′欢**

- 鍚屼竴涓复鏃?Project 涓殑 `projectId`銆乣taskId`銆乣run-1/run-2/run-3/run-4`銆乣scheduleId` 鍜屽叏閮?occurrence 璁板綍鍙浉浜掕拷婧€?
- 鑷冲皯涓€涓?Run 鏈夊彲鏍搁獙鐨?`websearch` 宸ュ叿璋冪敤鍜屾潵婧愯瘉鎹紱鏉ユ簮 URL銆佹煡璇㈠拰杈撳嚭鎽樿涓€鑷淬€?
- 鏆傚仠/缁х画淇濇寔鍘?Run锛岄噸璇曞垱寤烘柊 Run锛孲chedule 涓嶉噸澶嶆墽琛岋紝閲嶅惎鍚庣殑鎭㈠鍜?`missed` 璇箟绗﹀悎鏈柟妗堛€?
- 妗岄潰鍜岀Щ鍔ㄨ鍙ｅ潎鏃犻〉闈㈢骇妯悜婊氬姩锛屼笖娌℃湁閲嶅 Task 鎿嶄綔鏍忋€丷un 鎺у埗鏍忔垨 Schedule 缂栬緫鍏ュ彛銆?
- 浠讳綍鍏抽敭 API 璇锋眰澶辫触銆丠arness 宸ュ叿鏈獙璇併€佹潵婧愯瘉鎹己澶辨垨鍑虹幇鏈鐞嗗紓甯革紝E2E-1 鍧囦笉閫氳繃銆?

#### 娴忚鍣ㄩ獙鏀堕€氳繃鏉′欢

- B1-B9 鐨勬瘡鏉℃柇瑷€閮介€氳繃锛屼笖娌℃湁娴忚鍣ㄦ帶鍒跺彴閿欒銆佹湭澶勭悊寮傚父鎴栧け璐ョ殑鍏抽敭 API 璇锋眰銆?
- E2E-1 鐨勬墍鏈夋楠ゅ拰鏂█閫氳繃锛屽苟淇濆瓨鍚屼竴涓存椂 Project 鐨勫璞?ID銆丠arness 鑳藉姏蹇収鍜屽叏杩囩▼璇佹嵁銆?
- 鍏抽敭鎸夐挳鍙€氳繃鍙闂悕绉板畾浣嶏紝涓嶄緷璧栧睆骞曞潗鏍囷紱鎸夐挳绂佺敤鎴栭殣钘忕姸鎬佷笌 `allowedActions` 涓€鑷淬€?
- 妗岄潰鍜岀Щ鍔ㄦ埅鍥句腑娌℃湁閲嶅鐨?Task 鎿嶄綔鏍忋€侀噸澶嶇殑 Run 鐘舵€佸垽鏂垨棰濆鐨?Schedule 缂栬緫鍏ュ彛銆?
- 浠讳綍澶辫触閮藉繀椤昏褰曞け璐ョ敤渚嬨€乁RL銆佹埅鍥俱€丏OM/鍙闂爲鐗囨鍜岀浉鍏?API 鍝嶅簲锛涗慨澶嶅悗閲嶆柊鎵ц璇ョ敤渚嬪強鍏剁浉閭荤敤渚嬨€?

### 楠屾敹

- 涓汉鐢ㄦ埛浠庡伐浣滃彴鍙互鍒涘缓銆佸惎鍔ㄣ€佹殏鍋溿€佺户缁拰閲嶈瘯 Task銆?
- Task 璇︽儏鍙互璁块棶褰撳墠 Run銆佹墍鏈夊巻鍙?attempts 鍜屽畾鏃惰鍒掋€?
- Task 璇︽儏鐨勯珮绾ф娊灞夊彲浠ヨ闂椂闂寸嚎銆佽緭鍑恒€佽瘉鎹拰鎭㈠鐘舵€併€?
- Run 娣遍摼鎺ヤ粛鍙洿鎺ユ墦寮€鍚屼竴 Run锛屼笉浜х敓绗簩濂楁帶鍒堕€昏緫銆?
- 绉诲姩瑙嗗彛浠嶈兘浣跨敤鏆傚仠銆佺户缁€佸彇娑堝拰閲嶈瘯銆?
- 鏃ц矾鐢变粛鑳芥墦寮€鎴栭噸瀹氬悜鍒版柊椤甸潰銆?
- 鍓嶇妯″潡鍙€氳繃鏃㈡湁 API 鍜岄〉闈㈢姸鎬侀€氫俊锛屼笉鐩存帴璁块棶鎸佷箙鍖栨枃浠躲€?
- 缁勪欢涓嶄細澶嶅埗鐘舵€佽縼绉汇€佹仮澶嶅垽鏂垨鎸夐挳鏉冮檺鍒ゆ柇銆?

## 8. 浜や簰鏀舵暃楠屾敹

- 鏃ュ父鐢ㄦ埛浠庝竴涓伐浣滃彴鍙互鎵惧埌鍏ㄩ儴 Task銆?
- 鏆傚仠銆佺户缁€佸彇娑堝拰閲嶈瘯閮藉彲浠ュ湪褰撳墠 Task 璇︽儏瀹屾垚銆?
- 閰嶇疆鍗曟銆佹瘡鏃ユ垨姣忓懆璁″垝涓嶉渶瑕佺寮€ Task 璇︽儏銆?
- Run 鏃堕棿绾垮拰璇佹嵁閫氳繃楂樼骇鎶藉眽璁块棶锛屼笉澧炲姞鏂扮殑鏃ュ父瀵艰埅灞傜骇銆?
- 椤甸潰涓嶅瓨鍦ㄧ浜屼釜 Task 鎿嶄綔鏍忋€佺浜屼釜 Run 鐘舵€佸垽鏂垨绗簩涓?Schedule 缂栬緫鍏ュ彛銆?
- 鍒涘缓骞跺紑濮嬩换鍔′笉瓒呰繃涓変釜涓昏姝ラ銆?
- 鏆傚仠鍚庣户缁笉瓒呰繃涓€娆￠〉闈㈠唴鎿嶄綔銆?
- 澶辫触鍚庨噸璇曚笉闇€瑕佸厛鎵撳紑鐙珛 Run 椤甸潰銆?

## 9. 鎸佷箙鍖栨晠闅滆涔?

### 姝ｅ父鍐欏叆

鎵€鏈?`.site` JSON 鍐欏叆蹇呴』閬靛惊锛?

1. 鑾峰彇褰撳墠 Project 鍐欓攣銆?
2. 鍐欏叆鍚岀洰褰曞敮涓€涓存椂鏂囦欢銆?
3. 瀹屾垚 JSON 鏍￠獙鍜屾枃浠?flush銆?
4. 鍘熷瓙鏇挎崲鐩爣鏂囦欢銆?
5. 娓呯悊涓存椂鏂囦欢銆?

### 宕╂簝鍜屾崯鍧?

- 鍚姩鏃舵竻鐞嗘湰鏈嶅姟鐢熸垚涓斿彲璇嗗埆鐨勯仐鐣?`*.tmp` 鏂囦欢銆?
- 鐩爣鏂囦欢鎹熷潖鏃朵繚鐣欏師鏂囦欢锛屽啓鍏ヨ瘖鏂棩蹇楀苟鍋滄淇敼璇ュ璞°€?
- 涓嶇敤绌哄璞¤鐩栨崯鍧忕殑 `project.json` 鎴?`schedules.json`銆?
- `schedules.json` 鎹熷潖鏃舵殏鍋滆皟搴︽壂鎻忥紝淇濈暀 Task/Run 鏌ヨ鑳藉姏锛屽苟鏄剧ず鎭㈠鎻愮ず銆?
- `project.json` 鎹熷潖鏃堕樆姝㈣ Project 鐨勫啓鎿嶄綔锛屼繚鐣欏師濮嬫枃浠朵緵浜哄伐鎭㈠銆?
- 涓嶈嚜鍔ㄥ垹闄ゆ湭鐭ョ増鏈瓧娈垫垨鏈煡鏂囦欢銆?
- schema 杩佺Щ蹇呴』鍙噸澶嶆墽琛岋紝杩佺Щ澶辫触涓嶅緱鏇挎崲鍘熸枃浠躲€?

### 鏁呴殰楠屾敹

- 鍦ㄤ复鏃舵枃浠跺啓鍏ラ樁娈电粓姝㈣繘绋嬶紝閲嶅惎鍚庡師鏂囦欢淇濇寔鏈夋晥銆?
- 鍘熷瓙鏇挎崲鍚庣粓姝㈣繘绋嬶紝閲嶅惎鍚庡彧鑳借鍒板畬鏁存棫鐗堟湰鎴栧畬鏁存柊鐗堟湰銆?
- 浜哄伐鍐欏叆闈炴硶 JSON锛屾湇鍔℃姤鍛婃崯鍧忓苟绂佹瑕嗙洊銆?
- 鏃?schema 鍙互杩佺Щ鍒板綋鍓?schema锛岃縼绉诲け璐ヤ繚鐣欏師濮嬫枃浠躲€?
- 鏈嶅姟閲嶅惎涓嶄細閲嶅鎵ц宸茬粡璁板綍 occurrence 鐨?Schedule銆?

## 10. 蹇呰娴嬭瘯

### 鑷姩娴嬭瘯

```powershell
pnpm build
pnpm --dir apps/team-site test --test-concurrency=1
pnpm test
```

鏂板娴嬭瘯鑷冲皯瑕嗙洊锛?

- Task 鎸佷箙鍖栧拰閲嶅惎璇诲彇
- Task鈫擱un 褰掑睘
- 鎵€鏈夊悎娉曞拰闈炴硶鐘舵€佽縼绉?
- 鏆傚仠鍒扮户缁?
- 澶辫触鍒伴噸璇?
- attempt 宸紓
- 閲嶈瘯骞傜瓑
- Schedule 鍒版湡銆佹殏鍋滃拰 missed
- 娲诲姩 Run 涓庤鍒掔殑鍐茬獊
- Schedule 鏃跺尯鍜?DST
- Schedule schema 杩佺Щ
- 涓存椂鏂囦欢鍜屾崯鍧?JSON 鎭㈠

### 鎵嬪伐楠屾敹

1. 鍒涘缓涓€涓?Task 骞跺惎鍔ㄣ€?
2. 杩愯涓殏鍋滐紝鍒锋柊椤甸潰骞剁‘璁ょ姸鎬佷繚鎸併€?
3. 缁х画褰撳墠 Run锛岀‘璁?`runId` 娌℃湁鍙樺寲銆?
4. 鍒堕€犲け璐ュ苟閲嶈瘯锛岀‘璁や骇鐢熸柊鐨?attempt銆?
5. 鎵撳紑 attempt 瀵规瘮锛岀‘璁よ緭鍏ャ€佺姸鎬佸拰杈撳嚭宸紓鍙銆?
6. 鍦ㄦ湇鍔¤繍琛屾湡闂存殏鍋?Run锛岀户缁綋鍓?Run锛岀‘璁?`runId` 娌℃湁鍙樺寲銆?
7. 鍦ㄦ椿鍔?Run 鏈熼棿鍋滄鏈嶅姟锛岄噸鏂板惎鍔紝纭 Run 鏍囪涓?`failed` 涓旀樉绀?`RUNNER_RESTARTED`锛岄殢鍚庡彧鑳戒粠 Task 鍙戣捣鏂伴噸璇曘€?
8. 鍒涘缓鍗曟璁″垝锛岀瓑寰呮墽琛屽苟鎵撳紑瀵瑰簲 Run銆?
9. 鍋滄鏈嶅姟璺ㄨ繃璁″垝鏃堕棿锛岄噸鏂板惎鍔紝纭鍙褰?missed锛屼笉鑷姩琛ヨ窇銆?
10. 鍦ㄦ闈€佸钩鏉垮拰绉诲姩瑙嗗彛鎵ц鏍稿績鎸夐挳鎿嶄綔銆?

### Browser use 楠屾敹鎵ц瑕佹眰

鎵嬪伐楠屾敹蹇呴』鍖呭惈涓婁竴鑺傜殑 B1-B9 娴忚鍣ㄧ敤渚嬨€傛墽琛岃€呴渶瑕佸疄闄呮墦寮€鏈湴椤甸潰銆佺偣鍑诲拰濉啓鎺т欢銆佸埛鏂伴〉闈㈠苟鍒囨崲瑙嗗彛锛涘彧璇诲彇 API 鎴栧彧杩愯鍗曞厓娴嬭瘯涓嶈兘鏇夸唬娴忚鍣ㄩ獙鏀躲€傛祻瑙堝櫒鑷姩鍖栧簲浼樺厛浣跨敤鍙闂悕绉般€佽鑹插拰绋冲畾鐨?`data-*` 鏍囪瘑瀹氫綅鍏冪礌锛屽潗鏍囩偣鍑诲彧浣滀负鏈€鍚庢墜娈点€傛瘡娆￠獙鏀惰緭鍑轰竴浠界粨鏋滆〃锛?

```text
鐢ㄤ緥 | 瑙嗗彛 | 缁撴灉 | URL | 鎴浘 | 鎺у埗鍙?缃戠粶閿欒 | 澶囨敞
```

B1-B9 鍏ㄩ儴閫氳繃銆佸叧閿?API 璇锋眰鏃犲け璐ャ€佹闈㈠拰绉诲姩鎴浘鏃犻〉闈㈢骇妯悜婊氬姩锛屾墠绠楅€氳繃鏈柟妗堢殑 UI 楠屾敹闂ㄦ銆?

## 11. 鍓嶇鏋勫缓鍜屽吋瀹归獙鏀?

Phase 4 寮€濮嬪墠蹇呴』璁板綍褰撳墠鍩虹嚎锛?

- 鐜版湁 SPA 璺敱娓呭崟
- 鐜版湁 API 鍓嶇紑鍜岃姹傚皝瑁?
- `pnpm build` 鐢熸垚鐨?Team Site 闈欐€佷骇鐗?
- `/projects`銆乣/projects/:id`銆乣/history`銆乣/studio` 鐨勬墦寮€缁撴灉

鎷嗗垎瑕佹眰锛?

- 鍙媶 `apps/team-site/public/app`銆?
- 缁х画浣跨敤鐜版湁 `router.js`銆丄PI 灏佽鍜屽叏灞€鐘舵€併€?
- 涓嶆柊澧炵浜屼釜 Router銆丄PI client 鎴栫姸鎬佸鍣ㄣ€?
- Visualizer 鐨?`src/visualizer/client-app.ts` 鍜岀幇鏈夋ā鍧椾繚鎸佺嫭绔嬨€?
- 姣忔鎷嗗垎閮藉繀椤荤敓鎴愭瀯寤轰骇鐗╁苟閫氳繃鏃ц矾鐢?smoke test銆?

鍓嶇楠屾敹锛?

- `pnpm build` 閫氳繃銆?
- Team Site 闈欐€佽祫婧愬叏閮ㄥ彲鍔犺浇銆?
- 鏃ц矾鐢卞彲浠ユ墦寮€鎴栭噸瀹氬悜鍒拌鑼冭矾寰勩€?
- Task/Run 鎿嶄綔浠嶅彧璋冪敤涓€濂?API銆?
- 妗岄潰銆佸钩鏉垮拰绉诲姩瑙嗗彛鐨勬牳蹇冩搷浣滃彲鐢ㄣ€?
- 涓嶄骇鐢熺浜屽鐘舵€佹爣绛惧拰鎸夐挳鏉冮檺鍒ゆ柇銆?

## 12. 瀹屾垚鏍囧噯

鍙湁婊¤冻浠ヤ笅鏉′欢鎵嶈繘鍏ヤ笅涓€闃舵锛?

- Phase 0 鐨勭姸鎬併€佹仮澶嶅拰鍓嶇鍩虹嚎宸茬粡鍐荤粨銆?
- Phase 1 鐨?Task銆丷un銆佹殏鍋溿€佺户缁€佸彇娑堛€侀噸璇曞拰鐘舵€佸绾︽祴璇曞叏閮ㄩ€氳繃銆?
- Phase 2 鐨勯噸鍚仮澶嶇瓥鐣ュ拰 attempt 宸紓鍏ㄩ儴閫氳繃銆?
- Phase 3 鐨勮皟搴﹁鍒欏拰 missed 瑙勫垯鍏ㄩ儴閫氳繃銆?
- Team Site 鍏ㄩ噺娴嬭瘯閫氳繃銆?
- `pnpm test` 鍏ㄩ噺閫氳繃銆?
- B1-B9 娴忚鍣ㄦā鎷熺敤鎴烽獙鏀跺叏閮ㄩ€氳繃锛屽苟淇濈暀鎴浘鍜岀粨鏋滆〃銆?
- E2E-1 鑱旂綉鐮旂┒ Team 鐨勪釜浜烘墽琛岄棴鐜叏閮ㄩ€氳繃锛屽苟淇濈暀鍚屼竴涓存椂 Project 鐨勫璞″叧鑱斻€丠arness 鑳藉姏蹇収銆亀ebsearch 璇佹嵁鍜屽叏杩囩▼缁撴灉琛ㄣ€?
- E2E-1 浣跨敤鐨?Harness 宸查€氳繃宸ュ叿楠岃瘉锛涗笉鑳戒互浠呴厤缃簡缃戠粶鏉冮檺鎴栨ā鎷熸悳绱㈢粨鏋滄浛浠?`websearch` 瀹為檯璋冪敤楠屾敹銆?
- 娌℃湁寮曞叆 Visualizer 鐨勯噸澶?UI 缁勪欢銆?
- 鍚庣妯″潡閬靛畧棰嗗煙 -> 搴旂敤 -> 鎸佷箙鍖?-> API 鐨勪緷璧栨柟鍚戙€?
- Team Site 鍓嶇鍙湁涓€濂楄矾鐢便€丄PI 灏佽鍜岄〉闈㈢姸鎬佸鍣ㄣ€?
- 鏃ュ父鎿嶄綔闆嗕腑鍦ㄥ伐浣滃彴鍜?Task 璇︽儏锛屾病鏈夋柊澧炵嫭绔嬬殑 Run 鎺у埗椤垫垨 Schedule 椤跺眰椤点€?
- 娌℃湁鏂板鏁版嵁搴撱€佽璇併€佸绉熸埛鎴栭€氱敤宸ヤ綔娴佹鏋躲€?

## 13. 鏂规绾︽潫

姣忔瀹炵幇鍓嶉兘妫€鏌ヤ互涓嬮棶棰橈細

1. 杩欎釜鍔熻兘鏄惁鐩存帴鏈嶅姟 Task 鎵ц锛?
2. 鏄惁鍙互澶嶇敤褰撳墠 Project/Task/Run 鏂囦欢妯″瀷锛?
3. 鏄惁闇€瑕佹柊澧炵姸鎬侊紵鑳藉惁鐢ㄧ幇鏈夌姸鎬佸拰鎶曞奖琛ㄨ揪锛?
4. 鏄惁浼氳 Team Site 鍜?Visualizer 鍑虹幇绗簩濂楃湡鐩告簮锛?
5. 鏄惁鏈夊搴旂殑鑷姩娴嬭瘯鍜屾墜宸ラ獙鏀舵楠わ紵

鏃犳硶鍥炵瓟鈥滄槸鈥濈殑鍔熻兘寤跺悗锛屼笉杩涘叆鏈樁娈点€?

## 14. 鐜鍑嗗涓庨獙鏀舵墽琛屽熀绾?

鏈妭璁板綍褰撳墠 Windows 宸ヤ綔鍖虹殑鍙鐜扮幆澧冪粨璁恒€傛瘡娆″紑濮?B1-B9 鎴?E2E-1 鍓嶏紝鍏堟墽琛屾湰鑺傦紱鐜鏈揪鍒板墠缃潯浠舵椂鍙褰曚负鈥滅幆澧冮樆濉炩€濓紝涓嶈兘鎶婂崟鍏冩祴璇曠粨鏋滃綋浣滄祻瑙堝櫒楠屾敹閫氳繃銆?

### 14.1 鍥哄畾鍓嶇疆妫€鏌?

鍦ㄤ粨搴撴牴鐩綍鎵ц锛?

```powershell
node --version
pnpm --version
pnpm build
pnpm test:team-site
pnpm test
git diff --check
```

褰撳墠鍩虹嚎锛?026-12-22锛夛細

| 椤圭洰 | 缁撹 |
| --- | --- |
| OGS 鏋勫缓 | 閫氳繃 |
| Team Site 鑷姩娴嬭瘯 | 鏃?main 鍘嗗彶鍩虹嚎 119/119锛沵acmain 褰撳墠瑙佺 15 鑺?|
| OGS 鍏ㄩ噺娴嬭瘯 | 鏃?main 鍘嗗彶鍩虹嚎 248/248锛沵acmain 褰撳墠瑙佺 15 鑺?|
| Chrome/Edge | 鏈満宸插畨瑁咃紝鍙敤浜庢湰鍦版祻瑙堝櫒楠屾敹 |
| Playwright Chromium | 宸插畨瑁咃紝鍙繍琛屾棤澶存祻瑙堝櫒鍥炲綊 |
| CUA 娴忚鍣ㄤ富鏈?| 褰撳墠涓嶅彲鐢紱涓嶈兘浣滀负鏈楠屾敹鐨勫敮涓€鍏ュ彛 |

### 14.2 Windows Team Site 鍚姩

`pnpm team-site:start/status/stop` 鏄?macOS launchd 绠＄悊鍛戒护锛屽湪 Windows 涓婁笉瑕佺敤瀹冨垽鏂湇鍔℃槸鍚﹀彲鐢ㄣ€俉indows 楠屾敹浣跨敤浠ヤ笅鍏ュ彛涔嬩竴锛?

```powershell
# 鎺ㄨ崘锛氬悓鏃跺噯澶?Tailnet/鏈湴楠屾敹鍏ュ彛锛堥渶瑕佹湰鏈哄凡閰嶇疆 Tailscale锛?
pnpm start:team-site:tailnet

# 浠呮湰鏈轰复鏃跺惎鍔紱浠庝粨搴撴牴鐩綍杩愯锛岄伩鍏嶅簲鐢ㄧ洰褰曟垚涓洪敊璇殑宸ヤ綔鏍圭洰褰?
$env:HOST = "127.0.0.1"
$env:PORT = "4174"
$env:OGS_VIS_URL = "http://127.0.0.1:4177"
$env:OGS_SITE_PROJECTS_DIR = "$env:LOCALAPPDATA\OGSystem\acceptance-local\projects"
node apps/team-site/server.mjs
```

鏈嶅姟灏辩华鏂█锛?

```powershell
curl.exe -s http://127.0.0.1:4174/healthz
curl.exe -s http://127.0.0.1:4174/readyz
```

棰勬湡鍒嗗埆杩斿洖 `{"status":"ok"}` 鍜?`{"status":"ready"}`銆傛祻瑙堝櫒鍏ュ彛涓?`http://127.0.0.1:4174/projects`锛孷isualizer 涓婃父浣跨敤 `http://127.0.0.1:4177`锛屼笉浣滀负鐢ㄦ埛鍏ュ彛銆?

### 14.3 棣栨鍒濆鍖栦慨澶?

褰撳墠浠撳簱鐨?`og-roles/` 鐩綍鍙兘鍙湁 `roles/` 瀛愮洰褰曪紝鑰?Team Site 棣栨鍒濆鍖栦細妫€鏌?`og-roles/README.md`銆傜己澶辨椂锛屽湪鏈湴宸ヤ綔鍖鸿ˉ鍏呭崰浣嶆枃浠跺悗鍐嶅惎鍔細

```powershell
if (-not (Test-Path og-roles\README.md)) {
  Set-Content -LiteralPath og-roles\README.md -Value "# Local OGS role repository`n" -Encoding utf8
}
```

璇ユ枃浠跺彧鏄湰鍦扮幆澧冨垵濮嬪寲鍓嶇疆锛屼笉灞炰簬 TeamVersion 涓氬姟杈撳叆锛涜嫢鍚庣画灏嗗叾绾冲叆鐗堟湰鎺у埗锛岄渶鍗曠嫭璇勫鍏跺唴瀹瑰拰褰掑睘銆?

### 14.4 娴忚鍣ㄩ獙鏀舵墽琛岄『搴?

1. 纭 `/healthz` 鍜?`/readyz` 鍧囬€氳繃銆?
2. 鐢ㄦ湰鏈?Chrome 鎴?Edge 鎵撳紑 `http://127.0.0.1:4174/projects`銆?
3. 渚濇鎵ц B1-B9锛屽啀鎵ц E2E-1锛涙闈㈣鍙ｄ娇鐢?`1440x900`锛岀Щ鍔ㄨ鍙ｄ娇鐢?`390x844`銆?
4. 淇濆瓨 URL銆佹埅鍥俱€佸彲璁块棶鍚嶇О鎴?DOM 鐗囨銆佹帶鍒跺彴閿欒鍜屽叧閿?API 鍝嶅簲銆?
5. 娴忚鍣ㄤ富鏈轰笉鍙敤鏃讹紝鍙互鐢?Playwright Chromium 鎵ц鍚屾牱鐨勭偣鍑汇€佸～鍐欍€佸埛鏂板拰瑙嗗彛鍒囨崲锛涘繀椤诲湪缁撴灉琛ㄤ腑娉ㄦ槑鎵ц鍣ㄥ拰鍘熷洜锛屼笉鑳芥妸 API 璇诲彇浠ｆ浛浜や簰楠屾敹銆?

鑷姩鍖栧熀绾匡細

```powershell
pnpm test:team-site
```

濡傛灉鏂板鐙珛 Playwright spec锛屽啀浣跨敤 `pnpm exec playwright test <spec>` 鎵ц锛涘綋鍓嶆柟妗堢殑 B1-B9 浠嶈姹傚湪 Chrome/Edge 鎴栫瓑浠?Playwright 椤甸潰涓畬鎴愮湡瀹炰氦浜掋€?

### 14.5 Harness 閫夋嫨闂ㄦ

- E2E-1 榛樿浣跨敤 OpenCode锛涘綋鍓嶇幆澧冧篃鍏佽浣跨敤 CodeBuddy ACP 鐨?`hy4flash-free`銆?
- 閫夋嫨 CodeBuddy 鏃讹紝蹇呴』鍏堟墽琛?OGS 鐨勮兘鍔涘彂鐜板苟鍦?Run Capability Snapshot 涓湅鍒?`websearch`锛沗network=true` 涓嶈兘鏇夸唬宸ュ叿楠岃瘉銆?
- OpenCode 鎴?CodeBuddy 鐨?live tool smoke 澶辫触鏃讹紝E2E-1 璁板綍涓洪樆濉烇紝涓嶅緱浣跨敤妯℃嫙鎼滅储缁撴灉閫氳繃楠屾敹銆?
- 璇︾粏宸ュ叿浜嬪疄浠?[Harness 宸ュ叿涓庢潈闄愭槧灏勭煩闃礭(harness-tool-permission-matrix.md) 涓哄噯銆?

### 14.6 鐜楠屾敹璁板綍妯℃澘

```text
鏃ユ湡 | 鍒嗘敮 | Team Site URL | healthz/readyz | 鎵ц鍣?| Harness/妯″瀷 | B1-B9 | E2E-1 | 鎴浘/鏃ュ織璺緞 | 闃诲鍘熷洜
```

### 14.7 寮€鍙戝疄鐜颁笌褰撳墠楠岃瘉璁板綍

褰撳墠鍒嗘敮宸茬粡钀藉湴浠ヤ笅鏈€灏忕敓浜ц兘鍔涳細

- Task/Run 鍏辩敤鐘舵€佸姩浣滅敱 `domain/execution-state.mjs` 鎻愪緵锛孴ask API 杩斿洖 `allowedActions`锛?
- `.site/schedules.json` 浣跨敤 schemaVersion 1 鍜屽師瀛愭浛鎹紝鏀寔 `once`銆乣daily`銆乣weekly`銆両ANA 鏃跺尯銆丏ST 璁＄畻銆佸箓绛夐敭銆乣blocked`銆乣missed` 鍜屾湇鍔″唴鍒版湡鎵弿锛?
- Task 鎿嶄綔鏍忓唴鎻愪緵鈥滃畾鏃垛€濆叆鍙ｏ紝閰嶇疆涓€娆°€佹瘡鏃ユ垨姣忓懆鎵ц锛涗笉鏂板鐙珛 Schedule 椤跺眰椤甸潰锛?
- Run 璁″垝涓喕缁?`capabilitySnapshots`锛屽叾涓殑 `websearch` 璇佹嵁蹇呴』鏉ヨ嚜 Harness 瀹為檯宸ュ叿鍙戠幇锛?
- 浠ヤ笂鏁板瓧鏄棫 `main` 宸ヤ綔鍖虹殑鍘嗗彶鍩虹嚎锛沗macmain` 褰撳墠鏁板瓧瑙佺 15 鑺傘€?

璇ユ鏄棫 `main` 宸ヤ綔鍖虹殑鍘嗗彶璁板綍锛屼笉浣滀负 `macmain` 杩佺Щ楠屾敹缁撹銆俙macmain` 褰撳墠璇佹嵁鍜岄樆濉炵姸鎬佽绗?15 鑺傘€?

## 15. macmain migration verification (2026-12-22)

This section records the isolated `teamsite-plan-macmain` worktree based on `origin/macmain` (`2bcb7fe7`). Changes remain isolated and have not been merged or pushed. No `paper` worktree or remote mutation was performed; the local `main` worktree already contained unrelated uncommitted changes and was not cleaned or overwritten.

### Verified

- `pnpm build` passed.
- Full `pnpm test` passed; Team Site subset passed `123/123`.
- Team Site automated tests passed (`123/123` in the current worktree).
- CodeBuddy live discovery for `hy4flash-free` returned `verifiedTools=[webfetch, websearch]`; the live model probe returned `status=verified`.
- TeamVersion `market-intel-e2e-bddbef54` passed baseline evidence, accuracy review and training; `training-readiness.ready=true`; `teamVersionStatus=trained`.
- B1/B2/B3/B6/B8/B9 browser cases passed in desktop and mobile evidence; Schedule validation, Asia/Shanghai persistence, responsive overflow and restart projection are recorded.
- A real CodeBuddy Sandbox E2E-1 passed in the same Collaboration Project: `market-intel-codebuddy-e2e-5a151702`, Task `20261222-225947-a702837d`, Run `20261222-230046-08363387`. Run status is `completed`, `evidenceAvailable=true`, `runEvidenceMissing=false`.
- The Run capability snapshot records `codebuddy/hy4flash-free` with verified `websearch` and `webfetch`. `market-analyst` events include live WebSearch calls, queries, source URLs and research output.

Evidence files:

- `docs/development/verification/macmain-browser-b1-b9-partial.md`
- `docs/development/verification/macmain-browser-automated.json`
- `docs/development/verification/macmain-schedule-acceptance.json`
- `docs/development/verification/macmain-mobile-acceptance.json`
- `docs/development/verification/macmain-restart-projection.json`
- `docs/development/verification/macmain-codebuddy-e2e-1-results.json`
- `docs/development/verification/macmain-codebuddy-e2e-1.json`
- `docs/development/verification/macmain-codebuddy-retry-attempts.json`
- `docs/development/verification/macmain-b4-pause-resume.json`
- `docs/development/verification/macmain-browser-final.json`
- `docs/development/verification/macmain-b7-task2-attempts-comparison.json`
- `docs/development/verification/macmain-b7-task2-attempts-comparison.png`
- `docs/development/verification/macmain-b7-deep-link.json`

### Acceptance notes

- B4 pause/resume is verified with a trained TeamVersion flow-preview Task: `macmain-b4-pause-resume.json` records `running -> pause_requested -> paused -> resume -> completed` with `sameRunId=true`. Parser compatibility and resume lock release are covered by regression tests.
- B5 failure retry is verified by API evidence: `/attempts` returns both failed attempts and marks the newest current. Browser evidence also shows both attempts and the two-column comparison section in `macmain-b7-task2-attempts-comparison.json`.
- The B5 browser evidence records `failedCount=0`, `httpFailureCount=0`, and `criticalRequestFailureCount=0`; the 103 `net::ERR_ABORTED` lifecycle cancellations are recorded separately as `abortedRequestCount`.
- B7 Run deep-link refresh is recorded in `macmain-b7-deep-link.json`: the canonical Run URL remains stable after refresh and the same Project workspace keeps Task/Run context.
- The historical OpenCode attempt remains marked as blocked; it must not be combined with the passing CodeBuddy E2E-1 evidence.

The release decision is therefore: migration implementation, B1-B9 browser acceptance, B4 pause/resume, B5 retry attempts and comparison, B7 Run deep-link context retention, and real CodeBuddy E2E-1 are verified in the isolated macmain worktree. No merge or push is authorized by this record; `paper` was not touched, and the local `main` worktree retains its pre-existing uncommitted changes.









