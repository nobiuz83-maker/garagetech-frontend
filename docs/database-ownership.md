# Propriété des données et séparation des bases — phase 2

Date : 12 novembre 2026. Statut : modèle cible conçu ; aucun schéma, compte DB, colonne ou contrainte existant n’est modifié.

## 1. Règle de propriété

Chaque service possède son schéma, ses migrations, son compte MariaDB et ses transactions. Une seule instance MariaDB 10.6 peut héberger les bases pendant le développement ; ce partage de serveur ne donne aucun droit de lire ou écrire la base d’un autre service. Les migrations sont exécutées par un rôle de déploiement propre au service, distinct du rôle applicatif lorsque possible.

| Base | Propriétaire | Tables/données cibles | Accès des autres services |
| --- | --- | --- | --- |
| clients_db | ClientsService | clients, vehicles, identity_subjects local ; tables techniques propres si nécessaires | API métier ou export de maintenance contrôlé |
| inventory_db | InventoryService | products, product_categories, suppliers, stock_locations, purchase_orders et lignes, receipts et lignes, supplier_returns et lignes, stock_movements ; projection locale des sujets et clés d’idempotence | Commandes/lectures API ; aucun accès SQL externe |
| identity_db | IdentityService | users, sessions, mécanismes de réinitialisation, rôles, permissions, affectations, état des comptes et verrous techniques de session | Contrat interne d’identité autorisé ; aucun mot de passe ou session dans les bases métier |
| vicartech_db | Application actuelle pendant la transition | Toutes les tables existantes et leurs références | Conservée comme source jusqu’au rapprochement et à la bascule |

Les noms des nouvelles tables d’inventaire sont le modèle de conception, à détailler en phase 5 ; ils ne constituent pas des migrations déjà créées. Les tables de cache/jobs, si utilisées, appartiennent à l’application qui les exploite. Il n’existe pas de table users centrale accessible directement à tous les services.

## 2. Signification actuelle de clients.user_id

Le code apporte quatre preuves convergentes :

- `ClientService::save()` et `import()` attribuent `user_id` à partir de l’utilisateur connecté, sans utiliser un propriétaire fourni par React.
- `ClientController::index()` filtre toutes les fiches sur `user_id`.
- `ClientPolicy` compare cet identifiant pour lire, modifier et archiver ; `VehiclePolicy` applique la même règle par le client parent.
- L’import refuse un UUID déjà détenu par un autre utilisateur.

**Interprétation retenue : user_id identifie le compte propriétaire et la frontière d’accès de la fiche.** Il ne s’agit pas seulement d’une trace « créé par ». Le schéma actuel ne permet pas de conclure que plusieurs utilisateurs appartiennent au même garage ni qu’un client doit être partagé entre eux.

Les données d’audit de création/modification, si ajoutées plus tard, auront leur propre signification ; elles ne remplaceront pas cette propriété. Le périmètre initial des services séparés reste personnel. Toute organisation multiutilisateur sera une évolution explicite.

## 3. Solution : sujet d’identité stable et référence locale

### Identifiant conservé

IdentityService devient l’autorité des comptes et conserve les valeurs entières actuelles de users.id. Le contrat HTTP exprime ces identifiants en chaînes décimales canoniques. Les services ne les reconstruisent ni depuis un courriel, ni depuis un nom. Les UUID clients, véhicules, produits et mouvements restent inchangés.

### Projection minimale dans chaque base métier

Prévoir dans clients_db une table locale `identity_subjects` :

| Colonne conceptuelle | Type | Rôle |
| --- | --- | --- |
| id | BIGINT UNSIGNED, clé primaire | Même identifiant stable que le sujet Identity historique |
| state | statut SQL, valeurs active/disabled/retired | Information minimale de cycle de vie ; ne constitue pas une autorisation |
| verified_at | date | Dernière vérification auprès de l’autorité |
| created_at, updated_at | dates | Métadonnées locales de projection |

Cette table ne contient ni hash de mot de passe, ni session, ni rôle, ni permission. Son état peut être en retard ; une ligne active ne suffit jamais à autoriser une requête. L’identité et les droits sont vérifiés en ligne selon [authentication.md](authentication.md).

**Dans le schéma cible uniquement**, `clients.user_id` conserve son nom et ses valeurs, avec une clé étrangère locale vers `clients_db.identity_subjects.id`. `vehicles.client_id` continue à référencer `clients_db.clients.id`. Cela préserve les relations et l’intégrité locale sans référence SQL vers identity_db.

InventoryService utilisera la même notion de sujet, avec une projection appartenant à inventory_db. Les tables métier porteront une propriété SQL explicite, par exemple `owner_subject_id`, vérifiée pour les produits, fournisseurs, emplacements et commandes. L’unicité du SKU normalisé sera définie à l’intérieur de ce propriétaire. Aucun stock de navigateur n’est attribué à tous les comptes par défaut.

### Validation et entretien

- Une session authentifiée fournit un sujet actif vérifié par Identity. Une commande de création/import peut établir sa projection locale dans sa transaction, par insertion idempotente sur la clé primaire.
- La vérification distante précède les verrous SQL locaux : ne pas garder une transaction ouverte pendant un appel réseau à Identity.
- Pour un identifiant extérieur à la session, un cas d’administration explicitement autorisé devra vérifier existence et état via GET interne `/internal/v1/subjects/{id}` ; un simple entier reçu dans le corps n’est pas une preuve d’existence ou de droit.
- La désactivation est décidée par Identity et bloque les nouvelles opérations authentifiées. La projection et les anciennes fiches restent conservées pour l’historique.
- Un sujet ayant déjà possédé des données n’est pas réattribué à une autre personne. Le retrait d’un compte préserve un identifiant/témoin historique côté Identity plutôt qu’un effacement rendant ses anciennes références ambiguës.

La clé étrangère existante `clients.user_id → users.id` et la colonne user_id **restent intactes pendant cette phase**. La nouvelle relation locale sera créée dans la cible lors d’une future migration approuvée et testée. Elle ne nécessite pas une suppression préalable de la contrainte dans vicartech_db.

## 4. Adaptations futures liées au code existant

| Dépendance actuelle | Adaptation conçue |
| --- | --- |
| Client::user() vers User Eloquent local | Relation de propriété vers la projection locale ; résolution de profil séparée via Identity si un besoin réel existe |
| Policies typées User | Acteur authentifié validé à distance et comparaison canonique de son propriétaire avec la fiche locale |
| Filtrage des listes sur user_id | Même filtre, basé sur le propriétaire du contexte authentifié, pas sur un paramètre utilisateur |
| User::lockForUpdate() dans l’import | Verrou de la projection locale du propriétaire ; création de la ligne idempotente puis verrou avant import |
| Import d’un UUID existant | Même refus d’un identifiant d’un autre propriétaire ou archivé ; aucune réattribution silencieuse |
| Ensemble historique de migrations Laravel | Historique conservé ; nouveau parcours de migrations par propriétaire pour les cibles |

Les anciennes migrations qui créent users/sessions ne doivent pas être lancées aveuglément dans une nouvelle clients_db. Un jeu de migrations cible dédié sera préparé sans réécrire les fichiers historiques. La commande de déploiement indiquera explicitement ce jeu ; chaque service gardera sa table de suivi de migrations. Les dossiers physiques exacts relèvent de la phase 3.

Le service applicatif ne dispose d’aucun droit SQL vers les autres bases. L’outil temporaire d’export/import de maintenance est une opération d’exploitation contrôlée, avec droits limités et traçabilité ; il n’est pas un accès SQL transverse permanent d’un microservice.

## 5. SQL et JSON

La règle hybride existante est conservée et synthétisée dans [hybrid-sql-json.md](hybrid-sql-json.md).

| Domaine | SQL | JSON facultatif/versionné |
| --- | --- | --- |
| Clients | UUID, propriétaire, noms, téléphone, courriel, dates et archivage | Adresse, préférences, informations complémentaires et archives historiques contrôlées |
| Véhicules | UUID, client_id, marque, modèle, année, VIN, plaque, dates | Moteur, transmission, pneus et caractéristiques de serrurerie |
| Produits | UUID, propriétaire, SKU, noms, catégories, fournisseur principal, marque et références recherchées, type/état, prix en cents | Caractéristiques de serrurerie, notes ou compatibilités structurées selon leurs usages de recherche |
| Fournisseurs | UUID, propriétaire, dénominations/coordonnées recherchées, statut | Adresse et informations facultatives complexes |
| Stock/achats | Identifiants, relations locales, dates, statuts, quantités entières en millièmes, valeurs en cents, clés d’idempotence | Métadonnées facultatives de commande/mouvement ; aucune copie faisant autorité des soldes SQL |
| Identité | Identifiant, login unique, hash de mot de passe, état, rôles et affectations | Préférences d’interface éventuelles ; les droits ne sont pas un document arbitraire envoyé par React |

Une propriété n’a qu’une source de vérité métier. Les colonnes JSON ne reçoivent pas des identifiants servant à éviter une relation SQL interne. Les références externes connues, comme intervention_id/document_id, restent des identifiants SQL stables et indexables, sans clé étrangère vers une base d’un autre domaine.

Les garanties de stock et de propriété doivent être vérifiées dans la transaction d’InventoryService. Une quantité physique disponible n’est pas stockée dans le JSON d’un produit ; elle provient du journal et, si nécessaire, de soldes SQL locaux maintenus atomiquement. Les compatibilités produit décrivent actuellement marques/modèles/années, pas les véhicules privés de ClientsService.

## 6. Sauvegarde et répétition avant migration

1. Inventorier la source : schéma, moteurs, nombres de lignes, contraintes, propriétaires, UUID, dates, archivage, documents JSON et lignes techniques.
2. Produire une nouvelle sauvegarde de vicartech_db et des exports locaux concernés, ainsi que les pièces IndexedDB. Le fichier SQL historique précédant les tables clients n’est pas une sauvegarde actualisée.
3. Protéger les exports et secrets nécessaires à une restauration : chiffrement, accès restreint, empreinte et conservation hors du volume applicatif.
4. Répéter la restauration sur une instance isolée ; comparer les données et pas seulement la taille du fichier.
5. Préparer les nouvelles bases et leurs migrations par propriétaire ; utiliser des comptes de migration distincts et limités.

Un dump transactionnel cohérent concerne les tables transactionnelles comme InnoDB et doit être réalisé sans DDL concurrent pendant sa capture. Les objets supplémentaires à sauvegarder sont inventoriés selon la source réelle. [Documentation mariadb-dump](https://mariadb.com/docs/server/clients-and-utilities/backup-restore-and-import-clients/mariadb-dump#--single-transaction).

## 7. Copie et bascule progressive

Décision de départ : fenêtre de maintenance avec écritures suspendues pour la bascule des domaines concernés. Objectif RPO de migration : aucune écriture acceptée ne doit être perdue. Sa durée et le délai de restauration seront mesurés en répétition ; aucune durée de coupure n’est garantie dans cette conception.

1. Répéter hors production l’extraction des users vers identity_db avec **id et hashes inchangés**, sans faire repasser un hash dans un processus de création de mot de passe.
2. Peupler les projections locales à partir des propriétaires existants ; rapprocher chaque clients.user_id avec un sujet valide, y compris les témoins historiques requis.
3. Copier les clients et véhicules vers le schéma cible de clients_db en conservant UUID, propriétaire, dates, suppressions logiques, anciennes adresses et documents JSON. Ne pas supprimer les tables source.
4. Pour l’inventaire, préparer un import versionné depuis les sauvegardes React, avec compte propriétaire explicitement choisi, journal complet, achats/réceptions/retours et clés d’idempotence. Garder les interventions et documents dans leur domaine ; préserver leurs références.
5. Contrôler unicité, associations, totaux et invariants. Comparer les documents JSON de façon structurée, avec ordre des tableaux et types conservés, sans se limiter à la sérialisation textuelle.
6. Pendant la fenêtre finale : attendre la fin des écritures en cours, prendre l’export définitif, appliquer la procédure répétée et valider les mêmes rapprochements.
7. Basculer ensemble routage et configuration des propriétaires transférés. L’ancienne application ne doit plus accepter d’écritures sur ces domaines. Prévoir la reconnexion vers la nouvelle session Identity.
8. Vérifier les contrats, autorisations et parcours réels avant réouverture. Conserver la source en lecture seule et ses sauvegardes pendant la période de retour arrière.

Il n’y a pas de double écriture automatique, de migration de toute la comptabilité ou de changement des mots de passe existants. Le provisionnement de nouvelles permissions/sujets est rapproché explicitement pendant la bascule. Les imports idempotents existants sont une référence de comportement, pas un outil déjà prêt à copier toutes les bases.

## 8. Retour arrière

**Avant réouverture des écritures cibles :** maintenir la maintenance, restaurer le routage et les configurations précédentes vers la source intacte, invalider les sessions de transition et vérifier les droits avant reprise.

**Après des écritures cibles :** arrêter les écritures du domaine, sauvegarder les deux états, extraire les changements validés et les rapprocher/rejouer avec une procédure déjà répétée, ou réparer en avant. Les créations, archivages, droits et changements de compte doivent être couverts. Si l’ancien backend ne peut représenter les nouveaux droits, il reste en lecture seule jusqu’à adaptation. Un simple retour de DB_DATABASE ne constitue pas un rollback sûr.

Ne pas restaurer globalement vicartech_db sur des domaines qui auraient continué à évoluer indépendamment. Les sauvegardes de chaque base et le journal de bascule délimitent le périmètre à restaurer. Le retour arrière n’implique aucune suppression de volume ou effacement des anciennes données.

## 9. Critères de validation à implémenter

- Zéro clé étrangère interbase et refus effectif des accès SQL hors propriétaire.
- Concordance des identifiants et hashes d’identité ; absence de mots de passe dans clients_db/inventory_db.
- Concordance des propriétaires, UUID, dates, archivage et JSON avant/après.
- Imports répétés sans doublons ni réattribution ; refus des conflits de propriétaire.
- Identité distante valide mais mauvaise propriété : 403/404 selon le contrat courant, sans fuite de données.
- Invariants du stock et intégrité des références locales historiques préservés.
- Reconnexion et retour arrière éprouvés sur une base isolée.

Ces critères sont conçus en phase 2 et ne sont pas déclarés exécutés dans une architecture séparée.
