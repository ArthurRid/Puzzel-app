import type { BoardState } from './game';

export interface Save {
  id: string;
  title: string;
  cols: number;
  rows: number;
  seed: number;
  cuteId: string;
  updated: number;
  elapsed: number;
  board: BoardState;
  thumb: Blob;
  done: boolean;
}

// The database version covers both the schema and the board format. Migrate
// existing records in onupgradeneeded before changing either format.
const VERSION = 1;
let connection: Promise<IDBDatabase> | undefined;

function open(): Promise<IDBDatabase> {
  if (connection) return connection;
  const pending = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('puzzeltijd', VERSION);
    request.onupgradeneeded = (event) => {
      if (event.oldVersion === 0) {
        request.result.createObjectStore('saves', { keyPath: 'id' });
        request.result.createObjectStore('images');
      }
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Sluit Puzzeltijd op andere tabbladen.'));
    request.onsuccess = () => {
      const db = request.result;
      if (connection !== pending) return db.close(); // an earlier blocked request
      db.onversionchange = db.onclose = () => {
        if (connection === pending) connection = undefined;
        db.close();
      };
      resolve(db);
    };
  });
  connection = pending;
  pending.catch(() => { if (connection === pending) connection = undefined; });
  return pending;
}

// Queue work synchronously inside IDB callbacks for Safari. A successful
// request can still be rolled back, so only resolve after the entire commit.
async function transact<T>(
  stores: string[],
  mode: IDBTransactionMode,
  work: (tx: IDBTransaction) => () => T,
): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    tx.onabort = () => reject(tx.error ?? new Error('Opslaan afgebroken.'));
    try {
      const result = work(tx);
      tx.oncomplete = () => {
        try { resolve(result()); } catch (error) { reject(error); }
      };
    } catch (error) {
      tx.abort();
      reject(error);
    }
  });
}

function validImage(image: unknown): image is Blob {
  return image instanceof Blob && image.size > 0;
}

// Keep broken records out of the gallery without deleting them. Detailed
// geometry and grouping checks belong to Game when restoring the puzzle.
function valid(save: Save): boolean {
  const side = (n: number) => Number.isInteger(n) && n >= 4 && n <= 60;
  if (!save || typeof save.id !== 'string' || !save.id || typeof save.title !== 'string' ||
      !side(save.cols) || !side(save.rows) || !Number.isInteger(save.seed) ||
      typeof save.cuteId !== 'string' || !Number.isFinite(save.updated) ||
      !Number.isFinite(save.elapsed) || save.elapsed < 0 || !validImage(save.thumb)) return false;
  const board = save.board;
  if (!Array.isArray(board?.locked) || !Array.isArray(board.tray) || !Array.isArray(board.loose)) return false;
  const total = save.cols * save.rows + 1;
  if (board.locked.length + board.tray.length + board.loose.length !== total ||
      save.done !== (board.locked.length === total)) return false;
  const ids = [...board.locked, ...board.tray, ...board.loose.map(p => p?.id)];
  return new Set(ids).size === total && ids.every(id => Number.isInteger(id) && id >= 0 && id < total);
}

let requestedPersistence = false;
export async function putSave(save: Save, image?: Blob): Promise<void> {
  if (!valid(save)) throw new Error('Ongeldige puzzel.');
  await transact(['saves', 'images'], 'readwrite', tx => {
    const saves = tx.objectStore('saves');
    const read = saves.get(save.id);
    read.onsuccess = () => {
      const old: Save | undefined = read.result;
      if (!old) {
        if (!validImage(image)) return tx.abort();
        tx.objectStore('images').add(image, save.id);
      } else {
        // Never allow an older tab to unlock pieces, even when the totals match.
        const locked = new Set(save.board.locked);
        if ((old.done && !save.done) || old.board.locked.some(id => !locked.has(id)) ||
            old.cols !== save.cols || old.rows !== save.rows ||
            old.seed !== save.seed || old.cuteId !== save.cuteId) return tx.abort();
      }
      saves.put(save);
    };
    return () => undefined;
  });
  if (image && !requestedPersistence) {
    requestedPersistence = true;
    try { void navigator.storage?.persist?.().catch(() => {}); } catch { /* optional */ }
  }
}

export function listSaves(): Promise<Save[]> {
  return transact(['saves'], 'readonly', tx => {
    const all = tx.objectStore('saves').getAll();
    return () => all.result.filter(valid).sort((a, b) => b.updated - a.updated);
  });
}

export function getImage(id: string): Promise<Blob> {
  return transact(['images'], 'readonly', tx => {
    const read = tx.objectStore('images').get(id);
    return () => {
      if (!validImage(read.result)) throw new Error('Deze foto is niet meer beschikbaar.');
      return read.result;
    };
  });
}

export function removeSave(id: string): Promise<void> {
  return transact(['saves', 'images'], 'readwrite', tx => {
    tx.objectStore('saves').delete(id);
    tx.objectStore('images').delete(id);
    return () => undefined;
  });
}
