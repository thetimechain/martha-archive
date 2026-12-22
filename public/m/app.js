/* Martha Episodes — Mobile SPA
 * Vanilla JS, no framework. Loads all episodes once, searches client-side.
 * Routes via history.pushState. The shell is src/routes/mobile.tsx.
 */
(function () {
  'use strict';

  /* ─── Show metadata — canonical from data.js in the handoff package ──── */
  // bg/fg colors are drawn from the 1990s magazine palettes; DO NOT invent new ones.
  const SHOWS = {
    'martha-stewart-living':       { short:'Living',        bg:'#F3EBC9', fg:'#5A4914' },
    'martha-bakes':                { short:'Bakes',         bg:'#E4ECDB', fg:'#4A5C3A' },
    'cooking-school':              { short:'Cooking School',bg:'#DDE5EE', fg:'#3B4F66' },
    'martha-stewart-show':         { short:'The Show',      bg:'#E8DFE8', fg:'#4F2F5A' },
    'martha-and-snoops':           { short:'Martha & Snoop',bg:'#F0DED2', fg:'#7A3F22' },
    'martha-knows-best':           { short:'Knows Best',    bg:'#E8EBD8', fg:'#4F5638' },
    'martha-gets-down-and-dirty':  { short:'Down & Dirty',  bg:'#DDE6DE', fg:'#3F5B45' },
    'martha-cooks':                { short:'Cooks',         bg:'#F3E6D3', fg:'#6B4823' },
    'martha-holidays':             { short:'Holidays',      bg:'#E8D8D2', fg:'#6E2820' },
    'apprentice-martha-stewart':   { short:'Apprentice',    bg:'#D6DDE3', fg:'#36464F' },
    'from-marthas-kitchen':        { short:'Kitchen',       bg:'#F0D8D2', fg:'#6E2820' },
    'holiday-special':             { short:'Specials',      bg:'#DDE3EC', fg:'#3A4960' },
  };
  const DEFAULT_SHOW = 'martha-stewart-living';

  // Full show names derived from SHOWS table
  const SHOW_NAMES = {
    'martha-stewart-living':          'Martha Stewart Living',
    'martha-stewart-show':            'The Martha Stewart Show',
    'martha-bakes':                   'Martha Bakes',
    'cooking-school':                 "Martha Stewart's Cooking School",
    'martha-and-snoops':              "Martha & Snoop's Potluck",
    'martha-knows-best':              'Martha Knows Best',
    'martha-cooks':                   'Martha Cooks',
    'martha-holidays':                'Martha Holidays',
    'from-marthas-kitchen':           "From Martha's Kitchen",
    'martha-gets-down-and-dirty':     'Martha Gets Down and Dirty',
    'apprentice-martha-stewart':      'The Apprentice: Martha Stewart',
    'holiday-special':                'Holiday Specials',
  };

  /* ─── Grades — the site's own labels (src/lib/honesty.ts) ─────────────── */
  const GRADES = { confirmed: 'Confirmed', single: 'One listing', partial: 'Partial', inferred: 'Date inferred' };

  /* ─── Popular chips — fetched from /api/chips (server-ranked)
     Ranking: seasonal proximity + click count + MSL episode coverage.
     Default: 8 chips (2 rows). Expand to 24 (6 rows) on tap.          */
  let ALL_CHIPS = [];         // populated from API
  const CHIPS_DEFAULT  = 8;  // 2 rows × 4 columns visible by default
  const CHIPS_EXPANDED = 24; // 6 rows × 4 columns when expanded

  async function loadChips() {
    try {
      const r = await fetch('/api/chips');
      if (r.ok) ALL_CHIPS = await r.json();
    } catch {
      // Fallback if API fails — curated evergreen list
      ALL_CHIPS = [
        { q:'crafts',     label:'Crafts'     },
        { q:'gardening',  label:'Gardening'  },
        { q:'baking',     label:'Baking'     },
        { q:'cookies',    label:'Cookies'    },
        { q:'halloween',  label:'Halloween'  },
        { q:'christmas',  label:'Christmas'  },
        { q:'flowers',    label:'Flowers'    },
        { q:'field trip', label:'Field Trip' },
        { q:'french',     label:'French'     },
        { q:'pasta',      label:'Pasta'      },
        { q:'chocolate',  label:'Chocolate'  },
        { q:'pie',        label:'Pies'       },
      ];
    }
  }

  // Track chip clicks for the ranking algorithm (fire-and-forget)
  function trackChipClick(q) {
    fetch(`/api/chips/click?q=${encodeURIComponent(q)}`, { method: 'POST' }).catch(() => {});
  }

  /* ─── State ─────────────────────────────────────────────────────────────── */
  let episodes = null;      // full compact array, loaded once
  let showSeasons = {};     // show_slug → Set of season numbers
  let query = '';
  let filterShow = DEFAULT_SHOW;
  let filterYear = '';
  let filterSeason = '';
  let chipsExpanded = false;
  // Rendering every match at once blocked the main thread for seconds.
  const PAGE = 30;
  let listLimit = PAGE;
  let listKey = '';

  /* ─── Data loading ──────────────────────────────────────────────────────── */
  async function loadEpisodes() {
    const r = await fetch('/api/episodes/compact');
    if (!r.ok) throw new Error('Failed to load episodes: ' + r.status);
    episodes = await r.json();
    // Build show→seasons index
    for (const ep of episodes) {
      if (!showSeasons[ep.show_slug]) showSeasons[ep.show_slug] = new Set();
      if (ep.season != null) showSeasons[ep.show_slug].add(ep.season);
    }
  }

  /* ─── Scoring — exact spec from handoff §3 ──────────────────────────────── */
  function searchScore(ep, q) {
    const n = q.toLowerCase().trim();
    if (!n) return 0;
    let s = 0;
    if (ep.title.toLowerCase().includes(n))                                  s += 5;
    if ((ep.tags   || []).some(t => t.toLowerCase().includes(n)))            s += 4;
    if ((ep.guests || []).some(g => g.toLowerCase().includes(n)))            s += 4;
    if ((ep.recipes|| []).some(r => r.toLowerCase().includes(n)))            s += 3;
    if ((ep.topics || []).some(t => (t||'').toLowerCase().includes(n)))      s += 2;
    if ((ep.themes || []).some(t => (t||'').toLowerCase().includes(n)))      s += 2;
    const short = (SHOWS[ep.show_slug]?.short || '').toLowerCase();
    if (short.includes(n))                                                   s += 2;
    const name = (ep.show_name || SHOW_NAMES[ep.show_slug] || '').toLowerCase();
    if (name.includes(n))                                                    s += 2;
    if ((ep.description || '').toLowerCase().includes(n))                    s += 1;
    if ((ep.streaming   || []).some(x => x.toLowerCase().includes(n)))      s += 1;
    return s;
  }

  /* ─── Filter + search ───────────────────────────────────────────────────── */
  function getFiltered() {
    let pool = episodes;
    if (filterShow)   pool = pool.filter(e => e.show_slug === filterShow);
    if (filterYear)   pool = pool.filter(e => e.air_year  === Number(filterYear));
    if (filterSeason && filterShow) pool = pool.filter(e => e.season === Number(filterSeason));
    if (!query.trim()) return { items: pool, scored: false };
    const q = query.trim();
    const ranked = pool
      .map(e => ({ ep: e, s: searchScore(e, q) }))
      .filter(x => x.s > 0)
      .sort((a, b) => b.s - a.s);
    return { items: ranked.map(x => x.ep), scored: true };
  }

  /* ─── Highlight helper ──────────────────────────────────────────────────── */
  function hl(text, q) {
    const n = (q || '').trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (!n) return esc(text || '');
    return String(text || '').split(new RegExp(`(${n})`, 'gi'))
      .map((part, i) => (i % 2 ? `<mark>${esc(part)}</mark>` : esc(part))).join('');
  }

  function esc(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* ─── Addresses — every link is a real href, so it opens in a new tab too ── */
  const episodeHref = ep => '/m/episode/' + encodeURIComponent(ep.id);
  const showHref = (slug, season) => '/m/show/' + encodeURIComponent(slug) + (season == null ? '' : '/s' + season);
  const searchHref = q => '/m/?q=' + encodeURIComponent(q) + '&show=all';

  /* ─── Formatting helpers ────────────────────────────────────────────────── */
  function yearSpan(list) {
    const years = list.map(e => e.air_year).filter(Boolean);
    if (!years.length) return '';
    const from = Math.min(...years), to = Math.max(...years);
    return from === to ? String(from) : `${from}–${to}`;
  }

  const count = n => n.toLocaleString('en-US');

  // An untitled entry only stands for a broadcast, so it is never counted as an episode.
  function countEpisodes(list) {
    const titled = list.filter(e => !e.untitled).length;
    const untitled = list.length - titled;
    const parts = [];
    if (titled || !untitled) parts.push(`${count(titled)} episode${titled !== 1 ? 's' : ''}`);
    if (untitled) parts.push(`${count(untitled)} untitled broadcast${untitled !== 1 ? 's' : ''}`);
    return parts.join(' and ');
  }

  function fmtDate(ep) {
    if (!ep.air_year) return '—';
    let s = String(ep.air_year);
    if (ep.air_date) {
      s = new Date(ep.air_date + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
    } else if (ep.air_precision === 'month' && ep.air_month) {
      s = new Date(Date.UTC(ep.air_year, ep.air_month - 1)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    }
    return ep.grade === 'inferred' ? s + ', inferred' : s;
  }

  function fmtDuration(mins) {
    if (!mins) return '';
    return '· ' + mins + 'm';
  }

  // Per-show badge using canonical inline colors from data.js
  function badgeHTML(slug) {
    const show = SHOWS[slug];
    if (show) {
      return `<span class="ep-badge" style="background:${esc(show.bg)};color:${esc(show.fg)};">${esc(show.short)}</span>`;
    }
    return `<span class="ep-badge" style="background:#E0D9C8;color:#5C544A;">${esc((slug||'').slice(0,8).toUpperCase())}</span>`;
  }

  /* ─── Tonight/This month helper ─────────────────────────────────────────── */
  function getThisMonthEpisodes() {
    const now = new Date();
    const m = now.getMonth() + 1;
    return episodes
      .filter(e => {
        if (!e.air_date || e.grade === 'inferred') return false;
        const month = parseInt(e.air_date.slice(5, 7), 10);
        return month === m;
      })
      .sort((a, b) => {
        // Newest year first (most recent airing in this month)
        return (b.air_year || 0) - (a.air_year || 0);
      })
      .slice(0, 10);
  }

  /* ─── Featured "On this day" pick (one at random) ──────────────────
   * Filters episodes that aired on today's calendar date in any year and
   * picks one at random — preferring those with a real photograph.
   * Falls back to ±3 days ("This week in YYYY") if no exact-day match
   * exists. Respects the current show filter so the headline tile stays
   * coherent with the user's filter intent.
   */
  let featured = { key: null, pick: null };
  function getFeaturedEpisode() {
    // One pick per day and show, so going back finds the same page.
    const key = new Date().toDateString() + filterShow;
    if (featured.key !== key) featured = { key, pick: pickFeatured() };
    return featured.pick;
  }

  function pickFeatured() {
    const now = new Date();
    const m = now.getMonth() + 1;
    const d = now.getDate();
    const pad2 = n => String(n).padStart(2, '0');
    const todayMd = pad2(m) + '-' + pad2(d);

    const inScope = e => {
      if (!e.air_date || e.grade === 'inferred') return false;
      if (filterShow && e.show_slug !== filterShow) return false;
      return true;
    };

    // Exact-day matches
    const exact = episodes.filter(e => inScope(e) && e.air_date.slice(5, 10) === todayMd);
    if (exact.length > 0) {
      const withPhoto = exact.filter(e => e.photo_url);
      const pool = withPhoto.length > 0 ? withPhoto : exact;
      const pick = pool[Math.floor(Math.random() * pool.length)];
      return { ep: pick, bucket: 'on-this-day', daysOff: 0 };
    }

    // ±3 days fallback
    const isLeapYear = y => (y % 4 === 0 && y % 100 !== 0) || (y % 400 === 0);
    const todayDoy = (() => {
      // approximate day-of-year for "this week" radius math
      const start = Date.UTC(now.getUTCFullYear(), 0, 0);
      const diff = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - start;
      return Math.floor(diff / 86400000);
    })();
    const dist = e => {
      const dt = new Date(e.air_date + 'T00:00:00Z');
      const start = Date.UTC(dt.getUTCFullYear(), 0, 0);
      const doy = Math.floor((dt.getTime() - start) / 86400000);
      const raw = Math.abs(doy - todayDoy);
      const yearLen = isLeapYear(now.getUTCFullYear()) ? 366 : 365;
      return Math.min(raw, yearLen - raw);
    };
    const week = episodes.filter(e => inScope(e) && dist(e) <= 3);
    if (week.length > 0) {
      const withPhoto = week.filter(e => e.photo_url);
      const pool = withPhoto.length > 0 ? withPhoto : week;
      const pick = pool[Math.floor(Math.random() * pool.length)];
      return { ep: pick, bucket: 'this-week', daysOff: dist(pick) };
    }
    return null;
  }

  /* ─── Featured tile HTML — same outer shape as epHTML, plus a badge ──── */
  function featuredEpHTML(picked) {
    const ep = picked.ep;
    const eyebrow = picked.bucket === 'on-this-day'
      ? 'On this day · ' + (ep.air_year || '—')
      : 'This week in ' + (ep.air_year || '—');
    const t = document.createElement('template');
    t.innerHTML = epHTML(ep, '').trim();
    const card = t.content.firstElementChild;
    card.classList.add('ep--featured');
    const badge = document.createElement('span');
    badge.className = 'featured-badge';
    badge.textContent = eyebrow;
    card.prepend(badge);
    return card.outerHTML;
  }

  function getRecentEpisodes() {
    return [...episodes]
      .filter(e => e.air_date && !e.untitled)
      .sort((a, b) => b.air_date.localeCompare(a.air_date))
      .slice(0, 30);
  }

  /* ─── Tags that matter (filter year-only tags out of pill display) ──────── */
  function goodTags(ep, max) {
    const yearRe = /^\d{4}$/;
    const tags = (ep.tags || []).filter(t => !yearRe.test(t));
    return tags.slice(0, max || 3);
  }

  /* ─── Episode CARD — full-width hero image ───────────────────────────────
     Used when the episode has a photograph. Shows image full-width 16:9
     with season numeral overlaid, then title + metadata below.              */
  function epCardHTML(ep, q) {
    const tags  = goodTags(ep, 3);
    const guest = (ep.guests || [])[0];
    const pills = [
      ...(guest ? [`<span class="pill-guest">★ ${esc(guest)}</span>`] : []),
      ...tags.map(t => `<span class="pill-tag">${esc(t)}</span>`),
    ].join('');

    const hasNum = ep.season != null && ep.episode_number != null;
    const numHTML = hasNum
      ? `<div class="ep-card__numeral">
           <span class="ep-card__s">S${ep.season}</span>
           <span class="ep-card__e">${ep.episode_number}</span>
         </div>`
      : ep.air_year
        ? `<div class="ep-card__numeral"><span class="ep-card__e" style="font-size:20px;">${ep.air_year}</span></div>`
        : '';

    // Image or show-colored placeholder
    const placeholderColor = SHOWS[ep.show_slug]?.bg || '#E0D9C8';
    const imgHTML = ep.photo_url
      ? `<img class="ep-card__img"
            src="${esc(ep.photo_url)}"
            alt=""
            loading="lazy"
            decoding="async"
            width="640" height="360"
            data-fade>`
      : '';

    return `<a class="ep-card" href="${esc(episodeHref(ep))}">
      <div class="ep-card__img-wrap" style="background:${esc(placeholderColor)};">
        ${imgHTML}
        ${numHTML}
      </div>
      <div class="ep-card__body">
        <div class="ep-card__meta">
          ${badgeHTML(ep.show_slug)}
          <span class="ep-date">${fmtDate(ep)} ${fmtDuration(ep.runtime_minutes)}</span>
        </div>
        <h3 class="ep-card__title">${hl(ep.title, q)}</h3>
        ${ep.description ? `<p class="ep-card__desc">${hl(ep.description, q)}</p>` : ''}
        ${pills ? `<div class="ep-card__pills">${pills}</div>` : ''}
      </div>
    </a>`;
  }

  /* ─── Episode ROW — compact list (photo-less fallback) ──────────────────── */
  function epRowHTML(ep, q) {
    const tags  = goodTags(ep, 3);
    const guest = (ep.guests || [])[0];

    let numCol;
    if (ep.season != null && ep.episode_number != null) {
      numCol = `<div class="ep-num">
        <span class="ep-num__season">S${ep.season}</span>
        <span class="ep-num__episode">${ep.episode_number}</span>
      </div>`;
    } else if (ep.air_year) {
      numCol = `<div class="ep-num ep-num--year">
        <span class="ep-num__season">${ep.air_year}</span>
      </div>`;
    } else {
      numCol = `<div class="ep-num"><span class="ep-num__season">—</span></div>`;
    }

    const pills = [
      ...(guest ? [`<span class="pill-guest">★ ${esc(guest)}</span>`] : []),
      ...tags.map(t => `<span class="pill-tag">${esc(t)}</span>`),
    ].join('');

    return `<a class="ep-row" href="${esc(episodeHref(ep))}">
      ${numCol}
      <div class="ep-body">
        <div class="ep-meta">
          ${badgeHTML(ep.show_slug)}
          <span class="ep-date">${fmtDate(ep)} ${fmtDuration(ep.runtime_minutes)}</span>
        </div>
        <h3 class="ep-title">${hl(ep.title, q)}</h3>
        ${ep.description ? `<p class="ep-desc">${hl(ep.description, q)}</p>` : ''}
        ${pills ? `<div class="ep-pills">${pills}</div>` : ''}
      </div>
    </a>`;
  }

  /* Choose card vs row based on whether the episode has a photo */
  function epHTML(ep, q) {
    return ep.photo_url ? epCardHTML(ep, q) : epRowHTML(ep, q);
  }

  /* ─── Count line ─────────────────────────────────────────────────────────── */
  const isDefaultState = () => !query && !filterYear && !filterSeason && filterShow === DEFAULT_SHOW;

  function countLine({ items, scored }) {
    if (scored) return `${count(items.length)} result${items.length !== 1 ? 's' : ''} for "${esc(query)}"`;
    if (isDefaultState()) return `${countEpisodes(items)} · ${SHOW_NAMES[DEFAULT_SHOW]} · ${yearSpan(items)}`;
    if (filterShow || filterYear || filterSeason) return countEpisodes(items);
    return `${countEpisodes(items)} · ${Object.keys(showSeasons).length} programs · ${yearSpan(items)}`;
  }

  /* ─── Build season options for the current show ─────────────────────────── */
  function buildSeasonOptions() {
    if (!filterShow || !showSeasons[filterShow]) return '';
    const seasons = [...showSeasons[filterShow]].sort((a, b) => a - b);
    return seasons.map(s => `<option value="${s}" ${filterSeason == s ? 'selected' : ''}>Season ${s}</option>`).join('');
  }

  /* ─── Build year options ─────────────────────────────────────────────────── */
  function buildYearOptions() {
    const years = [...new Set(episodes.map(e => e.air_year).filter(Boolean))].sort((a, b) => b - a);
    return years.map(y => `<option value="${y}" ${filterYear == y ? 'selected' : ''}>${y}</option>`).join('');
  }

  /* ─── Build show options ─────────────────────────────────────────────────── */
  function buildShowOptions() {
    const slugs = Object.keys(showSeasons).sort();
    return slugs.map(s => `<option value="${s}" ${filterShow === s ? 'selected' : ''}>${SHOW_NAMES[s] || s}</option>`).join('');
  }

  /* ───────────────────────────────────────────────────────────────────────────
   * HOME VIEW
   * ─────────────────────────────────────────────────────────────────────────── */
  function moreButton(total) {
    if (total <= listLimit) return '';
    const next = Math.min(PAGE, total - listLimit);
    return `<p class="more-wrap"><button class="more-btn" data-action="more">Show ${next} more</button> <span class="more-count">${listLimit} of ${total.toLocaleString('en-US')}</span></p>`;
  }

  function renderHome() {
    const key = [query.trim(), filterShow, filterYear, filterSeason].join('|');
    if (key !== listKey) { listKey = key; listLimit = PAGE; }
    const result   = getFiltered();
    const chipLimit = chipsExpanded ? CHIPS_EXPANDED : CHIPS_DEFAULT;
    const chips     = ALL_CHIPS.slice(0, chipLimit);
    const hasMore   = ALL_CHIPS.length > CHIPS_DEFAULT && !chipsExpanded;
    const hasQuery  = !!query.trim();
    const hasFilter = !!(filterShow || filterYear || filterSeason);

    // Pick a featured "on this day" tile to seed the feed. Skip when the user
    // is actively searching or has narrowed by year/season — those signal
    // explicit intent and the featured surprise would distract.
    const featuredPick = (hasQuery || filterYear || filterSeason)
      ? null
      : getFeaturedEpisode();
    const featuredId = featuredPick ? featuredPick.ep.id : null;
    const featuredHTML = featuredPick ? featuredEpHTML(featuredPick) : '';

    let feed = '';
    if (hasQuery || hasFilter) {
      if (result.items.length === 0) {
        feed = `<div class="state-empty">
          <p class="state-empty__title">No episodes match</p>
          <p class="state-empty__sub">Try a different word or clear the filters.</p>
        </div>`;
      } else {
        // Dedupe — featured tile should never also appear in the list.
        const items = featuredId
          ? result.items.filter(e => e.id !== featuredId)
          : result.items;
        feed = `<div class="section-hd">
          ${hasQuery ? `RESULTS <span class="section-hd__count">${result.items.length}</span>` : 'EPISODES'}
        </div>` + featuredHTML + items.slice(0, listLimit).map(ep => epHTML(ep, query)).join('') + moreButton(items.length);
      }
    } else {
      const tonight = getThisMonthEpisodes()
        .filter(e => !featuredId || e.id !== featuredId);
      const recent  = getRecentEpisodes()
        .filter(e => !featuredId || e.id !== featuredId);
      const now = new Date();
      const monthName = now.toLocaleString('en-US', { month: 'long' }).toUpperCase();

      feed = `
        ${featuredHTML}
        ${tonight.length > 0 ? `
          <div class="section-hd">${monthName}, IN EARLIER YEARS</div>
          ${tonight.slice(0, listLimit).map(ep => epHTML(ep, '')).join('')}
          ${moreButton(tonight.length)}
        ` : ''}
        <div class="section-hd">RECENT IN THE ARCHIVE <span class="section-hd__count">${recent.length}</span></div>
        ${recent.map(ep => epHTML(ep, '')).join('')}
      `;
    }

    const focused = document.activeElement;
    const focusId = focused?.closest('#view') ? focused.id : '';
    const caret = focusId === 'q' ? focused.selectionStart : null;

    document.getElementById('view').innerHTML = `
      <h1 class="visually-hidden">Martha Episodes</h1>
      <div class="search-wrap">
        <div class="search-input">
          <svg class="search-icon" width="18" height="18" viewBox="0 0 17 17" fill="none" aria-hidden="true">
            <circle cx="7.5" cy="7.5" r="6" stroke="currentColor" stroke-width="1.5"/>
            <line x1="12" y1="12" x2="16" y2="16" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
          </svg>
          <input id="q" type="search" placeholder='Search "brunch", "new york"…'
            autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"
            value="${esc(query)}" inputmode="search" aria-label="Search episodes">
          <button class="search-clear ${query ? 'visible' : ''}" id="clear-q" aria-label="Clear search">×</button>
        </div>
        <div class="count-row">
          <span class="count-line" id="count-line">${countLine(result)}</span>
          ${!isDefaultState() ? `<button class="clear-filters visible" id="clear-filters" style="padding:0;background:none;border:none;">× clear</button>` : ''}
        </div>
      </div>

      <div class="filter-row">
        <div class="filter-select-wrap ${filterShow ? 'active' : ''}">
          <select class="filter-select" id="sel-show" aria-label="Show">
            <option value="">Show</option>
            ${buildShowOptions()}
          </select>
          <span class="filter-chevron" aria-hidden="true">▾</span>
        </div>
        <div class="filter-select-wrap ${filterYear ? 'active' : ''}">
          <select class="filter-select" id="sel-year" aria-label="Year">
            <option value="">Year</option>
            ${buildYearOptions()}
          </select>
          <span class="filter-chevron" aria-hidden="true">▾</span>
        </div>
        <div class="filter-select-wrap ${filterSeason ? 'active' : ''} ${!filterShow ? 'disabled' : ''}">
          <select class="filter-select" id="sel-season" aria-label="Season" ${!filterShow ? 'disabled' : ''}>
            <option value="">Season</option>
            ${buildSeasonOptions()}
          </select>
          <span class="filter-chevron" aria-hidden="true">▾</span>
        </div>
      </div>

      ${!hasQuery ? `
        <div class="chips-section" id="chips-section">
          <div class="chips-label">
          POPULAR TOPICS
          ${hasMore ? `<button class="chips-expand" id="chips-expand">Show more</button>` : chipsExpanded ? `<button class="chips-expand" id="chips-collapse">Show fewer</button>` : ''}
        </div>
          <div class="chips-wrap">
            ${chips.map(c => `<button class="chip" data-chip="${esc(c.q)}">${esc(c.label)}</button>`).join('')}
          </div>
          ${hasMore ? `<button class="chips-show-more" id="chips-show-more">Show more popular topics</button>` : ''}
        </div>
      ` : ''}

      <div id="feed">${feed}</div>
    `;

    // Wire search input
    const searchInput = document.getElementById('q');
    let debounce = 0;
    searchInput.addEventListener('input', e => {
      clearTimeout(debounce);
      debounce = setTimeout(() => {
        query = e.target.value;
        renderHome();
      }, 120);
    });
    // Rendering replaced the control in use; give it its focus and caret back.
    if (focusId) {
      const el = document.getElementById(focusId);
      el?.focus({ preventScroll: true });
      if (caret !== null) searchInput.setSelectionRange(caret, caret);
    }

    // Clear search
    document.getElementById('clear-q')?.addEventListener('click', () => {
      query = '';
      renderHome();
      document.getElementById('q')?.focus();
    });

    // Clear all filters (button now lives inside search-wrap)
    document.getElementById('clear-filters')?.addEventListener('click', (e) => {
      e.stopPropagation();
      query = ''; filterShow = DEFAULT_SHOW; filterYear = ''; filterSeason = '';
      renderHome();
      document.getElementById('q')?.focus();
    });

    // Show select
    document.getElementById('sel-show')?.addEventListener('change', e => {
      filterShow = e.target.value;
      filterSeason = '';
      renderHome();
    });

    // Year select
    document.getElementById('sel-year')?.addEventListener('change', e => {
      filterYear = e.target.value;
      renderHome();
    });

    // Season select
    document.getElementById('sel-season')?.addEventListener('change', e => {
      filterSeason = e.target.value;
      renderHome();
    });

    // Chip expand / collapse
    document.getElementById('chips-show-more')?.addEventListener('click', () => {
      chipsExpanded = true;
      renderHome();
    });
    document.getElementById('chips-expand')?.addEventListener('click', () => {
      chipsExpanded = true;
      renderHome();
    });
    document.getElementById('chips-collapse')?.addEventListener('click', () => {
      chipsExpanded = false;
      renderHome();
    });

    // Chip taps — search + track click for ranking
    document.querySelectorAll('.chip').forEach(btn => {
      btn.addEventListener('click', () => {
        const q = btn.dataset.chip;
        trackChipClick(q);
        query = q;
        renderHome();
        document.getElementById('q')?.focus();
      });
    });

    // Fade-in images that are already cached (complete before load fires)
    document.querySelectorAll('.ep-card__img').forEach(img => {
      if (img.complete && img.naturalWidth > 0) img.classList.add('loaded');
    });

    // Update URL with state
    const sp = new URLSearchParams();
    if (query)       sp.set('q', query);
    if (filterShow !== DEFAULT_SHOW) sp.set('show', filterShow || 'all');
    if (filterYear)  sp.set('year', filterYear);
    if (filterSeason)sp.set('season', filterSeason);
    const qs = sp.toString();
    const url = '/m/' + (qs ? '?' + qs : '');
    if (window.location.pathname + window.location.search !== url) {
      history.replaceState(history.state, '', url);
    }
    setTitle(query.trim() && `"${query.trim()}"`);
  }

  function setTitle(name) {
    document.title = name ? `${name} · Martha Episodes` : 'Martha Episodes';
  }

  function renderNotFound(message) {
    setTitle(message);
    document.getElementById('view').innerHTML = `
      <div class="state-empty">
        <h1 class="state-empty__title">${message}</h1>
        <p class="state-empty__sub"><a href="/m/">Back to search</a></p>
      </div>`;
  }

  /* ───────────────────────────────────────────────────────────────────────────
   * EPISODE DETAIL VIEW
   * ─────────────────────────────────────────────────────────────────────────── */
  function renderEpisodeDetail(id) {
    const ep = episodes.find(e => e.id === id);
    if (!ep) return renderNotFound('Episode not found');
    setTitle(ep.title);

    // Prev / Next within the same show+season
    let prev = null, next = null;
    if (ep.show_slug && ep.season != null && ep.episode_number != null) {
      const season = episodes.filter(e =>
        e.show_slug === ep.show_slug && e.season === ep.season && e.episode_number != null
      ).sort((a, b) => a.episode_number - b.episode_number);
      const idx = season.findIndex(e => e.id === id);
      if (idx > 0)               prev = season[idx - 1];
      if (idx < season.length - 1) next = season[idx + 1];
    }

    const hero = ep.photo_url
      ? `<img class="detail-hero" src="${esc(ep.photo_url)}" alt="" loading="eager" decoding="async">`
      : `<div class="detail-hero-placeholder">PHOTOGRAPH WANTED</div>`;

    const streamingPills = (ep.streaming || []).length > 0
      ? `<div class="detail-section">
          <div class="detail-section-hd">STREAMING</div>
          <div class="detail-streaming-pills">
            ${(ep.streaming || []).map(s => `<span class="detail-streaming-pill">${esc(s)}</span>`).join('')}
          </div>
        </div>` : '';

    const recipesSection = (ep.recipes || []).length > 0
      ? `<div class="detail-section">
          <div class="detail-section-hd">RECIPES</div>
          <ul class="detail-list">${(ep.recipes || []).map(r => `<li>${esc(r)}</li>`).join('')}</ul>
        </div>` : '';

    const guestsSection = (ep.guests || []).length > 0
      ? `<div class="detail-section">
          <div class="detail-section-hd">GUESTS</div>
          <ul class="detail-list">${(ep.guests || []).map(g => `<li>
            <a class="detail-guest" href="${esc(searchHref(g))}">★ ${esc(g)}</a>
          </li>`).join('')}</ul>
        </div>` : '';

    const topicsSection = (ep.topics || []).length > 0
      ? `<div class="detail-section">
          <div class="detail-section-hd">TOPICS</div>
          <div class="ep-pills" style="padding:2px 0;">
            ${(ep.topics || []).map(t => `<a class="chip" href="${esc(searchHref(t))}">${esc(t)}</a>`).join('')}
          </div>
        </div>` : '';

    const tagsSection = goodTags(ep).length > 0
      ? `<div class="detail-section">
          <div class="detail-section-hd">TAGS</div>
          <div class="ep-pills" style="padding:2px 0;">
            ${goodTags(ep, 20).map(t => `<a class="chip" href="${esc(searchHref(t))}">${esc(t)}</a>`).join('')}
          </div>
        </div>` : '';

    const watchBtn = ep.mst_canonical_url
      ? `<a class="detail-watch-btn" href="${esc(ep.mst_canonical_url)}" target="_blank" rel="noreferrer">
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <polygon points="6,4 16,10 6,16" fill="white"/>
          </svg>
          Watch on marthastewart.tv
        </a>` : '';

    const grade = GRADES[ep.grade] ? ep.grade : 'partial';

    const neighbour = (e, label) => e
      ? `<a href="${esc(episodeHref(e))}">
          <div class="prevnext__dir">${label}</div>
          <div class="prevnext__title">${esc(e.title)}</div>
        </a>`
      : '<div class="prevnext__dir">—</div>';
    const prevNextHTML = `<div class="prevnext">
      <div class="prevnext__item">${neighbour(prev, '← Previous')}</div>
      <div class="prevnext__item prevnext__item--next">${neighbour(next, 'Next →')}</div>
    </div>`;

    document.getElementById('view').innerHTML = `
      ${hero}
      <div class="detail-body">
        <div class="detail-eyebrow">
          <a class="detail-show" href="${esc(showHref(ep.show_slug))}">${badgeHTML(ep.show_slug)}</a>
          ${ep.season != null && ep.episode_number != null
            ? `<span style="font-size:12px;color:var(--ink-soft)">S${ep.season}·E${ep.episode_number}</span>`
            : ''}
        </div>
        <h1 class="detail-title">${esc(ep.title)}</h1>
        <p class="detail-airdate">${fmtDate(ep)}${ep.runtime_minutes ? ' · ' + ep.runtime_minutes + ' min' : ''}</p>
        ${ep.description ? `<p class="detail-desc">${esc(ep.description)}</p>` : ''}
        ${watchBtn}
        ${streamingPills}
        ${recipesSection}
        ${guestsSection}
        ${topicsSection}
        ${tagsSection}
        <div class="detail-confidence">
          <span class="confidence-dot conf-${grade}"></span>
          ${GRADES[grade]}${ep.provenance === 'marthastewart-tv' ? ' · sourced from marthastewart.tv' : ''}
        </div>
      </div>
      ${prevNextHTML}
    `;
  }

  /* ───────────────────────────────────────────────────────────────────────────
   * SHOW VIEW
   * ─────────────────────────────────────────────────────────────────────────── */
  function renderShow(slug, seasonNum) {
    const name = SHOW_NAMES[slug] || slug;
    const seasons = showSeasons[slug] ? [...showSeasons[slug]].sort((a, b) => a - b) : [];
    const allShowEps = episodes.filter(e => e.show_slug === slug);
    if (!allShowEps.length || (seasonNum != null && !seasons.includes(seasonNum))) return renderNotFound('Program or season not found');
    setTitle(seasonNum == null ? name : `${name}, Season ${seasonNum}`);

    if (seasonNum != null) {
      // Render one season's episodes
      const sEps = allShowEps
        .filter(e => e.season === seasonNum)
        .sort((a, b) => (a.episode_number || 0) - (b.episode_number || 0));
      document.getElementById('view').innerHTML = `
        <div class="show-hero">
          <p style="font-size:12px;color:var(--ink-whisper);margin-bottom:4px;">${esc(name)}</p>
          <h1 class="show-hero__title">Season ${seasonNum}</h1>
          <p class="show-hero__meta">${countEpisodes(sEps)}</p>
        </div>
        ${sEps.map(ep => epHTML(ep, '')).join('')}
      `;
    } else {
      // Show overview: list seasons
      document.getElementById('view').innerHTML = `
        <div class="show-hero">
          <h1 class="show-hero__title">${esc(name)}</h1>
          <p class="show-hero__meta">${countEpisodes(allShowEps)}
            · ${seasons.length} season${seasons.length !== 1 ? 's' : ''}</p>
        </div>
        ${seasons.map(s => {
          return `<a class="season-row" href="${esc(showHref(slug, s))}">
            <div class="season-num">${s}</div>
            <div class="season-info">
              <div class="season-title">Season ${s}</div>
              <div class="season-count">${countEpisodes(allShowEps.filter(e => e.season === s))}</div>
            </div>
            <span class="season-chevron" aria-hidden="true">›</span>
          </a>`;
        }).join('')}
      `;
    }

    document.querySelectorAll('.ep-card__img').forEach(img => {
      if (img.complete && img.naturalWidth > 0) img.classList.add('loaded');
    });
  }

  /* ───────────────────────────────────────────────────────────────────────────
   * RANDOM VIEW
   * ─────────────────────────────────────────────────────────────────────────── */
  function renderRandom() {
    const pool = episodes.filter(e => !e.untitled);
    const pick = pool[Math.floor(Math.random() * pool.length)];
    // Replaces /m/random, so Back leaves the episode instead of drawing another.
    go(episodeHref(pick), { replace: true });
  }

  /* ───────────────────────────────────────────────────────────────────────────
   * GUESTS VIEW
   * ─────────────────────────────────────────────────────────────────────────── */

  // Build guest index from in-memory episodes (no extra API call needed)
  function buildGuestIndex() {
    const map = new Map(); // name → { count, shows: Set<slug> }
    for (const ep of episodes) {
      for (const name of (ep.guests || [])) {
        if (!name) continue;
        if (!map.has(name)) map.set(name, { count: 0, shows: new Set() });
        const g = map.get(name);
        g.count++;
        g.shows.add(ep.show_slug);
      }
    }
    return Array.from(map.entries())
      .map(([name, g]) => ({ name, count: g.count, shows: Array.from(g.shows).sort() }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }

  let guestIndex = null; // cached after first build

  let guestFilter = '';  // live filter within the guests view

  function guestRowHTML(g) {
    const badges = g.shows.map(s => {
      const show = SHOWS[s];
      const style = show ? `background:${show.bg};color:${show.fg};` : 'background:#E0D9C8;color:#5C544A;';
      return `<span class="ep-badge" style="${style}font-size:9px;padding:1px 5px;">${esc(show?.short || s.slice(0,7).toUpperCase())}</span>`;
    }).join('');
    return `<a class="ep-row" href="${esc(searchHref(g.name))}">
      <div class="ep-num">
        <span class="ep-num__episode" style="font-size:1.4rem;">${g.count}</span>
      </div>
      <div class="ep-body">
        <div class="ep-title" style="font-size:15px;">${hl(g.name, guestFilter)}</div>
        <div class="ep-pills" style="margin-top:4px;">${badges}</div>
      </div>
    </a>`;
  }

  function renderGuests() {
    setTitle('Guests');
    if (!guestIndex) guestIndex = buildGuestIndex();

    const q = guestFilter.trim().toLowerCase();
    const filtered = q
      ? guestIndex.filter(g => g.name.toLowerCase().includes(q))
      : guestIndex;

    const recurring  = filtered.filter(g => g.count >= 3);
    const multi      = filtered.filter(g => g.count === 2);
    const single     = filtered.filter(g => g.count === 1);

    // A-Z for single-appearance guests
    const alpha = {};
    for (const g of single) {
      const l = g.name.charAt(0).toUpperCase();
      (alpha[l] = alpha[l] || []).push(g);
    }
    const letters = Object.keys(alpha).sort();

    const alphaHTML = letters.map(l =>
      `<div style="margin-bottom:var(--space-3);">
         <p style="font-family:var(--font-display);font-size:2rem;line-height:1;color:var(--ink-whisper);padding:var(--space-2) 16px 0;">${esc(l)}</p>
         ${alpha[l].map(guestRowHTML).join('')}
       </div>`
    ).join('');

    document.getElementById('view').innerHTML = `
      <div style="padding:16px 16px 0;">
        <h1 style="font-family:var(--font-display);font-size:28px;font-weight:400;line-height:1.1;margin-bottom:8px;">Who was there.</h1>
        <p style="font-size:12px;color:var(--ink-whisper);margin-bottom:12px;">${filtered.length} of ${guestIndex.length} guests · tap any name to search their episodes</p>

        <div class="search-input" style="margin-bottom:0;">
          <svg class="search-icon" width="18" height="18" viewBox="0 0 17 17" fill="none" aria-hidden="true">
            <circle cx="7.5" cy="7.5" r="6" stroke="currentColor" stroke-width="1.5"/>
            <line x1="12" y1="12" x2="16" y2="16" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
          </svg>
          <input id="guest-q" type="search" placeholder="Filter guests…"
            autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"
            value="${esc(guestFilter)}" inputmode="search" aria-label="Filter guests">
          <button class="search-clear ${guestFilter ? 'visible' : ''}" id="clear-gq" aria-label="Clear">×</button>
        </div>
      </div>

      ${recurring.length > 0 ? `
        <div class="section-hd" style="margin-top:var(--space-3);">RECURRING <span class="section-hd__count">${recurring.length}</span></div>
        ${recurring.map(guestRowHTML).join('')}
      ` : ''}

      ${multi.length > 0 ? `
        <div class="section-hd">APPEARED TWICE <span class="section-hd__count">${multi.length}</span></div>
        ${multi.map(guestRowHTML).join('')}
      ` : ''}

      ${single.length > 0 ? `
        <div class="section-hd">ONCE <span class="section-hd__count">${single.length}</span></div>
        ${alphaHTML}
      ` : ''}

      ${filtered.length === 0 ? `
        <div class="state-empty">
          <p class="state-empty__title">No guests match</p>
          <p class="state-empty__sub">Try a different name.</p>
        </div>
      ` : ''}
    `;

    // Wire filter input
    const qi = document.getElementById('guest-q');
    let deb = 0;
    qi?.addEventListener('input', e => {
      clearTimeout(deb);
      deb = setTimeout(() => {
        guestFilter = e.target.value;
        renderGuests();
        document.getElementById('guest-q')?.focus();
      }, 120);
    });
    document.getElementById('clear-gq')?.addEventListener('click', () => {
      guestFilter = '';
      renderGuests();
      document.getElementById('guest-q')?.focus();
    });

  }

  /* ───────────────────────────────────────────────────────────────────────────
   * ABOUT VIEW
   * ─────────────────────────────────────────────────────────────────────────── */
  function renderAbout() {
    const titled = episodes.filter(e => !e.untitled);
    const graded = g => count(titled.filter(e => e.grade === g).length);
    const years = titled.map(e => e.air_year).filter(Boolean);
    setTitle('About');
    document.getElementById('view').innerHTML = `
      <div class="about-body">
        <h1 class="show-hero__title">About</h1>

        <h2>What is this?</h2>
        <p>An index of Martha Stewart's television work: ${count(titled.length)} episodes from ${Object.keys(showSeasons).length} shows, ${Math.min(...years)} to ${Math.max(...years)}. Search by ingredient, guest, holiday, or place. It is a good thing.</p>

        <h2>Sources</h2>
        <p>Episode data compiled from TheTVDB, IMDb, TV Guide, Yidio, Wikipedia, and marthastewart.tv. Photographs courtesy of marthastewart.tv (Vimeo OTT). Hallmark-era episodes (Seasons 10–11, 2002–2004) recovered from the marthastewart.tv streaming archive in May 2026.</p>

        <h2>How sure we are</h2>
        <p>Every episode carries one of four labels. <em>${GRADES.confirmed}</em>, ${graded('confirmed')} episodes: recorded in two or more independent sources. <em>${GRADES.single}</em>, ${graded('single')}: recorded in one episode listing. <em>${GRADES.partial}</em>, ${graded('partial')}: documented from limited sources. <em>${GRADES.inferred}</em>, ${graded('inferred')}: the date is worked out from the program code, and no listing states it.</p>
        <p>Another ${count(episodes.length - titled.length)} entries each stand for a weekday broadcast of The Martha Stewart Show whose title has not been found. Their dates are inferred from the season’s calendar.</p>

        <h2>Design</h2>
        <p>Set in Bodoni Moda and EB Garamond. Palette drawn from <em>Martha Stewart Living</em>, 1990–1999, art-directed by Gael Towey.</p>

        <h2>The full site</h2>
        <p><a href="/">Desktop version</a></p>
      </div>
    `;
  }

  /* ───────────────────────────────────────────────────────────────────────────
   * TOP BAR
   * ─────────────────────────────────────────────────────────────────────────── */
  function updateTopBar(path) {
    const topBar = document.getElementById('top-bar');
    if (!topBar) return;
    const isHome = path === '/' || path === '';

    topBar.innerHTML = isHome
      ? `<span class="top-bar__wordmark">Martha Episodes</span>
         <div class="top-bar__right">
           <button class="top-bar__filter-btn" aria-label="Filter" data-action="focus" data-arg="sel-show">
             <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
               <path d="M2 4h14M4 9h10M7 14h4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
             </svg>
           </button>
         </div>`
      : `<button class="top-bar__back" data-action="back" aria-label="Go back">
           <svg width="10" height="18" viewBox="0 0 10 18" fill="none" aria-hidden="true">
             <path d="M9 1L1 9l8 8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
           </svg>
           Back
         </button>
         <span class="top-bar__wordmark" style="font-size:13px;letter-spacing:0.1em;">Martha Episodes</span>
         <div class="top-bar__right"></div>`;
  }

  /* ───────────────────────────────────────────────────────────────────────────
   * TAB BAR
   * ─────────────────────────────────────────────────────────────────────────── */
  function updateTabBar(path) {
    document.querySelectorAll('.tab-bar__item').forEach(tab => {
      const current = tab.getAttribute('href') === '/m' + path;
      tab.classList.toggle('active', current);
      if (current) tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
    });
  }

  /* ───────────────────────────────────────────────────────────────────────────
   * ROUTER
   * ─────────────────────────────────────────────────────────────────────────── */
  function parsePath(url) {
    const u = new URL(url, window.location.origin);
    // Strip /m prefix
    let path = u.pathname.replace(/^\/m/, '') || '/';
    if (!path.startsWith('/')) path = '/' + path;
    return { path, search: u.searchParams };
  }

  function route() {
    const { path, search } = parsePath(window.location.href);
    updateTopBar(path);
    updateTabBar(path);

    if (path === '/') {
      query        = search.get('q') || '';
      // No param: the default show. 'all': every show (a guest or topic search).
      const show   = search.get('show') || DEFAULT_SHOW;
      filterShow   = show === 'all' ? '' : show;
      filterYear   = search.get('year') || '';
      filterSeason = search.get('season') || '';
      return renderHome();
    }
    const episode = path.match(/^\/episode\/([^/]+)$/);
    if (episode) return renderEpisodeDetail(decodeURIComponent(episode[1]));
    const show = path.match(/^\/show\/([^/]+)(?:\/s(\d+))?$/);
    if (show) return renderShow(decodeURIComponent(show[1]), show[2] ? Number(show[2]) : null);
    if (path === '/guests') return renderGuests();
    if (path === '/random') return renderRandom();
    if (path === '/about') return renderAbout();
    renderNotFound('Page not found');
  }

  /* Each history entry remembers its scroll position (y) and how many app pages lie behind it (depth). */
  history.scrollRestoration = 'manual';
  let scrollTimer = 0;
  const saveScroll = () => history.replaceState({ ...history.state, y: window.scrollY }, '');
  window.addEventListener('scroll', () => {
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(saveScroll, 150);
  }, { passive: true });

  let shown = window.location.pathname; // the page on screen, which popstate has already left

  function go(href, { replace = false } = {}) {
    clearTimeout(scrollTimer);
    const depth = history.state?.depth ?? 0;
    if (replace || href === window.location.pathname + window.location.search) {
      history.replaceState({ depth }, '', href);
    } else {
      saveScroll();
      history.pushState({ depth: depth + 1 }, '', href);
    }
    route();
    shown = window.location.pathname;
    window.scrollTo(0, 0);
    focusView();
  }

  function onPopState() {
    if (!episodes) return;
    clearTimeout(scrollTimer);
    const left = shown;
    route();
    shown = window.location.pathname;
    window.scrollTo(0, history.state?.y ?? 0);
    focusView([...document.querySelectorAll('#view a')].find(a => a.getAttribute('href') === left));
  }

  /* A new view replaces the element that had focus. Start at its heading, or at the link that led away. */
  function focusView(link) {
    const el = link ?? document.querySelector('#view h1');
    if (!link) el?.setAttribute('tabindex', '-1');
    el?.focus({ preventScroll: true });
  }

  // One delegated handler for every [data-action]; the CSP allows no inline handlers.
  function runAction(el) {
    switch (el.dataset.action) {
      case 'focus': document.getElementById(el.dataset.arg)?.focus(); break;
      case 'back':
        // Opened from outside, the entry behind this one belongs to another site.
        if (history.state?.depth) history.back();
        else go('/m/', { replace: true });
        break;
      case 'more': {
        const before = listLimit;
        listLimit += PAGE;
        renderHome();
        document.querySelectorAll('.ep-row:not(.ep--featured), .ep-card:not(.ep--featured)')[before]?.focus();
        break;
      }
    }
  }
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const link = e.target.closest?.('a[href^="/m/"]');
    if (link && episodes) { e.preventDefault(); go(link.getAttribute('href')); return; }
    const el = e.target.closest?.('[data-action]');
    if (el) runAction(el);
  });
  document.addEventListener('load', (e) => {
    if (e.target instanceof HTMLImageElement && e.target.hasAttribute('data-fade')) e.target.classList.add('loaded');
  }, true);
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/static/m/sw.js', { scope: '/m/' }).catch(() => {});
  }

  /* ───────────────────────────────────────────────────────────────────────────
   * SHELL HTML
   * ─────────────────────────────────────────────────────────────────────────── */
  function buildShell() {
    document.getElementById('app').innerHTML = `
      <header id="top-bar" class="top-bar"></header>

      <main id="view" class="view"></main>

      <nav class="tab-bar" aria-label="Main">
        <a class="tab-bar__item" href="/m/">
          <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true">
            <!-- Chimney — set slightly right of center, classic colonial -->
            <rect x="13.5" y="1.5" width="2.5" height="5" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/>
            <!-- Roof with gentle pitch and eave line -->
            <polyline points="1,11 11,3 21,11" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
            <line x1="2" y1="11" x2="20" y2="11" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/>
            <!-- House walls -->
            <rect x="3" y="11" width="16" height="9.5" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>
            <!-- Door with arched top — centered -->
            <path d="M9.5 20.5V16C9.5 15.2 10 14.8 11 14.8S12.5 15.2 12.5 16V20.5" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>
            <!-- Left window — divided panes (mullion) -->
            <rect x="4.5" y="13" width="3" height="3" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/>
            <line x1="6" y1="13" x2="6" y2="16" stroke="currentColor" stroke-width="0.8"/>
            <line x1="4.5" y1="14.5" x2="7.5" y2="14.5" stroke="currentColor" stroke-width="0.8"/>
            <!-- Right window — divided panes (mullion) -->
            <rect x="14.5" y="13" width="3" height="3" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/>
            <line x1="16" y1="13" x2="16" y2="16" stroke="currentColor" stroke-width="0.8"/>
            <line x1="14.5" y1="14.5" x2="17.5" y2="14.5" stroke="currentColor" stroke-width="0.8"/>
          </svg>
          Home
        </a>
        <a class="tab-bar__item" href="/m/guests">
          <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true">
            <circle cx="11" cy="8" r="4" stroke="currentColor" stroke-width="1.6"/>
            <path d="M3 20c0-4.4 3.6-8 8-8s8 3.6 8 8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
          </svg>
          Guests
        </a>
        <a class="tab-bar__item" href="/places/map">
          <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true">
            <path d="M11 2.5c-3 0-5.5 2.4-5.5 5.5 0 4.2 5.5 11.5 5.5 11.5s5.5-7.3 5.5-11.5C16.5 4.9 14 2.5 11 2.5z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
            <circle cx="11" cy="8" r="2" stroke="currentColor" stroke-width="1.4"/>
          </svg>
          Map
        </a>
        <a class="tab-bar__item" href="/m/random">
          <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true">
            <circle cx="11" cy="11" r="9" stroke="currentColor" stroke-width="1.6"/>
            <circle cx="11" cy="11" r="2" fill="currentColor"/>
            <circle cx="7"  cy="8"  r="1.2" fill="currentColor"/>
            <circle cx="15" cy="8"  r="1.2" fill="currentColor"/>
            <circle cx="7"  cy="14" r="1.2" fill="currentColor"/>
            <circle cx="15" cy="14" r="1.2" fill="currentColor"/>
          </svg>
          Random
        </a>
        <a class="tab-bar__item" href="/m/about">
          <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true">
            <circle cx="11" cy="11" r="9" stroke="currentColor" stroke-width="1.6"/>
            <line x1="11" y1="10" x2="11" y2="16" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
            <circle cx="11" cy="7" r="1.1" fill="currentColor"/>
          </svg>
          About
        </a>
      </nav>
    `;
  }

  /* ───────────────────────────────────────────────────────────────────────────
   * INIT
   * ─────────────────────────────────────────────────────────────────────────── */
  async function init() {
    buildShell();
    document.getElementById('view').innerHTML =
      '<div class="state-loading">Loading…</div>';

    window.addEventListener('popstate', onPopState);

    try {
      await Promise.all([loadEpisodes(), loadChips()]);
      const y = history.state?.y ?? 0;
      route();
      shown = window.location.pathname;
      window.scrollTo(0, y);
    } catch (err) {
      console.error(err);
      document.getElementById('view').innerHTML = `
        <div class="state-empty">
          <p class="state-empty__title">Could not load episodes</p>
          <p class="state-empty__sub">Reload the page to try again.</p>
        </div>`;
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
