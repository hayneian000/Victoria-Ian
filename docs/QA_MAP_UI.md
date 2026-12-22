# Map & UI visual audit — round 3 (21 Dec 2026)

> Round 5 update: Budapest/Habsburg borders, the global Vic2-style states
> audit, and the Iceland/Crimea unclickable fix are in
> `docs/STATES_AUDIT.md`; exclave/whitelist state is in
> `docs/QA_EXCLAVES.md`.

Ian asked: "Can you do a map check to make sure the borders and ui are clean
and nice as well?" This is that audit, with fixes applied, not just a report.
Reproduce with `node tools/map-audit.mjs` (local) or
`node tools/map-audit.mjs https://hayneian000.github.io/Victoria-Ian/` (live);
it writes 40 screenshots to `docs/qa/screenshots/map-audit-*.png`.

## Inspected

- **Regions (desktop 1600×1000, political):** world, Europe, Romania,
  Romania close-up, Balkans, Germany/Italy, Britain/Ireland, Iberia,
  Scandinavia, Russia, Ottoman/Middle East, North America, South America,
  Africa, South Asia, East Asia, Southeast Asia/Oceania.
- **Map modes:** political, culture, terrain, population, industry, military
  in each of Romania, Europe, world (18 shots).
- **Form factors:** laptop 1280×720 Europe; mobile 390×844 Romania/Europe/world;
  plus the responsive matrix in `docs/QA_REPORT_R3.md`.
- **Checks per shot:** border gaps/slivers, tint spill into water, nation vs
  province border hierarchy, labels inside provinces / collisions, capital
  stars and port/fort icons, army counters on the right provinces, river
  alignment (Danube/Prut/Rhine), relief obscuring borders, uncolonized
  styling, sea labels, toast/outliner/top-bar overlap, panel alignment.
- **Neighbour colour contrast (computed):** all 128 adjacent nation pairs
  (1836 owners, adjacency from game data) have CIE76 ΔE ≥ 25.7 — no
  indistinguishable neighbours. Closest pairs: AFG/RUS 25.7, IND/BUR 28.6,
  NLD/HAN 29.5, NLD/BEL 30.0, RUS/OTT 32.0.

## Defects found and fixed

1. **Coastal halo (worst defect).** The shaded-relief raster was not clipped
   to the landmass, so its bathymetry/shelf shading drew a wide greenish
   halo around every coast — Britain, Iberia, Scandinavia and the East
   Indies looked like tint spilling into the sea. Fix: relief `<image>` now
   carries `clip-path="url(#landClip)"` like the province layer. Before/after
   visible in `map-audit-britain-ireland.png` / `map-audit-seasia-oceania.png`
   (island blobs gone, coastlines crisp).
2. **Wallachia vs Ottoman teal.** WAL `#2a6e9e` against OTT `#0f8a8a` across
   the Danube read as one nation at Romania zoom despite ΔE 35 on paper
   (translucent tint over relief compresses it). WAL is now `#1f4e9c`, a
   deeper royal blue close to Romania's `#2456c8`; Dobruja/Ottoman teal is
   unmistakably separate.
3. **World-zoom army-counter clutter.** Every nation's counters rendered at
   world zoom, burying Europe/Africa under ~80 chips. At world zoom
   (k < 1.35) only the focus nation's counters (and armies in battle) show;
   Military mode still shows all. Region zoom and closer unchanged.
4. **Terrain hatch stripes.** The mountain/hill hatch pattern read as strong
   diagonal scanlines across Austria/Wallachia in political mode. Opacity
   roughly halved (mountains .5→.32, hills .28→.18; terrain mode .85→.55).
5. **Outliner rows clipped.** Army rows overflowed the outliner box
   ("Drobeta-Turnu Severin · 1 brig…" cut at the edge). Rows now wrap.
6. **Toast stacking/overlap.** Toasts capped at 3 (was 4), identical
   headlines dedupe and refresh their timer instead of stacking, desktop
   toasts sit above the map hint instead of covering it, and on mobile the
   outliner/history-watch hide while the bottom sheet is half/full so toasts
   no longer pile onto them.

## Historical border spot-checks (1836)

Verified correct: Wallachia/Moldavia principalities with Transylvania/Banat/
Bukovina Austrian, Bessarabia Russian, Dobruja Ottoman; German states
(Prussia incl. Posen/Rhineland, Bavaria, Saxony, Hanover, Württemberg);
pre-unification Italy (Sardinia-Piedmont incl. Genoa/Sardinia, Two Sicilies,
Papal States, Tuscany, Lombardy-Venetia Austrian); Ottoman Balkans (Serbia
and Greece independent, Montenegro separate); partitioned Poland (Warsaw
Russian, Krakow/Galicia Austrian, Posen Prussian); Belgium/Netherlands split;
Spain/Portugal; Britain/Ireland united; USA/Mexico/Texas (California, Santa
Fe, Phoenix, Salt Lake Mexican; Texas independent); Brazil and neighbours
(Bolivia with Antofagasta coast, Paraguay, Uruguay); Qing (incl. Hong Kong,
pre-1842) / Japan / British India with princely states separate; Egypt with
Khartoum/Sudan; South Africa (Cape British, Zulu separate).

Known approximations that remain (documented, not silently wrong):

- **Durban/Natal is British in 1836** — historically a trading post, then
  Boer Natalia (1838), annexed 1843. Kept for Zulu-war geography/balance.
- **Boer republics (TRV)** exist as one aggregate tag from 1836, incl.
  Pretoria/Johannesburg labels that postdate 1836 (noted in the nation
  briefing itself). Transvaal 1852 / OFS 1854 in reality.
- **Krakow Austrian** — Free City of Krakow until 1846.
- **Canada** includes HBC west (Vancouver, Edmonton, Prince George) as one
  tag; **Sapporo/Ezo** Japanese; **Algiers/Dakar** French (1830/colonial
  posts — broadly right, extent generous).
- **Province coverage:** some land has no province polygon (Arctic Russia
  coast, interior Australia/Canada/Africa) and shows parchment land-base —
  reads as uncolonized, which is the intent, but it is not clickable.
- Coarse provinces outside Europe mean borders like Argentina/Patagonia,
  Egypt/Sudan and Qing frontiers are schematic, not surveyed.

## Remaining visual rough edges (honest)

- Province labels at Romania close-up are small; capital labels carry the
  theatre. Deliberate density tradeoff, revisit if Ian wants bigger type.
- Europe at world zoom still has dense capital labels; collision layout
  drops most, majors remain.
- Relief raster is low-resolution at detail zoom (soft, not blocky).
- No sea-zone borders/labels beyond named seas/oceans (by design).
