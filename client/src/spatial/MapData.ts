import type { Cell, MapDef } from '../core/Config';
import { Grid } from './Grid';

export type CellKind = 'path' | 'buildable' | 'blocked';

// セル種別は Uint8Array に数値で持つ。文字列の配列より軽く、構築後に要素が増減しないことも型で表せる。
// 値は KIND_BY_CODE の添字と一致させること。
const CODE_BUILDABLE = 0;
const CODE_PATH = 1;
const CODE_BLOCKED = 2;
const KIND_BY_CODE: readonly CellKind[] = ['buildable', 'path', 'blocked'];

/**
 * マップ定義の保持と、セル種別（道 / 設置可 / 禁止）の解決。
 *
 * kindAt / isBuildable はポインタ移動や設置プレビューから毎フレーム呼ばれるため、種別は構築時に
 * 全セル分を確定させておき、呼び出し時は表を引くだけにしている。
 */
export class MapData {
  readonly def: MapDef;
  readonly grid: Grid;

  private readonly kinds: Uint8Array;

  constructor(def: MapDef, cellSize: number) {
    this.def = def;
    this.grid = new Grid(def.cols, def.rows, cellSize);
    // Uint8Array は 0 で初期化されるので、何も書かなければ全セル「設置可」（優先順位 5）になる。
    this.kinds = new Uint8Array(def.cols * def.rows);

    // 優先順位の低いものから順に上書きし、最後に書いたものが勝つようにする。
    // 判定時に条件を順に評価する方式より、構築時の手順と仕様の優先順位が1対1で対応して読みやすい。
    def.paths.forEach((path, p) => this.markPath(path.waypoints, p));
    this.markCells(def.buildableOverride, CODE_BUILDABLE);
    this.markCells(def.blocked, CODE_BLOCKED);
  }

  /** セル種別。盤面外（小数・NaN を含む）は設置も通行もできないので 'blocked' とする。 */
  kindAt(cx: number, cy: number): CellKind {
    if (!this.grid.contains(cx, cy)) {
      return 'blocked';
    }
    // grid.index は内部で contains を再評価するため、確認済みのここでは添字を直接計算する。
    return KIND_BY_CODE[this.kinds[cy * this.grid.cols + cx] as number] as CellKind;
  }

  isBuildable(cx: number, cy: number): boolean {
    return this.kindAt(cx, cy) === 'buildable';
  }

  /**
   * 隣り合うウェイポイント間（両端を含む）のセルを道にする。
   * 斜めの区間は「どのセルを通るか」が一意に決まらず、敵の移動経路と設置禁止範囲がずれうるため受け付けない。
   */
  private markPath(waypoints: readonly Cell[], pathIndex: number): void {
    for (let i = 0; i < waypoints.length; i++) {
      const to = waypoints[i] as Cell;
      const from = i === 0 ? to : (waypoints[i - 1] as Cell);
      if (from.cx !== to.cx && from.cy !== to.cy) {
        throw new Error(
          `MapData: map "${this.def.id}" paths[${pathIndex}].waypoints[${i - 1}]→[${i}] が斜めです ` +
            `((${from.cx}, ${from.cy}) → (${to.cx}, ${to.cy}))。縦または横に揃えてください`,
        );
      }
      // 終点から逆算せず歩数で回すのは、座標が整数でない不正データでも無限ループにしないため。
      const steps = Math.abs(to.cx - from.cx) + Math.abs(to.cy - from.cy);
      const sx = Math.sign(to.cx - from.cx);
      const sy = Math.sign(to.cy - from.cy);
      for (let s = 0; s <= steps; s++) {
        this.mark(from.cx + sx * s, from.cy + sy * s, CODE_PATH);
      }
    }
  }

  private markCells(cells: readonly Cell[] | undefined, code: number): void {
    if (cells === undefined) {
      return;
    }
    for (const cell of cells) {
      this.mark(cell.cx, cell.cy, code);
    }
  }

  /**
   * 盤面外のセルは書き込まずに捨てる。盤面外の種別は kindAt が常に 'blocked' を返すので、
   * 表に持つ必要がない。範囲の検証は Config 側の責務で、ここで例外にすると二重管理になる。
   */
  private mark(cx: number, cy: number, code: number): void {
    if (this.grid.contains(cx, cy)) {
      this.kinds[cy * this.grid.cols + cx] = code;
    }
  }
}
