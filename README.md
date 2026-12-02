# Merci SOS — v3 (site complet avec comptes)

Site de remerciement pour les donateurs de l'opération « 1 dinar » de SOS Villages d'Enfants Tunisie.
**Prototype hackathon « Code for a Cause » (SOS SUP'COM). Ce n'est pas le site officiel de SOS.** Il remercie, il ne collecte jamais d'argent.

## Ce que fait le site
- **Comptes réels** : inscription / connexion (e-mail + mot de passe), session sécurisée. On retrouve ses dons sur n'importe quel téléphone.
- **Scan du ticket** : lecture OCR dans le navigateur (Tesseract.js). Seuls le montant et l'identifiant du ticket sont envoyés au serveur, qui garde une **empreinte HMAC** : un ticket ne peut être compté **qu'une seule fois sur tout le site**.
- **Choix du don** : stylo, cahier, crayons, livre, cartable, part du bus, ou « SOS choisit ». Le serveur recalcule et vérifie chaque répartition.
- **Cagnottes de groupe** : création, **code à partager** (ex. `SOS-K72ME`), rejoindre depuis un autre téléphone, répartir ensemble.
- **Progression** : chiffres de démonstration (affichés comme tels) + **vrais dons** scannés sur le site.
- Français, arabe (droite à gauche), anglais.

## Architecture (zéro dépendance)
```
server.js     serveur HTTP + API JSON (node:http)
db.js         base SQLite intégrée à Node 22 (node:sqlite)
public/       le site (HTML, CSS, JS, images)
data/         fichier de base de données (créé au démarrage, à ne pas mettre sur GitHub)
```
Aucun `npm install` : il faut seulement **Node.js 22.13 ou plus**.

## Lancer en local
```
node --no-warnings server.js        # puis ouvrir http://localhost:3000
```

## Tests
```
npm test            # tout (21 tests)
npm run test:back   # API : comptes, tickets, répartitions, cagnottes, sécurité
npm run test:front  # lecteur de ticket (parser)
```
Les tests de l'API lancent le vrai serveur sur une base temporaire : vos données ne sont pas touchées.

## API
| Méthode | Route | Rôle |
|---|---|---|
| POST | /api/register | créer un compte (nom, e-mail, mot de passe, avatar) |
| POST | /api/login · /api/logout | connexion / déconnexion |
| GET / PATCH | /api/me | mon profil, mes dons, mes cagnottes |
| POST | /api/donations | enregistrer un ticket (409 si déjà scanné) |
| POST | /api/donations/:id/allocate · /group | répartir un don ou le mettre dans une cagnotte |
| POST | /api/groups · /api/groups/join · /api/groups/:id/allocate · /leave | cagnottes |
| GET | /api/stats · /api/me/impact | progression collective / mon impact |

## Mettre en ligne (Railway — recommandé)
1. Mettre ce dossier sur GitHub (sans le dossier `data/`).
2. railway.com → se connecter avec GitHub → **New Project → Deploy from GitHub repo** → choisir le dépôt.
3. Onglet **Variables** du service :
   - `NODE_ENV` = `production`
   - `SECRET` = une longue phrase aléatoire (sert aux empreintes des tickets)
   - `DB_PATH` = `/data/merci-sos.db`
4. Ajouter un **Volume** au service, monté sur `/data` (la base y est gardée entre les redéploiements).
5. **Settings → Networking → Generate Domain** : l'adresse publique du site.
6. Chaque `git push` redéploie automatiquement.

Railway fournit lui-même la variable `PORT` ; le serveur l'utilise.
Sur Render, un disque persistant demande une offre payante : sans disque, la base est effacée à chaque redéploiement.

## Administration
- Page privée : `/admin.html` (comptes, dernières connexions, tickets, cagnottes, export CSV, suppression).
- Accès : variable `ADMIN_EMAILS` sur Railway, e-mails séparés par des virgules (ex. `edam@exemple.tn,adam@exemple.tn`). Tout autre compte reçoit « Accès réservé ».
- Les mots de passe ne sont jamais affichés ; les tickets n'apparaissent que par leur empreinte.

## Sécurité et données (Q5, Q6)
- Mots de passe hachés avec **scrypt** (sel aléatoire), jamais stockés en clair.
- Session : jeton aléatoire dans un cookie `HttpOnly`, `SameSite=Lax`, `Secure` en production ; seul son hash est en base.
- Protection CSRF (vérification de l'origine), limite de tentatives de connexion, validation de toutes les entrées.
- Gardé : prénom, e-mail, mot de passe haché, avatar, langue, montants, empreintes de tickets, répartitions, cagnottes.
- **Jamais gardé** : photo du ticket, numéro de ticket en clair, données de paiement.
- Limites du prototype : pas encore de « mot de passe oublié » (il faut un service d'envoi d'e-mails), ni de connexion Google.

## Code réutilisé
- [Tesseract.js](https://github.com/naptha/tesseract.js) 5.1.1 (Apache 2.0), chargé depuis jsDelivr.
- Polices Google Fonts : Cairo, Quicksand (OFL).
- Le reste (serveur, API, icônes SVG, animations) est écrit pour ce projet.
