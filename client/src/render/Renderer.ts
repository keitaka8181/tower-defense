/**
 * Canvas コンテキストの保持、クリア、描画順の制御。
 * 何を描くかは知らず、登録された処理を奥から手前へ呼ぶことだけに責任を持つ。
 * ウィンドウサイズや高解像度画面への対応は Camera の担当なので、ここでは論理解像度だけを扱う。
 */

export type DrawFn = (ctx: CanvasRenderingContext2D, alpha: number) => void;

interface DrawEntry {
  readonly order: number;
  readonly draw: DrawFn;
}

export class Renderer {
  readonly ctx: CanvasRenderingContext2D;
  readonly width: number;
  readonly height: number;

  /**
   * 常に order の昇順。登録・解除のたびに配列ごと差し替え、中身は書き換えない。
   * 描画処理の中から登録・解除されても、走査中の配列がずれて描画が飛ぶのを防ぐため。
   */
  private entries: readonly DrawEntry[] = [];

  constructor(canvas: HTMLCanvasElement, width: number, height: number) {
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Renderer: 2D コンテキストを取得できませんでした');
    }

    this.ctx = ctx;
    this.width = width;
    this.height = height;
  }

  /**
   * 描画処理を登録する。order の小さいものほど奥に描き、同じ order なら登録順に描く。
   * 戻り値の関数を呼ぶと解除できる（2回目以降は何もしない）。
   */
  add(order: number, draw: DrawFn): () => void {
    // 関数ではなく登録単位で識別する。同じ関数を複数回登録しても、解除が他の登録を巻き込まない。
    const entry: DrawEntry = { order, draw };
    // Array.prototype.sort は安定ソートなので、末尾に足して並べれば同順位は登録順が保たれる。
    this.entries = [...this.entries, entry].sort((a, b) => a.order - b.order);

    return () => {
      this.entries = this.entries.filter((e) => e !== entry);
    };
  }

  /** 全面を消してから、登録された処理を奥から手前へ順に呼ぶ。 */
  render(alpha: number): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    for (const entry of this.entries) {
      ctx.save();
      try {
        entry.draw(ctx, alpha);
      } finally {
        // 描画処理が例外を投げても save を積み残さず、次のフレームへ設定を漏らさない。
        ctx.restore();
      }
    }
  }
}
