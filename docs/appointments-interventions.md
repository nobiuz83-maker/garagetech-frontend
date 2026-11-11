# Rendez-vous et interventions

Le menu **Rendez-vous** ouvre `/appointments` : liste filtrable, création,
modification, annulation, suppression confirmée et calendrier mensuel,
hebdomadaire ou journalier. Un clic sur un événement ouvre ses détails.
Le bouton d'une date ouvre un nouveau rendez-vous à cette date.

Le menu **Interventions** ouvre `/interventions` : création, modification,
consultation, pièces et main-d’œuvre. Le bouton **Historique** de chaque
véhicule ouvre sa fiche avec les onglets Détails et Historique.

## Architecture et persistance

- `features/service/service.types.ts` : Appointment, Intervention,
  InterventionPart et types d'entrée distincts des enregistrements persistés.
- `features/service/service.storage.ts` : accès localStorage, validations,
  relations, détection des conflits et calculs purs. Cette interface peut être
  remplacée par un service REST ultérieurement.
- `features/service/OwnerFields.tsx` : sélection commune client/véhicule,
  réutilisation du ClientForm existant pour créer un client et ses véhicules.
- `features/appointments` : interface de rendez-vous, calendrier MUI et dates
  locales sans conversion UTC pour les journées du calendrier.
- `features/vehicles/VehicleHistory.tsx` : historique dérivé par vehicleId.
- `locales/{fr-CA,en-CA}/service.json` : traduction dynamique via i18next.

Les clés existantes des clients et véhicules sont conservées. Les nouvelles
clés sont `garagetech.appointments` et `garagetech.interventions`. Les montants
ne sont pas dupliqués en stockage : ils sont recalculés depuis les lignes,
les heures et le taux horaire, avec arrondi au cent. Aucune taxe n'est appliquée.
Une intervention ne peut référencer qu'un rendez-vous du même client/véhicule.
La suppression d'un rendez-vous associé à une intervention est bloquée.

Par défaut, tout chevauchement non annulé est bloqué pour le garage entier.
Les créneaux adjacents sont permis. `schedulingPolicy.preventOverlaps` prépare
une configuration future pour plusieurs techniciens ou postes de travail.
Les rendez-vous sont limités à une même journée.

## Limites et suite

- Stockage local au navigateur, sans synchronisation entre appareils ni gestion
  concurrente entre onglets, comme les modules existants.
- Calendrier MUI gratuit, avec événements par journée (pas de grille horaire
  ni glisser-déposer). Les sélecteurs date/heure utilisent les contrôles natifs
  du navigateur dans des TextField MUI ; leur présentation suit le navigateur.
- L'historique regroupe les rendez-vous jusqu'à aujourd'hui et les interventions
  du véhicule ; il ne constitue pas un journal des versions de chaque édition.
- La suppression existante d'un client ou véhicule n'efface pas les travaux
  enregistrés. Les relations manquantes s'affichent comme introuvables dans les
  nouveaux modules ; prévoir l'archivage des clients/véhicules dans une suite.
- Prochaines étapes : API REST, sauvegardes, archivage des propriétaires,
  attribution des techniciens, facturation et règles TPS/TVQ validées.

## Fichiers créés

- `src/features/appointments/AppointmentsPage.tsx`
- `src/features/appointments/AppointmentCalendar.tsx`
- `src/features/appointments/calendar.utils.ts`
- `src/features/service/service.types.ts`
- `src/features/service/service.storage.ts`
- `src/features/service/OwnerFields.tsx`
- `src/features/service/service.test.ts`
- `src/features/service/service-ui.test.tsx`
- `src/features/vehicles/VehicleHistory.tsx`
- `src/app/i18n/locales/fr-CA/service.json`
- `src/app/i18n/locales/en-CA/service.json`
- `docs/appointments-interventions.md`

## Fichiers modifiés

- `src/app/router.tsx`
- `src/components/layout/AppLayout.tsx`
- `src/features/interventions/InterventionsPage.tsx`
- `src/features/vehicles/VehicleList.tsx`
- `src/app/i18n/locales/fr-CA/navigation.json`
- `src/app/i18n/locales/en-CA/navigation.json`

## Vérification

`npm run build`, `npm run lint`, `npm test -- --run`.
Les tests de service couvrent CRUD, relations, dates, conflits, calculs,
historique, restauration des données et échecs de stockage. Les tests
React couvrent CRUD des rendez-vous, création d'intervention, historique,
calendrier et traduction dynamique. Les tests clients/véhicules et i18n
existants restent exécutés.
