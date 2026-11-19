# Docker Compose et préparation K3s — conception de phase 2

Date : 12 novembre 2026. Ce document fixe l’organisation cible. Docker/Kubernetes ne sont pas installés et aucun conteneur n’est créé dans cette phase.

## 1. Services logiques Compose

| Service | Unité indépendante | Publication hôte | Persistance |
| --- | --- | --- | --- |
| gateway | Nginx, configuration de routage et certificats propres | Seule entrée métier ; boucle locale en développement, HTTPS en production | Configuration et secrets montés, logs vers la sortie standard |
| frontend | Build React avec lockfile et serveur de ressources | Aucune en cible : accès via gateway | Bundle dans une image, pas de données métier dans l’image |
| clients-service | Backend Laravel existant préparé, image et migrations ClientsService | Aucune | clients_db ; stockage local éventuel déclaré explicitement |
| inventory-service | Nouveau projet Laravel, image et migrations propres | Aucune | inventory_db ; fichiers produits éventuels hors image |
| identity-service | Application Laravel d’identité, image et migrations propres | Aucune | identity_db pour comptes et sessions ; secrets propres |
| database | Instance MariaDB 10.6 de développement | Aucune par défaut | Volume nommé persistant hors du cycle des images |

IdentityService fait partie de la topologie finale retenue parce que l’identité est centralisée. Pendant la transition, son routage n’est activé qu’après tests ; le backend courant reste l’autorité en attendant cette étape. Un service ne devient pas sécurisé par la seule présence d’une entrée vide identity-service dans Compose.

Les applications Laravel exposeront un point HTTP interne capable de valider les certificats prévus. Le packaging serveur HTTP/runtime PHP et les images exactes seront vérifiés en phase 7 avec les versions installées. Le serveur de développement Artisan ne constitue pas le runtime de production retenu. Aucun package runtime nouveau n’est installé en phase 2.

## 2. Réseaux et secrets

Trois réseaux logiques suffisent pour la première topologie :

- `edge` relie Gateway et frontend et porte l’entrée publiée.
- `service_net`, privé, relie Gateway et les APIs ; il ne publie aucun port d’application.
- `data_net`, privé, relie les applications Laravel à MariaDB ; Gateway/frontend n’y participent pas.

Le réseau privé réduit l’exposition mais ne chiffre pas à lui seul les échanges ni n’autorise un appelant. mTLS et les listes d’identités machine complètent ce cloisonnement. Les comptes SQL limitent chaque API à sa propre base, même si l’instance MariaDB héberge les trois schémas. Les règles réseau pourront être resserrées par service sans modifier les contrats.

Compose fournit une résolution par nom de service ; les adresses IP de conteneurs ne sont pas codées dans les applications. [Réseaux Compose](https://docs.docker.com/compose/how-tos/networking/).

Les mots de passe SQL, APP_KEY et clés privées sont des secrets distincts accordés aux seuls services concernés. La clé de l’autorité de certification n’est distribuée à aucune application. Les clés publiques/autorités nécessaires à une vérification ne sont pas des mots de passe partagés. Les secrets seront fournis sous forme de fichiers montés, jamais intégrés aux images, à Git ou au bundle Vite. Le stockage de ces fichiers sur l’hôte et leurs sauvegardes doit lui aussi être protégé. [Secrets Compose](https://docs.docker.com/compose/how-tos/use-secrets/).

La configuration non secrète indique bases, noms de services, budgets de temps et origines. Un `.env.example` d’infrastructure ne contiendra que noms et valeurs de démonstration sans identifiant de connexion réel.

## 3. Sources, images et cycle de vie

La phase 3 fixera les emplacements canoniques et les contextes de build. Les noms logiques frontend/clients-service ne supposent pas de déplacer garagetech-frontend ou vicartech-backend. Il n’y aura pas de copie de ces projets pour satisfaire une arborescence visuelle.

Chaque service possède son contexte, son image, sa configuration et ses tests. Les builds utiliseront les lockfiles et des étapes séparées de compilation/dépendances lorsque cela apporte un gain. Les images exactes et leurs digests seront sélectionnés lors de l’implémentation ; aucune balise flottante ne constitue une garantie de reproductibilité.

Prévoir utilisateurs non privilégiés, permissions des répertoires nécessaires, journalisation stdout/stderr et arrêt gracieux des requêtes. Les dépendances utilisées pour le développement et les secrets ne sont pas embarqués inutilement dans les images finales.

Les migrations s’exécutent dans une étape de déploiement dédiée par service, avec son compte autorisé. Elles ne doivent pas être lancées en compétition par tous les réplicas, ni créer les tables d’un autre propriétaire. Le fichier Compose futur sera dans `infrastructure/compose.yaml` à l’emplacement décidé en phase 3.

## 4. Santé et indépendance

- Une vérification de vie mesure que le processus peut répondre, sans appeler une chaîne de services distants.
- La disponibilité d’une API prend en compte sa base et les conditions nécessaires à servir sa route ; l’état d’Identity est surveillé séparément. Une panne Identity ne doit pas provoquer des redémarrages en boucle de tous les services métier.
- Identity utilise son stockage de sessions central et ses paramètres communs entre ses propres réplicas. Aucun partage de session avec les bases métier.
- Les commandes de démarrage attendront la santé initiale requise ; les applications gèrent aussi les pannes ultérieures. Une dépendance de démarrage ne remplace pas cette gestion.
- Les requêtes protégées rencontrant Identity indisponible renvoient 503 sans repli local. Les routes de vie restent des diagnostics locaux.

Tests à réaliser : construire et démarrer l’ensemble, créer des données, reconstruire uniquement ClientsService, redémarrer uniquement ce service, vérifier les commandes/lectures d’InventoryService, puis retrouver les mêmes données et relations après redémarrage de l’instance de développement. Aucun résultat de ces tests n’est affirmé à ce stade.

## 5. Volumes et sauvegardes

L’instance MariaDB de développement conserve son répertoire de données dans un volume nommé. Arrêter ou recréer un conteneur ne doit pas effacer le volume. Les procédures ordinaires n’incluent aucune option de suppression des volumes. Une sauvegarde cohérente et restaurable reste nécessaire : un volume ou sa présence sur disque n’est pas, à lui seul, un dispositif de sauvegarde.

Les sauvegardes des trois propriétaires portent une version/heure de bascule commune quand une opération implique leurs références. Elles sont conservées hors du volume MariaDB et testées sur une instance isolée. La stratégie détaillée de copie et de retour arrière figure dans [database-ownership.md](database-ownership.md).

## 6. Préparation Kubernetes/K3s

Conserver les mêmes frontières et contrats lors du changement d’orchestrateur :

| Préparation | Cible future |
| --- | --- |
| Application/image indépendante | Deployment par API et frontend ; Service interne par endpoint |
| Gateway externe | Point d’entrée HTTPS/Ingress conservant le contrat public ; éviter les réécritures divergentes entre Ingress et Gateway |
| Configuration | ConfigMaps pour valeurs publiques ; Secrets pour valeurs confidentielles avec droits minimaux et chiffrement du stockage du cluster |
| Certificats | Distribution et rotation automatisées, autorité de confiance et identité propre par service |
| Réseaux | NetworkPolicies limitant Gateway → APIs, APIs → Identity et chaque API → sa base ; aucun accès entrant arbitraire aux endpoints internes |
| Santé | Startup/readiness/liveness distinctes ; une panne distante ne déclenche pas une liveness en échec partout |
| Évolution du schéma | Job de migration contrôlé par propriétaire avant le déploiement compatible |
| Fichiers et données | Stockage persistant/externe explicite ; aucun état critique dans le filesystem éphémère des Pods |

Les probes ont des objectifs différents, et les Secrets Kubernetes nécessitent une protection d’accès et de stockage au-delà de leur encodage. [Probes Kubernetes](https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/), [bonnes pratiques Secrets](https://kubernetes.io/docs/concepts/security/secrets-good-practices/).

L’instance MariaDB unique de développement ne constitue pas la stratégie de disponibilité de production. Pour le premier déploiement K3s, privilégier une MariaDB exploitée hors du cluster avec sauvegarde/restauration documentées. Un hébergement dans Kubernetes fera l’objet d’une décision distincte couvrant volumes, placement, sauvegardes hors cluster, restauration, mises à jour et disponibilité. Aucun manifest MariaDB éphémère n’est considéré acceptable.

Les dates de versions/images, capacités de stockage et contrôles réseau devront être vérifiés avec la version de K3s retenue en phase 14. La phase 2 ne procède à aucune installation.

## 7. Conditions de la phase suivante

La phase 3 peut organiser les dossiers, contextes et manifests à partir de cette topologie sans déplacer les projets actuels. La construction effective, le provisionnement des secrets/certificats, les commandes Compose exécutables et les tests de reprise appartiennent aux phases d’implémentation. Une installation système éventuelle sera présentée et confirmée au moment où elle devient nécessaire.


## Préparation livrée en phase 3

La conception ci-dessus est conservée comme référence de phase 2.
Les [configurations et commandes de phase 3](../../vicartech-infrastructure/docs/docker-development.md)
sont désormais disponibles dans le troisième projet. Les images sélectionnées,
volumes de développement, secrets externes et contrôles avant démarrage y sont
précisés. Docker est absent ; ces fichiers n’ont pas encore été exécutés.
Le backend actuel conserve Sanctum. Les services Inventory et Identity ne sont
pas déclarés comme applications actives ; MariaDB reste optionnelle et refuse
un répertoire de données non préparé.


## Vérifications réelles de phase 4

Docker est désormais installé ; les images ClientsService et Gateway sont
construites. Le [rapport de phase 4](clients-service-docker-phase4.md) remplace
les constats d’absence de Docker pour l’état courant. Les limites de phase 3
restent historiques. Le démarrage connecté à MariaDB attend la validation des
changements réseau et du compte SQL proposés ; aucun service durable n’est actif.
