# Validations du module Paramètres

## Interface et règles partagées

Le formulaire global utilise `validateSettings`, une fonction pure retournant
pour chaque erreur le chemin du champ, une clé i18next et ses paramètres.
La même fonction est appelée par `saveSettings` : les règles ne dépendent pas
uniquement de l'interface. `validateServicePrice` dessert également le stockage
et les éditeurs de tarifs du catalogue et de l'onglet Tarification.

Les champs restent sans erreur au chargement. Ils sont validés à leur première
sortie puis à chaque modification. L'enregistrement global valide tous les
paramètres, même dans les onglets masqués. Si une erreur subsiste, aucune
écriture globale n'a lieu. Un résumé identifie l'onglet et le champ ; ses
boutons ouvrent l'onglet concerné et donnent le focus au champ. Le premier
champ invalide reçoit automatiquement le focus après une tentative de sauvegarde.
Les TextField MUI disposent de `error`, `helperText`, `aria-invalid` et d'un
lien `aria-describedby`. Le groupe de jours travaillés dispose également
d'un message accessible.

Les tarifs par service et l'administration du catalogue gardent leurs propres
boutons et transactions, distincts du formulaire global. Les noms et catégories de services réutilisent également la validation métier
existante, avec erreurs sous les champs et focus sur le premier champ invalide.
Les tarifs invalides ont leurs messages par champ, leur résumé et leur mise au point du focus.
Les messages déjà visibles changent immédiatement avec la langue FR/EN.

## Identité et coordonnées

Nom commercial et nom légal sont obligatoires et normalisés par suppression
des espaces de début/fin lors d'une sauvegarde réussie. Les limites sont
configurables dans `settingsValidationLimits`, initialement 150 caractères.
Aucune forme juridique ou mention « Inc. » n'est imposée. Les caractères
français, anglais, chiffres et ponctuation commerciale sont conservés.

Le courriel et le site sont facultatifs. Le courriel utilise la validation
syntaxique de Zod ; l'URL doit être complète et utiliser HTTP ou HTTPS. HTTPS
est recommandé, sans test de disponibilité du site. Aucun contrôle ne prétend
vérifier une boîte courriel ou l'existence d'une entreprise.

Le téléphone accepte la syntaxe du plan nord-américain avec dix chiffres, un
préfixe 1/+1 facultatif, espaces, tirets et parenthèses, puis un poste facultatif
(`poste`, `ext`, `extension`, `x` ou `#`). Le poste est conservé. Ce contrôle
ne confirme pas l'attribution d'un numéro ni son emplacement réel au Canada.
Aucune dépendance téléphonique supplémentaire n'a été nécessaire.

## Formats fiscaux vérifiés

Les sources officielles suivantes ont été consultées le 11 novembre 2026 :

- [Gouvernement du Québec — Numéro d'entreprise du Québec](https://www.quebec.ca/entreprises-et-travailleurs-autonomes/demarrer-entreprise/immatriculer-constituer-entreprise/immatriculation-entreprise/numero-entreprise-quebec)
  : le NEQ comporte dix chiffres. Aucun checksum ni consultation automatique
  du registre n'est ajouté.
- [ARC — Comptes de programme](https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/business-registration/business-number-program-account/need-program-accounts.html)
  : compte TPS/TVH standard, neuf chiffres de NE fédéral, RT, quatre chiffres
  de référence. Exemple de forme uniquement : `123456789RT0001`.
- [Revenu Québec — Vérification de la TVQ](https://www.revenuquebec.ca/fr/services-en-ligne/outils/interface-de-programmation-dapplications-api-servant-a-verifier-la-validite-dun-numero-dinscription-au-fichier-de-la-tvq/)
  : compte TVQ standard, dix chiffres, TQ, quatre chiffres. Exemple de forme
  uniquement : `1234567890TQ0001`.
- [Revenu Québec — Fournitures taxables](https://www.revenuquebec.ca/fr/entreprises/taxes/tpstvh-et-tvq/regles-de-base-relatives-a-lapplication-de-la-tpstvh-et-de-la-tvq/types-de-fournitures/fournitures-taxables/)
  : références de taux TPS 5 % et TVQ 9,975 %. Les exemptions, fournitures
  détaxées et règles transactionnelles restent du ressort du futur module de facturation.

Les espaces de présentation sont retirés des identifiants et les lettres RT/TQ
mises en majuscules seulement à l'enregistrement explicite réussi. Le NE
fédéral de neuf chiffres seul produit un message distinct. Aucun suffixe
RT0001 ou TQ0001 n'est fabriqué. Ces exemples ne désignent pas des inscriptions
vérifiées, attribuées ou actives.

Les numéros sont facultatifs pour une entreprise non inscrite ; s'ils sont
renseignés, leur format reste contrôlé. Une inscription activée exige le
numéro complet correspondant. Les programmes restent indépendants et leurs
taux sont conservés lorsque désactivés. Les dates d'entrée en vigueur de
l'inscription et du taux sont facultatives, afin de ne pas inventer de date
historique inconnue ; une date renseignée doit être réelle.

Le format TVQ ordinaire correspond au contexte automobile de l'application.
Revenu Québec décrit aussi le cas particulier de certaines institutions
financières avec un identifiant administré par l'ARC : ce cas n'est pas assimilé
automatiquement à un compte TVQ standard. Une vérification officielle future
devra traiter séparément ces situations, à la demande de l'utilisateur.

Aucun enregistrement ne déclenche une inscription fiscale ni un appel à un
registre. Aucun statut n'est déduit du chiffre d'affaires.

## Adresses

Geoapify, les adresses manuelles, les codes et les coordonnées facultatives
sont conservés. Une nouvelle suggestion remplaçant une adresse approuvée dans
Paramètres demande confirmation ; annuler restaure l'adresse précédente.
Les modifications manuelles invalident toujours les anciennes coordonnées.

Les codes pays sont comparés à la liste ISO locale, les codes de province
CA/US sont contrôlés lorsqu'ils sont renseignés. Les identifiants sont
normalisés en majuscules à la sauvegarde. Le code postal canadien est contrôlé
et normalisé en A1A 1A1 ; le ZIP américain accepte cinq chiffres ou ZIP+4.
Pour les autres pays, la saisie postale reste libre : aucune règle universelle
fictive n'est appliquée. Un format postal correct ne prouve pas l'existence
de l'adresse. Les adresses incomplètes ou absentes du fournisseur restent
sauvegardables après confirmation manuelle.

## Tarification, horaires et dates

Les montants configurés restent des cents CAD entiers sûrs, non négatifs ;
les saisies françaises et anglaises acceptent virgule ou point. Les anciennes
valeurs décimales invalides restent affichables sans arrondi automatique pour
correction. Les tarifs généraux, frais de déplacement, frais minimums, remises
et suppléments sont validés. Ces frais supplémentaires sont une configuration
préparatoire ; ils ne sont pas appliqués rétroactivement aux interventions.

Les durées doivent être entières et positives, et la durée par défaut doit
tenir dans la plage d'ouverture. Fermeture, pause, intervalle, jours travaillés
et délai de réservation ont des erreurs distinctes. Le délai facultatif est
en minutes, de zéro à un an ; sa valeur absente correspond à zéro. Il est
appliqué aux nouveaux créneaux ou aux horaires modifiés. Les rendez-vous
historiques ne sont pas supprimés lors d'un changement d'horaire.

Les taux acceptent des décimales françaises et des valeurs de 0 à 100 %.
`taxAmountCents` est un calcul arithmétique pur, testé avec arrondi au cent à
la moitié supérieure via BigInt, et renvoie zéro pour un programme non inscrit.
Ce helper ne génère pas de facture et n'est pas branché sur les anciennes
transactions. Une future facture devra choisir les règles applicables à sa
date et en figer un instantané, plutôt que relire les paramètres courants.

## Compatibilité et limites

La clé localStorage existante est conservée. Les nouveaux frais, délais et
dates sont facultatifs et ne nécessitent pas de réécriture automatique des
anciens enregistrements. Le lecteur valide la structure mais laisse les
anciennes valeurs métier invalides visibles pour correction. La sauvegarde
applique les règles strictes ; elle n'efface pas des valeurs invalides en
arrière-plan. Les champs inconnus de l'enveloppe globale et du garage sont
conservés. Un JSON illisible ou une structure incompatible reste signalé
comme erreur de stockage, sans remise à zéro.

Le nom légal existant vide devient une erreur uniquement à la sortie de ce
champ ou lors de la sauvegarde globale. Il n'est jamais complété avec un nom
inventé. Les tests historiques ont été adaptés pour fournir un nom légal et
un compte fiscal synthétique lorsqu'ils testent un enregistrement désormais
soumis à ces obligations. Aucun test d'échec n'est ignoré.

Aucune donnée de production n'est lue ou modifiée par les tests : ils utilisent
un substitut mémoire de Storage. Aucun changement de paramètres ne modifie
les prix d'interventions existantes. Aucun commit, push, service payant ou
nouvelle dépendance n'est nécessaire.

## Fichiers créés

- `src/features/settings/settings.validation.ts`
- `src/features/settings/tax.math.ts`
- `src/features/settings/DecimalField.tsx`
- `src/features/settings/settings.validation.test.ts`
- `src/features/settings/settings-validation-ui.test.tsx`
- `src/app/i18n/locales/fr-CA/settingsValidation.json`
- `src/app/i18n/locales/en-CA/settingsValidation.json`
- `docs/settings-validation.md`

## Fichiers modifiés

- `src/features/settings/SettingsPage.tsx`
- `src/features/settings/settings.storage.ts`
- `src/features/settings/settings.types.ts`
- `src/features/settings/MoneyField.tsx`
- `src/features/settings/PricingEditor.tsx`
- `src/features/settings/CatalogSettings.tsx`
- `src/features/catalog/catalog.storage.ts`
- `src/features/settings/money.ts`
- `src/features/addresses/AddressFields.tsx`
- `src/features/addresses/LocationAutocomplete.tsx`
- `src/features/addresses/CountryAutocomplete.tsx`
- `src/features/addresses/ProvinceAutocomplete.tsx`
- `src/features/appointments/AppointmentsPage.tsx`
- `src/app/i18n/locales/fr-CA/settings.json`
- `src/app/i18n/locales/en-CA/settings.json`
- `src/app/i18n/locales/fr-CA/addresses.json`
- `src/app/i18n/locales/en-CA/addresses.json`
- `src/app/i18n/locales/fr-CA/service.json`
- `src/app/i18n/locales/en-CA/service.json`
- `src/features/settings/settings.test.ts`
- `src/features/settings/settings-ui.test.tsx`
- `src/features/addresses/address.test.ts`

## Validation

Commandes : `npm run build`, `npm run lint`, `npm test`.
Les tests couvrent les identifiants fiscaux, téléphones, coordonnées, tarifs,
horaires, dates, arrondis, inscriptions indépendantes, conservation des données,
messages après blur, correction immédiate, navigation/focus par onglet,
traduction et confirmation du remplacement d'adresse.
