// Photo de fond choisie par le joueur : réduite, puis gardée dans ce navigateur seulement (IndexedDB).
const open = () => new Promise((resolve, reject) => {
  const r = indexedDB.open('pabchess', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('photo');
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
});
async function db(mode, run) {
  const d = await open();
  try {
    return await new Promise((resolve, reject) => {
      const t = d.transaction('photo', mode), q = run(t.objectStore('photo'));
      t.oncomplete = () => resolve(q.result);
      t.onerror = t.onabort = () => reject(t.error);
    });
  } finally { d.close(); }
}
export const loadPhoto = () => db('readonly', s => s.get('fond'));
export const savePhoto = blob => db('readwrite', s => s.put(blob, 'fond'));
export const removePhoto = () => db('readwrite', s => s.delete('fond'));

// Réduite à 1920 pixels ; redessinée, elle perd aussi le lieu et la date enregistrés par l'appareil.
export async function shrink(file, max = 1920) {
  const img = await createImageBitmap(file), k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  img.close();
  return new Promise((resolve, reject) => c.toBlob(b => b ? resolve(b) : reject(new Error('image')), 'image/jpeg', 0.85));
}
