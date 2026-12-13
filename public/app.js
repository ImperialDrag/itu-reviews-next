/* ITU Reviews: frontend.
   This file runs in the browser. It draws the pages and talks to the backend through
   the JSON API at /api/. It never touches the database directly. */

const main = document.getElementById("main");
const state = { me: null, admin: null, cfg: { semesters: [], domain: "itu.edu.pk", reasons: {} } };

const CRIT = {
  workload:    { label: "Workload",         hint: "1 light, 5 heavy" },
  grading:     { label: "Grading fairness", hint: "1 unfair, 5 fair" },
  clarity:     { label: "Clarity",          hint: "1 confusing, 5 clear" },
  lab_support: { label: "Lab support",      hint: "1 weak, 5 strong" },
};

const STATUS_LABEL = { pending: "awaiting approval", rejected: "not approved", hidden: "hidden", removed: "removed" };

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

async function api(path, method = "GET", body) {
  const res = await fetch("/api" + path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = {};
  try { data = await res.json(); } catch (_) { /* empty body */ }
  if (!res.ok) throw Object.assign(new Error(data.error || "Something went wrong. Try again."), { status: res.status });
  return data;
}

function flash(msg, bad = false) {
  const box = document.getElementById("flash");
  box.innerHTML = `<div class="${bad ? "bad" : ""}">${esc(msg)}</div>`;
  clearTimeout(flash.t);
  flash.t = setTimeout(() => (box.innerHTML = ""), 4500);
}

/* ---------- reusable pieces ---------- */
function mini(s) {
  if (!s.count) return `<span class="mini empty">No reviews</span>`;
  const bars = Object.keys(CRIT).map((k) => `<i style="--v:${s[k]};--c:var(--c-${k})" title="${CRIT[k].label} ${s[k].toFixed(1)}"></i>`).join("");
  return `<span class="mini" aria-label="Average ratings">${bars}</span>`;
}

function gauges(s) {
  if (!s.count) return `<p class="muted">No reviews yet. Be the first to add one.</p>`;
  return `<dl class="gauges">${Object.keys(CRIT).map((k) => `
    <div style="--c:var(--c-${k})"><dt>${CRIT[k].label}<small>${CRIT[k].hint}</small></dt>
    <dd><span class="bar"><i style="width:${(s[k] / 5) * 100}%"></i></span><b>${s[k].toFixed(1)}</b></dd></div>`).join("")}</dl>`;
}

function trendChart(points) {
  if (points.length < 2) return `<p class="muted">The trend appears once there are reviews from two or more semesters.</p>`;
  const W = 640, H = 230, P = { l: 30, r: 14, t: 12, b: 34 };
  const x = (i) => P.l + (i * (W - P.l - P.r)) / (points.length - 1);
  const y = (v) => P.t + ((5 - v) * (H - P.t - P.b)) / 4;
  const dashes = { workload: "", grading: "8 4", clarity: "2 3", lab_support: "12 3 2 3" };
  let svg = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Average ratings by semester" width="100%" style="min-width:420px">`;
  for (let v = 1; v <= 5; v++) {
    svg += `<line x1="${P.l}" x2="${W - P.r}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${P.l - 8}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
  }
  points.forEach((p, i) => { svg += `<text x="${x(i)}" y="${H - 12}" text-anchor="middle">${esc(p.semester)}</text>`; });
  Object.keys(CRIT).forEach((k) => {
    const pts = points.map((p, i) => `${x(i)},${y(p[k])}`).join(" ");
    svg += `<polyline points="${pts}" fill="none" stroke="var(--c-${k})" stroke-width="2.5" stroke-dasharray="${dashes[k]}"/>`;
    points.forEach((p, i) => { svg += `<circle cx="${x(i)}" cy="${y(p[k])}" r="3.5" fill="var(--c-${k})"><title>${CRIT[k].label}, ${esc(p.semester)}: ${p[k].toFixed(1)} (${plural(p.count, "review")})</title></circle>`; });
  });
  svg += `</svg>`;
  const legend = Object.keys(CRIT).map((k) => `<span class="${{ grading: "dash", clarity: "dot", lab_support: "dash" }[k] || ""}" style="--c:var(--c-${k})">${CRIT[k].label}</span>`).join("");
  return `<div class="chart-wrap">${svg}</div><div class="legend">${legend}</div>`;
}

function reviewCard(r, opts = {}) {
  const chips = Object.keys(CRIT).map((k) => `<span class="chip" style="--c:var(--c-${k})">${CRIT[k].label} ${r[k]}/5</span>`).join("");
  const canReport = state.me && !r.mine && r.status === "visible" && !opts.noReport;
  const reasons = Object.entries(state.cfg.reasons).map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join("");
  return `<article class="review" data-id="${r.id}">
    <div class="meta"><strong>${esc(r.professor)}</strong><span>${esc(r.semester)}</span><span>${esc(r.date)}</span>
      ${r.sample ? `<span class="badge">sample</span>` : ""}${r.status !== "visible" ? `<span class="badge ${r.status === "pending" ? "" : "bad"}">${esc(STATUS_LABEL[r.status] || r.status)}</span>` : ""}</div>
    <div class="chips">${chips}</div>
    <p>${esc(r.comment)}</p>
    ${r.note ? `<p class="noteline">Moderator note: ${esc(r.note)}</p>` : ""}
    <div class="actions">
      ${canReport ? `<button class="btn ghost sm" data-act="toggle-report">Report</button>` : ""}
      ${opts.mine ? `<a class="btn ghost sm" href="#/edit/${r.id}">${r.status === "rejected" ? "Edit and resubmit" : "Edit"}</a><button class="btn danger sm" data-act="delete" data-id="${r.id}">Delete</button>` : ""}
    </div>
    ${canReport ? `<div class="reportbox"><label>Reason<select class="r-reason">${reasons}</select></label>
      <label>Details (optional)<textarea class="r-details" rows="2" maxlength="500"></textarea></label>
      <button class="btn sm" data-act="send-report" data-id="${r.id}">Send report</button></div>` : ""}
  </article>`;
}

/* ---------- navigation ---------- */
function renderNav() {
  const nav = document.getElementById("nav");
  const onAdmin = location.hash.startsWith("#/admin");
  document.body.classList.toggle("admin", onAdmin);
  if (onAdmin) {
    nav.innerHTML = state.admin
      ? `<span class="who">Admin: ${esc(state.admin.email)}</span><a href="#/">View public site</a><button id="alogout">Log out</button>`
      : `<a href="#/">Back to main site</a>`;
    const ao = document.getElementById("alogout");
    if (ao) ao.onclick = async () => { await api("/admin/logout", "POST"); state.admin = null; location.hash = "#/admin-login"; flash("Admin logged out."); };
    return;
  }
  const m = state.me;
  const browse = `<a href="#/">Menu</a><a href="#/courses">Courses</a><a href="#/professors">Professors</a>`;
  nav.innerHTML = m
    ? `${browse}<a href="#/mine">My reviews</a><span class="who">${esc(m.email)}</span><button id="logout">Log out</button>`
    : `${browse}<a href="#/login">Log in</a><a href="#/register">Create account</a>`;
  const lo = document.getElementById("logout");
  if (lo) lo.onclick = async () => { await api("/logout", "POST"); state.me = null; renderNav(); location.hash = "#/"; flash("Logged out."); };
}

/* ---------- views ---------- */
/* ---------- list helpers ---------- */
const LEVELS = [1, 2, 3, 4];
const KINDS = ["Theory", "Lab", "Project"];
const SORTS = {
  code: "Course code",
  top: "Highest rated",
  reviews: "Most reviewed",
  light: "Lightest workload",
};

function hashParams() { return new URLSearchParams(location.hash.split("?")[1] || ""); }
function setHashParams(p) {
  const qs = p.toString();
  history.replaceState(null, "", location.hash.split("?")[0] + (qs ? "?" + qs : "")); // keeps filters in the link without reloading
}

const courseRow = (c, href) => `<a class="row" href="${href}"><span class="code">${esc(c.code)}</span>
  <span class="title">${esc(c.title)}${c.kind !== "Theory" ? `<span class="badge">${c.kind}</span>` : ""}${c.sample ? `<span class="badge">sample</span>` : ""}</span>
  ${mini(c.stats)}<span class="count">${plural(c.stats.count, "review")}</span></a>`;
const profRow = (p) => `<a class="row prof" href="#/professor/${p.id}"><span class="title">${esc(p.name)}${p.sample ? `<span class="badge">sample</span>` : ""}</span>
  ${mini(p.stats)}<span class="count">${plural(p.stats.count, "review")}</span></a>`;

function sortItems(items, sort, nameOf) {
  const byName = (a, b) => nameOf(a).localeCompare(nameOf(b), undefined, { numeric: true });
  const rated = (x) => x.stats.count > 0;
  const list = [...items];
  if (sort === "top") list.sort((a, b) => (rated(b) - rated(a)) || ((b.stats.overall || 0) - (a.stats.overall || 0)) || byName(a, b));
  else if (sort === "reviews") list.sort((a, b) => (b.stats.count - a.stats.count) || byName(a, b));
  else if (sort === "light") list.sort((a, b) => (rated(b) - rated(a)) || ((a.stats.workload || 9) - (b.stats.workload || 9)) || byName(a, b));
  else list.sort(byName);
  return list;
}

/* ---------- main menu ---------- */
async function menuView() {
  const sum = await api("/summary").catch(() => ({ courses: 0, professors: 0, reviews: 0 }));
  const me = state.me;
  const tile = (href, title, text, cls = "") => `<a class="tile ${cls}" href="${href}"><strong>${title}</strong><span>${text}</span></a>`;
  main.innerHTML = `<section class="hero"><h1>Check a course before you register.</h1>
    <p>Honest, anonymous reviews of ITU courses and professors, written by verified students.</p>
    <form id="hs" class="searchform"><input id="q" class="search" type="search" placeholder="Search courses or professors" aria-label="Search">
      <button class="btn" type="submit">Search</button></form></section>
    <div class="stats"><div><b>${sum.courses}</b> courses</div><div><b>${sum.professors}</b> professors</div><div><b>${sum.reviews}</b> reviews</div></div>

    <h2>Main menu</h2>
    <div class="tiles">
      ${tile("#/courses", "Browse courses", "Every course with ratings. Filter by year or type.", "primary")}
      ${tile("#/professors", "Browse professors", "See how each professor is rated across their courses.", "primary")}
      ${tile("#/courses?sort=top", "Top rated courses", "The best-reviewed courses first.")}
      ${tile("#/courses?sort=light", "Lightest workload", "Courses students found least demanding.")}
      ${me ? tile("#/courses?write=1", "Write a review", "Pick a course and share your experience.") : tile("#/register", "Create an account", "Use your ITU email to start reviewing.")}
      ${me ? tile("#/mine", "My reviews", "Edit or delete what you have posted.") : tile("#/login", "Log in", "Already registered? Pick up where you left off.")}
    </div>

    <h2>Browse by year</h2>
    <div class="tiles compact">${LEVELS.map((n) => tile(`#/courses?level=${n}`, `Year ${n}`, `${n}00-level courses`)).join("")}</div>

    <h2>Browse by type</h2>
    <div class="tiles compact">${tile("#/courses?kind=Theory", "Theory", "Lecture-based courses")}${tile("#/courses?kind=Lab", "Labs", "Laboratory courses")}${tile("#/courses?kind=Project", "Projects", "Final year projects")}</div>

    <h2>How it works</h2>
    <ol class="steps"><li><strong>Find</strong> a course or professor and read the ratings.</li>
      <li><strong>Review</strong> it with four ratings and a short comment, once you have verified your ITU email.</li>
      <li><strong>Get approved.</strong> A moderator checks every review before it appears. Other students never see who wrote it.</li></ol>`;
  document.getElementById("hs").onsubmit = (e) => {
    e.preventDefault();
    const q = document.getElementById("q").value.trim();
    location.hash = q ? `#/search?q=${encodeURIComponent(q)}` : "#/courses";
  };
}

/* ---------- courses: filter by year and type, sort ---------- */
async function coursesView() {
  const p = hashParams();
  const f = { q: p.get("q") || "", level: p.get("level") || "", kind: p.get("kind") || "", sort: SORTS[p.get("sort")] ? p.get("sort") : "code" };
  const writing = p.get("write") === "1";
  if (writing && !state.me) return needLogin();
  const all = await api("/courses");
  main.innerHTML = `<p class="crumb"><a href="#/">Main menu</a> / Courses</p>
    <h1>${writing ? "Choose a course to review" : "Courses"}</h1>
    <input id="cq" class="search" type="search" placeholder="Filter by code or title" aria-label="Filter courses" value="${esc(f.q)}">
    <div id="fbar"></div><p id="ccount" class="muted small"></p><div id="clist"></div>`;

  const chips = (group, label, options, current) => `<div class="chipgroup" role="group" aria-label="${label}"><span class="chiplabel">${label}</span>
    ${options.map(([v, t]) => `<button type="button" class="chipbtn" data-g="${group}" data-v="${v}" aria-pressed="${String(current) === String(v)}">${t}</button>`).join("")}</div>`;

  function draw() {
    document.getElementById("fbar").innerHTML = `<div class="filters">
      ${chips("level", "Year", [["", "All"], ...LEVELS.map((n) => [n, `Year ${n}`])], f.level)}
      ${chips("kind", "Type", [["", "All"], ...KINDS.map((k) => [k, k])], f.kind)}
      <label class="sortbox">Sort by <select id="csort">${Object.entries(SORTS).map(([v, t]) => `<option value="${v}" ${f.sort === v ? "selected" : ""}>${t}</option>`).join("")}</select></label></div>`;
    const q = f.q.toLowerCase();
    let items = all.filter((c) => (!q || c.code.toLowerCase().includes(q) || c.title.toLowerCase().includes(q))
      && (!f.level || String(c.level) === String(f.level)) && (!f.kind || c.kind === f.kind));
    items = sortItems(items, f.sort, (c) => c.code);
    document.getElementById("ccount").textContent = `${plural(items.length, "course")} shown`;
    const href = (c) => (writing ? `#/write/${c.id}` : `#/course/${c.id}`);
    let html = "";
    if (!items.length) html = `<p class="muted">No courses match these filters. <a href="#/courses">Clear filters</a></p>`;
    else if (f.sort === "code") {
      // Group by year so the list reads like the degree plan
      for (const lv of [...LEVELS, null]) {
        const group = items.filter((c) => c.level === lv);
        if (group.length) html += `<h2 class="grouphead">${lv ? `Year ${lv}` : "Other"} <small>${plural(group.length, "course")}</small></h2><div class="list">${group.map((c) => courseRow(c, href(c))).join("")}</div>`;
      }
    } else html = `<div class="list">${items.map((c) => courseRow(c, href(c))).join("")}</div>`;
    document.getElementById("clist").innerHTML = html;
  }
  const sync = () => {
    const np = new URLSearchParams();
    if (f.q) np.set("q", f.q);
    if (f.level) np.set("level", f.level);
    if (f.kind) np.set("kind", f.kind);
    if (f.sort !== "code") np.set("sort", f.sort);
    if (writing) np.set("write", "1");
    setHashParams(np);
  };
  document.getElementById("cq").addEventListener("input", (e) => { f.q = e.target.value.trim(); sync(); draw(); });
  document.getElementById("fbar").addEventListener("click", (e) => {
    const b = e.target.closest(".chipbtn"); if (!b) return;
    f[b.dataset.g] = b.dataset.v; sync(); draw();
  });
  document.getElementById("fbar").addEventListener("change", (e) => { if (e.target.id === "csort") { f.sort = e.target.value; sync(); draw(); } });
  draw();
}

/* ---------- professors ---------- */
async function professorsView() {
  const p = hashParams();
  const f = { q: p.get("q") || "", sort: ["name", "top", "reviews"].includes(p.get("sort")) ? p.get("sort") : "name" };
  const all = await api("/professors");
  main.innerHTML = `<p class="crumb"><a href="#/">Main menu</a> / Professors</p><h1>Professors</h1>
    <input id="pq" class="search" type="search" placeholder="Filter by name" aria-label="Filter professors" value="${esc(f.q)}">
    <div class="filters"><label class="sortbox">Sort by <select id="psort">
      <option value="name">Name</option><option value="top">Highest rated</option><option value="reviews">Most reviewed</option></select></label></div>
    <p id="pcount" class="muted small"></p><div id="plist" class="list"></div>`;
  document.getElementById("psort").value = f.sort;
  const draw = () => {
    const q = f.q.toLowerCase();
    const items = sortItems(all.filter((x) => !q || x.name.toLowerCase().includes(q)), f.sort, (x) => x.name);
    document.getElementById("pcount").textContent = `${plural(items.length, "professor")} shown`;
    document.getElementById("plist").innerHTML = items.length ? items.map(profRow).join("") : `<p class="muted">No professors match "${esc(f.q)}".</p>`;
  };
  const sync = () => { const np = new URLSearchParams(); if (f.q) np.set("q", f.q); if (f.sort !== "name") np.set("sort", f.sort); setHashParams(np); };
  document.getElementById("pq").addEventListener("input", (e) => { f.q = e.target.value.trim(); sync(); draw(); });
  document.getElementById("psort").addEventListener("change", (e) => { f.sort = e.target.value; sync(); draw(); });
  draw();
}

/* ---------- search from the main menu: courses and professors together ---------- */
async function searchView() {
  const q = (hashParams().get("q") || "").trim();
  const qs = `?q=${encodeURIComponent(q)}`;
  const [cs, ps] = await Promise.all([api("/courses" + qs), api("/professors" + qs)]);
  main.innerHTML = `<p class="crumb"><a href="#/">Main menu</a> / Search</p><h1>Results for "${esc(q)}"</h1>
    <h2>Courses <small class="muted">${cs.length}</small></h2><div class="list">${cs.length ? cs.map((c) => courseRow(c, `#/course/${c.id}`)).join("") : `<p class="muted">No courses match.</p>`}</div>
    <h2>Professors <small class="muted">${ps.length}</small></h2><div class="list">${ps.length ? ps.map(profRow).join("") : `<p class="muted">No professors match.</p>`}</div>`;
}

async function courseView(id) {
  const d = await api(`/courses/${id}`);
  const c = d.course;
  main.innerHTML = `<p class="crumb"><a href="#/">Main menu</a> / <a href="#/courses">Courses</a> / ${esc(c.code)}</p>
    <div class="head"><div><h1>${esc(c.code)}: ${esc(c.title)}</h1>
      <p class="muted">${esc(c.department)}${c.level ? ` | Year ${c.level}` : ""} | ${c.kind}${c.sample ? `<span class="badge">sample</span>` : ""} &nbsp;|&nbsp; Taught by ${d.professors.map((p) => `<a href="#/professor/${p.id}">${esc(p.name)}</a>`).join(", ") || "no one listed"}</p></div>
      <div class="overall">${d.stats.count ? `<b>${d.stats.overall.toFixed(1)}</b><span class="muted small">overall, ${plural(d.stats.count, "review")}</span>` : ""}</div></div>
    <div class="panel">${gauges(d.stats)}</div>
    <h2>How this course has changed</h2><div class="panel">${trendChart(d.trend)}</div>
    <div class="head"><h2>Reviews</h2><a class="btn" href="#/write/${c.id}">Write a review</a></div>
    <div>${d.reviews.length ? d.reviews.map((r) => reviewCard(r, { mine: r.mine })).join("") : `<p class="muted">No reviews yet.</p>`}</div>`;
}

async function professorView(id) {
  const d = await api(`/professors/${id}`);
  const p = d.professor;
  main.innerHTML = `<p class="crumb"><a href="#/">Main menu</a> / <a href="#/professors">Professors</a> / ${esc(p.name)}</p>
    <div class="head"><div><h1>${esc(p.name)}</h1><p class="muted">${esc(p.department)}${p.sample ? `<span class="badge">sample</span>` : ""}</p></div>
      <div class="overall">${d.stats.count ? `<b>${d.stats.overall.toFixed(1)}</b><span class="muted small">overall, ${plural(d.stats.count, "review")}</span>` : ""}</div></div>
    <div class="panel">${gauges(d.stats)}</div>
    <h2>Courses taught</h2><div class="list">${d.courses.map((c) => `<a class="row prof" href="#/course/${c.id}"><span class="title"><span class="code">${esc(c.code)}</span> &nbsp;${esc(c.title)}</span></a>`).join("")}</div>
    <h2>Reviews</h2><div>${d.reviews.length ? d.reviews.map((r) => reviewCard(r, { mine: r.mine })).join("") : `<p class="muted">No reviews yet.</p>`}</div>`;
}

function authForm(kind) {
  const reg = kind === "register";
  const q = new URLSearchParams(location.hash.split("?")[1] || "");
  const banner = q.get("verified") === "1" ? `<div class="note">Email verified. You can log in now.</div>`
    : q.get("verified") === "0" ? `<div class="note">That verification link is invalid or already used.</div>` : "";
  main.innerHTML = `<h1>${reg ? "Create your account" : "Log in"}</h1>${banner}
    <p class="muted">${reg ? `Use your @${esc(state.cfg.domain)} email address. Your name is never shown on reviews.` : "Use the email and password you registered with."}</p>
    <form class="stack" id="af"><label>Email<input type="email" name="email" required autocomplete="email" placeholder="you@${esc(state.cfg.domain)}"></label>
    <label>Password<input type="password" name="password" required minlength="8" autocomplete="${reg ? "new-password" : "current-password"}"></label>
    <button class="btn" type="submit">${reg ? "Create account" : "Log in"}</button></form><div id="after"></div>
    <p class="small muted">${reg ? `Already registered? <a href="#/login">Log in</a>` : `New here? <a href="#/register">Create an account</a>`}</p>`;
  document.getElementById("af").onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector("button"); btn.disabled = true;
    const body = Object.fromEntries(new FormData(e.target));
    try {
      if (reg) {
        const r = await api("/register", "POST", body);
        document.getElementById("after").innerHTML = `<div class="note">${esc(r.message)}${r.verify_link ? `<br><a href="${esc(r.verify_link)}">Verify my email</a>` : ""}</div>`;
      } else {
        const r = await api("/login", "POST", body);
        state.me = r.user; renderNav(); location.hash = "#/"; flash("Logged in.");
      }
    } catch (x) { flash(x.message, true); } finally { btn.disabled = false; }
  };
}

function needLogin() {
  main.innerHTML = `<h1>Log in to continue</h1><p class="muted">Only verified ITU students can post, edit or report reviews.</p>
    <a class="btn" href="#/login">Log in</a> <a class="btn ghost" href="#/register">Create account</a>`;
}

async function reviewFormView({ courseId, reviewId }) {
  if (!state.me) return needLogin();
  let course, profs, review = null;
  if (reviewId) {
    review = (await api("/my-reviews")).find((r) => r.id === reviewId);
    if (!review) { main.innerHTML = `<h1>Review not found</h1><a href="#/mine">Back to my reviews</a>`; return; }
    courseId = review.course_id;
  }
  const d = await api(`/courses/${courseId}`);
  course = d.course; profs = d.professors;
  const draftKey = `draft:course:${courseId}`;
  let draft = {};
  if (!review) { try { draft = JSON.parse(localStorage.getItem(draftKey) || "{}"); } catch (_) { draft = {}; } }
  const val = (k) => (review ? review[k] : draft[k]);
  const scales = Object.keys(CRIT).map((k) => `<fieldset style="--c:var(--c-${k})"><legend>${CRIT[k].label} <small>(${CRIT[k].hint})</small></legend>
    <div class="scale">${[1, 2, 3, 4, 5].map((n) => `<label><input type="radio" name="${k}" value="${n}" ${String(val(k)) === String(n) ? "checked" : ""} required><span>${n}</span></label>`).join("")}</div></fieldset>`).join("");
  main.innerHTML = `<h1>${review ? "Edit review" : "Review"} ${esc(course.code)}</h1><p class="muted">${esc(course.title)}</p>
    <form class="stack" id="rf">
      ${review ? `<p><strong>${esc(review.professor)}</strong>, ${esc(review.semester)}</p>` : `
      <label>Semester<select name="semester" required>${state.cfg.semesters.map((s) => `<option ${val("semester") === s ? "selected" : ""}>${esc(s)}</option>`).join("")}</select></label>
      <label>Professor<select name="professor_id" required>${profs.map((p) => `<option value="${p.id}" ${String(val("professor_id")) === String(p.id) ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label>`}
      ${scales}
      <label>Your review<textarea name="comment" rows="6" minlength="10" maxlength="1500" required>${esc(val("comment") || "")}</textarea></label>
      <p class="small muted">Keep it about teaching, course content and assessment. No personal attacks or personal details. A moderator checks every review before it appears. Your draft is saved on this device as you type.</p>
      <button class="btn" type="submit">${review ? "Save changes" : "Post review"}</button></form>`;
  const form = document.getElementById("rf");
  if (!review) form.addEventListener("input", () => { try { localStorage.setItem(draftKey, JSON.stringify(Object.fromEntries(new FormData(form)))); } catch (_) { /* storage unavailable */ } });
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = form.querySelector("button[type=submit]"); btn.disabled = true;
    const body = Object.fromEntries(new FormData(form));
    try {
      if (review) await api(`/reviews/${review.id}`, "PUT", body);
      else await api("/reviews", "POST", { ...body, course_id: courseId });
      try { localStorage.removeItem(draftKey); } catch (_) { /* ignore */ }
      flash(review ? "Changes saved. A moderator will check the review again before it is shown." : "Thanks! Your review was sent to a moderator and will appear once approved.");
      location.hash = "#/mine";
    } catch (x) { flash(x.message, true); btn.disabled = false; }
  };
}

async function myReviewsView() {
  if (!state.me) return needLogin();
  const rs = await api("/my-reviews");
  main.innerHTML = `<h1>My reviews</h1><p class="muted">Other students see a review only after a moderator approves it.</p>${rs.length ? rs.map((r) => `<p class="small" style="margin:1.2rem 0 0"><a href="#/course/${r.course_id}"><strong>${esc(r.course_code)}</strong> ${esc(r.course_title)}</a></p>${reviewCard(r, { mine: true, noReport: true })}`).join("")
    : `<p class="muted">You have not written any reviews yet. <a href="#/">Find a course to review.</a></p>`}`;
}

async function adminLoginView() {
  if (state.admin) { location.hash = "#/admin"; return; }
  main.innerHTML = `<h1>Admin sign in</h1><p class="muted">For moderators only. Students sign in from the main site.</p>
    <form class="stack" id="alf"><label>Admin email<input type="email" name="email" required autocomplete="username"></label>
    <label>Password<input type="password" name="password" required autocomplete="current-password"></label>
    <button class="btn" type="submit">Sign in to admin console</button></form>`;
  document.getElementById("alf").onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector("button"); btn.disabled = true;
    try {
      const r = await api("/admin/login", "POST", Object.fromEntries(new FormData(e.target)));
      state.admin = r.admin; location.hash = "#/admin"; flash("Welcome to the admin console.");
    } catch (x) { flash(x.message, true); btn.disabled = false; }
  };
}

const ADMIN_TABS = [["approvals", "Approvals"], ["reports", "Reports"], ["courses", "Courses"], ["professors", "Professors"], ["students", "Students"], ["settings", "Settings"]];

async function adminView() {
  if (!state.admin) { location.hash = "#/admin-login"; return; }
  const p = hashParams();
  const tab = ADMIN_TABS.some(([k]) => k === p.get("tab")) ? p.get("tab") : "approvals";
  let pending = [];
  try { pending = await api("/admin/pending"); } catch (x) {
    if (x.status === 401) { state.admin = null; renderNav(); location.hash = "#/admin-login"; return; }
    throw x;
  }
  main.innerHTML = `<h1>Admin console</h1>
    <div class="tabs">${ADMIN_TABS.map(([k, t]) => `<a href="#/admin?tab=${k}" ${tab === k ? 'aria-current="true"' : ""}>${t}${k === "approvals" && pending.length ? ` <span class="count-pill">${pending.length}</span>` : ""}</a>`).join("")}</div><div id="tabbody"></div>`;
  const body = document.getElementById("tabbody");
  try {
    await { approvals: (b) => adminApprovals(b, pending), reports: adminReports, courses: adminCourses, professors: adminProfessors, students: adminStudents, settings: adminSettings }[tab](body, p);
  } catch (x) {
    if (x.status === 401) { state.admin = null; renderNav(); location.hash = "#/admin-login"; return; }
    throw x;
  }
}

async function adminApprovals(body, pending) {
  body.innerHTML = pending.length ? `<p class="muted">New and edited reviews wait here. Nothing is shown to other students until you approve it.</p>
    ${pending.map((it) => `<div class="panel">
      <p class="small muted">${esc(it.review.course_code)} ${esc(it.review.course_title)} | submitted ${esc(it.submitted)} | author: ${esc(it.author.email)}${it.author.suspended ? " (suspended)" : ""}</p>
      ${reviewCard(it.review, { noReport: true })}
      <div class="actions"><button class="btn sm" data-act="approve" data-id="${it.review.id}">Approve</button>
        <button class="btn danger sm" data-act="reject" data-id="${it.review.id}">Reject</button></div></div>`).join("")}`
    : `<p class="muted">Nothing is waiting for approval.</p>`;
}

async function adminReports(body, p) {
  const status = p.get("status") === "resolved" ? "resolved" : "open";
  const rows = await api(`/admin/reports?status=${status}`);
  body.innerHTML = `<div class="tabs sub"><a href="#/admin?tab=reports" ${status === "open" ? 'aria-current="true"' : ""}>Open reports</a>
    <a href="#/admin?tab=reports&status=resolved" ${status === "resolved" ? 'aria-current="true"' : ""}>Resolved</a></div>
    ${rows.length ? rows.map((rp) => `<div class="panel">
      <p class="small"><strong>${esc(rp.reason)}</strong> reported on ${esc(rp.date)}${rp.details ? `: "${esc(rp.details)}"` : ""}</p>
      <p class="small muted">${esc(rp.review.course_code)} | review status: ${esc(rp.review.status)} | author: ${esc(rp.author.email)}${rp.author.suspended ? " (suspended)" : ""}</p>
      ${reviewCard(rp.review, { noReport: true })}
      ${status === "open" ? `<div class="actions"><button class="btn ghost sm" data-act="resolve" data-do="dismiss" data-id="${rp.id}">Dismiss report</button>
        <button class="btn sm" data-act="resolve" data-do="hide" data-id="${rp.id}">Hide review</button>
        <button class="btn danger sm" data-act="resolve" data-do="remove" data-id="${rp.id}">Remove review</button>
        <button class="btn danger sm" data-act="suspend" data-uid="${rp.author.id}" data-on="${rp.author.suspended ? 0 : 1}">${rp.author.suspended ? "Unsuspend author" : "Suspend author"}</button></div>`
        : `<div class="actions"><span class="small muted">Decision: ${esc(rp.decision)}</span>
          ${rp.review.status !== "visible" ? `<button class="btn ghost sm" data-act="restore" data-id="${rp.review.id}">Restore review</button>` : ""}</div>`}</div>`).join("")
      : `<p class="muted">${status === "open" ? "No open reports." : "No resolved reports yet."}</p>`}`;
}

function profChecks(profs, selected = []) {
  return `<fieldset><legend>Professors teaching it</legend><div class="checks">${profs.map((x) =>
    `<label class="check"><input type="checkbox" name="professor_ids" value="${x.id}" ${selected.includes(x.id) ? "checked" : ""}> ${esc(x.name)}</label>`).join("") || `<span class="muted small">Add professors first.</span>`}</div></fieldset>`;
}
const courseForm = (c, profs) => `<form class="stack" data-aform="course" data-id="${c ? c.id : ""}">
  <label>Course code<input type="text" name="code" required maxlength="20" value="${esc(c ? c.code : "")}" placeholder="EE101"></label>
  <label>Title<input type="text" name="title" required maxlength="160" value="${esc(c ? c.title : "")}"></label>
  ${profChecks(profs, c ? c.professor_ids : [])}<button class="btn" type="submit">${c ? "Save changes" : "Add course"}</button></form>`;

async function adminCourses(body) {
  const { courses, professors } = await api("/admin/catalog");
  const names = Object.fromEntries(professors.map((x) => [x.id, x.name]));
  body.innerHTML = `<div class="head"><h2>${plural(courses.length, "course")}</h2>
    <div class="actions"><button class="btn sm" data-act="show" data-target="#addc">Add course</button>
    <button class="btn ghost sm" data-act="show" data-target="#bulkc">Add several at once</button></div></div>
    <div id="addc" class="panel hidden">${courseForm(null, professors)}</div>
    <div id="bulkc" class="panel hidden"><form class="stack" data-aform="bulk-courses">
      <label>One course per line: <code>CODE | Title | Professor A; Professor B</code> (professors optional, and must already exist)
      <textarea name="text" rows="6" required placeholder="EE101 | Introduction to Electrical Engineering | Dr Example"></textarea></label>
      <button class="btn" type="submit">Add courses</button></form></div>
    <div class="list">${courses.map((c) => `<div class="arow"><div><span class="code">${esc(c.code)}</span> ${esc(c.title)}${c.sample ? `<span class="badge">sample</span>` : ""}
      <div class="small muted">${c.professor_ids.map((i) => esc(names[i])).join(", ") || "No professor assigned"} | ${plural(c.reviews, "review")}</div></div>
      <div class="actions"><button class="btn ghost sm" data-act="show" data-target="#ec${c.id}">Edit</button>
      <button class="btn danger sm" data-act="admin-delete" data-kind="courses" data-id="${c.id}" data-label="${esc(c.code)}" data-reviews="${c.reviews}">Delete</button></div></div>
      <div id="ec${c.id}" class="panel hidden">${courseForm(c, professors)}</div>`).join("") || `<p class="muted">No courses yet.</p>`}</div>`;
}

const profForm = (x) => `<form class="stack" data-aform="professor" data-id="${x ? x.id : ""}">
  <label>Name<input type="text" name="name" required maxlength="120" value="${esc(x ? x.name : "")}"></label>
  <button class="btn" type="submit">${x ? "Save changes" : "Add professor"}</button></form>`;

async function adminProfessors(body) {
  const { professors } = await api("/admin/catalog");
  body.innerHTML = `<div class="head"><h2>${plural(professors.length, "professor")}</h2>
    <div class="actions"><button class="btn sm" data-act="show" data-target="#addp">Add professor</button>
    <button class="btn ghost sm" data-act="show" data-target="#bulkp">Add several at once</button></div></div>
    <div id="addp" class="panel hidden">${profForm(null)}</div>
    <div id="bulkp" class="panel hidden"><form class="stack" data-aform="bulk-professors">
      <label>One professor name per line<textarea name="text" rows="6" required></textarea></label>
      <button class="btn" type="submit">Add professors</button></form></div>
    <div class="list">${professors.map((x) => `<div class="arow"><div>${esc(x.name)}${x.sample ? `<span class="badge">sample</span>` : ""}
      <div class="small muted">${plural(x.courses, "course")} | ${plural(x.reviews, "review")}</div></div>
      <div class="actions"><button class="btn ghost sm" data-act="show" data-target="#ep${x.id}">Rename</button>
      <button class="btn danger sm" data-act="admin-delete" data-kind="professors" data-id="${x.id}" data-label="${esc(x.name)}" data-reviews="${x.reviews}">Delete</button></div></div>
      <div id="ep${x.id}" class="panel hidden">${profForm(x)}</div>`).join("") || `<p class="muted">No professors yet.</p>`}</div>`;
}

async function adminStudents(body) {
  const users = await api("/admin/users");
  body.innerHTML = `<h2>${plural(users.length, "student account")}</h2>${users.length ? `<div class="list">${users.map((u) => `<div class="arow"><div>${esc(u.email)}
    ${u.verified ? "" : `<span class="badge">unverified</span>`}${u.suspended ? `<span class="badge bad">suspended</span>` : ""}
    <div class="small muted">Joined ${esc(u.joined)} | ${plural(u.reviews, "review")}</div></div>
    <div class="actions"><button class="btn ${u.suspended ? "ghost" : "danger"} sm" data-act="suspend" data-uid="${u.id}" data-on="${u.suspended ? 0 : 1}">${u.suspended ? "Unsuspend" : "Suspend"}</button></div></div>`).join("")}</div>`
    : `<p class="muted">No students have registered yet.</p>`}`;
}

async function adminSettings(body) {
  body.innerHTML = `<h2>Change admin password</h2>
    <form class="stack" data-aform="password"><label>Current password<input type="password" name="current" required autocomplete="current-password"></label>
    <label>New password (8 or more characters)<input type="password" name="new" required minlength="8" autocomplete="new-password"></label>
    <button class="btn" type="submit">Change password</button></form>
    <h2>Placeholder data</h2><div class="panel"><p>Removes every course, professor and review marked "sample", plus the sample reviewer accounts. Real data and real student reviews on real courses stay.
    Use it once before sharing the link with testers, then add your real courses and professors in the other tabs.</p>
    <button class="btn danger" data-act="clear-sample">Remove all sample data</button></div>`;
}

/* ---------- clicks inside the page (event delegation) ---------- */
main.addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-act]");
  if (!btn) return;
  const act = btn.dataset.act;
  try {
    if (act === "toggle-report") {
      btn.closest(".review").querySelector(".reportbox").classList.toggle("open");
    } else if (act === "send-report") {
      const box = btn.closest(".reportbox");
      await api(`/reviews/${btn.dataset.id}/report`, "POST", { reason: box.querySelector(".r-reason").value, details: box.querySelector(".r-details").value });
      box.classList.remove("open"); flash("Report sent. A moderator will look at it.");
    } else if (act === "delete") {
      if (!confirm("Delete this review? This cannot be undone.")) return;
      await api(`/reviews/${btn.dataset.id}`, "DELETE"); flash("Review deleted."); render();
    } else if (act === "resolve") {
      await api(`/admin/reports/${btn.dataset.id}/resolve`, "POST", { action: btn.dataset.do }); flash("Decision recorded."); render();
    } else if (act === "show") {
      const target = document.querySelector(btn.dataset.target);
      target.classList.toggle("hidden");
      const first = target.querySelector("input[type=text], textarea"); if (first && !target.classList.contains("hidden")) first.focus();
    } else if (act === "admin-delete") {
      const n = Number(btn.dataset.reviews);
      if (!confirm(`Delete ${btn.dataset.label}?${n ? ` This also deletes its ${plural(n, "review")}.` : ""} This cannot be undone.`)) return;
      await api(`/admin/${btn.dataset.kind}/${btn.dataset.id}`, "DELETE"); flash("Deleted."); render();
    } else if (act === "approve") {
      await api(`/admin/reviews/${btn.dataset.id}/status`, "POST", { status: "visible" }); flash("Approved. The review is now public."); render();
    } else if (act === "reject") {
      const note = prompt("Reason for rejecting (the student will see this). You can leave it blank.");
      if (note === null) return;
      await api(`/admin/reviews/${btn.dataset.id}/status`, "POST", { status: "rejected", note }); flash("Rejected. The student can edit and resubmit."); render();
    } else if (act === "restore") {
      await api(`/admin/reviews/${btn.dataset.id}/status`, "POST", { status: "visible" }); flash("Review restored."); render();
    } else if (act === "clear-sample") {
      if (!confirm("Remove ALL sample courses, professors and reviews? This cannot be undone.")) return;
      const r = await api("/admin/clear-sample", "POST");
      flash(`Removed ${r.courses} courses, ${r.professors} professors and ${r.reviews} sample reviews.`); render();
    } else if (act === "suspend") {
      await api(`/admin/users/${btn.dataset.uid}/suspend`, "POST", { suspended: btn.dataset.on === "1" }); flash("Account updated."); render();
    }
  } catch (x) { flash(x.message, true); }
});

main.addEventListener("submit", async (e) => {
  const form = e.target.closest("[data-aform]");
  if (!form) return;
  e.preventDefault();
  const kind = form.dataset.aform, id = form.dataset.id, fd = new FormData(form);
  const btn = form.querySelector("button[type=submit]"); btn.disabled = true;
  try {
    if (kind === "course") {
      const body = { code: fd.get("code"), title: fd.get("title"), professor_ids: fd.getAll("professor_ids") };
      await api(id ? `/admin/courses/${id}` : "/admin/courses", id ? "PUT" : "POST", body); flash(id ? "Course saved." : "Course added.");
    } else if (kind === "professor") {
      await api(id ? `/admin/professors/${id}` : "/admin/professors", id ? "PUT" : "POST", { name: fd.get("name") }); flash(id ? "Professor saved." : "Professor added.");
    } else if (kind === "bulk-courses" || kind === "bulk-professors") {
      const r = await api(`/admin/${kind === "bulk-courses" ? "courses" : "professors"}/bulk`, "POST", { text: fd.get("text") });
      flash(`Added ${r.added}.${r.problems.length ? " Skipped: " + r.problems.join(" ") : ""}`, r.problems.length > 0 && r.added === 0);
    } else if (kind === "password") {
      await api("/admin/password", "POST", { current: fd.get("current"), new: fd.get("new") }); flash("Password changed.");
    }
    render();
  } catch (x) { flash(x.message, true); btn.disabled = false; }
});

/* ---------- router ---------- */
const routes = [
  [/^#\/?$/, menuView], [/^#\/courses$/, coursesView], [/^#\/professors$/, professorsView], [/^#\/search$/, searchView], [/^#\/course\/(\d+)$/, (m) => courseView(m[1])], [/^#\/professor\/(\d+)$/, (m) => professorView(m[1])],
  [/^#\/login$/, () => authForm("login")], [/^#\/register$/, () => authForm("register")],
  [/^#\/write\/(\d+)$/, (m) => reviewFormView({ courseId: Number(m[1]) })], [/^#\/edit\/(\d+)$/, (m) => reviewFormView({ reviewId: Number(m[1]) })],
  [/^#\/mine$/, myReviewsView], [/^#\/admin-login$/, adminLoginView], [/^#\/admin$/, adminView],
];

async function render() {
  renderNav();
  const path = location.hash.split("?")[0] || "#/";
  for (const [re, fn] of routes) {
    const m = path.match(re);
    if (m) {
      try { await fn(m); } catch (x) { main.innerHTML = `<h1>Something went wrong</h1><p class="muted">${esc(x.message)}</p><a href="#/">Back to main menu</a>`; }
      window.scrollTo(0, 0);
      return;
    }
  }
  main.innerHTML = `<h1>Page not found</h1><a href="#/">Back to main menu</a>`;
}

window.addEventListener("hashchange", render);
(async function init() {
  try {
    const [cfg, me, ad] = await Promise.all([api("/config"), api("/me"), api("/admin/me")]);
    state.cfg = cfg; state.me = me.user; state.admin = ad.admin;
  } catch (_) { /* the page still renders; individual views show their own errors */ }
  renderNav();
  render();
})();
