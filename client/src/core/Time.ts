/**
 * 経過時間・デルタ・ポーズ状態を保持する、時間に関する唯一の情報源。
 * 他のコンポーネントには依存しない。
 */
export class Time {
  /** ロジック更新の固定デルタ秒（60Hz）。倍速は呼び出し回数で表現し、この値自体は変えない。 */
  static readonly FIXED_DT = 1 / 60;

  private elapsedSeconds = 0;
  private paused = false;

  /** 直近の update 1回分のデルタ秒。固定タイムステップのため常に FIXED_DT。 */
  get delta(): number {
    return Time.FIXED_DT;
  }

  /** 累計経過秒数（固定ステップの積算値）。 */
  get elapsed(): number {
    return this.elapsedSeconds;
  }

  get isPaused(): boolean {
    return this.paused;
  }

  pause(): void {
    this.paused = true;
  }

  resume(): void {
    this.paused = false;
  }

  togglePause(): void {
    this.paused = !this.paused;
  }

  /** 固定ステップを1つ進める。ポーズ中に呼ばないかどうかは呼び出し側（GameLoop）の責務。 */
  tick(): void {
    this.elapsedSeconds += Time.FIXED_DT;
  }

  /** リトライ時に同じインスタンスを次のプレイへ再利用するための初期化。 */
  reset(): void {
    this.elapsedSeconds = 0;
    this.paused = false;
  }
}
