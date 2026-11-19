# Architecture cible ViCarTech — phase 2

Date : 12 novembre 2026. Statut : conception terminée, non déployée. Références : [plan de migration](migration-plan.md), [propriété des données](database-ownership.md), [authentification](authentication.md).

## 1. Décisions retenues

1. Conserver React et le backend Laravel existants comme sources canoniques ; le backend prépare ClientsService sans réécriture des fonctionnalités.
2. Construire InventoryService comme projet Laravel indépendant à partir des règles d’inventaire actuellement dans React. Les pièces sont des produits ; pas de modèle Part parallèle sans besoin démontré.
3. Extraire IdentityService comme autorité d’identité ; conserver initialement les sessions navigateur et cookies Laravel. Chaque service métier vérifie la session et les permissions auprès d’Identity puis applique ses Policies locales.
4. Isoler les données dans clients_db, inventory_db et identity_db, avec migrations et comptes SQL propres. Aucune clé étrangère, lecture ou écriture SQL transverse entre services.
5. Utiliser une seule origine externe via Nginx Gateway. Les adresses de conteneurs restent inconnues des composants React et les contrats API actuels sont préservés.
6. Commencer avec un propriétaire utilisateur par domaine. Les garages partagés, accès interentreprises, SSO externe et brokers d’événements ne sont pas ajoutés implicitement.
7. Préparer Compose puis K3s sans les installer dans cette phase. Les décisions sont testables ; elles ne constituent pas encore la preuve d’un déploiement indépendant.

## 2. Diagramme cible

```mermaid
flowchart TB
    Browser[Navigateur React]
    Gateway[Nginx API Gateway<br/>origine externe unique]
    Frontend[Frontend React<br/>bundle et interface FR/EN]
    Clients[ClientsService Laravel]
    Inventory[InventoryService Laravel]
    Identity[IdentityService Laravel<br/>sessions et autorisations]
    ClientsDB[(clients_db)]
    InventoryDB[(inventory_db)]
    IdentityDB[(identity_db)]
    Browser -->|HTTPS et cookies| Gateway
    Gateway -->|interface et ressources| Frontend
    Gateway -->|/api/v1/clients et /api/v1/vehicles| Clients
    Gateway -->|/api/inventory/v1| Inventory
    Gateway -->|login, logout, CSRF et /api/user| Identity
    Clients -->|mTLS : vérification de session et permissions| Identity
    Inventory -->|mTLS : vérification de session et permissions| Identity
    Clients --> ClientsDB
    Inventory --> InventoryDB
    Identity --> IdentityDB
```

Les trois cylindres représentent trois bases logiques, éventuellement sur une instance MariaDB de développement commune. Aucune flèche de service vers une autre base n’est autorisée. Les traits vers Identity sont des vérifications REST, pas des relations SQL. Les liaisons internes sensibles sont authentifiées et chiffrées.

## 3. Responsabilités et exclusions

| Composant | Responsabilités exactes | Hors de sa propriété |
| --- | --- | --- |
| ClientsService | Clients, véhicules, coordonnées et adresses, préférences, données techniques, relation client-véhicules, archivage, recherche et import des fiches ; Policies métier locales | Comptes de connexion et rôles ; produits/stock ; dossier complet d’intervention et documents financiers |
| InventoryService | Produits et catégories, références fabricant/OEM, fournisseurs, emplacements, achats, réceptions, retours, réservations, consommations, ajustements et journal de mouvements ; valorisation et invariants transactionnels | Clients privés, comptes, factures comptables et dossiers complets d’intervention |
| IdentityService | Utilisateurs et sujets stables, hashes de mots de passe, connexion/déconnexion, sessions, état des comptes, rôles/permissions, vérification des appelants internes, révocation et expiration | Propriété métier d’une fiche client ou validité d’une opération de stock : ces contrôles restent dans le service propriétaire |
| Nginx API Gateway | Routage, origine publique, TLS, transmission contrôlée des en-têtes/cookies, limites de requêtes et délais, identifiants de corrélation, refus des chemins internes | Accès SQL, émission d’un sujet utilisateur arbitraire, décision finale de Policy, stockage des comptes |
| React | Formulaires, navigation, validation d’ergonomie, traductions, notifications, repositories et présentation | Secrets de services, privilèges faisant autorité, adresses internes Docker, calcul de stock faisant autorité après bascule |

Les rendez-vous, interventions, documents commerciaux et comptabilité restent dans leur état actuel pendant les phases de préparation. Leurs références sont préservées. InventoryService reçoit des commandes de stock liées à des identifiants d’intervention/document ; il ne devient pas le propriétaire de tout l’atelier parce que inventory.interventions existe aujourd’hui dans le navigateur.

## 4. Contrats conservés et nouveaux contrats

Les chemins `/api/v1/clients*`, `/api/v1/vehicles*`, `/api/user`, `/login`, `/logout` et `/sanctum/csrf-cookie` restent compatibles. Le chemin `/api/v1/clients/{client}/vehicles` et l’import font partie du contrat à maintenir.

L’API nouvelle d’inventaire sera publiée sous `/api/inventory/v1`. Elle exposera les lectures et les commandes métier nécessaires ; les mouvements enregistrés ne disposeront pas d’une modification/suppression générique permettant d’altérer leur historique. Les commandes répétables porteront une clé d’idempotence persistée, vérifiée dans la même transaction que leurs effets. Une correction de stock produit une nouvelle opération tracée.

Les contrats internes d’Identity sont décrits dans [authentication.md](authentication.md). Ils sont privés et versionnés. Ni `/internal/*` ni une interface de gestion MariaDB ne sont publiés par la Gateway.

## 5. Dépendances autorisées

| Appelant | Destinataire | Raison | Comportement en panne |
| --- | --- | --- | --- |
| React | Gateway | Toutes les APIs métier | Message traduit, état utilisateur préservé ; aucun repli silencieux vers le local |
| Gateway | Service propriétaire de la route | Transmission HTTP | 502/503/504 selon la défaillance ; pas de replay automatique d’écriture |
| ClientsService | IdentityService | Authentifier, vérifier permissions et sujet | Refus de l’opération protégée avec 503 si Identity est indisponible |
| InventoryService | IdentityService | Même contrôle pour son domaine | Même comportement ; aucun droit déduit du seul réseau privé |
| Chaque service | Sa base | Données et transactions locales | Erreur maîtrisée, transaction annulée ; pas d’accès à une base alternative |

Il n’existe pas de dépendance obligatoire ClientsService → InventoryService ou inversement dans le premier périmètre. Les compatibilités produit utilisent actuellement marques, modèles, motorisations et années. Une future vérification de véhicule, si nécessaire pour un cas précis, utilisera un contrat restreint et authentifié ; elle ne déclenche pas automatiquement une cascade d’appels dans toutes les lectures de catalogue.

Identity ne rappelle pas les services métier pour résoudre les sessions. Le graphe des dépendances synchrones n’est donc pas circulaire. L’identification machine n’accorde aucun droit utilisateur implicite. Un futur appel pour le compte d’un utilisateur devra avoir une délégation explicite, pas un simple X-User-Id.

## 6. Indépendance de construction et déploiement

Chaque Laravel aura son composer.json/lock, ses migrations propres, sa suite de tests, son image et sa configuration de déploiement. La réutilisation du backend actuel signifie réutiliser ClientsService à son emplacement, pas embarquer trois applications dans la même image.

Les services communiquent par HTTP versionné et non par import de classes métier ou par bibliothèque commune liant leurs cycles de publication. Un éventuel schéma de contrat peut être versionné et testé indépendamment ; il ne doit pas donner aux services accès aux modèles Eloquent voisins.

Les redéploiements utilisent des changements compatibles : ajout de champs facultatifs, capacité de lecture de l’ancien format pendant la transition et migrations préparées avant le déploiement qui les utilise. Les migrations ne s’exécutent pas simultanément au démarrage de chaque réplica ; elles ont une étape contrôlée par service.

Indépendance de déploiement ne signifie pas absence de dépendances fonctionnelles : Identity reste requis pour de nouvelles requêtes protégées et l’instance MariaDB commune demeure un point de panne partagé en développement. Le test d’indépendance devra montrer qu’une reconstruction/redémarrage de ClientsService laisse InventoryService et son stockage disponibles.

## 7. Risques et réponses retenues

| Risque | Réponse de conception | Preuve requise ultérieurement |
| --- | --- | --- |
| Confondre créateur et propriétaire | Garder la sémantique actuelle de user_id ; projection locale minimale | Comparaison des propriétaires et tests négatifs entre comptes |
| Refaire une base users dans chaque service | Autorité Identity unique, aucune copie des mots de passe/permissions | Comptes SQL limités et audit des schémas cibles |
| Sessions partagées par APP_KEY globale | Cookie opaque pour les services métier ; validation dans Identity | Tests sans accès au secret Identity, cookies invalides et rotation |
| Faire confiance à la seule Gateway | Vérification d’identité par chaque service et Policy locale | Appel direct privé non autorisé, faux en-têtes et permissions insuffisantes |
| Cookie opaque exposé à un service compromis | Périmètre de services de confiance, TLS, absence de logs et réévaluation OAuth par audience si ce périmètre change | Revue de menace et tests de rejet des assertions publiques |
| Panne d’Identity sur le chemin critique | Timeouts courts, refus sûr, surveillance ; disponibilité assumée | Scénarios de panne avec 503 sans fuite ni repli local |
| Perdre le stock ou le doubler pendant extraction | Autorité unique, import complet, commandes idempotentes et transactions | Soldes/valeurs/réservations comparés, répétition et concurrence |
| Perdre les interventions intégrées au backup inventaire | Restauration par propriétaire, références conservées | Vérification des liens historiques et des fichiers IndexedDB concernés |
| Croire au rollback après de nouvelles écritures | Gel des écritures et rapprochement/rejeu préparé | Restauration et retour arrière répétés sur une instance isolée |
| Images ou volumes couplés | Images par service, données persistantes hors image | Reconstruction ciblée et redémarrage sans perte |

## 8. Résultat de phase 2 et passage à la phase 3

Les responsabilités, propriétaires, identifiants, mode d’authentification, dépendances, modèle de réseaux et procédure de migration sont définis. Les modalités Docker/Nginx/K3s sont détaillées dans [docker-development.md](docker-development.md) et [api-gateway.md](api-gateway.md).

**Oui, la phase 3 peut commencer.** Elle consiste à fixer l’organisation physique des sources, manifests et contextes de build en gardant les projets actuels canoniques. Elle ne demande pas encore d’activer les nouveaux schémas ni de publier un service métier.

Avant les phases d’activation, il faudra réaliser le prototype d’authentification distante avec ses tests de sécurité, provisionner les certificats, établir les nouvelles migrations et répéter la copie/retour arrière. Ces travaux planifiés ne remettent pas en cause le passage à une phase d’organisation ; ils interdisent de déclarer le déploiement final déjà opérationnel.

## 9. Documents de référence

- [Propriété, projections et migration](database-ownership.md).
- [Comparaison et contrat d’authentification](authentication.md).
- [SQL + JSON par service](hybrid-sql-json.md).
- [Organisation Compose et préparation K3s](docker-development.md).
- [Routage et frontières de confiance Gateway](api-gateway.md).
- [Plan de migration et état des phases](migration-plan.md).

La phase 2 ne modifie que ces documents et le statut du plan. Aucun test applicatif ou conteneur n’est déclaré nouvellement réussi sur la base de cette seule conception.
