"use strict";
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
// Adapted from the supplied v0.2 independent review. Fixtures stay in memory.
const ROOT = path.join(__dirname, "..");
const { valid } = require("../save.js");
const Game = require(path.join(ROOT, "engine.js"));
const { BOARD, APOFASI, ENTOLI, purchasable } = require(
  path.join(ROOT, "data.js"),
);
const results = [];
function test(name, fn, kind = "positive") {
  try {
    const details = fn();
    results.push({ name, kind, status: "PASS", details });
    console.log("ΕΠΙΤΥΧΙΑ · " + name);
  } catch (e) {
    results.push({ name, kind, status: "FAIL", error: e.message });
    console.log("ΑΠΟΤΥΧΙΑ · " + name + " · " + e.message);
  }
}
const fresh = (n = 3, rng = () => 0.4) =>
  new Game(
    Array.from({ length: n }, (_, i) => ({ name: "P" + i, token: i })),
    rng,
  );
const fixture = (name) =>
  JSON.parse(fs.readFileSync(path.join(ROOT, "Tests", name), "utf8"));
function hydrate(s) {
  const g = new Game(s.players, () => 0.4);
  g.s = { ...g.s, ...structuredClone(s), version: 2 };
  return g;
}
function draw(g, deck, index, pos) {
  g.s.phase = "roll";
  g.p.pos = pos ?? (deck === "apofasi" ? 3 : 8);
  g.s.decks[deck] = [index, ...g.s.decks[deck].filter((i) => i !== index)];
  g.land();
  assert.equal(g.s.phase, "card");
  assert.equal(g.s.card.index, index);
  g.resolveCard();
}
function invariant(g) {
  const s = g.s;
  assert(s.players.every((p) => Number.isSafeInteger(p.cash)));
  assert(g.stock().houses <= 32);
  assert(g.stock().hotels <= 12);
  for (const [id, owner] of Object.entries(s.owners)) {
    const t = BOARD[+id - 1];
    assert(t && purchasable(t));
    assert(!s.players[owner].out);
  }
  for (const t of BOARD.filter((t) => t.type === "property")) {
    const n = s.levels[t.id] || 0;
    assert(Number.isInteger(n) && n >= 0 && n <= 5);
    if (n) {
      const grp = g.group(t);
      assert(
        grp.every((x) => s.owners[x.id] === s.owners[t.id] && !s.mort[x.id]),
      );
      const levels = grp.map((x) => s.levels[x.id] || 0);
      assert(Math.max(...levels) - Math.min(...levels) <= 1);
    }
  }
  for (const deck of ["apofasi", "entoli"]) {
    const cards = [
      ...s.decks[deck],
      ...s.players.flatMap((p) =>
        p.free.filter((c) => c.deck === deck).map((c) => c.index),
      ),
      ...(s.card?.deck === deck ? [s.card.index] : []),
    ].sort((a, b) => a - b);
    assert.deepEqual(
      cards,
      Array.from({ length: 16 }, (_, i) => i),
      "card conservation " + deck,
    );
  }
  if (s.phase === "debt") {
    assert(!s.players[s.debt].out && s.players[s.debt].cash < 0);
  } else {
    assert(s.debt === null);
    assert(s.players.filter((p) => !p.out).every((p) => p.cash >= 0));
  }
  if (s.phase === "buy") {
    assert(purchasable(g.tile));
    assert.equal(s.owners[g.tile.id], undefined);
  }
  if (s.phase === "card") assert(s.card);
  if (s.phase === "won")
    assert.equal(s.players.filter((p) => !p.out).length, 1);
  else if (s.phase !== "debt") assert(!g.p.out);
  assert(!!valid(JSON.parse(JSON.stringify(s))), "native state must validate");
}
for (const name of fs
  .readdirSync(path.join(ROOT, "Tests"))
  .filter((x) => x.endsWith(".json"))) {
  test("Έλεγχος αρχείου " + name, () => assert(!!valid(fixture(name))));
}
test("Αγορά", () => {
  let g = hydrate(fixture("01-buy.json"));
  g.buy();
  g.end();
  assert.equal(g.s.owners[4], 0);
  assert.equal(g.s.players[0].cash, 14400);
  assert.equal(g.s.turn, 1);
});
test("Κάρτα", () => {
  let g = hydrate(fixture("02-card.json"));
  g.resolveCard();
  g.end();
  assert.equal(g.p.cash, 15200);
  assert.equal(g.s.turn, 0);
  assert.equal(g.s.phase, "roll");
});
test("Δημοπρασία", () => {
  let g = hydrate(fixture("03-auction.json"));
  g.bid(100);
  g.bid(150);
  g.pass();
  assert.equal(g.s.owners[4], 1);
  assert.equal(g.s.players[1].cash, 14850);
});
test("Χτίσιμο", () => {
  let g = hydrate(fixture("04-build.json"));
  g.manage(2, "build");
  assert.equal(g.p.cash, 13300);
  assert(!g.options(2).build);
  assert.equal(g.options(4).build, -500);
});
test("Υποθήκη", () => {
  let g = hydrate(fixture("04-build.json"));
  g.manage(2, "pledge");
  assert.equal(g.p.cash, 14100);
  g.manage(2, "release");
  assert.equal(g.p.cash, 13770);
});
test("Χρεοκοπία", () => {
  let g = hydrate(fixture("05-win.json"));
  g.bankrupt();
  assert.equal(g.s.turn, 1);
  assert.equal(g.s.phase, "won");
});
const apCash = [
  17000, 17000, 14500, 15500, 15000, 15000, 16000, 15200, 15200, 16000, 14000,
  14500, 15250, 14200, 15100, 16000,
];
const enCash = [
  15000, 17000, 15000, 15000, 15000, 15000, 15000, 15500, 15000, 14000, 15000,
  14500, 14850, 17000, 14000, 16500,
];
const apPos = [1, 3, 3, 3, 3, 11, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3];
const enPos = [40, 1, 25, 12, 16, 16, 13, 8, 8, 5, 11, 8, 8, 6, 8, 8];
for (const deck of ["apofasi", "entoli"])
  for (let i = 0; i < 16; i++)
    test("Κάρτα " + (deck==="apofasi"?"Απόφαση":"Εντολή") + " " + (i+1), () => {
      let g = fresh();
      const card = (deck === "apofasi" ? APOFASI : ENTOLI)[i];
      if (card[2] === "repair") {
        g.s.owners = { 2: 0, 4: 0 };
        g.s.levels = { 2: 1, 4: 1 };
      }
      draw(g, deck, i);
      assert.equal(g.p.cash, (deck === "apofasi" ? apCash : enCash)[i]);
      assert.equal(g.p.pos, (deck === "apofasi" ? apPos : enPos)[i]);
      invariant(g);
    });
test("Γενέθλια με δύο οφειλέτες", () => {
  let g = fresh();
  g.s.players[1].cash = 20;
  g.s.players[2].cash = 40;
  g.s.owners = { 6: 1, 16: 2 };
  draw(g, "apofasi", 8);
  assert.equal(g.s.debt, 1);
  assert.equal(g.s.turn, 0);
  assert.equal(g.p.cash, 15200);
  g.manage(6, "pledge");
  assert.equal(g.s.debt, 2);
  g.manage(16, "pledge");
  assert.equal(g.s.phase, "end");
  assert.equal(g.s.turn, 0);
  assert.deepEqual(
    g.s.players.map((p) => p.cash),
    [15200, 920, 940],
  );
  invariant(g);
  g.end();
  assert.equal(g.s.turn, 1);
});
test("Γενέθλια με χρεοκοπία και κάλυψη άλλου χρέους", () => {
  let g = fresh(4);
  g.s.turn = 2;
  g.s.players[0].cash = 20;
  g.s.players[1].cash = 40;
  g.s.players[3].cash = 60;
  g.s.owners = { 6: 1 };
  draw(g, "apofasi", 8);
  assert.equal(g.s.debt, 0);
  g.bankrupt();
  assert.equal(g.p.cash, 15220);
  assert.equal(g.s.debt, 1);
  g.manage(6, "pledge");
  assert.equal(g.s.debt, 3);
  g.bankrupt();
  assert.equal(g.p.cash, 15180);
  assert.equal(g.s.phase, "end");
  assert.equal(g.s.turn, 2);
  invariant(g);
});
test("Σειρά πληρωμών μετά από συγκέντρωση χρημάτων και επαναφορά", () => {
  let g = fresh(4);
  g.p.cash = 100;
  g.s.owners = { 2: 0, 4: 0, 6: 0 };
  draw(g, "entoli", 14);
  assert.equal(g.s.debt, 0);
  assert.deepEqual(g.s.queue, [2, 3]);
  g.manage(2, "pledge");
  assert.equal(g.p.cash, -100);
  g.manage(4, "pledge");
  assert.equal(g.p.cash, -300);
  assert.deepEqual(g.s.queue, [3]);
  g = hydrate(g.s);
  g.manage(6, "pledge");
  assert.deepEqual(
    g.s.players.map((p) => p.cash),
    [200, 15500, 15500, 15500],
  );
  assert.deepEqual(g.s.queue, []);
  assert.equal(g.s.phase, "end");
  invariant(g);
});
test("Ακύρωση επόμενων πληρωμών λόγω χρεοκοπίας", () => {
  let g = fresh(4);
  g.p.cash = 100;
  draw(g, "entoli", 14);
  g.bankrupt();
  assert.deepEqual(
    g.s.players.map((p) => p.cash),
    [0, 15100, 15000, 15000],
  );
  assert.deepEqual(g.s.queue, []);
  assert.equal(g.s.turn, 1);
  assert.equal(g.s.phase, "roll");
  invariant(g);
});
test("Μεταβίβαση υποθηκευμένου τίτλου και κάρτας στον πιστωτή", () => {
  let g = fresh();
  draw(g, "apofasi", 4);
  g.s.phase = "roll";
  g.p.cash = 0;
  g.s.owners = { 2: 0, 4: 1 };
  g.p.pos = 4;
  g.land();
  g.manage(2, "pledge");
  // Rent is only 40 and this is solvent again; incur larger bank-free rent debt.
  g.s.phase = "roll";
  g.p.cash = 0;
  g.pay(0, 1000, 1);
  g.checkDebt();
  g.bankrupt();
  assert.equal(g.s.owners[2], 1);
  assert.equal(g.s.mort[2], true);
  assert.equal(g.s.players[1].free.length, 1);
  assert.equal(g.s.players[0].free.length, 0);
  invariant(g);
});
test("Επιστροφή τίτλου και κάρτας μετά από χρεοκοπία προς την τράπεζα", () => {
  let g = fresh();
  draw(g, "entoli", 8);
  g.p.cash = 0;
  g.s.owners = { 6: 0 };
  g.s.mort = { 6: true };
  g.s.phase = "roll";
  g.p.pos = 5;
  g.land();
  g.bankrupt();
  assert.equal(g.s.owners[6], undefined);
  assert.equal(g.s.mort[6], undefined);
  assert(g.s.decks.entoli.includes(8));
  invariant(g);
});
test("Μία κίνηση μετά την κάλυψη τρίτης αποτυχίας στη φυλακή", () => {
  let g = fresh();
  g.p.pos = 11;
  g.p.jail = 3;
  g.p.cash = 0;
  g.s.owners = { 2: 0, 4: 0 };
  g.roll([1, 2]);
  assert.equal(g.s.pending, 3);
  g = hydrate(g.s);
  g.manage(2, "pledge");
  assert.equal(g.p.pos, 11);
  g.manage(4, "pledge");
  assert.equal(g.p.pos, 14);
  assert.equal(g.p.cash, 100);
  assert.equal(g.s.pending, 0);
  assert.equal(g.s.phase, "buy");
  invariant(g);
});
test("Χρεοκοπία στη φυλακή χωρίς μετακίνηση επόμενου παίκτη", () => {
  let g = fresh();
  g.p.pos = 11;
  g.p.jail = 3;
  g.p.cash = 0;
  g.roll([1, 2]);
  g.bankrupt();
  assert.equal(g.s.turn, 1);
  assert.equal(g.p.pos, 1);
  assert.equal(g.s.pending, 0);
  invariant(g);
});
test("Έξοδος από φυλακή με διπλές χωρίς νέα ζαριά", () => {
  let g = fresh();
  g.p.pos = 11;
  g.p.jail = 1;
  g.roll([2, 2]);
  g.buy();
  g.end();
  assert.equal(g.s.turn, 1);
  invariant(g);
});
test("Διατήρηση διπλών στη δημοπρασία", () => {
  let g = fresh();
  g.p.pos = 2;
  g.roll([1, 1]);
  g.auction();
  g.bid(100);
  g.pass();
  g.pass();
  g.end();
  assert.equal(g.s.turn, 0);
  assert.equal(g.s.phase, "roll");
  invariant(g);
});
test("Δημοπρασία χωρίς προσφορά", () => {
  let g = fresh(6);
  g.roll([1, 2]);
  g.auction();
  for (let i = 0; i < 6; i++) g.pass();
  assert.equal(g.s.phase, "end");
  assert.equal(g.s.owners[4], undefined);
  assert(g.s.players.every((p) => p.cash === 15000));
  invariant(g);
});
test("Άκυρες ή υπερβολικές προσφορές χωρίς μεταβολή", () => {
  let g = fresh();
  g.roll([1, 2]);
  g.auction();
  for (const n of [NaN, Infinity, -5, 0, 1, 6, 2.5, 15005]) {
    const before = JSON.stringify(g.s);
    g.bid(n);
    assert.equal(JSON.stringify(g.s), before);
  }
  invariant(g);
});
test("Χωρίς ειδικό ενοίκιο σε υποθηκευμένη υπηρεσία ή γραμμή", () => {
  let g = fresh();
  g.s.owners = { 13: 1, 6: 1 };
  g.s.mort = { 13: true, 6: true };
  assert.equal(g.rent(BOARD[12], 1, { utility: true }), 0);
  assert.equal(g.rent(BOARD[5], 1, { bus: true }), 0);
});
test("Ανεξάρτητη ζαριά υπηρεσίας", () => {
  let g = fresh();
  g.s.dice = [1, 2];
  g.s.owners = { 13: 1 };
  draw(g, "entoli", 6);
  assert.equal(g.p.cash, 14400);
  assert.equal(g.s.players[1].cash, 15600);
  assert.deepEqual(g.s.dice, [1, 2]);
  invariant(g);
  return { movementDice: g.s.dice, charged: 600, utilityRoll: g.s.utilityDice };
});
test("Πέρασμα από Βαρδάρι και διπλό ενοίκιο γραμμής", () => {
  let g = fresh();
  g.s.owners = { 6: 1, 16: 1 };
  draw(g, "entoli", 4, 37);
  assert.equal(g.p.pos, 6);
  assert.equal(g.p.cash, 16000);
  assert.equal(g.s.players[1].cash, 16000);
  invariant(g);
});
test("Πώληση όλων των κτισμάτων λόγω έλλειψης σπιτιών", () => {
  let g = fresh();
  const props = BOARD.filter((t) => t.type === "property");
  for (const t of props) g.s.owners[t.id] = 0;
  g.s.levels = { 2: 5, 4: 5 };
  const remainder = props.filter((t) => ![2, 4].includes(t.id));
  let left = 29;
  while (left) {
    for (const t of remainder) {
      if (!left) break;
      let n = g.s.levels[t.id] || 0;
      if (n < 4) {
        g.s.levels[t.id] = n + 1;
        left--;
      }
    }
  }
  assert.equal(g.stock().houses, 29);
  assert(!g.options(2).sell);
  assert.equal(g.options(2).clear, 2500);
  g.manage(2, "clear");
  assert.equal(g.s.levels[2], undefined);
  assert.equal(g.stock().hotels, 0);
});
test("Όριο 32 σπιτιών και επιστροφή τεσσάρων για ξενοδοχείο", () => {
  let g = fresh();
  for (const t of BOARD.filter((t) => t.type === "property"))
    g.s.owners[t.id] = 0;
  g.s.levels = { 2: 4, 4: 4, 7: 4, 9: 4, 10: 4, 12: 4, 14: 4, 15: 4 };
  assert.equal(g.stock().houses, 32);
  assert(!g.options(17).build);
  g.manage(2, "build");
  assert.equal(g.stock().houses, 28);
  assert.equal(g.stock().hotels, 1);
  assert(g.options(17).build);
  invariant(g);
});
test("Απόρριψη ανταλλαγής με κτίσματα ή υποθήκη", () => {
  let g = fresh();
  g.s.owners = { 2: 0, 4: 0, 6: 1 };
  g.s.levels = { 2: 1 };
  assert.equal(g.trade(1, 4, 6, 0), false);
  g.s.levels = {};
  g.s.mort = { 2: true };
  assert.equal(g.trade(1, 2, 6, 0), false);
});
test("Διατήρηση χρημάτων και στις δύο κατευθύνσεις ανταλλαγής", () => {
  let g = fresh();
  g.s.owners = { 2: 0, 4: 1 };
  assert(g.trade(1, 2, 4, -125));
  assert.deepEqual(
    g.s.players.map((p) => p.cash),
    [15125, 14875, 15000],
  );
  assert(g.trade(1, 4, 2, 125));
  assert.deepEqual(
    g.s.players.map((p) => p.cash),
    [15000, 15000, 15000],
  );
  invariant(g);
});
const invalid = require("./invalid-states.cjs")();
assert.equal(invalid.length, 42);
for (const { id, state } of invalid) {
  test(
    "Απόρριψη περίπτωσης " + id,
    () => assert.equal(valid(state), false),
    "reject",
  );
}
test(
  "Απόρριψη παλιού χρέους χωρίς γνωστό πιστωτή",
  () => {
    let s = fixture("05-win.json");
    s.version = 1;
    delete s.credit;
    assert.equal(valid(s), false);
  },
  "guard",
);
test(
  "Αγορά μόνο διαθέσιμου τίτλου",
  () => {
    for (const pos of [1, 4]) {
      let g = hydrate(fixture("01-buy.json"));
      g.p.pos = pos;
      g.s.owners[4] = 1;
      const old = JSON.stringify(g.s);
      g.buy();
      g.auction();
      assert.equal(JSON.stringify(g.s), old);
    }
  },
  "guard",
);
test(
  "Χωρίς μεταβίβαση τίτλου σε άκυρο πλειοδότη",
  () => {
    let g = hydrate(fixture("03-auction.json"));
    g.s.auction.leader = 100;
    const old = JSON.stringify(g.s);
    g.pass();
    g.pass();
    g.bid(100);
    assert.equal(JSON.stringify(g.s), old);
  },
  "guard",
);
test(
  "Χωρίς παραχώρηση τίτλου σε άκυρο πιστωτή",
  () => {
    let g = hydrate(fixture("05-win.json"));
    g.s.credit[0] = 100;
    g.s.owners[6] = 0;
    g.s.mort[6] = true;
    const old = JSON.stringify(g.s);
    g.bankrupt();
    assert.equal(JSON.stringify(g.s), old);
  },
  "guard",
);
test(
  "Διατήρηση της πρόσθετης ζαριάς μετά από χρέωση υπηρεσίας",
  () => {
    let g = fresh();
    g.p.pos = 4;
    g.s.owners[13] = 1;
    g.s.decks.entoli = [6, ...g.s.decks.entoli.filter((x) => x !== 6)];
    g.roll([2, 2]);
    g.resolveCard();
    assert.deepEqual(g.s.utilityDice, [3, 3]);
    assert.equal(g.p.cash, 14400);
    assert.deepEqual(g.s.dice, [2, 2]);
    invariant(g);
    g.end();
    assert.equal(g.s.turn, 0);
    assert.equal(g.s.utilityDice, undefined);
    invariant(g);
  },
  "guard",
);
test(
  "Αποθήκευση χρεοκοπίας από χρέωση υπηρεσίας",
  () => {
    let g = fresh(2);
    g.s.owners[13] = 1;
    g.p.cash = 0;
    draw(g, "entoli", 6);
    invariant(g);
    g.bankrupt();
    invariant(g);
  },
  "guard",
);
const summary = results.reduce((a, r) => {
  const k = r.kind + " " + r.status;
  a[k] = (a[k] || 0) + 1;
  return a;
}, {});
console.log("Επιτυχίες · Θετικά σενάρια", summary["positive PASS"]||0, "· Απορρίψεις", summary["reject PASS"]||0, "· Δικλίδες", summary["guard PASS"]||0, "· Αποτυχίες", results.filter(r=>r.status==="FAIL").length);

process.exitCode = results.some((r) => r.status === "FAIL") ? 1 : 0;
