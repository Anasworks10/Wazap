# Wazap

Campagnes WhatsApp + inbox multi-marques, sur Cloudflare Workers + D1 (plan gratuit) et l'API WhatsApp Cloud de Meta (aucun abonnement d'app).

## Fonctions (v1)
- Connexion par mot de passe
- Plusieurs marques : chaque marque a son numéro WhatsApp, son token (chiffré), son template, ses réponses
- Import CSV des clientes (Shopify, YouCan, Excel) avec nettoyage des numéros marocains et fusion des doublons
- Campagnes en brouillon → coût affiché → lancement → envoi automatique par vagues (cron chaque minute), limite 24h respectée, pause de sécurité si Meta renvoie une erreur grave
- Webhook : réponses, statuts (envoyé / reçu / lu / échec), réponse automatique au clic sur un bouton de l'offre, gestion du STOP
- Inbox type WhatsApp avec réponses rapides (fenêtre de 24h respectée)

## Déploiement
1. Cloudflare → Workers & Pages → Create → **Import a repository** → `wazap` → Deploy.
2. Worker `wazap` → Settings → **Variables and Secrets** → ajouter (type *Secret*) :
   - `ADMIN_PASSWORD` : votre mot de passe de connexion (long et unique)
   - `APP_SECRET` : une longue chaîne aléatoire (40+ caractères). Ne jamais la changer après coup (elle chiffre les tokens).
   - `WEBHOOK_VERIFY_TOKEN` : un mot de passe inventé pour Meta
   - `META_APP_SECRET` (recommandé) : App secret de l'app Meta (Paramètres de l'app → Général) pour vérifier que les webhooks viennent bien de Meta
3. Ouvrir `https://wazap.<votre-sous-domaine>.workers.dev`, se connecter, créer la marque (⚙️ Marques).
4. Meta → app → WhatsApp → Configuration → Webhook : URL affichée dans ⚙️ Marques + `WEBHOOK_VERIFY_TOKEN`, s'abonner à **messages**.

La base D1 `wazap-db` est déjà créée et les tables se créent automatiquement au premier lancement.

## Développement local
```
npm install
printf 'APP_SECRET=dev\nADMIN_PASSWORD=test\nWEBHOOK_VERIFY_TOKEN=vt\n' > .dev.vars
npx wrangler dev --local --test-scheduled
```
