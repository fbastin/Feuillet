# Versions

*[English](../en/versions.md)*

Le serveur enregistre une version du projet peu après chaque modification,
avec le nom de ceux qui l'ont faite. L'onglet **Versions** de la colonne de
gauche les montre, les plus récentes d'abord, avec les fichiers changés.

## Étiqueter

**Étiqueter cette version** donne un nom à une version, par exemple
« Soumis ». **Étiqueter le projet tel qu'il est maintenant** fait de même pour
l'état actuel. Les versions étiquetées sont gardées pour de bon; les autres,
les 1000 dernières.

## Comparer

**Comparer** une version, puis cocher une autre version, montre aussitôt
leurs différences dans l'éditeur, côte à côte, pour le premier fichier qui
diffère. **Comparaison** liste ces fichiers; un clic sur un autre montre les
siennes. **Arrêter la comparaison** revient au texte.

[![Deux versions cochées dans l'onglet Versions, et aussitôt leurs différences dans main.tex, côte à côte](media/versions.jpg)](media/versions.mp4)

## Restaurer

- **Restaurer ce fichier** remet un fichier tel qu'il était dans la version,
  y compris un fichier supprimé depuis.
- **Restaurer** remet tous les fichiers du projet tels qu'ils étaient dans la
  version; les fichiers ajoutés depuis sont conservés.

Une restauration est elle-même une modification : elle crée une nouvelle
version, et rien n'est perdu.

## Annuler les modifications d'une version

**Annuler ces modifications** (la flèche ronde d'une version) retire
seulement ce que cette version a changé, et garde ce qui a été fait depuis,
comme `git revert` : les modifications d'un collaborateur, un « Tout
accepter » trop rapide ou une passe de Claude, sans perdre le travail qui a
suivi.

- Les fichiers qu'elle a modifiés reviennent tels qu'ils étaient avant
  elle, sauf les passages changés depuis. Un fichier modifié depuis aux
  mêmes endroits reste tel quel, et il est nommé.
- Les fichiers qu'elle a supprimés reviennent.
- Les fichiers qu'elle a ajoutés sont conservés, et nommés : supprimez-les
  s'ils doivent disparaître.

L'annulation est elle-même une modification, avec sa version, qu'on peut
annuler à son tour. La plus ancienne version gardée ne peut pas être
annulée : il n'y a rien avant elle.

## Télécharger

**Télécharger cette version (.zip)** donne les fichiers de la version, le
texte sans les commentaires ni les modifications suivies.

## Et l'historique Git?

L'onglet **Historique Git** montre les commits du dépôt lié au projet; voir
[GitHub](github.md).
