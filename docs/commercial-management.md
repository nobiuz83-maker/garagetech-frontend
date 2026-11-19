# Gestion commerciale ViCarTech

## Instantanés des factures serveur

Les nouvelles factures du parcours serveur utilisent l’instantané `schemaVersion: 2` : les coordonnées disponibles du garage et du client, les numéros de taxes fournis, les renseignements du véhicule et les modalités de paiement sont figés à l’émission. Les anciennes factures `schemaVersion: 1` restent lisibles sans transformation ni enrichissement automatique : les renseignements qui n’étaient pas enregistrés restent absents. Le PDF utilise l’instantané enregistré et les paiements lus sur le serveur ; il ne reprend pas les paramètres actuels pour une facture déjà émise.

La transition ne réécrit aucune facture existante. La validation sur la pile synthétique vérifie une émission version 2, la lecture d’une facture version 1 inchangée, les montants de taxes et la répétition d’une requête. Les opérations en attente conservent dans `sessionStorage` leur identifiant et l’empreinte de la requête pour permettre une reprise après actualisation sans stocker le contenu commercial de la requête.

## Analyse et réutilisation

L’application utilise React, TypeScript, Vite, Material UI, React Router, react-i18next et des services synchrones de stockage navigateur. Les modules clients/véhicules, rendez-vous/interventions, catalogue, produits, fournisseurs, achats, inventaire et paramètres ont été examinés avant les modifications. Les données et les clés des modules existants sont conservées.

Réutilisation : modèles Client/Vehicle, catalogue et ServiceAutocomplete, catalogue produits, snapshotPricing, MoneyField, fonctions monétaires à rapports BigInt, paramètres fiscaux indépendants, inventaire/mouvements et règles de disponibilité. Tables MUI gratuites, formulaires et dialogues suivent le thème existant. Les fichiers JSON `commercial` sont chargés automatiquement par la configuration i18n actuelle.

## Architecture et relations

- `commercial.types.ts` : Estimate, EstimateLine, EstimateApproval, EstimateRevision, WorkOrder, WorkOrderLine, WorkOrderAuthorization, Invoice, InvoiceLine, Payment, Refund, CreditNote, DocumentSequence, DocumentAuditEvent.
- `commercial.schema.ts` : validation structurelle Zod des documents et sauvegardes.
- `commercial.repository.ts` : interfaces CommercialRepository, EstimateRepository, WorkOrderRepository, InvoiceRepository, PaymentRepository; implémentation locale et validation des relations.
- `commercial.service.ts` : règles de création, révision, approbation, conversion, émission, avoir, paiement, remboursement et suivi du travail.
- `commercial.math.ts` : calculs purs et répartition des crédits partiels.
- `commercial.stock.ts` : opérations de stock des bons sans intervention associée.
- `commercial.backup.ts` : export et fusion validée, sans remplacement des historiques.
- `commercial.print.ts`, `commercial.pdf.ts` : modèles HTML imprimables et PDF réels téléchargés localement.
- `DocumentEditor.tsx`, `CommercialPage.tsx`, `CommercialLinks.tsx`, `CommercialDashboard.tsx` : interface responsive bilingue.

Client 1—N Véhicule; Client/Véhicule 1—N Document commercial. Les documents conservent aussi des instantanés vendeur/client/véhicule. Rendez-vous et intervention sont des relations facultatives dont le client et le véhicule doivent correspondre. Une soumission approuvée devient un bon; un bon terminé devient une facture. `sourceId` identifie cette conversion; `amendmentOf` relie un avenant distinct au document précédent. Une facture possède plusieurs paiements, notes de crédit et remboursements reliés à leurs paiements d’origine.

Les repositories spécialisés sont des interfaces de lecture; toutes les écritures métier passent par CommercialService et une transaction de l’agrégat CommercialRepository. Une future implémentation HTTP devra rendre cette interface asynchrone et adapter les appels de lecture; les règles et les modèles ne dépendent pas des composants React.

## Parcours disponibles

Les menus Soumissions, Bons de travail, Factures et Paiements conservent la navigation existante. Recherche, tri, pagination, statuts et filtre documentaire sont disponibles; les paiements sont filtrables par moyen. Depuis un client ou l’historique véhicule, des liens affichent ses documents et son solde. Les détails rendez-vous/intervention permettent de préparer directement une soumission, un bon ou une facture avec les bonnes associations. Les lignes d’une intervention sont importées explicitement, après confirmation si des lignes sont remplacées.

Une création manuelle ne nécessite pas de rendez-vous. Le client et un véhicule lui appartenant sont requis. Les services et produits sont recherchables par autocomplétion. Le prix appliqué, la quantité, l’unité, la remise et le traitement fiscal sont propres au document. Les lignes sont de type main-d’œuvre, pièce, produit, forfait, déplacement, frais ou remise.

## Numérotation et intégrité

Clé nouvelle : `garagetech.commercial.v1`, version 1. L’absence de cette clé initialise seulement un agrégat commercial vide; aucune ancienne donnée n’est migrée ou réécrite. Les données existantes ne comportaient pas de documents commerciaux.

Préfixes initiaux DEV, BT, FAC, AV, configurables depuis le tableau de bord commercial. Compteurs indépendants par type et année : `FAC-2026-000001`. Un numéro est attribué dès la création, y compris aux brouillons; un numéro annulé reste réservé. Les collisions, identifiants dupliqués, conversions répétées et associations incohérentes sont rejetés.

Chaque écriture commerciale prépare une copie, applique toutes les règles, valide l’agrégat puis fait un seul `localStorage.setItem`. Un échec de validation ou d’écriture ne laisse pas un paiement sans facture ni une conversion partielle. Une détection de changement entre lecture et écriture bloque une lecture périmée, sans constituer un verrou multiutilisateur. Les erreurs JSON/version/intégrité bloquent le module sans remplacer les données.

## Autorisations, versions et historique

Une autorisation explicite consigne nom, moyen, horodatage, commentaire, référence de preuve éventuelle et instantané exact. Les moyens comprennent personne, téléphone, courriel, SMS et signature électronique externe. L’application ne fournit pas de service de signature certifiée.

Une soumission approuvée et une facture émise sont protégées. Les soumissions sont révisables avant conversion, avec historique et nouvelle approbation. Le suivi opérationnel d’un bon permet diagnostic, travaux réalisés, minutes réelles, recommandations, technicien et notes sans changer les prix autorisés. Les versions et autorisations sont consultables et téléchargeables.

Les travaux supplémentaires peuvent former un avenant distinct, lié au document original, avec ses propres lignes, montant et autorisation. Un bon avec mouvements de stock n’est pas réécrit par une révision; l’avenant préserve ces mouvements. Les avenants sont facturables séparément, sans fusion automatique de plusieurs bons dans une facture.

Les transitions de statut sont contrôlées. Démarrer/terminer un bon requiert une autorisation pour la version courante. La conversion n’engendre aucune intervention automatique. L’expiration d’une soumission est enregistrable après son échéance; elle n’est pas effectuée par une tâche d’arrière-plan.

## Calculs CAD et fiscalité

Les prix et remises sont des cents entiers sûrs. Les quantités décimales sont transformées en rapports BigInt; le montant de chaque ligne est arrondi au cent, au plus proche, demi-cent vers le haut. Les sommes utilisent des entiers. Une remise de ligne est un montant CAD absolu; une ligne Remise soustrait son montant et possède ses propres indicateurs TPS/TVQ.

Les bases TPS et TVQ sont distinctes, après remises, sans TVQ sur TPS. Chaque taxe est arrondie une fois sur sa base documentaire totale. Les indicateurs de ligne sont initialement désactivés : l’utilisateur doit confirmer le traitement fiscal. Les inscriptions et leurs dates d’effet sont respectées indépendamment. Les taux configurés et les totaux détaillés après approbation/émission sont copiés; les valeurs de référence sont 5 % et 9,975 %, déjà présentes dans Paramètres.

Si la date précède la date d’effet du taux configuré, l’opération est bloquée : le système ne devine pas un ancien taux. Il n’existe pas encore d’éditeur de calendrier complet des anciens régimes fiscaux. Les documents approuvés/émis conservent leurs paramètres; une conversion en nouvelle facture utilise les paramètres courants à sa nouvelle date, sans changer les prix des lignes. Les numéros fiscaux applicables sont exigés à l’émission. Les coordonnées et adresses peuvent être complétées dans les paramètres; le système ne détermine pas toutes les obligations de présentation propres à chaque transaction.

Les crédits partiels utilisent la quantité originale et le prix historique. Les montants nets originaux arrondis sont répartis cumulativement; le dernier crédit reçoit le reliquat. Les taxes sont créditées par différence entre taxes cumulatives et crédits précédents, pour conserver exactement tous les cents d’origine. Les totaux détaillés sont enregistrés dans chaque avoir et vérifiés à la lecture. Une note explique cette répartition dans les modèles imprimés/PDF.

Sources officielles consultées le 11 novembre 2026 :

- [Revenu Québec — règles TPS/TVH et TVQ](https://www.revenuquebec.ca/fr/entreprises/taxes/tpstvh-et-tvq/regles-de-base-relatives-a-lapplication-de-la-tpstvh-et-de-la-tvq/).
- [ARC — calculatrice et taux](https://www.canada.ca/fr/agence-revenu/services/impot/entreprises/sujets/tps-tvh-entreprises/facturer-percevoir-quel-taux/calculatrice.html).
- [OPC — évaluation écrite et autorisation des réparations](https://www.opc.gouv.qc.ca/consommateur/enregistrements-consommateurs/automobiles/obtenir-une-evaluation-ecrite/).

Ces sources motivent les bases fiscales distinctes et l’autorisation explicite. Le module n’est pas une certification de conformité juridique ou une comptabilité fiscale complète.

## Paiements, soldes et corrections

Statut documentaire distinct du statut de paiement calculé (impayée, partiellement payée, payée, en retard). Plusieurs paiements sont possibles; zéro, valeurs négatives et dépassement du solde sont refusés. Une référence de paiement renseignée doit être unique dans la facture. Une facture émise ne se supprime pas et n’est pas annulable directement : correction par note de crédit puis, au besoin, nouvelle facture.

Un remboursement est une écriture distincte, avec motif, date, moyen, référence, acteur, paiement et avoir d’origine. Il ne dépasse ni le paiement restant remboursable, ni l’avoir, ni le solde créditeur réel. Aucun numéro de carte ou CVV n’est demandé ou traité. Les références/notes sont du texte libre et ne doivent pas servir à stocker des données de carte.

## Inventaire et coûts

Les bons sans intervention utilisent le même agrégat d’inventaire et les mêmes mouvements vérifiés que le module existant : réservation, consommation, libération, retour explicite. Le stock disponible exclut les réservations. Une réservation ne diminue pas le physique; la consommation libère la réservation et diminue le physique une seule fois. Les doubles opérations sont rejetées. L’emplacement initial reste celui des opérations suivantes.

Les bons liés à une intervention redirigent la gestion du stock vers cette intervention pour éviter une deuxième consommation. Un bon ne se termine/s’annule qu’après libération ou consommation de ses réservations. Une annulation ne recrédite aucune pièce consommée. L’utilisateur libère les réservations explicitement avant l’annulation, ce qui évite une opération répartie sur deux clés de stockage. Le retour d’une pièce consommée est explicite et laisse son mouvement.

Le coût de catalogue au moment de la sélection est copié dans la ligne; la valeur réelle consommée demeure traçable dans le mouvement d’inventaire. Les modèles de document ne recalculent pas rétroactivement leurs coûts à chaque consultation. La facture et sa conversion ne modifient jamais le stock.

## PDF et impression

jsPDF et AutoTable, gratuits, sont chargés à la demande. Documents Lettre nord-américains, marges, logo configuré, coordonnées, descriptions, quantités, prix, remises, taxes, totaux, conditions et numéros de page. Les tableaux et textes longs passent sur plusieurs pages; les en-têtes de tableau sont répétés. Les notes internes sont exclues des documents clients. Les factures affichent aussi paiements, avoirs et solde courants. Reçus et notes de crédit possèdent leurs modèles. Langue FR/EN sélectionnable indépendamment de l’interface. Le téléchargement crée un vrai fichier PDF; l’impression HTML reste disponible.

La police standard PDF couvre les caractères français/anglais usuels; les autres systèmes d’écriture nécessiteront une police Unicode embarquée. L’impression HTML utilise les polices du navigateur.

## Sauvegardes et limites

L’export commercial JSON contient documents, instantanés, paiements, remboursements, avoirs, séquences et événements. L’import fusionne seulement des entités nouvelles ou identiques. Un historique différent pour un même identifiant provoque un rejet intégral; aucun remplacement silencieux. Il ne remplace pas les sauvegardes clients/inventaire/paramètres existantes : leurs données opérationnelles doivent être sauvegardées séparément. Les instantanés permettent néanmoins la consultation des documents importés.

localStorage : capacité limitée, aucune authentification, aucune signature inviolable de l’audit, aucune synchronisation entre appareils, aucune transaction multiutilisateur garantie, données accessibles au détenteur du navigateur. Aucune émission par courriel/SMS, aucun encaissement bancaire réel, aucune signature externe automatique. La saisie d’une autorisation ne contacte personne.

Les indicateurs distinguent ventes facturées brutes, taxes brutes, encaissements nets de remboursements et créances courantes. Les ventes/taxes ne sont pas un grand livre net des avoirs. Les filtres temporels s’appliquent à la date des documents/paiements; les créances couvrent toutes les factures.

## Prochaine API Laravel / MariaDB

Prévoir `estimates`, `estimate_lines`, `estimate_revisions`, `estimate_approvals`, `work_orders`, `work_order_lines`, `work_order_authorizations`, `invoices`, `invoice_lines`, `payments`, `refunds`, `credit_notes`, `credit_note_lines`, `document_sequences`, `document_audit_events`. UUID, montants BIGINT, quantités DECIMAL, dates et horodatages explicites. Contraintes uniques sur numéros, (type, année) des séquences et (type cible, source) des conversions; clés étrangères et instantanés JSON figés.

Endpoints suggérés : `/estimates`, `/{id}/approve`, `/{id}/revise`, `/{id}/convert`; équivalents work-orders; `/invoices/{id}/issue`, `/payments`, `/refunds`, `/credit-notes`, `/commercial/reports`, `/commercial/backups`. Transactions SQL pour conversion/numérotation et paiement/solde; verrouillage de séquence, contrôle optimiste de version, clés d’idempotence et autorisations serveur. Les réservations/consommations s’appuieront sur les mouvements existants, dans la même transaction SQL.

## Fichiers de cette phase

Créés : les 15 fichiers du dossier `src/features/commercial/` (modèles, schéma, repository, service, math, stock, backup, print, PDF, quatre composants et deux fichiers de tests), `src/app/i18n/locales/{fr-CA,en-CA}/commercial.json`, ce document.

Modifiés : `package.json`, `package-lock.json`, `src/app/router.tsx`, `src/components/layout/AppLayout.tsx`, `src/features/dashboard/DashboardPage.tsx`, `src/features/clients/ClientList.tsx`, `src/features/vehicles/VehicleHistory.tsx`, `src/features/appointments/AppointmentsPage.tsx`, `src/features/interventions/InterventionsPage.tsx`.

Les modifications antérieures déjà présentes dans l’arbre de travail ne font pas partie de cette liste. Aucun commit ni push effectué.

## Validation

Tests Vitest métier et interface : création/édition/duplication, approbation/refus/expiration, versions protégées, avenants, suivi de travail, conversions uniques, prix historiques, calculs/arrondis/exemptions/dates d’effet, crédits partiels, paiements/remboursements, stock insuffisant/doubles mouvements, échecs d’écriture, import/export, compatibilité des anciennes clés, traductions et PDF multipages réels. Exécuter `npm test`, `npm run lint`, `npm run build`.

Résultats de validation de cette phase : `npm run build` réussi, `npm run lint` réussi, `npm test` réussi (195 tests dans 17 fichiers, dont 29 nouveaux tests commerciaux). `git diff --check` réussi. Vite signale encore la taille du bundle principal (> 500 Ko); les bibliothèques PDF sont chargées séparément à la demande. La dernière passe a été suivie uniquement d’un nettoyage d’espaces et de cette mise à jour documentaire.
