# Autocomplétion des adresses

Les paramètres du garage, les formulaires clients, rendez-vous et interventions
utilisent le même groupe `AddressFields`. Les anciennes chaînes d'adresse et
les anciens champs du garage sont conservés. Un objet Address facultatif est
ajouté aux enregistrements seulement lorsqu'une adresse est renseignée ou
modifiée. La lecture seule ne déclenche ni migration ni requête externe.

## Configuration Geoapify

1. Créer une clé publique dans le projet Geoapify.
2. Restreindre cette clé aux origines/domaines utilisés et aux API nécessaires
   pour Address Autocomplete. Prévoir explicitement l'origine de développement.
3. Copier `.env.example` vers `.env.local` et renseigner :

   ```dotenv
   VITE_GEOAPIFY_API_KEY=votre_cle_publique
   ```

4. Redémarrer Vite. Pour une version compilée, définir la variable dans
   l'environnement de build puis reconstruire l'application.

Une variable VITE est incluse dans le frontend et visible par le navigateur :
elle doit contenir une clé publique restreinte, jamais une clé secrète serveur.
Le modèle `.env.example` ne contient aucune valeur. Les fichiers `.env.local`
sont déjà exclus par `.gitignore`. Aucun appel n'est effectué à moins de trois
caractères ni au chargement d'un formulaire contenant une ancienne adresse.

Sans clé, avec une clé refusée, après dépassement de quota ou en cas d'erreur
réseau, un message traduit est affiché et les champs restent modifiables. La
fonctionnalité ne dépend d'aucune bibliothèque commerciale ajoutée. Les quotas
et restrictions du compte fournisseur restent applicables.

Documentation fournisseur utilisée :
https://apidocs.geoapify.com/docs/geocoding/address-autocomplete/
https://apidocs.geoapify.com/docs/geocoding/forward-geocoding/#location-bias

## Architecture

- `address.types.ts` : Address, AddressSuggestion, LocationQuery et interface
  AddressProvider, indépendante de React et de la structure Geoapify.
- `geoapify.service.ts` : adaptateur HTTPS et conversion des résultats. Le
  fournisseur peut être remplacé par un autre adaptateur ; les composants
  acceptent également un fournisseur injecté.
- `LocationAutocomplete.tsx` : recherche asynchrone commune avec debounce
  de 400 ms, AbortController, protection contre les réponses périmées,
  chargement, erreurs et attribution Geoapify/OpenStreetMap.
- `AddressAutocomplete.tsx`, `CityAutocomplete.tsx` : spécialisations adresse
  et ville (`type=city`). Les villes affichent ville, province/État et pays.
- `CountryAutocomplete.tsx` : liste locale ISO alpha-2 ; noms issus de
  Intl.DisplayNames selon la langue active. Identité stable et recherche FR/EN.
- `ProvinceAutocomplete.tsx` : 13 provinces/territoires canadiens et 50 États
  américains plus DC, ou recherche Geoapify `type=state` pour les autres pays.
- `AddressFields.tsx` : remplissage structuré, édition, validation postale et
  dialogue de confirmation pour les saisies manuelles ou résultats incomplets.
- `address.utils.ts` : validation, normalisation et invalidation des coordonnées.
- `regions.json` : codes ISO locaux et subdivisions CA/US issus des données
  iso-codes du système ; noms français de la traduction iso_3166-2.

## Recherche et saisie manuelle

L'API reçoit au maximum cinq résultats demandés ; les résultats équivalents
sont dédupliqués. Chaque changement de recherche, langue ou pays annule la
requête précédente. Par défaut, le biais privilégie le Canada et la région de
Shawinigan au Québec. Choisir un autre pays change ce biais, sans empêcher une
recherche internationale. Les subdivisions sont filtrées dans le pays choisi.

Une suggestion d'adresse remplit uniquement les valeurs effectivement reçues :
numéro, rue, ville, province/État, code postal, pays, codes et coordonnées
facultatives. Une sélection de ville ne copie pas les coordonnées du centre
ville dans celles d'une adresse de rue. Les informations absentes restent vides
et modifiables. Un résultat incomplet affiche un message de vérification.

Modifier manuellement un élément géographique retire latitude et longitude,
réinitialise la confirmation et conserve les autres champs pour vérification.
Changer le pays adapte les suggestions de provinces sans effacer l'ancienne
province silencieusement. L'utilisateur doit revoir les champs conservés.
Une ancienne adresse libre n'est pas décomposée ou géocodée automatiquement.

Les adresses saisies/modifiées manuellement doivent être confirmées avec
Vérifier et confirmer. Cette confirmation n'est pas une validation postale.
Une adresse facultative vide ou une adresse historique inchangée reste
sauvegardable. Une panne du fournisseur ne bloque jamais à elle seule la
sauvegarde : la confirmation manuelle reste disponible.

Les codes postaux canadiens sont contrôlés selon leur format et normalisés
au format A1A 1A1, y compris les entrées minuscules. Ce contrôle ne prouve ni
l'existence ni la desserte de l'adresse. Les autres pays gardent leur code tel
que saisi. Aucune coordonnée n'est inventée ou exigée.

## Compatibilité et stockage

- Client : `address?: Address`, sauvegardé par le service client existant.
- Garage : `addressDetails?: Address` et champs textuels historiques conservés.
- Rendez-vous : `addressDetails?: Address` en plus de `address: string`.
- Intervention : `addressDetails?: Address` et adresse textuelle facultatives.

Aucune clé localStorage existante n'est supprimée ou remplacée. Les nouvelles
adresses utilisent les services de persistance déjà présents. Les adresses
existantes restent inchangées tant que l'utilisateur ne les modifie pas.

## Vérification et limites

Les tests emploient des réponses fournisseur simulées, sans clé ni trafic réel.
Ils couvrent paramètres de recherche, champs manquants, doublons, erreurs API,
debounce/annulation, sélection au clavier, remplissage, recherche de villes,
pays et subdivisions, traduction, codes postaux, confirmation manuelle et
compatibilité de persistance.

Commandes : `npm run build`, `npm run lint`, `npm test`.
La connexion réelle reste à vérifier avec une clé publique restreinte et les
origines autorisées dans le compte Geoapify. Les noms de pays dépendent des
données Intl du navigateur. Les subdivisions hors CA/US nécessitent le réseau,
avec saisie manuelle en repli. Le stockage reste local au navigateur.
