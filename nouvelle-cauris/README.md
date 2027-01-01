# Cauris 2027 (nouvelle version)

Appli de finances personnelles en FCFA, construite à partir du prototype validé en décembre 2026.
C'est une appli web installable (PWA) : sur iPhone, on l'ouvre dans Safari, puis
**Partager › Sur l'écran d'accueil**. Elle s'ouvre ensuite comme une appli, même sans réseau.

## Où sont les données

D'abord sur le téléphone (stockage local de l'appli installée) : Cauris marche sans réseau.
Le dépôt ne contient aucun chiffre personnel : les soldes de départ se saisissent au premier lancement.

**Sauvegarde en ligne (facultative).** Dès qu'il y a du réseau, l'appli envoie ses données à
`api/sync.js`, une fonction Vercel qui les range dans une base Turso. Les données sont chiffrées
sur le téléphone (AES-GCM, clé tirée du code choisi) : la fonction et la base ne voient qu'un bloc illisible.
La base garde aussi les 60 versions précédentes. Sur un iPhone vide, « Récupérer mes données en ligne »
remet tout en place avec le code.

Variables d'environnement Vercel (jamais dans le code) :
- `CAURIS_TURSO_URL` : adresse de la base (`libsql://…`)
- `CAURIS_TURSO_TOKEN` : jeton de la base
- `CAURIS_CODE` : le code choisi, 8 caractères ou plus (le même se saisit une fois sur le téléphone)

Pour garder la main :
- **Sauvegarder** (Réglages) crée un fichier `.json` à envoyer vers Google Drive ou Fichiers.
- **Restaurer** recharge ce fichier, sur le même téléphone ou un autre.
- **Exporter vers Excel** crée un `.xlsx` (opérations, soldes, budget, argent prêté).

## Ce que fait la V1

- Accueil : reste à dépenser (somme réelle des comptes du quotidien : SG, Wave, Orange Money, espèces, Djamo),
  par jour jusqu'à la fin du mois, budget du mois, marge de sécurité, rappels « reste à payer » (jamais saisis seuls),
  opérations du jour.
- Saisie : dépense, revenu, transfert (frais compris), date (aujourd'hui, hier ou autre), besoin ou envie,
  raccourcis tirés de tes dépenses fréquentes, « approvisionner d'abord » si un compte ne suffit pas.
  Chaque opération se modifie ou se supprime.
- Budget par catégorie sur le salaire fixe, alertes à un seuil choisi.
- Analyses dans leur onglet : jour, semaine, mois, épargne du mois, frais, besoins et envies,
  petites dépenses, écarts non justifiés.
- Épargne par enveloppes avec objectifs, dettes (prêt étudiant), argent prêté, liste d'envies (48 h).
- Revue du dimanche : la semaine, puis les soldes de chaque appli comparés à Cauris.
- Code à 4 chiffres à l'ouverture, Face ID en option.
- Rien n'est mis de côté automatiquement, pas de clôture de fin de mois.

## Saisie rapide par lien

`https://ADRESSE/?montant=1500&note=Taxi` ouvre directement une dépense préremplie
(`type=revenu` ou `type=transfert` possibles, `cat=Transport`…).

## Mise en ligne

Fichiers statiques, sans étape de build. Sur Vercel : nouveau projet depuis ce dépôt,
*Root Directory* = `nouvelle-cauris`, *Framework* = Other. Tout hébergeur statique en HTTPS convient.

## Développement

Ouvrir le dossier avec n'importe quel serveur statique, par exemple `npx serve nouvelle-cauris`.
Changer `VERSION` dans `sw.js` à chaque mise à jour pour que les téléphones la reçoivent.
