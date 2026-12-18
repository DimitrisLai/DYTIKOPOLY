"use strict";
const $ = (id) => document.getElementById(id),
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
  selected = 1,
  previous = null;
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
function cache() {
  try {
    if (game) localStorage.setItem(KEY, JSON.stringify(game.s));
  } catch {}
}
function valid(s) {
  return (
    s &&
    [1, 2].includes(s.version) &&
    s.dice?.every?.((x) => Number.isInteger(x) && x >= 0 && x <= 6) &&
    Number.isSafeInteger(s.round) &&
    (s.version === 1 ||
      ([s.mort, s.credit, s.levels].every(
        (v) => v && typeof v === "object" && !Array.isArray(v),
      ) &&
        Object.values(s.levels).every(
          (n) => Number.isInteger(n) && n >= 0 && n <= 5,
        ))) &&
    (s.phase !== "debt" ||
      (Number.isInteger(s.debt) && s.players[s.debt]?.cash < 0)) &&
    (s.phase !== "auction" ||
      (BOARD[s.auction?.id - 1] && Number.isInteger(s.auction.bid))) &&
    (!s.queue ||
      (Array.isArray(s.queue) &&
        s.queue.every((i) => Number.isInteger(i) && s.players[i]))) &&
    Array.isArray(s.players) &&
    s.players.length >= 2 &&
    s.players.length <= 6 &&
    s.players.every(
      (p) =>
        typeof p.name === "string" &&
        p.name.length <= 28 &&
        Number.isInteger(p.cash) &&
        Number.isInteger(p.pos) &&
        p.pos >= 1 &&
        p.pos <= 40 &&
        Number.isInteger(p.token) &&
        p.token >= 0 &&
        p.token < 8 &&
        Array.isArray(p.free),
    ) &&
    Number.isInteger(s.turn) &&
    s.turn >= 0 &&
    s.turn < s.players.length &&
    ["roll", "buy", "card", "auction", "end", "debt", "won"].includes(
      s.phase,
    ) &&
    s.owners &&
    Array.isArray(s.logs) &&
    s.logs.every((x) => typeof x === "string") &&
    Array.isArray(s.dice) &&
    s.dice.length === 2 &&
    s.decks &&
    ["apofasi", "entoli"].every(
      (k) =>
        Array.isArray(s.decks[k]) &&
        s.decks[k].every((i) => Number.isInteger(i) && i >= 0 && i < 16),
    ) &&
    Object.entries(s.owners).every(
      ([k, v]) =>
        Number(k) >= 1 &&
        Number(k) <= 40 &&
        Number.isInteger(v) &&
        v >= 0 &&
        v < s.players.length,
    ) &&
    (!s.card ||
      (["apofasi", "entoli"].includes(s.card.deck) &&
        Number.isInteger(s.card.index) &&
        s.card.index >= 0 &&
        s.card.index < 16)) &&
    (s.phase !== "card" || s.card) &&
    (s.phase !== "auction" ||
      (s.auction &&
        Number.isInteger(s.auction.bidder) &&
        s.auction.bidder >= 0 &&
        s.auction.bidder < s.players.length &&
        Array.isArray(s.auction.passed)))
  );
}
function openState(s) {
  if (!valid(s)) throw Error("Μη έγκυρο αρχείο παρτίδας.");
  game = new Game(s.players);
  game.s = { ...game.s, ...s, version: 2 };
  previous = null;
  selected = game.p.pos;
  show();
}
function show() {
  $("setup").hidden = true;
  $("play").hidden = false;
  $("save").disabled = false;
  render();
}
function act(fn) {
  previous = JSON.stringify(game.s);
  fn();
  selected = game.p.pos;
  render();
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
    form.innerHTML = `<input aria-label="Ποσό προσφοράς" type="number" step="5" min="${min}" max="${b.cash}" value="${min}" required><button type="submit" ${b.cash < min ? "disabled" : ""}>Προσφορά</button>`;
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
  cache();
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
    b.onclick = () => {
      selected = t.id;
      renderBoard();
      detail();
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
  if (
    game &&
    !confirm(
      "Νέα παρτίδα; Η τρέχουσα κατάσταση θα αντικατασταθεί όταν ξεκινήσεις.",
    )
  )
    return;
  game = null;
  previous = null;
  $("play").hidden = true;
  $("setup").hidden = false;
  $("save").disabled = true;
  refreshResume();
}
function refreshResume() {
  try {
    $("resume").hidden = !valid(JSON.parse(localStorage.getItem(KEY)));
  } catch {
    $("resume").hidden = true;
  }
}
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
  game = new Game(ps);
  previous = null;
  selected = 1;
  show();
};
$("new").onclick = newGame;
$("resume").onclick = () => {
  try {
    openState(JSON.parse(localStorage.getItem(KEY)));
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
      if (game && !confirm("Αντικατάσταση της τρέχουσας παρτίδας;")) return;
      openState(JSON.parse(await $("file").files[0].text()));
    }
  } catch (e) {
    alert("Αποτυχία φόρτωσης: " + e.message);
  } finally {
    $("file").value = "";
  }
};
$("zoom").onclick = () => {
  $("modalcontent").innerHTML =
    '<h2>Ταμπλό</h2><img class="zoomimg" src="assets/board.webp" alt="Ταμπλό υψηλής ανάλυσης">';
  $("modal").showModal();
};
$("close").onclick = () => $("modal").close();
$("rules").onclick = () => {
  $("modalcontent").innerHTML =
    "<h2>Κανόνες &amp; όρια v0.2</h2><p>2–6 παίκτες στον ίδιο υπολογιστή. Αρχικό κεφάλαιο 15.000 δρχ., πέρασμα από Βαρδάρι 2.000 δρχ. Με διπλές ξαναρίχνεις, με τρεις συνεχόμενες διπλές πηγαίνεις φυλακή.</p><p>Η αγορά, η δημοπρασία, τα βασικά ενοίκια, τα πρόστιμα, οι 32 κάρτες και η φυλακή εφαρμόζονται αυτόματα. Το βασικό ενοίκιο διπλασιάζεται όταν κατέχεις όλη τη χρωματική ομάδα. Το πάσο στη δημοπρασία είναι οριστικό για τη συγκεκριμένη δημοπρασία.</p><p>Με πλήρη ομάδα χωρίς υποθήκες χτίζεις ομοιόμορφα έως τέσσερα σπίτια και μετά ξενοδοχείο. Πώληση στη μισή τιμή. Η τράπεζα διαθέτει 32 σπίτια και 12 ξενοδοχεία.</p><p>Η υποθήκη αποδίδει τη μισή τιμή αγοράς και σταματά το ενοίκιο. Η άρση κοστίζει 10% επιπλέον. Ανταλλάσσετε έναν τίτλο ανά πλευρά με προαιρετικά χρήματα, χωρίς υποθήκη ή κτίσματα στην ομάδα.</p><p>Σε χρέος πούλησε κτίσματα ή βάλε υποθήκες. Αν εξαντληθούν οι επιλογές, δήλωσε χρεοκοπία. Οι τίτλοι περνούν στον πιστωτή με τις υποθήκες τους ή επιστρέφουν στην τράπεζα. Κερδίζει όποιος απομείνει.</p><p>Οι τέσσερις φωτογραφίες παραμένουν μαύρες. Η έκδοση είναι προσωπική δοκιμή, όχι δημόσια διανομή.</p>";
  $("modal").showModal();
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
  if (!$("modal").open) $("modal").showModal();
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
    '</h2><div class="deal">Με ποιον<select id="partner">' +
    s.players
      .map((p, i) =>
        p.out || i === s.turn
          ? ""
          : '<option value="' + i + '">' + esc(p.name) + "</option>",
      )
      .join("") +
    '</select>Δίνεις<select id="give">' +
    opts(s.turn) +
    '</select>Παίρνεις<select id="take"></select><select id="side"><option value="1">Πληρώνεις</option><option value="-1">Εισπράττεις</option></select><input aria-label="Δραχμές" type="number" min="0" step="5" id="amount" value="0"><button class="primary" id="agree">Έγκριση και από τους δύο</button></div>';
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
  $("modal").showModal();
}
