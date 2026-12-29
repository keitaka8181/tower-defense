import type { EnemyRegistry } from '../entities/EnemyRegistry';

// 敵の定義で tint が省略されたときの色。背景の緑や道の茶に埋もれず、設定漏れにも気づける赤にする。
const DEFAULT_TINT = '#e53935';

const FULL_CIRCLE = Math.PI * 2;

/**
 * 敵の描画。スプライトが未用意のため、def.sprite の有無によらず tint の色の円で描く。
 */
export class EnemyRenderer {
  private readonly registry: EnemyRegistry;

  constructor(registry: EnemyRegistry) {
    this.registry = registry;
  }

  /** 出現した順に描くので、重なったときは後から出た敵が手前になる。 */
  draw(ctx: CanvasRenderingContext2D): void {
    for (const enemy of this.registry.enemies) {
      ctx.fillStyle = enemy.def.tint ?? DEFAULT_TINT;
      // 1体ごとにパスを区切る。区切らないと、前の敵の円まで後の敵の色で塗り直してしまう。
      ctx.beginPath();
      ctx.arc(enemy.x, enemy.y, enemy.radius, 0, FULL_CIRCLE);
      ctx.fill();
    }
  }
}
