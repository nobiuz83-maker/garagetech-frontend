# ViCarTech — clôture de phase 5 et module Rendez-vous de phase 6

Date de validation : 13 novembre 2026.

## État de livraison

La phase 6 est **activée sur la copie Docker existante `vicartech_db` et sur localhost:5173**, après autorisation explicite de l’utilisateur le 13 novembre 2026. Les deux tables ont été ajoutées, ClientsService/Gateway ont été mis à jour, et React utilise désormais les API Rendez-vous. La validation isolée décrite plus bas précède cette activation ; les résultats de déploiement sont détaillés dans la section finale.

L’instance de validation React sur localhost:5186 utilise les nouvelles API et uniquement `vicartech_test_phase6`. Les identifiants des comptes synthétiques restent privés dans `/tmp/vicartech-phase6-validation/credentials.json`. Ils ne doivent pas être copiés dans les dépôts ou les logs.

## Phase 5

L’analyse a couvert Client, Vehicle, leurs migrations, Form Requests, Resources, Policies, ClientService, les repositories et formulaires React ainsi que la gestion Sanctum/CSRF. Aucune restauration de client ou véhicule n’existe actuellement : aucune route de restauration artificielle n’a été ajoutée.

La suite initiale passe : 27 tests Laravel, 206 assertions, et 267 tests React. Le PHP Ubuntu ne dispose pas du pilote SQLite ; les tests Laravel ont été exécutés dans l’image PHP 8.3.36 sans réseau avec SQLite en mémoire. Les tests SQL réels utilisent exclusivement MariaDB Docker de test.

Le parcours HTTP synthétique vérifie création, consultation, modification, recherche et archivage de clients/véhicules ; la suppression logique du client archive ses véhicules. L’accès entre comptes est refusé. Le dernier véhicule actif est protégé dans Laravel et désormais immédiatement dans le repository React API, avec le message FR/EN existant. Le formulaire client continue aussi de refuser l’enregistrement sans véhicule.

Les clients, véhicules et utilisateurs existants n’ont pas été modifiés : Mazda 3 année 2025 et Honda Civic année 2026 restent liés au client `01a1d52e-c659-7245-9951-0c84b0dfa914`. Aucun CRUD de validation ne les a utilisés. Les références d’un rendez-vous serveur empêchent désormais l’archivage de son client ou véhicule, y compris la suppression d’un véhicule via l’édition agrégée du client.

## Écarts identifiés avant développement

Le frontend possédait déjà : calendrier jour/semaine/mois, liste, filtres texte/date/client/véhicule/statut, cinq statuts, choix du service de catalogue, durée suggérée, modification manuelle de l’heure de fin, adresse structurée, notes et liens vers interventions/documents commerciaux.

Les rendez-vous, le catalogue et les paramètres étaient locaux. Laravel ne possédait aucun modèle, table, endpoint ou règle de planification correspondante. La migration conserve le contrat métier React et les UUID ; elle ajoute des versions d’écriture côté serveur. Le catalogue, les tarifs, les interventions et les documents commerciaux restent hors du périmètre de migration de cette phase.

## Modèle et stockage

Migration additive : `2026_11_13_141708_create_appointments_and_appointment_schedules_tables.php`.

| Table | Colonnes relationnelles | Document JSON |
| --- | --- | --- |
| appointments | UUID, user_id, client_id, vehicle_id, date, start_time, end_time, status, service_type, description, notes, version, dates, deleted_at | schemaVersion 1 ; adresse libre/structurée ; référence locale facultative au catalogue ; propriétés historiques contrôlées |
| appointment_schedules | id, user_id unique, dates | schemaVersion 1 ; paramètres de planification du compte |

Les FK user/client/véhicule sont réelles et empêchent une suppression physique des parents référencés. La validation métier vérifie également propriétaire et appartenance du véhicule au client. MariaDB 10.6 et InnoDB sont testés ; JSON est traité comme JSON validé sur LONGTEXT, sans hypothèse de stockage binaire MySQL. Aucun index JSON n’est ajouté.

`Appointment` expose les relations `user`, `client`, `vehicle`. Les relations de lecture peuvent retrouver les parents archivés pour préserver l’historique. La suppression du rendez-vous est logique. L’API refuse les écritures ordinaires contenant des propriétés inconnues ou une version de document non reconnue.

Le champ API `serviceId` demeure une annotation vers le catalogue navigateur préexistant, pas une relation Eloquent fictive vers une table inexistante. Son libellé `serviceType` est conservé indépendamment. Un rendez-vous dont le service personnalisé n’existe pas dans un autre navigateur reste consultable et modifiable en conservant cette référence et son libellé ; une nouvelle sélection utilise le catalogue disponible. La migration du catalogue devra ensuite matérialiser sa relation serveur par FK et une migration explicite.

## API

Toutes les routes suivantes sont sous `/api/v1`, protégées par `auth:sanctum` et le quota général existant.

| Méthode | Route | Usage |
| --- | --- | --- |
| GET | /appointments | Collection paginée, tri date/heure/id, recherche, date/from/to, statut, client et véhicule |
| POST | /appointments | Création, HTTP 201 |
| GET | /appointments/{id} | Consultation |
| PUT, PATCH | /appointments/{id} | Remplacement du contrat métier complet, version obligatoire |
| POST | /appointments/{id}/cancel | Annulation avec version obligatoire |
| DELETE | /appointments/{id} | Archivage avec version obligatoire |
| POST | /appointments/import | Import transactionnel et idempotent, quota propre de 10/min |
| GET, PUT | /appointment-schedule | Lecture/enregistrement des paramètres du compte |

Les réponses emploient les Resources et enveloppes existantes. Un invité reçoit 401 ; un compte étranger 403 ; un identifiant absent/archivé 404 ; les erreurs métier/validation 422 ; une écriture périmée 409. PUT/PATCH demandent les champs métier complets : le frontend envoie toujours le formulaire complet.

Les cinq statuts sont conservés : scheduled, confirmed, inProgress, completed, cancelled. L’action dédiée d’annulation refuse un rendez-vous terminé. L’édition générale conserve le choix de statut existant.

## Dates, planification et concurrence

La date et les heures sont des valeurs civiles de Québec, `America/Toronto`, et ne sont pas transformées en dates UTC dans le contrat. Les horodatages createdAt/updatedAt restent des instants ISO UTC. Le frontend résout explicitement le décalage de Toronto pour le délai minimal de réservation ; les heures inexistantes au passage à l’heure d’été sont refusées. L’heure répétée d’automne constitue un seul créneau civil, sans choix d’offset supplémentaire.

La prévention des chevauchements existait déjà. Elle est conservée par compte, avec l’intervalle configuré. Les rendez-vous annulés ou archivés libèrent le créneau. Les paramètres enregistrés gèrent jours ouvrables, ouverture/fermeture, pauses et délai minimal. Une modification des notes sans changement d’horaire ne réapplique pas les nouvelles heures d’ouverture à un ancien créneau.

Sans paramètres serveur enregistrés : chevauchements refusés, intervalle nul, pas de nouvelle contrainte d’ouverture/fermeture. Les paramètres navigateur ne sont pas importés silencieusement. Leur enregistrement explicite depuis Paramètres les persiste côté Laravel ; les autres paramètres du garage restent locaux.

Chaque écriture de rendez-vous, import et modification de paramètres verrouille le propriétaire dans une transaction. Les contrôles de relation verrouillent aussi le client. Deux réservations concurrentes identiques ont été réellement envoyées : une seule est créée, l’autre reçoit APPOINTMENT_CONFLICT. `version` protège les remplacements de documents et les actions annuler/archiver ; un conflit invite à actualiser au lieu d’écraser une autre écriture.

Les sections facultatives omises lors d’une écriture API sont conservées ; une section explicitement nulle est retirée. L’adresse structurée fournie remplace sa valeur précédente. Le JSON historique d’import ne peut pas être injecté par une écriture ordinaire.

## Intégration React et import

Les composants AppointmentsPage, AppointmentCalendar, OwnerFields, ServiceAutocomplete et AddressFields sont réutilisés. Calendrier, formulaires, filtres, statuts, liens commerciaux, durée suggérée, traductions FR/EN et disposition responsive sont conservés. Le repository asynchrone remplace uniquement les écritures de rendez-vous en mode API.

Le chargement authentifié récupère les rendez-vous paginés et les paramètres avant de rendre les modules dépendants. Une erreur ou une collection incomplète n’écrase pas le dernier snapshot valide. Déconnexion et expiration effacent aussi le cache mémoire des rendez-vous ; le navigateur n’est jamais vidé. Les états occupé, erreur, succès et collection vide sont présents.

Activation explicite : `VITE_CLIENT_DATA_SOURCE=api` et `VITE_APPOINTMENT_DATA_SOURCE=api`. Sans la seconde option, le comportement local antérieur reste disponible. Sur 5173, les deux options sont maintenant activées dans `.env.local`, après déploiement du schéma et de la Gateway.

Procédure d’import :

1. Se connecter au compte choisi et importer/vérifier les clients et véhicules correspondants.
2. Sur l’origine du navigateur qui possède les rendez-vous, exporter la sauvegarde JSON locale.
3. Choisir « Importer les rendez-vous de ce navigateur » et lire la confirmation du compte connecté.
4. Le repository valide les types, UUID, dates, heures et relations. Il crée une sauvegarde locale supplémentaire et télécharge le JSON avant tout POST.
5. Le serveur valide et importe sous transaction. UUID, dates, objets facultatifs et propriétés historiques inconnues sont conservés ; ces dernières sont archivées, limitées à 64 KiB par rendez-vous.
6. Le rapport indique créations, éléments déjà présents et fichier de sauvegarde. Une répétition ne crée aucun doublon et ne met pas à jour les fiches déjà présentes. Un conflit d’identité, de relation ou d’archive refuse toute la transaction.

Les rendez-vous historiques ne sont pas soumis à l’horaire d’ouverture actuel ou à la prévention de chevauchements pendant leur import : une migration doit préserver l’historique. Ces règles s’appliquent aux écritures ordinaires. Une version de document inconnue ou une structure invalide reste refusée. La limite est de 1000 rendez-vous par import ; les collections plus grandes demandent une procédure par lots préparée séparément.

Aucun import personnel réel n’a été exécuté. Les clés localStorage d’origine restent inchangées. Les liens vers interventions et documents locaux sont conservés par UUID et vérifiés avant archivage depuis React ; leurs futures FK serveur seront traitées lors de leurs propres migrations.

## Infrastructure de validation

Fichiers : `docker/phase6/compose.yaml`, `gateway.conf`, `Dockerfile.candidate`.

- `vicartech-phase6-test-database-1` : MariaDB 10.6.28, volume `vicartech-phase6-test_phase6_test_data`.
- `vicartech-phase6-test-clients-service-1` : PHP/Laravel, schéma `vicartech_test_phase6` pour HTTP ; `vicartech_test_phase6_suite` pour les tests transactionnels.
- `vicartech-phase6-test-gateway-1` : configuration autorisant les nouvelles routes, `nginx -t` réussi.
- Réseau privé interne `172.29.61.0/24` ; aucun port MariaDB publié.
- Vite localhost:5186 utilise le proxy vers `172.29.61.20:8080` ; le serveur 5173 n’est pas réorienté.

Les secrets des seuls nouveaux comptes de test sont générés aléatoirement hors dépôt, sous un répertoire privé. Aucun mot de passe existant n’est changé. L’image candidate `vicartech-clients-service:phase6-candidate` est préparée sans accès réseau à partir de l’image validée, sans ajout de dépendances ; elle ne remplace pas le tag actif. Son autoload et ses routes sont vérifiés sans montage de code.

Avant redémarrage : volume persistant vérifié, export SQL privé conservé. Après redémarrage de ces seuls trois conteneurs : export complet identique avant/après, puis nouvelle connexion et vérification SQL du rendez-vous, de ses versions et des deux véhicules réussies. Aucune relation invalide détectée. Un premier contrôle HTTP immédiat a rencontré un 502 transitoire avant disponibilité de la Gateway ; le scénario attend désormais explicitement son état prêt.

Sauvegardes privées : `/tmp/vicartech-phase6-validation/before-restart.sql` pour la base synthétique et `source-before-deployment.sql` pour une sauvegarde en lecture seule de la copie existante. Les dumps contiennent des informations sensibles et ne sont pas inclus dans Git. Ils sont temporaires : conserver une nouvelle sauvegarde durable avant le déploiement effectif.

## Validation finale

- Laravel : **48 tests, 355 assertions**, réussis sur SQLite en mémoire sans réseau et sur MariaDB Docker isolée.
- React : **279 tests, 30 fichiers**, réussis ; régressions locales/API, pagination, sauvegarde, import, confirmation, services personnalisés, erreurs et fuseau horaire.
- Compilation TypeScript, builds Vite en mode local et API, et ESLint ciblé réussis.
- Pint ciblé réussi ; `--dirty` a été tenté mais le dossier backend ne possède pas de métadonnées Git utilisables. Le formatage est donc limité aux fichiers concernés.
- Scénario réel : `tests/e2e/appointments-docker.e2e.py`, puis `--resume` après redémarrage ; tests directs SQL et requêtes HTTP réelles via Vite/Gateway/Sanctum.

La validation isolée utilisait Testing Library/jsdom et HTTP réel. Pour l’activation autorisée, Playwright 1.65.0 et Chromium ont été préparés uniquement dans `/tmp` et utilisés contre l’interface réelle sur 5173 ; aucune dépendance du projet ni aucun profil Firefox personnel n’a été modifié. Une session Firefox automatisée n’est pas revendiquée. Le build conserve l’avertissement préexistant de taille de chunk supérieure à 500 kB.

## Activation sur la copie existante — exécutée après autorisation

L’utilisateur a autorisé explicitement l’activation, les droits SQL limités, les mises à jour de service et les tests UI. Les opérations suivantes ont été exécutées uniquement dans Docker :

1. Sauvegarde complète privée avant modification : `/home/vitalie/.local/share/vicartech-copy/validation/phase6-activation/before-activation-20261113T151133Z.sql`, 22 783 octets, droits 0600. Le contenu relu et son SHA-256 sont vérifiés. Le dump a été restauré dans une base isolée du conteneur de test, sans droits applicatifs sur cette base ; toutes les lignes restaurées sont identiques à la source.
2. Application du SQL additif `docker/phase6/activate-existing-copy.sql` par le socket administratif de MariaDB Docker. Création des deux tables et enregistrement de la migration, batch 4. Le compte runtime reçoit seulement **INSERT et UPDATE** sur ces deux tables ; SELECT existait déjà sur la base. Aucun DELETE physique, CREATE, ALTER, DROP ou GRANT OPTION n’est ajouté au runtime. Aucun mot de passe n’est changé. Les permissions préparées ont été resserrées avant exécution parce que l’archivage logique ne nécessite pas DELETE.
3. Déploiement de `vicartech-clients-service:phase6`, alias de l’image candidate validée. Configuration canonique mise à jour dans `vicartech-infrastructure/compose.clients-validation.yaml`, sans copie du code dans l’infrastructure. La liste des routes de `database-copy/gateway.clients.conf` inclut appointments et appointment-schedule. Les configurations antérieures sont sauvegardées dans le répertoire privé de validation. `nginx -t`, rechargement Gateway et validation Compose réussis.
4. Activation de `VITE_APPOINTMENT_DATA_SOURCE=api` dans `.env.local`. Le serveur Vite sur 5173 sert bien les deux modules en mode API. Aucun autre paramètre ou secret frontend n’a été changé.
5. Contrôle des empreintes des lignes **users, clients et vehicles** avant/après activation, après les tests navigateur, puis après redémarrage : elles restent identiques à la sauvegarde initiale.

Le fichier `existing-copy.override.yaml` conserve le plan préparé avant autorisation, mais l’activation utilise désormais les configurations canoniques de l’infrastructure. Il n’est pas nécessaire de l’ajouter au démarrage normal de la pile validée. Ne pas réexécuter manuellement le SQL d’activation : la migration est déjà enregistrée et les tables existent.

### Tests réels de l’interface sur 5173

Scénario reproductible : `tests/e2e/appointments-activation.e2e.mjs`, puis `--resume` après redémarrage. Il demande un module Playwright temporaire, le fichier privé de phase 5 et un répertoire d’artefacts externe. Toute création demande `VICARTECH_PHASE6_ACTIVATION_APPROVED=yes` ; le mode resume relit seulement le rendez-vous existant.

- Connexion par le formulaire React avec les identifiants existants ; `/login` 204 et session HttpOnly/SameSite=Lax.
- Vérification des deux véhicules de Jean via l’API : Mazda 3 (2025), Honda Civic (2026).
- Création depuis le formulaire existant : client Jean, Mazda, service du catalogue, date/description ; POST 201.
- Consultation via le bouton Détails, modification de la description et des notes via le formulaire ; PUT 200.
- Actualisation de la page et consultation des modifications persistées.
- Annulation via le bouton de l’interface ; POST 200, statut cancelled, version 3.
- Nouvelle actualisation : rendez-vous encore présent, modification et annulation conservées.
- Déconnexion sans erreur, puis connexion à l’autre compte : consultation refusée en 403 et rendez-vous absent de sa liste.
- Aucun import localStorage : zéro requête d’import et sentinelle synthétique de stockage local inchangée. Le test utilise un contexte navigateur neuf ; le stockage personnel Firefox de l’utilisateur n’est pas ouvert ou modifié.
- Aucune erreur JavaScript et aucune réponse API 5xx pendant les parcours navigateur réussis.

Un seul rendez-vous de validation a été créé, sans modification des fiches existantes : `01a1d57d-801b-7033-9180-94725bd54193`, date civile **2030-01-15**, 09:00–10:00, nommé `TEST PHASE6 ACTIVATION …`. Il est conservé **annulé**, version 3, afin de ne supprimer aucune donnée et de libérer le créneau. Il reste lié au client et à sa Mazda existants.

### Persistance sur la pile existante

Le volume `vicartech_copy_mariadb_data` a été revérifié avant redémarrage. Une nouvelle sauvegarde privée de l’état après les tests est conservée dans le même répertoire. MariaDB, ClientsService et Gateway ont été redémarrés sans suppression/recréation de volume. Après disponibilité des services :

- les lignes users/clients/vehicles/appointments/appointment_schedules sont identiques avant/après redémarrage ;
- les lignes users/clients/vehicles correspondent encore à la sauvegarde pré-activation ;
- une nouvelle connexion Chromium sur 5173 retrouve le rendez-vous, sa description, ses notes, son statut annulé et sa version ;
- la vérification SQL directe confirme les deux véhicules de Jean, zéro rendez-vous orphelin et zéro JSON invalide ;
- les trois conteneurs sont sains et aucun port MariaDB n’est publié sur l’hôte ;
- `artisan migrate:status` confirme les huit migrations appliquées, dont la migration Rendez-vous au batch 4.

### Observations et limites

Le premier test UI a reçu 403 avec le compte étiqueté `owner` dans les identifiants de phase 5. Le SELECT de la relation existante a montré que Jean appartient à l’utilisateur 2, étiqueté **other** dans ce fichier privé. Le test utilise donc `VICARTECH_PHASE6_CLIENT_ACCOUNT_ROLE=other`. La relation n’a pas été modifiée et le refus de l’autre compte reste conforme aux Policies ; ce n’est pas une panne d’authentification.

Les artefacts privés se trouvent dans `/home/vitalie/.local/share/vicartech-copy/validation/phase6-activation/` : manifeste de sauvegarde/persistance, configurations antérieures, état du rendez-vous, rapports JSON Chromium et capture après annulation. Aucun cookie, mot de passe ou hash n’est publié dans les rapports du dépôt. Le seul avertissement de build restant est la taille préexistante de certains chunks.

## Phase 7 recommandée

Migrer les interventions avec FK réelles vers clients, véhicules et rendez-vous, en préservant les UUID et liens commerciaux/inventaire existants. Préparer également la migration du catalogue personnalisé et de ses identités avant d’introduire une FK serveur pour le service. Les documents commerciaux, l’inventaire, les tarifs et les paramètres de garage restants doivent garder leur stratégie propre de sauvegarde/import/versionnement.

Aucun commit ou push n’est effectué. Aucun volume, compte ou donnée réelle n’est supprimé ; MariaDB Ubuntu reste hors périmètre.
