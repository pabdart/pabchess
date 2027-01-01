// Stockfish (WebAssembly) dans des Web Workers, piloté par le protocole UCI.
const SRC = new URL('../vendor/stockfish-19-lite-single.js', import.meta.url);

export function parseInfo(line) {
  const m = /\bdepth (\d+).*?\bmultipv (\d+).*?\bscore (cp|mate) (-?\d+)( lowerbound| upperbound)?.*? pv (.+)$/.exec(line);
  if (!m || m[5]) return null;
  return { depth: +m[1], n: +m[2], score: { [m[3]]: +m[4] }, pv: m[6].trim().split(' ').slice(0, 10) };
}

class Engine {
  constructor() {
    this.worker = new Worker(SRC);
    this.listener = null;
    this.ready = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Le moteur ne répond pas.')), 60000);
      this.worker.onerror = e => {
        clearTimeout(timer);
        const err = new Error('Le moteur s’est arrêté : ' + (e.message || 'erreur inconnue'));
        reject(err);
        this.fail?.(err);
      };
      this.worker.onmessage = e => {
        const line = String(e.data);
        if (line === 'uciok') {
          this.send('setoption name Hash value 32');
          this.send('setoption name MultiPV value 3');
          this.send('isready');
        } else if (line === 'readyok') { clearTimeout(timer); resolve(); }
        else this.listener?.(line);
      };
    });
    this.ready.catch(() => {});
    this.send('uci');
  }
  send(cmd) { this.worker.postMessage(cmd); }
  async analyse(fen, { depth, ms }) {
    await this.ready;
    return new Promise((resolve, reject) => {
      const lines = [];
      let reached = 0;
      this.fail = reject;
      this.listener = line => {
        if (line.startsWith('info')) {
          const i = parseInfo(line);
          if (i) { lines[i.n - 1] = { score: i.score, pv: i.pv }; reached = i.depth; }
        } else if (line.startsWith('bestmove')) {
          this.listener = this.fail = null;
          if (lines[0]) resolve({ depth: reached, lines: lines.filter(Boolean) });
          else reject(new Error('Le moteur n’a pas évalué la position.'));
        }
      };
      this.send('position fen ' + fen);
      this.send(`go depth ${depth} movetime ${ms}`);
    });
  }
  stop() { this.worker.terminate(); this.fail?.(new DOMException('Arrêté', 'AbortError')); }
}

let pool = [];
const wanted = Math.min(4, Math.max(1, Math.floor((navigator.hardwareConcurrency || 2) / 2)));

export function stopAll() { pool.forEach(e => e.stop()); pool = []; }

// Évalue une liste de positions en parallèle. onResult(index, évaluation) à chaque résultat.
export async function analyseAll(fens, opts, onResult) {
  while (pool.length < Math.min(wanted, fens.length)) pool.push(new Engine());
  const mine = pool;
  let next = 0;
  try {
    await Promise.all(mine.map(async engine => {
      while (next < fens.length) {
        const i = next++;
        onResult(i, await engine.analyse(fens[i], opts));
      }
    }));
  } catch (err) {
    if (pool === mine) stopAll();
    throw err;
  }
}

/* Adversaire : du plus faible au plus fort. slip : part de coups joués au hasard. */
export const BOTS = [
  { name: 'Débutant', slip: 0.35, skill: 0, go: 'depth 1' },
  { name: 'Facile', slip: 0.1, skill: 2, go: 'depth 3' },
  { name: 'Moyen', elo: 1500, go: 'movetime 400' },
  { name: 'Fort', elo: 2100, go: 'movetime 600' },
  { name: 'Maximum', skill: 20, go: 'movetime 1200' },
];
let bot = null;
export function stopBot() { bot?.stop(); bot = null; }
export async function botMove(fen, level, moves) {
  const b = BOTS[level];
  if (Math.random() < (b.slip || 0)) return moves[Math.floor(Math.random() * moves.length)];
  const e = bot ??= new Engine();
  await e.ready;
  return new Promise((resolve, reject) => {
    e.fail = reject;
    e.listener = line => {
      if (!line.startsWith('bestmove')) return;
      e.listener = e.fail = null;
      resolve(line.split(' ')[1]);
    };
    e.send('setoption name MultiPV value 1');
    e.send(`setoption name UCI_LimitStrength value ${Boolean(b.elo)}`);
    if (b.elo) e.send(`setoption name UCI_Elo value ${b.elo}`);
    e.send(`setoption name Skill Level value ${b.skill ?? 20}`);
    e.send('position fen ' + fen);
    e.send('go ' + b.go);
  });
}
