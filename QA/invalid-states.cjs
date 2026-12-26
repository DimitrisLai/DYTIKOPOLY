"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { BOARD } = require("../data.js");
// The independent v0.2 review supplied these 42 invalid state variants.
const mutations = [
  [
    "duplicate-token",
    "01-buy.json",
    (s) => (s.players[1].token = s.players[0].token),
  ],
  ["empty-deck", "02-card.json", (s) => (s.decks.apofasi = [])],
  [
    "duplicate-deck-cards",
    "01-buy.json",
    (s) => (s.decks.apofasi = Array(16).fill(0)),
  ],
  [
    "card-present-in-deck-and-pending",
    "02-card.json",
    (s) => s.decks.apofasi.push(7),
  ],
  [
    "invalid-free-card-null",
    "01-buy.json",
    (s) => (s.players[0].free = [null]),
  ],
  [
    "non-free-card-held",
    "01-buy.json",
    (s) => (s.players[0].free = [{ deck: "apofasi", index: 0 }]),
  ],
  [
    "out-of-range-auction-leader",
    "03-auction.json",
    (s) => (s.auction.leader = 100),
  ],
  ["missing-auction-leader", "03-auction.json", (s) => delete s.auction.leader],
  ["negative-auction-bid", "03-auction.json", (s) => (s.auction.bid = -100)],
  ["auction-start-square", "03-auction.json", (s) => (s.auction.id = 1)],
  ["auction-owned-title", "03-auction.json", (s) => (s.owners[4] = 1)],
  [
    "auction-passed-invalid",
    "03-auction.json",
    (s) => (s.auction.passed = [100, "x", 0, 0]),
  ],
  ["auction-bidder-out", "03-auction.json", (s) => (s.players[0].out = true)],
  ["debt-outside-debt-phase", "01-buy.json", (s) => (s.debt = 100)],
  [
    "negative-balance-in-roll",
    "04-build.json",
    (s) => (s.players[0].cash = -100),
  ],
  ["active-turn-is-bankrupt", "01-buy.json", (s) => (s.players[0].out = true)],
  [
    "all-players-bankrupt",
    "01-buy.json",
    (s) => s.players.forEach((p) => (p.out = true)),
  ],
  ["won-with-two-active-players", "01-buy.json", (s) => (s.phase = "won")],
  ["owner-of-start-square", "01-buy.json", (s) => (s.owners[1] = 0)],
  ["fractional-board-owner-key", "01-buy.json", (s) => (s.owners["1.5"] = 0)],
  [
    "owner-is-bankrupt",
    "01-buy.json",
    (s) => {
      s.players[1].out = true;
      s.owners[4] = 1;
    },
  ],
  [
    "build-on-bus",
    "04-build.json",
    (s) => {
      s.owners[6] = 0;
      s.levels[6] = 1;
    },
  ],
  ["unowned-house", "01-buy.json", (s) => (s.levels[2] = 1)],
  [
    "unbalanced-building-group",
    "04-build.json",
    (s) => (s.levels = { 2: 5, 4: 0 }),
  ],
  [
    "hotel-and-mortgage",
    "04-build.json",
    (s) => {
      s.levels = { 2: 5, 4: 5 };
      s.mort[2] = true;
    },
  ],
  [
    "house-stock-overflow",
    "04-build.json",
    (s) => {
      for (const t of BOARD.filter((t) => t.type === "property")) {
        s.owners[t.id] = 0;
        s.levels[t.id] = 4;
      }
    },
  ],
  [
    "hotel-stock-overflow",
    "04-build.json",
    (s) => {
      for (const t of BOARD.filter((t) => t.type === "property")) {
        s.owners[t.id] = 0;
        s.levels[t.id] = 5;
      }
    },
  ],
  ["invalid-creditor", "05-win.json", (s) => (s.credit[0] = 100)],
  ["missing-creditor-v2", "05-win.json", (s) => (s.credit = {})],
  ["debt-player-is-out", "05-win.json", (s) => (s.players[0].out = true)],
  ["jail-invalid-negative", "01-buy.json", (s) => (s.players[0].jail = -1)],
  ["jail-not-on-jail-square", "01-buy.json", (s) => (s.players[0].jail = 1)],
  ["nonboolean-out-string", "01-buy.json", (s) => (s.players[1].out = "false")],
  [
    "unsafe-integer-cash",
    "01-buy.json",
    (s) => (s.players[0].cash = 9007199254740992),
  ],
  ["negative-round", "01-buy.json", (s) => (s.round = -5)],
  ["nonboolean-extra-string", "01-buy.json", (s) => (s.extra = "false")],
  ["invalid-doubles", "01-buy.json", (s) => (s.doubles = 99)],
  ["arbitrary-pending-movement", "01-buy.json", (s) => (s.pending = 999)],
  ["self-payment-queue", "01-buy.json", (s) => (s.queue = [0, 0])],
  ["buy-start-square", "01-buy.json", (s) => (s.players[0].pos = 1)],
  ["buy-already-owned-title", "01-buy.json", (s) => (s.owners[4] = 1)],
  ["mortgage-string-false", "04-build.json", (s) => (s.mort[2] = "false")],
];

function generate() {
  return mutations.map(([id, file, mutate]) => {
    const state = JSON.parse(
      fs.readFileSync(path.join(__dirname, "..", "Tests", file), "utf8"),
    );
    mutate(state);
    return { id, state };
  });
}
module.exports = generate;
if (require.main === module) process.stdout.write(JSON.stringify(generate()));
