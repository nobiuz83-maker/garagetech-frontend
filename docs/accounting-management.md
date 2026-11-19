# Comptabilité et gestion financière ViCarTech

## Utilisation

Ouvrir **Comptabilité** (`/accounting`). Tous les écrans et exports suivent la langue FR-CA/EN-CA courante; les descriptions saisies ne sont pas traduites.

1. Dans **Trésorerie**, créer au besoin les comptes financiers et affecter les paiements/remboursements à leurs comptes avant la première synchronisation. Banque, caisse et carte professionnelle existent initialement à solde zéro.
2. **Synchroniser les opérations commerciales**, dans Tableau de bord ou Trésorerie. Les nouvelles factures, paiements, notes de crédit et remboursements deviennent des écritures comptables.
3. Consulter **Revenus / Comptes clients**, filtrer par client et exporter un état de compte complet. Les paiements clients se gèrent toujours dans le module commercial existant.
4. Créer un brouillon dans **Dépenses / Factures fournisseurs**, choisir une classification et le compte correspondant, joindre les justificatifs, puis valider. Les paiements partiels se saisissent sur la facture sélectionnée.
5. Consulter **Taxes**, configurer la fréquence réellement attribuée, sélectionner la période courante et vérifier les CTI/RTI et le suivi du petit fournisseur.
6. Dans **Kilométrage**, consigner les trajets et relevés annuels d'odomètre.
7. Exporter les tableaux filtrés en CSV, XLSX ou PDF. **Rapports et sauvegardes** propose les états financiers provisoires, balance, grand livre détaillé, journal et sauvegarde JSON.

## Architecture et fichiers

`src/features/accounting/` :

| Fichier | Rôle |
| --- | --- |
| `accounting.ts` | Plan comptable, journal, cents exacts, repository transactionnel local, clôtures et contrepassations manuelles |
| `finance.schema.ts` | Schémas Zod des dépenses, fournisseurs, comptes financiers, paiements, transferts, kilométrage et configuration fiscale |
| `finance.integrity.ts` | Relations et cohérence des écritures, sommes sûres, prévention des doublons, immutabilité |
| `finance.service.ts` | Services métier et synchronisation commerciale atomique/idempotente |
| `finance.reports.ts` | Résultats, bilan, flux, taxes, seuil, balances âgées, état client et grand livre |
| `finance.exports.ts` | CSV protégé contre les formules, XLSX OOXML compressé avec fflate et PDF avec jsPDF/autotable |
| `finance.backup.ts` | Export JSON et fusion additive contrôlée |
| `finance.attachments.ts` | Fichiers IndexedDB, limites et opérations d'ajout/remplacement/retrait |
| `AccountingPage.tsx`, `FinanceWorkspace.tsx`, `FinanceForm.tsx`, `BillAttachments.tsx`, `finance.tabs.ts` | Interface responsive Material UI et navigation interne |
| `*.test.ts`, `*.test.tsx` | Tests métier, intégration, exports, compatibilité et interface bilingue |

Le routeur et le menu principal exposent `/accounting`. Traductions dans `src/app/i18n/locales/{fr-CA,en-CA}/accounting.json`. Aucun backend, commit ou push n'est effectué.

## Sources de vérité et intégration commerciale

`commercialRepository` reste la seule source des factures, paiements, crédits et remboursements clients. Les écritures comptables sont des projections; aucun deuxième registre de paiement client n'est créé. Les pages revenus/comptes clients lisent directement les données commerciales; les rapports comptables lisent le journal et signalent les événements pas encore synchronisés.

- Facture **émise ou créditée** : débit comptes clients; crédit revenus, TPS et TVQ. Les brouillons, soumissions, bons de travail et factures annulées non émises sont exclus. Les lignes de main-d'œuvre sont affectées aux revenus de mécanique, pièces/produits aux ventes de pièces, et autres lignes aux autres revenus; les remises réduisent les revenus.
- Paiement : débit compte financier; crédit comptes clients. Aucun nouveau revenu.
- Crédit : inverse les revenus et taxes correspondants, crédit comptes clients.
- Remboursement : débit comptes clients; crédit compte financier.
- Les totaux gelés des factures et ventilations arrondies des crédits sont réutilisés, sans recalcul aux taux courants.
- `source + référence UUID` identifie chaque événement. Une seconde synchronisation identique n'ajoute aucune écriture; un contenu modifié ou une source supprimée provoque un refus. Le lot entier est enregistré en une écriture localStorage, ou refusé sans modification.
- Affectation par défaut : espèces vers caisse, autres moyens vers banque. Les affectations personnalisées et validées sont immuables. Ne pas confondre un paiement reçu par carte client et la carte de crédit professionnelle.

La synchronisation est explicite; elle ne s'exécute pas automatiquement après chaque modification commerciale. Toujours synchroniser avant de produire les rapports comptables ou clôturer une période. Une période fermée bloque les événements historiques non encore importés; ne pas les antidater artificiellement. Les événements de montant nul n'ont pas d'écriture de journal.

## Modèles et dépenses

Une dépense/facture fournisseur conserve UUID, dates d'opération/document/échéance, fournisseur, numéro, description, compte, classification, montants hors taxes/TPS/TVQ/autres taxes, part professionnelle, admissibilité séparée des taxes, justification, référence de preuve, commande/réception liées, notes et horodatages.

Les brouillons sont modifiables ou annulables; les pièces validées sont immuables. Un même numéro fournisseur ne peut être comptabilisé à la fois comme dépense et facture fournisseur. Les factures fournisseurs exigent un fournisseur actif en CAD. Les liens commande/réception sont vérifiés, mais ne créent ni facture ni mouvement de stock automatiquement.

Classifications : charge courante, inventaire, immobilisation, personnelle, mixte et autre charge. Le compte doit correspondre : inventaire pour les stocks, équipements pour les immobilisations, retraits du propriétaire pour le personnel, compte de charge pour le reste. Un achat d'équipement ne devient pas automatiquement une charge déductible.

La ventilation mixte arrondit la part professionnelle du total en cents. La part personnelle va aux retraits du propriétaire; la part commerciale nette des crédits de taxes va au compte choisi. Les taxes récupérables ne sont pas calculées avec le pourcentage professionnel : deux pourcentages indépendants, avec justification, preuve et inscription applicable sont exigés. Aucune admissibilité fiscale n'est déduite du seul classement.

Facture : débit charge/actif, retraits personnels éventuels et taxes potentiellement récupérables; crédit fournisseurs. Paiement : débit fournisseurs; crédit compte financier. Paiements multiples permis jusqu'au solde; dates antérieures et excédents refusés. L'historique reste immuable.

Les crédits fournisseurs implémentés sont **intégraux et réservés aux factures sans paiement** : une écriture liée inverse l'original. Les crédits partiels, crédits sur factures déjà payées et remboursements fournisseurs ne sont pas encore pris en charge par le formulaire; ne pas contourner ce contrôle en créant un paiement négatif.

## Comptes, journal et périodes

Plan initial interne : actifs, passifs, capitaux propres, revenus et charges. Les numéros sont des exemples, sans prétention de plan légal obligatoire. Les comptes financiers personnalisés ajoutent un compte au plan sans modifier les comptes historiques. L'édition générale du plan comptable n'est pas encore exposée.

Comptes CAD : banque, caisse, carte professionnelle et autre. Solde d'ouverture positif au débit pour les actifs, au crédit pour les cartes; contrepartie capital du propriétaire, à vérifier professionnellement pour une reprise de comptabilité. Les soldes affichés sont débit moins crédit; une dette carte est donc négative. Aucun identifiant ou secret bancaire.

Transfert : débit destination et crédit source, toujours équilibré. Aucun revenu ni charge. Le flux externe présenté exclut les transferts, soldes d'ouverture et mouvements limités à des comptes liquides. Les paiements sur carte professionnelle ne constituent pas une sortie bancaire immédiate. Dépôts, retraits et ajustements peuvent être inscrits dans le journal manuel avec une contrepartie appropriée et une description.

Les montants sont des cents entiers sûrs. Calculs intermédiaires en BigInt et arrondi exact au cent. Débits = crédits obligatoire; lignes négatives, fractionnaires, vides et références dupliquées refusées. La validation rapproche les écritures avec les données de dépenses, paiements et transferts. Les écritures validées et périodes fermées ne sont pas supprimables. La contrepassation manuelle est réservée aux sources manuelles; utiliser les actions métier pour les opérations intégrées.

La clôture confirmée verrouille toute nouvelle écriture dans la plage. Les écritures existantes ne changent pas; toute correction doit avoir une date ouverte. Les périodes sont internes : elles ne déterminent pas l'année d'imposition admissible d'un travailleur autonome.

## Taxes et suivi du petit fournisseur

Calculs provisoires de gestion, jamais déclaration officielle ou validation de conformité. Méthode générale de comptabilité d'exercice, sans méthode rapide, amortissement fiscal ou traitement automatique des cas particuliers.

- Réutilisation des paramètres fiscaux existants et de leurs dates d'inscription. Les taux de référence sont TPS 5 % et TVQ 9,975 %, sur le prix hors TPS. Les factures gardent leurs instantanés; les dépenses conservent les taxes du document saisi et un instantané d'inscription/admissibilité lors de validation.
- CTI/RTI potentiels : inscription applicable à la date du document, pourcentages explicitement évalués, référence de justificatif et motif d'admissibilité obligatoires. Les récupérations ne doivent pas dépasser la part professionnelle comptabilisée. Aucun crédit automatique pour une entreprise non inscrite. Les cas particuliers d'inscription initiale ne sont pas automatisés.
- Rapport par période : TPS/TVQ facturées nettes des crédits, taxes d'achats nettes des crédits fournisseurs de la période, CTI/RTI comptabilisés et solde estimé. Les écritures d'ajustement manuelles sur les comptes fiscaux sont incluses dans leurs mouvements.
- Fréquence mensuelle, trimestrielle ou annuelle choisie par l'utilisateur selon son attribution réelle, sans déduction automatique à partir des ventes.
- Seuil initial configurable de 30 000 CAD. Tableau mensuel, trimestres civils et totaux glissants de quatre trimestres, y compris les périodes franchissant une année. L'alerte se déclenche strictement au dépassement, dans un trimestre ou dans quatre trimestres consécutifs. Le trimestre courant peut être incomplet.
- Les paiements ne sont pas les ventes du seuil. Par défaut, inclure les factures émises/créditées hors taxes; ne pas déduire automatiquement les crédits. Exclure explicitement par UUID les opérations non pertinentes, puis ajouter les recettes pertinentes externes/personnes associées avec référence et justification. La liste d'exclusion s'applique au calcul entier; conserver la justification de tout changement dans les documents de travail.
- Les alertes ne déterminent pas les dates légales de prise d'effet/inscription ni les exceptions particulières. Une absence d'alerte ne prouve pas le statut de petit fournisseur : l'exhaustivité mondiale et les personnes associées doivent être vérifiées. Aucune inscription automatique.

Sources officielles consultées le 12 novembre 2026 :

- [Revenu Québec — Calcul des taxes](https://www.revenuquebec.ca/fr/entreprises/taxes/tpstvh-et-tvq/perception-de-la-tps-et-de-la-tvq/calcul-des-taxes/)
- [Revenu Québec — Petit fournisseur](https://www.revenuquebec.ca/fr/entreprises/taxes/tpstvh-et-tvq/inscription-aux-fichiers-de-la-tps-et-de-la-tvq/petit-fournisseur/)
- [ARC — Quand s'inscrire et commencer à facturer](https://www.canada.ca/fr/agence-revenu/services/impot/entreprises/sujets/tps-tvh-entreprises/quand-inscrire-facture.html)
- [ARC — Input tax credits](https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/gst-hst-businesses/calculate-prepare-report/input-tax-credit.html)
- [ARC — Documentary requirements for input tax credits](https://www.canada.ca/en/revenue-agency/services/forms-publications/publications/8-4/documentary-requirements-claiming-input-tax-credits.html)

## Kilométrage

Trajets : véhicule existant, date, odomètres entiers, origine, destination, motif, usage professionnel ou personnel, client/intervention associés et notes. Distance = arrivée moins départ, strictement positive. Les segments d'odomètre d'un même véhicule ne peuvent se chevaucher. Les associations client/intervention sont validées.

Un relevé annuel par véhicule est conservé. Les trajets doivent se trouver dans sa plage. Kilométrage professionnel = somme des trajets professionnels; kilométrage total = différence du relevé annuel; pourcentage = professionnel / total. Sans relevé ou avec total nul, le pourcentage reste non établi. Les trajets sont filtrables par année/véhicule/période. Aucune indemnité ni déduction fiscale automatique. Les relevés et trajets sont actuellement immuables, sans workflow de correction dans l'interface.

## Rapports et exports

Tableau de bord : revenus/charges/résultat comptabilisés, comptes clients/fournisseurs courants, flux et taxes estimées. Les soldes à recevoir/payer sont courants; les revenus/charges/flux respectent la période filtrée. Il n'y a pas encore de graphiques.

Revenus et comptes clients : factures hors taxes/taxes/total, payé net des remboursements, solde net des crédits, échéance/retard et balance âgée. État client chronologique complet avec factures, crédits, paiements, remboursements et solde progressif, exportable en PDF. La recherche et les filtres de dates s'appliquent aux listes; l'état complet conserve tout l'historique du client.

Rapports : résultats de la période, bilan à la date de fin avec résultat cumulé séparé, balance avec ouverture/mouvements, grand livre détaillé avec solde progressif, journal, dépenses/fournisseurs/paiements, taxes, seuil et kilométrage. Les coûts des pièces vendues et amortissements ne sont pas générés automatiquement depuis l'inventaire; le résultat dépend donc de la complétude du journal.

CSV UTF-8 avec BOM, échappement des guillemets et neutralisation des formules utilisateur. XLSX réel (package OOXML compressé via la bibliothèque gratuite fflate), chaînes inline sans formules et nombres pour les cellules numériques. PDF via les dépendances existantes jsPDF/autotable, en paysage pour les tableaux larges. Les montants dans les tableaux exportés sont actuellement des chaînes CAD localisées; les distances et valeurs numériques restent numériques dans XLSX. Les exports sont des rapports, pas un substitut à la sauvegarde JSON.

## Persistance, sauvegardes et justificatifs

Même clé `garagetech.accounting.v1` pour préserver le socle initial. Extension additive compatible : les anciennes structures sans champs financiers obtiennent leurs valeurs par défaut à la lecture; la sauvegarde suivante les conserve. Une version inconnue/corrompue est refusée sans écrasement. Pas de suppression des données commerciales.

Validation au chargement et avant écriture, détection de changement entre lecture et écriture dans l'onglet, notifications `accounting-change`, `commercial-change` et `storage`. Ce mécanisme n'est pas une transaction SQL entre plusieurs onglets ou utilisateurs.

Sauvegarde JSON : état comptable complet, format/version et date d'export. Import par fusion additive : correspondance exacte exigée pour les identifiants existants, conflits refusés atomiquement, aucun remplacement silencieux d'écritures ou périodes. La configuration fiscale est restaurée sur une base vide et doit être compatible sur une base existante. Les imports dans une période déjà fermée ne peuvent pas ajouter rétroactivement des écritures.

Justificatifs : base IndexedDB `garagetech.accounting.receipts`, stockage `receipts`, index facture. PDF/JPEG/PNG, non vides, maximum 10 Mio par fichier et quota navigateur global. Ajout, consultation, remplacement, téléchargement et retrait confirmé. Aucun gros fichier dans localStorage. Les types MIME ne constituent pas une analyse antivirus.

**Le JSON comptable n'inclut ni justificatifs ni données sources commerciales.** Sauvegarder séparément les fichiers téléchargés et les registres commerciaux/fournisseurs/achats. Les fichiers locaux peuvent être perdus à l'effacement du profil navigateur. Les fichiers remplacés/retirés ne disposent pas de révisions conservées.

localStorage/IndexedDB ne suffisent pas pour une comptabilité commerciale réelle : limites de quota, absence d'accès authentifié et de sauvegardes sécurisées. Les traces conservent les sources, références, horodatages et liens de correction; l'auteur reste vide lorsqu'aucune identité n'est disponible. Aucun système multiutilisateur ou verrouillage serveur.

## Limites et suite

- Crédits fournisseurs partiels/sur factures payées et remboursements fournisseurs à développer.
- Rapprochement bancaire, import de relevés et intégration bancaire à développer.
- Coût des ventes, amortissements, clôture des résultats et traitements fiscaux particuliers à valider et implémenter avec un professionnel.
- Historique complet des changements de taux/inscription et des exceptions du seuil à étendre au-delà des instantanés conservés.
- Sauvegarde groupée avec justificatifs et sources, corrections de relevés kilométriques, configuration générale du plan et graphiques à développer.
- Vérification visuelle dans un vrai navigateur et ouverture dans Excel/LibreOffice à effectuer; tests automatiques sur les structures de fichiers effectués.

## Migration Laravel/MariaDB

Conserver UUID, références sources et cents entiers. Remplacer le repository par une API REST avec transactions SQL, contrainte unique source/référence, contrôle des périodes, authentification/auteurs, audit et sauvegardes sécurisées. Migrer les justificatifs vers un stockage serveur privé avec contrôle d'accès, analyse des fichiers et révisions. Importer les données commerciales et comptables avec leurs liens avant de reconstruire les projections. Aucun backend n'est développé ici.

## Validation

Les tests couvrent les règles comptables, factures/paiements/crédits/remboursements, fournisseurs, dépenses mixtes et immobilisations, trésorerie, taxes et changements de taux, seuil sur trimestres, kilométrage, sauvegardes, formats CSV/XLSX/PDF et interface bilingue. Résultats finaux :

- `npm test` : **21 fichiers et 233 tests réussis**, dont 38 tests comptables (4 fichiers).
- `npx vitest run src/features/accounting --maxWorkers=1 --testTimeout=15000` : **38/38 réussis** après les derniers ajustements.
- `npm run build` : réussi. Avertissement Vite sur la taille du bundle principal, sans erreur de compilation.
- `npm run lint` : réussi.
- `git diff --check` : réussi.

La vérification visuelle dans un navigateur et l'ouverture manuelle des exports dans une suite bureautique ne sont pas réalisées.
