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
      const [s, o, c] = await Promise.all([rpc(sb, "vd_stats", { p_days: days }), rpc(sb, "hq_vd"),
        sb.rpc("hq_vd_codes").then(({ data, error }) => (error ? null : data), () => null)]);
      const a = await sb.rpc("hq_vd_activity", { p_days: days }).then(({ data, error }) => (error ? null : data), () => null);
      return { s, o, c, a };
    },
    ofr: (sb, days) => withAct(withTr(rpc(sb, "hq_ofr"), tr(sb, "hq_traffic", days)), tr(sb, "hq_activity", days)),
    kl: (sb, days) => withAct(withTr(rpc(sb, "hq_kl", { p_days: days }), tr(sb, "hq_traffic", days)), tr(sb, "hq_activity", days)),
    dev: async (sb) => ({ list: (await rpc(sb, "hq_dev")) || [] }),
  };
  const liveOf = {
    ob: (d) => d && (d.tr && d.tr.tracking_since ? d.tr.live : d.live && d.live.views && d.live.views.m5),
    vd: (d) => d && d.s && d.s.live,
    ofr: (d) => d && ((d.tr && d.tr.live) || d.checkouts_open),
    kl: (d) => d && d.traffic && d.traffic.live,
    dev: (d) => d && d.list && d.list.some((x) => Date.now() - new Date(x.at) < 864e5),   // dot = something new today
  };

  // ---------- renderers ----------
  // Every tab returns the SAME shape, drawn by one layout, so all 4 sites read alike:
  // 8 tiles (same order) -> this site's highlights -> visitors per day -> funnel -> recent -> 5 breakdowns.
  const OFF = "not tracked on this site yet";
  const off = (label) => kpi(label, "–", OFF, "off");
  const offBox = (title) => box(title, `<p class="empty">${OFF}</p>`, "offbox");
  function layout(x) {
    return `<div class="kpis">${x.kpis.join("")}</div>
      ${x.top || ""}
      ${x.highlights ? box(x.highlightsTitle || "This site", x.highlights) : ""}
      ${x.chart ? box(x.chartTitle, x.chart) : offBox("Visitors per day")}
      ${x.funnel ? box(x.funnel.title, bars(x.funnel.list, null, "funnel") + (x.funnel.note ? `<p class="note">${x.funnel.note}</p>` : "")) : offBox("Funnel")}
      ${box(x.recentTitle, x.recent)}
      <div class="grid">
        ${x.refs ? box("Where they came from", bars(x.refs)) : offBox("Where they came from")}
        ${x.pages ? box("Pages", bars(x.pages, x.pageLabel)) : offBox("Pages")}
        ${x.countries ? box("Countries", bars(x.countries, COUNTRY)) : offBox("Countries")}
        ${x.devices ? box("Devices", bars(x.devices, (k) => (k ? k[0].toUpperCase() + k.slice(1) : k))) : offBox("Devices")}
        ${x.langs ? box("Languages", bars(x.langs, LANG)) : offBox("Languages")}
      </div>
      ${x.more || ""}
      ${x.footnote ? `<p class="note">${x.footnote}</p>` : ""}`;
  }
  // The 4 visitor tiles, from a site's hq_*traffic() result.
  const since = (t) => (t.tracking_since && Date.now() - new Date(t.tracking_since) < 864e5 * t.days ? "counting since " + when(t.tracking_since) : "");
  const visitTiles = (t) => [
    kpi("On the site now", num(t.live), "visitors · last 5 min", "live"),
    kpi("Visitors today", num(t.today), num(t.views_today) + " page views"),
    kpi("Visitors · " + t.days + "d", num(t.visitors), since(t)),
    kpi("Page views · " + t.days + "d", num(t.views)),
  ];
  const qrow = (label, n, warn) => `<div class="row"><span>${esc(label)}</span><b style="${n && warn ? "color:var(--warn)" : ""}">${num(n)}</b></div>`;
  const attn = (n, what) => kpi("Needs attention", num(n), what, n ? "warn" : "");

  const R = {};

  // What people do on OB / OFR / KL (same keys as VD's activity, without VD's builder parts).
  function actBox(a) {
    if (!a) return "";
    if (!a.tracking_since) return box("What people do on the site", '<p class="empty">Click tracking is on. Nothing recorded yet.</p>');
    const tm = a.time || {};
    const ppl = (l) => (l || []).map((x) => ({ k: x.k, n: x.p != null ? x.p : x.n }));
    return box("Top clicks · people · since " + when(a.tracking_since), bars(ppl(a.clicks)))
      + `<div class="grid">`
      + box("Time on site", bars([{ k: "Under 30 sec", n: tm.u30 || 0 }, { k: "30 sec - 3 min", n: tm.m1_3 || 0 }, { k: "3 min +", n: tm.m3 || 0 }])
          + (tm.median != null ? `<p class="note">Half of visits are under ${Math.round(tm.median)} sec.</p>` : ""))
      + box("Sections people saw", bars(ppl(a.sections)))
      + box("Scroll depth", bars((a.scroll || []).map((x) => ({ k: "Scrolled " + x.k + "% of a page", n: x.p }))))
      + box("Form boxes touched", bars(ppl(a.fields)))
      + box("Menu picks", bars(a.picks))
      + box("Pages people left from", bars(a.exits))
      + box("Links out", bars(a.out))
      + `</div>`
      + ((a.errors || []).length ? box("Site errors visitors hit", bars(a.errors)) : "");
  }

  R.ob = function (d) {
    const L = d.live || {}, v = L.views || {}, s = L.sales || {}, u = L.signups || {}, g = d.range || {}, ser = L.series || {};
    const ap = d.approvals || {}, b = L.bounty || {};
    const games = ((L.plays && L.plays.games) || []).slice(0, 10).map((x) => ({ k: x.slug, n: x.plays }));
    const need = (ap.pending || 0) + (b.pending_claims || 0);
    const dev = [{ k: "mobile", n: v.mobile_today || 0 }, { k: "desktop", n: v.desktop_today || 0 }].filter((x) => x.n);
    const T = d.tr && d.tr.tracking_since ? d.tr : null;
    return layout({
      kpis: [
        ...(T ? visitTiles(T) : [
        kpi("On the site now", num(v.m5), "page views · last 5 min", "live"),
        kpi("Visitors today", "–", num(v.today) + " page views today · OB counts views only", "off"),
        kpi("Visitors · " + d.days + "d", "–", "OB counts page views only", "off"),
        kpi("Page views · " + d.days + "d", num(g.views), "last hour " + num(v.h1))]),
        kpi("Sales today", money(s.cents_today), num(s.today) + " sold", "hot"),
        kpi("Revenue · all time", money(s.cents_total), num(s.total) + " sales · " + money(g.cents) + " in " + d.days + "d"),
        kpi("Signups", num(u.subscribers_total), "email list · +" + num(g.subs) + " in " + d.days + "d · " + num(u.total) + " accounts"),
        attn(need, `${num(ap.pending || 0)} approvals · ${num(b.pending_claims || 0)} bounty claims`),
      ],
      highlightsTitle: "Views · last 24 hours",
      highlights: hourChart(ser.hours, ser.views),
      chartTitle: (T ? "Visitors per day · " : "Page views per day · ") + d.days + "d",
      chart: T ? dayChart(T.daily, d.days, "visitors") : dayChart(g.daily, d.days),
      funnel: { title: "Funnel · today", list: [
        { k: "Page views", n: v.today || 0 }, { k: "Save Lost Angeles page views", n: v.sla_page_today || 0 },
        { k: "New accounts", n: u.today || 0 }, { k: "Bought", n: s.today || 0 }] },
      recentTitle: "Recent orders",
      recent: (s.latest || []).length ? s.latest.map((x) =>
        `<div class="item"><span class="t">${money(x.cents)}</span> · ${esc(x.tag || "guest")} <span class="m">· Save Lost Angeles · ${when(x.at)}</span></div>`).join("") : '<p class="empty">No sales yet.</p>',
      refs: T ? T.refs : (v.top_refs || []).length ? v.top_refs.map((x) => ({ k: x.ref, n: x.n })) : [],
      pages: T ? T.pages : g.pages,
      devices: T ? T.devices : dev,
      countries: T && T.countries.length ? T.countries : null,
      langs: T && T.langs.length ? T.langs : null,
      more: `<div class="grid">
          ${box("Most played", bars(games))}
          ${box("Latest email signups", (d.subs_latest || []).length ? d.subs_latest.map((x) =>
            `<div class="item"><div class="t">${esc(x.email)}</div><div class="m">${esc(x.source || "")} · ${ago(x.at)}</div></div>`).join("") : '<p class="empty">None yet.</p>')}
          ${box("Hire the Lab leads", (d.leads || []).length ? d.leads.map((x) =>
            `<div class="item"><div class="t">${esc(x.name || "")} · ${esc(x.service || "")}</div><div class="m">${esc(x.email || "")} · ${ago(x.at)}</div></div>`).join("") : '<p class="empty">No leads yet.</p>')}
          ${box("More", qrow("Accounts", u.total) + qrow("Gamertags", u.gamertags) + qrow("Bounty entries", b.entries) + qrow("Scores today", L.plays && L.plays.scores_today) + qrow("Linked devices", d.devices) + qrow("Approvals approved / building", (ap.approved || 0) + (ap.building || 0)))}
        </div>` + actBox(d.act),
      footnote: T ? "Admin and owner pages aren't counted. Countries and languages start from when visitor tracking went on."
        : "Where they came from and Devices are today only. Admin visits aren't counted.",
    });
  };

  // ---------- Vault Decks codes (11/14): give a person a friend code, make promo codes, hand out free decks ----------
  const SITE = "https://vaultdeckstcg.com";
  let lastMade = null;      // the code just made (stays on screen through auto refresh)
  let codeMode = "ref";
  const offTxt = (c) => (c.cents_off ? money(c.cents_off) + " off" : c.pct_off + "% off");
  const shareMsg = (c) => c.kind === "referral"
    ? `Your Vault Decks code is ${c.code}. Friends get ${offTxt(c)} their Vault Deck with it, and every 5 orders with your code = a free Vault Deck for you.\nShare this link: ${SITE}/preorder.html?code=${c.code}\nCheck your progress: ${SITE}/rewards.html?code=${c.code}`
    : c.kind === "reward"
    ? `You earned a free Vault Deck! Your code is ${c.code} (${money(c.cents_off)} off, one use). Build yours here: ${SITE}/preorder.html?code=${c.code}\nYou only pay shipping, tax and any extras you add.`
    : `Use code ${c.code} for ${offTxt(c)} your Vault Deck: ${SITE}/preorder.html?code=${c.code}`;
  // ---------- VD: what people build + do (vd_builds + site_actions, tracked from 11/14) ----------
  const STEPNAME = ["Started a build", "Picked a theme", "Opened the order form", "Filled in the address", "Got a shipping price", "Went to Stripe checkout"];
  const FIELD = { name: "Name", email: "Email", aName: "Name on package", aLine1: "Street", aLine2: "Apt / unit", aCity: "City", aState: "State", aZip: "ZIP", aCountry: "Country", notes: "Custom cover notes", code: "Code box" };
  function activityBox(a) {
    if (!a) return box("What people build", '<p class="empty">Builds tracking not loaded.</p>');
    const steps = (a.steps || []).map((x) => ({ k: STEPNAME[x.n] || "Step " + x.n, n: x.c }));
    const builds = (a.builds || []).slice(0, 25).map((b) => {
      const stop = b.step_n < 5 ? "got as far as: " + esc(STEPNAME[b.step_n] || b.step) : "went to checkout";
      return `<div class="item"><div class="t">${esc(b.theme || "No theme yet")} · ${b.book === "slab" ? "Slab Book" : "Card Book"}${b.tier === "full" ? " · Fully Custom" : ""} · <b>$${num(b.grand)}</b></div>
        <div class="m">${num(b.pages)} pages${b.slabs ? " · " + b.slabs + " slab" : ""}${b.pt100 ? " · " + b.pt100 + " x100pt" : ""}${b.colors ? " · " + b.colors + " color upgrades" : ""}${b.custom ? " · custom cover" : ""}${b.ship != null ? " · ship $" + b.ship : ""}</div>
        <div class="m">${esc(COUNTRY(b.country))} · ${esc(b.device || "")}${b.secs ? " · " + Math.round(b.secs / 6) / 10 + " min" : ""} · ${ago(b.at)}</div>
        <div><span class="chip ${b.step_n >= 4 ? "good" : b.step_n >= 2 ? "warn" : "dim"}">${stop}</span>${b.last_field ? `<span class="chip dim">last box: ${esc(FIELD[b.last_field] || b.last_field)}</span>` : ""}</div></div>`;
    }).join("");
    const tm = a.time || {};
    const scroll = (a.scroll || []).map((x) => ({ k: "Scrolled " + x.k + "% of the page", n: x.p }));
    const ppl = (l, f) => (l || []).map((x) => ({ k: f ? f(x.k) : x.k, n: x.p != null ? x.p : x.n }));
    return box("How far builders get · since 11/14", bars(steps, null, "funnel"))
      + box("Recent builds", builds || '<p class="empty">No builds yet.</p>')
      + `<div class="grid">`
      + box("Themes picked", bars(a.themes))
      + box("Book · tier", bars(a.books, (k) => String(k).replace("slab", "Slab Book").replace("card", "Card Book").replace("std", "standard").replace("full", "Fully Custom")))
      + box("Last box before leaving the form", bars((a.stopped_at || []).map((x) => ({ k: FIELD[x.k] || x.k, n: x.n }))))
      + box("Time on site", bars([{ k: "Under 30 sec", n: tm.u30 || 0 }, { k: "30 sec - 3 min", n: tm.m1_3 || 0 }, { k: "3 min +", n: tm.m3 || 0 }])
          + (tm.median != null ? `<p class="note">Half of visits are under ${Math.round(tm.median)} sec.</p>` : ""))
      + `</div>`
      + box("Top clicks (people)", bars(ppl(a.clicks)))
      + `<div class="grid">`
      + box("Sections people saw", bars(ppl(a.sections)))
      + box("Scroll depth · order page", bars(scroll))
      + box("Form boxes touched", bars(ppl(a.fields, (k) => FIELD[k] || k)))
      + box("Links out", bars(a.out))
      + `</div>`
      + ((a.errors || []).length ? box("Site errors buyers hit", bars(a.errors)) : "");
  }

  function codesBox(cd) {
    if (!cd) return box("Codes & rewards", '<p class="note warn">Codes aren\'t switched on in the database yet.</p>');
    const goal = (cd.cfg && cd.cfg.goal) || 5, ref$ = ((cd.cfg && cd.cfg.ref_cents) || 2500) / 100;
    const codes = cd.codes || [];
    const ready = codes.filter((c) => c.kind === "referral" && c.stats && c.stats.ready > 0);
    const made = lastMade ? `<div class="made"><div class="m">${lastMade.kind === "reward" ? "Free-deck code for " + esc(lastMade.owner_name || "") : lastMade.kind === "referral" ? "Code for " + esc(lastMade.owner_name || "") : "Promo code"} · ${esc(offTxt(lastMade))}</div>
        <div class="big">${esc(lastMade.code)}</div><button data-share="${esc(lastMade.code)}">Send it to them</button><button class="ghost" data-copy="${esc(lastMade.code)}">Copy message</button></div>` : "";
    const item = (c) => {
      const st = c.stats || {};
      const dead = !c.active || (c.expires_at && new Date(c.expires_at) < new Date()) || (c.max_uses && st.uses >= c.max_uses);
      let line2 = "", chips = "";
      if (c.kind === "referral") {
        line2 = esc(c.owner_name || "") + (c.owner_email ? " · " + esc(c.owner_email) : "");
        chips = `<span class="chip acc">${st.ready > 0 ? goal : st.toward_next || 0}/${goal} toward free deck</span><span class="chip dim">${num(st.credits)} credits · ${num(st.rewards_given)} free given</span>`
          + (st.ready > 0 ? `<button class="mini warnb" data-reward="${esc(c.code)}">Free deck ready · make code</button>` : "");
      } else if (c.kind === "reward") {
        line2 = "Free Vault Deck for " + esc(c.owner_name || "") + " (from " + esc(c.parent_code) + ")";
        chips = st.uses ? '<span class="chip good">Used</span>' : '<span class="chip warn">Not used yet</span>';
      } else {
        line2 = (c.max_uses ? num(st.uses) + " of " + num(c.max_uses) + " used" : num(st.uses) + " used") + (c.expires_at ? " · ends " + new Date(new Date(c.expires_at) - 1).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "");
      }
      return `<div class="item${dead ? " off" : ""}"><div class="t">${esc(c.code)} · ${esc(offTxt(c))}${dead ? ' <span class="chip dim">off</span>' : ""}</div>
        <div class="m">${line2}${st.discount_cents ? " · " + money(st.discount_cents) + " given in discounts" : ""}</div>
        <div>${chips}<button class="mini ghost" data-copy="${esc(c.code)}">Copy message</button>${c.kind !== "reward" ? `<button class="mini ghost" data-active="${esc(c.code)}" data-on="${c.active ? 0 : 1}">${c.active ? "Turn off" : "Turn on"}</button>` : ""}</div></div>`;
    };
    const refs = codes.filter((c) => c.kind === "referral"), promos = codes.filter((c) => c.kind === "promo"), rewards = codes.filter((c) => c.kind === "reward");
    const recent = (cd.recent || []).slice(0, 8).map((u) => `<div class="item"><div class="m"><b>${esc(u.code)}</b> · ${esc(u.order_no || "")} · −${money(u.discount_cents)} · ${esc(u.buyer_email || "")}${u.credited ? ' · <span class="chip good">+1 credit</span>' : ""} · ${ago(u.created_at)}</div></div>`).join("");
    return box("Codes & rewards", `
      ${ready.length ? `<p class="note warn"><b>${ready.length} free Vault Deck${ready.length > 1 ? "s" : ""} earned.</b> Tap "Free deck ready" below to make their code.</p>` : ""}
      ${made}
      <div class="seg"><button data-mode="ref" class="${codeMode === "ref" ? "on" : ""}">Give someone a code</button><button data-mode="promo" class="${codeMode === "promo" ? "on" : ""}">Make a promo code</button></div>
      <form class="cform" id="cfRef" ${codeMode === "ref" ? "" : "hidden"}>
        <input id="crName" placeholder="Their name or @handle" autocomplete="off" required>
        <input id="crEmail" type="email" placeholder="Their email (optional)" autocomplete="off" inputmode="email">
        <div class="two"><label>Friends get $<input id="crOff" type="number" min="1" max="999" value="${ref$}" inputmode="numeric"> off</label>
          <input id="crCode" placeholder="Code (optional)" autocomplete="off" autocapitalize="characters"></div>
        <button>Make their code</button>
        <p class="note">Every paid order with their code = 1 credit. ${goal} credits = a free Vault Deck. Add their email so their own orders don't count.</p>
      </form>
      <form class="cform" id="cfPromo" ${codeMode === "promo" ? "" : "hidden"}>
        <input id="cpCode" placeholder="Code like HOLIDAY20 (or blank)" autocomplete="off" autocapitalize="characters">
        <div class="two"><input id="cpAmt" type="number" min="1" max="999" placeholder="Amount" inputmode="numeric" required>
          <select id="cpType"><option value="usd">$ off</option><option value="pct">% off</option></select></div>
        <div class="two"><input id="cpMax" type="number" min="1" placeholder="Max uses" inputmode="numeric">
          <label class="dt">Ends <input id="cpEnd" type="date"></label></div>
        <button>Make promo code</button>
      </form>
      <p class="note warn" id="cErr"></p>
      ${refs.length ? `<h4>Friend codes · ${refs.length}</h4>` + refs.map(item).join("") : ""}
      ${promos.length ? `<h4>Promo codes · ${promos.length}</h4>` + promos.map(item).join("") : ""}
      ${rewards.length ? `<h4>Free-deck codes · ${rewards.length}</h4>` + rewards.map(item).join("") : ""}
      ${recent ? `<h4>Last orders with a code</h4>` + recent : ""}
      ${!codes.length ? '<p class="empty">No codes yet. Make the first one above.</p>' : ""}`, "codes");
  }
  function codeBusy() {
    const a = document.activeElement;
    if (a && a.closest && a.closest(".cform")) return true;
    return [...document.querySelectorAll(".cform input:not([type=number]):not([type=date])")].some((i) => i.value.trim());
  }
  function bindCodes(sb, cd) {
    const err = (m) => { const e = $("cErr"); if (e) e.textContent = m || ""; };
    const byCode = (k) => ((cd && cd.codes) || []).find((c) => c.code === k) || (lastMade && lastMade.code === k ? lastMade : null);
    const refresh = () => { delete cache.vd; show(true); };
    app.querySelectorAll("[data-mode]").forEach((b) => (b.onclick = () => {
      codeMode = b.dataset.mode; app.querySelectorAll("[data-mode]").forEach((x) => x.classList.toggle("on", x === b));
      $("cfRef").hidden = codeMode !== "ref"; $("cfPromo").hidden = codeMode !== "promo"; err(""); }));
    const save = async (args, btn) => {
      btn.disabled = true; err("");
      const { data, error } = await sb.rpc("hq_vd_code_save", args);
      btn.disabled = false;
      if (error) return err(error.message);
      lastMade = { code: data.code, kind: args.p_kind, owner_name: args.p_owner_name, cents_off: args.p_cents_off, pct_off: args.p_pct_off };
      app.querySelectorAll(".cform input").forEach((i) => { if (i.id !== "crOff") i.value = ""; });
      refresh();
    };
    const fr = $("cfRef"), fp = $("cfPromo");
    if (fr) fr.onsubmit = (e) => { e.preventDefault();
      const off = Math.round(+$("crOff").value * 100);
      if (!(off >= 100)) return err("Set how many dollars off friends get.");
      save({ p_kind: "referral", p_code: $("crCode").value.trim() || null, p_owner_name: $("crName").value.trim(), p_owner_email: $("crEmail").value.trim() || null, p_cents_off: off, p_pct_off: null }, fr.querySelector("button")); };
    if (fp) fp.onsubmit = (e) => { e.preventDefault();
      const amt = +$("cpAmt").value, pct = $("cpType").value === "pct";
      if (!(amt > 0) || (pct && amt > 100)) return err(pct ? "Percent off is 1 to 100." : "Set how many dollars off.");
      save({ p_kind: "promo", p_code: $("cpCode").value.trim() || null, p_cents_off: pct ? null : Math.round(amt * 100), p_pct_off: pct ? Math.round(amt) : null,
        p_max_uses: +$("cpMax").value > 0 ? Math.round(+$("cpMax").value) : null, p_expires: $("cpEnd").value || null }, fp.querySelector("button")); };
    const copy = (txt, btn) => {
      const done = () => { const o = btn.textContent; btn.textContent = "Copied!"; setTimeout(() => (btn.textContent = o), 1500); };
      if (navigator.clipboard) navigator.clipboard.writeText(txt).then(done, () => prompt("Copy this:", txt)); else prompt("Copy this:", txt);
    };
    app.querySelectorAll("[data-copy]").forEach((b) => (b.onclick = () => { const c = byCode(b.dataset.copy); if (c) copy(shareMsg(c), b); }));
    app.querySelectorAll("[data-share]").forEach((b) => (b.onclick = () => { const c = byCode(b.dataset.share); if (!c) return;
      if (navigator.share) navigator.share({ text: shareMsg(c) }).catch(() => {}); else copy(shareMsg(c), b); }));
    app.querySelectorAll("[data-active]").forEach((b) => (b.onclick = async () => {
      if (b.dataset.on === "0" && !confirm("Turn off " + b.dataset.active + "? Nobody can use it until you turn it back on.")) return;
      b.disabled = true;
      const { error } = await sb.rpc("hq_vd_code_active", { p_code: b.dataset.active, p_active: b.dataset.on === "1" });
      if (error) { b.disabled = false; return err(error.message); }
      refresh(); }));
    app.querySelectorAll("[data-reward]").forEach((b) => (b.onclick = async () => {
      const ref = byCode(b.dataset.reward);
      if (!confirm("Make a one-time free Vault Deck code for " + ((ref && ref.owner_name) || b.dataset.reward) + "? This uses " + ((cd.cfg && cd.cfg.goal) || 5) + " of their credits.")) return;
      b.disabled = true;
      const { data, error } = await sb.rpc("hq_vd_code_reward", { p_code: b.dataset.reward });
      if (error) { b.disabled = false; return err(error.message); }
      lastMade = { code: data.code, kind: "reward", owner_name: ref && ref.owner_name, cents_off: data.cents_off };
      window.scrollTo(0, 0); refresh(); }));
  }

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
        ${x.has_label ? '<span class="chip good">Label bought</span>' : ""}${x.ship_cents ? `<span class="chip dim">ship paid ${money(+x.ship_cents)}</span>` : ""}</div></div>`;
    };
    const orders = o.orders || [];
    const failed = (em.failed || 0) + (em.error || 0);
    const rewardsReady = ((d.c && d.c.codes) || []).filter((c) => c.kind === "referral" && c.stats && c.stats.ready > 0).length;
    const need = (t.need_specs || 0) + failed + rewardsReady;
    return layout({
      top: codesBox(d.c),
      kpis: [
        kpi("On the site now", num(s.live), "visitors · last 5 min", "live"),
        kpi("Visitors today", num(s.today)),
        kpi("Visitors · " + s.days + "d", num(s.visitors)),
        kpi("Page views · " + s.days + "d", num(s.views)),
        kpi("Sales today", money(t.cents_today), num(t.today) + " orders", "hot"),
        kpi("Revenue · all time", money(t.cents), num(t.paid) + " orders · " + num(f.paid) + " in " + s.days + "d"),
        kpi("Signups", num(wl.total), "waitlist" + (Object.keys(wl.by_product || {}).length ? " · " + Object.entries(wl.by_product).map(([k, n]) => esc(k) + " " + n).join(" · ") : "")),
        attn(need, `${num(t.need_specs || 0)} custom waiting on details · ${num(failed)} emails failed${rewardsReady ? " · " + rewardsReady + " free deck" + (rewardsReady > 1 ? "s" : "") + " to give" : ""}`),
      ],
      highlightsTitle: "Build queue and emails",
      highlights: qrow("In line to build", t.queued) + qrow("Shipped", t.shipped) + qrow("Custom waiting on details", t.need_specs, 1)
        + qrow("Emails waiting to send", em.pending, 1) + qrow("Emails sent", em.sent) + qrow("Emails failed", failed, 1)
        + ((em.pending || 0) > 0 ? `<p class="note warn">If "waiting to send" keeps growing, the email service isn't connected.</p>` : "")
        + (o.emails_failed || []).map((x) => `<div class="item"><div class="m">${esc(x.kind)} · ${ago(x.at)} · ${esc(x.error || "")}</div></div>`).join(""),
      chartTitle: "Visitors per day · " + s.days + "d",
      chart: dayChart(s.daily, s.days, "visitors"),
      funnel: { title: "Funnel · " + s.days + "d", note: pct(f.paid || 0, f.visited || 0) + " of builder visitors paid.", list: [
        { k: "Visited the builder", n: f.visited || 0 }, { k: "Started building", n: f.built || 0 },
        { k: "Opened the checkout form", n: f.form || 0 }, { k: "Got a shipping price", n: f.quoted || 0 },
        { k: "Went to checkout", n: f.checkout || 0 }, { k: "Paid", n: f.paid || 0 }] },
      recentTitle: "Recent orders",
      recent: orders.length ? orders.slice(0, 20).map(order).join("") : '<p class="empty">No orders yet.</p>',
      refs: s.refs, pages: s.pages, pageLabel: (k) => PAGES[k] || k, countries: s.countries, devices: s.devices, langs: s.langs,
      more: activityBox(d.a),
      footnote: 'Tip: put <b>?ref=tiktok</b> or <b>?ref=whatnot</b> on links you post and they show up by name under "Where they came from".',
    });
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
    const need = (s.to_ship || 0) + (c.failed_claims_24h || 0);
    const T = d.tr && d.tr.tracking_since ? d.tr : null;
    return layout({
      kpis: [
        ...(T ? visitTiles(T) : [off("On the site now"), off("Visitors today"), off("Visitors · range"), off("Page views · range")]),
        kpi("Sales today", money(s.cents_today), num(s.today) + " sold", "hot"),
        kpi("Revenue · all time", money(s.cents), num(s.count) + " online · " + num(st.sold || 0) + "/" + cards.length + " cards sold"),
        kpi("Signups", num(w.total), "waitlist · +" + num(w.today) + " today · " + num(c.accounts) + " collector accounts"),
        attn(need, `${num(s.to_ship || 0)} to ship · ${num(c.failed_claims_24h || 0)} failed claims`),
      ],
      highlightsTitle: "Cards · " + num(st.live || 0) + " on sale · " + num(d.checkouts_open || 0) + " in checkout",
      highlights: `<div class="cards">${cards.map((x) => `<div class="cardno ${esc(x.state)}"><b>${esc(x.no)}</b>${STATE[x.state] || esc(x.state)}<br>${x.price ? money(x.price) : "–"}${x.waitlist ? `<br><span style="color:var(--acc)">${x.waitlist} waiting</span>` : ""}</div>`).join("")}</div>`,
      funnel: { title: "Funnel · all time", list: [
        { k: "Cards on sale now", n: st.live || 0 }, { k: "Waitlist signups", n: w.total || 0 },
        { k: "In checkout now", n: d.checkouts_open || 0 }, { k: "Sold", n: st.sold || 0 }, { k: "Claimed by owner", n: c.claimed_cards || 0 }] },
      recentTitle: "Recent orders",
      recent: (d.recent || []).length ? d.recent.map(sale).join("") : '<p class="empty">No online sales yet.</p>',
      ...(T ? { chartTitle: "Visitors per day · " + d.days + "d", chart: dayChart(T.daily, d.days, "visitors"),
        refs: T.refs, pages: T.pages, countries: T.countries, devices: T.devices, langs: T.langs } : {}),
      more: box("Collectors and marketplace", qrow("Collector accounts", c.accounts) + qrow("Signups today", c.signups_today) + qrow("Cards claimed", c.claimed_cards)
        + qrow("Failed card claims · 24h", c.failed_claims_24h, 1) + qrow("Waitlist emailed", w.notified) + qrow("Refunds", s.refunded, 1)
        + qrow("Active listings", m.listings) + qrow("Pending offers", m.offers) + (orders ? `<div style="margin-top:6px">${orders}</div>` : "")) + actBox(d.act),
      footnote: T ? 'Tip: put <b>?ref=whatnot</b> or <b>?ref=tiktok</b> on links you post and they show up by name under "Where they came from".'
        : "Film Relics' visitor counter is ready and switches on with the site's next update.",
    });
  };

  R.kl = function (d) {
    const s = d.stats || {}, t = d.traffic || {}, w = d.waitlist || {}, q = d.queues || {}, g = d.gate || {};
    const thr = s.launch_threshold || 50, live = s.live_creators || 0;
    const need = (q.reports_open || 0) + (q.issues_open || 0) + (q.collab_reports || 0) + (s.id_pending || 0) + (s.pending_content || 0);
    const T = d.tr && d.tr.tracking_since ? d.tr : null;
    return layout({
      kpis: [
        kpi("On the site now", num(t.live), "visitors · last 5 min", "live"),
        kpi("Visitors today", num(t.today), num(t.views_today) + " views"),
        kpi("Visitors · " + d.days + "d", num(t.visitors)),
        kpi("Page views · " + d.days + "d", num(t.views)),
        kpi("Sales today", "–", "no payments on KL yet", "off"),
        kpi("Revenue · all time", "–", num(s.pro_creators) + " PRO creators (comped)", "off"),
        kpi("Signups", num(s.signups_total), "+" + num(s.signups_24h) + " today · " + num(w.total) + " on fan waitlist"),
        attn(need, `${num(s.pending_content)} to review · ${num(s.id_pending)} ID · ${num(q.reports_open)} reports`),
      ],
      highlightsTitle: "Verified creators toward launch",
      highlights: `<div class="n" style="font-size:28px;font-weight:800">${num(live)} <span style="font-size:16px;color:var(--dim)">/ ${thr}</span>
          ${s.launched ? '<span class="chip good" style="vertical-align:middle">Launched</span>' : '<span class="chip warn" style="vertical-align:middle">Pre-launch</span>'}</div>
        <div class="prog"><i style="width:${Math.min(100, (live / thr) * 100)}%"></i></div>
        <p class="note">${num(s.id_submitted)} sent ID · ${num(s.founding_filled)} founding spots used · ${num(s.open_to_collab)} open to collab · ${num(s.fans)} fans</p>`,
      chartTitle: "Visitors per day · " + d.days + "d",
      chart: dayChart(t.daily, d.days),
      funnel: { title: "Funnel · all time", note: pct(g.passes, g.views) + " pass the age gate.", list: [
        { k: "Saw the age gate", n: g.views || 0 }, { k: "Passed the age gate", n: g.passes || 0 },
        { k: "Made an account", n: s.signups_total || 0 }, { k: "Creator profiles", n: s.profiles_total || 0 },
        { k: "Live verified creators", n: live }] },
      recentTitle: "Recent signups · creators",
      recent: (d.recent_creators || []).length ? d.recent_creators.map((x) =>
        `<div class="item"><div class="t">${esc(x.name || "(no name)")}${x.handle ? " · @" + esc(x.handle) : ""}</div>
         <div><span class="chip ${x.status === "approved" ? "good" : "warn"}">${esc(x.status)}</span><span class="chip ${x.verif === "verified" ? "good" : "dim"}">ID ${esc(x.verif)}</span>${x.pro ? '<span class="chip acc">PRO</span>' : ""}<span class="chip dim">${ago(x.at)}</span></div></div>`).join("") : '<p class="empty">None yet.</p>',
      refs: t.refs, pages: t.pages,
      countries: T ? T.countries : null, devices: T ? T.devices : null, langs: T ? T.langs : null,
      more: `<div class="grid">
          ${box("Needs attention", qrow("Profiles to review", s.pending_content, 1) + qrow("ID checks pending", s.id_pending, 1) + qrow("Open reports", q.reports_open, 1)
            + qrow("Open issue reports", q.issues_open, 1) + qrow("Collab reports", q.collab_reports, 1) + qrow("Tag suggestions", q.tag_suggestions)
            + qrow("Creator grants waiting for signup", q.pending_creator_grants) + qrow("Industry emails queued", q.pending_industry_emails, 1))}
          ${box("Engagement", qrow("Saves", s.saves_total) + qrow("Link clicks out", s.link_clicks) + qrow("Fans who saved someone", s.fans_engaged)
            + qrow("Tag follows", s.tag_follows) + qrow("Swipes · 7d", s.swipes_7d) + qrow("Referrals", s.referrals_total)
            + qrow("Signups · 7d (prev 7d)", s.signups_7d) + qrow("Deleted accounts · 7d", s.deleted_7d))}
        </div>` + actBox(d.act),
    });
  };

  // ---------- Dev & testing board ----------
  // Where a link lives decides how the phone reaches it: 100.x = laptop/PC over Tailscale, 192.168.x = home Wi-Fi only.
  function reach(u) {
    if (!u) return "";
    if (/^https?:\/\/100\.\d+\.\d+\.\d+|\.ts\.net\b/.test(u)) return '<span class="chip acc">Tailscale</span>';
    if (/^https?:\/\/(192\.168\.|10\.)/.test(u)) return '<span class="chip warn">home Wi-Fi only</span>';
    if (/^https?:\/\/(localhost|127\.)/.test(u)) return '<span class="chip dim">this computer only</span>';
    return '<span class="chip good">online</span>';
  }
  R.dev = function (d) {
    const list = d.list || [];
    const local = list.some((x) => /^https?:\/\/(100\.|192\.168\.)/.test(x.url || ""));
    const items = list.map((x) => `<div class="item dev">
        <div class="t">${x.pinned ? "📌 " : ""}${esc(x.title)}</div>
        ${x.url ? `<a class="open" href="${esc(x.url)}" target="_blank" rel="noopener">Open ${esc(x.url.replace(/^https?:\/\//, "").slice(0, 60))}</a>` : ""}
        ${x.note ? `<div class="m">${esc(x.note)}</div>` : ""}
        <div>${reach(x.url)}<span class="chip dim">${esc(x.source || "")} · ${ago(x.at)}</span></div>
        <div><button class="mini ghost" data-dev="${x.id}" data-a="${x.pinned ? "unpin" : "pin"}">${x.pinned ? "Unpin" : "Pin"}</button><button class="mini ghost" data-dev="${x.id}" data-a="done">Done · hide</button></div>
      </div>`).join("");
    return box("Things to test", items || '<p class="empty">Nothing posted yet. Any chat on the laptop or PC can send links here.</p>')
      + (local ? box("Opening laptop / PC links on your phone", `<p class="note"><b>Anywhere:</b> install the Tailscale app on your phone and sign in as deadshift187 (same as the laptop). Links marked <span class="chip acc">Tailscale</span> then open from anywhere, as long as that computer is on.</p>
          <p class="note"><b>At home:</b> links marked <span class="chip warn">home Wi-Fi only</span> work when the phone is on the house Wi-Fi.</p>
          <p class="note">Nothing here is public; these addresses only work on your own devices.</p>`) : "")
      + box("Add a link or note", `<form class="cform" id="devf">
          <input id="dvT" placeholder="Title (e.g. GridFit build 2)" maxlength="120" required>
          <input id="dvU" placeholder="Link (optional)" inputmode="url" autocapitalize="off" maxlength="500">
          <input id="dvN" placeholder="Note (optional)" maxlength="1000">
          <button>Add</button><p class="note warn" id="dvE"></p></form>`);
  };
  function bindDev(sb) {
    const refresh = () => { delete cache.dev; show(true); };
    app.querySelectorAll("[data-dev]").forEach((b) => (b.onclick = async () => {
      b.disabled = true;
      const { error } = await sb.rpc("hq_dev_set", { p_id: +b.dataset.dev, p_action: b.dataset.a });
      if (error) { b.disabled = false; return alert(error.message); }
      refresh();
    }));
    const f = $("devf");
    if (f) f.onsubmit = async (e) => {
      e.preventDefault();
      const { error } = await sb.rpc("hq_dev_add", { p_title: $("dvT").value.trim(), p_url: $("dvU").value.trim(), p_note: $("dvN").value.trim() });
      if (error) { $("dvE").textContent = error.message; return; }
      f.reset(); refresh();
    };
  }

  // ---------- state + views ----------
  let active = store.get("tab", "ob");
  if (!TABS.some((t) => t.id === active)) active = "ob";
  let days = store.get("days", 30);
  const cache = {};       // last data per tab (memory only)
  const stamps = {};
  let busy = false;

  function drawTabs() {
    $("tabs").innerHTML = TABS.map((t) =>
      `<button role="tab" data-id="${t.id}" class="${t.id === active ? "on" : ""}" aria-selected="${t.id === active}" aria-label="${esc(t.name)}">${t.id.toUpperCase()}${liveOf[t.id](cache[t.id]) ? '<span class="dot"></span>' : ""}</button>`).join("");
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
      const sb = client(t.proj);
      const data = await LOAD[t.id](sb, days);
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
    app.innerHTML = R[t.id](data) + `<div class="foot"><span>${esc(session ? session.user.email : "")} · ${esc(t.host)}</span><button class="ghost" id="so">Sign out</button></div>`;
    $("so").onclick = () => signOut(t);
    if (t.id === "vd" && session && session.user.email !== "preview") bindCodes(client(t.proj), data.c);
    if (t.id === "dev" && session && session.user.email !== "preview") bindDev(client(t.proj));
  }

  async function signOut(t) {
    if (!confirm("Sign out of " + (t.proj === "outpost" ? "OB + VD" : t.name) + " on this phone?")) return;
    await client(t.proj).auth.signOut({ scope: "local" });
    TABS.filter((x) => x.proj === t.proj).forEach((x) => { delete cache[x.id]; delete stamps[x.id]; });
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
  setInterval(() => { if (document.visibilityState === "visible" && !document.getElementById("lf") && !codeBusy()) show(true); }, 30000);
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
