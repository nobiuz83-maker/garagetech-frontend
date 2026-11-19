# API Clients et Véhicules

React utilise les formulaires existants et un repository HTTP centralisé pour lire et modifier les entités Laravel. MariaDB conserve les identifiants, relations et critères de recherche en SQL, et les objets facultatifs dans des documents JSON versionnés. La matrice complète des propriétés est dans [client-vehicle-data-contract.md](client-vehicle-data-contract.md) ; les décisions de stockage sont dans [hybrid-data-architecture.md](hybrid-data-architecture.md).

## Modèles, stockage et relations

| Table | Colonnes SQL | Document JSON `data` |
| --- | --- | --- |
| clients | id UUID, user_id FK users, first_name, last_name, phone, email, created_at, updated_at, deleted_at | schemaVersion: 1, address, preferences, additionalInformation, legacyProperties pour les imports historiques |
| vehicles | id UUID, client_id FK clients, make, model, year, vin, license_plate, created_at, updated_at, deleted_at | schemaVersion: 1, engine, transmission, tires, locksmith, legacyProperties pour les imports historiques |

`Client::vehicles()` est une relation HasMany et `Vehicle::client()` une relation BelongsTo. `Client::user()` rattache les fiches au compte connecté. Les clés étrangères refusent les suppressions physiques en présence de relations. Le backend utilise SoftDeletes : archiver un client archive ses véhicules dans une transaction, sans supprimer les lignes ni leurs identifiants. Le dernier véhicule actif d’un client est protégé. L’ancienne colonne JSON `clients.address` reste une sauvegarde historique ; `data.address` constitue la source courante, exposée directement sous `address` par la Resource.

Exemples de documents réellement acceptés, avec toutes les sections métier facultatives :

```json
{
  "schemaVersion": 1,
  "address": { "formatted": "125 Principale", "houseNumber": "125", "street": "Principale", "city": "Shawinigan", "province": "QC", "postalCode": "G9N 1A1", "country": "Canada", "countryCode": "CA", "provinceCode": "QC" },
  "preferences": { "language": "fr", "preferredContactMethod": "sms" }
}
```

```json
{
  "schemaVersion": 1,
  "engine": { "displacement": 2.0, "fuelType": "gasoline", "engineCode": "" },
  "transmission": { "type": "automatic", "gears": 6 }
}
```

MariaDB 10.6 représente JSON par LONGTEXT avec validation. Aucun index de propriété JSON n’est ajouté sans besoin de recherche. VIN et immatriculation gardent leurs index SQL existants. Aucun type de client, nom commercial ou attribut technique supplémentaire n’est imposé aux anciennes fiches.

## Routes

Toutes les routes métier utilisent le préfixe existant `/api/v1` et les middlewares `auth:sanctum` et de limitation des requêtes.

| Méthode | Route | Comportement |
| --- | --- | --- |
| GET | /api/v1/clients | collection paginée avec véhicules |
| POST | /api/v1/clients | création atomique d’un client et de ses véhicules |
| GET | /api/v1/clients/{client} | fiche et véhicules, autorisation du compte |
| PUT | /api/v1/clients/{client} | sauvegarde complète, liste des véhicules remplacée |
| PATCH | /api/v1/clients/{client} | seules les propriétés présentes sont modifiées ; une liste vehicles fournie remplace la liste |
| DELETE | /api/v1/clients/{client} | archivage transactionnel du client et de ses véhicules |
| GET | /api/v1/clients/{client}/vehicles | véhicules paginés du client autorisé |
| GET, POST | /api/v1/vehicles | liste paginée ou création pour un client du compte |
| GET, PUT, PATCH, DELETE | /api/v1/vehicles/{vehicle} | lecture, sauvegarde complète, modification partielle ou archivage |
| POST | /api/v1/clients/import | import transactionnel et idempotent ; rapport des créations et fiches déjà présentes |
| GET | /api/user | vérification de la session authentifiée |
| GET | /sanctum/csrf-cookie | initialisation CSRF |
| POST | /login | connexion par session et rotation de l’identifiant de session |
| POST | /logout | déconnexion, invalidation de session et renouvellement CSRF |

Une réponse individuelle suit `{ "data": { "id": "...", "data": { "schemaVersion": 1 }, "...": "..." } }`. Les Resources forcent l’enveloppe externe pour éviter une collision avec le document `data` de l’entité. L’adresse n’est pas dupliquée dans le document exposé au frontend.

Les collections utilisent `data`, `links`, `meta`, avec `page >= 1` et `perPage` entre 1 et 100 (défaut 100). `search` recherche les mots dans les colonnes SQL autorisées et traite `%` et `_` littéralement. `sort` accepte `createdAt`, `firstName`, `lastName` pour les clients ; `createdAt`, `make`, `model`, `year` pour les véhicules. `direction` vaut `asc` ou `desc`. Les véhicules acceptent aussi `clientId`, `make` et `year` comme filtres. Toutes les requêtes restent limitées au compte connecté.

## Validation et mises à jour

Les Form Requests partagées distinguent création/PUT et PATCH. Les noms, marque et modèle sont obligatoires lors d’une sauvegarde complète. Téléphone, courriel, VIN et plaque peuvent être vides ; les courriels ordinaires renseignés sont validés. Une création de client requiert au moins un véhicule ; un import peut préserver un ancien client sans véhicule. L’année est comprise entre 1886 et l’année suivante. Le propriétaire d’un véhicule est immuable.

Les documents doivent porter `schemaVersion: 1` et ne peuvent contenir que les sections et propriétés déclarées. Les archives historiques sont réservées à l’import contrôlé. Les propriétés omises sont conservées. Les chaînes techniques facultatives acceptent null ; l’adresse est un remplacement complet, ou null pour la retirer. Les écritures d’un même client et de ses véhicules partagent un verrou transactionnel. Les modifications de chemins JSON distincts sont fusionnées ; la dernière écriture d’un même chemin gagne.

## Authentification et HTTP

Le navigateur utilise des cookies de session avec `credentials: include`. Le cookie de session Laravel est HttpOnly et SameSite=Lax par défaut ; le cookie XSRF-TOKEN est lisible pour alimenter l’en-tête X-XSRF-TOKEN. Aucun jeton d’accès n’est écrit dans localStorage. Sanctum et CSRF restent actifs lors du test navigateur.

Les origines CORS sont explicites, avec cookies autorisés. Utiliser `http://localhost:5173` et `http://localhost:8000` ensemble ; un usage de 127.0.0.1 doit être configuré de manière cohérente pour les deux services et les domaines Sanctum. En production, configurer HTTPS, le cookie Secure et les origines réelles.

Le client HTTP impose un délai de 20 secondes et annule la requête expirée. Il distingue les erreurs réseau, les réponses invalides, 401/419, 403, 404, 409, 422 et 429 avec des messages FR/EN. Les erreurs 422 conservent leurs chemins de validation sans afficher directement les messages techniques du serveur. Un 401 ou 419 sur une opération de formulaire ramène également à la connexion et retire l’aperçu serveur de l’interface.

## Repositories et modules encore locaux

`VITE_CLIENT_DATA_SOURCE=api` sélectionne explicitement l’API ; `local` sélectionne les fonctions locales existantes. Cette convention est conservée pour éviter une seconde configuration parallèle. `VITE_API_BASE_URL` fixe l’origine Laravel. Une erreur API ne déclenche aucun basculement vers localStorage.

Le repository API charge toutes les pages avant de publier l’aperçu partagé des clients et véhicules ; une page défaillante conserve l’aperçu précédent. Les modules rendez-vous, interventions, commercial et comptabilité continuent à utiliser leurs propres données locales et les mêmes identifiants métier. La création rapide d’un client depuis les interventions utilise également le repository API dans ce mode.

Avant de retirer une fiche de l’interface, les opérations de suppression et de retrait des véhicules vérifient les références locales connues. Une référence historique, ou un historique local illisible, bloque l’opération avec un message traduit. En mode API, cette vérification complète l’archivage serveur. Le serveur ne peut pas inspecter le localStorage d’un autre navigateur ; la conservation physique des lignes SQL reste donc nécessaire.

## Tests et exécution

```bash
npm run build
npm run lint
npm test
```

Les tests Vitest fixent leur source de données indépendamment de `.env.local`. Les tests API choisissent explicitement leur mode. Ils couvrent formulaires, repositories, conservation, références, erreurs HTTP, CSRF envoyé par le client, délais d’attente et expiration de session.

Backend : les tests `IsolatedDatabaseTransactions` vérifient la connexion, appliquent les migrations ordinaires puis annulent les données de chaque test par transaction. Ils acceptent uniquement SQLite `:memory:` ou une base MariaDB nommée `vicartech_test*`. Aucun reset destructif de schéma n’est nécessaire.

```bash
php artisan migrate:status
php artisan route:list --path=api
php artisan test
```

Dans cet environnement, le pilote SQLite temporaire peut être chargé pour la commande et ses sous-processus avec `PHP_INI_SCAN_DIR=/etc/php/8.3/cli/conf.d:/tmp/vicartech-php-config php artisan test --compact`. L’installation système de PHP reste inchangée.

Le scénario navigateur durable est `tests/e2e/clients-vehicles.e2e.mjs` (`npm run test:e2e`). Il exige une instance MariaDB distincte, un serveur PHP exécutant `tests/browser-router.php` avec APP_ENV=local, un frontend de test et Playwright. Le routeur de test vérifie le nom de la base sur chaque requête. `tests/browser-fixture.php prepare` applique les migrations ordinaires et génère un compte et un mot de passe aléatoires dans un fichier temporaire 0600. Le scénario ne doit jamais être dirigé vers `vicartech_db`.

Les variables requises sont `VICARTECH_PLAYWRIGHT_MODULE`, `PLAYWRIGHT_BROWSERS_PATH`, `VICARTECH_E2E_CREDENTIALS`, les paramètres DB de l’instance isolée et, facultativement, `VICARTECH_E2E_FRONTEND_URL`, `VICARTECH_E2E_BACKEND_URL`, `VICARTECH_E2E_BACKEND_DIRECTORY` et `VICARTECH_E2E_ARTIFACTS`. Les ports de test par défaut sont 5174/8001 afin de laisser l’application habituelle sur 5173/8000.

## Limites et suite

Les champs techniques optionnels n’ont pas de nouvel éditeur : les formulaires existants sont conservés. L’aperçu partagé charge toutes les fiches ; une pagination à la demande nécessitera l’adaptation coordonnée des modules consommateurs. Une suppression de section JSON complète et le contrôle optimiste des écritures d’un même chemin ne sont pas proposés. Les données des autres modules restent liées au navigateur et ne bénéficient pas encore d’une isolation serveur par compte.

L’import effectif du navigateur habituel reste une action utilisateur : télécharger la sauvegarde, vérifier le rapport et conserver les originaux. Aucun import automatique des autres modules, aucun commit ni push ne fait partie de cette livraison.

## Fichiers du complément livré

Créés dans le frontend :

- `src/app/api/ClientApiToolbar.tsx`, `clientApiToolbarContext.ts` : commandes API intégrées à la mise en page responsive.
- `src/app/api/localClientVehicleBackup.ts` : export JSON et copie locale datée.
- `src/app/api/localDataReferences.ts`, `localDataReferences.test.ts` : audit et protection des références historiques, y compris comptables.
- `src/app/api/httpClient.test.ts` : cookies, CSRF, délais d’attente et erreurs d’authentification.
- `tests/e2e/clients-vehicles.e2e.mjs` : scénario navigateur réel et lecture directe de MariaDB.
- `docs/clients-vehicles-api.md`, `docs/localstorage-migration.md`, `docs/clients-vehicles-e2e-report.json` : contrat, procédure et preuve d’exécution.

Modifiés dans le frontend : `src/app/api/httpClient.ts`, `ClientApiBoundary.tsx`, `src/components/layout/AppLayout.tsx`, `src/features/clients/client.repository.ts`, `client.storage.ts`, `ClientsPage.tsx`, `client-import.test.ts`, `client-api-ui.test.tsx`, `src/features/vehicles/vehicle.storage.ts`, `src/app/i18n/errors.ts`, les deux traductions `api.json`, `package.json`, `docs/hybrid-data-architecture.md` et `docs/client-vehicle-data-contract.md`.

Créés dans le backend : `tests/IsolatedDatabaseTransactions.php`, `tests/browser-fixture.php` et `tests/browser-router.php`. Modifiés : `app/Services/ClientService.php` (compteurs d’import) et les quatre tests Feature Clients/Véhicules/Session pour utiliser les transactions isolées. Les résumés architecturaux existent déjà dans la section 15 des deux `AGENTS.md` et restent applicables.

## Preuve du scénario navigateur

Le [rapport Chromium](clients-vehicles-e2e-report.json) enregistre une exécution réussie le 12 novembre 2026 à 13 h 28, heure de Toronto. Chaque étape utilise le véritable React, Laravel et MariaDB, sur les ports de test 5174/8001 et la base `vicartech_test_e2e_20261112`. Les captures desktop et téléphone sont référencées dans le rapport. Le scénario vérifie explicitement la base cible, 401 sans session, 419 sans CSRF, le cookie HttpOnly, la création avec deux véhicules, l’adresse JSON, le rechargement, les modifications, la lecture directe en base, l’absence de débordement à 375 px, les téléchargements de sauvegarde, l’import répété, la conservation locale, la protection de l’historique et la déconnexion.

Les serveurs et l’instance MariaDB réservés à ces tests ont été arrêtés après validation. Les services habituels 5173/8000 n’ont pas été remplacés par ces instances. Aucune manipulation manuelle n’est nécessaire pour conclure ce scénario isolé.

Pour les données réelles, il reste à se connecter dans le navigateur habituel, conserver sa sauvegarde téléchargée et lancer l’import souhaité. Examiner le rapport d’import et les fiches avant toute réconciliation d’anciens doublons. Les futures migrations des rendez-vous, interventions et documents doivent reprendre la même procédure avec des clés étrangères serveur.

## Résultats finaux

- Frontend : `npm run lint` et `npm run build` réussis ; `npm test` réussit avec 26 fichiers et 254 tests.
- Backend : `php artisan test --compact` réussit sur SQLite en mémoire et sur MariaDB 10.6 isolée, avec 26 tests et 181 assertions sur chaque moteur. Pint réussit sur les fichiers PHP concernés.
- Scénario Chromium réel : réussi, avec Sanctum et CSRF actifs, vérification SQL/JSON directe et captures à 1280 px et 375 px.
- `php artisan migrate:status` confirme les trois migrations Clients/Véhicules appliquées ; `route:list --path=api` expose les 14 routes API attendues, dont santé et session.
- Aucune nouvelle migration n’était nécessaire pour ce complément. Les modifications Git déjà présentes ont été conservées ; aucun commit ou push n’a été effectué.

La compilation signale encore le volume du bundle principal supérieur à 500 kB. Ce point de performance préexistant n’empêche ni la compilation ni l’exécution ; son traitement demande un découpage des modules chargé à la demande.
