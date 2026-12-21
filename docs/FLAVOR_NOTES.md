# Flavor fact-check notes — data.js / events.js (Dec 20, 2026)

Sample-check of existing flavor claims against sources (see SOURCES.md).
This file is a report only; coordinator applies fixes. Nothing here was
edited in data.js/events.js by the flavor pass.

Overall verdict: the existing Romanian flavor is unusually good — correct
diacritics in most places, Old Style dates mostly right, divergence-aware
phrasing already present in events.js. Errors found are mostly 1836
start-state leaders/capitals and a handful of etymology/legend labels.

## Verified claims (sample)

- data.js bucharest/craiova/ploiesti: Craiova under Austrian rule 1718-39;
  Ploiești oil seeps pre-industry; Bucharest vs Iași rivalry. Correct.
- data.js giurgiu/braila: Danube fortresses returned 1829 (Treaty of
  Adrianople). Correct.
- data.js focsani: two towns across the Milcov under separate princes.
  Correct; joint Central Commission sat there 1859-62.
- data.js iasi: Russian occupation 1828-34. Correct.
- data.js brasov/sibiu/cluj/timisoara: Șchei outside the walls; Astra at
  Sibiu; Timișoara retaken 1716. Correct.
- data.js cernauti: Bukovina annexed 1775, university 1875. Correct.
- data.js alba_iulia: Mihai Viteazul 1600, 1918 assembly. Correct
  (see legend note below on what "united" meant in 1600).
- data.js arad: thirteen generals executed 1849. Correct.
- data.js bistrita: Saxon town, Tihuța/Borgo pass, Stoker borrowing.
  Correct.
- data.js satu_mare: Peace of Szatmár 1711. Correct.
- data.js chisinau/ismail/bender: Bessarabia 1812; Ismail 1790 and 1812;
  Charles XII at Bender after Poltava. Correct (Charles camped at
  Varnitsa near Bender; "hosted" is acceptable shorthand).
- data.js constanta/tulcea: Ovid's Tomis; Dobruja acquired 1878. Correct.
- data.js USA provinces: slavery legal in DC in 1836; Chicago incorporated
  1837; Charleston/lowcountry enslaved majority. Correct.
- events.js wal_organic_statutes: Regulamentul Organic 1831 (Wallachia) /
  1832 (Moldavia), boyar assembly, clacă. Correct.
- events.js danube_grain_boom: Adrianople 1829 freed Danube trade;
  Brăila/Galați granaries; porumb/mămăligă. Correct.
- events.js wal_1848_revolution: Islaz Proclamation 9 June 1848 (Old
  Style), Fuad Pasha intervention. Correct; flag Old Style in text.
- events.js blaj_assembly_1848: three privileged nations, Field of
  Liberty May 1848, Avram Iancu in the Apuseni. Correct; "40,000" is the
  high traditional estimate (30,000-40,000) — acceptable if hedged.
- events.js paris_convention_bessarabia: southern Bessarabia/Budjak
  retroceded 1856, Paris Convention 1858, Focșani commission. Correct.
- events.js cuza_double_election: 5 and 24 January 1859 (Old Style),
  loophole reading. Correct.
- events.js cuza_secularization / land_reform_1864: roughly a quarter of
  arable land dedicated; ~2M hectares to ~half a million families;
  redemption over 15 years; coup of 2 May 1864 (Old Style). Correct in
  round numbers.
- events.js cuza_education_law: Iași university 1860, Bucharest 1864,
  Latin alphabet replacing Cyrillic in the 1860s. Correct (alphabet
  transition was gradual, 1860-62, not a single decree).
- events.js constitution_1866 / jewish_emancipation_question: Belgian
  model, censitary colleges, Article 7 Christians-only citizenship.
  Correct.
- events.js strousberg_railway_scandal: Roman-Vârciorova concession,
  1871 collapse, Bismarck pressure for bondholders. Correct.
- events.js independence_war_1877 / grivita / berlin / kingdom_1881:
  9 May 1877 declaration (Old Style), Plevna, Grivița, Șonțu and
  Mărăcineanu, Dobruja for southern Bessarabia, steel crown 10 May 1881
  (Old Style), secret 1883 alliance. Correct.
- events.js ploiesti_oil_boom: refining in the 1850s, foreign capital,
  Steaua/Astra/Româno-Americană. Correct; "Bucharest had oil street
  lighting before most capitals" is safely phrased — keep it that way,
  the world-first claim is disputed (see SOURCES.md).
- events.js peles_sinaia: central heating and vacuum system. Correct.
- events.js transylvanian_memorandum_1892: Memorandum 1892, Franz Joseph
  refused to receive it, Cluj trial (1894). Correct.

## Errors found (file + claim + correction)

1. data.js NATIONS.HAN leader "Ernest Augustus I" in 1836. Wrong:
   Hanover's king in 1836 was William IV (also king of Britain);
   Ernest Augustus succeeded only in June 1837, ending the personal
   union. Fix leader to William IV, or note the 1837 succession.
2. data.js NATIONS.TEX capital "houston" in 1836. Houston was founded in
   1836 and became capital in 1837; in 1836 the Republic's government sat
   at Washington-on-the-Brazos, then Columbia. Acceptable as a map
   simplification only if labelled; otherwise move capital or add note.
3. data.js NATIONS.CAN capital "toronto". Toronto was capital of Upper
   Canada; the united Province of Canada (1841) used Kingston, then
   Montreal, Toronto, Quebec and finally Ottawa. Label as Upper Canada
   shorthand or change with date.
4. data.js NATIONS.SWI capital "zurich". Switzerland had no capital;
   the Vorort (presiding canton) rotated biennially — Bern in 1835-36,
   Lucerne 1837-38, Zurich 1839-40. Zurich is a defensible map choice,
   wrong as an 1836 fact.
5. data.js NATIONS.TRV capital "pretoria", nation playable in 1836.
   Pretoria was founded in 1855; the South African Republic dates to
   1852 and the Great Trek was only beginning in 1836. Anachronism if
   presented as an 1836 state; label as aggregate/sandbox or gate by date.
6. data.js NATIONS.ALB capital "skopje". Skopje is not an Albanian
   capital in any period; it was an Ottoman (later Serbian/North
   Macedonian) city. For a formable Albania use Shkodër or Vlorë
   (1912 declaration) or Tirana (later). Also events.js FORMABLE_NAMES
   repeats skopje for ALB — fix both.
7. data.js NATIONS.LBR "ACS governors" as 1836 leader. Liberia was an
   American Colonization Society colony until independence in 1847;
   "ACS governors" is roughly right but the tag should not read as a
   sovereign state in 1836 without a note.
8. data.js NATIONS.ETH leader "Sahle Dengel (nominal emperor)", capital
   gondar. Acceptable — Zemene Mesafint warlord era — but Addis Ababa
   province flavor must not imply it existed in 1836 (founded 1886);
   flavor.js now dates it. Check data.js addis_ababa history text.
9. events.js cuza_abdication_carol: "a 26-year-old Prussian officer"
   Karl of Hohenzollern-Sigmaringen. Born 20 April 1839; he was 26 at
   the February 1866 abdication but 27 when he arrived in May 1866.
   Change to 27 or drop the age.
10. events.js grivita: "Dorobanți — from dor, longing." Folk etymology.
    The word is generally derived via German Trabant (bodyguard) through
    Slavic/Hungarian intermediaries. Label as beloved folk etymology or
    delete the derivation. flavor.js already hedges this.
11. data.js province names without diacritics (Ploiesti, Iasi, Brasov,
    Galati, Braila, Focsani, Targoviste, Constanta, Chisinau, Cernauti)
    while history texts use București/Iași/Brașov. Inconsistent: either
    diacritics everywhere in display names or a stated ASCII-name policy.
    Ian asked for correct diacritics; recommend display names with them.
12. data.js NATIONS.ROM briefing: "oil at Ploiesti and a Black Sea port
    at Constanta are the milestones" — fine, but ROM as formable in 1836
    with capital bucharest should not imply the name Romania was in
    official use then; it became official in the 1860s. Briefing is
    acceptable if read as objectives; add "the name itself is a claim"
    (events.js already makes this point well).

## Legend-vs-fact labels needed

- Stephen the Great "a church after every victory": tradition/pious
  arithmetic. Label as tradition wherever used.
- Vlad Țepeș impalement numbers and the "forest of stakes": contemporary
  Saxon pamphlets and Ottoman reports, hostile and exaggerated. Attribute,
  do not state as count.
- Bran Castle = Dracula's castle: marketing; Vlad's documented link is
  thin. Label as legend if mentioned.
- Mihai Viteazul "united Romania" in 1600: personal union under different
  titles (prince in Wallachia/Moldavia, imperial governor in
  Transylvania), about four months. Say so; the nationalist reading is
  itself a nineteenth-century fact worth teaching.
- Bucur, shepherd founder of Bucharest: legend. Documents start with
  Vlad's 1459 citadel.
- Barbu Lăutaru and Liszt: anecdote polished by retelling.
- "We are not amused" (Victoria): apocryphal, denied by Victoria per her
  granddaughter. Excluded from flavor.js QUOTES; do not add elsewhere.
- Garibaldi's 1849 offer and d'Azeglio's "make Italians": reported
  wording, labelled as such in flavor.js.
- Dorobanți from dor: folk etymology (see error 10).

## Anachronisms / scope notes

- events.js sandboxOnly events (1913-1923, 1904-1917) exist despite the
  1836-1900 scope ruling. If sandbox mode is intentional, fine; ensure
  they cannot fire in a normal 1836-1900 campaign and that UI does not
  present post-1900 outcomes as in-scope history.
- data.js province histories that reach past 1900 (Chișinău pogrom 1903,
  Ploiești "target in both world wars", Călărași 1907 revolt, Timișoara
  1918) are good teaching text but break the 1900 frame if shown as
  in-period knowledge. Either date-gate them or mark as epilogue notes.
- TECHS automobiles/electricity as late-game ceiling is consistent with
  scope; "Automobile & Machine Works" PM naming is fine for 1890s.
- NATIONS.CSA/TPG/MAH/GER/ITA/BUL/ALB formables with 1836 leaders
  (Jefferson Davis, Hong Xiuquan, Muhammad Ahmad) must not be playable
  or visible as states in 1836; verify formable gating in sim/ui.
- Jewish population of Iași "a third or more" (events.js): plausible for
  later nineteenth century; for 1836 it overstates. Hedge by date.

## Tone/duplication note

events.js already covers the Romanian arc deeply; flavor.js therefore
adds human detail, language, food, music, oil, passes and world context
rather than retelling 1848/1859/1877. Province extras supplement, and do
not repeat, data.js history paragraphs.
