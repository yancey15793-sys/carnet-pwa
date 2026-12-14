# Carnet — PWA

Lecteur de flux RSS « Carnet », issu d'un prototype Claude Design, publié comme app web installable (PWA).
L'utilisateur l'utilise sur iPhone, installé sur l'écran d'accueil. Il écrit en français : réponds en français.

- Site : https://yancey15793-sys.github.io/carnet-pwa/
- Dépôt : github.com/yancey15793-sys/carnet-pwa (public, branche `main`, GitHub Pages depuis la racine)
- Push en SSH. Le CLI `gh` n'est pas installé : les réglages GitHub se font dans le navigateur intégré.

## Règle n° 1 : ce dossier est la référence

Depuis la v2, le code de `~/carnet-pwa` est la version de référence. Ne jamais recopier de fichiers depuis
un export Claude Design sans l'accord explicite de l'utilisateur : cela écraserait les changements faits ici.
Si l'utilisateur refait une partie dans Design, fusionner à la main (comparer avec `diff`) au lieu de remplacer.

## Fichiers

- `index.html` : le prototype `Carnet v19.dc.html` plus un bloc PWA dans `<head>` (manifest, meta Apple,
  icônes, enregistrement de `sw.js`). Tout le code de l'app est dans ce fichier (un gros composant
  `class Component extends DCLogic`, environ 920 Ko).
- `support.js` : moteur dc-runtime de Claude Design. Il charge React et Babel depuis unpkg et compile la page
  dans le navigateur, d'où un premier lancement lent.
- `carnet-voix.js` : lecture à voix haute, `window.CarnetVoix`. Deux moteurs : voix de l'appareil (Web Speech
  API) ou Kokoro (audio lu par un `<audio>`). Voir « Lecture à voix haute » plus bas.
- `carnet-kokoro.js` (`window.CarnetKokoro`) : modèle Kokoro, file de calcul par priorité, audio gardé dans
  IndexedDB (base `carnet-voix`, magasins `clips` et `meta`, 300 Mo au plus, les plus anciens effacés).
- `carnet-kokoro-worker.js` : worker de type module qui calcule la voix Kokoro (kokoro-js, voix `ff_siwis`, q8, WASM).
- `carnet-piper-worker.js` : worker du relais rapide Piper (voix `fr_FR-siwis-medium`, ONNX Runtime 1.18 importé
  directement, modèle dans le cache `carnet-piper`). Environ 10× plus rapide que Kokoro.
- `carnet-espeak.js` : module ES partagé par les deux workers (phonétique française d'espeak-ng via le phonétiseur
  de Piper : `frIds` pour Piper, `frIpa` pour Kokoro, `wav`). Bibliothèques et modèles : jsDelivr et Hugging Face.
- `carnet-liquid.js` (`window.CarnetLiquid`, v28-v33) : effet « Liquid Glass » de la barre d'onglets du bas, de la barre du haut (mobile), du mini-lecteur, du bouton « revenir en haut », du toast, des menus, de la barre des dossiers (mobile) et de la barre d'outils de l'article. Étire la lentille de l'onglet
  actif quand elle glisse (classes `cn-lg-a` / `cn-lg-b` sur `<html>`) et, sur Chromium seulement, ajoute la réfraction des bords : filtre SVG
  par surface, `#cn-lg` (bas) et `#cn-lg-top` (capsule du haut, mobile), `#cn-lg-vx` (mini-lecteur), `#cn-lg-btt` (bouton « haut », mesuré par `offsetWidth` car il apparaît avec un `scale(0.9)`), `#cn-lg-ts` (toast, idem car il glisse par `transform`), `#cn-lg-rl` (réglages de lecture), `#cn-lg-fd` (barre des dossiers, liste fermée seulement), `#cn-lg-rd` (barre d'outils de l'article), `#cn-lg-pl` (lecteur podcast) (carte de déplacement calculée à la taille de la barre, dispersion R/G/B) branché par la classe `cn-lg-ref` sur `<html>`.
  Safari/iOS n'acceptent pas `url()` dans `backdrop-filter` : sur iPhone, verre flou + reflets, sans déformation.
- `carnet-scores.js` (`window.CarnetScores`, v49) : scores des équipes suivies. Source : l'API publique non documentée d'ESPN
  (`https://site.api.espn.com/apis/site/v2/sports/{basketball/nba | soccer/fra.1 | eng.1 | esp.1 | ita.1 | ger.1 | uefa.champions}/scoreboard?dates=AAAAMMJJ`,
  `/teams`, `/summary?event=`), appelée directement (CORS ouvert, pas de clé). ESPN peut la changer sans prévenir : le relais serait le repli.
  `teams(lg)` (cache 7 jours, clé `carnet-sport-teams-v1`), `day(lg, date)` (cache mémoire 60 s, 20 s en direct), `games(équipes)` (de 36 h avant
  à 20 h après maintenant ; la veille est aussi lue car ESPN range les journées à l'heure de New York), `arts(match, A)` (articles du lecteur sur le match).
  Tout est remis en français ici (statuts « QT3 · 7:43 », « Mi-temps », « Terminé · prol. », noms FC Barcelone, Inter Milan…, `lang=fr` ne traduit rien).
  Recherche des articles : noms « forts » (PSG, OM, Barça, Knicks, noms de 2 mots…) et « faibles » (Nice, Lens, Heat, Jazz, nom de ville) ; un nom faible
  seul ne compte qu'avec l'autre équipe ou un mot du sport (NBA, basket, Ligue 1, match, but…). Fenêtre : 36 h avant à 48 h après le coup d'envoi.
  v50 : sur l'iPhone de l'utilisateur, la v49 affichait « Scores indisponibles » (cause exacte inconnue). `get()` essaie ESPN en direct puis,
  en cas d'échec, par le relais de Carnet (`CarnetEngine.getProxy()`, sinon `RELAIS`, `?url=` : le Worker accepte toute adresse publique,
  pas de redéploiement). Si le relais a servi, il est pris d'emblée pendant 6 h (clé `carnet-sport-via-v1`). La dernière erreur
  (`CarnetScores.lastErr`, ex. « direct : Load failed · relais : HTTP 403 ») s'affiche sous « Scores indisponibles » (Brief jusqu'à la v51, section Sport du Flux depuis la v52).
  Tests : Chromium sans écran reçoit un 403 d'Akamai sur ESPN (curl passe) ; le script de test sert ESPN par `route.fetch` avec un agent curl.
  v52 : `standings(lg)` (`/apis/v2/sports/…/standings`, cache mémoire 10 min ; NBA en conférences triées par `playoffSeed`, notes de qualification
  traduites), `schedule(équipe)` (`/teams/{id}/schedule` = résultats, `?fixture=true` = à venir pour le football ; + Ligue des champions ; le statut
  est dans `competitions[0].status`, le score est un objet), `full(clé, t)` (match complet depuis le tableau des scores de sa journée, date de
  New York) et `teamArts(équipe, A)` (articles des 3 derniers jours).
  v53 : compétitions en plus (`uefa.europa` Ligue Europa, `uefa.europa.conf` Ligue Conférence, `fra.2` Ligue 2 ; coupes nationales
  `fra.coupe_de_france`, `eng.fa`, `eng.league_cup`, `esp.copa_del_rey`, `ita.coppa_italia`, `ger.dfb_pokal` marquées `pick: false` : lues pour
  les équipes, pas proposées dans le choix). `EU` (3 coupes d'Europe) et `CUPS` (coupes de chaque championnat) : `extra(t)` = compétitions
  lues en plus pour une équipe de football (`games`, `schedule`). `games(équipes, { leagues })` ajoute tous les matchs des ligues favorites.
  `summary(g)` (`/summary?event=`, cache 20 s en direct, 10 min sinon) = `{ team: [{ n, h, a }], players (NBA), lineups (football :
  formation, titulaires, entrés en jeu, buts, cartons), plays }` ; `plays` en français, du plus récent au plus ancien (NBA : paniers et fins
  de quart-temps, score visiteur–domicile ; football : temps forts, score domicile–visiteur). `roster(t)` = noms complets de l'effectif.
  Les journées passées et terminées sont gardées 10 min.
  v54 : autres sports (`rug.top14`, `rug.6n`, `rug.cc` Champions Cup non proposée, `nfl`, `nhl`, `f1`, `atp`, `wta` ; F1 et tennis `solo: 1` :
  pas d'équipes, une ligue favorite). Sigles du rugby `RAB`, statuts hockey (P1–P3, Prol., Tirs au but) et NFL. `month(lg, 'AAAAMM')` (tableau
  d'un mois : ESPN refuse les plages `dates=A-B` en 400) et `monthsAround` ; `agenda(équipes, { leagues, days })` (matchs à venir + séances de F1) ;
  `f1()` = `{ cur, next, rest }` (Grand Prix, séances, 3 premiers) ; `tennis('atp'|'wta')` (simples, en cours / 30 h passées / 20 h à venir,
  Français d'abord) ; `athlete(lg, id)` (`apis/common/v3/…/athletes/{id}` + `/overview` : poste, âge, taille, stats, derniers matchs).
  Pièges ESPN : calendrier d'une équipe de rugby en 500 (on lit les mois de ses compétitions), feuille de match de rugby vide,
  `site.web.api.espn.com` bloqué dans le conteneur de test, `leaders` du calendrier NHL pas toujours un tableau.
  v55 : `summary(g)` renvoie aussi `pre` (avant-match : `prob` = prévision ESPN `predictor` pour NBA/NHL/NFL, sinon probabilités tirées des cotes
  `odds` pour le football ; `form` = `lastFiveGames` ; `h2h` = `seasonseries` ; `inj` = `injuries` traduits ; `lead` = joueurs à suivre avant le
  match) et `vids` (vidéos ESPN `videos`, MP4 direct ; surtout NBA et NHL, rares en NFL et en football). `norm` garde `stage`, `stype`, `series`, `leg`.
  `phases(lg)` lit le calendrier de la compétition (`leagues[0].calendar`) : coupes = `{ kind: 'cup', stages, cur }`, NBA/NHL/NFL = `{ kind: 'po' }`,
  championnats = `{ kind: 'lg' }`. `stage(lg, étape)` = confrontations (`tiesOf` : aller-retour cumulés, vainqueur par `series` ou au cumul) ;
  `playoffs(lg, année)` = tours et séries (mois avril-juin, ou janvier-février pour la NFL ; ceux de la saison passée tant que les nouveaux n'ont
  pas commencé, gardés dans `carnet-sport-po-v1`). `wikiPhoto(nom, id)` : ESPN n'a pas de photo des footballeurs ; vignette Wikipédia (fr puis en,
  titre qui contient le nom de famille et description qui parle de football), cache `carnet-sport-photos-v1` (300 au plus). Wikipédia est bloqué
  dans le conteneur de test : réponse simulée, pas encore vérifiée en vrai. `?seasontype=` est ignoré par ESPN ; un mois de NBA pèse environ 2 Mo.
  v56 : `summary(g).an` (analyse : `wp` = courbe des chances de victoire NBA/NFL `winprobability`, repères de quart-temps ; `shots` = tirs du football
  tirés du `commentary` (positions `fieldPositionX/Y`) ou de la NBA (`coordinate`) ; `per` = tirs du football par tranche de 15 min).
  `leaders(lg)` (football : `site/v2/…/statistics` buteurs et passeurs ; autres : `site/v3/…/leaders`), cache `carnet-sport-leaders-v1` (6 h).
  `news(t)` = actus ESPN d'une équipe (`/news?team=`, en anglais, 30 min en mémoire ; rien pour le rugby).
- `carnet-swipe-back.js` (v14, fait dans Design) : registre partagé du retour par balayage, `window.CarnetSwipe.add({ level, can, back, veto, busy, label })`.
  L'app s'inscrit avec `swUse` (niveau 3 pour les surcouches, 1 pour le reste), Podcast avec le niveau 2.
- `carnet-mobile-lock.js` (v14, fait dans Design) : bloque le zoom (pincement, double-tap) et la dérive horizontale ; chargé en tête du `<helmet>`.
- `carnet-*.js`, `image-slot.js`, `*.dc.html` (Podcast, Intercalaire, Premiers pas, Flux Index) : modules
  et composants importés.
- `sw.js` : service worker. Il met en cache les fichiers de l'app et les CDN.
  **Chaque mise en ligne doit incrémenter `VERSION`** (actuellement `carnet-pwa-v64`), sinon les téléphones
  gardent l'ancienne version.
- Depuis la v8, `sw.js` ne sert depuis `index.html` que la navigation vers l'app (`/` ou `index.html`) ; les autres
  pages gardent leur URL. Avant, ouvrir une autre page HTML du site affichait Carnet **et remplaçait `index.html`
  en cache par cette page**. Au changement de version, il ne supprime que les caches `carnet-pwa-…` (les modèles de
  voix de Kokoro vivent dans `transformers-cache` et `kokoro-voices`).
- `essai-voix.html` : page d'essai autonome (hors app) qui compare la voix de l'iPhone, Piper
  (`@mintplex-labs/piper-tts-web`, voix fr_FR depuis Hugging Face, modèles dans l'OPFS) et Kokoro (`kokoro-js` +
  voix `ff_siwis` ; la phonétique française vient d'espeak-ng via le phonétiseur de Piper, car `kokoro-js` et
  `phonemizer` ne gèrent que l'anglais). Le son passe par un `<audio>` (pas la synthèse de Safari). Mesures (un seul fil, pas de
  crossOriginIsolated) : Piper environ 5× la vitesse de lecture sur Mac ; Kokoro sur processeur 0,7× sur Mac et
  0,5× sur l'iPhone de l'utilisateur ; Kokoro en WebGPU (fp32, 310 Mo) 4,9× sur Mac. L'utilisateur a choisi Kokoro.
- `manifest.webmanifest`, `icons/` : installation.
- `carnet-tamis.js` (`window.CarnetTamis`, v15 en cours) : anti-doublon « Tamis ». Empile les articles qui racontent la même info,
  même venant de journaux différents (choix de l'utilisateur, 2026-12-02). Branché dans `rebuild()` à la place de `createDedupIndex` :
  la carte du dessus est dans `A` avec `a.alsoIn` (sources) et `a.pile` (`{ id, s, why }`) ; les autres articles restent dans `AM`
  avec `b.under` = id de la carte du dessus. Jamais rangé dessous : sauvegardé, annoté, lié à un événement. Un article lu passe dessus.
  Directs, titres génériques (« Émission du 2 décembre ») et séries d'une même source (« Bon plan : … ») ne s'empilent que sur preuve
  exacte (id, GUID, adresse). `CarnetTamis.dernier` = bilan du dernier passage. Seuils réglés sur `outils/mesure-tamis.html`
  (45 flux, 1 067 articles, 113 paires relues à la main) : 0 article sans rapport empilé, 36 des 50 cartes en trop retirées.
  Une source suivie passe toujours dessus (sinon la pile sortirait du flux, qui ne montre que les sources suivies).
  Interface (méthodes `pileCard`, `pileVals`, `pileRd`, `pileClose`, `tamisNote`, `tamisStats` juste avant `card(a)`) :
  - cartes du flux (4 mises en page + carte vedette) : pastille « ×N » (`data-tm-chip`) et feuilles empilées derrière la vignette (`pileSh`, box-shadow) ;
  - éventail = feuille `cnPile` (état `pileOf` = id de la carte du dessus, `data-tm-sheet`, rangées `data-tm-fan` animées) ; fermée par le geste retour ;
  - vue article : ligne « Même info chez » (`rd.pileOn`, `rd.pileAlso`) ; ouvrir un article de la pile marque aussi la carte du dessus comme lue ;
  - Profil : section « Le Tamis · 30 jours » (`cnTm`) : doublons écartés, temps épargné (estimation : mots ÷ 230, sinon 2 min), piles, plus grosse pile.
  Clé `carnet-tamis-v1` = `{ ids: { id: [date, minutes] } }`, 45 jours, seuls les articles de sources suivies comptent.
  v19 (méthodes `tm…`, `jeu…`, `dlCard`, `tamisLu` juste avant `pileClose`) :
  - Mémoire « déjà lu » : chaque article ouvert laisse une empreinte (`CarnetTamis.empreinte`) dans `carnet-tamis-lus-v1` (14 jours, 600 au plus).
    Une pile dont aucun article n'est lu mais qui raconte une info lue reçoit `a.dejaLu` → tampon « Déjà lu hier » (`data-tm-dl`) et carte
    estompée. Moins de 48 h : mêmes règles que l'empilement ; au-delà, plus strict (une affaire qui avance garde ses noms).
  - Avis du lecteur `carnet-tamis-avis-v1` = `{ pairs: { idA|idB: bool }, days }` (`CarnetTamis.clePaire`) : `true` empile (même sans mot commun),
    `false` sépare (jamais une preuve exacte). Sources : bouton « Pas la même info · séparer » dans la pile, et le mini-jeu.
  - Mini-jeu « Même histoire ? » (feuille `cnJeu`, état `tmJeu`) : 3 paires par jour tirées de `CarnetTamis.dernier.doutes` (zone grise :
    sources différentes, titre à 30 % ou 2 mots + 3 faits communs), série de jours, entrée dans le Profil.
  - Arbitre IA `tmIaRun` : si une clé Groq (ou `carnet.groqProxy`) existe — jamais de `window.prompt` —, 6 s après une actualisation, au plus
    toutes les 15 min, envoie jusqu'à 12 paires douteuses, lit un JSON `{"1": true}` ; verdicts dans `carnet-tamis-ia-v1`. L'avis du lecteur
    passe avant l'IA. Testé avec une réponse Groq simulée (pas de clé dans l'aperçu).
- `relais/relais.js` + `relais/LISEZMOI.md` : relais personnel des flux (Worker Cloudflare gratuit, déployé par l'utilisateur en
  copier-coller dans le tableau de bord, sans wrangler). Protocole du Feed Resolver (`x-carnet-status`, `x-carnet-final-url`, ETag/304),
  n'accepte que l'origine de l'app et l'aperçu local, refuse le réseau local. Réglé dans Carnet : Profil → Mes dossiers → « Flux protégés »,
  valeur `https://carnet-relais.<sous-domaine>.workers.dev/?url={url}`. Test local : `../worker/node_modules/.bin/wrangler dev relais.js
  --compatibility-date 2025-06-01 --port 8787`, puis `CarnetEngine.setProxy('http://127.0.0.1:8787/?url=')` (60/60 flux, 2 déc. 2026).
  **Déployé le 2 déc. 2026** sous le nom `carnet-relais` sur le compte Cloudflare de l'utilisateur. Depuis la v18, c'est le relais **par
  défaut** (`RELAIS` dans `carnet-engine.js`, utilisé quand `ce-custom-proxy` est vide) : plus aucun réglage à faire sur un nouvel appareil.
  Son adresse est donc publique (le site sert ce fichier, dépôt privé ou non) ; accepté par l'utilisateur : le relais ne répond qu'à l'origine
  de l'app et l'offre gratuite ne facture rien (au pire, quota du jour épuisé → relais publics). (Vérifié : flux, refus origine/SSRF, OPTIONS, 304 ;
  Carnet branché dessus : 60/60 flux en 11 s). Pour le modifier, recoller `relais.js` dans le tableau de bord Cloudflare et redéployer.
- `alertes/alertes.js` + `alertes/LISEZMOI.md` + `alertes/essai.mjs` (v59) : serveur des alertes de match « même app fermée »
  (Worker Cloudflare gratuit nommé `carnet-alertes`, collé par l'utilisateur dans le tableau de bord comme le relais ; KV relié sous le nom
  `ALERTES`, déclencheur cron toutes les minutes). Web Push RFC 8291 (aes128gcm) + VAPID ES256 en WebCrypto, sans dépendance. Les clés VAPID
  sont créées par le Worker au premier appel et gardées dans le KV (`vapid`) : aucune clé à coller. Routes : `GET /cle`, `POST /abonner`
  (`{ sub, teams: [{ sp, id, n }], lgs: { lg: { p, n, sp } }, al, spoil }`, 20 appareils au plus), `/desabonner`, `/essai`. N'accepte que
  l'origine de l'app (et localhost) et les services de push d'Apple, Google, Mozilla, Microsoft. Quotas KV gratuits (1 000 écritures et
  1 000 listes par jour) : clés uniques `abos`, `plan` (matchs des équipes suivies, refait toutes les heures depuis les tableaux d'ESPN),
  `etat` (dernier score vu), écrites seulement quand elles changent, jamais de liste. Alertes coup d'envoi, buts (pas en NBA), fin ; mêmes
  textes que l'app ; sans spoiler = pas de but ni de score. Test : `NODE_PATH=<http_ece>/node_modules node alertes/essai.mjs` (KV, ESPN et
  service d'Apple simulés, déchiffrement vérifié avec `http_ece`, 32 contrôles). Pas encore déployé ni essayé sur iPhone.
- `outils/mesure-tamis.html` : outil de développement (hors app) qui charge des flux qui se recoupent et liste les doublons ratés.

## Points du code à connaître (dans index.html)

- Stockage local : clés `carnet…` et `ce-…`. **Ne jamais renommer une clé existante** : les données de
  l'utilisateur sur son iPhone en dépendent. Ajouter de nouvelles clés est sans risque.
- `?demo=<cas>` : mode démonstration utilisé par la page de revue Design. Il désactive l'import et l'effacement.
- Navigation mobile :
  - `cnTab(k)` gère les onglets du bas (flux, brief, veilles, podcast, sport depuis la v58, profil ; la Mémoire reste dans le menu).
  - `cnClose('bf'|'pf')` ferme les feuilles Brief et Profil.
  - `sbSide` correspond à la feuille du menu.
- Balayage de retour (v14) :
  - Geste et repère dans `carnet-swipe-back.js` (départ dans le tiers gauche) ; l'ancien `egInit()` a été retiré.
  - `canEdgeBack()` = historique ou `edgeBack(true)` (version Design corrigée pour couvrir Brief, Profil, menus et onglets).
  - `edgeBack(dry)` décide quoi fermer ; `dry` sert seulement à tester s'il y a un retour possible.
  - `navBack()` passe par l'historique.
- Préférences et statistiques du Profil : clé `carnet-profil-v1`. Brief du jour : clé `carnet-brief-jour-v1`.
  Le Profil contient déjà le réglage « heure du brief ».
- Clé Groq (résumés IA, résumé du jour, comparaison, traduction de secours) : clé localStorage `carnet.groqKey`,
  propre à chaque appareil (l'app installée sur iOS a un stockage séparé de Safari). `ai()` la demande par
  `window.prompt` si elle manque. Le Profil a une ligne « Clé Groq » (`cnGroqVals`, `cnGroqSet`, `cnGroqDel`) :
  ajouter, changer (vérifiée par `GET api.groq.com/openai/v1/models`) ou effacer. `carnet.groqProxy` (URL d'un
  proxy qui détient la clé) est déjà pris en charge par le code, mais aucun proxy n'existe encore.
- Modèle Groq par défaut : `openai/gpt-oss-120b` avec `reasoning_effort: 'low'` (dans `index.html`, `carnet-histoires.js`,
  `carnet-traduction.js`). `carnet.groqModel` peut le remplacer. Groq retire des modèles : si les résumés échouent
  avec une clé valide, vérifier la liste (`GET /openai/v1/models`). `llama-3.3-70b-versatile` a disparu fin 2026.
- Bandes alternées façon Shape : CSS en tête du premier `<style>` du `<helmet>`. Les tranches du flux
  (`section[data-fx-grp]`) impaires prennent `--tb` (l'encre mélangée au fond : 3,5 % en clair, 5 % en sombre),
  d'un bord à l'autre grâce à `border-image: conic-gradient(...) fill 0//0 100vmax` (pas de défilement horizontal,
  pas de `clip-path` qui couperait les menus). Le trait au-dessus de chaque tranche est retiré. L'ancienne `--band`
  (bleutée, #EEF4FA) sert encore à l'onboarding et à d'autres écrans.
- Glassmorphisme (v12, « chrome en verre », choix de l'utilisateur) : bloc `<style>` « Glassmorphisme » juste après celui des
  bandes. Jetons `--gl-bar`, `--gl-sheet`, `--gl-float`, `--gl-blur`, `--gl-blur-lg`, `--gl-edge` (reflet), `--gl-rim` (bordure),
  redéfinis en sombre. En verre : barre du haut, rail des dossiers, onglets du bas, mini-lecteur, toast, menus `[data-m="pop"]`,
  feuilles Brief, Profil et Menu. Les articles et le fond restent opaques (lisibilité). Les feuilles prennent le verre sur un
  `::before` : un `backdrop-filter` sur la feuille elle-même ferait de ses enfants `position:fixed` des enfants relatifs à la feuille.
  Le pied du Brief est transparent pour laisser voir le verre. `prefers-reduced-transparency` rend tout opaque.
- Liquid Glass (v28) : bloc `<style>` « Liquid Glass » juste après celui de la barre des dossiers. La barre du bas est une capsule
  flottante (rayon 28 px, 12 px des bords, `max-width` 440 px), anneau spéculaire en dégradé (`::after` masqué), lentille de l'onglet
  actif (`nav > div::before`, position par `:has(button:nth-of-type(n)[aria-current=page])`, rebond). `--cn-navtop` = haut de la capsule
  depuis le bas de l'écran ; le mini-lecteur, le bouton « haut » et `cnFxBot` s'y calent (avant : `56px + safe-area`).
- Liquid Glass de la barre du haut (v29, mobile < 768 px seulement) : bloc `<style>` juste après celui de la v28. La rangée de l'en-tête
  (`header > div`, marges ramenées à 12 px) porte une capsule de verre en `::before` (44 px de haut, 8 px des bords, rayon 22 px) et son
  anneau en `::after`. L'en-tête lui-même n'a plus de fond : son `::before` est un voile flouté qui s'efface vers le bas ; quand la barre
  des dossiers est collée, ce voile redevient plein (`--gl-bar`) et forme une plaque avec elle. Hauteur de l'en-tête inchangée
  (52 px + safe-area). Bureau inchangé.
- Liquid Glass du mini-lecteur (v30, toutes largeurs) : bloc `<style>` juste après celui de la v29. Même verre que les barres (`--lg-fill`,
  anneau en `::after`, lueur en `::before`), réfraction Chromium `#cn-lg-vx`. La barre de progression devient un trait de 2 px à l'intérieur
  (26 px des bords, 4 px du bas).
- Liquid Glass du bouton « revenir en haut » (v31) : bloc `<style>` juste après celui de la v30 (`button[aria-label="Revenir en haut"]`),
  même voile et même anneau, réfraction Chromium `#cn-lg-btt`.
- Liquid Glass du toast (v32) : bloc `<style>` juste après celui de la v31 (`[role="status"][aria-live="polite"]`). Il quitte l'encre
  pleine (texte clair) pour le verre des barres : texte et « Annuler » en `--ink`, icône en `--acc`, réfraction Chromium `#cn-lg-ts`.
  Pour le voir en test : `?demo=reprendre` affiche un toast « Sauvegardé · Mémoire » qui reste.
- Liquid Glass des menus (v33) : bloc `<style>` juste après celui de la v32. Réglages de lecture d'un article (`[data-m="pop"][data-screen-label="Réglages de lecture"]`) :
  voile plus dense `--lg-pop` (72 % en clair, 66 % en sombre), anneau, réfraction Chromium `#cn-lg-rl`. Feuille Menu : anneau en `::after` et ombres
  internes sur son `::before`, sans réfraction (grande, redimensionnée en glissant). La barre d'outils de l'article (`data-rd-bar`, sticky)
  porte son verre sur un `::before` : un `backdrop-filter` sur la barre en faisait un « backdrop root » et le menu, placé dedans, ne floutait
  pas l'article (le titre restait net derrière, défaut antérieur à la v33). Le menu « Espaces » (`spV`, `data-sp`) n'est plus atteignable
  (`NAV` n'a pas d'entrée `espaces`) : non traité.
- Liquid Glass des feuilles Brief et Profil (v34) : bloc `<style>` juste après celui de la v33. Comme la feuille Menu : anneau spéculaire
  en `::after`, ombres internes sur le verre du `::before` (v12, `--gl-sheet`). Pas de réfraction.
- Liquid Glass de la barre des dossiers (v35, mobile < 768 px) : bloc `<style>` juste après celui de la v34. La rangée « Tous ⌄ » est une
  capsule de verre en `::after` (8 px des côtés, 4 px en haut et en bas, rayon 22 px, marges du contenu 22 px) ; ouverte, la capsule
  devient un panneau arrondi autour de la liste (`--gl-sheet`, sans réfraction). Le `::before` de la v22 n'apparaît plus qu'une fois
  collée (`data-stuck`), où il prolonge la plaque de l'en-tête derrière la capsule. Réfraction Chromium `#cn-lg-fd`, liste fermée.
- Liquid Glass des cartes du flux (v36, choix de l'utilisateur : « tuiles de verre ») : bloc `<style>` juste après celui de la v35.
  Chaque article du flux devient une tuile arrondie (rayon 22 px, 18 px en Grille sous 600 px) : voile `--lg-card` (blanc à 58 % sur le
  fond en clair, 6 % en sombre), anneau spéculaire en `::after`, ombres internes et ombre portée `--lg-card-sh`. **Sans `backdrop-filter`**
  (fond uni derrière, et performance sur iPhone avec des dizaines de cartes) : c'est l'exception voulue à la règle v12 « articles opaques ».
  Racines marquées `data-lg-card` : `v` (article vedette), `l` (Liste), `c` (Cartes, bureau), `cm` (Cartes, mobile), `g` (Grille).
  Les traits entre articles (Liste, Grille) sont retirés. `prefers-reduced-transparency` rend les tuiles opaques (`--surface`).
- Liquid Glass de la vue article (v37, toutes largeurs) : bloc `<style>` juste après celui de la v36. La barre d'outils (`data-rd-bar`)
  devient une capsule flottante comme la barre du haut : rangée de 56 px (marges `--rd-px` = clamp(20px,3.4vw,28px)), capsule en `::before`
  de la rangée (4 px en haut et en bas, `--rd-px` − 12 px des côtés, rayon 24 px), anneau en `::after`, réfraction Chromium `#cn-lg-rd`.
  Le verre plein de la v33 (`[data-rd-bar]::before`) devient un voile flouté qui s'efface vers le bas. La progression de lecture est un
  trait de 2 px dans la capsule (8 px du bas). Pastilles `data-lg-pill` (Écouter, Résumer, Sauvegarder / À lire plus tard / …, « Lire sur »,
  « Garder dans la Mémoire ») : anneau, ombres internes, ombre douce, bordure retirée (fond inchangé, l'état actif reste en encre).
  Carte « Article suivant » : `data-lg-card="n"`, même tuile que la v36.
- Liquid Glass de la page Veilles (v38) : bloc `<style>` juste après celui de la v37. Même verre sans flou que les tuiles (v36) et les
  pastilles (v37). Marqueurs dans le gabarit de la page (`data-screen-label="Veilles"`, accueil et page d'une veille) :
  `data-lg-seg` (onglets segmentés : Active / En pause / Archivée, état, tri, mode des mots-clés ; l'onglet choisi reste en encre),
  `data-lg-pill` (Nouvelle veille, Créer…, +, Associer) et `data-lg-pill="g"` (fond gris remplacé par le verre : Réorganiser, Ouvrir la veille,
  ‹ Veilles, Annuler), `data-lg-field` (recherche, mot-clé, champs et listes du formulaire, « Sources surveillées »), `data-lg-tile`
  (formulaire de création, conseil), `data-lg-ill` (illustrations des cartes et grande carte : dessin inchangé, anneau et ombre seulement).
- Liquid Glass de la page Podcast (v39) : bloc `<style>` juste après celui de la v38 ; marqueurs posés dans `Podcast.dc.html`
  (mêmes noms qu'en v38 : `data-lg-seg` Découvrir / Bibliothèque, `data-lg-pill` catégories, + et boutons noirs, `data-lg-pill="g"` pays,
  « Voir les N podcasts », S'abonner, Nouvelle station, Annuler, vitesse ; `data-lg-ill` pochettes, image inchangée).
  `data-lg-orb` : bouton lecture rond sur la pochette à la une (verre blanc flouté, lisible en clair et en sombre).
  `data-lg-pl` : lecteur podcast flottant en Liquid Glass (voile, flou, anneau, réfraction Chromium `#cn-lg-pl`). Sur mobile, il est
  remonté au-dessus de la barre d'onglets (`--cn-navtop` + 10 px) : avant la v39, il se cachait dessous.
- Liquid Glass de la page Mémoire (v40) : bloc `<style>` juste après celui de la v39. Onglets (À lire, Sauvegardés, Notes, Archives) en
  `data-lg-seg` ; chaque élément gardé (article, événement, note) en tuile de verre `data-lg-card="m"` (règles de la v36, marges 16 × 18 px,
  12 px entre les tuiles, trait de séparation retiré) ; boutons Retirer / → À lire / → Archives en `data-lg-pill="g"`.
- Liquid Glass du contenu du Profil (v41) : bloc `<style>` juste après celui de la v40 (la feuille elle-même : v34). Réglages segmentés
  (`role="radiogroup"` Thème, Taille du texte, Voix de lecture, Vitesse de lecture) en `data-lg-seg` ; Essayer, Ajouter (clé Groq), voir la
  plus grosse pile, Annuler (effacement) en `data-lg-pill="g"` ; Télécharger (Kokoro) et Tout effacer en `data-lg-pill` (fond inchangé) ;
  heure du brief en `data-lg-field` ; carte « Même histoire ? » en `data-lg-card="p"`.
- Liquid Glass du contenu du Brief (v42) : bloc `<style>` juste après celui de la v41 (la feuille elle-même : v34). Les articles du
  brief (`<li data-bfr>`) en tuiles `data-lg-card="b"` (14 px de marge intérieure, 10 px entre elles, trait retiré), vignettes en
  `data-lg-ill`, « Commencer la lecture » et « Retour au flux » en `data-lg-pill`, casque en `data-lg-pill="v"` (verre au repos, encre
  quand il lit : la règle vise le fond `var(--hov)` dans l'attribut style).
- Liquid Glass du contenu du Menu (v43) : bloc `<style>` juste après celui de la v42 (la feuille elle-même : v33). Raccourcis (À lire,
  Sauvegardés, Mémoire), Rubriques et Réglages en groupes de verre `data-lg-card="mn"` (16 px de marge, rayon 20 px, traits intérieurs
  gardés sauf le premier) ; « Dossiers · Réglages » (`data-mnhint`) et « Déplacer vers… » en `data-lg-pill="g"`. La liste des dossiers
  (glisser-déposer) n'est pas touchée.
- Liquid Glass de la page Flux (v44) : bloc `<style>` juste après celui de la v43. Recherche en `data-lg-field` (anneau de focus en encre),
  filtres (Tout, Essentiel, …) et boutons Sauvegarder en `data-lg-pill="c"` (verre quand `aria-pressed="false"`, encre quand actifs),
  boutons de veille et pastilles « ×N » du Tamis en `data-lg-pill="g"`, choix d'affichage (Liste / Cartes / Grille) en `data-lg-seg`,
  panneau des sources d'un dossier en `data-lg-tile`. Vignettes `[data-fx-th]` : anneau spéculaire en `::after`, ombres des piles inchangées.
- Premiers pas (v45) : `boot()` met toujours `onboarded` à vrai (`const ob = true`, depuis la v1), donc les Premiers pas ne s'ouvrent
  jamais seuls. Profil → Données → « Refaire les premiers pas » (`onbAgain`) les ouvre (`Carnet - Premiers pas Proto.dc.html`, variante A)
  avec `init` = `{ urls, folders: [{ name, urls }] }` : sources suivies cochées, dossiers actuels repris (étape 2 sur « Des dossiers »).
  « Annuler » (à la place de « Passer ») ou le geste retour à l'étape 1 appellent `onbCancel` : rien ne change. À la fin, `onbV2Done`
  garde l'identifiant d'un dossier dont le nom n'a pas changé (veilles liées à un dossier, réglages) ; une source personnelle dont le
  dossier disparaît passe dans « Non rangés ». L'ancienne fonction `onbRedo` (format « Ancien ») n'est branchée nulle part.
- Liquid Glass des Premiers pas (v45) : bloc `<style>` juste après celui de la v44. Page toujours claire (couleurs en dur) : les jetons
  de verre sont fixés en clair sur la racine (`data-lg-ob="root"`). Barres du haut (`top`) et du bas (`bar`) en capsules flottantes
  au-dessus du contenu (`sc` reçoit leur place), progression en trait dans la capsule du haut. Thèmes en tuiles `data-lg-card="ob"`,
  champs `data-lg-field` (anneau d'encre au focus), Suivre `data-lg-pill="c"`, choix d'organisation `data-lg-pill="r"`, dossiers et
  panneaux `data-lg-tile`, petits boutons gris `data-lg-pill="g"`. Variante B (grille) non traitée : elle n'est pas utilisée.
- Intercalaire dans le Brief (v46, choix de l'utilisateur) : `Intercalaire.dc.html` (variante d : Météo, Phrase, Chiffre, Histoire du jour,
  onglets qui tournent toutes les 7 s) n'était utilisé que dans l'ancien accueil « Ancien », jamais affiché. Il est maintenant en haut de la
  feuille Brief du jour (`data-bf-if`, sous le compteur de lecture), avec `titles` = `cnBf.ifT` (titres du brief puis 40 titres des sources
  suivies : la Phrase et le Chiffre en sont tirés ; sans titre chiffré, pas d'onglet Chiffre). La météo localise l'appareil par son adresse IP
  (`ipapi.co`, repli Paris) puis interroge Open-Meteo ; l'Histoire vient de l'API Wikimédia « onthisday ». Indépendant de `meteo()` /
  `carnet-meteo-v1` (ville = prop `ville`). Liquid Glass : bloc `<style>` juste après celui de la v45 ; tuile `data-lg-if` + `data-lg-tile`,
  onglets en rail `data-lg-seg` (onglet affiché en encre, soulignement d'origine masqué).
- Cartes d'articles sans verre (v47, demande de l'utilisateur : « efface cet effet sur toutes les cartes des articles ») : les marqueurs
  `data-lg-card` = `v`, `l`, `c`, `cm`, `g` (Flux, v36), `n` (« Article suivant », v37), `m` (Mémoire, v40) et `b` (Brief, v42) sont retirés,
  avec leurs règles, l'anneau des vignettes du Flux (`[data-fx-th]`, v44) et celui des vignettes du Brief (`data-lg-ill`, v42). Les cartes
  retrouvent fond uni et traits de séparation. Le verre reste sur les barres, menus, feuilles, boutons, onglets, champs, l'Intercalaire, les
  groupes du Menu (`mn`), la carte du mini-jeu du Profil (`p`) et les thèmes des Premiers pas (`ob`). Ne pas remettre de tuiles sur les articles.
- Barre d'outils de l'article sans Liquid Glass (v48, demande de l'utilisateur, capture entourée) : la capsule flottante de la v37
  (rangée `[data-rd-bar] > div:first-child`, anneau, progression dans la capsule, voile qui s'efface, réfraction `#cn-lg-rd` retirée de
  `carnet-liquid.js`) est supprimée. La barre redevient la plaque de verre pleine largeur de la v33, progression en trait sous la barre.
  Les pastilles de l'article (`data-lg-pill`) gardent leur verre. Ne pas remettre de capsule sur cette barre.
- Sport (v49, choix de l'utilisateur, étape 1) : NBA, Ligue 1, Premier League, Liga, Serie A, Bundesliga, Ligue des champions.
  Méthodes `sp…` juste avant `jeuVals` ; clé `carnet-sport-v1` = `{ teams: [{ lg, sp: 'b'|'s', id, full, short, fr, sh, abbr, logo }], spoil, shown }`.
  - Profil → section « Sport » (`cnSp`, avant Préférences) : pastilles des équipes suivies (✕ pour ne plus suivre), « Ajouter une équipe »,
    interrupteur « Sans spoiler ». Feuille de choix `cnSpPick` (état `spPick` = compétition, `spQ` = recherche, z-index 88/89) ; une équipe suivie
    depuis la Ligue des champions est rattachée à son championnat (ses matchs de la semaine). Les identifiants d'équipe ESPN sont les mêmes d'une
    compétition de football à l'autre : chaque équipe de football suivie fait aussi lire la Ligue des champions.
  - Brief du jour (retiré en v52, déplacé sur l'écran d'accueil) : bloc `data-bf-sp` sous l'Intercalaire (`cnBf.sp`, « Cette nuit » de 5 h à 14 h, sinon « Vos matchs ») : 6 matchs au plus, en
    direct d'abord, puis du plus récent ; NBA visiteur d'abord, football domicile d'abord ; 2 articles du lecteur sous chaque match (pas en mode
    sans spoiler). Rechargé à l'ouverture (2 min, 30 s s'il y a un match en direct, minuterie tant que le Brief ou la fiche est ouvert).
  - Fiche de match `cnSpMt` (état `spMt` = `lg:id`, `spTab` = `match`|`fil`, z-index 86/87, fermée par le geste retour) : en-tête (logos, score,
    statut, bilan NBA), onglet Match (NBA : points par quart-temps et meilleurs joueurs ; football : buts et cartons ; date, lieu, phase),
    onglet Fil (articles des sources suivies, `cnOpenFrom`-like `spOpenArt` : le retour de l'article rouvre la fiche et le Brief, `cnRet` k = `sp`).
    Les liens `<a href="#">` doivent appeler `preventDefault` : sinon `#` crée une entrée d'historique, `popstate` → `edgeBack` referme l'article.
  - Sans spoiler : scores, déroulé et articles masqués (« Masqué », « Afficher le score », « Afficher quand même ») jusqu'au geste ; `shown` garde les
    matchs dévoilés (200 au plus). Le statut (« QT3 », « Terminé ») reste visible.
  - Logos : `a.espncdn.com`, sur une pastille blanche (lisibles en sombre). Chaînes TV américaines non affichées.
- Sport, étape 2 (v51, demandée par l'utilisateur) :
  - Actualisation : minuterie globale `_spIv` (30 s, écran visible) tant que `spHot()` (un match suivi en cours, ou qui commence dans 5 min) ;
    sinon les scores se rechargent au plus toutes les 2 min, au rendu. Retour au premier plan (`visibilitychange`) = nouveau rendu.
  - Pastille du score en direct `cnSpLive` (`spLiveVals`, `data-sp-live`, z-index 70) : à gauche, au-dessus des onglets (et du mini-lecteur :
    + 68 px), verre flouté. Logos, abréviations, score (masqué en mode sans spoiler), statut, « +N » s'il y a plusieurs matchs (alterne toutes
    les 30 s). Toucher = fiche du match ; ✕ la cache pour ce match jusqu'au prochain lancement (`_spOff`). Cachée sous les feuilles et dans un
    article. Quand le score change, il clignote (`@keyframes spFlash`, `_spFl`, 6 s).
  - « Le point » (`spPoint`, `spPtVals`) : carte en tête de l'onglet Match de la fiche (`data-sp-point`). Résumé IA de 3 ou 4 phrases par `ai()`
    (Groq), à partir des données ESPN (score, quarts-temps, meilleurs joueurs, bilans, buts et cartons, lieu) et de 6 articles du Fil au plus.
    Avant le match, seulement s'il y a des articles. Repère « le match a avancé depuis » + « Mettre à jour » quand le score a changé
    (`spSig`). Points des matchs terminés gardés dans `carnet-sport-point-v1` (30 au plus). Masqué en mode sans spoiler.
  - Onglet Score de l'Intercalaire (variante d, retiré du Brief en v52 : Carnet ne passe plus la prop ; le code reste dans `Intercalaire.dc.html`) : prop `score` = `cnBf.ifSc` (`spIfScore` : match en direct, sinon dernier terminé ; rien
    en mode sans spoiler tant qu'il n'est pas dévoilé). En direct, c'est le premier onglet ; sinon après la Météo. Le toucher envoie l'événement
    `carnet-sp-open` (détail = `lg:id`), écouté par Carnet, qui ouvre la fiche.
- Sport, étape 3 (v52, demandée par l'utilisateur : « cette section sport ne sera pas placée dans le Brief », elle va sur l'écran d'accueil avec sa propre section).
  Méthodes juste avant `jeuVals` (`spNav…`, `spStVals`, `spzMap`, `spHomeVals`, `spXVals`, `spPtQ`).
  - Le Brief n'a plus rien de Sport (bloc et onglet Score retirés ; `spBf`, `spIfScore` supprimés). Les titres masqués ne nourrissent pas l'Intercalaire.
  - Section « Sport » du Flux (`cnSpHome`, `data-fx-sp`, entre « Reprendre la lecture » et la recherche, cachée pendant une recherche) : titre
    façon tranche, « En direct », cartes de match défilant à l'horizontale (`data-sp-card`, `spRow`, nombre d'articles), puis pastilles des
    équipes suivies (→ page de l'équipe), « Classements », « + » (choix d'équipes).
  - Pages Sport : une feuille `cnSpX` (`data-sp-sheet="spx"`, z-index 90/91) avec une pile `spNav` : `{ k: 'st', lg, hl }` (classement) ou
    `{ k: 'tm', t }` (équipe) ; `mt` = fiche de match à rouvrir au retour. Chevron ‹ et geste retour = `spNavBack`. La fiche d'un match ouverte
    au-dessus passe en z-index 92/93 (`cnSpMt.z`). Ouvrir un article depuis là garde la pile (`_spRet.nav`).
  - Classement (`spStVals`) : NBA Bilan / Écart / Série (V3, D2) par conférence ; football J / +/- / Pts, barre de couleur et légende des places
    (Ligue des champions, relégation…). Équipes suivies et du match surlignées ; toucher une ligne = page de l'équipe.
  - Fiche de match : 3e onglet « Classement » (groupe des deux équipes, « Tout le classement ») ; toucher un logo ou un nom = page de l'équipe.
    Ouverte depuis un calendrier, le match est complété par `CarnetScores.full` (quarts-temps, meilleurs joueurs, buts).
  - Page d'une équipe : logo, compétition, place (« 1er de Ligue 1 · 35 pts », « Conférence Est · 3e · 15-8 »), Suivre / Suivie, Classement,
    À venir (5, avec LdC marquée), Derniers résultats (5, V / N / D), « Dans vos sources · 3 jours ».
  - Sans spoiler dans le Flux (`spzMap`, `spzT`, `spzD`) : un article sur un match non dévoilé (en cours ou terminé, moins de 4 jours), paru
    après le coup d'envoi − 15 min, devient « Titre masqué · Knicks – Heat » avec un chapô neutre (cartes du Flux, Flux Index, Brief, page
    d'équipe). L'article s'ouvre normalement. Page d'équipe : résultats, V / N / D et place masqués jusqu'à « Afficher les résultats » (session).
    Onglet Classement de la fiche masqué aussi.
  - Écouter « Le point » : bouton dans la carte (`data-sp-pt-vx`), lecture `kind: 'sp'` (`spPtQ`), le mini-lecteur dit « Le point » et rouvre la fiche.
  - Testé (Chromium 375 px, clair et sombre, vraies données ESPN ; flux et réponse Groq simulés, voix simulée). Pas encore sur iPhone.
- Sport, étape 4 (v53, demandée par l'utilisateur : feuille de match complète, direct action par action, plus de compétitions, veille
  d'une équipe, score en survol « moins envahissant », ligues favorites qui regroupent les équipes). Clé `carnet-sport-v1` + `leagues`
  (ligues favorites) et `live` (bandeau du score, vrai par défaut).
  - Bandeau du score en direct (remplace la pastille de la v51, plus de ✕) : `data-sp-live`, petite capsule de verre centrée de 30 px, sans
    logos (« NY 98–104 MIA QT3 · 5:12 »), z-index 27, juste sous l'en-tête ou sous la barre des dossiers collée (`spLivePos` →
    `--sp-live-top`). Il se cache (`html[data-sp-hid]`) quand on descend dans la page et quand la section Sport est à l'écran ; il revient
    quand on remonte. Matchs des équipes suivies seulement. Réglage Profil « Score en direct à l'écran » (`data-sp-livesw`).
  - Ligues favorites : ★ dans la feuille de choix (`data-sp-fav`, `spFav`), pastilles ★ dans le Profil. Section Sport du Flux : onglets
    « Mes équipes » + une par ligue favorite (`data-sp-htabs`, état `spHomeT`) ; un onglet de ligue montre tous ses matchs (en direct,
    puis ceux des équipes suivies, à venir, terminés ; 20 au plus), les équipes suivies cerclées. « Classement » suit l'onglet.
  - Fiche de match : onglets défilants Match · Direct · Joueurs (NBA) / Compos (football) · Fil · Classement (`spSumVals`, `spSum`, chargement
    `_spSm`, 30 s en direct). Direct (`data-sp-direct`) : 40 actions puis « Tout afficher · N » (`spDirAll`), heure, logo, icône, score.
    Joueurs (`data-sp-box`) : MIN, PTS, REB, PD, +/-, titulaires en gras. Compos (`data-sp-xi`) : formation, numéros, postes, buts, cartons,
    sorties ↓ / entrées ↑, « Entrés en jeu ». Choix de l'équipe (`spPlS`) et statistiques d'équipe comparées (`data-sp-tstats`).
    Avant le match : message d'attente. Sans spoiler : les deux onglets sont masqués jusqu'à « Afficher quand même ».
  - Page d'une équipe : « Créer une veille » / « Voir la veille » (`data-sp-tm-vl`, `spVeille`) : veille `from: 'sp:<sp>:<id>'`, mots-clés =
    nom, nom complet, nom court (football, ou 5 lettres et plus) et 25 joueurs de l'effectif (`roster`, 6 s au plus) ; ouvre la veille.
    Calendrier : LE, LC, CdF, FA Cup, Carabao, Coupe, Pokal marquées.
  - Testé (Chromium 375 px, clair et sombre, sans spoiler, vraies données ESPN ; match en direct simulé pour le bandeau). Pas encore sur iPhone.
- Sport, étape 5 (v54, demandée par l'utilisateur : agenda, page d'un joueur, autres sports, point sport audio). Méthodes juste avant
  « Écouter « Le point » » (`spAgOpen`, `spPlOpen`, `spIcs`, `spAgVals`, `spPlVals`, `spVeilleMk`, `spSoloVals`, `spBriefQ`).
  - Agenda (`spNav` `{ k: 'ag' }`, `data-sp-ag`, pastille « Agenda » de la section Sport) : 14 jours, filtres Tout / Mes équipes / chaque ligue
    favorite (`spAgF`), groupés par jour. « Ajouter au calendrier » par rendez-vous (`data-sp-ics`) et « Tout ajouter » : fichier `.ics`
    (rappel 30 min avant), ouvert sur iOS par `window.open` d'un blob (sinon lien `download`). `window.__cnIcs` garde le dernier (tests).
    Pas encore essayé sur iPhone.
  - Page d'un joueur (`{ k: 'pl', p }`, `data-sp-pl`) : depuis les rangées Joueurs / Compos de la fiche (`data-sp-plrow`). Photo, poste, âge,
    taille, équipe, statistiques de la saison, derniers matchs (masqués 3 jours en mode sans spoiler), articles 7 jours, « Créer une veille »
    (`from: 'pl:<sp>:<id>'`). Cache `_spAth` (`_spAt` existe déjà : horodatage des articles).
  - Autres sports : rugby (Top 14, Six Nations, Champions Cup lue pour les équipes), NFL, NHL (onglet « Stats » à la place de Joueurs,
    « Par période »), Formule 1 et tennis. F1 et tennis ne se suivent que comme ligues favorites : leur onglet dans la section Sport montre
    le Grand Prix (séances, 3 premiers, champion en fin de saison ; `data-sp-f1`) ou le tournoi (`data-sp-tn` : drapeaux, têtes de série,
    sets avec jeux décisifs). Sans spoiler : résultats masqués jusqu'à « Afficher ». Classements par sport (F1 pilotes / écuries).
  - « Point sport » (pastille `data-sp-bf`, lecture `kind: 'sp'`, id `sp-brief`) : texte prêt tout de suite (geste iOS) : résultats des
    équipes suivies sur 30 h (rien en mode sans spoiler), « Le point » déjà calculés, matchs en cours et à venir dans 30 h, F1.
  - Testé (Chromium 375 px, clair, sombre, sans spoiler, vraies données ESPN, voix simulée). Pas encore sur iPhone.
- Sport, étape 6 (v55, demandée par l'utilisateur : avant-match, vidéos, phases finales et tableaux, alertes de match, photo des footballeurs).
  Méthodes `spAvVals`, `spVidVals`, `spCpOpen`, `spCpVals`, `spCpDays`, `spAlVals`, `spAlAsk`, `spAlToggle`, `spAlerts`, `spAlFire` (avant « Écouter « Le point » »).
  - Avant-match (onglet Match d'un match à venir, `data-sp-av`) : pronostic (`data-sp-prob`), forme sur 5 matchs (`data-sp-form`), face-à-face
    (`data-sp-h2h`), absents (`data-sp-inj`), joueurs à suivre (`data-sp-lead`, touchés = page du joueur). Sans spoiler : forme et face-à-face
    masqués jusqu'à « Afficher les résultats » (`spAvRv`).
  - Onglet « Vidéos · N » (`data-sp-vid`) quand ESPN en a : vignette, durée, lecture dans la page (`<video playsinline>`, état `spVid`). Titres en
    anglais. Sans spoiler : masqué jusqu'à « Afficher quand même ». La fiche charge le résumé dès l'ouverture d'un match commencé ou terminé.
  - Page d'une compétition (`spNav` `{ k: 'cp', lg }`, `data-sp-cp`) : Tours (coupes : étapes en pastilles, confrontations `data-sp-tie`, phase de
    ligue ou de groupes en liste par jour), Playoffs (`data-sp-series`, tours `data-sp-round`), Calendrier (mois ‹ ›, « Mes équipes », « Ce mois-ci »).
    Accès : bouton « Calendrier et phases » du classement (`data-sp-cp-open`), pastille « Compétition » de l'onglet d'une ligue dans la section Sport
    (`data-sp-cp-home`), compétitions de la page d'une équipe (`data-sp-tmcps`). Sans spoiler : « Afficher les résultats » pour la page (`spCpRv`).
  - Alertes de match (Profil → Sport, `data-sp-alsw`, réglage `carnet-sport-v1.al = { on, ko, goal, end }`) : coup d'envoi, buts (pas en NBA),
    fin du match, équipes suivies seulement. Détectées à chaque rafraîchissement des scores en comparant avec `carnet-sport-alertes-v1` (dernier
    état vu, aussi après une réouverture si moins de 3 h). App à l'écran = toast ; en arrière-plan = notification du système si autorisée
    (`Notification.requestPermission` au geste, `showNotification` du service worker). `sw.js` : `notificationclick` ouvre la fiche du match
    (message `carnet-sp-open` à la page, sinon `?sp=clé`). Sans spoiler : pas de score dans les alertes. **Rien n'arrive quand l'app est fermée** :
    il faudrait le serveur de notifications (Worker Cloudflare, voir « Prochaines tâches »).
  - Page d'un joueur de football : photo Wikipédia recadrée (`photoSt`), compétitions et nationalités en français, zéros retirés des derniers matchs.
  - Testé (Chromium 375 px, clair, sombre, sans spoiler, vraies données ESPN, Wikipédia simulé ; notifications refusées par Chromium sans écran,
    toast vérifié). Pas encore sur iPhone.
- Sport, étape 7 (v56, demandée par l'utilisateur : accueil « bien plus discret », actus des équipes, meilleurs joueurs, stats avancées, pronostics).
  - Accueil : la section Sport du Flux est remplacée par un ruban d'une ligne (`cnSpRb`, `data-sp-rb`, garde `data-fx-sp` pour le bandeau) :
    « Sport › » puis des puces de score défilantes (`data-sp-rbc` : matchs des équipes suivies, en cours, à venir dans 30 h, finis depuis 24 h ;
    ligues favorites seulement en direct). Réglage Profil « Ruban des scores dans le Flux » (`data-sp-rbsw`, `carnet-sport-v1.rb`).
    Bouton tableau de score dans la barre du haut (`cnSpHd`, `data-sp-hd`, point rouge en direct) : ouvre le hub.
  - Hub Sport (`spNav` `{ k: 'hub' }`, `data-sp-hub`) : l'ancien contenu de la section (onglets, cartes en grille de 2 colonnes, pastilles), plus
    « Meilleurs joueurs », « Mes pronostics · N pts » et « Actus de mes équipes » (`data-sp-nw` : articles des sources suivies 48 h et actus ESPN
    traduites par `CarnetTraduction`, ouvertes dans le navigateur). Page d'une équipe : « Actus ESPN » (`data-sp-tmnw`).
  - Meilleurs joueurs (`{ k: 'ld', lg }`, `data-sp-ld`) : ligues, catégories, 5 puis tout ; aussi depuis le classement (`data-sp-ld-st`).
  - Pronostics (`{ k: 'pr' }`, `data-sp-pr` ; carte `data-sp-pro` dans l'onglet Match) : score pour le football et le hockey (3 pts exact, 1 bon
    résultat), vainqueur + écart ailleurs. Verrouillé au coup d'envoi, résolu à la fin. Clé `carnet-sport-pronos-v1` (300 au plus, sur l'appareil).
    Le pronostic ESPN de l'avant-match s'appelle « Chances de victoire ».
  - Onglet « Analyse » de la fiche (`data-sp-an`) : courbe des chances de victoire (`data-sp-wp`), carte des tirs du football (`data-sp-pitch`)
    et tirs par quart d'heure (`data-sp-per`), demi-terrains NBA (`data-sp-court`). Titres des vidéos traduits.
  - Sans spoiler : actus ESPN parues après le coup d'envoi masquées (hub et page d'équipe), Analyse masquée, pronostics des matchs masqués hors stats.
  - Testé (Chromium 375 px, clair, sombre, sans spoiler, vraies données ESPN ; traduction Google simulée car refusée en 429 par le conteneur). Pas sur iPhone.
- Sport, refonte de l'accueil (v57, demande de l'utilisateur : le ruban et le bouton de la v56 « ne me plaisent guère » ; choix « B + l'île » parmi
  3 maquettes : A l'île, B les Stories, C l'Affiche). Ruban (`data-sp-rb`), bouton `data-sp-hd` et bandeau du score (`data-sp-live`, `cnSpLive` coupé) retirés.
  Méthodes `spStoList`, `spStoVals`, `spSv…`, `spDark`, `spIlVals` (à la place de `spHdVals` / `spRbVals`) ; CSS dans un `<style>` juste après `carnet-scores.js`.
  - Stories (`cnSpSt`, `data-sp-st`, garde `data-fx-sp`) sous le titre du Flux : rond noir « Sport » (→ page Sport, point rouge s'il y a du direct), puis un rond
    par match (`data-sp-sto` : blason de l'équipe suivie sur disque blanc, nom, score ou heure). Anneau `data-sp-ring` : `live` (dégradé rouge qui tourne),
    `soon` (accent, moins de 18 h), `new` (encre : résultat pas encore vu), `seen` / `later` (trait gris). Vus : clé `carnet-sport-vus-v1` (150 au plus).
  - Visionneuse plein écran (`cnSpSv`, `data-sp-sv`, état `spSv = { keys, i, n }`, z-index 96) : fond aux couleurs ESPN des deux clubs (`spDark` les assombrit ;
    blanc ou gris → bleu nuit), barres de progression, statut, blasons, score (taille selon les chiffres), buteurs et cartons rouges (football) ou meilleurs
    joueurs (NBA…), pronostic, « Fiche du match ». Toucher à droite = suivant (passe seul après 7 s, sauf le dernier), à gauche = précédent, glisser vers
    le bas, ✕ ou geste retour (`edgeBack`) = fermer. Sans spoiler : bouton « Score », pas de buteurs ni de points du pronostic.
  - Île (`cnSpIl`, `data-sp-il`) : pendant un match d'une équipe suivie, le logo de la barre du haut (mobile, `data-sp-il-hide`) devient une capsule noire
    centrée (blasons, score, point rouge, chrono, « +N ») ; toucher = visionneuse sur ce match. Réglage « Score en direct à l'écran » (`live`).
  - Profil : « Stories du sport dans le Flux » (`rb`) et « Ouvrir la page Sport » (`data-sp-pf-hub`).
  - Testé (Chromium 375 px, clair, sombre, sans spoiler, vraies données ESPN, match NBA en direct simulé). Pas encore sur iPhone.
- Rubrique Sport (v58, demande de l'utilisateur : « on ne placera plus le mode sport sur l'écran d'accueil, mais on lui créera sa propre rubrique,
  comme Flux, Podcast »). Le Flux n'a plus rien de Sport (Stories retirées de l'accueil).
  - Onglet « Sport » entre Podcast et Profil (`cnTabs`, grille de 6, `max-width` 600 px ; lentille `--cn-i` jusqu'à 5, largeur 100 % / 6) et point
    rouge `data-sp-tablive` pendant un match en direct (`spLiveN`). Entrée `['sport','Sport']` dans `NAV` et `NAV_ALL` (barre du bureau, rubriques du Menu).
  - Avant, `render` ramenait la vue `sport` (héritée) sur `flux` : la ligne `const view = …` ne le fait plus que pour `brief`.
  - Page (`isSport`, `data-sp-page`, avant le bloc Mémoire) : grand titre « Sport. », Stories des matchs juste dessous (sans le rond « Sport »),
    puis l'ancien hub (onglets, cartes, pastilles, actus). Sans équipe ni ligue : `cnSpPg.empty` (`data-sp-empty`, « Choisir mes équipes »).
    Le hub n'est plus une page de la feuille `cnSpX` : `spHubOpen` ouvre l'onglet. Les autres pages (classement, équipe, agenda…) restent dans la feuille.
  - L'île du score (v57) reste dans la barre du haut, sur tous les onglets (choix de l'utilisateur). Le mini-lecteur « Point sport » rouvre l'onglet.
  - Profil : « Stories du sport dans le Flux » et « Ouvrir la page Sport » retirés (`rb` n'est plus lu).
  - Testé (Chromium 375 px et 1280 px, clair, sombre, sans spoiler, match NBA en direct simulé, geste retour → Flux). Pas encore sur iPhone.
- Sport, étape 8 (v59, demandée par l'utilisateur : « les blocs des matchs, des favoris et ligues de manière face à face, à la sauce Carnet,
  surtout pas de plagiat » ; recherche, comparer, page sur mesure, alertes app fermée). Méthodes juste avant `spHomeVals`.
  - Matchs face à face (`spBlkVals`, `spFaceRow`, `cnSpBk`) : sur la page Sport, sous les Stories, sélecteur Hier / Aujourd'hui / Demain / En direct
    (`data-sp-days`, état `spDay` = -1 | 0 | 1 | 'live') puis un bloc « Mes équipes » (lien Agenda) et un bloc par ligue favorite (lien Classement)
    (`data-sp-blk`). Chaque match en « affiche » (`data-sp-face`) : blason au-dessus d'un nom sur 2 lignes de chaque côté, score ou heure au centre
    (direct en rouge sur pastille teintée), équipe suivie soulignée de l'accent. 6 matchs puis « Voir les N matchs ». F1 et tennis gardent leur
    bloc à eux. Ligues sans match : une ligne (`data-sp-quiet`). Les anciens onglets du hub ne sont plus affichés. `spWin()` : `games` lit de la
    veille 0 h au surlendemain 0 h.
  - Recherche (`spNav` `{ k: 'q' }`, loupe `data-sp-q-open`, `data-sp-q`) : équipes de toutes les compétitions (+ / ✓ pour suivre), ligues (★),
    joueurs (`CarnetScores.search` : API ESPN `apis/search/v2`, cache 10 min ; un footballeur sans ligue connue est lu en `fra.1`) → page du joueur.
  - Comparer (`{ k: 'cmp', m: 'tm'|'pl', a }`, pastille `data-sp-cmp-open`, boutons `data-sp-cmp-go` des pages équipe et joueur) : deux équipes
    (classement de chaque sport, forme sur 5 matchs, face-à-face tiré du calendrier) ou deux joueurs (`athlete`, même compétition pour les deux,
    barres des deux côtés, stats « plus bas = mieux » repérées). Sans spoiler : masqué jusqu'à « Afficher la comparaison ».
  - Page sur mesure (`{ k: 'cu' }`, réglage `data-sp-cu-open`) : ordre et affichage des blocs (Stories, Matchs, Équipes et raccourcis, Actus),
    ordre des ligues, teinte d'une équipe suivie (halo `data-sp-halo` et point du titre). Clé `carnet-sport-v1.pg = { order, hide, tint }`.
  - Alertes même app fermée : Profil → Sport → Alertes → « Même app fermée » (`data-sp-alpush`, `spPush…`). Adresse du serveur = celle du relais
    avec `carnet-alertes` (même sous-domaine), ou `localStorage['carnet-alertes-url']` (tests). Clé `/cle` lue d'avance, puis au geste :
    autorisation, `pushManager.subscribe`, `POST /abonner`. Clé `carnet-sport-push-v1 = { on, ep, cle, sig, at, err }`. Équipes, réglages des
    alertes ou mode sans spoiler changés → nouvel envoi 2 s après (`spPushSync`), et au plus une fois par jour à l'ouverture. « Essayer » appelle
    `/essai`. Pendant ce temps, l'app ne lance plus ses propres notifications (pas de doublon), les toasts restent. Bouton « Guide d'installation »
    (LISEZMOI sur GitHub). `sw.js` : écouteur `push` (`{ title, body, key, tag }` → `showNotification`, clic = fiche du match).
  - Testé (Chromium 375 px et 1280 px, clair, sombre, sans spoiler, vraies données ESPN, match NBA en direct simulé ; serveur d'alertes simulé
    côté app, Worker testé par `essai.mjs` et `wrangler dev`). Pas encore sur iPhone ; l'envoi réel vers Apple n'a pas pu être essayé ici.
- Sport, page « style Carnet » (v64, l'utilisateur trouvait la v63 « fade » : il veut une page charmante, accueillante, « cet effet
  satisfaisant », qui rivalise avec les meilleures applications, sans strass ni paillettes). Même contenu et mêmes méthodes que la v63 ;
  le `<style>` « Sport v63 » est remplacé par le `<style>` « Sport v64 » (même place). Pas de copie d'une autre application.
  - En-tête (`cnSpHd`, `data-sp-hd`) comme Flux : salutation avec l'heure (`hello`, « Bonsoir. Nous sommes lundi 14 décembre, il est 21 h 10. »),
    grand titre centré « Votre sport. » (point dans la teinte de la page), phrase (`lead` : « Vos 6 équipes, leurs matchs et ce qu'ils
    changent. 2 matchs en direct, 1 plus tard. », « Sans spoiler. » en mode sans spoiler), pastilles de verre (`data-lg-pill="g"`)
    Rechercher, Calendrier (agenda) et « ··· » (même menu, centré). Fond doux (`data-sp-mesh`, trois taches qui dérivent lentement) aux
    couleurs `m1` / `m2` : la teinte de la page, sinon celles du premier match en tête, sinon celles de vos équipes. L'ancien halo de teinte
    (`data-sp-halo`) est supprimé.
  - L'affiche (`data-sp-top`, `data-sp-lv`) : face-à-face (écusson 58 px, nom, place ou bilan) avec au centre le grand score (taille selon
    le nombre de chiffres, `scL`), l'heure avant le match (`tm`) ou « Masqué » ; éclairée en haut par les couleurs des deux clubs (`--ca` /
    `--cb`, `spTint` écarte les couleurs presque blanches ou noires) ; « L'enjeu », le compte à rebours et les buteurs dans un encart.
    Plusieurs matchs : carrousel à glisser (`data-multi="true"`, aimanté) avec points (`data-sp-dot`, mis à jour au défilement dans
    `spLvFx`) ; sur ordinateur, deux colonnes. Le cadre rouge du but s'appelle `spGoalRing` (le nom `spFlash` est déjà pris par la v51).
  - « Vos équipes » : une tuile par équipe (`data-sp-wg`, 2 colonnes, 3 dès 640 px, 4 dès 1100 px), teintée de la couleur du club (`tc`),
    pastille « Direct », phrase du match et place ; tuile en pointillés « Ajouter une équipe ou une ligue ».
  - « À lire » : la grande photo revient en tête (`lead`, première actu avec image), puis les autres avec vignette.
  - « Matchs » : contrôle segmenté à curseur qui glisse (`data-sp-days-th`, `--i` / `--n` donnés par `spDayVals`).
  - Titres de section terminés par un point (« Vos équipes. »), relief chaud (`--sp-sh`), rayons 22-26 px, rebond au toucher (ressort
    `--sp-sp`), entrée de la page en cascade et écussons qui apparaissent (`spLvFx`, seulement en arrivant sur Sport). « Réduire les
    animations » : rien ne bouge (fond fixe, pas de rebond, cadre du but sans mouvement).
  - Testé (Chromium 375 px et 1280 px, clair, sombre, sans spoiler, animations réduites ; vraies données ESPN du 13 décembre, match NBA et
    OL–OM en direct simulés, but simulé, coup d'envoi dans 20 min simulé, match terminé simulé). Pas encore sur iPhone.
- Sport, page sobre (v63, l'utilisateur trouvait qu'il manquait « l'effet The Athletic » — chaque score arrive avec ce qu'il veut dire — et
  « le côté Apple » : sobriété, compréhension immédiate du produit). Maquettes validées puis construites. Remplace la bande sombre des v61-v62 :
  `spUneVals`, `spProg`, `spSoirZap`, `spCountUp`, `spSoirPlay`, `spSoirGoal`, `spSoirFx`, `spSoirVals`, `spTmCards`, `spHalo`, `spStage`,
  `cnSpSoir` et le `<style>` « Sport v61 » sont supprimés (remplacés par le `<style>` « Sport v63 », même place). Nouvelles méthodes juste
  avant `spHomeVals` : `spOrd`, `spPts`, `spNm`, `spVs`, `spDayW`, `spTable`, `spEnjeu`, `spScorers`, `spLiveTbl`, `spTmGames`, `spTmVals`,
  `spLvCard`, `spTopVals`, `spHdVals`, `spLvFx` (gardées : `spCdTxt`, `spTxt`).
  - Règles : fonds clairs, cartes pleines sans ombre (`--sp-card` #fffefb, #1C1C1E en sombre, rayon 16), filets fins ; la couleur ne sert
    qu'au direct (`--sp-live`, rouge) et aux écussons ; liens dans l'accent. Plus de halo, d'entrée en scène, de zapping ni de couleur du vainqueur.
  - Ordre par défaut (`spPg`) : Stories (masquées), En direct, Vos équipes, À lire, Matchs. Libellés de Personnaliser revus.
  - En-tête (`cnSpHd`, `data-sp-hd`) : date en surtitre (+ « Sans spoiler »), grand titre « Sport. », recherche et menu « ··· »
    (`state.spMore`, `data-sp-more`) qui range les outils : Agenda, Classements, Pronostics, Meilleurs joueurs, Comparer, Point sport,
    Équipes et ligues suivies, Personnaliser. La liste « Explorer » disparaît.
  - En tête (`cnSpTop`, `data-sp-top`, `data-sp-lv`) : les matchs en direct de vos équipes et ceux qui commencent dans l'heure (titre
    « En direct », « En ce moment » ou « Dans l'heure »), sinon le prochain match dans les 7 jours (« Prochain match »). Équipes l'une sous
    l'autre, score à droite (le perdant en gris) ; avant le match, place et points (football) ou bilan (basket, hockey). Dessous :
    « L'enjeu » / « À savoir » (`spEnjeu`), le compte à rebours dans l'heure, les buteurs (`spScorers`). Masquable (clé `pg.hide.une`).
  - `spEnjeu`, calculé seulement à partir d'ESPN, jamais en mode sans spoiler ni après le match : football, avant le match (7 jours au plus)
    « 4 points séparent les deux clubs. Une victoire ramènerait Lyon à 1 point de Marseille. » ; pendant, le classement si le score ne bouge
    plus (3 pts la victoire, départage à la différence de buts) ; basket et hockey : bilan du visiteur à l'extérieur et de l'hôte à domicile
    (nouveaux champs `rh` / `ra` de `carnet-scores.js`, tirés des `records` ESPN).
  - Quand ça marque (`_spGoal`, noté par `spGames`) : la ligne du haut devient « But · Gouiri · 35' » pendant 90 s (le dernier but de la
    liste seulement si elle compte autant de buts que le score, sinon le nom du club), le chiffre roule et la carte s'entoure de rouge
    2,4 s (`spLvFx`, appelée dans `componentDidUpdate`, comme le compte à rebours `_spCdI`). Animations réduites : le cadre sans mouvement.
    Le bandeau du direct revient en haut quand la carte du direct sort de l'écran (`spLivePos`, `state.spSoirOut`).
  - « Vos équipes » (`cnSpTm`, `data-sp-teams`, rangées `data-sp-tmr`) : une rangée par équipe ; ligne 1 le match qui compte, en toutes
    lettres (« En direct contre Marseille · 63' », « Hier, victoire 2–0 contre Paris FC », « Mardi à 2 h, à Chicago » : la ville pour les
    sports américains) ; ligne 2 la place (« 1er de Ligue 1 · 8 pts d'avance », « 2e de l'Est · 16 victoires, 8 défaites »), jamais en mode
    sans spoiler. Lien « Calendrier » (agenda) ; dernière rangée « Ajouter une équipe ou une ligue ».
  - « À lire » : 4 titres (8 avec « Plus », `state.spNwAll`), vignette à droite, plus de grande image en tête.
  - « Matchs » : jours en contrôle segmenté, blocs de ligue en cartes avec petit titre en capitales ; « Mes équipes » s'appelle « Vos matchs »
    et ne répète pas les matchs déjà en tête.
  - Fiche du match : en-tête clair (plus de scène sombre), place sous le nom (football), pastille rouge du direct, onglets en contrôle
    segmenté ; onglet Match : « L'enjeu » puis « Classement en direct » (`spLiveTbl` : haut du tableau et voisins des deux clubs, ▲ ▼,
    « Si le score ne bouge plus. » ; lien « Complet » vers l'onglet Classement). Page équipe : en-tête clair et centré, forme en vert/rouge/gris.
  - Testé (Chromium 375 px et 1280 px, clair, sombre, sans spoiler ; vraies données ESPN du 13 décembre, match NBA et OL–OM en direct
    simulés, but simulé, coup d'envoi dans 20 min simulé, match terminé simulé). Pas encore sur iPhone.
- Sport, « bande vivante » (v62, demande de l'utilisateur : « tu peux encore me faire bondir de mon canapé »). Même mise en page que la v61 ;
  la bande « Soir de match » bouge. Méthodes `spCdTxt`, `spSoirZap`, `spTxt`, `spCountUp`, `spSoirPlay`, `spSoirGoal`, `spSoirFx` juste avant
  `spSoirVals`, et `spHalo` juste avant `spStage` ; CSS ajouté à la fin du `<style>` « Sport v61 ».
  - Animations jouées hors de React : `spSoirFx` (appelée dans `componentDidUpdate`, dans un try) pose des attributs que React ne gère pas
    (`data-in`, `data-goal`, `data-goal-t`) et utilise `el.animate`. Les chiffres sont changés par `spTxt`, qui écrit le `nodeValue` du
    nœud texte (les `{{ }}` sont rendus dans un `<span class="sc-interp">`) : ne jamais remplacer le `textContent` d'un élément de React.
  - Entrée en scène (dans les 8 s après l'arrivée sur Sport) : halo qui s'ouvre, écussons qui glissent, score net à partir d'un flou,
    chiffres qui comptent de 0. Halo : couleurs animables (`@property --ca/--cb/--wa/--wb`), il respire pendant un direct, se resserre avant
    le match, penche vers le vainqueur après (`data-win`). `spHalo` prend la couleur ESPN, sinon `alternateColor` (nouveau champ `alt` de
    `carnet-scores.js`) quand elle est presque blanche ou noire.
  - Zapping : toucher une petite carte de « Mes équipes » la met à l'affiche (`state.spSoirK`), avec la même entrée en plus court.
  - But : à chaque rafraîchissement, `spGames` note dans `this._spGoal[clé]` le camp qui a marqué ; si ce match est à l'affiche (moins de
    20 s), le chiffre roule, une onde part de l'écusson (`spGoalRing`), le halo grandit du côté du buteur et « But · Lyon » (« Ça marque »
    hors foot et hockey) remplace la ligne du haut pendant 6,5 s (`aria-live`). Jamais en mode sans spoiler. Animations réduites :
    seulement le texte, sans mouvement.
  - Compte à rebours à la seconde dans l'heure qui précède (« Coup d'envoi dans 12:34 », `data-sp-soir-cd`, minuterie `_spCdI`).
  - Bandeau du direct (`cnSpIl`) : sur la page Sport, il revient dans la barre du haut dès que le match phare est sorti de l'écran
    (`state.spSoirOut`, calculé dans `spLivePos`), et montre ce match-là en premier.
  - Testé (Chromium 375 px et 1280 px, clair, sombre, sans spoiler, animations réduites ; vraies données ESPN, but simulé sur un match de
    Ligue 1, coup d'envoi simulé dans 20 min, match terminé simulé). Pas encore sur iPhone.
- Sport, « Soir de match » + « Journal » (v61, l'utilisateur a jugé la v60 « bof » ; trois maquettes proposées, il a choisi le mélange C + A).
  Remplace l'interface de la page Sport de la v60 (le `<style>` v60 est remplacé par celui « Sport v61 », même place). Logique inchangée.
  - Règles : chaque match n'apparaît qu'une fois sur la page ; plus de dégradés ni de voiles de couleur sur les rangées (la couleur vient des
    blasons) ; un seul point coloré, celui de « Sport. ».
  - Bande « Soir de match » en tête (`spSoirVals`, `cnSpSoir`, `data-sp-soir`, `order:-1`, juste avant `spTmCards`) : panneau sombre (#0E0E10,
    #161618 en sombre) qui contient l'en-tête (date, « Sport. », recherche, personnaliser), le match phare de vos équipes (premier carton de
    `spUneVals` : direct, sinon à venir dans 36 h, sinon terminé depuis 20 h) en grands chiffres fins (graisse 300), halo flou aux couleurs ESPN
    des deux clubs (`--ca`, `--cb`), bilan NBA, compte à rebours, barre d'avancement (`spProg` : foot sur 90 min, basket par quart-temps,
    sinon rien), boutons « Suivre le match » / « Avant-match » / « Revoir le match » et nombre d'articles ; puis « Mes équipes » : les autres
    matchs de `spUneVals` en petites cartes (`data-sp-soir-mc`). Sans équipe suivie ou bande masquée : l'ancien en-tête clair (`data-sp-phead`).
    Masquable dans Personnaliser (clé `pg.hide.une`, rangée fixe en tête, sans flèches). Le bandeau du direct (`cnSpIl`) se tait sur la page
    Sport quand la bande est là.
  - Doublons : le jour « Aujourd'hui », `spBlkVals` retire des blocs les matchs déjà dans la bande (le bloc « Mes équipes » disparaît s'il
    est vide) ; pas en « En direct » (vue explicite). Le compte « N matchs aujourd'hui » les inclut.
  - Stories : masquées par défaut (`spPg` : `hide.sto` vaut vrai tant que l'utilisateur ne les rallume pas dans Personnaliser).
  - Style « Journal » pour le reste : titres de section `data-sp-sh` (titre 20 px, lien gris à droite, filet de 1,5 px couleur encre) ;
    jours en onglets soulignés (`data-sp-day`, « En direct » en rouge comme onglet) ; blocs sans cadre, rangées fines face à face
    (`data-sp-face` : blason 28 px, nom, score au centre, statut dessous, filets) ; « Vos équipes » : rangée d'écussons (`data-sp-tmc`) ;
    « Explorer » : liste façon table des matières (`data-sp-tool`, 2 colonnes dès 700 px) ; Actus inchangées sur le fond.
  - Fiche du match (`data-sp-mthd`) et page équipe (`data-sp-tmban`) : même scène sombre avec halo (`spStage`), score en chiffres fins,
    plus de blasons en filigrane.
- Sport, refonte de l'interface (v60, demande de l'utilisateur : « logique à garder, interface qui mérite beaucoup plus de finesse », élégant,
  cohérent, simple, pour rivaliser avec les applications de sport). Logique inchangée ; méthodes `spTmColor`, `spHex`, `spStT`, `spCount`,
  `spUneVals`, `spTmCards` juste avant `spHomeVals` ; CSS dans un `<style>` « Sport, refonte de l'interface (v60) » juste après celui de la v57.
  - Page : date en surtitre, « Sport. », Stories, puis titres de section façon Carnet (`data-sp-h2` : « Matchs. », « Mes équipes. », « Explorer. »,
    « Actus. », point de la couleur choisie).
  - « À la une » (`cnSpUne`, `data-sp-une`, cartons `data-sp-hero`) : un grand carton par match de vos équipes (direct, à venir dans 36 h, fini depuis
    20 h), qui défile à l'horizontale (le suivant dépasse). Fond aux couleurs ESPN des deux clubs coupé en biais (`spDark`), blasons en filigrane
    (`data-sp-wm`), statut (pastille rouge en direct), score ou heure, compte à rebours, nombre d'articles. Sans spoiler : « Score masqué ».
    Nouveau bloc de la page sur mesure : `carnet-sport-v1.pg.order` gagne `une` (rangé après les Stories pour les anciens réglages).
  - Matchs : sélecteur de jour en segments (pastille blanche), « En direct » à droite du titre ; rangées face à face avec un voile très léger des
    couleurs des deux clubs (`--sp-wa` : 9 % en clair, 17 % en sombre), score en deux chiffres (le perdant estompé), équipe suivie cerclée
    de l'accent. 2 colonnes de blocs à partir de 900 px.
  - Mes équipes : cartes aux couleurs du club (`data-sp-tmc`, couleur par `spTmColor` : matchs chargés ou cache `carnet-sport-teams-v1`) avec
    le plus utile du moment (en direct, résultat de moins de 30 h, prochain match, sinon la place) ; carte « Ajouter ». Explorer : tuiles
    (`data-sp-tool` : Agenda, Classements, Pronostics, Meilleurs joueurs, Comparer, Point sport ; mêmes attributs `data-sp-*-open` qu'avant).
  - Actus : la plus récente avec image en grand (`data-sp-nwlead`, côte à côte sur bureau), les autres avec vignette à droite.
  - Fiche de match : en-tête aux couleurs des deux clubs (`data-sp-mthd`), onglets en segments blancs. Page d'une équipe : bandeau aux couleurs
    du club (`data-sp-tmban`) avec la forme des 5 derniers matchs (`data-sp-tmform`, masquée sans spoiler). Les feuilles Sport ont enfin une
    marge intérieure sur bureau (`bPad` 28 px ; elle était nulle).
  - Testé (Chromium 375 px et 1280 px, clair, sombre, sans spoiler, vraies données ESPN, match NBA en direct simulé ; les logos et images ESPN
    sont simulés dans le conteneur). Pas encore sur iPhone.
- Barre des dossiers fondue dans l'en-tête (v22) : la barre « Tous ⌄ » (`Dossiers · Liste verticale`) colle à `top: 52px` (hauteur
  de l'en-tête sans sa bordure) et prend le même verre, porté par un `::before` qui, sur bureau (≥ 768 px), déborde de la colonne sur toute la largeur (v23 ;
  `html`/`body` sont en `overflow-x: clip`, donc pas de défilement horizontal). Une fois collée (`data-stuck`, lu de `cnRailStuck`),
  la bordure de l'en-tête disparaît et le verre déborde de 18 px en s'effaçant (flou progressif, pas de trait ni d'ombre).
  Liste ouverte : verre plus dense (`--gl-sheet`). Bloc `<style>` juste après celui du Glassmorphisme.
- Couleurs (v24) : en sombre, l'accent de la palette Électrique est le jaune #FFC531 de Carnet App v18 (à la place du vert
  citron #B8E66A) ; jeton `--cn-jaune`, qui colore aussi les noms de dossiers du gestionnaire « Dossiers et sources »
  (`[data-mg-folder]`, sombre seulement). En clair, le blanc est adouci en papier chaud (`:root[data-fx]` : fond #f4f2ee,
  surfaces #faf9f6, traits et panneaux accordés). Le point bleu du titre « Vos flux d'information. » (`--fx-dot`) n'a pas changé.
- Profil fixé (v24) : la feuille Profil n'accepte que le défilement vertical (`touch-action: pan-y`, `overflow: clip` sur la
  feuille, `overflow-x: hidden` sur sa zone qui défile). Bloc `<style>` « Profil fixé à l'écran ».
- Logo « Pastille » (v13, choisi par l'utilisateur parmi 3 prototypes sur le canevas https://claude.ai/artifact/HhJAwkDkWwBjw3sK65wC41) :
  rond plein avec un « c » évidé et un point d'accent dans son ouverture, puis « carnet. » en minuscules d'un trait de 26 unités aux
  bouts ronds (tracé à la main, pas de police). SVG en ligne marqué `data-carnet-logo` aux 4 endroits où « Carnet. » était écrit
  (feuille Menu, barre du haut bureau et mobile, en-tête de l'onboarding) : `currentColor` pour le rond et le mot, `var(--bg)` pour
  le « c », `var(--acc)` pour les points (ils suivent la palette). Le fil d'Ariane (« Carnet. › … ») reste en texte.
  Icônes (`icons/*.png`, plein cadre #1D1D1F, point #365CF5) : régénérées par un script Swift/CoreGraphics (géométrie dans une boîte
  de 200 : « c » centre 99,5/100, r 44, trait 30 ; point 145,5/100, r 14), le dessin tient dans la zone sûre des icônes maskable.
  Sur iPhone, l'icône d'écran d'accueil ne change qu'après réinstallation de l'app.
- **Le moteur exécute deux fois les scripts du `<helmet>`.** Un module qui garde un état ou des abonnés doit
  vérifier qu'il n'existe pas déjà (`if (window.CarnetVoix) return;`), sinon l'interface reste abonnée à une
  instance que plus rien ne pilote.
- Lecture à voix haute (`carnet-voix.js` + méthodes `vx…` dans `index.html`) :
  - Boutons « Écouter » : vue article (à côté de « Résumer »), en-tête du résumé, pied du Brief (casque).
  - Mini-lecteur fixe (`cnVx`, `vxVals`) au-dessus des onglets : lecture/pause, paragraphe précédent/suivant,
    vitesse, arrêt. Toucher le titre rouvre l'article ou le Brief. Le toast et le bouton « haut » remontent.
  - Le paragraphe lu est surligné et suivi au défilement : attribut `data-vx` (`t`, `b<i>` = index des blocs
    affichés, `s<i>` = points du résumé, `f<id>` = sujets du Brief), `vxFollow()`.
  - Texte complet pas encore chargé : on lit le titre tout de suite (iOS exige que le premier son parte d'un
    geste), la lecture attend (`hold`) et `loadFull` appelle `vxGot(id)` qui ajoute la suite (`CarnetVoix.extend`).
  - Profil : voix (françaises, triées : premium > améliorée > standard, voix fantaisie en dernier), vitesse
    (0,8× à 1,5×), « Essayer ». Clé `carnet-tts-v1` = `{ voice: voiceURI, rate }`, propre à chaque appareil.
  - Moteur « iPhone » : la lecture s'arrête écran verrouillé ou app en arrière-plan (pause automatique) et se tait
    en mode silencieux sur le haut-parleur.
  - Moteur Kokoro (choisi par l'utilisateur, v10). Préférence `carnet-tts-v1.engine = 'kokoro'` ; le modèle est
    téléchargé une fois depuis le Profil (`carnet-kokoro-v1.dl`), puis rechargé dans le worker 6 s après chaque
    ouverture. Sur l'iPhone de l'utilisateur : environ 0,5× la vitesse de lecture (WebGPU s'est bloqué), d'où :
    - Préparation à l'avance (`vxAuto`, relancée quand l'état change) : article ouvert et son résumé (priorité 1),
      brief du jour et résumés récents (2), 5 derniers « À lire plus tard » (3, texte de `carnet-offline-v1`).
      L'écoute en cours a la priorité 0. Rien ne se calcule quand Carnet n'est pas à l'écran.
    - Les lectures sont décrites par `vxArtQ`, `vxSumQ` et `vxBriefQ`. Les morceaux préparés sont exactement ceux
      que lira `CarnetVoix` (`CarnetVoix.chunks`) : la clé de cache est le texte du morceau (`CarnetKokoro.keyOf`).
    - Repères : « Écouter · 40 % » ou « · prêt » (`vxReady`), pastille en % ou ✓ sur le casque du Brief, mini-lecteur
      « préparation de la voix… » quand un morceau n'est pas prêt.
    - Relais Piper (v11) : un morceau pas encore préparé par Kokoro est calculé par Piper (`CarnetKokoro.quick`) et
      lu tout de suite ; le suivant est calculé d'avance, et Kokoro saute ces deux morceaux pour prendre de l'avance.
      Mini-lecteur « · voix rapide » pendant le relais. Les morceaux Piper restent en mémoire (40 au plus).
    - Les deux voix sont calculées directement à la vitesse choisie (Kokoro `speed`, Piper `length_scale`) : la clé
      de cache contient la vitesse (`k2|ff_siwis|r1.2|…`), changer de vitesse fait recalculer. Les clés `k1|` (v10)
      sont effacées au démarrage.
    - Lecture par un `<audio>` déverrouillé dans le geste (silence joué tout de suite), pause en milieu de phrase,
      `playbackRate` = vitesse choisie ÷ vitesse de calcul du morceau, Media Session pour l'écran verrouillé.
    - Le bouton « Télécharger » du Profil charge Kokoro et Piper (≈ 170 Mo) ; si Kokoro était déjà téléchargé,
      Piper se télécharge seul à l'ouverture suivante (accord de l'utilisateur, 2026-12-01).
  - Repli : tant que le modèle n'est pas téléchargé, ou en cas d'erreur, la voix de l'appareil est utilisée.
- Veilles (2026-12-02) : `vArts(v)` filtre et note les articles (mot-clé dans le titre = 3, dans le texte = 1). Les motifs
  passent par `vPats` / `vNorm`, qui ignorent casse **et accents** (Mbappe = Mbappé) ; les textes d'article normalisés
  sont mis en cache dans `a._vz` / `a._vt`. `v.scope` = **sources surveillées** (toutes, ou un dossier), pas un dossier
  de rangement : le libellé dit « Sources surveillées ». « À partir de » (`type`) a été retiré du formulaire de création
  (il ne servait qu'à l'étiquette ; les nouvelles veilles valent `type: 'Sujet'`). Le formulaire montre les 3 premiers
  articles trouvés (`vFormPrev`) ; ✕ les met dans `form.rm`, recopié dans `removed` à la création.
- Page d'une veille (v26) : la « Synthèse évolutive » a été retirée (trop de place) ; la « Chronologie » (cartes des articles) suit
  la courbe d'activité, puis viennent « Associer un article » / règle, mots-clés, sources, historique.
  - Ordre des cartes de la page Veilles : bouton « Réorganiser » / « Terminé » à côté des onglets d'état (`data-v-ord`, état `vOrd`),
    poignée `data-v-grip` sur chaque carte (`data-vk` = id), glisser-déposer par pointeurs (`vDdStart`, `vDdMove`, `vDdEnd` juste avant
    `vDetailX`, état `vDd`, fantôme cloné dans `egHost()`). L'ordre est celui du tableau `state.veilles` (donc enregistré dans `carnet-user-v2`).
    Pendant ce mode, toucher une carte ne l'ouvre pas et le geste retour est bloqué sur la page Veilles.
    (L'utilisateur ne veut pas changer les illustrations des cartes : il voulait seulement leur ordre.)
  - Retour glissant depuis une veille : `edgeBack` ramène à l'accueil des Veilles (avant, `goBack` renvoyait au Brief).
- Dans les tests en JS, `.click()` ne déclenche pas les boutons du moteur : cliquer avec l'outil `computer`.

## Tester en local

- Serveur : `python3 -m http.server 8765 --bind 127.0.0.1 --directory ~/carnet-pwa`.
  Utiliser la configuration `carnet-pwa` de `.claude/launch.json` avec l'outil d'aperçu.
- Le service worker sert l'ancienne version en cache. Avant de tester, le désinscrire et vider les caches
  dans la page.
- Tester au format iPhone (375 × 812).
- Les erreurs CORS en console sont normales : le moteur bascule sur ses proxys.
- Gestes tactiles : on peut les simuler en JS avec `new Touch(...)` et `TouchEvent` (touchstart, touchmove,
  touchend).

## Mettre en ligne

1. Incrémenter `VERSION` dans `sw.js` **et** `window.CN_BUILD` dans le script d'enregistrement en tête d'`index.html` (même numéro).
   Le bas du Profil affiche « Carnet vN · cache vN » : si les deux diffèrent sur l'iPhone, il a une copie périmée.
2. `git commit` puis `git push origin main`. GitHub Pages republie en une minute environ.
3. Vérifier que `sw.js` en ligne affiche la nouvelle version.
4. Sur l'iPhone : fermer l'app complètement et la rouvrir (une ou deux fois).

## Historique

- v1 : PWA du prototype v19.
- v2 : revue mobile faite dans Design (onglets en bas, rail des dossiers collé, retour en haut, Profil,
  Brief du jour, reprendre la lecture).
- v3 : balayage de retour tactile. L'historique ne restaure plus le scroll (`scrollRestoration = manual`).
  Les sauts de page n'ont pas été reproduits dans Chrome : attendre une description précise de l'utilisateur.
- v4 : ligne « Clé Groq » dans le Profil.
- v6 : bandes de fond alternées entre les tranches du flux.
- v5 : modèle Groq `openai/gpt-oss-120b`, l'ancien `llama-3.3-70b-versatile` n'existant plus.
- v7 : lecture à voix haute (articles, résumés, Brief du jour), mini-lecteur, réglages voix et vitesse.
- v11 : relais rapide Piper quand Kokoro n'est pas prêt ; voix calculées à la vitesse choisie.
- v10 : Kokoro dans Carnet (worker, file par priorité, audio gardé sur l'appareil, préparation à l'avance,
  repères « prêt », réglages dans le Profil).
- v9 : Kokoro en WebGPU sur la page d'essai, module espeak réutilisé entre les phrases.
- v14 : deuxième passage dans Design, fusionné à la main (`git merge-file` à 3 voies, base = index.html de la v2) :
  liste verticale des dossiers (`fdVals`), page Veilles avec guide « première veille », exclusions et score, nouveau
  geste de retour partagé, verrou du zoom, Podcast (genres sport). La purge `carnet-veilles-purge-v2` de Design effaçait
  toutes les veilles : limitée aux veilles d'exemple (`from: 'demo'`, ids `v1`–`v3`). Pour un prochain export, refaire
  la fusion avec pour base l'`index.html` de ce commit v14.
- v12 : chrome en verre. v13 : logo Pastille.
- v27 : affichage Grille du flux plus aéré sur bureau (≥ 900 px, 3 colonnes) : `fxGap` = clamp(44px,4.4vw,64px) entre rangées, clamp(32px,3vw,44px) entre colonnes ; mobile et tablette inchangés.
- v28 : barre d'onglets du bas en « Liquid Glass » (capsule flottante, reflets, lentille qui glisse, réfraction sur Chromium).
- v29 : barre du haut en « Liquid Glass » sur mobile (capsule flottante au-dessus d'un voile flouté).
- v30 : mini-lecteur en « Liquid Glass ».
- v31 : bouton « revenir en haut » en « Liquid Glass ».
- v32 : toast en « Liquid Glass » (verre clair, texte en encre, icône dans l'accent).
- v33 : menus en « Liquid Glass » (réglages de lecture, feuille Menu) ; le menu des réglages floute enfin l'article derrière lui.
- v34 : feuilles Brief et Profil en « Liquid Glass » (anneau et ombres internes).
- v35 : barre des dossiers en « Liquid Glass » sur mobile (capsule, panneau arrondi quand la liste est ouverte).
- v36 : cartes du flux en « tuiles de verre » (Liste, Cartes, Grille, article vedette ; voile, anneau, relief, sans flou).
- v60 : Sport, refonte de l'interface — « À la une » aux couleurs des clubs, matchs plus fins, cartes « Mes équipes », tuiles « Explorer », actus éditoriales, en-têtes colorés de la fiche de match et de la page d'équipe.
- v64 : Sport, page « style Carnet » — en-tête comme Flux (« Votre sport. », salutation, pastilles de verre) sur un fond doux aux couleurs de vos clubs, affiche du match en face-à-face éclairée par les deux couleurs (carrousel s'il y en a plusieurs), vos équipes en tuiles, grande photo en tête d'À lire, rebond au toucher et entrée en cascade.
- v63 : Sport, page sobre — en tête le direct ou le prochain match avec « L'enjeu » (ce que le score change au classement), vos équipes en une phrase chacune, À lire, Matchs ; outils rangés dans « ··· » ; fiche du match claire avec classement en direct.
- v62 : Sport, bande vivante — entrée en scène, halo qui respire, « But · Lyon » avec onde autour de l'écusson, zapping entre vos matchs, compte à rebours à la seconde, mini-score qui revient en haut, couleur du vainqueur.
- v61 : Sport, bande « Soir de match » (match phare en grands chiffres, halo aux couleurs des clubs, autres matchs de vos équipes) et reste de la page en style « Journal » (onglets soulignés, rangées fines, écussons, Explorer en liste) ; chaque match une seule fois.
- v59 : Sport, étape 8 — matchs face à face par blocs (Mes équipes, ligues favorites) avec Hier / Aujourd'hui / Demain / En direct, recherche, comparer deux équipes ou deux joueurs, page Sport sur mesure, alertes même app fermée (Worker `alertes/`).
- v58 : Sport devient une rubrique (onglet du bas, page Sport avec ses Stories) ; plus rien de Sport sur l'accueil du Flux.
- v57 : Sport sur l'accueil refait : Stories des matchs, visionneuse plein écran aux couleurs des clubs, île du score dans la barre du haut.
- v56 : Sport, étape 7 — accueil discret (ruban des scores, bouton Sport en haut, hub Sport), actus des équipes, meilleurs joueurs, onglet Analyse, mes pronostics.
- v55 : Sport, étape 6 — avant-match (pronostic, forme, face-à-face, absents), vidéos des temps forts, page d'une compétition (tours, playoffs, calendrier), alertes de match, photo des footballeurs.
- v54 : Sport, étape 5 — agenda des matchs avec ajout au calendrier (.ics), page d'un joueur, rugby, NFL, NHL, Formule 1 et tennis, « Point sport » à écouter.
- v53 : Sport, étape 4 — fiche de match complète (Direct, Joueurs / Compos, stats d'équipe), coupes d'Europe et nationales, Ligue 2, ligues favorites dans la section Sport, veille d'une équipe, bandeau du score discret sous la barre du haut.
- v52 : Sport, étape 3 — section Sport sur l'écran d'accueil (sortie du Brief), classements, page d'une équipe, sans spoiler dans le Flux, écouter « Le point ».
- v51 : Sport, étape 2 — pastille du score en direct, actualisation toutes les 30 s, « Le point » IA dans la fiche, onglet Score de l'Intercalaire.
- v50 : scores ESPN avec repli par le relais de Carnet ; cause de l'erreur affichée sous « Scores indisponibles ».
- v49 : Sport — équipes suivies (Profil), « Cette nuit » dans le Brief, fiche de match (Match, Fil), mode sans spoiler ; scores ESPN (`carnet-scores.js`).
- v48 : barre d'outils de l'article sans capsule de verre (retour à la barre pleine largeur de la v33).
- v47 : effet de verre retiré de toutes les cartes d'articles (Flux, Brief, Mémoire, « Article suivant ») et de leurs vignettes.
- v46 : Intercalaire (Météo, Phrase, Chiffre, Histoire du jour) en « Liquid Glass », placé en haut du Brief du jour.
- v45 : Premiers pas en « Liquid Glass » et rouvrables depuis le Profil (« Refaire les premiers pas », choix actuels repris, Annuler).
- v44 : page Flux en « Liquid Glass » (recherche, filtres, choix d'affichage, boutons des cartes, pastilles du Tamis, anneau des vignettes).
- v43 : contenu du Menu en « Liquid Glass » (raccourcis, rubriques et réglages en groupes de verre, pastilles).
- v42 : contenu du Brief en « Liquid Glass » (articles en tuiles de verre, vignettes, boutons du pied).
- v41 : contenu du Profil en « Liquid Glass » (réglages segmentés, boutons, heure du brief, carte du mini-jeu).
- v40 : page Mémoire en « Liquid Glass » (onglets, éléments gardés en tuiles de verre, petits boutons en pastilles).
- v39 : page Podcast en « Liquid Glass » (onglets, pastilles, pochettes, lecteur en verre remonté au-dessus des onglets).
- v38 : page Veilles en « Liquid Glass » (onglets segmentés, pastilles, champs, panneaux ; illustrations inchangées, avec anneau et ombre).
- v37 : vue article en « Liquid Glass » (barre d'outils en capsule flottante avec progression intégrée, pastilles et carte « Article suivant » en relief).
- v19 : Tamis complet : mémoire « déjà lu » 14 jours, mini-jeu « Même histoire ? », bouton Séparer, arbitre IA Groq.
- v18 : le relais de Carnet devient le relais par défaut ; « Flux protégés » vide = relais de Carnet.
- v17 : relais des flux (2 déc. 2026). État des relais publics : allorigins hors ligne, Jina exige une clé (401), Feedly ne renvoie
  plus d'en-tête CORS (inutilisable depuis le navigateur), rss2json limite les nouveaux flux ; reste proxy.cors.dev, lent (6 à 20 s) et qui
  commence à répondre 429. Un délai dépassé ne met plus le relais de côté, délai porté à 20 s. Vraie solution : un relais personnel
  (Worker Cloudflare gratuit) réglé dans `ce-custom-proxy`, que `customFetch` essaie en premier.
- v16 : mises à jour fiables. GitHub Pages sert tout avec `max-age=600` : la v15 s'installait avec l'ancien `index.html` resté dans
  le cache HTTP. Le SW installe maintenant avec `cache: 'reload'` et rafraîchit avec `cache: 'no-cache'` ; enregistrement avec
  `updateViaCache: 'none'` + `update()` à chaque ouverture ; la page se recharge seule si une nouvelle version prend la main dans
  les 20 s qui suivent l'ouverture. Version affichée en bas du Profil.
- v15 : anti-doublon « Tamis » (`carnet-tamis.js`) : piles « ×N », éventail des journaux, « Même info chez » dans l'article, section du Profil.
- v8 : page `essai-voix.html` (voix neuronales gratuites sur l'appareil) et correction de la navigation dans `sw.js`.

## Prochaines tâches (validées par l'utilisateur)

**État au 2026-12-01 : notification et pastille mises en pause par l'utilisateur** (il a trouvé `wrangler login`
trop compliqué). Tout est prêt mais non commité :
- `worker/` : le Worker Cloudflare terminé (`src/index.js`, `src/webpush.js` sans dépendance, tests :
  `npm test`). `wrangler.toml` a encore `id = "A_REMPLIR"` pour le KV `SUBS`.
- `worker/.dev.vars` (ignoré par git) : la clé privée VAPID. **Ne pas la perdre ni la commiter.** La clé
  publique est dans `wrangler.toml`.
- `worker/app-push.patch` : les changements de `index.html` et `sw.js` (ligne « Notification du brief »,
  pastille `cnBadge`, `push` / `notificationclick`). Il a été fait sur la v3 : à réappliquer à la main, et
  `VERSION` devra passer en v7. Remplacer `A_REMPLIR` dans `CN_PUSH.url` par l'adresse du Worker.
- Deux essais de `wrangler login` ont échoué (pas de session Cloudflare dans le navigateur, puis un onglet
  périmé). À la reprise, proposer une voie plus simple, par exemple un jeton d'API que l'utilisateur met
  lui-même dans son terminal.

1. **Notification quotidienne « Ton brief est prêt »**, en Web Push.
   - iOS ne l'accepte que pour une app installée sur l'écran d'accueil, iOS 16.4 ou plus.
   - Serveur : un Cloudflare Worker gratuit avec un déclencheur cron. Il stocke les abonnements (KV) et l'heure
     choisie par chaque appareil, signe avec VAPID et envoie à l'heure réglée dans le Profil.
   - L'utilisateur crée lui-même le compte Cloudflare et ne colle jamais de mot de passe ni de clé dans le chat.
   - Côté app :
     - demander l'autorisation au réglage de l'heure (sur iOS, ce doit être un geste de l'utilisateur) ;
     - s'abonner avec `pushManager.subscribe` ;
     - envoyer l'abonnement et l'heure au Worker ;
     - gérer `push` et `notificationclick` dans `sw.js`, le clic ouvrant le brief.
2. **Pastille sur l'icône** : `navigator.setAppBadge(n)`, avec n le nombre d'articles du brief non lus,
   remis à jour à chaque changement. `clearAppBadge()` quand tout est lu.
   Le push pourra aussi mettre la pastille à jour.
