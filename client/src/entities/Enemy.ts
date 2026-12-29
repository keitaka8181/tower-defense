import type { EnemyDef } from '../core/Config';
import { PathFollower } from '../spatial/PathFollower';
import type { PathWaypoints } from '../spatial/PathWaypoints';
import { Entity } from './Entity';

export type EnemyState = 'moving' | 'killed' | 'leaked';

/** ウェーブごとの倍率。 */
export interface EnemyModifiers {
  readonly hpMultiplier: number;
  readonly speedMultiplier: number;
  readonly rewardMultiplier: number;
}

const NO_MODIFIERS: EnemyModifiers = { hpMultiplier: 1, speedMultiplier: 1, rewardMultiplier: 1 };

/**
 * 経路を進む敵1体。被弾による撃破と、終点到達による漏れの状態遷移を持つ。
 *
 * イベントは発行しない。撃破は `takeDamage` の戻り値、漏れは `state` で分かるようにし、
 * 通知は `EnemyRegistry` に任せる。
 */
export class Enemy extends Entity {
  private currentDef: EnemyDef | undefined;
  // PathFollower の生成には経路が要るため、最初の spawn で作り、以降は使い回す。
  private follower: PathFollower | undefined;
  private currentState: EnemyState = 'moving';
  private currentHp = 0;
  private currentMaxHp = 0;
  private currentSpeed = 0;
  private currentReward = 0;
  private currentSlowFactor = 1;

  /** 経路の始点から動き始める。`reset` を経ずに再利用されても前回の状態が残らないよう、全項目を上書きする。 */
  spawn(id: number, def: EnemyDef, path: PathWaypoints, mods: EnemyModifiers = NO_MODIFIERS): void {
    if (this.follower === undefined) {
      this.follower = new PathFollower(path);
    } else {
      this.follower.reset(path);
    }

    this.currentDef = def;
    this.currentState = 'moving';
    // 倍率が小さいと丸めで 0 になり、HP 0 のまま生きている敵ができるため、下限を 1 にする。
    this.currentMaxHp = Math.max(1, Math.round(def.hp * mods.hpMultiplier));
    this.currentHp = this.currentMaxHp;
    this.currentSpeed = def.speed * mods.speedMultiplier;
    this.currentReward = Math.round(def.reward * mods.rewardMultiplier);
    this.currentSlowFactor = 1;

    this.activate(id, this.follower.x, this.follower.y);
  }

  get def(): EnemyDef {
    if (this.currentDef === undefined) {
      throw new Error('Enemy: def is not available before spawn');
    }
    return this.currentDef;
  }

  get state(): EnemyState {
    return this.currentState;
  }

  get hp(): number {
    return this.currentHp;
  }

  get maxHp(): number {
    return this.currentMaxHp;
  }

  /** 減速を含まない移動速度（px/秒）。 */
  get speed(): number {
    return this.currentSpeed;
  }

  get reward(): number {
    return this.currentReward;
  }

  get armor(): number {
    return this.def.armor;
  }

  get leakDamage(): number {
    return this.def.leakDamage;
  }

  get scoreValue(): number {
    return this.def.scoreValue;
  }

  get radius(): number {
    return this.def.radius;
  }

  /** 経路の始点からの進行距離（px）。 */
  get distance(): number {
    // reset 後も follower は前回の進行状態を持ったままなので、未使用の間は見せない。
    return this.currentDef === undefined || this.follower === undefined ? 0 : this.follower.distance;
  }

  /** 進行方向（ラジアン）。 */
  get angle(): number {
    return this.currentDef === undefined || this.follower === undefined ? 0 : this.follower.angle;
  }

  /** 耐性を反映した、実際に速度へ掛かる倍率。 */
  get slowFactor(): number {
    return this.currentSlowFactor;
  }

  /** 減速の倍率を設定する（0.6 なら 40% 減速、1 で解除）。重ね掛けはせず、常に上書きする。 */
  setSlow(factor: number): void {
    this.currentSlowFactor = 1 - (1 - factor) * (1 - this.def.slowResist);
  }

  update(dt: number): void {
    if (!this.alive || this.follower === undefined) return;

    this.follower.update(dt, this.currentSpeed, this.currentSlowFactor);
    this.x = this.follower.x;
    this.y = this.follower.y;

    if (this.follower.reachedEnd) {
      this.currentState = 'leaked';
      this.deactivate();
    }
  }

  /**
   * 装甲を適用済みのダメージを受ける。この攻撃で倒れたときだけ true。
   * 同じフレームに複数の弾が当たっても true は1度だけなので、報酬が二重に入らない。
   */
  takeDamage(amount: number): boolean {
    // `!(amount > 0)` は NaN も弾く。HP が NaN になると、以後どれだけ撃っても倒せなくなるため。
    if (!this.alive || !(amount > 0)) return false;

    const rest = this.currentHp - amount;
    if (rest > 0) {
      this.currentHp = rest;
      return false;
    }

    this.currentHp = 0;
    this.currentState = 'killed';
    this.deactivate();
    return true;
  }

  override reset(): void {
    super.reset();
    this.currentDef = undefined;
    this.currentState = 'moving';
    this.currentHp = 0;
    this.currentMaxHp = 0;
    this.currentSpeed = 0;
    this.currentReward = 0;
    this.currentSlowFactor = 1;
  }
}
