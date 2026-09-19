import { GameState, StateMachine } from './StateMachine';

/**
 * シーンが実装すべきライフサイクル。
 * `update` / `render` は `GameLoop` のコールバック型（`(dt) => void` / `(alpha) => void`）と
 * 同じ形にしてあり、そのまま `SceneManager.update` / `SceneManager.render` からフォワードできる。
 * 描画を持たない画面（純粋なロジックのみのシーン）もあり得るため両方 optional にする。
 */
export interface Scene {
  /** シーンに入る際に一度だけ呼ばれる。生成や購読の登録はここで行う。 */
  enter(): void;
  /** シーンを離れる際に一度だけ呼ばれる。`EventBus` の購読解除などの後始末はここで行う。 */
  exit(): void;
  update?(dt: number): void;
  render?(alpha: number): void;
}

export type SceneFactory = () => Scene;

/**
 * シーンの生成・破棄・切り替えを管理する。
 *
 * 遷移してよいかどうかの判断は `StateMachine` に一任する。`StateMachine` が拒否した遷移では
 * シーンの `exit` / `enter` を一切呼ばない。シーンはファクトリから遷移のたびに毎回生成し直し、
 * インスタンスを使い回さない（結果画面からのリトライなどで前回の状態を持ち越さないため）。
 */
export class SceneManager {
  private readonly stateMachine: StateMachine;
  private readonly factories = new Map<GameState, SceneFactory>();
  private currentScene: Scene | undefined;

  constructor(stateMachine: StateMachine) {
    this.stateMachine = stateMachine;
  }

  get current(): Scene | undefined {
    return this.currentScene;
  }

  /** `state` に入ったときに使うシーンの生成方法を登録する。同じ状態への再登録は上書きする。 */
  register(state: GameState, factory: SceneFactory): void {
    this.factories.set(state, factory);
  }

  /**
   * 起動直後、`StateMachine` が既に持っている初期状態（通常 `title`）のシーンへ入る。
   * `StateMachine.transition` は同じ状態への自己遷移を許可しないため、初回だけは
   * 遷移の可否を問わずここで直接シーンを生成する。
   */
  start(): void {
    this.enterScene(this.requireFactory(this.stateMachine.state));
  }

  /**
   * `state` への切り替えを試みる。`StateMachine` が遷移を拒否した場合は何もせず `false` を返す
   * （呼び出し側の誤操作は例外ではなく戻り値で伝える、`StateMachine` と同じ方針）。
   * 遷移が許可されたのにシーンが未登録の場合は、登録漏れという実装上の誤りなので例外を投げる。
   */
  goTo(state: GameState): boolean {
    if (!this.stateMachine.transition(state)) {
      return false;
    }
    this.enterScene(this.requireFactory(state));
    return true;
  }

  /** 現在のシーンの `update` を呼ぶ。シーンが無い、または `update` を持たない場合は何もしない。 */
  update(dt: number): void {
    this.currentScene?.update?.(dt);
  }

  /** 現在のシーンの `render` を呼ぶ。シーンが無い、または `render` を持たない場合は何もしない。 */
  render(alpha: number): void {
    this.currentScene?.render?.(alpha);
  }

  private enterScene(factory: SceneFactory): void {
    this.currentScene?.exit();
    const scene = factory();
    this.currentScene = scene;
    scene.enter();
  }

  private requireFactory(state: GameState): SceneFactory {
    const factory = this.factories.get(state);
    if (!factory) {
      throw new Error(`SceneManager: シーンが未登録の状態です: ${state}`);
    }
    return factory;
  }
}
