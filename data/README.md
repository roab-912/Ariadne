# Provenance des dossiers

[Cette archive](cases.json) regroupe 47 transactions Ethereum publiques. Les montants, adresses, blocs, positions, heures et frais proviennent des historiques de transactions, des transferts de tokens et des appels internes de [Blockscout Ethereum](https://eth.blockscout.com/). Les références de contexte proviennent des analyses liées à chaque dossier. Les noms et les types d’opérations sont des annotations de ces extraits. Les données restent disponibles hors ligne.

**Pour contrôler une opération**, ouvrir la carte puis le lien **Explorateur**. Le champ `hash` identifie la transaction. `caller` et `target` décrivent l’appel principal. Les champs `from` et `to` de chaque mouvement décrivent le transfert réel. Ils peuvent différer de l’appel principal. Les identifiants `moves[].id` sont des clés locales de dédoublonnage. Chaque `raw` est une quantité entière, à diviser par 10 à la puissance `decimals`. `time` est l’horodatage Unix du bloc, en secondes.

## Ronin Bridge

L’extrait suit la période comprise entre les blocs 14 442 835 et 14 443 013 du 23 mars 2022. Le contexte est décrit par [BlockSec](https://blocksec.com/blog/tracing-the-stolen-fund-of-the-ronin-bridge) et [Ronin](https://blog.roninchain.com/p/the-ronin-bridge-is-open-). La date du fil correspond aux transactions, antérieures à l’annonce publique.

- [Retrait de 173 600 ETH](https://etherscan.io/tx/0xc28fad5e8d5e0ce6a2eaf67b6687be5d58113e16be590824d6cfa1a94467d0b7) et [retrait de 25 500 000 USDC](https://etherscan.io/tx/0xed2c72ef1a552ddaec6dd1f5cddf0b59a8f37f82bdda5257d9c7c37db7bb9b08).
- Deux envois d’un ETH et cinq transferts d’USDC alimentent deux adresses. L’une [reçoit 11 millions d’USDC](https://etherscan.io/address/0xe708f17240732bbfa1baa8513f66b665fbc7ce10#tokentxns), l’autre [14,5 millions](https://etherscan.io/address/0x665660f65e94454a64b96693a67a41d440155617#tokentxns).
- Pour les six swaps, l’archive associe la sortie d’USDC au versement interne d’ETH dans la même transaction, par exemple [via 1inch](https://etherscan.io/tx/0x7f7a65ee49c3c390d77fa5852280c75d6b4a345f1d8102b43aa6073fafa5cbb0) et [via Uniswap](https://etherscan.io/tx/0xbe0a102e13ce64035bb5d48f040b44e78cd972a7afa723504681aca3b23b64f4). Les échanges intermédiaires entre pools sont omis.
- Cinq transferts ramènent au total 8 564,680189130746195534 ETH sur [l’adresse initiale](https://etherscan.io/address/0x098b716b8aaf21512996dc57eb0615e2383e2f96). Ce total est la somme des retours observés. Les deux adresses disposaient aussi d’ETH pour les frais.

## Bybit Safe

Les blocs 21 895 251 à 21 895 708 illustrent les premiers mouvements du 21 février 2025, sur la base de [l’analyse CertiK](https://www.certik.com/blog/bybit-incident-technical-analysis). La sélection commence par la [sortie interne de 401 346,768858404671846374 ETH](https://etherscan.io/tx/0xb61413c495fdad6114a7aa863a00b2e3c28945979a10885b12b30316ea9f072c), ainsi que les transferts de [mETH](https://etherscan.io/tx/0xbcf316f5835362b7f1586215173cc8b294f5499c60c029a3de6318bf25ca7b20), [stETH](https://etherscan.io/tx/0xa284a1bc4c7e0379c924c73fcea1067068635507254b03ebbbd3f4e222c1fae0) et [cmETH](https://etherscan.io/tx/0x847b8403e8a4816a4de1e63db321705cdb6f998fb01ab58f653b863fda988647). Les sorties suivantes sont filtrées par adresse du contrat de token et par expéditeur, hors valeurs nulles.

## Poly Network

Les blocs 12 996 671 à 12 998 065 couvrent une partie d’Ethereum le 10 août 2021. [Chainalysis](https://www.chainalysis.com/blog/poly-network-hack-august-2021/) décrit les autres réseaux concernés et les restitutions ultérieures. L’archive inclut les premières sorties du contrat, dont [celle en USDC](https://etherscan.io/tx/0x5a8b2152ec7d5538030b53347ac82e263c58fe7455695543055a2356f3ad4998), puis [l’apport à Curve 3pool](https://etherscan.io/tx/0xbc54deb446c8daa623611c062e2e49f374ef3a04ddb2a8f4b788c9e54eb14485), un transfert de 13,37 ETH, [le retrait en DAI](https://etherscan.io/tx/0x2465d4cf19d3bf557ea5eec8d57b1ad75c8378e68ba242139e7e186bf463c1a1) et la conversion de WETH en ETH.

Aucune de ces sélections ne permet d’attribuer l’ensemble des adresses impliquées à une seule personne, ni de déduire une perte définitive.
