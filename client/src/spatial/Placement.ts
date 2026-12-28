import type { MapData } from './MapData';

/** 1つの ownerId が占有している矩形。解放時に盤面全体を走査せず、この範囲だけを空ければ済むように持つ。 */
interface Footprint {
  readonly cx: number;
  readonly cy: number;
  readonly w: number;
  readonly h: number;
}

/**
 * 設置可否の判定と、占有セルの管理（売却時の解放を含む）。
 *
 * canPlace / ownerAt は設置プレビューやポインタ判定から毎フレーム呼ばれるため、
 * セル → ownerId の表を盤面サイズで確保しておき、呼び出し時は表を引くだけにしている。
 * ownerId → 占有矩形の対応は別に Map で持ち、release と二重設置の検出を O(1) で済ませる。
 */
export class Placement {
  private readonly map: MapData;
  // 0 も有効な ownerId なので、空きを 0 や -1 のような番兵値で表さず undefined で表す。
  private readonly owners: (number | undefined)[];
  private readonly footprints = new Map<number, Footprint>();

  constructor(map: MapData) {
    this.map = map;
    this.owners = new Array<number | undefined>(map.grid.cols * map.grid.rows).fill(undefined);
  }

  /** (cx, cy) を左上とする w × h セルが、すべて設置可で空いていれば true。 */
  canPlace(cx: number, cy: number, w = 1, h = 1): boolean {
    if (!this.isValidSize(w, h)) {
      return false;
    }
    const cols = this.map.grid.cols;
    for (let y = cy; y < cy + h; y++) {
      for (let x = cx; x < cx + w; x++) {
        // isBuildable は盤面外・小数・NaN を false にするので、範囲確認はここで重ねない。
        if (!this.map.isBuildable(x, y) || this.owners[y * cols + x] !== undefined) {
          return false;
        }
      }
    }
    return true;
  }

  /**
   * 置けるなら占有して true。置けないなら何も変えずに false。
   * 同じ ownerId の二重設置は呼び出し側の不具合（id の採番ミスなど）なので、false で黙らせず例外にする。
   * 設置位置の可否より先に確認するのは、置けない場所への操作でも不具合を取りこぼさないため。
   */
  place(ownerId: number, cx: number, cy: number, w = 1, h = 1): boolean {
    if (this.footprints.has(ownerId)) {
      throw new Error(`Placement: ownerId ${ownerId} is already placed`);
    }
    if (!this.canPlace(cx, cy, w, h)) {
      return false;
    }
    this.fill(cx, cy, w, h, ownerId);
    this.footprints.set(ownerId, { cx, cy, w, h });
    return true;
  }

  /** その ownerId の占有をすべて解放して true。置かれていなければ false。 */
  release(ownerId: number): boolean {
    const fp = this.footprints.get(ownerId);
    if (fp === undefined) {
      return false;
    }
    this.fill(fp.cx, fp.cy, fp.w, fp.h, undefined);
    this.footprints.delete(ownerId);
    return true;
  }

  /** 占有している ownerId。空き・盤面外は undefined。 */
  ownerAt(cx: number, cy: number): number | undefined {
    if (!this.map.grid.contains(cx, cy)) {
      return undefined;
    }
    return this.owners[cy * this.map.grid.cols + cx];
  }

  /** すべて解放する（リトライ用）。表は作り直さず中身だけ消し、参照と確保済みの領域を使い回す。 */
  clear(): void {
    this.owners.fill(undefined);
    this.footprints.clear();
  }

  /**
   * w・h は 1 以上の整数のみ受け付ける。盤面より大きい寸法は必ず置けないので、
   * 巨大な値で二重ループが長時間回らないようここで打ち切る。
   */
  private isValidSize(w: number, h: number): boolean {
    return (
      Number.isInteger(w) &&
      Number.isInteger(h) &&
      w >= 1 &&
      h >= 1 &&
      w <= this.map.grid.cols &&
      h <= this.map.grid.rows
    );
  }

  /** canPlace で盤面内と確認済みの矩形にのみ使う。 */
  private fill(cx: number, cy: number, w: number, h: number, value: number | undefined): void {
    const cols = this.map.grid.cols;
    for (let y = cy; y < cy + h; y++) {
      for (let x = cx; x < cx + w; x++) {
        this.owners[y * cols + x] = value;
      }
    }
  }
}
