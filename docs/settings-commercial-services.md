# Paramètres et gestion commerciale des services

La route `/settings` et l'entrée Paramètres / Settings proposent six onglets :
informations du garage, catalogue, tarification, rendez-vous, taxes et
préférences générales. Les formulaires utilisent MUI, les onglets défilent sur
mobile et tous les textes sont disponibles en fr-CA/en-CA.

## Données et enregistrement

Le nom commercial par défaut est ViCarTech, la devise est CAD et les autres
informations du garage sont vides. Le logo est conservé comme image locale
PNG/JPEG/WebP, limitée à 500 Ko avant encodage. Les champs incluent nom légal,
adresse, coordonnées, site, NEQ et numéros TPS/TVQ.

Les nouvelles clés versionnées sont :

- `garagetech.settings.v1` : garage, tarif horaire général, horaires,
  inscriptions et taux de taxes, préférences.
- `garagetech.servicePricing.v1` : méthode, prix fixe en cents, tarif horaire
  spécifique facultatif, durée estimée en minutes et devise pour chaque service.

Les paramètres généraux se sauvegardent avec Enregistrer les paramètres.
Les tarifs ont un bouton distinct dans l'onglet Tarification ou dans le
dialogue Prix et durée du catalogue. Les brouillons ne sont pas enregistrés
automatiquement ; un changement de route les abandonne.

Le catalogue initial et ses identifiants sont conservés. L'API de stockage
existante reçoit une fonction `updateService` pour modifier également les
services prédéfinis par surcharge locale. `updateCustomService` conserve son
contrat existant. Les codes restent permanents, les doublons restent interdits,
et désactiver ne supprime jamais un service ni ses références historiques.
Les catégories secondaires existantes sont préservées lors de l'édition.

## Prix et historique

Trois méthodes sont configurables :

- Prix fixe : montant appliqué indépendant de la durée réelle.
- Tarif horaire : tarif spécifique, ou général si le champ spécifique est vide.
- Sur estimation : montant convenu saisi dans l'intervention. Une estimation
  vide reste provisoire et empêche de marquer l'intervention terminée.

Les prix configurés sont des cents entiers. Les calculs monétaires utilisent
BigInt pour les rapports décimaux et un arrondi au cent, à la moitié supérieure,
par ligne. Les tarifs CAD configurés acceptent deux décimales au maximum ; les anciennes
lignes en dollars gardent leur précision décimale avant arrondi du total. Les
lignes de pièces sont arrondies individuellement avant addition. Les nombres
non finis, négatifs et les dépassements de la plage entière sûre sont refusés.

Sélectionner un service dans une intervention copie ses paramètres de prix,
son nom et sa durée estimée. L'utilisateur peut modifier le montant appliqué
et la durée réelle en minutes. L'estimation de main-d'œuvre et le total réel
sont affichés séparément. Sélectionner un rendez-vous préremplit ce service si
l'intervention n'a pas encore de tarification appliquée.

La copie `AppliedPricing` est enregistrée dans l'intervention ; le calcul ne
relit jamais le catalogue ou le tarif général pour un montant historique.
Réouvrir ou sélectionner de nouveau le même service ne recharge pas ses prix.
Choisir un autre service constitue une nouvelle sélection explicite.
Les anciennes interventions sans copie conservent leurs champs de main-d'œuvre
et restent modifiables. La lecture seule n'effectue aucune migration.

## Horaires et durées

La durée du service sélectionné propose une heure de fin. Sans tarif configuré,
la durée par défaut du garage sert de repli. Changer l'heure de début recalcule
la proposition. Après une modification manuelle de l'heure de fin, ou lors de
l'édition d'un rendez-vous existant, son remplacement demande confirmation.
Une proposition qui traverse minuit est refusée ; l'heure peut être ajustée
manuellement dans la même journée.

Les paramètres incluent jours de travail, ouverture/fermeture communes aux
jours choisis, pause facultative et intervalle minimal entre les rendez-vous.
Le contrôle des chevauchements peut être désactivé. Lorsqu'il est actif,
l'intervalle s'ajoute à la détection des conflits pour l'ensemble du garage.

Les heures/jours/pauses sont imposés après l'enregistrement explicite des
paramètres. Les anciens rendez-vous peuvent garder leur créneau lors d'une
modification de notes ou de service ; changer leur date ou leurs horaires
applique les nouvelles règles. Aucune donnée historique n'est déplacée.

## Taxes et préférences

TPS et TVQ ont des inscriptions indépendantes, désactivées par défaut. Les
taux initiaux fournis pour cette phase sont 5 % et 9,975 %, modifiables entre
0 et 100 %. Ces réglages ne calculent ni taxes ni factures et ne valident pas
l'inscription de l'entreprise auprès des autorités.

La langue réutilise la préférence existante i18next et s'applique immédiatement.
Le format court/long est utilisé par le formateur de dates de l'application ;
les sélecteurs natifs gardent la présentation du navigateur.

## Validation et limites

Zod valide les paramètres et prix persistés. Un stockage illisible déclenche
un message d'erreur et n'est pas effacé. Les écritures échouées ne donnent pas
lieu à une notification de réussite. Les tests couvrent les montants, tarifs,
durées, confirmations, horaires, taxes, traductions, persistance, édition du
catalogue et compatibilité historique.

Le stockage reste local au navigateur, sans synchronisation multi-appareils
ni gestion de concurrence entre onglets. La grille horaire est commune aux
jours de travail, avec une pause quotidienne ; pas de calendrier d'exceptions
ou de jours fériés. Les changements de tarifs ne disposent pas encore d'un
journal d'audit. Les devis, factures, paiements, calculs fiscaux et backend ne
font pas partie de cette phase.

Les modèles et services sont séparés des composants React pour permettre une
future API Laravel/MariaDB. Les relations restent des identifiants stables ;
les futurs documents commerciaux pourront posséder leurs propres copies de
prix et de configuration fiscale.

## Fichiers créés

- `src/features/settings/SettingsPage.tsx`
- `src/features/settings/CatalogSettings.tsx`
- `src/features/settings/PricingEditor.tsx`
- `src/features/settings/MoneyField.tsx`
- `src/features/settings/InterventionPricingFields.tsx`
- `src/features/settings/interventionPricing.ts`
- `src/features/settings/money.ts`
- `src/features/settings/settings.types.ts`
- `src/features/settings/settings.storage.ts`
- `src/features/settings/settings.test.ts`
- `src/features/settings/settings-ui.test.tsx`
- `src/app/i18n/locales/fr-CA/settings.json`
- `src/app/i18n/locales/en-CA/settings.json`
- `docs/settings-commercial-services.md`

## Fichiers modifiés

- `src/app/router.tsx`
- `src/components/layout/AppLayout.tsx`
- `src/app/i18n/formatters.ts`
- `src/app/i18n/locales/fr-CA/navigation.json`
- `src/app/i18n/locales/en-CA/navigation.json`
- `src/app/i18n/locales/fr-CA/service.json`
- `src/app/i18n/locales/en-CA/service.json`
- `src/features/catalog/catalog.storage.ts`
- `src/features/catalog/ServiceAutocomplete.tsx`
- `src/features/appointments/AppointmentsPage.tsx`
- `src/features/interventions/InterventionsPage.tsx`
- `src/features/vehicles/VehicleHistory.tsx`
- `src/features/service/service.types.ts`
- `src/features/service/service.storage.ts`

## Commandes de validation

- `npm run build`
- `npm run lint`
- `npm test -- --run`
