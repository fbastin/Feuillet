# Administrer son serveur

*[English](../en/administering.md)*

Cette page s'adresse à qui fait tourner un serveur Feuillet, une fois
installé (voir [Installer son serveur](heberger.md)) : ce qu'il faut
surveiller et faire ensuite. Les commandes se lancent sur le serveur, avec
`sudo`; [`deploy/README.md`](../../deploy/README.md) décrit chaque réglage
en détail.

## Devenir administrateur

Les comptes administrateurs sont nommés dans `/etc/feuillet/collab.env`,
séparés par des virgules :

```
ADMIN_ACCOUNTS=votrenom
```

puis `sudo deploy/install.sh`. Ces comptes trouvent **Administration** dans
le menu de leur compte, en haut à droite. Les noms sont pris tels quels :
avant de supprimer un compte nommé là, retirez-en son nom, sinon quelqu'un
pourrait créer un compte du même nom et administrer le serveur.

## La page Administration

Comme le panneau d'administration d'Overleaf Server, elle montre :

- **Serveur** : depuis quand il tourne, les documents ouverts et les
  connexions, les projets (et ceux **Sans propriétaire**), la dernière mise
  à jour des images des serveurs (**Images mises à jour**), et la place prise
  par les documents, les fichiers, les versions, les comptes et les dépôts
  Git, avec l'espace libre du disque;
- **Courriels** : ceux envoyés dans les dernières 24 heures, sur la limite
  du jour (`MAIL_DAILY_LIMIT`);
- **Sauvegardes** : la dernière, si elle a échoué, si elle date de plus
  d'un jour ou si elle reste sur cette machine, et la dernière vérification
  de restauration;
- **Alertes par courriel** : combien d'administrateurs elles joignent;
- **Compilation** : les compilations en cours et en attente de chaque
  serveur TeX Live, et depuis son démarrage celles en erreur, arrêtées par
  la limite de temps ou refusées faute de place, leur durée et leur attente;
  et si LanguageTool répond;
- **Création des comptes**, quand l'inscription est réservée aux
  invitations : les liens pour créer un compte (voir plus bas);
- **Comptes** : chaque compte, quand il a été créé et utilisé pour la
  dernière fois, ses appareils connectés, combien de projets il possède et
  dont il est membre, la place qu'ils prennent, si son adresse courriel est
  confirmée et s'il a la double authentification. Ni l'adresse, ni le nom ou
  le contenu des projets ne sont montrés, comme le dit la page de
  confidentialité;
- **Projets orphelins** : ceux que plus personne ne peut retrouver (sur
  aucune liste et sans propriétaire, comme le projet d'une session
  invitée; absents de la liste de leur propriétaire; laissés par un compte
  supprimé; ou supprimés mais dont le contenu reste sur le disque), avec la
  raison, leur dernière modification, leurs membres et leur place.

Un compte se supprime là, une fois son nom tapé, comme son propriétaire le
ferait depuis son profil : avec les projets qu'il possède, pour leurs
collaborateurs aussi. Ni votre propre compte ni celui d'un autre
administrateur ne se suppriment là. Les projets orphelins cochés se
suppriment d'un coup (**Supprimer la sélection**) : leurs documents,
fichiers et versions sont effacés, et aucun de leurs liens ne les ouvre
plus. Un projet réclamé ou listé entre-temps reste.

## Qui peut créer un compte

Par défaut, tout le monde peut créer un compte, comme sur overleaf.com.
Pour un laboratoire, un cours ou une équipe, réservez-le aux invitations,
dans `/etc/feuillet/collab.env` :

```
SIGN_UP=invitation
SIGN_UP_DOMAINS=exemple.org
```

puis `sudo deploy/install.sh`. Un compte ne se crée plus qu'avec :

- une invitation personnelle à un projet, par courriel ou par son lien
  (fenêtre **Partager**);
- un lien de la page Administration (**Création des comptes**, **Nouveau
  lien pour créer un compte**) : il crée un seul compte, dans les 7 jours,
  ne se montre qu'à sa création, et peut être retiré;
- avec `SIGN_UP_DOMAINS` et les courriels en place, une adresse de ces
  domaines ou de leurs sous-domaines : le formulaire d'inscription la
  demande et y envoie un lien, valable 24 heures.

Les comptes existants restent. Créez votre propre compte avant de passer à
`SIGN_UP=invitation`, et nommez-le dans `ADMIN_ACCOUNTS`.

## Les sauvegardes

`install.sh` met en place une sauvegarde des données chaque nuit à 4 h 30,
et en fait une avant chaque mise à jour : documents, fichiers, comptes,
liens des projets, versions, connexions des assistants et dépôts Git, dans
`/var/backups/feuillet/<date>/`, lisible par `root` seulement. Les 14
dernières sont gardées; `/var/log/feuillet-backup.log` dit comment chacune
s'est passée. Le serveur de collaboration est mis en pause quelques secondes
pendant la lecture; les connexions ouvertes attendent.

Ces sauvegardes sont sur le disque du serveur : s'il lâche, elles partent
avec lui. `BACKUP_COPY_TO`, dans `/etc/feuillet/backup.env`, les copie
aussi ailleurs chaque nuit, sur un autre disque de la machine ou sur une
autre machine (par rsync et SSH) :

```
BACKUP_COPY_TO=/media/usb/feuillet-backups
```

Seul `/etc/feuillet/collab.env` n'est pas sauvegardé : il contient les
secrets du serveur (clés, mot de passe des courriels). Gardez-en une copie
ailleurs, dans un gestionnaire de mots de passe par exemple.

Pour remettre une sauvegarde en place (ce qui a changé depuis est perdu,
mais les données du moment sont d'abord sauvegardées, si bien qu'une
restauration se défait de la même façon) :

```
sudo ls /var/backups/feuillet
sudo feuillet-restore /var/backups/feuillet/2026-11-03T043000
```

### Vérifier qu'une sauvegarde se restaure

Une sauvegarde ne vaut que ce que vaut sa restauration. Le 3 de chaque
mois, la dernière sauvegarde est restaurée à part, sans toucher au serveur
ni à ses données : chaque archive est vérifiée, et sa copie dans
`BACKUP_COPY_TO` comparée; chaque document, compte et fichier est relu, puis
une copie du serveur, coupée du réseau, doit démarrer dessus. La page
Administration montre la dernière vérification, et
`/var/log/feuillet-restore-check.log` dit comment chacune s'est passée. Pour
en lancer une tout de suite :

```
sudo feuillet-restore-check
```

## Les alertes par courriel

Le serveur de collaboration écrit aux administrateurs (à leur adresse
confirmée, dans leur langue) quand il a besoin d'eux, sans attendre qu'ils
ouvrent la page Administration :

- la dernière sauvegarde a échoué, aucune n'a été faite depuis 30 heures,
  ou sa copie ailleurs a échoué;
- la dernière vérification de restauration a échoué, ou date de plus de
  40 jours;
- la dernière mise à jour des images a échoué, ou date de plus de 40 jours;
  une nouvelle année de TeX Live est sortie;
- le disque des projets a moins de 2 Go ou 5 % de libre;
- le serveur TeX Live, ou LanguageTool, n'a pas répondu deux fois de suite.

Il vérifie toutes les 15 minutes. Un problème est signalé quand il
commence, rappelé chaque jour tant qu'il dure (chaque semaine pour une
nouvelle année de TeX Live), et signalé quand il est réglé. Il faut pour
cela les courriels (`SMTP_URL` et `MAIL_FROM`) et un administrateur dont
l'adresse est confirmée : la carte **Alertes par courriel** dit combien elles
en joignent.

Un serveur arrêté ne peut pas prévenir lui-même. Le workflow GitHub
`.github/workflows/uptime.yml` vérifie le site de l'extérieur chaque heure
(la page, les serveurs, et que le certificat TLS a plus de 14 jours devant
lui), et GitHub envoie un courriel quand il échoue. Dans votre copie du
dépôt, donnez l'adresse de votre serveur dans la variable `FEUILLET_SITE`
du dépôt, et activez les notifications des workflows dans vos réglages
GitHub.

## Les mises à jour

- **Feuillet** : `git pull`, `sudo deploy/install.sh` puis
  `deploy/publish.sh` (voir [Mettre à jour](heberger.md#mettre-à-jour)).
  Les onglets ouverts proposent ensuite de recharger la page.
- **Les images des serveurs** (Node.js, Debian, Java, TeX Live) : le 10 de
  chaque mois, elles sont reconstruites sur des images de base à jour, pour
  leurs correctifs de sécurité et les mises à jour des paquets de TeX Live.
  Les serveurs dont l'image a changé redémarrent quelques secondes chacun;
  s'ils ne redeviennent pas sains en cinq minutes, les images précédentes
  sont remises en place. Les données ne sont pas touchées. La page
  Administration montre la dernière mise à jour, et
  `/var/log/feuillet-refresh-images.log` dit comment chacune s'est passée.
  Pour en lancer une tout de suite : `sudo feuillet-refresh-images`.
- **Une nouvelle année de TeX Live** (vers avril) : la mise à jour mensuelle
  ne change jamais d'année; les alertes vous le rappellent chaque semaine.
  Le passage se fait à la main, comme le dit `deploy/README.md`, section
  « Years of TeX Live », en gardant l'année précédente pour les projets qui
  la demandent.

## Les journaux

| Quoi | Où |
| --- | --- |
| Sauvegardes | `/var/log/feuillet-backup.log` |
| Vérifications de restauration | `/var/log/feuillet-restore-check.log` |
| Mises à jour des images | `/var/log/feuillet-refresh-images.log` |
| Serveurs | `sudo feuillet-compose logs collab` (ou `texlive`) |
| État des serveurs | `sudo feuillet-compose ps` |

`feuillet-compose` est `docker compose` avec les fichiers d'`install.sh`;
`sudo feuillet-compose restart collab` relance le serveur de collaboration.
