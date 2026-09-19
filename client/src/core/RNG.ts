/**
 * シード固定の疑似乱数（xorshift32）。`Math.random` の直接呼び出しを全面的に置き換え、
 * 同じシードなら同じ結果列を再現できる状態を保つための唯一の乱数源。
 */
export class RNG {
  private state: number;

  constructor(seed: number) {
    this.state = RNG.normalizeSeed(seed);
  }

  /** xorshift32 は内部状態 0 が不動点（以後ずっと 0 を返し続ける）になるため、0 は別の値に丸める。 */
  private static normalizeSeed(seed: number): number {
    const normalized = seed >>> 0;
    return normalized === 0 ? 0x9e3779b9 : normalized;
  }

  /** 内部状態を1ステップ進め、符号なし32bit整数を返す。 */
  private nextUint32(): number {
    let x = this.state;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.state = x >>> 0;
    return this.state;
  }

  /** 0以上1未満の浮動小数。`Math.random()` の直接置き換え用。 */
  next(): number {
    return this.nextUint32() / 0x100000000;
  }

  /** min以上max未満の浮動小数。 */
  nextFloat(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  /** min以上max以下の整数（両端含む）。 */
  nextInt(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1));
  }

  /** 指定確率（0〜1）で true を返す。 */
  chance(probability: number): boolean {
    return this.next() < probability;
  }

  /** 配列から要素を1つ選ぶ。空配列を渡すのは呼び出し側の誤りなので例外にする。 */
  pick<T>(items: readonly T[]): T {
    if (items.length === 0) {
      throw new Error('RNG.pick: cannot pick from an empty array');
    }
    return items[this.nextInt(0, items.length - 1)];
  }

  /** シードを指定し直す。リトライ時に同じシードから同じ結果列を再現するための初期化。 */
  reseed(seed: number): void {
    this.state = RNG.normalizeSeed(seed);
  }
}
