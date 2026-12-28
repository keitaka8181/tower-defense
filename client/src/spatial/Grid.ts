/**
 * 盤面のセル座標とピクセル座標の相互変換、および範囲内判定。
 * ポインタ判定・設置判定・経路の座標解決から毎フレーム呼ばれるため、どのメソッドも
 * 配列やオブジェクトを生成せず、数値演算だけで完結させている。
 */
export class Grid {
  readonly cols: number;
  readonly rows: number;
  readonly cellSize: number;

  // 盤面寸法は不変なので、getter のたびに掛け算し直さず構築時に確定させる。
  private readonly pixelWidth: number;
  private readonly pixelHeight: number;

  /**
   * @param cols 列数。1 以上の整数。
   * @param rows 行数。1 以上の整数。
   * @param cellSize 1セルのピクセル寸法。0 より大きい有限値。
   */
  constructor(cols: number, rows: number, cellSize: number) {
    // 不正な寸法を受け入れると、後段で NaN や空の盤面が黙って伝播して原因を追えなくなるため、
    // 構築時点で止める。
    if (!Number.isInteger(cols) || cols < 1) {
      throw new Error(`Grid: cols must be an integer >= 1 (got ${cols})`);
    }
    if (!Number.isInteger(rows) || rows < 1) {
      throw new Error(`Grid: rows must be an integer >= 1 (got ${rows})`);
    }
    if (!Number.isFinite(cellSize) || cellSize <= 0) {
      throw new Error(`Grid: cellSize must be a finite number > 0 (got ${cellSize})`);
    }
    this.cols = cols;
    this.rows = rows;
    this.cellSize = cellSize;
    this.pixelWidth = cols * cellSize;
    this.pixelHeight = rows * cellSize;
  }

  /** 盤面の横幅（px）。 */
  get width(): number {
    return this.pixelWidth;
  }

  /** 盤面の高さ（px）。 */
  get height(): number {
    return this.pixelHeight;
  }

  /**
   * ピクセル X 座標から列番号へ。範囲外でも丸めずに返し、判定は `contains` に任せる。
   * 切り捨て（`Math.trunc` や `| 0`）だと -1px が 0 列に化けて盤面の左外が 0 列扱いになるため、
   * 切り下げを使う。
   */
  toCellX(x: number): number {
    // `+ 0` は -0 を 0 に正規化するため。-0 は比較では 0 と等しいが、Object.is や表示で差が出る。
    return Math.floor(x / this.cellSize) + 0;
  }

  /** ピクセル Y 座標から行番号へ。挙動は `toCellX` と同じ。 */
  toCellY(y: number): number {
    return Math.floor(y / this.cellSize) + 0;
  }

  /** 列 `cx` の中心のピクセル X 座標。 */
  centerX(cx: number): number {
    return (cx + 0.5) * this.cellSize;
  }

  /** 行 `cy` の中心のピクセル Y 座標。 */
  centerY(cy: number): number {
    return (cy + 0.5) * this.cellSize;
  }

  /**
   * 盤面内の整数セルなら true。
   * `Number.isInteger` は NaN・Infinity・小数をすべて false にするので、範囲比較の前に弾ける。
   */
  contains(cx: number, cy: number): boolean {
    return (
      Number.isInteger(cx) &&
      Number.isInteger(cy) &&
      cx >= 0 &&
      cx < this.cols &&
      cy >= 0 &&
      cy < this.rows
    );
  }

  /**
   * 行優先の通し番号。セル単位の配列（占有状態・セル種別など）の添字に使う。
   * 範囲外の添字は配列の別セルを黙って指してしまう（例: cx = cols は次の行の先頭）ため、例外にする。
   */
  index(cx: number, cy: number): number {
    if (!this.contains(cx, cy)) {
      throw new RangeError(`Grid: cell (${cx}, ${cy}) is out of bounds ${this.cols}x${this.rows}`);
    }
    return cy * this.cols + cx;
  }
}
