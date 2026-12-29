import type { Cell } from '../core/Config';
import type { MapData } from '../spatial/MapData';

// マップ定義で色が省略されたときの色。
const DEFAULT_BACKGROUND_COLOR = '#2f3b33';
const DEFAULT_PATH_COLOR = '#8a7354';

// 背景色と道の色はマップごとに変わるため、どの色に重ねても馴染むよう半透明の白と黒だけで描く。
const GRID_LINE_COLOR = 'rgba(255, 255, 255, 0.1)';
const GRID_LINE_WIDTH = 1;
const BLOCKED_FILL_COLOR = 'rgba(0, 0, 0, 0.3)';
const BLOCKED_MARK_COLOR = 'rgba(255, 255, 255, 0.18)';
const BLOCKED_MARK_WIDTH = 2;
/** 禁止セルの × 印を、セルの縁からどれだけ内側に収めるか（セル寸法に対する比）。 */
const BLOCKED_MARK_INSET_RATIO = 0.3;

/**
 * 背景・グリッド・経路の描画。
 * これらはプレイ中に変化しないので、オフスクリーンの Canvas に一度だけ描き、毎フレームは転写だけを行う。
 */
export class MapRenderer {
  private readonly map: MapData;
  private readonly createCanvas: () => HTMLCanvasElement;

  /** 最初の draw まで作らない。以後は invalidate されても同じものを使い回す。 */
  private cacheCtx: CanvasRenderingContext2D | undefined;
  private dirty = true;

  constructor(
    map: MapData,
    createCanvas: () => HTMLCanvasElement = () => document.createElement('canvas'),
  ) {
    this.map = map;
    this.createCanvas = createCanvas;
  }

  draw(ctx: CanvasRenderingContext2D): void {
    const cacheCtx = (this.cacheCtx ??= this.createCacheContext());
    if (this.dirty) {
      this.paint(cacheCtx);
      // 描き終えてから下ろす。途中で例外が出たとき、描きかけの絵を完成品として使い続けないため。
      this.dirty = false;
    }
    ctx.drawImage(cacheCtx.canvas, 0, 0);
  }

  /** 次の draw でキャッシュを描き直す。 */
  invalidate(): void {
    this.dirty = true;
  }

  private createCacheContext(): CanvasRenderingContext2D {
    const canvas = this.createCanvas();
    canvas.width = this.map.grid.width;
    canvas.height = this.map.grid.height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('MapRenderer: 2D コンテキストを取得できませんでした');
    }
    return ctx;
  }

  private paint(ctx: CanvasRenderingContext2D): void {
    // 背景は不透明色で全面を覆うので、描き直しのときも事前のクリアは要らない。
    ctx.fillStyle = this.map.def.backgroundColor ?? DEFAULT_BACKGROUND_COLOR;
    ctx.fillRect(0, 0, this.map.grid.width, this.map.grid.height);

    this.paintPaths(ctx);
    this.paintGridLines(ctx);
    this.paintBlockedCells(ctx);
  }

  private paintPaths(ctx: CanvasRenderingContext2D): void {
    const { def, grid } = this.map;
    ctx.strokeStyle = def.pathColor ?? DEFAULT_PATH_COLOR;
    // ウェイポイントはセルの中心なので、端を道幅の半分だけ延ばし、角も直角に埋める。
    // 道幅1のとき、描いた道と MapData が道とみなすセルがちょうど一致する。
    ctx.lineCap = 'square';
    ctx.lineJoin = 'miter';

    for (const path of def.paths) {
      ctx.lineWidth = path.pathWidthCells * grid.cellSize;
      ctx.beginPath();
      path.waypoints.forEach((cell: Cell, i) => {
        const x = grid.centerX(cell.cx);
        const y = grid.centerY(cell.cy);
        if (i === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
      });
      ctx.stroke();
    }
  }

  /** セルの境目だけに引く。盤面の外周は Canvas の縁と重なるので引かない。 */
  private paintGridLines(ctx: CanvasRenderingContext2D): void {
    const { cols, rows, cellSize, width, height } = this.map.grid;
    ctx.strokeStyle = GRID_LINE_COLOR;
    ctx.lineWidth = GRID_LINE_WIDTH;
    ctx.lineCap = 'butt';

    // 線幅の半分ずらすのは、1px の線が2画素にまたがってぼやけるのを防ぐため。
    const offset = GRID_LINE_WIDTH / 2;
    // 1本のパスにまとめて stroke する。1本ずつだと半透明の色が交点で重なり、点が浮いて見える。
    ctx.beginPath();
    for (let cx = 1; cx < cols; cx++) {
      const x = cx * cellSize + offset;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
    }
    for (let cy = 1; cy < rows; cy++) {
      const y = cy * cellSize + offset;
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.stroke();
  }

  /**
   * 暗く塗るだけでは背景色が暗いマップで見落としやすいので、薄い × 印を重ねる。
   * def.blocked ではなく kindAt で判定し、実際の設置判定と表示が食い違わないようにする。
   */
  private paintBlockedCells(ctx: CanvasRenderingContext2D): void {
    const { cols, rows, cellSize } = this.map.grid;
    const inset = cellSize * BLOCKED_MARK_INSET_RATIO;
    ctx.fillStyle = BLOCKED_FILL_COLOR;
    ctx.strokeStyle = BLOCKED_MARK_COLOR;
    ctx.lineWidth = BLOCKED_MARK_WIDTH;
    ctx.lineCap = 'butt';

    ctx.beginPath();
    for (let cy = 0; cy < rows; cy++) {
      for (let cx = 0; cx < cols; cx++) {
        if (this.map.kindAt(cx, cy) !== 'blocked') {
          continue;
        }
        const left = cx * cellSize;
        const top = cy * cellSize;
        const right = left + cellSize;
        const bottom = top + cellSize;
        ctx.fillRect(left, top, cellSize, cellSize);
        ctx.moveTo(left + inset, top + inset);
        ctx.lineTo(right - inset, bottom - inset);
        ctx.moveTo(right - inset, top + inset);
        ctx.lineTo(left + inset, bottom - inset);
      }
    }
    ctx.stroke();
  }
}
