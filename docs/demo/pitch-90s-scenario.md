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
| C Bottleneck | 0:17–0:27 | 溜め（5秒×2カット） |
| D Why hard | 0:27–0:36 | 速い（4カット） |
| F Demo | 0:36–1:18 | じっくり。比較の場面（13秒）が山場 |
| G/H 締め | 1:18–1:30 | 中速 → ゆっくり |

## シナリオ

### A 0:00–0:08 Hook

- 画面: 無人駅 → シャッター街 → 穴の寄り → 通学の子ども。最後に *Fewer people. Same roads.*
- Narration: "Japan's countryside is emptying. But the roads don't shrink, and every city hall must keep them safe."

### B 0:08–0:17 Shift

- 画面: スマホで穴を通報（2秒）→ 車載カメラと AI の検知枠（2秒）→ 地図に通報のピンが増える（2.5秒）→ 静止して *Which one first?*（2.5秒、うち1秒は無音）
- Narration: "Phones and AI cameras now find damage automatically. But someone still has to decide —" （間）"which one first?"

### C 0:17–0:27 Bottleneck

- 画面: 職員数の棒グラフ「−26%」→ 100マスの「1 in 4」
- Narration: "And those people are disappearing. Civil engineering staff are down 26% since 1996. One in four municipalities has no technical staff at all."
- 出典: 国土交通省「『人の群マネ』の推進について」資料6（2025年6月）p.2。土木部門職員 123,761人（1996年）→ 91,198人（2024年）で26.3%減。技術系職員0人は440団体（25%）

### D 0:27–0:36 Why it's hard

- 画面: 救急外来のトリアージのタグが地図のピンに変わる（3秒）→ 雪国 → 山村 → 都市の補修班（2秒×3）
- Narration: "Roads need triage, like an ER. Every choice must be explained to residents. And every town's rules are different."

### F 0:36–1:18 Demo

| 時間 | 長さ | 画面 | Narration |
|---|---|---|---|
| 0:36 | 6秒 | 問い合わせが損傷ごとにまとまり、今日の対応表になる | "Right of Way is a Software Factory for road triage. It turns reports into today's work list." |
| 0:42 | 6秒 | 係長が案件を1位に入れ替え、理由を入力する | "When the section chief overrides the order, that judgment becomes a ticket." |
| 0:48 | 7秒 | エージェントがルール案を作り、1か月分の道路で再生検証する | "AI agents propose a new rule and replay a month of roads to test it." |
| 0:55 | 13秒 | 新旧比較。早まる案件（緑）と待つ案件（赤）を1件ずつ示し、赤い行で2秒止める | "With the same crews and budget, the chief sees who gets fixed sooner — and who waits longer." |
| 1:08 | 10秒 | 承認すると翌朝の対応表が変わる。不合格のルール案には ✕ が付く | "Only after approval does tomorrow's list change. Rules that fail the test never reach the street." |

0:48 と 0:55 の画面には、`apps/cli` を実際に回した結果を使う案がある（例: ルール案 R003 が再生検証でリスク 46.10 → 44.36、−3.8%）。

### G/H 1:18–1:30 締め

- 画面: 3つの街のカードに、それぞれ違うルールの版番号 → ロゴ。最後の1秒は無音
- Narration: "Every human judgment becomes a better rule for that town. Fewer people. Safer roads. Decisions you can explain. Right of Way."

## 未決事項

- `docs/demo/two-crews.mp4`（90秒の別構成）との関係。現時点ではこのシナリオを単独で進める
- ナレーションは macOS の音声合成による仮のもの。本番は人の声か音声合成サービスに差し替える
