# Catalogue de services automobiles

Dans Ajouter/Modifier un rendez-vous, le champ **Type de service** est un
Autocomplete MUI. Il propose 143 services uniques dans 14 catégories, recherche
les noms FR/EN, les mots-clés et les catégories sans tenir compte de la casse
ou des accents. Un filtre permet de restreindre la catégorie. La sélection
fonctionne à la souris et au clavier et peut être effacée.

Pour un nom inexistant, sélectionner **Ajouter un nouveau service : …** ouvre
un dialogue avec les noms français/anglais et la catégorie. Au moins un nom
est obligatoire ; l'autre langue utilise ce nom en repli. L'enregistrement
sélectionne le service et le conserve pour les prochains rendez-vous. Les
noms sont comparés entre les deux langues et avec les services inactifs pour
empêcher les doublons, avec normalisation des accents, espaces, casse et
apostrophes typographiques.

## Architecture

- `catalog.types.ts` : GarageService, ServiceCategory et CustomServiceInput.
- `catalog.seed.json` : catalogue initial bilingue avec codes/identifiants
  permanents. Un service n'existe qu'une fois ; `categoryIds` représente ses
  catégories et `categoryId` sa catégorie principale pour le regroupement.
  Sous un filtre, le regroupement utilise la catégorie recherchée.
- `catalog.storage.ts` : getAllServices, getActiveServices, getServiceById,
  searchServices, addCustomService, updateCustomService, deactivateService et
  setServiceActive. Les données persistées sont validées avec Zod déjà installé.
- `ServiceAutocomplete.tsx` : recherche et dialogue réutilisables, textes
  i18next, messages d'erreur, validation obligatoire et libellés dynamiques.
- `appointmentService.ts` : résolution d'un nom localisé depuis serviceId,
  avec repli sur le libellé historique.

Le stockage existant reste inchangé. Le catalogue ajoute uniquement la clé
`garagetech.serviceCatalog.v1` : services personnalisés et indicateurs d'activité
des services prédéfinis. Le catalogue initial n'est pas recopié intégralement
en localStorage. Un stockage illisible ou saturé produit une erreur ; il n'est
pas remplacé silencieusement par un catalogue vide.

Le service est indépendant de React : ses fonctions peuvent être remplacées
par des appels à une API Laravel. La relation `categoryIds` pourra correspondre
à une table d'association MariaDB. Le modèle sépare les identifiants techniques,
les codes métier et les noms traduits ; aucun prix ni durée n'est ajouté.

## Compatibilité

Les nouveaux rendez-vous enregistrent `serviceId` et un `serviceType` de repli.
Les anciens rendez-vous sans serviceId sont lus sans aucune écriture ni
association devinée. Leur ancien libellé reste sélectionné et peut être conservé
lors d'une modification, ou remplacé explicitement par un service du catalogue.
Leurs autres champs et leur date de création sont conservés.

Le nom localisé est utilisé dans les listes, détails, calendrier, historique
véhicule et choix du rendez-vous associé à une intervention. Changer de langue
ne change jamais l'identifiant. Désactiver un service le retire des nouvelles
sélections tout en conservant l'affichage et la modification des rendez-vous
qui l'utilisent déjà.

## Limites

Le catalogue reste propre au navigateur, comme les autres données de
l'application. La page Paramètres → Catalogue, la synchronisation entre
appareils, les prix et les durées estimées restent à développer. Les fonctions
de modification et d'activation sont prêtes pour cette future page. Les
services personnalisés ne sont pas traduits automatiquement.

## Fichiers créés pour cette tâche

- `src/features/catalog/catalog.types.ts`
- `src/features/catalog/catalog.seed.json`
- `src/features/catalog/catalog.storage.ts`
- `src/features/catalog/appointmentService.ts`
- `src/features/catalog/ServiceAutocomplete.tsx`
- `src/features/catalog/catalog.test.ts`
- `src/features/catalog/ServiceAutocomplete.test.tsx`
- `src/app/i18n/locales/fr-CA/catalog.json`
- `src/app/i18n/locales/en-CA/catalog.json`
- `docs/service-catalog.md`

## Fichiers modifiés pour cette tâche

- `src/features/appointments/AppointmentsPage.tsx`
- `src/features/appointments/AppointmentCalendar.tsx`
- `src/features/service/service.types.ts`
- `src/features/service/service.storage.ts`
- `src/features/service/service.test.ts`
- `src/features/service/service-ui.test.tsx`
- `src/features/vehicles/VehicleHistory.tsx`
- `src/features/interventions/InterventionsPage.tsx`
- `src/app/i18n/locales/fr-CA/service.json`
- `src/app/i18n/locales/en-CA/service.json`

## Vérification

`npm run build`, `npm run lint`, `npm test -- --run`.
Les tests couvrent le catalogue bilingue, les recherches et filtres, la
sélection au clavier et à la souris, l'effacement et la validation, le dialogue
personnalisé, les doublons, les changements de langue, la persistance et les
rendez-vous historiques. Les tests existants des autres modules sont conservés.
