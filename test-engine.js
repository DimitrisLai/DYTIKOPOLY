const assert = require("node:assert/strict");
const Game = require("./engine.js");
const { BOARD, APOFASI, ENTOLI, purchasable } = require("./data.js");
let n = 0;
function test(name, fn) {
  fn();
  n++;
  console.log("ΕΠΙΤΥΧΙΑ · " + name);
}
const fresh = () =>
  new Game(
    [
      { name: "A", token: 0 },
      { name: "B", token: 1 },
    ],
    () => 0.4,
  );
test("40 θέσεις, 22 ιδιοκτησίες, 4 γραμμές, 2 υπηρεσίες", () => {
  assert.equal(BOARD.length, 40);
  assert.equal(BOARD.filter((t) => t.type === "property").length, 22);
  assert.equal(BOARD.filter((t) => t.type === "bus").length, 4);
  assert.equal(BOARD.filter((t) => t.type === "utility").length, 2);
  assert.equal(BOARD.filter(purchasable).length, 28);
  assert.equal(BOARD[33].name, "Πλατεία Επταλόφου");
  assert.equal(APOFASI.length, 16);
  assert.equal(ENTOLI.length, 16);
});
test("Αρχικά χρήματα, ζαριά, αγορά, αλλαγή σειράς", () => {
  let g = fresh();
  assert.equal(g.p.cash, 15000);
  g.roll([1, 2]);
  assert.equal(g.p.pos, 4);
  assert.equal(g.s.phase, "buy");
  g.buy();
  assert.equal(g.p.cash, 14400);
  assert.equal(g.s.owners[4], 0);
  g.end();
  assert.equal(g.s.turn, 1);
});
test("Πέρασμα από Βαρδάρι", () => {
  let g = fresh();
  g.p.pos = 39;
  g.roll([1, 2]);
  assert.equal(g.p.pos, 2);
  assert.equal(g.p.cash, 17000);
});
test("Ενοίκιο και διπλό ενοίκιο ομάδας", () => {
  let g = fresh();
  g.s.owners[4] = 1;
  g.roll([1, 2]);
  assert.equal(g.p.cash, 14960);
  assert.equal(g.s.players[1].cash, 15040);
  g.s.owners[2] = 1;
  assert.equal(g.rent(BOARD[3], 1), 80);
});
test("Πρόστιμα 5 και 39", () => {
  let g = fresh();
  g.p.pos = 5;
  g.land();
  assert.equal(g.p.cash, 14000);
  g.p.pos = 39;
  g.land();
  assert.equal(g.p.cash, 12000);
});
test("Λεωφορεία και υπηρεσίες", () => {
  let g = fresh();
  g.s.owners[6] = 1;
  g.s.owners[16] = 1;
  assert.equal(g.rent(BOARD[5], 1), 500);
  assert.equal(g.rent(BOARD[5], 1, { bus: true }), 1000);
  g.s.dice = [2, 3];
  g.s.owners[13] = 1;
  assert.equal(g.rent(BOARD[12], 1), 200);
  g.s.owners[29] = 1;
  assert.equal(g.rent(BOARD[12], 1), 500);
});
test("Τρεις διπλές και φυλακή", () => {
  let g = fresh();
  g.s.doubles = 2;
  g.roll([3, 3]);
  assert.equal(g.p.pos, 11);
  assert.equal(g.p.jail, 1);
  g.end();
  assert.equal(g.s.turn, 1);
});
test("Διπλές δίνουν νέα ζαριά", () => {
  let g = fresh();
  g.s.decks.apofasi = [1];
  g.roll([1, 1]);
  assert.equal(g.s.phase, "card");
  g.resolveCard();
  g.end();
  assert.equal(g.s.turn, 0);
  assert.equal(g.s.phase, "roll");
});
test("Έξοδος από φυλακή με τρίτη ζαριά", () => {
  let g = fresh();
  g.p.pos = 11;
  g.p.jail = 3;
  g.roll([1, 2]);
  assert.equal(g.p.jail, 0);
  assert.equal(g.p.cash, 14500);
  assert.equal(g.p.pos, 14);
});
test("Απόφαση 8 και Εντολή 1", () => {
  let g = fresh();
  g.s.decks.apofasi = [7];
  g.p.pos = 3;
  g.land();
  g.resolveCard();
  assert.equal(g.p.cash, 15200);
  g.s.decks.entoli = [0];
  g.p.pos = 8;
  g.land();
  g.resolveCard();
  assert.equal(g.p.pos, 40);
  assert.equal(g.s.phase, "buy");
});
test("Κάρτα δωρεάν εξόδου επιστρέφει στην τράπουλα", () => {
  let g = fresh();
  g.s.decks.apofasi = [4, 5];
  g.p.pos = 3;
  g.land();
  g.resolveCard();
  assert.equal(g.p.free.length, 1);
  assert.deepEqual(g.s.decks.apofasi, [5]);
  g.s.phase = "roll";
  g.p.jail = 1;
  g.leaveJail(true);
  assert.equal(g.p.jail, 0);
  assert.deepEqual(g.s.decks.apofasi, [5, 4]);
});
test("Δημοπρασία", () => {
  let g = fresh();
  g.roll([1, 2]);
  g.auction();
  g.bid(100);
  g.bid(150);
  g.pass();
  assert.equal(g.s.owners[4], 1);
  assert.equal(g.s.players[1].cash, 14850);
  assert.equal(g.s.phase, "end");
});
test("Ενεργοποίηση χρέους", () => {
  let g = fresh();
  g.p.cash = 10;
  g.p.pos = 5;
  g.land();
  assert.equal(g.s.phase, "debt");
});
test("Ομοιόμορφο χτίσιμο και ξενοδοχείο", () => {
  let g = fresh();
  g.s.owners = { 2: 0, 4: 0 };
  g.manage(2, "build");
  assert(!g.options(2).build);
  for (let i = 0; i < 4; i++) {
    g.manage(4, "build");
    g.manage(2, "build");
  }
  assert.equal(g.rent(BOARD[1], 0), 2500);
  assert.deepEqual(g.stock(), { houses: 4, hotels: 1 });
  assert(!g.options(4).sell);
  assert(!g.options(4).pledge);
  for (let deck of ["apofasi", "entoli"]) {
    let cash = g.p.cash;
    g.s.phase = "card";
    g.s.card = {
      deck,
      index: (deck === "apofasi" ? APOFASI : ENTOLI).findIndex(
        (c) => c[2] === "repair",
      ),
    };
    g.resolveCard();
    assert.equal(cash - g.p.cash, deck === "apofasi" ? 2750 : 2000);
  }
});
test("Υποθήκη και άρση", () => {
  let g = fresh();
  g.s.owners = { 6: 0 };
  g.manage(6, "pledge");
  assert.equal(g.rent(BOARD[5], 0), 0);
  g.manage(6, "release");
  assert.equal(g.p.cash, 14900);
});
test("Κάλυψη χρέους στη φυλακή", () => {
  let g = fresh();
  g.s.owners = { 6: 0 };
  g.p.cash = 0;
  g.p.pos = 11;
  g.p.jail = 3;
  g.roll([1, 2]);
  g.manage(6, "pledge");
  assert.equal(g.p.pos, 14);
  assert.equal(g.s.phase, "buy");
});
test("Χρέος εκτός σειράς και νίκη", () => {
  let g = fresh();
  g.s.players[1].cash = 5;
  g.pay(1, 100, 0);
  g.checkDebt();
  g.bankrupt();
  assert.equal(g.p.cash, 15005);
  assert.equal(g.s.phase, "won");
});
test("Ανταλλαγή", () => {
  let g = fresh();
  g.s.owners = { 2: 0, 4: 1 };
  assert(g.trade(1, 2, 4, 50));
  assert.equal(g.s.owners[4], 0);
  assert.equal(g.p.cash, 14950);
});
test("50 παρτίδες 2–6 παικτών μέχρι τη νίκη", () => {
  let seed = 414;
  const rng = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let k = 0; k < 50; k++) {
    let g = new Game(
        Array.from({ length: 2 + (k % 5) }, (_, i) => ({
          name: "P" + i,
          token: i,
        })),
        rng,
      ),
      s = g.s;
    for (let z = 0; z < 30000 && s.phase !== "won"; z++) {
      if (s.phase === "roll") {
        for (let t of BOARD)
          if (t.type === "property" && s.owners[t.id] === s.turn)
            for (let x of g.group(t)) {
              let j = s.owners[x.id];
              if (j !== undefined && j !== s.turn) g.trade(j, 0, x.id, x.price);
            }
        for (let t of BOARD) if (g.options(t.id).build) g.manage(t.id, "build");
        g.roll();
      } else if (s.phase === "card") g.resolveCard();
      else if (s.phase === "buy") {
        if (g.p.cash >= g.tile.price) g.buy();
        else g.auction();
      } else if (s.phase === "auction") g.pass();
      else if (s.phase === "end") g.end();
      else if (s.phase === "debt") {
        let t = BOARD.find((t) => Object.keys(g.options(t.id)).length);
        if (t) g.manage(t.id, Object.keys(g.options(t.id))[0]);
        else g.bankrupt();
      }
      assert(s.players.every((p) => Number.isSafeInteger(p.cash)));
      assert(g.stock().houses <= 32 && g.stock().hotels <= 12);
    }
    assert.equal(s.phase, "won");
    assert.equal(s.players.filter((p) => !p.out).length, 1);
  }
});
console.log("Πέρασαν και οι " + n + " έλεγχοι.");
