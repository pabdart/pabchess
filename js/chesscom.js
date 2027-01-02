// API publique de chess.com (lecture seule, sans clé).
const API = 'https://api.chess.com/pub/player/';

async function get(url) {
  const res = await fetch(url);
  if (res.status === 404) throw new Error('Ce pseudo n’existe pas sur chess.com.');
  if (res.status === 429) throw new Error('chess.com reçoit trop de requêtes. Réessayez dans une minute.');
  if (!res.ok) throw new Error(`chess.com a répondu par une erreur ${res.status}.`);
  return res.json();
}

// Profil et classements. Sert aussi à vérifier que le pseudo existe.
export async function profile(user) {
  const url = API + encodeURIComponent(user.trim().toLowerCase());
  const [p, stats] = await Promise.all([get(url), get(url + '/stats').catch(() => ({}))]);
  const ratings = ['bullet', 'blitz', 'rapid', 'daily']
    .map(k => [k, stats['chess_' + k]?.last?.rating]).filter(([, r]) => r);
  // p.username est en minuscules ; l'adresse du profil garde la casse choisie par le joueur.
  return { name: p.url?.split('/').pop() || p.username, avatar: p.avatar || '', country: p.country?.split('/').pop() ?? '', ratings };
}

// Dernières parties, les plus récentes d'abord. `older` : archives restantes à charger.
export async function recentGames(user, older = null, want = 20) {
  const name = encodeURIComponent(user.trim().toLowerCase());
  const archives = older ?? (await get(`${API}${name}/games/archives`)).archives;
  const rest = [...archives], games = [];
  while (rest.length && games.length < want) {
    const { games: month } = await get(rest.pop());
    games.push(...month.filter(g => g.rules === 'chess' && g.pgn).reverse());
  }
  return { games: games.map(g => summary(g, user)), older: rest };
}

// Cherche une partie (« live/123 ») dans les archives récentes du joueur. null si absente.
export async function findGame(user, id, months = 3) {
  const name = encodeURIComponent(user.trim().toLowerCase());
  const { archives } = await get(`${API}${name}/games/archives`);
  for (const url of archives.slice(-months).reverse()) {
    const hit = (await get(url)).games.find(g => g.url?.endsWith('/' + id));
    if (hit) return hit;
  }
  return null;
}

function summary(g, user) {
  const white = g.white.username.toLowerCase() === user.trim().toLowerCase();
  const me = white ? g.white : g.black, other = white ? g.black : g.white;
  const outcome = me.result === 'win' ? 'win' : other.result === 'win' ? 'loss' : 'draw';
  return {
    pgn: g.pgn, url: g.url, white, outcome, timeClass: g.time_class,
    opponent: other.username, opponentRating: other.rating, date: new Date(g.end_time * 1000),
  };
}
