/**
 * 弾・敵・パーティクルの再利用プール。生成と破棄を繰り返す代わりに、使い終えたインスタンスを
 * 貯めておいて使い回すことで、毎フレームの生成に伴う GC の発生を抑える。
 */
export class ObjectPool<T> {
  private readonly create: () => T;
  private readonly reset: (item: T) => void;
  private readonly free: T[] = [];

  /**
   * @param create 新規インスタンスの生成。プールが空の場合のみ呼ばれる。
   * @param reset  再利用前の初期化。`release` された古い状態を消してから返す。
   * @param initialSize 起動時にあらかじめ生成しておく個数。ウェーブ開始直後の初回生成による
   *   GC を避けるための事前確保で、指定しなければ通常どおり必要になった時点で生成する。
   */
  constructor(create: () => T, reset: (item: T) => void, initialSize = 0) {
    this.create = create;
    this.reset = reset;
    for (let i = 0; i < initialSize; i++) {
      this.free.push(create());
    }
  }

  /** プールから1つ取り出す。空なら新規生成する。 */
  acquire(): T {
    const item = this.free.pop();
    if (item !== undefined) {
      return item;
    }
    return this.create();
  }

  /** 使い終えたインスタンスをリセットしてプールへ返す。 */
  release(item: T): void {
    this.reset(item);
    this.free.push(item);
  }

  /** 現在プールに待機中のインスタンス数。デバッグ表示用。 */
  get freeCount(): number {
    return this.free.length;
  }
}
