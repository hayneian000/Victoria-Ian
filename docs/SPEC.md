# Pax Industria — feature spec (Ian, Dec 20 2026)

> Scope ruling from Ian, overriding this spec where they conflict: **focus on the
> first 50 years especially (1836–1886); the late game is less of a focus; the game
> ends at 1900 for now** (not 1936). Post-1900 content (tanks, aircraft, dreadnoughts,
> carriers, Great War doctrine) is cut/deferred; machine-gun companies, bolt-action
> rifles, quick-firing artillery, cruisers/early battleships, electricity/early oil are
> the late-game ceiling. Map uses graded density (Romania densest, Europe/Americas
> medium, Asia/Africa coarser) rather than the literal ~700 states/~3,500 provinces —
> performance and observer-run throughput outrank province count; see
> FEATURE_PARITY.md for implemented/approximated/missing per section. Flavor:
> Romania deepest, Great Powers (+USA/Qing/Japan) next, systems parity everywhere.
> Observer-mode dry runs 1836–1900 verify historical outcomes happen most of the time.
> Architecture/interface contract: docs/ARCHITECTURE.md.

Ian's exact framing: "spec below. let's focus on the first 50 years especially, the
late game can be a bit less of a focus. make the game end at 1900 for now."

---

Feature doc: Pax Industria (working title)

A Victorian-era grand strategy game with Victoria 3's simulation and Victoria 2's warfare
Draft · December 20, 2026

1. Overview

The game combines Victoria 3's economic and political simulation with Victoria 2's hands-on, unit-based military. Players build a society through buildings, pops, interest groups and laws. When diplomacy fails, they command real armies and fleets on the map instead of handing a front to generals.

The pitch: "Build the industrial nation, then lead it to war. Every rifle your factories make and every conscript your laws allow ends up as a regiment you move across the map."

Design pillars

The economy is the army. Military strength comes straight from industry, population and logistics. Nothing is abstracted into a "military power" number.
Command matters. Movement, terrain, generals and supply decide battles, so a skilled player can beat a bigger enemy.
Politics limits war. Interest groups, war support and the cost of mobilization limit how long and how hard a country can fight.
Automation is optional. Players who prefer Victoria 3's hands-off style can hand armies to AI front orders. Micro-management is available, never required.

2. Scope

Item	Target
Timeframe	January 1836 to December 1936
Time scale	Daily ticks, 5 speeds. Economy updates weekly, combat resolves daily
Map	About 700 states (economic layer) split into about 3,500 military provinces (movement layer)
Playable nations	Every nation on the map, including decentralized and unrecognized states
Core loop	Grow the economy → reform society → expand through diplomacy and war → deal with the social consequences

3. Pops and society (Victoria 3 model)

Pops are groups of people defined by profession, culture, religion, state, literacy, wealth and political leaning.

Professions follow Victoria 3: aristocrats, capitalists, clergy, officers, engineers, clerks, shopkeepers, farmers, laborers, machinists, peasants, slaves, bureaucrats. Officers and soldiers are both pop types (see section 10).
Standard of living (SoL) comes from the goods a pop can afford across tiered needs: basic food, clothing, heating, luxury goods, services. Falling SoL raises radicalism.
Employment comes from buildings. Pops change profession by taking jobs with better pay. Qualifications depend on literacy and culture.
Migration: pops move between states and countries based on SoL, jobs, cultural acceptance and mass-migration events (Irish famine, Russian pogroms, Italian emigration).
Culture and acceptance: citizenship laws set which cultures are discriminated against. Discriminated pops earn less, can't hold some jobs, are more radical, and are the main source of separatism.
Religion affects clergy influence, social laws and acceptance.
Literacy rises with schools and education laws, and unlocks skilled jobs, research and political awareness.

Radicals and loyalists: when a pop's situation changes, part of it becomes radical or loyal. Radicals power political movements, and loyalists support the current government.

4. Economy (Victoria 3 model)

Buildings are the basic unit of the economy.

Types: agriculture, resource extraction, manufacturing, infrastructure, government and military buildings.
Production methods (PMs): each building can switch PMs to change inputs, outputs and jobs. Example: a textile mill moves from handsewn to power looms to automated looms, needing fewer laborers and more machinists and engineers.
Construction uses the construction sector, which consumes goods like wood, fabric, iron, steel and tools. Construction capacity is the main early growth bottleneck.
Ownership: buildings can belong to the state, capitalists, aristocrats or worker cooperatives depending on law. Owners collect dividends and decide reinvestment.

Goods and markets

About 50 goods with dynamic prices. Prices respond to supply and demand in each market.
Market areas: countries form or join markets through customs unions or a subject relationship. Infrastructure limits how well a state can access its market.
Trade routes move goods between markets, with tariffs and trade-policy laws (mercantilism, protectionism, free trade).
Military goods (small arms, ammunition, artillery, uniforms, ships, later tanks and aircraft) are real market goods. Wartime demand drives up prices and creates boom industries.

Companies: chartered companies that boost specific industries (Krupp, East India Company, Standard Oil equivalents). They give production bonuses and unlock unique buildings or prestige goods.

Treasury and state budget

Income from taxes (by class and consumption), tariffs and state-owned buildings.
Spending on wages for government, military and bureaucracy, building upkeep, construction, and interest on debt.
Debt and default: borrowing has a limit. Default leads to economic penalties, loss of prestige and possible foreign intervention (e.g. Egypt in 1876).

Administrative resources

Bureaucracy pays for laws, institutions and incorporated states.
Influence pays for diplomatic actions and relationships.
Authority pays for decrees and some laws, and is needed for martial law.

5. Politics (Victoria 3 model)

Interest groups (IGs) make up the political system.

IG	Base	Typical goals
Landowners	Aristocrats, large farmers	Serfdom, low land tax, traditional rule
Industrialists	Capitalists, engineers	Laissez-faire, free trade, lower wages
Petite Bourgeoisie	Shopkeepers, clerks	Nationalism, order, protectionism
Intelligentsia	Academics, engineers, some clerks	Free press, secular state, education
Devout	Clergy, religious pops	State religion, traditional values
Rural Folk	Farmers, peasants	Land reform, peasant rights, low taxes
Trade Unions	Laborers, machinists	Labor rights, working hours, welfare
Armed Forces	Officers, soldiers	Military spending, conscription, war

Clout comes from the wealth and numbers of IG members, filtered by voting laws.
Approval depends on whether the government follows the IG's agenda. Very unhappy IGs turn into political movements and can revolt.
IG leaders have ideologies (liberal, reactionary, socialist, fascist, etc.) that change IG positions over time.
Parties form when elections are held under democratic or semi-democratic laws.

Laws cover governance, economy, human rights, trade, social policy and the military.

Passing a law takes months, depends on support and opposition, and can stall or set off events.
Key military laws: Army model (Professional, Mass Conscription, Peasant Levies, National Militia), Conscription (none, partial, universal), Officer selection (aristocratic, merit-based), and Military funding level.

Political movements: movements like Chartism, Abolitionism, Socialism or national separatism grow from radical pops and from IGs. They push for or against laws. Ignored movements can escalate to protests, strikes and finally revolution.

Revolutions and civil wars: these can break out over a law change, a disputed succession, national separatism or a radical ideology. The country splits into two factions that inherit states, armies and resources. Military command in civil wars uses the full Victoria 2 system, and loyalty is split by regiment, so some armies may defect.

6. Diplomacy (Victoria 3 model, modified)

Relations and attitudes: AI countries have attitudes (protective, belligerent, cautious, etc.) based on interests and history.
Diplomatic pacts: alliances, defensive pacts, guarantees, trade agreements, customs unions, military access, and subject relationships (protectorate, dominion, puppet, colony).
Interests and spheres: countries declare interest in strategic regions. Great powers compete for spheres of influence.
Power rankings: Great Power, Major Power, Minor Power, Unrecognized. Only recognized powers can enter wars on behalf of others or intervene in crises.

Diplomatic plays (the bridge between diplomacy and war)
Victoria 3's diplomatic play is kept as the step before war:

The initiator starts a play with a primary war goal (e.g. take a state, make a puppet, force a law change).
Other countries can back a side in exchange for concessions, adding war goals of their own.
During the escalation phase, both sides can mobilize. Mobilization moves troops into the field and is fully visible on the map, as in Victoria 2.
If one side backs down, it gives up the primary war goal. If both stand firm, war breaks out and the Victoria 2 military system takes over.

Wars can also be declared directly with a casus belli (CB), with no play first, but this costs more infamy and gives allies a reason to stay out.

7. Land military (Victoria 2 model)

This is the main departure from Victoria 3. Armies are real units on the map, directed by the player.

7.1 Raising regiments
A regiment is the basic unit, drawn from soldier pops in a specific state. One regiment = 3,000 soldier pops (1,000 in decentralized nations).
Soldier pops are created by barracks (peacetime) and conscription (wartime) buildings. Their number is limited by the state's population and military laws.
Recruiting a regiment costs goods (small arms, uniforms, horses or artillery depending on the unit type) and takes time (30–90 days).
Regiment culture matters: regiments raised from discriminated cultures have lower morale and may desert or defect during separatist revolts.
Casualties kill soldier pops. Long wars drain real population and workers from factories.

7.2 Unit types
Unit	Era	Role
Irregulars	Whole game	Cheap, weak; decentralized and rebel forces
Infantry	Whole game	Main line troops
Guards	1836+	Elite infantry, high morale, expensive
Cavalry / Hussars / Cuirassiers	Early to mid	Fast, flanking, reconnaissance
Dragoons	Early to mid	Mounted infantry
Artillery	Whole game	Back row, high damage, slow
Engineers	1850s+	Entrenchment, siege, river crossings
Machine-gun companies	1880s+	Defensive firepower
Armored cars	1910s+	Mobile, light armor
Tanks	1916+	Breakthrough, needs oil and steel
Aircraft	1910s+	Reconnaissance, later ground attack

Unit stats change with technology and production methods. For example, infantry equipped with breech-loaders instead of muskets have much higher attack.

7.3 Armies and generals
Armies are stacks of regiments moved by the player between military provinces.
Generals come from officer pops and have personality and background traits (Aggressive, Cautious, Engineer, Mountaineer, Logistician). They add attack, defense, organization, reconnaissance and speed bonuses.
Generals are tied to an interest group (usually Armed Forces, Landowners or another IG), so promoting a general gives that IG clout. A popular victorious general can trigger events and even attempt a coup.
Admirals work the same way for fleets.

7.4 Movement
Armies move between military provinces. Speed depends on terrain, unit type, roads and railways. Railway level in the state is a major speed multiplier.
Fog of war and reconnaissance: enemy army composition is only fully visible with cavalry, aircraft or good recon generals.
River crossings, mountains and straits add penalties. Naval transport needs fleet control of sea zones.

7.5 Combat

Battles are fought daily within a province until one side retreats or is destroyed.

Combat width (frontage) depends on terrain and technology. Excess regiments wait in reserve.
Two rows: front row (infantry, cavalry) engages, back row (artillery) supports.
Daily rolls: each side rolls with modifiers from terrain, river crossing, general traits, entrenchment, technology and morale.
Strength and organization: regiments lose both. Units at zero organization rout, and armies retreat when most units break.
Entrenchment builds while an army stays in place and becomes powerful in the late game, reflecting trench warfare.
Battle report screen shows casualties, general performance and modifiers so players learn why they won or lost.

7.6 Supply and attrition
Each province has a supply limit based on population, infrastructure and development. Exceeding it causes attrition losses.
Supply lines run from friendly depots and railways. Armies cut off from supply lose strength and organization fast.
Reinforcements draw goods and soldier pops from home states. Supply is slower far from home, in hostile territory or in colonies.
Disease attrition in tropical regions until medicine technologies unlock (quinine, germ theory).

7.7 Mobilization
Mobilizing turns part of the eligible population into reserve regiments. The size depends on conscription laws.
Mobilization takes weeks, removes workers from buildings (output drops) and costs Armed Forces approval when it ends.
Mass mobilization in the late game creates the huge armies of 1914, along with the economic strain.

7.8 Optional automation
Front orders: armies can be assigned to a front or defensive zone and controlled by the AI (Defend, Advance, Hold Line).
Per-army toggle so players can micro-manage key armies and automate the rest. This keeps late-game wars manageable.

8. Naval military (Victoria 2 model)

Fleets are stacks of ships moved between sea zones.
Ship classes follow technology: Man-o'-war, Frigate, Clipper Transport, Commerce Raider, Ironclad, Monitor, Steam Transport, Cruiser, Battleship, Dreadnought, Submarine, Aircraft Carrier.
Ships are built in shipyard or naval base buildings, consuming hardwood, sails, steel, engines, guns and ammunition.
Naval bases are required for repair and supply. Their level sets the supply range of fleets.
Coaling stations: steam fleets need bases or friendly ports within range, which is a key motive for overseas colonies and sea control.
Naval combat: fleets engage at a distance based on ship type. Battleships outrange smaller ships, but torpedo boats and submarines can ambush larger targets.
Blockades: controlling sea zones next to enemy ports cuts trade routes and market access, hurting the enemy economy and war support.
Convoy and transport: transport ships move armies overseas and are vulnerable to interception.

9. War, occupation and peace

War goals come from the diplomatic play or a CB. Allies can add their own.
Warscore comes from battles won, provinces occupied, blockades, and war goals held. Occupying the war-goal state gives extra warscore.
Occupation: armies capture provinces by sieging (garrisons, forts, engineers matter). Occupied states pay resources to the occupier and suffer economic damage.
War support: replaces war exhaustion. It falls with casualties, occupation, blockades and the economic cost of the war. At zero, the country must capitulate. Different IGs have different tolerance, so Armed Forces may want to fight on while Trade Unions want peace.
Peace: negotiated through war-goal enforcement. A peace deal can include annexation, puppet status, reparations, law changes, liberation of nations and concessions such as treaty ports.
White peace and status quo options. Great power intervention can bring a third party into a war if it drags on.

10. Integration: how warfare connects to everything else

This section defines how Victoria 2's military fits into Victoria 3's simulation. It is the most important part of the design.

Military element	Connected system	Effect
Soldier pops	Pops and buildings	Barracks employ soldier pops; casualties reduce population and labor
Officer pops	Interest groups	Officers feed the Armed Forces IG; generals come from officers
Regiment equipment	Market	Units consume small arms, artillery, ammunition daily; shortages reduce combat stats
Production methods of military buildings	Economy	Better PMs for barracks raise unit quality and goods consumption
Conscription and army model	Laws	Set mobilization size, unit types available, and soldier pay
War support	Interest groups	IG approval and war support interact; long wars cause political crises
Mobilization	Economy	Workers leave buildings; output and tax revenue fall
Railways	Infrastructure	Raise army speed and supply in addition to market access
Naval blockades	Trade	Cut trade routes and market access
Occupation	Economy and pops	Damages buildings and SoL in occupied states, which can cause radicals
Victories and defeats	Prestige and politics	Big victories raise legitimacy; defeats can trigger revolutions (e.g. France 1870, Russia 1905/1917)
Military spending	Budget	Large standing armies are expensive in wages and goods

Core tension: a large standing army is costly and politically powerful. A small army is cheap but risks defeat. Mobilizing is effective but damages the economy. These trade-offs connect every system to warfare.

11. Technology

Three research trees as in Victoria 3: Production, Military and Society.

Production unlocks PMs and buildings (Bessemer process, electricity, internal combustion).
Military technologies follow Victoria 2's pattern:
Army doctrine (Napoleonic thought, Jominian thought, Prussian staff system, Great War doctrine): combat width, organization, reconnaissance.
Infantry weapons (muskets, rifled muskets, breech-loaders, bolt-action rifles, machine guns): attack and defense.
Artillery (smoothbore, rifled, quick-firing, heavy siege guns).
Naval (clippers, steamers, ironclads, dreadnoughts).
Logistics (railway transport, telegraph, field hospitals): supply and reinforcement.
Society unlocks institutions, laws and ideologies (nationalism, socialism, Darwinism).
Diffusion of technology: research is cheaper for tech that neighbors and trading partners already have, which helps late modernizers like Japan.

12. Key UI screens

Map view with layers: political, economic, military (unit positions, front lines, supply), diplomatic.
Military screen: armies list, regiment recruitment by state, generals and admirals, mobilization button.
Battle view: live combat panel with both sides, rows, rolls and modifiers.
Production screen (Victoria 3 style): buildings, PMs, construction queue.
Market screen: goods prices, supply and demand, military goods shortages highlighted.
Politics screen: interest groups, laws, movements, elections.
Diplomatic play screen: sides, war goals, escalation meter, and a visible mobilization tracker for both sides.
War overview: warscore, war support by IG, occupied states, peace offer builder.
Outliner: armies, fleets, active battles and supply warnings.

13. Risks and open questions

Risk	Description	Mitigation
Late-game micro-management	Hundreds of regiments in WWI-scale wars	Front orders, army templates, auto-reinforcement, "merge armies" tools
AI competence	Unit-based war is hard for AI; Victoria 2's AI was weak	Invest early in military AI; front-based AI behavior; strategic objective system
Map layer split	Victoria 3's small provinces don't suit unit movement	Separate military province layer grouped from economic provinces
Performance	Daily combat ticks plus a full economic simulation	Combat resolves only in active battles; economy updates weekly
Balance between systems	Players might ignore the economy and win by military skill	Equipment shortages heavily penalize combat; supply depends on industry
Player expectations	Victoria 3 players want low micro; Victoria 2 players want control	Full automation toggle; difficulty settings for AI armies
