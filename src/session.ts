import { putSave, type Save } from './storage';
import type { BoardState, PuzzleImage } from './game';

export function duration(ms: number) {
  const s = Math.floor(ms / 1000);
  const two = (n: number) => String(n).padStart(2, '0');
  return [Math.floor(s/3600), Math.floor(s/60)%60, s%60].map(two).join(':');
}

function encode(image: PuzzleImage, thumbnail: boolean): Promise<Blob> {
  const scale = thumbnail ? Math.min(1, 480 / Math.max(image.width, image.height)) : 1;
  const canvas = !thumbnail && image instanceof HTMLCanvasElement ? image : document.createElement('canvas');
  if (canvas !== image) {
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  }
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (canvas !== image) canvas.width = canvas.height = 0;
      if (blob) resolve(blob);
      else reject(new Error('Afbeelding opslaan mislukt'));
    }, 'image/png');
  });
}

// Keep one pending snapshot while a write is in flight. A late write must
// never replace a newer move or resurrect a finished puzzle.
export class Session {
  private elapsed: number;
  private since: number | null = null;
  private pending?: BoardState;
  private running?: Promise<boolean>;
  private thumb?: Blob;
  private original?: Blob;
  private created: boolean;
  private stopped = false;
  private final = false;
  private id: string;
  private last: BoardState;
  constructor(private image: PuzzleImage, private info: Pick<Save,'title'|'cols'|'rows'|'seed'|'cuteId'>,
              initial: BoardState, saved: Save | undefined, private status: (failed:boolean)=>void) {
    this.id = saved?.id ?? Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
    this.elapsed = saved?.elapsed ?? 0;
    this.created = !!saved;
    this.thumb = saved?.thumb;
    this.last = initial;
    this.resume();
    document.addEventListener('visibilitychange', this.visibility);
    window.addEventListener('pagehide', this.pause);
    window.addEventListener('pageshow', this.resume);
    this.save(initial);
  }
  private resume = () => {
    if (!this.final && !document.hidden && this.since === null) this.since = performance.now();
  };
  private pause = () => {
    if (this.since === null) return;
    this.elapsed = this.time();
    this.since = null;
    void this.save(this.last);
  };
  private visibility = () => document.hidden ? this.pause() : this.resume();
  time() {
    return this.elapsed + (this.since === null ? 0 : performance.now() - this.since);
  }
  save(board = this.last): Promise<boolean> {
    if (this.stopped) return Promise.resolve(false);
    this.last = board;
    if (board.locked.length === this.info.cols * this.info.rows + 1) {
      this.elapsed = this.time();
      this.since = null;
      this.final = true;
    }
    this.pending = board;
    return this.running ??= this.drain();
  }
  private async drain() {
    // Defer until the promise has been assigned even on synchronous failure.
    await Promise.resolve();
    try {
      while (this.pending) {
        this.thumb ??= await encode(this.image, true);
        if (!this.created) this.original ??= await encode(this.image, false);
        const board = this.pending;
        this.pending = undefined;
        await putSave({...this.info, id:this.id, board, thumb:this.thumb,
          updated:Date.now(), elapsed:this.time(), done:this.final}, this.original);
        this.created = true;
        this.original = undefined;
      }
      if (!this.stopped) this.status(false);
      return true;
    } catch (error) {
      console.warn('Opslaan mislukt',error);
      if (!this.stopped) this.status(true);
      return false;
    } finally {
      this.running = undefined;
    }
  }
  close() {
    this.stopped = true;
    document.removeEventListener('visibilitychange', this.visibility);
    window.removeEventListener('pagehide', this.pause);
    window.removeEventListener('pageshow', this.resume);
  }
}
