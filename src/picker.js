// Pax Industria custom picker (round 5): replaces every native select element
// with a detailed parchment dropdown (laptop) / bottom sheet (phone).
//
// API
// ---
// pickerHtml({
//   key,          // stable registry key, e.g. 'general:army-3' (required-ish;
//                 // re-rendering the same key overwrites its options)
//   bind,         // legacy data-bind name; choosing dispatches a bubbling
//                 // 'change' event from the trigger with el.value set, so
//                 // the existing handleBind() semantics are preserved
//   label,        // aria label / sheet title
//   value,        // selected value (single) or array of values (multi)
//   options: [{ value, label, iconHtml (trusted: flagHtml/icon only),
//               detail (one-line trigger/row summary), stats: [string |
//               {k, v, tone:'pos'|'neg'}], note, group, cost,
//               disabled, disabledReason, searchText }],
//   disabled, disabledReason, multi, costLabel (multi footer unit),
//   attrs: { army: id, province: id, ... } -> data-* on the trigger,
//   id, placeholder,
// }) -> trigger button HTML (icon/flag + name + key detail + chevron).
//
// Behaviour: search when >8 options, group headers, selected check,
// disabled rows greyed WITH the reason, keyboard (arrows/Home/End/Enter/
// Esc/typeahead when no search box), 44px+ rows, viewport-clamped panel
// that flips above the trigger when space runs out. Dismissal: outside
// tap/click or Esc. Scroll policy: the panel is position:fixed (never
// clipped by a scrolling panel) and re-anchors to its trigger on outside
// scroll/resize; it closes only if the trigger leaves the DOM/viewport.
// Multi: checkboxes, running total of option.cost, Confirm/Clear/Cancel;
// confirm dispatches 'change' with el.value = array and
// el.dataset.values = JSON array.
//
// No DOM access at module top level: importing in Node is safe. Listeners
// install lazily on the first pickerHtml() call in a browser.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const registry = new Map(); // key -> config (bounded by distinct call sites)
let installed = false;
let openState = null; // { key, cfg, trigger, root, listEl, searchEl, active, query, multiSel }
let uidSeq = 0;

export function pickerFilter(options, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return options;
  return options.filter((o) => `${o.label} ${o.detail || ''} ${o.searchText || ''} ${o.group || ''}`
    .toLowerCase().includes(q));
}
export function pickerTotal(options, values) {
  const set = new Set((values || []).map(String));
  return options.reduce((sum, o) =>
    sum + (set.has(String(o.value)) && typeof o.cost === 'number' ? o.cost : 0), 0);
}

function selectedOptions(cfg) {
  const vals = cfg.multi
    ? (Array.isArray(cfg.value) ? cfg.value : [])
    : [cfg.value];
  const set = new Set(vals.map(String));
  return cfg.options.filter((o) => set.has(String(o.value)));
}

export function pickerHtml(cfg) {
  const key = cfg.key || cfg.bind || `pick-${++uidSeq}`;
  const norm = { ...cfg, key, options: cfg.options || [] };
  registry.set(key, norm);
  install();
  const sel = selectedOptions(norm);
  const first = sel[0];
  const name = norm.multi
    ? (sel.length ? sel.map((o) => o.label).join(', ') : (norm.placeholder || 'Choose…'))
    : (first ? first.label : (norm.placeholder || 'Choose…'));
  const detail = norm.multi
    ? (sel.length ? `${sel.length} selected` : '')
    : (first?.detail || '');
  const attrs = Object.entries(norm.attrs || {})
    .map(([k, v]) => ` data-${esc(k)}="${esc(v)}"`).join('');
  const valueAttr = norm.multi ? sel.map((o) => o.value).join(',')
    : (first ? first.value : (norm.value ?? ''));
  return `<button type="button" class="pick-trigger"${norm.id ? ` id="${esc(norm.id)}"` : ''}
    data-pick-key="${esc(key)}" data-bind="${esc(norm.bind || '')}"${attrs}
    value="${esc(valueAttr)}" aria-haspopup="listbox" aria-expanded="false"
    aria-label="${esc(norm.label || name)}: ${esc(name)}${detail ? `, ${esc(detail)}` : ''}"
    ${norm.disabled ? `disabled title="${esc(norm.disabledReason || '')}"` : ''}>
    ${first?.iconHtml ? `<span class="pick-icon">${first.iconHtml}</span>` : ''}
    <span class="pick-trigger-main"><span class="pick-name">${esc(name)}</span>
    ${detail ? `<span class="pick-detail">${esc(detail)}</span>` : ''}
    ${norm.disabled && norm.disabledReason
      ? `<span class="pick-detail pick-disabled-reason">${esc(norm.disabledReason)}</span>` : ''}</span>
    <span class="pick-chevron" aria-hidden="true">▾</span></button>`;
}

/* ---------------- open / close ---------------- */

function install() {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  document.addEventListener('click', (e) => {
    const trigger = e.target.closest?.('[data-pick-key]');
    if (trigger && !trigger.disabled) {
      e.preventDefault();
      if (openState && openState.trigger === trigger) closePicker(true);
      else openPicker(trigger);
      return;
    }
    // A row click re-renders the list, detaching e.target before it
    // bubbles here; a detached target was inside the panel, not outside.
    if (openState && e.target.isConnected && !e.target.closest?.('.pick-root')) closePicker(false);
  });
  document.addEventListener('keydown', (e) => {
    const trigger = e.target.closest?.('[data-pick-key]');
    if (trigger && !openState && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault(); openPicker(trigger);
    }
  });
  // Scroll policy: re-anchor to the trigger (panel is fixed, so it is
  // never clipped); close only if the trigger left the DOM or viewport.
  const reanchor = () => {
    if (!openState) return;
    const t = document.contains(openState.trigger) ? openState.trigger
      : document.querySelector(`[data-pick-key="${CSS.escape(openState.cfg.key)}"]`);
    if (!t) { closePicker(false); return; }
    openState.trigger = t;
    const r = t.getBoundingClientRect();
    if (window.innerWidth > 700 && (r.bottom < 0 || r.top > window.innerHeight)) {
      closePicker(false); return;
    }
    positionPanel();
  };
  document.addEventListener('scroll', (e) => {
    if (openState && !openState.root.contains(e.target)) reanchor();
  }, true);
  window.addEventListener('resize', reanchor);
}

function statHtml(stats) {
  if (!stats?.length) return '';
  return `<span class="pick-stats">${stats.map((s) => {
    if (typeof s === 'string') return `<span class="pick-stat">${esc(s)}</span>`;
    return `<span class="pick-stat">${s.k ? `<span class="pick-stat-k">${esc(s.k)}</span> ` : ''}<b class="${s.tone === 'pos' ? 'pos' : s.tone === 'neg' ? 'neg' : ''}">${esc(s.v)}</b></span>`;
  }).join('')}</span>`;
}

function rowHtml(o, idx, cfg, isSel, isActive) {
  const check = cfg.multi
    ? `<span class="pick-check${isSel ? ' on' : ''}" aria-hidden="true">${isSel ? '✓' : ''}</span>`
    : `<span class="pick-check pick-check-single${isSel ? ' on' : ''}" aria-hidden="true">${isSel ? '✓' : ''}</span>`;
  return `<div class="pick-row${isSel ? ' selected' : ''}${isActive ? ' active' : ''}${o.disabled ? ' disabled' : ''}"
    role="option" id="pick-opt-${idx}" data-pick-idx="${idx}"
    aria-selected="${isSel}" ${o.disabled ? 'aria-disabled="true"' : ''}>
    ${check}
    ${o.iconHtml ? `<span class="pick-icon">${o.iconHtml}</span>` : ''}
    <span class="pick-row-main">
      <span class="pick-row-head"><span class="pick-name">${esc(o.label)}</span>
      ${o.detail ? `<span class="pick-detail">${esc(o.detail)}</span>` : ''}</span>
      ${statHtml(o.stats)}
      ${o.note ? `<span class="pick-note">${esc(o.note)}</span>` : ''}
      ${o.disabled && o.disabledReason
        ? `<span class="pick-note pick-disabled-reason">🔒 ${esc(o.disabledReason)}</span>` : ''}
    </span>
    ${typeof o.cost === 'number' ? `<span class="pick-cost">${esc(o.costLabel || o.cost)}</span>` : ''}
  </div>`;
}

function renderList() {
  const st = openState; if (!st) return;
  const { cfg } = st;
  const visible = pickerFilter(cfg.options, st.query);
  st.visible = visible;
  const selSet = cfg.multi ? st.multiSel
    : new Set([String(cfg.value)]);
  let lastGroup = null;
  const html = visible.map((o, i) => {
    let head = '';
    if (o.group && o.group !== lastGroup) {
      head = `<div class="pick-group" role="presentation">${esc(o.group)}</div>`;
      lastGroup = o.group;
    }
    return head + rowHtml(o, i, cfg, selSet.has(String(o.value)), i === st.active);
  }).join('');
  st.listEl.innerHTML = html || '<div class="pick-empty">No matches.</div>';
  st.listEl.setAttribute('aria-activedescendant',
    visible.length && st.active >= 0 ? `pick-opt-${st.active}` : '');
  if (st.searchEl) st.searchEl.setAttribute('aria-activedescendant',
    visible.length && st.active >= 0 ? `pick-opt-${st.active}` : '');
  const activeEl = st.listEl.querySelector('.pick-row.active');
  activeEl?.scrollIntoView({ block: 'nearest' });
  if (cfg.multi && st.footEl) {
    const total = pickerTotal(cfg.options, [...st.multiSel]);
    st.footEl.querySelector('.pick-total').textContent =
      `${st.multiSel.size} selected · total ${total}${cfg.costLabel ? ` ${cfg.costLabel}` : ''}`;
  }
}

function positionPanel() {
  const st = openState; if (!st) return;
  const panel = st.root.querySelector('.pick-panel');
  if (window.innerWidth <= 700) {
    panel.classList.add('pick-sheet');
    panel.style.cssText = '';
    return;
  }
  panel.classList.remove('pick-sheet');
  const r = st.trigger.getBoundingClientRect();
  const width = Math.min(Math.max(r.width, 330), window.innerWidth - 16, 460);
  panel.style.width = `${width}px`;
  const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
  panel.style.left = `${left}px`;
  const spaceBelow = window.innerHeight - r.bottom - 12;
  const spaceAbove = r.top - 12;
  if (spaceBelow >= 240 || spaceBelow >= spaceAbove) {
    panel.style.top = `${r.bottom + 4}px`;
    panel.style.bottom = 'auto';
    panel.style.maxHeight = `${Math.max(180, spaceBelow)}px`;
  } else {
    panel.style.bottom = `${window.innerHeight - r.top + 4}px`;
    panel.style.top = 'auto';
    panel.style.maxHeight = `${Math.max(180, spaceAbove)}px`;
  }
}

function openPicker(trigger) {
  const cfg = registry.get(trigger.dataset.pickKey);
  if (!cfg) return;
  closePicker(false);
  const showSearch = cfg.search ?? cfg.options.length > 8;
  const root = document.createElement('div');
  root.className = 'pick-root';
  root.innerHTML = `
    <div class="pick-backdrop"></div>
    <div class="pick-panel" role="dialog" aria-label="${esc(cfg.label || 'Choose')}">
      <div class="pick-head"><span class="pick-title">${esc(cfg.label || 'Choose')}</span>
        <button type="button" class="pick-close" aria-label="Close">✕</button></div>
      ${showSearch ? `<input type="search" class="pick-search" placeholder="Search…"
        aria-label="Search ${esc(cfg.label || 'options')}" autocomplete="off">` : ''}
      <div class="pick-list" role="listbox" aria-label="${esc(cfg.label || 'Options')}"
        ${cfg.multi ? 'aria-multiselectable="true"' : ''} tabindex="-1"></div>
      ${cfg.multi ? `<div class="pick-foot"><span class="pick-total"></span>
        <span class="pick-foot-btns">
          <button type="button" class="btn btn-small pick-clear">Clear</button>
          <button type="button" class="btn btn-small pick-cancel">Cancel</button>
          <button type="button" class="btn btn-small btn-gold pick-confirm">Confirm</button>
        </span></div>` : ''}
    </div>`;
  document.body.appendChild(root);
  const selVals = cfg.multi && Array.isArray(cfg.value) ? cfg.value : [];
  openState = {
    cfg, trigger, root, query: '', typeahead: '', typeTimer: null,
    listEl: root.querySelector('.pick-list'),
    searchEl: root.querySelector('.pick-search'),
    footEl: root.querySelector('.pick-foot'),
    multiSel: new Set(selVals.map(String)),
    active: Math.max(0, cfg.options.findIndex((o) =>
      !o.disabled && String(o.value) === String(cfg.multi ? selVals[0] : cfg.value))),
    visible: cfg.options,
  };
  trigger.setAttribute('aria-expanded', 'true');
  positionPanel();
  renderList(); // after sizing, so the selected row scrolls into view
  // Focus: search box when present (typing filters immediately), else list.
  (openState.searchEl || openState.listEl).focus();

  root.querySelector('.pick-backdrop').addEventListener('click', () => closePicker(true));
  root.querySelector('.pick-close').addEventListener('click', () => closePicker(true));
  openState.listEl.addEventListener('click', (e) => {
    const row = e.target.closest?.('.pick-row');
    if (!row) return;
    choose(parseInt(row.dataset.pickIdx, 10));
  });
  openState.listEl.addEventListener('mousemove', (e) => {
    const row = e.target.closest?.('.pick-row');
    const i = row ? parseInt(row.dataset.pickIdx, 10) : -1;
    if (i >= 0 && i !== openState.active) { openState.active = i; renderList(); }
  });
  openState.searchEl?.addEventListener('input', (e) => {
    openState.query = e.target.value;
    openState.active = Math.max(0, pickerFilter(cfg.options, openState.query)
      .findIndex((o) => !o.disabled));
    renderList(); positionPanel();
  });
  root.querySelector('.pick-clear')?.addEventListener('click', () => {
    openState.multiSel.clear(); renderList();
  });
  root.querySelector('.pick-cancel')?.addEventListener('click', () => closePicker(true));
  root.querySelector('.pick-confirm')?.addEventListener('click', () => {
    const values = cfg.options.filter((o) => openState.multiSel.has(String(o.value)))
      .map((o) => o.value);
    dispatch(cfg, trigger, values);
    closePicker(true);
  });
  root.addEventListener('keydown', onPanelKey);
}

function moveActive(dir) {
  const st = openState; if (!st) return;
  const n = st.visible.length; if (!n) return;
  let i = st.active;
  for (let step = 0; step < n; step++) {
    i = (i + dir + n) % n;
    if (!st.visible[i].disabled) break;
  }
  st.active = i; renderList();
}

function onPanelKey(e) {
  const st = openState; if (!st) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePicker(true); }
  else if (e.key === 'ArrowDown') { e.preventDefault(); moveActive(1); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); moveActive(-1); }
  else if (e.key === 'Home') { e.preventDefault(); st.active = st.visible.findIndex((o) => !o.disabled); renderList(); }
  else if (e.key === 'End') {
    e.preventDefault();
    for (let i = st.visible.length - 1; i >= 0; i--) if (!st.visible[i].disabled) { st.active = i; break; }
    renderList();
  } else if (e.key === 'Enter') {
    if (e.target.closest?.('.pick-foot, .pick-close')) return; // let buttons work
    e.preventDefault(); choose(st.active);
  } else if (e.key === ' ' && !st.searchEl) {
    e.preventDefault(); choose(st.active);
  } else if (!st.searchEl && e.key.length === 1) {
    // Typeahead when there is no search box.
    st.typeahead += e.key.toLowerCase();
    clearTimeout(st.typeTimer);
    st.typeTimer = setTimeout(() => { st.typeahead = ''; }, 700);
    const i = st.visible.findIndex((o) => !o.disabled
      && o.label.toLowerCase().startsWith(st.typeahead));
    if (i >= 0) { st.active = i; renderList(); }
  }
}

function choose(idx) {
  const st = openState; if (!st) return;
  const o = st.visible[idx];
  if (!o || o.disabled) return;
  if (st.cfg.multi) {
    const v = String(o.value);
    if (st.multiSel.has(v)) st.multiSel.delete(v); else st.multiSel.add(v);
    st.active = idx; renderList();
    return;
  }
  const { cfg, trigger } = st;
  dispatch(cfg, trigger, o.value);
  closePicker(true);
}

function dispatch(cfg, trigger, value) {
  // Preserve the legacy contract: a bubbling change event whose target
  // carries data-bind / data-* attrs and .value, exactly like a select element.
  // Panels re-render under an open picker, so dispatch from the live
  // trigger element if the original was replaced.
  if (!document.contains(trigger)) {
    trigger = document.querySelector(`[data-pick-key="${CSS.escape(cfg.key)}"]`) || trigger;
  }
  trigger.value = value;
  if (Array.isArray(value)) trigger.dataset.values = JSON.stringify(value);
  // Optimistic trigger refresh: some handlers (trade form, war state)
  // deliberately do not re-render the panel, so the trigger must show
  // the new choice itself. Handlers that do re-render replace it anyway.
  const chosen = cfg.options.filter((o) => (Array.isArray(value) ? value : [value])
    .map(String).includes(String(o.value)));
  const first = chosen[0];
  if (first) {
    const name = cfg.multi ? chosen.map((o) => o.label).join(', ') : first.label;
    const detail = cfg.multi ? `${chosen.length} selected` : (first.detail || '');
    trigger.innerHTML = `${first.iconHtml ? `<span class="pick-icon">${first.iconHtml}</span>` : ''}
      <span class="pick-trigger-main"><span class="pick-name">${esc(name)}</span>
      ${detail ? `<span class="pick-detail">${esc(detail)}</span>` : ''}</span>
      <span class="pick-chevron" aria-hidden="true">▾</span>`;
    trigger.setAttribute('aria-label',
      `${cfg.label || name}: ${name}${detail ? `, ${detail}` : ''}`);
  }
  trigger.dispatchEvent(new Event('change', { bubbles: true }));
}

export function closePicker(refocus) {
  if (!openState) return;
  const { root, trigger } = openState;
  const openStateKey = openState.cfg.key;
  openState = null;
  root.remove();
  trigger.setAttribute('aria-expanded', 'false');
  if (refocus) {
    const live = document.contains(trigger) ? trigger
      : document.querySelector(`[data-pick-key="${CSS.escape(openStateKey)}"]`);
    live?.focus();
  }
}
export function pickerIsOpen() { return !!openState; }
