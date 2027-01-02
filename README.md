# PabChess

Bilan de partie dans le navigateur : Stockfish évalue chaque coup, l'application calcule la précision, classe les coups (brillant, erreur, gaffe…) et permet de rejouer ses fautes.

## Lancer

Il faut Node 18 ou plus récent. Aucune dépendance à installer.

    npm start        # http://localhost:5173
    npm test         # tests du calcul
    npm run openings # reconstruit data/openings.json

L'application est un site statique : elle fonctionne aussi sur GitHub Pages ou tout autre hébergeur.

## Organisation

| Fichier | Rôle |
| --- | --- |
| `js/analysis.js` | Calcul : points attendus, classement, précision, commentaires |
| `js/engine.js` | Stockfish dans des Web Workers |
| `js/chesscom.js` | Import par l'API publique de chess.com |
| `js/board.js` | Échiquier |
| `js/ideas.js`, `js/coach.js` | Idées tactiques et plans d'un coup, et leurs explications |
| `js/voice.js` | Commentaire parlé (synthèse vocale du navigateur) |
| `js/app.js` | Interface |

## Méthode

- **Points attendus** : l'évaluation est convertie en probabilité de gain, `1 / (1 + e^(-0,00368208 × centipions))`.
- **Classement** : perte < 0,02 excellent, < 0,05 bon, < 0,10 imprécision, < 0,20 erreur, au-delà gaffe. Ce sont les seuils publiés par chess.com. Chess.com les ajuste selon le classement Elo des joueurs, pas cette application.
- **Brillant, très bon, occasion manquée** : règles de ce projet, inspirées des descriptions de chess.com (sacrifice correct, seul bon coup, faute adverse non exploitée).
- **Précision** : formule publique de Lichess ; celle de chess.com n'est pas publiée.

- **Niveau Elo** : indice fondé sur les pertes de points attendus (début de partie et positions encore disputées) et sur la longueur de la théorie suivie. Calibré sur 736 parties Lichess classées de 5 minutes ou plus (1 472 joueurs, de 800 à 2400), analysées à la profondeur 12 ; données : [TidyTuesday, 2024-10-01](https://github.com/rfordatascience/tidytuesday/tree/main/data/2024/2024-10-01). En validation croisée, l'indice d'une partie a une corrélation de 0,64 avec l'Elo réel : une seule partie donne un ordre de grandeur, plusieurs parties affinent. Quand le PGN contient le classement du joueur, l'estimation part de ce classement et reste sur la même échelle ; l'écart entre chess.com et Lichess est une approximation.

## La mettre en ligne

Dans les réglages du dépôt GitHub : Pages, puis « Deploy from a branch », branche `main`, dossier `/`. L'application obtient sa propre adresse et s'installe depuis le navigateur (« Installer » ou « Ajouter à l'écran d'accueil »).

## Extension Chrome

`npm run extension` assemble l'extension dans `dist/extension`. Dans Chrome : `chrome://extensions`, activer le mode développeur, « Charger l'extension non empaquetée », choisir ce dossier. Sur une page de partie chess.com, un clic sur l'icône ouvre son analyse.

## Licences

Code sous GPLv3 (voir `LICENSE`), à cause de Stockfish.js. chess.js : BSD-2. Pièces de Colin M. L. Burnett via chessground : GPLv2+. Ouvertures : lichess-org/chess-openings, CC0.

## Jouer

- Contre l'ordinateur : cinq niveaux, avec Stockfish.
- Contre un ami : chacun a un code, l'envoie à ses amis, et reçoit leurs demandes tant que PabChess est ouvert. Les coups passent directement d'un navigateur à l'autre (WebRTC). Le serveur public de [PeerJS](https://peerjs.com) ne sert qu'à la mise en relation ; un autre serveur peut être indiqué dans `localStorage` (`cr.broker`).
- Les résultats sont gardés dans le navigateur et échangés entre adversaires pour établir un classement Elo commun. Rien ne les certifie : c'est un classement entre amis.

`vendor/peerjs.min.js` est sous licence MIT (voir `vendor/peerjs.LICENSE`).

## Exercices

`js/train.js` (page) et `js/puzzles.js` (choix et score) ; `data/puzzles.json` contient 2 531 problèmes de la [base Lichess](https://database.lichess.org/#puzzles) (CC0), de 400 à 2600, répartis par thème et par niveau. Pour refaire la sélection : `node scripts/build-puzzles.mjs lichess_db_puzzle.csv`. « Mes fautes » reprend les erreurs des dernières parties analysées.

« Parcours » : 60 niveaux en six rangs (Bois à Cristal), trois problèmes et trois cœurs par niveau, une étoile par cœur restant. Réussir l'épreuve d'un rang ouvre le suivant.

## Invitations

`js/invite.js` : le lien `…/pabchess/#ami=CODE&de=NOM&temps=600+0&couleur=r` ouvre une carte d'invitation sur le site GitHub Pages. L'invité donne son nom (ou lie son compte chess.com, sans vérification qu'il en est le propriétaire), puis sa demande arrive chez celui qui invite, qui doit avoir PabChess ouvert.

## Photo de fond

`js/photo.js` : la photo choisie dans les réglages est réduite à 1920 pixels et gardée dans IndexedDB, jamais envoyée.

## Contre le monde entier

`js/lichess.js` utilise l'API « Board » de Lichess (connexion OAuth avec PKCE, permission `board:play`). Le jeton reste dans le navigateur. Cadences rapides et longues seulement, et aucune analyse pendant la partie : ce sont les règles de Lichess. Pour essayer sans Lichess, `cr.lihost` dans le stockage local remplace son adresse.

Le classement PabChess est la liste des membres de l'équipe Lichess `pabchess`, lue sans connexion.

Pendant une partie, les boutons sous l'échiquier (ou les flèches du clavier) relisent les coups joués. Les drapeaux viennent du profil Lichess ou chess.com, ou du choix fait dans les réglages (`js/flags.js`) ; les pièces prises sont calculées dans `js/captures.js`.

Les modes de jeu (positions de départ et règles de victoire) sont décrits dans `js/modes.js`. Ils servent contre l'ordinateur, entre amis et seul, mais pas avec Lichess.

Pendant le tour de l'adversaire, on peut prévoir autant de coups que l'on veut (`js/premove.js`) ; un clic droit les annule. Les animations de fin de partie sont dans `js/party.js`.
