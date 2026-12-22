# States audit — round 5 (21 Dec 2026)

Ian: "budapests boarders are ugly and weird. fix austria hungry" and then
"your map has weird territories, can you try to fix it by following this
map of the victoria 2 states map?" The Victoria 2 regions map was used as
a reference for state grouping and boundary logic only. No Paradox artwork
or data was traced or copied; all geometry is our own geoBoundaries +
Natural Earth pipeline (`tools/build-mapgeo.mjs`).

## What was actually wrong (measured, before)

The weird territories were mostly not the state definitions. They were
three pipeline defects:

1. **Border derivation matched shared edges by exact endpoints only.**
   Where two admin fabrics meet (geoBoundaries Romania/Serbia/Ukraine vs
   Natural Earth Hungary/Croatia/Poland/Slovakia), or where a split had
   subdivided one side, the same border failed to match and was emitted
   twice: once as the province pair and once as a `''` "frontier"
   segment, which the renderer draws as a heavy national border. Total
   spurious frontier length was **~15,700 map units** (Budapest alone
   69.9, Prague 49.0, Satu Mare 42.1, Timisoara 40.1, Zagreb 36.5,
   Lemberg 31.6, Pressburg 25.5, Oradea 23.5). City-county enclave holes
   (Debrecen, Miskolc, Pecs, Gyor...) and lake shores (Balaton) were also
   drawn as frontiers. Province borders inside the Austrian Empire were
   largely missing or dangling, with heavy lines in the wrong places.
   That is what Ian was seeing around Budapest.
2. **Split admin units were clipped by foreign seeds.** A multi-province
   admin unit was cut by the global Voronoi cells of every neighbouring
   seed that reached into it, carving wedges and slivers of outside
   provinces into the unit and leaving holes. Combined with an exclave
   repair that only recognised vertex-to-vertex touch (long straight
   shared edges with sparse vertices read as "separated"), this produced
   the pinned whitelist slivers from round 4.
3. **Mixed ring winding made land unclickable.** Province paths render
   `fill-rule:nonzero`. Overlapping pieces of one province with opposite
   winding cancel: Crimea (one big ring plus negative-winding raion
   pieces from overlapping geoBoundaries units) had winding sum 0 over
   most of the peninsula, so Simferopol and Kerch hit-tested to no
   province at all. 45 provinces had mixed winding. Iceland was worse:
   excluded from the admin fabric entirely, so it had no province
   polygon. Ian reported both: "ice land and crimea for somereason are
   unclickable".

Also: ghost-seed gaps put real territory in the wrong province (Dalmatia
in Ottoman/Montenegro provinces, Ljubljana/Carniola in Zagreb, Burgenland
in Vienna, Opole/Katowice in Prague/Warsaw instead of Prussian Silesia,
Quebec City in Montreal, Recife in Salvador, Jinan/Shandong in Beijing,
Kinshasa in Brazzaville, Merv/Turkmenistan in Herat).

## Pipeline fixes (`tools/build-mapgeo.mjs`)

- **Inside-only split:** a multi-province admin unit is split only among
  provinces with seeds inside it, with Voronoi cells recomputed within
  that set. Cells tile the plane, so no holes and no foreign wedges.
  County-whole assignment elsewhere is atlas-like; ghost seeds are the
  control for where a border runs.
- **Border derivation v2:** unmatched edges are classified by sampling
  both sides (other province / water / frontier / own interior), chunked
  and merged; duplicate pair lines are deduped by proximity and angle.
  Spurious frontier length fell from ~15,700 to 302.7 map units (the
  remainder is mostly real unmodelled coastline: Patagonia, northern
  Norway/Canada, Siberia).
- **Exclave repair touch is vertex-to-segment**, not vertex-to-vertex.
- **Winding normalization:** all outer rings emit positive, holes
  negative. Overlaps fill, true holes (enclaves, lakes) still cut out.
  Regression tests pin Iceland (Reykjavik/Akureyri -> copenhagen/DEN)
  and Crimea (Simferopol/Sevastopol/Kerch -> odessa/RUS) plus an
  interior-sample hit test for every province.
- **Iceland assigned to copenhagen** (Danish in 1836). A separate Iceland
  province would be cleaner but needs a new province definition
  (population, economy) beyond the state-grouping exception; reported to
  the coordinator.
- **Seed corrections** (1836 rationale in code comments): Habsburg batch
  (Budapest plain towns, Sopron/Eisenstadt, Ljubljana/Maribor/Celje to
  Graz, Zadar/Sibenik/Split/Dubrovnik/Kotor to Zagreb, Opava/Tesin to
  Prague, Opole/Katowice to Breslau, Trento/Bozen to Innsbruck,
  Mantua/Cremona to Milan, Kolomyia to Lemberg, Ruthenia towns to
  Pressburg) and global batch (Quebec City, Recife, Jinan/Shandong,
  Kinshasa/Brazzaville Congo split, Dubrovnik/Kotor inland seeds,
  Merv/Turkmenistan to Tehran).
- **Memory:** global per-seed Voronoi cells removed (~100 s and the
  memory peak), topology graph rebuilt as CSR typed arrays, stage inputs
  freed between phases. The build OOM-killed repeatedly under
  parallel-worker memory pressure before this.

## Habsburg result

Budapest is one contiguous province anchored on the Danube bend, both
banks, including the Hungarian plain towns and Backa; frontier length
69.9 -> 0. Pressburg covers Slovakia + Ruthenia, Graz covers
Styria/Carinthia/Carniola, Zagreb covers Croatia-Slavonia + Dalmatia
(Zadar to Kotor), Prague Bohemia/Moravia/Austrian Silesia, Lemberg
Galicia incl. Kolomyia, Innsbruck Tyrol incl. Trento, Milan Lombardy
incl. Mantua, Venice the Venetian mainland. The round-4 whitelist entries
for budapest, vienna, prague, oradea and satu_mare are removed; a test
now asserts every Austrian-owned province is one contiguous landmass
(real islands excepted: Dalmatian islands in zagreb, lagoon islands in
venice/trieste). Note the whitelist counter itself was wrong: it counted
hole rings (city enclaves, Balaton) as stray components. It now counts
positive outer rings only, with vertex-to-segment touch.

Nation name check: `AUS` is "Austrian Empire" with Ferdinand I, correct
for 1836; "Austria-Hungary" appears only in later-era flavour text.
One data issue for the coordinator: Krakow is Austrian-owned in 1836 but
was the Free City of Krakow (independent 1815-1846). Owner is nation
data, outside this worker's exception, so it is reported, not edited.

## State regrouping (`src/data.js`, grouping fields only)

242 states before and after (one merge, one split). States were already
all land-contiguous in the adjacency graph; a test now asserts it.
Renames make merged states say what they contain, Vic2-style:

| Province(s) | Before | After | Why |
|---|---|---|---|
| tanta | Delta | Lower Egypt | merged with cairo/alexandria, Vic2 Lower Egypt |
| hamburg | Hanover | Hamburg | free city split out (balances the merge) |
| edmonton, regina | Saskatchewan | Alberta-Saskatchewan | contains both |
| omaha | Nebraska | Iowa-Nebraska | contains both |
| seattle / portland | Puget Sound / Oregon Country | Washington / Oregon | Vic2 state names |
| zagreb | Croatia | Croatia-Slavonia | Dalmatia merged in, documented |
| st_petersburg | Ingria | North Russia | covers far more than Ingria |
| rio, sao_paulo | Brazil | Southeast Brazil | regional, Vic2-style |
| suez | Egypt | Sinai | peninsula + canal zone |
| prague | Bohemia | Bohemia-Moravia | Moravia + Austrian Silesia merged |
| graz | Styria | Styria-Carniola | Carinthia + Carniola merged |
| pressburg | Slovakia | Slovakia-Ruthenia | Ruthenia merged |
| innsbruck | Tyrol | Tyrol-Salzburg | Salzburg/Vorarlberg/South Tyrol merged |
| riga | Livonia | Livonia-Estonia | Estonia merged |
| mecca | Hejaz | Arabia | covers most of the peninsula |
| halifax | Nova Scotia | Atlantic Canada | Newfoundland/Labrador/NB/PEI merged |
| winnipeg | Red River | Rupert's Land | Hudson Bay watershed scale |
| denver | Colorado | Rocky Mountains | multi-territory |
| chicago | Illinois | Illinois-Indiana | Wisconsin also merged |
| detroit | Michigan | Michigan-Ohio | Ohio merged |
| boston | Massachusetts | New England | six-state merge |
| tokyo | Kanto | Kanto-Tohoku | Tohoku merged |
| osaka, kyoto | Kansai | Kansai-Chugoku | Kyushu/Shikoku merged into osaka |
| copenhagen | Zealand | Denmark | Jutland/Funen/Bornholm/Iceland merged |

Romania's fine subdivision (Wallachia 9, Moldavia 10, Transylvania 7...)
is unchanged; it is the flagship region and already Vic2-like.

## Remaining weird territories (honest list, ranked)

1. **Oceania is unmodelled.** No Australia/New Zealand/Pacific provinces
   at all (excluded admin fabric). Adding them is new-province data work,
   not geometry. Biggest single gap vs the Vic2 map.
2. **Island-empire provinces:** lisbon (Azores/Madeira/Cape Verde),
   seville (Canaries/Ceuta/Gibraltar), marseille (Corsica), genoa
   (Sardinia north), barcelona (Balearics), adana (Cyprus), izmir
   (Aegean islands + Crete), madras (Ceylon), osaka (Kyushu/Shikoku),
   manila and santiago archipelago/Patagonia sprawl. Owner-correct,
   shape-sprawling; splitting needs new provinces.
3. **Huge single provinces:** bergen (all western/northern Norway),
   st_petersburg (North Russia), irkutsk/omsk (Siberia), halifax
   (Atlantic Canada incl. Labrador), herat/tehran (Turkmenistan fringe),
   brazzaville/kinshasa (Congo basin), beijing (Zhili + Shanxi),
   tianjin (Shandong + coast), delhi, anchorage, prince_george.
   Vic2 splits these into several states; we have one province each.
4. **Coastal point misses** within ~0.3 map units (coast simplification):
   Split, Uzhhorod, Ajaccio, Tromso, Patras, Skopje, Veracruz, Belem,
   Hong Kong, Kuala Lumpur, Dar es Salaam, Zanzibar, Lagos, Maputo,
   Freetown. The province shape is right; the town point sits in the
   simplified sea.
5. **Ceuta** hit-tests to fez (enclave overlap in the fabric);
   `GEOMETRY_BLOCKED` already prevents a fez-seville land adjacency.

## Screenshots

Before/after, identical framing, in `docs/qa/screenshots/`:
`r5-habsburg-{before,after}-{budapest,hungary,realm}-{laptop,mobile}.png`
and `r5-states-{before,after}-{world,europe,north-america,asia,africa}.png`
plus `-stateborders` variants (screenshot-only state colouring, not
shipped render code; there is no state map mode).
