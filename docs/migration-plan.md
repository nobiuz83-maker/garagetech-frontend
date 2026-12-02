# Migration ViCarTech vers des microservices — plan de transition historique

> Ce document conserve les étapes et chemins utilisés pendant les phases de
> migration précédentes. La structure actuelle ne comporte que les dépôts
> permanents `~/Projects/garagetech-backend` et
> `~/Projects/garagetech-frontend`. Ne recréez pas les anciens répertoires
> `vicartech-backend` ou `vicartech-infrastructure`; les configurations actives
> sont maintenues dans `garagetech-backend/infrastructure/`.

Date : 12 novembre 2026. Référence de travail : `promt7`.

**État : phases 1 et 2 terminées ; phase 3 préparée et vérifiée statiquement. Les validations Docker et les phases suivantes restent à réaliser.** Les sections 1 à 10 conservent l’audit de phase 1. Les décisions de phase 2 sont décrites dans les documents liés en section 11 ; aucune architecture séparée n’est encore déployée.

## 1. Périmètre de cette phase

Les deux fichiers AGENTS.md, la documentation existante, les modèles React, les repositories, les routes, contrôleurs, modèles Eloquent, migrations, tests et configurations ont été examinés. La vérification Git et la détection des exécutables d’infrastructure ont été effectuées en lecture.

Le seul livrable ajouté pendant cette phase est ce plan. Les projets, sources applicatives, fichiers d’environnement, bases et données du navigateur restent à leur emplacement et dans leur état actuels. Aucune installation, migration de données, création de service, modification de mot de passe, opération Git de commit ou push n’est effectuée pendant cette phase.

## 2. Existant vérifié dans les sources

| Élément | Situation actuelle | Conséquence pour la transition |
| --- | --- | --- |
| Frontend | `garagetech-frontend`, React/TypeScript/Vite, Material UI, FR/EN | Conserver les composants et adapter les repositories progressivement |
| Backend | `vicartech-backend`, Laravel 13 ; PHP CLI 8.3.36 présent | Réutiliser ce projet comme point de départ de ClientsService |
| Workspace VS Code | Le fichier `viCarTech.code-workspace..code-workspace` référence ces deux dossiers | Conserver les chemins ; ajouter ultérieurement des dossiers, sans déplacer les projets |
| Clients et véhicules | CRUD, PATCH, pagination, recherche, filtres, archivage, import idempotent, validation et autorisations dans Laravel | Fonctionnalités à conserver et à tester derrière la Gateway |
| Persistance clients | UUID pour Client/Vehicle ; SQL + documents JSON versionnés ; `vehicles.client_id` référence `clients.id` | Garder les UUID, la relation locale et le contrat camelCase |
| Propriété des clients | `clients.user_id` référence la table locale `users` ; Policies par utilisateur | Dépendance à résoudre avant une séparation physique de l’identité |
| Authentification | Sanctum SPA, session, cookies, CSRF, login/logout et `/api/user` dans le même backend | Authentification centralisée multi-applications à concevoir avant extraction |
| Rôles et permissions | Les modèles/migrations examinés n’apportent pas de modèle RBAC ; les Policies vérifient le propriétaire | Les rôles/permissions futurs constituent un ajout à définir, pas une fonction déjà livrée |
| Produits et fournisseurs | Modèles, validation, stockage versionné et écrans React existants | Créer les APIs InventoryService à partir des règles présentes |
| Inventaire | Réceptions, achats, retours, emplacements et mouvements dans `garagetech.inventory.v1` | Il existe une implémentation métier locale à porter et tester côté serveur |
| Commercial et interventions | Appels directs aux fonctions locales de stock ; interventions complètes conservées dans l’état d’inventaire | La séparation nécessite des contrats d’opérations et une frontière de propriété explicite |
| Comptabilité | Écritures, déplacements et relevés kilométriques locaux ; pièces justificatives dans IndexedDB | Préserver identifiants et historiques ; une sauvegarde localStorage seule ne contient pas les fichiers IndexedDB |
| Gateway / conteneurs | Aucun Dockerfile, fichier Compose ou configuration Gateway identifié dans les deux projets examinés | Infrastructure à créer dans les phases prévues |
| Docker et Compose | Exécutable Docker et plugin Compose non détectés dans les emplacements examinés ; aucun socket Docker standard observé | Aucun fonctionnement du moteur n’est attesté ; installation/accès à traiter en phase 7, avec confirmation avant modification privilégiée |
| Git frontend | Dépôt accessible, avec 21 fichiers suivis modifiés et plusieurs éléments non suivis lors de l’analyse | Préserver le travail existant ; le diff Git seul ne représente pas tous les fichiers du projet |
| Git backend | `git status` échoue ; métadonnées `.git` non exploitables dans cette session | Ne pas réinitialiser le dépôt ; vérifier son accès avant une opération de gestion de versions |

Les versions exactes d’images Docker et la solution d’identité ne sont pas sélectionnées dans cette phase d’analyse.

## 3. Sources principales et dépendances

### ClientsService réutilisable

Le backend comporte déjà :

- `app/Models/Client.php`, `Vehicle.php` et leur relation SQL.
- `app/Http/Controllers/Api/ClientController.php`, `VehicleController.php`, `ClientImportController.php`.
- Les Form Requests `SaveClientRequest`, `SaveVehicleRequest`, `ImportClientsRequest`, `ListClientVehiclesRequest`.
- `ClientResource`, `VehicleResource`, `ClientPolicy`, `VehiclePolicy`.
- `ClientService`, `ClientVehicleSearch`, `HybridDocument`.
- Trois migrations Clients/Véhicules, dont l’ajout de `data` et la copie additive des anciennes adresses.
- Les tests API, documents hybrides, session, migration et scénario navigateur.

Le client HTTP centralisé, l’aperçu partagé, les sauvegardes et les repositories React se trouvent dans `src/app/api` et `src/features/clients/client.repository.ts`. Le mode Clients/Véhicules est explicitement local ou API ; les autres domaines restent locaux.

### Dépendances d’identité dans le backend

La séparation n’est pas un simple changement de DB_DATABASE :

1. La migration clients impose une clé étrangère vers `users`.
2. `Client::user()` utilise le modèle Eloquent User local.
3. Les contrôleurs et Policies reçoivent l’utilisateur Sanctum et filtrent par son identifiant.
4. `ClientService::import()` verrouille une ligne User locale pour sérialiser les imports du même compte.
5. Les migrations du projet créent également users, sessions, password_reset_tokens, personal_access_tokens, cache et jobs.

Copier toutes ces tables dans clients_db tout en les déclarant propriété d’IdentityService créerait une double source de vérité. Une clé étrangère de clients_db vers identity_db contredirait également l’indépendance demandée. La phase 2 doit définir l’identifiant du sujet authentifié, son éventuelle représentation locale minimale et le mécanisme d’exclusion concurrente des imports. Les identifiants utilisateurs actuels sont des entiers ; les UUID clients/véhicules ne doivent pas être modifiés pour résoudre ce point.

Sanctum et les cookies sont validés pour l’application actuelle. Leur partage entre plusieurs applications Laravel indépendantes n’est pas démontré par ces tests. Aucun partage généralisé d’APP_KEY, de tables de sessions ou de secrets n’est décidé ici.

### Dépendances métier de l’inventaire

| Source actuelle | Dépendance observée | Traitement à préparer |
| --- | --- | --- |
| product.storage.ts | Catégories, fournisseurs, SKU uniques sans distinction de casse ; lecture des mouvements lors d’un changement de type | Garder ces invariants dans InventoryService |
| inventory.service.ts | Produits, emplacements, quantités et valorisation | Porter les commandes métier dans des transactions serveur |
| service.storage.ts | Écritures d’interventions via saveInventoryIntervention ; lecture des clients/véhicules | Garder les interventions dans leur domaine et définir les commandes de stock associées |
| commercial.stock.ts | Modification directe de l’état local de stock pour les bons de travail | Remplacer progressivement par des commandes API idempotentes |
| inventory.backup.ts | Sauvegarde et restauration pouvant aussi écrire clients, véhicules et rendez-vous locaux | Séparer la restauration de chaque propriétaire avant le basculement vers les APIs |
| finance.service.ts / finance.attachments.ts | Références fournisseurs, clients, véhicules et justificatifs IndexedDB | Maintenir les identifiants ; ne pas intégrer toute la comptabilité à InventoryService |

Les pièces automobiles sont déjà représentées par Product et ses références fabricant/OEM/alternatives. Créer immédiatement une entité Part parallèle n’est pas justifié par les modèles examinés.

ProductCompatibility représente actuellement des marques, modèles, générations, années et motorisations de compatibilité. Ce catalogue de compatibilités n’impose pas une référence vers les véhicules privés des clients, ni un appel à ClientsService à chaque lecture de produit.

Les mouvements conservent quantité, delta physique, delta réservé et valeur. Les quantités de mouvements sont des entiers en millièmes d’unité et les montants des entiers en cents. Les nouveaux services doivent reprendre cette précision, la non-négativité des soldes, les réservations disponibles, les transferts équilibrés, les références de réception et les corrections traçables. Aucun endpoint CRUD générique ne doit permettre de réécrire librement le journal des mouvements.

```mermaid
flowchart LR
    ClientUI[Formulaires Clients et Véhicules] --> ClientRepository[Repository API existant]
    ClientRepository --> Laravel[Backend Laravel actuel]
    Laravel --> CurrentDatabase[(vicartech_db)]
    Workshop[Interventions locales] --> Inventory[État et opérations de stock locaux]
    Commercial[Documents commerciaux locaux] --> Inventory
    Inventory --> Products[Produits et fournisseurs locaux]
    Workshop --> ClientSnapshot[Aperçu partagé Clients et Véhicules]
    Commercial --> ClientSnapshot
    Accounting[Comptabilité locale] --> ClientSnapshot
```

Ce diagramme décrit les dépendances actuelles, pas un déploiement microservices.

## 4. Frontières proposées à confirmer en phase 2

| Propriétaire cible | Données et règles | Données qui restent ailleurs |
| --- | --- | --- |
| ClientsService / clients_db | Clients, véhicules, adresses et préférences, caractéristiques techniques, archivage | Comptes et mots de passe de référence ; produits et mouvements |
| InventoryService / inventory_db | Produits, catégories, fournisseurs, emplacements, achats, réceptions, retours, réservations et journal de stock | Dossiers complets d’intervention, clients privés, factures et écritures comptables |
| IdentityService / identity_db | Identité, authentification, comptes, sessions ou accès, rôles et permissions | Données métier complètes clients/inventaire |
| Domaines conservés localement pendant la transition | Rendez-vous, interventions, commercial, comptabilité, paramètres et catalogue de services | Aucune nouvelle extraction vers un service non demandé |

Une instance MariaDB peut héberger les trois bases en développement, avec des comptes distincts et des droits limités à leur propriétaire. Les relations internes gardent des clés étrangères. Les références vers un autre service utilisent des identifiants stables et des contrats explicites, sans jointure ou écriture directe dans sa base.

Le modèle actuel isole les clients par utilisateur. Le partage futur d’un stock entre plusieurs utilisateurs ou garages n’est pas défini dans les sources : il faut établir ce périmètre d’autorisation avant d’ouvrir InventoryService à plusieurs comptes. Aucun modèle de garage ou de locataire n’est inventé pendant cette analyse.

## 5. Éléments conservés et éléments à extraire

Conserver comme références : les deux projets canoniques, les formulaires, traductions, UUID, règles métier, montants, contrats API, tests et sauvegardes existants. Les routes `/api/v1/clients`, `/api/v1/vehicles`, `/api/v1/clients/import` et `/api/v1/clients/{client}/vehicles` doivent continuer à fonctionner.

La Gateway devra également préserver `/login`, `/logout`, `/sanctum/csrf-cookie` et `/api/user` tant que ces URLs sont consommées. Les chemins `/api/auth/*` et `/api/inventory/*` du document cible ne justifient pas une rupture automatique des chemins actuels.

Extraire progressivement la responsabilité d’identité, puis les règles d’inventaire aujourd’hui côté navigateur. Une transition de Gateway peut d’abord conserver le backend actuel comme upstream unique ; l’inventaire n’est routé vers son nouveau service qu’après validation de son authentification et de son contrat.

Les interventions présentes dans inventory.interventions doivent être traitées comme une dépendance historique à préserver, pas comme une preuve que tout le domaine atelier appartient à InventoryService.

## 6. Organisation physique des projets

Le workspace actuel reste la référence :

```text
~/Projects/
  garagetech-frontend/   # source canonique React
  vicartech-backend/     # source canonique du futur ClientsService
```

Les noms frontend et clients-service dans Compose sont des noms logiques ; ils n’exigent pas un renommage physique. Les futurs contextes de build doivent pointer sur ces sources, sans les copier dans un nouveau répertoire ViCarTech.

La phase 3 devra fixer l’emplacement canonique du nouveau projet InventoryService, des manifests Gateway et de l’infrastructure. Une organisation transitoire à l’intérieur des dépôts existants est possible, avec un composer.json, un lockfile, des tests et un build propres au nouveau service. Une création dans un nouveau dossier frère devra tenir compte des droits de l’espace de travail. Le choix ne doit entraîner ni deux sources actives pour un service ni une modification automatique des chemins Git.

Chaque service doit avoir sa propre image et un contexte de build limité ; une image ClientsService ne doit pas embarquer les sources d’InventoryService. La phase 3 documentera également où placer les futurs workflows de build et tests indépendants.

## 7. Ordre de réalisation et critères de sortie

Les numéros ci-dessous conservent les phases de promt7. Les décisions d’identité des phases 2 et 9 doivent précéder toute activation d’un endpoint d’inventaire ou copie opérationnelle des comptes.

| Phase | Travail prévu | Critère de sortie avant progression |
| --- | --- | --- |
| 1 — Analyse | Audit, dépendances, risques, plan | Ce document est livré ; périmètre et limites sont explicites |
| 2 — Architecture (conception livrée) | Contrats et frontières ; conception préalable de l’identité et de l’authentification interservices | Stratégie d’identité, sujet authentifié, révocation/expiration, autorisations et propriété des données documentés ; aucune confiance fondée sur des en-têtes publics |
| 3 — Organisation | Arrêter les chemins canoniques des nouveaux services et de l’infrastructure | Workspace et contextes de build décrits sans déplacement ou copie divergente |
| 4 — ClientsService | Préparer le backend existant et le schéma clients_db, en traitant ses dépendances d’identité | Tests et contrat conservés ; aucun démarrage prétendument autonome s’il dépend encore des tables d’identité d’une autre base |
| 5 — InventoryService | Nouveau Laravel indépendant, modèle issu du frontend ; commandes de stock | Validations, transactions, historique et tests propres au service ; aucun stock doublé entre deux autorités actives |
| 6 — Bases indépendantes | Migrations et utilisateurs DB distincts | Chaque service ne lit/écrit que sa base ; aucune clé étrangère interservices |
| 7 — Docker | Vérifier/installer si nécessaire avec confirmation, puis Dockerfiles et Compose | Builds reproductibles, logs, healthchecks, arrêt propre et volumes persistants réellement vérifiés |
| 8 — Gateway | Nginx et routage compatible des APIs et de l’authentification | Méthodes, corps, en-têtes et cookies préservés ; services internes non publiés directement |
| 9 — Identité | Implémenter la conception préalable, sans sécurité maison | Chaque service vérifie les accès et les permissions ; un refus/une panne d’identité ne permet pas un accès anonyme |
| 10 — Communications | Contrats REST avec timeouts, identification, erreurs et idempotence | Pas de dépendance circulaire ; politique de reprise définie ; événements seulement documentés à ce stade |
| 11 — React | Passer le HTTP centralisé par la Gateway et ajouter le repository inventaire | Formulaires et modules consommateurs validés ; pas d’adresse de conteneur dans les composants |
| 12 — Migration | Répéter puis réaliser la copie additive vicartech_db vers clients_db, et l’import local d’inventaire prévu | Sauvegardes vérifiées, UUID/JSON/historiques comparés, bilan d’import, bascule et retour arrière documentés |
| 13 — Intégration | Scénarios React/Gateway/services/MariaDB et reconstruction d’un seul service | Exécution réelle réussie ; données conservées et autre service disponible après rebuild/redémarrage ciblé |
| 14 — K3s | Préparer les contraintes et la documentation | Stratégie probes, secrets, Ingress et persistance/sauvegarde décrite ; aucune installation Kubernetes |
| 15 — Documentation et normes | Consolider les décisions au fil des phases, puis compléter AGENTS.md | Documentation fidèle à ce qui a été vérifié, commandes et limites explicites |
| 16 — Livraison | Bilan et procédure de déploiement indépendant | L’architecture n’est déclarée terminée qu’après les tests de la phase 13 |

Les étapes 4 à 8 peuvent produire des éléments de préparation avant l’extraction effective de l’identité. Elles ne doivent pas rendre publique une API métier non protégée. Les trois bases ne sont pas créées pendant la phase 1.

## 8. Risques et protections prévues

| Risque identifié | Protection et preuve attendue |
| --- | --- |
| Références utilisateurs cassées après copie de clients | Inventorier les entiers users.id et clients.user_id ; documenter le sujet d’identité ; tester les autorisations avant/après |
| Interventions ou documents perdus lors de l’extraction du stock | Exporter les formats existants ; conserver les UUID ; traiter les anciennes interventions comme une projection/transition explicitement définie |
| Deux sources actives de stock après bascule partielle | Fixer une autorité par domaine et un mode explicite ; pas de repli silencieux local en cas de panne API |
| Double consommation ou réservation après retry | Clé d’opération idempotente et contraintes/transactions serveur ; comparer soldes, réservations et valorisation après répétition |
| Ancien backup inventaire qui réécrit des domaines externes | Séparer la restauration de produits/stock de celle des clients, véhicules et rendez-vous |
| Changement de cookies, chemin ou origine derrière Nginx | Tests login/logout, CSRF, 401/403/419, en-têtes et expiration ; conserver les chemins actuellement consommés |
| Sécurité interservices fondée sur une clé globale ou la seule Gateway | Stratégie d’identité documentée puis validation dans chaque service ; secrets propres et droits limités |
| Perte de données de conteneurs | Volumes persistants ; tests d’arrêt/redémarrage ; aucune suppression automatique de volumes |
| Retour à l’ancienne base après de nouvelles écritures | Fenêtre de bascule contrôlée et journalisation/reconciliation définie ; ne pas présenter un simple changement d’URL comme un rollback de données |
| Effacement de changements Git existants | Aucun reset, réinitialisation, déplacement de dépôt, commit ou push automatique |

## 9. Sauvegardes et migration à préparer

Avant toute modification de schéma sensible, séparation d’identité ou bascule :

1. Réaliser une nouvelle sauvegarde cohérente de vicartech_db, avec vérification du fichier et répétition de sa restauration sur une base isolée. La sauvegarde du 12 novembre précédant la création des tables n’est pas une sauvegarde actualisée de toutes les fiches futures.
2. Inventorier tables, schémas, propriétaires, nombres de lignes, UUID, dates, suppressions logiques et documents JSON, y compris l’ancienne colonne address.
3. Exporter les collections locales clients/véhicules, produits/catégories/fournisseurs, inventaire, rendez-vous, interventions, commercial et comptabilité, sans les effacer. Inclure les justificatifs IndexedDB dans leur sauvegarde dédiée.
4. Préparer une copie contrôlée et répétable vers des bases isolées. Vérifier les propriétaires d’identité, les liens client-véhicule, le journal de stock et les références des autres modules.
5. Définir le traitement des écritures pendant la bascule : fenêtre sans écritures ou mécanisme de rattrapage explicitement testé. Ne pas improviser une double écriture entre les bases.
6. Conserver la base source ; basculer la configuration uniquement après rapprochement et tests. Documenter le retour arrière en tenant compte des écritures nouvelles avant de rouvrir le service.

Aucune de ces opérations de migration n’est exécutée pendant la phase 1. Aucun mot de passe existant n’est modifié et aucune table source n’est supprimée.

## 10. Validation disponible et limites de l’audit

La livraison précédente documente 254 tests frontend, 26 tests backend avec 181 assertions sur SQLite et MariaDB isolés, ainsi qu’un scénario Chromium réel réussi : voir [clients-vehicles-api.md](clients-vehicles-api.md) et [clients-vehicles-e2e-report.json](clients-vehicles-e2e-report.json).

Ces résultats concernent l’architecture actuelle. Les tests n’ont pas été relancés pour cet ajout documentaire et ne démontrent ni un passage par une Gateway, ni le fonctionnement d’InventoryService, ni un redémarrage de conteneurs. Aucun de ces nouveaux tests d’intégration n’est déclaré réussi.

L’analyse porte sur le code et les configurations accessibles. Elle ne constitue pas un nouvel inventaire du contenu réel de vicartech_db ni du navigateur habituel. Les volumes réels à migrer, les droits de création des futures bases, la disponibilité Docker et le déploiement K3s restent à vérifier dans les phases correspondantes.

## 11. Phase 2 livrée et prochaine phase

La conception demandée en phase 2 est terminée. Les documents suivants arrêtent les responsabilités, frontières et contrats à mettre en œuvre :

- [Architecture et diagrammes](microservices-architecture.md).
- [Propriété des bases, sémantique de user_id, projection locale et migration](database-ownership.md).
- [Analyse Sanctum, comparaison OAuth/OIDC et authentification retenue](authentication.md).
- [Règles SQL + JSON par service](hybrid-sql-json.md).
- [Organisation Compose et préparation K3s](docker-development.md).
- [Gateway, routage et frontières de confiance](api-gateway.md).

Décisions principales : préserver les identifiants du propriétaire actuel, utiliser une projection locale minimale sans mot de passe/permission, garder les sessions dans IdentityService, vérifier les requêtes via un contrat interne mTLS puis les Policies locales, et maintenir les contrats publics existants. Les clés étrangères actuelles restent inchangées ; les contraintes futures vers des projections seront locales à chaque nouvelle base.

La première séparation reste limitée à un propriétaire utilisateur par domaine. Un partage entre garages/utilisateurs ou une fédération OIDC ultérieure demandera une évolution explicite. Le risque de dépendance synchrone à Identity et celui lié au transport des cookies opaques sont documentés, sans les masquer derrière une simple appartenance au réseau Docker.

**Nous pouvons passer à la phase 3 : organisation des projets et des contextes de build.** Les deux projets existants restent canoniques et ne sont pas déplacés automatiquement. La phase 3 fixera les emplacements des nouveaux services, Gateway et infrastructure.

La création des nouvelles bases, le remplacement futur des dépendances User, la réalisation du guard distant, le provisionnement mTLS et les tests d’authentification précèdent toute activation effective des nouveaux services. L’installation de Docker/Kubernetes, la copie des données et les tests de redéploiement ne sont pas réalisés pendant cette conception.

Seuls des documents ont été ajoutés ou modifiés en phase 2. Les tests applicatifs antérieurs ne sont pas relancés pour ces documents et ne sont pas présentés comme une preuve de l’architecture cible. Les deux AGENTS.md continuent à s’appliquer ; les directives d’architecture sont consignées dans les documents ci-dessus pour les phases suivantes.


## 12. Livraison de phase 3 — structure et préparation Docker

Le troisième projet est créé dans `/home/vitalie/Projects/vicartech-infrastructure`.
Les deux projets applicatifs conservent leurs chemins. Leurs nouveaux Dockerfiles
et fichiers `docker/` préparent les builds sans modifier les routes, migrations,
modèles, tests, fichiers `.env` ou données existantes.

La configuration Compose prépare Gateway, React et le backend courant. MariaDB
reste un service optionnel, protégé contre l’initialisation d’un volume vide.
Aucun transfert de données n’est effectué. InventoryService dispose uniquement
d’un emplacement et d’une recette de build ; il ne figure pas parmi les services
actifs. L’authentification Sanctum reste dans le backend pendant cette transition.

- [Structure livrée](project-structure.md).
- [Préparation Docker et commandes](../../vicartech-infrastructure/docs/docker-development.md).
- [Déploiement, sauvegardes et conditions de bascule](deployment-strategy.md).

Les chemins, YAML, exclusions de secrets et scripts shell ont été vérifiés
statiquement. Docker et Compose sont absents : aucun build, contrôle officiel
`docker compose config`, démarrage ou test HTTP n’a été réalisé.

La préparation documentaire de phase 4 peut commencer. Toute exécution de cette
infrastructure nécessite d’abord l’installation de Docker après confirmation,
la mise à disposition privée des secrets et la validation de l’accès à la base
existante. La séparation d’Identity et l’activation d’Inventory restent soumises
aux contrôles d’authentification et de propriété des données de phase 2.


## 13. Phase 4 — builds et sauvegarde, activation en attente

Docker et Compose sont installés. Les images ClientsService et Gateway sont
construites ; les contrôles Composer, PHP, Apache, Nginx, permissions et routes
passent en conteneurs isolés. Une sauvegarde privée de vicartech_db est réalisée
et contrôlée structurellement, sans restauration ni modification de la source.

Le premier démarrage connecté n’est pas encore réalisé : MariaDB écoute sur
loopback et le compte courant est limité à localhost. L’utilisateur demande de
préparer les changements précis avant application. Une proposition réseau/SQL
non active est livrée ; son application attend une confirmation distincte.

Voir le [rapport de phase 4](clients-service-docker-phase4.md) pour les images,
ports, contrôles, sauvegarde, limites et étapes suivantes. Cette étape ne réalise
pas encore le schéma clients_db ni l’extraction d’IdentityService.


## 14. Phase 4B — proposition de connectivité soumise à autorisation

Le build TLS et le démarrage HTTP isolé de ClientsService sont validés. Une
nouvelle sauvegarde de vicartech_db et des copies privées de sa configuration
lisible sont préparées avant tout changement réseau.

La [proposition détaillée de phase 4B](../../vicartech-infrastructure/proposals/phase4b/README.md)
remplace le plan historique ouvrant bind-address sur toutes les interfaces.
Elle conserve MariaDB sur loopback et utilise un relais systemd lié au seul
bridge Docker dédié vers le socket Unix existant, avec filtre par IP et compte
SELECT propre. Aucun redémarrage MariaDB ni changement de son compte Ubuntu
n’est prévu. Les fichiers proposés sont validés statiquement et par Compose ;
ils ne sont pas appliqués.

L’inventaire administratif complet des comptes et des règles effectives du
pare-feu reste requis ; sudo demande une authentification indisponible dans la
session. L’application et les essais SQL depuis Docker attendent l’autorisation
explicite de l’utilisateur. Aucune donnée client n’est modifiée.


## 15. Décision suivante — copie MariaDB dans Docker Compose

L’audit administrateur communiqué par l’utilisateur confirme les comptes SQL
locaux, UFW inactif et Docker utilisant iptables/nftables. La décision remplace
le relais systemd et le montage du socket Ubuntu par une instance MariaDB Docker
indépendante, avec son volume, ses comptes et une copie initiale vicartech_db.

La [préparation détaillée](../../vicartech-infrastructure/database-copy/README.md)
et le [Compose autonome](../../vicartech-infrastructure/compose.database-copy.yaml)
sont livrés. Le dump vérifié est épinglé par SHA-256 ; aucune table système Ubuntu
ou permission globale n’est restaurée. Les modèles et références SQL + JSON
restent inchangés ; la séparation clients_db/inventory_db/identity_db est différée.

Les validations statiques passent. Aucun nouveau conteneur, réseau ou volume
n’est créé, aucun compte n’est modifié et aucun import n’est exécuté. La création
de la copie et sa restauration attendent l’accord explicite. MariaDB et le
backend Ubuntu restent inchangés et /api/health du backend répond HTTP 200.


## 16. Copie MariaDB Docker — restauration autorisée et validée

L’utilisateur a autorisé la création de l’instance isolée et l’import du dump
vérifié. Le projet vicartech-copy est en fonctionnement : MariaDB et ClientsService
healthy, réseau interne 172.29.60.0/24, aucun port publié et volume nommé neuf.
Les 12 schémas et instructions de données sont identiques à la sauvegarde avant
et après redémarrage du seul conteneur MariaDB. La connexion SQL Laravel avec le
compte dédié et /api/health HTTP 200 sont validées. Tous les .env préexistants et
les contrôles MariaDB/backend Ubuntu restent inchangés.

Voir le [rapport détaillé](../../vicartech-infrastructure/docs/mariadb-docker-restoration-report.md).
Le nouveau .env.database-copy contient seulement le chemin des secrets hors dépôt.
Le snapshot ne contient aucun utilisateur applicatif : un login réussi et les
scénarios CRUD avec données de test restent à autoriser et réaliser uniquement
dans la copie. Aucune séparation clients_db/inventory_db/identity_db ou bascule
frontend n’est encore effectuée ; le relais systemd n’est pas appliqué.


## 17. Phase 5 demandée — ClientsService et véhicules validés

L’audit des contrats Laravel/TypeScript et le scénario React réel sur MariaDB
Docker sont terminés. La collision entre quotas général/import est corrigée et
couverte par un test de régression. Résultats : 27 tests Laravel / 206 assertions,
254 tests frontend, build TypeScript/Vite et scénario Chromium réussis.

Deux comptes de validation aux mots de passe aléatoires sont présents uniquement
dans la copie. Cookies, CSRF, Policies, CRUD, archivage, dernier véhicule, import
sauvegardé/idempotent et conservation de localStorage sont validés. Les empreintes
des 12 tables sont inchangées après redémarrage des conteneurs ; la reconnexion
React après redémarrage réussit. Ubuntu et les .env préexistants restent intacts.

Voir le [rapport de phase 5](clients-service-phase5-report.md). Les bases restent
regroupées dans la copie vicartech_db pour cette transition ; Identity et Inventory
ne sont pas encore extraits. Les données réelles du navigateur ne sont pas importées
automatiquement et aucun nettoyage des fixtures n’est effectué.
