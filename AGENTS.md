# VICARTECH — NORMES DE DÉVELOPPEMENT ET QUALITÉ DU CODE

## OBJECTIF

À partir de maintenant, tout le code développé pour ViCarTech doit respecter les meilleures pratiques professionnelles de développement logiciel.

Je souhaite un code extrêmement lisible, explicite, structuré, maintenable et agréable à comprendre.

Le code doit pouvoir se lire presque comme un livre.

Un développeur qui découvre le projet doit pouvoir comprendre facilement :

- Ce que fait chaque composant.
- Ce que représente chaque variable.
- Pourquoi une fonction existe.
- Comment les données circulent.
- Où se trouvent les règles métier.
- Comment les différentes parties du système communiquent.

La lisibilité et la maintenabilité sont des priorités.

## 1. NOMMAGE EXPLICITE OBLIGATOIRE

Éviter les noms de variables abrégés ou ambigus.

INTERDIT :

```typescript
clients.map((c) => ...)
vehicles.map((v) => ...)
const x = ...
const d = ...
const tmp = ...
const res = ...
const arr = ...
const obj = ...
```

PRÉFÉRER :

```typescript
clients.map((client) => ...)
vehicles.map((vehicle) => ...)

const selectedClient = ...
const appointmentDate = ...
const invoiceTotal = ...
const availableVehicles = ...
const validationResult = ...
```

Les noms doivent décrire clairement leur rôle.

Éviter les abréviations inutiles.

Les abréviations métier reconnues, comme VIN, API, UUID, TPS et TVQ, sont autorisées lorsqu'elles améliorent la compréhension.

Les noms de variables, fonctions, classes et fichiers doivent être en anglais.

Les textes de l'interface doivent utiliser le système de traduction FR/EN.

## 2. FONCTIONS COURTES ET EXPLICITES

Chaque fonction doit avoir une responsabilité claire.

Éviter les fonctions qui effectuent plusieurs opérations indépendantes.

MAUVAIS :

```typescript
function processData(data: unknown) {
  // Validation
  // Calcul
  // Sauvegarde
  // Notification
}
```

PRÉFÉRER :

```typescript
function saveClient(client: Client): Promise<void> {
  validateClient(client);

  return clientRepository.save(client);
}
```

Séparer les responsabilités lorsque cela apporte réellement de la clarté.

Ne pas créer des fonctions inutiles uniquement pour réduire le nombre de lignes.

## 3. CODE AUTOEXPLICATIF

Le code doit expliquer son intention par :

- Des noms précis.
- Des fonctions bien définies.
- Une structure logique.
- Des conditions compréhensibles.
- Des types explicites.

Éviter les commentaires qui répètent simplement le code.

MAUVAIS :

```typescript
// Add 1 to count
count++;
```

PRÉFÉRER des commentaires expliquant les décisions importantes :

```typescript
// Preserve the original invoice totals because issued invoices
// must not change when tax settings are updated.
```

Les commentaires doivent expliquer principalement POURQUOI une décision a été prise, et non simplement CE QUE fait le code.

## 4. TYPESCRIPT STRICT

Respecter les meilleures pratiques TypeScript.

- Éviter `any`.
- Utiliser des interfaces et types explicites.
- Utiliser les unions discriminées lorsque pertinentes.
- Éviter les conversions de types non sécurisées.
- Gérer correctement les valeurs nulles.
- Utiliser des types métier pour les entités importantes.

Exemple :

```typescript
interface Client {
  id: string;
  firstName: string;
  lastName: string;
  email?: string;
}
```

Éviter les objets anonymes complexes lorsque des types réutilisables apportent de la clarté.

## 5. BONNES PRATIQUES REACT

Appliquer les bonnes pratiques React modernes.

- Composants à responsabilité claire.
- Hooks personnalisés lorsque pertinents.
- Séparation de l'interface et des règles métier.
- Éviter les composants géants.
- Éviter les effets secondaires inutiles.
- Respecter les règles des hooks.
- Ne pas dupliquer l'état dérivé.
- Utiliser `useMemo` et `useCallback` uniquement lorsqu'ils apportent un bénéfice réel.
- Éviter les abstractions prématurées.

Les composants doivent rester faciles à lire.

Exemple :

```tsx
function ClientList({ clients }: ClientListProps) {
  return (
    <List>
      {clients.map((client) => (
        <ClientListItem
          key={client.id}
          client={client}
        />
      ))}
    </List>
  );
}
```

## 6. BONNES PRATIQUES LARAVEL

Respecter les conventions Laravel.

- Contrôleurs simples.
- Form Requests pour la validation.
- API Resources pour les réponses JSON.
- Modèles Eloquent bien définis.
- Relations explicites.
- Policies pour les autorisations.
- Services métier lorsque nécessaires.
- Transactions pour les opérations critiques.
- Migrations structurées.

Ne pas placer toute la logique métier dans les contrôleurs.

Éviter également les couches d'abstraction inutiles.

Utiliser des noms de méthodes explicites.

Exemples :

```php
public function calculateInvoiceTotal(): int
```

```php
public function findVehiclesByClientId(string $clientId)
```

```php
public function approveEstimate()
```

## 7. PRINCIPES DE CONCEPTION

Appliquer avec discernement :

- Clean Code.
- SOLID.
- DRY.
- KISS.
- YAGNI.
- Separation of Concerns.
- Single Responsibility Principle.

IMPORTANT :

Ne pas compliquer le code pour respecter artificiellement un principe.

La simplicité et la lisibilité passent avant les abstractions.

## 8. STRUCTURE DES FICHIERS

Organiser les fichiers par fonctionnalité lorsque cela correspond à l'architecture existante.

Exemple :

```text
features/
  clients/
    components/
    hooks/
    models/
    repositories/
    services/
    pages/
```

Éviter les fichiers excessivement longs.

Ne pas découper artificiellement un composant simple en plusieurs fichiers.

Chaque fichier doit avoir un objectif identifiable.

## 9. GESTION DES ERREURS

Utiliser des messages explicites.

MAUVAIS :

```typescript
throw new Error("Error");
```

PRÉFÉRER :

```typescript
throw new Error(
  "Unable to save the client because the server is unavailable."
);
```

Les erreurs techniques doivent être séparées des messages présentés aux utilisateurs.

Ne pas exposer de renseignements confidentiels dans les messages d'erreur.

## 10. TESTS LISIBLES

Les tests doivent décrire clairement le comportement attendu.

Exemple :

```typescript
describe("Invoice total calculation", () => {
  it("calculates GST and QST for a taxable invoice", () => {
    // Arrange
    // Act
    // Assert
  });
});
```

Utiliser des noms de tests explicites.

Éviter les tests difficiles à comprendre ou dépendants de détails d'implémentation inutiles.

## 11. REFACTORISATION DU CODE EXISTANT

Pendant le développement, lorsqu'un fichier doit être modifié :

1. Examiner sa lisibilité.
2. Identifier les noms ambigus.
3. Renommer les variables lorsque cela améliore la compréhension.
4. Simplifier les conditions complexes.
5. Extraire les responsabilités distinctes si nécessaire.
6. Conserver le comportement existant.
7. Exécuter les tests pertinents.

Ne pas refactoriser toute l'application en une seule opération.

Privilégier les améliorations progressives.

Ne pas introduire de régressions.

## 12. CRITÈRES DE QUALITÉ

Avant de considérer une fonctionnalité comme terminée, vérifier :

- Les noms sont explicites.
- Les fonctions ont une responsabilité claire.
- Les types sont précis.
- Les règles métier sont faciles à identifier.
- Le code n'est pas inutilement complexe.
- Les erreurs sont correctement gérées.
- Les tests sont compréhensibles.
- Les fonctionnalités existantes fonctionnent.
- Le code respecte les conventions du projet.

## 13. DOCUMENTATION

Documenter les décisions architecturales importantes.

Éviter la documentation excessive qui répète simplement le code.

Privilégier :

- Une documentation claire.
- Des exemples concrets.
- Des explications des règles métier.
- Des descriptions des choix techniques.

## 14. RÈGLE PERMANENTE POUR VICARTECH

Ces normes doivent être appliquées à toutes les fonctionnalités futures :

- Clients.
- Véhicules.
- Rendez-vous.
- Interventions.
- Inventaire.
- Soumissions.
- Bons de travail.
- Factures.
- Paiements.
- Comptabilité.
- Backend Laravel.
- API REST.
- Tests.

La priorité est de produire un code professionnel, lisible et maintenable.

Ne pas privilégier la rapidité de génération au détriment de la qualité.

Ne pas utiliser de noms de variables d'une seule lettre, sauf dans les contextes mathématiques ou algorithmiques où leur signification est immédiatement évidente.

OBJECTIF FINAL :

Un code que l'on peut lire naturellement, comprendre rapidement et modifier avec confiance, même plusieurs années après son écriture.


## 15. DÉCISION ARCHITECTURALE PERMANENTE — SQL + JSON

Tous les futurs modules ViCarTech doivent suivre l’architecture hybride MariaDB relationnelle + JSON appliquée aux Clients et Véhicules.

- **Colonnes SQL** : identifiants, clés étrangères, relations, champs de recherche et de filtre fréquents, contraintes d’unicité, dates importantes, statuts métier et montants financiers. Conserver l’intégrité référentielle avec de véritables clés étrangères ; ne jamais stocker les relations uniquement dans JSON. Ne pas utiliser de flottants pour les calculs monétaires.
- **Documents JSON** : objets imbriqués, préférences, métadonnées et caractéristiques facultatives ou variables. Ne pas dupliquer les colonnes SQL dans JSON, ni utiliser JSON pour éviter de modéliser les données. Ne pas inventer de valeurs pour les propriétés absentes.
- **MariaDB 10.6** : le type JSON repose sur LONGTEXT avec validation JSON. Ne pas supposer les mécanismes internes de MySQL ou Cosmos DB. Ajouter des colonnes générées et des index uniquement lorsqu’une recherche réelle le justifie.
- **Contrat API** : garder des propriétés métier explicites et stables, indépendantes du stockage. Utiliser les casts Eloquent, les Form Requests et les API Resources. Valider strictement les propriétés autorisées et réutiliser les types métier TypeScript avec un typage strict, sans `any`.
- **Évolution et concurrence** : versionner les documents complexes avec `schemaVersion`. Tout changement de format exige une migration explicite et testée. Définir les règles de fusion et de suppression ; protéger les écritures concurrentes par des transactions, des verrous ou un contrôle de version adapté afin de ne pas écraser involontairement un document complet.
- **Migration des données** : conserver une sauvegarde, les identifiants, les dates, les objets imbriqués, les propriétés facultatives et les relations. Prévoir un import transactionnel et idempotent. Préserver les propriétés inconnues par une migration contrôlée et validée, sans les accepter arbitrairement dans les écritures ordinaires. Ne pas effacer les données localStorage.
- **Sécurité des migrations et tests** : privilégier les migrations additives ; ne pas exécuter `migrate:fresh`, `db:wipe`, `truncate` ou de suppressions destructrices sur les données existantes. Tester sur une base isolée les colonnes SQL, les documents JSON, leur validation et évolution, les mises à jour imbriquées, les relations et les reprises d’import. Vérifier la compatibilité MariaDB avant déploiement.

Référence détaillée : `docs/hybrid-data-architecture.md` dans le dépôt `garagetech-frontend` (accessible depuis le backend par `../garagetech-frontend/docs/hybrid-data-architecture.md`).

## 16. RÈGLE OBLIGATOIRE — BUILD, DÉPLOIEMENT ET VÉRIFICATION OFFICE

Après chaque correction, modification ou ajout ViCarTech, terminer les étapes pertinentes jusqu’à la vérification dans l’application déployée. Ne pas déclarer une correction terminée sur la seule base des tests locaux.

- Exécuter les tests ciblés et corriger les échecs.
- Pour toute modification React, exécuter `npm run build` depuis ce dépôt.
- Déployer le build React OFFICE dans `/home/vitalie/Projects/garagetech-backend/.private/office/frontend/` après compilation réussie. Cette source est montée en lecture seule par la Gateway; confirmer le mode de service dans le Compose OFFICE avant d’agir.
- Pour toute modification backend, reconstruire et redémarrer uniquement les services concernés, sans supprimer de volumes ni réinitialiser de données.
- Vérifier la Gateway, les services concernés, la version réellement servie sur `https://localhost:8443` et le parcours fonctionnel réel lorsque l’accès le permet.
- Préserver les données existantes. Ne jamais utiliser `docker compose down -v`, ni modifier HOME, A ou B sans demande explicite. Ne pas créer de commit ou push automatiquement.
- Si une permission, une configuration ou un outil manque, ne pas simuler l’étape. Indiquer clairement l’état de chaque étape et fournir la commande exacte nécessaire pour lever le blocage.

Chaque compte rendu final doit préciser : correction effectuée, tests réussis, compilation réussie, déploiement Docker effectué, fonctionnalité vérifiée dans l’application déployée et préservation des données existantes, chacun avec OUI/NON et la raison en cas de NON.

## 17. VALIDATION INDIVIDUELLE DES FORMULAIRES

Tous les formulaires ViCarTech doivent afficher les erreurs sur les champs concernés avec les mécanismes natifs Material UI (`required`, `error` et `helperText`, ou les équivalents du composant). Afficher simultanément les erreurs après la soumission, garder les champs neutres à l’ouverture, conserver les valeurs saisies, et effacer l’erreur d’un champ dès que sa valeur est corrigée. Les champs obligatoires doivent être signalés dans leur libellé. À l’échec, faire défiler et placer le focus sur le premier champ invalide; ouvrir la section repliée qui le contient si nécessaire. Mapper les erreurs de validation serveur 400/422 à leurs champs et garder les erreurs de connexion, authentification, permission et serveur dans un message général. Tous les messages doivent passer par les traductions français/anglais. Toute modification doit avoir des tests ciblés couvrant ouverture, soumission invalide, correction, conservation des valeurs et soumission valide, puis respecter les étapes de build et de déploiement OFFICE ci-dessus.

## 19. DÉPÔTS OFFICIELS ET GIT FLOW — RÈGLE PERMANENTE

- Les seuls dépôts permanents de développement ViCarTech sont `~/Projects/garagetech-backend` et `~/Projects/garagetech-frontend`. Toujours vérifier `pwd`, `git status` et `git branch --show-current` avant de modifier un fichier.
- Ne pas créer de copie permanente du backend ou du frontend. Pour un travail isolé, utiliser un worktree temporaire basé sur `origin/develop`, avec une branche `feature_xxx` ou `fix_xxx`; le retirer après validation et conserver uniquement les commits nécessaires.
- Ne jamais développer directement dans `develop`, `test`, `release` ou `main`. Publier tout changement par Pull Request avec la CI obligatoire. Exiger zéro approbation indépendante; résoudre toutes les conversations avant intégration.
- Ne pas intégrer aveuglément des historiques Git indépendants, supprimer des fichiers distants ou écraser des modifications locales. Examiner chaque différence et préserver les fichiers non suivis de l’utilisateur.
- Ne jamais déployer une version qui n’est pas commitée et poussée sur la branche GitHub attendue. Tout déploiement PRODUCTION exige une autorisation explicite distincte.
- Conserver les paramètres de HOME, OFFICE, TEST et PRODUCTION séparés dans les fichiers d’exemple et les configurations versionnées. Garder les secrets, certificats privés, sauvegardes, bases et données clients hors Git.
- Ne supprimer aucune donnée existante. Nettoyer les seuls fichiers temporaires créés par le travail après validation; ne pas employer `git clean`, `git reset --hard` ni un push forcé.
- Corriger les chemins et dépendances vers les deux dépôts officiels au lieu de recréer une ancienne arborescence pour faire fonctionner un script.

## 18. REQUIRED VICARTECH BRANCH AND RELEASE WORKFLOW

Before each task, inspect `git status --short --branch`, the current branch, remotes, and unpushed commits in every affected repository. Preserve all existing work. Never run `git reset --hard`, `git clean`, or force-push.

- Fetch `develop` and create new work on `feature_<description>` or `fix_<description>` from `develop`.
- Never develop directly on `develop`, `test`, `release`, or `main`.
- Push the topic branch, open a Pull Request to `develop`, pass required CI, and resolve all conversations before integration. Human approvals are optional; no independent approval is required.
- Promote only through Pull Requests: `develop` → `test` → `release` → `main`. Promote the same immutable build digest through environments.
- Verify the actual deployed version; a GitHub branch tip is not proof of a server deployment.
- Deploy TEST only from `test` after backup and identity verification with `vicartech-oracle-test`. Deploy Production only after a manual `workflow_dispatch` with `deploy_production=yes`, explicit user authorization, backup, and identity verification with `vicartech-oracle`; pushes and merges never deploy automatically.
- Never deploy a dirty worktree, expose secrets, or modify a server prohibited by the current request.

Bootstrap status recorded 2026-12-02: frontend `develop` was initialized from CI-validated `main`, but that GitHub `main` does not match the Production frontend snapshot and TEST has no frontend source commit in its manifest. Do not promote frontend releases until both deployed builds can be reproduced from committed sources. See `docs/development/git-workflow.md` and `docs/deployment/environments.md`.

## 20. OBLIGATIONS PERMANENTES DE NON-RÉGRESSION ET DE LIVRAISON

Avant une modification, décrire l’état fonctionnel de départ et analyser son impact sur React, ses routes, les contrats d’API, AuthService, les services consommateurs, Nginx/Gateway, les configurations et les données persistantes. Reproduire le défaut avec un test automatisé lorsque possible, limiter le correctif à la cause démontrée et ajouter un test de non-régression. Ne jamais désactiver un test, remplacer une erreur par une réponse artificielle ou affirmer qu’un contrôle non exécuté a réussi.

Avant fusion, exécuter les tests ciblés et exiger les contrôles CI de la branche cible. Interpréter chaque job ignoré à partir de sa condition déclarée; un job ignoré n’est pas un succès de test. Ne pas fusionner tant qu’un contrôle requis échoue ou reste en attente.

Pour chaque build, vérifier que le véritable `dist/index.html` existe, que la racine React est présente et que tous les fichiers JS/CSS référencés existent et sont servis. Vérifier les routes SPA en navigation directe et après actualisation. Lorsqu’un navigateur et un environnement synthétique isolé sont disponibles, exécuter les tests e2e Playwright existants et détecter les erreurs JavaScript empêchant le démarrage.

Une release frontend ne doit jamais remplacer, arrêter ni modifier le backend. Les versions frontend/backend et leurs artefacts doivent rester identifiables séparément; toute modification coordonnée doit rester compatible durant la transition. Aucun build n’est promu vers TEST ou PRODUCTION tant que sa source déployée n’est pas reproductible et reliée à un SHA validé.

Avant un déploiement TEST, vérifier l’état HTTP initial, les SHAs frontend/backend actifs, le certificat HTTPS, Nginx, Gateway, services, montages/volumes, migrations, sauvegarde chiffrée et rollback. Si une condition obligatoire échoue, interrompre avant toute mutation. Après bascule, refaire les contrôles frontend, les routes SPA, les endpoints backend pertinents, les cookies, les fonctionnalités métier visées et les permissions. Un health check backend seul ne valide pas l’application.

En cas d’échec critique après bascule, rétablir automatiquement les artefacts applicatifs précédents et vérifier leur fonctionnement. Préserver les bases, volumes et transactions; aucune restauration automatique de base ne doit accompagner un rollback de code. Si le rollback sûr échoue ou si les migrations empêchent le retour, bloquer les changements et demander une intervention humaine.

Les protections GitHub doivent imposer PR et CI stricte, bloquer les push directs, force-push, suppressions et contournements sur chaque branche permanente existante. Respecter le Git Flow `feature/fix → develop → test → release → main`. Les branches frontend `test` et `release` ne doivent être créées qu’après reconstruction vérifiable des artefacts actuellement déployés. Mettre à jour les fichiers CI/CD et rollback existants avec chaque changement de contrôles.

Le compte rendu doit distinguer développé, tests locaux, CI, fusion, déploiement TEST, validation navigateur et rollback disponible; indiquer les SHAs, les contrôles ignorés et toute limitation sans masquer les échecs.

## 21. VÉRIFICATION OBLIGATOIRE DE L’IDENTITÉ DES SERVEURS

Avant toute modification d’un serveur, consulter le registre privé persistant de l’opérateur, situé hors des dépôts Git à `~/.ssh/garagetech-oracle-test-identity`, puis vérifier par une connexion SSH avec contrôle strict de l’hôte que le nom d’hôte et l’empreinte SHA-256 de `/etc/machine-id` correspondent au registre. Pour Oracle TEST, vérifier aussi l’adresse et l’OCID de l’instance. Ne jamais afficher ni enregistrer la valeur brute de `machine-id` dans les journaux ou les dépôts.

Arrêter avant toute écriture si le registre manque, si une valeur diffère, si l’hôte SSH n’est pas épinglé ou si la cible ne correspond pas à l’environnement demandé. Un registre TEST ne donne aucune autorisation pour modifier HOME, OFFICE, RELEASE ou PRODUCTION. Après toute modification du registre privé, préserver son accès restreint à l’opérateur et ne jamais le copier dans un dépôt, un artefact CI ou un journal.

## 22. PRÉVENTION OBLIGATOIRE DES RÉGRESSIONS ET VALIDATION LOCAL-TEST

Cette procédure s'applique à tout incident et toute correction ViCarTech, dans le backend comme dans le frontend. Pour LOCAL-TEST, elle prévaut sur les étapes antérieures qui imposeraient une publication Git avant la validation locale. Les protections des branches et les contrôles CI restent applicables après l'autorisation de publier.

Suivre cet ordre et consigner le résultat de chaque étape :

1. Analyser le problème et son état fonctionnel initial.
2. Identifier la cause racine à partir de preuves.
3. Reproduire localement le problème, avec un test automatisé lorsque le contexte le permet.
4. Appliquer une correction minimale et ciblée.
5. Exécuter les tests unitaires pertinents.
6. Exécuter les tests d'intégration pertinents.
7. Déployer la correction dans LOCAL-TEST.
8. Exécuter les tests fonctionnels dans l'application locale.
9. Exécuter les tests de non-régression touchant les parcours concernés.
10. Présenter un rapport indiquant les contrôles réussis, échoués ou non exécutés, avec leurs preuves et limites.
11. Attendre l'autorisation humaine explicite avant tout commit ou toute publication.

Limiter à deux tentatives de correction locale pour un même incident. Si la deuxième tentative ne résout pas le problème, arrêter les modifications et présenter les preuves, les causes encore possibles et les solutions proposées. Ne pas enchaîner automatiquement commit, push, Pull Request, fusion ou déploiement pour tenter de résoudre l'incident. Une autorisation de publier n'autorise pas à fusionner ou déployer sur Oracle TEST ou PRODUCTION; ces opérations exigent leurs autorisations et contrôles distincts.

Ne jamais déclarer l'application fonctionnelle sur la seule base d'une CI verte, d'un endpoint de santé ou d'un statut de processus. Valider les parcours utilisateurs concernés dans l'application déployée, notamment les assets frontend, les routes directes, l'authentification, les cookies/CSRF et les interactions entre services selon la portée du changement.

LOCAL-TEST doit rester natif, isolé d'OFFICE/DEV, et utiliser exclusivement ses propres données synthétiques, bases, comptes, secrets, clés, certificats, configurations, journaux et sauvegardes. La racine prévue est `/srv/garagetech-local-test/` et l'adresse retenue est `https://vicartech-local.localhost:8444`. OFFICE conserve le port 8443 et le tunnel Oracle TEST utilise le port 9444. Ne pas copier les secrets ou données d'Oracle TEST/PRODUCTION. Ne pas désactiver les contrôles d'identité, utiliser `chmod 777`, supprimer des données, ni modifier ou arrêter OFFICE/DEV pour libérer un port. Avant toute installation de paquet, simuler et examiner les changements APT; si l'opération exige la suppression ou la mise à niveau d'un composant existant utilisé par DEV, arrêter et demander une autorisation.

La commande Playwright LOCAL-TEST est `npm run test:e2e:local`; elle cible exclusivement `https://vicartech-local.localhost:8444`, exige la validation TLS et ne démarre pas de serveur web local simulé. L'autorité de certification locale doit être approuvée par le système/navigateur utilisé avant l'exécution.

## 23. TESTS E2E PLAYWRIGHT OBLIGATOIRES

Réutiliser et faire évoluer l'infrastructure Playwright existante, sans créer de deuxième infrastructure concurrente. Employer Playwright Test, TypeScript, Page Object Model, fixtures partagées et générateurs de données synthétiques. Préférer les rôles accessibles, labels et `data-testid`, les attentes automatiques et les assertions fonctionnelles/métier. Éviter les temporisations fixes et sélecteurs CSS fragiles.

Les tests E2E de validation de livraison utilisent le vrai build React, Nginx, Gateway, les sept microservices Laravel et MariaDB. Ne pas simuler les réponses API. LOCAL-TEST est obligatoire avant toute promotion vers la branche `test`. Oracle TEST exige un sélecteur explicite, les contrôles d'identité et une autorisation propres à cet environnement. Aucun E2E ne cible PRODUCTION.

Toute nouvelle fonctionnalité doit avoir des tests adaptés. Toute correction doit inclure un test de non-régression lorsque cela est techniquement possible. Un test obligatoire qui échoue, est instable ou est ignoré bloque la promotion. Ne jamais désactiver ou contourner un test pour obtenir artificiellement une réussite. Toute modification après validation impose de refaire les validations concernées sur la nouvelle version.

Construire progressivement la couverture à partir des fonctionnalités réellement présentes dans l'interface. Prioriser React et ses assets, les routes directes, CSRF, authentification, persistance de session, clients, véhicules, rendez-vous, déconnexion et refus des accès non autorisés; étendre ensuite aux interventions, inventaire/pièces, fournisseurs, soumissions, facturation, TPS/TVQ, PDF, paiements, comptabilité, permissions, isolation des entreprises, français/anglais et responsive. Les parcours interagissent avec l'interface comme un utilisateur et vérifient les résultats affichés ainsi que la persistance serveur lorsque nécessaire.

Utiliser uniquement des comptes et données synthétiques dédiés. Ne jamais supprimer ni modifier des données préexistantes; limiter le nettoyage aux données créées par l'exécution. Sur Oracle TEST, utiliser uniquement l'entreprise de test dédiée et des scénarios non destructifs. Les rapports HTML/JUnit, captures, vidéos, traces, erreurs JavaScript et réponses HTTP inattendues identifient les commits et artefacts testés, sans secret, mot de passe ni donnée personnelle.

Fournir des commandes distinctes pour les tests E2E généraux, LOCAL-TEST, smoke, régression, rapports et Oracle TEST. La commande Oracle doit exiger un sélecteur de cible explicite, refuser toute configuration Production et vérifier l'identité serveur. Une CI verte, un endpoint de santé ou un statut de processus ne remplace pas les parcours E2E réels.

Limiter à deux tentatives de correction par incident avant arrêt et rapport des preuves, causes possibles et solutions proposées. Ne pas créer de PR en boucle ni promouvoir ou publier sans autorisation humaine explicite.
