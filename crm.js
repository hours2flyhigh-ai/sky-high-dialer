/* Sky High CRM. Sales come from the dialer by themselves (each time the CRM loads, the database copies in new ones; it only reads the dialer).
 * The database decides what each role may see or change; hiding buttons here is only for tidiness. */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const DOMAIN = "@skyhigh.dialer";
  const STATUS = { submitted: "Submitted", approved: "Approved", declined: "Declined", cancelled: "Cancelled" };
  const STATUS_CLS = { submitted: "", approved: "good", declined: "bad", cancelled: "bad" };
  const FIELD = { customer: "Customer", phone: "Phone", state: "State", sale_date: "Sale date", agent: "Agent", submitted_to: "Submitted to", carrier: "Carrier", plan: "Plan",
    premium: "Premium", commission: "Commission", status: "Policy", agent_paid: "Agent pay", paid_date: "Paid on", chargeback: "Chargeback", chargeback_date: "Chargeback date",
    chargeback_amount: "Chargeback amount", notes: "Notes", undone: "Undone in dialer" };
  let me = "", role = "", sales = [], team = [], view = "sales", quick = "all", open = null, saving = 0, loadNo = 0;

  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const short = (e) => (String(e || "").endsWith(DOMAIN) ? e.slice(0, -DOMAIN.length) : String(e || ""));
  const usd = (n) => Number(n || 0).toLocaleString("en-US", { style: "currency", currency: "USD" });
  const staff = () => role === "admin" || role === "manager";
  const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" }); // same day as the dialer: Pacific
  const day = (iso) => { if (!iso) return ""; const [y, m, d] = iso.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }); };
  const plus = (iso, n) => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

  function fail(err) {
    if (err.signedOut) return showLogin("Please sign in again.");
    if (err.notAllowed) { Cloud.signOut(); return showLogin("This login can't open the CRM. Ask the admin."); }
    return /failed to fetch|networkerror|load failed/i.test(err.message) ? "Couldn't reach the server. Check the internet and try again." : err.message;
  }
  const say = (text) => { $("error").textContent = text || ""; $("error").hidden = !text; };

  // ---------- loading: at the start, every 30 seconds, and when you come back to this tab ----------
  async function load() {
    if (!Cloud.session) return;
    const no = ++loadNo;
    try {
      const r = await Cloud.rpc("crm_load");
      if (no !== loadNo || saving) return; // something newer is on its way
      me = r.me; role = r.role; sales = r.sales; team = r.team;
      document.body.classList.toggle("staff", staff()); document.body.classList.toggle("boss", role === "admin");
      $("whoName").textContent = short(me); $("whoInitial").textContent = short(me).slice(0, 1); $("whoRole").textContent = role[0].toUpperCase() + role.slice(1);
      if ((view === "team" && role !== "admin") || (view === "agents" && !staff())) go("sales");
      $("sync").textContent = "Up to date"; $("sync").dataset.ok = "1"; say("");
      if (!(document.activeElement && document.activeElement.classList.contains("pick"))) render(); // don't close a menu that is open
    } catch (err) { const m = fail(err); if (m) { $("sync").textContent = "Offline"; $("sync").dataset.ok = "0"; say(m); } }
  }
  setInterval(() => { if (!document.hidden) load(); }, 30000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });

  async function save(patch) {
    saving++;
    try {
      const s = await Cloud.rpc("crm_save", { p_sale: patch });
      const i = sales.findIndex((x) => x.id === s.id);
      if (i < 0) sales.unshift(s); else sales[i] = s;
      say(""); return s;
    } finally { saving--; loadNo++; }
  }

  // ---------- filters ----------
  function inPeriod(s) {
    const p = $("period").value, t = today(), m = t.slice(0, 7);
    if (p === "today") return s.sale_date === t;
    if (p === "week") return s.sale_date > plus(t, -7) && s.sale_date <= t;
    if (p === "month") return s.sale_date.startsWith(m);
    if (p === "last") return s.sale_date.startsWith(plus(m + "-01", -1).slice(0, 7));
    return true;
  }
  const QUICK = { all: () => true, paid: (s) => s.agent_paid, unpaid: (s) => !s.agent_paid, cb: (s) => s.chargeback };
  const statusOk = (s) => { const v = $("fStatus").value; return v === "undone" ? s.undone : !s.undone && (!v || s.status === v); };
  function base() { // everything but the four boxes, so the boxes always add up to the list
    const q = $("q").value.trim().toLowerCase(), qd = q.replace(/\D/g, ""), a = staff() ? $("fAgent").value : "", to = $("fTo").value;
    return sales.filter((s) => inPeriod(s) && statusOk(s) && (!a || (a === "-" ? !s.agent : s.agent === a)) && (!to || (to === "-" ? !s.submitted_to : s.submitted_to === to))
      && (!q || [s.customer, s.phone, s.carrier, s.plan, s.submitted_to, s.state].join(" ").toLowerCase().includes(q) || (qd.length > 2 && !/[a-z]/.test(q) && s.phone.replace(/\D/g, "").includes(qd))));
  }
  function options(sel, list, first) {
    const was = sel.value; sel.textContent = "";
    for (const [v, t] of [["", first], ...list]) { const o = el("option", "", t); o.value = v; sel.append(o); }
    sel.value = [...sel.options].some((o) => o.value === was) ? was : "";
  }
  const uniq = (k) => [...new Set(sales.map((s) => s[k]).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const agents = () => [...new Set([...team.map((t) => t.email), ...sales.map((s) => s.agent)].filter(Boolean))].sort((a, b) => short(a).localeCompare(short(b)));

  // ---------- drawing ----------
  const sum = (list, k) => list.reduce((n, s) => n + Number(s[k] || 0), 0);
  function render() {
    options($("fAgent"), [...agents().map((a) => [a, short(a)]), ["-", "No agent"]], "All agents");
    options($("fTo"), [...uniq("submitted_to").map((x) => [x, x]), ["-", "Not filled in"]], "Submitted to: all");
    options($("fStatus"), [...Object.entries(STATUS), ...(staff() && sales.some((s) => s.undone) ? [["undone", "Undone in dialer"]] : [])], "All policies");
    $("nSales").textContent = sales.filter((s) => !s.undone).length || "";
    const all = base(), of = (k) => all.filter(QUICK[k]);
    const box = [["all", "Sales", all, `${usd(sum(all, "premium"))} monthly premium`], ["paid", "Agent paid", of("paid"), `${usd(sum(of("paid"), "commission"))} commission`],
      ["unpaid", "Agent not paid", of("unpaid"), `${usd(sum(of("unpaid"), "commission"))} commission`], ["cb", "Chargebacks", of("cb"), `${usd(sum(of("cb"), "chargeback_amount"))} charged back`]];
    const focus = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.k;
    $("kpis").textContent = "";
    for (const [k, name, list, note] of box) {
      const b = el("button", "kpi"); b.type = "button"; b.dataset.k = k; b.setAttribute("aria-pressed", String(quick === k));
      b.append(el("span", "", name), el("b", "", String(list.length)), el("small", "", note));
      b.addEventListener("click", () => { quick = quick === k ? "all" : k; render(); });
      $("kpis").append(b); if (focus === k) b.focus();
    }
    drawSales(all.filter(QUICK[quick])); drawAgents(); drawTeam();
  }
  function picker(s, key, list, cls, label) {
    if (!staff() || s.undone) return el("span", "pill " + cls, list.find(([v]) => v === String(s[key]))[1]);
    const sel = el("select", "pick " + cls); sel.setAttribute("aria-label", `${label} for ${s.customer}`);
    for (const [v, t] of list) { const o = el("option", "", t); o.value = v; sel.append(o); }
    sel.value = String(s[key]);
    sel.addEventListener("change", async () => {
      sel.disabled = true; let bad = "";
      try { await save({ id: s.id, [key]: sel.value }); } catch (err) { bad = fail(err); }
      sel.blur(); render(); say(bad);
    });
    return sel;
  }
  const PAY = [["false", "Not paid"], ["true", "Paid"]], CB = [["false", "No"], ["true", "Chargeback"]];
  function drawSales(list) {
    const body = $("rows"); body.textContent = "";
    for (const s of list) {
      const tr = el("tr", s.undone ? "undone" : ""); const td = (cls, ...kids) => { const c = el("td", cls); c.append(...kids); tr.append(c); return c; };
      td("", day(s.sale_date));
      const b = el("button", "cust", s.customer); b.type = "button"; td("wrap", b, el("span", "sub", [s.phone, s.state].filter(Boolean).join(" · ")));
      td("wrap", s.agent ? short(s.agent) : el("span", "todo", "No agent")).dataset.staff = "";
      td("wrap", s.submitted_to || el("span", "todo", "Not filled in"));
      td("wrap", s.carrier || "—");
      td("r", s.premium === null ? "—" : usd(s.premium));
      td("", picker(s, "status", Object.entries(STATUS), STATUS_CLS[s.status], "Policy status"));
      td("", picker(s, "agent_paid", PAY, s.agent_paid ? "good" : "warn", "Agent pay"), ...(s.commission !== null ? [el("span", "sub", usd(s.commission) + (s.paid_date ? ` · ${day(s.paid_date)}` : ""))] : s.paid_date ? [el("span", "sub", day(s.paid_date))] : []));
      td("", picker(s, "chargeback", CB, s.chargeback ? "bad" : "", "Chargeback"), ...(s.chargeback ? [el("span", "sub", [s.chargeback_amount !== null ? usd(s.chargeback_amount) : "", day(s.chargeback_date)].filter(Boolean).join(" · "))] : []));
      tr.addEventListener("click", (e) => { if (!e.target.closest("select")) edit(s); });
      body.append(tr);
    }
    const filtered = quick !== "all" || $("q").value || $("fAgent").value || $("fTo").value || $("fStatus").value || $("period").value !== "all";
    $("btnClear").hidden = !filtered;
    $("empty").hidden = list.length > 0; $("tSales").hidden = !list.length;
    $("empty").textContent = filtered ? "No sales match these filters." : "No sales yet. Press Sale made in the dialer and the sale shows up here.";
  }
  function drawAgents() {
    const body = $("agentRows"); body.textContent = "";
    const list = sales.filter((s) => !s.undone && inPeriod(s)), names = [...new Set([...agents(), ...(list.some((s) => !s.agent) ? [""] : [])])];
    const row = (name, l, cls) => {
      const paid = l.filter((s) => s.agent_paid), un = l.filter((s) => !s.agent_paid), cb = l.filter((s) => s.chargeback);
      const tr = el("tr", cls); tr.append(el("td", "name", name));
      for (const v of [l.length, paid.length, un.length, cb.length + (l.length && cb.length ? ` (${Math.round(cb.length / l.length * 100)}%)` : ""), usd(sum(paid, "commission")), usd(sum(un, "commission")), usd(sum(cb, "chargeback_amount"))]) tr.append(el("td", "r", String(v)));
      body.append(tr);
    };
    names.map((a) => [a, list.filter((s) => s.agent === a)]).sort((a, b) => b[1].length - a[1].length).forEach(([a, l]) => row(a ? short(a) : "No agent", l));
    row("Total", list, "total");
  }
  function drawTeam() {
    const body = $("teamRows"); body.textContent = "";
    for (const t of team) {
      const tr = el("tr"); tr.append(el("td", "name", short(t.email) + (t.email === me ? " (you)" : "")), el("td", "", t.dialer === "admin" ? "Admin" : "Agent"));
      const c = el("td"), sel = el("select"); sel.setAttribute("aria-label", "CRM role for " + short(t.email));
      for (const r of ["admin", "manager", "agent"]) { const o = el("option", "", r[0].toUpperCase() + r.slice(1)); o.value = r; sel.append(o); }
      sel.value = t.role; sel.disabled = t.email === me; if (sel.disabled) sel.title = "Another admin has to change your role.";
      sel.addEventListener("change", async () => {
        sel.disabled = true; let bad = "";
        try { await Cloud.rpc("crm_set_role", { p_email: t.email, p_role: sel.value }); } catch (err) { bad = fail(err); }
        await load(); say(bad);
      });
      c.append(sel); tr.append(c); body.append(tr);
    }
  }

  // ---------- one sale ----------
  const f = $("form").elements;
  const NAMES = ["customer", "phone", "state", "sale_date", "agent", "submitted_to", "carrier", "plan", "premium", "status", "commission", "agent_paid", "paid_date", "chargeback", "chargeback_date", "chargeback_amount", "notes"];
  let start = {};
  const values = () => Object.fromEntries(NAMES.map((n) => [n, f[n].value]));
  function showIf() { for (const l of document.querySelectorAll("[data-if]")) l.hidden = f[l.dataset.if].value !== "true"; }
  function edit(s) {
    open = s; const n = s || { sale_date: today(), status: "submitted", agent_paid: false, chargeback: false };
    $("dTitle").textContent = s ? s.customer : "Add sale";
    $("dSub").textContent = !s ? "For a sale that wasn't made in the dialer." : s.undone ? "Undo sale was pressed in the dialer, so this isn't counted." : s.lead_id ? "Came from the dialer." : "Added by hand.";
    f.agent.textContent = ""; for (const a of ["", ...new Set([...agents(), ...(n.agent ? [n.agent] : [])])]) { const o = el("option", "", a ? short(a) : "No agent"); o.value = a; f.agent.append(o); }
    f.status.textContent = ""; for (const [v, t] of Object.entries(STATUS)) { const o = el("option", "", t); o.value = v; f.status.append(o); }
    for (const [id, k] of [["dlTo", "submitted_to"], ["dlCarrier", "carrier"]]) { $(id).textContent = ""; for (const v of uniq(k)) { const o = el("option"); o.value = v; $(id).append(o); } }
    for (const k of NAMES) f[k].value = n[k] === null || n[k] === undefined ? "" : String(n[k]);
    start = values(); showIf();
    $("dFields").disabled = !staff(); $("dMsg").textContent = ""; $("dDel").hidden = !s; $("dDel").textContent = "Delete sale"; $("dRestore").hidden = !(s && s.undone);
    $("dHist").hidden = !s; $("dHist").open = false; $("dHistList").textContent = "";
    $("dlg").showModal();
  }
  const dirty = () => staff() && JSON.stringify(values()) !== JSON.stringify(start);
  let closeArmed = false;
  function tryClose() {
    if (dirty() && !closeArmed) { closeArmed = true; $("dMsg").textContent = "You have changes that aren't saved. Close again to drop them."; return; }
    $("dlg").close();
  }
  $("dlg").addEventListener("close", () => { closeArmed = false; open = null; });
  $("dlg").addEventListener("cancel", (e) => { e.preventDefault(); tryClose(); });
  $("dClose").addEventListener("click", tryClose);
  $("form").addEventListener("change", showIf); $("form").addEventListener("input", () => { closeArmed = false; });
  async function doSave(patch) {
    $("dSave").disabled = $("dRestore").disabled = $("dDel").disabled = true; $("dMsg").textContent = "";
    try { await patch(); $("dlg").close(); render(); } catch (err) { const m = fail(err); if (m) $("dMsg").textContent = m; else $("dlg").close(); }
    finally { $("dSave").disabled = $("dRestore").disabled = $("dDel").disabled = false; }
  }
  $("form").addEventListener("submit", (e) => {
    e.preventDefault(); if (!staff()) return;
    const v = values(), patch = open ? { id: open.id } : {};
    for (const k of NAMES) if (!open || v[k] !== start[k]) patch[k] = v[k];
    if (open && Object.keys(patch).length === 1) { $("dlg").close(); return; }
    doSave(() => save(patch));
  });
  $("dRestore").addEventListener("click", () => doSave(() => save({ id: open.id, undone: false })));
  $("dDel").addEventListener("click", () => {
    if ($("dDel").textContent !== "Delete for good?") { $("dDel").textContent = "Delete for good?"; return; }
    const id = open.id;
    doSave(async () => { await Cloud.rpc("crm_delete", { p_id: id }); loadNo++; sales = sales.filter((s) => s.id !== id); });
  });
  const show = (k, v) => (v === null || v === "" ? "empty" : k === "agent" ? short(v) : k === "agent_paid" ? (v ? "Paid" : "Not paid") : typeof v === "boolean" ? (v ? "Yes" : "No") : k === "status" ? STATUS[v] : /_date$/.test(k) ? day(v) : /premium|commission|amount/.test(k) ? usd(v) : String(v));
  $("dHist").addEventListener("toggle", async () => {
    if (!$("dHist").open || !open) return;
    const ul = $("dHistList"), id = open.id; ul.textContent = "Loading…";
    try {
      const rows = await Cloud.rpc("crm_sale_history", { p_id: id }); if (!open || open.id !== id) return;
      ul.textContent = "";
      for (const h of rows) {
        const what = h.changes.created ? "Sale added" : Object.entries(h.changes).map(([k, [a, b]]) => (k === "notes" ? "Notes changed" : `${FIELD[k] || k}: ${show(k, a)} → ${show(k, b)}`)).join(", ");
        const li = el("li", "", what + " "); li.append(el("span", "sub", `${h.who ? short(h.who) : "System"}, ${new Date(h.at).toLocaleString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} PT`)); ul.append(li);
      }
    } catch (err) { ul.textContent = fail(err) || ""; }
  });

  // ---------- menu, top bar ----------
  function go(v) {
    view = v; $("title").textContent = { sales: "Sales", agents: "Agents", team: "Team roles" }[v];
    for (const s of document.querySelectorAll("[data-view]")) s.hidden = s.dataset.view !== v;
    for (const b of document.querySelectorAll("[data-go]")) if (b.dataset.go === v) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    document.querySelector(".crm-period").hidden = v === "team"; $("btnCsv").hidden = v !== "sales"; $("btnAdd").hidden = v !== "sales";
  }
  document.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => go(b.dataset.go)));
  for (const id of ["period", "fAgent", "fTo", "fStatus"]) $(id).addEventListener("change", render);
  $("q").addEventListener("input", render);
  $("btnClear").addEventListener("click", () => { quick = "all"; $("q").value = ""; $("period").value = "all"; for (const id of ["fAgent", "fTo", "fStatus"]) $(id).value = ""; render(); });
  $("btnAdd").addEventListener("click", () => edit(null));
  $("btnCsv").addEventListener("click", () => {
    const keys = NAMES.filter((k) => k !== "notes" || staff());
    // a leading = + - @ would run as a formula in Excel, so those get a quote mark in front
    const cell = (v) => { let t = String(v ?? ""); if (/^[=+\-@\t]/.test(t)) t = "'" + t; return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
    const val = (s, k) => (k === "agent" ? short(s.agent) : k === "status" ? STATUS[s.status] : k === "agent_paid" ? (s.agent_paid ? "Paid" : "Not paid") : k === "chargeback" ? (s.chargeback ? "Yes" : "No") : s[k]);
    const text = [keys.map((k) => FIELD[k]), ...base().filter(QUICK[quick]).map((s) => keys.map((k) => val(s, k)))].map((r) => r.map(cell).join(",")).join("\r\n");
    const a = el("a"); a.href = URL.createObjectURL(new Blob(["\ufeff" + text], { type: "text/csv" })); a.download = `crm-sales-${today()}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  });
  window.addEventListener("storage", (e) => { if (e.key === "shd-theme" && e.newValue) document.documentElement.dataset.theme = e.newValue; });

  // ---------- sign in: the dialer's logins ----------
  function showLogin(msg) {
    if ($("dlg").open) $("dlg").close();
    sales = []; team = []; loadNo++; $("rows").textContent = $("agentRows").textContent = $("teamRows").textContent = ""; // nothing stays on screen
    $("login").hidden = false; document.body.classList.add("signed-out"); $("loginMsg").textContent = msg || ""; $("loginMsg").className = "msg bad";
    setTimeout(() => $("loginEmail").focus(), 50); return "";
  }
  async function boot() { $("login").hidden = true; document.body.classList.remove("signed-out"); go("sales"); await load(); }
  $("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault(); $("loginBtn").disabled = true; $("loginMsg").textContent = "";
    try { const v = $("loginEmail").value.trim().toLowerCase(); await Cloud.signIn(v.includes("@") ? v : v + DOMAIN, $("loginPw").value); $("loginPw").value = ""; await boot(); }
    catch (err) { $("loginMsg").className = "msg bad"; $("loginMsg").textContent = err.message; } finally { $("loginBtn").disabled = false; }
  });
  $("btnOut").addEventListener("click", () => { Cloud.signOut(); showLogin(); });
  if (Cloud.session) boot(); else showLogin();
})();
