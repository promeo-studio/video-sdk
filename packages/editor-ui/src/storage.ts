export async function studioStore() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open("prompthon-video-studio-v1", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("documents");
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
export async function stored<T>(key: string): Promise<T | undefined> {
  const db = await studioStore();
  return new Promise((resolve, reject) => {
    const t = db.transaction("documents", "readonly"),
      r = t.objectStore("documents").get(key);
    r.onsuccess = () => resolve(r.result as T);
    r.onerror = () => reject(r.error);
    t.oncomplete = () => db.close();
  });
}
export async function persist(key: string, value: unknown) {
  const db = await studioStore();
  return new Promise<void>((resolve, reject) => {
    const t = db.transaction("documents", "readwrite");
    t.objectStore("documents").put(value, key);
    t.oncomplete = () => {
      db.close();
      resolve();
    };
    t.onerror = () => {
      db.close();
      reject(t.error);
    };
  });
}
