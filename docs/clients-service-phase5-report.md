# Phase 5 — validation de ClientsService et des véhicules

Date : 12 novembre 2026. **Validation locale réussie sur la copie MariaDB Docker.** La connexion réelle React/Sanctum, les opérations métier, l’import sauvegardé et la persistance ont été exécutés. Le backend Ubuntu reste inchangé.

## Architecture et contrat conservés

Les modèles Client/Vehicle, leurs migrations, Form Requests, Resources, Policies, ClientService, ClientVehicleSearch, routes et repositories TypeScript ont été examinés avec les documents des phases précédentes.

| Domaine | SQL relationnel | JSON évolutif |
| --- | --- | --- |
| Client | UUID, user_id, noms, téléphone, courriel, dates, archivage | data.schemaVersion=1, adresse, préférences, informations complémentaires |
| Véhicule | UUID, client_id, marque, modèle, année, VIN, immatriculation, dates, archivage | moteur, transmission, pneus, serrurerie |

Les relations SQL restent locales et explicites : clients.user_id → users.id ; vehicles.client_id → clients.id. Aucun ID existant n’est changé. La colonne historique clients.address est conservée ; data.address porte les nouvelles écritures et la Resource expose address sans seconde copie dans le document renvoyé. Aucun nouveau champ métier obligatoire ou index spéculatif n’est ajouté.

Les propriétés JSON et leurs sous-propriétés sont validées par liste autorisée côté Laravel. Une version inconnue ou une duplication de firstName dans data donne 422. Une modification imbriquée conserve les autres sections. Les archives historiques inconnues restent accessibles en lecture après import contrôlé ; les écritures ordinaires ne les acceptent pas arbitrairement.

## Correction fonctionnelle

Le scénario réel a révélé que le middleware `throttle:10,1` de l’import partageait sa clé avec le quota général `throttle:120,1`. Après plusieurs opérations CRUD, un premier import était donc rejeté en 429.

`routes/api.php` ajoute le préfixe propre `clients-import:` au quota de l’import. Les deux protections restent actives. Le test de régression échoue avant correction, puis vérifie : 12 lectures ordinaires, 10 imports permis, 11e import refusé en 429 et lecture générale toujours autorisée.

Aucun autre changement du code métier Laravel, de migration, de modèle, de Policy ou de contrat API n’est nécessaire.

## Authentification réellement testée

Deux utilisateurs de validation sont créés uniquement dans la copie Docker. Mots de passe aléatoires, hachés avec Laravel ; aucun mot de passe en dur, aucun endpoint d’inscription ajouté, aucun contournement Sanctum dans le scénario navigateur.

Les identifiants privés sont conservés dans :
`/home/vitalie/.local/share/vicartech-copy/validation/`.
Ce fichier est extérieur aux dépôts et privé ; ne pas copier son contenu dans Git ou des logs.

La SPA obtient /sanctum/csrf-cookie, se connecte par POST /login, puis envoie les cookies de session et le jeton XSRF. Vérifications réussies :

- Accès invité : 401 ; identifiants invalides : 422.
- Cookie vicartech-copy-session HttpOnly, SameSite=Lax ; Secure=false pour HTTP local uniquement.
- Une requête simulant un contexte cross-site avec la session mais sans jeton CSRF est refusée en 419. Laravel 13 peut accepter les requêtes same-origin grâce aux Fetch Metadata ; cette protection native reste intacte.
- Lecture/modification/archivage des clients d’un autre compte : 403 ; ajout de véhicule à un client étranger : 404 ; réassociation d’un véhicule : 422 ; UUID d’import appartenant à un autre compte : 409.
- Déconnexion réelle, puis /api/user et routes privées refusés en 401.

L’identité reste locale dans ClientsService pour cette transition, conformément au schéma restauré. L’extraction IdentityService et les futures bases séparées restent des étapes ultérieures.

## Connexion React locale préparée et exécutée

```mermaid
flowchart LR
    Browser[React localhost:5175] --> Vite[Proxy de développement Vite]
    Vite --> Gateway[Gateway privée 172.29.60.20:8080]
    Gateway --> Clients[ClientsService 172.29.60.10:8080]
    Clients --> Database[MariaDB 172.29.60.2:3306]
```

Les trois conteneurs restent sur le seul réseau interne vicartech_copy_data, 172.29.60.0/24. Aucun port Docker n’est publié, y compris le port SQL. Le premier essai a confirmé qu’une Gateway sur ce réseau interne n’obtenait pas de publication exploitable ; le proxy de développement Vite évite d’ouvrir un réseau externe.

Les adresses Docker apparaissent uniquement dans la configuration serveur Vite et Compose. Les repositories React continuent d’utiliser le client HTTP centralisé, les propriétés camelCase et les traductions FR/EN. Aucun composant métier ne reçoit d’adresse Docker.

Démarrage de la pile de copie :

```bash
cd /home/vitalie/Projects/vicartech-infrastructure
sg docker -c 'docker compose --env-file .env.database-copy -f compose.database-copy.yaml -f compose.clients-validation.yaml --profile validated-copy up -d --wait'
```

Depuis le frontend, dans un terminal distinct :

```bash
cd /home/vitalie/Projects/garagetech-frontend
VITE_CLIENT_DATA_SOURCE=api VITE_API_BASE_URL=http://localhost:5175 \
  npm run dev -- --config vite.docker-copy.config.ts
```

Ouvrir **http://localhost:5175/clients**. Utiliser localhost de manière cohérente. La configuration active définit APP_URL et FRONTEND_URL à cette origine ; les domaines Sanctum sont explicitement localhost:5175, localhost:5173 et localhost:8080. Les cookies et protections CSRF restent activés.

Le serveur Vite de validation sur boucle locale a été démarré pour les essais. Le frontend original sur 5173 n’a pas été arrêté ou reconfiguré. Les conteneurs restent démarrés. Un rebuild frontend de production devra définir ses propres variables Vite au build et son origine publique ; ce serveur de développement n’est pas un déploiement de production.

## Résultats des tests

| Contrôle | Résultat |
| --- | --- |
| Laravel, SQLite en mémoire et conteneur sans réseau | **27 tests, 206 assertions**, réussis |
| Régression du quota d’import | Échec reproduit avant correction, réussite après ; quota 10 conservé |
| Frontend Vitest | **254 tests**, 26 fichiers réussis |
| Compilation TypeScript / build Vite | Réussis |
| ESLint de la nouvelle configuration Vite | Réussi |
| Pint | Deux fichiers PHP modifiés vérifiés ; --dirty indisponible sans métadonnées Git backend exploitables |
| Chromium, vrai React, vrai Laravel et MariaDB Docker | Connexion, CSRF, CRUD, autorisations, import et déconnexion réussis |
| Sauvegarde et import navigateur | Téléchargement JSON réel avant import ; deuxième import sans doublon ; UUID et historique conservés |
| LocalStorage | Chaînes clients, véhicules et rendez-vous identiques après deux imports |
| Persistance | Empreintes de toutes les lignes des 12 tables identiques immédiatement avant/après redémarrage de MariaDB Docker et ClientsService |
| Vérification après redémarrage | Nouvelle connexion React réelle, UUID importés, JSON moteur/pneus et déconnexion réussis |
| Intégrité | Zéro client/véhicule orphelin, zéro document JSON invalide ; archives conservées physiquement |
| Ubuntu | API HTTP 200 ; métadonnées/comptages SQL et tous les .env préexistants inchangés |

Le PHP de l’hôte n’a pas de pilote SQLite : une première exécution y échoue avant les opérations SQL. Les tests ont donc été exécutés dans l’image PHP qui possède ce pilote, avec vendor/tests/routes montés en lecture seule et une base :memory: sans réseau. Seules des migrations ordinaires en mémoire et des transactions de test sont utilisées ; aucun reset ou migration n’est exécuté sur les bases MariaDB.

L’image ClientsService a été reconstruite après correction, avec le bundle CA approuvé audité et monté temporairement. TLS reste actif, le snapshot est supprimé et le certificat Zscaler n’est pas incorporé au runtime.

Le build frontend conserve un avertissement de taille de chunk supérieur à 500 kB. Aucun contournement de vérification ou optimisation hors périmètre n’est introduit.

## État conservé de la copie

- 12 tables, 7 migrations : aucune nouvelle migration de schéma.
- **2 utilisateurs de test**, **7 clients dont 2 archivés**, **11 véhicules dont 6 archivés**.
- Les fixtures du premier scénario ayant révélé le quota partagé sont également conservées ; aucune suppression physique pour nettoyer les essais.
- Sessions et cache restent en base et évoluent normalement lors des connexions/déconnexions ; leur empreinte a été comparée au même point avant/après redémarrage, avant les essais de reconnexion suivants.
- Sauvegarde finale privée hors dépôt : `/home/vitalie/.local/share/vicartech-copy/validation/phase5-final.sql`, accompagnée de son SHA-256. La sauvegarde source initiale reste intacte.

Les résultats machine sans mots de passe ni cookies sont dans [clients-service-phase5-evidence.json](clients-service-phase5-evidence.json). Les logs et téléchargements du navigateur sont conservés dans le répertoire privé de validation ; aucune erreur critique n’est présente dans les logs du dernier démarrage. Les avertissements MariaDB io_uring/binlog déjà documentés restent non bloquants.

## Endpoints disponibles

| Méthodes | Route | Résultat principal |
| --- | --- | --- |
| GET | /api/health | 200 |
| GET | /sanctum/csrf-cookie | 204 et cookies CSRF |
| POST | /login, /logout | 204, session réelle |
| GET | /api/user | 200 connecté, 401 invité |
| GET, POST | /api/v1/clients | Collection/recherche 200 ; création atomique avec véhicule 201 |
| GET, PUT, PATCH, DELETE | /api/v1/clients/{id} | Lecture/modification 200 ; archivage 204 |
| GET | /api/v1/clients/{id}/vehicles | Collection paginée 200 |
| GET, POST | /api/v1/vehicles | Collection 200 ; ajout au client 201 |
| GET, PUT, PATCH, DELETE | /api/v1/vehicles/{id} | Lecture/modification 200 ; archivage 204 ; dernier véhicule protégé 422 |
| POST | /api/v1/clients/import | Import idempotent 200 ; conflit de propriétaire 409 |

PUT et les variantes complémentaires sont couverts par les tests Laravel ; le scénario MariaDB réel couvre notamment POST, GET, PATCH, DELETE et import. Les réponses de validation 422 et d’autorisation 401/403/404/419 ont été vérifiées.

## Fichiers de cette phase

- Backend : `routes/api.php` et `tests/Feature/ClientVehicleApiTest.php`.
- Frontend : `vite.docker-copy.config.ts`, `docker-copy.env.example`, `tsconfig.node.json` (ajout de la nouvelle configuration, entrées antérieures conservées), `tests/e2e/clients-service-docker.e2e.mjs`.
- Infrastructure : `compose.clients-validation.yaml`, `database-copy/gateway.clients.conf` et documentation de suivi.
- Documentation : ce rapport, résultats machine, procédure d’import local et état du plan de migration.

Les modifications préexistantes du workspace sont conservées. Aucun fichier .env existant, donnée Ubuntu, compte SQL Ubuntu, règle de pare-feu ou volume n’est modifié/supprimé. Aucun commit ou push.

## Suite

La phase 5 valide ClientsService pour l’utilisation locale depuis React. L’import des données personnelles du navigateur reste une action volontaire après sauvegarde et vérification sur la **même origine**, voir [la procédure d’import](localstorage-migration.md). Aucun effacement local automatique n’est prévu.

Avant une publication distante : déploiement frontend/Gateway permanent, HTTPS et cookies Secure, gestion de secrets de déploiement et stratégie SQL interhôtes à valider. La séparation Identity/clients/inventory suit ensuite les décisions d’architecture ; elle n’est pas simulée par cette livraison.

## Clôture complémentaire du 13 novembre 2026

La phase 5 n’a pas été reconstruite. Ses 27 tests Laravel (206 assertions) et 267 tests React initiaux sont repassés. Un scénario HTTP supplémentaire sur une nouvelle MariaDB Docker synthétique vérifie CRUD, recherche, archivage, dernier véhicule, isolation des comptes, reconnexion et persistance après redémarrage de la seule pile isolée.

Le repository React API refuse désormais immédiatement l’archivage du dernier véhicule actif, avant la requête réseau. Les protections Laravel existantes restent en place. Les nouveaux rendez-vous serveur protègent leur client/véhicule contre un archivage qui rendrait l’interface incohérente.

Les véhicules réels sont restés inchangés : Mazda 3 en 2025 et Honda Civic en 2026, associés au même client. La copie existante n’a reçu aucune migration de phase 6 à ce stade ; son activation nécessite l’autorisation décrite dans [le rapport de phase 6](appointments-phase6-report.md). Aucun test CRUD ne touche ces données réelles, aucun mot de passe n’est modifié, aucun volume n’est supprimé, aucun commit/push n’est effectué.


## Activation autorisée de la phase 6

Le 13 novembre 2026, après sauvegarde restaurée et comparée dans une base isolée, la phase 6 a été activée sur la copie Docker existante et localhost:5173. Les empreintes de toutes les lignes users/clients/vehicles sont restées identiques avant/après activation, tests UI et redémarrage. Jean conserve Mazda 3 (2025) et Honda Civic (2026). Les nouvelles tables et leurs droits INSERT/UPDATE limités sont documentés dans [le rapport de phase 6](appointments-phase6-report.md). Un seul rendez-vous synthétique a été créé puis annulé via React ; aucun import personnel n’a eu lieu.
