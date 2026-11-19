# Architecture hybride Clients et Véhicules

MariaDB conserve l’intégrité relationnelle et les recherches SQL. Les documents JSON accueillent les données facultatives structurées sans imposer des colonnes à toutes les variantes métier. JSON ne remplace pas les relations.

| Entité | Colonnes SQL | Document `data` |
| --- | --- | --- |
| Client | id, user_id, first_name, last_name, phone, email, dates et suppression logique | schemaVersion: 1, address, preferences, additionalInformation |
| Vehicle | id, client_id, make, model, year, vin, license_plate, dates et suppression logique | schemaVersion: 1, engine, transmission, tires, locksmith |

Aucun type de client ou nom commercial n’est inventé : ces propriétés n’existent pas dans le modèle actuel. Les caractéristiques techniques sont facultatives. Les clés étrangères existantes sont conservées. Les montants des futurs modules doivent utiliser des entiers en unités mineures ou DECIMAL avec une arithmétique décimale, jamais des flottants.

## Migration additive

La migration backend `2026_11_12_160609_add_hybrid_data_to_clients_and_vehicles.php` ajoute deux colonnes JSON nullables et copie les adresses existantes dans `clients.data.address`, avec schemaVersion 1. Elle prévalide leur JSON avant les modifications de schéma, traite les lignes par lots et peut reprendre après une interruption sans écraser les documents déjà copiés. Les anciennes migrations restent inchangées. La colonne address est conservée comme sauvegarde historique et ne reçoit plus les nouvelles écritures. La Resource préfère la nouvelle adresse, même explicitement nulle, avec lecture de secours pour les anciens enregistrements.

Le JSON MariaDB 10.6 utilise LONGTEXT avec validation JSON ; aucun mécanisme de stockage binaire MySQL n’est supposé. Aucun index JSON n’est ajouté sans recherche réelle le justifiant. Une propriété devenue filtrable pourra être promue en colonne SQL, ou en colonne générée indexée après mesure.

Avant déploiement : exporter la base et conserver les clés localStorage. Vérifier la migration sur une copie MariaDB 10.6, puis appliquer les migrations ordinaires durant une fenêtre sans écritures, avant de démarrer le nouveau backend. Le DDL MariaDB n’est pas transactionnel : une interruption peut laisser des colonnes ajoutées avant l’enregistrement de la migration. Le rollback automatique est volontairement refusé pour protéger les documents ; corriger par migration en avant après export. Le 12 novembre 2026, les trois migrations Clients/Véhicules ont été appliquées à `vicartech_db` après sauvegarde et validation sur une instance MariaDB 10.6 isolée. La sauvegarde préalable se trouve dans `vicartech-backend/storage/app/backups/vicartech_db-20261112-163018-4e7a6e.sql` (accès restreint).

## Contrat et validation

Les Resources exposent toujours les propriétés métier camelCase ; l’adresse reste `client.address`. Le document exposé dans `client.data` exclut l’adresse afin de ne pas la dupliquer dans le contrat. Vehicle expose les données techniques dans `data`. Les types TypeScript et schémas Zod suivent ce contrat.

Les Form Requests acceptent uniquement les sections et propriétés déclarées, avec tailles, types, valeurs autorisées et version 1. Une version absente dans un document fourni ou inconnue est refusée. Une propriété omise est conservée. Les documents sont fusionnés récursivement sous transaction et verrou du client commun aux écritures clients et véhicules : les changements sur des chemins distincts sont préservés. Pour un même chemin, la dernière écriture gagne ; aucun contrôle optimiste de version n’est proposé. Les chaînes techniques facultatives peuvent être effacées par une valeur nulle. La suppression d’une section complète n’est pas prise en charge. L’adresse est un remplacement complet (ou null pour l’effacer), ce qui retire les anciennes coordonnées géographiques.

Un changement de format nécessite une migration nommée et testée : lire l’ancienne version, transformer explicitement, valider et écrire la nouvelle version. Ne jamais modifier silencieusement le sens d’une version.

## Import contrôlé

L’import navigateur valide les objets, crée une sauvegarde supplémentaire datée des collections originales, puis envoie les données originales. Un échec de sauvegarde empêche l’import. Les clés locales originales ne sont jamais effacées. Le serveur valide les propriétés métier connues et conserve les propriétés racines inconnues dans `data.legacyProperties`, limité à 64 KiB par entité et accepté uniquement sur l’import authentifié. Cette zone est une archive JSON sans effet sur les règles métier, jamais une source de clés étrangères. Les propriétés inconnues dans les sections métier structurées sont également archivées par chemin lors de l’import, avec leurs valeurs originales. Elles restent interdites dans les sauvegardes ordinaires. Les versions de schéma inconnues et les types métier invalides sont refusés ; le contenu original reste sauvegardé.

L’import existant est transactionnel et idempotent par UUID, conserve les dates et relations, refuse les conflits entre comptes et n’écrase pas les entités déjà présentes. Une seconde importation ne met donc pas à jour les données existantes : toute réconciliation demande une procédure distincte. Aucun identifiant manquant n’est inventé.

## Vérification et futurs modules

Les tests backend couvrent SQL/JSON, lecture, fusion imbriquée, validation, import d’anciennes propriétés, relations et répétition d’import. Les tests utilisent SQLite en mémoire et une instance MariaDB 10.6 isolée. Les migrations ordinaires créent les tables manquantes et les données de test sont annulées par transaction. Le scénario Chromium exerce également Sanctum et CSRF sur des serveurs isolés, avec vérification directe de la persistance MariaDB.

Pour chaque futur module : placer identifiants, relations, critères de recherche, statuts, dates et montants en SQL ; réserver JSON aux objets facultatifs variables ; définir un type métier et une validation serveur fermée ; documenter les règles de fusion et d’évolution avant livraison.

La matrice détaillée des propriétés, validations, formulaires et routes se trouve dans [client-vehicle-data-contract.md](client-vehicle-data-contract.md).

La procédure de sauvegarde téléchargeable, le rapport d’import et les vérifications des références locales sont décrits dans [localstorage-migration.md](localstorage-migration.md). Le contrat HTTP et les règles d’authentification sont dans [clients-vehicles-api.md](clients-vehicles-api.md).
