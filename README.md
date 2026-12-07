# StageTrack

Application web de suivi d'heures de stage, pensée pour un usage quotidien sur iPhone.
HTML, CSS et JavaScript vanilla : aucun framework, aucune compilation, aucun serveur.
Les données restent sur ton appareil (`localStorage`).

## Fonctionnalités

- **Assistant de création de stage** : entreprise, tuteur, dates de début et de fin, horaires de la convention, heures par jour et par semaine.
- **Accueil** : temps travaillé aujourd'hui, solde, progression de la semaine, statistiques, dernières journées, phrase de motivation quotidienne selon l'avancement du stage.
- **Saisie** : calcul instantané pendant la saisie, bouton « journée type », heures tapées librement (`9`, `930`, `9h30`, `9:30`).
- **Récupération** : une journée de type « Récupération » (arrivée et départ seulement) retire les heures manquantes de ton crédit.
- **Historique** : liste filtrable (semaine, mois, recherche par date), calendrier mensuel, vue par semaine, solde détaillé, modification et suppression avec confirmation.
- **Boutique de thèmes** : 10 thèmes gratuits (dont un thème Noël exclusif), couleur d'accent libre, effets de fond (neige, étoiles, pétales), arrondi, police, animations réduites.
- **Données** : export CSV, sauvegarde et restauration JSON, export PDF.

## Installation (GitHub Pages)

1. Dépose `index.html`, `style.css` et `script.js` à la racine du dépôt.
2. Dans **Settings > Pages**, choisis la branche `main` et le dossier `/ (root)`.
3. Ouvre l'adresse `https://<ton-compte>.github.io/<ton-depot>/`.
4. Sur iPhone : Safari > Partager > **Sur l'écran d'accueil**.

Après une mise à jour des fichiers, recharge la page en forçant le rafraîchissement pour vider le cache.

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

- Clé de stockage : `stagetrack.v1`.
- Structure : `{ v, settings, days: { "AAAA-MM-JJ": { a, bs, be, e, adj, note, type } } }`.
- L'import JSON est validé (format, dates, horaires) avant de remplacer les données, après confirmation.
- Les données sont liées au navigateur : vider les données du site ou changer d'appareil les efface. **Exporte une sauvegarde JSON régulièrement.**

## Export PDF

Le bouton ouvre la boîte d'impression avec un rapport (synthèse, semaines, journées). Choisis « Enregistrer en PDF » (sur iPhone : pince vers l'extérieur sur l'aperçu, puis Partager > Enregistrer dans Fichiers).

## Structure du projet

```
index.html   structure de la page
style.css    thème Midnight Glass, thèmes de la boutique, impression
script.js    calculs, données, vues, navigation, import/export
```

## Tests de calcul

Ouvre la page avec `#tests` à la fin de l'adresse, ou lance `StageTrackTests()` dans la console du navigateur. Les résultats détaillés s'affichent dans la console.

## Limites connues

- Les icônes viennent du CDN jsDelivr (Lucide) : elles demandent une connexion.
- Pas de synchronisation entre appareils : passe par l'export et l'import JSON.
- Pas de gestion des jours fériés ni des congés.
