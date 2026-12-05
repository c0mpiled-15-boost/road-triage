# 90秒ピッチ動画のシナリオ（英語ナレーション）

審査員が日本語ネイティブではない前提で、日本の事情を知らなくても追える論理に絞った。ナレーションは約175語（1分150語で約70秒）。残りは無音の間と、デモの山場で止める時間に充てる。Remotion の実装は `video/`、素材は `docs/demo/video-assets/`。

## 論理の骨格

1. **Problem**: 人口は減るが道路は減らない。道路を守るのは各市役所
2. **Shift**: 損傷を見つけることは自動化された。決めることが詰まっている
3. **Why hard**: 決める人が減っている。説明責任があり、正しいルールは街ごとに違う
4. **Answer**: 職員の判断を、その街のルールに育てる Software Factory。最終判断は人間

## テンポ

| 区間 | 時間 | テンポ |
|---|---|---|
| A Hook | 0:00–0:08 | 速い（2秒×4カット） |
| B Shift | 0:08–0:17 | 速い → 最後の問いで止める |
| C Bottleneck | 0:17–0:28 | 溜め（5秒×2カット） |
| D Why hard | 0:28–0:38 | 速い（4カット） |
| F Demo | 0:38–1:18 | じっくり。比較の場面（10秒）が山場 |
| G/H 締め | 1:18–1:30 | 中速 → ゆっくり |

## シナリオ

### A 0:00–0:08 Hook

- 画面: 無人駅 → シャッター街 → 空き家 → 通学の子ども（各1秒）→ 白いフラッシュで穴の寄り（4秒）。最後に *Fewer people. Same roads.*
- 左上に数字を重ねる。人口は1年分の減少を5秒で数え下げ（赤）、道路の延長は止めたまま（白）
  - 人口: 日本人人口 120,296,000人、前年比 −898,000人（総務省統計局 人口推計、2024年10月1日。2025年4月14日公表の確定値）
  - 道路: 道路実延長 1,231,333 km、うち市町村道 1,036,102 km（国土交通省 道路統計年報2025 表2、2024年3月31日）
- Narration: "Japan's countryside is emptying. But the roads don't shrink, and every city hall must keep them safe."

### B 0:08–0:17 Shift

- 画面: スマホで穴を通報（2秒）→ 車載カメラと AI の検知枠（2秒）→ 地図に通報のピンが増える（2.5秒）→ 静止して *Which one first?*（2.5秒、うち1秒は無音）
- Narration: "Phones and AI cameras now find damage automatically. But someone still has to decide —" （間）"which one first?"

### C 0:17–0:28 Bottleneck

- 画面: 職員数の棒グラフ「−26%」→ 100マスの「1 in 4」
- Narration: "And those people are disappearing. Civil engineering staff are down 26% since 1996. One in four municipalities has no technical staff at all."
- 出典: 国土交通省「『人の群マネ』の推進について」資料6（2025年6月）p.2。土木部門職員 123,761人（1996年）→ 91,198人（2024年）で26.3%減。技術系職員0人は440団体（25%）

### D 0:28–0:38 Why it's hard

- 画面: 救急外来のトリアージのタグが地図のピンに変わる（3秒）→ 雪国 → 山村 → 都市の補修班（2秒×3）
- Narration: "Roads need triage, like an ER. Every choice must be explained to residents. And every town's rules are different."

### F 0:38–1:18 Demo

| 時間 | 長さ | 画面 | Narration |
|---|---|---|---|
| 0:36 | 6秒 | 問い合わせが損傷ごとにまとまり、今日の対応表になる | "Right of Way is a Software Factory for road triage. It turns reports into today's work list." |
| 0:42 | 6秒 | 職員のフィードバック（「交通量の多い道路のひび割れが待たされ、穴になる」）が、対象・期待・原因のチケットになる | "When staff push back on the order, their feedback becomes a ticket." |
| 0:48 | 7秒 | エージェントがルール案 R004 を作り、10シナリオ×30日で再生検証する（リスク −4.1%、安全基準の違反0） | "An AI agent proposes a new rule, and replays a month of roads to test it." |
| 0:55 | 13秒 | 新旧比較。早まる案件（緑: 横ひび割れが穴になる前に8日目に補修）と待つ案件（赤: 学校近くの縦ひび割れが10日目→22日目）を示し、赤い行で止めて「The chief decides.」 | "With the same crews and budget, the chief sees who gets fixed sooner — and who waits longer." |
| 1:08 | 10秒 | 承認すると翌日の対応表で該当案件が3位に上がる。再生検証で不合格だった R007 には ✕ が付く | "Only after approval does tomorrow's list change. Rules that fail the test never reach the street." |

R004・R007、比較の2例、件数（早まる228件・遅れる562件）は `docs/sample-run/rounds.jsonl` の実データ。職員のフィードバックからチケットを起こす部分（0:42）は設計段階の流れで、本体には未実装（`docs/requirements/factory-tickets.md`）。

### G/H 1:18–1:30 締め

- 画面: 3つの街のカードに、それぞれ違うルールの版番号 → ロゴ。最後の1秒は無音
- Narration: "Every human judgment becomes a better rule for that town. Fewer people. Safer roads. Decisions you can explain. Right of Way."

## 未決事項

- `docs/demo/two-crews.mp4`（90秒の別構成）との関係。現時点ではこのシナリオを単独で進める
- ナレーションは B〜G を本番の声（`docs/demo/video-assets/audio/voice/`）に差し替え済み。A（冒頭）は未収録のため macOS の仮音声のまま。声の長さに合わせて C・D を1秒ずつ延ばし、F の比較の場面を3秒縮めた（F 内の表の時刻は目安）
