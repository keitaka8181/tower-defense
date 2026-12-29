import type { Config, EnemyDef, SpawnGroup } from '../core/Config';
import type { PathWaypoints } from '../spatial/PathWaypoints';
import type { EnemyRegistry } from './EnemyRegistry';

// dt の積み重ねは丸め誤差で本来の時刻をわずかに下回ることがあり、そのまま比べると出現が1フレーム遅れる。
const TIME_EPSILON = 1e-9;

interface SpawnQueue {
  readonly group: SpawnGroup;
  readonly def: EnemyDef;
  readonly path: PathWaypoints;
  spawned: number;
}

/** 出現キューの消化。グループごとに進み具合を持ち、互いの終わりを待たずに並行して敵を出す。 */
export class EnemySpawner {
  private readonly registry: EnemyRegistry;
  private readonly config: Pick<Config, 'getEnemy'>;
  private readonly paths: readonly PathWaypoints[];
  private queues: readonly SpawnQueue[] = [];
  private elapsed = 0;
  private remainingCount = 0;

  constructor(registry: EnemyRegistry, config: Pick<Config, 'getEnemy'>, paths: readonly PathWaypoints[]) {
    this.registry = registry;
    this.config = config;
    this.paths = paths;
  }

  /**
   * 敵の定義と経路はここで引いておく。データの誤りを、ウェーブの途中ではなく開始時に見つけるため。
   * 例外を投げた場合は何も変更せず、進行中の出現もそのまま残る。
   */
  start(groups: readonly SpawnGroup[]): void {
    const queues: SpawnQueue[] = [];
    let total = 0;
    for (const group of groups) {
      const path: PathWaypoints | undefined = this.paths[group.spawnIndex];
      if (path === undefined) {
        throw new Error(
          `EnemySpawner: no path for spawnIndex ${group.spawnIndex} (${this.paths.length} paths available)`,
        );
      }
      queues.push({ group, def: this.config.getEnemy(group.enemyId), path, spawned: 0 });
      total += group.count;
    }

    this.queues = queues;
    this.remainingCount = total;
    this.elapsed = 0;
  }

  update(dt: number): void {
    if (this.remainingCount === 0) return;

    this.elapsed += dt;
    const now = this.elapsed + TIME_EPSILON;
    for (const queue of this.queues) {
      const { group } = queue;
      // 次の時刻を足し込みで持つと誤差が溜まるため、毎回 k から計算する。
      while (queue.spawned < group.count && now >= group.delaySeconds + queue.spawned * group.intervalSeconds) {
        this.registry.spawn(queue.def, queue.path, group);
        queue.spawned += 1;
        this.remainingCount -= 1;
      }
    }
  }

  stop(): void {
    this.queues = [];
    this.remainingCount = 0;
  }

  /** まだ出ていない敵の数。出現済みで生存中の敵は含まない。 */
  get remaining(): number {
    return this.remainingCount;
  }

  /** 出し終えたかどうか。敵の全滅を意味しない。 */
  get isDone(): boolean {
    return this.remainingCount === 0;
  }
}
