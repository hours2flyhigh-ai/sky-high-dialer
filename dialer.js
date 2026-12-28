/* Sky High Dialer — power dialer driving Zoom Phone Smart Embed.
 *
 * Flow per lead:
 *   dial -> (zp-call-ringing-event) ringing -> (zp-call-connected-event) live -> (zp-call-ended-event) talked
 *   dial -> ringing -> ended without connect -> retry (until max attempts) or noanswer
 * While a call is live, or an inbound call is active, the dialer never starts another call.
 * Leads come from one or more sheets (added/removed/switched off in the UI). With several PCs,
 * every PC works from the same full list and reserves a customer before dialing (see reserve).
 * Website version: everything is shared through the online database (cloud.js). The admin
 * login controls sheets, settings and every PC; agent logins only dial, mark sales/DNC and edit details.
 */
(() => {
  "use strict";

  const ZOOM_ORIGIN = "https://applications.zoom.us";
  const ZOOM_URL = ZOOM_ORIGIN + "/integration/phone/embeddablephone/home?originDomain=" + encodeURIComponent(location.origin);
  const DIAL_TIMEOUT_MS = 12000; // no word from Zoom's panel after dialing -> use the Zoom app

  const $ = (id) => document.getElementById(id);
  // Chrome slows a page's own timers to a crawl while its tab is in the background. Timers in a worker keep running, so
  // the dialer goes on while you work in other tabs. Everything below uses these.
  const { setTimeout, clearTimeout, setInterval } = (() => {
    const own = { setTimeout: window.setTimeout.bind(window), clearTimeout: window.clearTimeout.bind(window), setInterval: window.setInterval.bind(window) };
    try {
      const code = "const t={};onmessage=(e)=>{const d=e.data;if(d.off){clearTimeout(t[d.id]);delete t[d.id];return}" +
        "t[d.id]=d.rep?setInterval(()=>postMessage(d.id),d.ms):setTimeout(()=>{delete t[d.id];postMessage(d.id)},d.ms)}";
      const worker = new Worker(URL.createObjectURL(new Blob([code], { type: "text/javascript" })));
      const jobs = new Map(); let last = 0, dead = false;
      worker.onmessage = (e) => { const j = jobs.get(e.data); if (!j) return; if (!j.rep) jobs.delete(e.data); j.fn(); };
      const onPage = (id, j) => { j.own = j.rep ? own.setInterval(j.fn, j.ms) : own.setTimeout(() => { jobs.delete(id); j.fn(); }, j.ms); };
      worker.onerror = () => { if (dead) return; dead = true; jobs.forEach((j, id) => onPage(id, j)); }; // no worker here: use the page's timers
      const add = (fn, ms, rep) => {
        const id = ++last, j = { fn, ms: ms || 0, rep }; jobs.set(id, j);
        if (dead) onPage(id, j); else worker.postMessage({ id, ms: j.ms, rep });
        return id;
      };
      return {
        setTimeout: (fn, ms) => add(fn, ms, false), setInterval: (fn, ms) => add(fn, ms, true),
        clearTimeout: (id) => { const j = jobs.get(id); if (!j) return; jobs.delete(id); if (j.own) own.clearTimeout(j.own); if (!dead) worker.postMessage({ id, off: true }); }
      };
    } catch { return own; }
  })();
  // Keep the screen on while this page is in front.
  const stayAwake = () => { try { if (!document.hidden && navigator.wakeLock) navigator.wakeLock.request("screen").catch(() => {}); } catch { /* ignore */ } };
  document.addEventListener("visibilitychange", stayAwake); stayAwake();
  // Holding a lock tells Chrome not to freeze this page in the background.
  try { navigator.locks.request("shd-awake-" + Math.random(), () => new Promise(() => {})).catch(() => {}); } catch { /* ignore */ }
  const setN = (id, n) => { $(id).textContent = n ? String(n) : ""; }; // the small count next to a menu name
  const iframe = $("zoom-embeddable-phone-iframe");

  // ---------- state ----------
  let leads = [];          // {id, name, phone, display, state, sheet, attempts, status, result, lastCall}
  let sheets = [];         // {id, name, active}  each sheet the dialer pulls leads from
  let dnc = new Set();     // Do Not Call: last 10 digits of numbers that must never be dialed
  const SETTINGS_VERSION = 2;
  let settings = { v: SETTINGS_VERSION, maxAttempts: 2, retryMode: "now", gapSec: 4, hoursGuard: true, pcByUser: {}, pcNumber: 0, callVia: "app",
    statesOnly: null,      // null = dial every state; otherwise only these state codes
    blankState: true };    // dial customers whose state is unknown
  let running = false;
  let current = null;      // {leadId, callId, connected, startedAt}
  let lastLeadId = null;
  let inboundBusy = false;
  let countdown = null;    // {leadId, endsAt, timer}
  let watchdog = null;
  let zoomSeen = false;
  let view = "card";       // the page of the menu that is showing (see setView)
  // online sync state (see "online sync" below)
  const cloud = { role: null, since: null, serverNow: null, snap: new Map(), dncSnap: new Set(), sheetsSnap: "[]",
    sheetIds: new Set(), configSnap: "", desire: null, lastDesiredAt: undefined, pcs: [], commands: [],
    timer: null, pushTimer: null, busy: false, again: false, started: false };

  // ---------- storage: a local copy per signed-in user (the shared copy is online) ----------
  const storeKey = () => "shd-data:" + ((window.Cloud && Cloud.session && Cloud.session.email) || "local");
  let storeTimer = null;
  const store = {
    async get() { try { return JSON.parse(localStorage.getItem(storeKey()) || "{}"); } catch { return {}; } },
    save() {
      clearTimeout(storeTimer);
      storeTimer = setTimeout(() => {
        try { localStorage.setItem(storeKey(), JSON.stringify({ leads, settings, sheets, dnc: [...dnc] })); } catch { /* full or blocked */ }
      }, 300);
      cloudChanged();
    }
  };

  // ---------- time: always US time (the account is Pacific), whatever the PC's own clock is set to ----------
  const PACIFIC = "America/Los_Angeles";
  const pacific = (d, opts) => new Date(d).toLocaleString("en-US", { timeZone: PACIFIC, ...(opts || {}) });
  const stamp = () => pacific(Date.now()) + " PT";

  // ---------- phone helpers ----------
  const digits = (s) => String(s || "").replace(/\D/g, "");
  function toE164(raw) {
    const d = digits(raw);
    if (d.length === 10) return "+1" + d;
    if (d.length === 11 && d[0] === "1") return "+" + d;
    if (d.length > 11) return "+" + d;
    return null;
  }
  function pretty(e164) {
    const d = digits(e164);
    const t = d.length === 11 && d[0] === "1" ? d.slice(1) : d;
    return t.length === 10 ? `(${t.slice(0, 3)}) ${t.slice(3, 6)}-${t.slice(6)}` : e164;
  }
  const last10 = (s) => digits(s).slice(-10);

  // ---------- no-extra-charge guard ----------
  // The plan (US & Canada Unlimited) only covers US and Canada. These +1 area codes are NOT US/Canada
  // (Caribbean countries) or are US territories / premium lines that can be billed per minute.
  const NANP_FOREIGN = new Set(["242","246","264","268","284","345","441","473","649","658","664","721",
    "758","767","784","809","829","849","868","869","876"]);
  const NANP_TERRITORY = new Set(["340","670","671","684","787","939"]);
  const NANP_PREMIUM = /^(900|976|500|52[1-9]|533|544|566|577|588|700|710)$/;
  function blockReason(e164) {
    const d = digits(e164);
    if (d.length !== 11 || d[0] !== "1") return "Not a US/Canada number";
    const area = d.slice(1, 4), exch = d.slice(4, 7);
    if (!/^[2-9]\d\d$/.test(area) || !/^[2-9]\d\d$/.test(exch) || /^\d11$/.test(area)) return "Invalid number";
    if (NANP_FOREIGN.has(area)) return "Caribbean (international, billed)";
    if (NANP_TERRITORY.has(area)) return "US territory (may be billed)";
    if (NANP_PREMIUM.test(area)) return "Premium/special number (may be billed)";
    return "";
  }
  function applyGuard(lead) {
    const why = blockReason(lead.phone);
    if (why && lead.status !== "talked") { lead.status = "blocked"; lead.result = why; }
    return lead;
  }

  // The login decides the PC number: settings.pcByUser is { login email: number }, kept by the admin's dialer and
  // shared with everyone. All PCs dial the same full list; nothing is split. A PC reserves a customer before
  // calling (lead.claim = {pc, at}) and lead.by remembers which PC called last.
  const pcOf = (email) => (settings.pcByUser && settings.pcByUser[email]) || 0;
  const userOfPc = (pc) => Object.keys(settings.pcByUser || {}).find((e) => settings.pcByUser[e] === pc) || "";
  const allPcs = () => Object.values(settings.pcByUser || {}).sort((x, y) => x - y);
  function refreshPc() { settings.pcNumber = pcOf(myEmail()); }
  const pcName = (pc) => { const u = userOfPc(pc); return `PC ${pc}` + (u ? ` (${shortLogin(u)})` : ""); };
  const isMine = (l) => !!l.by && l.by === settings.pcNumber; // this PC called this customer last
  const byName = (l) => (l.by ? pcName(l.by) : "");
  const CLAIM_MS = 45000;
  // Each open page has its own mark, so two windows on the same login don't dial the same customer either.
  let SID = "";
  try { SID = sessionStorage.getItem("shd-sid") || ""; } catch { /* ignore */ }
  if (!SID) { SID = Math.random().toString(36).slice(2, 10); try { sessionStorage.setItem("shd-sid", SID); } catch { /* ignore */ } }
  const myClaim = () => ({ pc: settings.pcNumber, at: dbNow(), sid: SID });
  const otherWindow = (l) => !!(l.claim && l.claim.pc === settings.pcNumber && l.claim.sid && l.claim.sid !== SID);
  const dbNow = () => Date.now() + (cloud.skew || 0); // the database's clock, so PCs with a wrong clock still agree
  const inCall = (l) => ["dialing", "ringing", "live"].includes(l.status);
  // The other PC that is calling (or about to call) this customer right now, or 0.
  function takenBy(l) {
    const me = settings.pcNumber;
    if (inCall(l) && l.by && (l.by !== me || otherWindow(l))) return l.by;
    const c = l.claim;
    return c && (c.pc !== me || otherWindow(l)) && dbNow() - c.at < CLAIM_MS ? c.pc : 0;
  }
  const sheetOf = (l) => sheets.find((s) => s.id === l.sheet);
  const sheetActive = (l) => { const s = sheetOf(l); return !s || s.active; };
  const isDnc = (l) => dnc.has(last10(l.phone));
  const stateAllowed = (l) => !l.state ? settings.blankState : !settings.statesOnly || settings.statesOnly.includes(l.state);

  function normState(s) {
    const v = String(s || "").trim().toUpperCase();
    if (!v) return "";
    if (window.STATE_TZ[v]) return v;
    return window.STATE_NAMES[v] || "";
  }
  function localHour(lead) {
    const tz = window.STATE_TZ[lead.state];
    if (!tz) return null;
    const h = Number(new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).format(new Date()));
    return h;
  }
  function localTimeText(lead) {
    const tz = window.STATE_TZ[lead.state];
    if (!tz) return "—";
    return new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(new Date()) + " " + lead.state;
  }
  function inHours(lead) {
    if (!settings.hoursGuard) return true;
    const h = localHour(lead);
    if (h === null) return true; // no state column: can't check
    return h >= 8 && h < 21;
  }

  // ---------- import ----------
  function parseDelimited(text) {
    const firstLine = text.split(/\r?\n/, 1)[0] || "";
    const delim = firstLine.includes("\t") ? "\t" : ",";
    const rows = [];
    let row = [], field = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
        else if (c === '"') q = false;
        else field += c;
      } else if (c === '"') q = true;
      else if (c === delim) { row.push(field); field = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(field); rows.push(row); row = []; field = "";
      } else field += c;
    }
    if (field || row.length) { row.push(field); rows.push(row); }
    return rows.filter((r) => r.some((v) => String(v).trim()));
  }

  // Full customer details shown on the card, in this order. "re" matches the label in a
  // "Label: value" block or a column header (lower-cased, spaces collapsed).
  const DETAIL_FIELDS = [
    { key: "phone",     label: "Phone Number",      re: /^(phone( number| no\.?| #)?|cell( phone)?|mobile( number)?|tel(ephone)?|number)$/ },
    { key: "name",      label: "Full Name",         re: /^(full name|name|customer( name)?|client( name)?)$/ },
    { key: "dob",       label: "DOB",               re: /^(dob|d\.o\.b\.?|date of birth|birth ?date)$/ },
    { key: "age",       label: "Age",               re: /^age$/ },
    { key: "gender",    label: "Gender",            re: /^(gender|sex)$/ },
    { key: "bornState", label: "Born State",        re: /^(born state|birth ?state|state of birth|place of birth)$/ },
    { key: "height",    label: "Height",            re: /^height$/ },
    { key: "weight",    label: "Weight",            re: /^weight$/ },
    { key: "smoking",   label: "Smoking Status",    re: /^(smok(ing|er)( status)?|tobacco( use| status)?)$/ },
    { key: "health",    label: "Health Issues",     re: /^(health( issues?| conditions?)?|medical( issues?| conditions?)?|conditions?)$/ },
    { key: "meds",      label: "Medications",       re: /^(medications?|medicines?|meds)$/ },
    { key: "address",   label: "Mailing Address",   re: /^(mailing address|address|home address|street( address)?)$/ },
    { key: "plan",      label: "Plan Type",         re: /^(plan( type)?|policy( type)?)$/ },
    { key: "carrier",   label: "Carrier",           re: /^(carrier|insurance( company)?|company)$/ },
    { key: "ssn",       label: "SSN",               re: /^(ssn|ss#|ss ?no\.?|social( security)?( number| no\.?| #)?)$/ },
    { key: "benef",     label: "Beneficiary",       re: /^beneficiar(y|ies)$/ },
    { key: "draft",     label: "Future Draft Date", re: /^((future |next )?draft( date)?)$/ },
    { key: "acctType",  label: "Account Type",      re: /^account type$/ },
    { key: "bank",      label: "Bank Name",         re: /^bank( name)?$/ },
    { key: "routing",   label: "Routing Number",    re: /^(routing( number| no\.?| #)?|aba( number)?)$/ },
    { key: "checking",  label: "Checking Account",  re: /^(checking( account)?( number| no\.?| #)?|account( number| no\.?| #)?|acct( number| no\.?| #)?)$/ }
  ];
  const normLabel = (t) => String(t || "").toLowerCase().replace(/[_\s]+/g, " ").replace(/\s*[:#-]\s*$/, "").trim();
  const fieldFor = (label) => { const n = normLabel(label); return DETAIL_FIELDS.find((f) => f.re.test(n)); };
  const COMMENT_LABEL = /^(comments?|notes?|remarks?|(cx|customer|call) summary|summary)$/;   // a "CX Summary" column shows under the details box
  const STATE_LABEL = /^(state|mailing state|home state)$/;
  // Mailing address like "12 Main St, Dover, DE 19901" -> "DE" (so calling hours still work without a State column)
  function stateFromAddress(addr) {
    const m = String(addr || "").match(/\b([A-Za-z]{2})\.?[\s,]+\d{5}(?:-\d{4})?\s*$/) || String(addr || "").match(/,\s*([A-Za-z]{2})\b/);
    return m ? normState(m[1]) : "";
  }

  // Sheets where each customer is one cell of "Label: value" lines (Phone Number:, Full Name:, DOB:, ...).
  const BLOCK_PHONE = /(?:^|\n)[ \t]*(?:phone(?:[ \t]*number)?|number|cell|mobile)[ \t]*[:#-][ \t]*([+\d().\-\s]{7,20})/i;
  function parseBlock(cell) {
    const det = {}; const comments = []; let state = ""; let check = ""; let inComments = false;
    for (const raw of String(cell).split(/\r?\n/)) {
      const line = raw.trim();
      if (!line) continue;
      const m = line.match(/^([A-Za-z][A-Za-z .#/()-]{0,40}?)[ \t]*:[ \t]*(.*)$/);
      if (m) {
        const lab = normLabel(m[1]);
        if (COMMENT_LABEL.test(lab)) { inComments = true; if (m[2].trim()) comments.push(m[2].trim()); continue; }
        if (STATE_LABEL.test(lab)) { state = normState(m[2]); inComments = false; continue; }
        const f = fieldFor(lab);
        if (f) { if (!det[f.key]) det[f.key] = m[2].trim(); inComments = false; continue; }
        if (/^(check|verify)\b/.test(lab)) { check = m[2].trim(); inComments = false; continue; }
      } else if (COMMENT_LABEL.test(normLabel(line))) { inComments = true; continue; }
      comments.push(line); // anything that isn't a known field counts as a comment
    }
    return { det, comments: comments.join("\n"), state, check };
  }
  function buildBlockLeads(rows) {
    const out = [];
    const seen = new Set();
    let dup = 0;
    for (const r of rows) {
      for (const cell of r) {
        if (!BLOCK_PHONE.test(cell)) continue;
        const { det, comments, state, check } = parseBlock(cell);
        const phone = toE164(det.phone || String(cell).match(BLOCK_PHONE)[1]);
        if (!phone) continue;
        if (seen.has(phone)) { dup++; continue; }
        seen.add(phone);
        out.push({ id: phone, name: det.name || "", phone, display: pretty(phone),
          state: state || stateFromAddress(det.address), address: det.address || "", age: det.age || "", gender: det.gender || "",
          check, details: det, comments,
          attempts: 0, status: "pending", result: "", lastCall: "" });
      }
    }
    return { out, bad: 0, dup, hasState: out.some((l) => l.state) };
  }

  function buildLeads(rows) {
    if (!rows.length) throw new Error("No rows found.");
    // Notes-style sheet ("Phone Number: ..." inside cells) only when the first row isn't a normal header with a phone column.
    const hasPhoneHeader = (rows[0] || []).some((h) => { const f = fieldFor(h); return f && f.key === "phone"; });
    if (!hasPhoneHeader && rows.slice(0, 50).some((r) => r.some((c) => BLOCK_PHONE.test(c)))) {
      const res = buildBlockLeads(rows);
      if (res.out.length) return res;
    }
    const head = rows[0].map((h) => String(h).trim().toLowerCase());
    const find = (re, not) => head.findIndex((h) => re.test(h) && !(not && not.test(h)));
    const sensitive = /account|routing|social|ssn|bank|eft|beneficiary/;
    let phoneCol = find(/phone|number|cell|mobile|tel/, sensitive);
    let nameCol = find(/^name$|full name|client|customer|lead/, /first|last/);
    const firstCol = find(/first/);
    const lastCol = find(/last/);
    if (nameCol < 0 && firstCol < 0) nameCol = find(/name/);
    const stateCol = find(/state/, /birth|born/);
    // Extra customer details shown on the customer card while dialing (never sensitive columns).
    const addrCol = find(/address|street/, sensitive);
    const ageCol = find(/^age\b/);
    const genderCol = find(/^gender|^sex$/);
    const checkCol = find(/^check|verify/, sensitive);
    // Columns matching the full detail list (Phone Number, Full Name, DOB ... Checking Account) and Comments.
    const detCols = {};
    head.forEach((h, i) => { const f = fieldFor(h); if (f && detCols[f.key] === undefined) detCols[f.key] = i; });
    const commentCol = head.findIndex((h) => COMMENT_LABEL.test(normLabel(h)));
    const cell = (r, c) => (c >= 0 ? String(r[c] || "").trim() : "");
    let body = rows.slice(1);

    if (phoneCol < 0) {
      // No recognisable header: treat every row as data and pick the first column that looks like a phone.
      body = rows;
      const sample = rows.slice(0, 20);
      for (let c = 0; c < (rows[0] || []).length; c++) {
        if (sample.filter((r) => toE164(r[c])).length >= Math.ceil(sample.length / 2)) { phoneCol = c; break; }
      }
      if (phoneCol < 0) throw new Error("Couldn't find a phone column. Add a header row with a column named Phone or Number.");
    }

    const out = [];
    const seen = new Set();
    let bad = 0, dup = 0;
    for (const r of body) {
      const phone = toE164(r[phoneCol]);
      if (!phone) { bad++; continue; }
      if (seen.has(phone)) { dup++; continue; }
      seen.add(phone);
      let name = nameCol >= 0 ? r[nameCol] : [r[firstCol], r[lastCol]].filter(Boolean).join(" ");
      const details = {};
      for (const k in detCols) { const v = cell(r, detCols[k]); if (v) details[k] = v; }
      const address = cell(r, addrCol);
      out.push({
        id: phone, name: String(name || "").trim(), phone, display: pretty(phone),
        state: (stateCol >= 0 ? normState(r[stateCol]) : "") || stateFromAddress(address),
        address, age: cell(r, ageCol), gender: cell(r, genderCol), check: cell(r, checkCol),
        details, comments: cell(r, commentCol),
        attempts: 0, status: "pending", result: "", lastCall: ""
      });
    }
    if (!out.length) throw new Error("No valid US phone numbers found in that data.");
    return { out, bad, dup, hasState: stateCol >= 0 || out.some((l) => l.state) };
  }

  function addSheet(text, name) { addSheetRows(parseDelimited(text), name); }

  async function addFile(f) {
    const msg = $("importMsg");
    if (!f) return;
    msg.className = "msg"; msg.textContent = `Reading ${f.name}…`;
    try {
      const base = f.name.replace(/\.[^.]+$/, "");
      const name = $("sheetName").value.trim() || base;
      if (/\.xlsx$/i.test(f.name)) {
        const { rows } = await window.readXlsx(await f.arrayBuffer());
        addSheetRows(rows, name);
      } else if (/\.(csv|tsv|txt)$/i.test(f.name)) {
        addSheetRows(parseDelimited(await f.text()), name);
      } else {
        throw new Error("Use an Excel (.xlsx) or CSV file. Older .xls files: open in Excel and Save As .xlsx.");
      }
    } catch (err) {
      msg.className = "msg bad"; msg.textContent = err.message;
    }
    $("fileInput").value = "";
  }

  function addSheetRows(rows, name) {
    const msg = $("importMsg");
    try {
      const { out, bad, dup, hasState } = buildLeads(rows);
      const have = new Set(leads.map((l) => l.id));
      const fresh = out.filter((l) => !have.has(l.id)).map(applyGuard);
      const blocked = fresh.filter((l) => l.status === "blocked").length;
      const already = out.length - fresh.length;
      if (!fresh.length) throw new Error("Every number in that sheet is already loaded.");
      const sheet = { id: "s" + Date.now().toString(36), name: (name || "").trim() || `Sheet ${sheets.length + 1}`, active: true };
      sheets.push(sheet);
      fresh.forEach((l) => { l.sheet = sheet.id; leads.push(l); });
      store.save(); render();
      msg.className = "msg good";
      msg.textContent = `Added "${sheet.name}": ${fresh.length} leads.` +
        (bad ? ` Skipped ${bad} rows without a valid number.` : "") +
        (dup + already ? ` Skipped ${dup + already} duplicates.` : "") +
        (blocked ? ` ${blocked} won't be dialed (not US/Canada or could be billed extra).` : "") +
        (hasState ? "" : " No State column, so calling-hours check is off for these leads.");
      $("sheetName").value = ""; $("pasteBox").value = ""; $("sheetUrl").value = "";
      setTimeout(() => { if (view === "import") setView("sheets"); }, 2500);
    } catch (err) {
      msg.className = "msg bad";
      msg.textContent = err.message;
    }
  }

  let armedRemove = null;
  function removeSheet(id) {
    const sheet = sheets.find((s) => s.id === id);
    if (!sheet) return;
    if (current && (leadById(current.leadId) || {}).sheet === id) {
      setStatus("wait", `Can't remove "${sheet.name}" while a call from it is in progress.`);
      return;
    }
    if (countdown && (leadById(countdown.leadId) || {}).sheet === id) cancelCountdown();
    leads = leads.filter((l) => l.sheet !== id);
    sheets = sheets.filter((s) => s.id !== id);
    armedRemove = null;
    store.save(); render();
    if (running && !current && !inboundBusy && !countdown) scheduleNext();
  }

  async function fetchSheet(url) {
    const msg = $("importMsg");
    const m = String(url).match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
    if (!m) { msg.className = "msg bad"; msg.textContent = "That doesn't look like a Google Sheets link."; return; }
    const gid = (String(url).match(/[#&?]gid=(\d+)/) || [])[1] || "0";
    msg.className = "msg"; msg.textContent = "Loading sheet…";
    try {
      const res = await fetch(`https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv&gid=${gid}`, { credentials: "include" });
      const text = await res.text();
      if (!res.ok || /^\s*<!DOCTYPE html|<html/i.test(text)) {
        throw new Error("Google didn't return the sheet. Make sure you're signed in to Google in this Chrome and can open the sheet, or use Option B.");
      }
      addSheet(text, $("sheetName").value);
    } catch (err) {
      msg.className = "msg bad";
      msg.textContent = err.message.startsWith("Google") ? err.message : "Couldn't load the sheet (" + err.message + "). Use Option B instead.";
    }
  }

  // ---------- Zoom Smart Embed bridge ----------
  function zoomPost(msg) {
    try { iframe.contentWindow.postMessage(msg, ZOOM_ORIGIN); } catch (e) { console.warn("postMessage failed", e); }
  }
  function initZoom() {
    zoomPost({
      type: "zp-init-config",
      data: { enableSavingLog: false, enableAutoLog: false, enableContactSearching: false, enableContactMatching: false }
    });
  }
  iframe.addEventListener("load", () => {
    setTimeout(initZoom, 1500);
    if (!zoomSeen) $("zoomState").textContent = "Loaded · sign in if asked";
  });
  iframe.src = ZOOM_URL;

  window.addEventListener("message", (e) => {
    if (e.origin !== ZOOM_ORIGIN || !e.data || typeof e.data !== "object") return;
    if (!zoomSeen) { zoomSeen = true; $("zoomState").textContent = "Connected"; }
    const type = e.data.type;
    const d = e.data.data || e.data;
    switch (type) {
      case "zp-call-ringing-event": onRinging(d); break;
      case "zp-call-connected-event": onConnected(d); break;
      case "zp-call-ended-event": onEnded(d); break;
      case "zp-call-log-completed-event": onLog(d); break;
    }
  });

  const isInbound = (d) => String(d.direction || "").toLowerCase() === "inbound";
  const calleeMatches = (d, lead) => {
    const n = d.callee && (d.callee.phoneNumber || d.callee.number);
    if (!n) return viaPanel(); // calls from other PCs share this Zoom login: need the number to be sure
    return last10(n) === last10(lead.phone);
  };
  const leadById = (id) => leads.find((l) => l.id === id);

  // ---------- calls that are on another PC ----------
  // Every PC shares one Zoom login, so Zoom's panel can show a call that another PC is on. Such a call never holds this
  // PC up, and it is covered here so nobody hangs it up by mistake.
  const PANEL_HINT = "Sign in here once with your Zoom account. Calls are placed from this panel.";
  const APP_HINT = "Calls are made by the Zoom app on this PC. Signing in here is optional: it lets the dialer see by itself when calls are answered or end.";
  let other = null; // the call in the panel that isn't this dialer's: { callId, num, inbound, pc, who, hide, show }
  let phoneHidden = false, peekId = null, myCall = ""; // myCall: number of the call this dialer has going, also after Skip
  try { phoneHidden = localStorage.getItem("shd-phonehidden") === "1"; } catch { /* ignore */ }
  const calleeNum = (d) => last10((d.callee && (d.callee.phoneNumber || d.callee.number)) || "");
  const sameCall = (d) => !!other && (d.callId ? other.callId === d.callId : !!other.num && other.num === calleeNum(d));
  function noteOther(d, inbound) {
    if (!sameCall(d)) { other = { callId: d.callId, num: inbound ? "" : calleeNum(d), inbound, at: Date.now() }; setTimeout(() => syncPhone(), 5100); }
    if (cloud.started && !cloud.busy) cloudSoon(300, true); // find out which PC it is
    syncPhone();
  }
  function clearOther(d) { if (other && (!d || sameCall(d))) { other = null; syncPhone(); } }
  function syncPhone() {
    if (other && !other.pc && other.num) {
      const l = leads.find((x) => last10(x.phone) === other.num && inCall(x) && x.by && x.by !== settings.pcNumber);
      if (l) { other.pc = l.by; other.who = l.name || l.display; }
    }
    // Just opened, or Zoom hasn't said anything: the shared list still knows who is on a call right now.
    let busy = null;
    if (!other && auto !== "on" && !(current && current.callId)) {
      const l = leads.find((x) => inCall(x) && x.by && x.by !== settings.pcNumber && x.claim && dbNow() - x.claim.at < 150000);
      if (l) busy = { pc: l.by, who: l.name || l.display, id: l.id };
    }
    const theirCall = other && (other.pc || other.hide) ? other : busy;
    const theirs = !!theirCall;
    const peek = !!(theirCall && (theirCall === busy ? peekId === busy.id : other.show));
    const setup = auto === "setup" || (auto === "test" && autoAsk);
    const mine = settings.pcNumber === PANEL_PC; // nothing about other PCs is shown here
    // Only this PC's own call can be touched here: while others are on calls, the panel opens for our call and is locked the rest of the time.
    const own = !!myCall, others = mine && (othersCall() || !!(other && other.pc));
    const lock = mine && !setup && !own && (others || !!(other && !other.inbound && Date.now() - other.at < 5000)); // new call: first see whose it is
    const pick = lock && panelMin && !panelUsed; // keypad view: only the other PCs' call bar is covered, Device can be picked
    const cover = !setup && (phoneHidden || (mine ? (lock && !pick) || (panelTaken && !panelFresh) : theirs && !peek));
    $("phoneStrip").hidden = !(mine && (own || pick) && others && !cover); $("phoneStrip").classList.toggle("bar", pick);
    $("phoneDevice").hidden = !(lock && cover && !phoneHidden && !panelTaken && !running && !current);
    $("phoneCover").hidden = !cover;
    $("phoneCoverTitle").textContent = theirs ? (theirCall.pc ? `${pcName(theirCall.pc)} is on a call` : "Another PC is on a call") : "Zoom panel hidden";
    $("phoneCoverText").textContent = (theirs && theirCall.who ? `With ${theirCall.who}. ` : "") + (theirs ? "You can keep dialing here." : "Calls still go out from the Zoom app on this PC.");
    const hole = mine && panelTaken && !panelFresh, box = $("phoneCover");
    box.classList.toggle("hole", hole);
    if (hole) {
      $("phoneCoverTitle").textContent = "Press Minimize once"; $("phoneCoverText").textContent = "After that your calls go by themselves.";
      const w = box.offsetWidth, h = box.offsetHeight, x = w / 2 + 79; // where Zoom draws Minimize
      box.style.clipPath = `path(evenodd, "M0 0H${w}V${h}H0Z M${x - 40} 304H${x + 40}V396H${x - 40}Z")`;
    } else box.style.clipPath = "";
    if (lock && !hole) { $("phoneCoverTitle").textContent = "Your call buttons show here"; $("phoneCoverText").textContent = "They open by themselves when your call starts."; }
    $("phoneCoverBtn").hidden = $("phoneToggle").hidden = mine && (panelTaken || lock);
    $("phoneCoverSet").hidden = true; // only from Settings: it needs a Zoom login of its own
    $("phoneToggle").textContent = cover ? "Show" : "Hide";
    const note = setup || ((!cover || lock) && (mine ? !!other && other.inbound : !!other || theirs));
    $("phoneNote").hidden = !note;
    $("phoneNoteNo").hidden = !(setup && autoAsk);
    $("phoneNoteBtn").hidden = false;
    if (setup) {
      $("phoneNoteText").textContent = autoAsk ? "Did Zoom on this computer make the call?"
        : (autoWrong ? "Then it's the other one: click Device below and pick the other computer in the list." : "One time on this PC: click Device below the keypad and pick this computer.") + (picked ? " Now press Start dialing." : " If a call is showing, press Minimize first.");
      $("phoneNoteBtn").textContent = autoAsk ? "Yes, this computer" : "I picked this computer"; $("phoneNoteBtn").hidden = !autoAsk && picked;
      return;
    }
    if (note) {
      $("phoneNoteText").textContent = theirs ? `${theirCall === busy ? "This may be" : "This is"} ${theirCall.pc ? pcName(theirCall.pc) : "another PC"}'s call. Hanging up here ends it for them.`
        : other && other.inbound ? "Incoming call. Is another PC taking it?" : "This call wasn't started by this dialer.";
      $("phoneNoteBtn").textContent = theirs ? "Hide it" : "It's on another PC, keep dialing here";
    }
  }
  function showPhone(on) {
    phoneHidden = !on;
    if (other) other.show = on;
    const l = on && leads.find((x) => inCall(x) && x.by && x.by !== settings.pcNumber);
    peekId = l ? l.id : null;
    try { localStorage.setItem("shd-phonehidden", phoneHidden ? "1" : "0"); } catch { /* ignore */ }
    syncPhone();
  }
  $("phoneToggle").addEventListener("click", () => showPhone(!$("phoneCover").hidden));
  $("phoneCoverBtn").addEventListener("click", () => showPhone(true));
  $("phoneDevice").addEventListener("click", () => { // open the panel again, the same way as after F5
    if (current || running) return;
    panelFresh = true; panelMin = panelUsed = false; zoomSeen = false; iframe.src = ZOOM_URL; checkPanel();
  });
  $("phoneCoverSet").addEventListener("click", () => autoOn(true));
  $("phoneNoteNo").addEventListener("click", () => autoAnswer(false));
  $("phoneNoteBtn").addEventListener("click", () => {
    if (auto === "test" && autoAsk) { autoAnswer(true); return; }
    if (auto === "setup") { picked = true; syncPhone(); if (!current) setStatus("wait", "Ready. Press Start dialing."); return; }
    if (!other) { peekId = null; syncPhone(); return; }
    other.hide = true; other.show = false;
    if (other.inbound && inboundBusy) {
      inboundBusy = false;
      if (running) maybeResume(); else if (!current) readyStatus();
      render();
    }
    syncPhone();
  });

  // ---------- calls that start by themselves, on this PC ----------
  // Chrome opens the Zoom app only after a click, so with that a hidden tab can't call. Zoom's panel needs no click, but
  // it calls from the computer picked under Device in the panel. So each PC picks its own once, and the first call checks it.
  // "" = off, "setup" = pick the device, "test" = first call, did it ring here?, "on" = works
  // Off unless switched on for this PC in Settings: while PCs share one Zoom login, the panel can ring another computer,
  // and one PC's call stops the other's from starting. (The name changed in v1.12.3, so every PC goes back to off once.)
  const AUTO_KEY = "shd-auto3";
  let auto = "", autoAsk = false, autoWrong = false, picked = false;
  try { const a = localStorage.getItem(AUTO_KEY); if (a === "on" || a === "setup") auto = a; else if (a === "test") auto = "setup"; } catch { /* ignore */ }
  // PC 2 (the owner's) is the computer picked under Device in the panel, so it calls through the panel without a click unless it was
  // switched off there. The other PCs keep to their own Zoom app: from the panel, their calls would ring on PC 2.
  const PANEL_PC = 2;
  // Several PCs can be on different calls at once this way. One catch: opened (F5) while another PC is on a call, Zoom's panel shows that
  // call and won't start ours until it is minimized. So then everything but its Minimize button is covered, for that one press.
  let panelTaken = true, panelFresh = true, panelMin = false, panelUsed = false; // panelMin: Minimize was pressed since it opened; panelUsed: it has made a call since
  // Zoom's panel forgets the computer under Device each time it opens, so the first call after that leaves time to pick it.
  const PICK_MS = 8000;
  const othersCall = () => leads.some((x) => inCall(x) && x.by && x.by !== settings.pcNumber && x.claim && dbNow() - x.claim.at < 150000);
  const panelPc = () => settings.pcNumber === PANEL_PC;
  function checkPanel() {
    if (settings.pcNumber !== PANEL_PC) return;
    if (panelFresh) { panelFresh = false; panelTaken = othersCall(); }
    else if (panelTaken && !othersCall() && (!current || current.waitMin)) { // that call is over: open the panel fresh
      panelFresh = true; zoomSeen = false; panelMin = panelUsed = false; iframe.src = ZOOM_URL; if (current) panelFree(PICK_MS); return;
    }
    syncPhone();
  }
  function panelFree(ms) { // the panel can call: start the call that was waiting for it
    panelTaken = false; syncPhone();
    const c = current;
    if (c && c.waitMin) setStatus("dialing", `Check that Device on the right is this computer. Calling in ${ms / 1000} seconds.`);
    if (c && c.waitMin) setTimeout(() => { if (current === c && c.waitMin) panelCall(); }, ms);
  }
  // The covered panel leaves only Minimize to press, so focus going into it means it was pressed.
  window.addEventListener("blur", () => setTimeout(() => { if (panelPc() && panelTaken && !panelFresh && document.activeElement === iframe) { panelMin = true; panelFree(PICK_MS); } }, 0));
  function panelCall() {
    const c = current, lead = c && leadById(c.leadId);
    if (!lead) return;
    clearTimeout(watchdog); c.stuck = false; syncAgain();
    if (panelPc() && panelTaken) {
      c.waitMin = true; syncPhone();
      setStatus("error", "One time: press Minimize on the right. Then calls go by themselves.");
      return;
    }
    c.waitMin = false;
    setStatus("dialing", `Dialing ${lead.name || lead.display} (try ${lead.attempts} of ${settings.maxAttempts})`);
    zoomPost({ type: "zp-make-call", number: lead.phone, autoDial: true, data: { number: lead.phone, autoDial: true } });
    watchdog = setTimeout(() => {
      if (current !== c || c.callId || lead.status !== "dialing") return;
      if (!c.again) { c.again = true; panelCall(); return; } // once more by itself
      c.again = false; c.stuck = true; syncAgain();
      setStatus("error", `Zoom didn't start the call to ${lead.name || lead.display}. Press Call again.`);
    }, DIAL_TIMEOUT_MS);
  }
  function autoDefault() {
    let kept = ""; try { kept = localStorage.getItem(AUTO_KEY); } catch { /* ignore */ }
    if (kept !== null || auto || current || settings.pcNumber !== PANEL_PC) return;
    auto = "on"; $("autoHere").checked = true; syncHint(); syncPhone();
  }
  // Nothing is dialed through the panel until somebody here says this computer is picked under Device.
  function needsPick() {
    if (auto !== "setup" || picked) return false;
    setStatus("error", "Not calling yet. On the right, pick this computer under Device, then press \"I picked this computer\".");
    syncPhone(); return true;
  }
  const viaPanel = () => (auto === "on" || auto === "test" || settings.callVia === "panel");
  function setAuto(to) {
    auto = to;
    if (to !== "test") autoAsk = false;
    try { localStorage.setItem(AUTO_KEY, to); } catch { /* ignore */ }
    $("autoHere").checked = !!to;
    syncHint(); syncPhone();
  }
  function autoOn(on) {
    autoWrong = false; picked = false;
    if (on) {
      pause(true); setAuto("setup");
      if (!current) setStatus("wait", "Under Device in the Zoom panel, pick this computer. Then press Start dialing.");
    } else setAuto("");
    render();
  }
  function autoAnswer(here) {
    autoAsk = false; autoWrong = !here; picked = false;
    if (here) { setAuto("on"); if (running && !current) scheduleNext(); return; }
    setAuto("setup"); pause(true);
    setStatus("wait", "Under Device in the Zoom panel, pick the other computer in the list. Then press Start dialing.");
  }
  $("autoHere").addEventListener("change", () => autoOn($("autoHere").checked));
  $("cAuto").addEventListener("click", () => autoOn(true));
  function syncHint() {
    $("phoneHint").textContent = auto ? "Calls start by themselves from the computer picked under Device in this panel, even while you're in another tab."
      : settings.callVia === "panel" ? PANEL_HINT : APP_HINT;
  }

  function onRinging(d) {
    if (sameCall(d) && other.hide) return;
    if (isInbound(d)) { noteOther(d, true); inboundBusy = true; cancelCountdown(); setStatus("wait", "Incoming call. Dialer is holding."); return; }
    const lead = current && leadById(current.leadId);
    if (!lead || !calleeMatches(d, lead)) { noteOther(d, false); return; }
    clearOther();
    clearTimeout(watchdog);
    current.callId = d.callId || "yes"; zoomRang(); myCall = last10(lead.phone); panelUsed = true; syncPhone();
    lead.status = "ringing";
    setStatus("dialing", `Ringing ${lead.name || lead.display} (try ${lead.attempts} of ${settings.maxAttempts})`);
    render();
  }

  function onConnected(d) {
    if (sameCall(d) && other.hide) return;
    if (isInbound(d)) { noteOther(d, true); inboundBusy = true; cancelCountdown(); setStatus("live", "On an incoming call. Dialer is holding."); return; }
    const lead = current && leadById(current.leadId);
    if (!lead || !calleeMatches(d, lead)) { noteOther(d, false); return; }
    clearOther();
    clearTimeout(watchdog);
    current.callId = current.callId || d.callId || "yes"; zoomRang(); myCall = last10(lead.phone); panelUsed = true; syncPhone();
    current.connected = true;
    lead.status = "live";
    setStatus("live", `Connected: ${lead.name || lead.display}. Dialer waits until you hang up.`);
    render();
  }

  function onEnded(d) {
    const dismissed = sameCall(d) && other.hide;
    if (!isInbound(d) && myCall && calleeNum(d) === myCall) { myCall = ""; syncPhone(); }
    if (panelPc() && panelTaken && !isInbound(d)) panelFree(PICK_MS); // the other PC's call is over
    clearOther(d);
    if (isInbound(d)) {
      if (dismissed) return; // this PC had already gone back to work
      inboundBusy = false;
      if (!current) afterCall();
      return;
    }
    const lead = current && leadById(current.leadId);
    if (!lead || !calleeMatches(d, lead)) return;
    clearTimeout(watchdog);
    lead.lastCall = stamp();
    if (lead.sale) {
      lead.status = "sale"; lead.result = "Sale made";
    } else if (current.connected) {
      lead.status = "talked";
      lead.result = "Answered";
    } else {
      lead.result = d.result === "rejected" ? "Rejected" : "No answer";
      lead.status = lead.attempts >= settings.maxAttempts ? "noanswer" : "retry";
    }
    current = null;
    store.save(); render();
    afterCall();
  }

  function onLog(d) {
    // Richer result (Busy, Voicemail, Wrong Number...) arrives a little later.
    const n = d.callee && (d.callee.number || d.callee.phoneNumber);
    if (!n || isInbound(d)) return;
    const lead = leads.find((l) => last10(l.phone) === last10(n));
    if (lead && isMine(lead) && d.result && lead.status !== "live") { lead.result = String(d.result); store.save(); render(); }
  }

  // ---------- dialing engine ----------
  function candidates() {
    return leads.filter((l) => (l.status === "pending" || l.status === "retry") && l.attempts < settings.maxAttempts
      && !takenBy(l) && sheetActive(l) && !isDnc(l) && !l.sale && stateAllowed(l));
  }
  function pickNext() {
    const c = candidates();
    const ok = c.filter(inHours);
    if (!ok.length) return { lead: null, blocked: c.length };
    if (settings.retryMode === "now") {
      const last = ok.find((l) => l.id === lastLeadId && l.status === "retry");
      if (last) return { lead: last };
      return { lead: ok[0] };
    }
    return { lead: ok.find((l) => l.status === "pending") || ok[0] };
  }

  function afterCall() {
    if (!running || current || inboundBusy) { if (!running && !current) setStatus("idle", "Paused."); return; }
    scheduleNext();
  }

  function scheduleNext(gapMs) {
    cancelCountdown();
    if (auto === "test" && autoAsk) { setStatus("wait", "Did Zoom on this computer make that call? Answer on the right to go on."); return; }
    const { lead, blocked } = pickNext();
    if (!lead) {
      running = false; if (view === "card") setView("leads"); syncButtons();
      setStatus("idle", blocked
        ? `Stopped: ${blocked} leads left, but it's outside 8am–9pm in their time zones.`
        : "Done. Every lead on your sheets has been called.");
      return;
    }
    upNext(lead, gapMs === undefined ? settings.gapSec * 1000 : gapMs, false);
  }
  // Count down to a customer while reserving them, and dial once both are done.
  function upNext(lead, gapMs, manual) {
    cancelCountdown();
    const cd = countdown = { leadId: lead.id, endsAt: Date.now() + gapMs, timer: null, ok: false };
    const who = lead.name || lead.display;
    const tick = () => {
      if (countdown !== cd) return;
      const s = Math.max(0, Math.ceil((cd.endsAt - Date.now()) / 1000));
      if (s <= 0 && cd.ok) { countdown = null; dial(leadById(cd.leadId)); return; }
      setStatus("wait", s > 0 ? `Next: ${who} in ${s}s` : `Next: ${who}. Checking that no other PC is calling them…`);
      cd.timer = setTimeout(tick, 250);
    };
    tick();
    render();
    reserve(lead, manual).then((res) => {
      if (countdown !== cd) return;
      const l = leadById(cd.leadId);
      if (res === "ok" && l && (manual || candidates().includes(l))) { cd.ok = true; return; }
      cancelCountdown();
      if (res === "offline") {
        setStatus("error", "Can't reach the shared list, so the dialer is waiting. " + (running ? "Trying again…" : "Check the internet and try again."));
        if (running) countdown = { leadId: cd.leadId, endsAt: 0, ok: false, timer: setTimeout(() => { countdown = null; if (running) scheduleNext(0); }, 5000) };
        return;
      }
      if (running) { scheduleNext(0); return; }
      const t = l && takenBy(l);
      setStatus("idle", t ? `${pcName(t)} is calling ${who} now.` : `${who} isn't available to call any more.`);
      render();
    });
  }
  // Every PC shares one list, so a customer is reserved before each call: get the latest list, write this PC's
  // reservation, wait long enough for any other PC's to land, then look again. Whoever is written there may call.
  const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const RESERVE_WAIT_MS = 3000;
  const RESERVE_SLOWEST_MS = 8000;
  async function reserve(lead, manual) {
    for (let i = 0; cloud.busy && i < 150; i++) await sleep(100);
    if (cloud.busy || !cloud.started) return "offline";
    cloud.busy = true; clearTimeout(cloud.timer); clearTimeout(cloud.pushTimer);
    const mine = () => { const l = leadById(lead.id); return l && !takenBy(l) && !inCall(l) && (manual || candidates().includes(l)) ? l : null; };
    try {
      for (let tries = 0; tries < 4; tries++) {
        const t0 = Date.now();
        await cloudPull();
        const l = mine(); if (!l) return "taken";
        l.claim = myClaim();
        await cloudPush();
        // On slow internet, wait longer before the last look, so a call another PC just started shows up here.
        const took = Date.now() - t0;
        if (took > RESERVE_SLOWEST_MS) continue; // far too slow to be sure: go round again
        await sleep(took > RESERVE_WAIT_MS * 0.9 ? Math.max(RESERVE_WAIT_MS, took * 2.5) : RESERVE_WAIT_MS);
        await cloudPull();
        if (!mine()) return "taken";
        setOnline(true); return "ok";
      }
      return "offline";
    } catch (err) {
      if (err.signedOut || err.notAllowed) authLost(err); else setOnline(false, err);
      return "offline";
    } finally {
      cloud.busy = false; cloud.again = false;
      if (cloud.started) cloud.timer = setTimeout(() => cloudCycle(true), 300);
    }
  }
  // The Call buttons: the same check, without the wait between calls.
  function callNow(l) { if (l && !current && !inboundBusy && !needsPick()) upNext(l, 0, true); }
  function cancelCountdown() { if (countdown) { clearTimeout(countdown.timer); countdown = null; } }

  function dial(lead) {
    if (!lead || current || inboundBusy) return;
    if (isDnc(lead)) {
      setStatus("error", `Not dialed: ${lead.display} is on your Do Not Call list.`);
      render();
      if (running) setTimeout(afterCall, 1500);
      return;
    }
    const why = blockReason(lead.phone);
    if (why) {
      lead.status = "blocked"; lead.result = why; store.save(); render();
      setStatus("error", `Not dialed: ${lead.display} is "${why}". Your plan only covers US & Canada.`);
      if (running) setTimeout(afterCall, 1500);
      return;
    }
    lead.attempts += 1;
    lead.by = settings.pcNumber; lead.claim = myClaim();
    lead.status = "dialing";
    lastLeadId = lead.id;
    current = { leadId: lead.id, callId: null, connected: false, startedAt: Date.now(), app: false };
    clearTimeout(watchdog);
    if (auto === "setup") setAuto("test");
    if (!viaPanel()) {
      current.app = true;
      // The Zoom app on this PC places the call, so it never goes to another PC's Zoom.
      if (canLaunch) launchCall(lead);
      else {
        current.needClick = true;
        setStatus("error", `Ready to call ${lead.name || lead.display}. Click anywhere on this page.`);
      }
      store.save(); render();
      return;
    }
    panelCall();
    if (auto === "test") { autoAsk = true; syncPhone(); }
    store.save(); render();
  }

  // While a call is on, say so once a minute. After a crash the customer is freed, but never during a real call.
  setInterval(() => {
    const l = current && !current.needClick && leadById(current.leadId);
    if (l && cloud.started) { l.claim = myClaim(); store.save(); }
  }, 60000);

  // ---------- calling through the Zoom app on this PC ----------
  let zoomLaunchAt = 0;
  // Chrome opens the Zoom app only once per click or key press on this page, and silently ignores the rest.
  // So when nobody has clicked since the last call, the dialer asks for a click instead of pretending to call.
  let canLaunch = true;
  function onUserInput(e) {
    if (!e.isTrusted) return;
    canLaunch = true;
    if (!current || !current.needClick) return;
    if (e.type === "keydown" && !["Enter", " "].includes(e.key)) return;
    if (e.target.closest && e.target.closest("button, a, select, input")) return; // Pause, Skip and the rest keep their own job
    const lead = leadById(current.leadId);
    if (lead) { launchCall(lead); render(); }
  }
  document.addEventListener("click", onUserInput, true);
  document.addEventListener("keydown", onUserInput, true);
  function launchCall(lead) {
    if (current) current.needClick = false;
    setStatus("dialing", `Calling ${lead.name || lead.display} in the Zoom app on this PC (try ${lead.attempts} of ${settings.maxAttempts}). When the call ends, press Answered or No answer.`);
    openZoomApp(lead.phone);
  }
  // Paused before the click: nobody was called, so the try doesn't count.
  function undoUncalled() {
    const lead = current && (current.needClick || current.waitMin) && leadById(current.leadId);
    if (!lead) return;
    lead.attempts = Math.max(0, lead.attempts - 1);
    lead.status = lead.attempts ? "retry" : "pending";
    delete lead.claim; delete lead.by;
    current = null; store.save();
  }
  // Zoom versions differ in how they take a number from a link: some open without calling.
  // "Try another way" on the card moves to the next way, and each PC remembers the one that works there.
  const ZOOM_LINKS = [
    (n) => "zoomphonecall://" + n,           // zoomphonecall://+12155550100 (the usual way)
    (n) => "zoomphonecall://" + n + "?",     // some Zoom versions only call with "?" on the end
    (n) => "callto:" + n,
    (n) => "tel:" + n,
    (n) => "zoomphonecall://" + n.replace("+", "")
  ];
  let zoomLink = 0;
  try { const z = parseInt(localStorage.getItem("shd-zoomlink"), 10); if (z >= 0 && z < ZOOM_LINKS.length) zoomLink = z; } catch { /* ignore */ }
  function openZoomApp(e164) {
    zoomLaunchAt = Date.now(); canLaunch = false;
    const num = String(e164 || "").replace(/[^\d+]/g, "");
    try { window.location.href = ZOOM_LINKS[zoomLink](num); } catch { /* ignore */ }
    watchZoom();
  }
  // Zoom can take the number and do nothing with it. When it hasn't rung after a few seconds, say so and offer "Call again",
  // which hands the number over another way. The way that rings is kept for this PC.
  let zoomTimer = null;
  function watchZoom() {
    clearTimeout(zoomTimer);
    const c = current; if (!c) return;
    c.stuck = false; (c.tried = c.tried || []).push(zoomLink); syncAgain();
    if (settings.pcNumber !== PANEL_PC) return; // the other PCs stay as they were
    zoomTimer = setTimeout(() => {
      const l = current === c && leadById(c.leadId);
      if (!l || c.callId || c.connected || c.needClick) return;
      c.stuck = true; syncAgain();
      setStatus("error", `Zoom isn't calling ${l.name || l.display}? Press Call again.`);
    }, 8000);
  }
  const syncAgain = () => { $("btnAgain").hidden = !(current && current.stuck); };
  function zoomRang() {
    clearTimeout(zoomTimer);
    if (current && current.app) { current.stuck = false; try { localStorage.setItem("shd-zoomlink", String(zoomLink)); } catch { /* ignore */ } }
  }
  function callAgain() {
    const l = current && leadById(current.leadId);
    if (!l) return;
    if (!current.app) { panelCall(); return; }
    const ways = [0, 1, 4, 2, 3], left = ways.filter((w) => !current.tried.includes(w)); // the ones that call by themselves first
    if (!left.length) current.tried = [];
    zoomLink = left.length ? left[0] : 0;
    try { localStorage.setItem("shd-zoomlink", String(zoomLink)); } catch { /* ignore */ }
    current.needClick = false;
    setStatus("dialing", `Calling ${l.name || l.display} again (way ${zoomLink + 1} of ${ZOOM_LINKS.length}). When the call ends, press Answered or No answer.`);
    openZoomApp(l.phone); render();
  }
  // The agent tells the dialer how the call went (used when the Zoom panel isn't reporting calls).
  function finishAppCall(answered) {
    if (!current) return;
    const lead = leadById(current.leadId);
    clearTimeout(watchdog);
    if (lead) {
      lead.lastCall = stamp();
      if (lead.sale) { lead.status = "sale"; lead.result = "Sale made"; }
      else if (answered || current.connected) { lead.status = "talked"; lead.result = "Answered"; }
      else { lead.result = "No answer"; lead.status = lead.attempts >= settings.maxAttempts ? "noanswer" : "retry"; }
    }
    current = null; myCall = ""; syncPhone();
    store.save(); render();
    if (running) afterCall(); else setStatus("idle", "Paused.");
  }
  const hangUpWhere = () => (viaPanel() ? "the Zoom panel" : "the Zoom app");

  // ---------- one dialing tab per computer ----------
  // Two dialer tabs would both call from this PC's Zoom, and All PCs shows only one of them. The tab where Start was pressed
  // last is the one that dials; the others stop. A pause stops every tab on this computer.
  const tabs = (() => { try { return new BroadcastChannel("shd-tabs"); } catch { return null; } })();
  const tellTabs = (what) => { try { if (tabs) tabs.postMessage({ what, sid: TAB }); } catch { /* ignore */ } };
  const TAB = Math.random().toString(36).slice(2);
  if (tabs) tabs.onmessage = (e) => {
    const m = e.data || {};
    if (m.sid === TAB) return;
    if (m.what === "start" && current) { tellTabs("busy"); return; } // on a call here: this tab stays the one
    if (!(running || countdown)) return;
    if (m.what === "busy" && !current) { pause(true); setStatus("error", "Another dialer tab on this computer is on a call. Use that tab, or close it."); }
    else if (m.what === "start") { pause(true); setStatus(current ? "live" : "idle", "Paused here: the dialer was started in another tab on this computer."); }
    else if (m.what === "pause") pause(true);
  };
  function start(fromCloud) {
    if (!leads.length) { if (cloud.role === "admin") setView("import"); setStatus("idle", cloud.role === "admin" ? "Add a sheet first." : "No customers yet. The admin adds the sheets."); return; }
    if (cloud.role && !settings.pcNumber) { readyStatus(); return; }
    if (needsPick()) return;
    tellTabs("start");
    running = true; setView("card"); syncButtons();
    if (cloud.started) cloudSoon(200, true); // show it under All PCs
    if (current) { setStatus("live", "On a call. Dialing resumes after it ends."); return; }
    if (inboundBusy) { setStatus("wait", "Incoming call. Dialer is holding."); return; }
    scheduleNext(fromCloud === true ? undefined : 0);
  }
  function pause(fromCloud) {
    running = false; syncButtons();
    if (fromCloud !== true) tellTabs("pause");
    if (cloud.started) cloudSoon(200, true);
    cancelCountdown(); undoUncalled();
    setStatus(current ? "live" : "idle", current ? "Paused. Finish this call; no new calls will start." : "Paused.");
    render();
  }
  function skip() {
    if (countdown) {
      const lead = leadById(countdown.leadId);
      cancelCountdown();
      if (lead) { lead.status = "skipped"; lead.result = "Skipped"; }
      store.save();
      if (running) scheduleNext(); else render();
      return;
    }
    if (current) {
      const lead = leadById(current.leadId);
      if (lead && lead.status === "live") { setStatus("live", `You're on a live call. Hang up in ${hangUpWhere()} to move on.`); return; }
      clearTimeout(watchdog);
      if (lead) { lead.status = "skipped"; lead.result = "Skipped"; }
      current = null;
      store.save(); render();
      setStatus("wait", `Skipped. Hang up the ringing call in ${hangUpWhere()} if it's still going.`);
      if (running) setTimeout(afterCall, 1500);
    }
  }

  // ---------- UI ----------
  function setStatus(state, text) {
    $("statusBox").dataset.state = state; $("statusText").textContent = text;
    document.title = (state === "error" ? "(!) Needs you - " : state === "live" ? "On a call - " : "") + "Sky High Dialer"; // seen from other tabs
  }
  function syncButtons() { $("btnStart").hidden = running; $("btnPause").hidden = !running; }

  const LABEL = { pending: "Not called", dialing: "Dialing", ringing: "Ringing", live: "On call", talked: "Answered",
    retry: "Will retry", noanswer: "No answer", skipped: "Skipped", error: "Error", blocked: "Not dialed", sale: "Sale made" };

  function render() {
    syncPhone(); syncAgain();
    const tbody = $("rows");
    tbody.textContent = "";
    $("empty").hidden = leads.length > 0;
    renderSheets();
    renderSales();
    renderCard();
    if (view === "search") renderSearch();
    renderDnc();
    renderStates();
    const rb = $("btnRestart");
    rb.querySelector(".nav-label").textContent = armedRestart === "all" ? "Click again to clear all" : "Start over";
    rb.classList.toggle("armed", armedRestart === "all");
    rb.disabled = !leads.length || !!current;
    const counts = {};
    let shown = 0;
    leads.forEach((l) => {
      const taken = takenBy(l);
      shown++;
      counts[l.status] = (counts[l.status] || 0) + 1;
      const tr = document.createElement("tr");
      if ((current && current.leadId === l.id) || (countdown && countdown.leadId === l.id)) tr.className = "current";
      const td = (cls, text) => { const c = document.createElement("td"); if (cls) c.className = cls; c.textContent = text; tr.appendChild(c); return c; };
      td("num", shown);
      td("name", l.name || "—");
      td("tel", l.display);
      const sh = sheetOf(l);
      td("sheetname", (sh ? sh.name : "—") + (l.by ? ` · PC ${l.by}` : ""));
      const lt = td("", localTimeText(l));
      if (l.state && settings.hoursGuard && !inHours(l)) lt.className = "lt-off";
      td("tries", `${l.attempts}/${settings.maxAttempts}`);
      const res = td("", "");
      const pill = document.createElement("span");
      const waiting = l.status === "pending" || l.status === "retry";
      const dncd = isDnc(l) && (waiting || l.status === "blocked");
      const sheetOff = waiting && !dncd && !sheetActive(l);
      const stateOff = waiting && !dncd && !sheetOff && !stateAllowed(l);
      const outOfHours = waiting && !dncd && !sheetOff && !stateOff && !inHours(l);
      pill.className = "pill " + (dncd ? "blocked" : sheetOff || stateOff || outOfHours ? "later" : l.status);
      pill.textContent = dncd ? "Do not call" : sheetOff ? "Sheet off" : stateOff ? "State off" : outOfHours ? "Outside hours" : (l.status === "noanswer" || l.status === "error" || l.status === "blocked") && l.result ? l.result : LABEL[l.status] || l.status;
      if (l.result && l.status === "retry") pill.title = l.result;
      res.appendChild(pill);
      const act = td("", "");
      const wrap = document.createElement("div"); wrap.className = "row-actions";
      const btn = (label, fn, title) => { const b = document.createElement("button"); b.type = "button"; b.className = "btn tiny"; b.textContent = label; if (title) b.title = title; b.addEventListener("click", fn); wrap.appendChild(b); return b; };
      const busy = !!current || inboundBusy;
      const callBtn = btn("Call", () => callNow(l), "Call this lead now");
      callBtn.disabled = busy || !!taken;
      if (taken) callBtn.title = `${pcName(taken)} is calling this customer now`;
      if (l.status === "blocked" || isDnc(l)) callBtn.disabled = true;
      if (!["pending", "dialing", "ringing", "live", "blocked"].includes(l.status)) {
        btn("Retry", () => { l.status = "retry"; l.rst = dbNow(); delete l.claim; if (l.attempts >= settings.maxAttempts) l.attempts = settings.maxAttempts - 1; store.save(); render(); }, "Put back in the queue");
      }
      const dncBtn = btn(isDnc(l) ? "Undo DNC" : "DNC", () => toggleDnc(l), isDnc(l) ? "Take this number off Do Not Call" : "Never call this number");
      dncBtn.classList.add("danger");
      const saleBtn = btn(l.sale ? "Undo sale" : "Sale", () => toggleSale(l), l.sale ? "Take the sale mark off" : "Mark this customer as a sale (never auto-dialed again)");
      saleBtn.classList.add("sale");
      act.appendChild(wrap);
      tbody.appendChild(tr);
    });
    const c = $("counts"); c.textContent = "";
    const chip = (t) => { const s = document.createElement("span"); s.className = "chip"; s.textContent = t; c.appendChild(s); };
    if (leads.length) {
      if (settings.pcNumber) chip(`PC ${settings.pcNumber}`);
      if (settings.statesOnly) chip(`Dialing ${settings.statesOnly.length} state${settings.statesOnly.length === 1 ? "" : "s"}`);
      chip(`${shown} leads`);
      chip(`${candidates().length} to call`);
      chip(`${counts.talked || 0} answered`);
      chip(`${counts.noanswer || 0} no answer`);
      if (counts.blocked) chip(`${counts.blocked} not dialed (would cost extra)`);
      const dncMine = leads.filter(isDnc).length;
      if (dncMine) chip(`${dncMine} on Do Not Call`);
    }
    setN("nLeads", shown);
    setN("nDnc", dnc.size);
    $("nStates").textContent = settings.statesOnly ? `${settings.statesOnly.length} on` : "";
  }

  // ---------- Do Not Call list ----------
  const PHONE_IN_TEXT = /(?:\+?1[\s.\-]?)?\(?\d{3}\)?[\s.\-]?\d{3}[\s.\-]?\d{4}/g;
  function numbersIn(text) {
    const found = [];
    for (const m of String(text || "").match(PHONE_IN_TEXT) || []) { const e = toE164(m); if (e) found.push(last10(e)); }
    return found;
  }
  function addDnc(list, source) {
    let added = 0;
    for (const n of list) if (n.length === 10 && !dnc.has(n)) { dnc.add(n); added++; }
    store.save(); render();
    const msg = $("dncMsg");
    msg.className = added ? "msg good" : "msg";
    msg.textContent = added ? `Added ${added} number${added === 1 ? "" : "s"} to Do Not Call${source ? " from " + source : ""}.` : "Those numbers are already on the list (or none were found).";
    return added;
  }
  function toggleSale(lead) {
    lead.sale = !lead.sale;
    const onLine = current && current.leadId === lead.id;
    if (lead.sale) {
      lead.saleAt = stamp();
      setTimeout(() => window.dispatchEvent(new CustomEvent("shd-sale")), 0); // Bebo cheers
      if (!onLine) { lead.prevStatus = lead.status; lead.status = "sale"; }
      lead.result = "Sale made";
      if (countdown && countdown.leadId === lead.id) { cancelCountdown(); if (running) scheduleNext(); }
    } else {
      lead.saleAt = "";
      if (!onLine) lead.status = lead.prevStatus && lead.prevStatus !== "sale" ? lead.prevStatus : "talked";
      lead.result = lead.status === "talked" ? "Answered" : (LABEL[lead.status] || "");
    }
    store.save(); render();
  }
  function toggleDnc(lead) {
    const n = last10(lead.phone);
    if (dnc.has(n)) dnc.delete(n); else dnc.add(n);
    store.save(); render();
  }
  async function addDncFile(f) {
    if (!f) return;
    const msg = $("dncMsg");
    try {
      let rows;
      if (/\.xlsx$/i.test(f.name)) rows = (await window.readXlsx(await f.arrayBuffer())).rows;
      else if (/\.(csv|tsv|txt)$/i.test(f.name)) rows = parseDelimited(await f.text());
      else throw new Error("Use an Excel (.xlsx) or CSV file.");
      const nums = [];
      for (const r of rows) for (const cell of r) nums.push(...numbersIn(cell));
      addDnc(nums, f.name);
    } catch (err) { msg.className = "msg bad"; msg.textContent = err.message; }
    $("dncFile").value = "";
  }
  function renderDnc() {
    $("dncCount").textContent = dnc.size ? `${dnc.size} number${dnc.size === 1 ? "" : "s"}` : "empty";
    const box = $("dncList"); box.textContent = "";
    const q = digits($("dncSearch").value);
    const list = [...dnc].filter((n) => !q || n.includes(q)).sort();
    for (const n of list.slice(0, 300)) {
      const item = document.createElement("span"); item.className = "dnc-item";
      const t = document.createElement("span"); t.textContent = pretty("+1" + n);
      const x = document.createElement("button"); x.type = "button"; x.className = "dnc-x"; x.textContent = "×";
      x.title = "Remove from Do Not Call"; x.setAttribute("aria-label", "Remove " + pretty("+1" + n) + " from Do Not Call");
      x.addEventListener("click", () => { dnc.delete(n); store.save(); render(); });
      item.append(t, x); box.appendChild(item);
    }
    if (list.length > 300) { const more = document.createElement("span"); more.className = "hint"; more.textContent = `…and ${list.length - 300} more. Search to find one.`; box.appendChild(more); }
  }

  // ---------- start over ----------
  // Puts every customer (or one sheet's customers) back to "Not called" so dialing restarts from the top.
  // Do Not Call numbers, sales and numbers blocked for extra cost stay excluded.
  let armedRestart = null;
  function restart(sheetId) {
    if (current) { setStatus("wait", "Finish the current call first, then Start over."); return; }
    cancelCountdown();
    let n = 0;
    for (const l of leads) {
      if (sheetId && l.sheet !== sheetId) continue;
      if (l.status === "blocked" && blockReason(l.phone)) continue;
      if (l.sale) continue; // sales are never reset or redialed
      l.attempts = 0; l.status = "pending"; l.result = ""; l.lastCall = ""; delete l.by; delete l.claim; l.rst = dbNow(); n++;
    }
    lastLeadId = null; armedRestart = null;
    store.save(); render();
    setStatus(running ? "wait" : "idle", `Started over: ${n} customers set back to "Not called".` + (running ? "" : " Press Start dialing."));
    maybeResume();
  }
  function armRestart(key, btn, label) {
    if (armedRestart === key) { restart(key === "all" ? null : key); return; }
    armedRestart = key; render();
    setTimeout(() => { if (armedRestart === key) { armedRestart = null; render(); } }, 4000);
  }

  // ---------- state filter ----------
  function stateCounts() {
    const m = new Map(); let blank = 0;
    for (const l of leads) {
      if (isDnc(l)) continue;
      const waiting = (l.status === "pending" || l.status === "retry") && l.attempts < settings.maxAttempts;
      const k = l.state || "";
      if (!k) { if (waiting) blank++; continue; }
      const e = m.get(k) || { total: 0, left: 0 };
      e.total++; if (waiting) e.left++;
      m.set(k, e);
    }
    return { m, blank };
  }
  function setStates(list) { settings.statesOnly = list; store.save(); render(); maybeResume(); }
  function maybeResume() { if (running && !current && !inboundBusy && !countdown) scheduleNext(); }
  function renderStates() {
    const grid = $("stateGrid"); if (!grid) return;
    grid.textContent = "";
    const { m, blank } = stateCounts();
    // Every US state (plus DC and Puerto Rico), whether or not it's on a loaded sheet.
    const nameOf = {};
    for (const [n, c] of Object.entries(window.STATE_NAMES)) if (!nameOf[c] || n.length > nameOf[c].length) nameOf[c] = n;
    const title = (c) => (nameOf[c] || c).toLowerCase().replace(/\b\w/g, (x) => x.toUpperCase());
    const codes = Object.keys(window.STATE_TZ).sort((a, b) => title(a).localeCompare(title(b)));
    $("stateSummary").textContent = settings.statesOnly
      ? `${settings.statesOnly.length} of ${codes.length} selected` : `All ${codes.length} selected`;
    for (const code of codes) {
      const e = m.get(code) || { total: 0, left: 0 };
      const lab = document.createElement("label");
      const on = !settings.statesOnly || settings.statesOnly.includes(code);
      lab.className = "state-opt" + (on ? "" : " off");
      const cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = on;
      cb.addEventListener("change", () => {
        const cur = new Set(settings.statesOnly || codes);
        if (cb.checked) cur.add(code); else cur.delete(code);
        setStates(codes.every((c) => cur.has(c)) ? null : [...cur]);
      });
      const tz = window.STATE_TZ[code];
      const h = tz ? Number(new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).format(new Date())) : null;
      const time = tz ? new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(new Date()) : "";
      const name = document.createElement("b"); name.textContent = code;
      const full = document.createElement("span"); full.className = "state-name"; full.textContent = title(code);
      const meta = document.createElement("span"); meta.className = "state-meta";
      meta.textContent = `${e.left} · ${time}`;
      meta.title = `${e.left} customers left to call in ${title(code)}; local time ${time}`;
      if (!e.total) lab.classList.add("nolead");
      if (h !== null && (h < 8 || h >= 21)) { meta.classList.add("lt-off"); meta.title = "Outside 8am–9pm there right now"; }
      lab.append(cb, name, full, meta);
      grid.appendChild(lab);
    }
    $("blankState").checked = settings.blankState;
    $("blankStateCount").textContent = `${blank} left`;
  }

  // ---------- menu: one page at a time ----------
  // Agents only ever get the customer card; every other page is for admins.
  const VIEWS = ["card", "search", "leads", "sales", "sheets", "import", "dnc", "states", "pcs", "users", "settings"];
  function setView(v) {
    if (!VIEWS.includes(v) || (v !== "card" && v !== "search" && cloud.role !== "admin")) v = "card";
    view = v;
    for (const s of document.querySelectorAll(".view")) s.hidden = s.dataset.view !== v;
    for (const b of document.querySelectorAll(".nav[data-go]")) {
      if (b.dataset.go === v) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    }
    if (cloud.role === "admin") { try { localStorage.setItem("shd-view", v); } catch { /* ignore */ } }
    if (v === "card") { renderCard(); requestAnimationFrame(() => { if (!$("card").hidden) grow($("cBox")); }); }

    if (v === "search") { renderSearch(); requestAnimationFrame(() => { const b = $("findBox"); b.focus(); b.select(); if (!$("findCard").hidden) grow($("fBox")); }); }
  }

  // Which customer the card shows: the one on the line, else the one about to be dialed, else the last one called.
  let shownLeadId = null; // the customer on the card stays there (also while paused) until another call starts
  function cardLead() {
    if (current) return leadById(current.leadId);
    if (countdown) return leadById(countdown.leadId);
    return (shownLeadId && leadById(shownLeadId)) || (lastLeadId ? leadById(lastLeadId) : null);
  }
  // ---------- editable customer details ----------
  // Every field on the card can be changed; changes are saved right away and kept (also after pause or a reload).
  const MULTI = new Set(["health", "meds", "address", "benef"]);
  let editorFor = null;
  function detailsOf(l) {
    const det = l.details || (l.details = {});
    if (!det.phone) det.phone = l.display;
    if (!det.name && l.name) det.name = l.name;
    if (!det.address && l.address) det.address = l.address;
    if (!det.age && l.age) det.age = l.age;
    if (!det.gender && l.gender) det.gender = l.gender;
    return det;
  }
  let saveTimer = null;
  const saveSoon = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => store.save(), 400); };
  function applyEdit(l, key, val) {
    const det = detailsOf(l);
    det[key] = val;
    if (key === "name") l.name = val.trim();
    if (key === "age") l.age = val.trim();
    if (key === "gender") l.gender = val.trim();
    if (key === "address") { l.address = val.trim(); if (!l.stateManual) { const st = stateFromAddress(val); if (st) l.state = st; } }
    if (key === "phone") {
      const e = toE164(val);
      if (e) { l.phone = e; l.display = pretty(e); $("cPhone").textContent = l.display; }
    }
    if (key === "comments") l.comments = val;
    if (key === "state") { const st = normState(val); l.state = st; l.stateManual = true; }
    saveSoon();
  }
  function grow(t) { t.style.height = "auto"; t.style.height = t.scrollHeight + 2 + "px"; }
  function makeInput(l, key, value, multi, placeholder) {
    const el = document.createElement(multi ? "textarea" : "input");
    if (!multi) el.type = "text"; else el.rows = 1;
    el.className = "edit"; el.value = value || ""; el.dataset.key = key; el.spellcheck = false;
    if (placeholder) el.placeholder = placeholder;
    el.addEventListener("input", () => { applyEdit(l, key, el.value); if (multi) grow(el); });
    el.addEventListener("change", () => {
      if (key === "phone" && el.value && !toE164(el.value)) { el.classList.add("bad"); setStatus("error", "That phone number doesn't look right. The dialer keeps using the old one."); }
      else el.classList.remove("bad");
      store.save(); render();
    });
    if (multi) requestAnimationFrame(() => grow(el));
    return el;
  }
  // One box with the 21 details as "Label : value" lines. Edit any value in place; it saves as you type.
  const BOX_LABELS = { phone: "Phone Number", name: "Full Name", dob: "DOB", age: "Age", gender: "Gender", bornState: "Born State",
    height: "Height", weight: "Weight", smoking: "Smoking Status", health: "Health Issues", meds: "Medications",
    address: "Mailing Address", plan: "Plan Type", carrier: "Carrier", ssn: "SSN", benef: "Beneficiary",
    draft: "Future Draft Date", acctType: "Account Type", bank: "Bank Name", routing: "Routing number", checking: "Checking Account" };
  const BOX_PAD = 18;
  function boxText(l) {
    const det = detailsOf(l);
    return DETAIL_FIELDS.map((f) => {
      const lab = BOX_LABELS[f.key] || f.label;
      let v = det[f.key] || "";
      if (f.key === "phone") v = l.display || v;
      return (lab + " ".repeat(Math.max(1, BOX_PAD - lab.length))) + ": " + String(v).replace(/\s*\n\s*/g, " ");
    }).join("\n");
  }
  const BOX_KEY = (() => { const m = {}; for (const f of DETAIL_FIELDS) { m[(BOX_LABELS[f.key] || f.label).toLowerCase()] = f.key; m[f.label.toLowerCase()] = f.key; } return m; })();
  function applyBox(l, text) {
    const det = detailsOf(l);
    for (const line of text.split("\n")) {
      const m = line.match(/^\s*([A-Za-z][A-Za-z .]*?)\s*:\s?(.*)$/);
      if (!m) continue;
      const lab = m[1].replace(/\s+/g, " ").trim().toLowerCase();
      const key = BOX_KEY[lab] || (fieldFor(lab) || {}).key;
      if (!key) continue;
      const val = m[2].trim();
      const cur = key === "phone" ? (l.display || det.phone || "") : (det[key] || "");
      if (val !== cur) applyEdit(l, key, val);
    }
  }
  function buildEditor(l) {
    const box = $("cBox");
    if (!box) return;
    if (editorFor === l.id) {
      if (box !== document.activeElement) { const t = boxText(l); if (box.value !== t) { box.value = t; grow(box); } }
      return;
    }
    editorFor = l.id;
    box.value = boxText(l);
    box.oninput = () => { applyBox(l, box.value); grow(box); };
    box.onchange = () => {
      const bad = (box.value.match(/^\s*Phone Number\s*:\s?(.*)$/im) || [])[1];
      if (bad && !toE164(bad)) setStatus("error", "That phone number doesn't look right. The dialer keeps using the old one.");
      store.save(); render();
    };
    requestAnimationFrame(() => grow(box));
  }
  function renderCard() {
    const l = cardLead();
    $("cardEmpty").hidden = !!l;
    $("card").hidden = !l;
    if (!l) return;
    $("cName").textContent = l.name || "No name on sheet";
    $("cPhone").textContent = l.display;
    const pill = $("cStatus");
    pill.className = "pill " + l.status;
    pill.textContent = countdown && countdown.leadId === l.id ? "Up next" : (LABEL[l.status] || l.status);
    const lt = localTimeText(l);
    const ct = $("cTime");
    if (ct) {
      ct.textContent = lt && lt !== "—" ? "Customer time: " + lt : "Customer time: unknown (no state)";
      ct.classList.toggle("off", !!(l.state && !inHours(l)));
    }
    shownLeadId = l.id;
    buildEditor(l);
    // CX Summary (from a "CX Summary" / Comments column), shown only when the customer has one
    const sum = settings.showSummary === false ? "" : String(l.comments || "").trim();
    $("cSummaryWrap").hidden = !sum;
    if ($("cSummary").textContent !== sum) $("cSummary").textContent = sum;
    const addRow = (box, k, v) => {
      const dt = document.createElement("dt"); dt.textContent = k;
      const dd = document.createElement("dd"); dd.textContent = v || "—";
      box.append(dt, dd);
    };
    const meta = $("cMeta"); meta.textContent = "";
    const metaRows = [
      ["Local time", localTimeText(l)],
      ["State (for calling hours)", l.state],
      ["Sheet", (sheetOf(l) || {}).name],
      ["Try", `${Math.max(l.attempts, 1)} of ${settings.maxAttempts}`]
    ];
    for (const [k, v] of metaRows) {
      if (k.startsWith("State")) {
        const dt = document.createElement("dt"); dt.textContent = k;
        const dd = document.createElement("dd");
        const inp = makeInput(l, "state", l.state, false, "e.g. TX");
        inp.classList.add("short"); inp.maxLength = 20;
        dd.appendChild(inp); meta.append(dt, dd); continue;
      }
      if (v && v !== "—") addRow(meta, k, v);
    }
    $("cCheckWrap").hidden = !l.check;
    $("cCheck").textContent = l.check || "";
    // Who comes after this one
    const rest = candidates().filter((x) => x.id !== l.id && inHours(x));
    const nxt = rest.find((x) => x.status === "pending") || rest[0];
    $("cNext").textContent = nxt ? `After this: ${nxt.name || nxt.display}` : "";
    $("cLeft").textContent = `${candidates().length} left to call on this PC`;
    const onDnc = isDnc(l);
    $("cDnc").textContent = onDnc ? "On Do Not Call (undo)" : "Do not call again";
    $("cDnc").classList.toggle("armed", onDnc);
    $("cDnc").onclick = () => toggleDnc(l);
    const mineNow = !!current && current.leadId === l.id, appCall = mineNow && !!current.app;
    const cb = $("cCallBtns"); if (cb) cb.hidden = !mineNow;
    const ask = !!(appCall && current.needClick); // not called yet: nothing to answer
    $("cAnswered").hidden = $("cNoAnswer").hidden = $("cZoomTry").hidden = ask;
    if (!appCall) $("cZoomTry").hidden = true;
    $("cZoomOpen").hidden = !appCall; $("cAuto").hidden = true;
    $("cCallHead").textContent = ask ? "Ready to call:" : !appCall ? "The dialer moves on by itself when the call ends. If it doesn't:" : "Call open in the Zoom app. When it ends:";
    $("cZoomOpen").textContent = ask ? "Call now" : "Open in Zoom again";
    $("cZoomOpen").classList.toggle("primary", ask); $("cZoomOpen").classList.toggle("ghost", !ask);
    $("cSale").textContent = l.sale ? "Sale made ✓ (undo)" : "Sale made";
    $("cSale").classList.toggle("armed", !!l.sale);
    $("cSale").onclick = () => toggleSale(l);
  }

  // ---------- Find customer (v1.8.0): search every customer by phone number or name ----------
  // Every PC gets every customer from the database, so this finds customers on any sheet and any PC.
  // Picking one shows all their details (editable, saved like on the card), the CX Summary, and Call / Sale / DNC.
  let findSel = null;          // id of the customer shown below the results
  let findEditorFor = null;
  let findArmed = null;        // id armed for "state unknown, click again to call"
  const FIND_MAX = 50;
  const FIND_TEXT_KEYS = ["name", "address", "carrier", "plan", "bornState"]; // never SSN or bank details
  function resultText(l) {
    if (isDnc(l)) return "Do not call";
    if (l.sale) return "Sale made";
    if ((l.status === "noanswer" || l.status === "error" || l.status === "blocked") && l.result) return l.result;
    return LABEL[l.status] || l.status;
  }
  function findMatches(q) {
    q = String(q || "").trim();
    if (!q) return null;
    const hasLetters = /[a-z]/i.test(q);
    let d = digits(q);
    if (!hasLetters) {
      if (d.length < 3) return null;
      if (d.length === 11 && d[0] === "1") d = d.slice(1);
      d = d.slice(-10);
      const hits = leads.filter((l) => last10(l.phone).includes(d) || digits((l.details || {}).phone).includes(d));
      const exact = (l) => (last10(l.phone) === d ? 0 : 1);
      return hits.sort((a, b) => exact(a) - exact(b) || String(a.name || "").localeCompare(String(b.name || "")));
    }
    if (q.replace(/\s/g, "").length < 2) return null;
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const hits = leads.filter((l) => {
      const det = l.details || {};
      const hay = [l.name, l.display, l.state, l.address, (sheetOf(l) || {}).name, ...FIND_TEXT_KEYS.map((k) => det[k])]
        .filter(Boolean).join(" ").toLowerCase();
      return words.every((w) => hay.includes(w));
    });
    const starts = (l) => (String(l.name || "").toLowerCase().startsWith(words[0]) ? 0 : 1);
    return hits.sort((a, b) => starts(a) - starts(b) || String(a.name || "").localeCompare(String(b.name || "")));
  }
  function callBlock(l) {
    if (current || inboundBusy) return "Finish the current call first.";
    if (isDnc(l)) return "This number is on Do Not Call.";
    const why = blockReason(l.phone);
    if (why) return `Not dialed: ${why}.`;
    if (takenBy(l)) return `${pcName(takenBy(l))} is calling this customer now.`;
    if (l.state && !inHours(l)) return `It's ${localTimeText(l)} for this customer. Calls only between 8am and 9pm their time.`;
    return "";
  }
  function renderSearch() {
    const q = $("findBox").value;
    const hits = findMatches(q);
    const body = $("findRows");
    body.textContent = "";
    if (hits && findSel && !hits.some((l) => l.id === findSel)) findSel = null;
    if (hits && hits.length === 1) findSel = hits[0].id;
    if (!hits) findSel = null;
    $("findWrap").hidden = !hits || !hits.length || (hits.length === 1);
    $("findNone").hidden = !hits || hits.length > 0;
    $("findCount").textContent = !hits ? "type to search" : hits.length === 1 ? "1 customer" : `${hits.length} customers` + (hits.length > FIND_MAX ? `, first ${FIND_MAX} shown` : "");
    for (const l of (hits || []).slice(0, FIND_MAX)) {
      const tr = document.createElement("tr");
      tr.className = "find-row" + (l.id === findSel ? " current" : "");
      tr.tabIndex = 0;
      tr.title = "Show all of this customer's details";
      const td = (cls, text) => { const c = document.createElement("td"); if (cls) c.className = cls; c.textContent = text; tr.appendChild(c); return c; };
      td("name", l.name || "—");
      td("tel", l.display);
      const lt = td("", localTimeText(l));
      if (l.state && settings.hoursGuard && !inHours(l)) lt.className = "lt-off";
      td("sheetname", (sheetOf(l) || {}).name || "—");
      const pill = document.createElement("span");
      pill.className = "pill " + (isDnc(l) ? "blocked" : l.status);
      pill.textContent = resultText(l);
      td("", "").appendChild(pill);
      const pick = () => { findSel = l.id; findArmed = null; renderSearch(); requestAnimationFrame(() => { $("findCard").scrollIntoView({ block: "nearest" }); grow($("fBox")); }); };
      tr.addEventListener("click", pick);
      tr.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
      body.appendChild(tr);
    }
    renderFindCard(findSel ? leadById(findSel) : null);
  }
  function renderFindCard(l) {
    $("findCard").hidden = !l;
    if (!l) { findEditorFor = null; return; }
    const pill = $("fStatus");
    pill.className = "pill " + (isDnc(l) ? "blocked" : l.status);
    pill.textContent = resultText(l);
    const lt = localTimeText(l);
    $("fTime").textContent = lt && lt !== "—" ? "Customer time: " + lt : "Customer time: unknown (no state)";
    $("fTime").classList.toggle("off", !!(l.state && !inHours(l)));
    $("fFlags").textContent = [l.sale ? "Sale made" : "", isDnc(l) ? "On Do Not Call" : ""].filter(Boolean).join(" · ");
    $("fName").textContent = l.name || "No name on sheet";
    $("fPhone").textContent = l.display;
    const facts = $("fFacts"); facts.textContent = "";
    const rows = [
      ["Result", resultText(l)],
      ["Tries", `${l.attempts || 0} of ${settings.maxAttempts}`],
      ["Last call", l.lastCall],
      ["Sale time", l.sale ? l.saleAt : ""],
      ["State", l.state],
      ["Sheet", (sheetOf(l) || {}).name],
      ["Dialed by", byName(l)]
    ];
    for (const [k, v] of rows) {
      if (!v) continue;
      const dt = document.createElement("dt"); dt.textContent = k;
      const dd = document.createElement("dd"); dd.textContent = v;
      facts.append(dt, dd);
    }
    // the 21 details, editable the same way as on the customer card
    const box = $("fBox");
    if (findEditorFor !== l.id) {
      findEditorFor = l.id;
      box.value = boxText(l);
      box.oninput = () => { applyBox(l, box.value); grow(box); };
      box.onchange = () => {
        const bad = (box.value.match(/^\s*Phone Number\s*:\s?(.*)$/im) || [])[1];
        if (bad && !toE164(bad)) setStatus("error", "That phone number doesn't look right. The dialer keeps using the old one.");
        store.save(); render();
      };
      requestAnimationFrame(() => grow(box));
    } else if (box !== document.activeElement) {
      const t = boxText(l); if (box.value !== t) { box.value = t; grow(box); }
    }
    const sum = settings.showSummary === false ? "" : String(l.comments || "").trim();
    $("fSummaryWrap").hidden = !sum;
    if ($("fSummary").textContent !== sum) $("fSummary").textContent = sum;
    // Call now: same rules as the dialer (DNC, no extra charges, owner PC, 8am-9pm customer time)
    const block = callBlock(l);
    const call = $("fCall");
    const unknownTime = !l.state && settings.hoursGuard;
    call.disabled = !!block;
    call.classList.toggle("armed", findArmed === l.id);
    call.textContent = findArmed === l.id ? "State unknown: click again to call" : "Call now";
    $("fCallWhy").textContent = block || (unknownTime ? "No state for this customer, so the dialer can't check their time. Make sure it's 8am to 9pm for them." : "");
    call.onclick = () => {
      if (callBlock(l)) { renderSearch(); return; }
      if (unknownTime && findArmed !== l.id) {
        findArmed = l.id; renderSearch();
        setTimeout(() => { if (findArmed === l.id) { findArmed = null; if (view === "search") renderSearch(); } }, 5000);
        return;
      }
      findArmed = null;
      cancelCountdown();
      shownLeadId = l.id;
      callNow(l);
      setView("card");
    };
    $("fSale").textContent = l.sale ? "Sale made ✓ (undo)" : "Sale made";
    $("fSale").classList.toggle("armed", !!l.sale);
    $("fSale").onclick = () => toggleSale(l);
    $("fDnc").textContent = isDnc(l) ? "On Do Not Call (undo)" : "Do not call again";
    $("fDnc").classList.toggle("armed", isDnc(l));
    $("fDnc").onclick = () => toggleDnc(l);
  }

  // Sheets page: one row per sheet, with totals across every PC.
  function renderSheets() {
    const body = $("sheetRows");
    body.textContent = "";
    for (const sh of sheets) {
      const all = leads.filter((l) => l.sheet === sh.id);
      const called = all.filter((l) => l.attempts > 0).length;
      const sold = all.filter((l) => l.sale).length;
      const left = all.filter((l) => (l.status === "pending" || l.status === "retry") && l.attempts < settings.maxAttempts && !isDnc(l) && !l.sale).length;
      const tr = document.createElement("tr");
      if (!sh.active) tr.className = "off";
      const td = (text, cls) => { const c = document.createElement("td"); if (text != null) c.textContent = text; if (cls) c.className = cls; tr.appendChild(c); return c; };
      const lab = document.createElement("label");
      lab.className = "sheet-on";
      lab.title = "Untick to stop dialing from this sheet without removing it";
      const cb = document.createElement("input");
      cb.type = "checkbox"; cb.checked = sh.active;
      cb.setAttribute("aria-label", "Dial from " + sh.name);
      cb.addEventListener("change", () => {
        sh.active = cb.checked; store.save(); render();
        if (running && !current && !inboundBusy && !countdown) scheduleNext();
      });
      lab.append(cb, document.createTextNode(sh.active ? "On" : "Off"));
      td(null).appendChild(lab);
      td(sh.name, "sheet-name");
      td(String(all.length)); td(String(called)); td(String(left)); td(String(sold));
      const act = td(null, "row-actions");
      const rs = document.createElement("button");
      rs.type = "button"; rs.className = "btn tiny" + (armedRestart === sh.id ? " danger armed" : "");
      rs.textContent = armedRestart === sh.id ? "Click again to restart" : "Restart";
      rs.title = "Set this sheet's customers back to Not called and dial them again from the top";
      rs.disabled = !!current;
      rs.addEventListener("click", () => armRestart(sh.id));
      const rm = document.createElement("button");
      rm.type = "button"; rm.className = "btn tiny danger" + (armedRemove === sh.id ? " armed" : "");
      rm.textContent = armedRemove === sh.id ? "Click again to remove" : "Remove";
      rm.title = "Remove this sheet and its leads from the dialer";
      rm.addEventListener("click", () => {
        if (armedRemove === sh.id) { removeSheet(sh.id); return; }
        armedRemove = sh.id; render();
        setTimeout(() => { if (armedRemove === sh.id) { armedRemove = null; render(); } }, 4000);
      });
      act.append(rs, rm);
      body.appendChild(tr);
    }
    const on = sheets.filter((s) => s.active).length;
    $("sheetsEmpty").hidden = sheets.length > 0;
    $("sheetsSum").textContent = sheets.length ? `${sheets.length} sheet${sheets.length === 1 ? "" : "s"} · ${on} on` : "none yet";
    setN("nSheets", sheets.length);
  }

  function resultsRows() {
    const head = ["Name", "Phone", "State", "Sheet", "Tries", "Result", "Last call"];
    head.splice(4, 0, "PC");
    return [head, ...leads.filter((l) => cloud.role === "admin" || isMine(l)).map((l) => [l.name, l.display, l.state, (sheetOf(l) || {}).name || "", String(l.by || ""), String(l.attempts),
      l.status === "talked" ? "Answered" : isDnc(l) && l.status !== "talked" && l.attempts === 0 ? "Do not call" : (l.result || LABEL[l.status] || l.status), l.lastCall])];
  }

  // ---------- sales page: every customer marked Sale made, newest first ----------
  const saleTime = (l) => { const t = Date.parse(String(l.saleAt || "").replace(/\s*PT$/, "")); return Number.isNaN(t) ? 0 : t; };
  const salesList = () => leads.filter((l) => l.sale && (cloud.role === "admin" || isMine(l))).sort((a, b) => saleTime(b) - saleTime(a));
  function salesTable() {
    return [["Name", "Phone", "State", "Sheet", "PC", "Sale time"],
      ...salesList().map((l) => [l.name, l.display, l.state, (sheetOf(l) || {}).name || "", String(l.by || ""), l.saleAt || ""])];
  }
  function renderSales() {
    const body = $("salesRows");
    body.textContent = "";
    const list = salesList();
    const today = pacific(Date.now()).split(",")[0] + ","; // sale times are stamped in Pacific time
    let todayN = 0;
    list.forEach((l, i) => {
      if (String(l.saleAt || "").startsWith(today)) todayN++;
      const tr = document.createElement("tr");
      const td = (cls, text) => { const c = document.createElement("td"); if (cls) c.className = cls; c.textContent = text; tr.appendChild(c); return c; };
      td("num", i + 1);
      td("name", l.name || "—");
      td("tel", l.display);
      td("", l.state || "—");
      td("sheetname", (sheetOf(l) || {}).name || "—");
      td("", l.by ? "PC " + l.by : "—");
      td("", l.saleAt || "—");
      const wrap = document.createElement("div"); wrap.className = "row-actions";
      const b = document.createElement("button"); b.type = "button"; b.className = "btn tiny sale"; b.textContent = "Undo sale";
      b.title = "Take the sale mark off this customer";
      b.addEventListener("click", () => toggleSale(l));
      wrap.appendChild(b); td("", "").appendChild(wrap);
      body.appendChild(tr);
    });
    $("salesEmpty").hidden = list.length > 0;
    const c = $("salesCounts"); c.textContent = "";
    const chip = (t) => { const s = document.createElement("span"); s.className = "chip"; s.textContent = t; c.appendChild(s); };
    if (list.length) { chip(`${list.length} sale${list.length === 1 ? "" : "s"}`); chip(`${todayN} today (Pacific time)`); }
    $("btnSalesCopy").disabled = $("btnSalesCsv").disabled = !list.length;
    setN("nSales", list.length);
  }
  function saveCsv(rows, name) {
    const csv = rows.map((r) => r.map((v) => `"${String(v || "").replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  // ---------- wire up ----------
  $("btnStart").addEventListener("click", start);
  $("btnRestart").addEventListener("click", () => armRestart("all"));
  $("btnPause").addEventListener("click", pause);
  $("btnSkip").addEventListener("click", skip);
  $("btnStatesAll").addEventListener("click", () => { settings.blankState = true; setStates(null); });
  $("btnStatesNone").addEventListener("click", () => { settings.blankState = false; setStates([]); });
  $("blankState").addEventListener("change", () => { settings.blankState = $("blankState").checked; store.save(); render(); maybeResume(); });
  // the menu: anything with data-go opens that page
  document.addEventListener("click", (e) => { const b = e.target.closest("[data-go]"); if (b) setView(b.dataset.go); });
  // small menu (icons only) or full menu; each PC keeps its own choice
  const railNow = () => document.documentElement.dataset.side === "rail";
  function setRail(on, keep) {
    if (on) document.documentElement.dataset.side = "rail"; else delete document.documentElement.dataset.side;
    $("btnSide").setAttribute("aria-expanded", on ? "false" : "true");
    $("btnSide").title = on ? "Show the menu names" : "Make the menu smaller";
    if (keep) { try { localStorage.setItem("shd-side", on ? "rail" : "full"); } catch { /* ignore */ } }
  }
  $("btnSide").addEventListener("click", () => setRail(!railNow(), true));
  window.addEventListener("resize", () => {
    let picked = null; try { picked = localStorage.getItem("shd-side"); } catch { /* ignore */ }
    if (!picked) setRail(window.innerWidth < 1000, false);
  });
  setRail(railNow(), false);
  $("btnSalesCopy").addEventListener("click", async () => {
    const tsv = salesTable().map((r) => r.map((v) => String(v || "").replace(/\t|\n/g, " ")).join("\t")).join("\n");
    if (await copyText(tsv)) setStatus($("statusBox").dataset.state, "Sales copied. Paste into Google Sheets.");
    else setStatus("error", "Couldn't copy. Use Download sales CSV instead.");
  });
  $("btnSalesCsv").addEventListener("click", () => saveCsv(salesTable(), `dialer-sales-${new Date().toISOString().slice(0, 10)}.csv`));
  $("btnDncAdd").addEventListener("click", () => { if (addDnc(numbersIn($("dncBox").value))) $("dncBox").value = ""; });
  $("dncFile").addEventListener("change", () => addDncFile($("dncFile").files[0]));
  $("dncSearch").addEventListener("input", renderDnc);
  $("findBox").addEventListener("input", () => { findArmed = null; renderSearch(); });
  $("findBox").addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    const first = $("findRows").querySelector("tr");
    if (first) first.click();
  });
  $("btnDncCsv").addEventListener("click", () => {
    const csv = ["Phone", ...[...dnc].sort().map((n) => pretty("+1" + n))].join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `do-not-call-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  });
  $("btnPaste").addEventListener("click", () => addSheet($("pasteBox").value, $("sheetName").value));
  $("btnFetch").addEventListener("click", () => fetchSheet($("sheetUrl").value.trim()));
  $("fileInput").addEventListener("change", () => addFile($("fileInput").files[0]));
  $("btnCopy").addEventListener("click", async () => {
    const tsv = resultsRows().map((r) => r.map((v) => String(v || "").replace(/\t|\n/g, " ")).join("\t")).join("\n");
    try { await navigator.clipboard.writeText(tsv); setStatus($("statusBox").dataset.state, "Results copied. Paste into Google Sheets."); }
    catch { setStatus("error", "Couldn't copy. Use Download CSV instead."); }
  });
  $("btnCsv").addEventListener("click", () => {
    const csv = resultsRows().map((r) => r.map((v) => `"${String(v || "").replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `dialer-results-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  });
  const clamp = (v, lo, hi, dflt) => { v = Math.round(Number(v)); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt; };
  function readSettings() {
    settings.maxAttempts = clamp($("maxAttempts").value, 1, 5, 2);
    settings.retryMode = $("retryMode").value;
    settings.gapSec = clamp($("gapSec").value, 1, 600, 4);
    settings.hoursGuard = $("hoursGuard").checked;
    settings.showSummary = $("showSummary").checked;
    settings.callVia = $("callVia").value === "panel" ? "panel" : "app";
    $("gapSec").value = String(settings.gapSec);
    store.save(); render(); renderAdmin();
  }
  for (const id of ["maxAttempts", "retryMode", "gapSec", "hoursGuard", "showSummary", "callVia"]) $(id).addEventListener("change", readSettings);

  // ---------- theme: each PC picks its own colours (kept on that PC) ----------
  const THEMES = [
    { id: "light", name: "Light", note: "Clean white and blue" },
    { id: "dark", name: "Dark", note: "Easy on the eyes at night" },
    { id: "mint", name: "Mint", note: "Soft green and teal" },
    { id: "neon", name: "Neon Night", note: "Midnight purple, pink and cyan" },
    { id: "sunset", name: "Neon Sunset", note: "Bright pink to blue" }
  ];
  const themeNow = () => { const t = document.documentElement.dataset.theme; return THEMES.some((x) => x.id === t) ? t : (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"); }; // nothing picked yet: like this PC
  function setTheme(id) {
    document.documentElement.dataset.theme = id;
    try { localStorage.setItem("shd-theme", id); } catch { /* ignore */ }
    syncThemeMenu();
  }
  function syncThemeMenu() {
    const now = themeNow();
    for (const b of $("themeMenu").children) b.setAttribute("aria-checked", b.dataset.pick === now ? "true" : "false");
    $("btnTheme").title = "Theme: " + THEMES.find((x) => x.id === now).name + ". Click to change the colours on this PC.";
    $("themeNow").textContent = THEMES.find((x) => x.id === now).name;
  }
  function themeMenuOpen(open) {
    $("themeMenu").hidden = !open;
    $("btnTheme").setAttribute("aria-expanded", open ? "true" : "false");
    if (open) { const cur = $("themeMenu").querySelector('[aria-checked="true"]') || $("themeMenu").firstElementChild; if (cur) cur.focus(); }
  }
  for (const t of THEMES) {
    const b = document.createElement("button");
    b.type = "button"; b.className = "theme-opt"; b.dataset.pick = t.id; b.setAttribute("role", "menuitemradio");
    const sw = document.createElement("span"); sw.className = "theme-sw";
    sw.dataset.theme = t.id;
    const nm = document.createElement("span"); nm.className = "theme-name"; nm.textContent = t.name;
    const note = document.createElement("small"); note.textContent = t.note; nm.appendChild(note);
    const tick = document.createElement("span"); tick.className = "theme-tick"; tick.setAttribute("aria-hidden", "true"); tick.textContent = "\u2713";
    b.append(sw, nm, tick);
    b.addEventListener("click", () => { setTheme(t.id); themeMenuOpen(false); $("btnTheme").focus(); });
    $("themeMenu").appendChild(b);
  }
  $("btnTheme").addEventListener("click", () => themeMenuOpen($("themeMenu").hidden));
  document.addEventListener("click", (e) => { if (!$("themeMenu").hidden && !$("themePick").contains(e.target)) themeMenuOpen(false); });
  $("themePick").addEventListener("keydown", (e) => {
    if ($("themeMenu").hidden) return;
    if (e.key === "Escape") { themeMenuOpen(false); $("btnTheme").focus(); return; }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = [...$("themeMenu").children];
    const i = items.indexOf(document.activeElement);
    items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length].focus();
  });
  syncThemeMenu();

  window.addEventListener("beforeunload", (e) => {
    if (Date.now() - zoomLaunchAt < 3000) return; // opening the Zoom app, not leaving
    if (running || current) { e.preventDefault(); e.returnValue = ""; }
  });
  setInterval(() => { if (!current) render(); }, 60000); // keep local times fresh

  // ---------- boot ----------
  function applySaved(saved) {
    if (saved && saved.settings) {
      settings = { ...settings, ...saved.settings };
      // Older versions defaulted to 3 tries; the new default is 2.
      if (saved.settings.v !== SETTINGS_VERSION) settings.maxAttempts = 2;
      settings.v = SETTINGS_VERSION;
    }
    if (saved && Array.isArray(saved.sheets)) sheets = saved.sheets;
    if (saved && Array.isArray(saved.dnc)) dnc = new Set(saved.dnc);
    if (saved && Array.isArray(saved.leads)) {
      // Anything mid-call when the tab closed goes back in the queue.
      leads = saved.leads.map((l) => ["dialing", "ringing", "live"].includes(l.status)
        ? { ...l, status: l.attempts >= settings.maxAttempts ? "noanswer" : "retry" } : l);
      leads.forEach((l) => { if (l.status === "pending" || l.status === "retry") applyGuard(l); });
      // Leads saved by the older single-list version go into a sheet of their own.
      if (leads.some((l) => !l.sheet)) {
        if (!sheets.some((s) => s.id === "s0")) sheets.unshift({ id: "s0", name: "Sheet 1", active: true });
        leads.forEach((l) => { if (!l.sheet) l.sheet = "s0"; });
      }
    }
    fillSettingsForm();
    render(); syncButtons();
  }
  function fillSettingsForm() {
    $("maxAttempts").value = String(settings.maxAttempts);
    $("retryMode").value = settings.retryMode;
    $("gapSec").value = String(settings.gapSec);
    $("hoursGuard").checked = settings.hoursGuard;
    $("showSummary").checked = settings.showSummary !== false;
    $("callVia").value = settings.callVia === "panel" ? "panel" : "app";
    $("autoHere").checked = !!auto; syncHint();
    }

  // ---------- online sync (admin + agent PCs) ----------
  // Light on usage: one small request every 5 s (15 s when this PC is paused, 30 s if the tab is hidden),
  // and only customers that changed are sent or received. The full list downloads once at sign-in.
  function stable(v) {
    if (Array.isArray(v)) return "[" + v.map(stable).join(",") + "]";
    if (v && typeof v === "object") return "{" + Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => JSON.stringify(k) + ":" + stable(v[k])).join(",") + "}";
    return JSON.stringify(v === undefined ? null : v);
  }
  const sheetsJson = (list) => stable(list.map((x) => ({ id: x.id, name: x.name, active: x.active !== false })));
  function configOf() { const c = { ...settings }; delete c.pcNumber; return c; }
  function cloudChanged() { if (cloud.started) cloudSoon(600, false); }
  function cloudSoon(ms, pull) { clearTimeout(cloud.pushTimer); cloud.pushTimer = setTimeout(() => cloudCycle(pull), ms); }
  function statusObj() {
    const mine = leads.filter(isMine);
    const l = current ? leadById(current.leadId) : null;
    return { running, state: $("statusBox").dataset.state, text: $("statusText").textContent.slice(0, 120),
      lead: l ? (l.name || l.display) : "", called: mine.filter((x) => x.attempts > 0).length,
      sales: mine.filter((x) => x.sale).length, left: candidates().length, v: "1.12.12", zoom: zoomLink + 1 };
  }
  function setOnline(ok, err) {
    const el = $("syncState");
    el.textContent = ok ? "Synced" : "Offline · retrying";
    el.dataset.ok = ok ? "1" : "0";
    el.title = ok ? "Shared with all PCs" : ("Changes are kept on this PC and sent when the connection is back. " + (err ? err.message : ""));
  }
  function nextDelay() {
    if (!settings.pcNumber) return 4000; // waiting for its PC number
    if (document.hidden && !running && !current) return 30000;
    return (cloud.role === "admin" || running || current) ? 5000 : 15000;
  }

  async function cloudCycle(pull = true) {
    if (!cloud.started) return;
    if (cloud.busy) { cloud.again = true; return; }
    cloud.busy = true; clearTimeout(cloud.timer);
    let stop = false;
    try {
      await cloudPush();
      if (pull) await cloudPull();
      setOnline(true);
    } catch (err) {
      if (err.signedOut || err.notAllowed) { stop = true; authLost(err); }
      else setOnline(false, err);
    } finally {
      cloud.busy = false;
      if (cloud.started && !stop) {
        const again = cloud.again; cloud.again = false;
        cloud.timer = setTimeout(() => cloudCycle(true), again ? 300 : nextDelay());
      }
    }
  }

  async function cloudPush() {
    const admin = cloud.role === "admin";
    const changed = [];
    for (const l of leads) {
      const j = stable(l);
      if (cloud.snap.get(l.id) === j) continue;
      if (!admin && !cloud.snap.has(l.id)) continue; // agents can't add customers
      changed.push([l.id, j]);
    }
    const dAdd = [...dnc].filter((n) => !cloud.dncSnap.has(n));
    const dRem = [...cloud.dncSnap].filter((n) => !dnc.has(n));
    let sj = null, delSheets = [], cj = null;
    if (admin) {
      const now = sheetsJson(sheets);
      if (now !== cloud.sheetsSnap) { sj = now; delSheets = [...cloud.sheetIds].filter((id) => !sheets.some((x) => x.id === id)); }
      const c = stable(configOf());
      if (c !== cloud.configSnap) cj = c;
    }
    const cmds = cloud.commands.splice(0);
    if (!changed.length && !dAdd.length && !dRem.length && sj === null && cj === null && !cmds.length) return;
    try {
      let first = true;
      do {
        const chunk = changed.splice(0, 200);
        const args = { p_leads: chunk.map(([, j]) => JSON.parse(j)) };
        if (first) Object.assign(args, { p_dnc_add: dAdd, p_dnc_remove: dRem, p_sheets: sj ? JSON.parse(sj) : null,
          p_delete_sheets: delSheets, p_config: cj ? JSON.parse(cj) : null, p_commands: cmds.length ? cmds : null });
        await Cloud.rpc("dialer_push", args);
        chunk.forEach(([id, j]) => cloud.snap.set(id, j));
        if (first) {
          dAdd.forEach((n) => cloud.dncSnap.add(n)); dRem.forEach((n) => cloud.dncSnap.delete(n));
          if (sj !== null) { cloud.sheetsSnap = sj; cloud.sheetIds = new Set(JSON.parse(sj).map((x) => x.id)); }
          if (cj !== null) cloud.configSnap = cj;
          cmds.length = 0;
        }
        first = false;
      } while (changed.length);
    } catch (err) {
      if (cmds.length) cloud.commands.unshift(...cmds);
      throw err;
    }
  }

  function applyConfig(cfg) {
    if (!cfg || !Object.keys(cfg).length) return false;
    // a setting changed here a moment ago and not sent yet wins over the older copy that was already on its way
    if (cloud.started && cloud.role === "admin" && stable(configOf()) !== cloud.configSnap) return false;
    settings = { pcByUser: {}, ...settings, ...cfg };
    refreshPc();
    cloud.configSnap = stable(configOf());
    fillSettingsForm();
    return true;
  }
  // Ask the database for news. A login without a number yet asks without one, so it never shows up as somebody else's PC.
  async function syncCall(since, desired) {
    const args = { p_since: since, p_pc: settings.pcNumber || null, p_status: statusObj(), p_desired: desired };
    try { return await Cloud.rpc("dialer_sync", args); }
    catch (err) {
      if (args.p_pc || err.signedOut || err.notAllowed || !err.status) throw err;
      return Cloud.rpc("dialer_sync", { ...args, p_pc: 1 }); // this database wants a number
    }
  }
  function obeyAdmin(pcs, initial) {
    cloud.pcs = pcs || [];
    const me = cloud.pcs.find((x) => x.pc === settings.pcNumber);
    const at = me && me.desired_at ? me.desired_at : null;
    if (initial || cloud.lastDesiredAt === undefined) { cloud.lastDesiredAt = at; return; }
    if (!at || at === cloud.lastDesiredAt) return;
    cloud.lastDesiredAt = at;
    if (me.desired === "run" && !running) { start(true); setStatus($("statusBox").dataset.state, "Started by the admin. " + $("statusText").textContent); }
    else if (me.desired === "pause" && running) { pause(true); setStatus("idle", "Paused by the admin."); }
  }

  function setClock(now) { cloud.serverNow = now; const t = new Date(now).getTime(); if (t) cloud.skew = t - Date.now(); }
  async function cloudPull() {
    const since = cloud.since ? new Date(new Date(cloud.since).getTime() - 3000).toISOString() : null;
    const desire = cloud.desire; cloud.desire = null;
    let res;
    try { res = await syncCall(since, desire); }
    catch (err) { if (desire && !cloud.desire) cloud.desire = desire; throw err; }
    if (res.role !== cloud.role) { cloud.role = res.role; applyRole(); }
    setClock(res.now);
    let changed = false;

    const sj = sheetsJson(res.sheets || []);
    if (sj !== sheetsJson(sheets)) {
      const keepIds = new Set((res.sheets || []).map((x) => x.id));
      sheets = (res.sheets || []).map((x) => ({ id: x.id, name: x.name, active: x.active !== false }));
      const before = leads.length;
      leads = leads.filter((l) => keepIds.has(l.sheet) || (current && current.leadId === l.id));
      if (leads.length !== before && countdown && !leadById(countdown.leadId)) cancelCountdown();
      changed = true;
    }
    cloud.sheetsSnap = sj; cloud.sheetIds = new Set((res.sheets || []).map((x) => x.id));

    const byId = new Map(leads.map((l) => [l.id, l]));
    for (const d of res.leads || []) {
      if (!d || !d.id) continue;
      const dj = stable(d);
      const loc = byId.get(d.id);
      if (loc) {
        const lj = stable(loc);
        if (lj === dj) { cloud.snap.set(d.id, dj); continue; }
        if (cloud.snap.has(d.id) && lj !== cloud.snap.get(d.id)) continue; // this PC has newer changes waiting to be sent
        // A slow PC can save an old copy over a newer one. Keep the call that is on here, or the one with more tries, and send it again.
        const stale = (current && current.leadId === d.id && !inCall(d))
          || (d.claim && (d.rst || 0) === (loc.rst || 0) && d.attempts < loc.attempts);
        if (stale) { cloud.snap.set(d.id, dj); cloudSoon(300, false); continue; }
        for (const k of Object.keys(loc)) delete loc[k];
        Object.assign(loc, d);
      } else {
        leads.push(d); byId.set(d.id, d);
      }
      cloud.snap.set(d.id, dj);
      changed = true;
    }
    for (const x of res.dnc || []) {
      if (x.x) { if (dnc.delete(x.p)) changed = true; cloud.dncSnap.delete(x.p); }
      else { if (!dnc.has(x.p)) { dnc.add(x.p); changed = true; } cloud.dncSnap.add(x.p); }
    }
    const pcWas = settings.pcNumber;
    const numsWas = stable(settings.pcByUser || {});
    if (applyConfig(res.config)) changed = true;
    if (stable(settings.pcByUser || {}) !== numsWas) renderUsers();
    const pcNew = settings.pcNumber !== pcWas;
    if (pcNew) { showPc(); if (!running && !current) readyStatus(); }
    obeyAdmin(res.pcs, pcNew);
    assignPcs();
    cloud.since = res.now;
    if (changed) {
      try { localStorage.setItem(storeKey(), JSON.stringify({ leads, settings, sheets, dnc: [...dnc] })); } catch { /* ignore */ }
      render(); maybeResume();
    }
    renderAdmin(); if (cloud.started) checkPanel();
  }

  async function cloudStart() {
    setOnline(true); $("syncState").textContent = "Connecting…";
    let res;
    try { res = await syncCall(null, null); }
    catch (err) {
      if (err.signedOut || err.notAllowed) return authLost(err);
      setOnline(false, err); setTimeout(cloudStart, 10000); return;
    }
    cloud.role = res.role; setClock(res.now); applyRole();
    const srvSheets = res.sheets || [];
    const keepLocal = cloud.role === "admin" && !srvSheets.length && leads.length > 0; // first time: upload this PC's list
    const srvDnc = new Set((res.dnc || []).filter((x) => !x.x).map((x) => x.p));
    if (!keepLocal) {
      sheets = srvSheets.map((x) => ({ id: x.id, name: x.name, active: x.active !== false }));
      leads = res.leads || [];
      cloud.snap = new Map(leads.map((l) => [l.id, stable(l)]));
      cloud.sheetsSnap = sheetsJson(sheets);
      cloud.sheetIds = new Set(sheets.map((x) => x.id));
    } else {
      cloud.snap = new Map(); cloud.sheetsSnap = "[]"; cloud.sheetIds = new Set();
    }
    dnc = new Set([...dnc, ...srvDnc]); // numbers marked DNC on this PC are shared too
    cloud.dncSnap = srvDnc;
    if (!applyConfig(res.config)) cloud.configSnap = cloud.role === "admin" ? "" : stable(configOf());
    obeyAdmin(res.pcs, true);
    // Anything this PC was mid-call on when it closed goes back in the queue.
    leads.forEach((l) => { if ((l.by ? isMine(l) : settings.pcNumber === 1) && inCall(l) && !(otherWindow(l) && dbNow() - l.claim.at < 150000)) l.status = l.attempts >= settings.maxAttempts ? "noanswer" : "retry"; });
    cloud.since = res.now; cloud.started = true;
    setOnline(true);
    fillSettingsForm(); render(); renderAdmin(); syncButtons();
    assignPcs();
    showPc(); checkPanel(); readyStatus(); renderUsers();
    cloudCycle(true);
  }

  function showPc() { autoDefault(); $("whoPc").textContent = settings.pcNumber ? "PC " + settings.pcNumber : "No PC number yet"; }
  function readyStatus() {
    const admin = cloud.role === "admin";
    if (!settings.pcNumber) setStatus("error", "This login has no PC number yet. It gets one as soon as the admin's dialer is open.");
    else setStatus("idle", admin ? (leads.length ? "Ready. Press Start dialing, or start other PCs from All PCs." : "Press Add sheet to load customers for all PCs.") : (leads.length ? "Ready. Press Start dialing." : "Waiting for the admin to add customers."));
  }

  // ---------- PC numbers: every login gets its own, by itself (done by the admin's dialer) ----------
  function assignPcs() {
    if (cloud.role !== "admin" || !cloud.started) return;
    const old = settings.pcByUser || {}, next = {};
    const me = myEmail();
    const can = users.loaded ? users.rows.filter((u) => u.login && u.role).map((u) => u.email) : Object.keys(old);
    if (me && !can.includes(me)) can.push(me);
    can.forEach((e) => { if (old[e]) next[e] = old[e]; });       // a number never changes once given
    [me, ...can].forEach((e) => {
      if (!e || next[e]) return;
      const taken = new Set(Object.values(next)); let n = 1;
      while (taken.has(n)) n++;
      next[e] = n;
    });
    // Calls belong on the PC where Start was pressed. The Zoom panel can hand them to another computer on the same
    // Zoom login, so everyone is moved to "The Zoom app on each PC" once. The admin can still change it in Settings.
    const move = !settings.ownPcCalls;
    if (move) { settings.ownPcCalls = true; settings.callVia = "app"; fillSettingsForm(); }
    if (move || stable(next) !== stable(old)) savePcs(next);
  }
  function savePcs(byUser) {
    const had = settings.pcNumber;
    settings.pcByUser = byUser;
    refreshPc();
    showPc();
    if (had !== settings.pcNumber) cloud.lastDesiredAt = undefined;
    if (!running && !current) readyStatus();
    store.save(); render(); renderAdmin(); renderUsers(); maybeResume();
  }

  function authLost(err) {
    cloud.started = false;
    clearTimeout(cloud.timer); clearTimeout(cloud.pushTimer);
    if (running) pause(true);
    Cloud.signOut();
    showLogin(err && err.notAllowed ? "This login isn't allowed to use the dialer. Ask the admin." : "Please sign in again.");
  }

  // ---------- roles ----------
  let roleShown = null; // the role the menu was last set up for
  function applyRole() {
    const admin = cloud.role === "admin";
    document.body.classList.toggle("role-admin", admin);
    document.body.classList.toggle("role-agent", !admin);
    $("whoRole").textContent = admin ? "Admin" : "Agent";
    showPc();
    // remembered on this PC so the right menu shows straight away next time (the database still decides what each login may do)
    try { localStorage.setItem("shd-role:" + myEmail(), cloud.role); } catch { /* ignore */ }
    if (!admin) setView("card");
    else if (roleShown !== "admin") {
      let v = "leads"; try { v = localStorage.getItem("shd-view") || v; } catch { /* ignore */ }
      setView(v); // an admin comes back to the page they were on
    }
    roleShown = cloud.role;
    if (admin && !users.loaded && !users.loading) loadUsers();
  }

  // ---------- admin panel: every PC at a glance, start/pause any of them ----------
  function adminCommand(pc, desired) {
    if (cloud.role !== "admin") return;
    if (!pc) return;
    if (pc === settings.pcNumber) { if (desired === "run") start(true); else pause(); }
    cloud.commands = cloud.commands.filter((c) => c.pc !== pc);
    cloud.commands.push({ pc, desired });
    const row = cloud.pcs.find((x) => x.pc === pc);
    if (row) row.pending = desired;
    renderAdmin();
    cloudSoon(100, true);
  }
  // One link for everybody: the login decides the PC number.
  const dialerLink = () => location.href.split(/[?#]/)[0];
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch { /* try the older way below */ }
    try {
      const ta = document.createElement("textarea");
      ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand("copy"); ta.remove();
      return ok;
    } catch { return false; }
  }
  $("btnCopyLink").addEventListener("click", async () => {
    const ok = await copyText(dialerLink());
    if (!ok) { setStatus("wait", "Couldn't copy. The link is: " + dialerLink()); return; }
    $("btnCopyLink").textContent = "Copied";
    setTimeout(() => { $("btnCopyLink").textContent = "Copy sign-in link"; }, 2000);
  });
  function renderAdmin() {
    if (cloud.role !== "admin") return;
    const now = cloud.serverNow ? new Date(cloud.serverNow).getTime() : Date.now();
    const body = $("adminRows"); body.textContent = "";
    let online = 0, dialing = 0;
    for (const pc of allPcs()) {
      const row = cloud.pcs.find((x) => x.pc === pc) || { pc, status: {} };
      const st = row.status || {};
      const isMe = pc === settings.pcNumber;
      const seen = row.last_seen ? new Date(row.last_seen).getTime() : 0;
      const on = isMe || (seen && now - seen < 45000);
      const runningNow = isMe ? running : !!st.running;
      if (on) online++;
      if (on && runningNow) dialing++;
      const tr = document.createElement("tr");
      const td = (t, cls) => { const c = document.createElement("td"); c.textContent = t; if (cls) c.className = cls; tr.appendChild(c); return c; };
      const pcCell = td(`PC ${pc}`); pcCell.style.whiteSpace = "nowrap"; pcCell.style.overflowWrap = "normal";
      const whoCell = td(shortLogin(userOfPc(pc)) + (isMe ? " (you)" : ""), isMe ? "you" : "");
      whoCell.style.whiteSpace = "normal"; whoCell.style.overflowWrap = "anywhere";
      const onCell = td(on ? "Online" : (seen ? "Offline" : "Not signed in yet"), on ? "on" : "off");
      onCell.style.whiteSpace = "normal";
      onCell.title = seen ? "Last seen " + pacific(seen, { hour: "numeric", minute: "2-digit", second: "2-digit" }) + " Pacific time" : "";
      const want = row.pending || null;
      td(want ? (want === "run" ? "Starting…" : "Pausing…") : (on ? (runningNow ? "Dialing" : "Paused") : "—"), runningNow && on ? "run" : "");
      const live = isMe ? statusObj() : st;
      td(on ? (live.lead ? "On the line: " + live.lead : (live.text || "")) : "", "admin-now");
      td(String(live.called ?? "—")); td(String(live.sales ?? "—"));
      const act = document.createElement("td"); act.className = "row-actions";
      const b1 = document.createElement("button"); b1.type = "button"; b1.className = "btn tiny primary"; b1.textContent = "Start";
      b1.disabled = runningNow && on; b1.addEventListener("click", () => adminCommand(pc, "run"));
      const b2 = document.createElement("button"); b2.type = "button"; b2.className = "btn tiny"; b2.textContent = "Pause";
      b2.disabled = !on; b2.addEventListener("click", () => adminCommand(pc, "pause"));
      act.append(b1, b2); tr.appendChild(act);
      body.appendChild(tr);
    }
    const sales = leads.filter((l) => l.sale).length;
    const called = leads.filter((l) => l.attempts > 0).length;
    $("adminSum").textContent = `${online} online · ${dialing} dialing · ${called} called · ${sales} sale${sales === 1 ? "" : "s"}`;
    $("nPcs").textContent = `${online} online`;
  }
  $("cZoomOpen").addEventListener("click", () => { const l = current && leadById(current.leadId); if (l) { launchCall(l); render(); } });
  $("cZoomTry").addEventListener("click", callAgain);
  $("btnAgain").addEventListener("click", callAgain);
  $("cCopyNum").addEventListener("click", async () => {
    const l = current && leadById(current.leadId);
    if (!l) return;
    const ok = await copyText(last10(l.phone));
    setStatus("dialing", ok ? "Number copied. Click the keypad in Zoom, press Ctrl+V, then Enter." : "Couldn't copy. Type this number into Zoom: " + l.display);
  });
  $("cAnswered").addEventListener("click", () => finishAppCall(true));
  $("cNoAnswer").addEventListener("click", () => finishAppCall(false));
  $("btnAllStart").addEventListener("click", () => { allPcs().forEach((pc) => adminCommand(pc, "run")); });
  $("btnAllPause").addEventListener("click", () => { allPcs().forEach((pc) => adminCommand(pc, "pause")); });

  // ---------- users (admin only): add people, change passwords and roles, remove them ----------
  // Agents type a plain username; the sign-in behind it is username@skyhigh.dialer.
  const USER_DOMAIN = "skyhigh.dialer";
  const EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/;
  const toEmail = (login) => { const v = String(login || "").trim().toLowerCase(); return v && !v.includes("@") ? v + "@" + USER_DOMAIN : v; };
  const shortLogin = (email) => { const v = String(email || ""); return v.endsWith("@" + USER_DOMAIN) ? v.slice(0, -USER_DOMAIN.length - 1) : v; };
  const myEmail = () => String((Cloud.session && Cloud.session.email) || "").toLowerCase();
  const users = { rows: [], loaded: false, loading: false, busy: false, pwFor: null, armed: null, armTimer: null };

  function usersMsg(text, kind) { const el = $("usersMsg"); el.textContent = text || ""; el.className = "msg" + (kind ? " " + kind : ""); }
  function loginProblem(email) {
    if (!email) return "Type a username or an email.";
    if (EMAIL_RE.test(email)) return "";
    return email.endsWith("@" + USER_DOMAIN) ? "A username can only have letters, numbers, dots and dashes (no spaces)." : "That email doesn't look right.";
  }
  const pwProblem = (pw) => (!pw || pw.length < 8 ? "Passwords need at least 8 characters." : "");
  // Plain words for the admin. cloud.js reads "not allowed" as signed out, so that wording is never shown from here.
  function userError(err) {
    const m = String((err && err.message) || "");
    if (err && err.signedOut) { authLost(err); return "Please sign in again."; }
    if (err && err.notAllowed) return "Only an admin can manage users.";
    if (/could not find the function/i.test(m)) return "User management isn't switched on in the database yet. Run users.sql once in Supabase.";
    if (/failed to fetch|networkerror|load failed/i.test(m)) return "Couldn't reach the server. Check the internet and try again.";
    return m || "That didn't work. Try again.";
  }
  // Last sign-in is shown in Pacific time, never the PC's own time zone.
  function lastSignIn(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return "—";
    const opts = { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" };
    if (pacific(d, { year: "numeric" }) !== pacific(Date.now(), { year: "numeric" })) opts.year = "numeric";
    return pacific(d, opts);
  }

  async function loadUsers(quiet) {
    if (cloud.role !== "admin") return false;
    users.loading = true;
    try {
      const rows = await Cloud.rpc("dialer_users", { p_action: "list" });
      users.rows = Array.isArray(rows) ? rows : [];
      users.loaded = true;
      if (!quiet) usersMsg("");
      assignPcs();
      return true;
    } catch (err) {
      usersMsg(userError(err), "bad");
      return false;
    } finally { users.loading = false; renderUsers(); }
  }
  // One change at a time: send it, then reload the list so the table shows what the database has.
  async function usersDo(args, okText, onOk) {
    if (users.busy) return false;
    users.busy = true; $("usersBox").classList.add("busy");
    usersMsg("Saving…");
    try {
      await Cloud.rpc("dialer_users", args);
    } catch (err) {
      users.busy = false; $("usersBox").classList.remove("busy");
      usersMsg(userError(err), "bad");
      return false;
    }
    if (onOk) onOk();
    const fresh = await loadUsers(true);
    users.busy = false; $("usersBox").classList.remove("busy");
    usersMsg(fresh ? okText : okText + " Press Refresh to update the list.", "good");
    return true;
  }

  function pwRow(u, name, isMe, keep) {
    const tr = document.createElement("tr"); tr.className = "user-pw-row";
    const cell = document.createElement("td"); cell.colSpan = 6;
    const box = document.createElement("div"); box.className = "user-pw";
    const lab = document.createElement("label"); lab.htmlFor = "userPwInput";
    lab.textContent = isMe ? "Your new password" : `${u.login ? "New password" : "Password"} for ${name}`;
    const wrap = document.createElement("span"); wrap.className = "pw-wrap";
    const inp = document.createElement("input"); inp.id = "userPwInput"; inp.type = keep && keep.shown ? "text" : "password";
    inp.maxLength = 72; inp.autocomplete = "new-password"; inp.placeholder = "8 or more characters";
    if (keep) inp.value = keep.value;
    const show = document.createElement("button"); show.type = "button"; show.className = "btn tiny ghost pw-show";
    show.dataset.show = "userPwInput"; show.textContent = inp.type === "text" ? "Hide" : "Show";
    wrap.append(inp, show);
    const save = document.createElement("button"); save.type = "button"; save.className = "btn tiny primary"; save.textContent = "Save";
    const cancel = document.createElement("button"); cancel.type = "button"; cancel.className = "btn tiny"; cancel.textContent = "Cancel";
    const go = () => {
      const bad = pwProblem(inp.value);
      if (bad) { usersMsg(bad, "bad"); inp.focus(); return; }
      usersDo({ p_action: "save", p_email: u.email, p_password: inp.value, p_role: u.role },
        isMe ? "Your password is changed. Use the new one next time you sign in."
          : u.login ? `Password changed for ${name}. They are signed out and need the new password.`
            : `${name} can now sign in with the password you set.`,
        () => { users.pwFor = null; });
    };
    const close = () => { users.pwFor = null; usersMsg(""); renderUsers(); };
    save.addEventListener("click", go);
    cancel.addEventListener("click", close);
    inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); go(); } else if (e.key === "Escape") close(); });
    box.append(lab, wrap, save, cancel); cell.appendChild(box); tr.appendChild(cell);
    return tr;
  }

  function renderUsers() {
    if (cloud.role !== "admin") return;
    // keep a half-typed password when the table is redrawn
    const old = $("userPwInput");
    const keep = old ? { value: old.value, shown: old.type === "text", focus: document.activeElement === old } : null;
    const body = $("userRows"); body.textContent = "";
    const me = myEmail();
    const n = users.rows.length, can = users.rows.filter((u) => u.login).length;
    $("usersSum").textContent = users.loaded ? `${n} user${n === 1 ? "" : "s"} · ${can} can sign in` : "Loading…";
    setN("nUsers", users.loaded ? n : 0);
    for (const u of users.rows) {
      const isMe = u.email === me;
      const name = shortLogin(u.email);
      const tr = document.createElement("tr");
      const td = (t, cls) => { const c = document.createElement("td"); if (t != null) c.textContent = t; if (cls) c.className = cls; tr.appendChild(c); return c; };
      td(isMe ? name + " (you)" : name, isMe ? "you" : "").title = u.email;

      const sel = document.createElement("select"); sel.setAttribute("aria-label", "Role for " + name);
      const opts = [["agent", "Agent"], ["admin", "Admin"]];
      if (!u.role) opts.unshift(["", "No access"]);
      for (const [v, t] of opts) { const o = document.createElement("option"); o.value = v; o.textContent = t; sel.appendChild(o); }
      sel.value = u.role || "";
      sel.disabled = isMe;
      if (isMe) sel.title = "You can't change your own role.";
      sel.addEventListener("change", async () => {
        if (!sel.value) return;
        const ok = await usersDo({ p_action: "save", p_email: u.email, p_password: null, p_role: sel.value },
          `${name} is now ${sel.value === "admin" ? "an admin" : "an agent"}.`);
        if (!ok) renderUsers(); // put the old role back on screen
      });
      td(null).appendChild(sel);

      const pc = pcOf(u.email);
      td(pc ? "PC " + pc : "—", pc ? "" : "off");
      td(u.login ? "Yes" : "No password yet", u.login ? "on" : "off");
      td(u.last ? lastSignIn(u.last) : (u.login ? "Never" : "—"), u.last ? "" : "off");

      const act = td(null, "row-actions");
      const bp = document.createElement("button"); bp.type = "button"; bp.className = "btn tiny";
      bp.textContent = u.login ? "New password" : "Set password";
      bp.disabled = !u.role;
      if (!u.role) bp.title = "Pick a role first.";
      bp.addEventListener("click", () => {
        users.pwFor = users.pwFor === u.email ? null : u.email; users.armed = null;
        renderUsers();
        const i = $("userPwInput"); if (i) i.focus();
      });
      act.appendChild(bp);
      if (!isMe) {
        const armed = users.armed === u.email;
        const br = document.createElement("button"); br.type = "button"; br.className = "btn tiny danger" + (armed ? " armed" : "");
        br.textContent = armed ? "Confirm remove" : "Remove";
        br.addEventListener("click", () => {
          clearTimeout(users.armTimer);
          if (users.armed === u.email) {
            users.armed = null;
            usersDo({ p_action: "remove", p_email: u.email }, `Removed ${name}.`, () => { if (users.pwFor === u.email) users.pwFor = null; });
            return;
          }
          users.armed = u.email; renderUsers();
          users.armTimer = setTimeout(() => { if (users.armed === u.email) { users.armed = null; renderUsers(); } }, 4000);
        });
        act.appendChild(br);
      }
      body.appendChild(tr);
      if (users.pwFor === u.email) body.appendChild(pwRow(u, name, isMe, keep));
    }
    if (users.loaded && !n) {
      const tr = document.createElement("tr"); const c = document.createElement("td");
      c.colSpan = 6; c.className = "off"; c.textContent = "No users yet."; tr.appendChild(c); body.appendChild(tr);
    }
    if (keep && keep.focus) { const i = $("userPwInput"); if (i) i.focus(); }
  }

  $("userAddForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = toEmail($("uLogin").value), pw = $("uPw").value, role = $("uRole").value;
    const name = shortLogin(email);
    const bad = loginProblem(email) || pwProblem(pw);
    if (bad) { usersMsg(bad, "bad"); return; }
    if (users.rows.some((u) => u.email === email && u.login)) {
      usersMsg(`${name} already has a sign-in. Use New password on their row to change it.`, "bad");
      return;
    }
    const ok = await usersDo({ p_action: "save", p_email: email, p_password: pw, p_role: role },
      `Added ${name}. They sign in with "${name}" and the password you set.`);
    if (ok) {
      if (pcOf(email)) usersMsg(`Added ${name} as PC ${pcOf(email)}. They open the normal dialer link and sign in with "${name}" and the password you set.`, "good");
      $("uLogin").value = ""; $("uPw").value = ""; $("uPw").type = "password"; $("uRole").value = "agent";
      const sh = $("userAddForm").querySelector(".pw-show"); if (sh) sh.textContent = "Show";
    }
  });
  $("btnUsersRefresh").addEventListener("click", () => loadUsers());
  // Show / Hide for the password boxes
  $("usersBox").addEventListener("click", (e) => {
    const b = e.target.closest(".pw-show");
    const inp = b && $(b.dataset.show);
    if (!inp) return;
    inp.type = inp.type === "password" ? "text" : "password";
    b.textContent = inp.type === "password" ? "Show" : "Hide";
  });

  // ---------- sign in ----------
  // Older links ended in ?pc=2. The login decides the number now, so that part is dropped.
  try {
    if (new URLSearchParams(location.search).has("pc")) history.replaceState(null, "", location.pathname + location.hash);
    localStorage.removeItem("shd-pc");
  } catch { /* ignore */ }
  function showLogin(msg) {
    $("login").hidden = false;
    document.body.classList.add("signed-out");
    $("loginMsg").textContent = msg || "";
    $("loginMsg").className = msg ? "msg bad" : "msg";
    setTimeout(() => $("loginEmail").focus(), 50);
  }
  $("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("loginBtn"); btn.disabled = true;
    $("loginMsg").className = "msg"; $("loginMsg").textContent = "Signing in…";
    try {
      await Cloud.signIn(toEmail($("loginEmail").value), $("loginPw").value); // "ali" -> ali@skyhigh.dialer
      $("loginPw").value = "";
      $("login").hidden = true; document.body.classList.remove("signed-out");
      await bootApp();
    } catch (err) {
      $("loginMsg").className = "msg bad"; $("loginMsg").textContent = err.message;
    } finally { btn.disabled = false; }
  });
  $("btnSignOut").addEventListener("click", () => {
    if (current) { setStatus("wait", "Finish the call first, then sign out."); return; }
    if (running) pause();
    const go = () => { cloud.started = false; Cloud.signOut(); location.reload(); };
    // send the pause/heartbeat first so the admin sees this PC stop
    cloudCycle(true).finally(go);
  });

  async function bootApp() {
    $("login").hidden = true;
    document.body.classList.remove("signed-out");
    applySaved(await store.get());
    refreshPc();
    const who = shortLogin((Cloud.session && Cloud.session.email) || "");
    $("whoEmail").textContent = who;
    $("whoEmail").title = who;
    $("whoInitial").textContent = who.slice(0, 1);
    $("sideUser").title = who;
    users.rows = []; users.loaded = false; users.pwFor = null; users.armed = null; // a different person may have signed in
    // start from the customer card, then show the menu this login had last time while the database answers
    cloud.role = null; roleShown = null;
    document.body.classList.remove("role-admin", "role-agent");
    setView("card");
    let known = null; try { known = localStorage.getItem("shd-role:" + myEmail()); } catch { /* ignore */ }
    if (known === "admin" || known === "agent") { cloud.role = known; applyRole(); }
    fillSettingsForm();
    await cloudStart();
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden && cloud.started) cloudSoon(100, true); });
  if (window.Cloud && Cloud.session) bootApp(); else showLogin();

})();
