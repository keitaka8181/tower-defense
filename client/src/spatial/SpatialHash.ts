import type { Grid } from './Grid';

/**
 * 盤面のセルをバケットにして対象を分割し、円形範囲の検索候補を絞る。
 *
 * 毎フレーム clear → insert で作り直す前提なので、バケットはセルごとの配列ではなく
 * 「全エントリの平坦な配列 + セルごとの連結リスト（先頭添字と次添字）」で持つ。
 * セルごとに配列を持つと、clear のたびに length = 0 で中身を捨てた時に V8 が
 * 領域を解放し、次の push で再確保が走りうる。平坦な配列なら添字の上書きだけで済む。
 *
 * 盤面外の座標は最寄りの端のセルに入れる。検索側もセル範囲を同じく盤面内へ丸めるので、
 * 「対象のセル ∈ 円のセル範囲」なら「丸めた対象のセル ∈ 丸めた範囲」が成り立ち（丸めは単調）、
 * 盤面外の対象も取りこぼさない。最終判定は保存した実座標との距離で行う。
 */
export class SpatialHash<T> {
  private readonly grid: Grid;
  private readonly cols: number;
  private readonly rows: number;

  /** セルごとの連結リストの先頭エントリ添字。-1 は空。 */
  private readonly heads: Int32Array;

  // エントリの平坦な配列。容量は使い回し、count までが有効。
  private readonly items: (T | undefined)[] = [];
  private readonly xs: number[] = [];
  private readonly ys: number[] = [];
  /** 同じセル内の次のエントリ添字。-1 で終端。 */
  private readonly next: number[] = [];
  private count = 0;

  constructor(grid: Grid) {
    this.grid = grid;
    this.cols = grid.cols;
    this.rows = grid.rows;
    this.heads = new Int32Array(grid.cols * grid.rows).fill(-1);
  }

  /** 登録数。 */
  get size(): number {
    return this.count;
  }

  /** 全エントリを捨てる。配列の容量は残し、次フレームの insert で再利用する。 */
  clear(): void {
    this.heads.fill(-1);
    // 参照を残すと、プール外の対象が次の insert まで GC されずに残るため undefined で消す。
    const items = this.items;
    for (let i = 0; i < this.count; i++) {
      items[i] = undefined;
    }
    this.count = 0;
  }

  /** ピクセル座標 (x, y) に対象を登録する。盤面外の座標も受け付ける。 */
  insert(item: T, x: number, y: number): void {
    const cell =
      this.clampRow(this.grid.toCellY(y)) * this.cols + this.clampCol(this.grid.toCellX(x));
    const i = this.count;
    this.items[i] = item;
    this.xs[i] = x;
    this.ys[i] = y;
    this.next[i] = this.heads[cell];
    this.heads[cell] = i;
    this.count = i + 1;
  }

  /**
   * 中心 (x, y) から距離 radius 以下（境界を含む）の対象を out に入れ、件数を返す。
   * out は最初に空にする。円に重なるセルのバケットだけを調べる。
   */
  query(x: number, y: number, radius: number, out: T[]): number {
    out.length = 0;
    // `!(radius >= 0)` で負値と NaN を同時に弾く。中心が NaN だと距離が常に NaN になり
    // 何も該当しないので、セル範囲の計算前に打ち切る。
    if (!(radius >= 0) || Number.isNaN(x) || Number.isNaN(y) || this.count === 0) {
      return 0;
    }

    const grid = this.grid;
    const minCx = this.clampCol(grid.toCellX(x - radius));
    const maxCx = this.clampCol(grid.toCellX(x + radius));
    const minCy = this.clampRow(grid.toCellY(y - radius));
    const maxCy = this.clampRow(grid.toCellY(y + radius));
    const r2 = radius * radius;

    const heads = this.heads;
    const items = this.items;
    const xs = this.xs;
    const ys = this.ys;
    const next = this.next;
    let n = 0;

    for (let cy = minCy; cy <= maxCy; cy++) {
      const rowBase = cy * this.cols;
      for (let cx = minCx; cx <= maxCx; cx++) {
        for (let i = heads[rowBase + cx]; i !== -1; i = next[i]) {
          const dx = xs[i] - x;
          const dy = ys[i] - y;
          if (dx * dx + dy * dy > r2) continue;
          const item = items[i] as T;
          // 同じ対象が複数回 insert された場合に備えて重複を除く。
          // 結果件数は射程内の数体〜数十体なので線形探索で十分。
          let dup = false;
          for (let k = 0; k < n; k++) {
            if (out[k] === item) {
              dup = true;
              break;
            }
          }
          if (dup) continue;
          out[n++] = item;
        }
      }
    }
    return n;
  }

  /** 列番号を盤面内に丸める。NaN は 0 列へ（`!(cx > 0)` が NaN でも true になるため）。 */
  private clampCol(cx: number): number {
    if (!(cx > 0)) return 0;
    return cx >= this.cols ? this.cols - 1 : cx;
  }

  /** 行番号を盤面内に丸める。挙動は clampCol と同じ。 */
  private clampRow(cy: number): number {
    if (!(cy > 0)) return 0;
    return cy >= this.rows ? this.rows - 1 : cy;
  }
}
