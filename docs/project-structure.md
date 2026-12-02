# Structure officielle des projets ViCarTech

ViCarTech a deux dépôts permanents de développement, placés côte à côte :

```text
~/Projects/
├── garagetech-backend/   # API Gateway, sept services Laravel et infrastructure
└── garagetech-frontend/  # application React, tests et builds frontend
```

Les branches Git et les worktrees temporaires servent aux versions et au travail
isolé. Ils ne justifient pas une copie permanente du code. Les worktrees temporaires
doivent être créés hors de `~/Projects` et retirés après validation.

Les configurations versionnées et exemples HOME, OFFICE, TEST et PRODUCTION sont
rangés dans le backend, sous `infrastructure/` et `infrastructure/profiles/`.
Les valeurs privées sont fournies localement par des fichiers ignorés ou par un
gestionnaire de secrets. Les `.env`, clés, certificats privés, sauvegardes et
données clients ne sont jamais placés dans Git.

Le workspace [`ViCarTech.code-workspace`](../../ViCarTech.code-workspace) ouvre
uniquement les deux dépôts officiels. Les anciens rapports de migration peuvent
conserver les chemins historiques; les scripts, tests et configurations actifs
doivent utiliser les dépôts officiels ou leur variable de chemin documentée.
