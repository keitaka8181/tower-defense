# CLAUDE.md

このリポジトリで作業する際の前提・制約・規約をまとめたもの。実装前に必ず読むこと。

---

## 1. プロジェクト概要

ブラウザで動くタワーディフェンスゲーム。1プレイ4〜5分で決着し、何度も周回できる手軽さを最優先とする。スコアはサーバーに送信し、ランキングとして表示する。

- クライアント: TypeScript + Canvas 2D（Vite）
- サーバー: PHP 8（フレームワークなし）
- DB: MySQL 8
- 実行環境: Docker Compose

---

## 2. 絶対制約

以下はこのプロジェクトの根幹であり、例外を認めない。

- **ゲームエンジン／ゲームライブラリを使わない。** Phaser、PixiJS、three.js、matter.js、planck.js などは導入禁止。ゲームループ、当たり判定、スプライト管理、シーン管理はすべて自前で実装する。
- **React / Vue / Svelte を使わない。** UI は素の DOM または Canvas で描画する。毎フレーム更新と仮想DOMは噛み合わない。
- **WebGL を使わない。** 描画は `CanvasRenderingContext2D` のみ。
- **クライアントのランタイム依存をゼロにする。** `package.json` の `dependencies` は空を維持する。`devDependencies` は Vite / TypeScript / 型定義のみ許可。
- **PHP に Composer 依存を増やさない。** 標準関数と PDO のみで書く。
- **ゲームパラメータをコードに直書きしない。** 数値は必ず JSON に外出しする（第6章）。

やむを得ず制約を破る必要が生じた場合は、実装せずに理由を提示して判断を仰ぐこと。

---

## 3. ディレクトリ構成

```
/
├─ README.md
├─ CLAUDE.md
├─ COMPONENTS.md            コンポーネント一覧と実装順
├─ docker-compose.yml
├─ schemas/                 JSON Schema（データ定義の正）
│   ├─ towers.schema.json
│   ├─ enemies.schema.json
│   ├─ waves.schema.json
│   └─ maps.schema.json
├─ client/
│   ├─ index.html
│   ├─ vite.config.ts
│   ├─ tsconfig.json
│   ├─ public/
│   │   └─ data/            実データ JSON（schemas に準拠）
│   │       ├─ towers.json
│   │       ├─ enemies.json
│   │       ├─ waves.json
│   │       └─ maps.json
│   └─ src/
│       ├─ main.ts
│       ├─ core/            ループ、状態遷移、イベント、プール、乱数、設定
│       ├─ spatial/         グリッド、経路、設置判定、空間分割
│       ├─ entities/        敵、タワー、弾、状態異常
│       ├─ combat/          ダメージ計算、範囲判定、撃破処理
│       ├─ progression/     ウェーブ、経済、ライフ、スコア
│       ├─ render/          Canvas 描画一式
│       ├─ ui/              入力、HUD、画面
│       ├─ fx/              パーティクル、トゥイーン、音
│       ├─ net/             API 通信
│       └─ debug/           開発補助
└─ server/
    ├─ public/
    │   └─ index.php        唯一のエントリポイント
    └─ src/
        ├─ Router.php
        ├─ Db.php
        ├─ Http/
        ├─ Repository/
        └─ Validator/
└─ db/
    └─ init.sql
```

---

## 4. コーディング規約

### 共通

- 1ファイル1コンポーネント。ファイル名はクラス名と一致させる（`WaveManager.ts`）。
- クラス名・型名は PascalCase、変数・関数は camelCase、定数は SCREAMING_SNAKE_CASE。
- 1ファイル 300 行を超えたら分割を検討する。
- コメントは「なぜそうしたか」を書く。「何をしているか」はコードで示す。

### TypeScript

- `strict: true`。`any` は禁止。外部入力は `unknown` で受けて検証してから絞り込む。
- import は ESM の相対パス。バレルファイル（`index.ts` の再エクスポート）は作らない。循環参照の温床になる。
- 型定義は使う場所の近くに置く。共通型のみ `core/types.ts`。
- `null` は使わず `undefined` に統一する。

### 設計方針

- **更新と描画を分離する。** `update(dt)` は状態を変えるだけ、`render(ctx)` は状態を読むだけ。描画側で状態を書き換えない。
- **固定タイムステップ。** ロジックは 60Hz 固定（`dt = 1/60`）で回し、描画は可変。倍速は「1フレームで update を2回呼ぶ」で実現し、`dt` を変えない。浮動小数の挙動が変わるのを防ぐため。
- **グローバル変数を作らない。** 依存はコンストラクタ引数で渡す。
- **エンティティ間を直接参照させない。** 敵の撃破やウェーブ終了などの通知は `EventBus` を経由する。
- **毎フレームのアロケーションを避ける。** 弾・敵・パーティクルは `ObjectPool` から取得する。ループ内での配列リテラル・オブジェクトリテラル生成を避ける。
- **乱数は必ず `RNG` を通す。** `Math.random()` の直接呼び出しは禁止。シード固定で再現できる状態を保つ。

### PHP

- `declare(strict_types=1);` を全ファイル先頭に置く。
- SQL は **必ず PDO のプリペアドステートメント**。文字列連結でのクエリ構築は禁止。
- 例外はエントリポイントで一括捕捉し、JSON でエラーを返す。スタックトレースをレスポンスに含めない。
- レスポンスは常に `application/json; charset=utf-8`。

---

## 5. ゲーム仕様

### 盤面

- グリッド 16 × 10、1セル 48px（論理解像度 768 × 480）
- 経路は固定の1本。ウェイポイント座標をマップJSONで定義する
- 経路探索は行わない。敵はウェイポイントを順に補間移動する

### ルール

- 全10ウェーブ。すべて凌ぎ切ればクリア
- ライフ 10。敵が終点に到達するたびに、その敵の `leakDamage` 分減少。0でゲームオーバー
- 初期資金 200。敵撃破で報酬、ウェーブ完了でボーナス
- タワーは売却で購入額の 70%（端数切り捨て）が戻る

### 短時間で回すための仕組み

- 倍速トグル（×1 / ×2）
- ウェーブ間の待機を任意のタイミングで切り上げる「次へ」ボタン。残り待機秒数 × 5 を早期開始ボーナスとして加算
- 結果画面から1アクションで即リトライ

### タワー3種

| ID | 役割 |
|---|---|
| `arrow` | 単体高連射。序盤の主力 |
| `cannon` | 範囲ダメージ。低速・高コスト |
| `frost` | ダメージ極小、減速付与 |

各2段階アップグレード（計3レベル）。

### 敵3種

| ID | 特徴 |
|---|---|
| `grunt` | 標準 |
| `runner` | 高速・低HP |
| `armored` | 低速・高HP・装甲 |

### ダメージ計算

```
実ダメージ = max(1, floor(攻撃力 × (1 - 装甲率)))
```

装甲率は 0.0〜0.9 に丸める。

### スコア

```
score = kills × 10
      + livesRemaining × 500
      + goldUnspent × 1
      + earlyStartBonus
      + (clear ? 2000 : 0)
```

すべて整数。小数は発生させない。

---

## 6. データ駆動

`schemas/` 配下の JSON Schema がデータ定義の正。実データは `client/public/data/` に置く。

- スキーマを変更したら、実データと `Config` の読み込み側を同時に更新する
- 起動時に `SchemaValidator` で検証し、不整合があればエラー画面を出して起動を止める（黙って続行しない）
- バランス調整は JSON のみの変更で完結すること。調整のために `.ts` を触る必要が出たら、それは設計の誤り

---

## 7. サーバー API

すべて `server/public/index.php` を経由し、`Router` が振り分ける。

### `POST /api/score`

リクエスト:

```json
{
  "playerName": "string (1-12文字)",
  "score": 12340,
  "wavesCleared": 10,
  "kills": 187,
  "livesRemaining": 7,
  "playSeconds": 262,
  "mapId": "meadow",
  "seed": 194857263
}
```

レスポンス:

```json
{ "ok": true, "rank": 42, "scoreId": 1031 }
```

検証（`ScoreValidator`）:

- `score` が 0 以上 99999 以下
- `playSeconds` が 60 以上（10ウェーブを倍速で消化しても下回らない下限）
- `score` がクライアント申告値と、`kills`・`livesRemaining` から再計算した理論上限の範囲に収まる
- 同一IPから 10秒あたり 3件まで（`RateLimiter`）

不正と判定した場合は保存せず `400` を返す。完全な不正対策はリプレイ検証が必要なため、今回は範囲外の値を弾くところまでとする。

### `GET /api/ranking?limit=20&scoreId=1031`

上位N件と、`scoreId` を指定した場合はその順位を返す。

### `GET /api/stats`

累計プレイ数、平均スコア、クリア率。

### DB

`scores` テーブル1つ。

```sql
CREATE TABLE scores (
  id              BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  player_name     VARCHAR(12)     NOT NULL,
  score           INT UNSIGNED    NOT NULL,
  waves_cleared   TINYINT UNSIGNED NOT NULL,
  kills           SMALLINT UNSIGNED NOT NULL,
  lives_remaining TINYINT UNSIGNED NOT NULL,
  play_seconds    SMALLINT UNSIGNED NOT NULL,
  map_id          VARCHAR(32)     NOT NULL,
  seed            BIGINT UNSIGNED NOT NULL,
  created_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_score (score DESC, created_at ASC),
  INDEX idx_map_score (map_id, score DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

`idx_score` はランキング取得と順位算出のため。`created_at ASC` を第2キーに置き、同点時は先に出した方を上位とする。

---

## 8. 環境

```
docker compose up
```

- クライアント: `http://localhost:5173`
- API: `http://localhost:8080`

先に潰しておくこと:

- **CORS**: オリジンが異なるため、`JsonResponse` で `Access-Control-Allow-Origin` を返し、`OPTIONS` のプリフライトに応答する
- **MySQL の起動待ち**: PHP コンテナから接続できるまでリトライする。`depends_on` だけでは足りない

**最初のコミットは「ボタンを押すと PHP が返した文字列が画面に出る」まで通すこと。** ゲームの実装はその後。

---

## 9. 実装順

`COMPONENTS.md` の優先度に従う。概略は以下。

1. 疎通確認（Docker / CORS / DB接続）
2. コア基盤（ループ、状態遷移、イベント）
3. グリッドと敵の経路移動
4. タワー設置、ターゲティング、弾、当たり判定
5. ウェーブ進行、経済、勝敗判定
6. パラメータの JSON 外出しとバランス調整
7. ランキング API 接続
8. UI・演出の仕上げ

**機能を横断して少しずつ作らない。** 上から順に、動く状態を保ったまま積み上げる。

---

## 10. 今回やらないこと

CI/CD、テストフレームワーク、認証、本番デプロイ、リプレイ保存、マルチプレイ、モバイル最適化。

README の「次にやりたいこと」に記載するにとどめる。
