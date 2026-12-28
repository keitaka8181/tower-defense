import type { PathSample, PathWaypoints } from './PathWaypoints';

/**
 * 1体の敵が経路上をどこまで進んだかを持ち、進行距離から座標と向きを引く。
 *
 * 状態の正は「始点からの進行距離」だけで、座標と向きはそこから導出したキャッシュ。
 * 座標を積分せず距離で持つのは、曲がり角での行き過ぎや誤差の蓄積を構造的に起こさないため。
 * Targeting の first / last も距離をそのまま比較に使える。
 */
export class PathFollower {
  private path: PathWaypoints;
  private traveled = 0;
  private arrived = false;
  // sampleAt の書き込み先。毎フレーム生成しないよう、インスタンスごとに1つだけ持って使い回す。
  private readonly sample: PathSample = { x: 0, y: 0, angle: 0 };

  constructor(path: PathWaypoints) {
    this.path = path;
    this.place();
  }

  /** 別の経路の始点からやり直す。プールから再利用されるため、進行状態はすべてここで初期化する。 */
  reset(path: PathWaypoints): void {
    this.path = path;
    this.place();
  }

  /**
   * 進行距離を `speed * slowFactor * dt` だけ進める。
   * 進む量が 0 以下・NaN の場合は何もしない。後退や NaN の混入で敵が経路を逆走したり座標が消えたりするより、
   * その場に留まる方が無害で、原因（効果の重複解決やデータの誤り）も追いやすいため。
   */
  update(dt: number, speed: number, slowFactor = 1): void {
    if (this.arrived) return;
    const step = speed * slowFactor * dt;
    if (!(step > 0)) return;

    const total = this.path.totalLength;
    const next = this.traveled + step;
    if (next >= total) {
      this.traveled = total;
      this.arrived = true;
    } else {
      this.traveled = next;
    }
    this.path.sampleAt(this.traveled, this.sample);
  }

  /** 始点からの進行距離（px）。全長を超えない。 */
  get distance(): number {
    return this.traveled;
  }

  /** 終点までの残り距離（px）。0 未満にならない。 */
  get remaining(): number {
    const rest = this.path.totalLength - this.traveled;
    return rest > 0 ? rest : 0;
  }

  get x(): number {
    return this.sample.x;
  }

  get y(): number {
    return this.sample.y;
  }

  get angle(): number {
    return this.sample.angle;
  }

  get reachedEnd(): boolean {
    return this.arrived;
  }

  private place(): void {
    this.traveled = 0;
    this.arrived = false;
    this.path.sampleAt(0, this.sample);
  }
}
