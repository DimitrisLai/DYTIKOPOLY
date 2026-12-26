"use strict";
const path = require("node:path"),
  assert = require("node:assert/strict");
// Derived from the review simulation. Check save eligibility at every step.
const ROOT = path.join(__dirname, "..");
const { prepare } = require("../save.js");
const Game = require(path.join(ROOT, "engine.js"));
const { BOARD, purchasable } = require(path.join(ROOT, "data.js"));
let summary = {
  games: 0,
  winners: 0,
  limitReached: 0,
  statesChecked: 0,
  restoredStates: 0,
  actions: {},
  cards: { apofasi: Array(16).fill(0), entoli: Array(16).fill(0) },
  restorePhases: {},
  bankruptcies: { bank: 0, player: 0 },
  maxSteps: 0,
  failures: [],
};
function inc(o, k) {
  o[k] = (o[k] || 0) + 1;
}
function invariant(g) {
  let s = g.s;
  prepare(s);
  assert(s.players.every((p) => Number.isSafeInteger(p.cash)));
  let stock = g.stock();
  assert(
    stock.houses >= 0 &&
      stock.houses <= 32 &&
      stock.hotels >= 0 &&
      stock.hotels <= 12,
  );
  for (let [k, i] of Object.entries(s.owners)) {
    assert(purchasable(BOARD[+k - 1]));
    assert(!s.players[i].out);
  }
  for (let t of BOARD.filter((t) => t.type === "property")) {
    let n = s.levels[t.id] || 0;
    if (n) {
      assert(n >= 1 && n <= 5);
      let group = g.group(t);
      assert(
        group.every((x) => s.owners[x.id] === s.owners[t.id] && !s.mort[x.id]),
      );
      let levels = group.map((x) => s.levels[x.id] || 0);
      assert(Math.max(...levels) - Math.min(...levels) <= 1);
    }
  }
  for (let deck of ["apofasi", "entoli"]) {
    let cards = [
      ...s.decks[deck],
      ...s.players.flatMap((p) =>
        p.free.filter((c) => c.deck === deck).map((c) => c.index),
      ),
      ...(s.card?.deck === deck ? [s.card.index] : []),
    ].sort((a, b) => a - b);
    assert.deepEqual(
      cards,
      Array.from({ length: 16 }, (_, i) => i),
    );
  }
  if (s.phase === "debt")
    assert(!s.players[s.debt].out && s.players[s.debt].cash < 0);
  else {
    assert.equal(s.debt, null);
    assert(s.players.filter((p) => !p.out).every((p) => p.cash >= 0));
    assert(!g.p.out);
  }
  if (s.phase === "buy") {
    assert(purchasable(g.tile));
    assert.equal(s.owners[g.tile.id], undefined);
  }
  if (s.phase === "won")
    assert.equal(s.players.filter((p) => !p.out).length, 1);
  summary.statesChecked++;
}
for (let run = 0; run < 200; run++) {
  let seed = (20261226 + run * 7919) >>> 0;
  let rng = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  let g = new Game(
      Array.from({ length: 2 + (run % 5) }, (_, i) => ({
        name: "P" + i,
        token: i,
      })),
      rng,
    ),
    steps = 0;
  try {
    for (; steps < 30000 && g.s.phase !== "won"; steps++) {
      let s = g.s;
      inc(summary.actions, s.phase);
      if (steps % 17 === 0) {
        let raw = JSON.stringify(s),
          copy = new Game(s.players, () => 0.4);
        copy.s = prepare(JSON.parse(raw));
        copy.rng = rng;
        assert.equal(JSON.stringify(copy.s), raw);
        g = copy;
        s = g.s;
        summary.restoredStates++;
        inc(summary.restorePhases, s.phase);
      }
      if (s.phase === "roll") {
        if (g.p.jail && g.p.free.length && rng() < 0.5) g.leaveJail(true);
        for (let t of BOARD)
          if (t.type === "property" && s.owners[t.id] === s.turn)
            for (let x of g.group(t)) {
              let j = s.owners[x.id];
              if (j !== undefined && j !== s.turn && g.p.cash > x.price + 1000)
                g.trade(j, 0, x.id, x.price);
            }
        for (let t of BOARD) {
          let o = g.options(t.id);
          if (o.release && g.p.cash > 3000 && rng() < 0.15)
            g.manage(t.id, "release");
          if (o.build && g.p.cash > t.house + 800 && rng() < 0.75)
            g.manage(t.id, "build");
        }
        g.roll();
      } else if (s.phase === "card") {
        summary.cards[s.card.deck][s.card.index]++;
        g.resolveCard();
      } else if (s.phase === "buy") {
        if (g.p.cash >= g.tile.price && rng() < 0.75) g.buy();
        else g.auction();
      } else if (s.phase === "auction") {
        const a = s.auction,
          p = s.players[a.bidder],
          amount = a.bid + 5 * (1 + Math.floor(rng() * 20)),
          cap = Math.min(BOARD[a.id - 1].price, p.cash);
        if (amount <= cap && rng() < 0.7) {
          inc(summary.actions, "actual_bid");
          g.bid(amount);
        } else {
          inc(summary.actions, "actual_pass");
          g.pass();
        }
      } else if (s.phase === "end") g.end();
      else if (s.phase === "debt") {
        const t = BOARD.find((t) => Object.keys(g.options(t.id)).length);
        if (t) {
          let o = g.options(t.id);
          let key =
            ["sell", "clear", "pledge"].find((k) => Object.hasOwn(o, k)) ||
            Object.keys(o)[0];
          g.manage(t.id, key);
        } else {
          inc(
            summary.bankruptcies,
            Number.isInteger(s.credit[s.debt]) ? "player" : "bank",
          );
          g.bankrupt();
        }
      } else throw Error("unexpected phase " + s.phase);
      invariant(g);
    }
    summary.games++;
    summary.maxSteps = Math.max(summary.maxSteps, steps);
    if (g.s.phase === "won") {
      summary.winners++;
      let finalRaw = JSON.stringify(g.s),
        finalCopy = new Game(g.s.players, () => 0.4);
      finalCopy.s = prepare(JSON.parse(finalRaw));
      assert.equal(JSON.stringify(finalCopy.s), finalRaw);
      summary.restoredStates++;
      inc(summary.restorePhases, "won");
    } else summary.limitReached++;
  } catch (e) {
    summary.failures.push({ run, steps, seed, error: e.stack, state: g.s });
    summary.games++;
  }
}
if (summary.failures.length || summary.winners !== 200) {
  console.error(JSON.stringify(summary.failures[0]));
  process.exitCode = 1;
}
console.log(
  JSON.stringify(
    {
      ...summary,
      failures: summary.failures.map((f) => ({
        run: f.run,
        steps: f.steps,
        error: f.error,
      })),
    },
    null,
    2,
  ),
);
