# Ariadne

Ariadne reconstitue un fil de transactions à partir d’une adresse publique, du contrat d’un token ERC‑20 ou d’un hash de transaction. Le serveur Rust sert l’interface française, les dossiers historiques et les requêtes vers Alchemy. Tous les éléments visuels sont inclus dans le binaire.

## Démarrer

Installer Rust stable avec Cargo et les outils de compilation natifs du système. Depuis le dépôt, exécuter

```sh
cargo run --locked
```

Ouvrir [Ariadne en local](http://127.0.0.1:8787). Le serveur écoute uniquement sur l’interface locale. Aucun compte, portefeuille connecté ou outil JavaScript n’est nécessaire pour ouvrir les archives.

### Explorer un incident

Le bouton **Cas réels** donne accès à trois sélections historiques sur Ethereum. Le fil s’ouvre sur les premières sorties du contrat. Les heures sont affichées dans le fuseau du navigateur.

| Dossier | Transactions | Parcours à examiner |
| --- | ---: | --- |
| [Ronin Bridge, 23 mars 2022](https://blocksec.com/blog/tracing-the-stolen-fund-of-the-ronin-bridge) | 20 | Ouvrir **Voir le parcours** pour suivre les 25,5 millions d’USDC répartis sur deux adresses, six échanges et les cinq retours en ETH. |
| [Bybit Safe, 21 février 2025](https://www.certik.com/blog/bybit-incident-technical-analysis) | 13 | Observer les quatre sorties sélectionnées du contrat multisignature, puis les premiers transferts vers d’autres adresses. |
| [Poly Network, 10 août 2021](https://www.chainalysis.com/blog/poly-network-hack-august-2021/) | 14 | Sélectionner **Liquidité** pour examiner le dépôt sur Curve et le retrait. Le bouton ⓘ définit la poche de liquidité au survol, au clavier ou au toucher. |

Les [données archivées et leur provenance](data/README.md) décrivent des mouvements sélectionnés. Les totaux ne représentent ni la perte nette d’un incident ni la valeur récupérée. **Cas réels** puis **Rechercher en direct** permet d’interroger la référence courante hors du dossier. Un exercice fictif distinct, accessible par le guide **?**, illustre une répartition de 100 USDC en deux branches de 50.

### Rechercher sur les réseaux

1. Créer une application dans le [tableau de bord Alchemy](https://dashboard.alchemy.com/) et activer les réseaux souhaités.
2. Dans **Clés API**, saisir une clé commune ou des clés par réseau. Une clé spécifique prime sur la clé commune. Seules des clés d’API de lecture sont utiles. Ne jamais saisir de clé privée, de phrase de récupération ou de secret de signature.
3. Sélectionner **Wallet**, **Transaction** ou **Token**, saisir la référence publique et choisir le réseau. **Tracer** interroge chaque réseau sélectionné. Une adresse contient 40 chiffres hexadécimaux après `0x` et un hash en contient 64.
4. Filtrer par réseau, actif, contrepartie, type d’opération ou période. Le bouton de téléchargement exporte en JSON les opérations visibles, les paramètres publics et les avertissements. Le bouton **Charger la suite** étend le fil.

La clé reste dans la mémoire de l’onglet et est transmise au serveur local pour chaque requête concernée. Le serveur appelle en HTTPS les domaines Alchemy prédéfinis et ne journalise pas les URL contenant les clés. Les clés sont effacées au rechargement. L’historique est temporaire. Les favoris sont enregistrés dans le stockage local du navigateur sans clé. Le service est conçu pour un poste local de confiance.

## Interpréter le fil

- Les [Transfers API et leurs limites](https://www.alchemy.com/docs/reference/alchemy-getassettransfers) servent aux cinq réseaux. L’historique couvre ETH ou POL et les tokens ERC‑20. Les mouvements internes sont recherchés sur Ethereum, Base et Polygon. Chaque page contient jusqu’à 16 transferts par direction et par réseau. Les curseurs Alchemy ont une [durée de validité limitée](https://www.alchemy.com/docs/reference/transfers-api-quickstart).
- Pour un hash, Ariadne lit la transaction, son reçu, le bloc, les journaux ERC‑20 et les [métadonnées des contrats](https://www.alchemy.com/docs/reference/alchemy-gettokenmetadata). La recherche des mouvements internes est limitée aux 1 000 premiers du bloc. Un échec de transaction ne génère pas de transfert. Les NFT et les appels sans valeur ne figurent pas dans un historique de transferts.
- Un actif est identifié par le réseau et l’adresse du contrat, ou par la monnaie native. Les quantités brutes restent des entiers en base 10. Les détails affichent toutes les décimales disponibles. Un symbole ou un pictogramme ne certifie pas l’identité d’un token.
- Les signatures Swap, Mint et Burn compatibles avec [Uniswap V2](https://github.com/Uniswap/v2-core/blob/master/contracts/interfaces/IUniswapV2Pair.sol) et [V3](https://github.com/Uniswap/v3-core/blob/main/contracts/interfaces/pool/IUniswapV3PoolEvents.sol) classent les opérations. Un protocole compatible peut émettre les mêmes signatures. Un libellé de protocole nécessite une adresse reconnue ou une annotation historique.
- Le rapprochement interchaînes prend en charge les événements [FundsDeposited et FilledRelay d’Across](https://github.com/across-protocol/contracts/blob/master/contracts/interfaces/V3SpokePoolInterface.sol) sur les [SpokePools référencés](https://legacy.docs.across.to/chains-and-contracts). Il compare réseaux, identifiant du dépôt, acteurs, actifs et quantités initiales. Le second reçu doit être accessible dans le fil ou dans les pages chargées du destinataire ou du déposant. Une arrivée absente du fil ne signifie pas que le transfert a échoué.

### Suivre un montant

**Suivre les fonds** et **Remonter à la source** explorent une étape à la fois sur un même réseau et pour un même actif. Le plafond de chaque piste est indépendant. Les pistes peuvent se recouper. Le chemin en haut de page permet de revenir en arrière.

**Parcours** affecte le montant aux premières sorties compatibles après réception, sur deux étapes. Chaque sortie consomme au plus le crédit encore disponible. Les crédits ultérieurs ne financent jamais les sorties antérieures. Le moteur regroupe plusieurs versements à un même intermédiaire et identifie les destinataires communs. Il explore la première page de la source et au plus six intermédiaires. Les résultats restent hypothétiques car les comptes peuvent détenir d’autres fonds. Aucune parité entre actifs différents n’est supposée. La vue dédiée de Ronin présente les deux unités séparément.

## Développement

```sh
cargo fmt --check
cargo test --locked
cargo clippy --locked --all-targets -- -D warnings
```

Les tests Rust incluent un serveur RPC de test local. Le test facultatif d’interface requiert Node.js, Playwright et Chromium. Libérer le port 8787 avant son lancement. Le script démarre et arrête lui-même le binaire de développement.

```sh
cargo build --locked
npm install --no-save --no-package-lock playwright-core
npx playwright-core install chromium
node tests/browser.cjs
```

Pour utiliser un Chromium déjà installé, définir `CHROMIUM_PATH` avec le chemin de son exécutable. Le test simule la requête nécessitant une clé.

Le registre des réseaux se trouve dans `src/domain.rs`, le client RPC dans `src/alchemy.rs`, le décodage dans `src/evm.rs` et la distribution entre branches dans `src/flow.rs`. L’ajout d’un réseau compatible EVM requiert aussi la prise en charge du fournisseur et la vérification des contrats de bridge. Un réseau non EVM nécessitera un adaptateur de données et un décodeur adaptés.

Les ressources embarquées comprennent la police [Inter](web/assets/Inter-LICENSE.txt) et des icônes de [Web3icons](web/assets/Web3icons-LICENSE.txt).
