# API Gateway Nginx — conception de phase 2

## 1. Origine et contrat public

La Gateway constitue l’origine unique de React et des APIs métier. Un port local tel que `127.0.0.1:8080` pourra être publié en développement Compose ; la production utilisera un nom DNS et HTTPS. Ce sont des cibles de configuration, pas des services installés par cette phase.

| Chemin externe | Cible finale | Décision de compatibilité |
| --- | --- | --- |
| `/` et ressources React | frontend | Navigation SPA et ressources statiques conservées |
| `/api/v1/clients`, sous-chemins dont `/import` | clients-service | URI, query string et verbes actuels inchangés |
| `/api/v1/vehicles` et sous-chemins | clients-service | URI et contrat actuel inchangés |
| `/login`, `/logout`, `/sanctum/csrf-cookie`, `/api/user` | identity-service | Chemins consommés aujourd’hui par le client HTTP conservés |
| `/api/inventory/v1` et sous-chemins | inventory-service | Nouvel espace versionné ; verbes métier et idempotence |
| `/api/health` | Gateway | État public minimal sans détails de données ; vérifications détaillées internes |
| `/internal/*`, diagnostics et données d’exploitation | Aucune cible publique | Refus explicite, pas de proxy générique vers Identity |

Au premier déploiement de Gateway, les chemins existants pourront encore atteindre le backend actuel. Leur destination ne change qu’au moment où le propriétaire extrait est prêt. Il n’y a pas d’alias automatique `/api/clients` ou `/api/auth/*` qui masquerait une rupture du contrat React.

## 2. Transmission HTTP à garantir

La configuration devra conserver méthode, corps, query string, statuts, Content-Type, Accept, Accept-Language, X-XSRF-TOKEN, cookies nécessaires et clé d’idempotence. Les multiples Set-Cookie doivent rester distincts. Les réécritures de proxy_pass, les redirections et les tailles maximales seront vérifiées avec les parcours d’import et de connexion. [Directives officielles du proxy HTTP Nginx](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_pass).

Les réponses de session et données privées ne sont pas mises en cache dans le proxy. Les écritures ne sont pas réémises automatiquement après une défaillance upstream. Une commande de stock rejouée explicitement sera traitée par sa clé d’idempotence, pas par une hypothèse de livraison HTTP exactement une fois.

La Gateway fixe un identifiant de corrélation et reconstitue les informations Forwarded/X-Forwarded-* depuis la connexion de confiance. Les services ne font confiance qu’aux proxies configurés. Les valeurs X-User-Id, X-Owner-Id, X-Roles, X-Permissions et toute assertion d’identité reçue du navigateur sont supprimées. L’éventuelle preuve de certificat client d’un appel interne provient uniquement de sa terminaison TLS dédiée.

## 3. Authentification et accès internes

La Gateway route le cookie Identity ; elle n’a ni la clé pour le déchiffrer ni de connexion identity_db. Chaque API métier effectue sa propre vérification via le contrat interne et sa Policy. Un éventuel filtrage à la Gateway n’est qu’une protection supplémentaire.

Les communications Gateway → APIs et APIs → Identity utilisent des certificats de service distincts. Identity possède une entrée destinée aux requêtes navigateur et une entrée interne mTLS pour les vérifications. Seule cette dernière expose le contrat `/internal/v1/*`, et ce contrat n’est pas accessible par le routage public.

La validation du certificat serveur upstream est explicite, avec autorité, nom et rotation ; ne pas se contenter du défaut de configuration. [proxy_ssl_verify](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_ssl_verify), [ssl_verify_client](https://nginx.org/en/docs/http/ngx_http_ssl_module.html#ssl_verify_client).

Les seuls certificats/sujets machine autorisés à consulter une session sont ceux prévus dans Identity. Le certificat Gateway ne donne pas les permissions ClientsService et inversement. Aucun secret universel n’est ajouté comme en-tête statique.

## 4. Cookies et React

En cible, le navigateur appelle la même origine que celle qui sert React. Le client HTTP centralisé conserve les cookies, initialise le CSRF et traite les erreurs ; les composants ne connaissent aucun nom interne de conteneur.

La variable actuelle VITE_API_BASE_URL devra désigner l’origine Gateway. Elle est consommée au build Vite : changer une variable dans un conteneur après compilation ne reconfigure pas automatiquement le bundle. Une évolution vers des URLs relatives sera possible dans la phase React, sans changement dans cette phase de conception.

Pendant la transition avec Vite séparé, CORS reste limité à l’origine frontend explicitement autorisée, avec cookies ; le nom d’hôte et les domaines Sanctum sont cohérents. Les autorisations génériques d’origine ne sont pas utilisées. En production, le cookie de session est limité à l’hôte public, Secure/HttpOnly, Path=/ ; la Gateway transmet les en-têtes d’Identity sans leur attribuer un domaine interne Docker.

## 5. Vie, disponibilité et tests attendus

- La santé locale de Gateway ne révèle ni utilisateurs, ni adresses de base, ni secrets.
- Une panne de ClientsService ne bloque pas les routes InventoryService ou Identity.
- Une panne Identity fait échouer la vérification des APIs protégées avec une erreur maîtrisée, sans accepter un sujet déclaré par la Gateway.
- Les timeouts internes sont bornés et inférieurs au budget navigateur ; aucune transaction métier n’attend un service externe sous verrou.
- Les tests réels couvriront le contrat complet, corps et query strings, PATCH/DELETE, imports, cookies multiples, CSRF, 401/403/419, chemins internes refusés, absence de cache et absence de replay d’écriture.

Cette phase ne fournit pas de nginx.conf à exécuter et ne prétend pas qu’une Gateway a été déployée. Le routage définit le contrat à implémenter en phase 8, après l’organisation des projets et la préparation des images.


## Préparation livrée en phase 3

La configuration Nginx de la Gateway est maintenue dans
[`garagetech-backend/gateway/default.conf`](../../garagetech-backend/gateway/default.conf)
avec son Dockerfile. Les routes existantes d’authentification et de
clients/véhicules visent le backend courant. Les routes réservées aux futurs
services répondent indisponible ; aucune fausse API n’est activée.
Les services restent internes et seule la Gateway prévoit un port sur la boucle
locale. Cookies, CSRF et contrôles Sanctum restent nécessaires ; les en-têtes
d’identité déclarés par le navigateur ne constituent aucune preuve.
Cette configuration n’a pas été exécutée : les tests HTTP et de sécurité décrits
plus haut restent obligatoires avant activation.
