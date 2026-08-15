// ==UserScript==
// @name         Booking.com – Room Size Filter & Sort (m²)
// @namespace    https://github.com/OranShuster/booking-com-room-size-filter-sort
// @version      2.2.1
// @description  Booking has no native room-size filter. On a hotel page: size badges + a "minimum m²" filter + size sorting. On search results: each hotel card is annotated with its room-size range (fetched in the background) and can be filtered by minimum size.
// @author       Oran Shuster
// @license      MIT
// @homepageURL  https://github.com/OranShuster/booking-com-room-size-filter-sort
// @supportURL   https://github.com/OranShuster/booking-com-room-size-filter-sort/issues
// @downloadURL  https://raw.githubusercontent.com/OranShuster/booking-com-room-size-filter-sort/main/booking-room-size-filter-sort.user.js
// @updateURL    https://raw.githubusercontent.com/OranShuster/booking-com-room-size-filter-sort/main/booking-room-size-filter-sort.user.js
// @match        https://www.booking.com/hotel/*
// @match        https://www.booking.com/searchresults*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

// Bugs / feature requests:
// https://github.com/OranShuster/booking-com-room-size-filter-sort/issues

(function () {
  'use strict';

  // Kept in sync with the @version metadata by scripts/userscript.mjs (CI bumps both).
  const VERSION = '2.2.1';
  const REPO = 'https://github.com/OranShuster/booking-com-room-size-filter-sort';

  /* ============================================================
   * Shared helpers
   * ============================================================ */

  // Extract every room-size value (in m²) from a parsed hotel document.
  // Precise: reads only the "room size" facility cells, not stray "m²" text.
  function sizesFromDoc(doc) {
    return [...doc.querySelectorAll('div.hprt-facilities-facility')]
      .filter((el) => (el.dataset.nameEn || '').toLowerCase() === 'room size')
      .map((el) => {
        const m = el.textContent.match(/(\d+(?:[.,]\d+)?)/);
        return m ? parseFloat(m[1].replace(',', '.')) : NaN;
      })
      .filter((n) => !isNaN(n));
  }

  // Small concurrency pool so we never hammer Booking with parallel fetches.
  function makePool(limit) {
    let active = 0;
    const queue = [];
    const pump = () => {
      if (active >= limit || !queue.length) return;
      active++;
      const { fn, resolve, reject } = queue.shift();
      fn().then(resolve, reject).finally(() => {
        active--;
        pump();
      });
    };
    return (fn) => new Promise((resolve, reject) => {
      queue.push({ fn, resolve, reject });
      pump();
    });
  }

  /* ============================================================
   * MODE A — Hotel detail page: badges + min filter + sort
   * ============================================================ */

  function initDetailPage() {
    const BAR_ID = 'rsf-bar';
    const BADGE_CLASS = 'rsf-badge';

    function parseBlocks(tbody) {
      const blocks = [];
      let cur = null;
      for (const tr of [...tbody.rows]) {
        const isStart = !!tr.querySelector(
          ':scope > th.hprt-table-cell-roomtype, :scope > td.hprt-table-cell-roomtype'
        );
        if (isStart) {
          const link = tr.querySelector('.hprt-roomtype-icon-link');
          cur = {
            name: link ? link.textContent.trim().replace(/\s+/g, ' ') : '(room)',
            nameCell: tr.querySelector('.hprt-table-cell-roomtype'),
            rows: [tr],
            size: null,
          };
          blocks.push(cur);
        } else if (cur) {
          cur.rows.push(tr);
        }
      }
      for (const b of blocks) {
        const m = b.rows.map((r) => r.textContent).join(' ').match(/(\d+(?:[.,]\d+)?)\s*m²/);
        b.size = m ? parseFloat(m[1].replace(',', '.')) : null;
      }
      return blocks;
    }

    function build() {
      const table = document.querySelector('#hprt-table');
      if (!table) return false;
      const tbody = table.tBodies[0] || table;

      document.getElementById(BAR_ID)?.remove();
      document.querySelectorAll('.' + BADGE_CLASS).forEach((e) => e.remove());

      const blocks = parseBlocks(tbody);
      if (!blocks.length) return false;

      for (const b of blocks) {
        if (!b.nameCell) continue;
        const badge = document.createElement('div');
        badge.className = BADGE_CLASS;
        badge.style.cssText =
          'display:inline-block;margin-top:4px;padding:2px 8px;border-radius:4px;' +
          'font-size:13px;font-weight:700;' +
          (b.size != null ? 'background:#006ce4;color:#fff;' : 'background:#eee;color:#777;');
        badge.textContent = b.size != null ? `📐 ${b.size} m²` : '📐 size n/a';
        b.nameCell.insertBefore(badge, b.nameCell.firstChild);
      }

      const sizes = blocks.map((b) => b.size).filter((s) => s != null);
      if (!sizes.length) return true;
      const min = Math.min(...sizes);
      const max = Math.max(...sizes);
      const state = { min, sort: 'none' };

      function apply() {
        let shown = 0;
        for (const b of blocks) {
          const hide = b.size != null && b.size < state.min; // unknown never hidden
          b.rows.forEach((r) => (r.style.display = hide ? 'none' : ''));
          if (!hide) shown++;
        }
        if (state.sort !== 'none') {
          const ordered = [...blocks].sort((a, c) => {
            const av = a.size == null ? Infinity : a.size;
            const cv = c.size == null ? Infinity : c.size;
            return state.sort === 'asc' ? av - cv : cv - av;
          });
          ordered.forEach((b) => b.rows.forEach((r) => tbody.appendChild(r)));
        }
        const cnt = document.getElementById('rsf-count');
        if (cnt) cnt.textContent = `${shown}/${blocks.length} room types`;
      }

      const bar = document.createElement('div');
      bar.id = BAR_ID;
      bar.style.cssText =
        'position:sticky;top:0;z-index:9999;display:flex;gap:14px;align-items:center;' +
        'flex-wrap:wrap;background:#003b95;color:#fff;padding:10px 14px;border-radius:8px;' +
        'margin:12px 0;font:14px/1.3 system-ui,sans-serif;box-shadow:0 2px 6px rgba(0,0,0,.2)';
      bar.innerHTML =
        `<strong>📐 Room size</strong>` +
        `<label>Min: <b id="rsf-val">${state.min}</b> m²</label>` +
        `<input id="rsf-range" type="range" min="${min}" max="${max}" step="1" value="${state.min}" style="vertical-align:middle">` +
        `<button id="rsf-asc"  class="rsf-btn">Sort ↑ small→big</button>` +
        `<button id="rsf-desc" class="rsf-btn">Sort ↓ big→small</button>` +
        `<button id="rsf-reset" class="rsf-btn">Reset</button>` +
        `<span id="rsf-count" style="margin-left:auto;opacity:.9"></span>` +
        `<a href="${REPO}/issues" target="_blank" rel="noopener" title="Report an issue"` +
        ` style="color:#fff;opacity:.75;text-decoration:none;font-size:12px">v${VERSION} ⓘ</a>`;
      table.parentElement.insertBefore(bar, table);
      bar.querySelectorAll('.rsf-btn').forEach((b) => {
        b.style.cssText =
          'background:#fff;color:#003b95;border:0;border-radius:4px;padding:5px 10px;' +
          'font-weight:600;cursor:pointer';
      });

      const range = bar.querySelector('#rsf-range');
      range.addEventListener('input', (e) => {
        state.min = +e.target.value;
        bar.querySelector('#rsf-val').textContent = state.min;
        apply();
      });
      bar.querySelector('#rsf-asc').onclick = () => { state.sort = 'asc'; apply(); };
      bar.querySelector('#rsf-desc').onclick = () => { state.sort = 'desc'; apply(); };
      bar.querySelector('#rsf-reset').onclick = () => {
        state.min = min; state.sort = 'none'; range.value = min;
        bar.querySelector('#rsf-val').textContent = min; apply();
      };

      apply();
      return true;
    }

    let scheduled = false;
    function schedule() {
      if (scheduled) return;
      scheduled = true;
      setTimeout(() => {
        scheduled = false;
        if (!document.getElementById(BAR_ID)) build();
      }, 400);
    }

    if (!build()) {
      const obs = new MutationObserver(() => {
        if (document.querySelector('#hprt-table')) schedule();
      });
      obs.observe(document.body, { childList: true, subtree: true });
    }
    // Re-build when the room table is replaced (date/occupancy change).
    new MutationObserver((muts) => {
      for (const m of muts) {
        if ([...m.addedNodes].some((n) => n.nodeType === 1 &&
            (n.id === 'hprt-table' || n.querySelector?.('#hprt-table')))) {
          schedule();
          return;
        }
      }
    }).observe(document.documentElement, { childList: true, subtree: true });
  }

  /* ============================================================
   * MODE B — Search results: annotate cards with size range + filter
   * ============================================================ */

  // Booking's results list is a React app that re-renders after hydration and
  // whenever you change a filter/sort — which WIPES any DOM we inject into a
  // card or the list container. So this module is built to be self-healing:
  //   * the control panel is position:fixed on <body>, OUTSIDE the React tree,
  //     so React never removes it;
  //   * badges + filtering are re-applied on a debounced "tick" that runs on a
  //     MutationObserver, on scroll, and on an interval — keyed by hotel URL via
  //     a cache, so a node Booking just replaced gets re-stamped (no refetch).
  function initSearchPage() {
    const BADGE_CLASS = 'rsf-card-badge';
    const submit = makePool(3);          // max 3 concurrent hotel fetches
    const cache = new Map();             // hotel base url -> {min,max} | 'n/a'
    const inflight = new Set();          // base urls currently being fetched
    let minFilter = 0;
    let scanAll = false;                 // "Scan all loaded" overrides lazy mode

    function cardUrl(card) {
      const a = card.querySelector('a[data-testid="title-link"], a[href*="/hotel/"]');
      return a ? a.href.split('?')[0] : null;
    }

    // Forward the active search dates/occupancy so the fetched hotel page
    // renders its room table.
    function queryString() {
      const sp = new URLSearchParams(location.search);
      const keep = ['checkin', 'checkout', 'group_adults', 'group_children', 'no_rooms'];
      return keep.filter((k) => sp.get(k)).map((k) => `${k}=${encodeURIComponent(sp.get(k))}`).join('&');
    }

    async function fetchSizes(base) {
      const url = base + '?' + queryString();
      const html = await (await fetch(url, { credentials: 'include' })).text();
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const sizes = sizesFromDoc(doc);
      return sizes.length ? { min: Math.min(...sizes), max: Math.max(...sizes) } : 'n/a';
    }

    // Stamp/refresh a card's badge from the cache. Cheap and idempotent, so it
    // can run every tick to heal badges that React wiped.
    function stamp(card) {
      const base = cardUrl(card);
      const title = card.querySelector('[data-testid="title"]');
      if (!base || !title) return;
      const r = cache.get(base);
      let text, color;
      if (r === undefined) {
        if (!inflight.has(base)) return;        // not started yet, no badge
        text = '📐 …'; color = '#888';
      } else if (r === 'n/a') {
        text = '📐 size n/a'; color = '#999';
      } else {
        text = r.min === r.max ? `📐 ${r.min} m²` : `📐 ${r.min}–${r.max} m²`;
        color = '#006ce4';
      }
      let b = title.querySelector('.' + BADGE_CLASS);
      if (!b) {
        b = document.createElement('span');
        b.className = BADGE_CLASS;
        title.appendChild(b);
      }
      b.style.cssText =
        `display:inline-block;margin-left:8px;padding:1px 7px;border-radius:4px;` +
        `font-size:12px;font-weight:700;background:${color};color:#fff;vertical-align:middle`;
      b.textContent = text;
    }

    function nearViewport(card) {
      const r = card.getBoundingClientRect();
      return r.bottom > -400 && r.top < (innerHeight + 400);
    }

    function applyFilter() {
      let shown = 0, total = 0;
      for (const card of document.querySelectorAll('[data-testid="property-card"]')) {
        total++;
        const r = cache.get(cardUrl(card));
        const max = r && r !== 'n/a' ? r.max : null;
        const hide = max != null && max < minFilter; // unknown/unscanned stay visible
        card.style.display = hide ? 'none' : '';
        if (!hide) shown++;
      }
      const cnt = document.getElementById('rsf-s-count');
      if (cnt) cnt.textContent = `${shown}/${total} hotels shown`;
    }

    // Floating, fixed control panel attached to <body> — survives React renders.
    function ensurePanel() {
      if (document.getElementById('rsf-s-bar')) return;
      const bar = document.createElement('div');
      bar.id = 'rsf-s-bar';
      bar.style.cssText =
        'position:fixed;top:12px;right:12px;z-index:2147483647;display:flex;gap:8px;' +
        'align-items:center;flex-wrap:wrap;max-width:340px;background:#003b95;color:#fff;' +
        'padding:10px 12px;border-radius:8px;font:13px/1.3 system-ui,sans-serif;' +
        'box-shadow:0 4px 14px rgba(0,0,0,.35)';
      bar.innerHTML =
        `<strong style="white-space:nowrap">📐 Room size</strong>` +
        `<label style="white-space:nowrap">Min <input id="rsf-s-min" type="number" min="0" step="1" value="0" style="width:54px;padding:3px 5px;border-radius:4px;border:0"> m²</label>` +
        `<button id="rsf-s-scan" class="rsf-sbtn">Scan all</button>` +
        `<button id="rsf-s-reset" class="rsf-sbtn">Reset</button>` +
        `<span id="rsf-s-count" style="flex-basis:100%;opacity:.9"></span>` +
        `<a href="${REPO}/issues" target="_blank" rel="noopener" title="Report an issue"` +
        ` style="color:#fff;opacity:.75;text-decoration:none;font-size:11px">v${VERSION} ⓘ</a>`;
      document.body.appendChild(bar);
      bar.querySelectorAll('.rsf-sbtn').forEach((b) => {
        b.style.cssText =
          'background:#fff;color:#003b95;border:0;border-radius:4px;padding:4px 9px;' +
          'font-weight:600;cursor:pointer';
      });
      bar.querySelector('#rsf-s-min').addEventListener('input', (e) => {
        minFilter = +e.target.value || 0;
        applyFilter();
      });
      bar.querySelector('#rsf-s-scan').onclick = () => { scanAll = true; tick(); };
      bar.querySelector('#rsf-s-reset').onclick = () => {
        minFilter = 0;
        const inp = document.getElementById('rsf-s-min');
        if (inp) inp.value = 0;
        applyFilter();
      };
    }

    // One pass: ensure the panel exists, kick off needed fetches, (re)stamp
    // every card from cache, and apply the filter.
    function tick() {
      ensurePanel();
      for (const card of document.querySelectorAll('[data-testid="property-card"]')) {
        const base = cardUrl(card);
        if (base && !cache.has(base) && !inflight.has(base) && (scanAll || nearViewport(card))) {
          inflight.add(base);
          submit(() => fetchSizes(base))
            .then((r) => { cache.set(base, r); })
            .catch(() => { /* leave uncached so a later tick retries */ })
            .finally(() => { inflight.delete(base); schedule(); });
        }
        stamp(card);
      }
      applyFilter();
    }

    // Debounce: our own DOM writes trigger the MutationObserver, so coalesce.
    let pending = false;
    function schedule() {
      if (pending) return;
      pending = true;
      setTimeout(() => { pending = false; tick(); }, 200);
    }

    schedule();
    new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
    addEventListener('scroll', schedule, { passive: true });
    setInterval(schedule, 2000); // backstop in case observers miss a render
  }

  /* ============================================================
   * Dispatch by page type
   * ============================================================ */
  // Startup marker so you can confirm in DevTools console which version ran,
  // and on which page type. Also exposed as window.__roomSizeFilter.
  const PAGE = /\/hotel\//.test(location.pathname) ? 'hotel'
             : /\/searchresults/.test(location.pathname) ? 'search'
             : 'none';
  window.__roomSizeFilter = { version: VERSION, page: PAGE, repo: REPO };
  console.log(`[room-size-filter] v${VERSION} loaded — page type: ${PAGE} — issues: ${REPO}/issues`);

  if (PAGE === 'hotel') {
    initDetailPage();
  } else if (PAGE === 'search') {
    initSearchPage();
  }
})();
