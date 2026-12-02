# Relais personnel des flux de Carnet

Un petit Worker Cloudflare (offre gratuite, sans carte bancaire) qui lit les flux RSS pour Carnet, à la place
des relais publics qui ferment ou saturent (état du 2 déc. 2026 : seul proxy.cors.dev répond encore, lentement).

Testé en local (`wrangler dev`) : 60 flux sur 60 lus par l'app, refus des autres sites et du réseau local,
réponse 304 quand un flux n'a pas changé.

## Mise en place (une fois, environ 5 minutes, depuis un ordinateur)

1. Créer un compte gratuit sur https://dash.cloudflare.com/sign-up (adresse e-mail et mot de passe, puis le lien reçu par e-mail).
2. Menu de gauche : **Compute (Workers) → Workers & Pages** (selon la version : « Workers et Pages »), bouton **Create**.
3. Choisir **Start with Hello World!** (« Commencer avec Hello World »). Nom : `carnet-relais`. Bouton **Deploy**.
   À la première fois, Cloudflare demande de choisir un sous-domaine `workers.dev` : prendre ce qu'on veut.
4. Bouton **Edit code**. Tout effacer dans l'éditeur, coller tout le contenu de `relais.js`, bouton **Deploy**.
5. Noter l'adresse affichée, du genre `https://carnet-relais.<sous-domaine>.workers.dev`.

## Dans Carnet (sur l'iPhone)

Profil → Raccourcis → **Mes dossiers** → tout en bas, section **Flux protégés** → coller :

    https://carnet-relais.<sous-domaine>.workers.dev/?url={url}

puis **Enregistrer et relancer**. Les flux en erreur sont relus aussitôt.

Pour revenir aux relais publics : vider le champ et enregistrer.

## Bon à savoir

- Le relais ne répond qu'à Carnet (`https://yancey15793-sys.github.io` et l'aperçu local) ; ailleurs, il renvoie 403.
- Offre gratuite : 100 000 requêtes par jour. Carnet en fait quelques centaines.
- Les Échos refuse tous les lecteurs automatiques (y compris ce relais) ; Carnet garde rss2json en secours pour lui.
- Modifier `relais.js` ne change rien en ligne : il faut recoller le code dans Cloudflare et redéployer.
