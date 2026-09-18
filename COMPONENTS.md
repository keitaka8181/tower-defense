# COMPONENTS.md

実装対象コンポーネントの一覧。全 85 件。

**優先度の定義**

| 記号 | 意味 |
|---|---|
| **P0** | これが揃うと「遊べる」状態になる。最優先で上から順に実装する |
| **P1** | 完成品として必要。P0 がすべて動いてから着手 |
| **P2** | 余力があれば。着手前に必要性を再判断する |

**依存の読み方**: 「依存」列に書かれたコンポーネントが先に存在している必要がある。`—` は他に依存しない。上から順に実装すれば依存は自然に満たされる。

---

## 1. 基盤 `client/src/core/`

| # | 名前 | 責務 | 依存 | 優先 |
|---|---|---|---|---|
| 1 | `Time` | 経過時間・デルタ・ポーズ状態の保持。時間の唯一の情報源 | — | P0 |
| 2 | `EventBus` | 型付きの発行購読。敵撃破・ウェーブ開始などの通知経路 | — | P0 |
| 3 | `RNG` | シード固定の疑似乱数（xorshift32）。`Math.random` の使用を全面的に置き換える | — | P0 |
| 4 | `ObjectPool<T>` | 弾・敵・パーティクルの再利用。毎フレームのGC発生を抑える | — | P0 |
| 5 | `GameLoop` | `requestAnimationFrame` 駆動。固定 60Hz の update とフレーム毎の render を分離。倍速は update の複数回呼び出しで実現 | Time | P0 |
| 6 | `StateMachine` | タイトル / 準備 / 戦闘 / ポーズ / 結果 の遷移と不正遷移の拒否 | EventBus | P0 |
| 7 | `SceneManager` | シーンの生成・破棄・切り替え。`enter` / `exit` のライフサイクル管理 | StateMachine | P0 |
| 8 | `Config` | 4つの JSON の読み込み、検証、型付きアクセス。読み込み失敗時は起動を止める | SchemaValidator | P0 |

## 2. 空間・マップ `client/src/spatial/`

| # | 名前 | 責務 | 依存 | 優先 |
|---|---|---|---|---|
| 9 | `Grid` | セル座標 ⇄ ピクセル座標の相互変換、範囲内判定 | — | P0 |
| 10 | `MapData` | マップ定義の保持と、セル種別（道 / 設置可 / 禁止）の解決 | Grid, Config | P0 |
| 11 | `PathWaypoints` | ウェイポイント列から区間長・累積距離を事前計算。「進行距離 → 座標」を O(log n) で引く | Grid | P0 |
| 12 | `PathFollower` | 進行距離の更新と座標・向きの算出。減速効果はここで速度に反映 | PathWaypoints | P0 |
| 13 | `Placement` | 設置可否の判定と占有セルの管理。売却時の解放も担当 | MapData, Grid | P0 |
| 14 | `SpatialHash` | セル単位のバケットで敵を分割し、射程判定の候補を絞る。敵が数十体を超えた時点で導入 | Grid | P1 |

## 3. エンティティ `client/src/entities/`

| # | 名前 | 責務 | 依存 | 優先 |
|---|---|---|---|---|
| 15 | `Entity` | 全エンティティの基底。id・座標・生存フラグ・プール復帰時のリセット | ObjectPool | P0 |
| 16 | `Enemy` | HP・装甲・速度・報酬の保持と、被弾・撃破・漏れの状態遷移 | Entity, PathFollower | P0 |
| 17 | `EnemyRegistry` | 生存中の敵の一覧管理。追加・削除・イテレーションの唯一の窓口 | Enemy | P0 |
| 18 | `EnemySpawner` | 出現キューの消化。`delaySeconds` / `intervalSeconds` に従って `Enemy` を生成 | EnemyRegistry, Config | P0 |
| 19 | `Tower` | タワーの基底。射程・クールダウン・レベル・累計投資額の保持 | Entity, Placement | P0 |
| 20 | `Targeting` | ターゲット選択戦略（first / last / nearest / strongest / weakest）の実装 | EnemyRegistry, SpatialHash | P0 |
| 21 | `Projectile` | 直進弾。発射時の目標座標へ向かい、到達で着弾処理 | Entity | P0 |
| 22 | `TowerSingle` | 単体攻撃タワー。1体に `Projectile` を1発 | Tower, Targeting, Projectile | P0 |
| 23 | `ProjectileHoming` | 追尾弾。目標が消滅した場合は最後の座標へ飛ぶ | Projectile | P1 |
| 24 | `TowerSplash` | 範囲攻撃タワー。着弾点を `AreaDamage` に渡す | Tower, AreaDamage | P1 |
| 25 | `Effect` | 状態異常の1インスタンス。種別・強度・残り時間 | — | P1 |
| 26 | `EffectManager` | 敵ごとの効果の重複解決と時間経過。同種は「強い方を採用し時間を更新」 | Effect, Enemy | P1 |
| 27 | `TowerSlow` | 減速タワー。命中時に `Effect` を付与 | Tower, EffectManager | P1 |
| 28 | `TowerUpgrade` | レベル上げの可否判定、コスト徴収、パラメータ差し替え | Tower, Economy | P1 |

## 4. 戦闘 `client/src/combat/`

| # | 名前 | 責務 | 依存 | 優先 |
|---|---|---|---|---|
| 29 | `CombatResolver` | ダメージ計算の唯一の入口。装甲・貫通を適用し最低1を保証 | Enemy | P0 |
| 30 | `KillHandler` | 撃破時の報酬付与・スコア加算・分裂処理・エフェクト発火 | CombatResolver, EventBus, Economy | P0 |
| 31 | `AreaDamage` | 着弾点からの巻き込み判定と距離による減衰 | CombatResolver, SpatialHash | P1 |
| 32 | `HealthBar` | 敵HPバーの描画。満タン時は非表示 | Renderer | P1 |
| 33 | `DamageNumber` | ダメージ数値のポップアップ。上方向へフェードアウト | Tween, ObjectPool | P2 |

## 5. 進行・経済 `client/src/progression/`

| # | 名前 | 責務 | 依存 | 優先 |
|---|---|---|---|---|
| 34 | `Economy` | 所持金の増減と支払い可否判定。負値を発生させない | EventBus | P0 |
| 35 | `Lives` | ライフ管理。漏れ検知と0到達時のゲームオーバー発行 | EventBus | P0 |
| 36 | `WaveManager` | ウェーブ定義の実行、準備時間、全滅判定、次ウェーブへの遷移 | EnemySpawner, StateMachine, Config | P0 |
| 37 | `GameResult` | 勝敗の確定とリザルト用データの集約 | Lives, WaveManager, ScoreCalculator | P0 |
| 38 | `ScoreCalculator` | スコア算出。CLAUDE.md の式に従い整数で返す | Economy, Lives | P0 |
| 39 | `WavePreview` | 次ウェーブの敵構成の算出と提供 | Config, WaveManager | P1 |

## 6. 描画 `client/src/render/`

| # | 名前 | 責務 | 依存 | 優先 |
|---|---|---|---|---|
| 40 | `Renderer` | Canvas コンテキストの保持、クリア、描画順の制御 | — | P0 |
| 41 | `MapRenderer` | 背景・グリッド・経路の描画。毎フレーム再描画せずオフスクリーンにキャッシュ | Renderer, MapData | P0 |
| 42 | `EnemyRenderer` | 敵の描画。スプライト未用意時は `tint` で円を描くフォールバック | Renderer, EnemyRegistry | P0 |
| 43 | `TowerRenderer` | タワーの描画と砲身の向き | Renderer, Placement | P0 |
| 44 | `ProjectileRenderer` | 弾の描画 | Renderer | P0 |
| 45 | `RangeIndicator` | 選択中・設置プレビュー中のタワーの射程円 | Renderer | P0 |
| 46 | `Layer` | 背景 / エンティティ / エフェクト / UI のレイヤ分離と描画順の固定 | Renderer | P1 |
| 47 | `SpriteSheet` | 画像の読み込みとフレーム矩形の切り出し | — | P1 |
| 48 | `Animator` | フレームアニメーションの進行管理 | SpriteSheet, Time | P1 |
| 49 | `Camera` | 論理解像度 768×480 の維持。ウィンドウサイズに応じたスケーリングとレターボックス | Renderer | P1 |

## 7. 入力・UI `client/src/ui/`

| # | 名前 | 責務 | 依存 | 優先 |
|---|---|---|---|---|
| 50 | `InputManager` | マウス / タッチの正規化。Canvas 座標系への変換 | Camera | P0 |
| 51 | `PointerRaycast` | ポインタ座標からセル・タワー・敵を引く | InputManager, Grid, Placement | P0 |
| 52 | `HUD` | 所持金・ライフ・ウェーブ数・スコアの表示 | Economy, Lives, WaveManager | P0 |
| 53 | `TowerPalette` | 設置するタワーの選択と、資金不足時の非活性表示 | Config, Economy | P0 |
| 54 | `SpeedControl` | 倍速トグルとウェーブ即時開始ボタン | GameLoop, WaveManager | P0 |
| 55 | `ResultScreen` | 勝敗表示、スコア内訳、1アクションでのリトライ | GameResult, SceneManager | P0 |
| 56 | `TowerInspector` | 選択中タワーの情報、アップグレード、売却 | TowerUpgrade, Economy | P1 |
| 57 | `TitleScreen` | マップ選択、プレイヤー名入力、開始 | SceneManager, LocalStore | P1 |
| 58 | `PauseMenu` | 一時停止、再開、タイトルへ戻る | StateMachine | P1 |
| 59 | `RankingView` | 順位表の表示と自分の順位のハイライト | RankingService | P1 |
| 60 | `Toast` | 「資金不足」「ここには置けません」などの短時間通知 | Tween | P1 |
| 61 | `Tooltip` | タワー・敵のパラメータ表示 | Config | P2 |

## 8. 演出 `client/src/fx/`

| # | 名前 | 責務 | 依存 | 優先 |
|---|---|---|---|---|
| 62 | `Tween` | 補間とイージング。UI アニメーションの基盤 | Time | P1 |
| 63 | `ParticleSystem` | パーティクルの生成・更新・描画。プール前提 | ObjectPool, Renderer | P1 |
| 64 | `ImpactFx` | 着弾・撃破時のエフェクト発行 | ParticleSystem, EventBus | P1 |
| 65 | `AudioManager` | BGM / SE の再生、同時再生数の制限、ミュート設定 | LocalStore | P1 |
| 66 | `MuzzleFx` | 発射時の閃光 | ParticleSystem | P2 |
| 67 | `ScreenShake` | 被弾・爆発時の画面揺れ。強度の上限を設ける | Camera, Tween | P2 |

## 9. 通信・永続化 `client/src/net/`

| # | 名前 | 責務 | 依存 | 優先 |
|---|---|---|---|---|
| 68 | `ApiClient` | `fetch` のラッパー。タイムアウト、リトライ、エラー正規化 | — | P1 |
| 69 | `ScoreService` | スコア送信ペイロードの生成と送信。失敗時のローカル退避 | ApiClient, GameResult | P1 |
| 70 | `RankingService` | ランキング取得と短時間キャッシュ | ApiClient | P1 |
| 71 | `LocalStore` | 設定・自己ベスト・プレイヤー名の保存 | — | P1 |
| 72 | `StatsService` | 累計統計の取得 | ApiClient | P2 |

## 10. サーバー `server/src/`

| # | 名前 | 責務 | 依存 | 優先 |
|---|---|---|---|---|
| 73 | `public/index.php` | 唯一のエントリポイント。例外の一括捕捉 | — | P0 |
| 74 | `JsonResponse` | JSON 出力、ステータスコード、CORS ヘッダ、OPTIONS 応答 | — | P0 |
| 75 | `Router` | メソッドとパスによる振り分け | JsonResponse | P0 |
| 76 | `Db` | PDO 接続。MySQL 起動待ちのリトライを含む | — | P0 |
| 77 | `ScoreRepository` | スコアの挿入と順位の取得 | Db | P1 |
| 78 | `ScoreValidator` | 範囲チェックとスコアの再計算による整合検証 | — | P1 |
| 79 | `RankingRepository` | 上位N件の取得 | Db | P1 |
| 80 | `RateLimiter` | IP 単位の送信頻度制限 | Db | P2 |
| 81 | `StatsRepository` | 累計プレイ数・平均スコア・クリア率の集計 | Db | P2 |

## 11. 開発補助 `client/src/debug/`

| # | 名前 | 責務 | 依存 | 優先 |
|---|---|---|---|---|
| 82 | `SchemaValidator` | JSON データの構造検証。外部ライブラリを使わず必要な範囲だけ自前で書く | — | P0 |
| 83 | `Logger` | レベル付きログ。本番ビルドでは warn 以上のみ | — | P1 |
| 84 | `DebugOverlay` | FPS・敵数・弾数・射程円・経路の可視化。キー1つで切り替え | Renderer | P1 |
| 85 | `BalanceInspector` | JSON パラメータのホット差し替え。リロードなしで調整を試す | Config | P2 |

---

## 実装の区切り

以下のまとまりごとに「動く状態」を作ってから次へ進む。途中で複数の層を並行して書かない。

| 段階 | 含むもの | 到達状態 |
|---|---|---|
| **A. 疎通** | 73, 74, 75, 76 + docker-compose.yml | ボタンを押すと PHP の応答が画面に出る |
| **B. コア** | 1〜8, 82 | 空の Canvas でループが回り、JSON が読める |
| **C. 経路** | 9〜13, 15〜18, 40〜42 | 敵がルートを歩いて終点で消える |
| **D. 戦闘** | 19〜22, 29, 30, 43〜45, 50, 51, 53 | タワーを置くと敵を撃って倒せる |
| **E. ゲーム成立** | 34〜38, 52, 54, 55 | 10ウェーブ遊べて勝敗がつき、スコアが出る |
| **F. 拡張** | 23〜28, 31, 32, 39, 46〜49, 56〜60 | タワー3種・敵3種が揃い、UI が完成する |
| **G. 通信** | 68〜71, 77〜79 | スコアが保存されランキングに載る |
| **H. 仕上げ** | 61〜67, 80, 81, 83〜85 | 演出と開発補助 |

**A から E までが最優先。** ここまでで単体で成立したゲームになる。F 以降は上から順に、時間の許す範囲で。
