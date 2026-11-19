# ClientsService Docker — rapport de phase 4

Date : 12 novembre 2026. **Préparation et builds validés ; démarrage connecté à MariaDB en attente d’approbation réseau et SQL.** L’utilisateur a demandé de préparer les changements précis pour validation avant application. Aucun changement sensible n’est donc appliqué.

## Infrastructure et versions vérifiées

Les AGENTS.md et les livrables des phases 1 à 3 sont les références. Les chemins canoniques frontend/backend/infrastructure existent ; les contextes pointent vers les projets voisins sans copie ni déplacement. Sanctum et les modèles SQL + JSON restent inchangés.

- Docker Engine réellement détecté : **29.9.3** (différent du 29.3.3 annoncé), Compose **v5.7.1**.
- Le compte vitalie est déjà membre du groupe docker dans l’annuaire système, mais ce groupe manque dans les groupes du processus courant. `sg docker -c '…'` donne accès au daemon sans modifier groupes, socket ou permissions. `sudo -n` reste indisponible sans authentification administrative.
- `docker compose --env-file .env.example config --quiet` réussit pour la base, pour l’override de développement et pour les propositions de build/réseau. L’exemple contient des valeurs fictives et ne fournit pas un runtime opérationnel.
- Le validateur statique des chemins et garde-fous passe.

## Fichiers ajoutés ou modifiés

| Fichier | Changement |
| --- | --- |
| `vicartech-backend/Dockerfile` | Montage BuildKit optionnel du bundle CA pour Composer dans les stages de build ; TLS reste vérifié |
| `vicartech-infrastructure/compose.build-trust.yaml` | Fournit le bundle de confiance hôte comme secret de build uniquement |
| `vicartech-infrastructure/proposals/phase4/compose.host-database.proposed.yaml` | Proposition réseau dédiée, IP fixe et résolution explicite de l’hôte MariaDB ; non activée |
| `vicartech-infrastructure/proposals/phase4/host-database-access.md` | Changements réseau, compte SQL, contrôles et retour arrière à approuver |
| Documentation de suivi | Présent rapport, liens et état courant de l’infrastructure |

Les fichiers `.env`, routes, migrations, modèles, dépendances et lockfiles ne sont pas modifiés. Aucun secret applicatif n’est créé ou copié dans l’infrastructure. Aucun commit ou push.

## Images réellement construites

| Image | Identifiant | Utilisateur |
| --- | --- | --- |
| `vicartech-clients-service:latest` | `sha256:e3d4bb8c66c5e97118ce828edebace0d3519742bfc3049dcf39504326390ee73` | www-data, UID 33 |
| `vicartech-gateway:latest` | `sha256:12db773e6491ace2779ff23100611ed31f457ea4b827411250d6d3e939121ed6` | nginx |

PHP 8.3.36/Apache, Composer 2.9.8, Laravel 13.42.0 et Sanctum 4.4.0 ; aucune mise à jour des dépendances applicatives. Le frontend n’est pas construit pour ce premier contrôle de ClientsService.

Le premier build a compilé les extensions puis échoué sur la validation TLS des téléchargements GitHub. Une tentative suivante a rencontré un reset réseau du registre. L’hôte valide GitHub avec son bundle CA. Le build final réussit avec ce bundle monté comme secret BuildKit : aucun contournement TLS, aucun certificat ajouté à l’image runtime.

```bash
cd /home/vitalie/Projects/vicartech-infrastructure
COMPOSER_CA_BUNDLE=/etc/ssl/certs/ca-certificates.crt \
  sg docker -c 'docker compose --env-file .env.example -f compose.yaml -f compose.build-trust.yaml build clients-service'
sg docker -c 'docker compose --env-file .env.example build gateway'
```

L’override CA est optionnel dans un environnement dont les autorités publiques suffisent. Il reste nécessaire pour ce build dans l’environnement observé.

## Ports et MariaDB existante

| Composant Ubuntu | Écoute constatée | Situation Docker |
| --- | --- | --- |
| React/Vite | 127.0.0.1:5173 | Conservé |
| Laravel | 127.0.0.1:8000 | Conservé ; `/api/health` répond 200 |
| MariaDB 10.6.23 | 127.0.0.1:3306 | Conservé ; inaccessible depuis le bridge prévu |
| Serveur HTTP hôte | *:80 | Aucun conflit avec le port Gateway prévu |
| Gateway prévue | 127.0.0.1:8080 | Port libre, aucune publication effectuée |

`vicartech_db` comporte 12 tables InnoDB, dont clients et vehicles. Les comptages lus en transaction READ ONLY sont : migrations = 7 ; chacune des 11 autres tables = 0, notamment users/clients/vehicles. Ces tables étaient déjà vides au premier inventaire ; aucune suppression n’a été exécutée. Aucun objet routine/trigger/event n’est visible pour le compte utilisé.

Le compte applicatif observé est limité à `localhost`. L’écoute et cette restriction expliquent les deux obstacles indépendants à la connexion Docker. Le [plan d’accès proposé](../../vicartech-infrastructure/proposals/phase4/host-database-access.md) détaille le réseau, le filtrage préalable, le redémarrage MariaDB et un nouveau compte SELECT limité à l’IP du conteneur. Aucun droit ou mot de passe existant n’est changé.

## Sauvegarde réalisée

Sauvegarde privée :
`vicartech-backend/storage/app/private/backups/vicartech_db-phase4-20261112-195948.sql`

- Taille : 13 303 octets.
- SHA-256 : `fafc076447c9de6e6b438301004587e2c7ebab352ea5a221bc51349a9761e449`.
- Dump transactionnel InnoDB, sans verrouillage global, avec options routines/events/triggers et hex-blob. Aucune écriture SQL ou opération DDL effectuée.
- Code retour réussi, marqueur de fin, sélection de la base, 12 définitions de tables et présence des données de migrations vérifiés ; empreinte recalculée identique.
- Fichier, empreinte `.sha256` et manifeste `.manifest.json` privés en mode 0600 ; dossier de sauvegarde créé en 0700. Identifiants transmis par fichier temporaire 0600 supprimé après le dump, jamais dans les arguments ou logs.
- Le stockage privé et les dumps sont exclus du contexte Docker ; les fichiers privés de storage sont ignorés par la convention Git Laravel.

**La restauration n’est pas encore testée.** Les contrôles attestent un dump terminé et structurellement complet ; ils ne remplacent pas une restauration isolée. Aucun deuxième serveur MariaDB n’est démarré et aucun dump n’est réimporté dans la source.

## Résultats des contrôles

| Contrôle | Résultat |
| --- | --- |
| Compose base, développement, CA et réseau proposé | Valides ; le réseau proposé n’est pas créé |
| BuildKit Dockerfile | Premier contrôle réussi sans avertissement ; build final réussi. Une revérification ultérieure échoue sur un reset réseau du registre avant analyse, sans invalider l’image construite |
| PHP et exigences Composer sans dépendances de développement | Réussis en conteneur sans réseau |
| Extensions PHP | pdo_mysql, pdo_sqlite, bcmath, intl, mbstring, zip et OPcache compilés ; modules vérifiés |
| Apache `apache2ctl -t` | Syntax OK |
| Nginx `nginx -t` | Réussi |
| Permissions Laravel | storage et bootstrap/cache accessibles en écriture à www-data |
| Exclusion des secrets | Aucun `.env` ou secret CA de build présent dans le conteneur de contrôle |
| Routes API en image | 14 routes listées, contrat Clients/Véhicules conservé |
| Backend Ubuntu `/api/health` | HTTP 200, status ok |
| HTTP et healthcheck de ClientsService Docker | Non exécutés ; démarrage runtime connecté en attente |
| Connexion MariaDB depuis Docker | Non exécutée ; modifications réseau/compte non autorisées à ce stade |
| Authentification et CRUD en Docker | Non exécutés ; aucun test susceptible d’effacer la base réelle |

Seuls des conteneurs éphémères de contrôle, sans réseau, ont été exécutés puis supprimés. Aucun service Compose durable n’est démarré ; aucun port n’est publié. Les sorties Composer/Apache/Nginx des contrôles finaux ne contiennent pas d’erreur critique. Il n’existe pas encore de logs runtime attestant un démarrage Laravel connecté.

## Suite nécessaire

Valider la proposition d’accès hôte avant application. L’administrateur doit d’abord vérifier le pare-feu effectif et sa persistance, les conflits réseau/VPN et l’absence d’un autre compte déjà adapté. La préparation n’autorise pas automatiquement l’ouverture de MariaDB à toutes les interfaces.

Après accord : appliquer uniquement les changements validés, préparer les secrets externes avec lecture contrôlée, vérifier la configuration runtime, démarrer ClientsService et les seuls composants HTTP nécessaires, tester `/api/health`, connexion SQL READ ONLY, tables, refus d’accès anonyme/falsifié et logs. Préserver le backend Ubuntu, les données et les fichiers `.env`. L’extraction d’Identity, les nouvelles bases et les migrations de données restent hors de ce premier démarrage.


## Correction TLS renforcée après le premier build

Le [rapport TLS](clients-service-tls-build.md) documente désormais la provenance administrativement confirmée de la CA locale, l’audit, le snapshot épinglé et le nouveau build réussi. Il remplace la procédure de confiance CA et l’identifiant ClientsService historiques ci-dessus. La proposition MariaDB reste non appliquée.
