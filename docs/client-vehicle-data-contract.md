# Contrat Clients et Véhicules

Cette matrice décrit les propriétés réellement présentes dans React et leur source de vérité Laravel. Les exemples de type de client, nom commercial ou données techniques du document de mission ne rendent aucun nouveau champ obligatoire.

## Propriétés principales

Dans les tableaux, POST/PUT désigne le contrat complet actuel ; PATCH conserve toute propriété omise. Une création de client inclut au moins un véhicule. L’import contrôlé accepte également les clients historiques sans véhicule.

| Modèle TypeScript / API | Type | Présence et défaut | Stockage | Validation serveur | Formulaire et usages |
| --- | --- | --- | --- | --- | --- |
| Client.id | string UUID | généré à la création ; conservé à l’import | clients.id | UUID à l’import, identifiant non modifiable | sélection, rendez-vous, interventions, service, commercial, comptabilité |
| Client.firstName | string | obligatoire POST/PUT, sans défaut | clients.first_name | non vide, max 255 | ClientForm, recherche, affichage du propriétaire |
| Client.lastName | string | obligatoire POST/PUT, sans défaut | clients.last_name | non vide, max 255 | ClientForm, recherche, affichage du propriétaire |
| Client.phone | string | présent POST/PUT ; vide autorisé, défaut SQL `''` | clients.phone | nullable à l’entrée, max 255 ; null devient `''` | ClientForm, recherche, listes |
| Client.email | string | présent POST/PUT ; vide autorisé, défaut SQL `''` | clients.email | courriel RFC si renseigné, max 255 ; null devient `''` | ClientForm, recherche, listes ; l’import préserve le format historique |
| Client.address | Address, facultatif | aucun objet inventé ; null en écriture efface l’adresse | clients.data.address | objet fermé, voir détails ci-dessous | AddressFields, ClientForm |
| Client.data | ClientDocument, facultatif | nouvelle écriture versionnée ; lecture des anciens documents avec version 1 | clients.data hors address | sections autorisées seulement | conservé par l’API ; pas d’éditeur supplémentaire dans les formulaires actuels |
| Client.createdAt | string ISO UTC | généré ; date originale conservée à l’import | clients.created_at | date à l’import ; stockage avec millisecondes | références historiques |
| ClientWithVehicles.vehicles | Vehicle[] | lecture incluse ; au moins un à la création ; PUT remplace la liste | relation vehicles.client_id | max 100 par sauvegarde, UUID distincts, appartenance vérifiée sous transaction | ClientForm, aperçu partagé |
| Vehicle.id | string UUID | généré ; identifiant original conservé à l’import | vehicles.id | UUID à l’import et pour les véhicules conservés | tous les modules liés aux véhicules |
| Vehicle.clientId | string UUID | obligatoire POST/PUT ; facultatif PATCH, propriétaire immuable | vehicles.client_id | client actif du compte connecté, clé étrangère SQL | sélection du propriétaire, service, commercial, comptabilité |
| Vehicle.make | string | obligatoire POST/PUT, sans défaut | vehicles.make | non vide, max 255 | VehicleFields, recherche et filtre |
| Vehicle.model | string | obligatoire POST/PUT, sans défaut | vehicles.model | non vide, max 255 | VehicleFields, recherche |
| Vehicle.year | integer | obligatoire POST/PUT ; formulaire initialisé à l’année actuelle | vehicles.year | 1886 à année actuelle + 1 | VehicleFields, recherche, filtre et tri |
| Vehicle.vin | string | présent POST/PUT, vide autorisé, défaut SQL `''` | vehicles.vin | max 255 ; null devient `''` | VehicleFields, recherche indexée |
| Vehicle.licensePlate | string | présent POST/PUT, vide autorisé, défaut SQL `''` | vehicles.license_plate | max 255 ; null devient `''` | VehicleFields, recherche indexée |
| Vehicle.data | VehicleTechnicalData, facultatif | caractéristiques absentes conservées absentes | vehicles.data | sections et propriétés fermées | conservation API ; champs techniques sans nouvel écran |
| Vehicle.createdAt | string ISO UTC | généré ; date originale conservée à l’import | vehicles.created_at | date à l’import ; stockage avec millisecondes | historiques |
| Champs internes non exposés | UUID / bigint / dates | gérés par Laravel | clients.user_id, updated_at, deleted_at | Policies et clés étrangères ; suppression logique | isolation des comptes et archivage |

VIN et immatriculation ne deviennent pas arbitrairement uniques et aucun VIN historique court n’est rejeté par une nouvelle règle de longueur 17. Un durcissement métier ultérieur nécessitera une analyse des données et une migration explicite.

## Adresse

Une adresse fournie remplace l’objet entier afin d’effacer les anciennes coordonnées lorsqu’une adresse est modifiée manuellement. La Resource expose toujours `address` directement, jamais une seconde copie dans `client.data`. L’ancienne colonne `clients.address` reste une sauvegarde historique avec lecture de secours si `data.address` n’existe pas. Une valeur explicitement nulle dans le nouveau document désactive ce secours et omet `address` de la réponse.

| Propriété API / Address | Type | Présence et défaut | Stockage | Validation / usage |
| --- | --- | --- | --- | --- |
| formatted | string | présente dans une adresse fournie, vide autorisé | data.address.formatted | max 1000 ; AddressFields et suggestions |
| houseNumber | string | idem | data.address.houseNumber | max 1000 ; numéro civique existant, sans renommage streetNumber |
| street | string | idem | data.address.street | max 1000 ; AddressFields |
| city | string | idem | data.address.city | max 1000 ; AddressFields |
| province | string | idem | data.address.province | max 1000 ; AddressFields |
| postalCode | string | idem | data.address.postalCode | max 1000 côté API ; validation et normalisation canadiennes existantes dans React |
| country | string | idem | data.address.country | max 1000 ; AddressFields |
| countryCode | string | idem | data.address.countryCode | max 1000 ; sélection du pays |
| provinceCode | string | idem | data.address.provinceCode | max 1000 ; sélection de province |
| latitude | number | facultative, aucun défaut | data.address.latitude | -90 à 90 ; suggestions |
| longitude | number | facultative, aucun défaut | data.address.longitude | -180 à 180 ; suggestions |
| source | 'geoapify' ou 'manual' | facultative | data.address.source | valeurs fermées ; confirmation de saisie |
| manualConfirmed | boolean | facultative | data.address.manualConfirmed | booléen ; validation du formulaire |

Les chaînes d’adresse vides converties en null par le middleware Laravel sont normalisées à `''` avant stockage pour respecter les types React.

## Documents facultatifs

Les propriétés ci-dessous n’ont aucun défaut métier et ne sont pas ajoutées aux fiches existantes. Les objets fournis doivent contenir uniquement les clés déclarées. Les chaînes facultatives peuvent être nulles pour représenter une valeur effacée ; les nombres fournis doivent rester valides.

| Propriété JSON / TypeScript / API | Type | Validation |
| --- | --- | --- |
| data.schemaVersion | literal 1 | obligatoire dès qu’un document est fourni, y compris dans un véhicule imbriqué |
| Client.data.preferences.language | 'fr' ou 'en' | facultative, valeurs fermées |
| Client.data.preferences.preferredContactMethod | 'sms', 'email' ou 'phone' | facultative, valeurs fermées |
| Client.data.additionalInformation.notes | string ou null | facultative, max 10000 |
| Vehicle.data.engine.displacement | number | facultative, >= 0 |
| Vehicle.data.engine.fuelType | string ou null | facultative, max 100 |
| Vehicle.data.engine.engineCode | string ou null | facultative, max 100 |
| Vehicle.data.transmission.type | string ou null | facultative, max 100 |
| Vehicle.data.transmission.gears | integer | facultative, 1 à 30 |
| Vehicle.data.tires.front | string ou null | facultative, max 100 |
| Vehicle.data.tires.rear | string ou null | facultative, max 100 |
| Vehicle.data.locksmith.keyType | string ou null | facultative, max 100 |
| Vehicle.data.locksmith.immobilizerGeneration | string ou null | facultative, max 100 |
| Vehicle.data.locksmith.remoteFrequencyMHz | number | facultative, >= 0 |
| data.legacyProperties | objet JSON | import contrôlé uniquement, max 64 KiB par entité ; archive sans effet métier |

L’import archive les propriétés inconnues, y compris dans les sections connues, avec leurs chemins et valeurs d’origine (chaînes vides et espaces compris). Les versions de schéma inconnues et les valeurs métier de type invalide restent refusées. Les archives existantes ne sont pas renvoyées par React dans les sauvegardes ordinaires. Les formulaires qui ne modifient pas les documents les omettent afin de préserver les données du serveur et les modifications concurrentes.

## Routes et collections

Le préfixe existant `/api/v1` est conservé : les routes indicatives `/api/clients` ne créent pas une seconde API parallèle.

- `/api/v1/clients` et `/api/v1/vehicles` : GET, POST.
- `/api/v1/clients/{client}` et `/api/v1/vehicles/{vehicle}` : GET, PUT, PATCH, DELETE.
- `/api/v1/clients/{client}/vehicles` : GET, autorisation du client avant lecture.
- `/api/v1/clients/import` : POST transactionnel, idempotent, sans écrasement des fiches existantes.

Réponses individuelles : `{ "data": { ...entité, "data": { "schemaVersion": 1 } } }`. L’enveloppe est explicitement forcée dans les Resources pour ne pas la confondre avec le document de l’entité.

Collections : enveloppe Laravel `data`, `links`, `meta`, pagination de 100 par défaut ; `perPage=1..100`, `page>=1`. Recherche littérale par mots avec `search`, tri autorisé avec `sort` et `direction=asc|desc`. Clients : `createdAt`, `firstName`, `lastName`. Véhicules : `createdAt`, `make`, `model`, `year`, filtres `clientId`, `make`, `year`. Les résultats et les recherches restent limités au compte connecté.

Le frontend conserve pour l’instant son aperçu partagé en mémoire pour les autres modules. Il parcourt toutes les pages de clients et leurs véhicules avant de publier l’aperçu ; une page invalide ou inaccessible laisse l’aperçu précédent intact. Les recherches des écrans existants restent locales sur cet aperçu complet ; les consommateurs REST disposent des recherches et filtres SQL. Une interface avec pagination à la demande pourra remplacer cet aperçu lorsque les modules dépendants évolueront ensemble.

## Configuration et vérification

Frontend : `VITE_CLIENT_DATA_SOURCE=api`, `VITE_API_BASE_URL=http://localhost:8000`. `local` garde le fonctionnement autonome existant. Les deux modes préservent les clés locales lors d’un import. Backend : MariaDB `vicartech_db`, `FRONTEND_URL=http://localhost:5173`, domaine Sanctum incluant `localhost:5173`. Utiliser le même nom d’hôte dans le navigateur et les URLs API pour les cookies de session. Le formulaire de connexion utilise un compte Laravel existant ; aucun compte ni mot de passe prédéfini n’est créé.

Les tests couvrent les formulaires connectés, le rechargement, les pannes API, les sauvegardes, la pagination et les relations ; côté Laravel, la validation, l’import, les recherches, PATCH, l’archivage, le contrat de réponse et la précision des dates. Les tests de base doivent toujours utiliser une instance isolée. Une sauvegarde vérifiée précède l’application des migrations ordinaires sur `vicartech_db`.

## État de l’installation locale au 12 novembre 2026

Les trois migrations Clients/Véhicules sont appliquées dans `vicartech_db`. Les tables utilisent InnoDB, leurs clés étrangères et les colonnes JSON représentées par LONGTEXT sont présentes. Le mode API est activé dans `.env.local` du frontend ; les tests Vitest imposent indépendamment le mode local, tandis que les tests API sélectionnent explicitement leur mode.

Sauvegarde préalable backend : `storage/app/backups/vicartech_db-20261112-163018-4e7a6e.sql`, permissions 0600. SHA-256 : `4b310e7c4b99cb63cae12715aa41cffaf6c3ea7ec3bd473e1a00f5b71213b51a`.

La suite Laravel complète passe sur SQLite en mémoire et sur une instance MariaDB 10.6.23 indépendante : 26 tests, 181 assertions sur chaque moteur. Le pilote SQLite a été téléchargé et extrait dans `/tmp/vicartech-php-sqlite`, sans installation système ; les tests SQLite ont été lancés avec `php -d extension=/tmp/vicartech-php-sqlite/usr/lib/php/20230831/pdo_sqlite.so vendor/bin/phpunit`. L’instance MariaDB de test utilise un répertoire et un socket dans `/tmp`, sans port réseau ; les tests n’utilisent jamais `vicartech_db`.

La version complète de `promt6` a été reçue et appliquée. Les compléments de sécurité, de sauvegarde, de références locales et le scénario navigateur sont documentés dans [clients-vehicles-api.md](clients-vehicles-api.md) et [localstorage-migration.md](localstorage-migration.md).

Validation frontend finale : 26 fichiers, 254 tests réussis ; ESLint et build TypeScript/Vite réussis. Les contrôles HTTP confirment `/api/health`, le frontend sur le port 5173 et une prérequête CORS 204 autorisant l’origine localhost:5173 et les cookies. L’API et Vite restent démarrés localement ; l’instance MariaDB de test a été arrêtée. Aucun import des données du navigateur n’a été déclenché automatiquement.

Le complément de la version complète du document et le scénario Chromium sont terminés ; consulter les résultats finaux et le manifeste des fichiers dans [clients-vehicles-api.md](clients-vehicles-api.md).
