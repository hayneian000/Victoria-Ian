// Victoria-Ian static data. Original data/text; no third-party assets.
// WORLD MAP, graded density: Romania densest (~43 provinces), Europe/Americas
// medium, Asia/Africa coarser. Map space 1800x900: x=(lon+168)*5 (lon -168..192),
// y=(72-lat)*20/3 (lat 72..-63). Europe/Romania provinces were reprojected from
// the old 1000x560 Europe space (lon=-10+x*0.055, lat=66-y*37/560).
// Money/pop units: see docs/ARCHITECTURE.md (pop in thousands).
// Scope (Ian): focus 1836-1886, game ends 1900; post-1900 content (tanks,
// dreadnoughts, aircraft) is cut - machine-gun companies, bolt-action rifles,
// quick-firing artillery, cruisers/early battleships, electricity/early oil
// and automobiles are the late-game ceiling.

const own = (s, n, p) => !!(s.provinces[p] && s.provinces[p].owner === n);
const ownsAll = (s, n, ps) => ps.every((p) => own(s, n, p));
const ownsAny = (s, n, ps) => ps.some((p) => own(s, n, p));
const provCount = (s, n) => Object.values(s.provinces).filter((p) => p.owner === n).length;

export const GOODS = {
  grain: { name: 'Grain', basePrice: 10, category: 'staple' },
  food: { name: 'Processed Food', basePrice: 24, category: 'staple' },
  timber: { name: 'Timber', basePrice: 14, category: 'raw' },
  coal: { name: 'Coal', basePrice: 16, category: 'raw' },
  iron: { name: 'Iron', basePrice: 22, category: 'raw' },
  cotton: { name: 'Cotton', basePrice: 26, category: 'raw' },
  sulphur: { name: 'Sulphur', basePrice: 30, category: 'raw' },
  oil: { name: 'Oil', basePrice: 60, category: 'raw' },
  steel: { name: 'Steel', basePrice: 45, category: 'industrial' },
  tools: { name: 'Tools & Machines', basePrice: 55, category: 'industrial' },
  fabric: { name: 'Fabric', basePrice: 30, category: 'industrial' },
  paper: { name: 'Paper', basePrice: 35, category: 'industrial' },
  glass: { name: 'Glass', basePrice: 40, category: 'industrial' },
  clothes: { name: 'Clothes', basePrice: 45, category: 'consumer' },
  furniture: { name: 'Furniture', basePrice: 50, category: 'consumer' },
  wine: { name: 'Wine', basePrice: 38, category: 'consumer' },
  tea_coffee: { name: 'Tea & Coffee (import)', basePrice: 55, category: 'luxury' },
  luxury_clothes: { name: 'Luxury Clothes', basePrice: 110, category: 'luxury' },
  luxury_furniture: { name: 'Luxury Furniture', basePrice: 120, category: 'luxury' },
  arms: { name: 'Small Arms', basePrice: 70, category: 'military' },
  artillery: { name: 'Artillery', basePrice: 90, category: 'military' },
  ships: { name: 'Ships', basePrice: 120, category: 'military' },
  opium: { name: 'Opium', basePrice: 70, category: 'luxury' },
  rubber: { name: 'Rubber', basePrice: 65, category: 'raw' },
  nitrate: { name: 'Nitrate & Guano', basePrice: 48, category: 'raw' },
  // Round-2 expansion (25 -> 45). `fromYear` marks when a good becomes a
  // mass market; before that only artisanal supply/demand exists (sim era
  // ramp), so late goods do not distort the 1836 economy. Every good has a
  // producer (RGO/derived RGO/building PM) and a consumer (pop needs,
  // building inputs, construction or military) - see tests/markets.test.js.
  meat: { name: 'Meat & Livestock', basePrice: 18, category: 'staple' },
  fish: { name: 'Fish', basePrice: 14, category: 'staple' },
  sugar: { name: 'Sugar', basePrice: 30, category: 'consumer' },
  tobacco: { name: 'Tobacco', basePrice: 45, category: 'luxury' },
  liquor: { name: 'Liquor & Beer', basePrice: 36, category: 'consumer' },
  wool: { name: 'Wool', basePrice: 24, category: 'raw' },
  silk: { name: 'Silk', basePrice: 95, category: 'luxury' },
  dyes: { name: 'Dyes', basePrice: 50, category: 'industrial' },
  leather: { name: 'Leather', basePrice: 34, category: 'industrial' },
  copper: { name: 'Copper', basePrice: 40, category: 'raw' },
  precious_metals: { name: 'Gold & Silver', basePrice: 150, category: 'luxury' },
  spices: { name: 'Spices', basePrice: 70, category: 'luxury' },
  chemicals: { name: 'Chemicals', basePrice: 58, category: 'industrial' },
  cement: { name: 'Cement', basePrice: 28, category: 'industrial' },
  explosives: { name: 'Explosives', basePrice: 75, category: 'military' },
  ammunition: { name: 'Ammunition', basePrice: 62, category: 'military' },
  canned_food: { name: 'Canned Food', basePrice: 42, category: 'consumer', fromYear: 1855 },
  bicycles: { name: 'Bicycles', basePrice: 80, category: 'consumer', fromYear: 1875 },
  electrical_goods: { name: 'Electrical Goods', basePrice: 110, category: 'industrial', fromYear: 1875 },
  automobiles: { name: 'Automobiles', basePrice: 230, category: 'luxury', fromYear: 1890 },
};

// Building helper: first PM is the default; inputs/outputs/jobs mirror it.
function B(name, constructionCost, pms, tech) {
  const d = pms[0];
  return { name, constructionCost, tech: tech || null, inputs: d.inputs, outputs: d.outputs, jobs: d.jobs, pms };
}
const PM = (id, name, inputs, outputs, jobs, tech) => ({ id, name, inputs, outputs, jobs, tech: tech || null });

export const BUILDINGS = {
  logging_camp: B('Logging Camp', 180, [
    PM('axes', 'Hand Axes & Saws', { tools: 0.05 }, {}, { laborers: 18, farmers: 6 }),
    PM('steam_sawmill', 'Steam Sawmill', { tools: 0.1, coal: 0.15 }, {}, { laborers: 22, craftsmen: 6, clerks: 2 }, 'steam_engine'),
    PM('mechanized_forestry', 'Mechanized Forestry', { tools: 0.2, oil: 0.1 }, {}, { laborers: 26, craftsmen: 8, clerks: 3, machinists: 3 }, 'automobiles'),
  ]),
  mine: B('Mine', 260, [
    PM('pick', 'Pick & Shaft', { tools: 0.06, timber: 0.1, explosives: 0.01 }, {}, { laborers: 22, craftsmen: 4 }),
    PM('steam_pumps', 'Steam Pumps & Rails', { tools: 0.12, coal: 0.2, steel: 0.05, explosives: 0.03 }, {}, { laborers: 28, craftsmen: 8, clerks: 2 }, 'steam_engine'),
    PM('deep_shafts', 'Deep Mechanized Shafts', { tools: 0.22, steel: 0.12, oil: 0.08, explosives: 0.06 }, {}, { laborers: 34, craftsmen: 12, clerks: 4 }, 'electricity'),
  ]),
  textile_mill: B('Textile Mill', 320, [
    PM('hand_looms', 'Hand Looms', { cotton: 0.42, wool: 0.16, dyes: 0.015 }, { fabric: 0.35, clothes: 0.3 }, { craftsmen: 26, laborers: 10, capitalists: 2 }),
    PM('power_looms', 'Power Looms', { cotton: 0.68, wool: 0.22, dyes: 0.04, coal: 0.2 }, { fabric: 0.55, clothes: 0.5 }, { craftsmen: 34, laborers: 12, clerks: 3, capitalists: 2 }, 'power_loom'),
    PM('electric_mill', 'Electric Mill', { cotton: 0.95, wool: 0.3, dyes: 0.05, chemicals: 0.04, oil: 0.15 }, { fabric: 0.8, clothes: 0.75 }, { craftsmen: 42, laborers: 14, clerks: 6, capitalists: 3 }, 'electricity'),
  ]),
  steel_mill: B('Steel Mill', 520, [
    PM('puddling', 'Puddling Furnaces', { iron: 0.7, coal: 0.6 }, { steel: 0.55 }, { craftsmen: 24, laborers: 16, capitalists: 2 }),
    PM('bessemer', 'Bessemer Converters', { iron: 1.05, coal: 0.8 }, { steel: 0.95 }, { craftsmen: 32, laborers: 20, clerks: 3, capitalists: 2 }, 'bessemer_steel'),
    PM('open_hearth', 'Open-Hearth & Electric', { iron: 1.4, coal: 0.9, oil: 0.1 }, { steel: 1.4 }, { craftsmen: 40, laborers: 22, clerks: 6, capitalists: 3 }, 'electricity'),
  ]),
  tool_workshop: B('Tool Workshop', 420, [
    PM('smiths', 'Smiths & Lathes', { steel: 0.35, timber: 0.15, leather: 0.03, copper: 0.015 }, { tools: 0.5, bicycles: 0.006, automobiles: 0.0015, electrical_goods: 0.004 }, { craftsmen: 26, laborers: 8, capitalists: 2 }),
    PM('machine_tools', 'Machine Tools', { steel: 0.55, coal: 0.2, copper: 0.04 }, { tools: 0.85, bicycles: 0.05, electrical_goods: 0.035 }, { craftsmen: 34, laborers: 10, clerks: 4, capitalists: 2 }, 'machine_tools'),
    PM('assembly', 'Automobile & Machine Works', { steel: 0.8, oil: 0.15, rubber: 0.1, electrical_goods: 0.06 }, { tools: 1.3, automobiles: 0.3, bicycles: 0.12 }, { craftsmen: 40, machinists: 10, engineers: 2, laborers: 14, clerks: 6, capitalists: 3 }, 'automobiles'),
  ]),
  furniture_factory: B('Furniture Factory', 300, [
    PM('joiners', 'Joiners Workshops', { timber: 0.6, leather: 0.05 }, { furniture: 0.5 }, { craftsmen: 24, laborers: 8, capitalists: 2 }),
    PM('steam_joinery', 'Steam Joinery', { timber: 0.9, coal: 0.15 }, { furniture: 0.85 }, { craftsmen: 32, laborers: 12, clerks: 3, capitalists: 2 }, 'steam_engine'),
  ]),
  paper_mill: B('Paper Mill', 300, [
    PM('rag_paper', 'Rag Paper', { fabric: 0.3, timber: 0.3, chemicals: 0.02 }, { paper: 0.5 }, { craftsmen: 20, laborers: 12, capitalists: 2 }),
    PM('wood_pulp', 'Wood Pulp', { timber: 0.8, coal: 0.2, sulphur: 0.08, chemicals: 0.06 }, { paper: 0.95 }, { craftsmen: 28, laborers: 16, clerks: 3, capitalists: 2 }, 'industrial_chemistry'),
  ]),
  glassworks: B('Glassworks', 340, [
    PM('furnace', 'Coal Furnace', { coal: 0.45, timber: 0.15, chemicals: 0.02, sulphur: 0.02 }, { glass: 0.5, cement: 0.07 }, { craftsmen: 22, laborers: 12, capitalists: 2 }),
    PM('regenerative', 'Regenerative Furnace', { coal: 0.65, steel: 0.08, chemicals: 0.04 }, { glass: 0.9, cement: 0.1, electrical_goods: 0.02 }, { craftsmen: 30, laborers: 14, clerks: 3, capitalists: 2 }, 'industrial_chemistry'),
  ]),
  winery: B('Winery', 240, [
    PM('presses', 'Grape Presses', { wine: 0.35, glass: 0.08 }, { wine: 0.75, liquor: 0.08 }, { farmers: 14, craftsmen: 14, laborers: 10, capitalists: 2 }),
    PM('bottling', 'Bottling & Cooperage', { wine: 0.5, glass: 0.16, timber: 0.1, sugar: 0.04 }, { wine: 1.15, liquor: 0.14 }, { farmers: 16, craftsmen: 20, laborers: 12, clerks: 3, capitalists: 2 }, 'industrial_chemistry'),
  ]),
  oil_refinery: B('Oil Refinery', 560, [
    PM('stills', 'Batch Stills', { oil: 0.7, coal: 0.2 }, { oil: 1.05 }, { craftsmen: 22, laborers: 14, capitalists: 3 }),
    PM('cracking', 'Cracking Plant', { oil: 1.1, steel: 0.1 }, { oil: 1.8 }, { craftsmen: 30, laborers: 16, clerks: 5, capitalists: 3 }, 'oil_refining'),
    PM('petrol_cracking', 'Petrol & Lubricants', { oil: 1.3, chemicals: 0.06, steel: 0.08 }, { oil: 2.1, chemicals: 0.12 }, { craftsmen: 34, machinists: 6, laborers: 16, clerks: 6, capitalists: 3 }, 'internal_combustion'),
  ], 'oil_drilling'),
  arms_factory: B('Arms Factory', 480, [
    PM('muskets', 'Musket Workshops', { steel: 0.3, timber: 0.2, leather: 0.02, sulphur: 0.02 }, { arms: 0.45, ammunition: 0.22, artillery: 0.04 }, { craftsmen: 26, laborers: 8, capitalists: 2 }),
    PM('rifles', 'Rifle Lines', { steel: 0.45, coal: 0.15, explosives: 0.04 }, { arms: 0.75, artillery: 0.18, ammunition: 0.4 }, { craftsmen: 34, laborers: 10, clerks: 3, capitalists: 2 }, 'breech_loading_rifles'),
    PM('machine_guns', 'Machine Guns & Shells', { steel: 0.65, sulphur: 0.15, oil: 0.08, explosives: 0.12, copper: 0.05 }, { arms: 1.05, artillery: 0.4, ammunition: 0.7 }, { craftsmen: 44, laborers: 14, clerks: 6, capitalists: 3 }, 'machine_guns'),
    PM('smokeless_shells', 'Smokeless Powder & QF Shells', { steel: 0.7, chemicals: 0.18, explosives: 0.16, copper: 0.07, cotton: 0.08 }, { arms: 1.15, artillery: 0.55, ammunition: 1.0 }, { craftsmen: 46, machinists: 8, laborers: 14, clerks: 7, capitalists: 3 }, 'smokeless_powder'),
  ]),
  shipyard: B('Shipyard', 520, [
    PM('wooden_ships', 'Wooden Ships', { timber: 0.8, fabric: 0.2, copper: 0.03 }, { ships: 0.4 }, { craftsmen: 28, laborers: 16, capitalists: 2 }),
    PM('iron_steamers', 'Iron Steamers', { steel: 0.6, coal: 0.3, copper: 0.06 }, { ships: 0.65 }, { craftsmen: 36, laborers: 18, clerks: 4, capitalists: 2 }, 'naval_steam'),
    PM('steel_warships', 'Cruisers & Early Battleships', { steel: 0.95, coal: 0.2, copper: 0.08, electrical_goods: 0.05 }, { ships: 0.95 }, { craftsmen: 42, machinists: 8, engineers: 2, laborers: 18, clerks: 6, capitalists: 3 }, 'battleships'),
  ]),
  food_industry: B('Food Industry', 280, [
    PM('mills', 'Mills & Bakeries', { grain: 0.7, meat: 0.08, sugar: 0.04 }, { food: 0.7, canned_food: 0.03 }, { craftsmen: 18, laborers: 14, capitalists: 2 }),
    PM('canning', 'Canning & Refrigeration', { grain: 0.9, meat: 0.3, fish: 0.15, steel: 0.1, coal: 0.15 }, { food: 1.0, canned_food: 0.55 }, { craftsmen: 26, laborers: 18, clerks: 3, capitalists: 2 }, 'refrigeration'),
  ]),
  luxury_workshop: B('Luxury Workshop', 380, [
    PM('ateliers', 'Ateliers', { fabric: 0.3, timber: 0.3, silk: 0.07, precious_metals: 0.025 }, { luxury_clothes: 0.28, luxury_furniture: 0.24 }, { craftsmen: 24, laborers: 6, capitalists: 3 }),
    PM('department', 'Department-Store Lines', { fabric: 0.5, timber: 0.45, glass: 0.12, silk: 0.12, precious_metals: 0.04 }, { luxury_clothes: 0.48, luxury_furniture: 0.4 }, { craftsmen: 34, laborers: 10, clerks: 6, capitalists: 3 }, 'urbanization'),
  ]),
  railway: B('Railway', 600, [
    PM('early_rail', 'Early Rail', { coal: 0.25, steel: 0.08 }, {}, { laborers: 18, craftsmen: 10, clerks: 4, capitalists: 2 }),
    PM('rail_network', 'Rail Network', { coal: 0.45, steel: 0.15 }, {}, { laborers: 24, craftsmen: 14, clerks: 8, capitalists: 2 }, 'railways'),
    PM('electrified', 'Electrified Lines', { oil: 0.2, steel: 0.2, electrical_goods: 0.12, copper: 0.06 }, {}, { laborers: 26, craftsmen: 18, clerks: 10, capitalists: 3 }, 'electricity'),
  ], 'railways'),
  port: B('Port', 420, [
    PM('wharves', 'Wharves & Cranes', { timber: 0.2 }, {}, { laborers: 22, clerks: 6, capitalists: 2 }),
    PM('steam_docks', 'Steam Docks', { coal: 0.25, steel: 0.1 }, {}, { laborers: 30, craftsmen: 10, clerks: 8, capitalists: 2 }, 'naval_steam'),
  ]),
  university: B('University', 460, [
    PM('classical', 'Classical Faculties', { paper: 0.12 }, {}, { clerks: 14, clergy: 6, bureaucrats: 4 }),
    PM('research_university', 'Research University', { paper: 0.2, glass: 0.08 }, {}, { clerks: 20, engineers: 2, clergy: 4, bureaucrats: 6 }, 'public_education'),
    PM('technical_institute', 'Technical Institute', { paper: 0.25, tools: 0.1, electrical_goods: 0.05, chemicals: 0.04 }, {}, { clerks: 28, craftsmen: 8, bureaucrats: 6 }, 'electricity'),
  ]),
  barracks: B('Barracks', 320, [
    PM('garrison', 'Garrison', { food: 0.15, arms: 0.05, ammunition: 0.035, leather: 0.02, sulphur: 0.008 }, {}, { soldiers: 19, officers: 1, bureaucrats: 3 }),
    PM('depot', 'Depot & Training Grounds', { food: 0.2, canned_food: 0.08, arms: 0.1, ammunition: 0.07 }, {}, { soldiers: 30, bureaucrats: 5, clerks: 3 }, 'military_staff'),
    PM('fortress', 'Fortress Complex', { food: 0.25, canned_food: 0.14, artillery: 0.08, steel: 0.1, ammunition: 0.12, cement: 0.08 }, {}, { soldiers: 38, officers: 3, bureaucrats: 6, clerks: 4 }, 'steel_artillery'),
  ]),
  construction_sector: B('Construction Sector', 360, [
    PM('guilds', 'Guild Builders', { timber: 0.25 }, {}, { laborers: 20, craftsmen: 12, capitalists: 2 }),
    PM('contractors', 'Industrial Contractors', { timber: 0.3, steel: 0.12, coal: 0.1, cement: 0.1 }, {}, { laborers: 28, craftsmen: 18, clerks: 4, capitalists: 2 }, 'machine_tools'),
    PM('concrete', 'Concrete & Cranes', { steel: 0.25, oil: 0.1, cement: 0.3 }, {}, { laborers: 34, craftsmen: 24, clerks: 6, capitalists: 3 }, 'automobiles'),
  ]),
  plantation: B('Plantation', 240, [
    PM('cotton_plantation', 'Cotton Plantation', { tools: 0.04 }, { cotton: 0.62 }, { laborers: 16, slaves: 12, farmers: 4, aristocrats: 2 }),
    PM('sugar_coffee', 'Sugar & Coffee Plantation', { tools: 0.04 }, { tea_coffee: 0.35, sugar: 0.5 }, { laborers: 16, slaves: 12, farmers: 4, aristocrats: 2 }),
    PM('opium_plantation', 'Opium Plantation', { tools: 0.03 }, { opium: 0.55 }, { laborers: 14, slaves: 6, farmers: 8, aristocrats: 2 }),
    PM('rubber_plantation', 'Rubber Plantation', { tools: 0.05 }, { rubber: 0.6 }, { laborers: 20, slaves: 6, farmers: 4, aristocrats: 1 }, 'industrial_chemistry'),
    PM('mechanized_estate', 'Mechanized Estate', { tools: 0.12, oil: 0.06, chemicals: 0.05 }, { cotton: 1.1, tea_coffee: 0.3, sugar: 0.3, tobacco: 0.2 }, { laborers: 22, machinists: 4, engineers: 1, capitalists: 2 }, 'automobiles'),
  ]),
  // Round-2 buildings for the expanded goods list.
  chemical_works: B('Chemical Works', 460, [
    PM('acid_works', 'Acid & Alkali Works', { sulphur: 0.25, coal: 0.2 }, { chemicals: 0.55, dyes: 0.12 }, { craftsmen: 24, laborers: 12, capitalists: 2 }),
    PM('synthetic_dyes', 'Synthetic Dyes & Explosives', { sulphur: 0.2, nitrate: 0.18, coal: 0.25 }, { chemicals: 0.8, dyes: 0.35, explosives: 0.3 }, { craftsmen: 32, laborers: 14, clerks: 4, capitalists: 3 }, 'industrial_chemistry'),
    PM('fertilizer_works', 'Fertilizer & Electrochemicals', { nitrate: 0.3, sulphur: 0.22, coal: 0.3, electrical_goods: 0.04 }, { chemicals: 1.25, dyes: 0.4, explosives: 0.45 }, { craftsmen: 38, machinists: 6, engineers: 2, laborers: 16, clerks: 6, capitalists: 3 }, 'chemical_industry'),
  ]),
  cement_works: B('Cement Works', 380, [
    PM('lime_kilns', 'Lime & Cement Kilns', { coal: 0.35, tools: 0.04 }, { cement: 0.7 }, { laborers: 24, craftsmen: 10, capitalists: 2 }),
    PM('rotary_kilns', 'Rotary Kilns', { coal: 0.5, steel: 0.06 }, { cement: 1.25 }, { laborers: 30, craftsmen: 16, clerks: 3, capitalists: 2 }, 'industrial_chemistry'),
  ]),
  tannery: B('Tannery & Leather Works', 280, [
    PM('bark_tanning', 'Bark Tanning', { meat: 0.3, timber: 0.2 }, { leather: 0.55 }, { craftsmen: 18, laborers: 14, capitalists: 2 }),
    PM('chrome_tanning', 'Chrome Tanning', { meat: 0.45, chemicals: 0.08 }, { leather: 0.95 }, { craftsmen: 26, laborers: 16, clerks: 3, capitalists: 2 }, 'industrial_chemistry'),
  ]),
  distillery: B('Distillery & Brewery', 300, [
    PM('stills_brewhouse', 'Stills & Brewhouse', { grain: 0.55, glass: 0.06 }, { liquor: 0.65 }, { craftsmen: 18, laborers: 14, capitalists: 2 }),
    PM('industrial_brewing', 'Industrial Brewing', { grain: 0.7, sugar: 0.15, coal: 0.15 }, { liquor: 1.15 }, { craftsmen: 26, laborers: 18, clerks: 3, capitalists: 2 }, 'industrial_chemistry'),
  ]),
  electrical_works: B('Electrical Works', 560, [
    PM('telegraph_equipment', 'Telegraph Equipment', { copper: 0.18, glass: 0.1, steel: 0.08 }, { electrical_goods: 0.4 }, { craftsmen: 24, clerks: 6, capitalists: 2 }),
    PM('dynamos_motors', 'Dynamos & Motors', { copper: 0.3, steel: 0.2, rubber: 0.06 }, { electrical_goods: 0.95 }, { craftsmen: 34, machinists: 8, engineers: 2, clerks: 5, capitalists: 3 }, 'electricity'),
  ], 'telegraph'),
  vehicle_works: B('Vehicle Works', 480, [
    PM('carriages_cycles', 'Carriages & Early Cycles', { timber: 0.3, steel: 0.15, leather: 0.06 }, { bicycles: 0.3 }, { craftsmen: 24, laborers: 10, capitalists: 2 }),
    PM('safety_bicycles', 'Safety Bicycles', { steel: 0.35, rubber: 0.08 }, { bicycles: 0.75 }, { craftsmen: 32, machinists: 6, clerks: 4, capitalists: 2 }, 'machine_tools'),
    PM('motor_cars', 'Motor Cars', { steel: 0.55, rubber: 0.14, electrical_goods: 0.12, oil: 0.08 }, { automobiles: 0.55, bicycles: 0.3 }, { craftsmen: 40, machinists: 10, engineers: 3, clerks: 6, capitalists: 3 }, 'automobiles'),
  ]),
};

const T = (name, category, cost, prereq, effects, desc) => ({ name, category, cost, prereq, effects, desc });
export const TECHS = {
  // production
  steam_engine: T('Steam Engine', 'production', 400, [], { industry: 0.08 }, 'Stationary engines free factories from rivers and muscle.'),
  power_loom: T('Power Loom', 'production', 500, ['steam_engine'], { industry: 0.08 }, 'Mechanized weaving multiplies textile output and creates a factory working class.'),
  coke_iron: T('Coke Iron', 'production', 450, [], { industry: 0.05, mining: 0.1 }, 'Coke smelting breaks the charcoal bottleneck on iron.'),
  bessemer_steel: T('Bessemer Steel', 'production', 900, ['coke_iron', 'steam_engine'], { industry: 0.12 }, 'Cheap steel for rails, ships and guns.'),
  machine_tools: T('Machine Tools', 'production', 800, ['steam_engine'], { industry: 0.1, construction: 0.15 }, 'Precision lathes make machines that make machines.'),
  railways: T('Railways', 'production', 700, ['steam_engine', 'coke_iron'], { trade: 0.12, construction: 0.1, military: 0.05 }, 'Steam on rails shrinks distance for goods, troops and news.'),
  industrial_chemistry: T('Industrial Chemistry', 'production', 1000, ['machine_tools'], { industry: 0.1, agriculture: 0.08 }, 'Acids, dyes and fertilizers from the laboratory to the plant.'),
  oil_drilling: T('Oil Drilling', 'production', 900, ['steam_engine'], { mining: 0.1 }, 'Derricks turn seeps like those at Ploiești into an industry.'),
  oil_refining: T('Oil Refining', 'production', 1100, ['oil_drilling', 'industrial_chemistry'], { industry: 0.1 }, 'Kerosene, then petrol: refining makes crude worth moving.'),
  electricity: T('Electricity', 'production', 1900, ['industrial_chemistry', 'machine_tools'], { industry: 0.16, research: 0.1 }, 'Dynamos, motors and light remake the factory and the city.'),
  internal_combustion: T('Internal Combustion', 'production', 1500, ['oil_refining', 'machine_tools'], { industry: 0.1, trade: 0.04 }, 'Otto and Diesel engines: compact power that burns petrol and heavy oil, from workshops to early lorries and submarines-to-come.'),
  chemical_industry: T('Chemical Industry', 'production', 1400, ['industrial_chemistry'], { industry: 0.12, agriculture: 0.06 }, 'BASF-scale works: synthetic dyes that kill the madder and indigo trades, soda, acids and fertilizer by the trainload.'),
  automobiles: T('Automobiles & Bicycles', 'production', 2100, ['electricity', 'machine_tools', 'oil_refining', 'internal_combustion'], { industry: 0.14, construction: 0.1, prestige: 0.1 }, 'Early motor cars and safety bicycles: luxury machines that demand rubber, steel and petrol.'),
  refrigeration: T('Refrigeration', 'production', 1200, ['industrial_chemistry'], { agriculture: 0.1, sol: 0.3 }, 'Cold chains let food travel farther with less spoilage.'),
  // military
  percussion_rifles: T('Percussion Rifles', 'military', 400, [], { military: 0.06 }, 'Reliable ignition and rifled barrels extend infantry range.'),
  breech_loading_rifles: T('Breech-Loading Rifles', 'military', 900, ['percussion_rifles', 'machine_tools'], { military: 0.12 }, 'Faster fire from prone positions transforms tactics.'),
  bolt_action_rifles: T('Bolt-Action Rifles', 'military', 1300, ['breech_loading_rifles'], { military: 0.12 }, 'Magazine rifles make mass infantry firepower routine.'),
  machine_guns: T('Machine Guns', 'military', 1800, ['bolt_action_rifles', 'bessemer_steel'], { military: 0.16 }, 'Sustained automatic fire rewards defence and entrenchment.'),
  smokeless_powder: T('Smokeless Powder', 'military', 1300, ['breech_loading_rifles', 'industrial_chemistry'], { military: 0.1 }, 'Poudre B and cordite: no white cloud to aim at, flatter trajectories, smaller cartridges - chemistry joins the infantry.'),
  steel_artillery: T('Steel Artillery', 'military', 1200, ['bessemer_steel'], { military: 0.14 }, 'Breech-loading steel guns outrange bronze cannon.'),
  military_staff: T('General Staff', 'military', 800, ['percussion_rifles'], { military: 0.1, bureaucracy: 0.05 }, 'Professional planning, maps and railway timetables for war.'),
  army_professionalism: T('Army Professionalism', 'military', 600, [], { military: 0.08, radicals: -0.02 }, 'Officer schools and long-service cadres steady the ranks.'),
  naval_steam: T('Steam Navy', 'military', 800, ['steam_engine'], { military: 0.08, trade: 0.08 }, 'Steam frees fleets from wind and tide.'),
  ironclads: T('Ironclads', 'military', 1300, ['naval_steam', 'bessemer_steel'], { military: 0.12 }, 'Armoured hulls make wooden fleets obsolete overnight.'),
  battleships: T('Cruisers & Early Battleships', 'military', 2400, ['ironclads', 'steel_artillery'], { military: 0.16, prestige: 0.18 }, 'Steel hulls, quick-firing guns and triple-expansion engines: the pre-dreadnought fleets that police empire.'),
  quick_firing_artillery: T('Quick-Firing Artillery', 'military', 1900, ['steel_artillery', 'machine_tools', 'smokeless_powder'], { military: 0.14 }, 'Recoil mechanisms and fixed ammunition let field guns fire like rifles - the French 75 is the emblem.'),
  // society
  nationalism: T('Nationalism', 'society', 500, [], { radicals: 0.03, prestige: 0.1, military: 0.04 }, 'The nation as political community: unifying, and explosive in empires.'),
  political_economy: T('Political Economy', 'society', 500, [], { taxEfficiency: 0.08, trade: 0.05 }, 'Systematic thinking about markets, taxes and growth.'),
  bureaucracy: T('Modern Bureaucracy', 'society', 600, [], { bureaucracy: 0.15, taxEfficiency: 0.08 }, 'Files, statistics and salaried officials replace patronage.'),
  public_education: T('Public Education', 'society', 800, ['bureaucracy'], { literacy: 0.25, research: 0.12 }, 'State schools make literacy a mass phenomenon.'),
  sanitation: T('Sanitation & Medicine', 'society', 900, ['industrial_chemistry'], { growth: 0.25, sol: 0.4 }, 'Clean water and germ theory cut urban death rates.'),
  urbanization: T('Urbanization', 'society', 700, ['railways'], { industry: 0.06, sol: 0.2, radicals: 0.02 }, 'Cities concentrate labour, demand and discontent.'),
  banking: T('Modern Banking', 'society', 800, ['political_economy'], { trade: 0.1, construction: 0.12 }, 'Joint-stock banks and credit mobilize savings for industry.'),
  telegraph: T('Telegraph', 'society', 700, ['steam_engine'], { bureaucracy: 0.1, trade: 0.08, military: 0.05 }, 'News and orders at wire speed, from markets to mobilization.'),
  socialism: T('Socialism', 'society', 900, ['political_economy', 'urbanization'], { radicals: 0.04, sol: 0.2 }, 'Workers organize around a critique of industrial capitalism.'),
  suffrage_movement: T('Suffrage Movement', 'society', 1000, ['nationalism', 'public_education'], { radicals: -0.03, literacy: 0.1 }, 'Campaigns widen who counts as a citizen.'),
  germ_theory: T('Germ Theory', 'society', 1100, ['sanitation'], { growth: 0.18, sol: 0.35, research: 0.05 }, 'Pasteur and Koch name the enemy: microbes, not miasmas. Water, milk and wounds become governable.'),
  medicine: T('Modern Medicine', 'society', 1700, ['germ_theory'], { growth: 0.3, sol: 0.5 }, 'Antisepsis, vaccines and hospitals lengthen lives.'),
  compulsory_education: T('Compulsory Education', 'society', 1200, ['public_education'], { literacy: 0.22, research: 0.08, radicals: -0.02 }, 'Schooling as a legal duty, not a charity: the state claims every child, and manufactures citizens and clerks.'),
  telephone: T('Telephone', 'society', 1800, ['electricity', 'telegraph'], { prestige: 0.1, bureaucracy: 0.08, trade: 0.06 }, 'Voice over wire links exchanges, ministries and headquarters.'),
  colonial_administration: T('Colonial Administration', 'society', 900, ['bureaucracy', 'naval_steam'], { colonization: 0.35, bureaucracy: 0.05 }, 'Tropical medicine, surveyors and district officers make formal empire cheaper to run.'),
};

export const INTEREST_GROUPS = {
  landowners: { name: 'Landowners & Boyars', desc: 'Great estate owners; in the principalities, the boyar class.' },
  industrialists: { name: 'Industrialists', desc: 'Factory owners, mine owners and large merchants.' },
  intelligentsia: { name: 'Intelligentsia', desc: 'Teachers, journalists, students and professionals.' },
  clergy: { name: 'Clergy', desc: 'Church hierarchy and parish priests.' },
  military: { name: 'Military', desc: 'Officer corps and military establishment.' },
  rural_folk: { name: 'Rural Folk', desc: 'Peasants and smallholders.' },
  trade_unions: { name: 'Trade Unions', desc: 'Organized industrial workers.' },
  petite_bourgeoisie: { name: 'Petite Bourgeoisie', desc: 'Shopkeepers, artisans and small proprietors.' },
};

const L = (id, name, effects, igSupport) => ({ id, name, effects, igSupport });
export const LAW_GROUPS = {
  governance: { name: 'Governance', laws: [
    L('absolute_monarchy', 'Absolute Monarchy', { bureaucracy: -0.05, radicals: 0.03 }, { landowners: 2, military: 1, clergy: 1, intelligentsia: -2, trade_unions: -2 }),
    L('constitutional_monarchy', 'Constitutional Monarchy', { bureaucracy: 0.05, prestige: 0.05 }, { landowners: 1, industrialists: 1, intelligentsia: 1, petite_bourgeoisie: 1, trade_unions: -1 }),
    L('parliamentary_republic', 'Parliamentary Republic', { bureaucracy: 0.08, radicals: -0.02 }, { intelligentsia: 2, trade_unions: 1, petite_bourgeoisie: 1, landowners: -2, clergy: -1 }),
    L('presidential_republic', 'Presidential Republic', { military: 0.05, bureaucracy: 0.03 }, { military: 1, industrialists: 1, intelligentsia: 1, landowners: -1 }),
  ] },
  voting: { name: 'Voting Rights', laws: [
    L('no_voting', 'No Voting', { radicals: 0.04 }, { landowners: 2, military: 1, intelligentsia: -2, trade_unions: -2, rural_folk: -1 }),
    L('landed_voting', 'Landed Voting', { radicals: 0.01 }, { landowners: 2, industrialists: 0, intelligentsia: -1, trade_unions: -2 }),
    L('census_suffrage', 'Census Suffrage', { bureaucracy: 0.03 }, { industrialists: 2, petite_bourgeoisie: 2, intelligentsia: 1, landowners: -1, trade_unions: -1 }),
    L('universal_suffrage', 'Universal Suffrage', { radicals: -0.04, bureaucracy: 0.05 }, { trade_unions: 2, rural_folk: 2, intelligentsia: 2, landowners: -2, industrialists: -1 }),
  ] },
  economy: { name: 'Economic System', laws: [
    L('traditionalism', 'Traditionalism', { industry: -0.12, construction: -0.15, agriculture: 0.05 }, { landowners: 2, clergy: 1, industrialists: -2, trade_unions: -1 }),
    L('interventionism', 'Interventionism', { construction: 0.1, industry: 0.03 }, { industrialists: 1, intelligentsia: 1, petite_bourgeoisie: 1, landowners: -1 }),
    L('laissez_faire', 'Laissez-Faire', { industry: 0.12, construction: -0.05, radicals: 0.01 }, { industrialists: 2, landowners: 0, trade_unions: -2, rural_folk: -1 }),
    L('cooperative_ownership', 'Cooperative Ownership', { industry: 0.02, sol: 0.4, radicals: -0.03 }, { trade_unions: 2, rural_folk: 1, industrialists: -2, landowners: -2 }),
  ] },
  trade: { name: 'Trade Policy', laws: [
    L('mercantilism', 'Mercantilism', { trade: -0.12, tariffEfficiency: 0.2 }, { landowners: 1, petite_bourgeoisie: 1, industrialists: -1 }),
    L('protectionism', 'Protectionism', { trade: -0.04, industry: 0.05, tariffEfficiency: 0.1 }, { industrialists: 1, landowners: 1, rural_folk: 0, intelligentsia: -1 }),
    L('free_trade', 'Free Trade', { trade: 0.15, industry: 0.04, tariffEfficiency: -0.3 }, { industrialists: 2, intelligentsia: 1, landowners: -1, petite_bourgeoisie: -1 }),
  ] },
  labor: { name: 'Labour & Land', laws: [
    L('serfdom', 'Serfdom', { agriculture: 0.08, industry: -0.1, radicals: 0.05, literacy: -0.1 }, { landowners: 2, rural_folk: -2, intelligentsia: -2, trade_unions: -2 }),
    L('tenant_farming', 'Tenant Farming', { agriculture: 0.03, radicals: 0.02 }, { landowners: 1, rural_folk: -1, industrialists: 0 }),
    L('free_labor', 'Free Labour', { industry: 0.06, agriculture: 0.02 }, { industrialists: 1, rural_folk: 1, trade_unions: 1, landowners: -1 }),
    L('workers_protections', 'Workers Protections', { sol: 0.5, industry: -0.03, radicals: -0.04 }, { trade_unions: 2, rural_folk: 1, intelligentsia: 1, industrialists: -2 }),
  ] },
  religion_citizenship: { name: 'Religion & Citizenship', laws: [
    L('state_religion', 'State Religion', { radicals: 0.02, literacy: -0.03 }, { clergy: 2, landowners: 1, intelligentsia: -2 }),
    L('tolerated_minorities', 'Tolerated Minorities', { trade: 0.04 }, { clergy: 0, industrialists: 1, intelligentsia: 1, petite_bourgeoisie: 0 }),
    L('multicultural_citizenship', 'Multicultural Citizenship', { radicals: -0.03, trade: 0.06, literacy: 0.05 }, { intelligentsia: 2, trade_unions: 1, clergy: -2, landowners: -1 }),
    L('separation_church_state', 'Separation of Church & State', { literacy: 0.1, bureaucracy: 0.04 }, { intelligentsia: 2, industrialists: 1, clergy: -2 }),
  ] },
  military_service: { name: 'Military Service', laws: [
    L('professional_army', 'Professional Army', { military: 0.05 }, { military: 1, landowners: 1, rural_folk: 0 }),
    L('limited_conscription', 'Limited Conscription', { military: 0.1, radicals: 0.01 }, { military: 2, landowners: 0, rural_folk: -1 }),
    L('universal_conscription', 'Universal Conscription', { military: 0.18, radicals: 0.03, industry: -0.03 }, { military: 2, intelligentsia: 0, rural_folk: -2, trade_unions: -1 }),
    L('national_militia', 'National Militia', { military: 0.02, radicals: -0.02 }, { rural_folk: 1, petite_bourgeoisie: 1, military: -1, landowners: -1 }),
  ] },
  education: { name: 'Education', laws: [
    L('no_schools', 'No Public Schools', { literacy: -0.15, research: -0.1 }, { landowners: 1, clergy: 1, intelligentsia: -2 }),
    L('religious_schools', 'Religious Schools', { literacy: 0.05 }, { clergy: 2, landowners: 0, intelligentsia: -1 }),
    L('public_schools', 'Public Schools', { literacy: 0.2, research: 0.12 }, { intelligentsia: 2, industrialists: 1, clergy: -1, trade_unions: 1 }),
    L('compulsory_education', 'Compulsory Education', { literacy: 0.35, research: 0.2, radicals: -0.02 }, { intelligentsia: 2, trade_unions: 2, industrialists: 0, clergy: -2, rural_folk: 0 }),
  ] },
  slavery: { name: 'Slavery', laws: [
    L('slave_trade_allowed', 'Slave Trade Allowed', { agriculture: 0.06, radicals: 0.03, prestige: -0.08 }, { landowners: 2, industrialists: 0, intelligentsia: -2, clergy: -1, trade_unions: -2 }),
    L('slavery_allowed', 'Slavery Allowed', { agriculture: 0.04, radicals: 0.02 }, { landowners: 2, rural_folk: -1, intelligentsia: -2, trade_unions: -1 }),
    L('abolition', 'Abolition', { radicals: -0.02, prestige: 0.06, sol: 0.2 }, { landowners: -2, intelligentsia: 2, clergy: 1, trade_unions: 1, rural_folk: 1 }),
  ] },
  migration: { name: 'Migration', laws: [
    L('open_borders', 'Open Borders', { growth: 0.1, trade: 0.04, radicals: 0.01 }, { industrialists: 2, intelligentsia: 1, landowners: 0, trade_unions: -1, rural_folk: -1 }),
    L('restricted_borders', 'Restricted Borders', {}, { landowners: 1, petite_bourgeoisie: 1, industrialists: -1 }),
    L('closed_borders', 'Closed Borders', { trade: -0.06, radicals: 0.02 }, { landowners: 1, clergy: 1, industrialists: -2, intelligentsia: -2 }),
  ] },
};

export const UNIT_TYPES = {
  irregular: { name: 'Irregulars', attack: 2, defense: 3, org: 30, cost: 40, upkeep: 0.25, tech: null, frontage: 1 },
  infantry: { name: 'Line Infantry', attack: 5, defense: 6, org: 55, cost: 90, upkeep: 0.6, tech: null, frontage: 1 },
  guard: { name: 'Guard Infantry', attack: 8, defense: 8, org: 75, cost: 170, upkeep: 1.1, tech: 'army_professionalism', frontage: 1 },
  cavalry: { name: 'Cavalry', attack: 7, defense: 4, org: 50, cost: 140, upkeep: 0.9, tech: null, frontage: 1 },
  hussar: { name: 'Hussars', attack: 6, defense: 3, org: 45, cost: 120, upkeep: 0.8, tech: null, frontage: 1 },
  artillery: { name: 'Artillery', attack: 9, defense: 5, org: 40, cost: 200, upkeep: 1.2, tech: null, frontage: 1 },
  engineer: { name: 'Engineers', attack: 3, defense: 6, org: 55, cost: 150, upkeep: 0.9, tech: 'military_staff', frontage: 1 },
  dragoon: { name: 'Dragoons', attack: 6, defense: 5, org: 52, cost: 150, upkeep: 0.95, tech: null, frontage: 1 },
  cuirassier: { name: 'Cuirassiers', attack: 9, defense: 5, org: 58, cost: 190, upkeep: 1.15, tech: 'army_professionalism', frontage: 1 },
  machine_gun_company: { name: 'Machine-Gun Company', attack: 6, defense: 11, org: 48, cost: 260, upkeep: 1.4, tech: 'machine_guns', frontage: 1 },
};

// ---- Nations ----
const LAWS = {
  absolutist: { governance: 'absolute_monarchy', voting: 'no_voting', economy: 'traditionalism', trade: 'protectionism', labor: 'serfdom', religion_citizenship: 'state_religion', military_service: 'limited_conscription', education: 'religious_schools' },
  boyar: { governance: 'absolute_monarchy', voting: 'landed_voting', economy: 'traditionalism', trade: 'mercantilism', labor: 'tenant_farming', religion_citizenship: 'state_religion', military_service: 'national_militia', education: 'religious_schools' },
  ottoman: { governance: 'absolute_monarchy', voting: 'no_voting', economy: 'traditionalism', trade: 'mercantilism', labor: 'tenant_farming', religion_citizenship: 'tolerated_minorities', military_service: 'professional_army', education: 'religious_schools' },
  constitutional: { governance: 'constitutional_monarchy', voting: 'census_suffrage', economy: 'interventionism', trade: 'protectionism', labor: 'free_labor', religion_citizenship: 'tolerated_minorities', military_service: 'limited_conscription', education: 'public_schools' },
  liberal: { governance: 'constitutional_monarchy', voting: 'census_suffrage', economy: 'laissez_faire', trade: 'free_trade', labor: 'free_labor', religion_citizenship: 'tolerated_minorities', military_service: 'professional_army', education: 'public_schools' },
  republic: { governance: 'parliamentary_republic', voting: 'census_suffrage', economy: 'laissez_faire', trade: 'free_trade', labor: 'free_labor', religion_citizenship: 'separation_church_state', military_service: 'national_militia', education: 'public_schools' },
};
for (const preset of Object.values(LAWS)) {
  preset.slavery = preset.slavery || 'abolition';
  preset.migration = preset.migration || 'restricted_borders';
}
Object.assign(LAWS, {
  american: { governance: 'presidential_republic', voting: 'census_suffrage', economy: 'laissez_faire', trade: 'protectionism', labor: 'free_labor', religion_citizenship: 'separation_church_state', military_service: 'national_militia', education: 'public_schools', slavery: 'slavery_allowed', migration: 'open_borders' },
  latin: { governance: 'presidential_republic', voting: 'census_suffrage', economy: 'interventionism', trade: 'protectionism', labor: 'tenant_farming', religion_citizenship: 'state_religion', military_service: 'limited_conscription', education: 'religious_schools', slavery: 'slavery_allowed', migration: 'restricted_borders' },
  settler: { governance: 'presidential_republic', voting: 'census_suffrage', economy: 'laissez_faire', trade: 'free_trade', labor: 'free_labor', religion_citizenship: 'tolerated_minorities', military_service: 'national_militia', education: 'public_schools', slavery: 'abolition', migration: 'open_borders' },
  colonial: { governance: 'constitutional_monarchy', voting: 'no_voting', economy: 'interventionism', trade: 'mercantilism', labor: 'tenant_farming', religion_citizenship: 'tolerated_minorities', military_service: 'professional_army', education: 'religious_schools', slavery: 'slavery_allowed', migration: 'restricted_borders' },
  asian_empire: { governance: 'absolute_monarchy', voting: 'no_voting', economy: 'traditionalism', trade: 'mercantilism', labor: 'tenant_farming', religion_citizenship: 'state_religion', military_service: 'limited_conscription', education: 'religious_schools', slavery: 'slavery_allowed', migration: 'closed_borders' },
});
const IG = {
  agrarian: { landowners: 34, industrialists: 5, intelligentsia: 8, clergy: 14, military: 10, rural_folk: 18, trade_unions: 1, petite_bourgeoisie: 10 },
  boyar: { landowners: 40, industrialists: 4, intelligentsia: 9, clergy: 13, military: 6, rural_folk: 18, trade_unions: 1, petite_bourgeoisie: 9 },
  industrial: { landowners: 16, industrialists: 24, intelligentsia: 12, clergy: 8, military: 8, rural_folk: 12, trade_unions: 8, petite_bourgeoisie: 12 },
  balanced: { landowners: 22, industrialists: 13, intelligentsia: 11, clergy: 11, military: 10, rural_folk: 16, trade_unions: 4, petite_bourgeoisie: 13 },
  militaryState: { landowners: 24, industrialists: 10, intelligentsia: 8, clergy: 9, military: 22, rural_folk: 15, trade_unions: 3, petite_bourgeoisie: 9 },
  planter: { landowners: 38, industrialists: 6, intelligentsia: 7, clergy: 10, military: 10, rural_folk: 16, trade_unions: 1, petite_bourgeoisie: 12 },
};
const TECH_TIER = {
  advanced: ['steam_engine', 'power_loom', 'coke_iron', 'machine_tools', 'railways', 'percussion_rifles', 'army_professionalism', 'naval_steam', 'nationalism', 'political_economy', 'bureaucracy', 'banking', 'telegraph'],
  industrial: ['steam_engine', 'coke_iron', 'percussion_rifles', 'army_professionalism', 'nationalism', 'political_economy', 'bureaucracy'],
  developing: ['percussion_rifles', 'nationalism', 'bureaucracy'],
  traditional: ['nationalism'],
};
function N(name, color, capital, leader, govType, briefing, objectives, o = {}) {
  return {
    name, color, capital, leader, govType, briefing, objectives,
    startingLaws: { ...(LAWS[o.laws || 'constitutional']) },
    igStrength: { ...(IG[o.ig || 'balanced']) },
    treasury: o.treasury ?? 600, prestige: o.prestige ?? 20,
    techs: [...(TECH_TIER[o.tech || 'developing'])],
    taxRate: o.taxRate ?? 0.22, tariffRate: o.tariffRate ?? 0.15, govSpending: o.govSpending ?? 0.5,
    suzerain: o.suzerain || null, formable: !!o.formable, featured: !!o.featured,
    playable: o.playable !== false, region: o.region || 'europe',
  };
}
const obj = (id, label, check) => ({ id, label, check });

export const NATIONS = {
  GBR: N('United Kingdom', '#b03a3a', 'london', 'William IV', 'Constitutional Monarchy',
    'The workshop of the world: coal, steam, finance and the Royal Navy give Britain unmatched reach, but Ireland festers and reform pressure grows at home. Your challenge is to stay ahead industrially while policing a continent that resents your dominance.',
    [obj('gbr_industry', 'Hold London, Manchester and Liverpool and reach 60 prestige', (s, n) => ownsAll(s, n, ['london', 'manchester', 'liverpool']) && s.nations[n].prestige >= 60),
     obj('gbr_ireland', 'Keep Ireland (Dublin and Belfast) in the Union', (s, n) => ownsAll(s, n, ['dublin', 'belfast']))],
    { laws: 'liberal', ig: 'industrial', tech: 'advanced', treasury: 2600, prestige: 95, taxRate: 0.2, tariffRate: 0.1 }),
  FRA: N('France', '#3a5fb0', 'paris', 'Louis-Philippe I', 'Constitutional Monarchy',
    'Rich, populous and restless: the July Monarchy balances bourgeois wealth against legitimist and republican discontent. France can out-produce almost anyone, but every regime since 1789 has fallen to the street or the army.',
    [obj('fra_rhine', 'Control Strasbourg and Lille (secure the north-east frontier)', (s, n) => ownsAll(s, n, ['strasbourg', 'lille'])),
     obj('fra_prestige', 'Reach 80 prestige', (s, n) => s.nations[n].prestige >= 80)],
    { laws: 'constitutional', ig: 'industrial', tech: 'advanced', treasury: 2000, prestige: 85 }),
  PRU: N('Prussia', '#4a4a55', 'berlin', 'Frederick William III', 'Absolute Monarchy',
    'A disciplined army-state with Silesian coal, Rhineland industry and a bureaucracy that actually works. Prussia is the obvious core of a future Germany — if Austria, France and the German princes allow it.',
    [obj('pru_germany', 'Unite Germany (form GER) or control 14 provinces', (s, n) => provCount(s, n) >= 14),
     obj('pru_ruhr', 'Hold the Ruhr (Essen) and Breslau', (s, n) => ownsAll(s, n, ['essen', 'breslau']))],
    { laws: 'absolutist', ig: 'militaryState', tech: 'industrial', treasury: 1400, prestige: 70 }),
  AUS: N('Austrian Empire', '#c8a028', 'vienna', 'Ferdinand I', 'Absolute Monarchy',
    'A dynastic empire of Germans, Hungarians, Czechs, Poles, Croats, Serbs, Italians and Romanians, held together by the Habsburg court and army. Nationalism is your existential threat; Transylvania, the Banat and Bukovina tie you directly to the Romanian question.',
    [obj('aus_hold', 'Hold Vienna, Prague, Budapest and Milan', (s, n) => ownsAll(s, n, ['vienna', 'prague', 'budapest', 'milan'])),
     obj('aus_transylvania', 'Retain Transylvania (Cluj, Brașov, Sibiu)', (s, n) => ownsAll(s, n, ['cluj', 'brasov', 'sibiu']))],
    { laws: 'absolutist', ig: 'agrarian', tech: 'industrial', treasury: 1500, prestige: 78 }),
  RUS: N('Russian Empire', '#205c33', 'st_petersburg', 'Nicholas I', 'Absolute Monarchy',
    'Vast, autocratic and agrarian, Russia projects power from the Baltic to the Caucasus and holds Bessarabia, taken from Moldavia in 1812. Serfdom and distance strangle reform, but sheer manpower makes Russia the arbiter of eastern Europe.',
    [obj('rus_bessarabia', 'Hold Bessarabia (Chișinău, Balti, Ismail)', (s, n) => ownsAll(s, n, ['chisinau', 'balti', 'ismail'])),
     obj('rus_blacksea', 'Hold Odessa and Kiev', (s, n) => ownsAll(s, n, ['odessa', 'kiev']))],
    { laws: 'absolutist', ig: 'agrarian', tech: 'developing', treasury: 1600, prestige: 80 }),
  OTT: N('Ottoman Empire', '#0f8a8a', 'istanbul', 'Mahmud II', 'Absolute Monarchy',
    'The sultan is reforming army and administration while Egypt defies him and Christian subjects look to Russia, Greece and Serbia for liberation. Wallachia, Moldavia and Serbia pay tribute as suzerain states; Dobruja guards your Danube flank.',
    [obj('ott_danube', 'Hold Istanbul, Ruse and Varna', (s, n) => ownsAll(s, n, ['istanbul', 'ruse', 'varna'])),
     obj('ott_balkans', 'Retain Sofia, Salonica and Sarajevo', (s, n) => ownsAll(s, n, ['sofia', 'salonica', 'sarajevo']))],
    { laws: 'ottoman', ig: 'agrarian', tech: 'developing', treasury: 1200, prestige: 55 }),
  SPA: N('Spain', '#c0392b', 'madrid', 'Isabella II (regency)', 'Constitutional Monarchy',
    'A once-global empire reduced to a fractious kingdom: Carlists contest the throne, the army makes and breaks governments, and Catalonia industrializes while the interior stagnates.',
    [obj('spa_hold', 'Hold Madrid, Barcelona and Seville', (s, n) => ownsAll(s, n, ['madrid', 'barcelona', 'seville']))],
    { laws: 'constitutional', ig: 'balanced', tech: 'developing', treasury: 700, prestige: 40 }),
  POR: N('Portugal', '#2a7a3a', 'lisbon', 'Maria II', 'Constitutional Monarchy',
    'A small Atlantic kingdom of wine, cork and colonial memory, dependent on British friendship and vulnerable to Spanish pressure.',
    [obj('por_hold', 'Hold Lisbon and Porto', (s, n) => ownsAll(s, n, ['lisbon', 'porto']))],
    { laws: 'constitutional', ig: 'balanced', tech: 'developing', treasury: 500, prestige: 28 }),
  NLD: N('Netherlands', '#e07b24', 'amsterdam', 'William I', 'Constitutional Monarchy',
    'Trading wealth, colonial income and superb ports, but Belgium has broken away and the king rules more personally than the constitution suggests.',
    [obj('nld_trade', 'Hold Amsterdam and Rotterdam', (s, n) => ownsAll(s, n, ['amsterdam', 'rotterdam']))],
    { laws: 'constitutional', ig: 'industrial', tech: 'industrial', treasury: 900, prestige: 42 }),
  BEL: N('Belgium', '#d9a821', 'brussels', 'Leopold I', 'Constitutional Monarchy',
    'Newly independent in 1830 and already one of Europe\'s densest industrial regions: Liege coal and steel, Ghent and Brussels textiles. Neutrality is guaranteed on paper; industry is your real defence.',
    [obj('bel_industry', 'Hold Brussels, Antwerp and Liege', (s, n) => ownsAll(s, n, ['brussels', 'antwerp', 'liege']))],
    { laws: 'liberal', ig: 'industrial', tech: 'industrial', treasury: 800, prestige: 36 }),
  SWE: N('Sweden-Norway', '#2a5fa8', 'stockholm', 'Charles XIV John', 'Constitutional Monarchy',
    'Bernadotte\'s Sweden, united with Norway, exports iron and timber and has traded great-power war for neutrality and reform.',
    [obj('swe_hold', 'Hold Stockholm, Gothenburg and Christiania', (s, n) => ownsAll(s, n, ['stockholm', 'gothenburg', 'christiania']))],
    { laws: 'constitutional', ig: 'balanced', tech: 'industrial', treasury: 700, prestige: 38 }),
  DEN: N('Denmark', '#a81e2e', 'copenhagen', 'Frederick VI', 'Absolute Monarchy',
    'A small kingdom with a proud navy and a German problem: Holstein ties Denmark to the German Confederation and to Prussian ambition.',
    [obj('den_hold', 'Hold Copenhagen and Kiel', (s, n) => ownsAll(s, n, ['copenhagen', 'kiel']))],
    { laws: 'absolutist', ig: 'balanced', tech: 'developing', treasury: 550, prestige: 30 }),
  SWI: N('Switzerland', '#d42a2a', 'zurich', 'Federal Diet', 'Republic (cantonal confederation)',
    'A loose confederation of cantons, mountain passes and watchmakers, neutral by geography and habit. Switzerland had no capital in 1836: the Vorort (presiding canton) rotated biennially - Bern in 1835-36, Lucerne in 1837-38, Zurich in 1839-40. There is no Bern province on this map, so the map capital is pinned to Zurich, the nearest province, as a simplification; real power is cantonal.',
    [obj('swi_hold', 'Hold Zurich and Geneva', (s, n) => ownsAll(s, n, ['zurich', 'geneva']))],
    { laws: 'republic', ig: 'balanced', tech: 'industrial', treasury: 600, prestige: 26 }),
  SAR: N('Sardinia-Piedmont', '#2a8ab0', 'turin', 'Charles Albert', 'Absolute Monarchy',
    'The most dynamic Italian state: Piedmontese army, Genoese trade, and a dynasty that may one day lead Italian unification — if Austria can be expelled from Lombardy.',
    [obj('sar_italy', 'Unite Italy (form ITA) or control Milan', (s, n) => own(s, n, 'milan'))],
    { laws: 'absolutist', ig: 'balanced', tech: 'developing', treasury: 650, prestige: 32 }),
  SIC: N('Two Sicilies', '#7a2a6e', 'naples', 'Ferdinand II', 'Absolute Monarchy',
    'Naples and Sicily: fertile, populous, sulphur-rich and misgoverned, with a Bourbon court fearing liberals more than poverty.',
    [obj('sic_hold', 'Hold Naples and Palermo', (s, n) => ownsAll(s, n, ['naples', 'palermo']))],
    { laws: 'absolutist', ig: 'agrarian', tech: 'traditional', treasury: 600, prestige: 26 }),
  PAP: N('Papal States', '#e8e0c8', 'rome', 'Gregory XVI', 'Theocracy',
    'The pope rules central Italy with French and Austrian bayonets never far away. Spiritual authority is global; temporal power is fragile.',
    [obj('pap_hold', 'Hold Rome and Bologna', (s, n) => ownsAll(s, n, ['rome', 'bologna']))],
    { laws: 'absolutist', ig: 'agrarian', tech: 'traditional', treasury: 550, prestige: 34 }),
  TUS: N('Tuscany', '#8a4a7a', 'florence', 'Leopold II', 'Absolute Monarchy (Habsburg)',
    'A comparatively well-governed Habsburg grand duchy of wine, silk and art, caught between Austrian influence and Italian nationalism.',
    [obj('tus_hold', 'Hold Florence', (s, n) => own(s, n, 'florence'))],
    { laws: 'absolutist', ig: 'balanced', tech: 'developing', treasury: 450, prestige: 22 }),
  BAV: N('Bavaria', '#4a8ac8', 'munich', 'Ludwig I', 'Constitutional Monarchy',
    'The largest south-German kingdom, Catholic and particularist, balancing Prussia and Austria while building Munich into a capital of art.',
    [obj('bav_hold', 'Hold Munich and Nuremberg', (s, n) => ownsAll(s, n, ['munich', 'nuremberg']))],
    { laws: 'constitutional', ig: 'balanced', tech: 'developing', treasury: 600, prestige: 30 }),
  SAX: N('Saxony', '#3a7a3a', 'dresden', 'Frederick Augustus II', 'Constitutional Monarchy',
    'Densely industrial Saxony, squeezed between Prussia and Austria, lives by textiles, porcelain and careful diplomacy.',
    [obj('sax_hold', 'Hold Dresden and Leipzig', (s, n) => ownsAll(s, n, ['dresden', 'leipzig']))],
    { laws: 'constitutional', ig: 'industrial', tech: 'industrial', treasury: 600, prestige: 28 }),
  HAN: N('Hanover', '#b08a2a', 'hanover', 'William IV', 'Constitutional Monarchy',
    'A north-German kingdom in personal union with Britain: William IV is king of both in 1836. When he dies in June 1837, Salic law bars Victoria from Hanover, Ernest Augustus succeeds there, and the personal union ends. Hamburg trade is at its edge and Prussia at its border.',
    [obj('han_hold', 'Hold Hanover and Hamburg', (s, n) => ownsAll(s, n, ['hanover', 'hamburg']))],
    { laws: 'constitutional', ig: 'balanced', tech: 'developing', treasury: 550, prestige: 26 }),
  WUR: N('Wurttemberg', '#6e3a2a', 'stuttgart', 'William I', 'Constitutional Monarchy',
    'A liberal-leaning south-German kingdom of wine, small farms and growing workshops around Stuttgart.',
    [obj('wur_hold', 'Hold Stuttgart', (s, n) => own(s, n, 'stuttgart'))],
    { laws: 'constitutional', ig: 'balanced', tech: 'developing', treasury: 450, prestige: 22 }),
  GRE: N('Greece', '#2a6ec8', 'athens', 'Otto I', 'Absolute Monarchy',
    'Independent since 1830 under a Bavarian king, Greece dreams of redeeming Greeks still under Ottoman rule in Thessaly, Epirus, Macedonia and Crete — the Megali Idea in embryo.',
    [obj('gre_expand', 'Control Salonica or Skopje (redeem Ottoman Greeks)', (s, n) => ownsAny(s, n, ['salonica', 'skopje'])),
     obj('gre_hold', 'Hold Athens and Patras', (s, n) => ownsAll(s, n, ['athens', 'patras']))],
    { laws: 'absolutist', ig: 'agrarian', tech: 'traditional', treasury: 400, prestige: 24 }),
  SRB: N('Serbia', '#a83a3a', 'belgrade', 'Milos Obrenovic', 'Principality (Ottoman suzerainty)',
    'An autonomous principality under Ottoman suzerainty, born of peasant revolts against the Janissaries. Belgrade still hosts an Ottoman garrison; Nis and the south remain Ottoman.',
    [obj('srb_nis', 'Control Nis', (s, n) => own(s, n, 'nis')),
     obj('srb_hold', 'Hold Belgrade and Kragujevac', (s, n) => ownsAll(s, n, ['belgrade', 'kragujevac']))],
    { laws: 'boyar', ig: 'agrarian', tech: 'traditional', treasury: 350, prestige: 18, suzerain: 'OTT' }),
  MNE: N('Montenegro', '#5a3a2a', 'cetinje', 'Petar II Petrovic-Njegos', 'Prince-Bishopric',
    'A mountain theocracy of clans that the Ottomans never fully subdued. Small, poor and fiercely independent in practice.',
    [obj('mne_hold', 'Hold Cetinje', (s, n) => own(s, n, 'cetinje'))],
    { laws: 'boyar', ig: 'agrarian', tech: 'traditional', treasury: 200, prestige: 14 }),
  WAL: N('Wallachia', '#1f4e9c', 'bucharest', 'Alexandru Ghica', 'Principality (Ottoman suzerainty)',
    'Featured start. Wallachia (Țara Românească, "the Romanian Land") is a grain-rich Danubian principality under Ottoman suzerainty and Russian "protection": tribute flows to Istanbul, boyars dominate the land, and peasants owe labour dues. Your path runs through reform, union with Moldavia, independence, and eventually Transylvania, Bessarabia and Dobruja. Pronunciation: București = boo-koo-RESHT; boyar = boy-YAR.',
    [obj('wal_union', 'Unite with Moldavia: control București and Iași', (s, n) => ownsAll(s, n, ['bucharest', 'iasi'])),
     obj('wal_danube', 'Hold the Danube ports Brăila and Giurgiu', (s, n) => ownsAll(s, n, ['braila', 'giurgiu'])),
     obj('wal_oil', 'Develop Ploiești oil (research Oil Drilling)', (s, n) => own(s, n, 'ploiesti') && s.nations[n].techs.includes('oil_drilling'))],
    { laws: 'boyar', ig: 'boyar', tech: 'traditional', treasury: 440, prestige: 16, suzerain: 'OTT', featured: true, taxRate: 0.27, tariffRate: 0.15, govSpending: 0.4 }),
  MOL: N('Moldavia', '#9e2a2a', 'iasi', 'Mihail Sturdza', 'Principality (Ottoman suzerainty)',
    'Featured start. Moldavia, Stephen the Great\'s old principality, lost Bukovina to Austria (1775) and Bessarabia to Russia (1812), and pays tribute to Istanbul while Russian consuls watch Iași. Wine, grain and timber fund a boyar state; union with Wallachia is the great project of the generation. Pronunciation: Iași = YASH; Stephen = Ștefan cel Mare, shteh-FAHN chel MAH-reh.',
    [obj('mol_union', 'Unite with Wallachia: control Iași and București', (s, n) => ownsAll(s, n, ['iasi', 'bucharest'])),
     obj('mol_galati', 'Hold Galați, the Danube port', (s, n) => own(s, n, 'galati')),
     obj('mol_bessarabia', 'Recover Bessarabia (Chișinău)', (s, n) => own(s, n, 'chisinau'))],
    { laws: 'boyar', ig: 'boyar', tech: 'traditional', treasury: 430, prestige: 15, suzerain: 'OTT', featured: true, taxRate: 0.28, tariffRate: 0.15, govSpending: 0.34 }),
  EGY: N('Egypt', '#c8a83a', 'cairo', 'Muhammad Ali', 'Pashalik (nominal Ottoman suzerainty)',
    'Muhammad Ali has built a modern army, cotton economy and state factories, and recently humiliated the sultan in Syria. Egypt is Ottoman in name and a great power in ambition.',
    [obj('egy_hold', 'Hold Cairo and Alexandria', (s, n) => ownsAll(s, n, ['cairo', 'alexandria']))],
    { laws: 'ottoman', ig: 'militaryState', tech: 'developing', treasury: 900, prestige: 44, suzerain: 'OTT' }),
  // ---- Americas ----
  USA: N('United States', '#3a4a8a', 'washington', 'Andrew Jackson', 'Presidential Republic',
    'A young republic of 15 million, stretching from Maine to the Mississippi, with slavery entrenched in the South, cotton king, and settlers pouring west. Immigration, railroads and free land promise explosive growth - if the slavery question does not tear the Union apart first.',
    [obj('usa_west', 'Reach the Pacific: control San Francisco and Los Angeles', (s, n) => ownsAll(s, n, ['san_francisco', 'los_angeles'])),
     obj('usa_union', 'Hold Washington, New York and New Orleans', (s, n) => ownsAll(s, n, ['washington', 'new_york', 'new_orleans'])),
     obj('usa_prestige', 'Reach 75 prestige', (s, n) => s.nations[n].prestige >= 75)],
    { laws: 'american', ig: 'industrial', tech: 'industrial', treasury: 1800, prestige: 55, taxRate: 0.12, tariffRate: 0.25, govSpending: 0.35, region: 'americas' }),
  MEX: N('Mexico', '#2a7a4a', 'mexico_city', 'Antonio Lopez de Santa Anna', 'Presidential Republic',
    'Fifteen years after independence, Mexico claims Texas, California and New Mexico but barely governs them. Santa Anna\'s centralism, an empty treasury and American settlers on the northern frontier threaten a vast, fragile republic.',
    [obj('mex_north', 'Hold Texas and California (Houston and San Francisco)', (s, n) => ownsAll(s, n, ['houston', 'san_francisco'])),
     obj('mex_capital', 'Hold Mexico City and Veracruz', (s, n) => ownsAll(s, n, ['mexico_city', 'veracruz']))],
    { laws: 'latin', ig: 'agrarian', tech: 'developing', treasury: 600, prestige: 30, region: 'americas' }),
  TEX: N('Republic of Texas', '#c8a83a', 'austin', 'Sam Houston', 'Presidential Republic',
    'Independent since San Jacinto in 1836, Texas is a slaveholding cotton frontier republic recognized by Washington but not by Mexico. Annexation to the United States, or survival alone, is the question of the decade. Capital note: in 1836 the government sat at Washington-on-the-Brazos, then Columbia; Houston was founded in 1836 and became capital only in 1837, and Austin was chosen later still. The map capital is therefore pinned to the Austin (central Texas) province, which stands in for the 1836 seat of government.',
    [obj('tex_hold', 'Hold the Houston, Austin and Dallas provinces', (s, n) => ownsAll(s, n, ['houston', 'austin', 'dallas']))],
    { laws: 'american', ig: 'planter', tech: 'developing', treasury: 250, prestige: 16, taxRate: 0.1, tariffRate: 0.2, govSpending: 0.35, region: 'americas' }),
  BRA: N('Empire of Brazil', '#2a8a5a', 'rio', 'Pedro II (regency)', 'Constitutional Monarchy',
    'The largest state in South America, a slave empire exporting coffee and sugar under a boy-emperor and fractious regents. Provincial revolts, British pressure against the slave trade, and the Plata rivalry define the reign ahead.',
    [obj('bra_coffee', 'Hold Rio, Sao Paulo and Salvador', (s, n) => ownsAll(s, n, ['rio', 'sao_paulo', 'salvador'])),
     obj('bra_amazon', 'Hold Belem and Manaus (the Amazon)', (s, n) => ownsAll(s, n, ['belem', 'manaus']))],
    { laws: 'constitutional', ig: 'planter', tech: 'developing', treasury: 900, prestige: 35, govSpending: 0.65, region: 'americas' }),
  ARG: N('Argentine Confederation', '#6ab0d8', 'buenos_aires', 'Juan Manuel de Rosas', 'Confederation (caudillo rule)',
    'Rosas dominates the pampas provinces from Buenos Aires, controlling customs and cattle wealth. European immigration and wool exports could transform Argentina - once caudillo politics allows a real state.',
    [obj('arg_plata', 'Hold Buenos Aires and Cordoba', (s, n) => ownsAll(s, n, ['buenos_aires', 'cordoba'])),
     obj('arg_pop', 'Reach 2.5 million population through immigration', (s, n) => Object.values(s.provinces).filter((p) => p.owner === n).reduce((a, p) => a + p.pop, 0) >= 2500)],
    { laws: 'settler', ig: 'agrarian', tech: 'developing', treasury: 600, prestige: 28, region: 'americas' }),
  CHL: N('Chile', '#a83a4a', 'santiago', 'Jose Joaquin Prieto', 'Presidential Republic',
    'The most stable republic in Spanish America: wheat, copper and a disciplined army under a conservative constitution. The Peru-Bolivian Confederation to the north looks like a threat and an opportunity.',
    [obj('chl_hold', 'Hold Santiago and Valparaiso', (s, n) => ownsAll(s, n, ['santiago', 'valparaiso'])),
     obj('chl_north', 'Control Antofagasta (the nitrate coast)', (s, n) => own(s, n, 'antofagasta'))],
    { laws: 'latin', ig: 'balanced', tech: 'developing', treasury: 550, prestige: 27, region: 'americas' }),
  PER: N('Peru', '#c84a4a', 'lima', 'Luis Jose de Orbegoso', 'Presidential Republic',
    'Silver, coastal cotton and the memory of viceregal grandeur. Santa Cruz has just bound Peru to Bolivia in confederation; Chile and Argentina are mobilizing against it.',
    [obj('per_hold', 'Hold Lima and Arequipa', (s, n) => ownsAll(s, n, ['lima', 'arequipa']))],
    { laws: 'latin', ig: 'agrarian', tech: 'developing', treasury: 500, prestige: 26, region: 'americas' }),
  BOL: N('Bolivia', '#8a6a2a', 'la_paz', 'Andres de Santa Cruz', 'Presidential Republic',
    'Landlocked in spirit if not yet in fact, Bolivia holds Potosi silver and a Pacific coast at Antofagasta. Santa Cruz\'s confederation with Peru is the boldest project in the Andes.',
    [obj('bol_coast', 'Hold La Paz, Potosi and Antofagasta', (s, n) => ownsAll(s, n, ['la_paz', 'potosi', 'antofagasta']))],
    { laws: 'latin', ig: 'agrarian', tech: 'traditional', treasury: 420, prestige: 22, region: 'americas' }),
  PRY: N('Paraguay', '#9e3a4a', 'asuncion', 'Jose Gaspar Rodriguez de Francia', 'Dictatorship',
    'Francia\'s hermit republic: state monopolies, no foreign trade, a Guarani peasantry and a growing army. Isolation preserves independence - at a price.',
    [obj('pry_hold', 'Hold Asuncion', (s, n) => own(s, n, 'asuncion'))],
    { laws: 'absolutist', ig: 'agrarian', tech: 'traditional', treasury: 380, prestige: 18, region: 'americas' }),
  URY: N('Uruguay', '#2456a8', 'montevideo', 'Manuel Oribe', 'Presidential Republic',
    'The buffer state between Argentina and Brazil, rich in cattle and divided between Blancos and Colorados. Montevideo\'s port is the prize every caudillo covets.',
    [obj('ury_hold', 'Hold Montevideo', (s, n) => own(s, n, 'montevideo'))],
    { laws: 'latin', ig: 'agrarian', tech: 'developing', treasury: 320, prestige: 18, region: 'americas' }),
  COL: N('New Granada', '#d8b83a', 'bogota', 'Francisco de Paula Santander', 'Presidential Republic',
    'Bolivar\'s Gran Colombia has split into New Granada, Venezuela and Ecuador. Coffee, gold and the Panama isthmus give Bogota leverage far beyond its army.',
    [obj('col_panama', 'Hold Bogota and Panama', (s, n) => ownsAll(s, n, ['bogota', 'panama']))],
    { laws: 'latin', ig: 'balanced', tech: 'developing', treasury: 480, prestige: 24, region: 'americas' }),
  VEN: N('Venezuela', '#7a3a6e', 'caracas', 'Jose Maria Vargas', 'Presidential Republic',
    'Cacao, coffee and cattle llanos under the shadow of Paez and the independence generation. Oil under Lake Maracaibo is still a curiosity.',
    [obj('ven_hold', 'Hold Caracas', (s, n) => own(s, n, 'caracas'))],
    { laws: 'latin', ig: 'agrarian', tech: 'developing', treasury: 400, prestige: 21, region: 'americas' }),
  ECU: N('Ecuador', '#3a7ab0', 'quito', 'Vicente Rocafuerte', 'Presidential Republic',
    'An Andean republic of highland haciendas and coastal cacao, born from Gran Colombia\'s collapse and watched by Peru.',
    [obj('ecu_hold', 'Hold Quito', (s, n) => own(s, n, 'quito'))],
    { laws: 'latin', ig: 'agrarian', tech: 'traditional', treasury: 340, prestige: 18, region: 'americas' }),
  CAM: N('Central America', '#3a7ab8', 'guatemala', 'Francisco Morazan', 'Federal Republic',
    'Morazan\'s liberal federation of Guatemala, Honduras, El Salvador, Nicaragua and Costa Rica is fraying under conservative and provincial pressure. A trans-isthmian canal is the dream that could fund it.',
    [obj('cam_hold', 'Hold Guatemala City', (s, n) => own(s, n, 'guatemala'))],
    { laws: 'republic', ig: 'balanced', tech: 'traditional', treasury: 300, prestige: 17, region: 'americas' }),
  CAN: N('British North America', '#a83a3a', 'montreal', 'Lord Gosford (Governor General)', 'Colonial (British suzerainty)',
    'Upper and Lower Canada, the Maritimes and Hudson\'s Bay territories: French habitants, Loyalist settlers and fur traders under London\'s rule. Responsible government, rebellion and eventual confederation lie ahead. Capital note: British North America had no single capital in 1836 - Toronto was only Upper Canada\'s capital, Quebec City was Lower Canada\'s, and Halifax governed Nova Scotia. The map capital is pinned to Montreal, the largest city and St Lawrence entrepot, for this aggregate.',
    [obj('can_hold', 'Hold Toronto, Montreal and Halifax', (s, n) => ownsAll(s, n, ['toronto', 'montreal', 'halifax'])),
     obj('can_west', 'Hold Winnipeg and Vancouver (span the continent)', (s, n) => ownsAll(s, n, ['winnipeg', 'vancouver']))],
    { laws: 'constitutional', ig: 'balanced', tech: 'industrial', treasury: 700, prestige: 30, suzerain: 'GBR', region: 'americas' }),
  HAI: N('Haiti', '#2a3a8a', 'port_au_prince', 'Jean-Pierre Boyer', 'Presidential Republic',
    'The black republic born of slave revolution still pays France an indemnity for recognition and rules all of Hispaniola. Sugar has collapsed; smallholder coffee sustains a proud, isolated state.',
    [obj('hai_hold', 'Hold Port-au-Prince', (s, n) => own(s, n, 'port_au_prince'))],
    { laws: 'latin', ig: 'agrarian', tech: 'traditional', treasury: 280, prestige: 20, region: 'americas' }),
  CSA: N('Confederate States', '#8a8a7a', 'richmond', 'Jefferson Davis', 'Confederation (slaveholding republic)',
    'A confederacy of seceded slave states, formed to protect slavery and states\' rights against the Union. Cotton diplomacy and defensive war are its hopes; emancipation is its nightmare.',
    [obj('csa_hold', 'Hold Richmond, Atlanta and New Orleans', (s, n) => ownsAll(s, n, ['richmond', 'atlanta', 'new_orleans']))],
    { laws: 'american', ig: 'planter', tech: 'developing', treasury: 500, prestige: 25, formable: true, region: 'americas' }),
  // ---- Asia ----
  QIN: N('Qing China', '#d8b83a', 'beijing', 'Daoguang Emperor', 'Absolute Monarchy (empire)',
    'Four hundred million people, the world\'s largest economy, and a Manchu dynasty ruling through Confucian bureaucracy. Opium imports, silver drain, population pressure and British gunboats at Canton threaten a crisis the court barely understands.',
    [obj('qin_hold', 'Hold Beijing, Nanjing and Guangzhou', (s, n) => ownsAll(s, n, ['beijing', 'nanjing', 'guangzhou'])),
     obj('qin_coast', 'Hold Shanghai and Hong Kong', (s, n) => ownsAll(s, n, ['shanghai', 'hong_kong']))],
    { laws: 'asian_empire', ig: 'agrarian', tech: 'traditional', treasury: 3000, prestige: 70, taxRate: 0.15, tariffRate: 0.08, govSpending: 0.5, region: 'asia' }),
  JPN: N('Tokugawa Japan', '#b03a5a', 'tokyo', 'Tokugawa Ienari (shogun)', 'Shogunate (feudal)',
    'Thirty million people in a closed, urbanized, literate society under the Tokugawa shogunate. Dutch learning seeps through Nagasaki; famine and samurai debt corrode the old order. When the black ships come, Japan must adapt or fall.',
    [obj('jpn_hold', 'Hold Edo, Kyoto and Osaka', (s, n) => ownsAll(s, n, ['tokyo', 'kyoto', 'osaka'])),
     obj('jpn_modern', 'Research Steam Engine', (s, n) => s.nations[n].techs.includes('steam_engine'))],
    { laws: 'asian_empire', ig: 'militaryState', tech: 'traditional', treasury: 1200, prestige: 42, taxRate: 0.2, tariffRate: 0.05, govSpending: 0.45, region: 'asia' }),
  IND: N('British India', '#c85a3a', 'calcutta', 'Lord Auckland (Governor-General)', 'Colonial (East India Company)',
    'The East India Company rules Bengal, Madras and Bombay directly and dominates the rest through subsidiary alliances. Land revenue and opium finance the largest army in Asia; sepoy discontent simmers beneath.',
    [obj('ind_hold', 'Hold Calcutta, Bombay and Madras', (s, n) => ownsAll(s, n, ['calcutta', 'bombay', 'madras'])),
     obj('ind_punjab', 'Control Lahore (the Punjab)', (s, n) => own(s, n, 'lahore'))],
    { laws: 'colonial', ig: 'balanced', tech: 'industrial', treasury: 2000, prestige: 52, govSpending: 0.72, suzerain: 'GBR', region: 'asia' }),
  PRI: N('Indian Princely States', '#c25a86', 'hyderabad', 'Princely rulers', 'Princely states (British paramountcy)',
    'Hyderabad, Mysore, Awadh, Sindh and Ranjit Singh\'s Sikh Empire: an aggregate of courts that keep their thrones by British sufferance. Annexation by lapse or war is the standing threat.',
    [obj('pri_hold', 'Hold Hyderabad, Lucknow and Lahore', (s, n) => ownsAll(s, n, ['hyderabad', 'lucknow', 'lahore']))],
    { laws: 'absolutist', ig: 'agrarian', tech: 'traditional', treasury: 900, prestige: 30, suzerain: 'IND', region: 'asia' }),
  SIA: N('Siam', '#a83a6e', 'bangkok', 'Rama III', 'Absolute Monarchy',
    'A Buddhist kingdom trading rice and teak, balancing British Burma against French Vietnam. Diplomacy and timely reform are Siam\'s survival strategy.',
    [obj('sia_hold', 'Hold Bangkok', (s, n) => own(s, n, 'bangkok'))],
    { laws: 'asian_empire', ig: 'agrarian', tech: 'traditional', treasury: 600, prestige: 28, region: 'asia' }),
  IRN: N('Persia', '#4a7ab0', 'tehran', 'Mohammad Shah Qajar', 'Absolute Monarchy',
    'Qajar Persia, shorn of the Caucasus by Russia and pressed by British India, dreams of Herat while selling offices to pay the court. Reformers and ulama pull opposite ways.',
    [obj('irn_hold', 'Hold Tehran and Isfahan', (s, n) => ownsAll(s, n, ['tehran', 'isfahan'])),
     obj('irn_herat', 'Control Herat', (s, n) => own(s, n, 'herat'))],
    { laws: 'absolutist', ig: 'agrarian', tech: 'traditional', treasury: 700, prestige: 32, region: 'asia' }),
  AFG: N('Afghanistan', '#6e7a3a', 'kabul', 'Dost Mohammad Khan', 'Emirate',
    'Dost Mohammad is reuniting the Afghan emirates while Britain and Russia watch the passes. Whoever holds Kabul holds the road to India - and its graveyard of armies.',
    [obj('afg_hold', 'Hold Kabul, Herat and Kandahar', (s, n) => ownsAll(s, n, ['kabul', 'herat', 'kandahar']))],
    { laws: 'absolutist', ig: 'militaryState', tech: 'traditional', treasury: 350, prestige: 22, region: 'asia' }),
  KOR: N('Joseon Korea', '#4a6ec8', 'seoul', 'Heonjong (regency)', 'Absolute Monarchy',
    'A Confucian kingdom in China\'s tributary order, closed to Westerners and governed through regent clans. Japan, Russia and China will all reach for the peninsula.',
    [obj('kor_hold', 'Hold Seoul', (s, n) => own(s, n, 'seoul'))],
    { laws: 'asian_empire', ig: 'agrarian', tech: 'traditional', treasury: 500, prestige: 26, region: 'asia' }),
  VIE: N('Vietnam', '#c86a1e', 'hanoi', 'Minh Mang', 'Absolute Monarchy (empire)',
    'The Nguyen empire unifies Tonkin, Annam and Cochinchina under a Confucian court hostile to Christian missions. French gunboats are the gathering storm.',
    [obj('vie_hold', 'Hold Hanoi and Saigon', (s, n) => ownsAll(s, n, ['hanoi', 'saigon']))],
    { laws: 'asian_empire', ig: 'agrarian', tech: 'traditional', treasury: 550, prestige: 27, region: 'asia' }),
  BUR: N('Burma', '#8a5a2a', 'rangoon', 'Tharawaddy Min', 'Absolute Monarchy',
    'The Konbaung kingdom, shorn of Arakan and Tenasserim by Britain in 1826, exports teak and rice from Rangoon and watches the Company frontier.',
    [obj('bur_hold', 'Hold Rangoon', (s, n) => own(s, n, 'rangoon'))],
    { laws: 'asian_empire', ig: 'agrarian', tech: 'traditional', treasury: 450, prestige: 24, region: 'asia' }),
  TPG: N('Taiping Heavenly Kingdom', '#d84a3a', 'nanjing', 'Hong Xiuquan', 'Theocratic kingdom',
    'Hong Xiuquan\'s God-worshipping rebels proclaim a Heavenly Kingdom of Great Peace: land reform, equality of the sexes, and war on the Manchu Qing. Nanjing is their New Jerusalem.',
    [obj('tpg_hold', 'Hold Nanjing and Wuhan', (s, n) => ownsAll(s, n, ['nanjing', 'wuhan']))],
    { laws: 'absolutist', ig: 'agrarian', tech: 'traditional', treasury: 400, prestige: 25, formable: true, region: 'asia' }),
  // ---- Africa / Middle East ----
  ETH: N('Ethiopia', '#3a9e4a', 'gondar', 'Sahle Dengel (nominal emperor)', 'Empire (Era of the Princes)',
    'An ancient Christian empire fragmented among regional princes, with Gondar\'s emperors reigning in name. Coffee, gold and highland armies await a unifier; Egypt and European colonizers circle the coast.',
    [obj('eth_hold', 'Hold Gondar and Harar', (s, n) => ownsAll(s, n, ['gondar', 'harar']))],
    { laws: 'absolutist', ig: 'agrarian', tech: 'traditional', treasury: 400, prestige: 26, region: 'africa' }),
  ZUL: N('Zulu Kingdom', '#5a3a1a', 'zululand', 'Dingane', 'Kingdom (age-regiments)',
    'Shaka\'s military kingdom under Dingane, its regiments still the most feared infantry in southern Africa. Boer trekkers and British traders press its borders.',
    [obj('zul_hold', 'Hold Zululand', (s, n) => own(s, n, 'zululand'))],
    { laws: 'absolutist', ig: 'militaryState', tech: 'traditional', treasury: 250, prestige: 20, region: 'africa' }),
  TRV: N('Boer Republics', '#b87a3a', 'pretoria', 'Boer commandants', 'Republics (trekker aggregate)',
    'Aggregate note: this tag represents the Boer republics before they existed as states. In 1836 the Great Trek was only beginning, as trekkers fleeing British abolition founded Natalia and interior republics; the South African Republic (Transvaal) dates to 1852 and the Orange Free State to 1854. The capital province keeps its later label, Pretoria, but that town was founded only in 1855 - in 1836 the province is simply the Transvaal interior. Diamonds and gold lie under their farms.',
    [obj('trv_hold', 'Hold the Pretoria (Transvaal interior; town founded 1855) and Bloemfontein provinces', (s, n) => ownsAll(s, n, ['pretoria', 'bloemfontein'])),
     obj('trv_gold', 'Control Kimberley (the diamond fields)', (s, n) => own(s, n, 'kimberley'))],
    { laws: 'settler', ig: 'agrarian', tech: 'traditional', treasury: 300, prestige: 18, region: 'africa' }),
  MOR: N('Morocco', '#14663c', 'fez', 'Abd al-Rahman', 'Sultanate',
    'The Sharifian sultanate balances French Algeria, Spanish presidios and British trade, aiding Abd al-Qadir across the border while guarding its own independence.',
    [obj('mor_hold', 'Hold Fez and Marrakech', (s, n) => ownsAll(s, n, ['fez', 'marrakech']))],
    { laws: 'absolutist', ig: 'agrarian', tech: 'traditional', treasury: 500, prestige: 28, region: 'africa' }),
  SOK: N('Sokoto Caliphate', '#3a9e3a', 'sokoto_city', 'Muhammed Bello', 'Caliphate',
    'West Africa\'s largest state: a jihad-born caliphate of Hausa emirates taxing savanna trade to the Sahara, with Kano\'s dyers and Sokoto\'s scholars as its glory.',
    [obj('sok_hold', 'Hold Sokoto and Kano', (s, n) => ownsAll(s, n, ['sokoto_city', 'kano']))],
    { laws: 'ottoman', ig: 'agrarian', tech: 'traditional', treasury: 550, prestige: 30, region: 'africa' }),
  LBR: N('Liberia', '#3a5a9e', 'monrovia', 'ACS governors', 'Republic (settler)',
    'A republic of freed American slaves on the West African coast, sponsored by the American Colonization Society and ruling indigenous peoples it barely knows.',
    [obj('lbr_hold', 'Hold Monrovia', (s, n) => own(s, n, 'monrovia'))],
    { laws: 'american', ig: 'balanced', tech: 'developing', treasury: 220, prestige: 16, region: 'africa' }),
  MAD: N('Madagascar', '#9e3a5a', 'antananarivo', 'Ranavalona I', 'Kingdom (Merina)',
    'Ranavalona\'s Merina kingdom dominates the highlands and expels missionaries, defying French designs on the island with isolation and forced labour.',
    [obj('mad_hold', 'Hold Antananarivo', (s, n) => own(s, n, 'antananarivo'))],
    { laws: 'absolutist', ig: 'agrarian', tech: 'traditional', treasury: 380, prestige: 22, region: 'africa' }),
  MAH: N('Mahdist Sudan', '#e8e0d0', 'khartoum', 'Muhammad Ahmad (the Mahdi)', 'Theocratic state',
    'The Mahdi\'s Ansar rise against Egyptian taxation and foreign rule, proclaiming a purified Islamic state on the Nile. Khartoum is their prize.',
    [obj('mah_hold', 'Hold Khartoum', (s, n) => own(s, n, 'khartoum'))],
    { laws: 'absolutist', ig: 'militaryState', tech: 'traditional', treasury: 300, prestige: 22, formable: true, region: 'africa' }),
  UNC: N('Uncolonized Lands', '#9a9484', 'kinshasa', '—', 'Native states (aggregate)',
    'Not a single state: the kingdoms, chiefdoms and peoples of the interior - Congo basin, East Africa, the Great Plains, Patagonia and beyond - not yet colonized by any empire. Their lands can be colonized, at a cost in money, time and native resistance.',
    [obj('unc_hold', 'Hold Kinshasa', (s, n) => own(s, n, 'kinshasa'))],
    { laws: 'absolutist', ig: 'agrarian', tech: 'traditional', treasury: 100, prestige: 0, playable: false, taxRate: 0.08, tariffRate: 0.05, govSpending: 0.2, region: 'africa' }),
  // Formables (not alive in 1836; created via sim.formNation)
  ROM: N('Romania', '#2456c8', 'bucharest', '—', 'United Principalities / Kingdom',
    'The united Romanian state: Wallachia and Moldavia joined, with Transylvania, Bessarabia and Dobruja as the irredenta. Independence from Ottoman suzerainty, a constitution, oil at Ploiești and a Black Sea port at Constanța are the milestones; the name Romania itself, official only from the 1860s, is part of the claim. Historically, Carol of Hohenzollern-Sigmaringen arrived in May 1866 aged 27 (he had been 26 at Cuza\'s February abdication) to take the throne. Its dorobanți infantry carry a beloved folk etymology - from dor, longing - but the word is generally derived via German Trabant (bodyguard) through Slavic and Hungarian intermediaries; treat the dor derivation as folk etymology, not linguistics.',
    [obj('rom_greater', 'Greater Romania: control București, Iași, Cluj and Chișinău', (s, n) => ownsAll(s, n, ['bucharest', 'iasi', 'cluj', 'chisinau'])),
     obj('rom_sea', 'Hold Constanța (Black Sea outlet)', (s, n) => own(s, n, 'constanta')),
     obj('rom_transylvania', 'Control Cluj, Brașov and Timișoara', (s, n) => ownsAll(s, n, ['cluj', 'brasov', 'timisoara']))],
    { laws: 'constitutional', ig: 'balanced', tech: 'developing', treasury: 700, prestige: 30, formable: true, featured: true }),
  GER: N('Germany', '#333340', 'berlin', '—', 'Empire',
    'A united Germany under Prussian leadership: Ruhr coal, Silesian steel and a general staff. France and Austria will not accept it quietly.',
    [obj('ger_hold', 'Hold Berlin, Munich, Dresden and Hanover', (s, n) => ownsAll(s, n, ['berlin', 'munich', 'dresden', 'hanover']))],
    { laws: 'constitutional', ig: 'militaryState', tech: 'industrial', treasury: 1600, prestige: 70, formable: true }),
  ITA: N('Italy', '#2a8a4a', 'rome', '—', 'Kingdom',
    'A united Italy from Piedmont to Sicily, with Rome as capital and Austria expelled from Lombardy-Venetia as the unfinished business.',
    [obj('ita_hold', 'Hold Rome, Turin, Milan and Naples', (s, n) => ownsAll(s, n, ['rome', 'turin', 'milan', 'naples']))],
    { laws: 'constitutional', ig: 'balanced', tech: 'developing', treasury: 1100, prestige: 45, formable: true }),
};

// ---- Generals (pool; later-era names included for long games) ----
// Era gates (military.js): assignable only when
//   max(from, born + 18) <= year <= died   (commanding in the death year is
// allowed; there is no retirement age - Wellington was 67 and Radetzky 70
// in 1836 and both historically still held high command then).
// `from` = first year of plausible army-level command/rank, which is
// usually later than born+18 (e.g. Carol I, b.1839, from his 1866 accession).
const G = (name, nation, attack, defense, trait, nations, from, born, died) =>
  ({ name, nation, attack, defense, trait, nations: nations || [nation], from: from ?? 1836, born, died });
export const GENERALS = {
  wellington: G('Duke of Wellington', 'GBR', 4, 6, 'Defensive master', null, 1836, 1769, 1852),
  napier: G('Charles Napier', 'GBR', 5, 3, 'Aggressive', null, 1836, 1782, 1853),
  raglan: G('Lord Raglan', 'GBR', 2, 3, 'Cautious', null, 1836, 1788, 1855),
  soult: G('Marshal Soult', 'FRA', 4, 4, 'Organizer', null, 1836, 1769, 1851),
  bugeaud: G('Thomas Bugeaud', 'FRA', 5, 4, 'Colonial warfare', null, 1836, 1784, 1849),
  macmahon: G('Patrice de MacMahon', 'FRA', 4, 3, 'Brave', null, 1855, 1808, 1893),
  bazaine: G('Francois Bazaine', 'FRA', 2, 4, 'Entrencher', null, 1855, 1811, 1888),
  wrangel: G('Friedrich von Wrangel', 'PRU', 4, 3, 'Cavalryman', null, 1836, 1784, 1877),
  moltke: G('Helmuth von Moltke', 'PRU', 6, 5, 'Strategist', ['PRU', 'GER'], 1857, 1800, 1891),
  roon: G('Albrecht von Roon', 'PRU', 3, 4, 'Reformer', ['PRU', 'GER'], 1859, 1803, 1879),
  radetzky: G('Joseph Radetzky', 'AUS', 5, 5, 'Old soldier', null, 1836, 1766, 1858),
  haynau: G('Julius von Haynau', 'AUS', 4, 2, 'Ruthless', null, 1848, 1786, 1853),
  benedek: G('Ludwig von Benedek', 'AUS', 3, 3, 'Unlucky', null, 1859, 1804, 1881),
  paskevich: G('Ivan Paskevich', 'RUS', 4, 4, 'Siege specialist', null, 1836, 1782, 1856),
  // Mikhail Dmitrievich Gorchakov (Crimean War commander), not his cousin
  // Alexander the diplomat (1798-1883).
  gorchakov: G('Mikhail Gorchakov', 'RUS', 3, 4, 'Cautious', null, 1836, 1793, 1861),
  totleben: G('Eduard Totleben', 'RUS', 2, 6, 'Fortification engineer', null, 1854, 1818, 1884),
  skobelev: G('Mikhail Skobelev', 'RUS', 6, 3, 'White General', null, 1873, 1843, 1882),
  omar_pasha: G('Omar Pasha', 'OTT', 5, 4, 'Reformer', null, 1853, 1806, 1871),
  osman_pasha: G('Osman Pasha', 'OTT', 3, 6, 'Lion of Plevna', null, 1870, 1832, 1900),
  espartero: G('Baldomero Espartero', 'SPA', 4, 3, 'Political general', null, 1836, 1793, 1879),
  narvaez: G('Ramon Narvaez', 'SPA', 3, 3, 'Iron hand', null, 1836, 1800, 1868),
  la_marmora: G('Alfonso La Marmora', 'SAR', 3, 4, 'Organizer', ['SAR', 'ITA'], 1848, 1804, 1878),
  garibaldi: G('Giuseppe Garibaldi', 'SAR', 6, 2, 'Guerrilla hero', ['SAR', 'ITA', 'SIC', 'PAP'], 1848, 1807, 1882),
  ibrahim_pasha: G('Ibrahim Pasha', 'EGY', 5, 4, 'Modernizer', null, 1836, 1789, 1848),
  bernadotte: G('Charles XIV John', 'SWE', 4, 4, 'Former marshal', null, 1836, 1763, 1844),
  kolokotronis: G('Theodoros Kolokotronis', 'GRE', 4, 4, 'Mountain fighter', null, 1836, 1770, 1843),
  magheru: G('Gheorghe Magheru', 'WAL', 4, 4, '1848 revolutionary', ['WAL', 'ROM'], 1848, 1804, 1880),
  florescu: G('Ioan Emanoil Florescu', 'WAL', 3, 4, 'Army organizer', ['WAL', 'ROM'], 1859, 1819, 1893),
  carol_i: G('Carol I', 'ROM', 4, 5, 'Soldier-king', ['ROM', 'WAL', 'MOL'], 1866, 1839, 1914),
  averescu: G('Alexandru Averescu', 'ROM', 5, 4, 'Maneuverist', ['ROM'], 1895, 1859, 1938),
  prezan: G('Constantin Prezan', 'ROM', 3, 5, 'Staff chief', ['ROM'], 1895, 1861, 1943),
  grigorescu: G('Eremia Grigorescu', 'ROM', 4, 6, 'Defender of Marasesti', ['ROM'], 1895, 1863, 1919),
  culcer: G('Ioan Culcer', 'ROM', 3, 3, 'Steady', ['ROM'], 1890, 1853, 1928),
  leopold_bel: G('Leopold I', 'BEL', 2, 4, 'Diplomat-king', null, 1836, 1790, 1865),
  chazal: G('Pierre Chazal', 'BEL', 3, 4, 'Reformer', null, 1836, 1808, 1892),
};

// Named admirals (same era gate as generals; fleet.admiral). Promoted
// generic admirals come from the officer pool - see military.js
// promoteGeneral(state, nation, { kind: 'admiral' }).
export const ADMIRALS = {
  codrington: G('Edward Codrington', 'GBR', 4, 4, 'Navarino veteran', null, 1836, 1770, 1851),
  stopford: G('Robert Stopford', 'GBR', 3, 4, 'Steady', null, 1836, 1768, 1847),
  joinville: G('Prince de Joinville', 'FRA', 4, 3, 'Steam advocate', null, 1844, 1818, 1900),
  tegetthoff: G('Wilhelm von Tegetthoff', 'AUS', 5, 4, 'Lissa victor', null, 1864, 1827, 1871),
  farragut: G('David Farragut', 'USA', 5, 3, 'Damn the torpedoes', null, 1862, 1801, 1870),
  hobart_pasha: G('Hobart Pasha', 'OTT', 4, 3, 'British renegade', null, 1867, 1822, 1886),
  makarov: G('Stepan Makarov', 'RUS', 4, 4, 'Torpedo pioneer', null, 1890, 1849, 1904),
  togo: G('Togo Heihachiro', 'JPN', 5, 4, 'Nelson of the East', null, 1894, 1848, 1934),
};

// Name lists for promoted (generic) commanders, by culture group.
// military.js maps a nation's dominant culture onto one of these keys
// (romanian names for Wallachia/Moldavia/Romania, etc.) and falls back
// to `generic`. Deliberately ordinary period names - the famous ones
// are the named pool above.
const NAMES = (first, last) => ({ first: first.split(' '), last: last.split(' ') });
export const COMMANDER_NAMES = {
  romanian: NAMES('Ion Gheorghe Nicolae Alexandru Constantin Vasile Dumitru Stefan Mihai Petru Grigore Ilie',
    'Popescu Ionescu Dumitrescu Stanescu Georgescu Marinescu Constantinescu Radulescu Barbu Enescu Vlad Stoica Munteanu Dobre'),
  german: NAMES('Friedrich Wilhelm Karl Heinrich Otto Ernst Ludwig Georg August Theodor Hermann Julius',
    'Mueller Schmidt Schneider Fischer Weber Meyer Wagner Becker Hoffmann Schulz Koch Richter Klein Wolf'),
  french: NAMES('Jean Pierre Louis Charles Henri Francois Jacques Andre Michel Paul Eugene Marcel',
    'Martin Bernard Dubois Thomas Robert Richard Petit Durand Leroy Moreau Simon Laurent Lefebvre Michel'),
  british: NAMES('John William Thomas George Charles Henry Edward James Robert Arthur Frederick Alfred',
    'Smith Jones Brown Taylor Wilson Davies Evans Thomas Roberts Walker Wright Thompson White Hughes'),
  russian: NAMES('Ivan Nikolai Alexander Mikhail Dmitri Sergei Pavel Vladimir Grigori Fyodor Alexei Vasili',
    'Ivanov Smirnov Kuznetsov Popov Vasiliev Petrov Sokolov Mikhailov Novikov Fedorov Morozov Volkov'),
  turkish: NAMES('Mehmed Ahmed Mustafa Ibrahim Hussein Ali Osman Yusuf Hasan Khalil Suleiman Murad',
    'Pasha Bey Efendi Aga Reis Kapudan Serdar Nazim Riza Tevfik Sami Husrev'),
  italian: NAMES('Giuseppe Giovanni Antonio Francesco Luigi Carlo Alessandro Vittorio Emanuele Domenico Pietro Angelo',
    'Rossi Russo Ferrari Greco Marino Moretti Conti Ricci Bruno Gallo Leone Mancini'),
  spanish: NAMES('Jose Antonio Manuel Francisco Juan Miguel Pedro Rafael Fernando Luis Carlos Ramon',
    'Garcia Rodriguez Gonzalez Fernandez Lopez Martinez Sanchez Perez Gomez Martin Jimenez Ruiz'),
  greek: NAMES('Georgios Ioannis Konstantinos Dimitrios Nikolaos Vasilios Christos Panagiotis Theodoros Spyridon Athanasios Evangelos',
    'Papadopoulos Georgiou Dimitriou Ioannou Konstantinou Nikolaou Vasilou Christou Theodorou Spyrou Makris Katsaros'),
  slavic: NAMES('Stefan Nikola Milan Petar Jovan Dragutin Milos Ivan Georgi Todor Vasil Stoyan',
    'Petrovic Jovanovic Nikolic Stojanovic Ilic Pavlovic Markovic Dimitrov Georgiev Ivanov Stoilov Todorov'),
  hungarian: NAMES('Istvan Janos Laszlo Ferenc Jozsef Sandor Gyorgy Lajos Kalman Bela Zoltan Gabor',
    'Nagy Kovacs Toth Szabo Horvath Kiss Molnar Nemeth Farkas Balogh Papp Takacs'),
  scandinavian: NAMES('Karl Johan Erik Lars Anders Nils Gustav Olaf Henrik Magnus Axel Fredrik',
    'Andersson Johansson Karlsson Nilsson Eriksson Larsson Olsson Persson Svensson Gustafsson Lindberg Holm'),
  dutch: NAMES('Jan Pieter Willem Hendrik Cornelis Johannes Dirk Gerrit Jacob Antonius Adrianus Franciscus',
    'de_Jong Jansen de_Vries van_den_Berg Bakker Janssen Visser Smit Meijer de_Boer Mulder Bos'),
  arab: NAMES('Muhammad Ahmad Ali Hassan Ibrahim Khalid Omar Yusuf Tariq Samir Farid Adel',
    'al-Masri al-Sayyid Haddad Khoury Azam Nasser Rahman Saleh Mansour Aziz Karim Fahmy'),
  persian: NAMES('Mohammad Ali Reza Hossein Abbas Mahmud Jafar Kazem Naser Qasem Ebrahim Ahmad',
    'Khan Mirza Qajar Afshar Zand Bakhtiari Qashqai Shahsavan Mafi Sardar Amir Vakil'),
  chinese: NAMES('Li Wang Zhang Liu Chen Yang Huang Zhou Wu Xu Sun Hu',
    'Wei Qiang Lei Jun Tao Chao Ming Gang Ping Dong Feng Bo'),
  japanese: NAMES('Taro Jiro Saburo Shiro Goro Rokuro Shichiro Hachiro Kuro Juro Ichiro Niro',
    'Sato Suzuki Takahashi Tanaka Watanabe Yamamoto Nakamura Kobayashi Ito Kato Yoshida Yamada'),
  indian: NAMES('Ram Krishna Govind Narayan Vishnu Balwant Raghunath Shivaji Dattatraya Anant Madhav Kashinath',
    'Sharma Verma Gupta Singh Kumar Mishra Pandey Joshi Desai Patil Rao Iyer'),
  african: NAMES('Kwame Kofi Mensah Osei Amadou Moussa Ibrahim Sekou Mamadou Abdoulaye Chidi Emeka',
    'Diallo Traore Keita Coulibaly Toure Camara Sylla Bah Barry Sow Balde Kane'),
  latin: NAMES('Jose Manuel Antonio Francisco Luis Carlos Miguel Rafael Pedro Juan Fernando Diego',
    'Garcia Hernandez Martinez Lopez Gonzalez Rodriguez Perez Sanchez Ramirez Torres Flores Rivera'),
  american: NAMES('John William James George Charles Thomas Henry Robert Edward Joseph Samuel Benjamin',
    'Smith Johnson Williams Brown Jones Miller Davis Garcia Wilson Moore Taylor Anderson'),
  generic: NAMES('Alexander Charles Edward Frederick George Henry James John Louis Nicholas Robert William',
    'Adler Brandt Costa Duarte Ellis Fontaine Gruber Hartmann Iversen Janssen Keller Lindqvist'),
};
// Balkan successor formables (created via sim.formNation / events)
NATIONS.BUL = N('Bulgaria', '#4aa83a', 'sofia', '—', 'Principality / Kingdom',
  'A Bulgarian state carved from Ottoman Rumelia: Sofia, Plovdiv, Varna and Ruse, with Macedonia and Dobruja as contested irredenta.',
  [obj('bul_hold', 'Hold Sofia, Plovdiv and Varna', (s, n) => ownsAll(s, n, ['sofia', 'plovdiv', 'varna']))],
  { laws: 'constitutional', ig: 'agrarian', tech: 'traditional', treasury: 450, prestige: 22, formable: true });
NATIONS.ALB = N('Albania', '#8a1a4a', 'cetinje', '—', 'Principality',
  'An Albanian state on the Adriatic edge of the Ottoman Balkans, centred on the mountain clans of the western Balkans. Capital note: the capital is Shkodër (Vlorë, where independence was declared in 1912, is the alternative) - Skopje was never an Albanian capital. Neither Shkodër nor Vlorë is a province on this map, so the map capital is pinned to Cetinje, the nearest province to Shkodër, which represents it.',
  [obj('alb_hold', 'Hold Cetinje (representing Shkodër, the capital)', (s, n) => own(s, n, 'cetinje'))],
  { laws: 'boyar', ig: 'agrarian', tech: 'traditional', treasury: 250, prestige: 12, formable: true });

// Slavery/migration starting laws for the 1836 starts (presets default
// to abolition/restricted). Britain abolished slavery in 1833; France (1848),
// Spain (Cuba), Portugal, the Netherlands and Denmark still held enslaved
// people in colonies in 1836, as did the Ottoman Empire and Egypt. Brazil is
// the big non-European case: a slave empire until abolition in 1888, so its
// constitutional preset must not leave it with abolition in 1836.
for (const [id, slavery, migration] of [
  ['GBR', 'abolition', 'open_borders'], ['FRA', 'slavery_allowed', 'restricted_borders'],
  ['SPA', 'slavery_allowed', 'restricted_borders'], ['POR', 'slavery_allowed', 'restricted_borders'],
  ['NLD', 'slavery_allowed', 'restricted_borders'], ['DEN', 'slavery_allowed', 'restricted_borders'],
  ['OTT', 'slavery_allowed', 'restricted_borders'], ['EGY', 'slavery_allowed', 'restricted_borders'],
  ['SOK', 'slavery_allowed', 'restricted_borders'], ['ETH', 'slavery_allowed', 'closed_borders'],
  ['ZUL', 'slavery_allowed', 'closed_borders'], ['TRV', 'slavery_allowed', 'restricted_borders'],
  ['MOR', 'slavery_allowed', 'restricted_borders'], ['MAD', 'slavery_allowed', 'closed_borders'],
  ['PRI', 'slavery_allowed', 'restricted_borders'], ['SIA', 'slavery_allowed', 'restricted_borders'],
  ['IRN', 'slavery_allowed', 'restricted_borders'], ['AFG', 'slavery_allowed', 'restricted_borders'],
  ['BUR', 'slavery_allowed', 'restricted_borders'], ['UNC', 'slavery_allowed', 'closed_borders'],
  ['BRA', 'slavery_allowed', 'restricted_borders'],
]) {
  if (NATIONS[id]) { NATIONS[id].startingLaws.slavery = slavery; NATIONS[id].startingLaws.migration = migration; }
}
export const PLAYABLE_NATIONS = Object.keys(NATIONS).filter((id) => NATIONS[id].playable !== false);

// Chartered companies: industry bonuses for eligible nations (sim.charters them
// when prestige/treasury/year allow; see sim.charterCompany).
export const COMPANIES = {
  east_india_company: { name: 'East India Company', nations: ['GBR', 'IND'], buildings: ['plantation', 'textile_mill'], bonus: 0.18, cost: 900, year: 1836, desc: 'The Company that rules India: opium, cotton and land revenue under one charter.' },
  krupp_works: { name: 'Krupp Works', nations: ['PRU', 'GER'], buildings: ['steel_mill', 'arms_factory'], bonus: 0.2, cost: 800, year: 1847, desc: 'Essen steel and artillery, the arsenal of a unifying Germany.' },
  siemens: { name: 'Siemens & Halske', nations: ['PRU', 'GER'], buildings: ['tool_workshop', 'glassworks'], bonus: 0.16, cost: 700, year: 1847, desc: 'Telegraphs, dynamos and electrical engineering.' },
  standard_oil: { name: 'Standard Oil', nations: ['USA'], buildings: ['oil_refinery'], bonus: 0.25, cost: 900, year: 1870, desc: 'Rockefeller refines and pipes the oil of a continent.' },
  carnegie_steel: { name: 'Carnegie Steel', nations: ['USA'], buildings: ['steel_mill', 'mine'], bonus: 0.2, cost: 850, year: 1875, desc: 'Pittsburgh steel at a scale Europe envies.' },
  rothschild_bank: { name: 'Rothschild Bank', nations: ['FRA', 'GBR', 'AUS'], buildings: ['construction_sector'], bonus: 0.15, cost: 750, year: 1836, desc: 'Credit for railways, canals and governments.' },
  suez_company: { name: 'Suez Canal Company', nations: ['FRA', 'EGY'], buildings: ['port'], bonus: 0.2, cost: 1000, year: 1858, desc: 'The company that cuts the isthmus between the seas.' },
  rio_tinto: { name: 'Rio Tinto Company', nations: ['SPA', 'GBR'], buildings: ['mine'], bonus: 0.18, cost: 650, year: 1873, desc: 'Andalusian copper and pyrites for the chemical age.' },
  de_beers: { name: 'De Beers Consolidated', nations: ['GBR'], buildings: ['mine'], bonus: 0.22, cost: 800, year: 1888, desc: 'Kimberley diamonds under one syndicate.' },
  mitsui: { name: 'Mitsui House', nations: ['JPN'], buildings: ['textile_mill', 'shipyard'], bonus: 0.18, cost: 700, year: 1876, desc: 'The old merchant house becomes a modern zaibatsu.' },
  tata_mills: { name: 'Tata Mills', nations: ['IND'], buildings: ['textile_mill', 'steel_mill'], bonus: 0.16, cost: 650, year: 1877, desc: 'Indian-owned mills challenging Lancashire.' },
  hudsons_bay: { name: "Hudson's Bay Company", nations: ['CAN', 'GBR'], buildings: ['logging_camp'], bonus: 0.18, cost: 600, year: 1836, desc: 'Furs and timber across half a continent.' },
};

// ---- Provinces (buildings: {buildingId: level}; sim expands to level/pm/employment) ----
export const PROVINCES = [
 {
  "id": "london",
  "name": "London",
  "state": "England",
  "owner1836": "GBR",
  "x": 840,
  "y": 136,
  "terrain": "plains",
  "coastal": true,
  "port": 3,
  "fort": 1,
  "pop": 2200,
  "cultures": {
   "british": 1
  },
  "religion": "protestant",
  "resources": {
   "grain": 18
  },
  "buildings": {
   "textile_mill": 2,
   "tool_workshop": 2,
   "shipyard": 2,
   "paper_mill": 1,
   "glassworks": 1,
   "university": 2,
   "railway": 2,
   "construction_sector": 2,
   "arms_factory": 1
  },
  "region": "europe",
  "islandGroup": "britain"
 },
 {
  "id": "manchester",
  "name": "Manchester",
  "state": "England",
  "owner1836": "GBR",
  "x": 829,
  "y": 123,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 900,
  "cultures": {
   "british": 1
  },
  "religion": "protestant",
  "resources": {
   "coal": 42,
   "iron": 12
  },
  "buildings": {
   "textile_mill": 3,
   "steel_mill": 1,
   "mine": 2,
   "railway": 1,
   "construction_sector": 1
  },
  "region": "europe",
  "islandGroup": "britain"
 },
 {
  "id": "liverpool",
  "name": "Liverpool",
  "state": "England",
  "owner1836": "GBR",
  "x": 825,
  "y": 124,
  "terrain": "coast",
  "coastal": true,
  "port": 3,
  "fort": 0,
  "pop": 700,
  "cultures": {
   "british": 1
  },
  "religion": "protestant",
  "resources": {
   "coal": 20
  },
  "buildings": {
   "shipyard": 2,
   "textile_mill": 1,
   "food_industry": 1
  },
  "region": "europe",
  "islandGroup": "britain"
 },
 {
  "id": "cardiff",
  "name": "Cardiff",
  "state": "Wales",
  "owner1836": "GBR",
  "x": 824,
  "y": 137,
  "terrain": "hills",
  "coastal": true,
  "port": 2,
  "fort": 0,
  "pop": 450,
  "cultures": {
   "british": 1
  },
  "religion": "protestant",
  "resources": {
   "coal": 48,
   "iron": 18
  },
  "buildings": {
   "mine": 2,
   "steel_mill": 1
  },
  "region": "europe",
  "islandGroup": "britain"
 },
 {
  "id": "edinburgh",
  "name": "Edinburgh",
  "state": "Scotland",
  "owner1836": "GBR",
  "x": 824,
  "y": 107,
  "terrain": "hills",
  "coastal": true,
  "port": 2,
  "fort": 0,
  "pop": 650,
  "cultures": {
   "british": 1
  },
  "religion": "protestant",
  "resources": {
   "coal": 24,
   "grain": 12
  },
  "buildings": {
   "paper_mill": 1,
   "university": 1,
   "textile_mill": 1
  },
  "region": "europe",
  "islandGroup": "britain"
 },
 {
  "id": "dublin",
  "name": "Dublin",
  "state": "Ireland",
  "owner1836": "GBR",
  "x": 809,
  "y": 124,
  "terrain": "plains",
  "coastal": true,
  "port": 2,
  "fort": 0,
  "pop": 800,
  "cultures": {
   "irish": 0.88,
   "british": 0.12
  },
  "religion": "catholic",
  "resources": {
   "grain": 30,
   "timber": 8
  },
  "buildings": {
   "food_industry": 1,
   "textile_mill": 1
  },
  "region": "europe",
  "islandGroup": "britain"
 },
 {
  "id": "belfast",
  "name": "Belfast",
  "state": "Ireland",
  "owner1836": "GBR",
  "x": 810,
  "y": 116,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 0,
  "pop": 500,
  "cultures": {
   "irish": 0.72,
   "british": 0.28
  },
  "religion": "protestant",
  "resources": {
   "grain": 16,
   "timber": 10
  },
  "buildings": {
   "textile_mill": 1,
   "shipyard": 1
  },
  "region": "europe",
  "islandGroup": "britain"
 },
 {
  "id": "paris",
  "name": "Paris",
  "state": "Ile-de-France",
  "owner1836": "FRA",
  "x": 852,
  "y": 154,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 2,
  "pop": 2400,
  "cultures": {
   "french": 1
  },
  "religion": "catholic",
  "resources": {
   "grain": 34,
   "wine": 10
  },
  "buildings": {
   "textile_mill": 2,
   "luxury_workshop": 2,
   "paper_mill": 1,
   "glassworks": 1,
   "university": 2,
   "railway": 1,
   "construction_sector": 2,
   "arms_factory": 1,
   "furniture_factory": 1
  },
  "region": "europe"
 },
 {
  "id": "lille",
  "name": "Lille",
  "state": "Nord",
  "owner1836": "FRA",
  "x": 855,
  "y": 143,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 800,
  "cultures": {
   "french": 1
  },
  "religion": "catholic",
  "resources": {
   "coal": 36,
   "grain": 22
  },
  "buildings": {
   "textile_mill": 2,
   "mine": 1,
   "steel_mill": 1
  },
  "region": "europe"
 },
 {
  "id": "rouen",
  "name": "Rouen",
  "state": "Normandy",
  "owner1836": "FRA",
  "x": 846,
  "y": 151,
  "terrain": "plains",
  "coastal": true,
  "port": 2,
  "fort": 0,
  "pop": 700,
  "cultures": {
   "french": 1
  },
  "religion": "catholic",
  "resources": {
   "grain": 28,
   "timber": 10
  },
  "buildings": {
   "textile_mill": 1,
   "shipyard": 1
  },
  "region": "europe"
 },
 {
  "id": "nantes",
  "name": "Nantes",
  "state": "Brittany",
  "owner1836": "FRA",
  "x": 832,
  "y": 165,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 0,
  "pop": 650,
  "cultures": {
   "french": 1
  },
  "religion": "catholic",
  "resources": {
   "grain": 26,
   "wine": 8
  },
  "buildings": {
   "shipyard": 1,
   "food_industry": 1
  },
  "region": "europe"
 },
 {
  "id": "bordeaux",
  "name": "Bordeaux",
  "state": "Aquitaine",
  "owner1836": "FRA",
  "x": 837,
  "y": 181,
  "terrain": "plains",
  "coastal": true,
  "port": 2,
  "fort": 0,
  "pop": 750,
  "cultures": {
   "french": 1
  },
  "religion": "catholic",
  "resources": {
   "wine": 42,
   "grain": 20,
   "timber": 14
  },
  "buildings": {
   "winery": 2,
   "shipyard": 1
  },
  "region": "europe"
 },
 {
  "id": "toulouse",
  "name": "Toulouse",
  "state": "Occitania",
  "owner1836": "FRA",
  "x": 847,
  "y": 189,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 650,
  "cultures": {
   "french": 1
  },
  "religion": "catholic",
  "resources": {
   "grain": 34,
   "wine": 14
  },
  "buildings": {
   "food_industry": 1,
   "textile_mill": 1
  },
  "region": "europe"
 },
 {
  "id": "marseille",
  "name": "Marseille",
  "state": "Provence",
  "owner1836": "FRA",
  "x": 867,
  "y": 192,
  "terrain": "coast",
  "coastal": true,
  "port": 3,
  "fort": 0,
  "pop": 800,
  "cultures": {
   "french": 1
  },
  "religion": "catholic",
  "resources": {
   "wine": 16,
   "grain": 10
  },
  "buildings": {
   "shipyard": 1,
   "glassworks": 1,
   "food_industry": 1
  },
  "region": "europe"
 },
 {
  "id": "lyon",
  "name": "Lyon",
  "state": "Rhone",
  "owner1836": "FRA",
  "x": 864,
  "y": 175,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 900,
  "cultures": {
   "french": 1
  },
  "religion": "catholic",
  "resources": {
   "iron": 14,
   "timber": 12,
   "grain": 16
  },
  "buildings": {
   "textile_mill": 2,
   "luxury_workshop": 1,
   "steel_mill": 1,
   "railway": 1
  },
  "region": "europe"
 },
 {
  "id": "strasbourg",
  "name": "Strasbourg",
  "state": "Alsace",
  "owner1836": "FRA",
  "x": 879,
  "y": 156,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 2,
  "pop": 700,
  "cultures": {
   "french": 0.62,
   "german": 0.38
  },
  "religion": "catholic",
  "resources": {
   "grain": 26,
   "timber": 16,
   "iron": 10
  },
  "buildings": {
   "tool_workshop": 1,
   "food_industry": 1
  },
  "region": "europe"
 },
 {
  "id": "madrid",
  "name": "Madrid",
  "state": "Castile",
  "owner1836": "SPA",
  "x": 822,
  "y": 210,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 900,
  "cultures": {
   "spanish": 1
  },
  "religion": "catholic",
  "resources": {
   "grain": 26
  },
  "buildings": {
   "textile_mill": 1,
   "university": 1,
   "construction_sector": 1,
   "arms_factory": 1
  },
  "region": "europe"
 },
 {
  "id": "barcelona",
  "name": "Barcelona",
  "state": "Catalonia",
  "owner1836": "SPA",
  "x": 851,
  "y": 204,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 0,
  "pop": 800,
  "cultures": {
   "spanish": 0.55,
   "catalan": 0.45
  },
  "religion": "catholic",
  "resources": {
   "wine": 18,
   "iron": 10
  },
  "buildings": {
   "textile_mill": 2,
   "shipyard": 1
  },
  "region": "europe"
 },
 {
  "id": "valencia",
  "name": "Valencia",
  "state": "Valencia",
  "owner1836": "SPA",
  "x": 838,
  "y": 217,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 0,
  "pop": 650,
  "cultures": {
   "spanish": 1
  },
  "religion": "catholic",
  "resources": {
   "grain": 30,
   "wine": 16
  },
  "buildings": {
   "food_industry": 1,
   "textile_mill": 1
  },
  "region": "europe"
 },
 {
  "id": "seville",
  "name": "Seville",
  "state": "Andalusia",
  "owner1836": "SPA",
  "x": 810,
  "y": 231,
  "terrain": "plains",
  "coastal": true,
  "port": 2,
  "fort": 0,
  "pop": 700,
  "cultures": {
   "spanish": 1
  },
  "religion": "catholic",
  "resources": {
   "grain": 32,
   "wine": 20,
   "iron": 12
  },
  "buildings": {
   "winery": 1,
   "food_industry": 1
  },
  "region": "europe"
 },
 {
  "id": "bilbao",
  "name": "Bilbao",
  "state": "Basque Country",
  "owner1836": "SPA",
  "x": 825,
  "y": 192,
  "terrain": "hills",
  "coastal": true,
  "port": 2,
  "fort": 0,
  "pop": 500,
  "cultures": {
   "spanish": 0.6,
   "basque": 0.4
  },
  "religion": "catholic",
  "resources": {
   "iron": 40,
   "coal": 14
  },
  "buildings": {
   "steel_mill": 1,
   "mine": 1
  },
  "region": "europe"
 },
 {
  "id": "lisbon",
  "name": "Lisbon",
  "state": "Estremadura",
  "owner1836": "POR",
  "x": 794,
  "y": 222,
  "terrain": "coast",
  "coastal": true,
  "port": 3,
  "fort": 0,
  "pop": 700,
  "cultures": {
   "portuguese": 1
  },
  "religion": "catholic",
  "resources": {
   "wine": 26,
   "grain": 16
  },
  "buildings": {
   "winery": 1,
   "shipyard": 1,
   "textile_mill": 1,
   "university": 1
  },
  "region": "europe"
 },
 {
  "id": "porto",
  "name": "Porto",
  "state": "Douro",
  "owner1836": "POR",
  "x": 797,
  "y": 206,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 0,
  "pop": 550,
  "cultures": {
   "portuguese": 1
  },
  "religion": "catholic",
  "resources": {
   "wine": 34,
   "grain": 14
  },
  "buildings": {
   "winery": 2,
   "textile_mill": 1
  },
  "region": "europe"
 },
 {
  "id": "amsterdam",
  "name": "Amsterdam",
  "state": "Holland",
  "owner1836": "NLD",
  "x": 865,
  "y": 131,
  "terrain": "coast",
  "coastal": true,
  "port": 3,
  "fort": 0,
  "pop": 800,
  "cultures": {
   "dutch": 1
  },
  "religion": "protestant",
  "resources": {
   "grain": 18
  },
  "buildings": {
   "shipyard": 2,
   "paper_mill": 1,
   "food_industry": 1,
   "university": 1,
   "construction_sector": 1
  },
  "region": "europe"
 },
 {
  "id": "rotterdam",
  "name": "Rotterdam",
  "state": "Holland",
  "owner1836": "NLD",
  "x": 862,
  "y": 134,
  "terrain": "coast",
  "coastal": true,
  "port": 3,
  "fort": 0,
  "pop": 600,
  "cultures": {
   "dutch": 1
  },
  "religion": "protestant",
  "resources": {
   "grain": 20
  },
  "buildings": {
   "shipyard": 1,
   "food_industry": 1
  },
  "region": "europe"
 },
 {
  "id": "brussels",
  "name": "Brussels",
  "state": "Brabant",
  "owner1836": "BEL",
  "x": 862,
  "y": 141,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 800,
  "cultures": {
   "dutch": 0.55,
   "french": 0.45
  },
  "religion": "catholic",
  "resources": {
   "grain": 22,
   "coal": 16
  },
  "buildings": {
   "textile_mill": 2,
   "glassworks": 1,
   "university": 1,
   "construction_sector": 1,
   "railway": 1
  },
  "region": "europe"
 },
 {
  "id": "antwerp",
  "name": "Antwerp",
  "state": "Flanders",
  "owner1836": "BEL",
  "x": 862,
  "y": 139,
  "terrain": "coast",
  "coastal": true,
  "port": 3,
  "fort": 1,
  "pop": 600,
  "cultures": {
   "dutch": 0.55,
   "french": 0.45
  },
  "religion": "catholic",
  "resources": {
   "grain": 16
  },
  "buildings": {
   "shipyard": 1,
   "textile_mill": 1
  },
  "region": "europe"
 },
 {
  "id": "liege",
  "name": "Liege",
  "state": "Wallonia",
  "owner1836": "BEL",
  "x": 868,
  "y": 143,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 600,
  "cultures": {
   "french": 0.7,
   "dutch": 0.3
  },
  "religion": "catholic",
  "resources": {
   "coal": 44,
   "iron": 26
  },
  "buildings": {
   "steel_mill": 2,
   "mine": 2,
   "arms_factory": 1
  },
  "region": "europe"
 },
 {
  "id": "zurich",
  "name": "Zurich",
  "state": "Zurich",
  "owner1836": "SWI",
  "x": 883,
  "y": 164,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 450,
  "cultures": {
   "german": 0.65,
   "french": 0.35
  },
  "religion": "protestant",
  "resources": {
   "timber": 16,
   "grain": 14
  },
  "buildings": {
   "textile_mill": 1,
   "tool_workshop": 1,
   "university": 1
  },
  "region": "europe"
 },
 {
  "id": "geneva",
  "name": "Geneva",
  "state": "Geneva",
  "owner1836": "SWI",
  "x": 871,
  "y": 172,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 350,
  "cultures": {
   "french": 0.75,
   "german": 0.25
  },
  "religion": "protestant",
  "resources": {
   "grain": 12,
   "wine": 10
  },
  "buildings": {
   "luxury_workshop": 1,
   "university": 1
  },
  "region": "europe"
 },
 {
  "id": "berlin",
  "name": "Berlin",
  "state": "Brandenburg",
  "owner1836": "PRU",
  "x": 907,
  "y": 130,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 1100,
  "cultures": {
   "german": 1
  },
  "religion": "protestant",
  "resources": {
   "grain": 24,
   "timber": 12
  },
  "buildings": {
   "textile_mill": 1,
   "tool_workshop": 3,
   "arms_factory": 2,
   "university": 2,
   "railway": 1,
   "construction_sector": 2,
   "paper_mill": 1
  },
  "region": "germany"
 },
 {
  "id": "koenigsberg",
  "name": "Konigsberg",
  "state": "East Prussia",
  "owner1836": "PRU",
  "x": 943,
  "y": 115,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 1,
  "pop": 550,
  "cultures": {
   "german": 1
  },
  "religion": "protestant",
  "resources": {
   "grain": 30,
   "timber": 18
  },
  "buildings": {},
  "region": "germany"
 },
 {
  "id": "danzig",
  "name": "Danzig",
  "state": "West Prussia",
  "owner1836": "PRU",
  "x": 933,
  "y": 118,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 1,
  "pop": 600,
  "cultures": {
   "german": 0.72,
   "polish": 0.28
  },
  "religion": "protestant",
  "resources": {
   "grain": 34,
   "timber": 14
  },
  "buildings": {
   "shipyard": 1,
   "food_industry": 1
  },
  "region": "germany"
 },
 {
  "id": "breslau",
  "name": "Breslau",
  "state": "Silesia",
  "owner1836": "PRU",
  "x": 925,
  "y": 139,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 800,
  "cultures": {
   "german": 0.78,
   "polish": 0.22
  },
  "religion": "protestant",
  "resources": {
   "coal": 38,
   "iron": 20,
   "grain": 26
  },
  "buildings": {
   "textile_mill": 3,
   "steel_mill": 1,
   "mine": 1
  },
  "region": "germany"
 },
 {
  "id": "cologne",
  "name": "Cologne",
  "state": "Rhineland",
  "owner1836": "PRU",
  "x": 875,
  "y": 140,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 700,
  "cultures": {
   "german": 1
  },
  "religion": "protestant",
  "resources": {
   "grain": 24,
   "wine": 14,
   "coal": 18
  },
  "buildings": {
   "textile_mill": 1,
   "glassworks": 1,
   "railway": 1
  },
  "region": "germany"
 },
 {
  "id": "essen",
  "name": "Essen (Ruhr)",
  "state": "Ruhr",
  "owner1836": "PRU",
  "x": 875,
  "y": 137,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 700,
  "cultures": {
   "german": 1
  },
  "religion": "protestant",
  "resources": {
   "coal": 58,
   "iron": 30
  },
  "buildings": {
   "steel_mill": 3,
   "mine": 3,
   "tool_workshop": 1
  },
  "region": "germany"
 },
 {
  "id": "posen",
  "name": "Posen",
  "state": "Posen",
  "owner1836": "PRU",
  "x": 925,
  "y": 131,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 650,
  "cultures": {
   "polish": 0.62,
   "german": 0.38
  },
  "religion": "catholic",
  "resources": {
   "grain": 38,
   "timber": 12
  },
  "buildings": {},
  "region": "germany"
 },
 {
  "id": "munich",
  "name": "Munich",
  "state": "Bavaria",
  "owner1836": "BAV",
  "x": 898,
  "y": 159,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 700,
  "cultures": {
   "german": 1
  },
  "religion": "catholic",
  "resources": {
   "grain": 28,
   "timber": 16
  },
  "buildings": {
   "food_industry": 1,
   "university": 1,
   "construction_sector": 1,
   "arms_factory": 1
  },
  "region": "germany"
 },
 {
  "id": "nuremberg",
  "name": "Nuremberg",
  "state": "Franconia",
  "owner1836": "BAV",
  "x": 895,
  "y": 150,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 550,
  "cultures": {
   "german": 1
  },
  "religion": "catholic",
  "resources": {
   "iron": 16,
   "timber": 16,
   "grain": 18
  },
  "buildings": {
   "tool_workshop": 2,
   "textile_mill": 1
  },
  "region": "germany"
 },
 {
  "id": "stuttgart",
  "name": "Stuttgart",
  "state": "Wurttemberg",
  "owner1836": "WUR",
  "x": 886,
  "y": 155,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 600,
  "cultures": {
   "german": 1
  },
  "religion": "protestant",
  "resources": {
   "wine": 22,
   "grain": 22,
   "timber": 14
  },
  "buildings": {
   "textile_mill": 1,
   "tool_workshop": 1,
   "university": 1,
   "construction_sector": 1
  },
  "region": "germany"
 },
 {
  "id": "dresden",
  "name": "Dresden",
  "state": "Saxony",
  "owner1836": "SAX",
  "x": 909,
  "y": 140,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 650,
  "cultures": {
   "german": 1
  },
  "religion": "protestant",
  "resources": {
   "coal": 24,
   "grain": 20,
   "timber": 12
  },
  "buildings": {
   "textile_mill": 2,
   "paper_mill": 1,
   "university": 1,
   "construction_sector": 1
  },
  "region": "germany"
 },
 {
  "id": "leipzig",
  "name": "Leipzig",
  "state": "Saxony",
  "owner1836": "SAX",
  "x": 902,
  "y": 138,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 600,
  "cultures": {
   "german": 1
  },
  "religion": "protestant",
  "resources": {
   "grain": 26,
   "coal": 20
  },
  "buildings": {
   "textile_mill": 1,
   "paper_mill": 1,
   "railway": 1
  },
  "region": "germany"
 },
 {
  "id": "hanover",
  "name": "Hanover",
  "state": "Hanover",
  "owner1836": "HAN",
  "x": 889,
  "y": 131,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 600,
  "cultures": {
   "german": 1
  },
  "religion": "protestant",
  "resources": {
   "grain": 30,
   "timber": 14
  },
  "buildings": {
   "textile_mill": 1,
   "university": 1,
   "construction_sector": 1
  },
  "region": "germany"
 },
 {
  "id": "hamburg",
  "name": "Hamburg",
  "state": "Hamburg",
  "owner1836": "HAN",
  "x": 890,
  "y": 123,
  "terrain": "coast",
  "coastal": true,
  "port": 3,
  "fort": 0,
  "pop": 650,
  "cultures": {
   "german": 1
  },
  "religion": "protestant",
  "resources": {
   "grain": 16
  },
  "buildings": {
   "shipyard": 2,
   "food_industry": 1
  },
  "region": "germany"
 },
 {
  "id": "copenhagen",
  "name": "Copenhagen",
  "state": "Denmark",
  "owner1836": "DEN",
  "x": 903,
  "y": 109,
  "terrain": "coast",
  "coastal": true,
  "port": 3,
  "fort": 1,
  "pop": 600,
  "cultures": {
   "danish": 1
  },
  "religion": "protestant",
  "resources": {
   "grain": 22
  },
  "buildings": {
   "shipyard": 1,
   "university": 1,
   "food_industry": 1,
   "construction_sector": 1
  },
  "region": "europe",
  "islandGroup": "zealand"
 },
 {
  "id": "kiel",
  "name": "Kiel",
  "state": "Holstein",
  "owner1836": "DEN",
  "x": 891,
  "y": 118,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 0,
  "pop": 400,
  "cultures": {
   "german": 0.8,
   "danish": 0.2
  },
  "religion": "protestant",
  "resources": {
   "grain": 24,
   "timber": 10
  },
  "buildings": {
   "shipyard": 1
  },
  "region": "germany"
 },
 {
  "id": "stockholm",
  "name": "Stockholm",
  "state": "Svealand",
  "owner1836": "SWE",
  "x": 930,
  "y": 84,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 0,
  "pop": 700,
  "cultures": {
   "swedish": 1
  },
  "religion": "protestant",
  "resources": {
   "iron": 30,
   "timber": 24
  },
  "buildings": {
   "steel_mill": 1,
   "shipyard": 1,
   "university": 1,
   "construction_sector": 1,
   "arms_factory": 1
  },
  "region": "europe"
 },
 {
  "id": "gothenburg",
  "name": "Gothenburg",
  "state": "Gotaland",
  "owner1836": "SWE",
  "x": 900,
  "y": 95,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 0,
  "pop": 500,
  "cultures": {
   "swedish": 1
  },
  "religion": "protestant",
  "resources": {
   "timber": 26,
   "iron": 14
  },
  "buildings": {
   "logging_camp": 1,
   "shipyard": 1,
   "textile_mill": 1
  },
  "region": "europe"
 },
 {
  "id": "malmo",
  "name": "Malmo",
  "state": "Scania",
  "owner1836": "SWE",
  "x": 905,
  "y": 109,
  "terrain": "coast",
  "coastal": true,
  "port": 1,
  "fort": 0,
  "pop": 450,
  "cultures": {
   "swedish": 1
  },
  "religion": "protestant",
  "resources": {
   "grain": 32
  },
  "buildings": {},
  "region": "europe"
 },
 {
  "id": "christiania",
  "name": "Christiania",
  "state": "Norway",
  "owner1836": "SWE",
  "x": 894,
  "y": 81,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 0,
  "pop": 500,
  "cultures": {
   "norwegian": 0.92,
   "swedish": 0.08
  },
  "religion": "protestant",
  "resources": {
   "timber": 34,
   "iron": 12
  },
  "buildings": {
   "logging_camp": 1,
   "shipyard": 1,
   "university": 1
  },
  "region": "europe"
 },
 {
  "id": "bergen",
  "name": "Bergen",
  "state": "Norway",
  "owner1836": "SWE",
  "x": 867,
  "y": 77,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 0,
  "pop": 350,
  "cultures": {
   "norwegian": 0.95,
   "swedish": 0.05
  },
  "religion": "protestant",
  "resources": {
   "timber": 22
  },
  "buildings": {
   "shipyard": 1,
   "food_industry": 1
  },
  "region": "europe"
 },
 {
  "id": "vienna",
  "name": "Vienna",
  "state": "Austria",
  "owner1836": "AUS",
  "x": 922,
  "y": 158,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 1400,
  "cultures": {
   "german": 1
  },
  "religion": "catholic",
  "resources": {
   "grain": 26,
   "wine": 12
  },
  "buildings": {
   "textile_mill": 2,
   "furniture_factory": 1,
   "paper_mill": 1,
   "university": 2,
   "railway": 1,
   "construction_sector": 2,
   "arms_factory": 1,
   "luxury_workshop": 1
  },
  "region": "europe"
 },
 {
  "id": "prague",
  "name": "Prague",
  "state": "Bohemia-Moravia",
  "owner1836": "AUS",
  "x": 912,
  "y": 146,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 900,
  "cultures": {
   "czech": 0.62,
   "german": 0.38
  },
  "religion": "catholic",
  "resources": {
   "coal": 34,
   "iron": 16,
   "grain": 24
  },
  "buildings": {
   "textile_mill": 2,
   "glassworks": 2,
   "steel_mill": 1,
   "university": 1
  },
  "region": "europe"
 },
 {
  "id": "budapest",
  "name": "Budapest",
  "state": "Hungary",
  "owner1836": "AUS",
  "x": 935,
  "y": 163,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 900,
  "cultures": {
   "hungarian": 0.62,
   "german": 0.2,
   "slovak": 0.18
  },
  "religion": "catholic",
  "resources": {
   "grain": 40,
   "wine": 18
  },
  "buildings": {
   "food_industry": 2,
   "textile_mill": 1,
   "university": 1,
   "railway": 1
  },
  "region": "europe"
 },
 {
  "id": "graz",
  "name": "Graz",
  "state": "Styria-Carniola",
  "owner1836": "AUS",
  "x": 917,
  "y": 166,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 550,
  "cultures": {
   "german": 1
  },
  "religion": "catholic",
  "resources": {
   "iron": 24,
   "timber": 18,
   "grain": 16
  },
  "buildings": {
   "steel_mill": 1,
   "mine": 1
  },
  "region": "europe"
 },
 {
  "id": "krakow",
  "name": "Krakow",
  "state": "Galicia",
  "owner1836": "AUS",
  "x": 940,
  "y": 146,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 600,
  "cultures": {
   "polish": 0.85,
   "german": 0.08,
   "jewish": 0.07
  },
  "religion": "catholic",
  "resources": {
   "coal": 30,
   "grain": 24
  },
  "buildings": {
   "mine": 1,
   "university": 1
  },
  "region": "europe"
 },
 {
  "id": "lemberg",
  "name": "Lemberg",
  "state": "Galicia",
  "owner1836": "AUS",
  "x": 960,
  "y": 148,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 650,
  "cultures": {
   "ukrainian": 0.48,
   "polish": 0.34,
   "jewish": 0.12,
   "german": 0.06
  },
  "religion": "catholic",
  "resources": {
   "grain": 36,
   "timber": 16
  },
  "buildings": {
   "food_industry": 1,
   "university": 1
  },
  "region": "europe"
 },
 {
  "id": "pressburg",
  "name": "Pressburg",
  "state": "Slovakia-Ruthenia",
  "owner1836": "AUS",
  "x": 926,
  "y": 159,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 550,
  "cultures": {
   "slovak": 0.5,
   "hungarian": 0.28,
   "german": 0.22
  },
  "religion": "catholic",
  "resources": {
   "grain": 30,
   "wine": 16
  },
  "buildings": {
   "food_industry": 1,
   "textile_mill": 1
  },
  "region": "europe"
 },
 {
  "id": "zagreb",
  "name": "Zagreb",
  "state": "Croatia-Slavonia",
  "owner1836": "AUS",
  "x": 920,
  "y": 175,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 550,
  "cultures": {
   "croatian": 0.82,
   "serbian": 0.1,
   "german": 0.08
  },
  "religion": "catholic",
  "resources": {
   "grain": 30,
   "timber": 18,
   "wine": 10
  },
  "buildings": {},
  "region": "europe"
 },
 {
  "id": "trieste",
  "name": "Trieste",
  "state": "Littoral",
  "owner1836": "AUS",
  "x": 908,
  "y": 176,
  "terrain": "coast",
  "coastal": true,
  "port": 3,
  "fort": 0,
  "pop": 450,
  "cultures": {
   "italian": 0.55,
   "slovenian": 0.3,
   "german": 0.15
  },
  "religion": "catholic",
  "resources": {
   "wine": 12
  },
  "buildings": {
   "shipyard": 2,
   "food_industry": 1
  },
  "region": "europe"
 },
 {
  "id": "innsbruck",
  "name": "Innsbruck",
  "state": "Tyrol-Salzburg",
  "owner1836": "AUS",
  "x": 897,
  "y": 165,
  "terrain": "mountains",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 400,
  "cultures": {
   "german": 1
  },
  "religion": "catholic",
  "resources": {
   "timber": 24,
   "iron": 10
  },
  "buildings": {
   "logging_camp": 1
  },
  "region": "europe"
 },
 {
  "id": "milan",
  "name": "Milan",
  "state": "Lombardy",
  "owner1836": "AUS",
  "x": 886,
  "y": 177,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 900,
  "cultures": {
   "italian": 0.92,
   "german": 0.08
  },
  "religion": "catholic",
  "resources": {
   "grain": 30,
   "wine": 14
  },
  "buildings": {
   "textile_mill": 2,
   "luxury_workshop": 1,
   "university": 1
  },
  "region": "italy"
 },
 {
  "id": "venice",
  "name": "Venice",
  "state": "Venetia",
  "owner1836": "AUS",
  "x": 902,
  "y": 177,
  "terrain": "coast",
  "coastal": true,
  "port": 3,
  "fort": 0,
  "pop": 600,
  "cultures": {
   "italian": 0.94,
   "german": 0.06
  },
  "religion": "catholic",
  "resources": {
   "grain": 14
  },
  "buildings": {
   "shipyard": 1,
   "glassworks": 1
  },
  "region": "italy"
 },
 {
  "id": "turin",
  "name": "Turin",
  "state": "Piedmont",
  "owner1836": "SAR",
  "x": 879,
  "y": 180,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 700,
  "cultures": {
   "italian": 1
  },
  "religion": "catholic",
  "resources": {
   "grain": 26,
   "wine": 18,
   "timber": 12
  },
  "buildings": {
   "textile_mill": 1,
   "arms_factory": 1,
   "university": 1,
   "construction_sector": 1
  },
  "region": "italy"
 },
 {
  "id": "genoa",
  "name": "Genoa",
  "state": "Liguria",
  "owner1836": "SAR",
  "x": 885,
  "y": 184,
  "terrain": "coast",
  "coastal": true,
  "port": 3,
  "fort": 0,
  "pop": 550,
  "cultures": {
   "italian": 1
  },
  "religion": "catholic",
  "resources": {
   "wine": 16,
   "timber": 10
  },
  "buildings": {
   "shipyard": 2,
   "food_industry": 1
  },
  "region": "italy"
 },
 {
  "id": "cagliari",
  "name": "Cagliari",
  "state": "Sardinia",
  "owner1836": "SAR",
  "x": 885,
  "y": 218,
  "terrain": "coast",
  "coastal": true,
  "port": 1,
  "fort": 0,
  "pop": 350,
  "cultures": {
   "italian": 1
  },
  "religion": "catholic",
  "resources": {
   "grain": 20,
   "wine": 14,
   "iron": 10
  },
  "buildings": {},
  "region": "italy",
  "islandGroup": "sardinia"
 },
 {
  "id": "florence",
  "name": "Florence",
  "state": "Tuscany",
  "owner1836": "TUS",
  "x": 896,
  "y": 188,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 600,
  "cultures": {
   "italian": 1
  },
  "religion": "catholic",
  "resources": {
   "wine": 24,
   "grain": 20,
   "timber": 10
  },
  "buildings": {
   "luxury_workshop": 1,
   "textile_mill": 1,
   "university": 1,
   "construction_sector": 1
  },
  "region": "italy"
 },
 {
  "id": "rome",
  "name": "Rome",
  "state": "Latium",
  "owner1836": "PAP",
  "x": 902,
  "y": 201,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 800,
  "cultures": {
   "italian": 1
  },
  "religion": "catholic",
  "resources": {
   "grain": 28,
   "wine": 18
  },
  "buildings": {
   "university": 1,
   "construction_sector": 1,
   "paper_mill": 1,
   "luxury_workshop": 1
  },
  "region": "italy"
 },
 {
  "id": "bologna",
  "name": "Bologna",
  "state": "Romagna",
  "owner1836": "PAP",
  "x": 897,
  "y": 184,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 550,
  "cultures": {
   "italian": 1
  },
  "religion": "catholic",
  "resources": {
   "grain": 32,
   "wine": 16
  },
  "buildings": {
   "food_industry": 1,
   "textile_mill": 1,
   "university": 1
  },
  "region": "italy"
 },
 {
  "id": "naples",
  "name": "Naples",
  "state": "Campania",
  "owner1836": "SIC",
  "x": 911,
  "y": 208,
  "terrain": "coast",
  "coastal": true,
  "port": 3,
  "fort": 0,
  "pop": 1000,
  "cultures": {
   "italian": 1
  },
  "religion": "catholic",
  "resources": {
   "grain": 30,
   "wine": 24
  },
  "buildings": {
   "textile_mill": 1,
   "shipyard": 1,
   "food_industry": 1,
   "university": 1,
   "construction_sector": 1,
   "arms_factory": 1
  },
  "region": "italy"
 },
 {
  "id": "palermo",
  "name": "Palermo",
  "state": "Sicily",
  "owner1836": "SIC",
  "x": 907,
  "y": 226,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 0,
  "pop": 650,
  "cultures": {
   "italian": 1
  },
  "religion": "catholic",
  "resources": {
   "grain": 26,
   "wine": 22,
   "sulphur": 30
  },
  "buildings": {
   "mine": 1,
   "food_industry": 1
  },
  "region": "italy",
  "islandGroup": "sicily"
 },
 {
  "id": "st_petersburg",
  "name": "St. Petersburg",
  "state": "North Russia",
  "owner1836": "RUS",
  "x": 992,
  "y": 81,
  "terrain": "coast",
  "coastal": true,
  "port": 3,
  "fort": 1,
  "pop": 1200,
  "cultures": {
   "russian": 1
  },
  "religion": "orthodox",
  "resources": {
   "timber": 26
  },
  "buildings": {
   "shipyard": 2,
   "textile_mill": 1,
   "arms_factory": 1,
   "university": 2,
   "construction_sector": 2,
   "paper_mill": 1
  },
  "region": "europe"
 },
 {
  "id": "moscow",
  "name": "Moscow",
  "state": "Muscovy",
  "owner1836": "RUS",
  "x": 1028,
  "y": 108,
  "terrain": "forest",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 1100,
  "cultures": {
   "russian": 1
  },
  "religion": "orthodox",
  "resources": {
   "timber": 30,
   "grain": 26
  },
  "buildings": {
   "textile_mill": 2,
   "food_industry": 1,
   "university": 1,
   "construction_sector": 1,
   "tool_workshop": 1
  },
  "region": "europe"
 },
 {
  "id": "kiev",
  "name": "Kiev",
  "state": "Ukraine",
  "owner1836": "RUS",
  "x": 993,
  "y": 144,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 800,
  "cultures": {
   "ukrainian": 0.72,
   "russian": 0.18,
   "jewish": 0.1
  },
  "religion": "orthodox",
  "resources": {
   "grain": 48,
   "timber": 16
  },
  "buildings": {
   "food_industry": 1,
   "university": 1
  },
  "region": "europe"
 },
 {
  "id": "odessa",
  "name": "Odessa",
  "state": "Novorossiya",
  "owner1836": "RUS",
  "x": 994,
  "y": 170,
  "terrain": "coast",
  "coastal": true,
  "port": 3,
  "fort": 0,
  "pop": 600,
  "cultures": {
   "ukrainian": 0.45,
   "russian": 0.3,
   "jewish": 0.15,
   "greek": 0.1
  },
  "religion": "orthodox",
  "resources": {
   "grain": 44
  },
  "buildings": {
   "food_industry": 1,
   "shipyard": 1
  },
  "region": "europe"
 },
 {
  "id": "kharkov",
  "name": "Kharkov",
  "state": "Ukraine",
  "owner1836": "RUS",
  "x": 1021,
  "y": 147,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 650,
  "cultures": {
   "ukrainian": 0.7,
   "russian": 0.3
  },
  "religion": "orthodox",
  "resources": {
   "grain": 44,
   "coal": 18
  },
  "buildings": {},
  "region": "europe"
 },
 {
  "id": "minsk",
  "name": "Minsk",
  "state": "Belarus",
  "owner1836": "RUS",
  "x": 978,
  "y": 121,
  "terrain": "forest",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 600,
  "cultures": {
   "belarusian": 0.66,
   "polish": 0.18,
   "jewish": 0.12,
   "russian": 0.04
  },
  "religion": "orthodox",
  "resources": {
   "timber": 34,
   "grain": 28
  },
  "buildings": {},
  "region": "europe"
 },
 {
  "id": "warsaw",
  "name": "Warsaw",
  "state": "Congress Poland",
  "owner1836": "RUS",
  "x": 945,
  "y": 132,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 2,
  "pop": 900,
  "cultures": {
   "polish": 0.82,
   "jewish": 0.12,
   "russian": 0.06
  },
  "religion": "catholic",
  "resources": {
   "grain": 36,
   "timber": 12
  },
  "buildings": {
   "textile_mill": 1,
   "food_industry": 1,
   "university": 1,
   "construction_sector": 1
  },
  "region": "europe"
 },
 {
  "id": "vilnius",
  "name": "Vilnius",
  "state": "Lithuania",
  "owner1836": "RUS",
  "x": 966,
  "y": 115,
  "terrain": "forest",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 550,
  "cultures": {
   "lithuanian": 0.45,
   "polish": 0.3,
   "jewish": 0.18,
   "russian": 0.07
  },
  "religion": "catholic",
  "resources": {
   "timber": 32,
   "grain": 24
  },
  "buildings": {},
  "region": "europe"
 },
 {
  "id": "riga",
  "name": "Riga",
  "state": "Livonia-Estonia",
  "owner1836": "RUS",
  "x": 961,
  "y": 100,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 0,
  "pop": 550,
  "cultures": {
   "latvian": 0.55,
   "german": 0.28,
   "russian": 0.17
  },
  "religion": "protestant",
  "resources": {
   "timber": 34,
   "grain": 20
  },
  "buildings": {
   "logging_camp": 1,
   "shipyard": 1
  },
  "region": "europe"
 },
 {
  "id": "helsinki",
  "name": "Helsinki",
  "state": "Finland",
  "owner1836": "RUS",
  "x": 965,
  "y": 79,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 1,
  "pop": 400,
  "cultures": {
   "finnish": 0.8,
   "swedish": 0.14,
   "russian": 0.06
  },
  "religion": "protestant",
  "resources": {
   "timber": 36
  },
  "buildings": {
   "logging_camp": 1,
   "university": 1
  },
  "region": "europe"
 },
 {
  "id": "tula",
  "name": "Tula",
  "state": "Muscovy",
  "owner1836": "RUS",
  "x": 1028,
  "y": 119,
  "terrain": "forest",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 550,
  "cultures": {
   "russian": 1
  },
  "religion": "orthodox",
  "resources": {
   "iron": 26,
   "timber": 22,
   "grain": 24
  },
  "buildings": {
   "arms_factory": 2,
   "steel_mill": 1
  },
  "region": "europe"
 },
 {
  "id": "dnipro",
  "name": "Ekaterinoslav",
  "state": "Ukraine",
  "owner1836": "RUS",
  "x": 1015,
  "y": 157,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 550,
  "cultures": {
   "ukrainian": 0.74,
   "russian": 0.26
  },
  "religion": "orthodox",
  "resources": {
   "grain": 42,
   "coal": 26,
   "iron": 20
  },
  "buildings": {
   "mine": 1
  },
  "region": "europe"
 },
 {
  "id": "tbilisi",
  "name": "Tiflis",
  "state": "Tiflis Governorate",
  "owner1836": "RUS",
  "x": 1064,
  "y": 202,
  "terrain": "mountains",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 450,
  "cultures": {
   "georgian": 0.62,
   "armenian": 0.2,
   "russian": 0.18
  },
  "religion": "orthodox",
  "resources": {
   "wine": 20,
   "grain": 18,
   "timber": 14
  },
  "buildings": {},
  "region": "asia"
 },
 {
  "id": "yerevan",
  "name": "Erivan",
  "state": "Armenia",
  "owner1836": "RUS",
  "x": 1063,
  "y": 212,
  "terrain": "mountains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 350,
  "cultures": {
   "armenian": 0.72,
   "russian": 0.28
  },
  "religion": "orthodox",
  "resources": {
   "grain": 18,
   "wine": 12
  },
  "buildings": {},
  "region": "asia"
 },
 {
  "id": "istanbul",
  "name": "Constantinople",
  "state": "Thrace",
  "owner1836": "OTT",
  "x": 985,
  "y": 207,
  "terrain": "coast",
  "coastal": true,
  "port": 3,
  "fort": 2,
  "pop": 1100,
  "cultures": {
   "turkish": 0.55,
   "greek": 0.25,
   "armenian": 0.1,
   "jewish": 0.1
  },
  "religion": "sunni",
  "resources": {
   "grain": 18,
   "timber": 10
  },
  "buildings": {
   "textile_mill": 1,
   "shipyard": 2,
   "arms_factory": 1,
   "university": 1,
   "construction_sector": 2,
   "paper_mill": 1
  },
  "region": "europe"
 },
 {
  "id": "edirne",
  "name": "Edirne",
  "state": "Thrace",
  "owner1836": "OTT",
  "x": 973,
  "y": 202,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 550,
  "cultures": {
   "turkish": 0.5,
   "bulgarian": 0.3,
   "greek": 0.2
  },
  "religion": "sunni",
  "resources": {
   "grain": 36,
   "wine": 10
  },
  "buildings": {},
  "region": "balkans"
 },
 {
  "id": "salonica",
  "name": "Salonica",
  "state": "Macedonia",
  "owner1836": "OTT",
  "x": 955,
  "y": 209,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 0,
  "pop": 600,
  "cultures": {
   "greek": 0.38,
   "turkish": 0.3,
   "jewish": 0.2,
   "bulgarian": 0.12
  },
  "religion": "sunni",
  "resources": {
   "grain": 30,
   "cotton": 20
  },
  "buildings": {
   "textile_mill": 1,
   "food_industry": 1
  },
  "region": "balkans"
 },
 {
  "id": "sofia",
  "name": "Sofia",
  "state": "Bulgaria",
  "owner1836": "OTT",
  "x": 957,
  "y": 195,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 550,
  "cultures": {
   "bulgarian": 0.78,
   "turkish": 0.22
  },
  "religion": "orthodox",
  "resources": {
   "grain": 32,
   "timber": 14
  },
  "buildings": {},
  "region": "balkans"
 },
 {
  "id": "varna",
  "name": "Varna",
  "state": "Bulgaria",
  "owner1836": "OTT",
  "x": 979,
  "y": 192,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 0,
  "pop": 450,
  "cultures": {
   "bulgarian": 0.62,
   "turkish": 0.3,
   "greek": 0.08
  },
  "religion": "orthodox",
  "resources": {
   "grain": 34
  },
  "buildings": {},
  "region": "balkans"
 },
 {
  "id": "ruse",
  "name": "Ruschuk",
  "state": "Bulgaria",
  "owner1836": "OTT",
  "x": 970,
  "y": 188,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 500,
  "cultures": {
   "bulgarian": 0.66,
   "turkish": 0.34
  },
  "religion": "orthodox",
  "resources": {
   "grain": 38
  },
  "buildings": {},
  "region": "balkans"
 },
 {
  "id": "plovdiv",
  "name": "Plovdiv",
  "state": "Rumelia",
  "owner1836": "OTT",
  "x": 964,
  "y": 199,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 550,
  "cultures": {
   "bulgarian": 0.68,
   "turkish": 0.24,
   "greek": 0.08
  },
  "religion": "orthodox",
  "resources": {
   "grain": 36,
   "wine": 14,
   "cotton": 12
  },
  "buildings": {},
  "region": "balkans"
 },
 {
  "id": "skopje",
  "name": "Skopje",
  "state": "Macedonia",
  "owner1836": "OTT",
  "x": 947,
  "y": 200,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 450,
  "cultures": {
   "bulgarian": 0.45,
   "serbian": 0.25,
   "turkish": 0.3
  },
  "religion": "orthodox",
  "resources": {
   "grain": 28,
   "timber": 14
  },
  "buildings": {},
  "region": "balkans"
 },
 {
  "id": "sarajevo",
  "name": "Sarajevo",
  "state": "Bosnia",
  "owner1836": "OTT",
  "x": 932,
  "y": 188,
  "terrain": "mountains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 450,
  "cultures": {
   "bosnian": 0.55,
   "serbian": 0.3,
   "croatian": 0.15
  },
  "religion": "sunni",
  "resources": {
   "timber": 28,
   "iron": 14,
   "grain": 16
  },
  "buildings": {},
  "region": "balkans"
 },
 {
  "id": "ankara",
  "name": "Ankara",
  "state": "Anatolia",
  "owner1836": "OTT",
  "x": 1004,
  "y": 214,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 500,
  "cultures": {
   "turkish": 1
  },
  "religion": "sunni",
  "resources": {
   "grain": 30,
   "cotton": 14
  },
  "buildings": {},
  "region": "asia"
 },
 {
  "id": "izmir",
  "name": "Smyrna",
  "state": "Anatolia",
  "owner1836": "OTT",
  "x": 976,
  "y": 224,
  "terrain": "coast",
  "coastal": true,
  "port": 3,
  "fort": 0,
  "pop": 650,
  "cultures": {
   "greek": 0.45,
   "turkish": 0.45,
   "jewish": 0.1
  },
  "religion": "sunni",
  "resources": {
   "cotton": 36,
   "wine": 18,
   "grain": 20
  },
  "buildings": {
   "textile_mill": 1,
   "food_industry": 1
  },
  "region": "asia"
 },
 {
  "id": "trabzon",
  "name": "Trabzon",
  "state": "Pontus",
  "owner1836": "OTT",
  "x": 1039,
  "y": 207,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 0,
  "pop": 450,
  "cultures": {
   "turkish": 0.6,
   "greek": 0.25,
   "armenian": 0.15
  },
  "religion": "sunni",
  "resources": {
   "timber": 22,
   "grain": 16
  },
  "buildings": {},
  "region": "asia"
 },
 {
  "id": "erzurum",
  "name": "Erzurum",
  "state": "Armenia",
  "owner1836": "OTT",
  "x": 1046,
  "y": 214,
  "terrain": "mountains",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 400,
  "cultures": {
   "turkish": 0.55,
   "armenian": 0.35,
   "kurdish": 0.1
  },
  "religion": "sunni",
  "resources": {
   "grain": 20,
   "timber": 12
  },
  "buildings": {},
  "region": "asia"
 },
 {
  "id": "aleppo",
  "name": "Aleppo",
  "state": "Syria",
  "owner1836": "OTT",
  "x": 1026,
  "y": 239,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 550,
  "cultures": {
   "arab": 0.8,
   "turkish": 0.2
  },
  "religion": "sunni",
  "resources": {
   "cotton": 30,
   "grain": 32
  },
  "buildings": {
   "textile_mill": 1
  },
  "region": "asia"
 },
 {
  "id": "damascus",
  "name": "Damascus",
  "state": "Syria",
  "owner1836": "OTT",
  "x": 1022,
  "y": 257,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 550,
  "cultures": {
   "arab": 0.9,
   "turkish": 0.1
  },
  "religion": "sunni",
  "resources": {
   "grain": 30,
   "cotton": 20,
   "wine": 8
  },
  "buildings": {},
  "region": "asia"
 },
 {
  "id": "jerusalem",
  "name": "Jerusalem",
  "state": "Palestine",
  "owner1836": "OTT",
  "x": 1016,
  "y": 268,
  "terrain": "hills",
  "coastal": true,
  "port": 1,
  "fort": 0,
  "pop": 350,
  "cultures": {
   "arab": 0.78,
   "jewish": 0.22
  },
  "religion": "sunni",
  "resources": {
   "grain": 16,
   "wine": 10
  },
  "buildings": {},
  "region": "asia"
 },
 {
  "id": "baghdad",
  "name": "Baghdad",
  "state": "Iraq",
  "owner1836": "OTT",
  "x": 1062,
  "y": 258,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 550,
  "cultures": {
   "arab": 0.85,
   "turkish": 0.15
  },
  "religion": "sunni",
  "resources": {
   "grain": 40,
   "cotton": 18
  },
  "buildings": {},
  "region": "asia"
 },
 {
  "id": "adana",
  "name": "Adana",
  "state": "Cilicia",
  "owner1836": "OTT",
  "x": 1017,
  "y": 233,
  "terrain": "plains",
  "coastal": true,
  "port": 1,
  "fort": 0,
  "pop": 450,
  "cultures": {
   "turkish": 0.7,
   "armenian": 0.3
  },
  "religion": "sunni",
  "resources": {
   "cotton": 38,
   "grain": 30
  },
  "buildings": {},
  "region": "asia"
 },
 {
  "id": "nis",
  "name": "Nis",
  "state": "Serbia",
  "owner1836": "OTT",
  "x": 950,
  "y": 191,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 420,
  "cultures": {
   "serbian": 0.8,
   "turkish": 0.2
  },
  "religion": "orthodox",
  "resources": {
   "grain": 30,
   "timber": 14
  },
  "buildings": {},
  "region": "balkans"
 },
 {
  "id": "athens",
  "name": "Athens",
  "state": "Attica",
  "owner1836": "GRE",
  "x": 959,
  "y": 227,
  "terrain": "hills",
  "coastal": true,
  "port": 2,
  "fort": 0,
  "pop": 450,
  "cultures": {
   "greek": 1
  },
  "religion": "orthodox",
  "resources": {
   "wine": 18,
   "grain": 16
  },
  "buildings": {
   "university": 1,
   "construction_sector": 1,
   "food_industry": 1
  },
  "region": "balkans"
 },
 {
  "id": "patras",
  "name": "Patras",
  "state": "Peloponnese",
  "owner1836": "GRE",
  "x": 949,
  "y": 225,
  "terrain": "coast",
  "coastal": true,
  "port": 1,
  "fort": 0,
  "pop": 380,
  "cultures": {
   "greek": 1
  },
  "religion": "orthodox",
  "resources": {
   "wine": 26,
   "grain": 16
  },
  "buildings": {
   "winery": 1
  },
  "region": "balkans"
 },
 {
  "id": "belgrade",
  "name": "Belgrade",
  "state": "Serbia",
  "owner1836": "SRB",
  "x": 942,
  "y": 181,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 500,
  "cultures": {
   "serbian": 0.88,
   "turkish": 0.12
  },
  "religion": "orthodox",
  "resources": {
   "grain": 34,
   "timber": 14
  },
  "buildings": {
   "food_industry": 1,
   "construction_sector": 1
  },
  "region": "balkans"
 },
 {
  "id": "kragujevac",
  "name": "Kragujevac",
  "state": "Serbia",
  "owner1836": "SRB",
  "x": 945,
  "y": 187,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 420,
  "cultures": {
   "serbian": 0.95,
   "turkish": 0.05
  },
  "religion": "orthodox",
  "resources": {
   "grain": 28,
   "timber": 20,
   "iron": 10
  },
  "buildings": {
   "arms_factory": 1
  },
  "region": "balkans"
 },
 {
  "id": "cetinje",
  "name": "Cetinje",
  "state": "Montenegro",
  "owner1836": "MNE",
  "x": 935,
  "y": 197,
  "terrain": "mountains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 220,
  "cultures": {
   "serbian": 0.9,
   "albanian": 0.1
  },
  "religion": "orthodox",
  "resources": {
   "timber": 18,
   "grain": 10
  },
  "buildings": {},
  "region": "balkans"
 },
 {
  "id": "cairo",
  "name": "Cairo",
  "state": "Lower Egypt",
  "owner1836": "EGY",
  "x": 996,
  "y": 280,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 1100,
  "cultures": {
   "arab": 0.94,
   "turkish": 0.06
  },
  "religion": "sunni",
  "resources": {
   "grain": 52,
   "cotton": 44
  },
  "buildings": {
   "textile_mill": 2,
   "food_industry": 1,
   "university": 1,
   "construction_sector": 1,
   "arms_factory": 1
  },
  "region": "africa"
 },
 {
  "id": "alexandria",
  "name": "Alexandria",
  "state": "Lower Egypt",
  "owner1836": "EGY",
  "x": 990,
  "y": 272,
  "terrain": "coast",
  "coastal": true,
  "port": 3,
  "fort": 0,
  "pop": 650,
  "cultures": {
   "arab": 0.85,
   "greek": 0.1,
   "turkish": 0.05
  },
  "religion": "sunni",
  "resources": {
   "grain": 34,
   "cotton": 30
  },
  "buildings": {
   "shipyard": 1,
   "textile_mill": 1
  },
  "region": "africa"
 },
 {
  "id": "tanta",
  "name": "Tanta",
  "state": "Lower Egypt",
  "owner1836": "EGY",
  "x": 995,
  "y": 275,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 700,
  "cultures": {
   "arab": 0.97,
   "turkish": 0.03
  },
  "religion": "sunni",
  "resources": {
   "grain": 54,
   "cotton": 48
  },
  "buildings": {},
  "region": "africa"
 },
 {
  "id": "bucharest",
  "name": "București",
  "state": "Wallachia",
  "owner1836": "WAL",
  "x": 970,
  "y": 184,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 420,
  "cultures": {
   "romanian": 0.86,
   "greek": 0.05,
   "jewish": 0.04,
   "roma": 0.05
  },
  "religion": "orthodox",
  "resources": {
   "grain": 38,
   "timber": 10
  },
  "buildings": {
   "textile_mill": 1,
   "food_industry": 1,
   "university": 1,
   "construction_sector": 1,
   "paper_mill": 1
  },
  "region": "romania",
  "romanianRegion": true,
  "history": "Bucure\u0219ti (roughly boo-koo-RESHT) grew from a princely court town on the D\u00e2mbovi\u021ba into Wallachia's capital, favoured because it sat between the Danube ports and the Carpathian passes. In 1836 boyar palaces, Orthodox churches and merchant streets shared space with muddy lanes, and the city was the prize every would-be unifier needed: whoever held Bucure\u0219ti could claim to speak for Wallachia. Legend credits a shepherd named Bucur with founding the city; that is legend, not record - documents begin with Vlad \u021aepe\u0219's citadel of 1459. Its later growth into Romania's capital was not inevitable \u2014 Ia\u0219i was a serious rival \u2014 but administration, railways and finance compounded the early advantage."
 },
 {
  "id": "craiova",
  "name": "Craiova",
  "state": "Oltenia",
  "owner1836": "WAL",
  "x": 959,
  "y": 184,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 300,
  "cultures": {
   "romanian": 0.93,
   "roma": 0.04,
   "greek": 0.03
  },
  "religion": "orthodox",
  "resources": {
   "grain": 44,
   "wine": 14
  },
  "buildings": {
   "food_industry": 1
  },
  "region": "romania",
  "romanianRegion": true,
  "history": "Craiova was the seat of the ban, the great governor of Oltenia, and a market town on the road from the Danube to the mountains. Oltenia had spent 1718-1739 under Austrian rule, which left administrative habits and a memory that the province could be governed separately. Rich grain land made its boyars wealthy and conservative, so Craiova often pulled against Bucharest reformers even while its merchants wanted better roads and credit."
 },
 {
  "id": "ploiesti",
  "name": "Ploiești",
  "state": "Wallachia",
  "owner1836": "WAL",
  "x": 970,
  "y": 181,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 260,
  "cultures": {
   "romanian": 0.92,
   "greek": 0.04,
   "jewish": 0.04
  },
  "religion": "orthodox",
  "resources": {
   "grain": 26,
   "wine": 18,
   "oil": 46,
   "timber": 12
  },
  "buildings": {},
  "region": "romania",
  "romanianRegion": true,
  "history": "Ploie\u0219ti sat on the road from Bucharest to the Predeal Pass, a wine and grain market in the Prahova foothills. Beneath it lay oil seeps locals had skimmed for lamp fuel and cart grease for generations; in 1836 that was a curiosity, not an industry. Once drilling, refining and foreign capital arrived after mid-century, Ploie\u0219ti became the hinge of Romania's oil economy \u2014 and a target in both world wars, which is why its wealth always came with strategic exposure."
 },
 {
  "id": "pitesti",
  "name": "Pitești",
  "state": "Wallachia",
  "owner1836": "WAL",
  "x": 964,
  "y": 181,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 240,
  "cultures": {
   "romanian": 0.95,
   "roma": 0.05
  },
  "religion": "orthodox",
  "resources": {
   "grain": 28,
   "timber": 22,
   "wine": 12
  },
  "buildings": {
   "logging_camp": 1
  },
  "region": "romania",
  "romanianRegion": true,
  "history": "Pite\u0219ti guarded routes from the Wallachian plain toward the Olt valley and the Turnu Ro\u0219u pass into Transylvania. Its hinterland mixed vineyards, plum orchards and forest villages, a reminder that Wallachia was not only the flat grain belt of the south. Control of such foothill towns mattered because armies and traders alike had to funnel through a handful of mountain corridors."
 },
 {
  "id": "buzau",
  "name": "Buzău",
  "state": "Wallachia",
  "owner1836": "WAL",
  "x": 974,
  "y": 179,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 230,
  "cultures": {
   "romanian": 0.94,
   "jewish": 0.03,
   "roma": 0.03
  },
  "religion": "orthodox",
  "resources": {
   "grain": 32,
   "wine": 20,
   "timber": 14
  },
  "buildings": {},
  "region": "romania",
  "romanianRegion": true,
  "history": "Buz\u0103u stood where the Buz\u0103u river leaves the Carpathians, on the road linking Wallachia to Moldavia and the Oituz pass. Vineyards on its hills and grain on its plain made it prosperous, while its bishopric gave it cultural weight. Because it lay near the Moldavian border, Buz\u0103u felt every shift in the two principalities' relationship, from rivalry to the union movement."
 },
 {
  "id": "giurgiu",
  "name": "Giurgiu",
  "state": "Wallachia",
  "owner1836": "WAL",
  "x": 970,
  "y": 187,
  "terrain": "plains",
  "coastal": true,
  "port": 2,
  "fort": 0,
  "pop": 200,
  "cultures": {
   "romanian": 0.9,
   "turkish": 0.05,
   "greek": 0.05
  },
  "religion": "orthodox",
  "resources": {
   "grain": 42
  },
  "buildings": {
   "food_industry": 1
  },
  "region": "romania",
  "romanianRegion": true,
  "history": "Giurgiu was Wallachia's Danube gate facing the Ottoman fortress of Ruschuk across the river. For centuries the Ottomans held a bridgehead here, so the town embodied suzerainty in stone: tribute and trade crossed the same water. When the 1829 settlement returned the Danube fortresses to Wallachia, Giurgiu's customs house became both revenue and a symbol of recovering sovereignty."
 },
 {
  "id": "drobeta",
  "name": "Drobeta-Turnu Severin",
  "state": "Oltenia",
  "owner1836": "WAL",
  "x": 953,
  "y": 182,
  "terrain": "hills",
  "coastal": true,
  "port": 1,
  "fort": 1,
  "pop": 190,
  "cultures": {
   "romanian": 0.9,
   "serbian": 0.06,
   "roma": 0.04
  },
  "religion": "orthodox",
  "resources": {
   "grain": 24,
   "timber": 20,
   "iron": 10
  },
  "buildings": {},
  "region": "romania",
  "romanianRegion": true,
  "history": "Drobeta, by the Iron Gates gorge where the Danube squeezes between the Carpathians and the Serbian hills, had been a Roman bridgehead under Trajan. In 1836 it was a modest port and customs point, but its geography was destiny: whoever controlled the gorge could tax or block Danube traffic between Central Europe and the Black Sea. Later dams and locks turned that chokepoint into energy and navigation infrastructure."
 },
 {
  "id": "targoviste",
  "name": "Targoviste",
  "state": "Wallachia",
  "owner1836": "WAL",
  "x": 967,
  "y": 181,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 210,
  "cultures": {
   "romanian": 0.95,
   "roma": 0.05
  },
  "religion": "orthodox",
  "resources": {
   "grain": 26,
   "timber": 18,
   "wine": 12
  },
  "buildings": {},
  "region": "romania",
  "romanianRegion": true,
  "history": "T\u00e2rgovi\u0219te was Wallachia's medieval capital, where Vlad the Impaler and other princes held court before Bucharest eclipsed it. By 1836 it was a quieter market and church town in the foothills, its princely ruins a lesson that capitals move when trade routes and politics shift. Romanian national memory kept it alive as evidence of an older, more independent statehood. The famous impalement totals and the 'forest of stakes' come from hostile Saxon pamphlets and Ottoman reports, exaggerated for effect; attribute those numbers rather than stating them as counts."
 },
 {
  "id": "ramnicu_valcea",
  "name": "Ramnicu Valcea",
  "state": "Oltenia",
  "owner1836": "WAL",
  "x": 962,
  "y": 179,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 200,
  "cultures": {
   "romanian": 0.96,
   "roma": 0.04
  },
  "religion": "orthodox",
  "resources": {
   "timber": 28,
   "grain": 20,
   "wine": 12
  },
  "buildings": {
   "logging_camp": 1
  },
  "region": "romania",
  "romanianRegion": true,
  "history": "R\u00e2mnicu V\u00e2lcea lay on the Olt river road toward the Turnu Ro\u0219u pass, surrounded by forest, salt workings nearby and monastery estates. The Olt corridor was one of the few practical links between Wallachia and Transylvania, so muleteers, timber rafts and armies all used it. Its bishopric and printing tradition also made the town a small cultural centre, not just a transit point."
 },
 {
  "id": "slatina",
  "name": "Slatina",
  "state": "Oltenia",
  "owner1836": "WAL",
  "x": 962,
  "y": 184,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 210,
  "cultures": {
   "romanian": 0.95,
   "roma": 0.05
  },
  "religion": "orthodox",
  "resources": {
   "grain": 42,
   "wine": 12
  },
  "buildings": {},
  "region": "romania",
  "romanianRegion": true,
  "history": "Slatina was a grain and wine market on the Olt plain, typical of the boyar-estate economy that fed Danube exports. Most peasants here owed labour dues and worked strips of land they did not own, which is why agrarian reform, not industry, was the explosive question in Wallachia. Towns like Slatina show the social base any unifier had to either conciliate or break."
 },
 {
  "id": "calarasi",
  "name": "Calarasi",
  "state": "Wallachia",
  "owner1836": "WAL",
  "x": 977,
  "y": 185,
  "terrain": "plains",
  "coastal": true,
  "port": 1,
  "fort": 0,
  "pop": 200,
  "cultures": {
   "romanian": 0.92,
   "bulgarian": 0.05,
   "roma": 0.03
  },
  "religion": "orthodox",
  "resources": {
   "grain": 48
  },
  "buildings": {},
  "region": "romania",
  "romanianRegion": true,
  "history": "C\u0103l\u0103ra\u0219i sat on the Danube's Borcea branch amid some of Wallachia's richest wheat land. Grain from such districts, shipped through Br\u0103ila and Gala\u021bi, paid the tribute to Istanbul and the boyars' imported luxuries alike. That export boom enriched landowners while squeezing peasants, a tension that later erupted in the great 1907 revolt."
 },
 {
  "id": "braila",
  "name": "Brăila",
  "state": "Wallachia",
  "owner1836": "WAL",
  "x": 980,
  "y": 178,
  "terrain": "plains",
  "coastal": true,
  "port": 3,
  "fort": 0,
  "pop": 240,
  "cultures": {
   "romanian": 0.82,
   "greek": 0.08,
   "jewish": 0.06,
   "bulgarian": 0.04
  },
  "religion": "orthodox",
  "resources": {
   "grain": 46
  },
  "buildings": {
   "food_industry": 1
  },
  "region": "romania",
  "romanianRegion": true,
  "history": "Br\u0103ila was Wallachia's great Danube port, long held by the Ottomans and returned in 1829, after which Greek, Jewish, Bulgarian and Romanian merchants rebuilt it as a grain-export hub. Ships that could not pass the Danube's shallow mouth loaded here, tying Wallachia's harvests to world prices. Its cosmopolitan quays contrasted with the agrarian interior and made Br\u0103ila a window on global capitalism."
 },
 {
  "id": "focsani",
  "name": "Focșani",
  "state": "Wallachia",
  "owner1836": "WAL",
  "x": 976,
  "y": 175,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 220,
  "cultures": {
   "romanian": 0.9,
   "jewish": 0.06,
   "roma": 0.04
  },
  "religion": "orthodox",
  "resources": {
   "grain": 36,
   "wine": 24
  },
  "buildings": {
   "winery": 1
  },
  "region": "romania",
  "romanianRegion": true,
  "history": "Foc\u0219ani straddled the border between Wallachia and Moldavia \u2014 literally two towns facing each other across a stream, each under its own prince. No place illustrated the absurdity of division better, which is why unionists loved the example. Its vineyards and the nearby Milcov valley also made it a natural meeting point for armies marching between the principalities."
 },
 {
  "id": "iasi",
  "name": "Iași",
  "state": "Moldavia",
  "owner1836": "MOL",
  "x": 978,
  "y": 166,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 340,
  "cultures": {
   "romanian": 0.78,
   "jewish": 0.14,
   "greek": 0.04,
   "roma": 0.04
  },
  "religion": "orthodox",
  "resources": {
   "grain": 34,
   "wine": 18,
   "timber": 10
  },
  "buildings": {
   "textile_mill": 1,
   "food_industry": 1,
   "university": 1,
   "construction_sector": 1
  },
  "region": "romania",
  "romanianRegion": true,
  "history": "Ia\u0219i (roughly YASH) was Moldavia's capital, a city of boyar palaces, churches, a princely academy and a large Jewish community central to its trade and crafts. It looked east to the Prut and Russia as much as west to Transylvania, and Russian occupation in 1828-34 left both reforms and resentment. After union, losing the capital to Bucharest wounded Ia\u0219i's pride, yet it remained Romania's second cultural city and a university centre."
 },
 {
  "id": "galati",
  "name": "Galați",
  "state": "Moldavia",
  "owner1836": "MOL",
  "x": 980,
  "y": 177,
  "terrain": "plains",
  "coastal": true,
  "port": 3,
  "fort": 0,
  "pop": 260,
  "cultures": {
   "romanian": 0.8,
   "greek": 0.08,
   "jewish": 0.07,
   "bulgarian": 0.05
  },
  "religion": "orthodox",
  "resources": {
   "grain": 44
  },
  "buildings": {
   "food_industry": 1,
   "shipyard": 1
  },
  "region": "romania",
  "romanianRegion": true,
  "history": "Gala\u021bi was Moldavia's Danube port, where grain barges met seagoing ships near the river's mouth. Its free-port status and foreign merchants connected Moldavia to Black Sea trade, but also made it vulnerable to Russian and Ottoman pressure at the Danube delta. Together with Br\u0103ila across the border, Gala\u021bi turned peasant harvests into the cash that sustained the princely state."
 },
 {
  "id": "bacau",
  "name": "Bacau",
  "state": "Moldavia",
  "owner1836": "MOL",
  "x": 975,
  "y": 169,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 230,
  "cultures": {
   "romanian": 0.9,
   "jewish": 0.06,
   "roma": 0.04
  },
  "religion": "orthodox",
  "resources": {
   "grain": 30,
   "timber": 26,
   "wine": 12
  },
  "buildings": {
   "logging_camp": 1
  },
  "region": "romania",
  "romanianRegion": true,
  "history": "Bac\u0103u stood on the Bistri\u021ba river where Moldavia's plain meets the Carpathian foothills, a market for timber, grain and wine. Catholic Hungarian-speaking Cs\u00e1ng\u00f3 villages nearby remind us that Moldavia's population was never as uniform as national maps suggest. The town's position on the road to the Oituz pass gave it military value whenever Transylvania and Moldavia were at odds."
 },
 {
  "id": "botosani",
  "name": "Botosani",
  "state": "Moldavia",
  "owner1836": "MOL",
  "x": 973,
  "y": 162,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 240,
  "cultures": {
   "romanian": 0.82,
   "jewish": 0.12,
   "ukrainian": 0.06
  },
  "religion": "orthodox",
  "resources": {
   "grain": 42,
   "timber": 10
  },
  "buildings": {},
  "region": "romania",
  "romanianRegion": true,
  "history": "Boto\u0219ani, in northern Moldavia, was a fair town trading grain and cattle toward Bukovina and Galicia, with a large Jewish merchant community. Its prosperity depended on open borders that empires kept redrawing: Austrian Bukovina to the west, Russian Bessarabia to the east. Such towns felt geopolitics first in customs dues and closed markets."
 },
 {
  "id": "piatra_neamt",
  "name": "Piatra Neamt",
  "state": "Moldavia",
  "owner1836": "MOL",
  "x": 972,
  "y": 167,
  "terrain": "mountains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 200,
  "cultures": {
   "romanian": 0.93,
   "jewish": 0.04,
   "roma": 0.03
  },
  "religion": "orthodox",
  "resources": {
   "timber": 36,
   "grain": 16
  },
  "buildings": {
   "logging_camp": 1
  },
  "region": "romania",
  "romanianRegion": true,
  "history": "Piatra Neam\u021b nestled under forested Carpathian ridges on the Bistri\u021ba, where timber rafting and mountain pastoralism met the plain's agriculture. Monasteries in the surrounding valleys, above all Neam\u021b, preserved manuscripts and trained clergy for centuries. The district shows the ecological gradient \u2014 forest, pasture, field \u2014 that structured Moldavian village life."
 },
 {
  "id": "barlad",
  "name": "Barlad",
  "state": "Moldavia",
  "owner1836": "MOL",
  "x": 978,
  "y": 172,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 220,
  "cultures": {
   "romanian": 0.9,
   "jewish": 0.06,
   "roma": 0.04
  },
  "religion": "orthodox",
  "resources": {
   "grain": 42,
   "wine": 14
  },
  "buildings": {},
  "region": "romania",
  "romanianRegion": true,
  "history": "B\u00e2rlad was a market town on the road from Ia\u0219i to Gala\u021bi, surrounded by grain land and vineyards. Like much of southern Moldavia it had suffered Tatar raids in earlier centuries, which kept settlement sparse and estates large. Its 19th-century growth tracked the grain export boom and the slow arrival of schools, newspapers and party politics."
 },
 {
  "id": "vaslui",
  "name": "Vaslui",
  "state": "Moldavia",
  "owner1836": "MOL",
  "x": 979,
  "y": 169,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 210,
  "cultures": {
   "romanian": 0.92,
   "jewish": 0.05,
   "roma": 0.03
  },
  "religion": "orthodox",
  "resources": {
   "grain": 38,
   "wine": 16
  },
  "buildings": {},
  "region": "romania",
  "romanianRegion": true,
  "history": "Vaslui is remembered for Stephen the Great's crushing victory over an Ottoman army in 1475, one of the foundational stories of Moldavian resistance. By 1836 it was a modest agricultural town, but the memory mattered: nationalists invoked Stephen to argue Moldavians had once defended a real state and could again. History here was a political resource, not just a record."
 },
 {
  "id": "roman",
  "name": "Roman",
  "state": "Moldavia",
  "owner1836": "MOL",
  "x": 975,
  "y": 167,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 210,
  "cultures": {
   "romanian": 0.88,
   "jewish": 0.08,
   "roma": 0.04
  },
  "religion": "orthodox",
  "resources": {
   "grain": 40,
   "timber": 12
  },
  "buildings": {},
  "region": "romania",
  "romanianRegion": true,
  "history": "Roman, on the Moldova river, was an old market and bishop's seat where roads from Ia\u0219i, Suceava and the passes converged. Its Jewish and Armenian merchants linked Moldavia to wider trading networks. The town's very name, echoing 'Roman', fed the Daco-Roman origin story that Romanian intellectuals used to claim Latin kinship with France and Italy."
 },
 {
  "id": "husi",
  "name": "Husi",
  "state": "Moldavia",
  "owner1836": "MOL",
  "x": 980,
  "y": 169,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 190,
  "cultures": {
   "romanian": 0.9,
   "jewish": 0.06,
   "roma": 0.04
  },
  "religion": "orthodox",
  "resources": {
   "grain": 34,
   "wine": 26
  },
  "buildings": {
   "winery": 1
  },
  "region": "romania",
  "romanianRegion": true,
  "history": "Hu\u0219i, near the Prut, was famous for its wines and its bishopric, in rolling hills facing Russian Bessarabia. The Prut border, fixed in 1812 when Russia took Bessarabia, cut through a single cultural region, separating villages from markets and kin. Hu\u0219i's vineyards thrived, but its eastern horizon was an imperial frontier."
 },
 {
  "id": "tecuci",
  "name": "Tecuci",
  "state": "Moldavia",
  "owner1836": "MOL",
  "x": 977,
  "y": 174,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 200,
  "cultures": {
   "romanian": 0.92,
   "jewish": 0.05,
   "roma": 0.03
  },
  "religion": "orthodox",
  "resources": {
   "grain": 44,
   "wine": 12
  },
  "buildings": {},
  "region": "romania",
  "romanianRegion": true,
  "history": "Tecuci lay on the southern Moldavian plain between Foc\u0219ani and Gala\u021bi, a grain and wine town on the road to the Danube. Its flat, fertile hinterland was classic export agriculture: big estates, peasant labour, and harvests priced in distant ports. When railways later crossed the plain, towns like Tecuci were remade around the station and the grain elevator."
 },
 {
  "id": "brasov",
  "name": "Brașov",
  "state": "Transylvania",
  "owner1836": "AUS",
  "x": 968,
  "y": 176,
  "terrain": "mountains",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 300,
  "cultures": {
   "romanian": 0.44,
   "german_saxon": 0.3,
   "hungarian": 0.2,
   "jewish": 0.06
  },
  "religion": "orthodox",
  "resources": {
   "timber": 30,
   "grain": 16,
   "iron": 10
  },
  "buildings": {
   "textile_mill": 1,
   "logging_camp": 1,
   "tool_workshop": 1
  },
  "region": "romania",
  "romanianRegion": true,
  "history": "Bra\u0219ov (German Kronstadt, Hungarian Brass\u00f3) was a Saxon-founded walled city at the foot of the Carpathians, controlling the Predeal and Bran passes into Wallachia. Romanian merchants and craftsmen lived largely outside the walls in \u0218chei, printing books and funding churches, while Saxon guilds dominated the old town. That layered inequality \u2014 ethnic, legal and economic at once \u2014 made Bra\u0219ov a school of Romanian national organisation. Nearby Bran Castle is marketed today as 'Dracula's castle'; Vlad's documented link to it is thin, so that label is legend and marketing, not history."
 },
 {
  "id": "sibiu",
  "name": "Sibiu",
  "state": "Transylvania",
  "owner1836": "AUS",
  "x": 961,
  "y": 175,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 280,
  "cultures": {
   "romanian": 0.46,
   "german_saxon": 0.34,
   "hungarian": 0.16,
   "roma": 0.04
  },
  "religion": "orthodox",
  "resources": {
   "grain": 26,
   "timber": 22,
   "wine": 10
  },
  "buildings": {
   "textile_mill": 1,
   "food_industry": 1
  },
  "region": "romania",
  "romanianRegion": true,
  "history": "Sibiu (Hermannstadt) was the Saxons' chief city and a seat of Habsburg administration in Transylvania, with guild towers, Lutheran churches and a Romanian Orthodox bishopric nearby. Saxon privileges dated to medieval royal grants, and defending them shaped Transylvanian politics for centuries. For Romanians, Sibiu became a centre of newspapers, banks and the Astra cultural association \u2014 nation-building by institution."
 },
 {
  "id": "cluj",
  "name": "Cluj",
  "state": "Transylvania",
  "owner1836": "AUS",
  "x": 958,
  "y": 168,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 320,
  "cultures": {
   "hungarian": 0.44,
   "romanian": 0.42,
   "german_saxon": 0.08,
   "jewish": 0.06
  },
  "religion": "catholic",
  "resources": {
   "grain": 30,
   "timber": 16,
   "iron": 10
  },
  "buildings": {
   "textile_mill": 1,
   "university": 1,
   "food_industry": 1
  },
  "region": "romania",
  "romanianRegion": true,
  "history": "Cluj (Kolozsv\u00e1r, Klausenburg) was Transylvania's Hungarian cultural capital, with a university tradition, noble palaces and a growing Romanian population largely excluded from political power. The 1848 revolution and the 1867 Austro-Hungarian compromise made it a front line of the language and schooling struggles. Who controlled Cluj's schools and administration was, in effect, who would own Transylvania's future."
 },
 {
  "id": "timisoara",
  "name": "Timișoara",
  "state": "Banat",
  "owner1836": "AUS",
  "x": 946,
  "y": 175,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 340,
  "cultures": {
   "german": 0.34,
   "romanian": 0.3,
   "serbian": 0.18,
   "hungarian": 0.18
  },
  "religion": "catholic",
  "resources": {
   "grain": 46,
   "wine": 12
  },
  "buildings": {
   "food_industry": 1,
   "textile_mill": 1,
   "railway": 1
  },
  "region": "romania",
  "romanianRegion": true,
  "history": "Timi\u0219oara (Temesv\u00e1r) was the Banat's fortress-capital, retaken from the Ottomans in 1716 and rebuilt as a Habsburg garrison and administrative city. German, Serbian, Hungarian, Romanian and Jewish communities shared its streets, each with churches and schools. The Banat's fertile plain and early canals made it one of the empire's breadbaskets, which is why every successor state wanted it in 1918."
 },
 {
  "id": "cernauti",
  "name": "Cernăuți",
  "state": "Bukovina",
  "owner1836": "AUS",
  "x": 970,
  "y": 158,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 280,
  "cultures": {
   "ukrainian": 0.4,
   "romanian": 0.3,
   "jewish": 0.16,
   "german": 0.14
  },
  "religion": "orthodox",
  "resources": {
   "grain": 34,
   "timber": 26
  },
  "buildings": {
   "logging_camp": 1,
   "food_industry": 1
  },
  "region": "romania",
  "romanianRegion": true,
  "history": "Cern\u0103u\u021bi (Czernowitz, Chernivtsi) was capital of Bukovina, annexed by Austria from Moldavia in 1775 \u2014 a loss Moldavians never forgot. Under Habsburg rule it became a strikingly multilingual city of Ukrainians, Romanians, Jews, Germans and Poles, with a university founded in 1875. Its fate, changing hands repeatedly in the 20th century, shows how borderland cities pay for great-power bargains."
 },
 {
  "id": "suceava",
  "name": "Suceava",
  "state": "Bukovina",
  "owner1836": "AUS",
  "x": 971,
  "y": 162,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 220,
  "cultures": {
   "romanian": 0.62,
   "ukrainian": 0.22,
   "jewish": 0.1,
   "german": 0.06
  },
  "religion": "orthodox",
  "resources": {
   "grain": 28,
   "timber": 30
  },
  "buildings": {
   "logging_camp": 1
  },
  "region": "romania",
  "romanianRegion": true,
  "history": "Suceava was Moldavia's medieval capital under Stephen the Great, its fortress defying Ottoman sieges, before the court moved to Ia\u0219i. Austria's annexation of Bukovina in 1775 placed it under Habsburg rule, severing it from Moldavia. Romanians read its ruined citadel as proof of past statehood; the empire read the same stones as a borderland to be administered. Tradition credits Stephen with building a church after every victory; that is pious tradition and tidy arithmetic, labelled as tradition rather than a verified count."
 },
 {
  "id": "alba_iulia",
  "name": "Alba Iulia",
  "state": "Transylvania",
  "owner1836": "AUS",
  "x": 958,
  "y": 173,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 240,
  "cultures": {
   "romanian": 0.58,
   "hungarian": 0.3,
   "german_saxon": 0.12
  },
  "religion": "orthodox",
  "resources": {
   "grain": 26,
   "wine": 18,
   "iron": 12
  },
  "buildings": {},
  "region": "romania",
  "romanianRegion": true,
  "history": "Alba Iulia (Gyulafeh\u00e9rv\u00e1r, Karlsburg) was Transylvania's princely seat, where Michael the Brave (Mihai Viteazul) in 1600 held Wallachia and Moldavia as prince and Transylvania as the emperor's governor - a personal union under different titles lasting about four months, not a united Romanian state. The nationalist reading of 1600 as unification is itself a nineteenth-century creation, and a fact of that century worth teaching. Its fortress and cathedral made it the symbolic capital of the province. Fittingly, the 1918 assembly that proclaimed Transylvania's union with Romania met here \u2014 a deliberate choice of stagecraft linking 1600 to 1918."
 },
 {
  "id": "targu_mures",
  "name": "Târgu Mureș",
  "state": "Transylvania",
  "owner1836": "AUS",
  "x": 963,
  "y": 169,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 240,
  "cultures": {
   "hungarian": 0.42,
   "romanian": 0.4,
   "szekler": 0.12,
   "german_saxon": 0.06
  },
  "religion": "orthodox",
  "resources": {
   "grain": 30,
   "timber": 20
  },
  "buildings": {},
  "region": "romania",
  "romanianRegion": true,
  "history": "T\u00e2rgu Mure\u0219 (Marosv\u00e1s\u00e1rhely) was a Sz\u00e9kely-Hungarian market town on the Mure\u0219 river, surrounded by Romanian villages. The Sz\u00e9kelys, a Hungarian-speaking border-guard community with historic privileges, gave eastern Transylvania its distinct character. Town-versus-village and language-versus-language tensions here previewed the minority questions Greater Romania would inherit."
 },
 {
  "id": "oradea",
  "name": "Oradea",
  "state": "Crisana",
  "owner1836": "AUS",
  "x": 950,
  "y": 166,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 300,
  "cultures": {
   "hungarian": 0.48,
   "romanian": 0.4,
   "jewish": 0.12
  },
  "religion": "catholic",
  "resources": {
   "grain": 42,
   "wine": 12
  },
  "buildings": {
   "food_industry": 1
  },
  "region": "romania",
  "romanianRegion": true,
  "history": "Oradea (Nagyv\u00e1rad, Gro\u00dfwardein) guarded the Cri\u0219 river route from the Hungarian plain into Transylvania, a bishop's city with a large Jewish community and Hungarian cultural life. Romanian villages filled much of its hinterland, so census politics \u2014 who counted as what \u2014 became fiercely contested. Its prosperity rested on being a gateway; gateways are also where armies arrive first."
 },
 {
  "id": "arad",
  "name": "Arad",
  "state": "Banat",
  "owner1836": "AUS",
  "x": 946,
  "y": 172,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 280,
  "cultures": {
   "romanian": 0.46,
   "hungarian": 0.34,
   "german": 0.14,
   "serbian": 0.06
  },
  "religion": "orthodox",
  "resources": {
   "grain": 44,
   "wine": 12
  },
  "buildings": {
   "food_industry": 1
  },
  "region": "romania",
  "romanianRegion": true,
  "history": "Arad was a fortress and market on the Mure\u0219 where the Banat, Cri\u0219ana and Hungary met, with Romanian, Hungarian, German and Serbian quarters. In 1849 it was the last stronghold of the Hungarian revolution, and the execution of thirteen generals here became a Hungarian national martyrdom. Romanian and Hungarian memories of the same year, 1848-49, point in opposite directions \u2014 a core difficulty of the region."
 },
 {
  "id": "resita",
  "name": "Resita",
  "state": "Banat",
  "owner1836": "AUS",
  "x": 950,
  "y": 178,
  "terrain": "mountains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 220,
  "cultures": {
   "romanian": 0.5,
   "german": 0.28,
   "hungarian": 0.14,
   "serbian": 0.08
  },
  "religion": "catholic",
  "resources": {
   "iron": 38,
   "coal": 30,
   "timber": 20
  },
  "buildings": {
   "steel_mill": 1,
   "mine": 1
  },
  "region": "romania",
  "romanianRegion": true,
  "history": "Re\u0219i\u021ba (Reschitz) in the Banat mountains was built around iron and coal: Habsburg planners planted furnaces here in the 18th century, drawing German, Romanian, Hungarian and Serbian workers. It became one of south-eastern Europe's great steel towns, proving the Romanian lands could industrialise where ore, fuel and capital coincided. Its unions and multiethnic workforce also made it a labour-movement centre."
 },
 {
  "id": "deva",
  "name": "Deva",
  "state": "Transylvania",
  "owner1836": "AUS",
  "x": 954,
  "y": 174,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 210,
  "cultures": {
   "romanian": 0.62,
   "hungarian": 0.28,
   "german_saxon": 0.1
  },
  "religion": "orthodox",
  "resources": {
   "grain": 24,
   "iron": 18,
   "timber": 18
  },
  "buildings": {},
  "region": "romania",
  "romanianRegion": true,
  "history": "Deva, under its hilltop fortress on the Mure\u0219, guarded the road between Transylvania and the Banat. Nearby Hunedoara's ironworks and Corvin Castle tied the district to both industry and medieval legend. Romanian villages and Hungarian towns alternated along the valley, a pattern repeated across Transylvania."
 },
 {
  "id": "bistrita",
  "name": "Bistrita",
  "state": "Transylvania",
  "owner1836": "AUS",
  "x": 962,
  "y": 166,
  "terrain": "mountains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 200,
  "cultures": {
   "romanian": 0.55,
   "german_saxon": 0.25,
   "hungarian": 0.2
  },
  "religion": "orthodox",
  "resources": {
   "timber": 34,
   "grain": 18
  },
  "buildings": {
   "logging_camp": 1
  },
  "region": "romania",
  "romanianRegion": true,
  "history": "Bistri\u021ba (Bistritz) was a Saxon town on Transylvania's north-eastern edge, trading toward Moldavia through the Tihu\u021ba pass \u2014 the route Bram Stoker later borrowed for Dracula's journey. Saxon villages with fortified churches dotted its hinterland, built against Tatar and Ottoman raids. Those church-fortresses are the clearest stone record of how insecure this frontier long was."
 },
 {
  "id": "satu_mare",
  "name": "Satu Mare",
  "state": "Crisana",
  "owner1836": "AUS",
  "x": 954,
  "y": 162,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 240,
  "cultures": {
   "hungarian": 0.44,
   "romanian": 0.42,
   "jewish": 0.14
  },
  "religion": "catholic",
  "resources": {
   "grain": 40,
   "timber": 14
  },
  "buildings": {},
  "region": "romania",
  "romanianRegion": true,
  "history": "Satu Mare (Szatm\u00e1rn\u00e9meti) sat on the Some\u0219 river where the Hungarian plain meets Transylvania's hills, a market of Hungarian, Romanian and Jewish communities. The 1711 Peace of Szatm\u00e1r, ending the R\u00e1k\u00f3czi revolt, was signed nearby and shaped Hungary's place in the Habsburg monarchy. Its borderland position meant 20th-century frontiers kept moving over it."
 },
 {
  "id": "chisinau",
  "name": "Chișinău",
  "state": "Bessarabia",
  "owner1836": "RUS",
  "x": 984,
  "y": 166,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 280,
  "cultures": {
   "romanian": 0.62,
   "ukrainian": 0.14,
   "jewish": 0.12,
   "russian": 0.12
  },
  "religion": "orthodox",
  "resources": {
   "grain": 40,
   "wine": 22
  },
  "buildings": {
   "winery": 1,
   "food_industry": 1
  },
  "region": "romania",
  "romanianRegion": true,
  "history": "Chi\u0219in\u0103u (Kishinev) was a Moldavian market town until Russia annexed Bessarabia in 1812 and made it a provincial capital. Russian administration, colonists and a large Jewish community transformed it, while the Romanian-speaking countryside remained largely peasant and Orthodox. The 1903 pogrom here shocked the world and exposed the violence latent in the empire's borderlands."
 },
 {
  "id": "balti",
  "name": "Balti",
  "state": "Bessarabia",
  "owner1836": "RUS",
  "x": 979,
  "y": 162,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 230,
  "cultures": {
   "romanian": 0.66,
   "ukrainian": 0.18,
   "jewish": 0.1,
   "russian": 0.06
  },
  "religion": "orthodox",
  "resources": {
   "grain": 46,
   "timber": 10
  },
  "buildings": {},
  "region": "romania",
  "romanianRegion": true,
  "history": "B\u0103l\u021bi was northern Bessarabia's market town, trading grain and livestock between Moldavia, Bukovina and the Ukrainian steppe. After 1812 it developed under Russian rule, with Jewish merchants prominent in its fairs. Its hinterland of Romanian and Ukrainian villages illustrates Bessarabia's mixed character, which every census and claimant state described differently."
 },
 {
  "id": "ismail",
  "name": "Ismail",
  "state": "Bessarabia",
  "owner1836": "RUS",
  "x": 984,
  "y": 178,
  "terrain": "plains",
  "coastal": true,
  "port": 2,
  "fort": 0,
  "pop": 200,
  "cultures": {
   "romanian": 0.5,
   "ukrainian": 0.24,
   "bulgarian": 0.14,
   "russian": 0.12
  },
  "religion": "orthodox",
  "resources": {
   "grain": 42
  },
  "buildings": {},
  "region": "romania",
  "romanianRegion": true,
  "history": "Ismail, on the Danube's Chilia branch, was an Ottoman fortress taken by Russia in 1790 and again in 1812, anchoring Russian control of the delta's northern shore. Grain, fish and customs made it valuable; malaria and shifting channels made it hard to hold. Control of Ismail and the delta mouths was a standing Russo-Ottoman quarrel with direct effects on Romanian trade."
 },
 {
  "id": "bender",
  "name": "Bender",
  "state": "Bessarabia",
  "owner1836": "RUS",
  "x": 987,
  "y": 168,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 190,
  "cultures": {
   "romanian": 0.56,
   "ukrainian": 0.2,
   "russian": 0.16,
   "jewish": 0.08
  },
  "religion": "orthodox",
  "resources": {
   "grain": 38,
   "wine": 14
  },
  "buildings": {},
  "region": "romania",
  "romanianRegion": true,
  "history": "Bender (Tighina) guarded a Dniester crossing where Moldavia, the steppe and the Black Sea world met; its Ottoman fortress hosted the exiled Charles XII of Sweden after Poltava. Russia's annexation of Bessarabia in 1812 made the Dniester an imperial border. Fortresses like Bender show why the principalities' fate was decided by empires fighting over river lines."
 },
 {
  "id": "constanta",
  "name": "Constanța",
  "state": "Dobruja",
  "owner1836": "OTT",
  "x": 983,
  "y": 185,
  "terrain": "coast",
  "coastal": true,
  "port": 1,
  "fort": 0,
  "pop": 190,
  "cultures": {
   "turkish": 0.42,
   "romanian": 0.3,
   "bulgarian": 0.16,
   "greek": 0.12
  },
  "religion": "sunni",
  "resources": {
   "grain": 30
  },
  "buildings": {},
  "region": "romania",
  "romanianRegion": true,
  "history": "Constan\u021ba, ancient Tomis where Ovid was exiled, was in 1836 a small Ottoman port in Dobruja with Turkish, Tatar, Greek and Bulgarian inhabitants. Romania's acquisition of Dobruja in 1878 turned it into the kingdom's sea gate, with a modern harbour and the Danube bridge at Cernavod\u0103. Few places show state-building as concretely: a backwater became a national port within a generation."
 },
 {
  "id": "tulcea",
  "name": "Tulcea",
  "state": "Dobruja",
  "owner1836": "OTT",
  "x": 984,
  "y": 179,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 0,
  "pop": 180,
  "cultures": {
   "romanian": 0.44,
   "turkish": 0.26,
   "bulgarian": 0.18,
   "ukrainian": 0.12
  },
  "religion": "orthodox",
  "resources": {
   "grain": 28,
   "timber": 10
  },
  "buildings": {},
  "region": "romania",
  "romanianRegion": true,
  "history": "Tulcea commanded the Danube where the river splits into its delta channels, a fishing and trading town of Romanians, Turks, Bulgarians, Ukrainians and Lipovan Russians. Whoever held Tulcea could watch traffic to Gala\u021bi and Br\u0103ila. The delta's reeds, fish and shifting sandbars made it rich, unhealthy and nearly impossible to fortify \u2014 geography resisting empire."
 },
 {
  "id": "washington",
  "name": "Washington",
  "state": "District of Columbia",
  "owner1836": "USA",
  "x": 455,
  "y": 221,
  "terrain": "plains",
  "coastal": true,
  "port": 1,
  "fort": 1,
  "pop": 620,
  "cultures": {
   "american": 0.78,
   "african_enslaved": 0.16,
   "german": 0.06
  },
  "religion": "protestant",
  "resources": {
   "grain": 22,
   "timber": 8
  },
  "buildings": {
   "university": 1,
   "barracks": 1,
   "construction_sector": 1,
   "arms_factory": 1
  },
  "region": "americas",
  "slaveShare": 0.16,
  "history": "The federal capital was still a muddy, half-built city of grand avenues in 1836, its politics dominated by Andrew Jackson and the fight over the national bank. Slavery was legal in the District itself, a fact abolitionists cited constantly."
 },
 {
  "id": "new_york",
  "name": "New York",
  "state": "New York",
  "owner1836": "USA",
  "x": 470,
  "y": 209,
  "terrain": "coast",
  "coastal": true,
  "port": 3,
  "fort": 1,
  "pop": 2450,
  "cultures": {
   "american": 0.82,
   "irish": 0.08,
   "german": 0.06,
   "african_enslaved": 0.04
  },
  "religion": "protestant",
  "resources": {
   "grain": 46,
   "timber": 14
  },
  "buildings": {
   "shipyard": 2,
   "textile_mill": 2,
   "construction_sector": 2,
   "food_industry": 1,
   "port": 2
  },
  "region": "americas",
  "history": "America's great port and financial centre, swollen by Erie Canal trade and the first waves of Irish and German immigration. Cotton from the South passed through its counting houses to Liverpool."
 },
 {
  "id": "boston",
  "name": "Boston",
  "state": "New England",
  "owner1836": "USA",
  "x": 485,
  "y": 197,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 0,
  "pop": 1420,
  "cultures": {
   "american": 0.9,
   "irish": 0.07,
   "african_enslaved": 0.03
  },
  "religion": "protestant",
  "resources": {
   "grain": 18,
   "timber": 10
  },
  "buildings": {
   "shipyard": 2,
   "textile_mill": 2,
   "university": 2,
   "construction_sector": 1
  },
  "region": "americas",
  "history": "New England's mercantile and intellectual capital: textile mills at Lowell, clipper ships, and the loudest abolitionist voices in the republic."
 },
 {
  "id": "philadelphia",
  "name": "Philadelphia",
  "state": "Pennsylvania",
  "owner1836": "USA",
  "x": 464,
  "y": 213,
  "terrain": "plains",
  "coastal": true,
  "port": 2,
  "fort": 0,
  "pop": 1850,
  "cultures": {
   "american": 0.84,
   "german": 0.1,
   "african_enslaved": 0.06
  },
  "religion": "protestant",
  "resources": {
   "coal": 85,
   "iron": 42,
   "grain": 34,
   "oil": 18
  },
  "buildings": {
   "steel_mill": 1,
   "tool_workshop": 1,
   "textile_mill": 2,
   "construction_sector": 1,
   "shipyard": 1
  },
  "region": "americas",
  "history": "Pennsylvania coal and iron fed early American industry around Philadelphia and Pittsburgh. The city had been the republic's first capital and remained a publishing and banking centre."
 },
 {
  "id": "richmond",
  "name": "Richmond",
  "state": "Virginia",
  "owner1836": "USA",
  "x": 453,
  "y": 230,
  "terrain": "plains",
  "coastal": true,
  "port": 1,
  "fort": 0,
  "pop": 1120,
  "cultures": {
   "american": 0.55,
   "african_enslaved": 0.42,
   "german": 0.03
  },
  "religion": "protestant",
  "resources": {
   "grain": 30,
   "cotton": 34,
   "timber": 12
  },
  "buildings": {
   "food_industry": 1,
   "plantation": 1,
   "barracks": 1
  },
  "region": "americas",
  "slaveShare": 0.42,
  "history": "Virginia's capital and a tobacco and flour port on the James. Enslaved people were nearly half the population, and Virginia exported enslaved labourers to the cotton frontier."
 },
 {
  "id": "atlanta",
  "name": "Atlanta",
  "state": "Georgia",
  "owner1836": "USA",
  "x": 418,
  "y": 255,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 720,
  "cultures": {
   "american": 0.58,
   "african_enslaved": 0.4,
   "native_american": 0.02
  },
  "religion": "protestant",
  "resources": {
   "cotton": 72,
   "grain": 20,
   "timber": 14
  },
  "buildings": {
   "plantation": 2
  },
  "region": "americas",
  "slaveShare": 0.4,
  "history": "Georgia's cotton upcountry was being cleared and planted at furious speed after Cherokee removal. A rail junction here would soon be called Atlanta."
 },
 {
  "id": "charleston",
  "name": "Charleston",
  "state": "South Carolina",
  "owner1836": "USA",
  "x": 441,
  "y": 261,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 1,
  "pop": 830,
  "cultures": {
   "american": 0.48,
   "african_enslaved": 0.5,
   "french": 0.02
  },
  "religion": "protestant",
  "resources": {
   "cotton": 64,
   "grain": 14
  },
  "buildings": {
   "plantation": 2,
   "port": 1
  },
  "region": "americas",
  "slaveShare": 0.5,
  "history": "The great rice and cotton port of the lowcountry, where enslaved Africans and their descendants outnumbered whites. Nullification politics made Charleston the ideological capital of states' rights."
 },
 {
  "id": "new_orleans",
  "name": "New Orleans",
  "state": "Louisiana",
  "owner1836": "USA",
  "x": 390,
  "y": 280,
  "terrain": "coast",
  "coastal": true,
  "port": 3,
  "fort": 1,
  "pop": 760,
  "cultures": {
   "american": 0.52,
   "french": 0.24,
   "african_enslaved": 0.24
  },
  "religion": "catholic",
  "resources": {
   "cotton": 58,
   "grain": 16
  },
  "buildings": {
   "plantation": 2,
   "port": 2,
   "food_industry": 1
  },
  "region": "americas",
  "slaveShare": 0.24,
  "history": "The mouth of the Mississippi funnelled the continent's cotton and grain to world markets. Creole, French, Spanish and Anglo cultures collided in a slave-trading port of enormous wealth and disease."
 },
 {
  "id": "nashville",
  "name": "Nashville",
  "state": "Tennessee",
  "owner1836": "USA",
  "x": 406,
  "y": 239,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 920,
  "cultures": {
   "american": 0.76,
   "african_enslaved": 0.22,
   "native_american": 0.02
  },
  "religion": "protestant",
  "resources": {
   "grain": 34,
   "cotton": 40,
   "timber": 12
  },
  "buildings": {
   "plantation": 1,
   "food_industry": 1
  },
  "region": "americas",
  "slaveShare": 0.22
 },
 {
  "id": "st_louis",
  "name": "St Louis",
  "state": "Missouri",
  "owner1836": "USA",
  "x": 389,
  "y": 223,
  "terrain": "plains",
  "coastal": false,
  "port": 1,
  "fort": 0,
  "pop": 820,
  "cultures": {
   "american": 0.72,
   "german": 0.12,
   "french": 0.08,
   "african_enslaved": 0.08
  },
  "religion": "catholic",
  "resources": {
   "grain": 40,
   "timber": 16,
   "iron": 14
  },
  "buildings": {
   "food_industry": 1,
   "construction_sector": 1
  },
  "region": "americas",
  "slaveShare": 0.08,
  "history": "Gateway to the West on the Mississippi, where steamboats, fur traders and German immigrants met. Missouri's admission as a slave state in 1820 had required the Missouri Compromise."
 },
 {
  "id": "chicago",
  "name": "Chicago",
  "state": "Illinois-Indiana",
  "owner1836": "USA",
  "x": 402,
  "y": 201,
  "terrain": "plains",
  "coastal": true,
  "port": 1,
  "fort": 0,
  "pop": 540,
  "cultures": {
   "american": 0.82,
   "german": 0.1,
   "irish": 0.08
  },
  "religion": "protestant",
  "resources": {
   "grain": 52,
   "timber": 12
  },
  "buildings": {
   "food_industry": 1,
   "construction_sector": 1
  },
  "region": "americas",
  "history": "A swampy Lake Michigan town in 1836, incorporated the next year. Prairie grain, canals and soon railroads would make it the continent's great inland entrepot."
 },
 {
  "id": "detroit",
  "name": "Detroit",
  "state": "Michigan-Ohio",
  "owner1836": "USA",
  "x": 425,
  "y": 198,
  "terrain": "plains",
  "coastal": true,
  "port": 1,
  "fort": 1,
  "pop": 430,
  "cultures": {
   "american": 0.8,
   "french": 0.1,
   "german": 0.1
  },
  "religion": "protestant",
  "resources": {
   "grain": 26,
   "timber": 18,
   "iron": 16
  },
  "buildings": {
   "logging_camp": 1
  },
  "region": "americas"
 },
 {
  "id": "minneapolis",
  "name": "Minneapolis",
  "state": "Minnesota Territory",
  "owner1836": "USA",
  "x": 374,
  "y": 181,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 260,
  "cultures": {
   "american": 0.7,
   "native_american": 0.2,
   "german": 0.1
  },
  "religion": "protestant",
  "resources": {
   "grain": 30,
   "timber": 22
  },
  "buildings": {
   "logging_camp": 1
  },
  "region": "americas"
 },
 {
  "id": "kansas_city",
  "name": "Kansas City",
  "state": "Missouri",
  "owner1836": "USA",
  "x": 367,
  "y": 219,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 420,
  "cultures": {
   "american": 0.82,
   "african_enslaved": 0.12,
   "native_american": 0.06
  },
  "religion": "protestant",
  "resources": {
   "grain": 36
  },
  "buildings": {
   "food_industry": 1
  },
  "region": "americas",
  "slaveShare": 0.12
 },
 {
  "id": "little_rock",
  "name": "Little Rock",
  "state": "Arkansas",
  "owner1836": "USA",
  "x": 379,
  "y": 249,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 320,
  "cultures": {
   "american": 0.72,
   "african_enslaved": 0.24,
   "native_american": 0.04
  },
  "religion": "protestant",
  "resources": {
   "cotton": 44,
   "timber": 14,
   "grain": 14
  },
  "buildings": {
   "plantation": 1
  },
  "region": "americas",
  "slaveShare": 0.24
 },
 {
  "id": "jackson",
  "name": "Jackson",
  "state": "Mississippi",
  "owner1836": "USA",
  "x": 389,
  "y": 265,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 540,
  "cultures": {
   "american": 0.48,
   "african_enslaved": 0.5,
   "native_american": 0.02
  },
  "religion": "protestant",
  "resources": {
   "cotton": 78,
   "grain": 12
  },
  "buildings": {
   "plantation": 2
  },
  "region": "americas",
  "slaveShare": 0.5
 },
 {
  "id": "montgomery",
  "name": "Montgomery",
  "state": "Alabama",
  "owner1836": "USA",
  "x": 409,
  "y": 264,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 620,
  "cultures": {
   "american": 0.54,
   "african_enslaved": 0.44,
   "native_american": 0.02
  },
  "religion": "protestant",
  "resources": {
   "cotton": 82,
   "grain": 14
  },
  "buildings": {
   "plantation": 2
  },
  "region": "americas",
  "slaveShare": 0.44
 },
 {
  "id": "florida",
  "name": "Tallahassee",
  "state": "Florida",
  "owner1836": "USA",
  "x": 419,
  "y": 277,
  "terrain": "coast",
  "coastal": true,
  "port": 1,
  "fort": 0,
  "pop": 180,
  "cultures": {
   "american": 0.52,
   "african_enslaved": 0.42,
   "spanish": 0.06
  },
  "religion": "protestant",
  "resources": {
   "cotton": 30,
   "timber": 16
  },
  "buildings": {
   "plantation": 1
  },
  "region": "americas",
  "slaveShare": 0.42
 },
 {
  "id": "austin",
  "name": "Austin",
  "state": "Texas",
  "owner1836": "TEX",
  "x": 352,
  "y": 278,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 90,
  "cultures": {
   "texan": 0.62,
   "mexican": 0.22,
   "african_enslaved": 0.16
  },
  "religion": "protestant",
  "resources": {
   "grain": 16,
   "cotton": 18
  },
  "buildings": {
   "barracks": 1
  },
  "region": "americas",
  "slaveShare": 0.16,
  "history": "Anglo settlers had just won Texas independence at San Jacinto in 1836. The republic was land-rich, cash-poor, unrecognized by Mexico, and hungry for annexation to the United States - and for enslaved labour to plant cotton. This province stands in for the republic's 1836 seat of government at Washington-on-the-Brazos, then Columbia; Houston, founded in 1836, became capital in 1837, and Austin was chosen later (1839)."
 },
 {
  "id": "houston",
  "name": "Houston",
  "state": "Texas",
  "owner1836": "TEX",
  "x": 363,
  "y": 281,
  "terrain": "coast",
  "coastal": true,
  "port": 1,
  "fort": 0,
  "pop": 110,
  "cultures": {
   "texan": 0.66,
   "mexican": 0.16,
   "african_enslaved": 0.18
  },
  "religion": "protestant",
  "resources": {
   "cotton": 26,
   "timber": 12,
   "oil": 26
  },
  "buildings": {
   "plantation": 1,
   "port": 1
  },
  "region": "americas",
  "slaveShare": 0.18
 },
 {
  "id": "dallas",
  "name": "Dallas",
  "state": "Texas",
  "owner1836": "TEX",
  "x": 356,
  "y": 261,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 80,
  "cultures": {
   "texan": 0.7,
   "mexican": 0.14,
   "african_enslaved": 0.1,
   "native_american": 0.06
  },
  "religion": "protestant",
  "resources": {
   "grain": 20,
   "cotton": 16
  },
  "buildings": {},
  "region": "americas",
  "slaveShare": 0.1
 },
 {
  "id": "mexico_city",
  "name": "Mexico City",
  "state": "Valley of Mexico",
  "owner1836": "MEX",
  "x": 345,
  "y": 351,
  "terrain": "mountains",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 1450,
  "cultures": {
   "mexican": 0.86,
   "spanish": 0.08,
   "native_american": 0.06
  },
  "religion": "catholic",
  "resources": {
   "grain": 44,
   "sulphur": 14
  },
  "buildings": {
   "university": 1,
   "barracks": 1,
   "construction_sector": 1,
   "textile_mill": 1
  },
  "region": "americas",
  "history": "Capital of a republic fifteen years from independence, built on Tenochtitlan in a high lake basin. Santa Anna's centralism, church and army privileges, and empty coffers made stability elusive."
 },
 {
  "id": "veracruz",
  "name": "Veracruz",
  "state": "Veracruz",
  "owner1836": "MEX",
  "x": 360,
  "y": 352,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 1,
  "pop": 520,
  "cultures": {
   "mexican": 0.9,
   "spanish": 0.06,
   "african_enslaved": 0.04
  },
  "religion": "catholic",
  "resources": {
   "grain": 18,
   "tea_coffee": 22
  },
  "buildings": {
   "port": 1,
   "plantation": 1
  },
  "region": "americas",
  "buildingPms": {
   "plantation": "sugar_coffee"
  }
 },
 {
  "id": "monterrey",
  "name": "Monterrey",
  "state": "Nuevo Leon",
  "owner1836": "MEX",
  "x": 339,
  "y": 309,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 380,
  "cultures": {
   "mexican": 0.94,
   "spanish": 0.06
  },
  "religion": "catholic",
  "resources": {
   "grain": 16,
   "iron": 12
  },
  "buildings": {
   "barracks": 1
  },
  "region": "americas"
 },
 {
  "id": "guadalajara",
  "name": "Guadalajara",
  "state": "Jalisco",
  "owner1836": "MEX",
  "x": 324,
  "y": 342,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 640,
  "cultures": {
   "mexican": 0.94,
   "spanish": 0.06
  },
  "religion": "catholic",
  "resources": {
   "grain": 30
  },
  "buildings": {
   "textile_mill": 1,
   "food_industry": 1
  },
  "region": "americas"
 },
 {
  "id": "merida",
  "name": "Merida",
  "state": "Yucatan",
  "owner1836": "MEX",
  "x": 392,
  "y": 340,
  "terrain": "coast",
  "coastal": true,
  "port": 1,
  "fort": 0,
  "pop": 460,
  "cultures": {
   "mexican": 0.55,
   "native_american": 0.42,
   "spanish": 0.03
  },
  "religion": "catholic",
  "resources": {
   "cotton": 22,
   "grain": 10
  },
  "buildings": {
   "plantation": 1
  },
  "region": "americas"
 },
 {
  "id": "hermosillo",
  "name": "Hermosillo",
  "state": "Sonora",
  "owner1836": "MEX",
  "x": 286,
  "y": 286,
  "terrain": "desert",
  "coastal": true,
  "port": 0,
  "fort": 0,
  "pop": 190,
  "cultures": {
   "mexican": 0.88,
   "native_american": 0.12
  },
  "religion": "catholic",
  "resources": {
   "grain": 8,
   "iron": 18
  },
  "buildings": {},
  "region": "americas"
 },
 {
  "id": "san_francisco",
  "name": "San Francisco",
  "state": "Alta California",
  "owner1836": "MEX",
  "x": 228,
  "y": 228,
  "terrain": "coast",
  "coastal": true,
  "port": 1,
  "fort": 1,
  "pop": 120,
  "cultures": {
   "mexican": 0.55,
   "native_american": 0.35,
   "american": 0.1
  },
  "religion": "catholic",
  "resources": {
   "grain": 14,
   "timber": 14,
   "iron": 20
  },
  "buildings": {
   "port": 1
  },
  "region": "americas",
  "history": "A Mexican presidio and mission bay with a few hundred settlers in 1836. Gold in the Sierra foothills would transform it within a generation - if it stayed Mexican that long."
 },
 {
  "id": "los_angeles",
  "name": "Los Angeles",
  "state": "Alta California",
  "owner1836": "MEX",
  "x": 249,
  "y": 253,
  "terrain": "coast",
  "coastal": true,
  "port": 0,
  "fort": 0,
  "pop": 150,
  "cultures": {
   "mexican": 0.7,
   "native_american": 0.28,
   "american": 0.02
  },
  "religion": "catholic",
  "resources": {
   "grain": 16,
   "wine": 10
  },
  "buildings": {
   "food_industry": 1
  },
  "region": "americas"
 },
 {
  "id": "santa_fe",
  "name": "Santa Fe",
  "state": "New Mexico",
  "owner1836": "MEX",
  "x": 311,
  "y": 242,
  "terrain": "desert",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 160,
  "cultures": {
   "mexican": 0.78,
   "native_american": 0.22
  },
  "religion": "catholic",
  "resources": {
   "grain": 8,
   "sulphur": 10
  },
  "buildings": {
   "barracks": 1
  },
  "region": "americas"
 },
 {
  "id": "phoenix",
  "name": "Phoenix",
  "state": "Arizona",
  "owner1836": "MEX",
  "x": 280,
  "y": 257,
  "terrain": "desert",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 70,
  "cultures": {
   "mexican": 0.5,
   "native_american": 0.5
  },
  "religion": "catholic",
  "resources": {
   "grain": 6,
   "iron": 14
  },
  "buildings": {},
  "region": "americas"
 },
 {
  "id": "salt_lake",
  "name": "Salt Lake",
  "state": "Utah",
  "owner1836": "MEX",
  "x": 281,
  "y": 208,
  "terrain": "mountains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 60,
  "cultures": {
   "native_american": 0.8,
   "mexican": 0.2
  },
  "religion": "animist",
  "resources": {
   "grain": 8,
   "timber": 8
  },
  "buildings": {},
  "region": "americas"
 },
 {
  "id": "denver",
  "name": "Denver",
  "state": "Rocky Mountains",
  "owner1836": "UNC",
  "x": 315,
  "y": 215,
  "terrain": "mountains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 90,
  "cultures": {
   "native_american": 0.85,
   "american": 0.15
  },
  "religion": "animist",
  "resources": {
   "grain": 10,
   "coal": 26,
   "iron": 24
  },
  "buildings": {},
  "region": "americas"
 },
 {
  "id": "omaha",
  "name": "Omaha",
  "state": "Iowa-Nebraska",
  "owner1836": "UNC",
  "x": 361,
  "y": 205,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 140,
  "cultures": {
   "native_american": 0.9,
   "american": 0.1
  },
  "religion": "animist",
  "resources": {
   "grain": 26
  },
  "buildings": {},
  "region": "americas"
 },
 {
  "id": "seattle",
  "name": "Seattle",
  "state": "Washington",
  "owner1836": "UNC",
  "x": 229,
  "y": 163,
  "terrain": "coast",
  "coastal": true,
  "port": 0,
  "fort": 0,
  "pop": 110,
  "cultures": {
   "native_american": 0.88,
   "british": 0.06,
   "american": 0.06
  },
  "religion": "animist",
  "resources": {
   "timber": 36,
   "grain": 8
  },
  "buildings": {
   "logging_camp": 1
  },
  "region": "americas",
  "history": "Coast Salish villages around Puget Sound, with British and American traders contesting the Oregon Country. Timber and a superb harbour awaited whoever colonized it."
 },
 {
  "id": "portland",
  "name": "Portland",
  "state": "Oregon",
  "owner1836": "UNC",
  "x": 227,
  "y": 177,
  "terrain": "coast",
  "coastal": true,
  "port": 0,
  "fort": 0,
  "pop": 130,
  "cultures": {
   "native_american": 0.82,
   "british": 0.1,
   "american": 0.08
  },
  "religion": "animist",
  "resources": {
   "timber": 34,
   "grain": 14
  },
  "buildings": {
   "logging_camp": 1
  },
  "region": "americas"
 },
 {
  "id": "toronto",
  "name": "Toronto",
  "state": "Upper Canada",
  "owner1836": "CAN",
  "x": 443,
  "y": 189,
  "terrain": "plains",
  "coastal": true,
  "port": 1,
  "fort": 1,
  "pop": 520,
  "cultures": {
   "british": 0.78,
   "french": 0.1,
   "native_american": 0.12
  },
  "religion": "protestant",
  "resources": {
   "grain": 30,
   "timber": 16
  },
  "buildings": {
   "construction_sector": 1,
   "barracks": 1
  },
  "region": "americas",
  "history": "Upper Canada's capital, a Loyalist town of British settlers pressing for responsible government. Rebellion would erupt in 1837."
 },
 {
  "id": "montreal",
  "name": "Montreal",
  "state": "Lower Canada",
  "owner1836": "CAN",
  "x": 472,
  "y": 177,
  "terrain": "plains",
  "coastal": true,
  "port": 2,
  "fort": 1,
  "pop": 680,
  "cultures": {
   "french": 0.68,
   "british": 0.28,
   "native_american": 0.04
  },
  "religion": "catholic",
  "resources": {
   "grain": 26,
   "timber": 20
  },
  "buildings": {
   "port": 1,
   "shipyard": 1,
   "construction_sector": 1
  },
  "region": "americas",
  "history": "The St Lawrence entrepot where French-speaking habitants, British merchants and fur-trade wealth met. Patriote resentment of the anglophone oligarchy was near boiling point. British North America had no single capital in 1836 - Toronto governed Upper Canada, Quebec City Lower Canada, Halifax Nova Scotia - so Montreal, the largest city, is the map capital for the aggregate."
 },
 {
  "id": "quebec",
  "name": "Quebec City",
  "state": "Lower Canada",
  "owner1836": "CAN",
  "x": 484,
  "y": 168,
  "terrain": "coast",
  "coastal": true,
  "port": 1,
  "fort": 2,
  "pop": 460,
  "cultures": {
   "french": 0.84,
   "british": 0.14,
   "native_american": 0.02
  },
  "religion": "catholic",
  "resources": {
   "timber": 26,
   "grain": 16
  },
  "buildings": {
   "barracks": 1,
   "logging_camp": 1
  },
  "region": "americas"
 },
 {
  "id": "halifax",
  "name": "Halifax",
  "state": "Atlantic Canada",
  "owner1836": "CAN",
  "x": 522,
  "y": 183,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 2,
  "pop": 300,
  "cultures": {
   "british": 0.88,
   "french": 0.08,
   "native_american": 0.04
  },
  "religion": "protestant",
  "resources": {
   "timber": 18,
   "grain": 10
  },
  "buildings": {
   "shipyard": 1,
   "barracks": 1,
   "port": 1
  },
  "region": "americas"
 },
 {
  "id": "winnipeg",
  "name": "Winnipeg",
  "state": "Rupert's Land",
  "owner1836": "CAN",
  "x": 355,
  "y": 147,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 120,
  "cultures": {
   "native_american": 0.55,
   "french": 0.3,
   "british": 0.15
  },
  "religion": "catholic",
  "resources": {
   "grain": 22,
   "timber": 10
  },
  "buildings": {
   "logging_camp": 1
  },
  "region": "americas"
 },
 {
  "id": "vancouver",
  "name": "Vancouver",
  "state": "British Columbia",
  "owner1836": "CAN",
  "x": 225,
  "y": 151,
  "terrain": "coast",
  "coastal": true,
  "port": 0,
  "fort": 0,
  "pop": 90,
  "cultures": {
   "native_american": 0.85,
   "british": 0.15
  },
  "religion": "animist",
  "resources": {
   "timber": 38
  },
  "buildings": {
   "logging_camp": 1
  },
  "region": "americas"
 },
 {
  "id": "edmonton",
  "name": "Edmonton",
  "state": "Alberta-Saskatchewan",
  "owner1836": "CAN",
  "x": 273,
  "y": 123,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 80,
  "cultures": {
   "native_american": 0.8,
   "french": 0.1,
   "british": 0.1
  },
  "religion": "animist",
  "resources": {
   "timber": 22,
   "grain": 12
  },
  "buildings": {},
  "region": "americas"
 },
 {
  "id": "regina",
  "name": "Regina",
  "state": "Alberta-Saskatchewan",
  "owner1836": "CAN",
  "x": 317,
  "y": 144,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 70,
  "cultures": {
   "native_american": 0.92,
   "british": 0.08
  },
  "religion": "animist",
  "resources": {
   "grain": 24
  },
  "buildings": {},
  "region": "americas"
 },
 {
  "id": "prince_george",
  "name": "Prince George",
  "state": "British Columbia",
  "owner1836": "CAN",
  "x": 227,
  "y": 121,
  "terrain": "forest",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 50,
  "cultures": {
   "native_american": 0.9,
   "british": 0.1
  },
  "religion": "animist",
  "resources": {
   "timber": 30
  },
  "buildings": {},
  "region": "americas"
 },
 {
  "id": "anchorage",
  "name": "Anchorage",
  "state": "Russian America",
  "owner1836": "RUS",
  "x": 90,
  "y": 72,
  "terrain": "coast",
  "coastal": true,
  "port": 1,
  "fort": 1,
  "pop": 60,
  "cultures": {
   "native_american": 0.82,
   "russian": 0.18
  },
  "religion": "orthodox",
  "resources": {
   "timber": 20
  },
  "buildings": {
   "port": 1
  },
  "region": "americas",
  "history": "Russian America was run by the Russian-American Company for furs, with Sitka as its capital. The colony cost more than it earned; St Petersburg would eventually sell it."
 },
 {
  "id": "havana",
  "name": "Havana",
  "state": "Cuba",
  "owner1836": "SPA",
  "x": 428,
  "y": 326,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 2,
  "pop": 620,
  "cultures": {
   "spanish": 0.52,
   "african_enslaved": 0.42,
   "french": 0.06
  },
  "religion": "catholic",
  "resources": {
   "tea_coffee": 64,
   "grain": 12
  },
  "buildings": {
   "plantation": 3,
   "port": 1
  },
  "region": "americas",
  "slaveShare": 0.42,
  "islandGroup": "cuba",
  "buildingPms": {
   "plantation": "sugar_coffee"
  },
  "history": "Spain's richest remaining colony: sugar plantations worked by enslaved Africans made Havana a glittering, brutal port. The United States coveted Cuba and Spain knew it."
 },
 {
  "id": "san_juan",
  "name": "San Juan",
  "state": "Puerto Rico",
  "owner1836": "SPA",
  "x": 510,
  "y": 357,
  "terrain": "coast",
  "coastal": true,
  "port": 1,
  "fort": 2,
  "pop": 340,
  "cultures": {
   "spanish": 0.62,
   "african_enslaved": 0.34,
   "french": 0.04
  },
  "religion": "catholic",
  "resources": {
   "tea_coffee": 38
  },
  "buildings": {
   "plantation": 2
  },
  "region": "americas",
  "slaveShare": 0.34,
  "islandGroup": "puerto_rico",
  "buildingPms": {
   "plantation": "sugar_coffee"
  }
 },
 {
  "id": "port_au_prince",
  "name": "Port-au-Prince",
  "state": "Haiti",
  "owner1836": "HAI",
  "x": 479,
  "y": 357,
  "terrain": "coast",
  "coastal": true,
  "port": 1,
  "fort": 1,
  "pop": 560,
  "cultures": {
   "african_enslaved": 0.05,
   "caribbean": 0.9,
   "french": 0.05
  },
  "religion": "catholic",
  "resources": {
   "tea_coffee": 30,
   "grain": 10
  },
  "buildings": {
   "plantation": 1,
   "port": 1
  },
  "region": "americas",
  "islandGroup": "hispaniola",
  "buildingPms": {
   "plantation": "sugar_coffee"
  },
  "history": "Haiti, born of the only successful slave revolution, still paid France a crippling indemnity for recognition and ruled the whole island of Hispaniola, including Spanish Santo Domingo."
 },
 {
  "id": "guatemala",
  "name": "Guatemala City",
  "state": "Central America",
  "owner1836": "CAM",
  "x": 388,
  "y": 383,
  "terrain": "mountains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 620,
  "cultures": {
   "mexican": 0.5,
   "native_american": 0.46,
   "spanish": 0.04
  },
  "religion": "catholic",
  "resources": {
   "tea_coffee": 26,
   "grain": 18
  },
  "buildings": {
   "plantation": 1
  },
  "region": "americas",
  "buildingPms": {
   "plantation": "sugar_coffee"
  },
  "history": "The Federal Republic of Central America, Morazan's liberal project, was already fraying into its constituent states. A canal through Panama or Nicaragua was the region's great temptation."
 },
 {
  "id": "bogota",
  "name": "Bogota",
  "state": "New Granada",
  "owner1836": "COL",
  "x": 470,
  "y": 449,
  "terrain": "mountains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 780,
  "cultures": {
   "colombian": 0.82,
   "spanish": 0.08,
   "african_enslaved": 0.1
  },
  "religion": "catholic",
  "resources": {
   "grain": 26,
   "tea_coffee": 24
  },
  "buildings": {
   "university": 1,
   "construction_sector": 1
  },
  "region": "americas",
  "slaveShare": 0.1,
  "history": "A high Andean capital of lawyers, priests and coffee haciendas. New Granada, Venezuela and Ecuador had been Bolivar's Gran Colombia only five years before."
 },
 {
  "id": "panama",
  "name": "Panama City",
  "state": "Panama",
  "owner1836": "COL",
  "x": 443,
  "y": 420,
  "terrain": "coast",
  "coastal": true,
  "port": 1,
  "fort": 1,
  "pop": 180,
  "cultures": {
   "colombian": 0.7,
   "spanish": 0.1,
   "african_enslaved": 0.2
  },
  "religion": "catholic",
  "resources": {
   "grain": 8
  },
  "buildings": {
   "port": 1
  },
  "region": "americas",
  "slaveShare": 0.2,
  "history": "The isthmus crossing between oceans: mule trains and canoes carried treasure and travellers where a canal would one day be cut."
 },
 {
  "id": "caracas",
  "name": "Caracas",
  "state": "Venezuela",
  "owner1836": "VEN",
  "x": 506,
  "y": 410,
  "terrain": "hills",
  "coastal": true,
  "port": 1,
  "fort": 0,
  "pop": 520,
  "cultures": {
   "venezuelan": 0.72,
   "spanish": 0.12,
   "african_enslaved": 0.16
  },
  "religion": "catholic",
  "resources": {
   "tea_coffee": 34,
   "grain": 12,
   "oil": 34
  },
  "buildings": {
   "plantation": 2
  },
  "region": "americas",
  "slaveShare": 0.16,
  "buildingPms": {
   "plantation": "sugar_coffee"
  }
 },
 {
  "id": "quito",
  "name": "Quito",
  "state": "Ecuador",
  "owner1836": "ECU",
  "x": 448,
  "y": 481,
  "terrain": "mountains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 560,
  "cultures": {
   "ecuadorian": 0.6,
   "native_american": 0.34,
   "spanish": 0.06
  },
  "religion": "catholic",
  "resources": {
   "grain": 20
  },
  "buildings": {
   "textile_mill": 1
  },
  "region": "americas"
 },
 {
  "id": "lima",
  "name": "Lima",
  "state": "Peru",
  "owner1836": "PER",
  "x": 455,
  "y": 560,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 1,
  "pop": 720,
  "cultures": {
   "peruvian": 0.66,
   "spanish": 0.14,
   "native_american": 0.12,
   "african_enslaved": 0.08
  },
  "religion": "catholic",
  "resources": {
   "grain": 22,
   "cotton": 26,
   "sulphur": 16
  },
  "buildings": {
   "port": 1,
   "university": 1,
   "construction_sector": 1
  },
  "region": "americas",
  "slaveShare": 0.08,
  "history": "The old viceregal capital, living on guano-to-come, silver and coastal cotton. Santa Cruz's Peru-Bolivian Confederation, proclaimed in 1836, alarmed Chile and Argentina."
 },
 {
  "id": "arequipa",
  "name": "Arequipa",
  "state": "Peru",
  "owner1836": "PER",
  "x": 483,
  "y": 589,
  "terrain": "mountains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 380,
  "cultures": {
   "peruvian": 0.7,
   "native_american": 0.26,
   "spanish": 0.04
  },
  "religion": "catholic",
  "resources": {
   "grain": 14,
   "wine": 8
  },
  "buildings": {},
  "region": "americas"
 },
 {
  "id": "la_paz",
  "name": "La Paz",
  "state": "Bolivia",
  "owner1836": "BOL",
  "x": 500,
  "y": 590,
  "terrain": "mountains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 620,
  "cultures": {
   "bolivian": 0.48,
   "native_american": 0.48,
   "spanish": 0.04
  },
  "religion": "catholic",
  "resources": {
   "grain": 16,
   "iron": 20
  },
  "buildings": {
   "mine": 1
  },
  "region": "americas",
  "history": "A city in a canyon below the Altiplano, seat of Santa Cruz's ambitious confederation with Peru. Indigenous Aymara and Quechua majorities paid tribute that funded the state."
 },
 {
  "id": "potosi",
  "name": "Potosi",
  "state": "Bolivia",
  "owner1836": "BOL",
  "x": 511,
  "y": 611,
  "terrain": "mountains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 340,
  "cultures": {
   "bolivian": 0.5,
   "native_american": 0.46,
   "spanish": 0.04
  },
  "religion": "catholic",
  "resources": {
   "iron": 72,
   "sulphur": 20,
   "nitrate": 24
  },
  "buildings": {
   "mine": 2
  },
  "region": "americas",
  "history": "The silver mountain that had financed the Spanish empire was much diminished, but Potosi's mines still anchored Bolivia's economy and its forced-labour memories."
 },
 {
  "id": "antofagasta",
  "name": "Antofagasta",
  "state": "Atacama",
  "owner1836": "BOL",
  "x": 488,
  "y": 637,
  "terrain": "desert",
  "coastal": true,
  "port": 1,
  "fort": 0,
  "pop": 90,
  "cultures": {
   "bolivian": 0.6,
   "chilean": 0.3,
   "native_american": 0.1
  },
  "religion": "catholic",
  "resources": {
   "nitrate": 230,
   "iron": 30
  },
  "buildings": {
   "mine": 1
  },
  "region": "americas",
  "history": "Bolivia's Pacific outlet in the Atacama desert. Nitrate deposits here would become so valuable that Chile, Bolivia and Peru would fight a war over them."
 },
 {
  "id": "santiago",
  "name": "Santiago",
  "state": "Chile",
  "owner1836": "CHL",
  "x": 487,
  "y": 703,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 640,
  "cultures": {
   "chilean": 0.88,
   "spanish": 0.08,
   "native_american": 0.04
  },
  "religion": "catholic",
  "resources": {
   "grain": 30,
   "wine": 14,
   "iron": 18
  },
  "buildings": {
   "construction_sector": 1,
   "barracks": 1,
   "food_industry": 1
  },
  "region": "americas",
  "history": "Chile was the most stable republic in Spanish America: a conservative constitution, wheat and copper exports, and an army that would soon march north against the Peru-Bolivian Confederation."
 },
 {
  "id": "valparaiso",
  "name": "Valparaiso",
  "state": "Chile",
  "owner1836": "CHL",
  "x": 482,
  "y": 700,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 1,
  "pop": 320,
  "cultures": {
   "chilean": 0.86,
   "british": 0.08,
   "spanish": 0.06
  },
  "religion": "catholic",
  "resources": {
   "grain": 14
  },
  "buildings": {
   "port": 2,
   "shipyard": 1
  },
  "region": "americas"
 },
 {
  "id": "buenos_aires",
  "name": "Buenos Aires",
  "state": "Argentina",
  "owner1836": "ARG",
  "x": 548,
  "y": 711,
  "terrain": "plains",
  "coastal": true,
  "port": 2,
  "fort": 1,
  "pop": 720,
  "cultures": {
   "argentine": 0.78,
   "spanish": 0.1,
   "african_enslaved": 0.08,
   "italian": 0.04
  },
  "religion": "catholic",
  "resources": {
   "grain": 54,
   "timber": 8
  },
  "buildings": {
   "port": 1,
   "food_industry": 2,
   "construction_sector": 1
  },
  "region": "americas",
  "slaveShare": 0.08,
  "history": "Rosas ruled the Argentine Confederation from Buenos Aires, controlling customs revenue and the pampas cattle frontier. European immigration, barely begun, would remake the city."
 },
 {
  "id": "cordoba",
  "name": "Cordoba",
  "state": "Argentina",
  "owner1836": "ARG",
  "x": 519,
  "y": 689,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 360,
  "cultures": {
   "argentine": 0.88,
   "spanish": 0.08,
   "native_american": 0.04
  },
  "religion": "catholic",
  "resources": {
   "grain": 26
  },
  "buildings": {
   "university": 1
  },
  "region": "americas"
 },
 {
  "id": "montevideo",
  "name": "Montevideo",
  "state": "Uruguay",
  "owner1836": "URY",
  "x": 559,
  "y": 713,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 1,
  "pop": 240,
  "cultures": {
   "uruguayan": 0.76,
   "spanish": 0.12,
   "african_enslaved": 0.12
  },
  "religion": "catholic",
  "resources": {
   "grain": 22
  },
  "buildings": {
   "port": 1,
   "food_industry": 1
  },
  "region": "americas",
  "slaveShare": 0.12
 },
 {
  "id": "asuncion",
  "name": "Asuncion",
  "state": "Paraguay",
  "owner1836": "PRY",
  "x": 552,
  "y": 649,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 300,
  "cultures": {
   "paraguayan": 0.62,
   "native_american": 0.34,
   "spanish": 0.04
  },
  "religion": "catholic",
  "resources": {
   "grain": 18,
   "timber": 20
  },
  "buildings": {
   "logging_camp": 1,
   "barracks": 1
  },
  "region": "americas",
  "history": "Francia's Paraguay was a hermit state: no foreign trade to speak of, state-run yerba mate, and a Guarani-speaking peasantry under tight central control."
 },
 {
  "id": "rio",
  "name": "Rio de Janeiro",
  "state": "Southeast Brazil",
  "owner1836": "BRA",
  "x": 624,
  "y": 633,
  "terrain": "coast",
  "coastal": true,
  "port": 3,
  "fort": 1,
  "pop": 1240,
  "cultures": {
   "brazilian": 0.54,
   "african_enslaved": 0.4,
   "portuguese": 0.06
  },
  "religion": "catholic",
  "resources": {
   "tea_coffee": 72,
   "grain": 16
  },
  "buildings": {
   "port": 2,
   "plantation": 2,
   "construction_sector": 1,
   "shipyard": 1
  },
  "region": "americas",
  "slaveShare": 0.4,
  "buildingPms": {
   "plantation": "sugar_coffee"
  },
  "history": "Capital of the Brazilian empire, a slave port where coffee from the Paraiba valley was replacing sugar as the great export. The boy-emperor Pedro II was ten; regents governed amid provincial revolts."
 },
 {
  "id": "sao_paulo",
  "name": "Sao Paulo",
  "state": "Southeast Brazil",
  "owner1836": "BRA",
  "x": 607,
  "y": 637,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 920,
  "cultures": {
   "brazilian": 0.62,
   "african_enslaved": 0.3,
   "portuguese": 0.08
  },
  "religion": "catholic",
  "resources": {
   "tea_coffee": 66,
   "grain": 20
  },
  "buildings": {
   "plantation": 2
  },
  "region": "americas",
  "slaveShare": 0.3,
  "buildingPms": {
   "plantation": "sugar_coffee"
  }
 },
 {
  "id": "salvador",
  "name": "Salvador",
  "state": "Bahia",
  "owner1836": "BRA",
  "x": 648,
  "y": 567,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 0,
  "pop": 1120,
  "cultures": {
   "brazilian": 0.44,
   "african_enslaved": 0.52,
   "portuguese": 0.04
  },
  "religion": "catholic",
  "resources": {
   "tea_coffee": 58,
   "grain": 12
  },
  "buildings": {
   "plantation": 3,
   "port": 1
  },
  "region": "americas",
  "slaveShare": 0.52,
  "buildingPms": {
   "plantation": "sugar_coffee"
  }
 },
 {
  "id": "recife",
  "name": "Recife",
  "state": "Pernambuco",
  "owner1836": "BRA",
  "x": 666,
  "y": 533,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 0,
  "pop": 940,
  "cultures": {
   "brazilian": 0.5,
   "african_enslaved": 0.46,
   "portuguese": 0.04
  },
  "religion": "catholic",
  "resources": {
   "tea_coffee": 54,
   "cotton": 30
  },
  "buildings": {
   "plantation": 3
  },
  "region": "americas",
  "slaveShare": 0.46,
  "buildingPms": {
   "plantation": "sugar_coffee"
  }
 },
 {
  "id": "belem",
  "name": "Belem",
  "state": "Para",
  "owner1836": "BRA",
  "x": 598,
  "y": 490,
  "terrain": "coast",
  "coastal": true,
  "port": 1,
  "fort": 0,
  "pop": 520,
  "cultures": {
   "brazilian": 0.58,
   "african_enslaved": 0.22,
   "native_american": 0.2
  },
  "religion": "catholic",
  "resources": {
   "timber": 30,
   "rubber": 64,
   "grain": 10
  },
  "buildings": {
   "logging_camp": 1,
   "plantation": 1
  },
  "region": "americas",
  "slaveShare": 0.22,
  "buildingPms": {
   "plantation": "rubber_plantation"
  }
 },
 {
  "id": "manaus",
  "name": "Manaus",
  "state": "Amazonas",
  "owner1836": "BRA",
  "x": 540,
  "y": 501,
  "terrain": "forest",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 210,
  "cultures": {
   "brazilian": 0.45,
   "native_american": 0.45,
   "african_enslaved": 0.1
  },
  "religion": "catholic",
  "resources": {
   "rubber": 88,
   "timber": 28
  },
  "buildings": {
   "plantation": 1
  },
  "region": "americas",
  "slaveShare": 0.1,
  "buildingPms": {
   "plantation": "rubber_plantation"
  },
  "history": "A river town deep in the Amazon forest. Rubber, still a curiosity in 1836, would make Manaus fabulously rich before the century ended."
 },
 {
  "id": "beijing",
  "name": "Beijing",
  "state": "Zhili",
  "owner1836": "QIN",
  "x": 1422,
  "y": 214,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 2,
  "pop": 28000,
  "cultures": {
   "chinese_han": 0.86,
   "manchu": 0.12,
   "mongol": 0.02
  },
  "religion": "confucian",
  "resources": {
   "grain": 1180,
   "coal": 240
  },
  "buildings": {
   "university": 1,
   "barracks": 2,
   "construction_sector": 1,
   "textile_mill": 1
  },
  "region": "asia",
  "history": "The Qing capital: the Forbidden City, the examination system, and a bureaucracy ruling some 400 million people. The Daoguang Emperor worried about opium imports, silver drain and British ships at Canton."
 },
 {
  "id": "tianjin",
  "name": "Tianjin",
  "state": "Shandong",
  "owner1836": "QIN",
  "x": 1426,
  "y": 219,
  "terrain": "coast",
  "coastal": true,
  "port": 1,
  "fort": 1,
  "pop": 22000,
  "cultures": {
   "chinese_han": 0.96,
   "manchu": 0.04
  },
  "religion": "confucian",
  "resources": {
   "grain": 980,
   "cotton": 260
  },
  "buildings": {
   "port": 1,
   "textile_mill": 1
  },
  "region": "asia"
 },
 {
  "id": "shenyang",
  "name": "Shenyang",
  "state": "Manchuria",
  "owner1836": "QIN",
  "x": 1457,
  "y": 201,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 4200,
  "cultures": {
   "manchu": 0.42,
   "chinese_han": 0.52,
   "mongol": 0.06
  },
  "religion": "confucian",
  "resources": {
   "grain": 210,
   "timber": 90
  },
  "buildings": {
   "barracks": 1
  },
  "region": "asia"
 },
 {
  "id": "urumqi",
  "name": "Urumqi",
  "state": "Xinjiang",
  "owner1836": "QIN",
  "x": 1278,
  "y": 188,
  "terrain": "desert",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 1300,
  "cultures": {
   "uyghur": 0.52,
   "chinese_han": 0.3,
   "manchu": 0.1,
   "mongol": 0.08
  },
  "religion": "sunni",
  "resources": {
   "grain": 52
  },
  "buildings": {
   "barracks": 1
  },
  "region": "asia"
 },
 {
  "id": "dunhuang",
  "name": "Dunhuang",
  "state": "Gansu Corridor",
  "owner1836": "QIN",
  "x": 1314,
  "y": 213,
  "terrain": "desert",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 2100,
  "cultures": {
   "chinese_han": 0.82,
   "uyghur": 0.1,
   "mongol": 0.08
  },
  "religion": "buddhist",
  "resources": {
   "grain": 76
  },
  "buildings": {},
  "region": "asia"
 },
 {
  "id": "lanzhou",
  "name": "Lanzhou",
  "state": "Gansu",
  "owner1836": "QIN",
  "x": 1359,
  "y": 239,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 15000,
  "cultures": {
   "chinese_han": 0.88,
   "uyghur": 0.08,
   "mongol": 0.04
  },
  "religion": "confucian",
  "resources": {
   "grain": 620,
   "coal": 120
  },
  "buildings": {
   "barracks": 1
  },
  "region": "asia"
 },
 {
  "id": "xian",
  "name": "Xian",
  "state": "Shaanxi",
  "owner1836": "QIN",
  "x": 1385,
  "y": 251,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 26000,
  "cultures": {
   "chinese_han": 0.97,
   "manchu": 0.03
  },
  "religion": "confucian",
  "resources": {
   "grain": 1120,
   "coal": 340,
   "iron": 120
  },
  "buildings": {
   "textile_mill": 1,
   "mine": 1
  },
  "region": "asia"
 },
 {
  "id": "chengdu",
  "name": "Chengdu",
  "state": "Sichuan",
  "owner1836": "QIN",
  "x": 1361,
  "y": 275,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 36000,
  "cultures": {
   "chinese_han": 0.98,
   "tibetan": 0.02
  },
  "religion": "confucian",
  "resources": {
   "grain": 1580,
   "tea_coffee": 180
  },
  "buildings": {
   "textile_mill": 2,
   "food_industry": 1
  },
  "region": "asia",
  "history": "The Sichuan basin, watered by the Dujiangyan irrigation works, was among the most densely farmed places on earth. Its rice fed armies and its silk clothed officials."
 },
 {
  "id": "wuhan",
  "name": "Wuhan",
  "state": "Hubei",
  "owner1836": "QIN",
  "x": 1412,
  "y": 276,
  "terrain": "plains",
  "coastal": false,
  "port": 1,
  "fort": 0,
  "pop": 62000,
  "cultures": {
   "chinese_han": 0.99,
   "manchu": 0.01
  },
  "religion": "confucian",
  "resources": {
   "grain": 2680,
   "tea_coffee": 320,
   "iron": 220,
   "coal": 180
  },
  "buildings": {
   "textile_mill": 2,
   "food_industry": 1
  },
  "region": "asia",
  "history": "The Yangtze and Han rivers met at Wuhan, the commercial hinge of central China. Hubei, Hunan and Jiangxi together held more people than most empires."
 },
 {
  "id": "nanjing",
  "name": "Nanjing",
  "state": "Jiangsu",
  "owner1836": "QIN",
  "x": 1434,
  "y": 267,
  "terrain": "plains",
  "coastal": false,
  "port": 1,
  "fort": 1,
  "pop": 58000,
  "cultures": {
   "chinese_han": 0.98,
   "manchu": 0.02
  },
  "religion": "confucian",
  "resources": {
   "grain": 2480,
   "cotton": 420,
   "tea_coffee": 260
  },
  "buildings": {
   "textile_mill": 3,
   "university": 1
  },
  "region": "asia",
  "history": "The former Ming capital on the Yangtze, famed for silk, porcelain and examination halls. A rebel kingdom would one day make it a capital again."
 },
 {
  "id": "shanghai",
  "name": "Shanghai",
  "state": "Zhejiang",
  "owner1836": "QIN",
  "x": 1448,
  "y": 272,
  "terrain": "coast",
  "coastal": true,
  "port": 1,
  "fort": 0,
  "pop": 42000,
  "cultures": {
   "chinese_han": 0.99,
   "manchu": 0.01
  },
  "religion": "confucian",
  "resources": {
   "grain": 1760,
   "cotton": 520,
   "tea_coffee": 340
  },
  "buildings": {
   "textile_mill": 3,
   "port": 1
  },
  "region": "asia",
  "history": "A walled county town and cotton port at the Yangtze mouth, not yet a treaty port. Within a decade foreign concessions would make it China's window on the world."
 },
 {
  "id": "fuzhou",
  "name": "Fuzhou",
  "state": "Fujian",
  "owner1836": "QIN",
  "x": 1437,
  "y": 306,
  "terrain": "coast",
  "coastal": true,
  "port": 1,
  "fort": 0,
  "pop": 20000,
  "cultures": {
   "chinese_han": 0.99,
   "manchu": 0.01
  },
  "religion": "confucian",
  "resources": {
   "grain": 820,
   "tea_coffee": 420,
   "timber": 120
  },
  "buildings": {
   "port": 1,
   "shipyard": 1
  },
  "region": "asia"
 },
 {
  "id": "guangzhou",
  "name": "Guangzhou",
  "state": "Guangdong",
  "owner1836": "QIN",
  "x": 1407,
  "y": 326,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 1,
  "pop": 24000,
  "cultures": {
   "chinese_han": 0.98,
   "manchu": 0.02
  },
  "religion": "confucian",
  "resources": {
   "grain": 980,
   "tea_coffee": 520,
   "cotton": 180
  },
  "buildings": {
   "port": 2,
   "textile_mill": 2
  },
  "region": "asia",
  "history": "Canton, the only port open to Western trade under the Canton System. British merchants chafed at restrictions while opium smuggling through Lintin island poisoned relations."
 },
 {
  "id": "hong_kong",
  "name": "Hong Kong",
  "state": "Guangdong",
  "owner1836": "QIN",
  "x": 1411,
  "y": 331,
  "terrain": "coast",
  "coastal": true,
  "port": 0,
  "fort": 0,
  "pop": 1600,
  "cultures": {
   "chinese_han": 0.99,
   "british": 0.01
  },
  "religion": "confucian",
  "resources": {
   "grain": 52
  },
  "buildings": {},
  "region": "asia",
  "islandGroup": "hong_kong"
 },
 {
  "id": "taipei",
  "name": "Taipei",
  "state": "Taiwan",
  "owner1836": "QIN",
  "x": 1448,
  "y": 313,
  "terrain": "coast",
  "coastal": true,
  "port": 1,
  "fort": 0,
  "pop": 2600,
  "cultures": {
   "chinese_han": 0.88,
   "native_american": 0.12
  },
  "religion": "confucian",
  "resources": {
   "grain": 130,
   "tea_coffee": 90
  },
  "buildings": {
   "port": 1
  },
  "region": "asia",
  "islandGroup": "taiwan"
 },
 {
  "id": "kunming",
  "name": "Kunming",
  "state": "Yunnan",
  "owner1836": "QIN",
  "x": 1354,
  "y": 313,
  "terrain": "mountains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 12000,
  "cultures": {
   "chinese_han": 0.78,
   "vietnamese": 0.06,
   "tibetan": 0.16
  },
  "religion": "buddhist",
  "resources": {
   "grain": 480,
   "opium": 90,
   "iron": 80
  },
  "buildings": {
   "mine": 1
  },
  "region": "asia"
 },
 {
  "id": "lhasa",
  "name": "Lhasa",
  "state": "Tibet",
  "owner1836": "QIN",
  "x": 1296,
  "y": 282,
  "terrain": "mountains",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 1600,
  "cultures": {
   "tibetan": 0.92,
   "chinese_han": 0.06,
   "manchu": 0.02
  },
  "religion": "buddhist",
  "resources": {
   "grain": 58
  },
  "buildings": {
   "barracks": 1
  },
  "region": "asia"
 },
 {
  "id": "vladivostok",
  "name": "Outer Manchuria",
  "state": "Manchuria",
  "owner1836": "QIN",
  "x": 1500,
  "y": 193,
  "terrain": "coast",
  "coastal": true,
  "port": 0,
  "fort": 0,
  "pop": 420,
  "cultures": {
   "manchu": 0.5,
   "chinese_han": 0.34,
   "korean": 0.16
  },
  "religion": "confucian",
  "resources": {
   "timber": 70,
   "grain": 26
  },
  "buildings": {},
  "region": "asia"
 },
 {
  "id": "tokyo",
  "name": "Edo (Tokyo)",
  "state": "Kanto-Tohoku",
  "owner1836": "JPN",
  "x": 1539,
  "y": 242,
  "terrain": "coast",
  "coastal": true,
  "port": 1,
  "fort": 1,
  "pop": 8200,
  "cultures": {
   "japanese": 0.99,
   "korean": 0.01
  },
  "religion": "shinto",
  "resources": {
   "grain": 360
  },
  "buildings": {
   "barracks": 1,
   "university": 1,
   "construction_sector": 1,
   "textile_mill": 1
  },
  "region": "asia",
  "islandGroup": "japan",
  "history": "Edo, seat of the Tokugawa shogunate, was one of the world's largest cities. The shogunate's seclusion policy kept Westerners at arm's length while Dutch learning trickled in through Nagasaki."
 },
 {
  "id": "kyoto",
  "name": "Kyoto",
  "state": "Kansai-Chugoku",
  "owner1836": "JPN",
  "x": 1519,
  "y": 247,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 6200,
  "cultures": {
   "japanese": 1
  },
  "religion": "shinto",
  "resources": {
   "grain": 260,
   "tea_coffee": 90
  },
  "buildings": {
   "textile_mill": 2,
   "university": 1
  },
  "region": "asia",
  "islandGroup": "japan"
 },
 {
  "id": "osaka",
  "name": "Osaka",
  "state": "Kansai-Chugoku",
  "owner1836": "JPN",
  "x": 1518,
  "y": 249,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 1,
  "pop": 7100,
  "cultures": {
   "japanese": 1
  },
  "religion": "shinto",
  "resources": {
   "grain": 300,
   "cotton": 140
  },
  "buildings": {
   "port": 1,
   "textile_mill": 2,
   "food_industry": 1
  },
  "region": "asia",
  "islandGroup": "japan"
 },
 {
  "id": "nagoya",
  "name": "Nagoya",
  "state": "Chubu",
  "owner1836": "JPN",
  "x": 1525,
  "y": 245,
  "terrain": "coast",
  "coastal": true,
  "port": 1,
  "fort": 1,
  "pop": 6100,
  "cultures": {
   "japanese": 1
  },
  "religion": "shinto",
  "resources": {
   "grain": 280,
   "coal": 70
  },
  "buildings": {
   "textile_mill": 1
  },
  "region": "asia",
  "islandGroup": "japan"
 },
 {
  "id": "sapporo",
  "name": "Sapporo",
  "state": "Ezo (Hokkaido)",
  "owner1836": "JPN",
  "x": 1547,
  "y": 193,
  "terrain": "forest",
  "coastal": true,
  "port": 0,
  "fort": 0,
  "pop": 820,
  "cultures": {
   "japanese": 0.55,
   "ainu": 0.45
  },
  "religion": "shinto",
  "resources": {
   "timber": 60,
   "grain": 30
  },
  "buildings": {
   "logging_camp": 1
  },
  "region": "asia",
  "islandGroup": "japan"
 },
 {
  "id": "seoul",
  "name": "Seoul",
  "state": "Joseon Korea",
  "owner1836": "KOR",
  "x": 1475,
  "y": 229,
  "terrain": "hills",
  "coastal": true,
  "port": 0,
  "fort": 1,
  "pop": 9800,
  "cultures": {
   "korean": 0.99,
   "chinese_han": 0.01
  },
  "religion": "confucian",
  "resources": {
   "grain": 430
  },
  "buildings": {
   "barracks": 1,
   "university": 1
  },
  "region": "asia",
  "history": "Joseon Korea, a Confucian kingdom in China's tributary order, kept its doors shut to Westerners. Regent politics and factional strife marked the court of the young Heonjong."
 },
 {
  "id": "delhi",
  "name": "Delhi",
  "state": "North India",
  "owner1836": "IND",
  "x": 1226,
  "y": 289,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 18000,
  "cultures": {
   "indian_hindu": 0.68,
   "indian_muslim": 0.28,
   "sikh": 0.04
  },
  "religion": "hindu",
  "resources": {
   "grain": 780,
   "cotton": 220
  },
  "buildings": {
   "barracks": 1,
   "textile_mill": 1
  },
  "region": "asia",
  "history": "The Mughal emperor still reigned in the Red Fort, a pensioner of the East India Company that actually ruled northern India. Delhi's weavers and bankers served both worlds."
 },
 {
  "id": "bombay",
  "name": "Bombay",
  "state": "West India",
  "owner1836": "IND",
  "x": 1205,
  "y": 353,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 1,
  "pop": 14000,
  "cultures": {
   "indian_hindu": 0.76,
   "indian_muslim": 0.18,
   "british": 0.02,
   "sikh": 0.04
  },
  "religion": "hindu",
  "resources": {
   "cotton": 520,
   "grain": 560
  },
  "buildings": {
   "port": 2,
   "textile_mill": 2,
   "shipyard": 1
  },
  "region": "asia",
  "history": "Bombay's island harbour exported Malwa opium and Deccan cotton to China and Britain. Parsi, Gujarati and British merchants built the city's first mills and docks."
 },
 {
  "id": "calcutta",
  "name": "Calcutta",
  "state": "Bengal",
  "owner1836": "IND",
  "x": 1282,
  "y": 329,
  "terrain": "coast",
  "coastal": true,
  "port": 3,
  "fort": 1,
  "pop": 26000,
  "cultures": {
   "indian_hindu": 0.72,
   "indian_muslim": 0.26,
   "british": 0.02
  },
  "religion": "hindu",
  "resources": {
   "grain": 1120,
   "cotton": 240,
   "tea_coffee": 120
  },
  "buildings": {
   "port": 2,
   "textile_mill": 2,
   "university": 1,
   "construction_sector": 1
  },
  "region": "asia",
  "history": "Capital of British India and the East India Company's headquarters. Bengal's land revenue paid for the Company's armies; its indigo and opium paid for China tea."
 },
 {
  "id": "madras",
  "name": "Madras",
  "state": "South India",
  "owner1836": "IND",
  "x": 1242,
  "y": 393,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 1,
  "pop": 20000,
  "cultures": {
   "indian_hindu": 0.86,
   "indian_muslim": 0.1,
   "british": 0.02,
   "sikh": 0.02
  },
  "religion": "hindu",
  "resources": {
   "grain": 860,
   "cotton": 300
  },
  "buildings": {
   "port": 1,
   "textile_mill": 2
  },
  "region": "asia"
 },
 {
  "id": "patna",
  "name": "Patna",
  "state": "Bihar",
  "owner1836": "IND",
  "x": 1266,
  "y": 309,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 22000,
  "cultures": {
   "indian_hindu": 0.8,
   "indian_muslim": 0.18,
   "sikh": 0.02
  },
  "religion": "hindu",
  "resources": {
   "grain": 940,
   "opium": 280
  },
  "buildings": {
   "plantation": 2
  },
  "region": "asia",
  "buildingPms": {
   "plantation": "opium_plantation"
  },
  "history": "Bihar opium, grown under Company monopoly around Patna, was auctioned in Calcutta and smuggled into China. The trade balanced Britain's tea purchases and corrupted two empires."
 },
 {
  "id": "dhaka",
  "name": "Dhaka",
  "state": "East Bengal",
  "owner1836": "IND",
  "x": 1292,
  "y": 321,
  "terrain": "plains",
  "coastal": true,
  "port": 1,
  "fort": 0,
  "pop": 24000,
  "cultures": {
   "indian_muslim": 0.56,
   "indian_hindu": 0.42,
   "british": 0.02
  },
  "religion": "sunni",
  "resources": {
   "grain": 1040,
   "cotton": 260
  },
  "buildings": {
   "textile_mill": 2,
   "port": 1
  },
  "region": "asia"
 },
 {
  "id": "lahore",
  "name": "Lahore",
  "state": "Punjab",
  "owner1836": "PRI",
  "x": 1212,
  "y": 270,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 2,
  "pop": 12500,
  "cultures": {
   "sikh": 0.34,
   "indian_muslim": 0.48,
   "indian_hindu": 0.18
  },
  "religion": "sikh",
  "resources": {
   "grain": 560,
   "cotton": 160
  },
  "buildings": {
   "barracks": 2,
   "textile_mill": 1
  },
  "region": "asia",
  "history": "Ranjit Singh's Sikh Empire, the last great Indian power independent of the Company, held the Punjab with a modernized army and French-trained artillery."
 },
 {
  "id": "hyderabad",
  "name": "Hyderabad",
  "state": "Deccan",
  "owner1836": "PRI",
  "x": 1233,
  "y": 364,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 16500,
  "cultures": {
   "indian_hindu": 0.72,
   "indian_muslim": 0.26,
   "british": 0.02
  },
  "religion": "hindu",
  "resources": {
   "grain": 700,
   "cotton": 280
  },
  "buildings": {
   "barracks": 1,
   "textile_mill": 1
  },
  "region": "asia"
 },
 {
  "id": "bangalore",
  "name": "Bangalore",
  "state": "Mysore",
  "owner1836": "PRI",
  "x": 1228,
  "y": 393,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 10500,
  "cultures": {
   "indian_hindu": 0.86,
   "indian_muslim": 0.12,
   "british": 0.02
  },
  "religion": "hindu",
  "resources": {
   "grain": 460,
   "tea_coffee": 80
  },
  "buildings": {
   "textile_mill": 1
  },
  "region": "asia"
 },
 {
  "id": "lucknow",
  "name": "Lucknow",
  "state": "Awadh",
  "owner1836": "PRI",
  "x": 1245,
  "y": 301,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 20500,
  "cultures": {
   "indian_hindu": 0.74,
   "indian_muslim": 0.24,
   "sikh": 0.02
  },
  "religion": "hindu",
  "resources": {
   "grain": 880,
   "opium": 150
  },
  "buildings": {
   "plantation": 1,
   "textile_mill": 1
  },
  "region": "asia",
  "buildingPms": {
   "plantation": "opium_plantation"
  }
 },
 {
  "id": "karachi",
  "name": "Karachi",
  "state": "Sindh",
  "owner1836": "PRI",
  "x": 1175,
  "y": 314,
  "terrain": "coast",
  "coastal": true,
  "port": 1,
  "fort": 1,
  "pop": 6200,
  "cultures": {
   "indian_muslim": 0.72,
   "indian_hindu": 0.26,
   "british": 0.02
  },
  "religion": "sunni",
  "resources": {
   "grain": 240,
   "cotton": 90
  },
  "buildings": {
   "port": 1
  },
  "region": "asia"
 },
 {
  "id": "rangoon",
  "name": "Rangoon",
  "state": "Burma",
  "owner1836": "BUR",
  "x": 1321,
  "y": 368,
  "terrain": "coast",
  "coastal": true,
  "port": 1,
  "fort": 0,
  "pop": 3400,
  "cultures": {
   "burmese": 0.82,
   "thai": 0.1,
   "indian_hindu": 0.08
  },
  "religion": "buddhist",
  "resources": {
   "grain": 190,
   "timber": 110
  },
  "buildings": {
   "port": 1,
   "logging_camp": 1
  },
  "region": "asia",
  "history": "Burma's great port and teak outlet. The Konbaung kingdom had already lost Arakan and Tenasserim to Britain in 1826 and watched the Company warily."
 },
 {
  "id": "bangkok",
  "name": "Bangkok",
  "state": "Siam",
  "owner1836": "SIA",
  "x": 1343,
  "y": 388,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 0,
  "pop": 3600,
  "cultures": {
   "thai": 0.78,
   "chinese_han": 0.16,
   "malay": 0.06
  },
  "religion": "buddhist",
  "resources": {
   "grain": 240,
   "tea_coffee": 60
  },
  "buildings": {
   "port": 1
  },
  "region": "asia",
  "history": "Rama III's Siam balanced British Burma and French ambitions in Vietnam, trading rice and teak while keeping its independence through diplomacy and reform."
 },
 {
  "id": "saigon",
  "name": "Saigon",
  "state": "Cochinchina",
  "owner1836": "VIE",
  "x": 1374,
  "y": 408,
  "terrain": "coast",
  "coastal": true,
  "port": 1,
  "fort": 0,
  "pop": 3200,
  "cultures": {
   "vietnamese": 0.88,
   "chinese_han": 0.08,
   "thai": 0.04
  },
  "religion": "buddhist",
  "resources": {
   "grain": 230
  },
  "buildings": {
   "port": 1
  },
  "region": "asia"
 },
 {
  "id": "hanoi",
  "name": "Hanoi",
  "state": "Tonkin",
  "owner1836": "VIE",
  "x": 1369,
  "y": 340,
  "terrain": "plains",
  "coastal": true,
  "port": 0,
  "fort": 1,
  "pop": 4600,
  "cultures": {
   "vietnamese": 0.94,
   "chinese_han": 0.06
  },
  "religion": "buddhist",
  "resources": {
   "grain": 300
  },
  "buildings": {
   "barracks": 1
  },
  "region": "asia",
  "history": "Minh Mang's Nguyen empire ruled Vietnam from Hue, persecuting Christians and resisting French pressure. Tonkin's Red River delta fed millions."
 },
 {
  "id": "batavia",
  "name": "Batavia",
  "state": "Java",
  "owner1836": "NLD",
  "x": 1374,
  "y": 521,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 1,
  "pop": 5200,
  "cultures": {
   "malay": 0.86,
   "dutch": 0.04,
   "chinese_han": 0.1
  },
  "religion": "sunni",
  "resources": {
   "tea_coffee": 240,
   "grain": 260,
   "oil": 36
  },
  "buildings": {
   "port": 2,
   "plantation": 2
  },
  "region": "asia",
  "buildingPms": {
   "plantation": "sugar_coffee"
  },
  "history": "Capital of the Dutch East Indies, where the Cultivation System forced Javanese peasants to grow coffee and sugar for export. The profits rescued Dutch finances after Belgium's secession."
 },
 {
  "id": "surabaya",
  "name": "Surabaya",
  "state": "East Java",
  "owner1836": "NLD",
  "x": 1404,
  "y": 529,
  "terrain": "coast",
  "coastal": true,
  "port": 1,
  "fort": 0,
  "pop": 4600,
  "cultures": {
   "malay": 0.92,
   "dutch": 0.02,
   "chinese_han": 0.06
  },
  "religion": "sunni",
  "resources": {
   "tea_coffee": 190,
   "grain": 240
  },
  "buildings": {
   "plantation": 2,
   "port": 1
  },
  "region": "asia",
  "buildingPms": {
   "plantation": "sugar_coffee"
  }
 },
 {
  "id": "manila",
  "name": "Manila",
  "state": "Philippines",
  "owner1836": "SPA",
  "x": 1445,
  "y": 383,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 1,
  "pop": 2800,
  "cultures": {
   "filipino": 0.86,
   "spanish": 0.06,
   "chinese_han": 0.08
  },
  "religion": "catholic",
  "resources": {
   "grain": 150,
   "tea_coffee": 90
  },
  "buildings": {
   "port": 1,
   "plantation": 1
  },
  "region": "asia",
  "islandGroup": "philippines",
  "buildingPms": {
   "plantation": "sugar_coffee"
  },
  "history": "Spain's Asian colony, long sustained by the Manila galleon trade with Mexico. Tobacco and sugar haciendas spread as the galleon era ended."
 },
 {
  "id": "singapore",
  "name": "Singapore",
  "state": "Straits Settlements",
  "owner1836": "GBR",
  "x": 1359,
  "y": 471,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 1,
  "pop": 260,
  "cultures": {
   "malay": 0.44,
   "chinese_han": 0.42,
   "british": 0.06,
   "indian_hindu": 0.08
  },
  "religion": "sunni",
  "resources": {
   "grain": 14
  },
  "buildings": {
   "port": 2
  },
  "region": "asia",
  "islandGroup": "malaya",
  "history": "Founded by Raffles in 1819, Singapore was a free port strangling Dutch trade monopolies at the tip of the Malay Peninsula."
 },
 {
  "id": "kuala_lumpur",
  "name": "Kuala Lumpur",
  "state": "Malaya",
  "owner1836": "UNC",
  "x": 1349,
  "y": 459,
  "terrain": "forest",
  "coastal": true,
  "port": 0,
  "fort": 0,
  "pop": 420,
  "cultures": {
   "malay": 0.78,
   "chinese_han": 0.18,
   "indian_hindu": 0.04
  },
  "religion": "sunni",
  "resources": {
   "rubber": 70,
   "timber": 40,
   "iron": 36
  },
  "buildings": {
   "logging_camp": 1
  },
  "region": "asia",
  "islandGroup": "malaya"
 },
 {
  "id": "tehran",
  "name": "Tehran",
  "state": "Persia",
  "owner1836": "IRN",
  "x": 1097,
  "y": 242,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 3600,
  "cultures": {
   "persian": 0.82,
   "turkish": 0.14,
   "arab": 0.04
  },
  "religion": "shia",
  "resources": {
   "grain": 170,
   "opium": 64
  },
  "buildings": {
   "barracks": 1,
   "construction_sector": 1
  },
  "region": "asia",
  "history": "Qajar Persia was squeezed between Russia, which had taken the Caucasus, and British India. Mohammad Shah dreamed of retaking Herat while courtiers sold offices."
 },
 {
  "id": "isfahan",
  "name": "Isfahan",
  "state": "Persia",
  "owner1836": "IRN",
  "x": 1099,
  "y": 262,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 3400,
  "cultures": {
   "persian": 0.9,
   "turkish": 0.06,
   "arab": 0.04
  },
  "religion": "shia",
  "resources": {
   "grain": 160,
   "oil": 44
  },
  "buildings": {
   "textile_mill": 1
  },
  "region": "asia"
 },
 {
  "id": "kabul",
  "name": "Kabul",
  "state": "Afghanistan",
  "owner1836": "AFG",
  "x": 1186,
  "y": 250,
  "terrain": "mountains",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 1500,
  "cultures": {
   "afghan": 0.72,
   "persian": 0.2,
   "indian_hindu": 0.08
  },
  "religion": "sunni",
  "resources": {
   "grain": 70
  },
  "buildings": {
   "barracks": 1
  },
  "region": "asia",
  "history": "Dost Mohammad Khan was reuniting Afghanistan from Kabul while Britain and Russia played the Great Game over its passes. The road to India ran through here."
 },
 {
  "id": "herat",
  "name": "Herat",
  "state": "Afghanistan",
  "owner1836": "AFG",
  "x": 1151,
  "y": 251,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 2,
  "pop": 900,
  "cultures": {
   "afghan": 0.55,
   "persian": 0.4,
   "turkish": 0.05
  },
  "religion": "sunni",
  "resources": {
   "grain": 52
  },
  "buildings": {
   "barracks": 1
  },
  "region": "asia"
 },
 {
  "id": "kandahar",
  "name": "Kandahar",
  "state": "Afghanistan",
  "owner1836": "AFG",
  "x": 1169,
  "y": 269,
  "terrain": "desert",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 950,
  "cultures": {
   "afghan": 0.8,
   "persian": 0.14,
   "indian_hindu": 0.06
  },
  "religion": "sunni",
  "resources": {
   "grain": 48
  },
  "buildings": {},
  "region": "asia"
 },
 {
  "id": "mecca",
  "name": "Mecca",
  "state": "Arabia",
  "owner1836": "OTT",
  "x": 1039,
  "y": 337,
  "terrain": "desert",
  "coastal": true,
  "port": 1,
  "fort": 0,
  "pop": 900,
  "cultures": {
   "arab": 0.94,
   "turkish": 0.06
  },
  "religion": "sunni",
  "resources": {
   "grain": 26
  },
  "buildings": {
   "port": 1
  },
  "region": "asia",
  "history": "The holy cities of the Hejaz were nominally Ottoman, recently recovered from the Wahhabis by Muhammad Ali's Egyptians. Pilgrim traffic was the region's economy."
 },
 {
  "id": "kazan",
  "name": "Kazan",
  "state": "Volga",
  "owner1836": "RUS",
  "x": 1086,
  "y": 108,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 1900,
  "cultures": {
   "russian": 0.72,
   "turkish": 0.24,
   "mongol": 0.04
  },
  "religion": "orthodox",
  "resources": {
   "grain": 86,
   "timber": 40
  },
  "buildings": {
   "university": 1
  },
  "region": "asia"
 },
 {
  "id": "yekaterinburg",
  "name": "Yekaterinburg",
  "state": "Urals",
  "owner1836": "RUS",
  "x": 1143,
  "y": 101,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 1100,
  "cultures": {
   "russian": 0.92,
   "turkish": 0.08
  },
  "religion": "orthodox",
  "resources": {
   "iron": 64,
   "timber": 36
  },
  "buildings": {
   "mine": 1
  },
  "region": "asia"
 },
 {
  "id": "omsk",
  "name": "Omsk",
  "state": "Siberia",
  "owner1836": "RUS",
  "x": 1207,
  "y": 113,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 800,
  "cultures": {
   "russian": 0.78,
   "mongol": 0.14,
   "turkish": 0.08
  },
  "religion": "orthodox",
  "resources": {
   "grain": 44,
   "timber": 30
  },
  "buildings": {
   "barracks": 1
  },
  "region": "asia"
 },
 {
  "id": "novosibirsk",
  "name": "Novosibirsk",
  "state": "Siberia",
  "owner1836": "RUS",
  "x": 1255,
  "y": 113,
  "terrain": "forest",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 700,
  "cultures": {
   "russian": 0.84,
   "mongol": 0.16
  },
  "religion": "orthodox",
  "resources": {
   "timber": 44,
   "grain": 36
  },
  "buildings": {
   "logging_camp": 1
  },
  "region": "asia"
 },
 {
  "id": "krasnoyarsk",
  "name": "Krasnoyarsk",
  "state": "Siberia",
  "owner1836": "RUS",
  "x": 1305,
  "y": 107,
  "terrain": "forest",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 620,
  "cultures": {
   "russian": 0.82,
   "mongol": 0.18
  },
  "religion": "orthodox",
  "resources": {
   "timber": 48,
   "iron": 30
  },
  "buildings": {
   "logging_camp": 1
  },
  "region": "asia"
 },
 {
  "id": "irkutsk",
  "name": "Irkutsk",
  "state": "Siberia",
  "owner1836": "RUS",
  "x": 1362,
  "y": 131,
  "terrain": "forest",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 760,
  "cultures": {
   "russian": 0.76,
   "mongol": 0.2,
   "chinese_han": 0.04
  },
  "religion": "orthodox",
  "resources": {
   "timber": 52,
   "grain": 30
  },
  "buildings": {
   "logging_camp": 1,
   "barracks": 1
  },
  "region": "asia",
  "history": "Siberia's administrative capital and fur-trade hub, a city of exiles and merchants on the road to Kyakhta and the China trade."
 },
 {
  "id": "suez",
  "name": "Suez",
  "state": "Sinai",
  "owner1836": "EGY",
  "x": 1003,
  "y": 280,
  "terrain": "desert",
  "coastal": true,
  "port": 1,
  "fort": 0,
  "pop": 420,
  "cultures": {
   "arab": 0.94,
   "turkish": 0.06
  },
  "religion": "sunni",
  "resources": {
   "grain": 18
  },
  "buildings": {
   "port": 1
  },
  "region": "africa",
  "history": "The isthmus between the Mediterranean and Red Sea, crossed by caravan since antiquity. French engineers dreamed of a canal that would halve the voyage to India."
 },
 {
  "id": "aswan",
  "name": "Aswan",
  "state": "Upper Egypt",
  "owner1836": "EGY",
  "x": 1005,
  "y": 319,
  "terrain": "desert",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 780,
  "cultures": {
   "arab": 0.9,
   "african_enslaved": 0.1
  },
  "religion": "sunni",
  "resources": {
   "grain": 44,
   "cotton": 36
  },
  "buildings": {
   "plantation": 1
  },
  "region": "africa",
  "slaveShare": 0.1
 },
 {
  "id": "khartoum",
  "name": "Khartoum",
  "state": "Sudan",
  "owner1836": "EGY",
  "x": 1003,
  "y": 376,
  "terrain": "desert",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 640,
  "cultures": {
   "arab": 0.62,
   "african_enslaved": 0.3,
   "turkish": 0.08
  },
  "religion": "sunni",
  "resources": {
   "grain": 36,
   "cotton": 28
  },
  "buildings": {
   "barracks": 1,
   "plantation": 1
  },
  "region": "africa",
  "slaveShare": 0.3,
  "history": "Founded by Muhammad Ali's conquering armies at the confluence of the Blue and White Niles, Khartoum was a garrison and slave-trading entrepot ruling Sudan for Egypt."
 },
 {
  "id": "addis_ababa",
  "name": "Addis Ababa",
  "state": "Shewa",
  "owner1836": "ETH",
  "x": 1034,
  "y": 420,
  "terrain": "mountains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 1100,
  "cultures": {
   "ethiopian": 0.92,
   "arab": 0.08
  },
  "religion": "orthodox",
  "resources": {
   "grain": 62,
   "tea_coffee": 36
  },
  "buildings": {},
  "region": "africa"
 },
 {
  "id": "gondar",
  "name": "Gondar",
  "state": "Amhara",
  "owner1836": "ETH",
  "x": 1028,
  "y": 396,
  "terrain": "mountains",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 1350,
  "cultures": {
   "ethiopian": 0.94,
   "arab": 0.06
  },
  "religion": "orthodox",
  "resources": {
   "grain": 74,
   "tea_coffee": 30
  },
  "buildings": {
   "barracks": 1
  },
  "region": "africa",
  "history": "The old imperial capital of Ethiopia, a city of castles and churches. In the Era of the Princes, regional warlords held real power while emperors reigned in name."
 },
 {
  "id": "harar",
  "name": "Harar",
  "state": "Harar",
  "owner1836": "ETH",
  "x": 1051,
  "y": 418,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 720,
  "cultures": {
   "ethiopian": 0.52,
   "arab": 0.3,
   "african_enslaved": 0.18
  },
  "religion": "sunni",
  "resources": {
   "tea_coffee": 48,
   "grain": 30
  },
  "buildings": {
   "plantation": 1
  },
  "region": "africa",
  "slaveShare": 0.18,
  "buildingPms": {
   "plantation": "sugar_coffee"
  }
 },
 {
  "id": "mogadishu",
  "name": "Mogadishu",
  "state": "Somali Coast",
  "owner1836": "UNC",
  "x": 1067,
  "y": 467,
  "terrain": "coast",
  "coastal": true,
  "port": 1,
  "fort": 0,
  "pop": 520,
  "cultures": {
   "arab": 0.34,
   "swahili": 0.4,
   "african_enslaved": 0.26
  },
  "religion": "sunni",
  "resources": {
   "grain": 24
  },
  "buildings": {
   "port": 1
  },
  "region": "africa",
  "slaveShare": 0.26
 },
 {
  "id": "nairobi",
  "name": "Nairobi",
  "state": "East Africa",
  "owner1836": "UNC",
  "x": 1024,
  "y": 489,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 680,
  "cultures": {
   "swahili": 0.7,
   "arab": 0.08,
   "african_enslaved": 0.22
  },
  "religion": "animist",
  "resources": {
   "grain": 40,
   "timber": 18
  },
  "buildings": {},
  "region": "africa",
  "slaveShare": 0.1
 },
 {
  "id": "dar_es_salaam",
  "name": "Dar es Salaam",
  "state": "East Africa",
  "owner1836": "UNC",
  "x": 1037,
  "y": 525,
  "terrain": "coast",
  "coastal": true,
  "port": 1,
  "fort": 0,
  "pop": 740,
  "cultures": {
   "swahili": 0.72,
   "arab": 0.14,
   "african_enslaved": 0.14
  },
  "religion": "sunni",
  "resources": {
   "grain": 34
  },
  "buildings": {
   "port": 1
  },
  "region": "africa",
  "slaveShare": 0.14
 },
 {
  "id": "zanzibar",
  "name": "Zanzibar",
  "state": "East Africa",
  "owner1836": "UNC",
  "x": 1036,
  "y": 521,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 1,
  "pop": 460,
  "cultures": {
   "arab": 0.3,
   "swahili": 0.44,
   "african_enslaved": 0.26
  },
  "religion": "sunni",
  "resources": {
   "tea_coffee": 44,
   "grain": 16
  },
  "buildings": {
   "plantation": 2,
   "port": 1
  },
  "region": "africa",
  "slaveShare": 0.26,
  "islandGroup": "zanzibar",
  "buildingPms": {
   "plantation": "sugar_coffee"
  },
  "history": "The Omani sultan's island capital, where clove plantations and the slave trade made Zanzibar the commercial heart of the East African coast."
 },
 {
  "id": "kinshasa",
  "name": "Kinshasa",
  "state": "Congo Basin",
  "owner1836": "UNC",
  "x": 917,
  "y": 509,
  "terrain": "forest",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 980,
  "cultures": {
   "congolese": 0.94,
   "african_enslaved": 0.06
  },
  "religion": "animist",
  "resources": {
   "rubber": 130,
   "timber": 44,
   "grain": 36
  },
  "buildings": {},
  "region": "africa",
  "history": "Kingdoms and chiefdoms along the Congo river traded ivory and enslaved people to the coast. The basin's rubber vines would later draw a uniquely brutal colonization."
 },
 {
  "id": "brazzaville",
  "name": "Brazzaville",
  "state": "Congo Basin",
  "owner1836": "UNC",
  "x": 917,
  "y": 508,
  "terrain": "forest",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 760,
  "cultures": {
   "congolese": 0.96,
   "african_enslaved": 0.04
  },
  "religion": "animist",
  "resources": {
   "rubber": 96,
   "timber": 40,
   "grain": 30
  },
  "buildings": {},
  "region": "africa"
 },
 {
  "id": "libreville",
  "name": "Libreville",
  "state": "Gabon",
  "owner1836": "UNC",
  "x": 887,
  "y": 477,
  "terrain": "coast",
  "coastal": true,
  "port": 0,
  "fort": 0,
  "pop": 540,
  "cultures": {
   "congolese": 0.94,
   "french": 0.06
  },
  "religion": "animist",
  "resources": {
   "timber": 42,
   "rubber": 60,
   "grain": 20
  },
  "buildings": {
   "logging_camp": 1
  },
  "region": "africa"
 },
 {
  "id": "lagos",
  "name": "Lagos",
  "state": "West Africa",
  "owner1836": "UNC",
  "x": 857,
  "y": 437,
  "terrain": "coast",
  "coastal": true,
  "port": 1,
  "fort": 0,
  "pop": 880,
  "cultures": {
   "yoruba": 0.78,
   "african_enslaved": 0.16,
   "british": 0.06
  },
  "religion": "animist",
  "resources": {
   "grain": 36,
   "cotton": 28
  },
  "buildings": {
   "port": 1
  },
  "region": "africa",
  "slaveShare": 0.16,
  "history": "A Yoruba island kingdom and slave port, soon to draw British gunboats. Palm oil was beginning to replace enslaved people as the export that mattered."
 },
 {
  "id": "accra",
  "name": "Accra",
  "state": "Gold Coast",
  "owner1836": "GBR",
  "x": 839,
  "y": 443,
  "terrain": "coast",
  "coastal": true,
  "port": 1,
  "fort": 1,
  "pop": 620,
  "cultures": {
   "yoruba": 0.6,
   "african_enslaved": 0.3,
   "british": 0.1
  },
  "religion": "animist",
  "resources": {
   "grain": 26,
   "iron": 24
  },
  "buildings": {
   "port": 1,
   "barracks": 1
  },
  "region": "africa",
  "slaveShare": 0.1
 },
 {
  "id": "dakar",
  "name": "Dakar",
  "state": "Senegal",
  "owner1836": "FRA",
  "x": 753,
  "y": 382,
  "terrain": "coast",
  "coastal": true,
  "port": 1,
  "fort": 1,
  "pop": 480,
  "cultures": {
   "hausa": 0.62,
   "african_enslaved": 0.28,
   "french": 0.1
  },
  "religion": "sunni",
  "resources": {
   "grain": 24
  },
  "buildings": {
   "port": 1,
   "barracks": 1
  },
  "region": "africa",
  "slaveShare": 0.2
 },
 {
  "id": "abidjan",
  "name": "Abidjan",
  "state": "Ivory Coast",
  "owner1836": "UNC",
  "x": 820,
  "y": 445,
  "terrain": "coast",
  "coastal": true,
  "port": 0,
  "fort": 0,
  "pop": 560,
  "cultures": {
   "yoruba": 0.82,
   "african_enslaved": 0.18
  },
  "religion": "animist",
  "resources": {
   "grain": 28,
   "timber": 24
  },
  "buildings": {},
  "region": "africa",
  "slaveShare": 0.18
 },
 {
  "id": "sokoto_city",
  "name": "Sokoto",
  "state": "Sokoto Caliphate",
  "owner1836": "SOK",
  "x": 866,
  "y": 393,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 1250,
  "cultures": {
   "hausa": 0.72,
   "african_enslaved": 0.24,
   "arab": 0.04
  },
  "religion": "sunni",
  "resources": {
   "grain": 66,
   "cotton": 36
  },
  "buildings": {
   "barracks": 1,
   "university": 1
  },
  "region": "africa",
  "slaveShare": 0.24,
  "history": "Capital of the Sokoto Caliphate, the largest state in West Africa, founded by Usman dan Fodio's jihad. Its emirates taxed trade across the savanna to the Sahara."
 },
 {
  "id": "kano",
  "name": "Kano",
  "state": "Sokoto Caliphate",
  "owner1836": "SOK",
  "x": 883,
  "y": 400,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 1080,
  "cultures": {
   "hausa": 0.78,
   "african_enslaved": 0.18,
   "arab": 0.04
  },
  "religion": "sunni",
  "resources": {
   "grain": 58,
   "cotton": 44
  },
  "buildings": {
   "textile_mill": 1
  },
  "region": "africa",
  "slaveShare": 0.18
 },
 {
  "id": "timbuktu",
  "name": "Timbuktu",
  "state": "Sahara",
  "owner1836": "UNC",
  "x": 825,
  "y": 368,
  "terrain": "desert",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 420,
  "cultures": {
   "hausa": 0.55,
   "arab": 0.25,
   "african_enslaved": 0.2
  },
  "religion": "sunni",
  "resources": {
   "grain": 18
  },
  "buildings": {},
  "region": "africa",
  "slaveShare": 0.2
 },
 {
  "id": "algiers",
  "name": "Algiers",
  "state": "Algeria",
  "owner1836": "FRA",
  "x": 856,
  "y": 235,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 2,
  "pop": 720,
  "cultures": {
   "arab": 0.62,
   "berber": 0.3,
   "french": 0.08
  },
  "religion": "sunni",
  "resources": {
   "grain": 40,
   "wine": 16
  },
  "buildings": {
   "port": 1,
   "barracks": 2
  },
  "region": "africa",
  "history": "France had seized Algiers in 1830 and was fighting a grinding conquest of the interior against Abd al-Qadir. Colonists demanded land; the army demanded budgets."
 },
 {
  "id": "tunis",
  "name": "Tunis",
  "state": "Tunisia",
  "owner1836": "OTT",
  "x": 891,
  "y": 235,
  "terrain": "coast",
  "coastal": true,
  "port": 1,
  "fort": 1,
  "pop": 780,
  "cultures": {
   "arab": 0.76,
   "berber": 0.18,
   "turkish": 0.06
  },
  "religion": "sunni",
  "resources": {
   "grain": 44,
   "wine": 12
  },
  "buildings": {
   "port": 1
  },
  "region": "africa"
 },
 {
  "id": "tripoli",
  "name": "Tripoli",
  "state": "Libya",
  "owner1836": "OTT",
  "x": 906,
  "y": 261,
  "terrain": "coast",
  "coastal": true,
  "port": 1,
  "fort": 1,
  "pop": 560,
  "cultures": {
   "arab": 0.74,
   "berber": 0.2,
   "turkish": 0.06
  },
  "religion": "sunni",
  "resources": {
   "grain": 28
  },
  "buildings": {
   "port": 1
  },
  "region": "africa"
 },
 {
  "id": "fez",
  "name": "Fez",
  "state": "Morocco",
  "owner1836": "MOR",
  "x": 815,
  "y": 253,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 980,
  "cultures": {
   "arab": 0.58,
   "berber": 0.38,
   "african_enslaved": 0.04
  },
  "religion": "sunni",
  "resources": {
   "grain": 52
  },
  "buildings": {
   "university": 1,
   "barracks": 1
  },
  "region": "africa",
  "history": "The sultan's scholarly capital, a maze of madrasas and workshops. Morocco balanced French Algeria, Spanish presidios and British trade while aiding Abd al-Qadir."
 },
 {
  "id": "marrakech",
  "name": "Marrakech",
  "state": "Morocco",
  "owner1836": "MOR",
  "x": 800,
  "y": 269,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 860,
  "cultures": {
   "arab": 0.5,
   "berber": 0.46,
   "african_enslaved": 0.04
  },
  "religion": "sunni",
  "resources": {
   "grain": 46
  },
  "buildings": {
   "barracks": 1
  },
  "region": "africa"
 },
 {
  "id": "cape_town",
  "name": "Cape Town",
  "state": "Cape Colony",
  "owner1836": "GBR",
  "x": 932,
  "y": 706,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 2,
  "pop": 640,
  "cultures": {
   "boer": 0.34,
   "british": 0.3,
   "african_enslaved": 0.24,
   "swahili": 0.12
  },
  "religion": "protestant",
  "resources": {
   "grain": 36,
   "wine": 22
  },
  "buildings": {
   "port": 2,
   "barracks": 1,
   "food_industry": 1
  },
  "region": "africa",
  "slaveShare": 0.12,
  "history": "Britain's waystation to India. The 1834 abolition of slavery enraged Boer farmers, who were trekking north beyond British rule - the Great Trek had just begun."
 },
 {
  "id": "durban",
  "name": "Durban",
  "state": "Natal",
  "owner1836": "GBR",
  "x": 995,
  "y": 679,
  "terrain": "coast",
  "coastal": true,
  "port": 1,
  "fort": 0,
  "pop": 380,
  "cultures": {
   "zulu": 0.62,
   "british": 0.18,
   "boer": 0.2
  },
  "religion": "animist",
  "resources": {
   "grain": 24,
   "tea_coffee": 20
  },
  "buildings": {
   "port": 1,
   "plantation": 1
  },
  "region": "africa",
  "buildingPms": {
   "plantation": "sugar_coffee"
  }
 },
 {
  "id": "pretoria",
  "name": "Pretoria",
  "state": "Transvaal",
  "owner1836": "TRV",
  "x": 981,
  "y": 651,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 320,
  "cultures": {
   "boer": 0.52,
   "african_enslaved": 0.2,
   "zulu": 0.28
  },
  "religion": "protestant",
  "resources": {
   "grain": 22,
   "iron": 34
  },
  "buildings": {
   "barracks": 1
  },
  "region": "africa",
  "slaveShare": 0.2,
  "history": "Boer trekkers fleeing British rule were founding republics in the interior - Natalia, the Orange Free State and the Transvaal in time. Gold under the Witwatersrand would one day make this frontier the richest spot on earth. The province label is a later one: Pretoria itself was founded only in 1855, so in 1836 this is the Transvaal interior, not a town or a capital."
 },
 {
  "id": "bloemfontein",
  "name": "Bloemfontein",
  "state": "Orange Free State",
  "owner1836": "TRV",
  "x": 971,
  "y": 674,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 280,
  "cultures": {
   "boer": 0.56,
   "african_enslaved": 0.18,
   "zulu": 0.26
  },
  "religion": "protestant",
  "resources": {
   "grain": 24
  },
  "buildings": {},
  "region": "africa",
  "slaveShare": 0.18
 },
 {
  "id": "johannesburg",
  "name": "Johannesburg",
  "state": "Transvaal",
  "owner1836": "TRV",
  "x": 980,
  "y": 655,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 240,
  "cultures": {
   "boer": 0.48,
   "african_enslaved": 0.2,
   "zulu": 0.32
  },
  "religion": "protestant",
  "resources": {
   "iron": 66,
   "coal": 30,
   "grain": 16
  },
  "buildings": {
   "mine": 1
  },
  "region": "africa",
  "slaveShare": 0.2
 },
 {
  "id": "kimberley",
  "name": "Kimberley",
  "state": "Griqualand",
  "owner1836": "UNC",
  "x": 964,
  "y": 671,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 220,
  "cultures": {
   "boer": 0.3,
   "zulu": 0.5,
   "african_enslaved": 0.2
  },
  "religion": "animist",
  "resources": {
   "iron": 54,
   "grain": 14
  },
  "buildings": {},
  "region": "africa",
  "slaveShare": 0.1,
  "history": "Griqua and Tswana country on the Cape frontier. Diamonds in the Vaal river gravels would trigger a rush that redrew southern Africa's map."
 },
 {
  "id": "zululand",
  "name": "Zululand",
  "state": "Zulu Kingdom",
  "owner1836": "ZUL",
  "x": 1000,
  "y": 669,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 720,
  "cultures": {
   "zulu": 0.94,
   "boer": 0.06
  },
  "religion": "animist",
  "resources": {
   "grain": 44
  },
  "buildings": {
   "barracks": 2
  },
  "region": "africa",
  "history": "Dingane ruled the Zulu kingdom Shaka had forged, its age-regiments still formidable. Boer trekkers and British traders pressed on its borders."
 },
 {
  "id": "windhoek",
  "name": "Windhoek",
  "state": "South-West Africa",
  "owner1836": "UNC",
  "x": 926,
  "y": 631,
  "terrain": "desert",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 300,
  "cultures": {
   "zulu": 0.7,
   "boer": 0.12,
   "african_enslaved": 0.18
  },
  "religion": "animist",
  "resources": {
   "grain": 16,
   "iron": 28
  },
  "buildings": {},
  "region": "africa",
  "slaveShare": 0.1
 },
 {
  "id": "lusaka",
  "name": "Lusaka",
  "state": "Zambia",
  "owner1836": "UNC",
  "x": 982,
  "y": 583,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 640,
  "cultures": {
   "swahili": 0.82,
   "african_enslaved": 0.18
  },
  "religion": "animist",
  "resources": {
   "grain": 38,
   "iron": 40
  },
  "buildings": {},
  "region": "africa",
  "slaveShare": 0.12
 },
 {
  "id": "harare",
  "name": "Harare",
  "state": "Zimbabwe",
  "owner1836": "UNC",
  "x": 995,
  "y": 599,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 580,
  "cultures": {
   "zulu": 0.78,
   "african_enslaved": 0.22
  },
  "religion": "animist",
  "resources": {
   "grain": 36,
   "iron": 44
  },
  "buildings": {},
  "region": "africa",
  "slaveShare": 0.12
 },
 {
  "id": "maputo",
  "name": "Maputo",
  "state": "Mozambique",
  "owner1836": "POR",
  "x": 1003,
  "y": 653,
  "terrain": "coast",
  "coastal": true,
  "port": 1,
  "fort": 1,
  "pop": 520,
  "cultures": {
   "swahili": 0.66,
   "african_enslaved": 0.28,
   "portuguese": 0.06
  },
  "religion": "animist",
  "resources": {
   "grain": 28,
   "tea_coffee": 22
  },
  "buildings": {
   "port": 1,
   "plantation": 1
  },
  "region": "africa",
  "slaveShare": 0.28,
  "buildingPms": {
   "plantation": "sugar_coffee"
  }
 },
 {
  "id": "luanda",
  "name": "Luanda",
  "state": "Angola",
  "owner1836": "POR",
  "x": 906,
  "y": 539,
  "terrain": "coast",
  "coastal": true,
  "port": 2,
  "fort": 1,
  "pop": 680,
  "cultures": {
   "congolese": 0.58,
   "african_enslaved": 0.36,
   "portuguese": 0.06
  },
  "religion": "catholic",
  "resources": {
   "grain": 30,
   "tea_coffee": 28
  },
  "buildings": {
   "port": 1,
   "plantation": 2
  },
  "region": "africa",
  "slaveShare": 0.36,
  "buildingPms": {
   "plantation": "sugar_coffee"
  },
  "history": "Portugal's Angolan capital, for centuries a slave-exporting port feeding Brazil's plantations. As the trade was suppressed, coffee and wax took its place."
 },
 {
  "id": "benguela",
  "name": "Benguela",
  "state": "Angola",
  "owner1836": "POR",
  "x": 907,
  "y": 564,
  "terrain": "coast",
  "coastal": true,
  "port": 1,
  "fort": 0,
  "pop": 440,
  "cultures": {
   "congolese": 0.64,
   "african_enslaved": 0.3,
   "portuguese": 0.06
  },
  "religion": "catholic",
  "resources": {
   "grain": 22
  },
  "buildings": {
   "port": 1,
   "plantation": 1
  },
  "region": "africa",
  "slaveShare": 0.3,
  "buildingPms": {
   "plantation": "sugar_coffee"
  }
 },
 {
  "id": "antananarivo",
  "name": "Antananarivo",
  "state": "Madagascar",
  "owner1836": "MAD",
  "x": 1078,
  "y": 606,
  "terrain": "mountains",
  "coastal": false,
  "port": 0,
  "fort": 1,
  "pop": 1180,
  "cultures": {
   "malagasy": 0.88,
   "african_enslaved": 0.12
  },
  "religion": "animist",
  "resources": {
   "grain": 64
  },
  "buildings": {
   "barracks": 1
  },
  "region": "africa",
  "slaveShare": 0.12,
  "islandGroup": "madagascar",
  "history": "Ranavalona I ruled the Merina kingdom from its highland capital, expelling missionaries and resisting French designs on Madagascar with fierce isolation."
 },
 {
  "id": "monrovia",
  "name": "Monrovia",
  "state": "Liberia",
  "owner1836": "LBR",
  "x": 786,
  "y": 438,
  "terrain": "coast",
  "coastal": true,
  "port": 1,
  "fort": 1,
  "pop": 260,
  "cultures": {
   "caribbean": 0.3,
   "african_enslaved": 0.1,
   "yoruba": 0.6
  },
  "religion": "protestant",
  "resources": {
   "grain": 16,
   "tea_coffee": 18
  },
  "buildings": {
   "port": 1,
   "plantation": 1
  },
  "region": "africa",
  "buildingPms": {
   "plantation": "sugar_coffee"
  },
  "history": "Founded by freed American slaves under the American Colonization Society, Liberia was a republic of settlers ruling a coast of indigenous peoples - freedom and hierarchy transplanted together."
 },
 {
  "id": "freetown",
  "name": "Freetown",
  "state": "Sierra Leone",
  "owner1836": "GBR",
  "x": 774,
  "y": 423,
  "terrain": "coast",
  "coastal": true,
  "port": 1,
  "fort": 1,
  "pop": 340,
  "cultures": {
   "yoruba": 0.58,
   "caribbean": 0.22,
   "african_enslaved": 0.12,
   "british": 0.08
  },
  "religion": "protestant",
  "resources": {
   "grain": 18
  },
  "buildings": {
   "port": 1,
   "barracks": 1
  },
  "region": "africa"
 },
 {
  "id": "juba",
  "name": "Juba",
  "state": "South Sudan",
  "owner1836": "UNC",
  "x": 998,
  "y": 447,
  "terrain": "plains",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 720,
  "cultures": {
   "swahili": 0.8,
   "african_enslaved": 0.2
  },
  "religion": "animist",
  "resources": {
   "grain": 40
  },
  "buildings": {},
  "region": "africa",
  "slaveShare": 0.14
 },
 {
  "id": "kampala",
  "name": "Kampala",
  "state": "Buganda",
  "owner1836": "UNC",
  "x": 1003,
  "y": 478,
  "terrain": "hills",
  "coastal": false,
  "port": 0,
  "fort": 0,
  "pop": 860,
  "cultures": {
   "swahili": 0.88,
   "african_enslaved": 0.12
  },
  "religion": "animist",
  "resources": {
   "grain": 52,
   "tea_coffee": 24
  },
  "buildings": {},
  "region": "africa",
  "slaveShare": 0.08,
  "history": "Buganda was a powerful lacustrine kingdom on Lake Victoria, with a royal court, canoe fleets and banana gardens feeding a dense population."
 }
];
export const PROVINCE_BY_ID = Object.fromEntries(PROVINCES.map((p) => [p.id, p]));

// ---- Adjacency: derived from the drawn borders, not distance ----
// Two provinces are neighbours iff their drawn shapes share a border of at
// least GEOMETRY_THRESHOLD map units (~5 km) in src/mapgeo.js
// BORDER_SEGMENTS (GEOMETRY_LINKS table below, regenerated by
// tools/build-adjacency.mjs after any map rebuild), OR they are joined by
// an explicit FLAGGED_LINK: a Carpathian pass, a Danube/Prut river
// crossing, or a strait/sea crossing. Pass/river pairs mostly also share a
// drawn border; the flag carries the crossing type and penalty. Strait/sea
// pairs are neighbours for connectivity, diplomacy and diffusion, but are
// also SEA_LINKS, so army movement over them pays the sea-leg cost and can
// be blockade-interdicted (military.js isSeaEdge). Everything else that
// distance adjacency used to invent (London-Dublin, Moscow-Kiev,
// Stockholm-Danzig, Brazil-West Africa, ...) is gone: if it is not drawn
// sharing a border and not flagged below, it is not adjacent.
// FLAGGED_LINKS rows: [a, b, type, penalty, label]; penalty = suggested
// extra movement days for the crossing (linkInfo exposes it; military.js
// currently prices strait/sea legs via SEA_LINKS and pass/river via
// destination terrain, so penalty is metadata for tuning/UI until it is
// wired into moveDays).
export const GEOMETRY_THRESHOLD = 0.35;
// Drawn shapes touch but it is not a land border (Ceuta/Melilla enclaves
// assigned to seville inside fez; taipei shape reaching the Fujian coast).
// Both are flagged straits below instead.
export const GEOMETRY_BLOCKED = [['fez', 'seville'], ['fuzhou', 'taipei'], ['helsinki', 'riga']]; // helsinki|riga: Gulf of Finland island touch, not a land border
export const FLAGGED_LINKS = [
  // Carpathian passes (Transylvania/Banat/Bukovina <-> Wallachia/Moldavia)
  ['ploiesti', 'brasov', 'pass', 4, 'Predeal Pass'],
  ['brasov', 'pitesti', 'pass', 4, 'Bran Pass'],
  ['bacau', 'brasov', 'pass', 4, 'Oituz Pass'],
  ['bacau', 'targu_mures', 'pass', 4, 'Ghimes Pass'],
  ['piatra_neamt', 'targu_mures', 'pass', 4, 'Bicaz Pass'],
  ['ramnicu_valcea', 'sibiu', 'pass', 4, 'Turnu Rosu Pass'],
  ['pitesti', 'sibiu', 'pass', 4, 'Olt valley'],
  ['drobeta', 'resita', 'pass', 4, 'Iron Gates'],
  ['suceava', 'bistrita', 'pass', 4, 'Tihuta (Borgo) Pass'],
  ['brasov', 'buzau', 'pass', 4, 'Buzau Pass'],
  ['brasov', 'focsani', 'pass', 4, 'Vrancea passes'],
  ['brasov', 'targoviste', 'pass', 4, 'Carpathian crest'],
  ['craiova', 'deva', 'pass', 4, 'Vulcan Pass'],
  ['craiova', 'resita', 'pass', 4, 'Banat passes'],
  ['deva', 'ramnicu_valcea', 'pass', 4, 'Lotru valley'],
  // Danube crossings (incl. Dobruja shore and the Iron Gates reach)
  ['drobeta', 'belgrade', 'river', 2, 'Danube (Iron Gates)'],
  ['drobeta', 'kragujevac', 'river', 2, 'Danube'],
  ['drobeta', 'nis', 'river', 2, 'Danube'],
  ['craiova', 'nis', 'river', 2, 'Danube'],
  ['craiova', 'sofia', 'river', 2, 'Danube (Vidin)'],
  ['craiova', 'ruse', 'river', 2, 'Danube'],
  ['slatina', 'ruse', 'river', 2, 'Danube'],
  ['giurgiu', 'ruse', 'river', 2, 'Danube (Giurgiu-Ruschuk)'],
  ['calarasi', 'ruse', 'river', 2, 'Danube'],
  ['calarasi', 'varna', 'river', 2, 'Danube (Silistra)'],
  ['calarasi', 'constanta', 'river', 2, 'Danube (Dobruja)'],
  ['calarasi', 'tulcea', 'river', 2, 'Danube (Dobruja)'],
  ['braila', 'tulcea', 'river', 2, 'Danube (Braila-Macin)'],
  ['braila', 'galati', 'river', 2, 'Siret/Danube'],
  ['ismail', 'tulcea', 'river', 2, 'Danube delta'],
  ['timisoara', 'belgrade', 'river', 2, 'Tisza/Danube'],
  ['belgrade', 'resita', 'river', 2, 'Danube (Banat shore)'],
  ['kragujevac', 'resita', 'river', 2, 'Danube gorge'],
  // Prut crossings (Moldavia <-> Russian Bessarabia)
  ['iasi', 'chisinau', 'river', 2, 'Prut (Ungheni)'],
  ['iasi', 'balti', 'river', 2, 'Prut (Sculeni)'],
  ['husi', 'chisinau', 'river', 2, 'Prut'],
  ['husi', 'bender', 'river', 2, 'Prut'],
  ['husi', 'ismail', 'river', 2, 'Prut'],
  ['galati', 'ismail', 'river', 2, 'Prut mouth/Danube'],
  ['barlad', 'ismail', 'river', 2, 'Prut'],
  ['botosani', 'balti', 'river', 2, 'Prut'],
  ['cernauti', 'botosani', 'river', 2, 'Prut (Hertsa)'],
  // Straits (short water crossings; also SEA_LINKS). The Bosphorus needs
  // no link: the istanbul province holds both shores, and its drawn
  // borders with edirne (Thrace) and ankara/izmir (Anatolia) are land.
  ['london', 'lille', 'strait', 6, 'Dover-Calais (Channel)'],
  ['seville', 'fez', 'strait', 6, 'Gibraltar'],
  ['copenhagen', 'malmo', 'strait', 6, 'Oresund (Danish straits)'],
  ['copenhagen', 'kiel', 'strait', 6, 'Danish straits (Fehmarn)'],
  ['edirne', 'izmir', 'strait', 6, 'Dardanelles'],
  ['dublin', 'liverpool', 'strait', 8, 'Irish Sea'],
  ['belfast', 'edinburgh', 'strait', 6, 'North Channel'],
  ['palermo', 'naples', 'strait', 6, 'Messina'],
  ['havana', 'florida', 'strait', 8, 'Florida Strait'],
  ['seoul', 'osaka', 'strait', 8, 'Korea Strait'],
  ['sapporo', 'tokyo', 'strait', 6, 'Tsugaru Strait'],
  ['fuzhou', 'taipei', 'strait', 8, 'Taiwan Strait'],
  ['dar_es_salaam', 'zanzibar', 'strait', 6, 'Zanzibar Channel'],
  // Sea crossings to island provinces (also SEA_LINKS)
  ['cagliari', 'rome', 'sea', 10, 'Tyrrhenian Sea'],
  ['athens', 'izmir', 'sea', 10, 'Aegean Sea'],
  ['patras', 'naples', 'sea', 10, 'Ionian Sea'],
  ['havana', 'port_au_prince', 'sea', 10, 'Windward Passage'],
  ['port_au_prince', 'san_juan', 'sea', 10, 'Mona Passage'],
  ['manila', 'taipei', 'sea', 10, 'Luzon Strait'],
  ['singapore', 'batavia', 'sea', 10, 'Java Sea'],
  ['sapporo', 'vladivostok', 'sea', 10, 'La Perouse Strait'],
  ['antananarivo', 'maputo', 'sea', 12, 'Mozambique Channel'],
];
// Back-compat name: the explicit (non-geometry) adjacency edges.
export const MANUAL_LINKS = FLAGGED_LINKS.map(([a, b]) => [a, b]);
// Shared-border adjacency table: "id:neighbour,neighbour;..." for every
// province pair sharing >= GEOMETRY_THRESHOLD of drawn border in
// src/mapgeo.js BORDER_SEGMENTS (minus GEOMETRY_BLOCKED). Generated by
// tools/build-adjacency.mjs; tests/adjacency.test.js re-derives it from
// the geometry and fails if this table is stale.
// <generated:geometry-links> (tools/build-adjacency.mjs; do not hand-edit)
const GEOMETRY_LINKS = [
  'london:cardiff,liverpool,manchester;manchester:edinburgh,liverpool,london;',
  'liverpool:cardiff,london,manchester;cardiff:liverpool,london;edinburgh:manchester;dublin:belfast;',
  'belfast:dublin;paris:bordeaux,brussels,liege,lille,lyon,nantes,rouen,strasbourg;',
  'lille:antwerp,brussels,paris;rouen:nantes,paris;nantes:bordeaux,paris,rouen;',
  'bordeaux:bilbao,lyon,madrid,nantes,paris,toulouse;',
  'toulouse:barcelona,bordeaux,lyon,madrid,marseille;marseille:genoa,lyon,toulouse;',
  'lyon:bordeaux,geneva,genoa,marseille,paris,strasbourg,stuttgart,toulouse,turin,zurich;',
  'strasbourg:cologne,liege,lyon,paris,stuttgart;',
  'madrid:barcelona,bilbao,bordeaux,lisbon,porto,seville,toulouse,valencia;',
  'barcelona:madrid,toulouse,valencia;valencia:barcelona,madrid,seville;',
  'seville:lisbon,madrid,valencia;bilbao:bordeaux,madrid,porto;lisbon:madrid,porto,seville;',
  'porto:bilbao,lisbon,madrid;amsterdam:essen,hanover,liege,rotterdam;',
  'rotterdam:amsterdam,antwerp,liege;brussels:antwerp,liege,lille,paris;',
  'antwerp:brussels,liege,lille,rotterdam;',
  'liege:amsterdam,antwerp,brussels,cologne,paris,rotterdam,strasbourg;',
  'zurich:geneva,innsbruck,lyon,milan,munich,stuttgart;geneva:lyon,milan,turin,zurich;',
  'berlin:breslau,danzig,dresden,hamburg,hanover,leipzig,posen;',
  'koenigsberg:danzig,posen,riga,vilnius,warsaw;danzig:berlin,koenigsberg,posen;',
  'breslau:berlin,dresden,krakow,posen,prague,warsaw;cologne:essen,liege,strasbourg,stuttgart;',
  'essen:amsterdam,cologne,hanover,stuttgart;posen:berlin,breslau,danzig,koenigsberg,warsaw;',
  'munich:innsbruck,nuremberg,prague,stuttgart,vienna,zurich;',
  'nuremberg:dresden,hanover,leipzig,munich,prague,stuttgart;',
  'stuttgart:cologne,essen,hanover,lyon,munich,nuremberg,strasbourg,zurich;',
  'dresden:berlin,breslau,leipzig,nuremberg,prague;leipzig:berlin,dresden,hanover,nuremberg;',
  'hanover:amsterdam,berlin,essen,hamburg,kiel,leipzig,nuremberg,stuttgart;',
  'hamburg:berlin,hanover,kiel;copenhagen:;kiel:hamburg,hanover;',
  'stockholm:bergen,christiania,gothenburg,helsinki,malmo;gothenburg:christiania,malmo,stockholm;',
  'malmo:gothenburg,stockholm;christiania:bergen,gothenburg,stockholm;',
  'bergen:christiania,helsinki,stockholm;vienna:budapest,graz,innsbruck,munich,prague,pressburg;',
  'prague:breslau,dresden,krakow,munich,nuremberg,pressburg,vienna;',
  'budapest:arad,belgrade,graz,oradea,pressburg,timisoara,vienna,zagreb;',
  'graz:budapest,innsbruck,trieste,venice,vienna,zagreb;',
  'krakow:breslau,lemberg,prague,pressburg,warsaw;',
  'lemberg:bistrita,cernauti,kiev,krakow,pressburg,satu_mare,warsaw;',
  'pressburg:budapest,krakow,lemberg,prague,satu_mare,vienna;',
  'zagreb:belgrade,budapest,cetinje,graz,sarajevo,trieste;trieste:graz,venice,zagreb;',
  'innsbruck:graz,milan,munich,venice,vienna,zurich;',
  'milan:bologna,geneva,innsbruck,turin,venice,zurich;venice:bologna,graz,innsbruck,milan,trieste;',
  'turin:bologna,geneva,genoa,lyon,milan;genoa:bologna,florence,lyon,marseille,turin;cagliari:;',
  'florence:bologna,genoa,rome;rome:bologna,florence,naples;',
  'bologna:florence,genoa,milan,rome,turin,venice;naples:rome;palermo:;',
  'st_petersburg:helsinki,kazan,minsk,moscow,omsk,riga,vilnius;',
  'moscow:helsinki,kazan,minsk,st_petersburg,tula;',
  'kiev:balti,bender,cernauti,dnipro,kharkov,lemberg,minsk,odessa,vilnius,warsaw;',
  'odessa:bender,dnipro,ismail,kiev;kharkov:dnipro,kiev,minsk,tula;',
  'minsk:kharkov,kiev,moscow,st_petersburg,tula,vilnius;',
  'warsaw:breslau,kiev,koenigsberg,krakow,lemberg,posen,vilnius;',
  'vilnius:kiev,koenigsberg,minsk,riga,st_petersburg,warsaw;riga:koenigsberg,st_petersburg,vilnius;',
  'helsinki:bergen,moscow,st_petersburg,stockholm;tula:dnipro,kazan,kharkov,minsk,moscow;',
  'dnipro:kazan,kharkov,kiev,odessa,tbilisi,tula;',
  'tbilisi:dnipro,erzurum,kazan,tehran,trabzon,yerevan;yerevan:erzurum,tbilisi,tehran;',
  'istanbul:ankara,edirne,izmir;edirne:istanbul,plovdiv,salonica,varna;',
  'salonica:athens,edirne,patras,plovdiv,skopje,sofia;',
  'sofia:craiova,kragujevac,nis,plovdiv,ruse,salonica,skopje;varna:constanta,edirne,plovdiv,ruse;',
  'ruse:calarasi,constanta,craiova,giurgiu,plovdiv,slatina,sofia,varna;',
  'plovdiv:edirne,ruse,salonica,sofia,varna;skopje:cetinje,kragujevac,nis,salonica,sofia;',
  'sarajevo:belgrade,cetinje,kragujevac,zagreb;ankara:adana,erzurum,istanbul,izmir,trabzon;',
  'izmir:adana,ankara,istanbul;trabzon:ankara,erzurum,tbilisi;',
  'erzurum:adana,aleppo,ankara,baghdad,tbilisi,tehran,trabzon,yerevan;',
  'aleppo:adana,baghdad,damascus,erzurum;damascus:aleppo,baghdad,jerusalem,mecca;',
  'jerusalem:damascus,mecca,suez;baghdad:aleppo,damascus,erzurum,isfahan,mecca,tehran;',
  'adana:aleppo,ankara,erzurum,izmir;nis:kragujevac,skopje,sofia;athens:patras,salonica;',
  'patras:athens,salonica;belgrade:budapest,kragujevac,resita,sarajevo,timisoara,zagreb;',
  'kragujevac:belgrade,cetinje,craiova,drobeta,nis,resita,sarajevo,skopje,sofia;',
  'cetinje:kragujevac,sarajevo,skopje,zagreb;cairo:alexandria,aswan,suez,tanta;',
  'alexandria:aswan,cairo,tanta,tripoli;tanta:alexandria,cairo,suez;',
  'bucharest:buzau,calarasi,giurgiu,ploiesti,targoviste;',
  'craiova:deva,drobeta,kragujevac,ramnicu_valcea,resita,ruse,slatina,sofia;',
  'ploiesti:brasov,bucharest,buzau,targoviste;',
  'pitesti:brasov,ramnicu_valcea,sibiu,slatina,targoviste;',
  'buzau:braila,brasov,bucharest,calarasi,focsani,ploiesti;',
  'giurgiu:bucharest,calarasi,ruse,slatina,targoviste;drobeta:craiova,kragujevac,resita;',
  'targoviste:brasov,bucharest,giurgiu,pitesti,ploiesti,slatina;',
  'ramnicu_valcea:craiova,deva,pitesti,sibiu,slatina;',
  'slatina:craiova,giurgiu,pitesti,ramnicu_valcea,ruse,targoviste;',
  'calarasi:braila,bucharest,buzau,constanta,giurgiu,ruse,tulcea;',
  'braila:buzau,calarasi,focsani,galati,tulcea;',
  'focsani:bacau,barlad,braila,brasov,buzau,galati,tecuci;',
  'iasi:balti,botosani,chisinau,husi,roman,vaslui;',
  'galati:barlad,braila,focsani,husi,ismail,tecuci,tulcea;',
  'bacau:barlad,brasov,focsani,piatra_neamt,roman,targu_mures,vaslui;',
  'botosani:balti,cernauti,iasi,roman,suceava;piatra_neamt:bacau,roman,suceava,targu_mures;',
  'barlad:bacau,focsani,galati,husi,ismail,tecuci,vaslui;vaslui:bacau,barlad,husi,iasi,roman;',
  'roman:bacau,botosani,iasi,piatra_neamt,suceava,vaslui;',
  'husi:barlad,chisinau,galati,iasi,ismail,vaslui;tecuci:barlad,focsani,galati;',
  'brasov:bacau,buzau,focsani,pitesti,ploiesti,sibiu,targoviste,targu_mures;',
  'sibiu:alba_iulia,brasov,pitesti,ramnicu_valcea,targu_mures;',
  'cluj:alba_iulia,arad,bistrita,deva,oradea,satu_mare,targu_mures;',
  'timisoara:arad,belgrade,budapest,deva,resita;',
  'cernauti:balti,bistrita,botosani,kiev,lemberg,suceava;',
  'suceava:bistrita,botosani,cernauti,piatra_neamt,roman,targu_mures;',
  'alba_iulia:cluj,deva,sibiu,targu_mures;',
  'targu_mures:alba_iulia,bacau,bistrita,brasov,cluj,piatra_neamt,sibiu,suceava;',
  'oradea:arad,budapest,cluj,satu_mare;arad:budapest,cluj,deva,oradea,timisoara;',
  'resita:belgrade,craiova,deva,drobeta,kragujevac,timisoara;',
  'deva:alba_iulia,arad,cluj,craiova,ramnicu_valcea,resita,timisoara;',
  'bistrita:cernauti,cluj,lemberg,satu_mare,suceava,targu_mures;',
  'satu_mare:bistrita,cluj,lemberg,oradea,pressburg;chisinau:balti,bender,husi,iasi,ismail;',
  'balti:bender,botosani,cernauti,chisinau,iasi,kiev;',
  'ismail:barlad,bender,chisinau,galati,husi,odessa,tulcea;bender:balti,chisinau,ismail,kiev,odessa;',
  'constanta:calarasi,ruse,tulcea,varna;tulcea:braila,calarasi,constanta,galati,ismail;',
  'washington:philadelphia,richmond;new_york:boston,montreal,philadelphia,toronto;',
  'boston:halifax,montreal,new_york,quebec;',
  'philadelphia:detroit,new_york,richmond,toronto,washington;',
  'richmond:atlanta,charleston,detroit,nashville,philadelphia,washington;',
  'atlanta:charleston,florida,montgomery,nashville,richmond;charleston:atlanta,florida,richmond;',
  'new_orleans:dallas,houston,jackson,little_rock;',
  'nashville:atlanta,chicago,detroit,jackson,kansas_city,montgomery,richmond,st_louis;',
  'st_louis:chicago,kansas_city,nashville;',
  'chicago:detroit,kansas_city,minneapolis,nashville,omaha,st_louis;',
  'detroit:chicago,minneapolis,nashville,philadelphia,richmond,toronto;',
  'minneapolis:chicago,denver,detroit,omaha,regina,toronto,winnipeg;',
  'kansas_city:chicago,dallas,denver,jackson,little_rock,nashville,omaha,santa_fe,st_louis;',
  'little_rock:dallas,jackson,kansas_city,new_orleans;',
  'jackson:kansas_city,little_rock,montgomery,nashville,new_orleans;',
  'montgomery:atlanta,florida,jackson,nashville;florida:atlanta,charleston,montgomery;',
  'austin:dallas,houston,monterrey,santa_fe;houston:austin,dallas,monterrey,new_orleans;',
  'dallas:austin,houston,kansas_city,little_rock,new_orleans,santa_fe;',
  'mexico_city:guadalajara,monterrey,veracruz;veracruz:guatemala,merida,mexico_city,monterrey;',
  'monterrey:austin,guadalajara,hermosillo,houston,mexico_city,santa_fe,veracruz;',
  'guadalajara:hermosillo,mexico_city,monterrey;merida:guatemala,veracruz;',
  'hermosillo:guadalajara,los_angeles,monterrey,phoenix,santa_fe;',
  'san_francisco:los_angeles,portland,salt_lake,seattle;',
  'los_angeles:hermosillo,phoenix,salt_lake,san_francisco;',
  'santa_fe:austin,dallas,denver,hermosillo,kansas_city,monterrey,phoenix;',
  'phoenix:hermosillo,los_angeles,salt_lake,santa_fe;',
  'salt_lake:denver,los_angeles,phoenix,san_francisco,seattle;',
  'denver:edmonton,kansas_city,minneapolis,omaha,regina,salt_lake,santa_fe,seattle,vancouver;',
  'omaha:chicago,denver,kansas_city,minneapolis;',
  'seattle:denver,portland,salt_lake,san_francisco,vancouver;portland:san_francisco,seattle;',
  'toronto:detroit,minneapolis,montreal,new_york,philadelphia,winnipeg;',
  'montreal:boston,new_york,quebec,toronto;quebec:boston,halifax,montreal;halifax:boston,quebec;',
  'winnipeg:minneapolis,regina,toronto;vancouver:denver,edmonton,prince_george,seattle;',
  'edmonton:denver,prince_george,regina,vancouver;regina:denver,edmonton,minneapolis,winnipeg;',
  'prince_george:anchorage,edmonton,vancouver;anchorage:prince_george;havana:;san_juan:;',
  'port_au_prince:;guatemala:merida,panama,veracruz;bogota:caracas,lima,manaus,panama,quito;',
  'panama:bogota,guatemala;caracas:bogota,manaus;quito:bogota,lima;',
  'lima:arequipa,bogota,la_paz,manaus,quito;arequipa:antofagasta,la_paz,lima;',
  'la_paz:antofagasta,arequipa,asuncion,lima,manaus,potosi,sao_paulo;',
  'potosi:antofagasta,asuncion,cordoba,la_paz;antofagasta:arequipa,cordoba,la_paz,potosi,santiago;',
  'santiago:antofagasta,buenos_aires,cordoba,valparaiso;valparaiso:cordoba,santiago;',
  'buenos_aires:asuncion,cordoba,montevideo,santiago,sao_paulo;',
  'cordoba:antofagasta,asuncion,buenos_aires,potosi,santiago,valparaiso;',
  'montevideo:buenos_aires,sao_paulo;asuncion:buenos_aires,cordoba,la_paz,potosi,sao_paulo;',
  'rio:salvador,sao_paulo;sao_paulo:asuncion,buenos_aires,la_paz,manaus,montevideo,rio,salvador;',
  'salvador:belem,manaus,recife,rio,sao_paulo;recife:salvador;belem:manaus,salvador;',
  'manaus:belem,bogota,caracas,la_paz,lima,salvador,sao_paulo;',
  'beijing:dunhuang,irkutsk,krasnoyarsk,lanzhou,nanjing,shenyang,tianjin,urumqi,xian;',
  'tianjin:beijing,nanjing,shenyang;shenyang:beijing,irkutsk,seoul,tianjin,vladivostok;',
  'urumqi:beijing,dunhuang,kabul,krasnoyarsk,lahore,lhasa,novosibirsk,omsk;',
  'dunhuang:beijing,lanzhou,lhasa,urumqi;lanzhou:beijing,chengdu,dunhuang,lhasa,xian;',
  'xian:beijing,chengdu,lanzhou,nanjing,wuhan;chengdu:kunming,lanzhou,lhasa,wuhan,xian;',
  'wuhan:chengdu,fuzhou,guangzhou,kunming,nanjing,xian;',
  'nanjing:beijing,fuzhou,shanghai,tianjin,wuhan,xian;shanghai:fuzhou,nanjing;',
  'fuzhou:guangzhou,nanjing,shanghai,wuhan;guangzhou:fuzhou,hanoi,hong_kong,kunming,wuhan;',
  'hong_kong:guangzhou;taipei:;kunming:bangkok,chengdu,guangzhou,hanoi,lhasa,rangoon,wuhan;',
  'lhasa:calcutta,chengdu,delhi,dunhuang,kunming,lahore,lanzhou,rangoon,urumqi;',
  'vladivostok:irkutsk,seoul,shenyang;tokyo:kyoto,nagoya;kyoto:nagoya,osaka,tokyo;',
  'osaka:kyoto,nagoya;nagoya:kyoto,osaka,tokyo;sapporo:;seoul:shenyang,vladivostok;',
  'delhi:bombay,karachi,lahore,lhasa,lucknow;',
  'bombay:bangalore,calcutta,delhi,hyderabad,karachi,lucknow,patna;',
  'calcutta:bombay,dhaka,hyderabad,lhasa,patna,rangoon;madras:bangalore,hyderabad;',
  'patna:bombay,calcutta,lucknow;dhaka:calcutta,rangoon;lahore:delhi,kabul,karachi,lhasa,urumqi;',
  'hyderabad:bangalore,bombay,calcutta,madras;bangalore:bombay,hyderabad,madras;',
  'lucknow:bombay,delhi,patna;karachi:bombay,delhi,herat,isfahan,kabul,kandahar,lahore;',
  'rangoon:bangkok,calcutta,dhaka,kunming,lhasa;bangkok:hanoi,kuala_lumpur,kunming,rangoon,saigon;',
  'saigon:bangkok,hanoi;hanoi:bangkok,guangzhou,kunming,saigon;batavia:surabaya;surabaya:batavia;',
  'manila:;singapore:kuala_lumpur;kuala_lumpur:bangkok,singapore;',
  'tehran:baghdad,erzurum,herat,isfahan,kabul,kazan,tbilisi,yerevan;',
  'isfahan:baghdad,herat,karachi,tehran;',
  'kabul:herat,kandahar,karachi,kazan,lahore,omsk,tehran,urumqi;',
  'herat:isfahan,kabul,kandahar,karachi,kazan,tehran;kandahar:herat,kabul,karachi;',
  'mecca:baghdad,damascus,jerusalem;',
  'kazan:dnipro,herat,kabul,moscow,omsk,st_petersburg,tbilisi,tehran,tula,yekaterinburg;',
  'yekaterinburg:kazan,omsk;',
  'omsk:kabul,kazan,krasnoyarsk,novosibirsk,st_petersburg,urumqi,yekaterinburg;',
  'novosibirsk:krasnoyarsk,omsk,urumqi;krasnoyarsk:beijing,irkutsk,novosibirsk,omsk,urumqi;',
  'irkutsk:beijing,krasnoyarsk,shenyang,vladivostok;suez:aswan,cairo,jerusalem,tanta;',
  'aswan:alexandria,cairo,kano,khartoum,suez,tripoli;khartoum:aswan,gondar,juba,kano,kinshasa;',
  'addis_ababa:gondar,harar,juba,nairobi;gondar:addis_ababa,harar,juba,khartoum;',
  'harar:addis_ababa,gondar,mogadishu,nairobi;mogadishu:harar,nairobi;',
  'nairobi:addis_ababa,dar_es_salaam,harar,juba,kampala,mogadishu;',
  'dar_es_salaam:kampala,kinshasa,lusaka,maputo,nairobi;zanzibar:;',
  'kinshasa:brazzaville,dar_es_salaam,juba,kampala,kano,khartoum,libreville,luanda,lusaka;',
  'brazzaville:kinshasa,libreville;libreville:brazzaville,kano,kinshasa,lagos;',
  'lagos:accra,kano,libreville,sokoto_city,timbuktu;accra:abidjan,lagos,timbuktu;',
  'dakar:algiers,freetown,marrakech,timbuktu;abidjan:accra,freetown,monrovia,timbuktu;',
  'sokoto_city:kano,lagos,timbuktu;',
  'kano:aswan,khartoum,kinshasa,lagos,libreville,sokoto_city,timbuktu,tripoli;',
  'timbuktu:abidjan,accra,algiers,dakar,freetown,kano,lagos,sokoto_city,tripoli;',
  'algiers:dakar,fez,marrakech,timbuktu,tripoli,tunis;tunis:algiers,tripoli;',
  'tripoli:alexandria,algiers,aswan,kano,timbuktu,tunis;fez:algiers,marrakech;',
  'marrakech:algiers,dakar,fez;cape_town:bloemfontein,durban,kimberley,windhoek;',
  'durban:bloemfontein,cape_town,zululand;',
  'pretoria:bloemfontein,harare,johannesburg,kimberley,lusaka,maputo,windhoek,zululand;',
  'bloemfontein:cape_town,durban,johannesburg,kimberley,pretoria,zululand;',
  'johannesburg:bloemfontein,kimberley,pretoria;',
  'kimberley:bloemfontein,cape_town,johannesburg,pretoria,windhoek;',
  'zululand:bloemfontein,durban,maputo,pretoria;',
  'windhoek:benguela,cape_town,kimberley,lusaka,pretoria;',
  'lusaka:benguela,dar_es_salaam,harare,kinshasa,luanda,maputo,pretoria,windhoek;',
  'harare:lusaka,maputo,pretoria;maputo:dar_es_salaam,harare,lusaka,pretoria,zululand;',
  'luanda:benguela,kinshasa,lusaka;benguela:luanda,lusaka,windhoek;antananarivo:;',
  'monrovia:abidjan,freetown;freetown:abidjan,dakar,monrovia,timbuktu;',
  'juba:addis_ababa,gondar,kampala,khartoum,kinshasa,nairobi;',
  'kampala:dar_es_salaam,juba,kinshasa,nairobi',
].join('');
// </generated:geometry-links>
// Continent groups (kept for callers/tests that classify provinces):
// Europe+Asia are one landmass; Africa joins via Sinai/Gibraltar; the
// Americas join nothing by land. Adjacency itself no longer uses this:
// drawn borders + FLAGGED_LINKS decide, so cross-group neighbours are
// exactly the Sinai land border (suez-jerusalem, drawn) and the flagged
// Gibraltar strait.
export function continentGroupOf(province) {
  const r = province.region || 'europe';
  if (r === 'americas') return 'americas';
  if (r === 'africa') return 'africa';
  return 'eurasia'; // europe, romania, germany, italy, balkans, asia
}
const ADJ = (() => {
  const adj = new Map(PROVINCES.map((p) => [p.id, new Set()]));
  const link = (a, b) => { if (adj.has(a) && adj.has(b) && a !== b) { adj.get(a).add(b); adj.get(b).add(a); } };
  for (const entry of GEOMETRY_LINKS.split(';')) {
    if (!entry) continue;
    const [id, list] = entry.split(':');
    for (const nb of (list ? list.split(',') : [])) link(id, nb);
  }
  for (const [a, b] of FLAGGED_LINKS) link(a, b);
  return adj;
})();
export function neighborsOf(provinceId) {
  return [...(ADJ.get(provinceId) || [])].sort();
}
const FLAGGED_BY_PAIR = new Map(FLAGGED_LINKS.map(([a, b, type, penalty, label]) =>
  [[a, b].sort().join('|'), { type, penalty, label }]));
// Crossing metadata for an adjacent pair, or null if the provinces are not
// neighbours and not sea-linked. type: 'land' (drawn shared border),
// 'pass' | 'river' | 'strait' | 'sea' (FLAGGED_LINKS; strait/sea are also
// SEA_LINKS), or 'sea' for a pure sea route. penalty = suggested extra
// movement days; sea=true means army movement pays the sea-leg cost and is
// blockade-interdictable today (military.js isSeaEdge over SEA_LINKS).
export function linkInfo(a, b) {
  const flagged = FLAGGED_BY_PAIR.get([a, b].sort().join('|'));
  if (flagged) return { ...flagged, sea: flagged.type === 'strait' || flagged.type === 'sea' };
  if (ADJ.get(a)?.has(b)) return { type: 'land', penalty: 0, label: 'land border', sea: false };
  if (SEA_ADJ.get(a)?.has(b)) return { type: 'sea', penalty: 12, label: 'sea route', sea: true };
  return null;
}
// Sea links: coastal province pairs across oceans that army/fleet movement may
// traverse slowly (military.js pathfinding). Pure sea routes are NOT land
// adjacency: armies need transport, and they never make provinces neighbours
// for other purposes. Flagged strait/sea crossings (FLAGGED_LINKS) are added
// to SEA_LINKS below, so movement over them also pays the sea-leg cost and
// can be blockade-interdicted, even though they count as neighbours.
const SEA_ROUTE_LINKS = [
  ['london', 'new_york'], ['london', 'boston'], ['liverpool', 'new_york'], ['london', 'halifax'],
  ['london', 'cape_town'], ['london', 'bombay'], ['london', 'calcutta'], ['london', 'singapore'],
  ['london', 'lagos'], ['london', 'accra'], ['london', 'freetown'],
  ['lisbon', 'rio'], ['lisbon', 'luanda'], ['lisbon', 'maputo'], ['lisbon', 'bombay'], ['lisbon', 'batavia'],
  ['marseille', 'algiers'], ['marseille', 'alexandria'], ['bordeaux', 'new_orleans'], ['nantes', 'dakar'],
  ['amsterdam', 'batavia'], ['amsterdam', 'cape_town'], ['rotterdam', 'new_york'],
  ['seville', 'havana'], ['seville', 'veracruz'], ['barcelona', 'havana'],
  ['new_york', 'havana'], ['new_orleans', 'havana'], ['new_york', 'rio'], ['new_york', 'buenos_aires'],
  ['san_francisco', 'shanghai'], ['san_francisco', 'tokyo'], ['san_francisco', 'manila'],
  ['los_angeles', 'manila'], ['seattle', 'anchorage'], ['vancouver', 'anchorage'], ['anchorage', 'vladivostok'],
  ['cape_town', 'bombay'], ['cape_town', 'maputo'], ['cape_town', 'rio'], ['cape_town', 'antananarivo'],
  ['maputo', 'antananarivo'], ['dar_es_salaam', 'antananarivo'], ['zanzibar', 'bombay'], ['mogadishu', 'bombay'],
  ['mecca', 'bombay'], ['suez', 'bombay'], ['suez', 'mecca'], ['alexandria', 'bombay'],
  ['singapore', 'hong_kong'], ['singapore', 'batavia'], ['singapore', 'calcutta'], ['singapore', 'manila'],
  ['hong_kong', 'manila'], ['hong_kong', 'shanghai'], ['shanghai', 'tokyo'], ['shanghai', 'seoul'],
  ['tokyo', 'seoul'], ['tokyo', 'manila'], ['batavia', 'surabaya'], ['manila', 'taipei'],
  ['havana', 'san_juan'], ['havana', 'veracruz'], ['port_au_prince', 'san_juan'], ['panama', 'lima'],
  ['panama', 'san_francisco'], ['valparaiso', 'san_francisco'], ['buenos_aires', 'cape_town'],
  ['rio', 'luanda'], ['recife', 'lagos'], ['dakar', 'recife'], ['monrovia', 'new_york'],
  ['istanbul', 'alexandria'], ['istanbul', 'odessa'], ['athens', 'alexandria'], ['naples', 'tunis'],
  ['palermo', 'tunis'], ['marseille', 'tunis'], ['algiers', 'seville'], ['stockholm', 'st_petersburg'],
  // Black Sea / Red Sea coastal routes (formerly distance-adjacency hacks;
  // sea only now, not neighbours: Odessa-Constanta and Varna-Istanbul have
  // no land border, and Cairo-Mecca is a Red Sea crossing).
  ['odessa', 'constanta'], ['istanbul', 'varna'], ['cairo', 'mecca'],
];
export const SEA_LINKS = (() => {
  const seen = new Set(SEA_ROUTE_LINKS.map(([a, b]) => [a, b].sort().join('|')));
  const flaggedSea = FLAGGED_LINKS
    .filter(([, , type]) => type === 'strait' || type === 'sea')
    .map(([a, b]) => [a, b])
    .filter(([a, b]) => !seen.has([a, b].sort().join('|')));
  return [...SEA_ROUTE_LINKS, ...flaggedSea];
})();
const SEA_ADJ = (() => {
  const m = new Map(PROVINCES.map((p) => [p.id, new Set()]));
  for (const [a, b] of SEA_LINKS) { m.get(a).add(b); m.get(b).add(a); }
  return m;
})();
export function seaLinksOf(provinceId) {
  return [...(SEA_ADJ.get(provinceId) || [])].sort();
}

// =====================================================================
// ROUND 2 / WORKSTREAM 3 ADDITIONS (politics depth + naval classes).
// Appended section: ship classes, movement definitions, party templates
// and company detail. Everything above is untouched by this workstream.
// =====================================================================

// Ship classes to the 1900 ceiling (no dreadnoughts/submarines/carriers).
// guns/armor/speed/range/hull are abstract combat stats; transport is
// brigade-equivalents (3,000 men) one hull can lift; blockade is the
// class's weight on a close blockade; goods are consumed (priced at the
// market) when a hull is laid down; upkeep is £k/week; shipyard is the
// minimum shipyard building level in the building province (a naval base
// is port + shipyard); steam hulls need coaling stations in range.
export const SHIP_CLASSES = {
  man_o_war: { name: "Man-o'-War", tech: null, guns: 10, armor: 1, speed: 4, range: 1, hull: 10, transport: 0.2, blockade: 1.0, upkeep: 0.22, buildDays: 240, shipyard: 0, steam: false,
    goods: { timber: 1.6, fabric: 0.5, artillery: 0.35 }, desc: 'Ship of the line: a floating fortress of oak and broadside guns, hostage to wind and tide.' },
  frigate: { name: 'Frigate', tech: null, guns: 6, armor: 0, speed: 6, range: 1, hull: 6, transport: 0.3, blockade: 0.8, upkeep: 0.16, buildDays: 180, shipyard: 0, steam: false,
    goods: { timber: 1.0, fabric: 0.4, artillery: 0.2 }, desc: 'Fast cruiser of the sailing navy: scouting, convoy escort and showing the flag.' },
  clipper_transport: { name: 'Clipper Transport', tech: null, guns: 1, armor: 0, speed: 7, range: 1, hull: 4, transport: 1.6, blockade: 0.15, upkeep: 0.1, buildDays: 120, shipyard: 0, steam: false,
    goods: { timber: 0.9, fabric: 0.6 }, desc: 'Tall-masted merchant hull chartered to lift a brigade and its horses across an ocean.' },
  commerce_raider: { name: 'Commerce Raider', tech: 'naval_steam', guns: 4, armor: 0, speed: 9, range: 2, hull: 5, transport: 0.1, blockade: 0.55, upkeep: 0.2, buildDays: 200, shipyard: 1, steam: true,
    goods: { steel: 0.5, coal: 0.4, artillery: 0.15 }, desc: 'Steam sloop in the Alabama mould: evades battle fleets, burns merchantmen, strangles trade.' },
  steam_transport: { name: 'Steam Transport', tech: 'naval_steam', guns: 1, armor: 0, speed: 7, range: 1, hull: 5, transport: 2.4, blockade: 0.15, upkeep: 0.16, buildDays: 150, shipyard: 0, steam: true,
    goods: { steel: 0.45, coal: 0.5 }, desc: 'Iron steamer that moves brigades on a timetable, weather and wind be damned - coal permitting.' },
  ironclad: { name: 'Ironclad', tech: 'ironclads', guns: 14, armor: 6, speed: 6, range: 2, hull: 14, transport: 0.1, blockade: 1.3, upkeep: 0.42, buildDays: 420, shipyard: 1, steam: true,
    goods: { steel: 1.6, coal: 0.6, artillery: 0.5 }, desc: 'Armoured hull, rifled guns: wooden fleets become firewood the day she commissions.' },
  monitor: { name: 'Monitor', tech: 'ironclads', guns: 11, armor: 7, speed: 4, range: 2, hull: 11, transport: 0, blockade: 1.1, upkeep: 0.34, buildDays: 320, shipyard: 1, steam: true,
    goods: { steel: 1.2, coal: 0.45, artillery: 0.4 }, desc: 'Low-freeboard turret ship: a coastal-defence hammer, miserable in an ocean swell.' },
  cruiser: { name: 'Cruiser', tech: 'battleships', guns: 13, armor: 4, speed: 10, range: 3, hull: 12, transport: 0.2, blockade: 1.2, upkeep: 0.5, buildDays: 480, shipyard: 2, steam: true,
    goods: { steel: 1.9, coal: 0.7, artillery: 0.45 }, desc: 'Steel-hulled, quick-firing, triple-expansion: the empire-policing ship of the 1880s-90s.' },
  early_battleship: { name: 'Early Battleship', tech: 'battleships', guns: 22, armor: 8, speed: 7, range: 3, hull: 20, transport: 0, blockade: 1.6, upkeep: 0.85, buildDays: 720, shipyard: 2, steam: true,
    goods: { steel: 3.0, coal: 0.9, artillery: 0.8 }, desc: 'Pre-dreadnought: heavy guns in barbettes, belt armour, and a budget line that frightens cabinets.' },
};
// Era composition used to migrate legacy fleets ({ships, strength} only)
// and to seed starting fleets. Ratios need not sum to 1.
export function defaultFleetComposition(ships, techs = []) {
  const n = Math.max(0, Math.round(ships || 0));
  const has = (t) => (techs || []).includes(t);
  const mix = has('battleships')
    ? { early_battleship: 0.14, cruiser: 0.3, ironclad: 0.14, commerce_raider: 0.14, steam_transport: 0.28 }
    : has('ironclads')
      ? { ironclad: 0.24, monitor: 0.1, frigate: 0.24, commerce_raider: 0.14, steam_transport: 0.28 }
      : has('naval_steam')
        ? { man_o_war: 0.2, frigate: 0.3, commerce_raider: 0.12, steam_transport: 0.2, clipper_transport: 0.18 }
        : { man_o_war: 0.42, frigate: 0.36, clipper_transport: 0.22 };
  const classes = {};
  let assigned = 0;
  const entries = Object.entries(mix);
  entries.forEach(([id, share], i) => {
    const count = i === entries.length - 1 ? n - assigned : Math.round(n * share);
    if (count > 0) { classes[id] = count; assigned += count; }
  });
  if (n > 0 && !Object.keys(classes).length) classes.frigate = n;
  return classes;
}

// Political movements: formed from conditions (see src/politics.js), each
// with a concrete demand the government can concede, repress or ignore.
// Legacy type ids (abolitionism/chartism/socialism/separatism/liberalism)
// are kept so existing saves, events and tests keep working.
export const MOVEMENT_DEFS = {
  liberalism: { name: 'Liberal Movement', demand: { group: 'governance', lawId: 'constitutional_monarchy', label: 'a constitution and ministerial responsibility' },
    igs: ['intelligentsia', 'industrialists', 'petite_bourgeoisie'], opposedBy: ['landowners', 'clergy'],
    desc: 'Lawyers, journalists and merchants demanding constitutions, press freedom and careers open to talent.' },
  chartism: { name: 'Suffrage Movement', demand: { group: 'voting', lawId: 'census_suffrage', label: 'the vote for working men' },
    igs: ['trade_unions', 'rural_folk', 'intelligentsia'], opposedBy: ['landowners'],
    desc: 'Chartists and suffrage leagues: the franchise is the master key to every other reform.' },
  suffrage: { name: 'Universal Suffrage Movement', demand: { group: 'voting', lawId: 'universal_suffrage', label: 'universal manhood suffrage' },
    igs: ['trade_unions', 'rural_folk', 'intelligentsia'], opposedBy: ['landowners', 'industrialists'],
    desc: 'One man, one vote - and, whispered at the edges of the meeting, one woman too.' },
  socialism: { name: 'Socialist Movement', demand: { group: 'labor', lawId: 'workers_protections', label: 'factory law, unions and the eight-hour day' },
    igs: ['trade_unions'], opposedBy: ['industrialists', 'landowners'],
    desc: 'Organized labour and its intellectuals: the factory system made them, and they intend to remake it.' },
  abolitionism: { name: 'Abolitionist Movement', demand: { group: 'slavery', lawId: 'abolition', label: 'immediate emancipation' },
    igs: ['intelligentsia', 'clergy', 'trade_unions'], opposedBy: ['landowners'],
    desc: 'Pamphlets, petitions and pulpits against the ownership of human beings.' },
  separatism: { name: 'Separatist Movement', demand: { group: null, lawId: null, label: 'national autonomy, and independence if refused' },
    igs: ['intelligentsia', 'rural_folk', 'clergy'], opposedBy: ['military', 'landowners'],
    desc: 'A subject nation counting its schools, its language and its dead, and drawing conclusions.' },
  reactionary: { name: 'Reactionary Movement', demand: { group: 'governance', lawId: 'absolute_monarchy', label: 'order, throne and altar restored' },
    igs: ['landowners', 'clergy', 'military'], opposedBy: ['intelligentsia', 'trade_unions'],
    desc: 'Boyars, bishops and colonels who have seen reform and want the clock turned back by force.' },
};

// Party templates: IG base, law platform (preferred law per group) and the
// movement whose strength feeds the party. Support is computed monthly in
// src/politics.js; elections seat a government whose platform then bends
// law-enactment support.
export const PARTY_TEMPLATES = {
  conservative: { name: 'Conservative Party', color: '#3a4a7a', igs: ['landowners', 'clergy', 'military'], movement: 'reactionary',
    platform: { governance: 'constitutional_monarchy', voting: 'landed_voting', economy: 'interventionism', trade: 'protectionism', labor: 'tenant_farming', religion_citizenship: 'state_religion', military_service: 'limited_conscription', education: 'religious_schools', slavery: 'slavery_allowed', migration: 'restricted_borders' },
    desc: 'Throne, altar, property and gradual change at most.' },
  liberal: { name: 'Liberal Party', color: '#c9a227', igs: ['industrialists', 'intelligentsia', 'petite_bourgeoisie'], movement: 'liberalism',
    platform: { governance: 'constitutional_monarchy', voting: 'census_suffrage', economy: 'laissez_faire', trade: 'free_trade', labor: 'free_labor', religion_citizenship: 'tolerated_minorities', military_service: 'professional_army', education: 'public_schools', slavery: 'abolition', migration: 'open_borders' },
    desc: 'Constitutions, free trade, schools and careers open to talent.' },
  labour: { name: 'Labour Party', color: '#b03a3a', igs: ['trade_unions', 'rural_folk'], movement: 'socialism',
    platform: { governance: 'parliamentary_republic', voting: 'universal_suffrage', economy: 'cooperative_ownership', trade: 'protectionism', labor: 'workers_protections', religion_citizenship: 'separation_church_state', military_service: 'national_militia', education: 'compulsory_education', slavery: 'abolition', migration: 'restricted_borders' },
    desc: 'Factory law, universal suffrage and bread before battleships.' },
  agrarian: { name: 'Agrarian Party', color: '#4a8c4a', igs: ['rural_folk', 'petite_bourgeoisie', 'clergy'], movement: 'separatism',
    platform: { governance: 'constitutional_monarchy', voting: 'census_suffrage', economy: 'interventionism', trade: 'protectionism', labor: 'free_labor', religion_citizenship: 'tolerated_minorities', military_service: 'national_militia', education: 'public_schools', slavery: 'abolition', migration: 'restricted_borders' },
    desc: 'Smallholders, village schools, cheap credit and no conscription for foreign adventures.' },
};
// Nation-flavoured party names (Romania deepest, then the great powers).
export const PARTY_NAMES = {
  WAL: { conservative: 'Boyar Conservative Party', liberal: 'National Liberal Party', labour: 'Peasantist Circle', agrarian: 'Unionist Party' },
  MOL: { conservative: 'Boyar Conservative Party', liberal: 'National Liberal Party', labour: 'Peasantist Circle', agrarian: 'Unionist Party' },
  ROM: { conservative: 'Conservative Party', liberal: 'National Liberal Party (PNL)', labour: 'Social Democratic Party', agrarian: 'Peasants Party' },
  GBR: { conservative: 'Conservative Party', liberal: 'Liberal Party', labour: 'Labour Representation', agrarian: 'Irish Parliamentary Party' },
  FRA: { conservative: 'Legitimist Right', liberal: 'Opportunist Republicans', labour: 'Radical-Socialists', agrarian: 'Agrarian Republicans' },
  PRU: { conservative: 'German Conservative Party', liberal: 'National Liberal Party', labour: 'Social Democratic Party (SPD)', agrarian: 'Centre Party' },
  GER: { conservative: 'German Conservative Party', liberal: 'National Liberal Party', labour: 'Social Democratic Party (SPD)', agrarian: 'Centre Party' },
  AUS: { conservative: 'Feudal-Conservative Party', liberal: 'German Liberal Party', labour: 'Social Democratic Party', agrarian: 'National Clubs' },
  USA: { conservative: 'Democratic Party', liberal: 'Republican Party', labour: 'Populist Party', agrarian: 'Farmers Alliance' },
  SPA: { conservative: 'Conservative Party', liberal: 'Liberal Party', labour: 'Socialist Party (PSOE)', agrarian: 'Regionalists' },
  ITA: { conservative: 'Historical Right', liberal: 'Historical Left', labour: 'Socialist Party (PSI)', agrarian: 'Catholic Movement' },
  RUS: { conservative: 'Court Party', liberal: 'Zemstvo Liberals', labour: 'Social Democrats', agrarian: 'Narodniks' },
  OTT: { conservative: 'Palace Party', liberal: 'Young Ottomans', labour: 'Artisan Guilds', agrarian: 'Provincial Notables' },
};

// Company detail layered over COMPANIES above: what prosperity feeds on
// and the unique effect beyond raw throughput. Headquarters province,
// prosperity and expansion level live in nation.companyState (politics.js).
export const COMPANY_DETAILS = {
  east_india_company: { effect: 'throughput', prestige: 0.05, dividend: 0.10, note: 'Charter renewals are political events; prosperity buys influence in London and Calcutta alike.' },
  krupp_works: { effect: 'throughput', prestige: 0.06, dividend: 0.08, note: 'Artillery contracts follow prosperity; every army in Europe is a customer or a target.' },
  siemens: { effect: 'throughput', prestige: 0.05, dividend: 0.08, note: 'Telegraph concessions and dynamos: prosperity wires the state together.' },
  standard_oil: { effect: 'throughput', prestige: 0.04, dividend: 0.14, note: 'Pipelines and rebates: prosperity is measured in rivals ruined.' },
  carnegie_steel: { effect: 'throughput', prestige: 0.05, dividend: 0.12, note: 'Rails, bridges and armour plate at a scale that sets the world price.' },
  rothschild_bank: { effect: 'prestige', prestige: 0.10, dividend: 0.10, note: 'Credit is a weapon: a prosperous house floats loans governments cannot.' },
  suez_company: { effect: 'prestige', prestige: 0.09, dividend: 0.11, note: 'Tolls on the road to India; prosperity rises with every steamer through the cut.' },
  rio_tinto: { effect: 'throughput', prestige: 0.03, dividend: 0.10, note: 'Copper and pyrites for the chemical age, dug by an army of miners.' },
  de_beers: { effect: 'prestige', prestige: 0.08, dividend: 0.13, note: 'Diamonds under one syndicate: prosperity is literally dug from Kimberley earth.' },
  mitsui: { effect: 'throughput', prestige: 0.06, dividend: 0.09, note: 'The old merchant house becomes a zaibatsu: mines, mills, ships and a bank.' },
  tata_mills: { effect: 'throughput', prestige: 0.06, dividend: 0.08, note: 'Indian-owned industry challenging Lancashire on its own ground.' },
  hudsons_bay: { effect: 'throughput', prestige: 0.04, dividend: 0.09, note: 'Furs and timber across half a continent, governed from a fort.' },
};
