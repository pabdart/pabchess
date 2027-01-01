// Clic sur l'icône : ouvre PabChess, sur la partie affichée si l'onglet est une partie chess.com.
function pageFor(url = '') {
  const m = /^https:\/\/(?:www\.)?chess\.com\/(?:[a-z-]+\/)*(live|daily)(?:\/[a-z]+)*\/(\d+)/.exec(url);
  return 'index.html' + (m ? `?game=${m[1]}/${m[2]}` : '');
}
chrome.action.onClicked.addListener(tab => chrome.tabs.create({ url: pageFor(tab.url), index: tab.index + 1 }));
