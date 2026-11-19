# Structure des projets — phase 3

Les projets existants restent dans `/home/vitalie/Projects/garagetech-frontend`
et `/home/vitalie/Projects/vicartech-backend`. Le projet d’infrastructure est
créé à côté : `/home/vitalie/Projects/vicartech-infrastructure`.

La [structure détaillée](../../vicartech-infrastructure/docs/project-structure.md)
décrit les contextes de build, les emplacements réservés aux nouveaux services
et les fichiers documentaires Kubernetes. Aucun dépôt n’est déplacé ou initialisé.

Les ajouts dans chaque application sont `Dockerfile`, `.dockerignore` et `docker/`.
Les recettes de build utilisent directement ces projets ; aucun code métier
n’est copié dans le projet d’infrastructure. InventoryService et IdentityService
ne sont pas encore des applications exécutables.
