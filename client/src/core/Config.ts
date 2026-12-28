import { JsonSchema, SchemaValidator } from '../debug/SchemaValidator';
// スキーマは `schemas/` が唯一の正（CLAUDE.md 第6章）。コピーを client 側に置くと二重管理になるため、
// リポジトリ直下から直接 import する。moduleResolution=bundler では resolveJsonModule が既定で有効。
import enemiesSchemaJson from '../../../schemas/enemies.schema.json';
import mapsSchemaJson from '../../../schemas/maps.schema.json';
import towersSchemaJson from '../../../schemas/towers.schema.json';
import wavesSchemaJson from '../../../schemas/waves.schema.json';

// ---------------------------------------------------------------------------
// 型定義。スキーマに `default` があるプロパティは、読み込み時にスキーマの値で補完するため必須として扱う。
// `default` の無い任意プロパティだけを `?` にする。
// ---------------------------------------------------------------------------

export interface Cell {
  readonly cx: number;
  readonly cy: number;
}

export interface SpriteFrame {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface EnemyDef {
  readonly id: string;
  readonly name: string;
  readonly hp: number;
  readonly speed: number;
  readonly armor: number;
  readonly reward: number;
  readonly leakDamage: number;
  readonly scoreValue: number;
  readonly slowResist: number;
  readonly radius: number;
  readonly flying: boolean;
  readonly onDeathSpawn?: { readonly enemyId: string; readonly count: number; readonly spreadPx: number };
  readonly sprite?: { readonly sheet: string; readonly frames: readonly SpriteFrame[]; readonly fps: number };
  readonly tint?: string;
}

export type TowerKind = 'single' | 'splash' | 'slow';
export type TargetingMode = 'first' | 'last' | 'nearest' | 'strongest' | 'weakest';

export interface SlowEffect {
  readonly factor: number;
  readonly duration: number;
}

export interface TowerLevel {
  readonly cost: number;
  readonly range: number;
  readonly damage: number;
  readonly fireRate: number;
  readonly projectileSpeed: number;
  readonly homing: boolean;
  readonly splashRadius?: number;
  readonly splashFalloff: number;
  readonly slow?: SlowEffect;
  readonly armorPierce: number;
}

export interface TowerDef {
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly kind: TowerKind;
  readonly targeting: TargetingMode;
  readonly footprint: { readonly w: number; readonly h: number };
  readonly sprite?: {
    readonly sheet: string;
    readonly frames: readonly SpriteFrame[];
    readonly fps: number;
    readonly anchor?: { readonly x: number; readonly y: number };
  };
  readonly sfx?: { readonly fire?: string; readonly place?: string; readonly upgrade?: string };
  readonly levels: readonly TowerLevel[];
}

export interface SpawnGroup {
  readonly enemyId: string;
  readonly count: number;
  readonly intervalSeconds: number;
  readonly delaySeconds: number;
  readonly spawnIndex: number;
  readonly hpMultiplier: number;
  readonly speedMultiplier: number;
  readonly rewardMultiplier: number;
}

export interface WaveDef {
  readonly index: number;
  readonly label?: string;
  readonly clearBonus: number;
  readonly isBoss: boolean;
  readonly groups: readonly SpawnGroup[];
}

export interface WavesData {
  readonly version: number;
  readonly startingGold: number;
  readonly startingLives: number;
  readonly prepSeconds: number;
  readonly earlyStartBonusPerSecond: number;
  readonly sellRefundRate: number;
  readonly waves: readonly WaveDef[];
}

export interface MapDef {
  readonly id: string;
  readonly name: string;
  readonly cols: number;
  readonly rows: number;
  readonly difficulty: 'easy' | 'normal' | 'hard';
  readonly backgroundColor?: string;
  readonly pathColor?: string;
  readonly paths: readonly { readonly waypoints: readonly Cell[]; readonly pathWidthCells: number }[];
  readonly blocked: readonly Cell[];
  readonly buildableOverride?: readonly Cell[];
  readonly decorations?: readonly { readonly cell: Cell; readonly sprite: string; readonly layer: 'below' | 'above' }[];
}

interface TowersFile {
  readonly version: number;
  readonly towers: readonly TowerDef[];
}
interface EnemiesFile {
  readonly version: number;
  readonly enemies: readonly EnemyDef[];
}
interface MapsFile {
  readonly version: number;
  readonly cellSize: number;
  readonly maps: readonly MapDef[];
}

/** 4ファイル分の、JSON.parse 直後で未検証の値。`BalanceInspector` のホット差し替えもこの形で渡す想定。 */
export interface RawConfigSources {
  readonly towers: unknown;
  readonly enemies: unknown;
  readonly waves: unknown;
  readonly maps: unknown;
}

export interface ConfigLoadOptions {
  /** データ JSON の置き場所。既定はページからの相対 `data/`（Vite の public/data がここに出る）。 */
  readonly baseUrl?: string;
}

/** 起動を止めるべき設定不備。`problems` に全件を並べ、エラー画面でそのまま列挙できるようにする。 */
export class ConfigError extends Error {
  readonly problems: readonly string[];

  constructor(problems: readonly string[]) {
    super(`Config: 設定データに ${problems.length} 件の問題があります:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    this.name = 'ConfigError';
    this.problems = problems;
  }
}

type FileKey = keyof RawConfigSources;

const FILE_KEYS: readonly FileKey[] = ['towers', 'enemies', 'waves', 'maps'];

// import した JSON の推論型は `type: string` のように広がり `JsonSchema` の literal union に代入できない。
// また `default` を読むには生の形で辿る必要があるため、いったん `unknown` で持ち、検証時に `JsonSchema` として渡す。
// 中身は schemas/ の正本そのものなので、この型の付け替えは安全とみなす。
const SCHEMAS: Readonly<Record<FileKey, unknown>> = {
  towers: towersSchemaJson,
  enemies: enemiesSchemaJson,
  waves: wavesSchemaJson,
  maps: mapsSchemaJson,
};

/**
 * 4つの JSON（towers / enemies / waves / maps）の読み込み・検証・型付きアクセスを担う。
 *
 * 不正なデータで黙ってゲームを始めると、バランス崩れが「仕様」に見えてしまう。そのため
 * スキーマ検証と、スキーマでは表現できない相互参照の検証をすべて通らない限りインスタンスを作らない。
 * 失敗時は `ConfigError` を投げるので、呼び出し側（main.ts）はそれを捕まえてエラー画面を出し、
 * ゲームループを開始しないこと。
 */
export class Config {
  readonly cellSize: number;
  readonly towers: readonly TowerDef[];
  readonly enemies: readonly EnemyDef[];
  readonly maps: readonly MapDef[];
  readonly waves: WavesData;

  private readonly towerById: ReadonlyMap<string, TowerDef>;
  private readonly enemyById: ReadonlyMap<string, EnemyDef>;
  private readonly mapById: ReadonlyMap<string, MapDef>;

  private constructor(towers: TowersFile, enemies: EnemiesFile, waves: WavesData, maps: MapsFile) {
    this.cellSize = maps.cellSize;
    this.towers = towers.towers;
    this.enemies = enemies.enemies;
    this.maps = maps.maps;
    this.waves = waves;
    this.towerById = new Map(towers.towers.map((t) => [t.id, t] as const));
    this.enemyById = new Map(enemies.enemies.map((e) => [e.id, e] as const));
    this.mapById = new Map(maps.maps.map((m) => [m.id, m] as const));
  }

  /** 4ファイルを並行して取得し、`fromRaw` で検証する。1つでも失敗すれば全件の問題をまとめて投げる。 */
  static async load(options: ConfigLoadOptions = {}): Promise<Config> {
    const base = new URL(options.baseUrl ?? 'data/', document.baseURI);
    const results = await Promise.allSettled(FILE_KEYS.map((key) => fetchJson(new URL(`${key}.json`, base))));

    const problems: string[] = [];
    const raw: Partial<Record<FileKey, unknown>> = {};
    results.forEach((result, i) => {
      const key = FILE_KEYS[i] as FileKey;
      if (result.status === 'fulfilled') {
        raw[key] = result.value;
      } else {
        problems.push(`${key}.json: ${describeError(result.reason)}`);
      }
    });
    if (problems.length > 0) {
      throw new ConfigError(problems);
    }
    return Config.fromRaw({ towers: raw.towers, enemies: raw.enemies, waves: raw.waves, maps: raw.maps });
  }

  /** 取得済みの値から Config を作る。fetch と切り離しておくのは、ホット差し替えやデバッグで再利用するため。 */
  static fromRaw(sources: RawConfigSources): Config {
    const problems: string[] = [];
    const data: Partial<Record<FileKey, unknown>> = {};

    for (const key of FILE_KEYS) {
      // 呼び出し元の値を書き換えないよう複製してから既定値を補完する。
      const copy = structuredClone(sources[key]);
      const result = SchemaValidator.validate(SCHEMAS[key] as JsonSchema, copy);
      if (!result.valid) {
        for (const error of result.errors) {
          problems.push(`${key}.json ${error.path}: ${error.message}`);
        }
        continue;
      }
      applyDefaults(copy, SCHEMAS[key], SCHEMAS[key]);
      data[key] = copy;
    }
    // 構造が壊れている状態で相互参照を調べると的外れなエラーが大量に出るため、ここで打ち切る。
    if (problems.length > 0) {
      throw new ConfigError(problems);
    }

    // スキーマ検証と既定値補完を通過したので、宣言した型どおりの形になっている。
    const towers = data.towers as TowersFile;
    const enemies = data.enemies as EnemiesFile;
    const waves = data.waves as WavesData;
    const maps = data.maps as MapsFile;

    checkCrossReferences(towers, enemies, waves, maps, problems);
    if (problems.length > 0) {
      throw new ConfigError(problems);
    }

    // readonly は型上の約束でしかないため、実行時にも書き換えを防いで「描画側が設定を壊す」事故を早期に検出する。
    return new Config(deepFreeze(towers), deepFreeze(enemies), deepFreeze(waves), deepFreeze(maps));
  }

  getTower(id: string): TowerDef {
    return requireEntry(this.towerById, id, 'tower');
  }

  getEnemy(id: string): EnemyDef {
    return requireEntry(this.enemyById, id, 'enemy');
  }

  getMap(id: string): MapDef {
    return requireEntry(this.mapById, id, 'map');
  }

  hasTower(id: string): boolean {
    return this.towerById.has(id);
  }

  hasEnemy(id: string): boolean {
    return this.enemyById.has(id);
  }

  hasMap(id: string): boolean {
    return this.mapById.has(id);
  }
}

// ---------------------------------------------------------------------------
// 読み込み
// ---------------------------------------------------------------------------

async function fetchJson(url: URL): Promise<unknown> {
  // バランス調整は JSON の書き換えだけで試せるべきなので、ブラウザキャッシュに古い値を掴ませない。
  const response = await fetch(url, { cache: 'no-cache' });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} (${url.href})`);
  }
  const text = await response.text();
  try {
    return JSON.parse(text) as unknown;
  } catch (error) {
    throw new Error(`JSON として解釈できません: ${describeError(error)}`);
  }
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// ---------------------------------------------------------------------------
// 既定値の補完
// ---------------------------------------------------------------------------

/**
 * スキーマの `default` を欠けているプロパティに埋める。既定値を TS 側に書くと「数値をコードに直書きしない」
 * （CLAUDE.md 第2章）に反し、スキーマとの二重管理にもなるため、スキーマから読む。
 * `JsonSchema` 型は `default` を持たないので、ここでは生のスキーマを `unknown` のまま辿る。
 */
function applyDefaults(data: unknown, schema: unknown, root: unknown): void {
  const node = resolveRef(schema, root);
  if (!isRecord(node)) {
    return;
  }
  if (Array.isArray(data)) {
    const items = node['items'];
    for (const item of data) {
      applyDefaults(item, items, root);
    }
    return;
  }
  if (!isRecord(data)) {
    return;
  }
  const properties = node['properties'];
  if (!isRecord(properties)) {
    return;
  }
  for (const [key, propSchema] of Object.entries(properties)) {
    if (!(key in data)) {
      const resolved = resolveRef(propSchema, root);
      if (isRecord(resolved) && 'default' in resolved) {
        data[key] = structuredClone(resolved['default']);
      }
      continue;
    }
    applyDefaults(data[key], propSchema, root);
  }
}

/** `#/$defs/name` 形式のみ解決する。SchemaValidator と同じ制約で、スキーマ群もこの形しか使っていない。 */
function resolveRef(schema: unknown, root: unknown): unknown {
  if (!isRecord(schema) || typeof schema['$ref'] !== 'string') {
    return schema;
  }
  const match = /^#\/\$defs\/([^/]+)$/.exec(schema['$ref']);
  const defs = isRecord(root) ? root['$defs'] : undefined;
  if (match === null || !isRecord(defs)) {
    return undefined;
  }
  return defs[match[1] as string];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// ---------------------------------------------------------------------------
// 相互参照の検証（スキーマでは表現できない制約）
// ---------------------------------------------------------------------------

function checkCrossReferences(
  towers: TowersFile,
  enemies: EnemiesFile,
  waves: WavesData,
  maps: MapsFile,
  problems: string[],
): void {
  checkUniqueIds('towers.json towers', towers.towers, problems);
  checkUniqueIds('enemies.json enemies', enemies.enemies, problems);
  checkUniqueIds('maps.json maps', maps.maps, problems);

  towers.towers.forEach((tower, t) => {
    tower.levels.forEach((level, l) => {
      const path = `towers.json towers[${t}].levels[${l}]`;
      // スキーマの description で「kind=... のとき必須」とされているが、SchemaValidator は if/then 非対応のため。
      if (tower.kind === 'splash' && (level.splashRadius === undefined || level.splashRadius <= 0)) {
        problems.push(`${path}: kind=splash には 0 より大きい splashRadius が必要です`);
      }
      if (tower.kind === 'slow' && level.slow === undefined) {
        problems.push(`${path}: kind=slow には slow が必要です`);
      }
    });
  });

  const enemyIds = new Set(enemies.enemies.map((e) => e.id));
  enemies.enemies.forEach((enemy, i) => {
    if (enemy.onDeathSpawn !== undefined && !enemyIds.has(enemy.onDeathSpawn.enemyId)) {
      problems.push(`enemies.json enemies[${i}].onDeathSpawn.enemyId: 未定義の敵 "${enemy.onDeathSpawn.enemyId}"`);
    }
  });
  checkSpawnCycles(enemies.enemies, problems);

  // ウェーブは全マップで共有されるため、spawnIndex は経路数が最も少ないマップに合わせて検証する。
  const minPaths = Math.min(...maps.maps.map((m) => m.paths.length));
  waves.waves.forEach((wave, w) => {
    if (wave.index !== w + 1) {
      problems.push(`waves.json waves[${w}].index: 配列順と一致しません（期待値 ${w + 1}、実際 ${wave.index}）`);
    }
    wave.groups.forEach((group, g) => {
      const path = `waves.json waves[${w}].groups[${g}]`;
      if (!enemyIds.has(group.enemyId)) {
        problems.push(`${path}.enemyId: 未定義の敵 "${group.enemyId}"`);
      }
      if (group.spawnIndex >= minPaths) {
        problems.push(`${path}.spawnIndex: ${group.spawnIndex} は経路数 ${minPaths} のマップで範囲外です`);
      }
    });
  });

  maps.maps.forEach((map, m) => checkMapBounds(map, `maps.json maps[${m}]`, problems));
}

function checkUniqueIds(label: string, items: readonly { readonly id: string }[], problems: string[]): void {
  const seen = new Set<string>();
  for (const item of items) {
    if (seen.has(item.id)) {
      problems.push(`${label}: id "${item.id}" が重複しています`);
    }
    seen.add(item.id);
  }
}

/** 分裂先を辿って自分に戻ると、撃破のたびに敵が無限に湧くため禁止する。各敵の分裂先は高々1種なので鎖を辿るだけで足りる。 */
function checkSpawnCycles(enemies: readonly EnemyDef[], problems: string[]): void {
  const next = new Map<string, string>();
  for (const enemy of enemies) {
    if (enemy.onDeathSpawn !== undefined) {
      next.set(enemy.id, enemy.onDeathSpawn.enemyId);
    }
  }
  for (const start of next.keys()) {
    let current = next.get(start);
    for (let steps = 0; current !== undefined && steps < enemies.length; steps++) {
      if (current === start) {
        problems.push(`enemies.json: "${start}" の onDeathSpawn が循環しています`);
        break;
      }
      current = next.get(current);
    }
  }
}

function checkMapBounds(map: MapDef, path: string, problems: string[]): void {
  const check = (cell: Cell, where: string): void => {
    if (cell.cx >= map.cols || cell.cy >= map.rows) {
      problems.push(`${path}.${where}: (${cell.cx}, ${cell.cy}) が盤面 ${map.cols}x${map.rows} の外です`);
    }
  };
  map.paths.forEach((p, i) => {
    p.waypoints.forEach((cell, j) => {
      check(cell, `paths[${i}].waypoints[${j}]`);
      const prev = p.waypoints[j - 1];
      if (prev !== undefined && prev.cx === cell.cx && prev.cy === cell.cy) {
        // 長さ 0 の区間は PathWaypoints の区間長計算でゼロ除算の原因になる。
        problems.push(`${path}.paths[${i}].waypoints[${j}]: 直前と同じセルです`);
      }
    });
  });
  map.blocked.forEach((cell, i) => check(cell, `blocked[${i}]`));
  map.buildableOverride?.forEach((cell, i) => check(cell, `buildableOverride[${i}]`));
  map.decorations?.forEach((d, i) => check(d.cell, `decorations[${i}].cell`));
}

// ---------------------------------------------------------------------------
// 補助
// ---------------------------------------------------------------------------

function requireEntry<T>(map: ReadonlyMap<string, T>, id: string, kind: string): T {
  const entry = map.get(id);
  if (entry === undefined) {
    // 起動時に相互参照は検証済みなので、ここに来るのは呼び出し側の実装誤り。
    throw new Error(`Config: 未定義の ${kind} id です: "${id}"`);
  }
  return entry;
}

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value) as unknown[]) {
      deepFreeze(child);
    }
  }
  return value;
}
