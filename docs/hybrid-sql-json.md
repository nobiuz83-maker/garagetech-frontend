# SQL + JSON dans les services ViCarTech

Statut : règles de conception communes de phase 2. La décision détaillée et l’implémentation actuelle restent dans [hybrid-data-architecture.md](hybrid-data-architecture.md). Ce document l’applique aux frontières des services.

- SQL porte identifiants, propriétaire, relations internes, unicité, recherches/filtres/tris, dates, statuts, quantités et valeurs financières précises.
- JSON porte les objets facultatifs variables : adresses, préférences, caractéristiques techniques ou métadonnées. Un document complexe porte schemaVersion, un type métier explicite et une validation serveur fermée.
- Une propriété métier n’a qu’une source faisant autorité. Les projections d’identité minimales sont explicitement dérivées et ne copient pas les droits ; les snapshots historiques ne modifient pas la fiche source.
- Les clés étrangères restent locales au propriétaire de la base. Les références à d’autres domaines utilisent des identifiants stables validés par un contrat, jamais un accès SQL à leurs tables.
- Les anciennes propriétés inconnues sont conservées par un import contrôlé et borné ; les écritures ordinaires n’acceptent pas librement des champs supplémentaires.
- Les changements de format et la suppression de propriétés/sections ont des règles explicites de migration. Les mises à jour concurrentes nécessitent transaction/verrou ou contrôle de version adapté.
- MariaDB 10.6 conserve le type JSON sous forme de LONGTEXT validé ; les fonctionnalités internes MySQL ne sont pas supposées. Une propriété JSON fréquemment recherchée est réévaluée pour SQL ou une colonne générée indexée justifiée.
- Les prix et montants sont en cents entiers ou en décimal avec arithmétique adaptée ; les quantités de mouvements existantes restent en millièmes entiers. Aucun flottant ne sert à accumuler la valeur du stock.

Les matrices de répartition se trouvent dans [database-ownership.md](database-ownership.md). Aucune migration ni modification de modèle n’est réalisée par cette phase documentaire.
