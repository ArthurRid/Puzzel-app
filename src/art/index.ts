// Registry of built-in pictures. Every file in ./scenes exports `meta` and `draw`.
import { W, H, type Ctx } from './kit';

export interface SceneMeta { id: string; title: string; order: number }
interface SceneModule { meta: SceneMeta; draw(ctx: Ctx): void }

const mods = import.meta.glob<SceneModule>('./scenes/*.ts', { eager: true });
export const SCENES: SceneModule[] = Object.values(mods).sort((a, b) => a.meta.order - b.meta.order);

export function renderScene(id: string): HTMLCanvasElement {
  const m = SCENES.find((s) => s.meta.id === id);
  if (!m) throw new Error('unknown scene ' + id);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  m.draw(c.getContext('2d')!);
  return c;
}
