# StageTrack

Application web de suivi d'heures de stage, pensée pour un usage quotidien sur iPhone.
HTML, CSS et JavaScript vanilla : aucun framework, aucune compilation, aucun serveur.
Les données restent sur ton appareil (`localStorage`).

## Fonctionnalités

- **Assistant de création de stage** : entreprise, tuteur, dates de début et de fin, horaires de la convention, heures par jour et par semaine.
- **Pointage** : le bouton « Pointer » de l'accueil enregistre l'heure actuelle (arrivée, départ en pause, retour, départ), avec un compteur en direct et l'heure de départ prévue pour atteindre l'objectif. « Annuler le dernier pointage » corrige une erreur.
- **Accueil** : temps travaillé aujourd'hui, solde, progression de la semaine, statistiques, dernières journées, phrase de motivation quotidienne selon l'avancement du stage.
- **Saisie** : calcul instantané pendant la saisie, bouton « journée type », heures tapées librement (`9`, `930`, `9h30`, `9:30`).
- **Récupération** : une journée de type « Récupération » (arrivée et départ seulement) retire les heures manquantes de ton crédit.
- **Historique** : liste filtrable (semaine, mois, recherche par date, filtres rapides : incomplètes, solde positif ou négatif, récupération, avec journal) avec un résumé de la sélection (nombre de journées, heures travaillées, solde), calendrier mensuel, vue par semaine, solde détaillé, modification et suppression avec confirmation, puis bouton « Annuler » pendant quelques secondes.
- **Journal de bord** : une note par jour (tâches réalisées, ce que tu as appris, remarques, humeur), enregistrée automatiquement pendant la frappe, avec recherche. Export **PDF**, **texte**, **Markdown** ou copie dans le presse-papiers, prêt pour le rapport de stage.
- **Graphiques** (Historique > Stats) : heures par semaine avec l'objectif, évolution du solde cumulé, jours les plus longs, moyenne par jour de la semaine, humeur du journal. Touche une barre pour le détail.
- **Succès et séries** : série de jours d'affilée (les week-ends ne la cassent pas), 14 badges (premier pas, 3/5/10 jours d'affilée, semaine complète, mi-parcours, 100 heures, journal…). Certains débloquent des **décors** et des **effets** dans la boutique. Code secret : taper `win` (n'importe où sur ordinateur, ou dans le champ « Code secret » en bas de la page Succès) débloque tous les succès.
- **Plusieurs stages** (Réglages > Mes stages) : archiver un stage terminé et en démarrer un nouveau sans rien perdre ; reprendre un stage archivé ; exports PDF, journal et CSV de chaque archive.
- **Boutique de thèmes** : 21 thèmes gratuits rangés par familles (Verre & Lumière, Ambiance & Esthétique, Saisons & Événements, Classiques) avec un aperçu de l'interface, et un bouton « Annuler » juste après le choix. Trois étapes claires : **thème** (couleurs), **décor** (paysage animé + carte illustrée sur l'accueil : Jardin sakura, Ciel d'aurore, Forêt aux lucioles, Côte Atlantique, Nuit d'octobre, Ville néon, Sommet) et **effet de fond** (neige, étoiles, pétales, feuilles mortes, pluie fine, brume, lucioles, bulles, cendres, confettis). Le thème Noël garde son décor animé dédié. Couleur d'accent, arrondi, police, animations réduites.
- **Liquid Glass** : barre de navigation en verre avec bulle qui glisse sous l'onglet actif (on peut faire glisser le doigt d'un onglet à l'autre). Toutes les surfaces (cartes, lignes, boutons, puces, pastilles, champs, fenêtres, messages) sont en verre liquide teinté : flou prononcé de l'arrière-plan, liseré spéculaire lumineux, lueur interne colorée par l'accent et reflet qui suit le doigt ou la souris. Les interactions sont souples : appui qui s'écrase puis rebondit, onglet ou filtre choisi qui « tombe » en place comme une goutte, fenêtre de confirmation et messages qui naissent comme une goutte qui s'étire, détail d'une journée qui se déplie. Respecte « Réduire la transparence » (verre opaque) et « Animations réduites ».
- **Version ordinateur** (écran large) : barre en verre centrée en haut, accueil, saisie et journal en deux colonnes. Raccourcis clavier : `1` à `5` pour les onglets, `P` pour pointer.
- **Gestes et haptique** : balayer une journée vers la gauche la supprime, vers la droite la modifie ; les pages glissent entre les onglets ; petits retours haptiques (iOS 17.4+, désactivables dans Réglages).
- **Application hors ligne** : installable, icône dédiée, fonctionne sans connexion (service worker).
- **Données** : export CSV, sauvegarde et restauration JSON, export PDF. Réglages affiche la date de la dernière sauvegarde JSON ; un rappel (au plus une fois par semaine) propose d'en faire une quand elle date de plus de 14 jours. L'appli demande au navigateur un **stockage persistant** pour limiter le risque d'effacement automatique.

## Installation (GitHub Pages)

1. Dépose tous les fichiers à la racine du dépôt : `index.html`, `style.css`, `script.js`, `noel.css`, `noel.js`, `decor.css`, `decor.js`, `icons.js`, `sw.js`, `manifest.webmanifest` et le dossier `icons/`.
2. Dans **Settings > Pages**, choisis la branche `main` et le dossier `/ (root)`.
3. Ouvre l'adresse `https://<ton-compte>.github.io/<ton-depot>/`.
4. Sur iPhone : Safari > Partager > **Sur l'écran d'accueil**.

Le service worker récupère les nouveaux fichiers dès que tu es connecté : l'appli affiche un message quand une mise à jour est installée (relance-la ensuite). Pour forcer un nouveau cache, change `VERSION` dans `sw.js`.

> **Important avant de réinstaller l'icône** : sur iPhone, l'appli de l'écran d'accueil garde ses propres données. Exporte une **sauvegarde JSON** (Réglages) avant de supprimer puis rajouter l'icône, sinon tes journées seront perdues. Pas besoin de réinstaller pour avoir les nouveautés ; ça sert seulement à obtenir la nouvelle icône.

## Règles de calcul

Tous les calculs se font en minutes entières.

```
Temps travaillé = (Départ en pause − Arrivée) + (Départ − Retour de pause)
Solde du jour   = Temps travaillé − Objectif journalier + Ajustement validé
```

- Une journée n'est calculée que si les quatre horaires sont renseignés et cohérents.
- Une pause raccourcie n'est jamais comptée comme heure supplémentaire.
- L'**ajustement validé** est un crédit (+) ou un débit (−) accordé sur une journée. Il n'est jamais du temps travaillé.
- **Heures supplémentaires** : somme des soldes positifs des journées normales.
- **À récupérer (disponible)** : solde global = travaillé − objectifs + ajustements.
- **Journée de récupération** : le temps travaillé exclut la pause prévue dans les réglages. Partir à 12:00 avec un objectif de 7 h retire donc 4 h du solde.
- Les journées qui passent minuit ne sont pas gérées : elles sont refusées comme horaires incohérents.
- Les soldes passés utilisent l'objectif journalier actuel : le modifier recalcule tout l'historique.

## Convention par défaut

| Réglage | Valeur |
| --- | --- |
| Arrivée | 09:00 |
| Début de pause | 12:00 |
| Fin de pause | 14:30 |
| Départ | 18:30 |
| Objectif journalier | 07:00 |
| Objectif hebdomadaire | 35:00 |

Tout est modifiable dans **Réglages** ou via **Nouveau stage**.

## Données et sauvegarde

- Clé de stockage : `stagetrack.v1` (les anciennes données sont migrées automatiquement au format 2).
- Structure : `{ v: 2, settings, days: { "AAAA-MM-JJ": { a, bs, be, e, adj, note, type } }, journal: { "AAAA-MM-JJ": { mood, tasks, learn, note } }, archives: [ { id, archivedAt, settings, days, journal } ], ach: { idSuccès: "AAAA-MM-JJ" }, tried: [thèmes essayés] }`.
- La sauvegarde JSON contient tout : stage en cours, journal, stages archivés et succès.
- L'import JSON est validé (format, dates, horaires) avant de remplacer les données, après confirmation. Les anciennes sauvegardes (v1) sont acceptées.
- Les données sont liées au navigateur : vider les données du site ou changer d'appareil les efface. **Exporte une sauvegarde JSON régulièrement.**

## Export PDF

Le bouton ouvre la boîte d'impression avec un rapport (synthèse, semaines, journées). Choisis « Enregistrer en PDF » (sur iPhone : pince vers l'extérieur sur l'aperçu, puis Partager > Enregistrer dans Fichiers).

## Structure du projet

```
index.html            structure de la page
style.css             thème Midnight Glass, Liquid Glass, thèmes (en CSS pur), impression
script.js             calculs, données, vues, pointage, journal, graphiques, succès, stages, effets de fond, import/export
noel.js / noel.css    décor animé du thème Noël
decor.js / decor.css  décors animés (sakura, aurore…), chargés seulement quand un décor est affiché
icons.js              icônes intégrées (plus de CDN)
sw.js                 service worker (hors ligne)
manifest.webmanifest  installation sur l'écran d'accueil
icons/                icônes de l'application
```

## Tests de calcul

Ouvre la page avec `#tests` à la fin de l'adresse, ou lance `StageTrackTests()` dans la console du navigateur. Les résultats détaillés s'affichent dans la console.

## iPhone : barre de navigation et clavier

Sur iPhone, le clavier ne redimensionne pas la page : Safari fait défiler la page sous l'écran visible. Si la page raccourcit pendant la saisie (recherche ou filtre de l'Historique), WebKit gardait un décalage impossible et la barre de navigation restait dessinée trop haut après la fermeture du clavier. Désormais :

- la page fait toujours au moins la hauteur de l'écran (`min-height: 100lvh`) ;
- pendant la saisie au clavier, la barre glisse hors de l'écran (classe `kb` sur `<html>`, détectée avec `visualViewport`) ;
- à la fermeture du clavier, au changement de sous-onglet, à la rotation et au retour dans l'appli, le défilement est recalé.

Pour vérifier sur iPhone (Safari **et** appli de l'écran d'accueil) : Historique > Journées, défiler, taper `zzz` dans la recherche (aucun résultat), fermer le clavier avec « OK » : la barre doit revenir en bas. Refaire avec le choix du mois, en passant de Journées à Calendrier après avoir défilé, et en tournant l'écran.

## Limites connues

- Les retours haptiques passent par une astuce de Safari (iOS 17.4 et plus) et ne sont pas garantis ; sur les autres navigateurs, ils sont simplement absents.
- Le vrai effet de réfraction du Liquid Glass d'Apple n'existe pas sur le web : il est imité (flou, reflets, bulle).
- Pas de synchronisation entre appareils : passe par l'export et l'import JSON.
- Pas de gestion des jours fériés ni des congés (un jour férié casse la série de jours d'affilée).
