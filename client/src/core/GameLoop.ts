import { Time } from './Time';

export type GameLoopUpdate = (dt: number) => void;
export type GameLoopRender = (alpha: number) => void;

/**
 * requestAnimationFrame 駆動のゲームループ。
 * ロジック更新（固定 60Hz）と描画（フレーム毎・可変）を分離する。
 * 倍速は 1 回の rAF で update を複数回呼び出すことで実現し、Time.FIXED_DT 自体は変えない。
 */
export class GameLoop {
  /** タブのバックグラウンド復帰などで経過時間が跳んだ場合に、update の連続呼び出しが張り付かないようにする上限。 */
  private static readonly MAX_UPDATES_PER_FRAME = 10;

  private readonly time: Time;
  private readonly update: GameLoopUpdate;
  private readonly render: GameLoopRender;

  private speedMultiplier = 1;
  private running = false;
  private rafHandle = 0;
  private lastTimestampMs: number | undefined;
  private accumulatorSeconds = 0;

  constructor(time: Time, update: GameLoopUpdate, render: GameLoopRender) {
    this.time = time;
    this.update = update;
    this.render = render;
  }

  get isRunning(): boolean {
    return this.running;
  }

  /** ×1 / ×2 などの倍速係数。次フレーム以降の accumulator への加算量に反映される。 */
  setSpeedMultiplier(multiplier: number): void {
    this.speedMultiplier = multiplier;
  }

  start(): void {
    if (this.running) {
      return;
    }
    this.running = true;
    this.lastTimestampMs = undefined;
    this.accumulatorSeconds = 0;
    this.rafHandle = requestAnimationFrame(this.frame);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.rafHandle);
  }

  private readonly frame = (timestampMs: number): void => {
    if (!this.running) {
      return;
    }

    if (this.lastTimestampMs === undefined) {
      this.lastTimestampMs = timestampMs;
    }
    const rawDeltaSeconds = (timestampMs - this.lastTimestampMs) / 1000;
    this.lastTimestampMs = timestampMs;

    if (!this.time.isPaused) {
      this.accumulatorSeconds += rawDeltaSeconds * this.speedMultiplier;

      let updateCount = 0;
      while (
        this.accumulatorSeconds >= Time.FIXED_DT &&
        updateCount < GameLoop.MAX_UPDATES_PER_FRAME
      ) {
        this.time.tick();
        this.update(Time.FIXED_DT);
        this.accumulatorSeconds -= Time.FIXED_DT;
        updateCount += 1;
      }

      // 上限に達した場合、遅れを引きずらないよう溜め込んだ分を切り捨てる。
      if (updateCount === GameLoop.MAX_UPDATES_PER_FRAME) {
        this.accumulatorSeconds = 0;
      }
    }

    const alpha = this.accumulatorSeconds / Time.FIXED_DT;
    this.render(alpha);

    this.rafHandle = requestAnimationFrame(this.frame);
  };
}
