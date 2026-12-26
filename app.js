"use strict";
// Render imports into a detached play area so even a failed render is reversible.
let staging = null;
const $ = (id) =>
    staging ? staging.querySelector("#" + id) : document.getElementById(id),
  fmt = (n) => n.toLocaleString("el-GR") + " δρχ.",
  esc = (s) =>
    String(s).replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
const PC = ["#ffcf55", "#49cde4", "#f167a7", "#a4da71", "#f68e60", "#bd9aff"];
const KEY = "dytikopoly.save.v01";
let game = null,
  selected = 1;
const playTemplate = $("play").cloneNode(true);
const valid = DYT_SAVE.valid;
let hasCache = false;
let lastPointer = null;
let keyboardMode = false;

// Replacing a button can reset the browser click counter. Remember the
// pointer location too, including a bid submitted by a newly rendered form.
document.addEventListener(
  "keydown",
  (event) => {
    keyboardMode = true;
    if (event.key === "Enter" || event.key === " ") {
      if (event.repeat && event.target.closest("button, .auctionform"))
        event.preventDefault();
    }
  },
  true,
);
document.addEventListener(
  "pointerdown",
  () => {
    keyboardMode = false;
  },
  true,
);
document.addEventListener(
  "input",
  () => {
    lastPointer = null;
  },
  true,
);
document.addEventListener(
  "click",
  (event) => {
    if (!event.detail) return; // Keyboard, assistive controls and programmatic clicks.
    const button = event.target.closest("button");
    if (!button) return;
    const now = event.timeStamp;
    const near =
      lastPointer &&
      Math.hypot(
        event.clientX - lastPointer.x,
        event.clientY - lastPointer.y,
      ) <= 10;
    if (near && (now - lastPointer.time < 450 || event.detail > 1)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      lastPointer.time = now;
      return;
    }
    lastPointer = button.closest(
      "#actions,.asset,#agree,#start,#resume,#returnGame,#new",
    )
      ? { x: event.clientX, y: event.clientY, time: now }
      : null;
  },
  true,
);

function focusOn(el) {
  if (el) el.focus({ preventScroll: !keyboardMode });
}
function focusAction() {
  const controls = $("actions");
  const field = controls.querySelector(".auctionform input:not(:disabled)");
  focusOn(
    field ||
      controls.querySelector("button.primary:enabled") ||
      controls.querySelector("button:enabled"),
  );
  if (field && keyboardMode) field.select();
}
function avatar(p, i) {
  return `<img class="avatar" style="--owner:${PC[i]}" src="assets/tokens/${p.token}.webp" alt="${esc(TOKENS[p.token])}">`;
}
function coords(id) {
  const a = 1.4,
    b = 14.9,
    c = 85.1,
    d = 98.6,
    w = (c - b) / 9;
  let x, y, ww, hh;
  if (id === 1) {
    x = c;
    y = c;
    ww = hh = d - c;
  } else if (id === 11) {
    x = a;
    y = c;
    ww = hh = b - a;
  } else if (id === 21) {
    x = a;
    y = a;
    ww = hh = b - a;
  } else if (id === 31) {
    x = c;
    y = a;
    ww = hh = d - c;
  } else if (id < 11) {
    x = c - (id - 1) * w;
    y = c;
    ww = w;
    hh = d - c;
  } else if (id < 21) {
    x = a;
    y = c - (id - 11) * w;
    ww = b - a;
    hh = w;
  } else if (id < 31) {
    x = b + (id - 22) * w;
    y = a;
    ww = w;
    hh = b - a;
  } else {
    x = c;
    y = b + (id - 32) * w;
    ww = d - c;
    hh = w;
  }
  return { x, y, w: ww, h: hh };
}
function setUp() {
  const old = [...$("playerset").children].map((el) => [
    el.querySelector("input").value,
    el.querySelector("select").value,
  ]);
  $("playerset").replaceChildren();
  for (let i = 0; i < Number($("count").value); i++) {
    let row = document.createElement("div");
    row.className = "setuprow";
    row.innerHTML = `<span class="num">${i + 1}</span><input aria-label="Όνομα παίκτη ${i + 1}" maxlength="28" value="${esc(old[i]?.[0] || "Παίκτης " + (i + 1))}"><select aria-label="Πιόνι παίκτη ${i + 1}">${TOKENS.map((n, j) => `<option value="${j}">${n}</option>`).join("")}</select>`;
    row.querySelector("select").value = old[i]?.[1] ?? i;
    $("playerset").append(row);
  }
}
function storageNotice(message = "") {
  const warning = $("storageWarning");
  warning.textContent = message;
  warning.hidden = !message;
  $("saveStatus").hidden = !game || !!message;
  $("saveStatus").textContent = message ? "" : "✓ Αυτόματη αποθήκευση";
}
function unavailableStorage() {
  storageNotice(
    "Η αυτόματη αποθήκευση δεν λειτουργεί. Πάτησε «Αποθήκευση» για αντίγραφο JSON πριν κλείσεις το παιχνίδι.",
  );
}
function cache() {
  if (!game) return;
  try {
    const raw = JSON.stringify(game.s);
    localStorage.setItem(KEY, raw);
    if (localStorage.getItem(KEY) !== raw) throw Error();
    hasCache = true;
    storageNotice();
  } catch {
    unavailableStorage();
  }
}
function refreshResume() {
  $("resume").hidden = true;
  try {
    const raw = localStorage.getItem(KEY);
    hasCache = raw !== null;
    if (!hasCache) return;
    try {
      DYT_SAVE.prepare(JSON.parse(raw));
      $("resume").hidden = false;
    } catch (error) {
      storageNotice(
        "Δεν ανοίγει η τελευταία αυτόματη αποθήκευση. " +
          (error instanceof SyntaxError
            ? "Το αρχείο δεν είναι έγκυρο."
            : error.message) +
          " Αν έχεις αντίγραφο JSON, επίλεξε «Φόρτωση».",
      );
    }
  } catch {
    unavailableStorage();
  }
}
function openState(s, confirmReplace = false) {
  const clean = DYT_SAVE.prepare(s);
  if (
    confirmReplace &&
    (game || hasCache) &&
    !confirm(
      "Να αντικατασταθεί η τρέχουσα παρτίδα και η αυτόματη αποθήκευση με το αρχείο;",
    )
  )
    return;
  const candidate = new Game(clean.players);
  candidate.s = structuredClone(clean);
  activate(candidate);
}
function activate(candidate) {
  const prior = game,
    oldSelection = selected,
    currentView = $("play");
  const next = playTemplate.cloneNode(true);
  try {
    staging = next;
    game = candidate;
    selected = candidate.p.pos;
    render();
    $("zoom").onclick = zoomBoard;
    $("screen").onclick = toggleScreen;
    next.hidden = false;
    currentView.replaceWith(next);
  } catch (e) {
    game = prior;
    selected = oldSelection;
    throw e;
  } finally {
    staging = null;
  }
  refreshScreenButton();
  $("setup").hidden = true;
  $("returnPanel").hidden = true;
  $("new").disabled = false;
  $("save").disabled = false;
  cache();
  window.scrollTo(0, 0);
  focusAction();
}
function show() {
  activate(game);
}
function act(fn) {
  const previous = structuredClone(game.s),
    oldSelection = selected;
  try {
    fn();
    selected = game.p.pos;
    DYT_SAVE.prepare(game.s);
    render();
  } catch (e) {
    game.s = previous;
    selected = oldSelection;
    render();
    alert("Η ενέργεια ακυρώθηκε. " + e.message);
    return;
  }
  cache();
  if (!$("modal").open) focusAction();
}
function makeBtn(label, handler, primary = false, disabled = false) {
  let b = document.createElement("button");
  b.textContent = label;
  b.className = primary ? "primary" : "";
  b.disabled = disabled;
  b.onclick = handler;
  $("actions").append(b);
  return b;
}
function render() {
  const s = game.s,
    p = s.players[game.actor],
    t = BOARD[p.pos - 1];
  $("round").textContent = "Γύρος " + s.round;
  $("playercount").textContent =
    s.players.filter((q) => !q.out).length + " στο παιχνίδι";
  $("active").innerHTML =
    `<div class="activewho">${avatar(p, game.actor)}<div><b>${esc(p.name)}</b><small>${esc(t.name)} · Νο ${t.id}${p.jail ? " · Φυλακή" : ""}</small></div><div class="balance">${fmt(p.cash)}</div></div>`;
  $("dice").innerHTML = s.dice
    .map(
      (x) =>
        `<span aria-label="${x}">${["–", "⚀", "⚁", "⚂", "⚃", "⚄", "⚅"][x] || "–"}</span>`,
    )
    .join("");
  const service = $("utilityRoll");
  service.hidden = !s.utilityDice;
  service.textContent = "";
  if (s.utilityDice) {
    const [a, b] = s.utilityDice;
    service.textContent =
      "Ζαριά υπηρεσίας · (" + a + " + " + b + ") × 100 = " + fmt((a + b) * 100);
  }
  $("notice").textContent = s.notice;
  $("actions").replaceChildren();
  if (s.phase === "roll") {
    if (p.jail) {
      makeBtn(
        "Πλήρωσε 500 δρχ. για έξοδο",
        () => act(() => game.leaveJail()),
        false,
        p.cash < 500,
      );
      if (p.free.length)
        makeBtn("Χρήση κάρτας δωρεάν εξόδου", () =>
          act(() => game.leaveJail(true)),
        );
    }
    makeBtn(
      p.jail ? "Ρίξε για διπλές" : "Ρίξε τα ζάρια",
      () => act(() => game.roll()),
      true,
    );
  }
  if (s.phase === "buy") {
    makeBtn(
      "Αγορά · " + fmt(t.price),
      () => act(() => game.buy()),
      true,
      p.cash < t.price,
    );
    makeBtn("Δημοπρασία", () => act(() => game.auction()));
  }
  if (s.phase === "end")
    makeBtn(
      s.extra ? "Συνέχεια — διπλές!" : "Τέλος σειράς →",
      () => act(() => game.end()),
      true,
    );
  if (s.phase === "card") {
    let c = s.card,
      deck = c.deck === "apofasi" ? APOFASI : ENTOLI,
      card = deck[c.index],
      box = document.createElement("div");
    box.className = "cardtext";
    box.innerHTML = `<img class="cardart" src="assets/${c.deck}.webp" alt="${c.deck === "apofasi" ? "Απόφαση" : "Εντολή"}"><div>${esc(card[0])}</div><p>${esc(card[1])}</p>`;
    $("actions").append(box);
    makeBtn("Εκτέλεση κάρτας", () => act(() => game.resolveCard()), true);
  }
  if (s.phase === "auction") {
    let a = s.auction,
      b = s.players[a.bidder],
      div = document.createElement("div");
    div.className = "cardtext";
    div.innerHTML = `<div>Δημοπρασία: ${esc(BOARD[a.id - 1].name)}</div><p>Προσφορά: ${fmt(a.bid)}</p><small>Σειρά: ${esc(b.name)} · ${fmt(b.cash)}</small>`;
    $("actions").append(div);
    let form = document.createElement("form");
    form.className = "auctionform";
    let min = a.bid + 5;
    form.innerHTML = `<input aria-label="Ποσό προσφοράς" type="number" step="5" min="${min}" max="${b.cash}" value="${min}" ${b.cash < min ? "disabled" : ""} required><button type="submit" ${b.cash < min ? "disabled" : ""}>Προσφορά</button>`;
    form.onsubmit = (e) => {
      e.preventDefault();
      act(() => game.bid(Number(form.querySelector("input").value)));
    };
    $("actions").append(form);
    makeBtn("Πάσο", () => act(() => game.pass()));
  }
  if (["roll", "end", "buy", "debt"].includes(s.phase))
    makeBtn("Διαχείριση περιουσίας", portfolio, s.phase === "debt");
  if (["roll", "end"].includes(s.phase)) makeBtn("Ανταλλαγή", exchange);
  if (
    s.phase === "debt" &&
    !BOARD.some((t) => Object.keys(game.options(t.id)).length)
  )
    makeBtn(
      "Δήλωση χρεοκοπίας",
      () => {
        if (confirm("Οριστική αποχώρηση για " + s.players[s.debt].name + ";"))
          act(() => game.bankrupt());
      },
      true,
    );
  if (s.phase === "won") makeBtn("Νέα παρτίδα", newGame, true);
  $("roster").innerHTML = s.players
    .map(
      (q, i) =>
        `<div class="rowplayer">${avatar(q, i)}<div class="pname"><b>${esc(q.name) + (q.out ? " · Εκτός" : "")}</b><br><small>${Object.values(s.owners).filter((v) => v === i).length} ιδιοκτησίες${q.jail ? " · Φυλακή" : ""}${q.free.length ? " · " + q.free.length + " κάρτα εξόδου" : ""}</small></div><div class="balance">${fmt(q.cash)}</div></div>`,
    )
    .join("");
  $("logs").innerHTML = s.logs.map((l) => `<li>${esc(l)}</li>`).join("");
  renderBoard();
  detail();
}
function renderBoard() {
  const s = game.s;
  $("tiles").replaceChildren();
  for (const t of BOARD) {
    let c = coords(t.id),
      b = document.createElement("button");
    b.className = "tile" + (selected === t.id ? " selected" : "");
    b.style.cssText = `left:${c.x}%;top:${c.y}%;width:${c.w}%;height:${c.h}%`;
    b.title = `${t.id} · ${t.name}${t.price ? " · " + fmt(t.price) : ""}`;
    b.setAttribute("aria-label", b.title);
    if (s.owners[t.id] !== undefined)
      b.innerHTML = `<span class="owned" style="--owner:${PC[s.owners[t.id]]}"></span>`;
    if (s.mort[t.id] || s.levels[t.id])
      b.innerHTML +=
        '<em class="badge">' +
        (s.mort[t.id]
          ? "Υ"
          : s.levels[t.id] === 5
            ? "Ξ"
            : "⌂" + s.levels[t.id]) +
        "</em>";
    b.setAttribute("aria-pressed", String(selected === t.id));
    b.onclick = () => {
      selected = t.id;
      const prev = $("tiles").querySelector(".selected");
      prev?.classList.remove("selected");
      prev?.setAttribute("aria-pressed", "false");
      b.classList.add("selected");
      b.setAttribute("aria-pressed", "true");
      detail();
    };
    b.onkeydown = (event) => {
      const delta = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[
        event.key
      ];
      if (!delta) return;
      event.preventDefault();
      $("tiles").children[
        (t.id - 1 + delta + BOARD.length) % BOARD.length
      ].focus();
    };
    $("tiles").append(b);
  }
  $("pieces").replaceChildren();
  s.players.forEach((p, i) => {
    if (p.out) return;
    let c = coords(p.pos),
      same = s.players
        .map((q, j) => (q.pos === p.pos && !q.out ? j : -1))
        .filter((j) => j >= 0),
      k = same.indexOf(i),
      cols = Math.min(3, same.length),
      rows = Math.ceil(same.length / cols),
      dx = ((k % cols) - (cols - 1) / 2) * Math.min(c.w / cols, 3.8),
      dy = (Math.floor(k / cols) - (rows - 1) / 2) * Math.min(c.h / rows, 3.8);
    let el = document.createElement("div");
    el.className = "piece" + (i === s.turn ? " turn" : "");
    el.style.cssText = `left:${c.x + c.w / 2 + dx}%;top:${c.y + c.h / 2 + dy}%;--owner:${PC[i]};width:${same.length > 2 ? Math.min(3.1, (c.w / cols) * 0.85) : 3.9}%`;
    el.innerHTML = `<img src="assets/tokens/${p.token}.webp" alt="${esc(p.name)}">`;
    $("pieces").append(el);
  });
}
function detail() {
  let t = BOARD[selected - 1],
    s = game.s,
    owner = s.owners[t.id],
    h = `<div class="prophead" style="--owner:${t.type === "property" ? COLORS[t.group] : "#c5aa70"}">${t.id} · ${esc(t.name)}</div>`;
  let row = (a, b) =>
    `<div class="datarow"><span>${a}</span><span>${b}</span></div>`;
  if (purchasable(t)) {
    if (owner !== undefined) h += row("Κατάσταση", statusText(t.id));
    h +=
      row(
        "Ιδιοκτήτης",
        owner === undefined ? "Τράπεζα" : esc(s.players[owner].name),
      ) + row("Τιμή αγοράς", fmt(t.price));
    if (t.type === "property") {
      h +=
        row("Βασικό ενοίκιο", fmt(t.rents[0])) +
        row("Πλήρης ομάδα", fmt(t.rents[0] * 2));
      h += `<details style="margin-top:8px"><summary>Ενοίκια με κτίσματα</summary>${t.rents
        .slice(1)
        .map((v, i) => row(i === 4 ? "Ξενοδοχείο" : `${i + 1} σπίτια`, fmt(v)))
        .join(
          "",
        )}${row("Κόστος σπιτιού", fmt(t.house))}${row("Υποθήκη", fmt(t.mortgage))}</details>`;
    } else if (t.type === "bus") {
      [250, 500, 1000, 2000].forEach(
        (v, i) => (h += row(`${i + 1} γραμμές`, fmt(v))),
      );
    } else
      h +=
        row("Μία υπηρεσία", "Ζαριά × 40") + row("Δύο υπηρεσίες", "Ζαριά × 100");
  } else if (t.type === "tax") h += row("Πρόστιμο", fmt(t.price));
  else
    h += `<p class="fine">${{ start: "Πέρασμα ή άφιξη: +2.000 δρχ.", jail: "Απλή επίσκεψη ή κράτηση.", parking: "Χωρίς χρηματικό έπαθλο.", gotojail: "Άμεση μετακίνηση στη φυλακή.", apofasi: "Τράβηξε μια κάρτα Απόφαση.", entoli: "Τράβηξε μια κάρτα Εντολή." }[t.type] || ""}</p>`;
  $("detail").innerHTML = h;
}
function newGame() {
  if (!game || !$("setup").hidden) return;
  $("new").disabled = true;
  $("play").hidden = true;
  $("setup").hidden = false;
  $("setupError").textContent = "";
  $("resume").hidden = true;
  $("returnPanel").hidden = false;
  window.scrollTo(0, 0);
  focusOn($("returnGame"));
}
$("returnGame").onclick = () => {
  if (!game) return;
  $("setup").hidden = true;
  $("play").hidden = false;
  $("returnPanel").hidden = true;
  $("new").disabled = false;
  window.scrollTo(0, 0);
  focusAction();
};
$("count").onchange = setUp;
$("start").onclick = () => {
  let ps = [...$("playerset").children].map((r) => ({
    name: r.querySelector("input").value.trim(),
    token: Number(r.querySelector("select").value),
  }));
  if (
    ps.some((p) => !p.name) ||
    new Set(ps.map((p) => p.token)).size !== ps.length
  ) {
    $("setupError").textContent =
      "Συμπλήρωσε όλα τα ονόματα και διάλεξε διαφορετικό πιόνι για κάθε παίκτη.";
    return;
  }
  $("setupError").textContent = "";
  if (
    (game || hasCache) &&
    !confirm(
      "Να ξεκινήσει νέα παρτίδα; Θα αντικατασταθεί η προηγούμενη. Αν χρειάζεσαι αντίγραφο, πάτησε Ακύρωση και μετά «Αποθήκευση» στην παρτίδα σου.",
    )
  )
    return;
  try {
    activate(new Game(ps));
  } catch (e) {
    $("setupError").textContent = "Η έναρξη απέτυχε. " + e.message;
  }
};
$("new").onclick = newGame;
$("resume").onclick = () => {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === null) {
      refreshResume();
      return;
    }
    openState(JSON.parse(raw));
  } catch (e) {
    alert(e.message);
  }
};
$("save").onclick = () => {
  if (!game) return;
  let a = document.createElement("a"),
    url = URL.createObjectURL(
      new Blob([JSON.stringify(game.s, null, 2)], { type: "application/json" }),
    );
  a.href = url;
  a.download = "DYTIKOPOLY-save.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
$("load").onclick = () => $("file").click();
$("file").onchange = async () => {
  try {
    if ($("file").files[0]) {
      const file = $("file").files[0];
      if (file.size > 2 * 1024 * 1024)
        throw Error("Το αρχείο υπερβαίνει τα 2 MB.");
      openState(JSON.parse(await file.text()), true);
    }
  } catch (e) {
    alert(
      "Αποτυχία φόρτωσης. " +
        (e instanceof SyntaxError ? "Μη έγκυρο αρχείο JSON." : e.message) +
        " Η παρτίδα σου δεν άλλαξε.",
    );
  } finally {
    $("file").value = "";
  }
};
let opener = null;
function openDialog() {
  const dialog = $("modal");
  $("modalcontent").querySelector("h2").id = "modalHeading";
  if (dialog.open) return;
  opener = document.activeElement;
  dialog.showModal();
  dialog.scrollTop = 0;
}
$("modal").addEventListener("close", () => {
  if ($("modal").open) return;
  $("modal").classList.remove("wide");
  $("modalcontent").replaceChildren();
  if (opener?.isConnected && !opener.disabled && opener !== document.body)
    focusOn(opener);
  else if (!$("play").hidden) focusAction();
  else focusOn($("rules"));
  opener = null;
});
function refreshScreenButton() {
  const button = $("screen");
  if (!button) return;
  button.hidden = !document.fullscreenEnabled;
  button.textContent = document.fullscreenElement ? "Σε παράθυρο" : "Πλήρης οθόνη";
}
async function toggleScreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    alert("Η πλήρης οθόνη δεν είναι διαθέσιμη. Σε υπολογιστή δοκίμασε το πλήκτρο F11.");
  }
  refreshScreenButton();
}
document.addEventListener("fullscreenchange", refreshScreenButton);

function community() {
  const issues = "https://github.com/DimitrisLai/DYTIKOPOLY/issues/new?template=";
  $("modalcontent").innerHTML = `
    <h2>Η Θεσσαλονίκη του ’90 στο ταμπλό</h2>
    <p>Η έκδοση 0.99 παίζεται από την αρχή έως τη νίκη. Για την 1.0 μάς λείπουν τέσσερις φωτογραφίες. Οι αντίστοιχες θέσεις λειτουργούν κανονικά.</p>
    <ul class="missing">${[20, 24, 25, 32].map(id =>
      `<li><b>${id}</b> ${esc(BOARD[id - 1].name)}</li>`).join("")}</ul>
    <p>Αναζητούμε μόνο φωτογραφίες τραβηγμένες από το <strong>1990 έως και το 1999</strong>. Γράψε πού και περίπου πότε τραβήχτηκαν. Στείλε δική σου φωτογραφία ή μία για την οποία έχεις άδεια δημοσίευσης στο παιχνίδι.</p>
    <p><a href="${issues}fotografia.yml" target="_blank" rel="noopener noreferrer">Πρότεινε φωτογραφία στο GitHub ↗</a></p>
    <h3>Κάτι δεν λειτούργησε;</h3>
    <p>Πες μας τι έκανες, τι περίμενες και τι συνέβη. Γράψε επίσης πόσοι παίζατε και ποιο πρόγραμμα περιήγησης χρησιμοποιούσες.</p>
    <p><a href="${issues}provlima.yml" target="_blank" rel="noopener noreferrer">Ανάφερε πρόβλημα στο GitHub ↗</a></p>
    <p class="fine">Οι δύο σύνδεσμοι χρειάζονται σύνδεση στο διαδίκτυο. Οι αναρτήσεις είναι δημόσιες. Απόφυγε προσωπικά στοιχεία. Το παιχνίδι δεν στέλνει τίποτα αυτόματα.</p>`;
  openDialog();
}
$("feedback").onclick = community;
$("photoInfo").onclick = community;

function zoomBoard() {
  const d = $("modal"),
    m = $("modalcontent");
  d.classList.add("wide");
  m.innerHTML = `
    <h2>Ταμπλό</h2>
    <div class="zoomtools">
      <button id="zoomOut" aria-label="Σμίκρυνση">−</button>
      <output id="scale"></output>
      <button id="zoomIn" aria-label="Μεγαλύτερη κλίμακα">+</button>
      <button id="zoomHere">Επιλεγμένη θέση</button>
      <span id="zoomHint">Σύρε το ταμπλό ή χρησιμοποίησε τα βέλη και τα πλήκτρα + και −.</span>
    </div>
    <div tabindex="0" role="region" aria-label="Μεγεθυμένο ταμπλό" aria-describedby="zoomHint" id="pan">
      <div id="map"><img class="zoomimg" src="assets/board.webp" alt="Ταμπλό υψηλής ανάλυσης" draggable="false"></div>
    </div>`;
  const pane = $("pan"),
    map = $("map");
  // Same positions as the live board, without duplicate ids or interactive tiles.
  for (const item of document.querySelectorAll("#tiles .tile,#pieces .piece")) {
    const overlay = document.createElement("div");
    overlay.className = item.className;
    overlay.style.cssText = item.style.cssText;
    overlay.setAttribute("aria-hidden", "true");
    for (const child of item.children) overlay.append(child.cloneNode(true));
    map.append(overlay);
  }
  openDialog();
  const base = $("board").getBoundingClientRect().width;
  let scale = 2;
  const tile = coords(selected);
  function centre(
    x = tile.x / 100 + tile.w / 200,
    y = tile.y / 100 + tile.h / 200,
  ) {
    pane.scrollTo(
      x * map.clientWidth - pane.clientWidth / 2,
      y * map.clientHeight - pane.clientHeight / 2,
    );
  }
  function resizeBy(delta) {
    const x = (pane.scrollLeft + pane.clientWidth / 2) / map.clientWidth;
    const y = (pane.scrollTop + pane.clientHeight / 2) / map.clientHeight;
    scale = Math.max(1.25, Math.min(6, scale + delta));
    map.style.width = Math.round(base * scale) + "px";
    $("scale").textContent = Math.round(100 * scale) + "%";
    $("zoomIn").disabled = scale >= 6;
    $("zoomOut").disabled = scale <= 1.25;
    if (delta) centre(x, y);
    else centre();
    if (document.activeElement === document.body) focusOn(pane);
  }
  $("zoomIn").onclick = () => resizeBy(0.25);
  $("zoomOut").onclick = () => resizeBy(-0.25);
  $("zoomHere").onclick = () => {
    centre();
    focusOn(pane);
  };
  pane.onkeydown = (event) => {
    const vectors = {
      ArrowLeft: [-90, 0],
      ArrowRight: [90, 0],
      ArrowUp: [0, -90],
      ArrowDown: [0, 90],
    };
    if (vectors[event.key]) pane.scrollBy(...vectors[event.key]);
    else if (
      !event.ctrlKey &&
      !event.metaKey &&
      ["+", "=", "-"].includes(event.key)
    )
      resizeBy(event.key === "-" ? -0.25 : 0.25);
    else return;
    event.preventDefault();
  };
  let drag = null;
  map.onpointerdown = (e) => {
    if (e.button !== 0 || e.pointerType === "touch") return;
    focusOn(pane);
    map.setPointerCapture(e.pointerId);
    drag = { x: e.clientX + pane.scrollLeft, y: e.clientY + pane.scrollTop };
  };
  map.onpointermove = (e) => {
    if (drag) pane.scrollTo(drag.x - e.clientX, drag.y - e.clientY);
  };
  map.onlostpointercapture = () => {
    drag = null;
  };
  resizeBy(0);
  focusOn(pane);
}
$("close").onclick = () => $("modal").close();
$("rules").onclick = () => {
  $("modalcontent").innerHTML =
    "<h2>Κανόνες &amp; όρια</h2><p>2–6 παίκτες στον ίδιο υπολογιστή. Αρχικό κεφάλαιο 15.000 δρχ., πέρασμα από Βαρδάρι 2.000 δρχ. Με διπλές ξαναρίχνεις, με τρεις συνεχόμενες διπλές πηγαίνεις φυλακή. Οι διπλές που σε βγάζουν από τη φυλακή δεν δίνουν νέα ζαριά.</p><p>Η αγορά, η δημοπρασία, τα βασικά ενοίκια, τα πρόστιμα, οι 32 κάρτες και η φυλακή εφαρμόζονται αυτόματα. Το βασικό ενοίκιο διπλασιάζεται όταν κατέχεις όλη τη χρωματική ομάδα, ακόμη κι αν άλλος τίτλος της ομάδας είναι υποθηκευμένος. Στις γραμμές και τις υπηρεσίες μετρούν όλοι οι τίτλοι σου. Το πάσο στη δημοπρασία είναι οριστικό για τη συγκεκριμένη δημοπρασία.</p><p>Με πλήρη ομάδα χωρίς υποθήκες χτίζεις ομοιόμορφα έως τέσσερα σπίτια και μετά ξενοδοχείο. Πώληση στη μισή τιμή. Η τράπεζα διαθέτει 32 σπίτια και 12 ξενοδοχεία.</p><p>Η υποθήκη αποδίδει τη μισή τιμή αγοράς και σταματά το ενοίκιο. Η άρση κοστίζει 10% επιπλέον. Ανταλλάσσετε έναν τίτλο ανά πλευρά με προαιρετικά χρήματα, χωρίς υποθήκη ή κτίσματα στην ομάδα.</p><p>Σε χρέος πούλησε κτίσματα ή βάλε υποθήκες. Αν εξαντληθούν οι επιλογές, δήλωσε χρεοκοπία. Οι τίτλοι περνούν στον πιστωτή με τις υποθήκες τους ή επιστρέφουν στην τράπεζα. Κερδίζει όποιος απομείνει.</p><p>Αν δεν υπάρχουν αρκετά σπίτια για πώληση ξενοδοχείου, μπορείς να εκποιήσεις όλα τα κτίσματα της ομάδας. Αν οφείλεις σε όλους, πληρώνεις με τη σειρά της λίστας παικτών μέχρι να εξοφλήσεις ή να χρεοκοπήσεις. Ανταλλαγές γίνονται πριν τη ζαριά ή στο τέλος της σειράς.</p><p>Στην έκδοση 0.99 οι θέσεις 20, 24, 25 και 32 λειτουργούν κανονικά. Για την 1.0 αναζητούμε τις φωτογραφίες τους από το 1990 έως και το 1999. Δες «Σχόλια και φωτογραφίες».</p>";
  openDialog();
};
setUp();
refreshResume();
function statusText(id) {
  const s = game.s,
    n = s.levels[id];
  return s.mort[id]
    ? "Σε υποθήκη"
    : n === 5
      ? "Ξενοδοχείο"
      : n
        ? n === 1
          ? "1 σπίτι"
          : n + " σπίτια"
        : "Χωρίς υποθήκη";
}
function portfolio() {
  const s = game.s,
    i = game.actor,
    p = s.players[i],
    m = $("modalcontent"),
    stock = game.stock();
  const labels = {
    build: "Χτίσε",
    sell: "Πώληση",
    pledge: "Υποθήκη",
    release: "Άρση",
    clear: "Πώληση όλων των κτισμάτων της ομάδας",
  };
  m.innerHTML =
    "<h2>" +
    esc(p.name) +
    " · " +
    fmt(p.cash) +
    "</h2><p>Τράπεζα · " +
    (32 - stock.houses) +
    " σπίτια και " +
    (12 - stock.hotels) +
    " ξενοδοχεία</p>";
  let titles = BOARD.filter((t) => s.owners[t.id] === i);
  if (!titles.length) m.innerHTML += "<p>Δεν υπάρχουν τίτλοι.</p>";
  for (const t of titles) {
    let r = document.createElement("section");
    r.className = "asset";
    r.style.borderColor = COLORS[t.group] || "#cbad72";
    r.innerHTML = "<b>" + t.name + "</b> · " + statusText(t.id) + "<br>";
    for (const [key, value] of Object.entries(game.options(t.id))) {
      let b = document.createElement("button");
      b.dataset.property = t.id;
      b.dataset.action = key;
      b.textContent = labels[key] + " " + (value > 0 ? "+" : "") + fmt(value);
      b.onclick = () => {
        if (key === "clear" && !confirm(labels[key] + ";")) return;
        let debt = s.phase === "debt",
          scroll = $("modal").scrollTop;
        act(() => game.manage(t.id, key));
        if (
          (debt && s.phase !== "debt") ||
          game.actor !== i ||
          !["roll", "end", "buy", "debt"].includes(s.phase) ||
          !p.cash
        )
          $("modal").close();
        else {
          portfolio();
          $("modal").scrollTop = scroll;
          const preferred =
            m.querySelector(
              `[data-property="${t.id}"][data-action="${key}"]`,
            ) ||
            m.querySelector(`[data-property="${t.id}"]`) ||
            m.querySelector("button") ||
            $("close");
          focusOn(preferred);
        }
      };
      r.append(b);
    }
    m.append(r);
  }
  if (
    s.phase === "debt" &&
    !titles.some((t) => Object.keys(game.options(t.id)).length)
  )
    m.innerHTML += "<p>Κλείσε το παράθυρο για να δηλώσεις χρεοκοπία.</p>";
  openDialog();
}
function exchange() {
  const s = game.s,
    m = $("modalcontent"),
    opts = (i) =>
      '<option value="0">Χωρίς τίτλο</option>' +
      game
        .tradable(i)
        .map((t) => '<option value="' + t.id + '">' + t.name + "</option>")
        .join("");
  m.innerHTML =
    "<h2>Ανταλλαγή · " +
    esc(game.p.name) +
    '</h2><div class="deal"><label for="partner">Με ποιον</label><select id="partner">' +
    s.players
      .map((p, i) =>
        p.out || i === s.turn
          ? ""
          : '<option value="' + i + '">' + esc(p.name) + "</option>",
      )
      .join("") +
    '</select><label for="give">Δίνεις</label><select id="give">' +
    opts(s.turn) +
    '</select><label for="take">Παίρνεις</label><select id="take"></select><label for="side">Χρήματα</label><select id="side"><option value="1">Πληρώνεις</option><option value="-1">Εισπράττεις</option></select><label for="amount">Ποσό σε δραχμές</label><input type="number" min="0" step="5" id="amount" value="0"><button class="primary" id="agree">Έγκριση και από τους δύο</button></div>';
  $("partner").onchange = () =>
    ($("take").innerHTML = opts(+$("partner").value));
  $("partner").onchange();
  $("agree").onclick = () => {
    const j = +$("partner").value,
      a = +$("give").value,
      b = +$("take").value,
      v = +$("amount").value * +$("side").value;
    if (
      !$("amount").checkValidity() ||
      (!a && !b) ||
      v > game.p.cash ||
      -v > s.players[j].cash
    )
      return alert("Ελέγξτε τους τίτλους και τα διαθέσιμα χρήματα.");
    if (
      confirm(
        game.p.name + " ↔ " + s.players[j].name + " · Συμφωνείτε και οι δύο;",
      )
    ) {
      act(() => game.trade(j, a, b, v));
      $("modal").close();
    }
  };
  openDialog();
}
