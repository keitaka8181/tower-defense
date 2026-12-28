import type { Cell } from '../core/Config';
import { Grid } from './Grid';

/** `PathWaypoints.sampleAt` の書き込み先。呼び出し側が使い回す前提で、毎回は生成しない。 */
export interface PathSample {
  x: number;
  y: number;
  angle: number;
}

/**
 * ウェイポイント列（セルの中心を直線で結んだ折れ線）の区間長・累積距離を事前計算し、
 * 「始点からの進行距離 → 座標と向き」を O(log n) で引く。
 *
 * sampleAt は全敵について毎フレーム呼ばれるため、必要な値はすべて構築時に型付き配列へ確定させ、
 * 呼び出し時は二分探索と四則演算だけで完結させている。
 */
export class PathWaypoints {
  /** 経路の全長（px）。 */
  readonly totalLength: number;

  // 頂点ごと（長さ = 頂点数）。ピクセル座標と、始点からその頂点までの累積距離。
  private readonly xs: Float64Array;
  private readonly ys: Float64Array;
  private readonly cumulative: Float64Array;

  // 区間ごと（長さ = 頂点数 - 1）。区間 i は頂点 i → i+1。
  // 差分と長さを持っておけば、補間で sqrt や atan2 を毎回計算せずに済む。
  private readonly segDx: Float64Array;
  private readonly segDy: Float64Array;
  private readonly segLength: Float64Array;
  private readonly segAngle: Float64Array;

  private readonly lastSegment: number;

  constructor(waypoints: readonly Cell[], grid: Grid) {
    const count = waypoints.length;
    if (count < 2) {
      throw new Error(`PathWaypoints: at least 2 waypoints are required (got ${count})`);
    }

    this.xs = new Float64Array(count);
    this.ys = new Float64Array(count);
    this.cumulative = new Float64Array(count);
    this.segDx = new Float64Array(count - 1);
    this.segDy = new Float64Array(count - 1);
    this.segLength = new Float64Array(count - 1);
    this.segAngle = new Float64Array(count - 1);
    this.lastSegment = count - 2;

    for (let i = 0; i < count; i++) {
      const cell = waypoints[i];
      // NaN が混ざると長さ 0 の判定（=== 0）をすり抜け、以降の座標がすべて NaN になって原因を追えなくなるため、
      // 構築時点で止める。
      if (!Number.isFinite(cell.cx) || !Number.isFinite(cell.cy)) {
        throw new Error(`PathWaypoints: waypoint ${i} has a non-finite cell (${cell.cx}, ${cell.cy})`);
      }
      this.xs[i] = grid.centerX(cell.cx);
      this.ys[i] = grid.centerY(cell.cy);
    }

    let total = 0;
    for (let i = 0; i < count - 1; i++) {
      const dx = this.xs[i + 1] - this.xs[i];
      const dy = this.ys[i + 1] - this.ys[i];
      // Math.hypot は斜め区間でも桁あふれ・桁落ちに強い。構築時に1回だけなので速度は問題にならない。
      const length = Math.hypot(dx, dy);
      // 長さ 0 の区間は向きが定まらず、補間でも 0 除算になる。データの誤りなので黙って飛ばさず止める。
      if (length === 0) {
        throw new Error(
          `PathWaypoints: segment ${i} has zero length (waypoints ${i} and ${i + 1} are the same cell)`,
        );
      }
      this.segDx[i] = dx;
      this.segDy[i] = dy;
      this.segLength[i] = length;
      this.segAngle[i] = Math.atan2(dy, dx);
      this.cumulative[i] = total;
      total += length;
    }
    this.cumulative[count - 1] = total;
    this.totalLength = total;
  }

  /**
   * 始点からの進行距離（px）に対応する座標と進行方向（ラジアン）を `out` に書き込む。
   * 範囲外の距離は始点・終点に丸める。区間の境目ちょうどでは次の区間の向き、終点では最後の区間の向きを返す。
   */
  sampleAt(distance: number, out: PathSample): void {
    // `!(distance > 0)` は NaN も始点に寄せる。NaN を素通しすると敵の座標が NaN になり描画から消えるだけで
    // 気付きにくいため、最も無害な始点に倒す。
    if (!(distance > 0)) {
      out.x = this.xs[0];
      out.y = this.ys[0];
      out.angle = this.segAngle[0];
      return;
    }
    if (distance >= this.totalLength) {
      const last = this.lastSegment;
      // 補間せず頂点の値をそのまま返す。累積距離の丸め誤差で終点がわずかにずれるのを避けるため。
      out.x = this.xs[last + 1];
      out.y = this.ys[last + 1];
      out.angle = this.segAngle[last];
      return;
    }

    const i = this.findSegment(distance);
    const t = (distance - this.cumulative[i]) / this.segLength[i];
    out.x = this.xs[i] + this.segDx[i] * t;
    out.y = this.ys[i] + this.segDy[i] * t;
    out.angle = this.segAngle[i];
  }

  /**
   * `cumulative[i] <= distance` を満たす最大の区間番号 i（0 〜 lastSegment）。
   * 境目ちょうど（cumulative[i] === distance）では i 自身が選ばれるので、自然に「次の区間」の向きになる。
   * 前提: 0 < distance < totalLength。
   */
  private findSegment(distance: number): number {
    let lo = 0;
    let hi = this.lastSegment;
    while (lo < hi) {
      // 上側に寄せた中点にしないと、lo = mid の更新で lo と hi が隣り合ったまま無限ループする。
      const mid = (lo + hi + 1) >>> 1;
      if (this.cumulative[mid] <= distance) {
        lo = mid;
      } else {
        hi = mid - 1;
      }
    }
    return lo;
  }
}
