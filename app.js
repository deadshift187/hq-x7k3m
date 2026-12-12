// HQ: Saint's private owner dashboard. One tab per site, each signs into that site's OWN Supabase project.
// Publishable keys only. All numbers come from admin-gated, read-only RPCs (checked server-side).
// KL is kept apart: its own project, own login, own key; no KL data ever goes to another backend (or the reverse).
(function () {
  "use strict";
  // never run inside someone else's frame (GitHub Pages can't send X-Frame-Options)
  if (window.self !== window.top) { document.body.innerHTML = ""; window.top.location = window.self.location.href; return; }

  const PROJECTS = {
    outpost: { url: "https://duogqviqgmbaynfrhrmq.supabase.co", key: "sb_publishable_2BlS9dXgQdHF04kUtp-b9A_FbfqTzyh" },
    ofr:     { url: "https://almmutcioomifwavffjg.supabase.co", key: "sb_publishable_pvOhl1o3wW6QZTW-UOuuUQ_iQnm22JM" },
    kl:      { url: "https://asofwsqmzzrzjggdtlbb.supabase.co", key: "sb_publishable_r72qBYpJULd43b1DxFLlPQ_8CBNtjXF",
               turnstile: "0x4AAAAAADyKdrjgmfWhbgii" },
  };

  const TABS = [
    { id: "home", name: "Today · all sites", host: "OB · VD · OFR", proj: null, noRange: true, label: "HOME" },
    { id: "ob",  name: "Outpost Boyz",         host: "outpostboyz.com",        proj: "outpost", fn: "01_outpost_hq_ob_vd.sql" },
    { id: "vd",  name: "Vault Decks",          host: "vaultdeckstcg.com",      proj: "outpost", fn: "01_outpost_hq_ob_vd.sql" },
    { id: "ofr", name: "Official Film Relics", host: "officialfilmrelics.com", proj: "ofr",     fn: "02_ofr_hq.sql" },
    { id: "kl",  name: "Kinky Linxxx",         host: "kinkylinxxx.com",        proj: "kl",      fn: "03_kl_hq.sql" },
    // Dev board (11/17): test links, local dev servers and builds that any Claude chat (laptop/PC) posts. Lives on Outpost; never KL.
    { id: "dev", name: "Dev & testing",        host: "laptop + PC chats",      proj: "outpost", fn: "12_dev_board.sql", noRange: true },
  ];

  // ---------- small helpers ----------
  const $ = (id) => document.getElementById(id);
  const app = $("app");
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = (n) => Number(n || 0).toLocaleString("en-US");
  const money = (c) => "$" + (Number(c || 0) / 100).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const pct = (a, b) => (b ? Math.round((a / b) * 100) + "%" : "–");
  const ago = (t) => {
    if (!t) return "";
    const s = (Date.now() - new Date(t).getTime()) / 1000;
    if (s < 60) return "just now";
    if (s < 3600) return Math.floor(s / 60) + "m ago";
    if (s < 86400) return Math.floor(s / 3600) + "h ago";
    if (s < 86400 * 7) return Math.floor(s / 86400) + "d ago";
    return new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  };
  const when = (t) => (t ? new Date(t).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "");
  const store = {
    get(k, d) { try { const v = localStorage.getItem("hq." + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem("hq." + k, JSON.stringify(v)); } catch { /* private mode */ } },
  };

  const kpi = (label, value, sub, cls) =>
    `<div class="kpi ${cls || ""}"><div class="l">${esc(label)}</div><div class="n">${value}</div>${sub ? `<div class="s">${sub}</div>` : ""}</div>`;
  const box = (title, inner, cls) => `<div class="box ${cls || ""}"><h3>${esc(title)}</h3>${inner}</div>`;
  function bars(list, label, cls) {
    if (!list || !list.length) return '<p class="empty">Nothing yet.</p>';
    const max = Math.max(...list.map((x) => x.n || 0), 1);
    return `<div class="${cls || ""}">` + list.map((x) =>
      `<div class="row"><span>${esc(label ? label(x.k) : x.k)}</span><b>${num(x.n)}</b><i style="width:${Math.max(2, ((x.n || 0) / max) * 100)}%"></i></div>`).join("") + "</div>";
  }
  function dayChart(daily, days, key) {
    const by = Object.fromEntries((daily || []).map((d) => [d.d, d]));
    const series = [];
    const n = Math.min(days, 90);
    for (let i = n - 1; i >= 0; i--) {
      const d = new Date(Date.now() - i * 864e5).toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
      series.push({ d, n: (by[d] && by[d][key || "n"]) || 0 });
    }
    const peak = Math.max(...series.map((x) => x.n), 1);
    return `<div class="chart">${series.map((x) => `<div title="${x.d}: ${x.n}" style="height:${(x.n / peak) * 100}%"></div>`).join("")}</div>
      <div class="axis"><span>${series[0].d.slice(5)}</span><span>peak ${num(peak)}/day</span><span>${series[series.length - 1].d.slice(5)}</span></div>`;
  }
  function hourChart(hours, vals) {
    if (!hours || !vals) return "";
    const peak = Math.max(...vals, 1);
    const h = (t) => new Date(t).toLocaleTimeString("en-US", { hour: "numeric", timeZone: "America/Los_Angeles" });
    return `<div class="chart">${vals.map((v, i) => `<div title="${h(hours[i])}: ${v}" style="height:${(v / peak) * 100}%"></div>`).join("")}</div>
      <div class="axis"><span>${h(hours[0])}</span><span>peak ${num(peak)}/hr</span><span>now</span></div>`;
  }
  const COUNTRY = (cc) => { try { return cc && cc !== "??" ? new Intl.DisplayNames(["en"], { type: "region" }).of(cc) : "Unknown"; } catch { return cc; } };
  const LANG = (l) => { try { return l && l !== "?" ? new Intl.DisplayNames(["en"], { type: "language" }).of(l) : "Unknown"; } catch { return l; } };
  function addr(name, a) {
    if (!a) return "";
    a = a.address || a;
    return [name, a.line1, a.line2, [a.city, a.state, a.postal_code].filter(Boolean).join(" "), a.country].filter(Boolean).join(", ");
  }

  // ---------- Supabase clients: one per project, sessions remembered on this device ----------
  const clients = {};
  function client(proj) {
    if (!clients[proj]) {
      const p = PROJECTS[proj];
      clients[proj] = window.supabase.createClient(p.url, p.key, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: "hq-auth-" + proj },
      });
    }
    return clients[proj];
  }

  // ---------- loaders (each returns the data object for its renderer) ----------
  async function rpc(sb, fn, args) {
    const { data, error } = await sb.rpc(fn, args || {});
    if (error) throw error;
    return data;
  }
  // Visitor stats (same shape on every site). Optional: if a site's tracking function isn't installed
  // yet (or fails), the tab still draws and those tiles stay "not tracked yet".
  const tr = (sb, fn, days) => sb.rpc(fn, { p_days: days }).then(({ data, error }) => (error ? null : data), () => null);
  const withTr = async (main, trp) => { const [d, t] = await Promise.all([main, trp]); d.tr = t; return d; };
  // "Track everything" (11/14): clicks, scroll, sections, form boxes, errors, time on page (hq_*activity). Optional too.
  const withAct = async (main, ap) => { const [d, a] = await Promise.all([main, ap]); d.act = a; return d; };
  const LOAD = {
    ob: (sb, days) => withAct(withTr(rpc(sb, "hq_ob", { p_days: days }), tr(sb, "hq_ob_traffic", days)), tr(sb, "hq_ob_activity", days)),
    vd: async (sb, days) => {
      const [s, o, a] = await Promise.all([rpc(sb, "vd_stats", { p_days: days }), rpc(sb, "hq_vd"),
        sb.rpc("hq_vd_activity", { p_days: days }).then(({ data, error }) => (error ? null : data), () => null)]);
      return { s, o, a };
    },
    ofr: (sb, days) => withAct(withTr(rpc(sb, "hq_ofr"), tr(sb, "hq_traffic", days)), tr(sb, "hq_activity", days)),
    kl: (sb, days) => withAct(withTr(rpc(sb, "hq_kl", { p_days: days }), tr(sb, "hq_traffic", days)), tr(sb, "hq_activity", days)),
    dev: async (sb) => ({ list: (await rpc(sb, "hq_dev")) || [] }),
  };
  const liveOf = {
    home: () => false,
    ob: (d) => d && (d.tr && d.tr.tracking_since ? d.tr.live : d.live && d.live.views && d.live.views.m5),
    vd: (d) => d && d.s && d.s.live,
    ofr: (d) => d && ((d.tr && d.tr.live) || d.checkouts_open),
    kl: (d) => d && d.traffic && d.traffic.live,
    dev: (d) => d && d.list && d.list.some((x) => Date.now() - new Date(x.at) < 864e5),   // dot = something new today
  };

  // ---------- renderers ----------
  // Every site tab reads the same way, top to bottom:
  // what needs you -> 6 tiles -> orders/recent -> visitors per day -> funnel -> "More stats" (folded away).
  function attnBox(list) {
    const on = (list || []).filter((x) => x.n > 0);
    if (!on.length) return '<p class="clear">✓ Nothing needs you right now</p>';
    return `<div class="attn"><h3>Needs you</h3>${on.map((x) => `<div class="row"><span>${esc(x.k)}</span><b>${num(x.n)}</b></div>`).join("")}</div>`;
  }
  const has = (l) => l && l.length;
  function layout(x, id) {
    const extra = [
      has(x.refs) ? box("Where they came from", bars(x.refs)) : "",
      has(x.pages) ? box("Pages", bars(x.pages, x.pageLabel)) : "",
      has(x.countries) ? box("Countries", bars(x.countries, COUNTRY)) : "",
      has(x.devices) ? box("Devices", bars(x.devices, (k) => (k ? k[0].toUpperCase() + k.slice(1) : k))) : "",
      has(x.langs) ? box("Languages", bars(x.langs, LANG)) : "",
    ].join("");
    const open = store.get("more." + id, false);
    return attnBox(x.attn)
      + `<div class="kpis">${x.kpis.join("")}</div>`
      + box(x.recentTitle, x.recent)
      + (x.highlights ? box(x.highlightsTitle, x.highlights) : "")
      + (x.chart ? box(x.chartTitle, x.chart) : "")
      + (x.funnel ? box(x.funnel.title, bars(x.funnel.list, null, "funnel") + (x.funnel.note ? `<p class="note">${x.funnel.note}</p>` : "")) : "")
      + `<details class="more" data-more="${id}"${open ? " open" : ""}><summary>More stats</summary>
          ${extra ? `<div class="grid">${extra}</div>` : ""}${x.more || ""}${x.footnote ? `<p class="note">${x.footnote}</p>` : ""}</details>`;
  }
  // The 3 visitor tiles, from a site's hq_*traffic() result.
  const visitTiles = (t, days) => [
    kpi("On the site now", num(t.live), "last 5 min", "live"),
    kpi("Visitors today", num(t.today), num(t.views_today) + " page views"),
    kpi("Visitors · " + (t.days || days) + "d", num(t.visitors), num(t.views) + " page views"),
  ];
  const qrow = (label, n, warn) => `<div class="row"><span>${esc(label)}</span><b style="${n && warn ? "color:var(--warn)" : ""}">${num(n)}</b></div>`;
  // test sign-ups from QA runs aren't real people
  const realEmail = (e) => e && !/@mailinator\.|^qa\d+@|^obscan_/i.test(e);

  const R = {};
  // Per-site "needs you" list + the one-line summary the HOME tab shows. Same numbers as the site tab.
  const SUM = {};

  // What people do on OB / OFR / KL (clicks, sections, scroll, form boxes, exits, errors).
  function actBox(a) {
    if (!a || !a.tracking_since) return "";
    const tm = a.time || {};
    const ppl = (l) => (l || []).map((x) => ({ k: x.k, n: x.p != null ? x.p : x.n }));
    return box("Top clicks · people", bars(ppl(a.clicks)))
      + `<div class="grid">`
      + box("Time on site", bars([{ k: "Under 30 sec", n: tm.u30 || 0 }, { k: "30 sec - 3 min", n: tm.m1_3 || 0 }, { k: "3 min +", n: tm.m3 || 0 }])
          + (tm.median != null ? `<p class="note">Half of visits are under ${Math.round(tm.median)} sec.</p>` : ""))
      + (has(a.sections) ? box("Sections people saw", bars(ppl(a.sections))) : "")
      + (has(a.scroll) ? box("Scroll depth", bars(a.scroll.map((x) => ({ k: "Scrolled " + x.k + "% of a page", n: x.p })))) : "")
      + (has(a.fields) ? box("Form boxes touched", bars(ppl(a.fields))) : "")
      + (has(a.picks) ? box("Menu picks", bars(a.picks)) : "")
      + (has(a.exits) ? box("Pages people left from", bars(a.exits)) : "")
      + (has(a.out) ? box("Links out", bars(a.out)) : "")
      + `</div>`
      + (has(a.errors) ? box("Site errors visitors hit", bars(a.errors)) : "");
  }

  // ---------- OB ----------
  SUM.ob = (d) => {
    const L = d.live || {}, v = L.views || {}, s = L.sales || {}, ap = d.approvals || {};
    const T = d.tr && d.tr.tracking_since ? d.tr : null;
    return { now: T ? T.live : v.m5, nowWhat: T ? "on now" : "views · last 5 min", today: T ? T.today : v.today, todayWhat: T ? "visitors today" : "page views today",
      sales: s.cents_today, salesN: s.today,
      attn: [{ k: "Approvals waiting", n: ap.pending || 0 }] };
  };
  R.ob = function (d) {
    const L = d.live || {}, v = L.views || {}, s = L.sales || {}, u = L.signups || {}, g = d.range || {}, ser = L.series || {};
    const games = ((L.plays && L.plays.games) || []).slice(0, 10).map((x) => ({ k: x.slug, n: x.plays }));
    const dev = [{ k: "mobile", n: v.mobile_today || 0 }, { k: "desktop", n: v.desktop_today || 0 }].filter((x) => x.n);
    const T = d.tr && d.tr.tracking_since ? d.tr : null;
    const subs = (d.subs_latest || []).filter((x) => realEmail(x.email));
    return layout({
      attn: SUM.ob(d).attn,
      kpis: [
        ...(T ? visitTiles(T, d.days) : [
          kpi("On the site now", num(v.m5), "page views · last 5 min", "live"),
          kpi("Page views today", num(v.today), "last hour " + num(v.h1)),
          kpi("Page views · " + d.days + "d", num(g.views))]),
        kpi("Sales today", money(s.cents_today), num(s.today) + " sold", "hot"),
        kpi("Revenue · all time", money(s.cents_total), num(s.total) + " sales · " + money(g.cents) + " in " + d.days + "d"),
        kpi("Signups", num(u.subscribers_total), "email list · +" + num(g.subs) + " in " + d.days + "d"),
      ],
      recentTitle: "Recent sales · Save Lost Angeles",
      recent: (s.latest || []).length ? s.latest.map((x) =>
        `<div class="item"><span class="t">${money(x.cents)}</span> · ${esc(x.tag || "guest")} <span class="m">· ${when(x.at)}</span></div>`).join("") : '<p class="empty">No sales yet.</p>',
      chartTitle: (T ? "Visitors per day · " : "Page views per day · ") + d.days + "d",
      chart: T ? dayChart(T.daily, d.days, "visitors") : dayChart(g.daily, d.days),
      refs: T ? T.refs : (v.top_refs || []).map((x) => ({ k: x.ref, n: x.n })),
      pages: T ? T.pages : g.pages,
      devices: T ? T.devices : dev,
      countries: T ? T.countries : null,
      langs: T ? T.langs : null,
      more: box("Views · last 24 hours", hourChart(ser.hours, ser.views))
        + `<div class="grid">
          ${box("Most played games", bars(games))}
          ${box("Latest email signups", subs.length ? subs.slice(0, 8).map((x) =>
            `<div class="item"><div class="t">${esc(x.email)}</div><div class="m">${esc(x.source || "")} · ${ago(x.at)}</div></div>`).join("") : '<p class="empty">None yet.</p>')}
          ${(d.leads || []).length ? box("Hire the Lab leads", d.leads.map((x) =>
            `<div class="item"><div class="t">${esc(x.name || "")} · ${esc(x.service || "")}</div><div class="m">${esc(x.email || "")} · ${ago(x.at)}</div></div>`).join("")) : ""}
          ${box("Accounts", qrow("Accounts", u.total) + qrow("Gamertags", u.gamertags) + qrow("Scores today", L.plays && L.plays.scores_today))}
        </div>` + actBox(d.act),
      footnote: T ? "Admin and owner pages aren't counted." : "OB counts page views (not separate visitors). Where they came from and Devices are today only.",
    }, "ob");
  };

  // ---------- VD: what people build + do ----------
  const STEPNAME = ["Started a build", "Picked a theme", "Opened the order form", "Filled in the address", "Got a shipping price", "Went to Stripe checkout"];
  const FIELD = { name: "Name", email: "Email", aName: "Name on package", aLine1: "Street", aLine2: "Apt / unit", aCity: "City", aState: "State", aZip: "ZIP", aCountry: "Country", notes: "Custom cover notes" };
  function buildsBox(a) {
    if (!a) return "";
    const builds = (a.builds || []).slice(0, 15).map((b) => {
      const stop = b.step_n < 5 ? "stopped at: " + esc(STEPNAME[b.step_n] || b.step) : "went to checkout";
      return `<div class="item"><div class="t">${esc(b.theme || "No theme yet")} · ${b.book === "slab" ? "Slab Book" : "Card Book"}${b.tier === "full" ? " · Fully Custom" : ""} · <b>$${num(b.grand)}</b></div>
        <div class="m">${esc(COUNTRY(b.country))} · ${esc(b.device || "")}${b.secs ? " · " + Math.round(b.secs / 6) / 10 + " min" : ""} · ${ago(b.at)}</div>
        <div><span class="chip ${b.step_n >= 4 ? "good" : b.step_n >= 2 ? "warn" : "dim"}">${stop}</span>${b.last_field ? `<span class="chip dim">last box: ${esc(FIELD[b.last_field] || b.last_field)}</span>` : ""}</div></div>`;
    }).join("");
    return box("Recent builds (didn't have to buy)", builds || '<p class="empty">No builds yet.</p>');
  }
  function vdMore(a) {
    if (!a) return "";
    const tm = a.time || {};
    const ppl = (l, f) => (l || []).map((x) => ({ k: f ? f(x.k) : x.k, n: x.p != null ? x.p : x.n }));
    return `<div class="grid">`
      + box("Themes picked", bars(a.themes))
      + box("Book · tier", bars(a.books, (k) => String(k).replace("slab", "Slab Book").replace("card", "Card Book").replace("std", "standard").replace("full", "Fully Custom")))
      + box("Last box before leaving the form", bars((a.stopped_at || []).map((x) => ({ k: FIELD[x.k] || x.k, n: x.n }))))
      + box("Time on site", bars([{ k: "Under 30 sec", n: tm.u30 || 0 }, { k: "30 sec - 3 min", n: tm.m1_3 || 0 }, { k: "3 min +", n: tm.m3 || 0 }])
          + (tm.median != null ? `<p class="note">Half of visits are under ${Math.round(tm.median)} sec.</p>` : ""))
      + `</div>`
      + box("Top clicks · people", bars(ppl(a.clicks)))
      + `<div class="grid">`
      + (has(a.sections) ? box("Sections people saw", bars(ppl(a.sections))) : "")
      + (has(a.scroll) ? box("Scroll depth · order page", bars(a.scroll.map((x) => ({ k: "Scrolled " + x.k + "% of the page", n: x.p })))) : "")
      + (has(a.fields) ? box("Form boxes touched", bars(ppl(a.fields, (k) => FIELD[k] || k))) : "")
      + (has(a.out) ? box("Links out", bars(a.out)) : "")
      + `</div>`
      + (has(a.errors) ? box("Site errors buyers hit", bars(a.errors)) : "");
  }
  SUM.vd = (d) => {
    const s = d.s || {}, o = d.o || {}, t = o.totals || {}, em = o.emails || {};
    return { now: s.live, nowWhat: "on now", today: s.today, todayWhat: "visitors today", sales: t.cents_today, salesN: t.today,
      attn: [{ k: "Orders to build", n: t.queued || 0 }, { k: "Custom orders waiting on details", n: t.need_specs || 0 },
        { k: "Order emails failed", n: (em.failed || 0) + (em.error || 0) }] };
  };
  R.vd = function (d) {
    const s = d.s || {}, o = d.o || {}, t = o.totals || {}, f = s.funnel || {}, em = o.emails || {}, wl = o.waitlist || {};
    const PAGES = { "/preorder.html": "Vault Deck builder", "/": "Home", "/mini.html": "Mini (coming soon)", "/wall.html": "LED Wall (coming soon)", "/terms.html": "Terms", "/privacy.html": "Privacy" };
    const order = (x) => {
      const shipped = x.status === "shipped", need = x.is_custom && !x.specs_at;
      return `<div class="item"><div class="t">${shipped ? "✓" : "#" + esc(x.pos)} · ${esc(x.name || "")} · ${esc(x.order_no)}</div>
        <div class="m">${esc(x.theme || "")}${x.tier === "FULLY CUSTOM" ? " · Fully Custom" : ""} · <b>${money(x.amount_cents)}</b> · ${esc((x.ship_zone || "").toUpperCase())} · paid ${when(x.paid_at)}</div>
        <div class="m">${esc(x.email || "")}${x.phone ? " · " + esc(x.phone) : ""}</div>
        <div class="m">${esc(addr(x.shipping && x.shipping.name, x.shipping))}</div>
        <div>${shipped ? `<span class="chip good">Shipped ${when(x.shipped_at)}${x.tracking ? " · " + esc(x.tracking) : ""}</span>` : '<span class="chip acc">In line</span>'}
        ${x.is_custom ? (need ? '<span class="chip warn">Custom · waiting on details</span>' : '<span class="chip good">Custom · details in</span>') : ""}
        ${x.has_label ? '<span class="chip good">Label bought</span>' : ""}</div></div>`;
    };
    const orders = o.orders || [];
    const failed = (em.failed || 0) + (em.error || 0);
    return layout({
      attn: SUM.vd(d).attn,
      kpis: [
        kpi("On the site now", num(s.live), "last 5 min", "live"),
        kpi("Visitors today", num(s.today)),
        kpi("Visitors · " + s.days + "d", num(s.visitors), num(s.views) + " page views"),
        kpi("Sales today", money(t.cents_today), num(t.today) + " orders", "hot"),
        kpi("Revenue · all time", money(t.cents), num(t.paid) + " orders"),
        kpi("Waitlist", num(wl.total), Object.entries(wl.by_product || {}).map(([k, n]) => esc(k) + " " + n).join(" · ")),
      ],
      recentTitle: "Orders",
      recent: orders.length ? orders.slice(0, 20).map(order).join("") : '<p class="empty">No orders yet.</p>',
      chartTitle: "Visitors per day · " + s.days + "d",
      chart: dayChart(s.daily, s.days, "visitors"),
      funnel: { title: "Builder funnel · " + s.days + "d", note: pct(f.paid || 0, f.visited || 0) + " of builder visitors paid.", list: [
        { k: "Visited the builder", n: f.visited || 0 }, { k: "Started building", n: f.built || 0 },
        { k: "Opened the order form", n: f.form || 0 }, { k: "Got a shipping price", n: f.quoted || 0 },
        { k: "Went to checkout", n: f.checkout || 0 }, { k: "Paid", n: f.paid || 0 }] },
      refs: s.refs, pages: s.pages, pageLabel: (k) => PAGES[k] || k, countries: s.countries, devices: s.devices, langs: s.langs,
      more: buildsBox(d.a) + vdMore(d.a)
        + (em.sent || em.pending || failed ? box("Order emails", qrow("Sent", em.sent) + qrow("Waiting to send", em.pending, 1) + qrow("Failed", failed, 1)
          + (o.emails_failed || []).map((x) => `<div class="item"><div class="m">${esc(x.kind)} · ${ago(x.at)} · ${esc(x.error || "")}</div></div>`).join("")) : ""),
      footnote: 'Tip: put <b>?ref=tiktok</b> or <b>?ref=whatnot</b> on links you post and they show up by name under "Where they came from".',
    }, "vd");
  };

  // ---------- OFR ----------
  SUM.ofr = (d) => {
    const s = d.sales || {}, c = d.collectors || {};
    const T = d.tr && d.tr.tracking_since ? d.tr : null;
    return { now: T ? T.live : null, nowWhat: "on now", today: T ? T.today : null, todayWhat: "visitors today", sales: s.cents_today, salesN: s.today,
      attn: [{ k: "Orders to ship", n: s.to_ship || 0 }, { k: "Failed card claims · 24h", n: c.failed_claims_24h || 0 }] };
  };
  R.ofr = function (d) {
    const s = d.sales || {}, st = d.states || {}, w = d.waitlist || {}, c = d.collectors || {}, m = d.market || {};
    const cards = d.cards || [];
    const STATE = { sold: "Sold", live: "On sale", in_checkout: "In checkout", upcoming: "Upcoming", hidden: "Hidden" };
    const sale = (x) => `<div class="item"><div class="t">#${esc(x.no)} · ${money(x.cents)} · ${esc(x.name || "")}</div>
        <div class="m">${esc(x.email || "")}${x.phone ? " · " + esc(x.phone) : ""} · ${when(x.at)}</div>
        <div class="m">${esc(addr(x.shipping && x.shipping.name, x.shipping))}</div>
        <span class="chip ${x.status === "paid" ? "warn" : /refund/.test(x.status) ? "dim" : "good"}">${x.status === "paid" ? "Paid · to ship" : esc(x.status)}</span></div>`;
    const orders = Object.entries(m.orders || {}).map(([k, n]) => `<span class="chip">${esc(k.replace(/_/g, " "))} ${n}</span>`).join("");
    const T = d.tr && d.tr.tracking_since ? d.tr : null;
    return layout({
      attn: SUM.ofr(d).attn,
      kpis: [
        ...(T ? visitTiles(T, d.days) : []),
        kpi("Sales today", money(s.cents_today), num(s.today) + " sold", "hot"),
        kpi("Revenue · all time", money(s.cents), num(s.count) + " online sales"),
        kpi("Cards sold", num(st.sold || 0) + " / " + cards.length, num(st.live || 0) + " on sale" + (d.checkouts_open ? " · " + d.checkouts_open + " in checkout" : "")),
      ],
      recentTitle: "Orders",
      recent: (d.recent || []).length ? d.recent.map(sale).join("") : '<p class="empty">No online sales yet.</p>',
      highlightsTitle: "Cards",
      highlights: `<div class="cards">${cards.map((x) => `<div class="cardno ${esc(x.state)}"><b>${esc(x.no)}</b>${STATE[x.state] || esc(x.state)}<br>${x.price ? money(x.price) : "–"}${x.waitlist ? `<br><span style="color:var(--acc)">${x.waitlist} waiting</span>` : ""}</div>`).join("")}</div>`,
      ...(T ? { chartTitle: "Visitors per day · " + d.days + "d", chart: dayChart(T.daily, d.days, "visitors"),
        refs: T.refs, pages: T.pages, countries: T.countries, devices: T.devices, langs: T.langs } : {}),
      more: box("Collectors and marketplace", qrow("Collector accounts", c.accounts) + qrow("Cards claimed by owners", c.claimed_cards)
        + qrow("Waitlist signups", w.total) + qrow("Waitlist emailed", w.notified) + qrow("Refunds", s.refunded, 1)
        + qrow("Active listings", m.listings) + qrow("Pending offers", m.offers) + (orders ? `<div style="margin-top:6px">${orders}</div>` : "")) + actBox(d.act),
      footnote: 'Tip: put <b>?ref=whatnot</b> or <b>?ref=tiktok</b> on links you post and they show up by name under "Where they came from".',
    }, "ofr");
  };

  // ---------- KL (own project, own login; never on HOME) ----------
  R.kl = function (d) {
    const s = d.stats || {}, t = d.traffic || {}, w = d.waitlist || {}, q = d.queues || {}, g = d.gate || {};
    const thr = s.launch_threshold || 50, live = s.live_creators || 0;
    const T = d.tr && d.tr.tracking_since ? d.tr : null;
    return layout({
      attn: [{ k: "Profiles to review", n: s.pending_content || 0 }, { k: "ID checks pending", n: s.id_pending || 0 }, { k: "Open reports", n: q.reports_open || 0 },
        { k: "Open issue reports", n: q.issues_open || 0 }, { k: "Collab reports", n: q.collab_reports || 0 }, { k: "Industry emails queued", n: q.pending_industry_emails || 0 }],
      kpis: [
        kpi("On the site now", num(t.live), "last 5 min", "live"),
        kpi("Visitors today", num(t.today), num(t.views_today) + " page views"),
        kpi("Visitors · " + d.days + "d", num(t.visitors), num(t.views) + " page views"),
        kpi("Verified creators", num(live) + " / " + thr, s.launched ? "launched" : "toward launch", "hot"),
        kpi("Signups", num(s.signups_total), "+" + num(s.signups_24h) + " today"),
        kpi("Fan waitlist", num(w.total), num(s.pro_creators) + " PRO creators (comped)"),
      ],
      highlightsTitle: "Toward launch",
      highlights: `<div class="prog"><i style="width:${Math.min(100, (live / thr) * 100)}%"></i></div>
        <p class="note">${num(live)} of ${thr} verified creators · ${num(s.id_submitted)} sent ID · ${num(s.founding_filled)} founding spots used · ${num(s.open_to_collab)} open to collab · ${num(s.fans)} fans</p>`,
      recentTitle: "Recent creator signups",
      recent: (d.recent_creators || []).length ? d.recent_creators.map((x) =>
        `<div class="item"><div class="t">${esc(x.name || "(no name)")}${x.handle ? " · @" + esc(x.handle) : ""}</div>
         <div><span class="chip ${x.status === "approved" ? "good" : "warn"}">${esc(x.status)}</span><span class="chip ${x.verif === "verified" ? "good" : "dim"}">ID ${esc(x.verif)}</span>${x.pro ? '<span class="chip acc">PRO</span>' : ""}<span class="chip dim">${ago(x.at)}</span></div></div>`).join("") : '<p class="empty">None yet.</p>',
      chartTitle: "Visitors per day · " + d.days + "d",
      chart: dayChart(t.daily, d.days),
      funnel: { title: "Funnel · all time", note: pct(g.passes, g.views) + " pass the age gate.", list: [
        { k: "Saw the age gate", n: g.views || 0 }, { k: "Passed the age gate", n: g.passes || 0 },
        { k: "Made an account", n: s.signups_total || 0 }, { k: "Creator profiles", n: s.profiles_total || 0 },
        { k: "Live verified creators", n: live }] },
      refs: t.refs, pages: t.pages,
      countries: T ? T.countries : null, devices: T ? T.devices : null, langs: T ? T.langs : null,
      more: box("Engagement", qrow("Saves", s.saves_total) + qrow("Link clicks out", s.link_clicks) + qrow("Fans who saved someone", s.fans_engaged)
            + qrow("Tag follows", s.tag_follows) + qrow("Tag suggestions", q.tag_suggestions) + qrow("Swipes · 7d", s.swipes_7d) + qrow("Referrals", s.referrals_total)
            + qrow("Signups · 7d", s.signups_7d) + qrow("Deleted accounts · 7d", s.deleted_7d) + qrow("Creator grants waiting for signup", q.pending_creator_grants))
        + actBox(d.act),
    }, "kl");
  };

  // ---------- Dev & testing board ----------
  // Where a link lives decides how the phone reaches it: 100.x = laptop/PC over Tailscale, 192.168.x = home Wi-Fi only.
  const isWeb = (u) => /^https?:\/\//i.test(u || "");
  function reach(u) {
    if (!isWeb(u)) return "";
    if (/^https?:\/\/100\.\d+\.\d+\.\d+|\.ts\.net\b/.test(u)) return '<span class="chip acc">Tailscale</span>';
    if (/^https?:\/\/(192\.168\.|10\.)/.test(u)) return '<span class="chip warn">home Wi-Fi only</span>';
    if (/^https?:\/\/(localhost|127\.)/.test(u)) return '<span class="chip dim">that computer only</span>';
    return '<span class="chip good">online</span>';
  }
  const machine = (x) => (/^pc\b/i.test(x.source || "") || /^[D-Z]:\\/i.test(x.url || "") ? "PC" : "laptop");
  function devItem(x) {
    const web = isWeb(x.url);
    return `<div class="item dev">
        <div class="t">${x.pinned ? "📌 " : ""}${esc(x.title)}</div>
        ${web ? `<a class="open" href="${esc(x.url)}" target="_blank" rel="noopener">Open ↗</a>`
          : x.url ? `<div class="file"><span>On the ${machine(x)}: ${esc(x.url)}</span><button class="mini ghost" data-copytext="${esc(x.url)}">Copy</button></div>` : ""}
        ${x.note ? `<div class="m">${esc(x.note)}</div>` : ""}
        <div class="dv">${reach(x.url)}${x.kind === "build" ? '<span class="chip">build</span>' : ""}<span class="chip dim">${esc(x.source || "")} · ${ago(x.at)}</span></div>
        <div class="acts"><button class="mini" data-dev="${x.id}" data-a="done">✓ Done</button><button class="mini ghost" data-dev="${x.id}" data-a="${x.pinned ? "unpin" : "pin"}">${x.pinned ? "Unpin" : "Pin"}</button></div>
      </div>`;
  }
  const WEEK = 864e5 * 7;
  R.dev = function (d) {
    const list = d.list || [];
    const pinned = list.filter((x) => x.pinned);
    const fresh = list.filter((x) => !x.pinned && Date.now() - new Date(x.at) < WEEK);
    const old = list.filter((x) => !x.pinned && Date.now() - new Date(x.at) >= WEEK);
    const local = list.some((x) => /^https?:\/\/(100\.|192\.168\.)/.test(x.url || ""));
    return (pinned.length ? box("Pinned", pinned.map(devItem).join("")) : "")
      + box("New this week", fresh.length ? fresh.map(devItem).join("") : '<p class="empty">Nothing new. Any chat on the laptop or PC can send things here.</p>')
      + (old.length ? `<details class="more" data-more="devold"${store.get("more.devold", false) ? " open" : ""}><summary>Older · ${old.length}</summary>
          ${box("Older than a week", old.map(devItem).join("") + `<button class="ghost wide" id="devClearOld">Mark all ${old.length} older as done</button>`)}</details>` : "")
      + `<details class="more" data-more="devadd"${store.get("more.devadd", false) ? " open" : ""}><summary>Add a link or note</summary>
          ${box("Add", `<form class="cform" id="devf">
            <input id="dvT" placeholder="Title (e.g. GridFit build 2)" maxlength="120" required>
            <input id="dvU" placeholder="Link (optional)" inputmode="url" autocapitalize="off" maxlength="500">
            <input id="dvN" placeholder="Note (optional)" maxlength="1000">
            <button>Add</button><p class="note warn" id="dvE"></p></form>`)}</details>`
      + (local ? `<details class="more" data-more="devhelp"${store.get("more.devhelp", false) ? " open" : ""}><summary>Links won't open?</summary>
          ${box("Opening laptop / PC links on your phone", `<p class="note"><span class="chip acc">Tailscale</span> links open from anywhere once the Tailscale app on your phone is signed in as deadshift187 and switched on. The laptop or PC has to be on, with that chat's server running.</p>
          <p class="note"><span class="chip warn">home Wi-Fi only</span> links only work on the house Wi-Fi.</p>
          <p class="note">"On the PC / laptop" items are files: open them at that computer.</p>`)}</details>` : "");
  };
  function copyText(txt, btn) {
    const done = () => { const o = btn.textContent; btn.textContent = "Copied!"; setTimeout(() => (btn.textContent = o), 1500); };
    if (navigator.clipboard) navigator.clipboard.writeText(txt).then(done, () => prompt("Copy this:", txt)); else prompt("Copy this:", txt);
  }
  function bindDev(sb) {
    const refresh = () => { delete cache.dev; show(true); };
    app.querySelectorAll("[data-dev]").forEach((b) => (b.onclick = async () => {
      b.disabled = true;
      const { error } = await sb.rpc("hq_dev_set", { p_id: +b.dataset.dev, p_action: b.dataset.a });
      if (error) { b.disabled = false; return alert(error.message); }
      const it = b.closest(".item"); if (it && b.dataset.a === "done") it.remove();
      refresh();
    }));
    const clr = $("devClearOld");
    if (clr) clr.onclick = async () => {
      const old = (cache.dev.list || []).filter((x) => !x.pinned && Date.now() - new Date(x.at) >= WEEK);
      if (!confirm("Mark " + old.length + " older items as done? They disappear from this list.")) return;
      clr.disabled = true;
      await Promise.all(old.map((x) => sb.rpc("hq_dev_set", { p_id: x.id, p_action: "done" })));
      refresh();
    };
    const f = $("devf");
    if (f) f.onsubmit = async (e) => {
      e.preventDefault();
      const { error } = await sb.rpc("hq_dev_add", { p_title: $("dvT").value.trim(), p_url: $("dvU").value.trim(), p_note: $("dvN").value.trim() });
      if (error) { $("dvE").textContent = error.message; return; }
      f.reset(); refresh();
    };
  }
  SUM.dev = (d) => {
    const list = d.list || [];
    return { fresh: list.filter((x) => Date.now() - new Date(x.at) < 864e5).length, pinned: list.filter((x) => x.pinned), total: list.length };
  };

  // ---------- HOME: every site at a glance (OB, VD, OFR + Dev). KL stays on its own tab, never mixed in. ----------
  const HOME_SITES = ["ob", "vd", "ofr"];
  R.home = function (h) {
    const card = (id) => {
      const t = TABS.find((x) => x.id === id), d = h[id];
      if (!d || d.signin) return `<button class="sitecard" data-go="${id}"><div class="sn">${esc(t.name)}</div><div class="m">Not signed in · tap to sign in</div></button>`;
      if (d.err) return `<button class="sitecard" data-go="${id}"><div class="sn">${esc(t.name)}</div><div class="m warn">Couldn't load · tap to open</div></button>`;
      const s = SUM[id](d), on = s.attn.filter((x) => x.n > 0);
      return `<button class="sitecard${on.length ? " need" : ""}" data-go="${id}">
          <div class="sn">${esc(t.name)}<span class="go">›</span></div>
          <div class="nums">
            <div><b class="${s.now ? "live" : ""}">${s.now == null ? "–" : num(s.now)}</b><span>${s.nowWhat}</span></div>
            <div><b>${s.today == null ? "–" : num(s.today)}</b><span>${s.todayWhat}</span></div>
            <div><b class="${s.sales ? "hot" : ""}">${money(s.sales)}</b><span>sales today${s.salesN ? " · " + s.salesN : ""}</span></div>
          </div>
          ${on.length ? `<div class="needs">${on.map((x) => `<span class="chip warn">${esc(x.k)} · ${num(x.n)}</span>`).join("")}</div>` : ""}
        </button>`;
    };
    const dv = h.dev, ds = dv && !dv.signin && !dv.err ? SUM.dev(dv) : null;
    const need = HOME_SITES.reduce((a, id) => a + (h[id] && !h[id].signin && !h[id].err ? SUM[id](h[id]).attn.filter((x) => x.n > 0).length : 0), 0);
    const loaded = HOME_SITES.some((id) => h[id] && !h[id].signin && !h[id].err);
    return (loaded && !need ? '<p class="clear">✓ Nothing needs you right now</p>' : "")
      + HOME_SITES.map(card).join("")
      + `<button class="sitecard" data-go="dev"><div class="sn">Dev &amp; testing<span class="go">›</span></div>
          <div class="m">${ds ? (ds.fresh ? `<b>${ds.fresh} new today</b> · ` : "") + `${ds.total} things to test` : "Tap to open"}</div>
          ${ds && ds.pinned.length ? `<div class="needs">${ds.pinned.map((x) => `<span class="chip acc">📌 ${esc(x.title)}</span>`).join("")}</div>` : ""}</button>
        <button class="sitecard" data-go="kl"><div class="sn">Kinky Linxxx<span class="go">›</span></div><div class="m">Separate login · open the KL tab</div></button>`;
  };
  async function loadHome() {
    const out = {};
    const sess = {};
    for (const p of ["outpost", "ofr"]) sess[p] = (await client(p).auth.getSession()).data.session;
    await Promise.all([...HOME_SITES, "dev"].map(async (id) => {
      const t = TABS.find((x) => x.id === id);
      if (!sess[t.proj]) { out[id] = { signin: true }; return; }
      try {
        const d = await LOAD[id](client(t.proj), days);
        d.days = d.days || days; cache[id] = d; stamps[id] = new Date(); out[id] = d;
      } catch (e) { out[id] = cache[id] || { err: String((e && e.message) || e) }; }
    }));
    return out;
  }

  // don't redraw under the owner while they're typing in a form
  function formBusy() {
    const a = document.activeElement;
    if (a && a.closest && a.closest(".cform")) return true;
    return [...document.querySelectorAll(".cform input")].some((i) => i.value.trim());
  }

  // ---------- state + views ----------
  let active = store.get("tab", "home");
  if (!TABS.some((t) => t.id === active)) active = "home";
  let days = store.get("days", 30);
  const cache = {};       // last data per tab (memory only)
  const stamps = {};
  let busy = false;

  function drawTabs() {
    $("tabs").innerHTML = TABS.map((t) =>
      `<button role="tab" data-id="${t.id}" class="${t.id === active ? "on" : ""}" aria-selected="${t.id === active}" aria-label="${esc(t.name)}">${t.label || t.id.toUpperCase()}${liveOf[t.id](cache[t.id]) ? '<span class="dot"></span>' : ""}</button>`).join("");
    $("tabs").querySelectorAll("button").forEach((b) => (b.onclick = () => switchTab(b.dataset.id)));
  }

  function setStamp(msg, err) {
    const el = $("stamp");
    el.className = "stamp" + (err ? " err" : "");
    el.textContent = msg;
  }

  function stampFor(id) {
    const t = stamps[id];
    if (!t) return "";
    return "Updated " + t.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" }) + " · auto every 30s";
  }

  function switchTab(id) {
    if (id === active) return;
    active = id;
    store.set("tab", id);
    window.scrollTo(0, 0);
    show();
  }

  function tabInfo() { return TABS.find((t) => t.id === active); }

  async function show(quiet) {
    const t = tabInfo();
    document.body.dataset.tab = t.id;
    $("site").textContent = t.name;
    $("range").style.visibility = t.noRange ? "hidden" : "visible";
    $("range").value = String(days);
    drawTabs();
    if (t.id === "home") {
      if (cache.home && !quiet) { paint(t, cache.home, null); setStamp(stampFor("home")); }
      else if (!quiet) app.innerHTML = '<div class="loading">Loading…</div>';
      return load(t, null, quiet);
    }
    const sb = client(t.proj);
    const { data: { session } } = await sb.auth.getSession();
    if (t.id !== active) return;
    if (!session) { setStamp(""); return loginView(t); }
    if (cache[t.id] && !quiet) { paint(t, cache[t.id], session); setStamp(stampFor(t.id)); }
    else if (!quiet) app.innerHTML = '<div class="loading">Loading…</div>';
    await load(t, session, quiet);
  }

  async function load(t, session, quiet) {
    if (busy) return;
    busy = true;
    $("refresh").disabled = true;
    try {
      const data = t.id === "home" ? await loadHome() : await LOAD[t.id](client(t.proj), days);
      if (t.id !== active) return;
      data.days = data.days || days;
      cache[t.id] = data;
      stamps[t.id] = new Date();
      const y = window.scrollY;
      paint(t, data, session);
      if (quiet) window.scrollTo(0, y);
      setStamp(stampFor(t.id));
      drawTabs();
    } catch (e) {
      if (t.id !== active) return;
      const msg = String((e && e.message) || e);
      if (e && (e.code === "42501" || /not allowed|admins only/i.test(msg))) {
        app.innerHTML = `<div class="login"><h2>Not an owner login</h2><p class="note warn">${esc(session.user.email)} isn't an owner on ${esc(t.name)}.</p><button id="so">Sign out</button></div>`;
        $("so").onclick = () => signOut(t);
      } else if (e && (e.code === "PGRST202" || /could not find the function/i.test(msg))) {
        app.innerHTML = `<div class="login"><h2>Stats not installed yet</h2><p class="note warn">${esc(t.name)} needs its owner-stats SQL (${esc(t.fn)}) run once in Supabase.</p></div>`;
      } else if (cache[t.id]) {
        setStamp("Couldn't refresh (" + msg.slice(0, 80) + "). Showing " + stampFor(t.id).replace(" · auto every 30s", "").toLowerCase() + ".", true);
      } else {
        app.innerHTML = `<p class="note warn">Couldn't load: ${esc(msg)}</p>`;
      }
    } finally {
      busy = false;
      $("refresh").disabled = false;
    }
  }

  function paint(t, data, session) {
    app.innerHTML = R[t.id](data) + (t.proj ? `<div class="foot"><span>${esc(session ? session.user.email : "")} · ${esc(t.host)}</span><button class="ghost" id="so">Sign out</button></div>` : "");
    if ($("so")) $("so").onclick = () => signOut(t);
    app.querySelectorAll("[data-go]").forEach((b) => (b.onclick = () => switchTab(b.dataset.go)));
    app.querySelectorAll("details[data-more]").forEach((el) => el.addEventListener("toggle", () => store.set("more." + el.dataset.more, el.open)));
    app.querySelectorAll("[data-copytext]").forEach((b) => (b.onclick = () => copyText(b.dataset.copytext, b)));
    if (t.id === "dev" && session && session.user.email !== "preview") bindDev(client(t.proj));
  }

  async function signOut(t) {
    if (!confirm("Sign out of " + (t.proj === "outpost" ? "OB + VD" : t.name) + " on this phone?")) return;
    await client(t.proj).auth.signOut({ scope: "local" });
    TABS.filter((x) => x.proj === t.proj).forEach((x) => { delete cache[x.id]; delete stamps[x.id]; });
    delete cache.home;
    show();
  }

  // ---------- login (Saint types his own password; nothing is stored by this app except Supabase's session token) ----------
  let captchaToken = null;
  function loginView(t, err, info) {
    const shared = t.proj === "outpost" ? '<p class="note">One login covers both OB and VD.</p>' : "";
    const ofrNew = t.proj === "ofr" ? '<p class="note">Use the same email and password as your OB login. First time, it sets up your Film Relics login with them.</p>' : "";
    app.innerHTML = `<form class="login" id="lf" autocomplete="on">
        <h2>${esc(t.name)}</h2>
        <p class="note">Sign in with your ${esc(t.host)} owner login. You stay signed in on this phone.</p>${shared}
        <input id="em" type="email" placeholder="Email" autocomplete="username" inputmode="email" required>
        <input id="pw" type="password" placeholder="Password" autocomplete="current-password" required>
        ${PROJECTS[t.proj].turnstile ? '<div id="cap"></div>' : ""}
        <button id="go">Sign in</button>
        ${ofrNew}
        <p class="note warn">${esc(err || "")}</p><p class="note">${esc(info || "")}</p>
      </form>`;
    captchaToken = null;
    if (PROJECTS[t.proj].turnstile) mountCaptcha(PROJECTS[t.proj].turnstile);
    $("lf").onsubmit = async (e) => {
      e.preventDefault();
      if (PROJECTS[t.proj].turnstile && !captchaToken) return loginMsg("One sec, finish the security check first.");
      $("go").disabled = true;
      const opts = captchaToken ? { captchaToken } : undefined;
      const email = $("em").value.trim(), password = $("pw").value;
      const { error } = await client(t.proj).auth.signInWithPassword({ email, password, options: opts });
      if (error && t.proj === "ofr" && /invalid login credentials/i.test(error.message)) {
        // first time on OFR: make the Film Relics login with the same email + password
        const { error: e2 } = await client(t.proj).auth.signUp({ email, password });
        if (e2) return loginView(t, e2.message);
        return loginView(t, "", "Film Relics login made with your OB email and password. Owner access switches on in a minute; then tap Sign in again.");
      }
      if (error) return loginView(t, /not confirmed/i.test(error.message) ? "Almost there. Owner access is still switching on; try again in a minute." : error.message);
      show();
    };
    if (t.proj === "ofr") client("outpost").auth.getSession().then(({ data }) => { if (data.session && $("em") && !$("em").value) $("em").value = data.session.user.email; });
  }
  function loginMsg(m) { const n = app.querySelector(".note.warn"); if (n) n.textContent = m; }
  function mountCaptcha(sitekey) {
    const render = () => {
      if (!window.turnstile || !$("cap")) return;
      window.turnstile.render("#cap", { sitekey, theme: "dark", callback: (tok) => { captchaToken = tok; }, "expired-callback": () => { captchaToken = null; },
        "error-callback": () => loginMsg("The security check couldn't load on this address yet.") });
    };
    if (window.turnstile) return render();
    if (!document.getElementById("ts")) {
      const s = document.createElement("script");
      s.id = "ts"; s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"; s.async = true; s.onload = render;
      document.head.appendChild(s);
    } else document.getElementById("ts").addEventListener("load", render);
  }

  // ---------- controls + auto refresh ----------
  $("refresh").onclick = () => show(false).then(() => {});
  $("range").onchange = (e) => {
    days = +e.target.value;
    store.set("days", days);
    TABS.forEach((t) => { if (!t.noRange) delete cache[t.id]; });
    show();
  };
  setInterval(() => { if (document.visibilityState === "visible" && !document.getElementById("lf") && !formBusy()) show(true); }, 30000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && !document.getElementById("lf")) {
      const last = stamps[active];
      if (!last || Date.now() - last.getTime() > 15000) show(true);
    }
  });
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});

  // preview hook: draws a tab from given data (used only to screenshot local previews)
  window.HQ = { paint(id, data) { active = id; document.body.dataset.tab = id; $("site").textContent = tabInfo().name; $("range").style.visibility = tabInfo().noRange ? "hidden" : "visible"; drawTabs(); cache[id] = data; stamps[id] = new Date(); paint(tabInfo(), data, { user: { email: "preview" } }); setStamp(stampFor(id)); } };

  show();
})();
