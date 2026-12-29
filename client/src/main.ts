import { Config } from './core/Config';
import type { MapDef, WaveDef } from './core/Config';
import { EventBus } from './core/EventBus';
import { GameLoop } from './core/GameLoop';
import { Time } from './core/Time';
import { EnemyRegistry } from './entities/EnemyRegistry';
import type { EnemyEvents } from './entities/EnemyRegistry';
import { EnemySpawner } from './entities/EnemySpawner';
import { EnemyRenderer } from './render/EnemyRenderer';
import { MapRenderer } from './render/MapRenderer';
import { Renderer } from './render/Renderer';
import { MapData } from './spatial/MapData';
import { PathWaypoints } from './spatial/PathWaypoints';

// 描画順。小さいほど奥。
const ORDER_MAP = 0;
const ORDER_ENEMY = 1;

/**
 * 1つ目のウェーブを始め、以後「出し終えて敵もいなくなったら次へ進める」関数を返す。最後の次は1つ目に戻る。
 * 待ち時間や勝敗を扱う WaveManager ができるまでの仮の進行。
 */
function startWaveCycle(
  waves: readonly WaveDef[],
  spawner: EnemySpawner,
  registry: EnemyRegistry,
): () => void {
  let current = 0;

  const startCurrent = (): void => {
    const wave: WaveDef | undefined = waves[current];
    if (wave === undefined) {
      throw new Error('main: ウェーブが1つも定義されていません');
    }
    spawner.start(wave.groups);
  };

  startCurrent();

  return () => {
    // isDone は「出し終えた」だけで全滅を意味しないため、生存数も合わせて見る。
    if (!spawner.isDone || registry.count > 0) return;
    current = (current + 1) % waves.length;
    startCurrent();
  };
}

function startGame(canvas: HTMLCanvasElement, config: Config): void {
  const mapDef: MapDef | undefined = config.maps[0];
  if (mapDef === undefined) {
    throw new Error('main: マップが1つも定義されていません');
  }
  const map = new MapData(mapDef, config.cellSize);
  const paths = mapDef.paths.map((path) => new PathWaypoints(path.waypoints, map.grid));

  const eventBus = new EventBus<EnemyEvents>();
  const registry = new EnemyRegistry(eventBus);
  const spawner = new EnemySpawner(registry, config, paths);

  const renderer = new Renderer(canvas, map.grid.width, map.grid.height);
  const mapRenderer = new MapRenderer(map);
  const enemyRenderer = new EnemyRenderer(registry);
  renderer.add(ORDER_MAP, (ctx) => mapRenderer.draw(ctx));
  renderer.add(ORDER_ENEMY, (ctx) => enemyRenderer.draw(ctx));

  const advanceWave = startWaveCycle(config.waves.waves, spawner, registry);

  const loop = new GameLoop(
    new Time(),
    (dt) => {
      spawner.update(dt);
      registry.update(dt);
      advanceWave();
    },
    (alpha) => renderer.render(alpha),
  );
  loop.start();
}

function showError(errorBox: HTMLElement, error: unknown): void {
  errorBox.textContent = error instanceof Error ? error.message : String(error);
  errorBox.hidden = false;
}

async function main(): Promise<void> {
  const canvas = document.getElementById('game') as HTMLCanvasElement | null;
  const errorBox = document.getElementById('error');
  if (!canvas || !errorBox) {
    throw new Error('main: index.html に #game または #error がありません');
  }

  try {
    // 組み立ても同じ try に含める。斜めの経路など、Config の検証を通っても MapData で見つかる誤りがあるため。
    startGame(canvas, await Config.load());
  } catch (error) {
    showError(errorBox, error);
  }
}

void main();
