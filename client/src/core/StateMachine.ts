import { EventBus } from './EventBus';

/** タイトル / 準備 / 戦闘 / ポーズ / 結果 の5状態。 */
export type GameState = 'title' | 'preparing' | 'combat' | 'paused' | 'result';

export interface StateChangePayload {
  from: GameState;
  to: GameState;
}

export type StateMachineEvents = {
  stateChange: StateChangePayload;
};

/**
 * 許可された遷移のみを列挙したグラフ。ここに無い辺は不正遷移として拒否する。
 * `paused` は `pause()` / `resume()` 経由でのみ出入りするため、ここには含めない。
 */
const ALLOWED_TRANSITIONS: Readonly<Record<GameState, ReadonlySet<GameState>>> = {
  title: new Set<GameState>(['preparing']),
  preparing: new Set<GameState>(['combat']),
  combat: new Set<GameState>(['preparing', 'result']),
  paused: new Set<GameState>([]),
  result: new Set<GameState>(['title', 'preparing']),
};

/** ポーズ可能な状態。ポーズはこのいずれかからのみ入り、同じ状態へ戻る。 */
const PAUSABLE_STATES: ReadonlySet<GameState> = new Set<GameState>(['preparing', 'combat']);

/**
 * タイトル / 準備 / 戦闘 / ポーズ / 結果 の遷移を管理する。
 * 許可されていない遷移は状態を変えずに `false` を返す（呼び出し側の誤操作や
 * 二重クリックなどは日常的に起こり得るため、例外ではなく戻り値で拒否を伝える）。
 */
export class StateMachine {
  private readonly eventBus: EventBus<StateMachineEvents>;
  private currentState: GameState = 'title';
  /** `pause()` で退避した、ポーズ解除後に戻るべき状態。 */
  private stateBeforePause: GameState | undefined;

  constructor(eventBus: EventBus<StateMachineEvents>) {
    this.eventBus = eventBus;
  }

  get state(): GameState {
    return this.currentState;
  }

  is(state: GameState): boolean {
    return this.currentState === state;
  }

  /** `to` への遷移が許可されているかを、実際に遷移せず確認する。UI のボタン活性判定などに使う。 */
  canTransition(to: GameState): boolean {
    return ALLOWED_TRANSITIONS[this.currentState].has(to);
  }

  /**
   * 状態を遷移させる。許可されていない遷移（例: title から combat への直接遷移）は
   * 無視して `false` を返す。成功時は `stateChange` を発行する。
   */
  transition(to: GameState): boolean {
    if (!this.canTransition(to)) {
      return false;
    }
    this.applyTransition(to);
    return true;
  }

  /** 準備中または戦闘中のみポーズできる。ポーズ中に戻り先の状態を覚えておく。 */
  pause(): boolean {
    if (!PAUSABLE_STATES.has(this.currentState)) {
      return false;
    }
    this.stateBeforePause = this.currentState;
    this.applyTransition('paused');
    return true;
  }

  /** ポーズ直前の状態へ戻す。ポーズ中でなければ拒否する。 */
  resume(): boolean {
    if (this.currentState !== 'paused' || this.stateBeforePause === undefined) {
      return false;
    }
    const target = this.stateBeforePause;
    this.stateBeforePause = undefined;
    this.applyTransition(target);
    return true;
  }

  private applyTransition(to: GameState): void {
    const from = this.currentState;
    this.currentState = to;
    this.eventBus.emit('stateChange', { from, to });
  }
}
