# Pièces, fournisseurs, achats et inventaire ViCarTech

## Écrans

Le menu comporte Pièces et produits, Fournisseurs, Achats et Inventaire.
Les listes utilisent des tables MUI sur ordinateur et des cartes sur téléphone,
avec tri, pagination et libellés FR/EN. Le catalogue produit propose une
recherche SKU/nom/références et des filtres catégorie, marque, fournisseur et
disponibilité. Les sous-catégories et les catégories sont administrables.

Le catalogue initial contient 77 catégories/sous-catégories : moteur, freinage,
suspension/direction, transmission, électricité, refroidissement, pneus/roues,
consommables et serrurerie automobile. Il reste distinct du catalogue de
services de main-d'œuvre existant.

Une fiche produit comprend SKU généré et modifiable, références fabricant/OEM,
alternatives, UPC/EAN, marque, fournisseur, unité, type stockable/consommable/non
stocké, prix CAD hors taxes, minimum, emplacement indicatif, photo, notes,
statut et historique des prix. Les références OEM sont facultatives. Les
champs de serrurerie et les compatibilités multiples sont facultatifs.

Les fournisseurs comprennent identité, compte, contact, conditions, devise,
notes et adresse utilisant les composants Geoapify existants. Les fiches
regroupent produits, commandes et réceptions. Aucune suppression définitive
n'est exposée ; la désactivation conserve les relations historiques.

## Architecture et modèles

- `features/products` : Product, ProductCategory, ProductCompatibility,
  LocksmithDetails, catalogue initial, validations Zod, persistance, écran
  produits et sélection de produits dans les interventions.
- `features/suppliers` : Supplier, adresse commune, stockage versionné et écran.
- `features/purchases` : bons de commande, réceptions et retours fournisseurs.
- `features/inventory` : registre, règles métier, quantités/calculs, mouvements,
  écrans, rapports/CSV, sauvegardes, alertes et adaptateur de future facture.
- Les composants communs réutilisent MoneyField, AddressFields, i18next et
  les formateurs existants. CommerceTable, QuantityField, ConfirmAction et
  le hook de rafraîchissement commercial servent aux quatre modules.

Les identifiants des entités sont des UUID. Les catégories initiales utilisent
des UUID déterministes et des codes stables. Les numéros de commande suivent
`PO-AAAA-000001` par année et ne sont pas réutilisés après annulation.

Le produit ne stocke pas une copie de sa quantité physique. Les soldes sont
calculés depuis le registre. Le champ d'emplacement du catalogue est indicatif ;
les emplacements réels des quantités sont ceux des mouvements d'inventaire.

## Persistance, migrations et atomicité

Nouvelles clés :

- `garagetech.products` : `{ version: 1, records: Product[] }`.
- `garagetech.productCategories` : même enveloppe pour les catégories.
- `garagetech.suppliers` : même enveloppe pour les fournisseurs.
- `garagetech.inventory.v1` : registre contenant commandes, réceptions, retours,
  mouvements, emplacements et copies courantes des interventions modifiées.

Les tableaux historiques sans enveloppe des trois catalogues sont lus comme
V0, validés puis convertis en mémoire. L'écriture suivante utilise V1. Le
registre accepte également une enveloppe V0 de même structure et l'actualise
en mémoire. Une version future inconnue est refusée, jamais réinitialisée.
Une lecture seule n'écrit aucune migration.

Les anciens enregistrements `garagetech.interventions` restent intacts.
`getInterventions` fusionne ces lignes avec les copies courantes du registre,
prioritaires par identifiant. Les nouveaux enregistrements et les modifications
passent désormais par le registre, sans duplication dans l'ancienne clé.
Ce choix permet d'enregistrer le changement d'état d'une intervention et la
libération de ses réservations dans UNE écriture `localStorage.setItem`.

Chaque réception, consommation, retour, comptage ou transfert modifie une
copie du registre puis persiste cette copie en une seule écriture. Si celle-ci
échoue, le registre précédent reste inchangé. Le transfert possède deux
mouvements liés par la même référence ; quantité et valeur globales restent
inchangées. L'application ne propose pas d'édition ni de suppression d'un
mouvement. Les corrections créent des événements compensatoires.

Zod valide les structures chargées, les montants et quantités. Les doublons
d'identifiants, références de réception, numéros de commande/retour et SKU
sont refusés. Les soldes négatifs, les réservations excédant le stock physique,
les transferts déséquilibrés et les sur-réceptions sont refusés.

## Quantités et valorisation

Les quantités sont stockées en millièmes d'unité entiers, avec au plus trois
décimales à la saisie. Les monnaies sont des cents CAD entiers. Les opérations
monétaires utilisent BigInt et un arrondi à la moitié supérieure au cent.
Le coût moyen affiché d'une unité est arrondi, mais les sorties de valeur sont
calculées depuis le rapport exact valeur/quantité avant un unique arrondi.
Les champs de pourcentage peuvent être flottants pour leur affichage ; ils
ne servent pas à accumuler une valeur de stock.

- Disponible = physique − réservé.
- Commandé = solde des commandes envoyées et partiellement reçues.
- Le commandé n'est jamais disponible et ne crée aucun mouvement physique.
- Les articles non stockés peuvent être achetés et sélectionnés dans une
  intervention, mais ne produisent pas de mouvement de stock.
- Les consommables suivent les mêmes règles de stock que les pièces stockables.

La valorisation suit un coût moyen pondéré mobile par produit/emplacement,
consolidé pour afficher la valeur et le coût moyen globaux. Une sortie prend
sa proportion de la valeur portée par l'emplacement source. Un transfert
transporte cette valeur vers la destination. Une sortie totale retire tous
les cents résiduels ; un retour d'intervention remet le coût effectivement
consommé, et non le prix courant du catalogue.

Le comptage affiche la quantité théorique, la quantité comptée, l'écart et
une estimation de sa valeur. La confirmation et un motif sont obligatoires.
Un comptage sans écart ne crée pas de mouvement. Les ajustements positifs et
négatifs explicites sont également disponibles. Un emplacement contenant du
stock ne peut pas être désactivé.

Les prix d'achat/de vente du catalogue ont leur propre historique. Ils ne
remplacent pas le coût moyen de l'inventaire. Les réceptions sont l'historique
des coûts réellement acquis.

Marge brute (%) = (vente − coût) / vente × 100.
Majoration (%) = (vente − coût) / coût × 100.
Une base nulle affiche une valeur indéfinie, sans division par zéro. La
majoration du formulaire peut proposer un nouveau prix de vente ; la marge
est calculée séparément.

## Commandes, réceptions et retours

Les commandes suivent Brouillon → Commandé → Partiellement reçu → Reçu.
L'annulation d'une commande partielle annule son solde, sans enlever les
marchandises réellement reçues. Après envoi, les lignes sont figées ; utiliser
réceptions/retours pour les opérations ultérieures.

Les réceptions admettent plusieurs livraisons, des quantités partielles et un
coût réel net de remise par ligne. Une quantité zéro dans le dialogue reporte
cette ligne. La référence de réception est unique globalement, sans distinction
de casse. Répéter cette référence n'ajoute jamais une seconde fois du stock.

Les frais de transport imputables sont répartis par valeur nette commandée ou
par quantité, au choix du bon de commande. Si la valeur nette de toutes les
lignes est nulle, la quantité sert de repli. Les cents résiduels sont distribués
par les plus grands restes, puis par ordre de ligne. Une réception partielle
prend une part cumulative de l'allocation de sa ligne ; la dernière réception
prend le solde exact. Cela évite de compter plusieurs fois les frais.

Les prix de commande, remises, transport, taxes saisies et totaux sont en CAD.
La devise du fournisseur reste une information : aucune conversion automatique
n'est inventée. Saisir des montants CAD convertis et vérifiés si nécessaire.
Les taxes d'achat sont des montants saisis, pas des taxes automatiquement
appliquées ni des déterminations fiscales. Elles ne sont pas incorporées
automatiquement au coût du stock dans cette phase.

Les retours ont une référence, un motif, une réception source, une quantité,
un emplacement, un statut Brouillon/Envoyé/Avoir reçu et un montant d'avoir.
Seul le passage à Envoyé (ou directement Avoir reçu) déduit le stock. Le passage
ultérieur à Avoir reçu ne le déduit pas à nouveau. La quantité ne peut pas
excéder le reçu net des retours finalisés. Le crédit fournisseur est conservé
séparément de la valeur de stock sortie ; il ne crée pas d'écriture comptable.

## Réservations et interventions

La section Pièces et fournitures utilisées permet de chercher un produit,
filtrer les compatibilités vérifiées, choisir quantité et prix, justifier
facultativement un prix et saisir une remise totale de ligne. Les pièces
libres existantes restent disponibles et ne modifient pas automatiquement
l'inventaire.

Une compatibilité vérifiée exige constructeur, modèle, période, une source
renseignée et la confirmation de l'utilisateur. Aucune compatibilité n'est
inventée à partir d'une référence universelle, OEM, Xhorse ou Autel. Les
véhicules actuels ne contiennent pas de génération/motorisation : une
restriction sur ces champs reste non vérifiée. Le filtre peut être retiré
pour permettre toute sélection manuelle.

Enregistrer l'intervention avant une opération de stock. Réserver diminue le
disponible, sans modifier le physique. Consommer diminue le physique et libère
la réservation correspondante. Une double réservation ou consommation est
refusée. Annuler libère les réservations dans la même écriture que le nouvel
état, sans remettre en stock une pièce consommée. Le bouton de retour explicite
est nécessaire pour cette dernière.

Les prix, références et coûts sont copiés dans la ligne de l'intervention.
Le coût total consommé est conservé pour préserver les cents d'arrondi. Une
ligne réservée doit être libérée avant édition ; une ligne consommée ou une
intervention terminée conserve ses données monétaires. Les modifications du
catalogue n'altèrent pas les montants historiques. Les actions de retour ou
libération portent sur toute la ligne ; pour réserver/consommer partiellement,
séparer les quantités en plusieurs lignes avant les mouvements.

L'acteur reste vide tant que l'application n'a pas de compte utilisateur.
Chaque mouvement contient néanmoins UUID, horodatage, produit, emplacement,
quantité, type, référence du document et motif.

## Alertes, rapports et sauvegardes

Alertes : rupture, sous-minimum, réservation insuffisante et commandes en
retard. Elles apparaissent dans l'inventaire, le tableau de bord et le badge
Inventaire du menu. La liste à commander est exportable ; aucune commande
n'est envoyée automatiquement.

Les rapports comprennent valeur actuelle, ruptures, sous-minimum, mouvements,
achats reçus par fournisseur, consommation/retours par intervention, produits
les plus consommés, absence de mouvement et écarts de comptage. Filtres par
période, catégorie et fournisseur et export CSV sont disponibles. Les dates
filtrent événements et réceptions ; valorisation et soldes sont actuels,
pas une reconstitution comptable à une date historique. Les achats reçus sont
présentés nets de remise, transport inclus, avant taxes saisies. Les rapports
restent des fonctions indépendantes pour faciliter un futur rendu PDF.

Les sauvegardes JSON comprennent le module et les clients, véhicules et
rendez-vous nécessaires aux références d'intervention. Les réglages du garage
et le catalogue de services ne font pas partie de cette sauvegarde de module.
L'import valide les schémas et relations, fusionne les identifiants identiques
sans les dupliquer et refuse un identifiant existant dont les données
sont différentes. Aucun écrasement destructif n'est proposé.

Les quelques clés de l'import sont sauvegardées en mémoire puis restaurées
si une écriture échoue ; les tests couvrent notamment une erreur de quota en
milieu d'import. Cette compensation ne remplace pas une transaction de base
de données face à un arrêt brutal du navigateur pendant l'import.

## Préparation de l'API Laravel et MariaDB

Services actuels indépendants des pages : saveProduct, saveSupplier,
savePurchase, receivePurchase, saveSupplierReturn, adjustStock, adjustBy,
transferStock, interventionStock et saveInventoryIntervention. Les composants
pourront consommer des adaptateurs REST reprenant ces opérations.

Routes recommandées :

- `/api/products`, `/api/product-categories`, `/api/product-compatibilities`.
- `/api/suppliers`, `/api/purchase-orders` et leurs lignes.
- `/api/purchase-orders/{id}/receipts`, `/api/supplier-returns`.
- `/api/inventory/movements`, `/api/inventory/counts`, `/api/inventory/transfers`.
- `/api/interventions/{id}/reservations`, `/consumptions`, `/stock-returns`.
- `/api/inventory/reports` et `/api/inventory/backups`.

Tables recommandées : products, product_categories, product_compatibilities,
product_price_history, suppliers, purchase_orders, purchase_order_lines,
purchase_receipts, purchase_receipt_lines, supplier_returns, stock_locations,
stock_movements, intervention_part_snapshots et reservations. Utiliser UUID
et clés étrangères, index uniques pour SKU/références et clés d'idempotence,
DECIMAL pour les quantités et entiers pour les cents. Les opérations de stock
et la consommation des réservations devront utiliser des transactions SQL et
verrouillages des soldes concernés, avec un acteur authentifié.

`invoiceSource` fournit une copie des pièces, quantités, prix, remises,
main-d'œuvre, sous-totaux et configuration fiscale à examiner lors d'une future
transaction. Il n'émet pas de facture et ne calcule aucune TPS/TVQ. La future
facture devra figer sa propre configuration fiscale applicable à sa date.

## Limites actuelles et suite

Le stockage est local au navigateur : pas de transactions multiutilisateurs,
de synchronisation entre appareils, d'authentification ni d'audit infalsifiable.
Une modification manuelle de localStorage reste hors du contrôle de l'UI.
Les images consomment le quota local. Les codes de compatibilité dépendent des
sources saisies par l'utilisateur ; il n'existe aucun import de catalogue
constructeur automatique dans cette phase.

Les réceptions utilisent un emplacement par livraison ; créer plusieurs
réceptions pour plusieurs emplacements. Les retours en stock d'intervention
portent sur la ligne entière. Les rapports CSV et le JSON sont disponibles ;
PDF, valorisation historique comptable, conversion de devises, commandes
automatiques, paiement des fournisseurs et facturation restent à développer.
Priorité recommandée : API transactionnelle Laravel/MariaDB avec idempotence,
puis documents commerciaux et fiscalité par transaction.

## Validation

Exécuter `npm run build`, `npm run lint`, `npm test`.
Les tests métier couvrent produits, fournisseurs, commandes, réceptions
partielles/complètes, doublons, réservations, consommation, annulation,
retours, transferts, comptages, coût moyen, marge/majoration, instantanés,
migrations, sauvegardes et échecs d'écriture. Les tests React couvrent création
et édition de produit, fournisseur, commande/réception, rapports et FR/EN.

## Fichiers créés pour cette phase

- `src/features/products/InterventionProducts.tsx`
- `src/features/products/ProductsPage.tsx`
- `src/features/products/product-categories.seed.json`
- `src/features/products/product.compatibility.ts`
- `src/features/products/product.storage.test.ts`
- `src/features/products/product.storage.ts`
- `src/features/products/product.types.ts`
- `src/features/products/product.validation.ts`
- `src/features/suppliers/SuppliersPage.tsx`
- `src/features/suppliers/supplier.storage.ts`
- `src/features/suppliers/supplier.types.ts`
- `src/features/purchases/PurchasesPage.tsx`
- `src/features/purchases/purchase.service.ts`
- `src/features/inventory/CommerceUI.tsx`
- `src/features/inventory/InventoryAlerts.tsx`
- `src/features/inventory/InventoryPage.tsx`
- `src/features/inventory/QuantityField.tsx`
- `src/features/inventory/commerce-ui.test.tsx`
- `src/features/inventory/commerce.hooks.ts`
- `src/features/inventory/inventory.backup.ts`
- `src/features/inventory/inventory.math.ts`
- `src/features/inventory/inventory.reports.ts`
- `src/features/inventory/inventory.service.ts`
- `src/features/inventory/inventory.storage.ts`
- `src/features/inventory/inventory.test.ts`
- `src/features/inventory/inventory.types.ts`
- `src/features/inventory/invoice-source.ts`
- `src/app/i18n/locales/fr-CA/commerce.json`
- `src/app/i18n/locales/en-CA/commerce.json`
- `docs/inventory-management.md`

## Fichiers modifiés pour cette phase

- `src/app/router.tsx`
- `src/components/layout/AppLayout.tsx`
- `src/features/dashboard/DashboardPage.tsx`
- `src/features/interventions/InterventionsPage.tsx`
- `src/features/service/service.types.ts`
- `src/features/service/service.storage.ts`
- `src/features/settings/MoneyField.tsx`
- `src/app/i18n/locales/fr-CA/navigation.json`
- `src/app/i18n/locales/en-CA/navigation.json`
- `src/app/i18n/locales/fr-CA/service.json`
- `src/app/i18n/locales/en-CA/service.json`
