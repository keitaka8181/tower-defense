// 0 以上の id と衝突せず、誤って引いても必ず外れる値にする。
const UNUSED_ID = -1;

/**
 * 敵・タワー・弾の共通の基底。`ObjectPool` での使い回しを前提とし、生成時ではなく
 * `activate` で使い始め、`reset` で未使用の状態へ戻す。
 *
 * `deactivate` と `reset` を分けているのは、死んだ時点とプールへ返す時点が異なるため。
 * 撃破や漏れの通知を受けた側は、その間に id と座標を読む。
 */
export abstract class Entity {
  x = 0;
  y = 0;

  private currentId = UNUSED_ID;
  private isAlive = false;

  /** 未使用のときは -1。 */
  get id(): number {
    return this.currentId;
  }

  get alive(): boolean {
    return this.isAlive;
  }

  /**
   * 使い始める。id は呼び出し側が渡す。ここで採番するとクラスがグローバルな状態を持ち、
   * リトライ時に同じシードから同じ状態を再現できなくなるため。
   */
  activate(id: number, x: number, y: number): void {
    this.currentId = id;
    this.x = x;
    this.y = y;
    this.isAlive = true;
  }

  /** 生存を終える。id と座標は通知を受けた側が読むため、`reset` まで残す。 */
  deactivate(): void {
    this.isAlive = false;
  }

  /** プールに返すときに呼ぶ。派生クラスは `super.reset()` を呼んだうえで自身の状態も戻す。 */
  reset(): void {
    this.currentId = UNUSED_ID;
    this.x = 0;
    this.y = 0;
    this.isAlive = false;
  }
}
