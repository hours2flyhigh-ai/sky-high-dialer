/* Mira, the team's hype girl. An original character drawn for Sky High Dialer.
 * She only watches: nothing here starts, stops or changes a call, and she makes no sound.
 * Nothing going on: she walks along the bottom of the page. While this PC is dialing or on a call she stays by the menu on the left,
 * away from the customer's details, and keeps going there. She never blocks a button: a click on one goes through her. */
(() => {
  "use strict";
  const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 460" class="mira-svg" aria-hidden="true"><defs><linearGradient id="mH" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2c1448"/><stop offset=".55" stop-color="#6d2380"/><stop offset="1" stop-color="#ff5fae"/></linearGradient><linearGradient id="mB" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4b2272"/><stop offset="1" stop-color="#7a2a8c"/></linearGradient><linearGradient id="mS" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe2d2"/><stop offset="1" stop-color="#f9c6b0"/></linearGradient><linearGradient id="mL" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#f3b8a2"/><stop offset=".45" stop-color="#ffdccb"/><stop offset="1" stop-color="#f3b8a2"/></linearGradient><linearGradient id="mE" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b0f5c"/><stop offset="1" stop-color="#a65cff"/></linearGradient><linearGradient id="mJ" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#1a1436"/><stop offset=".5" stop-color="#332a60"/><stop offset="1" stop-color="#1a1436"/></linearGradient><linearGradient id="mK" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#c81f6e"/><stop offset=".5" stop-color="#ff4fa3"/><stop offset="1" stop-color="#c81f6e"/></linearGradient></defs><g class="m-body"><g class="m-back"><path fill="url(#mH)" d="M100 14C70 13 60 38 62 66c1 26-8 44-14 66-7 26-2 50 8 72 2-10 6-16 10-20 0 12 4 22 12 30 1-14 6-24 12-32h20c6 8 11 18 12 32 8-8 12-18 12-30 4 4 8 10 10 20 10-22 15-46 8-72-6-22-15-40-14-66 2-28-8-53-38-52z"/><path fill="none" stroke="#ff9fd3" stroke-opacity=".55" stroke-width="2" stroke-linecap="round" d="M52 142c-4 18-4 32 1 46M148 142c4 18 4 32-1 46"/></g><g class="m-leg l1"><path fill="url(#mL)" d="M77 256c-3 26 1 46 5 64 2 9 1 16 0 25-2 20 2 38 4 62h9c1-22 5-42 4-62-1-9-1-16 0-25 2-20 2-42 1-64z"/><path fill="none" stroke="#e3a28b" stroke-opacity=".6" stroke-width="1.4" stroke-linecap="round" d="M85 333c3 2 7 2 10 0"/><path fill="#fbd0bd" d="M85.6 400h9.8v14h-9.8z"/><path fill="#c81f6e" d="M85 404c1 9 9 9 11 0 3 8 5 16 4 24-1 6-5 11-9 13-5-2-9-7-10-13-1-8 1-16 4-24z"/><path fill="#fff" opacity=".35" d="M85 424c0 6 2 9 4 11-3-1-5-5-6-9z"/></g><g class="m-leg l2"><path fill="url(#mL)" d="M123 256c3 26-1 46-5 64-2 9-1 16 0 25 2 20-2 38-4 62h-9c-1-22-5-42-4-62 1-9 1-16 0-25-2-20-2-42-1-64z"/><path fill="none" stroke="#e3a28b" stroke-opacity=".6" stroke-width="1.4" stroke-linecap="round" d="M105 333c3 2 7 2 10 0"/><path fill="#fbd0bd" d="M104.6 400h9.8v14h-9.8z"/><path fill="#ff4fa3" d="M115 404c-1 9-9 9-11 0-3 8-5 16-4 24 1 6 5 11 9 13 5-2 9-7 10-13 1-8-1-16-4-24z"/><path fill="#fff" opacity=".45" d="M106 424c0 6 2 9 4 11-3-1-5-5-6-9z"/></g><path fill="url(#mK)" d="M80 178c-8 18-13 34-12 52 1 16 4 30 8 44 16 4 32 4 48 0 4-14 7-28 8-44 1-18-4-34-12-52z"/><path fill="none" stroke="#8f1450" stroke-opacity=".6" stroke-width="1.6" stroke-linecap="round" d="M118 276l-6-34"/><path fill="#14102b" d="M79 176h42l2 10H77z"/><rect x="94" y="176" width="12" height="10" rx="2" fill="#ffd257"/><path fill="none" stroke="url(#mS)" stroke-width="11" stroke-linecap="round" stroke-linejoin="round" d="M66 176l12 10"/><path fill="none" stroke="#1a1436" stroke-width="15" stroke-linecap="round" stroke-linejoin="round" d="M72 114C60 126 48 142 44 156c6 8 14 14 22 20"/><path fill="none" stroke="#ff4fa3" stroke-width="4" d="M62 182l8-12"/><path fill="url(#mS)" d="M93 78h14v18c0 5 7 8 18 11l-25 22-25-22c11-3 18-6 18-11z"/><path fill="#e59f88" opacity=".7" d="M93 84c5 5 9 5 14 0v7c-5 5-9 5-14 0z"/><path fill="#fff" d="M82 112c6 8 12 11 18 11s12-3 18-11l4 66H78z"/><path fill="url(#mJ)" d="M84 101c-12 3-22 7-23 16 4 14 10 24 14 33 3 10 5 18 4 28h17c0-26-4-54-12-77zM116 101c12 3 22 7 23 16-4 14-10 24-14 33-3 10-5 18-4 28h-17c0-26 4-54 12-77z"/><path fill="#ff4fa3" d="M84 101l-6 9 6 8-4 4 15 38c0-22-4-42-11-59zM116 101l6 9-6 8 4 4-15 38c0-22 4-42 11-59z"/><circle cx="100" cy="150" r="1.8" fill="#cbbfe8"/><circle cx="100" cy="162" r="1.8" fill="#cbbfe8"/><path fill="none" stroke="#ffd257" stroke-width="1.6" d="M91 99c4 8 14 8 18 0"/><path fill="#ff4fa3" d="M100 111c-3-2-4-4-4-5 0-2 3-3 4-1 1-2 4-1 4 1 0 1-1 3-4 5z"/><g class="m-arm"><path fill="none" stroke="#14102b" stroke-width="4" stroke-linecap="round" d="M156 146L184 40"/><path fill="none" stroke="#ffd257" stroke-width="4" stroke-linecap="round" d="M156 146l4-15"/><path fill="#ff2f7d" stroke="#fff" stroke-width="1.5" d="M187 42c-9-5-14-10-13-17 1-7 10-8 12-2 4-5 12-2 11 5-1 6-5 10-10 14z"/><path fill="none" stroke="#1a1436" stroke-width="15" stroke-linecap="round" stroke-linejoin="round" d="M128 114c8 14 14 26 18 40 5-6 8-10 11-15"/><path fill="none" stroke="#ff4fa3" stroke-width="4" d="M150 132l13 9"/><path fill="url(#mS)" stroke="#e8a590" stroke-width=".8" d="M154 132c-3-5-2-11 3-13 5-2 11 0 12 5 1 6-2 11-7 13-3 1-6-1-8-5z"/><path fill="none" stroke="#dd9780" stroke-width="1.2" stroke-linecap="round" d="M160 121l7 2M159 126l8 2M160 131l6 1"/></g><g class="m-head"><path fill="url(#mS)" d="M78 50c0 20 5 30 13 37 6 5 12 5 18 0 8-7 13-17 13-37 0-18-8-27-22-27S78 32 78 50z"/><ellipse cx="85" cy="68" rx="4.5" ry="2.5" fill="#ff7f9c" opacity=".5"/><ellipse cx="115" cy="68" rx="4.5" ry="2.5" fill="#ff7f9c" opacity=".5"/><g class="m-eyes" transform="translate(100 58) scale(1.1 1.18) translate(-100 -58)"><g class="e-open"><path fill="#d47bd9" opacity=".55" d="M81 55c3-6 11-7 16-1zM119 55c-3-6-11-7-16-1z"/><path fill="#fff" d="M83 58c3-5 9-6 14 0-3 5-11 5-14 0zM117 58c-3-5-9-6-14 0 3 5 11 5 14 0z"/><ellipse cx="90.5" cy="57.8" rx="3.6" ry="4.2" fill="url(#mE)"/><ellipse cx="109.5" cy="57.8" rx="3.6" ry="4.2" fill="url(#mE)"/><circle cx="90.5" cy="58" r="1.6" fill="#16072e"/><circle cx="109.5" cy="58" r="1.6" fill="#16072e"/><circle cx="89.2" cy="56" r="1.3" fill="#fff"/><circle cx="108.2" cy="56" r="1.3" fill="#fff"/><path fill="none" stroke="#1d0a35" stroke-width="2.2" stroke-linecap="round" d="M79.5 55.500c4-5 12-6.5 17.5 1.500M120.5 55.500c-4-5-12-6.5-17.5 1.5"/><path fill="none" stroke="#1d0a35" stroke-width="1.5" stroke-linecap="round" d="M80 55l-3-2.500M82 53l-2.5-3M120 55l3-2.500M118 53l2.5-3"/></g><g class="e-shut" fill="none" stroke="#1d0a35" stroke-width="2.2" stroke-linecap="round"><path class="s-l" d="M82 59c3-5 12-5 15 0"/><path class="s-r" d="M103 59c3-5 12-5 15 0"/></g></g><path fill="none" stroke="#3d1a5c" stroke-width="1.7" stroke-linecap="round" d="M81 48c4-3 10-3.5 15-1M119 48c-4-3-10-3.5-15-1"/><path fill="none" stroke="#dc917b" stroke-width="1.3" stroke-linecap="round" d="M100 62l1.2 5-2 .8"/><g class="mo-smile"><path fill="#d81e5b" d="M89.5 72.500c4 1.7 6 1.2 8.3.6 1-.3 1.5.5 2.2.5s1.2-.8 2.2-.5c2.3.6 4.3 1.1 8.3-.6-2 6.5-6 9-10.5 9s-8.5-2.5-10.5-9z"/><path fill="#fff" d="M92.5 74.600c5 1.6 10 1.6 15 0-2 2.6-4.5 3.4-7.5 3.400s-5.5-.8-7.5-3.400z"/><path fill="none" stroke="#a8173f" stroke-width="1.1" stroke-linecap="round" d="M88.8 71.800l1.6 1M111.2 71.800l-1.6 1"/></g><g class="mo-open"><path fill="#d81e5b" d="M90 73c6 1.5 14 1.5 20 0-1 7-5 10-10 10s-9-3-10-10z"/><path fill="#fff" d="M92.5 74.800c5 1 10 1 15 0l-1 2.500c-4 .8-9 .8-13 0z"/></g><path class="mo-kiss" fill="#d81e5b" d="M100 80c-3-1-4.5-2.5-4-4 .7-1.6 3-1.6 4 0 1-1.6 3.3-1.6 4 0 .5 1.5-1 3-4 4z"/><path fill="url(#mB)" d="M103 17c-24-3-33 14-32 36 0 12 2 22 5 30 3-14 5-26 12-35 9-4 15-10 18-19 4 11 9 17 15 22 1 10 2 20 3 32 4-8 6-20 5-32-1-20-8-32-26-34z"/><path fill="none" stroke="#dc9bf0" stroke-opacity=".7" stroke-width="3" stroke-linecap="round" d="M79 40c4-9 11-14 20-15M110 26c6 2 10 6 13 12"/><path fill="none" stroke="#14102b" stroke-width="4.5" d="M73 56C70 26 82 12 100 12s30 14 27 44"/><path fill="none" stroke="#35ecf7" stroke-width="1.2" d="M75.5 46C76 26 84 14.5 100 14.500S124 26 124.5 46"/><rect x="68.5" y="50" width="9" height="17" rx="4.5" fill="#14102b"/><rect x="122.5" y="50" width="9" height="17" rx="4.5" fill="#14102b"/><rect x="70" y="54" width="3.5" height="9" rx="1.7" fill="#35ecf7"/><rect x="126.5" y="54" width="3.5" height="9" rx="1.7" fill="#35ecf7"/><path fill="none" stroke="#14102b" stroke-width="1.8" stroke-linecap="round" d="M72 66c1 8 6 13 14 14"/><circle cx="87" cy="80.2" r="2.2" fill="#ff4fa3"/><path fill="none" stroke="#ffd257" stroke-width="1.7" d="M76 70a4 4 0 100 8 4 4 0 000-8M124 70a4 4 0 100 8 4 4 0 000-8"/></g></g></svg>`;
  // [Roman Urdu, English]
  const QUOTES = [
    ["Har \"no\" ke baad \"yes\" qareeb hai.", "Every \"no\" brings the \"yes\" closer."],
    ["Chalo boss, ek aur sale!", "Come on boss, one more sale!"],
    ["Himmat rakho, agli call wali hai.", "Stay strong, the next call is the one."],
    ["Muskura ke baat karo, awaaz mein sunai deta hai.", "Smile when you talk. They can hear it."],
    ["Pehle suno, phir samjhao.", "Listen first, then explain."],
    ["Aaj ka din tumhara hai.", "Today is your day."],
    ["Mehnat kabhi zaya nahi jati.", "Hard work never goes to waste."],
    ["Ruko mat, record tootne wala hai.", "Don't stop, a record is about to break."],
    ["Thakna mana hai, jeetna zaroori hai.", "Push past tired. Go for the win."],
    ["Sabar aur follow-up, dono sale latay hain.", "Patience and follow-up both bring sales."],
    ["Khud par yaqeen rakho.", "Believe in yourself."],
    ["Ek achi call poora din badal deti hai.", "One good call changes the whole day."],
    ["Jo dial karta hai, wohi close karta hai.", "The one who dials is the one who closes."],
    ["Dil se baat karo, log yaad rakhtay hain.", "Speak from the heart. People remember it."],
    ["Chhoti jeet bhi jeet hoti hai.", "A small win is still a win."],
    ["Kal se behtar, bas itna kaafi hai.", "Better than yesterday is enough."],
    ["Awaaz mein josh, dil mein sukoon.", "Energy in your voice, calm in your heart."],
    ["Mushkil call tumhein mazboot banati hai.", "Tough calls make you stronger."],
    ["Focus rakho, manzil saamne hai.", "Stay focused, the goal is right there."],
    ["Tum closer ho, yaad rakhna.", "You're a closer. Remember that."],
    ["Pani piyo, gehri saans lo, dial karo.", "Drink water, breathe, dial."],
    ["Izzat do, bharosa kamao.", "Give respect, earn trust."],
    ["Haar tab hai jab koshish chhor do.", "You only lose when you stop trying."],
    ["Aaj ki mehnat, kal ki kamai.", "Today's effort is tomorrow's income."],
    ["Team jeetay gi, hum sab jeetein ge.", "When the team wins, we all win."],
    ["Sach bolo, sale khud aati hai.", "Be honest and the sales will follow."],
    ["Ghabrao nahi, tumhein kaam aata hai.", "Don't worry, you know your job."],
    ["Har subah naya mauqa hai.", "Every shift is a new chance."],
    ["Aahista bolo, saaf bolo, jeet jao.", "Speak slow, speak clear, win."],
    ["Main tum par fakhar karti hoon!", "I'm so proud of you!"]
  ];
  const EVERY_MS = 5000;
  const TAP = ["Hehe, love you too! Now go close one.", "Aww! Yeh dil aap ke liye.", "You got this, superstar!", "Kiss for luck! Mwah!", "Bas karo, sharma jaungi!", "Lucky tap! Next one says yes.", "Haye! Ab ek sale mere naam ki.", "Fighting! Let's gooo!"];
  const SALE = ["SALE! You're on fire!", "Wohooo! Mubarak ho boss!", "That's my closer!", "Cha gaye ho! One more?", "Ka-ching! So proud of you!"];
  const SPAM = ["Okay okay! Itna pyar? Now dial!", "I'm dizzy! Go make a sale.", "Save some love for the customers!"];
  const $ = (id) => document.getElementById(id);
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const rnd = (a, b) => a + Math.random() * (b - a);
  let on = true, last = "", faceT, sayT, walkT, taps = [], holdTill = 0, deck = [];
  try { on = localStorage.getItem("shd-mira") !== "off"; } catch { /* ignore */ }

  const box = document.createElement("div"); box.className = "mira"; box.hidden = true;
  const bubble = document.createElement("div"); bubble.className = "mira-say"; bubble.hidden = true;
  const girl = document.createElement("button"); girl.type = "button"; girl.className = "mira-girl"; girl.tabIndex = -1; girl.setAttribute("aria-label", "Mira"); girl.innerHTML = SVG;
  box.append(girl, bubble); document.body.append(box);

  // ---------- where she is ----------
  const RATIO = 220 / 460;
  const busy = () => !$("btnPause").hidden || ["dialing", "live"].includes($("statusBox").dataset.state) || !$("cCallBtns").hidden;
  let x = 0, y = 0, h = 0, zone = "";
  // The strip of floor she may use now: left, right, the floor and her height.
  function floor() {
    const W = innerWidth, H = innerHeight, side = document.querySelector(".side").getBoundingClientRect(), phone = document.querySelector(".phone").getBoundingClientRect();
    if (busy() || calm.matches) {
      const foot = document.querySelector(".side-foot").getBoundingClientRect();
      if (side.width > 150) return { zone: "menu", l: side.left + 4, r: side.right - 4, floor: foot.top + 2, h: Math.max(150, Math.min(230, foot.top * .36)) };
      return { zone: "corner", l: W - 86, r: W - 6, floor: H - 4, h: 150 }; // small menu: the corner under the Zoom panel
    }
    const right = phone.left > side.right + 200 ? phone.left - 8 : W - 8; // the Zoom panel stays free
    return { zone: "page", l: 8, r: right, floor: H - 4, h: Math.max(170, Math.min(270, H * .3)) };
  }
  function put(nx, ny, secs, ease) {
    girl.style.setProperty("--dir", nx < x - 2 ? -1 : 1);
    box.style.transition = secs ? `transform ${secs}s ${ease || "linear"}` : "none"; box.style.transform = `translate(${nx}px, ${ny}px)`;
    x = nx; y = ny;
    girl.classList.toggle("walk", !!secs); clearTimeout(walkT); if (secs) walkT = setTimeout(() => girl.classList.remove("walk"), secs * 1000);
    side();
  }
  // Her words stay on the page, and off the customer card while she's by the menu.
  function side() {
    const f = floor(), w = h * RATIO, bw = 205, lo = f.zone === "menu" ? f.l : 6, hi = f.zone === "menu" ? f.r : innerWidth - 6;
    const left = Math.max(lo, Math.min(hi - bw, x + w / 2 - bw / 2));
    bubble.style.left = left - x + "px"; bubble.style.setProperty("--tip", x + w * .45 - left + "px");
  }
  let restT = 0;
  function move(now) {
    if (!on || document.body.classList.contains("signed-out")) { box.hidden = true; return; }
    const f = floor(), first = box.hidden; box.hidden = false;
    const changed = f.zone !== zone || Math.abs(f.h - h) > 1 || Math.abs(f.floor - f.h - y) > 1;
    if (changed || first) {
      const jump = zone && f.zone !== zone; zone = f.zone; h = f.h; box.style.height = h + "px"; box.style.width = h * RATIO + "px";
      const w = h * RATIO, nx = first || !jump ? Math.max(f.l, Math.min(f.r - w, first ? f.r - w : x)) : zone === "page" ? rnd(f.l + 230, Math.max(f.l + 231, f.r - w)) : rnd(f.l, f.r - w);
      put(nx, f.floor - h, first || calm.matches || !jump ? 0 : .7, "cubic-bezier(.4,0,.2,1)"); restT = now + 2500; return;
    }
    if (calm.matches || now < restT) return;
    const w = h * RATIO, span = Math.max(0, f.r - w - f.l); if (span < 20) return;
    let nx = rnd(f.l, f.r - w); if (Math.abs(nx - x) < span * .25) nx = x > f.l + span / 2 ? f.l + rnd(0, span * .3) : f.r - w - rnd(0, span * .3);
    const secs = Math.abs(nx - x) / (zone === "page" ? 85 : 32); put(nx, y, secs); restT = now + secs * 1000 + rnd(2500, 6000);
  }
  setInterval(() => { if (!document.hidden) move(Date.now()); }, 400);
  addEventListener("resize", () => { restT = 0; move(Date.now()); });

  // A button or field under her always gets the click, not her.
  let mx = -1, my = -1;
  function yieldTo() {
    if (box.hidden || mx < 0) return;
    girl.style.pointerEvents = "none";
    const r = girl.getBoundingClientRect(); if (mx < r.left || mx > r.right || my < r.top || my > r.bottom) { girl.style.pointerEvents = ""; return; }
    const under = document.elementFromPoint(mx, my);
    const menu = zone === "menu" && mx > r.left; // by the menu the words on each button stay free on the left
    girl.style.pointerEvents = under && under.closest("button, a, select, input, label, summary, iframe") && !(menu && my < r.top + r.height * .45) ? "none" : "";
  }
  document.addEventListener("pointermove", (e) => { mx = e.clientX; my = e.clientY; yieldTo(); }, true);
  setInterval(yieldTo, 250);

  // ---------- what she says and does ----------
  const pick = (list) => { const l = list.filter((t) => t !== last); return (last = l[Math.floor(Math.random() * l.length)]); };
  function say(text, ms, small) {
    bubble.textContent = text;
    if (small) { const e = document.createElement("small"); e.textContent = small; bubble.append(e); } else holdTill = Date.now() + ms;
    side(); bubble.hidden = false; clearTimeout(sayT); sayT = setTimeout(() => { bubble.hidden = true; }, ms);
  }
  const MOODS = ["happy", "wink", "jump", "point", "spin"];
  function face(cls, ms) { girl.classList.remove(...MOODS); void girl.offsetWidth; girl.classList.add(...cls); clearTimeout(faceT); faceT = setTimeout(() => girl.classList.remove(...MOODS), ms); }
  const COLORS = ["#ff4fa3", "#ff86c3", "#ff2f6d", "#c86bff", "#35ecf7", "#ffd257"];
  const SHAPES = { heart: "M12 21C5 15 2 12 2 8c0-5 7-7 10-2 3-5 10-3 10 2 0 4-3 7-10 13z", star: "M12 2l3 7 7 .6-5.4 4.7L18.3 22 12 18l-6.3 4 1.7-7.7L2 9.6 9 9z", bit: "M8 4h8v16H8z" };
  function burst(n, kinds, big) {
    if (calm.matches) return;
    const room = 60 - box.querySelectorAll(".mira-bit").length;
    for (let i = 0; i < Math.min(n, room); i++) {
      const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS("http://www.w3.org/2000/svg", "path");
      s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "mira-bit"); p.setAttribute("d", SHAPES[kinds[i % kinds.length]]); p.setAttribute("fill", COLORS[Math.floor(Math.random() * COLORS.length)]);
      s.append(p); const size = rnd(12, big ? 32 : 26); s.style.width = s.style.height = size + "px"; box.append(s);
      const dx = rnd(-.5, .5) * (big ? 320 : 170), dy = -rnd(90, big ? 290 : 210), r = rnd(-70, 70);
      const a = s.animate([{ transform: "translate(-50%, 0) scale(.2)", opacity: 0 }, { transform: `translate(calc(-50% + ${dx * .6}px), ${dy * .7}px) rotate(${r * .5}deg) scale(1)`, opacity: 1, offset: .35 },
        { transform: `translate(calc(-50% + ${dx}px), ${dy}px) rotate(${r}deg) scale(.8)`, opacity: 0 }], { duration: rnd(1300, 2300), delay: rnd(0, big ? 500 : 150), easing: "cubic-bezier(.2,.7,.3,1)", fill: "both" });
      a.onfinish = a.oncancel = () => s.remove();
    }
  }
  girl.addEventListener("mousedown", (e) => e.preventDefault()); // typing on the card keeps its place
  girl.addEventListener("click", () => {
    const now = Date.now(); taps = taps.filter((t) => now - t < 4000); taps.push(now);
    if (taps.length >= 7) { taps = []; face(["happy", "spin"], 3000); burst(30, ["heart", "star"], true); say(pick(SPAM), 3500); return; }
    const line = pick(TAP), kiss = /kiss/i.test(line) || Math.random() < .25;
    face(kiss ? ["wink"] : ["happy", pick(["jump", "spin", "point"])], 2200); burst(kiss ? 8 : 14, Math.random() < .3 ? ["heart", "star"] : ["heart"]); say(line, 3500);
  });
  window.addEventListener("shd-sale", () => { if (!on) return; face(["happy", "jump"], 4500); burst(48, ["heart", "bit", "star", "bit"], true); say(pick(SALE), 6000); });
  setInterval(() => {
    if (!on || document.hidden || box.hidden || Date.now() < holdTill) return;
    if (!deck.length) deck = QUOTES.map((q) => [Math.random(), q]).sort((a, b) => a[0] - b[0]).map((e) => e[1]); // all of them once, then shuffle again
    const [ur, en] = deck.pop(); say(ur, EVERY_MS + 1500, en); face([Math.random() < .25 ? "wink" : "point"], 1600);
  }, EVERY_MS);

  const btn = $("btnMira"), label = $("miraState");
  const sync = () => { label.textContent = on ? "On" : "Off"; btn.setAttribute("aria-pressed", String(on)); };
  btn.addEventListener("click", () => { on = !on; try { localStorage.setItem("shd-mira", on ? "on" : "off"); } catch { /* ignore */ } sync(); move(Date.now()); if (on) { face(["wink"], 2000); say("I'm back! Miss me?", 3500); } });
  sync(); move(Date.now());
})();
