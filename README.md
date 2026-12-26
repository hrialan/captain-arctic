# Où est Captain Arctic ?

Une page pour suivre [Captain Arctic](https://selar.cc/fr/pages/the-ship), voilier solaire d’expédition polaire : position, route, météo et lumière à bord. Site indépendant, à ne pas utiliser pour la navigation.

**Site : https://hrialan.github.io/captain-arctic/**

## Fonctionnement

1. Toutes les 3 heures, GitHub Actions lance `collector/collect.mjs`.
2. Le script lit les positions AIS publiques d’Open Waters AIS et de BarentsWatch, écarte les points aberrants et complète `track.json` sur la branche `data`.
3. La page (`docs/`, servie par GitHub Pages) lit ce fichier. Le navigateur du visiteur demande la météo à Open-Meteo.

La position estimée, le trajet jusqu’à Tromsø et le journal de bord sont calculés dans `docs/voyage.js`. Le trajet futur est une supposition.

La météo est récupérée une seule fois par la collecte (`collector/weather.mjs`, fichier `weather.json`) et servie à tous les visiteurs. Si cette copie manque ou date de plus de 12 h, la page interroge Open-Meteo directement.

La branche `data` contient l’historique du voyage : ne pas la supprimer.

## Installation

- **Pages** : Settings > Pages > Deploy from a branch > `main`, dossier `/docs`.
- **BarentsWatch** (Norvège et Svalbard) : créer un « AIS client » sur [barentswatch.no/minside](https://www.barentswatch.no/minside/), puis ajouter les secrets `BARENTSWATCH_CLIENT_ID` et `BARENTSWATCH_CLIENT_SECRET` dans Settings > Secrets and variables > Actions. Sans eux, seul Open Waters est utilisé.

## Développement

```sh
node --test collector/*.test.mjs
python3 -m http.server -d docs 8000
```

Les dates d’expédition se modifient dans `docs/data/expeditions.json`.

## Données et licences

Positions : [Open Waters AIS](https://openwaters.io/ais/) (usage non commercial) et contributeurs [AISHub](https://www.aishub.net) ; data delivered by [BarentsWatch](https://www.barentswatch.no) (NLOD). Météo : [Open-Meteo](https://open-meteo.com/) (CC BY 4.0). Indice Kp : NOAA SWPC. Terres, glaciers et profondeurs : Natural Earth (relief simplifié, uniforme au-delà de 84,4° nord). Carte : MapLibre GL JS. Police : Familjen Grotesk (OFL).
