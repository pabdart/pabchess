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

// Place de la photo dans une fenêtre W × H. zoom 1 : elle couvre tout. x et y : de -1 à 1, 0 au centre.
export function placePhoto(iw, ih, W, H, { zoom = 1, x = 0, y = 0 } = {}) {
  const k = Math.max(W / iw, H / ih) * zoom, w = iw * k, h = ih * k;
  // Même sans marge, elle peut glisser d'un tiers de la fenêtre.
  const at = (size, full, t) => (full - size) / 2 + t * Math.max(Math.abs(full - size) / 2, full * .35);
  const left = at(w, W, x), top = at(h, H, y), gap = v => v > 1;
  return { w, h, left, top, edges: [gap(top), gap(W - left - w), gap(H - top - h), gap(left)] };
}
