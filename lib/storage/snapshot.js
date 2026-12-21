import { AsyncLocalStorage } from 'node:async_hooks';
import { sharedMongoStorage } from './index.js';

const context = new AsyncLocalStorage();
const conflict = Symbol('snapshot conflict');
export async function readSnapshot(collection, id, fallback) {
  const state = context.getStore();
  if (state?.collection === collection && state.id === id) return state.value;
  return (await (await sharedMongoStorage()).get(collection, id)) ?? structuredClone(fallback);
}
export function writeSnapshot(collection, id, value) {
  const state = context.getStore();
  if (!state || state.collection !== collection || state.id !== id) throw new Error('Penulisan snapshot di luar transaksi');
  state.value = value;
  state.dirty = true;
}
export async function transactSnapshot(collection, id, fallback, fn) {
  const storage = await sharedMongoStorage();
  for (let attempt = 0; attempt < 50; attempt++) {
    const initial = (await storage.get(collection, id)) ?? structuredClone(fallback);
    const expected = JSON.stringify(initial);
    const state = {collection, id, value: structuredClone(initial), dirty:false};
    const result = await context.run(state, fn);
    if (!state.dirty) return result;
    try {
      await storage.update(collection, id, current => {
        if (JSON.stringify(current ?? fallback) !== expected) throw conflict;
        return state.value;
      });
      return result;
    } catch (error) { if (error !== conflict) throw error; }
  }
  throw new Error('Arsip terlalu sering berubah; coba lagi');
}
