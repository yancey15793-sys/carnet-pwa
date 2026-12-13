# Alertes de match, même app fermée

Carnet peut vous prévenir du coup d'envoi, des buts et de la fin des matchs de vos équipes, même quand l'app est fermée.
Il faut pour cela un petit serveur gratuit chez Cloudflare (le même compte que le relais des flux). Comptez 5 minutes.

Aucun mot de passe ni aucune clé à copier : le serveur crée lui-même ses clés de notification et les garde chez vous.

## 1. Créer le stockage

1. Tableau de bord Cloudflare → **Storage & Databases** → **KV** → **Create** (ou « Create namespace »).
2. Nom : `carnet-alertes` → **Add** / **Create**.

## 2. Créer le Worker

1. **Compute (Workers)** → **Workers & Pages** → **Create** → **Create Worker** (modèle « Hello World »).
2. Nom : **`carnet-alertes`** (exactement, Carnet cherche cette adresse) → **Deploy**.
3. **Edit code** : tout effacer, coller le contenu de `alertes.js`
   (https://github.com/yancey15793-sys/carnet-pwa/blob/main/alertes/alertes.js, bouton « Copy raw file »), puis **Deploy**.

## 3. Relier le stockage

1. Page du Worker → **Settings** → **Bindings** → **Add** → **KV namespace**.
2. Variable name : **`ALERTES`** (en majuscules) ; KV namespace : `carnet-alertes` → **Deploy** / **Save**.

## 4. Le faire tourner toutes les minutes

1. Page du Worker → **Settings** → **Trigger Events** (ou « Triggers ») → **Add** → **Cron Triggers**.
2. Choisir « Every minute » (expression `* * * * *`) → **Add** / **Save**.

## 5. Dans Carnet (sur l'iPhone, app installée sur l'écran d'accueil)

Profil → Sport → Alertes de match → **Même app fermée** → autoriser les notifications → **Essayer**.

Si Carnet dit « serveur introuvable », vérifier le nom du Worker (`carnet-alertes`) : son adresse doit être
`https://carnet-alertes.<votre sous-domaine>.workers.dev`, avec le même sous-domaine que le relais des flux.

## Bon à savoir

- Le serveur ne répond qu'à Carnet. Il garde les abonnements (jusqu'à 20 appareils), vos équipes suivies et l'état des matchs en cours.
- Il lit les scores d'ESPN seulement autour des matchs de vos équipes (de 6 min avant le coup d'envoi à la fin) ; le programme est relu toutes les heures.
- Offre gratuite : 100 000 requêtes et 1 000 écritures par jour ; les alertes en utilisent quelques dizaines.
- En mode sans spoiler : pas d'alerte de but, et la fin du match arrive sans le score.
- Pour mettre à jour : recoller `alertes.js` dans **Edit code** puis **Deploy** (rien d'autre à refaire).
- Essai local (développement) : `node alertes/essai.mjs` (faux ESPN, faux service de notifications ; `http_ece` pour vérifier le chiffrement).
