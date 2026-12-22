# Flags

Every nation in `src/data.js` has a historically researched flag. Before this
pass `FLAGS` in `src/ui.js` had ~40 entries, several under ids that never
matched the data (`DNK`, `QNG`, `SUI`, `PER2`), so roughly half the nations
fell back to a plain color chip. Now: 69 ids audited, 68 flags drawn, and the
only chip left is `UNC` (Uncolonized Lands, not a state) plus unknown ids.
`tests/flags.test.js` enumerates the ids from `data.js` and asserts 100%
coverage, so a future nation cannot ship flagless.

## How it works

- `flagHtml(id, w = 22, year)` in `src/ui.js`. Year defaults to the current
  game year (`G.state.date.y`), else 1836. Nation-select cards pin 1836; the
  top bar passes the live year. Any future surface (diplomacy, outliner,
  war/peace) can call `flagHtml(id, w)` and get the era-correct flag for free.
- All designs are original inline SVG on a fixed 60x40 viewBox, muted
  period-atlas palette, thin dark border. No copied assets. Charges (eagles,
  aurochs, lion, elephant, dragon, peacock) are simplified silhouettes meant
  to read at 22px, not heraldic plates.
- Inscriptions and monograms are omitted rather than faked as pseudo-text
  (Taiping and Mahdist banners, Afghan and Sokoto standards, Madagascar's
  "R", Ethiopia's 1897 monogram, Brazil's motto band text).
- Where a nation genuinely had no national flag in era, the flag shown is its
  documented royal/state/colonial ensign or ruling-house banner. Those cases
  are marked **choice** in the table: PRI (aggregate of princely states),
  TRV (aggregate of Boer republics), ZUL (royal shield standard), TPG
  (commander banner), KOR before 1883 (royal standard), JPN before 1870
  (Tokugawa naval ensign), RUS before 1858 (imperial standard), BUL and ALB
  before independence (revolutionary / Kastrioti banner), GER and ITA and ROM
  before formation (the design they actually adopted, or the 1848 colors).
- Plain banners are drawn plain because they were plain: Morocco (green
  pentagram only from 1915), Mahdist Sudan (black banner of the Khalifa),
  Vietnam (yellow imperial banner). An inset border line keeps them reading
  as flags at 22px; they are not color chips.

## Romania path (flagship)

- **WAL 1836**: the 1834 state flag approved under Alexandru II Ghica:
  horizontal red (double width) / blue / yellow, eight white stars on the red
  band and seven on the yellow for the districts, gold eagle in the blue
  band. Around 1840 the bands equalize to red/yellow/blue with the eagle on a
  shield. In 1848 only, the revolutionary vertical blue/yellow/red with the
  eagle. (The old code showed a generic 1848-style tricolor in 1836.)
- **MOL 1836**: the 1834 state flag approved for Mihail Sturdza: blue field,
  red corner cantons with white eight-pointed stars, gold aurochs head with
  star between the horns. From 1849 the corner stars are gold and the head
  sits on a blue shield. (The old code showed a horizontal tricolor.)
- **ROM**: horizontal tricolor 1859-1866 (blue on top to 1862, red on top
  1862-1866), vertical blue/yellow/red from the Assembly decision of
  26 March 1867. Arms belonged on army/princely flags only, so the civil
  tricolor is plain.

## Audit table

1836 design is what nation select shows. "Era changes" lists what the code
switches on year; unlisted regime changes kept the same flag (France
1848/1852/1870 is the classic case).

| Id | Nation | 1836 flag | Era changes in code | Simplification / choice | Source |
|---|---|---|---|---|---|
| GBR | United Kingdom | Union Jack (1801): St George over St Andrew and St Patrick saltires | none | Saltire counterchange omitted | en.wikipedia.org/wiki/Union_Jack |
| FRA | France | Vertical blue/white/red tricolor (restored 1830) | none; same through 1848, 1852, 1870 | - | en.wikipedia.org/wiki/List_of_French_flags |
| PRU | Prussia | Merchant flag 1823: black/white/black 1:4:1, crowned eagle toward hoist | none | Eagle simplified | en.m.wikipedia.org/wiki/Flag_of_Prussia |
| AUS | Austrian Empire | Habsburg black over gold, double eagle counterchanged | none (civil colors to 1918) | Eagle simplified | en.wikipedia.org/wiki/Flag_of_the_Habsburg_monarchy |
| RUS | Russian Empire | **Choice**: gold imperial standard, black double eagle (white-blue-red was the merchant/civil ensign) | 1858 black/gold/white state flag; 1896 white/blue/red sole national flag | Eagle simplified | en.wikipedia.org/wiki/Black-yellow-white_flag_of_the_Russian_Empire |
| OTT | Ottoman Empire | Red, white crescent and eight-pointed star | 1844 star becomes five-pointed | - | en.wikipedia.org/wiki/List_of_Eritrean_flags (Ottoman table) |
| SPA | Spain | Red/gold/red 1:2:1 (1785 design), shield toward hoist | none | Shield quartered red/gold only | en.wikipedia.org/wiki/Flags_of_Europe |
| POR | Portugal | Liberal flag 1830: blue hoist third, white fly, crowned shield on the division | none | No armillary sphere (removed 1830); shield simplified | fahnenversand.de/fotw/flags/pt_1830.html |
| NLD | Netherlands | Red/white/blue horizontal | none | - | en.wikipedia.org/wiki/Flags_of_Europe |
| BEL | Belgium | Vertical black/gold/red (1831) | none | - | en.wikipedia.org/wiki/Flags_of_Europe |
| SWE | Sweden-Norway | Blue, gold Nordic cross | 1844 union mark in canton | Union mark simplified to quartered canton | en.wikipedia.org/wiki/Union_badge_of_Norway_and_Sweden |
| DEN | Denmark | Dannebrog: red, white Nordic cross | none | - | en.wikipedia.org/wiki/Nordic_Cross_flag |
| SWI | Switzerland | White Greek cross on red | none (dimensions fixed 1889) | - | en.wikipedia.org/wiki/Flags_of_Europe |
| SAR | Sardinia-Piedmont | Blue, white canton with red cross (1816) | 1848 Italian tricolor, Savoy shield | Canton combination simplified | ipfs.io mirror of List_of_Italian_flags |
| SIC | Two Sicilies | White, crowned Bourbon arms | none (1848-49 border variant skipped) | Arms as quartered shield | heraldica.org/topics/national/italy2.htm |
| PAP | Papal States | Gold/white vertical (1808), crossed keys and tiara | none | Keys/tiara simplified | ipfs.io mirror of List_of_Italian_flags |
| TUS | Tuscany | Red/white/red, Habsburg-Lorraine shield | none | Shield as red bend on gold | en.wikipedia.org/wiki/Flag_of_Tuscany |
| BAV | Bavaria | White/blue Wittelsbach lozenges | none | - | flagglobe.com/germany |
| SAX | Saxony | White over green (state colors 1815) | none | Civil bicolor; arms version skipped | flagglobe.com/germany |
| HAN | Hanover | Red banner, white Saxon steed (personal union era) | 1837 yellow over white with horse shield | Horse simplified | fotw.info/flags/de-ha_kd.html |
| WUR | Wurttemberg | Black over red | none | Civil bicolor | flagglobe.com/germany |
| GRE | Greece | Nine blue/white stripes, blue canton white cross (1822 ensign) | 1863 crown in canton | Striped ensign used throughout; land flag was plain cross on blue | en.wikipedia.org/wiki/Greek_flag |
| SRB | Serbia | Red/blue/white, arms on blue band, four stars on red (1839 form shown from 1836) | 1878 stars removed; 1882 kingdom crown | Arms shield with eagle simplified | en.wikipedia.org/wiki/Flag_of_Serbia |
| MNE | Montenegro | Krstas-barjak: red, white cross pattee, white border | none (1905 tricolor is post-game) | War-flag tradition used throughout | en.wikipedia.org/wiki/Flag_of_Montenegro |
| WAL | Wallachia | 1834 state flag, see Romania path | c.1840 equal bands eagle shield; 1848 vertical tricolor (that year only) | Eagle simplified | fotw ro-wall; en.wikipedia.org/wiki/History_of_the_flags_of_Romania |
| MOL | Moldavia | 1834 state flag, see Romania path | 1849 gold corner stars, shield | Aurochs simplified | fotw.info/flags/ro-mol34.html |
| EGY | Egypt | Red, white crescent, seven-pointed star | 1844 five-pointed; 1867 three crescents; 1882 single crescent | Three-crescent reading of 1867-81 | countryspec.com/country/egypt/flag |
| USA | United States | 13 stripes, blue canton, 24 stars | Star count grows by admission year (25 from Jul 1836 shown from 1837 band; 34 in 1861, 44 in 1890, 45 in 1896) | Exact star count, tiny stars | en.wikipedia.org/wiki/Timeline_of_the_flag_of_the_United_States |
| MEX | Mexico | Green/white/red vertical, eagle on cactus (1823) | none | Serpent detail omitted | britannica.com/print/article/1355081 |
| TEX | Republic of Texas | Burnet flag: azure, gold star (Dec 1836) | 1839 Lone Star flag | - | en.wikipedia.org/wiki/Texas_flag |
| BRA | Empire of Brazil | Green, gold lozenge, imperial arms | 1889 republic: blue disc, white band, stars | Arms and motto simplified | emblemamundi.com/southamerica/brazil |
| ARG | Argentine Confederation | Sky/white/sky, Sun of May (1818) | none | Sun simplified | emblemamundi.com/southamerica |
| CHL | Chile | Blue canton white star, white over red (1817) | none | - | emblemamundi.com/southamerica |
| PER | Peru | Red/white/red vertical, arms center (1825) | none | Arms simplified | emblemamundi.com/southamerica |
| BOL | Bolivia | Yellow/red/green, arms center (1831 form) | 1851 reordered red/yellow/green | Arms simplified | countryspec.com/country/bolivia/flag |
| PRY | Paraguay | Red/white/blue, arms center | none | Obverse only; reverse differs | emblemamundi.com/southamerica |
| URY | Uruguay | Nine white/blue stripes, Sun of May canton (1830) | none | Sun simplified | emblemamundi.com/southamerica |
| COL | New Granada | Vertical red/blue/yellow (1834 law) | 1861 horizontal yellow (double)/blue/red | - | geographyworlds.com/blog/flag-of-colombia-meaning-history |
| VEN | Venezuela | Yellow/blue/red, arms canton | 1859 seven stars arc | Arms simplified | wikibanderas.com Gran Colombia article |
| ECU | Ecuador | Yellow/blue/red plain (arms removed 1835) | 1845 white/blue/white with stars; 1860 tricolor restored with shield | Shield from 1860 anticipates 1900 official arms, to differ from COL | en.m.wikipedia.org/wiki/Flag_of_Ecuador |
| CAM | Central America | Blue/white/blue, federation arms (1823) | none | Mountains/sun arms simplified | countries.bigworldlist.com North America flags |
| CAN | British North America | Red Ensign, Union canton | 1868 shield in fly | Shield simplified | countries.bigworldlist.com North America flags |
| HAI | Haiti | Blue over red, arms on white panel | none | Palm/cannons simplified | en.wikipedia.org/wiki/Flag_of_Haiti |
| CSA | Confederate States | Stars and Bars (1861 form shown pre-1861), circle of stars | 1863 Stainless Banner; 1865 red fly bar | 11 stars in circle | en.wikipedia.org/wiki/History_of_the_flags_of_the_United_States |
| QIN | Qing China | Yellow imperial banner, dragon and red pearl | none (rectangular civil dragon flag 1862/1890 same motif) | Dragon simplified | fiav.org ICV23-14 dragons paper |
| JPN | Tokugawa Japan | **Choice**: Tokugawa naval ensign, white/black/white vertical (hinomaru unofficial before 1854/1870) | 1870 hinomaru | - | en.wikipedia.org/wiki/List_of_Japanese_flags |
| IND | British India | East India Company stripes, Union canton | 1858 Red Ensign with Star of India badge | Badge date approximate (1863 proposals, civil ensign 1880) | en.wikipedia.org/wiki/Flags_used_during_the_British_Raj |
| PRI | Indian Princely States | **Choice**: maroon banner, gold sun disc. No single flag existed; each state flew its own | none | Representative princely (Mewar-style sun) banner, not a national flag | en.wikipedia.org/wiki/Historical_Indian_flags |
| SIA | Siam | Red, white elephant in chakra ring | 1855 elephant alone (official) | Elephant simplified | recordatlas.org/flags/thailand-flags |
| IRN | Persia | White, gold lion and sun | c.1886 green/white/red tricolor with lion-sun | Date approximate; lion simplified | edgepedia.org/flag-of-afghanistan (regional survey) |
| AFG | Afghanistan | Green banner, white mihrab-arch emblem | 1880 black standard, same emblem | Inscription omitted | edgepedia.org/flag-of-afghanistan |
| KOR | Joseon Korea | **Choice**: red royal standard, taegeuk and trigrams (no national flag before 1883) | 1883 white taegeukgi | Trigrams simplified | teaching-korea.co.uk/object/the-taegeukgi |
| VIE | Vietnam | Yellow imperial banner, red inset border | none | Plain banner; later characters omitted | en.wikipedia.org/wiki/List_of_flags_of_Vietnam |
| BUR | Burma | White, peacock with fanned tail | none | Peacock simplified | crwflags.com/Fotw/flags/mm-hist.html |
| TPG | Taiping Heavenly Kingdom | **Choice**: yellow commander banner, red border and seal diamond. No national flag existed | none | Inscription omitted | local.fotw.info/flags/cn^thka.html |
| ETH | Ethiopia | Red/gold/red bands, green lion (Yohannes-era banner form) | 1897 red/gold/green (Menelik) | Lion kept in place of 1897 monogram | en.m.wikipedia.org/wiki/Flag_of_Ethiopia |
| ZUL | Zulu Kingdom | **Choice**: royal Nguni shield standard, black shield white patches on ochre | none | No national flag existed; shield is the documented standard | en.wikipedia.org/wiki/Flag_of_South_Africa (historical) |
| TRV | Boer Republics | **Choice** aggregate: Natalia flag 1839 (red/blue, white triangle) | 1857 Transvaal Vierkleur | Aggregate of republics | en.wikipedia.org/wiki/List_of_South_African_flags |
| MOR | Morocco | Plain deep-red Alaouite banner | none (pentagram 1915, post-game) | Plain by design | edgepedia.org/flags-of-africa |
| SOK | Sokoto Caliphate | Deep green banner, white crescent and star | none | Jihad banners bore inscriptions; omitted | en.wikipedia.org/wiki/Flag_of_Sudan (banner tradition) |
| LBR | Liberia | Colony flag 1827: stripes, blue canton white cross | 1847 independence flag: 11 stripes, white star | - | en.wikipedia.org/wiki/Flag_of_Liberia |
| MAD | Madagascar | White over red (Radama I, 1810), crown | none | Royal monogram omitted | fotw.info/flags/mg_early.html |
| MAH | Mahdist Sudan | Plain black banner of the Khalifa | none | Inscription omitted; plain by design | en.wikipedia.org/wiki/Mahdist_Sudan |
| ROM | Romania (formable) | Horizontal blue/gold/red (1859 form) | 1862 red-top horizontal; 1867 vertical | See Romania path | en.wikipedia.org/wiki/Flags_of_Romania |
| GER | Germany (formable) | Black/red/gold (1848 colors) | 1867 black/white/red (NGF, kept 1871) | Pre-formation display uses 1848 colors | en.wikipedia.org/wiki/Flag_of_the_German_Empire |
| ITA | Italy (formable) | Green/white/red, Savoy shield | 1861 crowned shield (kingdom) | Shield simplified | ipfs.io mirror of List_of_Italian_flags |
| BUL | Bulgaria (formable) | **Choice**: green revolutionary banner, gold lion | 1879 white/green/red | Lion simplified | flaglog.com/1867 |
| ALB | Albania (formable) | **Choice**: red, black double eagle (Kastrioti/Skanderbeg banner; state symbol 1912) | none | Eagle simplified | mdpi.com/2313-5778/7/3/54 |

## Known simplifications

- Union Jack saltires are not counterchanged; canton Union Jacks reuse the
  same drawing.
- Coats of arms are reduced to a shield plus one charge. At 22px the field
  and main charge carry recognition; the shield detail is for card size.
- USA stars are exact in count but drawn as a grid of tiny stars, not the
  historical row arrangements. The 25th star (Arkansas, 4 July 1836) enters
  with the 1837 band.
- Serbia shows the 1839 arms-and-stars form from 1836 (the 1835 Sretenje and
  firman flags were months-long episodes).
- Persia's tricolor switch (c.1886) and British India's badge (1858) are
  approximate dates for gradual adoptions.
- Ecuador carries a shield from 1860 to stay distinct from Colombia; the
  arms were only made official on the flag in 1900.

Contact sheet: `docs/qa/screenshots/flags-contact-sheet.png` (all 68 at
1836, 96px + 22px, plus 40 era variants). Nation select:
`docs/qa/screenshots/flags-nation-select.png`.
