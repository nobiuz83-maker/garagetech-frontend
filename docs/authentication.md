# Authentification ViCarTech — décision de phase 2

Date : 12 novembre 2026. Statut : conception retenue pour la première séparation ; aucune modification du mécanisme courant pendant cette phase.

## 1. Décision et comparaison

**Retenir IdentityService comme unique propriétaire des sessions et conserver l’authentification navigateur par cookies.** Chaque API métier consultera IdentityService par une connexion interne authentifiée puis appliquera ses propres Policies. Le navigateur ne recevra pas de jeton d’accès supplémentaire.

La documentation Sanctum recommande son mode SPA à cookies pour une interface propriétaire. Passport apporte un serveur OAuth 2.0 ; OpenID Connect ajoute la couche d’identité. Ces briques ne sont pas interchangeables. [Sanctum SPA](https://laravel.com/framework/docs/13.x/sanctum#spa-authentication), [Passport](https://laravel.com/framework/docs/13.x/passport#introduction), [OpenID Connect Core](https://openid.net/specs/openid-connect-core-1_0.html#Introduction).

| Critère | Sessions centralisées et cookies — retenu | IdentityService avec OAuth 2.0 / OIDC — évolution |
| --- | --- | --- |
| Usage actuel | Une interface React propriétaire et trois services maîtrisés | Plusieurs applications clientes, fédération/SSO, applications externes ou partenaires |
| Réutilisation | Login, logout, CSRF et cycle de session Laravel existants | Serveur d’autorisation et fournisseur OIDC éprouvés, inscription des clients et gestion des flux |
| Données du navigateur | Cookie HttpOnly ; jeton CSRF lisible, sans bearer dans localStorage | Flux Authorization Code + PKCE ; stockage des accès à concevoir, idéalement côté serveur pour une interface web |
| Vérification des APIs | Consultation en ligne d’Identity pour chaque requête protégée | Validation d’un access token destiné au service, localement si son format le permet, ou introspection |
| Révocation et changement de droits | Pris en compte lors de la prochaine vérification, sans cache positif | Dépendent des durées de vie, de l’introspection et de la stratégie de révocation choisies |
| Disponibilité | Une panne d’Identity empêche de nouvelles opérations protégées | Une validation locale peut continuer pendant la durée de validité d’un accès déjà émis |
| Exploitation | Sessions Laravel + contrat interne + certificats de service | Clients OAuth, redirections, scopes, consentements selon usage, rotation de clés et gestion des refresh tokens |
| Complexité dans ViCarTech aujourd’hui | Adaptée, à condition de réaliser et tester l’adaptateur décrit ci-dessous | Non justifiée pour la seule SPA actuelle ; à réévaluer si les usages s’élargissent |

Cette recommandation découle du périmètre observé, pas d’une fonctionnalité microservices native de Sanctum. Un adaptateur d’authentification distante est à implémenter et auditer lors des phases 4/9. Aucun protocole de jeton ou algorithme cryptographique maison n’est prévu.

Si OAuth/OIDC devient nécessaire : adopter une implémentation éprouvée, Authorization Code avec PKCE, validation de l’émetteur et du destinataire, expiration et rotation documentées. Les ID tokens servent à l’authentification du client OIDC et ne remplacent pas les access tokens des APIs. Passport seul ne doit pas être présenté comme un fournisseur OIDC complet sans vérification des fonctionnalités requises. Les flux implicite et mot de passe ne sont pas la voie de migration retenue. [PKCE dans Passport](https://laravel.com/framework/docs/13.x/passport#authorization-code-grant-with-pkce), [OAuth Security BCP, sections 2.1 et 2.4](https://www.rfc-editor.org/rfc/rfc9700.html#section-2).

## 2. Constat précis dans le code actuel

- `SessionController::store()` utilise `Auth::attempt()` puis régénère la session.
- `destroy()` déconnecte le guard web, invalide la session, renouvelle le jeton CSRF et vide les guards résolus.
- `bootstrap/app.php` active `statefulApi()` ; `config/sanctum.php` utilise le guard web et les middlewares de cookies, session et CSRF.
- `/api/v1/clients*`, `/api/v1/vehicles*` et `/api/user` sont protégés par Sanctum ; les deux routes de connexion utilisent la pile web.
- Le client HTTP React obtient `/sanctum/csrf-cookie`, envoie les cookies et `X-XSRF-TOKEN`, et traite 401/419. Il ne stocke pas d’access token.
- Les Policies actuelles comparent le propriétaire `clients.user_id` à l’utilisateur courant. Aucun modèle de rôles ou de garages partagés n’est présent dans cette implémentation.
- Le modèle User utilise aussi HasApiTokens ; cela ne prouve pas qu’un flux de jetons entre services existe. La table historique personal_access_tokens n’est pas une clé commune à distribuer aux nouveaux services.

`SANCTUM_STATEFUL_DOMAINS` déclare des origines de SPA ; il ne fournit ni une fédération d’identité entre applications Laravel ni une autorisation par rôles.

## 3. Flux retenu de bout en bout

1. React et les APIs métier sont servis sous la même origine externe via Nginx Gateway. Les URLs existantes sont conservées.
2. GET `/sanctum/csrf-cookie` atteint IdentityService. POST `/login` y valide les identifiants et le CSRF avec les mécanismes Laravel ; seul Identity émet le cookie de session.
3. React envoie une requête métier à la Gateway avec le cookie et, pour une écriture, le jeton CSRF. La Gateway la transmet au service propriétaire et retire tout en-tête d’identité fourni par le client.
4. Le service métier transmet le cookie de session **opaque**, le jeton CSRF et le contexte d’origine autorisé à IdentityService sur une liaison mTLS. Il ne déchiffre pas ce cookie et n’ouvre aucune connexion vers identity_db.
5. Identity vérifie l’identité machine appelante, la session active, le compte et ses permissions courantes. Il utilise sa pile Laravel de cookies/session et valide le CSRF pour une opération d’écriture.
6. Le service construit un acteur authentifié en mémoire à partir de cette réponse directe. Il vérifie la permission requise par sa route et, dans sa Policy, la propriété de la ressource.
7. Le service lit ou écrit uniquement sa base. Les renouvellements de cookies explicitement produits par Identity sont relayés vers le navigateur, sans réécriture par un autre service.
8. POST `/logout` atteint Identity, invalide la session et efface le cookie. Les consultations d’identité suivantes refusent l’accès. Une opération déjà autorisée et en cours n’est pas annulée rétroactivement.

```mermaid
sequenceDiagram
    participant React
    participant Gateway as Nginx Gateway
    participant Clients as ClientsService
    participant Identity as IdentityService
    participant ClientsDB as clients_db
    React->>Gateway: Cookie + requête métier + CSRF si écriture
    Gateway->>Clients: Requête conservée, en-têtes d'identité retirés
    Clients->>Identity: mTLS, session opaque et permission requise
    Identity-->>Clients: Sujet actif, permissions et expiration / refus
    Clients->>Clients: Permission de route et Policy de propriété
    Clients->>ClientsDB: Transaction locale autorisée
    ClientsDB-->>Clients: Résultat
    Clients-->>Gateway: Réponse et cookies Identity à relayer
    Gateway-->>React: Contrat API actuel
```

InventoryService suit le même flux. Identity ne consulte jamais ClientsService ou InventoryService pour authentifier une requête ; le graphe de dépendances reste orienté vers Identity.

## 4. Contrat de vérification interne v1

Ces endpoints sont **à créer**, exclusivement sur l’entrée interne mTLS d’Identity. Ils ne sont pas publiés par la Gateway.

| Endpoint conçu | Appelant | Contrôle |
| --- | --- | --- |
| GET `/internal/v1/browser-session?permission=clients.read` | Service identifié par son certificat | Session et permission de lecture ; aucun changement de données métier |
| POST `/internal/v1/browser-session`, corps `{ "permission": "clients.write" }` | Service identifié par son certificat | Même contrôle, avec validation CSRF Laravel obligatoire |
| GET `/internal/v1/subjects/{id}` | Service autorisé à vérifier un sujet | Identifiant, existence et état du sujet ; aucune liste de comptes, mot de passe ou donnée de profil superflue |

Une route métier POST/PUT/PATCH/DELETE doit toujours utiliser la vérification interne POST, même si elle est transportée par une Gateway. Les routes de lecture ne doivent pas effectuer d’écriture métier. Le service choisit la permission depuis une correspondance de routes interne ; il ne reprend pas une permission ou un propriétaire envoyés par React.

Exemple de réponse de lecture, non signé et non réutilisable comme jeton :

```json
{
  "data": {
    "subjectId": "42",
    "ownerSubjectId": "42",
    "audience": "clients-service",
    "permissions": ["clients.read", "vehicles.read"],
    "checkedAt": "2026-11-12T18:00:00Z",
    "expiresAt": "2026-11-12T20:00:00Z"
  }
}
```

Le sujet est la représentation décimale canonique du `users.id` existant. Il est immuable dans cet environnement et comparé sans conversion JavaScript risquant de perdre la précision des grands entiers. La réponse est consommée uniquement pour l’appel courant via la connexion authentifiée ; elle n’est ni mise en cache pour autoriser une autre requête, ni acceptée depuis un en-tête public.

Identity détermine audience et permissions possibles à partir de l’identité machine du certificat. ClientsService ne peut pas demander les privilèges d’InventoryService ou administrer les comptes. Le service destinataire vérifie audience attendue, structure, sujet, expiration, puis permission et Policy. Une réponse invalide ou un service Identity inaccessible donne 503 ; une session absente/expirée donne 401 ; un CSRF invalide donne 419 ; des droits insuffisants donnent 403. Un certificat non autorisé est rejeté avant la résolution de session.

Un identifiant de corrélation accompagne la demande et la réponse. Aucun cookie, mot de passe, jeton CSRF ou corps de connexion n’est journalisé. Les réponses internes et les réponses authentifiées utilisent `Cache-Control: no-store`.

## 5. Réalisation Laravel à préparer

Dans IdentityService, les endpoints internes utilisent l’authentification de session web et les middlewares Laravel standards. Le GET et le POST doivent avoir la même résolution d’utilisateur ; seul le POST franchit le contrôle CSRF d’écriture. Ils ne prennent pas un booléen `csrfValid` fourni par la Gateway ou un service.

Dans ClientsService et InventoryService, un guard/middleware d’identité distante remplacera, **après tests**, la dépendance du parcours navigateur au User Eloquent local. Ces APIs ne doivent pas déchiffrer le cookie Identity avec leur propre APP_KEY, lancer une session utilisateur locale ou émettre un cookie concurrent. La pile statefulApi actuelle reste inchangée pendant cette phase de conception.

Le futur acteur `AuthenticatedActor` devra respecter les contrats d’authentification Laravel requis par les contrôleurs et Policies. Ses attributs proviennent de la vérification Identity ; les données métier de propriété proviennent de la base locale. Les signatures des Policies actuellement typées User et le verrou User de l’import seront adaptés avec des tests de non-régression, selon [database-ownership.md](database-ownership.md).

Le renouvellement de session demande un test dédié : relayer tous les en-têtes Set-Cookie nécessaires d’Identity, sans concaténer les cookies, et limiter ce relais aux noms/path/domain prévus. Les valeurs de cookies ne sont pas renvoyées dans le JSON ni écrites dans des logs. Les requêtes parallèles ne doivent pas écraser une déconnexion ou réactiver une ancienne session. Prévoir le verrouillage de session Laravel sur toutes les routes Identity concernées (initialisation, vérification, connexion et déconnexion), avec un stockage de verrous atomiques partagé entre ses réplicas dans identity_db. La durée et l’attente du verrou sont bornées et testées ; une indisponibilité du verrou échoue sans autoriser la requête. Le verrou est relâché avant toute transaction métier distante. [Session blocking Laravel](https://laravel.com/framework/docs/13.x/session#session-blocking).

## 6. Identités machine et transport

Retenir mTLS pour les communications privées de cette première architecture. Une autorité de confiance signe des certificats **distincts** pour Gateway, ClientsService et InventoryService ; chaque clé privée appartient uniquement à son appelant. Les réplicas d’un même service peuvent partager son identité de service selon le mécanisme de distribution choisi ; aucun secret d’identité n’est commun à tous les domaines.

L’entrée interne d’Identity exige un certificat valide et une liste explicite des identités autorisées. Les appelants vérifient le certificat serveur, son nom et l’autorité. Les certificats, leur renouvellement et leur révocation sont gérés hors du code applicatif, avec des primitives TLS existantes. Les endpoints internes n’acceptent pas une valeur `X-Service-Name` comme preuve d’identité.

Nginx fournit les mécanismes de certificats clients et de validation TLS upstream ; cette validation doit être configurée explicitement. [Module SSL Nginx](https://nginx.org/en/docs/http/ngx_http_ssl_module.html#ssl_verify_client), [validation du serveur upstream](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_ssl_verify).

Cette décision nécessite un provisionnement de certificats testé en phase 7/9. Une simple présence sur le réseau Docker ne suffit pas. Les appels sans utilisateur, comme un futur traitement planifié, auront des permissions machine spécifiques et des routes distinctes : un certificat de service n’accorde pas l’accès global aux fiches des utilisateurs.

## 7. Permissions et propriété métier

Catalogue minimal à implémenter, avec refus par défaut :

| Domaine | Permissions envisagées | Contrôle local supplémentaire |
| --- | --- | --- |
| Clients | clients.read, clients.write, clients.archive, clients.import | `client.user_id` égal au propriétaire autorisé |
| Véhicules | vehicles.read, vehicles.write, vehicles.archive | Client parent autorisé ; dernier véhicule protégé |
| Inventaire | inventory.read, inventory.catalog.write, inventory.purchases.write, inventory.stock.adjust, inventory.stock.consume | Propriétaire local, état métier, journal et idempotence |
| Identité | identity.profile.read, identity.profile.write | Profil propre ; administration d’autres comptes non accordée implicitement |

Les rôles sont des regroupements de permissions possédés par Identity. Le socle peut distinguer un rôle personnel opérateur et un rôle personnel lecture seule. Les utilisateurs existants conservent leur capacité actuelle sur leurs propres fiches lors de la transition ; aucun rôle administrateur global n’est attribué automatiquement. Une administration d’identité future n’accordera pas, à elle seule, la lecture de toutes les données métier.

Le périmètre initial reste **un propriétaire utilisateur**, comme actuellement. `ownerSubjectId` vaut donc `subjectId`. Le stock provenant d’un navigateur sera explicitement importé dans le compte choisi. Un partage entre employés/garages demandera un modèle d’organisation et de délégation distinct ; ne pas déduire une entreprise du courriel ou mélanger les stocks de plusieurs comptes.

Les permissions de session doivent être évaluées explicitement : `tokenCan()` ne suffit pas à définir les droits d’une SPA propriétaire. [Comportement documenté de Sanctum](https://laravel.com/framework/docs/13.x/sanctum#first-party-ui-initiated-requests).

## 8. Expiration, panne et paramètres

Décision de départ à rendre configurable dans Identity : 120 minutes d’inactivité (cohérent avec le défaut courant) et plafond absolu de 8 heures à implémenter. Aucun mode remember-me supplémentaire n’est activé dans cette extraction. Les statuts du compte et les droits sont relus par Identity à chaque vérification, sans cache positif d’autorisation entre requêtes.

Budget initial de la vérification interne : connexion 500 ms, durée totale 2 s, sans retry transparent d’une vérification d’écriture. Le délai HTTP React actuel est 20 s ; les timeouts Gateway et les transactions doivent rester compatibles. Ces budgets sont des cibles de conception à mesurer en intégration.

Une panne d’Identity donne 503 et ne déclenche pas un retour au stockage local. Le service reste déployable et son endpoint de vie peut rester sain ; son parcours authentifié est indisponible. Cette dépendance de disponibilité est le principal coût assumé du choix sessions centralisées. Les APIs métier manipulent aussi un cookie de session opaque qui reste un secret porteur : son opacité ne le rend pas inoffensif en cas de compromission d’un service. La conception suppose des services ViCarTech de confiance, impose transport chiffré, secrets hors logs et accès minimaux. Si l’isolation entre services potentiellement compromis doit être plus forte, des accès OAuth limités à un destinataire devront être réévalués. Une panne d’InventoryService ne bloque ni les opérations clients ni la connexion.

## 9. Cookies, clés et transition

En production : origine unique HTTPS, cookie de session HttpOnly/Secure/SameSite=Lax, Path=/, domaine limité à l’hôte de l’application. XSRF-TOKEN reste lisible uniquement pour le mécanisme CSRF. En développement HTTP, les valeurs Secure sont adaptées explicitement à l’environnement local. Aucun mélange localhost/127.0.0.1.

Identity possède seul sa clé de chiffrement de session ; les autres services ont leurs propres APP_KEY. Les réplicas d’Identity partagent sa configuration et son stockage de session identity_db, sans sticky session requise par la conception. Les autres domaines n’ont pas accès à ces secrets ou tables.

Lors de l’extraction : copier les identifiants et les hashes de mots de passe inchangés, conserver l’ancienne clé du monolithe pour le retour arrière et créer une clé propre à Identity. Prévoir une reconnexion explicite des navigateurs ; ne pas tenter de rendre les anciennes sessions universelles par partage d’APP_KEY. Les lignes de sessions et jetons historiques restent conservées dans la sauvegarde/source, sans être automatiquement reconnues comme accès valides sur les nouveaux services.

## 10. Conditions avant activation

Les tests d’intégration devront couvrir session et CSRF réels, certificat absent/inconnu, faux en-têtes de sujet, absence de lecture interbase, compte désactivé, permissions modifiées, propriété d’une fiche, service Identity inaccessible, expiration, cookies renouvelés, requêtes parallèles et déconnexion. Une preuve de ce flux sur un service pilote est requise avant de publier InventoryService.

La phase 3 peut préparer les projets sur cette base. Cette documentation ne vaut pas validation d’une implémentation de sécurité encore absente.
