// Pax Industria (repo: Victoria-Ian) entry point. Boots only in a browser; importing in Node is a no-op.
// Modules are loaded dynamically so a missing/failed module shows an error
// message instead of a blank page, and Node import never touches the DOM.

async function loadModule(path, optional = false) {
  try {
    return await import(path);
  } catch (e) {
    if (!optional) console.warn(`[pax-industria] could not load ${path}:`, e);
    return {};
  }
}

async function boot() {
  const [data, sim, military, events, ai, engine, diplomacy, flavor, ui] = await Promise.all([
    loadModule('./data.js'),
    loadModule('./sim.js'),
    loadModule('./military.js'),
    loadModule('./events.js'),
    loadModule('./ai.js'),
    loadModule('./engine.js'),
    loadModule('./diplomacy.js', true), // optional: diplomatic plays / front orders
    loadModule('./flavor.js', true), // optional: tips, quotes, bios, headlines
    loadModule('./ui.js'),
  ]);
  const api = { data, sim, military, events, ai, engine, diplomacy, flavor };
  if (typeof ui.initUI === 'function') {
    ui.initUI(api);
  } else {
    const el = document.getElementById('featuredNations');
    if (el) el.innerHTML = '<p class="empty-note">UI module failed to load. Check the console.</p>';
  }
  if (!data.NATIONS || !sim.createGame) {
    const el = document.getElementById('featuredNations');
    if (el && !el.children.length) {
      el.innerHTML = '<p class="empty-note">Game data/simulation modules are not available yet.</p>';
    }
  }
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
}
