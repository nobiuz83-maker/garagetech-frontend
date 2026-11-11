# Traductions GarageTech Lab

- `index.ts` initialise i18next avant le montage React. Le français canadien est la langue par défaut et de repli.
- La préférence `garagetech.language` accepte `fr-CA` et `en-CA`. Si le stockage est indisponible, le changement de langue fonctionne pour la session courante.
- `locales/{fr-CA,en-CA}/{fonctionnalité}.json` contient les textes. Conserver les mêmes clés dans les deux langues.
- Utiliser `t("clients:add")` dans les composants, et des phrases complètes avec interpolation pour les données variables. Utiliser `count` et les suffixes `_one` / `_other` pour les pluriels.
- Ne pas traduire les données saisies, les identifiants, les clés du stockage métier ni les routes.
- Les erreurs métier exposent des codes stables ; `errors.ts` les associe aux clés traduites dans les composants. Les erreurs techniques inconnues utilisent un message générique traduit.
- `formatters.ts` fournit `formatDate`, `formatNumber` et `formatCurrency` selon la langue active. La devise par défaut est CAD ; les dates utilisent le fuseau du navigateur. Les années des véhicules restent des années sans séparateur de milliers.
- Le thème MUI utilise les libellés français/anglais disponibles dans MUI ; les formats de données restent `fr-CA` / `en-CA`.

Les tests bilingues vérifient les pages, la navigation, les ressources, les pluriels, les formats, la persistance et la conservation d'un formulaire lors du changement de langue.
