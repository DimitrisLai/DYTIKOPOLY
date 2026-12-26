"use strict";
(function () {
  const { BOARD, APOFASI, ENTOLI, purchasable } =
    typeof module !== "undefined"
      ? require("./data.js")
      : {
          BOARD: globalThis.DYT_DATA.BOARD,
          APOFASI: globalThis.DYT_DATA.APOFASI,
          ENTOLI: globalThis.DYT_DATA.ENTOLI,
          purchasable: globalThis.DYT_DATA.purchasable,
        };
  class Game {
    constructor(players, rng = Math.random) {
      this.rng = rng;
      this.s = {
        version: 2,
        levels: {},
        mort: {},
        credit: {},
        players: players.map((p) => ({
          name: p.name,
          token: p.token,
          cash: 15000,
          pos: 1,
          jail: 0,
          free: [],
          out: false,
        })),
        owners: {},
        turn: 0,
        round: 1,
        phase: "roll",
        dice: [0, 0],
        doubles: 0,
        extra: false,
        card: null,
        auction: null,
        logs: [],
        notice: "Ρίξε τα ζάρια για να ξεκινήσεις.",
        debt: null,
        decks: { apofasi: this.shuffle(), entoli: this.shuffle() },
      };
      this.log("Η παρτίδα ξεκίνησε. 15.000 δρχ. ανά παίκτη.");
    }
    shuffle() {
      let a = Array.from({ length: 16 }, (_, i) => i);
      for (let i = 15; i > 0; i--) {
        let j = Math.floor(this.rng() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    }
    get p() {
      return this.s.players[this.s.turn];
    }
    get tile() {
      return BOARD[this.p.pos - 1];
    }
    log(t) {
      this.s.logs.unshift(t);
      this.s.logs = this.s.logs.slice(0, 100);
      this.s.notice = t;
    }
    pay(i, amount, to = null) {
      let p = this.s.players[i];
      p.cash -= amount;
      if (p.cash < 0) this.s.credit[i] = to;
      if (to !== null) this.s.players[to].cash += amount;
    }
    dice() {
      return [1 + Math.floor(this.rng() * 6), 1 + Math.floor(this.rng() * 6)];
    }
    checkDebt() {
      const s = this.s;
      let i = s.players.findIndex((p) => !p.out && p.cash < 0);
      if (i >= 0) {
        s.debt = i;
        s.phase = "debt";
        this.log(
          s.players[i].name +
            " χρειάζεται " +
            -s.players[i].cash +
            " δρχ. για να καλύψει το χρέος.",
        );
        return true;
      }
      while (s.queue?.length && !this.p.out) {
        this.pay(s.turn, 500, s.queue.shift());
        if (this.p.cash < 0) return this.checkDebt();
      }
      if (s.phase === "debt") {
        s.debt = null;
        s.phase = "end";
        if (this.p.out) this.advance();
        else if (s.pending) {
          let n = s.pending;
          s.pending = 0;
          this.move(n);
        } else this.log("Το χρέος καλύφθηκε.");
      }
      return false;
    }
    get actor() {
      return this.s.debt ?? this.s.turn;
    }
    group(t) {
      return t.type === "property"
        ? BOARD.filter((x) => x.type === "property" && x.group === t.group)
        : [t];
    }
    stock(i) {
      let houses = 0,
        hotels = 0;
      for (let [k, n] of Object.entries(this.s.levels)) {
        if (i !== undefined && this.s.owners[k] !== i) continue;
        if (n === 5) hotels++;
        else houses += n;
      }
      return { houses, hotels };
    }
    options(id) {
      const s = this.s,
        t = BOARD[id - 1],
        i = this.actor,
        p = s.players[i];
      if (
        !["roll", "buy", "end", "debt"].includes(s.phase) ||
        s.owners[id] !== i
      )
        return {};
      let g = this.group(t),
        l = g.map((x) => s.levels[x.id] || 0),
        n = s.levels[id] || 0;
      let { houses, hotels } = this.stock(),
        v = t.price / 2,
        o = {};
      if (s.mort[id]) {
        if (p.cash >= v * 1.1 - 0.01) o.release = -Math.round(v * 1.1);
        return o;
      }
      if (!Math.max(...l)) o.pledge = v;
      if (t.house) {
        if (
          g.every((x) => s.owners[x.id] === i && !s.mort[x.id]) &&
          p.cash >= t.house &&
          n === Math.min(...l) &&
          n < 5 &&
          (n === 4 ? hotels < 12 : houses < 32)
        )
          o.build = -t.house;
        if (n && n === Math.max(...l) && (n < 5 || houses <= 28))
          o.sell = t.house / 2;
        if (n && houses > 28 && l.includes(5))
          o.clear = (l.reduce((a, b) => a + b) * t.house) / 2;
      }
      return o;
    }
    manage(id, key) {
      const o = this.options(id);
      if (!Object.hasOwn(o, key)) return;
      let s = this.s,
        p = s.players[this.actor],
        t = BOARD[id - 1];
      p.cash += o[key];
      if (key === "clear") this.group(t).forEach((x) => delete s.levels[x.id]);
      else if (["build", "sell"].includes(key))
        s.levels[id] = (s.levels[id] || 0) + (key === "build" ? 1 : -1);
      else s.mort[id] = key === "pledge";
      this.log(p.name + " · " + t.name + " · " + o[key] + " δρχ.");
      this.checkDebt();
    }
    tradable(i) {
      return BOARD.filter(
        (t) =>
          this.s.owners[t.id] === i &&
          !this.s.mort[t.id] &&
          this.group(t).every((x) => !this.s.levels[x.id]),
      );
    }
    trade(j, a, b, cash) {
      let s = this.s,
        i = s.turn,
        q = s.players[j];
      if (
        !["roll", "end"].includes(s.phase) ||
        !q ||
        q.out ||
        i === j ||
        !Number.isInteger(cash) ||
        cash % 5 ||
        cash > this.p.cash ||
        -cash > q.cash ||
        (!a && !b)
      )
        return false;
      if (
        (a && !this.tradable(i).some((t) => t.id === a)) ||
        (b && !this.tradable(j).some((t) => t.id === b))
      )
        return false;
      if (a) s.owners[a] = j;
      if (b) s.owners[b] = i;
      this.p.cash -= cash;
      q.cash += cash;
      this.log("Συμφωνία μεταξύ " + this.p.name + " και " + q.name + ".");
      return true;
    }
    bankrupt() {
      const s = this.s,
        i = s.debt,
        p = s.players[i];
      if (
        s.phase !== "debt" ||
        BOARD.some((t) => Object.keys(this.options(t.id)).length)
      )
        return;
      const j = s.credit[i],
        q = s.players[j];
      if (
        !p ||
        p.out ||
        p.cash >= 0 ||
        (j !== null && (!Number.isInteger(j) || !q || q.out || j === i))
      )
        return;
      if (q) {
        q.cash += p.cash;
        q.free.push(...p.free);
      } else for (let c of p.free) s.decks[c.deck].push(c.index);
      for (let k in s.owners)
        if (s.owners[k] === i) {
          if (q) s.owners[k] = j;
          else {
            delete s.owners[k];
            delete s.mort[k];
          }
        }
      if (i === s.turn) {
        s.queue = [];
        delete s.utilityDice;
      }
      p.out = true;
      p.free = [];
      p.cash = 0;
      s.pending = 0;
      s.debt = null;
      this.log(p.name + " αποχώρησε λόγω χρεοκοπίας.");
      if (s.players.filter((x) => !x.out).length === 1) {
        s.turn = s.players.findIndex((x) => !x.out);
        s.phase = "won";
        this.log("🏆 Νίκη για " + this.p.name + "!");
      } else this.checkDebt();
    }
    roll(d = this.dice()) {
      if (this.s.phase !== "roll") return;
      this.s.dice = d;
      const sum = d[0] + d[1],
        dbl = d[0] === d[1];
      this.log(`${this.p.name}: ζαριά ${d[0]} + ${d[1]} = ${sum}.`);
      this.s.extra = false;
      if (this.p.jail) {
        if (dbl) {
          this.p.jail = 0;
          this.log(`${this.p.name} βγήκε από τη φυλακή με διπλές.`);
        } else if (this.p.jail < 3) {
          this.p.jail++;
          this.s.phase = "end";
          this.log("Παραμένεις στη φυλακή.");
          return;
        } else {
          this.p.jail = 0;
          this.pay(this.s.turn, 500);
          if (this.checkDebt()) {
            this.s.pending = sum;
            return;
          }
          this.log("Τρίτη αποτυχημένη ζαριά: πληρωμή 500 δρχ. και έξοδος.");
        }
      } else {
        this.s.doubles = dbl ? this.s.doubles + 1 : 0;
        if (this.s.doubles >= 3) {
          this.jail();
          return;
        }
        this.s.extra = dbl;
      }
      this.move(sum);
    }
    move(n, opts = {}) {
      let old = this.p.pos;
      let next = ((((old - 1 + n) % 40) + 40) % 40) + 1;
      if (n > 0 && old - 1 + n >= 40) {
        this.p.cash += 2000;
        this.log(`${this.p.name}: πέρασμα από Βαρδάρι +2.000 δρχ.`);
      }
      this.p.pos = next;
      this.land(opts);
    }
    go(id, opts = {}) {
      let n = (id - this.p.pos + 40) % 40;
      if (n === 0 && id === 1) {
        this.p.cash += 2000;
        this.land(opts);
      } else this.move(n, opts);
    }
    jail() {
      this.p.pos = 11;
      this.p.jail = 1;
      this.s.extra = false;
      this.s.doubles = 0;
      this.s.phase = "end";
      this.log(`${this.p.name} πηγαίνει στη φυλακή.`);
    }
    leaveJail(free = false) {
      if (this.s.phase !== "roll" || !this.p.jail) return;
      if (free) {
        if (!this.p.free.length) return;
        let c = this.p.free.pop();
        this.s.decks[c.deck].push(c.index);
      } else {
        if (this.p.cash < 500) return;
        this.pay(this.s.turn, 500);
      }
      this.p.jail = 0;
      this.log(`${this.p.name}: έξοδος από τη φυλακή.`);
    }
    rent(t, owner, opts = {}) {
      if (this.s.mort[t.id]) return 0;
      if (this.s.levels[t.id]) return t.rents[this.s.levels[t.id]];
      let own = this.s.owners;
      if (t.type === "property") {
        return (
          t.rents[0] *
          (BOARD.filter(
            (x) => x.type === "property" && x.group === t.group,
          ).every((x) => own[x.id] === owner)
            ? 2
            : 1)
        );
      }
      let count = BOARD.filter(
        (x) => x.type === t.type && own[x.id] === owner,
      ).length;
      if (t.type === "bus")
        return [0, 250, 500, 1000, 2000][count] * (opts.bus ? 2 : 1);
      let sum = this.s.dice.reduce((a, b) => a + b, 0);
      if (opts.utility) {
        let d = this.dice();
        sum = d[0] + d[1];
        this.s.utilityDice = d.slice();
        this.log(`Νέα ζαριά υπηρεσίας: ${d.join(" + ")}.`);
        return sum * 100;
      }
      return sum * (count === 2 ? 100 : 40);
    }
    land(opts = {}) {
      let t = this.tile,
        i = this.s.turn,
        o = this.s.owners[t.id];
      this.s.phase = "end";
      this.log(`${this.p.name} → ${t.name} (Νο ${t.id}).`);
      if (purchasable(t)) {
        if (o === undefined) {
          this.s.phase = "buy";
          return;
        }
        if (o !== i) {
          let r = this.rent(t, o, opts);
          this.pay(i, r, o);
          this.log(
            `${this.p.name} πληρώνει ${r.toLocaleString("el-GR")} δρχ. στον/στην ${this.s.players[o].name}.`,
          );
        }
      } else if (t.type === "tax") {
        this.pay(i, t.price);
        this.log(`Πρόστιμο: ${t.price.toLocaleString("el-GR")} δρχ.`);
      } else if (t.type === "gotojail") {
        this.jail();
      } else if (["apofasi", "entoli"].includes(t.type)) {
        let deck = this.s.decks[t.type];
        let ix = deck.shift();
        this.s.card = { deck: t.type, index: ix };
        this.s.phase = "card";
      }
      this.checkDebt();
    }
    resolveCard() {
      if (this.s.phase !== "card") return;
      let c = this.s.card,
        card = (c.deck === "apofasi" ? APOFASI : ENTOLI)[c.index];
      this.s.card = null;
      this.s.phase = "end";
      if (card[2] !== "free") this.s.decks[c.deck].push(c.index);
      this.log(card[0] + " " + card[1]);
      let [, , action, value] = card;
      switch (action) {
        case "cash":
          this.pay(this.s.turn, -value);
          break;
        case "go":
          this.go(value);
          break;
        case "back":
          this.move(-value);
          break;
        case "jail":
          this.jail();
          break;
        case "free":
          this.p.free.push(c);
          break;
        case "each":
          this.s.players.forEach((p, i) => {
            if (i !== this.s.turn && !p.out) {
              if (value > 0) this.pay(i, value, this.s.turn);
              else (this.s.queue ??= []).push(i);
            }
          });
          break;
        case "repair": {
          let { houses, hotels } = this.stock(this.s.turn);
          let cost =
            c.deck === "apofasi"
              ? 400 * houses + 1150 * hotels
              : 250 * houses + 1000 * hotels;
          this.pay(this.s.turn, cost);
          this.log("Επισκευές · " + cost + " δρχ.");
          break;
        }
        case "bus":
        case "utility": {
          let target =
            BOARD.find((t) => t.id > this.p.pos && t.type === action) ||
            BOARD.find((t) => t.type === action);
          this.go(target.id, { [action]: true });
          break;
        }
      }
      this.checkDebt();
    }
    availableTitle() {
      const t = this.tile;
      return (
        !!t &&
        !this.p.out &&
        purchasable(t) &&
        !Object.hasOwn(this.s.owners, t.id)
      );
    }
    buy() {
      if (
        this.s.phase !== "buy" ||
        !this.availableTitle() ||
        this.p.cash < this.tile.price
      )
        return;
      this.s.owners[this.tile.id] = this.s.turn;
      this.p.cash -= this.tile.price;
      this.log(`${this.p.name} αγόρασε: ${this.tile.name}.`);
      this.s.phase = "end";
    }
    auction() {
      if (this.s.phase !== "buy" || !this.availableTitle()) return;
      this.s.auction = {
        id: this.tile.id,
        bid: 0,
        leader: null,
        bidder: this.s.turn,
        passed: [],
      };
      this.s.phase = "auction";
    }
    auctionReady() {
      const s = this.s,
        a = s.auction;
      const active = (i) =>
        Number.isInteger(i) && s.players[i] && !s.players[i].out;
      if (
        s.phase !== "auction" ||
        !a ||
        !this.availableTitle() ||
        a.id !== this.tile.id ||
        !active(a.bidder) ||
        !Array.isArray(a.passed) ||
        a.passed.includes(a.bidder) ||
        !a.passed.every(active) ||
        new Set(a.passed).size !== a.passed.length
      )
        return false;
      if (a.leader === null) return a.bid === 0;
      return (
        active(a.leader) &&
        a.leader !== a.bidder &&
        !a.passed.includes(a.leader) &&
        Number.isSafeInteger(a.bid) &&
        a.bid > 0 &&
        a.bid % 5 === 0 &&
        a.bid <= s.players[a.leader].cash
      );
    }
    bid(amount) {
      if (!this.auctionReady()) return;
      let a = this.s.auction,
        p = this.s.players[a.bidder];
      if (
        !Number.isSafeInteger(amount) ||
        amount <= a.bid ||
        amount % 5 ||
        amount > p.cash
      )
        return;
      a.bid = amount;
      a.leader = a.bidder;
      this.log(`${p.name}: προσφορά ${amount.toLocaleString("el-GR")} δρχ.`);
      this.auctionNext();
    }
    pass() {
      if (!this.auctionReady()) return;
      let a = this.s.auction;
      a.passed.push(a.bidder);
      this.auctionNext();
    }
    auctionNext() {
      let a = this.s.auction;
      let available = this.s.players
        .map((p, i) => i)
        .filter(
          (i) =>
            !this.s.players[i].out && !a.passed.includes(i) && i !== a.leader,
        );
      if (!available.length) {
        if (a.leader !== null) {
          this.s.owners[a.id] = a.leader;
          this.s.players[a.leader].cash -= a.bid;
          this.log(
            `${this.s.players[a.leader].name} κέρδισε τη δημοπρασία: ${a.bid.toLocaleString("el-GR")} δρχ.`,
          );
        } else this.log("Η δημοπρασία έληξε χωρίς αγοραστή.");
        this.s.auction = null;
        this.s.phase = "end";
        return;
      }
      for (let j = 1; j <= this.s.players.length; j++) {
        let i = (a.bidder + j) % this.s.players.length;
        if (available.includes(i)) {
          a.bidder = i;
          return;
        }
      }
    }
    end() {
      if (this.s.phase !== "end") return;
      delete this.s.utilityDice;
      if (this.s.extra && !this.p.jail && !this.p.out) {
        this.s.extra = false;
        this.s.phase = "roll";
        this.log(`${this.p.name}: διπλές, ξαναρίξε.`);
        return;
      }
      this.advance();
    }
    advance() {
      let n = this.s.players.length;
      for (let j = 1; j <= n; j++) {
        let i = (this.s.turn + j) % n;
        if (!this.s.players[i].out) {
          if (i <= this.s.turn) this.s.round++;
          this.s.turn = i;
          break;
        }
      }
      this.s.doubles = 0;
      this.s.extra = false;
      this.s.phase = "roll";
      this.log(`Σειρά: ${this.p.name}.`);
    }
  }
  if (typeof module !== "undefined") module.exports = Game;
  else globalThis.Game = Game;
})();
