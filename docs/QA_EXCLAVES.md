# QA — Province exclaves (round 4)

Ian: "too many provences have exclaves. can you fix this? a provence should
be continual unless an island."

## Audit (before)

Province shapes are merged real admin units (geoBoundaries / Natural Earth
admin-1) clipped by ghost-seed cells, so a province path is many touching
pieces. Counting **components that do not touch the main component**
(area > 0.8 map units): **108 of 325 provinces** had stray components.
Most were real islands/archipelagos (Manila/Philippines, Osaka/Japan,
Bergen fjords, Halifax, Santiago) or straits (Istanbul/Bosphorus,
Copenhagen/Jutland+islands, Cardiff/Anglesey, Genoa/Sardinia,
Marseille/Corsica). True land exclaves included Romanian-theatre pieces:
Iași fragment inside Roman, Huși fragment east of the Prut inside Russian
Ismail, Bistrița fragment inside Suceava, Niš fragments, plus
merged-admin fragments worldwide.

## Fix (in the pipeline, not the renderer)

`tools/build-mapgeo.mjs` now runs `repairExclaves()` after piece assignment,
before paths/borders are emitted, so borders and adjacency regenerate
consistently (`tools/build-adjacency.mjs` re-run: 709 shared-border pairs):

- Main component = the one containing the province centre (or nearest it,
  for coastal centres just offshore); never reassigned away.
- A stray component that touches another province and is either enclosed
  by it or small (≤12% of the province, ≤35% if same 1836 owner) is
  reassigned to the province it touches most. Moved pieces are marked so
  specks cannot ping-pong between rounds.
- Strait provinces `istanbul` and `copenhagen` are whitelisted in the
  pipeline (Bosphorus; Jutland + Danish islands).
- Large separated national territory and water-separated islands are kept
  and documented below — nation exclaves are legitimate; the rule is that
  each province's land pieces should not sit inside a neighbour.

Result: **80 components reassigned** (report: `docs/exclave-report.json`),
converged in one round. Examples: Huși→Ismail (east-of-Prut fragment now
Russian, as in 1836), Iași→Roman, Bistrița→Suceava, Niš→Kragujevac,
Bologna's Marche piece→Rome, Yekaterinburg's Siberian piece→Omsk,
Denver→Salt Lake. **88 provinces** still have separated pieces, all on the
documented island/strait/territory whitelist pinned in
`tests/round4-legibility.test.js` (component counts may only shrink).
Remaining small land fragments (e.g. one each in Niš, Oradea, Satu Mare,
Budapest, Varna, Sarajevo) touch no neighbour within tolerance — river/
lake-separated slivers, pinned so they cannot grow.

Adjacency re-audited by `tests/adjacency.test.js` + `tests/mapgeo.test.js`
(symmetric, reachable, Carpathian passes and Danube/Prut crossings intact,
no Moldavian enclaves east of the Prut; Leova point now Ismail/RUS after
Bender's cut-off southern piece joined Ismail — still Russian Bessarabia).
