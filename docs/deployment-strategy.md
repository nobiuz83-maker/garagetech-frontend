# Stratégie de déploiement — préparation de phase 3

La [stratégie détaillée](../../vicartech-infrastructure/docs/deployment-strategy.md)
définit les reconstructions indépendantes, les sauvegardes préalables, les
conditions de retour arrière et la préparation Kubernetes/K3s.

Cette livraison prépare une infrastructure locale. Aucun conteneur n’a été
exécuté et aucune aptitude à la production n’est attestée. La base MariaDB
existante reste en place ; aucun volume vide ni nouvelle base logique ne la
remplace. Aucune migration n’est déclenchée par les points d’entrée Docker.

L’installation de Docker attend une confirmation explicite. Les essais suivants
couvriront les builds, les permissions, les healthchecks et les scénarios
Sanctum : connexion, CSRF, déconnexion, isolation des propriétaires et refus des
en-têtes d’identité falsifiés. Les futurs services restent désactivés jusque-là.
