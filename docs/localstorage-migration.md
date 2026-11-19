# Migration locale des clients et véhicules

La migration conserve les UUID, dates, propriétés imbriquées et relations existants. Elle ne change pas les identifiants utilisés dans les rendez-vous, interventions et documents commerciaux, et n’importe pas ces autres modules.

## Avant l’import

1. Ouvrir l’application avec le même nom d’hôte que l’API, en mode `VITE_CLIENT_DATA_SOURCE=api`, puis se connecter au compte Laravel cible.
2. Utiliser « Exporter la sauvegarde JSON ». Conserver le fichier téléchargé hors du navigateur et vérifier qu’il contient clients et véhicules attendus.
3. Les collections originales sont `garagetech.clients` et `garagetech.vehicles`. La sauvegarde inclut aussi les chaînes originales des modules rendez-vous, interventions, inventaire, commercial et comptabilité, sans les modifier ni les importer.
4. L’import valide les UUID, leur unicité, les relations client/véhicule et les types métier. Il examine les références des autres modules locaux, y compris les interventions stockées dans l’inventaire, les documents commerciaux, les déplacements et les relevés kilométriques comptables.
5. Une référence à une fiche absente ou une association client/véhicule incohérente bloque l’import. Les déplacements comptables peuvent désigner un client de destination distinct du propriétaire du véhicule : cette relation existante est conservée, sans imposer une règle d’appartenance supplémentaire. Un historique illisible bloque également la procédure : corriger sur une copie après sauvegarde, sans supprimer les originaux.

Le contrôle des références couvre les formats actuellement identifiés dans le projet. Un nouveau module qui stocke une référence locale doit être ajouté à `localDataReferences.ts` et à la liste des données sauvegardées avant migration.

## Import et sauvegarde

Le bouton « Importer les clients et véhicules de ce navigateur » prépare une copie locale datée sous `garagetech.clientVehicleBackup.*` et déclenche le téléchargement JSON avant l’appel serveur. Si la sauvegarde ne peut pas être préparée, aucune requête d’import n’est envoyée. Le navigateur reste responsable de l’enregistrement effectif du téléchargement : garder le fichier téléchargé avant toute intervention manuelle sur le stockage.

Le document de sauvegarde contient `schemaVersion`, `exportedAt`, `clients`, `vehicles` et `relatedLocalData`. Les valeurs sources sont conservées ; les données des modules associés restent des chaînes originales pour permettre une restauration contrôlée ultérieure. Ne pas importer ce fichier dans un autre compte sans vérifier les conflits d’identifiants.

Le serveur valide les champs connus et archive les propriétés historiques inconnues dans `data.legacyProperties`, à leur chemin d’origine. Les chaînes vides et espaces des archives sont préservés. La taille de cette archive est limitée à 64 KiB par entité. Une version JSON inconnue ou une valeur métier invalide est refusée. Le format historique d’un courriel peut être conservé à l’import ; une modification ordinaire renseignée doit utiliser un courriel valide.

## Idempotence et rapport

L’import est une transaction : un échec de relation ou d’autorisation annule toutes ses nouvelles fiches. Les UUID identifient les entités ; ni le nom d’un client, ni la marque et le modèle d’un véhicule ne servent à dédupliquer.

Une fiche existante du même compte est conservée et comptée comme déjà présente. Un identifiant appartenant à un autre compte, à une fiche archivée ou à un véhicule d’un autre client entraîne un conflit 409. Répéter l’import ne met pas à jour les fiches déjà présentes.

Exemple de rapport serveur :

```json
{
  "data": {
    "createdClients": 2,
    "createdVehicles": 3,
    "skippedClients": 0,
    "skippedVehicles": 0
  }
}
```

L’interface affiche les quatre compteurs, le nombre de références vérifiées et le nom du fichier de sauvegarde. Après un import répété, les compteurs de création sont nuls et les fiches reconnues figurent dans les compteurs `skipped*`.

En cas de panne, les originaux et la sauvegarde restent présents. Un nouvel essai utilise les mêmes identifiants. Si le serveur a terminé l’import mais que son actualisation échoue, relancer l’actualisation ou l’import permet de retrouver ces fiches sans doublon.

## Préservation et restauration

Aucune clé originale n’est supprimée. Les identifiants ne changent pas, donc les modules locaux continuent à référencer les mêmes fiches après chargement de l’aperçu serveur. Les suppressions de fiches encore référencées dans ces modules sont bloquées dans le navigateur ; le backend conserve en outre les lignes archivées.

Une restauration locale doit être examinée explicitement, sur une copie et dans le mode approprié. Le fichier sauvegardé ne doit jamais écraser automatiquement un navigateur ou une base qui contient déjà des modifications récentes. Les doublons de UUID, les conflits entre comptes ou les anciennes fiches déjà modifiées exigent une réconciliation manuelle ; aucune stratégie de fusion par nom n’est utilisée.

La sauvegarde SQL préalable à l’installation des tables existe dans le backend : `storage/app/backups/vicartech_db-20261112-163018-4e7a6e.sql`. Les migrations sont additives et le retour arrière exige un export suivi d’une migration corrective explicite. Les tests doivent toujours utiliser une base isolée.

## Vérification

Les tests couvrent import initial et répété, conflits, relations orphelines, champs inconnus imbriqués, conservation des UUID et dates, échec de sauvegarde, refus d’historiques invalides et conservation des chaînes originales. Le scénario navigateur télécharge une sauvegarde réelle, importe des données fictives deux fois, vérifie le rapport et compare les clés locales avant et après.

L’import des données réelles du navigateur de l’utilisateur n’est pas lancé automatiquement. Après connexion, vérifier les fiches et le fichier exporté, puis utiliser le bouton d’import si ces données doivent rejoindre le compte courant.


## Origine du navigateur et connexion Docker validée en phase 5

Le scénario Chromium de phase 5 utilise un profil neuf et des données synthétiques
sur `http://localhost:5175`. Il n’accède à aucune donnée du profil personnel de
l’utilisateur. LocalStorage est isolé par **schéma, hôte et port** : les données de
localhost:5173 ne sont pas automatiquement visibles sur localhost:5175, ni celles
de 127.0.0.1 sur localhost. Un changement de port ne constitue pas un import.

Pour importer les données déjà présentes, conserver leur origine originale.
Après sauvegarde et arrêt volontaire du seul serveur frontend qui occupe le port
choisi, démarrer le mode API sur cette même origine. Le serveur Ubuntu MariaDB et
le backend Laravel Ubuntu restent intacts. Pour localhost:5173 :

```bash
# Infrastructure : adapter l’origine de la copie sans modifier de .env existant.
COPY_FRONTEND_ORIGIN=http://localhost:5173 \
  sg docker -c 'docker compose --env-file .env.database-copy -f compose.database-copy.yaml -f compose.clients-validation.yaml --profile validated-copy up -d --wait'
# Frontend, dans son répertoire :
VITE_CLIENT_DATA_SOURCE=api VITE_API_BASE_URL=http://localhost:5173 \
  npm run dev -- --config vite.docker-copy.config.ts --port 5173
```

Ne pas arrêter automatiquement le frontend existant : cette bascule reste une
opération choisie par l’utilisateur. Les cookies sont liés à l’hôte et non au port ;
éviter les essais simultanés avec plusieurs applications localhost. Le cookie de
session de la copie porte un nom distinct ; ne pas désactiver CSRF en cas de 419.

Se connecter au compte cible, exporter la sauvegarde JSON, contrôler ses UUID,
relations, dates et documents imbriqués, puis lancer le bouton d’import. Le bouton
crée aussi une sauvegarde datée avant l’appel API. Comparer les fiches et le rapport
serveur, répéter si nécessaire pour vérifier l’idempotence. Les originaux locaux
restent conservés ; aucune suppression automatique ou manuelle n’est nécessaire
pour cette migration. Une future politique de suppression demanderait une décision
explicite et des sauvegardes vérifiées, avec conservation des références locales.
