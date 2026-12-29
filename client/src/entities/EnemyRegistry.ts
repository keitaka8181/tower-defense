import type { EnemyDef } from '../core/Config';
import type { EventBus } from '../core/EventBus';
import { ObjectPool } from '../core/ObjectPool';
import type { PathWaypoints } from '../spatial/PathWaypoints';
import { Enemy } from './Enemy';
import type { EnemyModifiers } from './Enemy';

export interface EnemyEventPayload {
  readonly enemy: Enemy;
}

// interface では EventBus の Record<string, unknown> 制約を満たせないため、type で定義する。
export type EnemyEvents = {
  enemyKilled: EnemyEventPayload;
  enemyLeaked: EnemyEventPayload;
};

/**
 * 生存中の敵の一覧。追加・削除・イテレーションの唯一の窓口。
 *
 * 敵のインスタンスは常に「一覧」「通知待ち」「通知中」「プール」のどれか1か所だけにある。
 * 通知の中から spawn / clear / sweep が呼ばれても、二重返却や使用中の敵の再利用が起きないのはこのため。
 */
export class EnemyRegistry {
  private readonly eventBus: EventBus<EnemyEvents>;
  private readonly pool: ObjectPool<Enemy>;
  // 発行のたびに生成しないよう、敵と同時に作って使い回す。全体で1つを共有すると、
  // 購読側が保持した payload の中身が次の通知で別の敵に変わってしまうため、敵ごとに持つ。
  private readonly payloads = new Map<Enemy, EnemyEventPayload>();
  private readonly active: Enemy[] = [];
  private readonly departed: Enemy[] = [];
  private notifying = false;
  private nextId = 1;

  constructor(eventBus: EventBus<EnemyEvents>, initialPoolSize = 0) {
    this.eventBus = eventBus;
    this.pool = new ObjectPool<Enemy>(
      () => {
        const enemy = new Enemy();
        this.payloads.set(enemy, { enemy });
        return enemy;
      },
      (enemy) => enemy.reset(),
      initialPoolSize,
    );
  }

  /** id は clear の後も続きから振る。前のプレイの id を持ち続けた弾などが、別の敵を引かないようにするため。 */
  spawn(def: EnemyDef, path: PathWaypoints, mods?: EnemyModifiers): Enemy {
    const enemy = this.pool.acquire();
    enemy.spawn(this.nextId, def, path, mods);
    this.nextId += 1;
    this.active.push(enemy);
    return enemy;
  }

  /**
   * 出現した順。内部の配列をそのまま返すため、保持せず都度参照すること。
   * 倒された敵は次の `sweep` まで残る。
   */
  get enemies(): readonly Enemy[] {
    return this.active;
  }

  get count(): number {
    return this.active.length;
  }

  findById(id: number): Enemy | undefined {
    for (const enemy of this.active) {
      // 倒されてから sweep されるまでの敵を、弾などが目標として引かないよう alive も見る。
      if (enemy.id === id) return enemy.alive ? enemy : undefined;
    }
    return undefined;
  }

  update(dt: number): void {
    for (const enemy of this.active) {
      enemy.update(dt);
    }
    this.sweep();
  }

  /**
   * 一覧から外す処理をすべて終えてから通知する。走査と通知を交互に行うと、
   * 通知の中で一覧が変わったときに走査位置がずれるため。
   */
  sweep(): void {
    this.collectDeparted();

    // 通知の中から呼ばれた場合は、外側のループが続けて処理する。
    if (this.notifying) return;

    this.notifying = true;
    try {
      // 先に取り出しておくことで、通知の中の clear が通知中の敵を返却しないようにする。
      let enemy = this.departed.shift();
      while (enemy !== undefined) {
        this.notifyAndRelease(enemy);
        enemy = this.departed.shift();
      }
    } finally {
      // 購読側の例外で true のまま残ると、以後の通知がすべて止まるため必ず戻す。
      this.notifying = false;
    }
  }

  /**
   * 通知待ちの敵も通知せずに返す。通知の中でリトライされたとき、
   * 前のプレイの撃破や漏れが新しいプレイの所持金やライフに影響しないようにするため。
   */
  clear(): void {
    this.releaseAll(this.active);
    this.releaseAll(this.departed);
  }

  /** 残る敵を前へ詰め、出現順を保ったまま、生存を終えた敵を通知待ちへ移す。 */
  private collectDeparted(): void {
    let kept = 0;
    for (const enemy of this.active) {
      if (enemy.alive) {
        this.active[kept] = enemy;
        kept += 1;
      } else {
        this.departed.push(enemy);
      }
    }
    this.active.length = kept;
  }

  private notifyAndRelease(enemy: Enemy): void {
    try {
      const payload = this.payloads.get(enemy);
      if (payload === undefined) {
        throw new Error('EnemyRegistry: enemy was not created by this registry');
      }
      if (enemy.state === 'killed') {
        this.eventBus.emit('enemyKilled', payload);
      } else if (enemy.state === 'leaked') {
        this.eventBus.emit('enemyLeaked', payload);
      }
    } finally {
      this.pool.release(enemy);
    }
  }

  private releaseAll(list: Enemy[]): void {
    for (const enemy of list) {
      this.pool.release(enemy);
    }
    list.length = 0;
  }
}
