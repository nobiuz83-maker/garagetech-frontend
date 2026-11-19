# ClientsService — correction TLS du build Docker

Date : 12 novembre 2026. **Build complet réussi avec vérification TLS conservée.** Aucun accès, changement de données, redémarrage ou changement réseau MariaDB n’a été effectué pendant cette correction.

## Cause et provenance des CA

L’image PHP possède les CA Debian standards. L’installation explicite de `ca-certificates` et la régénération de son bundle ne suffisent pas à valider GitHub dans cet environnement : le build sans bundle hôte reproduit `curl error 60`, « unable to get local issuer certificate ».

L’audit du bundle Ubuntu `/etc/ssl/certs/ca-certificates.crt` identifie exactement :

- **120 certificats** correspondant aux fichiers du paquet Ubuntu `ca-certificates` installé. Le contenu de ces fichiers est vérifié contre les sommes du manifeste dpkg du paquet.
- **1 CA locale**, issue de `/usr/local/share/ca-certificates/Zscaler.crt`, absente du jeu standard. Les fichiers `.crt` et `.cer` locaux examinés décrivent le même certificat.

CA locale : Zscaler Root CA, auto-signée, CA:TRUE ; signature vérifiée, validité du 2 février 2025 au 20 juin 2052. SHA-256 :

```text
B5:CA:18:B6:68:D1:D8:5B:51:E9:64:EE:06:40:7B:0D:88:E4:8D:F6:DA:AB:D5:9E:93:F5:B7:4C:29:22:99:97
```

Sa présence locale et son nom n’ont pas été considérés comme une preuve de provenance. Le premier audit l’a refusée et n’a créé aucun snapshot. **L’utilisateur a ensuite confirmé que l’administrateur avait vérifié sa provenance et cette empreinte.** Cette confirmation indépendante autorise son utilisation dans ce build ; elle ne vaut pas approbation de futures CA locales différentes. La documentation [Zscaler](https://help.zscaler.com/zia/adding-custom-certificate-application-specific-trusted-store) décrit la confiance applicative ; elle ne remplace pas cette confirmation administrative.

SHA-256 du bundle audité :
`d563a6c7e002f7ccef41c6129a5eb4b40de9e60ded246b97fb53c37210599d30`.

## Correction appliquée

- `vicartech-backend/Dockerfile` installe explicitement `ca-certificates` et OpenSSL, exécute `update-ca-certificates`, puis vérifie que le bundle standard existe.
- `vicartech-infrastructure/scripts/verify-host-ca.py` analyse uniquement des certificats PEM, vérifie les sources du paquet et refuse les certificats additionnels sans source locale et empreinte administrativement approuvée. Il contrôle la signature, la validité et CA:TRUE pour ces racines locales. Aucun contenu de clé privée ou autre texte arbitraire n’est accepté.
- L’audit crée une **copie figée** uniquement si tous les certificats sont acceptés. Le fichier est privé, mode 0600, extérieur aux projets ; l’original Ubuntu reste inchangé.
- `compose.build-trust.yaml` fournit cette copie par secret BuildKit et exige `COMPOSER_CA_BUNDLE_SHA256`.
- Chaque installation Composer vérifie ce SHA-256 avant utilisation. Ce paramètre participe aussi à l’invalidation du cache lorsque le bundle change ; les secrets BuildKit seuls n’invalident pas le cache selon leur contenu.
- Pendant cette seule commande de build, `COMPOSER_CAFILE`, `CURL_CA_BUNDLE`, `SSL_CERT_FILE` et `GIT_SSL_CAINFO` désignent le montage temporaire. Une requête HTTPS cURL vers `https://api.github.com` valide la chaîne et le nom avant Composer.
- Aucun `COPY` du bundle hôte et aucune installation de la racine Zscaler dans le runtime. Aucun réglage `sslVerify=false`, `disable-tls=true`, `secure-http=false` ou option cURL de désactivation TLS.

## Procédure de reconstruction

Après confirmation administrative indépendante de chaque CA locale, fournir son empreinte dans `ADMIN_CONFIRMED_CA_SHA256`. Ne pas recopier une empreinte issue du seul audit comme si elle constituait cette confirmation.

```bash
(
  set -eu
  cd /home/vitalie/Projects/vicartech-infrastructure
  : "${ADMIN_CONFIRMED_CA_SHA256:?Confirmation administrative de la CA requise}"
  verified_ca_directory="$(mktemp -d /tmp/vicartech-ca-audit.XXXXXX)"
  trap 'rm -f -- "$verified_ca_directory/bundle.pem"; rmdir -- "$verified_ca_directory"' EXIT
  python3 scripts/verify-host-ca.py \
    --approved-local-ca-sha256 "$ADMIN_CONFIRMED_CA_SHA256" \
    --output "$verified_ca_directory/bundle.pem"
  export COMPOSER_CA_BUNDLE="$verified_ca_directory/bundle.pem"
  export COMPOSER_CA_BUNDLE_SHA256="$(sha256sum "$COMPOSER_CA_BUNDLE" | cut -d ' ' -f 1)"
  sg docker -c 'docker compose --env-file .env.example -f compose.yaml -f compose.build-trust.yaml config --quiet'
  sg docker -c 'docker compose --env-file .env.example -f compose.yaml -f compose.build-trust.yaml build clients-service'
)

```

`sg docker` utilise l’appartenance existante au groupe Docker, sans modifier les droits système. Sur une session qui possède déjà ce groupe, les commandes Docker peuvent être exécutées directement. Le montage CA est optionnel dans un environnement utilisant uniquement des autorités standards reconnues.

## Résultats vérifiés

| Contrôle | Résultat |
| --- | --- |
| Audit sans approbation de la CA locale | Refus, code 2 ; aucun snapshot créé |
| Bundle contenant du texte PEM de clé privée | Refus |
| Audit après confirmation administrative | 121 certificats acceptés ; snapshot figé et SHA-256 vérifié |
| Compose avec montage et SHA-256 | Valide |
| Build avec CA Debian seules | Échec TLS GitHub reproduit ; aucune désactivation de TLS |
| Build avec snapshot audité approuvé | Réussi ; téléchargement Composer et précontrôle HTTPS GitHub exécutés |
| Image finale | `vicartech-clients-service:latest`, utilisateur www-data |
| Identifiant de l’image finale | `sha256:9d5972f16667b3588e34927c6a72a85ec01f0dec19692344e2e0b33051d83b30` |
| CA standards dans le runtime | Paquet Debian `20250419~deb12u2`, 148 certificats dans le bundle ; sommes des fichiers CA du paquet vérifiées |
| CA Zscaler dans le bundle final | Absente, contrôle par empreinte DER SHA-256 |
| Répertoire local des CA dans l’image | Aucun fichier ajouté |
| Snapshot, montage de secret et variables CA du build dans le runtime | Absents |
| Composer runtime | `disable-tls=false`, `secure-http=true`, aucun cafile hôte configuré |
| Exigences de plateforme Composer / Apache | Réussies / Syntax OK |

Ces contrôles sont effectués dans des conteneurs éphémères, sans réseau pour l’inspection de l’image. Le runtime n’hérite pas de la confiance TLS spécifique au build : tout futur appel externe de l’application passant par l’inspection Zscaler devra avoir sa propre configuration explicitement approuvée.

La [proposition réseau MariaDB](../../vicartech-infrastructure/proposals/phase4/host-database-access.md) reste séparée et non appliquée. Aucun service applicatif permanent n’est démarré dans ce travail. Aucun `.env`, mot de passe, migration ou dépendance applicative n’est modifié ; aucun commit ou push.
