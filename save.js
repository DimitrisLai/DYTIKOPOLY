"use strict";
// One shared set of import rules for file loading, autosave resume and Node tests.
(function () {
  const { BOARD, TOKENS, APOFASI, ENTOLI, purchasable } =
    typeof module !== "undefined" ? require("./data.js") : globalThis.DYT_DATA;
  const packs = { apofasi: APOFASI, entoli: ENTOLI };
  const phases = ["roll", "buy", "card", "auction", "end", "debt", "won"];
  const groups = new Map();
  for (const t of BOARD)
    if (t.type === "property") {
      if (!groups.has(t.group)) groups.set(t.group, []);
      groups.get(t.group).push(t.id);
    }
  const int = (v, min, max) => Number.isSafeInteger(v) && v >= min && v <= max;
  const obj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  const unique = (a) => new Set(a).size === a.length;
  const pair = (a) =>
    Array.isArray(a) && a.length === 2 && a.every((x) => int(x, 1, 6));
  const canonical = (k) => Number.isInteger(+k) && String(+k) === k;
  const text = (s) => typeof s === "string" && s.length <= 1024;
  function check(condition, message) {
    if (!condition) throw new Error(message);
  }
  function cardsOK(s, tile) {
    if (!obj(s.decks) || Object.keys(s.decks).length !== 2) return false;
    const seen = { apofasi: new Set(), entoli: new Set() };
    function take(deck, index, held = false) {
      if (
        typeof deck !== "string" ||
        !Object.hasOwn(packs, deck) ||
        !int(index, 0, packs[deck].length - 1) ||
        seen[deck].has(index)
      )
        return false;
      if (held && packs[deck][index][2] !== "free") return false;
      seen[deck].add(index);
      return true;
    }
    for (const k of Object.keys(packs)) {
      const a = s.decks[k];
      if (
        !Array.isArray(a) ||
        !a.length ||
        a.length > packs[k].length ||
        !a.every((ix) => take(k, ix))
      )
        return false;
    }
    for (const p of s.players)
      for (const c of p.free) {
        if (!obj(c) || !take(c.deck, c.index, true)) return false;
      }
    if (s.phase === "card") {
      if (
        !obj(s.card) ||
        s.card.deck !== tile.type ||
        !take(s.card.deck, s.card.index)
      )
        return false;
    } else if (s.card !== null) return false;
    return Object.keys(packs).every((k) => seen[k].size === packs[k].length);
  }
  function propertyOK(s, active) {
    if (!obj(s.owners) || !obj(s.levels) || !obj(s.mort)) return false;
    const title = (k) =>
      canonical(k) && int(+k, 1, BOARD.length) && purchasable(BOARD[+k - 1]);
    for (const [k, i] of Object.entries(s.owners))
      if (!title(k) || !active(i)) return false;
    for (const [k, value] of Object.entries(s.mort)) {
      if (
        !title(k) ||
        !Object.hasOwn(s.owners, k) ||
        typeof value !== "boolean"
      )
        return false;
    }
    let houses = 0,
      hotels = 0;
    for (const [k, n] of Object.entries(s.levels)) {
      if (!title(k) || BOARD[+k - 1].type !== "property" || !int(n, 0, 5))
        return false;
      // v0.2 can retain a zero after the last house is sold and the deed is returned.
      if (n === 5) hotels++;
      else houses += n;
    }
    if (houses > 32 || hotels > 12) return false;
    for (const ids of groups.values()) {
      const levels = ids.map((id) => s.levels[id] || 0);
      if (!Math.max(...levels)) continue;
      const owner = s.owners[ids[0]];
      if (
        !active(owner) ||
        ids.some((id) => s.owners[id] !== owner || s.mort[id]) ||
        Math.max(...levels) - Math.min(...levels) > 1
      )
        return false;
    }
    return true;
  }
  function auctionOK(s, tile, active) {
    if (s.phase === "buy" || s.phase === "auction") {
      if (!purchasable(tile) || Object.hasOwn(s.owners, tile.id)) return false;
    }
    if (s.phase !== "auction") return s.auction === null;
    const a = s.auction;
    if (
      !obj(a) ||
      a.id !== tile.id ||
      !active(a.bidder) ||
      !Array.isArray(a.passed) ||
      !a.passed.every(active) ||
      !unique(a.passed) ||
      a.passed.includes(a.bidder)
    )
      return false;
    if (a.leader === null) return a.bid === 0;
    return (
      active(a.leader) &&
      a.leader !== a.bidder &&
      !a.passed.includes(a.leader) &&
      int(a.bid, 5, s.players[a.leader].cash) &&
      a.bid % 5 === 0
    );
  }
  function debtsOK(s, active) {
    if (!obj(s.credit)) return false;
    const index = (i) => int(i, 0, s.players.length - 1);
    // Closed debts remain in older exports. Only an outstanding claim must
    // have a creditor who is still in the game.
    for (const [k, to] of Object.entries(s.credit)) {
      if (
        !canonical(k) ||
        !index(+k) ||
        (to !== null && (!index(to) || to === +k))
      )
        return false;
    }
    const queue = s.queue === undefined ? [] : s.queue;
    const pending = s.pending === undefined ? 0 : s.pending;
    if (!Array.isArray(queue) || !int(pending, 0, 12)) return false;
    const debtors = s.players
      .map((p, i) => (p.cash < 0 ? i : -1))
      .filter((i) => i >= 0);
    if (s.phase !== "debt")
      return !debtors.length && s.debt === null && !queue.length && !pending;
    if (!active(s.debt) || s.debt !== debtors[0]) return false;
    for (const i of debtors) {
      const to = s.credit[i];
      if (to !== null && !active(to)) return false;
      if (i !== s.turn && to !== s.turn) return false;
    }
    if (debtors.includes(s.turn) && debtors.length > 1) return false;
    if (queue.length) {
      const to = s.credit[s.turn];
      if (s.debt !== s.turn || !active(to) || pending) return false;
      const remaining = s.players
        .map((_, i) => i)
        .filter((i) => active(i) && i !== s.turn && i > to);
      if (
        remaining.length !== queue.length ||
        !queue.every((i, j) => i === remaining[j])
      )
        return false;
    }
    if (pending) {
      const p = s.players[s.turn];
      if (
        s.debt !== s.turn ||
        s.credit[s.turn] !== null ||
        p.pos !== 11 ||
        p.jail !== 0 ||
        s.dice[0] === s.dice[1] ||
        s.extra ||
        pending !== s.dice[0] + s.dice[1]
      )
        return false;
    }
    return true;
  }
  function prepare(input) {
    check(
      obj(input) && [1, 2].includes(input.version),
      "Άγνωστη έκδοση αρχείου παρτίδας.",
    );
    let s = input;
    if (s.version === 1) {
      check(
        s.phase !== "debt" &&
          s.debt === null &&
          !(Array.isArray(s.players) && s.players.some((p) => p?.cash < 0)),
        "Η v0.1 δεν κατέγραφε τον πιστωτή. Δεν είναι δυνατή η μεταφορά παρτίδας με εκκρεμές χρέος.",
      );
      s = { mort: {}, levels: {}, credit: {}, ...s, version: 2 };
    }
    const ps = s.players;
    check(
      Array.isArray(ps) &&
        int(ps.length, 2, 6) &&
        ps.every(
          (p) =>
            obj(p) &&
            text(p.name) &&
            p.name.trim().length > 0 &&
            p.name.length <= 28 &&
            int(p.token, 0, TOKENS.length - 1) &&
            Number.isSafeInteger(p.cash) &&
            int(p.pos, 1, BOARD.length) &&
            int(p.jail, 0, 3) &&
            (!p.jail || p.pos === 11) &&
            typeof p.out === "boolean" &&
            Array.isArray(p.free) &&
            p.free.length <= 2 &&
            (!p.out || (!p.free.length && p.cash === 0)),
        ) &&
        unique(ps.map((p) => p.token)),
      "Έλεγξε παίκτες, πιόνια, θέσεις και υπόλοιπα.",
    );
    const active = (i) => int(i, 0, ps.length - 1) && !ps[i].out;
    const count = ps.filter((p) => !p.out).length;
    check(
      active(s.turn) &&
        phases.includes(s.phase) &&
        (s.phase === "won" ? count === 1 : count > 1) &&
        Number.isSafeInteger(s.round) &&
        s.round >= 1,
      "Ασυνεπής σειρά παικτών ή φάση παρτίδας.",
    );
    const p = ps[s.turn],
      tile = BOARD[p.pos - 1];
    check(
      (pair(s.dice) ||
        (Array.isArray(s.dice) &&
          s.dice.length === 2 &&
          s.dice.every((x) => x === 0))) &&
        int(s.doubles, 0, 2) &&
        typeof s.extra === "boolean" &&
        (!s.doubles || (pair(s.dice) && s.dice[0] === s.dice[1])) &&
        (!s.extra ||
          (s.doubles > 0 &&
            s.phase !== "roll" &&
            (!p.jail || s.phase === "won"))) &&
        (!p.jail || ["roll", "end", "won"].includes(s.phase)) &&
        (s.utilityDice === undefined ||
          (pair(s.utilityDice) &&
            ["debt", "end"].includes(s.phase) &&
            tile.type === "utility")),
      "Ασυνεπή στοιχεία ζαριάς ή φυλακής.",
    );
    check(
      Array.isArray(s.logs) &&
        s.logs.length <= 100 &&
        s.logs.every(text) &&
        text(s.notice),
      "Μη έγκυρο ιστορικό παρτίδας.",
    );
    check(cardsOK(s, tile), "Λείπει κάρτα ή υπάρχει ασυμφωνία στις τράπουλες.");
    check(
      propertyOK(s, active),
      "Ασυμφωνία στους τίτλους, στα κτίσματα ή στις υποθήκες.",
    );
    check(auctionOK(s, tile, active), "Μη έγκυρη αγορά ή δημοπρασία.");
    check(
      debtsOK(s, active),
      "Ασυνεπή στοιχεία χρέους, πιστωτή ή εκκρεμούς πληρωμής.",
    );
    return s;
  }
  function valid(s) {
    try {
      prepare(s);
      return true;
    } catch {
      return false;
    }
  }
  const api = { prepare, valid };
  if (typeof module !== "undefined") module.exports = api;
  else globalThis.DYT_SAVE = api;
})();
