/* Bebo, the team's savage hype girl. The picture (bebo.webp) is the owner's own design.
 * She only watches: nothing here starts, stops or changes a call, and she makes no sound.
 * Nothing going on: she walks along the bottom of the page. While this PC is dialing or on a call she stays by the menu on the left,
 * away from the customer's details, and keeps going there. She never blocks a button: a click on one goes through her. */
(() => {
  "use strict";
  // [Roman Urdu, English]
  const QUOTES = [
    ["Naam hai Bebo. Kaam hai tumhein jagana.", "The name's Bebo. My job is waking you up."],
    ["Bebo ka dil chahiye? Pehle sale lao.", "Want Bebo's heart? Bring me a sale first."],
    ["Bebo dekh rahi hai. Dial karo.", "Bebo is watching. Dial."],
    ["Bebo sirf closers se baat karti hai.", "Bebo only talks to closers."],
    ["Bsdk, kitni sales hain?", "How many sales have you even got?"],
    ["Gaari nahi leni tu ne, loru?", "Don't you want that car, or what?"],
    ["Gaari showroom mein hai, tu seat pe so raha hai.", "Your car's in the showroom. You're asleep in your chair."],
    ["Kuttay, sale kar bc!", "Make a sale, you dog!"],
    ["Sale kar bc, dekh kya raha hai?", "Make the sale! What are you staring at?"],
    ["Abay uth, sher ban. Billi nahi.", "Get up. Be a lion, not a kitten."],
    ["Dard abhi, ya pachtawa umar bhar.", "Pain now or regret for life. Choose."],
    ["Koi bachane nahi aaye ga. Khud utho.", "Nobody is coming to save you. Get up."],
    ["Gareebi aadat hai ya majboori? Aaj faisla karo.", "Is being broke your habit? Decide today."],
    ["Jab tum sotay ho, koi tumhara sale le jata hai.", "While you sleep, someone takes your sale."],
    ["Log tumhari kahani nahi, result yaad rakhtay hain.", "People forget your story. They remember results."],
    ["Bahana bana lo ya paisa. Dono nahi.", "Make excuses or make money. Never both."],
    ["Aag andar honi chahiye, AC bahar.", "Keep the fire inside and the AC outside."],
    ["Jo dar gaya, woh salary pe mar gaya.", "The scared ones die waiting on a salary."],
    ["Sau \"no\" khao, phir baat karna.", "Eat a hundred \"no\"s, then come talk to me."],
    ["Mehnat chup chaap karo, shor commission kare ga.", "Work in silence. Let the commission make noise."],
    ["Kamzor din mein hi asli closer pata chalta hai.", "Bad days show who the real closer is."],
    ["Discipline motivation ka baap hai.", "Discipline is motivation's father."],
    ["Tumhari maa ne haarne ke liye nahi paala.", "Your mother didn't raise you to lose."],
    ["Ghar walon ki umeed ho tum. Dial karo.", "Your family is counting on you. Dial."],
    ["Aaj ka aaram, kal ki sharmindagi.", "Today's comfort is tomorrow's shame."],
    ["Zakhmi sher bhi shikar karta hai.", "Even a wounded lion hunts."],
    ["Duniya ko farq nahi parta. Jeet ke dikhao.", "The world doesn't care. Win anyway."],
    ["Pehli call mushkil, pachaswi khatarnak.", "The first call is hard. By the fiftieth, you're dangerous."],
    ["Thak gaye? Theek hai. Ruk gaye? Sharam karo.", "Tired is fine. Stopping is shameful."],
    ["Kismat unhi ki khulti hai jo darwaza torte hain.", "Luck opens for those who break the door."],
    ["Jo hans rahe hain, unki building khareed lo.", "They laughed? Buy the building."],
    ["Ek saal baad ya fakhar hoga ya pachtawa.", "A year from now it's pride or regret."],
    ["Average rehna sab se mehnga shauq hai.", "Being average is the most expensive hobby."],
    ["Bhook rakho. Pet bhara closer kisi kaam ka nahi.", "Stay hungry. A full closer is useless."],
    ["Tumhara competition abhi dial kar raha hai.", "Your competition is dialing right now."],
    ["Rona hai to jeet ke rona.", "If you must cry, cry after you win."],
    ["Naam banao ya naam sunte raho.", "Make a name, or keep hearing other people's."],
    ["Hosla toot jaye, usool nahi.", "Lose your mood, never your standards."],
    ["Waqt sab ko milta hai, jigra kisi kisi ko.", "Everyone gets time. Few have the guts."],
    ["Khamoshi se neeche gire the, shor se uthna.", "You fell quietly. Rise loud."],
    ["Agli call pe apni taqdeer uthao.", "Pick up your future on the next call."],
    ["Kal ka tum, aaj ke tum se jalna chahiye.", "Make yesterday's you jealous."],
    ["Zero se start karna sharam nahi, zero pe rukna hai.", "Starting at zero is fine. Staying there isn't."],
    ["Phone uthao, bahane nahi.", "Pick up the phone, not excuses."],
    ["Chai thandi ho gayi, tum bhi?", "Your tea went cold. Did you too?"],
    ["Itni khamoshi? Office hai ya qabristan?", "So quiet. Is this an office or a graveyard?"],
    ["Sale khud chal ke nahi aaye gi, hero.", "The sale won't walk to you, hero."],
    ["Ek \"no\" pe ro diye? Agla number milao.", "One \"no\" and you're crying? Next number."],
    ["Seedhe baitho. Closer lago, customer nahi.", "Sit up. Look like a closer, not a customer."],
    ["Mujhe ghoorna band karo, dial karo.", "Stop staring at me and dial."],
    ["Script yaad hai ya woh bhi main bolun?", "Know your script, or should I say that too?"],
    ["Neend aa rahi hai? Commission bhi so raha hai.", "Sleepy? So is your commission."],
    ["Tum se tez to meri dadi dial karti hai.", "My grandma dials faster than you."],
    ["Target dekh ke dar gaye?", "Did the target scare you?"],
    ["Bohat aaram ho gaya, nawab sahib.", "Enough rest, your highness."],
    ["Kal karoon ga? Kal bhi yehi bola tha.", "\"I'll do it tomorrow\"? You said that yesterday."],
    ["Awaaz mein jaan daalo, robot ho kya?", "Put some life in that voice. Are you a robot?"],
    ["Customer ko bolne do, tum radio nahi ho.", "Let the customer talk. You're not a radio."],
    ["Phone kaat'ta nahi hai, uthao.", "The phone doesn't bite. Pick it up."],
    ["Leaderboard pe naam hai ya chhutti pe ho?", "Is your name on the board, or are you on holiday?"],
    ["Mood nahi hai? Bills ka mood hamesha hota hai.", "Not in the mood? Your bills always are."],
    ["Itna sochtay ho, kabhi close bhi karo.", "So much thinking. Try closing sometime."],
    ["Talent hai, bas susti us se zyada hai.", "You've got talent. You've got more laziness."],
    ["Scroll band, dial shuru.", "Stop scrolling. Start dialing."],
    ["Haar maan li? Itna sasta tha hosla?", "Giving up? Was your courage that cheap?"],
    ["Mujhe impress karo. Abhi tak to nahi hue.", "Impress me. You haven't yet."],
    ["Dosray PC wale tum pe hans rahe hain.", "The other PCs are laughing at you."],
    ["Chalo, dikhao kya ho. Ya bas baatein?", "Show me what you've got. Or is it all talk?"],
    ["Sale lao, phir attitude dikhana.", "Bring a sale, then show attitude."],
    ["Break khatam. Tha hi kis baat ka?", "Break's over. What was it even for?"],
    ["Tum kar saktay ho, isi liye to gussa aata hai.", "You can do this. That's why I'm mad."],
    ["Main sakht hoon, kyun ke tum behtar ho.", "I'm hard on you because you're better than this."],
    ["Uff, itna slow? Internet hai ya tum?", "Ugh, so slow. Is it the internet or you?"]
  ];
  // She drops by, says one thing and goes. These are the seconds until she's back, one after the other, then from the start again.
  const GAPS = [30, 60, 5, 45, 90, 20, 60, 10];
  const STAY_MS = 14000, READ_MS = 11000;
  const SHOUT = ["BEBO SAYS DIAL!", "SALE KAR BC!", "KEEP DIALING!", "NO EXCUSES!", "WAKE UP!", "NEXT CALL. NOW!", "RING THAT BELL!", "CLOSE IT!", "STOP SCROLLING!", "UTHO! DIAL KARO!"];
  const TAP = ["Bebo ka dil mehnga hai. Sale lao.", "Haan, main Bebo. Ab dial karo!", "Bsdk, kitni sales hain?", "Gaari nahi leni tu ne, loru?", "Haath hatao, phone uthao.", "Aww, cute. Ab kaam karo.", "Dil chahiye? Pehle sale lao.", "Kiss? Close first, then we'll talk.", "Flirting won't pay your bills.", "Really? Me instead of the customer?", "Ugh, fine. One heart. Now dial.", "Bas? Itni himmat calls mein bhi dikhao."];
  const SALE = ["Bebo impress ho gayi! Yeh lo dil.", "Finally! Main to so gayi thi.", "SALE! Okay... thora impress hui.", "Oh, so you CAN close. Again!", "Not bad. Ab nakhray mat karna, next!", "Haan haan, zabardast. Ek aur lao!"];
  const SPAM = ["Click nahi, sale kar bc!", "Click click click... dial kab karoge?", "Do I look like a phone? Dial!", "Itne calls kiye hotay to ameer hotay."];
  const $ = (id) => document.getElementById(id);
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const rnd = (a, b) => a + Math.random() * (b - a);
  let on = true, last = "", faceT, sayT, walkT, taps = [], holdTill = 0, deck = [];
  try { on = localStorage.getItem("shd-mira") !== "off"; } catch { /* ignore */ }

  const box = document.createElement("div"); box.className = "mira"; box.hidden = true;
  const bubble = document.createElement("div"); bubble.className = "mira-say"; bubble.hidden = true;
  const girl = document.createElement("button"); girl.type = "button"; girl.className = "mira-girl"; girl.tabIndex = -1; girl.setAttribute("aria-label", "Bebo"); girl.innerHTML = '<span class="mira-pic">' + ["l", "r", "body"].map((n) => `<img class="b-${n}" src="bebo-${n}.webp?v=1.12.7" alt="" draggable="false">`).join("") + "</span>";
  const shout = document.createElement("div"); shout.className = "mira-shout"; shout.hidden = true; shout.setAttribute("aria-hidden", "true");
  box.append(girl, bubble, shout); document.body.append(box);

  // ---------- where she is ----------
  const RATIO = 480 / 915;
  const busy = () => !$("btnPause").hidden || ["dialing", "live"].includes($("statusBox").dataset.state) || !$("cCallBtns").hidden;
  let x = 0, y = 0, h = 0, zone = "";
  // The strip of floor she may use now: left, right, the floor and her height.
  function floor() {
    const W = innerWidth, H = innerHeight, side = document.querySelector(".side").getBoundingClientRect(), phone = document.querySelector(".phone").getBoundingClientRect();
    if (busy() || calm.matches) {
      const foot = document.querySelector(".side-foot").getBoundingClientRect();
      if (side.width > 150) return { zone: "menu", l: side.left + 4, r: side.right - 4, floor: foot.top, h: Math.max(150, Math.min(220, foot.top * .37)) };
      return { zone: "corner", l: W - 92, r: W - 4, floor: H - 2, h: 150 }; // small menu: the corner under the Zoom panel
    }
    const right = phone.left > side.right + 200 ? phone.left - 8 : W - 8; // the Zoom panel stays free
    return { zone: "page", l: 8, r: right, floor: H - 2, h: Math.max(190, Math.min(280, H * .32)) };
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
    bubble.style.left = left - x + "px"; bubble.style.setProperty("--tip", x + w * .55 - left + "px");
  }
  let restT = 0;
  function move(now) {
    if (!on || document.body.classList.contains("signed-out")) { box.hidden = true; return; }
    const f = floor(), first = box.hidden; box.hidden = false;
    const changed = f.zone !== zone || Math.abs(f.h - h) > 1 || Math.abs(f.floor - f.h - y) > 1;
    if (changed || first) {
      const jump = zone && f.zone !== zone; zone = f.zone; shout.hidden = true; h = f.h; box.style.height = h + "px"; box.style.width = h * RATIO + "px";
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
  const MOODS = ["happy", "wink", "jump", "point", "spin", "pump"];
  function face(cls, ms) { girl.classList.remove(...MOODS); void girl.offsetWidth; girl.classList.add(...cls); clearTimeout(faceT); faceT = setTimeout(() => girl.classList.remove(...MOODS), ms); }
  // Big glowing words beside her. Only while she walks the page, never next to a customer's details during a call.
  let shoutT;
  function yell(text) {
    if (zone !== "page") return;
    const w = h * RATIO, right = x + w / 2 < innerWidth / 2;
    shout.textContent = ""; for (const word of text.split(" ")) shout.append(Object.assign(document.createElement("b"), { textContent: word }), " ");
    shout.className = "mira-shout " + (right ? "to-right" : "to-left"); shout.hidden = false; clearTimeout(shoutT); shoutT = setTimeout(() => { shout.hidden = true; }, 3400);
  }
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
    stay(9000); const now = Date.now(); taps = taps.filter((t) => now - t < 4000); taps.push(now);
    if (taps.length >= 7) { taps = []; face(["happy", "spin"], 3000); burst(30, ["heart", "star"], true); say(pick(SPAM), 3500); return; }
    const line = pick(TAP), kiss = /kiss/i.test(line) || Math.random() < .25;
    face(kiss ? ["wink"] : ["happy", pick(["jump", "spin", "pump"])], 2200); burst(kiss ? 8 : 14, Math.random() < .3 ? ["heart", "star"] : ["heart"]); say(line, 3500);
  });
  window.addEventListener("shd-sale", () => { if (!on) return; come(true); face(["happy", "jump", "pump"], 4500); yell(pick(["SALE!", "KA-CHING!", "CLOSED IT!"])); burst(48, ["heart", "bit", "star", "bit"], true); say(pick(SALE), 6000); });
  let visitT, gap = 0;
  function come(quiet) {
    clearTimeout(visitT); if (!on) return;
    if (document.hidden) { visitT = setTimeout(come, 3000); return; } // wait until somebody is looking
    box.classList.remove("away"); stay(quiet ? 7000 : STAY_MS);
    if (!quiet) setTimeout(() => { if (on && !box.classList.contains("away") && Date.now() > holdTill) quote(); }, 700);
  }
  function stay(ms) { clearTimeout(visitT); visitT = setTimeout(leave, ms); }
  function leave() {
    if (Date.now() < holdTill) { stay(holdTill - Date.now() + 500); return; }
    box.classList.add("away"); bubble.hidden = shout.hidden = true;
    visitT = setTimeout(come, GAPS[gap++ % GAPS.length] * 1000);
  }
  function quote() {
    if (!deck.length) deck = QUOTES.map((q) => [Math.random(), q]).sort((a, b) => a[0] - b[0]).map((e) => e[1]); // all of them once, then shuffle again
    const [ur, en] = deck.pop(); say(ur, READ_MS, en);
    const m = pick(["wink", "point", "pump"]); face([m], m === "pump" ? 2600 : 1600);
    if (m === "pump") { yell(pick(SHOUT)); burst(6, ["star"]); }
  }

  const btn = $("btnMira"), label = $("miraState");
  const sync = () => { label.textContent = on ? "On" : "Off"; btn.setAttribute("aria-pressed", String(on)); };
  btn.addEventListener("click", () => { on = !on; try { localStorage.setItem("shd-mira", on ? "on" : "off"); } catch { /* ignore */ } sync(); move(Date.now()); clearTimeout(visitT); if (on) { come(true); face(["wink"], 2000); say("Bebo is back. Miss kiya? Ab dial karo.", 3500); } });
  sync(); move(Date.now()); come();
})();
