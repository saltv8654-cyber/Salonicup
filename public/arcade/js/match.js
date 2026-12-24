// SALONICUP ARCADE — μηχανή αγώνα 5x5 (φυσική, AI, κόλπα, πανηγυρισμοί)
(function (SC) {
  const G = SC.G;
  const { PW, PH, GH, GD, BAR, CY } = G;
  const DT = 1 / 60;
  const GRAV = 240;
  const { clamp, rand, dist, lerp } = SC;
  let UID = 0;

  // Βασικές θέσεις (0 = δική μας εστία, 1 = αντίπαλη)
  const BASE = [{ x: 0.02, y: 0.5 }, { x: 0.24, y: 0.3 }, { x: 0.24, y: 0.7 }, { x: 0.56, y: 0.33 }, { x: 0.6, y: 0.67 }];
  const ROLE = ['gk', 'def', 'def', 'fwd', 'fwd'];
  // Σχηματισμοί 5x5 (4 παίκτες γηπέδου): [βάθος 0..1 από τη δική μας εστία, πλάτος 0..1, θέση]
  const FORMS = {
    '2-2': [[0.24, 0.3, 'def'], [0.24, 0.7, 'def'], [0.56, 0.33, 'fwd'], [0.6, 0.67, 'fwd']],
    '1-2-1': [[0.22, 0.5, 'def'], [0.42, 0.24, 'mid'], [0.42, 0.76, 'mid'], [0.64, 0.5, 'fwd']],
    '2-1-1': [[0.24, 0.3, 'def'], [0.24, 0.7, 'def'], [0.44, 0.5, 'mid'], [0.64, 0.5, 'fwd']],
    '1-1-2': [[0.22, 0.5, 'def'], [0.4, 0.5, 'mid'], [0.6, 0.3, 'fwd'], [0.6, 0.7, 'fwd']],
    '1-3': [[0.22, 0.5, 'def'], [0.5, 0.2, 'fwd'], [0.56, 0.5, 'fwd'], [0.5, 0.8, 'fwd']],
  };
  // Τακτικά στυλ: line = πόσο ψηλά η ομάδα, press = ένταση πίεσης, width = πλάτος, direct = κάθετο παιχνίδι, shoot = διάθεση για σουτ
  const STYLES = {
    bal: { n: 'ΙΣΟΡΡΟΠΙΑ', line: 0, press: 0, width: 1, direct: 0.5, shoot: 1 },
    att: { n: 'ΕΠΙΘΕΤΙΚΟ', line: 0.06, press: 0.3, width: 1.1, direct: 0.6, shoot: 1.2 },
    def: { n: 'ΑΜΥΝΤΙΚΟ', line: -0.08, press: -0.4, width: 0.85, direct: 0.45, shoot: 0.85 },
    press: { n: 'ΨΗΛΟ ΠΡΕΣΙΝΓΚ', line: 0.07, press: 1, width: 1, direct: 0.55, shoot: 1, two: true },
    counter: { n: 'ΑΝΤΕΠΙΘΕΣΗ', line: -0.06, press: -0.2, width: 0.95, direct: 0.9, shoot: 1.1, counter: true },
    poss: { n: 'ΚΑΤΟΧΗ', line: 0.02, press: 0.35, width: 1.15, direct: 0.2, shoot: 0.85 },
  };
  SC.TACTICS = { FORMS, STYLES };
  const hashStr = (t) => { let h = 7; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) >>> 0; return h; };
  // σταθερό «προφίλ» τακτικής για κάθε ομάδα του υπολογιστή (ίδιο σε κάθε αγώνα)
  SC.TACTICS.cpu = (t) => { const h = hashStr(t.name || ''); return { form: Object.keys(FORMS)[h % 5], style: ['bal', 'poss', 'counter', 'att', 'bal'][(h >> 3) % 5] }; };
  SC.TACTICS.mine = () => { const c = SC.settings.tac || {}; return { form: FORMS[c.form] ? c.form : '2-2', style: STYLES[c.style] ? c.style : 'bal' }; };
  const TAUNTS = { kneel: 'ΓΛΙΣΤΡΑΕΙ ΣΤΑ ΓΟΝΑΤΑ!', plane: 'ΑΕΡΟΠΛΑΝΑΚΙ!', cheer: 'ΓΙΑΑΑΑ!', shh: 'ΣΣΣΣ! ΗΣΥΧΙΑ!', ear: 'ΔΕΝ ΣΑΣ ΑΚΟΥΩ!', fist: 'ΕΛΑ ΡΕ!', dance: 'ΧΟΡΟΣ!' };

  const CXK = ['human', 'ctrl', 'prev', 'mode', 'buffer', 'charge', 'charging', 'chargeK', 'chargeT', 'switchCd', 'swLabelT', 'swT', 'swList', 'swIdx', 'lockCtrl'];
  class Match {
    constructor(o) {
      this.o = o;
      this.uid = ++UID;
      this.demo = !!o.demo;
      this.human = o.human ?? null; // 0 = γηπεδούχος, 1 = φιλοξενούμενη, null = CPU vs CPU
      // online: ο host τρέχει τον αγώνα με δύο ανθρώπους, ο guest μόνο δείχνει ό,τι στέλνει ο host
      this.online = o.online || null;
      this.dual = o.online === 'host';
      this.guest = o.online === 'guest';
      this.evq = [];
      if (this.dual) {
        this.human = 0; this._in = 0;
        this.cx = [{ input: SC.input }, { input: o.remoteInput, human: 1, ctrl: null, prev: {}, mode: null, buffer: null, charge: 0, charging: null, chargeK: 0, chargeT: 0, switchCd: 0, swLabelT: -9, swT: 0, swList: null, swIdx: 0, lockCtrl: null }];
        // όσες συναρτήσεις διαβάζουν χειρισμό τρέχουν «στην πλευρά» του παίκτη που αφορούν
        ['take', 'humanShoot', 'aimDir', 'humanPass', 'doTrick', 'oneTouch', 'standTackle', 'shoulder', 'slide', 'longBall', 'throughBall', 'chip'].forEach((k) => {
          const f = this[k]; if (!f) return;
          this[k] = (p, ...a) => (p && p.team ? this.withSide(p.team.side, () => f.call(this, p, ...a)) : f.call(this, p, ...a));
        });
      }
      if (this.guest) this.human = 1;
      this.leagueName = o.home.league && o.home.league.name;
      const kits = SC.pickKits(o.home, o.away);
      this.teams = [this.mkTeam(o.home, kits[0], 0, 1), this.mkTeam(o.away, kits[1], 1, -1)];
      this.ball = { x: PW / 2, y: CY, z: 0, vx: 0, vy: 0, vz: 0, owner: null, lastTouch: null, passTo: null, passFrom: null, shot: null, spin: 0, dx: 1, dy: 0, trail: [], aft: 0, curve: 0, lastPass: null };
      const refc = ['#151515', '#f5d800', '#00b4d8', '#e6e6e6'].sort((x, y) => Math.min(SC.cdist(y, kits[0].shirt), SC.cdist(y, kits[1].shirt)) - Math.min(SC.cdist(x, kits[0].shirt), SC.cdist(x, kits[1].shirt)))[0];
      this.ref = { x: PW / 2 - 30, y: CY + 60, vx: 0, vy: 0, yx: 0, yy: -1, phase: 0, spd: 0, kit: { shirt: refc, second: '#151515', pat: 'solid', shorts: '#151515', socks: '#151515', band: refc }, look: { skin: '#e3b08a', hair: '#2a2a2a', style: 1, boots: '#111' }, num: null };
      this.halfLen = o.halfLen || SC.settings.half;
      this.half = 1; this.clock = 0; this.t = 0;
      this.shake = 0; this.slow = 0; this.slowAcc = 0;
      this.parts = []; this.floats = []; this.flares = []; this.banner = null;
      this.net = [{ amt: 0, y: CY, z: 5, v: 0 }, { amt: 0, y: CY, z: 5, v: 0 }];
      this.prev = {}; this.mode = null; this.buffer = null;
      this.charge = 0; this.charging = null; this.switchCd = 0;
      this.ctrl = null; this.lockCtrl = null;
      this.chantT = rand(6, 12); this.chant = null; this.crowdMood = 'idle';
      this.active = true; this.paused = false;
      if (o.pro) {
        const T = this.teams[o.pro.side], p = T.players.find((x) => x.isPro), pr = o.pro.prof;
        if (p) { p.look = pr.look; this.lockCtrl = p; }
      }
      this.kickoff(0);
      SC.R.follow(this, true);
      this.say(SC.up(o.home.name) + ' - ' + SC.up(o.away.name), 'ΣΕΝΤΕΡ', 1.6, '#FF7A2F', true);
    }

    mkTeam(t, kit, side, dir) {
      const T = { t, kit, side, dir, score: 0, r: 70 + ((t.r || 70) - 70) * 0.55, players: [], bench: [], subs: 0, stats: { shots: 0, on: 0, passes: 0, passOk: 0, tackles: 0, saves: 0, poss: 0, tricks: 0, fouls: 0, yel: 0, red: 0, scorers: [] }, off: [] };
      if (!this.o.online && this.human !== null && side !== this.human) T.r = clamp(T.r + [-8, 3, 10][SC.settings.diff ?? 1], 45, 99);
      const o = this.o;
      const sq = (o.squads && o.squads[side]) || SC.squad(t, o.pro && o.pro.side === side ? o.pro : null);
      const lu = sq.slice(0, 5);
      T.bench = sq.slice(5).map((b) => ({ name: b.name, num: b.num, fit: 1, e: b, look: SC.look((b.num || 0) * 131 + side * 17 + (t.name.length * 13) + 3) }));
      lu.forEach((pl, i) => {
        const gk = i === 0;
        // χαρακτηριστικά: ταχύτητα, επιτάχυνση, σουτ, πάσα, ντρίμπλα, δύναμη, αντοχή, άμυνα
        const at = SC.fullAttrs(SC.playerAttrs(t, pl, ROLE[i]), ROLE[i], t.id + '|' + pl.name);
        const spd = (gk ? 74 : 60) * (0.86 + (at.pac / 100) * 0.24);
        T.players.push({
          team: T, i, role: ROLE[i], name: pl.name, num: pl.num, base: BASE[i],
          x: 0, y: 0, z: 0, vz: 0, vx: 0, vy: 0, dx: 0, dy: 0, fx: dir, fy: 0, yx: dir, yy: 0, phase: rand(0, 6), spd: 0,
          state: 'ok', st: 0, pose: '', poseT: 0, fallen: false,
          kickCd: 0, tackleCd: 0, trickCd: 0, immune: 0, hold: 0, decT: 0, tgt: null, speed: spd, stam: 1, diveDir: 1, touchT: 0, call: 0,
          kit: SC.kitFor(kit, gk), look: SC.look((pl.num || i) * 131 + side * 17 + (t.name.length * 13) + 3), isPro: !!pl.pro, fit: 1, run: null,
          attrs: at, agi: 0.78 + ((at.acc * 0.4 + at.agi * 0.6) / 100) * 0.4, e: pl, pos: ROLE[i], foot: ((pl.num || i) * 7 + t.name.length) % 5 === 0 ? 'l' : 'r',
          s: { g: 0, a: 0, sh: 0, on: 0, pa: 0, po: 0, tk: 0, lost: 0, tr: 0 },
        });
      });
      // αρχική τακτική: ο παίκτης από τις ρυθμίσεις του, ο υπολογιστής από το «προφίλ» της ομάδας
      if (this.o.online) this.setTactic(T, '2-2', 'bal', true);
      else if (this.human === side) { const c = SC.TACTICS.mine(); this.setTactic(T, c.form, c.style, true); }
      else { const c = SC.TACTICS.cpu(t); this.setTactic(T, c.form, c.style, true); }
      T.style0 = T.tac.style;
      return T;
    }

    // ---------- Τακτική ----------
    setTactic(T, form, style, quiet) {
      if (!FORMS[form]) form = '2-2';
      if (!STYLES[style]) style = 'bal';
      T.tac = { form, style }; T.st = STYLES[style];
      // οι αμυντικοί παίρνουν τις πιο πίσω θέσεις, μετά οι υπόλοιποι (από πάνω προς τα κάτω)
      const slots = FORMS[form].slice().sort((a, c) => a[0] - c[0] || a[1] - c[1]);
      const out = T.players.filter((p) => p.i > 0).sort((a, c) => (a.role === 'def' ? 0 : 1) - (c.role === 'def' ? 0 : 1) || a.base.y - c.base.y);
      out.forEach((p, k) => { const sl = slots[k]; p.base = { x: sl[0], y: sl[1] }; p.pos = sl[2]; });
      if (!quiet && this.dual) this.evq.push(['t', T.side, form, style]);
    }
    // ο υπολογιστής αλλάζει τακτική ανάλογα με το σκορ, τον χρόνο και την κατοχή
    adaptTactics() {
      if (this.t - (this.tacT || 0) < 8) return;
      this.tacT = this.t;
      const min = this.minute();
      this.teams.forEach((T) => {
        if (this.isHumanTeam(T) || this.o.online) return;
        const O = this.other(T), diff = T.score - O.score, tot = (T.stats.poss + O.stats.poss) || 1, theirs = O.stats.poss / tot;
        let st = T.style0;
        if (diff < 0 && min >= 40) st = diff <= -2 || min >= 52 ? 'press' : 'att';
        else if (diff > 0 && min >= 45) st = theirs > 0.55 ? 'counter' : 'def';
        else if (theirs > 0.62 && min >= 10) st = 'press';
        if (st !== T.tac.style) {
          this.setTactic(T, T.tac.form, st);
          if (this.human !== null) this.say('ΤΑΚΤΙΚΗ: ' + STYLES[st].n, SC.abbr ? SC.abbr(T.t.name) : '', 1.4, '#cfd8dc', true);
        }
      });
    }

    other(T) { return this.teams[1 - T.side]; }
    goalX(T) { return T.dir > 0 ? PW : 0; }
    ownX(T) { return T.dir > 0 ? 0 : PW; }
    snd(n, ...a) { if (this.dual) this.evq.push(['s', n, ...a]); if (!this.demo && SC.sfx[n]) return SC.sfx[n](...a); }
    // μηνύματα στην οθόνη: κρατάμε μόνο τα μεγάλα (ομάδες στην έναρξη, ΓΚΟΛ), όχι «απόκρουση», «δοκάρι», κόλπα κ.λπ.
    say(text, sub, t = 1.6, color = '#ffffff', big = false) { if (big) { this.banner = { text, sub, t, max: t, color, big }; if (this.dual) this.evq.push(['b', text, sub, t, color]); } }
    float() {}
    // δυσκολία για τον υπολογιστή: -1 εύκολο, 0 κανονικό, +1 δύσκολο (μόνο όταν παίζει άνθρωπος εναντίον υπολογιστή)
    dk(T) { return this.human === null || this.dual || this.isHumanTeam(T) ? 0 : [-1, 0, 1][SC.settings.diff ?? 1]; }
    isHumanTeam(T) { return this.dual || (this.human !== null && T.side === this.human); }
    // ---- δύο άνθρωποι στον ίδιο αγώνα (online host): εναλλαγή «πλευράς» ----
    withSide(side, fn) {
      if (!this.dual || this._in === side) return fn();
      const prev = this._in;
      this._saveCx(prev); this._loadCx(side);
      try { return fn(); } finally { this._saveCx(side); this._loadCx(prev); }
    }
    _saveCx(i) { const c = this.cx[i]; CXK.forEach((k) => (c[k] = this[k])); c.input = SC.input; }
    _loadCx(i) { const c = this.cx[i]; CXK.forEach((k) => (this[k] = c[k])); SC.input = c.input; this._in = i; }
    ctrlFor(side) { if (!this.dual) return side === this.human ? this.ctrl : null; return side === this._in ? this.ctrl : this.cx[side].ctrl; }
    isCtrl(p) { return this.dual ? p === this.ctrlFor(p.team.side) : this.human !== null && p === this.ctrl; }
    minute() { return Math.min(30, Math.floor((this.clock / this.halfLen) * 30)) + (this.half - 1) * 30; }
    all() { return this.teams[0].players.concat(this.teams[1].players); }

    // ποιος κάνει τη σέντρα (και μετά από αποβολή, όταν η ομάδα έχει λιγότερους παίκτες)
    koTaker(T) { return T.players.find((p) => p.i === 3) || T.players.filter((p) => p.role !== 'gk').sort((a, c) => c.base.x - a.base.x)[0] || T.players[0]; }
    kickoff(side) {
      this.teams.forEach((T) => {
        const kt = this.koTaker(T), k2 = T.players.find((p) => p.i === 4 && p !== kt) || T.players.find((p) => p.role !== 'gk' && p !== kt);
        T.players.forEach((p) => {
          let nx = [0.02, 0.2, 0.2, 0.42, 0.42][p.i];
          let ny = p.base.y;
          if (T.side === side && p === kt) { nx = 0.495; ny = 0.5; }
          else if (T.side === side && p === k2) { nx = 0.44; ny = 0.62; }
          p.x = T.dir > 0 ? nx * PW : (1 - nx) * PW; p.y = ny * PH;
          Object.assign(p, { vx: 0, vy: 0, dx: 0, dy: 0, z: 0, vz: 0, state: 'ok', fx: T.dir, fy: 0, yx: T.dir, yy: 0, hold: 0, kickCd: 0, pose: '', fallen: false });
        });
      });
      Object.assign(this.ball, { x: PW / 2, y: CY, z: 0, vx: 0, vy: 0, vz: 0, owner: null, passTo: null, passFrom: null, shot: null, trail: [], aft: 0, curve: 0 });
      this.koSide = side; this.state = 'kickoff'; this.timer = 1.4;
      const T = this.teams[side];
      if (this.dual) { [0, 1].forEach((s) => this.withSide(s, () => (this.ctrl = this.koTaker(this.teams[s])))); return; }
      if (this.lockCtrl) this.ctrl = this.lockCtrl;
      else if (this.isHumanTeam(T)) this.ctrl = this.koTaker(T);
      else if (this.human !== null) this.ctrl = this.koTaker(this.teams[this.human]);
    }

    // ================= ΕΝΗΜΕΡΩΣΗ =================
    update() {
      if (this.guest) return this.guestUpdate();
      if (!this.active || this.paused) return;
      if (this.slow > 0) { this.slow -= DT; this.slowAcc += 0.33; if (this.slowAcc < 1) { this.updateFx(DT * 0.33); return; } this.slowAcc -= 1; }
      this.t += DT;
      if (this.banner) { this.banner.t -= DT; if (this.banner.t <= 0) this.banner = null; }
      this.shake *= 0.88;
      this.updateFx(DT);
      this.updateCrowd();
      const st = this.state;
      if (st === 'kickoff') {
        this.timer -= DT;
        this.all().forEach((p) => { p.fx = p.team.dir; p.fy = 0; p.dx = p.dy = 0; });
        this.anim();
        if (this.timer <= 0) {
          const k = this.koTaker(this.teams[this.koSide]);
          this.take(k); k.decT = 0.35;
          this.state = 'play'; this.snd('whistle', 1);
        }
        SC.R.follow(this); return;
      }
      if (st === 'goal') {
        this.timer -= DT;
        if (this.replay && this.replayStep()) { SC.R.follow(this); return; }
        this.celebrate();
        this.updateBall(); this.updateRef(); SC.R.follow(this);
        if (this.goalRec > 0) { this.goalRec -= DT; this.record(); }
        if (this.timer <= 0) { this.camMode = null; if (this.checkHalf()) return; this.kickoff(1 - this.lastScorer); }
        return;
      }
      if (st === 'out') {
        if (this.half === 2 && this.t - (this.subT || 0) > 20) { this.subT = this.t; this.teams.forEach((T) => this.aiSubs(T)); }
        this.timer -= DT;
        this.all().forEach((p) => { if (p.role !== 'gk') this.formation(p, p.team === this.ball.owner.team ? 1 : -1, 0.6); else { p.dx = p.dy = 0; } });
        this.movePlayers(); this.updateBall(); this.updateRef(); SC.R.follow(this);
        if (this.timer <= 0) this.state = 'play';
        return;
      }
      if (st === 'set') { this.updateSet(); return; }
      if (st !== 'play') { SC.R.follow(this); return; }

      this.adaptTactics();
      this.assignRoles();
      // ο τερματοφύλακάς σου κρατάει τη μπάλα: εσύ αποφασίζεις την πάσα (μέχρι 5")
      const gh = this.gkHolding();
      if (this.dual) [0, 1].forEach((s) => this.withSide(s, () => (gh && gh.team.side === s ? this.humanGK(gh) : this.humanUpdate())));
      else if (gh) this.humanGK(gh); else if (this.human !== null) this.humanUpdate();
      this.record();
      this.all().forEach((p) => {
        if (p === gh) return;
        const mine = this.dual ? this.isCtrl(p) && !(gh && gh.team === p.team) : !gh && p === this.ctrl && this.human !== null;
        if (!mine) { if (p.role === 'gk') this.aiGK(p); else this.aiOutfield(p); }
      });
      this.movePlayers();
      this.gkProtect();
      this.tackles();
      this.updateFoul();
      if (this.state !== 'play') return;
      this.updateBall();
      this.updateRef();
      if (this.state !== 'play') return;
      this.claim();
      if (this.ball.owner) this.ball.owner.team.stats.poss += DT;
      this.clock += DT;
      if (this.clock >= this.halfLen) this.endHalf();
      SC.R.follow(this);
    }

    // ================= ΕΠΑΝΑΛΗΨΗ ΓΚΟΛ =================
    record() {
      this.hist = this.hist || [];
      this.recN = (this.recN || 0) + 1;
      if (this.recN % 2) return;
      this.hist.push(this.snapshot());
      if (this.hist.length > 170) this.hist.shift();
    }
    // βήμα της ακολουθίας: πανηγυρισμός → επανάληψη → κοντινό. Επιστρέφει true όσο «παίζει» η επανάληψη.
    replayStep() {
      const R = this.replay, I = SC.input;
      const skip = !this.dual && !this.guest && (I.a1 || I.a2 || I.a3 || I.a4) && R.phase !== 'wait';
      if (R.phase === 'wait') { R.delay -= DT; if (R.delay <= 0) { R.saved = this.snapshot(); R.frames = this.hist.slice(R.start); R.phase = 'play'; R.t = 0; this.camMode = { k: 'replay', angle: R.angle, side: this.ball.x < PW / 2 ? 0 : 1 }; this.snd('whistle', 0.4); } return false; }
      if (R.phase === 'play') {
        R.t += DT * R.speed;
        const f = R.t * 30, a = Math.floor(f), F = R.frames;
        if (a >= F.length - 1 || skip) {
          // τέλος επανάληψης: επιστροφή στον πανηγυρισμό, κοντινό στον σκόρερ
          this.setFrame(R.saved, R.saved, 1);
          R.phase = 'close'; R.cl = skip ? 0 : 2.0;
          this.camMode = R.scorer && !skip ? { k: 'close', p: R.scorer } : null;
          if (skip) { this.timer = Math.min(this.timer, 0.8); this.replay = null; }
          return false;
        }
        this.setFrame(F[a], F[a + 1], f - a);
        return true;
      }
      if (R.phase === 'close') {
        R.cl -= DT;
        if (R.cl <= 0 || skip) { this.camMode = null; this.replay = null; if (skip) this.timer = Math.min(this.timer, 0.6); }
      }
      return false;
    }
    // θέσεις/στάσεις από ένα στιγμιότυπο (χωρίς σκορ, χρόνο ή κατάσταση αγώνα)
    setFrame(a, b, k) {
      const L = (x, y) => x + (y - x) * k, all = this.all();
      all.forEach((p, i) => {
        const A = a.p[i] || b.p[i], B = b.p[i]; if (!B) return;
        p.x = L(A[0], B[0]); p.y = L(A[1], B[1]); p.z = L(A[2], B[2]);
        p.yx = L(A[3], B[3]); p.yy = L(A[4], B[4]);
        p.phase = B[5]; p.spd = L(A[6], B[6]); p.pose = B[7]; p.poseT = B[8]; p.state = B[9]; p.fallen = !!B[10]; p.diveDir = B[11]; p.kfoot = B[13] ? 'l' : 'r'; p.getup = !!B[14];
      });
      const bl = this.ball;
      bl.x = L(a.b[0], b.b[0]); bl.y = L(a.b[1], b.b[1]); bl.z = L(a.b[2], b.b[2]); bl.spin = b.b[3];
      if (b.rf && this.ref) { const R = this.ref, A = a.rf || b.rf; R.x = L(A[0], b.rf[0]); R.y = L(A[1], b.rf[1]); R.yx = b.rf[2]; R.yy = b.rf[3]; R.phase = b.rf[4]; R.spd = b.rf[5]; }
    }

    // ================= ONLINE =================
    // στιγμιότυπο του αγώνα που στέλνει ο host στον guest (~30 φορές το δευτερόλεπτο)
    snapshot() {
      const r = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100;
      const all = this.all(), b = this.ball, R = this.ref;
      const c1 = this.ctrlFor(1), sp = this.state === 'set' && this.sp;
      return {
        t: r2(this.t), c: r2(this.clock), h: this.half, st: this.state, s: [this.teams[0].score, this.teams[1].score],
        sc: this.scoringTeam ? this.scoringTeam.side : -1, sh: r(this.shake), cm: this.crowdMood,
        d: this.teams[0].dir,
        b: [r(b.x), r(b.y), r(b.z), r2(b.spin || 0), b.owner ? all.indexOf(b.owner) : -1],
        p: all.map((p) => [r(p.x), r(p.y), r(p.z || 0), r2(p.yx), r2(p.yy), r2(p.phase || 0), r(p.spd || 0), p.pose || '', r2(p.poseT || 0), p.state, p.fallen ? 1 : 0, p.diveDir || 1, r2(p.holdT || 0), p.kfoot === 'l' ? 1 : 0, p.getup ? 1 : 0]),
        rf: R ? [r(R.x), r(R.y), r2(R.yx), r2(R.yy), r2(R.phase || 0), r(R.spd || 0)] : null,
        n: this.net.map((q) => [r2(q.amt), r(q.y), r(q.z)]),
        k: c1 ? all.indexOf(c1) : -1, m: this.cx ? this.cx[1].mode : null,
        sp: sp ? [sp.kind, all.indexOf(sp.taker)] : null,
        rp: this.replay && this.replay.phase === 'play' ? 1 : 0,
        cm: this.camMode ? [this.camMode.k, this.camMode.p ? all.indexOf(this.camMode.p) : -1, this.camMode.angle || '', this.camMode.side || 0] : null,
      };
    }

    // ο guest δεν τρέχει τον αγώνα: δείχνει τα στιγμιότυπα του host με ομαλή μετάβαση (interpolation)
    guestUpdate() {
      const S = SC.net.snaps;
      if (this.banner) { this.banner.t -= DT; if (this.banner.t <= 0) this.banner = null; }
      this.shake *= 0.88;
      this.updateFx(DT);
      if (!S.length) return;
      const last = S[S.length - 1], D = SC.net.mode === 'p2p' ? 0.1 : 0.16;
      if (this.rt == null || this.rt < last.t - D - 0.3 || this.rt > last.t + 0.05) this.rt = last.t - D;
      else this.rt = Math.min(this.rt + DT, last.t);
      let a = S[0], b = last;
      for (let i = S.length - 1; i >= 0; i--) if (S[i].t <= this.rt) { a = S[i]; b = S[i + 1] || S[i]; break; }
      while (S.length > 2 && S[1].t < this.rt - 0.5) S.shift();
      const k = b.t > a.t ? clamp((this.rt - a.t) / (b.t - a.t), 0, 1) : 1;
      this.applySnap(a, b, k);
      this.updateCrowd();
      SC.R.follow(this);
    }

    applySnap(a, b, k) {
      const L = (x, y) => x + (y - x) * k, all = this.all();
      const prevSt = this.state;
      this.t = L(a.t, b.t); this.clock = b.c; this.half = b.h; this.state = b.st;
      this.teams[0].score = b.s[0]; this.teams[1].score = b.s[1];
      if (b.d !== this.teams[0].dir) { this.teams[0].dir = b.d; this.teams[1].dir = -b.d; }
      this.scoringTeam = b.sc >= 0 ? this.teams[b.sc] : null; this.crowdMood = b.cm;
      if (b.sh > this.shake) this.shake = b.sh;
      all.forEach((p, i) => {
        const A = a.p[i] || b.p[i], B = b.p[i]; if (!B) return;
        p.x = L(A[0], B[0]); p.y = L(A[1], B[1]); p.z = L(A[2], B[2]);
        p.yx = L(A[3], B[3]); p.yy = L(A[4], B[4]); p.fx = p.yx; p.fy = p.yy;
        p.phase = B[5]; p.spd = L(A[6], B[6]); p.pose = B[7]; p.poseT = B[8]; p.state = B[9]; p.fallen = !!B[10]; p.diveDir = B[11]; p.holdT = B[12]; p.kfoot = B[13] ? 'l' : 'r'; p.getup = !!B[14];
      });
      const bl = this.ball;
      bl.x = L(a.b[0], b.b[0]); bl.y = L(a.b[1], b.b[1]); bl.z = L(a.b[2], b.b[2]); bl.spin = b.b[3];
      bl.owner = b.b[4] >= 0 ? all[b.b[4]] : null;
      if (b.rf && this.ref) { const R = this.ref, A = a.rf || b.rf; R.x = L(A[0], b.rf[0]); R.y = L(A[1], b.rf[1]); R.yx = b.rf[2]; R.yy = b.rf[3]; R.phase = b.rf[4]; R.spd = b.rf[5]; }
      b.n.forEach((q, i) => { if (this.net[i]) { this.net[i].amt = q[0]; this.net[i].y = q[1]; this.net[i].z = q[2]; } });
      this.ctrl = b.k >= 0 ? all[b.k] : null;
      if (b.m && b.m !== this.mode) { this.mode = b.m; SC.input.setMode && SC.input.setMode(b.m, false); }
      this.sp = b.sp ? { kind: b.sp[0], taker: all[b.sp[1]], T: all[b.sp[1]] ? all[b.sp[1]].team : null } : null;
      this.camMode = b.cm ? { k: b.cm[0], p: all[b.cm[1]] || null, angle: b.cm[2], side: b.cm[3] } : null;
      this.replayOn = !!b.rp;
      if (this.state === 'goal' && prevSt !== 'goal' && this.scoringTeam) {
        const T = this.scoringTeam;
        for (let i = 0; i < 90; i++) this.parts.push({ x: bl.x, y: bl.y, z: rand(8, 22), vx: rand(-80, 80), vy: rand(-80, 80), vz: rand(40, 140), g: 80, c: SC.pick([T.kit.shirt, T.kit.second, '#ffffff', '#FF7A2F', '#ffd23f']), life: rand(1.6, 3), sz: 0.6 });
      }
    }

    // γεγονότα από τον host: ήχοι, μεγάλα μηνύματα, αλλαγές παικτών
    netEvents(ev) {
      ev.forEach((e) => {
        if (e[0] === 's') { if (SC.sfx[e[1]]) SC.sfx[e[1]](...e.slice(2)); }
        else if (e[0] === 'b') this.banner = { text: e[1], sub: e[2], t: e[3], max: e[3], color: e[4], big: true };
        else if (e[0] === 't') this.setTactic(this.teams[e[1]], e[2], e[3], true);
        else if (e[0] === 'off') { const T = this.teams[e[1]], q = T.players.find((x) => x.name === e[2]); if (q) { T.players.splice(T.players.indexOf(q), 1); T.off.push(q); q.offField = true; } }
        else if (e[0] === 'sub') { const T = this.teams[e[1]], bi = T.bench.findIndex((q) => q.name === e[3]); if (bi >= 0) this.substitute(T, e[2], bi); }
      });
    }

    updateFx(dt) {
      this.parts = this.parts.filter((q) => {
        q.life -= dt; q.vz -= (q.g ?? 200) * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z = Math.max(0, q.z + q.vz * dt);
        q.vx *= 0.98; q.vy *= 0.98;
        return q.life > 0;
      });
      this.floats = this.floats.filter((f) => (f.t -= dt) > 0);
      this.flares = this.flares.filter((f) => { f.y -= 14 * dt; f.r += 6 * dt; f.a -= 0.18 * dt; return f.a > 0; });
      this.net.forEach((n) => { if (n.amt) { n.v = (n.v - n.amt * 60 * dt) * 0.9; n.amt += n.v * dt; if (Math.abs(n.amt) < 0.05 && Math.abs(n.v) < 0.1) n.amt = 0; } });
      if (this.chant) { this.chant.t -= dt; if (this.chant.t <= 0) this.chant = null; }
    }

    updateCrowd() {
      if (this.demo) { this.crowdMood = this.state === 'goal' ? 'cheer' : 'idle'; return; }
      this.crowdMood = this.state === 'goal' || (this.cheerT || 0) > this.t ? 'cheer' : this.chant ? 'chant' : 'idle';
      if (this.state === 'goal' && Math.random() < 0.5) {
        const T = this.scoringTeam, half = T.side === 0 ? [-250, PW / 2] : [PW / 2, PW + 250];
        this.flares.push({ x: rand(half[0], half[1]), y: rand(10, 60), r: 2, a: 0.55, c: SC.pick(['#ff3b2f', '#ff7a2f', '#ffd23f', T.kit.shirt]) });
      }
      if (this.state !== 'play') return;
      this.tenT = (this.tenT || 0) - DT;
      if (this.tenT <= 0) { this.tenT = 0.3; const b = this.ball; const d = Math.min(dist(b.x, b.y, 0, CY), dist(b.x, b.y, PW, CY)); SC.sfx.tension && SC.sfx.tension(clamp(1 - (d - 40) / 160, 0, 1)); }
      this.chantT -= DT;
      if (this.chantT <= 0 && !this.chant) {
        const c = SC.sfx.chant && SC.sfx.chant();
        if (c) { this.chant = { name: c.name, t: c.dur, side: Math.random() < 0.6 ? 0 : 1 }; this.chantT = c.dur + rand(8, 16); }
        else this.chantT = 10;
      }
    }

    checkHalf() {
      if (this.clock >= this.halfLen) { this.endHalf(); return true; }
      return false;
    }

    endHalf() {
      this.clock = this.halfLen;
      if (this.half === 1) {
        this.state = 'halftime'; this.snd('whistle', 2, true); this.say('ΗΜΙΧΡΟΝΟ', '', 2);
        this.o.onHalf && this.o.onHalf(this);
      } else {
        this.state = 'fulltime'; this.snd('whistle', 3, true); this.say('ΤΕΛΟΣ ΑΓΩΝΑ', '', 3);
        this.snd('crowd', false);
        this.o.onEnd && this.o.onEnd(this);
      }
    }

    // ---------- Αλλαγές ----------
    substitute(T, pi, bi) {
      const p = T.players[pi], bd = T.bench[bi];
      if (this.dual && p && bd && !p.isPro && T.subs < 5) this.evq.push(['sub', T.side, pi, bd.name]);
      if (!p || !bd || p.isPro || T.subs >= 5) return false;
      const out = { name: p.name, num: p.num, look: p.look, fit: p.fit, e: p.e };
      const at = SC.fullAttrs(SC.playerAttrs(T.t, bd.e || bd, p.role), p.role, T.t.id + '|' + bd.name);
      Object.assign(p, { name: bd.name, num: bd.num, look: bd.look, fit: bd.fit, stam: Math.min(1, bd.fit), run: null, e: bd.e, attrs: at, agi: 0.78 + ((at.acc * 0.4 + at.agi * 0.6) / 100) * 0.4, speed: (p.role === 'gk' ? 74 : 60) * (0.86 + (at.pac / 100) * 0.24), s: { g: 0, a: 0, sh: 0, on: 0, pa: 0, po: 0, tk: 0, lost: 0, tr: 0 } });
      T.bench[bi] = out; T.subs++;
      this.float(p, 'ΑΛΛΑΓΗ: ' + SC.up(bd.name).slice(0, 14), '#20c060', 1.6);
      return true;
    }
    aiSubs(T) {
      if (this.isHumanTeam(T)) return;
      T.players.filter((p) => !p.isPro).sort((a, c) => a.fit - c.fit).forEach((p) => {
        if (T.subs >= 5 || p.fit > 0.62) return;
        let bi = -1, bf = p.fit + 0.25;
        T.bench.forEach((b, i) => { if (b.fit > bf) { bf = b.fit; bi = i; } });
        if (bi >= 0) this.substitute(T, T.players.indexOf(p), bi);
      });
    }

    secondHalf() {
      this.teams.forEach((T) => { this.aiSubs(T); T.bench.forEach((b) => (b.fit = Math.min(1, b.fit + 0.15))); });
      this.half = 2; this.clock = 0;
      this.teams.forEach((T) => (T.dir *= -1));
      this.kickoff(1);
      this.say('Β΄ ΗΜΙΧΡΟΝΟ', '', 1.4, '#FF7A2F');
    }

    // ---------- Ανθρώπινος έλεγχος (κουμπιά επίθεσης / άμυνας τύπου FIFA Mobile, αίσθηση ISS) ----------
    // Επίθεση: a1 ΠΑΣΑ, a2 ΚΑΘΕΤΗ, a3 ΜΑΚΡΙΑ (κράτημα = δύναμη), a4 ΣΟΥΤ (κράτημα = δύναμη)
    // Άμυνα:   a1 ΚΛΕΨΙΜΟ, a2 ΠΙΕΣΗ (κράτημα), a3 ΣΩΜΑ, a4 ΤΑΚΛΙΝ · sw ΑΛΛΑΓΗ ΠΑΙΚΤΗ
    attackMode(T) {
      const b = this.ball;
      if (b.owner) return b.owner.team === T;
      if (b.passFrom) return b.passFrom.team === T;
      return !!(b.lastTouch && b.lastTouch.team === T && Math.hypot(b.vx, b.vy) > 40);
    }

    humanUpdate() {
      const I = SC.input, T = this.teams[this.human], b = this.ball;
      const pressed = (k) => I[k] && !this.prev[k];
      const released = (k) => !I[k] && this.prev[k];
      const att = this.attackMode(T);
      const mode = att ? 'att' : 'def';
      if (mode !== this.mode) { this.mode = mode; SC.input.setMode && SC.input.setMode(mode, !!this.lockCtrl); if (!att) { this.charging = null; this.charge = 0; } }
      this.switchCd -= DT;
      let p = this.ctrl;
      if (this.lockCtrl) p = this.ctrl = this.lockCtrl;
      else if (!p || p.role === 'gk' || p.team !== T) p = this.ctrl = this.nearest(T, b.x, b.y, null);
      const a = p.attrs;
      const fitK = 0.86 + 0.14 * p.fit;
      // κίνηση
      if (p.state === 'ok') {
        let ix = I.x, iy = I.y;
        this.a1T = I.a1 ? (this.a1T || 0) + DT : 0;
        // η πάσα έρχεται σε σένα: ο παίκτης πάει μόνος του να την παραλάβει (αν δεν τον κατευθύνεις)
        if (b.passTo === p && !b.owner && !ix && !iy) {
          const r = this.intercept(p, 1.0);
          const tx = r ? r.x : b.x, ty = r ? r.y : b.y, dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy) || 1;
          if (d > 2.5) { ix = (dx / d) * Math.min(1, d / 12); iy = (dy / d) * Math.min(1, d / 12); }
        }
        const pressing = !att && (I.a2 || (SC.settings.ctrl === 'simple' && this.a1T > 0.18)) && b.owner && b.owner.team !== T;
        // κράτημα πίεσης πάνω από 0.5": έρχεται και συμπαίκτης να βοηθήσει (teammate contain)
        this.pressT = pressing ? (this.pressT || 0) + DT : 0; T.helpPress = this.pressT > 0.5;
        if (pressing) {
          // ΠΙΕΣΗ: ο παίκτης κλείνει αυτόματα τον αντίπαλο, από τη μεριά της εστίας μας
          const o = b.owner, gx = this.ownX(T);
          const tx = o.x + o.vx * 0.25 + Math.sign(gx - o.x) * 5, ty = o.y + o.vy * 0.25;
          const dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy) || 1;
          ix = d > 3 ? dx / d : 0; iy = d > 3 ? dy / d : 0;
        }
        const moving = ix || iy;
        let sp = 52 + a.pac * 0.2;
        const drain = 0.2 * (1.35 - a.sta / 100);
        const wantSprint = (I.sprint || I.autoSprint || pressing) && moving && p.stam > 0.02;
        if (wantSprint) { sp += (24 + a.pac * 0.05) * clamp(p.stam / 0.3, 0.35, 1); p.stam = Math.max(0, p.stam - DT * drain * (pressing && !I.sprint ? 0.6 : 1)); p.sprinting = true; }
        else { p.stam = Math.min(p.fit, p.stam + DT * 0.24); p.sprinting = false; }
        if (b.owner === p) sp *= 0.94;
        if (p.burst > 0) { p.burst -= DT; sp *= 1.12; }
        sp *= fitK;
        const mag = Math.min(1, Math.hypot(ix, iy));
        p.dx = ix * sp; p.dy = iy * sp;
        if (moving) { const l = Math.hypot(ix, iy); p.fx = ix / l; p.fy = iy / l; }
        p.analog = mag;
        // JOCKEY: κοντά στον αντίπαλο κάτοχο (χωρίς σπριντ/πίεση) ο αμυντικός κοιτάει τη μπάλα και κινείται με πλάγια βήματα
        const oc = b.owner;
        p.jockey = !!(oc && oc.team !== T && !pressing && !p.sprinting && oc.role !== 'gk' && dist(p.x, p.y, oc.x, oc.y) < 26);
        if (p.jockey) { const dx = oc.x - p.x, dy = oc.y - p.y, l = Math.hypot(dx, dy) || 1; p.fx = dx / l; p.fy = dy / l; p.dx *= 0.86; p.dy *= 0.86; }
      } else p.stam = Math.min(p.fit, p.stam + DT * 0.16);

      if (b.owner === p) {
        // όλα τα κουμπιά επίθεσης: πάτημα = ενέργεια, κράτημα = περισσότερη δύναμη (μπάρα πάνω από τον παίκτη)
        const CH = { a1: ['pass', 0.8], a2: ['through', 0.8], a3: ['long', 0.7], a4: ['shoot', 0.6] };
        Object.keys(CH).forEach((k) => { if (pressed(k)) { this.charging = CH[k][0]; this.chargeK = k; this.charge = 0; this.chargeT = 0; } });
        if (this.charging && this.chargeK) {
          const k = this.chargeK;
          if (I[k]) { this.chargeT += DT; this.charge = Math.min(1, this.charge + DT / CH[k][1]); if (this.charging === 'shoot' && this.chargeT > 0.12 && p.state === 'ok') { p.pose = 'windup'; p.poseT = 0.1; } }
          else {
            const tap = this.chargeT < 0.12, pw = this.charge;
            const what = this.charging; this.charging = null; this.charge = 0;
            // χειρονομία στο κουμπί (ή U + πλήκτρο): πάνω = σκαφτό σουτ / κρεμαστή πάσα, πλάι = φάλτσο σουτ
            const g = I.bgest && I.bgest.k === k ? I.bgest.dir : I.kmod || null; SC.input.bgest = null;
            if (what === 'pass') { if (g === 'up') this.humanPass(p, true, 0.4); else if (SC.settings.ctrl === 'simple' && this.chargeT >= 0.3) this.throughBall(p, null, 0.5); else this.humanPass(p, false, SC.settings.ctrl === 'simple' || tap ? 0 : pw); }
            else if (what === 'through') this.throughBall(p, null, tap ? 0.35 : pw);
            else if (what === 'long') this.longBall(p, pw);
            else this.humanShoot(p, pw, g === 'up' ? 'chip' : g === 'side' ? 'finesse' : null);
          }
        }
        if (pressed('trick')) this.doTrick(p, true);
        // swipe στην οθόνη: κόλπο προς την κατεύθυνση της χειρονομίας
        if (I.swipe && !this.charging) { const sw = I.swipe; SC.input.swipe = null; this.doTrick(p, true, sw); }
        // swipe πάνω στο κουμπί ΣΠΡΙΝΤ & ΚΟΛΠΟ: κόλπο προς εκείνη την κατεύθυνση
        if (I.bgest && I.bgest.k === 'sprint' && I.bgest.v) { const g = I.bgest.v; SC.input.bgest = null; this.doTrick(p, true, g); }
        // ΚΙΝΗΣΗ: ο καλύτερος συμπαίκτης κάνει κίνηση στον χώρο πίσω από την άμυνα (μετά πάσα/κάθετη)
        if (pressed('sw') && !this.lockCtrl) this.callRun(p);
      } else if (att) {
        // η μπάλα έρχεται σε μας: πατήματα πριν φτάσει = πρώτη επαφή (one-touch)
        if (this.charging === 'shoot' && !I.a4) this.charging = null;
        ['a1', 'a2', 'a3', 'a4'].forEach((k) => { if (pressed(k) && !(k === 'a4' && this.timed && !this.timed.done)) this.buffer = { k, t: this.t }; });
        if (I.a4 && this.buffer && this.buffer.k === 'a4') this.buffer.p = Math.min(1, (this.buffer.p || 0.5) + DT / 0.6);
        if (pressed('sw')) { if (this.lockCtrl) { if (b.passFrom !== p) { p.call = 1.4; this.float(p, 'ΕΔΩ!', '#FF7A2F', 0.8); } } else this.switchCycle(T); }
      } else {
        this.charging = null; this.charge = 0;
        if (pressed('a1')) this.standTackle(p);
        if (pressed('a3')) this.shoulder(p);
        if (pressed('a4')) this.slide(p);
        if (pressed('sw') && !this.lockCtrl) this.switchCycle(T);
      }
      // χίμηξη για κλέψιμο: πηγαίνει γρήγορα στη μπάλα και κάνει το κλέψιμο όταν φτάσει
      if (p.lunge) {
        p.lunge.t -= DT; const o = b.owner;
        if (!o || o.team === T || p.lunge.t <= 0) p.lunge = null;
        else { const dx = b.x - p.x, dy = b.y - p.y, d = Math.hypot(dx, dy) || 1; p.dx = (dx / d) * 110; p.dy = (dy / d) * 110; p.fx = dx / d; p.fy = dy / d;
          if (Math.min(d, dist(p.x, p.y, o.x, o.y)) < 11.5) { p.lunge = null; p.tackleCd = 0; this.standTackle(p); } }
      }
      // όταν ο αντίπαλος πασάρει, ο έλεγχος πάει στον παίκτη μας που μπορεί να κλείσει τον παραλήπτη / να κόψει την πάσα
      if (!this.lockCtrl && !att && b.passTo && b.passFrom && b.passFrom.team !== T && b.lastPass && b.lastPass !== this._swPass && !I.a2) {
        this._swPass = b.lastPass;
        const q = b.passTo, gx = this.ownX(T);
        let best = null, bs = 1e9;
        T.players.forEach((c) => { if (c.role === 'gk' || c.state !== 'ok') return; const r = this.intercept(c, 1.1); const tq = dist(c.x, c.y, q.x, q.y) / c.speed; const sc = Math.min(r ? r.t : 9, tq + 0.25) - (Math.abs(c.x - gx) < Math.abs(q.x - gx) ? 0.15 : 0); if (sc < bs) { bs = sc; best = c; } });
        if (best && best !== p) { this.ctrl = best; this.switchCd = 0.5; p.lunge = null; }
      }
      // αυτόματη αλλαγή μόνο όταν ο παίκτης μας είναι πολύ μακριά από τη φάση
      const simple = SC.settings.ctrl === 'simple';
      if (!this.lockCtrl && !att && this.switchCd <= 0 && b.passTo !== p && !I.a2 && !(simple && I.a1)) {
        const n = this.nearest(T, b.x, b.y, null);
        if (n !== p && dist(p.x, p.y, b.x, b.y) - dist(n.x, n.y, b.x, b.y) > (simple ? 35 : 70)) { this.ctrl = n; this.switchCd = simple ? 0.6 : 1; }
      }
      this.checkTimed(I);
      // aftertouch: καμπύλη στο σουτ με το joystick
      if (b.aft > 0 && b.aftP === p && !b.owner) {
        const v = Math.hypot(b.vx, b.vy) || 1, nx = -b.vy / v, ny = b.vx / v;
        const s = I.x * nx + I.y * ny;
        // ήπια καμπύλη (εσκεμμένη κίνηση του joystick κάθετα στην πορεία), όχι «τηλεκατευθυνόμενη» μπάλα
        const k = Math.abs(s) > 0.35 ? s * 130 * DT : 0;
        b.vx += nx * k; b.vy += ny * k; b.aftLat = (b.aftLat || 0) * 0.9 + s * 130 * 0.1;
      }
      ['a1', 'a2', 'a3', 'a4', 'sw', 'trick'].forEach((k) => (this.prev[k] = I[k]));
    }

    // εκτέλεση εντολής που πατήθηκε πριν φτάσει η μπάλα
    oneTouch(p) {
      const bf = this.buffer; this.buffer = null;
      if (!bf || this.t - bf.t > 0.8) return;
      if (bf.k === 'a1') this.humanPass(p, false);
      else if (bf.k === 'a2') this.throughBall(p, null);
      else if (bf.k === 'a3') this.longBall(p, 0.6);
      else if (bf.k === 'a4') { this.humanShoot(p, bf.p || 0.7); this.float(p, 'ΠΡΩΤΗ ΠΡΟΣΠΑΘΕΙΑ!', '#ffd23f', 0.9); }
    }

    callRun(p) {
      const T = p.team, gx = this.goalX(T), [ax, ay] = this.aimDir(p);
      let q = null, bs = -1e9;
      T.players.forEach((c) => { if (c === p || c.role === 'gk' || c.state !== 'ok') return; const dx = c.x - p.x, dy = c.y - p.y, d = Math.hypot(dx, dy) || 1; const s = (c.x - p.x) * T.dir * 0.4 + ((dx * ax + dy * ay) / d) * 40 - Math.abs(d - 90) * 0.15; if (s > bs) { bs = s; q = c; } });
      if (!q) return;
      const tx = clamp(q.x + T.dir * clamp(Math.abs(gx - q.x) * 0.55, 40, 120), 12, PW - 12), ty = clamp(q.y + (CY - q.y) * 0.35, 14, PH - 14);
      q.run = { x: tx, y: ty, t: 1.9, called: true }; q.call = 0;
      this.float(q, 'ΚΙΝΗΣΗ!', '#2ef3ff', 0.8); this.snd('blip');
    }

    nearest(T, x, y, excl) {
      let best = null, bd = 1e9;
      T.players.forEach((p) => { if (p.role === 'gk' || p === excl) return; const d = dist(p.x, p.y, x, y); if (d < bd) { bd = d; best = p; } });
      return best;
    }
    switchPlayer(T, manual) {
      const b = this.ball;
      const n = this.nearest(T, b.x + b.vx * 0.2, b.y + b.vy * 0.2, manual ? this.ctrl : null);
      if (n) { this.ctrl = n; this.switchCd = 0.6; this.snd('blip'); }
    }
    // ΑΛΛΑΓΗ: 1ο πάτημα = ο καλύτερος (κοντά στη μπάλα και μπροστά από την εστία μας), επόμενα = κυκλικά
    switchCycle(T) {
      const b = this.ball, px = b.x + b.vx * 0.25, py = b.y + b.vy * 0.25, gx = this.ownX(T);
      if (!(this.swList && this.t - this.swT < 0.9)) {
        const score = (q) => dist(q.x, q.y, px, py) - ((Math.abs(q.x - gx) < Math.abs(px - gx)) ? 22 : 0);
        this.swList = T.players.filter((q) => q.role !== 'gk').sort((a, c) => score(a) - score(c));
        this.swIdx = this.swList[0] === this.ctrl ? 1 : 0;
      } else this.swIdx = (this.swIdx + 1) % this.swList.length;
      this.swT = this.t;
      this.ctrl = this.swList[this.swIdx]; this.switchCd = 1.2; this.swLabelT = this.t; this.snd('blip');
    }

    humanShoot(p, power, kind) {
      const T = p.team, dir = T.dir, a = p.attrs;
      const gx = this.goalX(T), dG = dist(p.x, p.y, gx, CY);
      const towardGoal = p.fx * dir > -0.3 || Math.abs(gx - p.x) < 200;
      if (!towardGoal) {
        const sp = 220 + power * 130;
        this.release(p, p.fx * sp, p.fy * sp, 40 + power * 60);
        this.snd('kick', power); return;
      }
      const I = SC.input;
      const aim = I.y ? I.y * (GH - 6) : rand(-10, 10);
      const acc = a ? 0.47 + (dG < 110 ? a.fin * 0.7 + a.sho * 0.3 : a.lon * 0.7 + a.sho * 0.3) / 250 : 0.71 + (T.r - 70) / 200;
      if (kind === 'chip' && dG < 230) { this.chip(p, aim, acc); this.armTimed(p); this.float(p, 'ΣΚΑΦΤΟ!', '#ffd23f', 0.7); return; }
      if (kind === 'finesse') {
        // φάλτσο (finesse): προς το μακρινό δοκάρι, «τυλίγεται» γύρω από τον τερματοφύλακα· πιο αργό, πιο εύστοχο με καλή τεχνική
        const far = (p.y > CY ? -1 : 1) * (GH - 8), fa = clamp(acc + 0.06 + (a ? (a.dri - 60) / 400 : 0), 0.1, 0.97);
        this.shoot(p, 0.4 + power * 0.35, I.y ? I.y * (GH - 7) : far, fa, false, 'place');
        if (this.ball.side) this.ball.side *= 1.6;
        this.float(p, 'ΦΑΛΤΣΟ!', '#ffd23f', 0.7); this.armTimed(p); return;
      }
      // πλασέ (λίγη δύναμη, χαμηλά και εύστοχα) / κανονικό / κανονιά (ρίσκο να φύγει άουτ)
      const style = power < 0.45 ? 'place' : power > 0.88 ? 'power' : 'normal';
      this.shoot(p, style === 'place' ? 0.25 + power * 0.5 : 0.3 + power * 0.7, aim, style === 'place' ? acc + 0.08 : acc, false, style);
      this.armTimed(p);
      if (style === 'power' && dG > 150) this.float(p, 'ΚΑΝΟΝΙΑ!', '#ff7a2f', 0.8);
      this.ball.aft = 0.35; this.ball.aftP = p; this.ball.curve = 0; this.ball.aftLat = 0;
    }

    // TIMED FINISHING: δεύτερο πάτημα του ΣΟΥΤ αμέσως μετά το λάκτισμα (0.05–0.16") = τέλειος χρονισμός (πιο εύστοχο),
    // αργότερο πάτημα (έως 0.35") = κακός χρονισμός (λίγο χειρότερο). Δεν είναι υποχρεωτικό.
    armTimed(p) { const b = this.ball; if (!b.shot) return; this.timed = { t: this.t, p, ideal: b.shot.ideal, done: false }; }
    checkTimed(I) {
      const tm = this.timed, b = this.ball; if (!tm || tm.done) return;
      const dt = this.t - tm.t;
      if (dt > 0.35 || !b.shot || b.shot.by !== tm.p) { this.timed = null; return; }
      if (!(I.a4 && !this.prev.a4)) return;
      tm.done = true; this.buffer = null;
      const B = b.kq || b, v = Math.hypot(B.vx, B.vy) || 1;
      if (dt >= 0.04 && dt <= 0.16 && tm.ideal) {
        // πορεία προς το σημείο που σημάδεψες (χωρίς το τυχαίο λάθος)
        const ux = tm.ideal[0], uy = tm.ideal[1], k = 0.75; let nx = B.vx / v * (1 - k) + ux * k, ny = B.vy / v * (1 - k) + uy * k; const nl = Math.hypot(nx, ny) || 1;
        B.vx = (nx / nl) * v * 1.04; B.vy = (ny / nl) * v * 1.04;
        this.float(tm.p, 'ΤΕΛΕΙΟ ΧΡΟΝΙΣΜΑ!', '#20c060', 0.9); this.snd('blip');
      } else {
        const e = rand(-1, 1) * 0.07, c = Math.cos(e), sn = Math.sin(e); [B.vx, B.vy] = [B.vx * c - B.vy * sn, B.vx * sn + B.vy * c];
        this.float(tm.p, 'ΚΑΚΟΣ ΧΡΟΝΙΣΜΟΣ', '#ff3b3b', 0.8);
      }
    }

    chip(p, aimY, acc) {
      const T = p.team, gx = this.goalX(T);
      const ty = CY + aimY * 0.6 + rand(-1, 1) * (1 - acc) * 20;
      const dx = gx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy) || 1;
      const t = Math.max(0.5, d / 150), zt = BAR - 6;
      const vz = (zt + (GRAV / 2) * t * t) / t;
      this.release(p, (dx / d) * (d / t) * 1.04, (dy / d) * (d / t) * 1.04, vz);
      this.ball.shot = { team: T, by: p, tried: false };
      this.ball.top = -0.9; // σκαφτό: κόντρα περιστροφή, «κάθεται» μετά το σκάσιμο
      p.pose = 'chip'; p.poseT = 0.26;
      T.stats.shots++; p.s.sh++;
      this.snd('kick', 0.3);
    }

    // κατεύθυνση από το joystick ή, αν δεν πατιέται, προς τα εκεί που κοιτάει ο παίκτης
    aimDir(p) {
      const I = SC.input;
      if (this.ctrl === p && (I.x || I.y)) { const l = Math.hypot(I.x, I.y); return [I.x / l, I.y / l]; }
      return [p.fx, p.fy];
    }
    laneBlocked(p, x, y) { return this.other(p.team).players.some((o) => this.segDist(o.x, o.y, p.x, p.y, x, y) < 8); }
    // κίνδυνος να κοπεί μια χαμηλή πάσα: φτάνει κάποιος αντίπαλος στη γραμμή πριν περάσει η μπάλα;
    passRisk(p, x, y) {
      const d = dist(p.x, p.y, x, y) || 1, sp = clamp(d * 1.6 + 55, 110, 290);
      let risk = 0;
      this.other(p.team).players.forEach((o) => {
        const t = clamp(((o.x - p.x) * (x - p.x) + (o.y - p.y) * (y - p.y)) / (d * d), 0.08, 0.95);
        const px = p.x + (x - p.x) * t, py = p.y + (y - p.y) * t;
        const tb = (d * t) / sp, to = Math.max(0, dist(o.x, o.y, px, py) - 6) / (o.speed * 1.1);
        risk = Math.max(risk, clamp(1 - (to - tb) / 0.35, 0, 1));
      });
      return risk;
    }

    // ΠΑΣΑ: έξυπνη επιλογή συμπαίκτη (κατεύθυνση + απόσταση + ελεύθερη γραμμή)
    // ΠΑΣΑ: πάντα σε συμπαίκτη. Με joystick προτιμά όσους είναι προς τα εκεί, χωρίς joystick διαλέγει την καλύτερη λύση.
    humanPass(p, lob, power = 0) {
      const T = p.team, I = SC.input;
      const aiming = this.ctrl === p && (I.x || I.y);
      const [fx, fy] = this.aimDir(p);
      const want = 40 + power * 220;
      let best = null, bs = 1e9;
      T.players.forEach((q) => {
        if (q === p || q.role === 'gk') return;
        const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy);
        if (d < 14 || d > 300) return;
        const dot = (dx * fx + dy * fy) / d;
        // με joystick: η κατεύθυνση μετράει πιο πολύ από την απόσταση (όποιος είναι εκεί που δείχνεις)
        let s = aiming ? (1 - dot) * 230 + (dot < 0.45 ? 400 : 0) : -(q.x - p.x) * T.dir * 0.25;
        s += aiming ? d * 0.12 : power ? Math.abs(d - want) * 0.2 + d * 0.08 : d * 0.28;
        const rk = this.passRisk(p, q.x, q.y);
        // επικίνδυνη πάσα (κόβεται): πολύ μεγαλύτερο «κόστος», ειδικά όταν δεν σημαδεύεις με το joystick
        s += rk * (aiming ? 150 : 260);
        q._risk = rk;
        let open = 60; this.other(T).players.forEach((o) => (open = Math.min(open, dist(o.x, o.y, q.x, q.y))));
        s -= open * 1.3;
        if (s < bs) { bs = s; best = q; }
      });
      if (!best) best = T.players[0] !== p ? T.players[0] : null;
      // η απλή πάσα είναι πάντα χαμηλή (ψηλά μόνο με τη ΜΑΚΡΙΑ ή για πολύ μεγάλη απόσταση)
      if (best) this.pass(p, best, lob || dist(p.x, p.y, best.x, best.y) > 240, power);
      else { const sp = (lob ? 170 : 150) + power * 120; this.release(p, fx * sp, fy * sp, lob ? 100 : 0, false, 'pass'); T.stats.passes++; p.s.pa++; this.snd('pass'); }
      this.passError(p);
    }
    passError(p) {
      if (!p.attrs) return;
      const b = this.ball, hum = this.isCtrl(p) || this.ctrl === p, mult = 1 + this.pressure(p) * (hum ? 1.6 : 0.9) + this.awk(p, b.vx, b.vy) * (hum ? 1.4 : 0.8);
      const e = rand(-1, 1) * (100 - (p.role === 'gk' ? p.attrs.dis : p.attrs.pas * 0.75 + (p.attrs.vis || p.attrs.pas) * 0.25)) / (hum ? 2600 : 1150) * mult, c = Math.cos(e), s = Math.sin(e);
      [b.vx, b.vy] = [b.vx * c - b.vy * s, b.vx * s + b.vy * c];
    }

    // ΚΑΘΕΤΗ: πάσα στον χώρο μπροστά από συμπαίκτη που ξεκινάει κίνηση προς την εστία
    throughBall(p, q, power = 0.35) {
      const T = p.team, gx = this.goalX(T);
      if (!q) {
        const [fx, fy] = this.aimDir(p);
        let bs = -1e9;
        T.players.forEach((c) => {
          if (c === p || c.role === 'gk') return;
          const dx = c.x - p.x, dy = c.y - p.y, d = Math.hypot(dx, dy) || 1;
          const dot = (dx * fx + dy * fy) / d;
          const prog = (c.x - p.x) * T.dir;
          let open = 60; this.other(T).players.forEach((o) => (open = Math.min(open, dist(o.x, o.y, c.x + T.dir * 50, c.y))));
          const s = dot * 80 + prog * 0.5 - Math.abs(d - 110) * 0.2 + open * 0.8 + (c.run && c.run.called ? 60 : 0);
          if (dot > -0.2 && s > bs) { bs = s; q = c; }
        });
      }
      if (!q) return this.humanPass(p, false);
      const [fx, fy] = this.aimDir(p);
      const lead = clamp(45 + Math.abs(gx - q.x) * 0.15, 40, 85) * (0.7 + power * 0.85);
      let tx = q.x + T.dir * lead, ty = q.y + (this.ctrl === p ? fy * 25 : (CY - q.y) * 0.25);
      tx = clamp(tx, 8, PW - 8); ty = clamp(ty, 10, PH - 10);
      const dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy) || 1;
      if (dist(p.x, p.y, tx, ty) > 240) {
        // κάθετη «κρεμαστή» πάνω από την άμυνα
        const vz = 85 + d * 0.1, tf = (2 * vz) / GRAV, s2 = (d / tf) * 0.97;
        this.release(p, (dx / d) * s2, (dy / d) * s2, vz); p.pose = 'long'; p.poseT = 0.32;
      } else {
        const sp = clamp(d * 1.45 + 60, 120, 300);
        this.release(p, (dx / d) * sp, (dy / d) * sp, 0, false, 'pass');
      }
      const b = this.ball;
      b.passTo = q; b.passFrom = p; b.lastPass = { p, t: this.t };
      q.run = { x: tx, y: ty, t: 1.8 };
      T.stats.passes++; p.s.pa++;
      this.snd('pass');
      this.passError(p);
      if (this.isHumanTeam(T) && !this.lockCtrl) { this.ctrl = q; this.switchCd = 0.6; }
      this.float(p, 'ΚΑΘΕΤΗ', '#cfd8dc', 0.6);
    }

    // ΜΑΚΡΙΑ: ψηλή πάσα, η δύναμη ορίζει την απόσταση
    longBall(p, power) {
      const T = p.team;
      const [fx, fy] = this.aimDir(p);
      const want = 70 + power * 240;
      let q = null, bs = 1e9;
      T.players.forEach((c) => {
        if (c === p || c.role === 'gk') return;
        const dx = c.x - p.x, dy = c.y - p.y, d = Math.hypot(dx, dy) || 1;
        const dot = (dx * fx + dy * fy) / d;
        if (dot < 0.55) return;
        const s = Math.abs(d - want) + (1 - dot) * 120;
        if (s < bs && Math.abs(d - want) < 90) { bs = s; q = c; }
      });
      let tx, ty;
      if (q) { tx = q.x + q.vx * 0.6; ty = q.y + q.vy * 0.6; } else { tx = p.x + fx * want; ty = p.y + fy * want; }
      tx = clamp(tx, 4, PW - 4); ty = clamp(ty, 4, PH - 4);
      const dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy) || 1;
      const vz = 75 + power * 75 + d * 0.06, tf = (2 * vz) / GRAV, sp = (d / tf) * 0.97;
      this.release(p, (dx / d) * sp, (dy / d) * sp, vz);
      this.ball.top = -0.4;
      p.pose = 'long'; p.poseT = 0.32;
      const b = this.ball;
      if (q) { b.passTo = q; b.passFrom = p; b.lastPass = { p, t: this.t }; if (this.isHumanTeam(T) && !this.lockCtrl) { this.ctrl = q; this.switchCd = 0.6; } }
      T.stats.passes++; p.s.pa++;
      this.snd('kick', 0.4 + power * 0.4);
      this.passError(p);
    }

    // ΚΛΕΨΙΜΟ (όρθιο)
    standTackle(p) {
      if (p.state !== 'ok' || p.tackleCd > 0) return;
      // λίγο μακριά για κλέψιμο: «χιμάει» προς τη μπάλα και κλέβει μόλις φτάσει (όχι χαμένο πάτημα)
      { const b = this.ball, o = b.owner;
        if (o && o.team !== p.team && o.role !== 'gk' && !p.lunge) { const d = Math.min(dist(p.x, p.y, o.x, o.y), dist(p.x, p.y, b.x, b.y)); if (d >= 12 && d < 22) { p.lunge = { t: 0.32 }; p.tackleCd = 0; p.pose = 'tackle'; p.poseT = 0.3; return; } } }
      p.tackleCd = 0.5; p.pose = 'tackle'; p.poseT = 0.3;
      p.vx += p.fx * 55; p.vy += p.fy * 55;
      const b = this.ball, o = b.owner;
      if (o && o.team !== p.team && o.role !== 'gk') {
        const d = Math.min(dist(p.x, p.y, o.x, o.y), dist(p.x, p.y, b.x, b.y));
        if (d < 12 && o.immune <= 0) {
          const ch = 0.46 + (p.jockey ? 0.07 : 0) + ((p.attrs.def * 0.7 + p.attrs.awa * 0.3) - 60) / 160 - ((o.attrs.dri * 0.6 + o.attrs.bal * 0.4) - 60) / 200 + (dist(p.x, p.y, b.x, b.y) < 7 ? 0.15 : 0) - (d > 9 ? 0.15 : 0) - this.shield(o, p) * 1.6;
          if (Math.random() < ch) {
            o.state = 'stun'; o.st = 0.4; o.fallen = false; o.s.lost++;
            if (Math.random() < 0.55) this.take(p); else { this.release(p, p.fx * 70 + rand(-20, 20), p.fy * 70 + rand(-20, 20), 0); p.kickCd = 0.12; }
            p.team.stats.tackles++; p.s.tk++; this.snd('tackle'); this.float(p, 'ΚΛΕΨΙΜΟ!', '#20c060', 0.7);
          } else if (d < 9 && Math.random() < 0.18 + (this.behind(p, o) ? 0.3 : 0)) { p.state = 'rec'; p.st = 0.32; this.foul(p, o, 'trip'); }
          else { p.state = 'rec'; p.st = 0.32; this.float(p, 'ΤΟΝ ΠΕΡΑΣΑΝ', '#cfd8dc', 0.6); }
          return;
        }
      }
      if (!o && dist(p.x, p.y, b.x, b.y) < 10 && b.z < 6) this.take(p);
    }

    // ΣΩΜΑ: μάχη με τον ώμο, κερδίζει ο πιο δυνατός (με λίγη τύχη)
    shoulder(p) {
      if (p.state !== 'ok' || p.tackleCd > 0) return;
      p.tackleCd = 0.6; p.pose = 'shoulder'; p.poseT = 0.32;
      const b = this.ball, o = b.owner;
      if (!o || o.team === p.team || o.role === 'gk' || dist(p.x, p.y, o.x, o.y) > 11) { p.vx += p.fx * 40; p.vy += p.fy * 40; return; }
      const dx = o.x - p.x, dy = o.y - p.y, d = Math.hypot(dx, dy) || 1;
      if (this.behind(p, o) && Math.random() < 0.5) { p.tackleCd = 0.6; this.shake = 1.5; this.snd('tackle'); return this.foul(p, o, 'push'); }
      const mine = p.attrs.str * 0.7 + p.attrs.bal * 0.1 + p.attrs.def * 0.2 + (p.sprinting ? 4 : 0) + rand(-16, 16);
      const his = o.attrs.str * 0.7 + o.attrs.bal * 0.15 + o.attrs.dri * 0.15 + rand(-16, 16);
      this.shake = 1.5; this.snd('tackle');
      if (mine > his) {
        o.vx += (dx / d) * 90; o.vy += (dy / d) * 90; o.state = 'stun'; o.st = 0.35; o.fallen = false; o.s.lost++;
        b.owner = null; b.vx = o.vx * 0.5 + p.fx * 40; b.vy = o.vy * 0.5 + p.fy * 40; b.lastTouch = p;
        p.team.stats.tackles++; p.s.tk++; this.float(p, 'ΜΕ ΤΟ ΣΩΜΑ!', '#20c060', 0.7);
      } else { p.vx -= (dx / d) * 70; p.vy -= (dy / d) * 70; p.state = 'rec'; p.st = 0.3; this.float(o, 'ΑΝΤΕΞΕ!', '#cfd8dc', 0.6); }
    }

    slide(p) {
      if (p.state !== 'ok') return;
      p.state = 'slide'; p.st = 0.34;
      p.vx = p.fx * 150; p.vy = p.fy * 150;
      this.snd('tackle');
      for (let i = 0; i < 8; i++) this.parts.push({ x: p.x, y: p.y, z: 1, vx: rand(-20, 20) - p.fx * 20, vy: rand(-20, 20), vz: rand(10, 40), c: SC.pick(['#5fa83f', '#3d7a2a', '#8a6a3a']), life: 0.5 });
    }

    // ---------- Κόλπα (τζαρτζαρίσματα) ----------
    doTrick(p, human, gest) {
      const b = this.ball;
      if (p.trickCd > 0 || b.owner !== p || p.state !== 'ok') return;
      p.trickCd = 0.9;
      const T = p.team, opp = this.other(T);
      // χειρονομία: μπροστά = σπρώξιμο με φόρα (ή ποδιά/καπελάκι αν έχει αντίπαλο μπροστά), πίσω = drag-back, πλάγια = ψαλιδάκι
      let gk = null;
      if (gest) { const fl = Math.hypot(p.fx, p.fy) || 1, fw = (gest.x * p.fx + gest.y * p.fy) / fl; gk = fw > 0.6 ? 'fwd' : fw < -0.6 ? 'back' : 'side'; }
      if (gk === 'back') {
        // drag-back: σταματάει τη μπάλα με τη σόλα και γυρνάει (πάντα πετυχαίνει, απλά «κοστίζει» ταχύτητα)
        p.fx = -p.fx; p.fy = -p.fy; p.vx *= 0.15; p.vy *= 0.15; p.immune = 0.35; p.pose = 'touch'; p.poseT = 0.25;
        b.x = p.x + p.fx * 2.5; b.y = p.y + p.fy * 2.5; b.vx = p.fx * 30; b.vy = p.fy * 30; p.touchCd = 0.2;
        this.float(p, 'DRAG-BACK', '#FF7A2F', 0.7); T.stats.tricks++; p.s.tr++; return;
      }
      let q = null, qd = 1e9;
      opp.players.forEach((o) => { const dx = o.x - p.x, dy = o.y - p.y, d = Math.hypot(dx, dy); if (d < 24 && (dx * p.fx + dy * p.fy) / (d || 1) > 0.3 && d < qd) { qd = d; q = o; } });
      const skill = p.attrs ? p.attrs.dri : 58 + (T.r - 70) * 1.6;
      const ok = Math.random() < clamp(0.5 + (skill - 55) / 90 + (human ? 0.1 : 0), 0.35, 0.93);
      const I = SC.input;
      const lat = human ? I.x * -p.fy + I.y * p.fx : rand(-1, 1);
      let kind = q ? (Math.random() < 0.5 && q.role !== 'gk' ? 'nutmeg' : 'flick') : Math.abs(lat) > 0.5 ? 'stepover' : Math.random() < 0.5 ? 'roulette' : 'stepover';
      if (gk === 'fwd' && !q) kind = 'knock';
      if (gk === 'side') kind = q && Math.random() < 0.35 ? 'roulette' : 'stepover';
      const glat = gest ? gest.x * -p.fy + gest.y * p.fx : 0;
      if (!ok) {
        this.release(p, p.fx * 55 + rand(-30, 30), p.fy * 55 + rand(-30, 30), 0); p.kickCd = 0.5; p.s.lost++;
        this.float(p, 'ΑΠΟΤΥΧΙΑ!', '#cfd8dc'); this.snd('laugh');
        return;
      }
      const fool = (r, t) => opp.players.forEach((o) => { if (o.role !== 'gk' && dist(o.x, o.y, p.x, p.y) < r) { o.state = 'stun'; o.st = t; o.fallen = false; } });
      if (kind === 'nutmeg') {
        q.state = 'stun'; q.st = 0.75; q.fallen = false;
        this.release(p, p.fx * 150, p.fy * 150, 0); b.passTo = p; p.kickCd = 0.15; p.immune = 0.5;
        this.float(p, 'ΠΟΔΙΑ!', '#FF7A2F');
      } else if (kind === 'flick') {
        if (q.role !== 'gk') { q.state = 'stun'; q.st = 0.5; q.fallen = false; }
        this.release(p, p.fx * 85, p.fy * 85, 88); b.passTo = p; p.kickCd = 0.2;
        this.float(p, 'ΚΑΠΕΛΑΚΙ!', '#FF7A2F');
      } else if (kind === 'roulette') {
        p.pose = 'spin'; p.poseT = 0.42; p.immune = 0.55; p.vx += p.fx * 40; p.vy += p.fy * 40;
        fool(16, 0.35);
        this.float(p, 'ΡΟΥΛΕΤΑ!', '#FF7A2F');
      } else if (kind === 'knock') {
        // σπρώξιμο μπροστά και κυνήγι (knock-on): η μπάλα φεύγει μακριά, ο παίκτης «εκρήγνυται»
        this.release(p, p.fx * 175, p.fy * 175, 0); b.passTo = p; p.kickCd = 0.18; p.vx += p.fx * 45; p.vy += p.fy * 45; p.burst = 0.8;
        this.float(p, 'ΦΟΡΑ!', '#FF7A2F', 0.6);
      } else {
        const side = (gest ? glat : lat) >= 0 ? 1 : -1;
        p.vx += -p.fy * side * 115; p.vy += p.fx * side * 115; p.immune = 0.4;
        fool(22, 0.4);
        this.float(p, 'ΨΑΛΙΔΑΚΙ!', '#FF7A2F');
      }
      T.stats.tricks++; p.s.tr++;
      this.snd('ole'); this.cheerT = this.t + 0.8;
    }

    // ---------- Ρόλοι AI ----------
    assignRoles() {
      const b = this.ball, px = b.x + b.vx * 0.25, py = b.y + b.vy * 0.25;
      this.teams.forEach((T) => {
        const list = T.players.filter((p) => p.role !== 'gk' && p.state !== 'stun').sort((a, c) => dist(a.x, a.y, px, py) - dist(c.x, c.y, px, py));
        const human = this.isHumanTeam(T) ? this.ctrl : null;
        if (list[0] === human) { T.chaser = null; T.cover = list[1]; }
        else { T.chaser = list[0]; T.cover = list[1] === human ? list[2] : list[1]; }
        T.chaser2 = null; T.helper = null;
        if (T.helpPress && human && b.owner && b.owner.team !== T) { const o = b.owner; T.helper = list.filter((p) => p !== human).sort((a, c) => dist(a.x, a.y, o.x, o.y) - dist(c.x, c.y, o.x, o.y))[0] || null; if (T.cover === T.helper) T.cover = list.find((p) => p !== human && p !== T.helper) || null; }
        if (T.st && T.st.two && b.owner && b.owner.team !== T) { T.chaser2 = T.cover; T.cover = list.find((p) => p !== T.chaser && p !== T.chaser2 && p !== human) || null; }
        // κόψιμο πάσας: ο αμυντικός που προλαβαίνει την πορεία της μπάλας
        T.interceptor = null;
        if (!b.owner && b.passFrom && b.passFrom.team !== T && b.passTo) {
          let best = null, bt = 1e9;
          const rt = this.intercept(b.passTo, 1.1);
          list.forEach((p) => { if (p === human || p === T.chaser) return; const r = this.intercept(p, 0.95); if (r && rt && r.t < bt && r.t + 0.15 < rt.t) { bt = r.t; best = p; } });
          T.interceptor = best;
        }
        // μαρκάρισμα: οι υπόλοιποι παίρνουν από έναν αντίπαλο (χωρίς τον κάτοχο)
        T.marks = new Map();
        if (b.owner && b.owner.team !== T) {
          const gx = this.ownX(T);
          const opp = this.other(T).players.filter((q) => q.role !== 'gk' && q !== b.owner).sort((a, c) => (c.run ? 1 : 0) - (a.run ? 1 : 0) || Math.abs(a.x - gx) - Math.abs(c.x - gx));
          const free = list.filter((p) => p !== T.chaser && p !== T.cover && p !== human);
          opp.forEach((q) => { let bp = null, bd = 1e9; free.forEach((p) => { if (T.marks.has(p)) return; const d = dist(p.x, p.y, q.x, q.y); if (d < bd) { bd = d; bp = p; } }); if (bp && bd < 170) T.marks.set(bp, q); });
        }
        // υποστήριξη: ο πιο κοντινός συμπαίκτης δίνει λύση δίπλα στον κάτοχο
        T.support = null;
        if (b.owner && b.owner.team === T) {
          let bs = null, bd = 1e9;
          list.forEach((p) => { if (p === b.owner || p === human || p.run) return; const d = dist(p.x, p.y, b.owner.x, b.owner.y); if (d < bd) { bd = d; bs = p; } });
          T.support = bs;
        }
      });
    }

    // σημείο όπου ο παίκτης προλαβαίνει τη μπάλα (με τριβή), ή null
    intercept(p, f = 1) {
      if (!p) return null;
      const b = this.ball, sp = p.speed * f;
      const k = 0.2;
      // ψηλή μπάλα: μόνο από τη στιγμή που κατεβαίνει κάτω από το ύψος κοντρόλ
      let t0 = 0.05;
      if (b.z > 7 || b.vz > 0) { const A = GRAV / 2, B = b.vz, Cc = b.z - 7; const disc = B * B + 4 * A * Cc; if (disc > 0) t0 = Math.max(0.05, (B + Math.sqrt(disc)) / (2 * A)); }
      // απόσταση που διανύει η μπάλα σε χρόνο t (ίδιο μοντέλο τριβής με την updateBall: κύλιση 0.95·v + 16)
      const v0 = Math.hypot(b.vx, b.vy) || 1, ux = b.vx / v0, uy = b.vy / v0, KR = 0.95, CR = 16, tStop = Math.log(1 + (KR * v0) / CR) / KR;
      const roll = (t) => { t = Math.min(t, tStop); return ((v0 + CR / KR) * (1 - Math.exp(-KR * t))) / KR - (CR / KR) * t; };
      for (let t = t0; t <= 1.8; t += 0.05) {
        const s = b.z > 0 ? (v0 * (1 - Math.exp(-k * t))) / k : roll(t);
        const x = b.x + ux * s, y = b.y + uy * s;
        if (dist(p.x, p.y, x, y) <= sp * t + 5) return { x: clamp(x, 3, PW - 3), y: clamp(y, 3, PH - 3), t };
      }
      return null;
    }

    supportSpot(p) {
      const T = p.team, o = this.ball.owner, opp = this.other(T);
      if (p.supT > this.t && p.sup) return p.sup;
      let best = null, bs = -1e9;
      for (let a = -1.7; a <= 1.7; a += 0.425) {
        const r = 60;
        const ang = (T.dir > 0 ? 0 : Math.PI) + a;
        const x = clamp(o.x + Math.cos(ang) * r, 10, PW - 10), y = clamp(o.y + Math.sin(ang) * r, 10, PH - 10);
        let open = 60; opp.players.forEach((q) => (open = Math.min(open, dist(q.x, q.y, x, y))));
        const lane = this.laneBlocked(o, x, y) ? -40 : 0;
        const s = open + lane + (x - o.x) * T.dir * 0.25 - dist(p.x, p.y, x, y) * 0.15;
        if (s > bs) { bs = s; best = { x, y }; }
      }
      p.sup = best; p.supT = this.t + 0.6;
      return best;
    }

    moveTo(p, tx, ty, f) {
      // ανθρώπινη αντίδραση: ο στόχος «ακολουθείται» με μικρή καθυστέρηση (ανάλογα με τα αντανακλαστικά),
      // πιο άμεσα όταν κυνηγάει μπάλα/κάνει σπριντ — όχι ακαριαίες αλλαγές πορείας σε κάθε καρέ
      if (p.mtx == null || Math.hypot(tx - p.mtx, ty - p.mty) > 120) { p.mtx = tx; p.mty = ty; }
      const rk = p.role === 'gk' ? 0.35 : f >= 1.1 ? 0.32 : 0.06 + ((p.attrs ? p.attrs.rea || 60 : 60) / 1000);
      p.mtx += (tx - p.mtx) * rk; p.mty += (ty - p.mty) * rk; tx = p.mtx; ty = p.mty;
      const dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy);
      if (d < 2.5) {
        p.dx = p.dy = 0;
        const b = this.ball, bx = b.x - p.x, by = b.y - p.y, bl = Math.hypot(bx, by);
        if (bl > 1) { p.fx = bx / bl; p.fy = by / bl; }
        return;
      }
      const sp = p.speed * f * (0.86 + 0.14 * p.fit) * (d < 14 ? Math.max(0.35, d / 14) : 1);
      p.dx = (dx / d) * sp; p.dy = (dy / d) * sp;
      p.fx = dx / d; p.fy = dy / d;
      p.sprinting = f > 1.05;
    }

    // κοιτάει ένα σημείο (π.χ. τη μπάλα) ενώ κινείται: πλάγια ή πισωπατητά βήματα
    face(p, x, y) { const dx = x - p.x, dy = y - p.y, l = Math.hypot(dx, dy); if (l > 1) { p.fx = dx / l; p.fy = dy / l; } }
    // πίεση από αντιπάλους (0..1) και «άβολο» λάκτισμα όταν το σώμα δεν κοιτάει προς τον στόχο (0..1)
    pressure(p) { let m = 0; this.other(p.team).players.forEach((o) => { if (o.state === 'ok') m = Math.max(m, clamp(1 - (dist(o.x, o.y, p.x, p.y) - 5) / 14, 0, 1)); }); return m; }
    awk(p, dx, dy) { const l = Math.hypot(dx, dy) || 1; return clamp((0.3 - (p.yx * dx + p.yy * dy) / l) / 1.3, 0, 1); }

    formation(p, mode, f = 0.78) {
      const T = p.team, b = this.ball;
      const nb = T.dir > 0 ? b.x / PW : 1 - b.x / PW;
      const st = T.st || STYLES.bal;
      let nx = p.base.x * 0.55 + nb * 0.45 + mode * 0.1 + st.line;
      let ny = p.base.y * 0.7 + (b.y / PH) * 0.3;
      // πλάτος: ανοίγουμε στην επίθεση, κλείνουμε στην άμυνα
      ny = 0.5 + (ny - 0.5) * st.width * (mode > 0 ? 1.08 : 0.92);
      if (p.pos === 'def') nx = clamp(nx, 0.08, 0.62);
      else if (p.pos === 'mid') nx = clamp(nx, 0.16, 0.8);
      else nx = clamp(nx, st.counter && mode < 0 ? 0.42 : 0.25, 0.9);
      if (mode > 0 && p.pos === 'fwd') { nx += 0.05; ny += Math.sin(this.t * 0.7 + (p.sw0 || p.i * 2)) * 0.09; }
      const ph0 = p.sw0 ?? (p.sw0 = rand(0, 6.28)), fr = 0.38 + (p.sw0 % 1) * 0.2;
      nx += Math.sin(this.t * fr + ph0) * 0.015; ny += Math.cos(this.t * (fr + 0.07) + ph0 * 1.3) * 0.02;
      ny = clamp(ny, 0.06, 0.94);
      let tx = T.dir > 0 ? nx * PW : (1 - nx) * PW, ty = ny * PH;
      // απόσταση από συμπαίκτες: δεν μαζεύονται όλοι στο ίδιο σημείο
      T.players.forEach((q) => { if (q === p || q.role === 'gk') return; const dx = tx - q.x, dy = ty - q.y, d = Math.hypot(dx, dy); if (d < 32 && d > 0.1) { tx += (dx / d) * (32 - d) * 0.6; ty += (dy / d) * (32 - d) * 0.6; } });
      tx = clamp(tx, 6, PW - 6); ty = clamp(ty, 6, PH - 6);
      // επιστροφή στη θέση: τρέχει πιο γρήγορα όταν είναι μακριά
      if (mode < 0 && dist(p.x, p.y, tx, ty) > 60) f = Math.max(f, 1.05);
      this.moveTo(p, tx, ty, f);
    }

    aiOutfield(p) {
      if (p.state !== 'ok') return;
      const T = p.team, b = this.ball, o = b.owner;
      if (o === p) return this.aiCarrier(p);
      if (b.passTo === p && !o) { const r = this.intercept(p, 1.1); return this.moveTo(p, r ? r.x : b.x, r ? r.y : b.y, 1.12); }
      if (T.interceptor === p && !o) { const r = this.intercept(p, 1.15); if (r) return this.moveTo(p, r.x, r.y, 1.2); }
      // κίνηση στον χώρο (για κάθετες)
      if (p.run) {
        p.run.t -= DT;
        if (p.run.t <= 0 || dist(p.x, p.y, p.run.x, p.run.y) < 4 || (o && o.team !== T)) p.run = null;
        else return this.moveTo(p, p.run.x, p.run.y, 1.18);
      }
      // δικό μας σουτ στον αέρα: οι επιθετικοί πάνε για το «δεύτερο» (ριμπάουντ)
      if (!o && b.shot && b.shot.team === T && p !== b.shot.by && p.pos !== 'def' && T.chaser !== p) {
        const gx = this.goalX(T); return this.moveTo(p, gx - T.dir * 38, CY + (p.y > CY ? 22 : -22), 1.12);
      }
      if (!o) {
        if (T.chaser === p) { const r = this.intercept(p, 1.15); return this.moveTo(p, r ? r.x : b.x + b.vx * 0.25, r ? r.y : b.y + b.vy * 0.25, 1.2); }
        if (b.passFrom && b.passFrom.team === T) return this.formation(p, 1);
        return this.formation(p, 0);
      }
      if (o.team !== T) {
        const st = T.st || STYLES.bal, ox = this.ownX(T);
        // χαμηλό μπλοκ: με αμυντική τακτική δεν πιέζουμε ψηλά στο γήπεδο τους
        const deep = Math.abs(o.x - ox) > PW * (0.62 - st.press * 0.12);
        if (T.chaser === p && st.press < 0 && deep) return this.formation(p, -1, 0.85);
        // ο κάτοχος πλησιάζει την περιοχή μας: και ο «κάλυψης» κλείνει (διπλό μαρκάρισμα), από τη μεριά της εστίας
        if (T.cover === p && Math.abs(o.x - ox) < 150 && Math.abs(o.y - CY) < 120) { const gd = dist(o.x, o.y, ox, CY) || 1; this.moveTo(p, o.x + ((ox - o.x) / gd) * 12, o.y + ((CY - o.y) / gd) * 12, 1.1); return this.face(p, o.x, o.y); }
        // βοήθεια στην πίεση του παίκτη: κλείνει τον κάτοχο από την άλλη πλευρά
        if (T.helper === p) { const side = Math.sign(p.y - o.y) || 1; this.moveTo(p, o.x - T.dir * 4, o.y + side * 7, 1.12); return this.face(p, o.x, o.y); }
        // ψηλό πρέσινγκ: δεύτερος παίκτης κλείνει τη γραμμή πάσας προς τον πιο κοντινό συμπαίκτη του κατόχου
        if (T.chaser2 === p) {
          let q = null, qd = 1e9; this.other(T).players.forEach((c) => { if (c === o || c.role === 'gk') return; const d = dist(c.x, c.y, o.x, o.y); if (d < qd) { qd = d; q = c; } });
          if (q) { this.moveTo(p, lerp(o.x, q.x, 0.45), lerp(o.y, q.y, 0.45), 1.1); return this.face(p, o.x, o.y); }
        }
        if (T.chaser === p) {
          const d = dist(p.x, p.y, o.x, o.y);
          // τάκλιν με γλίστρημα: μόνο όταν η μπάλα είναι «ανοιχτή» (πιο κοντά του από τον κάτοχο) — αλλιώς συνήθως φάουλ
          if (d > 11 && d < 20 && p.tackleCd <= 0 && !this.behind(p, o) && dist(p.x, p.y, this.ball.x, this.ball.y) < d + 1 && Math.random() < DT * 0.55 * (T.r / 75)) { p.fx = (o.x - p.x) / d; p.fy = (o.y - p.y) / d; this.slide(p); return; }
          if (d < 24 && d > 9) {
            // jockey: στέκεται ανάμεσα στον κάτοχο και την εστία, κοιτάει τη μπάλα, πλάγια/πισωπατητά βήματα
            const gx = this.ownX(T), gd = dist(o.x, o.y, gx, CY) || 1;
            this.moveTo(p, o.x + ((gx - o.x) / gd) * 8 + o.vx * 0.15, o.y + ((CY - o.y) / gd) * 8 + o.vy * 0.15, 1.0);
            return this.face(p, o.x, o.y);
          }
          return this.moveTo(p, o.x + o.fx * 4, o.y + o.fy * 4, 1.15 + Math.max(0, st.press) * 0.1);
        }
        if (T.cover === p) { const gx = this.ownX(T); this.moveTo(p, lerp(o.x, gx, 0.35), lerp(o.y, CY, 0.35), 1.0); return this.face(p, o.x, o.y); }
        // μαρκάρισμα: ανάμεσα στον αντίπαλο και την εστία μας, λίγο προς τη μπάλα (κλείνει γραμμή πάσας)
        const q = T.marks && T.marks.get(p);
        if (q) { const gx = this.ownX(T); const d = dist(q.x, q.y, gx, CY) || 1, gap = 6 + (100 - p.attrs.awa) / 10; this.moveTo(p, q.x + ((gx - q.x) / d) * gap + (o.x - q.x) * 0.18, q.y + ((CY - q.y) / d) * gap + (o.y - q.y) * 0.18, 0.95); if (Math.hypot(p.dx, p.dy) < 70) this.face(p, o.x, o.y); return; }
        return this.formation(p, -1);
      }
      // κίνηση «overlap»: ο κάτοχος είναι στο πλάι, ο συμπαίκτης από πίσω τον περνάει από έξω
      const co = b.owner;
      if (co && co !== p && Math.abs(co.y - CY) > 90 && (co.x - p.x) * T.dir > 10 && dist(p.x, p.y, co.x, co.y) < 95 && Math.random() < DT * 0.8) {
        const side = Math.sign(co.y - CY);
        p.run = { x: clamp(co.x + T.dir * 70, 10, PW - 10), y: clamp(co.y + side * 18, 8, PH - 8), t: 1.6 }; return;
      }
      // οι επιθετικοί κάνουν κινήσεις πίσω από την άμυνα όταν έχουμε τη μπάλα
      const ctr = T.counterT > this.t;
      if (p.pos !== 'def' && Math.random() < DT * (p.pos === 'fwd' ? 0.35 : 0.15) * (ctr ? 3 : 1) * (0.7 + (T.st ? T.st.direct : 0.5) * 0.6)) {
        const gx = this.goalX(T);
        if (Math.abs(gx - p.x) > 70) { p.run = { x: clamp(gx - T.dir * rand(35, 95), 10, PW - 10), y: clamp(CY + rand(-75, 75), 12, PH - 12), t: rand(1.2, 2) }; return; }
      }
      if (T.support === p) { const sp = this.supportSpot(p); if (sp) return this.moveTo(p, sp.x, sp.y, 0.95); }
      // οι αμυντικοί μένουν πίσω, οι υπόλοιποι δίνουν λύση πάσας
      this.formation(p, p.role === 'def' ? 0.4 : 1);
    }

    aiCarrier(p) {
      const T = p.team, opp = this.other(T), gx = this.goalX(T), st = T.st || STYLES.bal;
      // προετοιμασία για δυνατό σουτ (πόδι πίσω) πριν το λάκτισμα
      if (p.pend) {
        p.pend.t -= DT; p.dx *= 0.85; p.dy *= 0.85; p.pose = 'windup'; p.poseT = 0.1;
        if (p.pend.t <= 0) { const pd = p.pend; p.pend = null; this.aiShoot(p, dist(p.x, p.y, gx, CY), pd.acc); }
        return;
      }
      p.decT -= DT;
      if (p.decT > 0 && p.tgt) return this.moveTo(p, p.tgt.x, p.tgt.y, p.tgt.f);
      const dG = dist(p.x, p.y, gx, CY);
      const acc = clamp(0.42 + ((dG < 110 ? p.attrs.fin : p.attrs.lon) - 40) / 100 + this.dk(T) * 0.07, 0.2, 0.97);
      p.decT = rand(0.14, 0.3) * (1.4 - clamp((T.r - 50) / 45, 0.15, 1) * 0.6) * (1.25 - p.attrs.dec / 200);
      let near = null, nd = 1e9;
      opp.players.forEach((q) => { const d = dist(p.x, p.y, q.x, q.y); if (d < nd) { nd = d; near = q; } });
      // ο παίκτης καριέρας ζητάει πάσα
      const pro = this.lockCtrl;
      if (pro && pro.team === T && pro !== p && pro.call > 0 && dist(p.x, p.y, pro.x, pro.y) < 230 && Math.random() < 0.85) return this.pass(p, pro, dist(p.x, p.y, pro.x, pro.y) > 160);
      const gk = opp.players[0];
      if (dG < 140 && Math.abs(gk.x - this.goalX(T)) > 26 && Math.random() < 0.08 * acc) return this.chip(p, rand(-8, 8), acc);
      if (dG < 70) {
        // κοντά στην εστία: αν το σουτ είναι «κλειστό», ψάχνει πρώτα ελεύθερο συμπαίκτη ή ένα βήμα στο πλάι
        if (this.shotClear(p) || p.cutT > 0.35 || Math.random() < 0.25) { p.cutT = 0; return this.aiShoot(p, dG, acc); }
        const t = this.bestPass(p, false);
        if (t && dist(t.x, t.y, gx, CY) < dG + 10 && this.shotClearFrom(t)) { p.cutT = 0; return this.pass(p, t, false); }
        p.cutT = (p.cutT || 0) + DT * 6;
        const side = p.y > CY ? -1 : 1; p.tgt = { x: p.x + (gx > p.x ? 6 : -6), y: clamp(p.y + side * 22, 12, PH - 12), f: 1.05 }; p.decT = 0.12;
        return this.moveTo(p, p.tgt.x, p.tgt.y, p.tgt.f);
      }
      // σουτ από μακριά μόνο οι καλοί σουτέρ ή όταν δεν υπάρχει άλλη λύση· πιο κοντά, πιο συχνά
      const longK = dG > 110 ? clamp((p.attrs.lon - 52) / 30, 0.15, 1) * (nd > 22 ? 0.6 : 1) : 1;
      if (dG < 165 && Math.random() < (((165 - dG) / 165) * (0.3 + acc * 0.25) + 0.05) * st.shoot * longK && this.shotClear(p)) {
        if (dG > 105) { p.pend = { t: 0.12 + (1 - acc) * 0.06, acc }; p.pose = 'windup'; p.poseT = 0.3; return; }
        return this.aiShoot(p, dG, acc);
      }
      // κατοχή: περισσότερες ασφαλείς πάσες
      if (st.direct < 0.3 && nd < 30 && Math.random() < 0.3) { const t = this.bestPass(p, false); if (t) return this.pass(p, t, false); }
      if (nd < 20 && p.trickCd <= 0 && Math.random() < 0.13 * acc) { this.doTrick(p, false); if (this.ball.owner === p) { p.decT = 0.3; return; } return; }
      if (nd < 17 && Math.random() < 0.6) { const t = this.bestPass(p, false); if (t) return this.pass(p, t, false); }
      if (Math.random() < 0.16 * (0.6 + st.direct * 0.8) * (T.counterT > this.t ? 2 : 1)) {
        const g = opp.players[0];
        const r = T.players.find((q) => q.run && q !== p && q.role !== 'gk' && !this.laneBlocked(p, q.run.x, q.run.y) && dist(g.x, g.y, q.run.x, q.run.y) > 34 && this.passRisk(p, q.run.x, q.run.y) < 0.6);
        if (r && Math.random() < 0.6) return this.throughBall(p, r);
      }
      if (Math.random() < 0.14 * (0.6 + st.direct * 0.8)) { const t = this.bestPass(p, true); if (t) return this.pass(p, t, dist(p.x, p.y, t.x, t.y) > 200 && Math.random() < 0.5); }
      const dirx = Math.sign(gx - p.x);
      let ty = CY + (p.y - CY) * 0.7;
      if (near && nd < 36) ty = p.y + (p.y > near.y ? 1 : -1) * 32;
      ty = clamp(ty, 12, PH - 12);
      p.tgt = { x: clamp(p.x + dirx * 45, 6, PW - 6), y: ty, f: nd < 24 ? 1.05 : 0.88 };
      this.moveTo(p, p.tgt.x, p.tgt.y, p.tgt.f);
    }

    shotClearFrom(q) { return this.shotClear(q); }
    shotClear(p) {
      const T = p.team, gx = this.goalX(T);
      return !this.other(T).players.some((q) => q.role !== 'gk' && this.segDist(q.x, q.y, p.x, p.y, gx, CY) < 7);
    }
    segDist(px, py, ax, ay, bx, by) {
      const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
      const t = clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1);
      return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
    }

    bestPass(p, forward) {
      const T = p.team, opp = this.other(T);
      let best = null, bs = -1e9;
      T.players.forEach((q) => {
        if (q === p || q.role === 'gk') return;
        const d = dist(p.x, p.y, q.x, q.y);
        if (d < 25 || d > 240) return;
        const prog = (q.x - p.x) * T.dir;
        if (forward && prog < 30) return;
        if (opp.players.some((o) => this.segDist(o.x, o.y, p.x, p.y, q.x, q.y) < 9)) return;
        // κίνδυνος να κοπεί (φτάνει αντίπαλος/τερματοφύλακας πριν τη μπάλα;) και απόσταση από τον αντίπαλο τερματοφύλακα
        const tx = q.x + q.vx * 0.35, ty = q.y + q.vy * 0.35, rk = this.passRisk(p, tx, ty), gd = dist(opp.players[0].x, opp.players[0].y, tx, ty);
        if (rk > 0.65 || gd < 18) return;
        let open = 50; opp.players.forEach((o) => (open = Math.min(open, dist(o.x, o.y, q.x, q.y))));
        let s = prog * 0.6 + open * 1.2 - d * 0.15 + (q.pos === 'fwd' ? 10 : 0) - rk * 70 - (gd < 32 ? 40 : 0);
        if (q === this.lockCtrl) s += 18;
        if (s > bs) { bs = s; best = q; }
      });
      return best;
    }

    aiShoot(p, dG, acc) {
      const gk = this.other(p.team).players[0];
      // σημαδεύει τη μεγαλύτερη «τρύπα» (μακριά από τον τερματοφύλακα)· από κοντά συνήθως χαμηλό πλασέ στη γωνία
      const side = Math.abs(gk.y - CY) > 3 ? (gk.y > CY ? -1 : 1) : (p.y > CY ? -1 : 1);
      if (dG < 90 && Math.random() < 0.65) { this.shoot(p, rand(0.45, 0.7), side * rand(14, GH - 7), clamp(acc + 0.06, 0.2, 0.97), false, 'place'); return; }
      this.shoot(p, clamp(0.45 + dG / 320, 0.45, 0.95), side * rand(8, GH - 6), acc);
      this.ball.curve = rand(-1, 1) * 45; this.ball.aft = 0.4; this.ball.aftP = null;
    }

    // ---------- Λακτίσματα ----------
    release(p, vx, vy, vz, keepZ, kind) {
      const b = this.ball, owned = b.owner === p;
      b.owner = null; b.vx = vx; b.vy = vy; b.vz = vz; b.z = keepZ ? b.z : vz > 0 ? 1 : 0;
      // η μπάλα φεύγει τη στιγμή που την ακουμπάει το πόδι στην κίνηση (όχι πριν), μόνο σε σκόπιμο λάκτισμα του κατόχου
      b.kq = null;
      if (owned && !keepZ && p.state === 'ok' && p.pose !== 'header' && p.role !== 'gk') { b.kq = { vx, vy, vz, t: kind === 'pass' ? 0.06 : 0.075, p }; b.vx = b.vy = b.vz = 0; b.z = 0; }
      b.lastTouch = p; b.passTo = null; b.passFrom = null; b.shot = null; b.aft = 0; b.curve = 0; b.side = 0; b.sideT = 0; b.top = 0;
      p.kickCd = 0.3; p.kfoot = this.footFor(p);
      if (p.state === 'ok' && p.pose !== 'header') { p.pose = kind === 'pass' ? 'pass' : 'kick'; p.poseT = 0.26; }
    }

    // με ποιο πόδι κλωτσάει: το «καλό», εκτός αν η μπάλα είναι καθαρά στην άλλη μεριά του σώματος
    footFor(p) {
      const b = this.ball, bx = b.x - p.x, by = b.y - p.y, lat = (p.yx || 1) * by - (p.yy || 0) * bx;
      return lat < -1.8 ? 'l' : lat > 1.8 ? 'r' : p.foot || 'r';
    }

    pass(p, q, lob, power = 0) {
      const T = p.team, b = this.ball;
      const tx = clamp(q.x + q.vx * 0.35, 4, PW - 4), ty = clamp(q.y + q.vy * 0.35, 4, PH - 4);
      const dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy) || 1;
      if (lob) {
        const vz = 95 + d * 0.12, tf = (2 * vz) / GRAV, sp = (d / tf) * 0.97;
        this.release(p, (dx / d) * sp, (dy / d) * sp, vz);
        p.pose = 'long'; p.poseT = 0.32;
      } else {
        const sp = clamp(d * 1.5 + 62, 110, 270) * (power ? 0.9 + power * 0.35 : 1);
        this.release(p, (dx / d) * sp, (dy / d) * sp, 0, false, 'pass');
      }
      b.passTo = q; b.passFrom = p; b.lastPass = { p, t: this.t };
      T.stats.passes++; p.s.pa++;
      if (q.call) q.call = 0;
      this.snd('pass');
      if (this.isHumanTeam(T) && q.role !== 'gk' && !this.lockCtrl) { this.ctrl = q; this.switchCd = 0.5; }
    }

    shoot(p, power, aimY, acc, fromAir, style) {
      const T = p.team, b = this.ball, gx = this.goalX(T);
      let ty0 = CY + aimY;
      // ακρίβεια/δύναμη ανάλογα με την πίεση των αντιπάλων και το αν το σώμα κοιτάει προς την εστία
      const prs = this.pressure(p), awk = fromAir ? 0 : this.awk(p, gx - p.x, ty0 - p.y), cool = p.attrs ? (p.attrs.com * 0.7 + p.attrs.dri * 0.3) / 200 : 0.3, d0 = Math.hypot(gx - p.x, CY - p.y);
      acc = clamp(acc - prs * 0.2 * (1 - cool) - clamp((d0 - 80) / 250, 0, 0.2) - awk * 0.2 - (!fromAir && this.footFor(p) !== (p.foot || 'r') ? 0.07 : 0), 0.1, 1);
      power *= 1 - awk * 0.18;
      const hdr = fromAir && p.pose === 'header';
      if (hdr) acc = clamp(acc - 0.22 + ((p.attrs ? p.attrs.str : 60) - 60) / 300, 0.1, 1);
      // σημάδι κοντά στο δοκάρι = πιο ριψοκίνδυνο (πιο εύκολα άουτ)
      const ty = ty0 + rand(-1, 1) * (1 - acc) * (34 + clamp((Math.abs(ty0 - CY) - 14) / (GH - 14), 0, 1) * 16);
      const z0 = fromAir ? b.z : 1;
      let dx = gx - p.x, dy = ty - p.y;
      const d = Math.hypot(dx, dy) || 1;
      // κεφαλιά: πιο αργή και λιγότερο εύστοχη από σουτ με το πόδι (εξαρτάται από τη δύναμη του παίκτη)
      const sp = (200 + power * 190 + (p.attrs ? (p.attrs.sho - 60) * 1.2 : 0) + (style === 'power' ? 35 : 0)) * (hdr ? 0.72 : fromAir ? 0.9 : 1);
      // πλασέ: φάλτσο — ξεκινάει λίγο πιο έξω και γυρίζει προς τη γωνία
      let side = 0;
      if (style === 'place' && !fromAir && d > 40) {
        const th = 0.1 * Math.sign((ty - CY) || 1) * Math.sign(dx || 1), c = Math.cos(th), sn = Math.sin(th);
        [dx, dy] = [dx * c - dy * sn, dx * sn + dy * c];
        side = -Math.sign(th) * (2 * sp * sp * Math.sin(Math.abs(th))) / d;
      }
      const tTo = Math.max(0.08, d / sp);
      const zt = style === 'place' ? rand(0.5, 6) : rand(2, BAR - 5) + (power > 0.93 ? rand(0, 16) : 0) + rand(-1, 1) * (1 - acc) * 9;
      const vz = clamp((zt - z0 + (GRAV / 2) * tTo * tTo) / tTo, fromAir ? -80 : 0, 170);
      this.release(p, (dx / d) * sp, (dy / d) * sp, vz, fromAir);
      if (!fromAir) b.z = vz > 0 ? 1 : 0;
      b.shot = { team: T, by: p, tried: false, t0: this.t, dip: style === 'power' ? 55 : power > 0.7 ? 25 : 0 };
      { const ix = gx - p.x, iy = ty0 - p.y, il = Math.hypot(ix, iy) || 1; b.shot.ideal = [ix / il, iy / il]; }
      b.top = style === 'power' ? 1 : power > 0.7 ? 0.5 : 0;
      b.shot.air = !!fromAir;
      if (side) { b.side = side; b.sideT = (d / sp) * 1.15; }
      // διαφορετική κίνηση ανά είδος σουτ
      if (p.pose !== 'header') { p.pose = fromAir ? 'volley' : style === 'place' ? 'place' : 'kick'; p.poseT = 0.26; }
      T.stats.shots++; p.s.sh++;
      this.snd('kick', power);
      this.shake = 1.5 + power * 2;
      for (let i = 0; i < 5; i++) this.parts.push({ x: b.x, y: b.y, z: 0.5, vx: rand(-30, 30), vy: rand(-30, 30), vz: rand(20, 50), c: '#4f9a3a', life: 0.4 });
    }

    // ---------- Τερματοφύλακας ----------
    aiGK(p) {
      const T = p.team, b = this.ball, ox = this.ownX(T), d = T.dir;
      if (b.owner === p) { p.dx = p.dy = 0; p.fx = d; p.fy = 0; if (this.gkHolding() === p) return; p.hold -= DT; p.holdAI = (p.holdAI || 0) + DT; if (p.hold <= 0 && (p.holdAI > 1.1 || this.oppNear(p) > 30)) { p.holdAI = 0; this.gkDistribute(p); } return; }
      if (p.state !== 'ok') return;
      // χρόνος αντίδρασης: καλύτερος τερματοφύλακας = πιο γρήγορη αντίδραση
      if (b.shot && b.shot.pen && b.shot.team !== T && this.t - (b.shot.t0 || 0) < 0.8) return;
      if (b.shot && b.shot.team !== T && this.t - (b.shot.t0 || 0) < (b.shot.air ? 0.07 : 0.16) - (p.attrs.ref - 50) / 400 - this.dk(T) * 0.03) { p.dx *= 0.5; p.dy *= 0.5; return; }
      // θέση στη διχοτόμο της γωνίας μπάλα–εστία: βγαίνει μπροστά όσο πλησιάζει η μπάλα (κλείνει τη γωνία),
      // στέκεται πιο ψηλά («σκούπα») όταν η μπάλα είναι μακριά στο άλλο μισό
      const gdx = b.x - ox, gdy = b.y - CY, gd = Math.hypot(gdx, gdy) || 1;
      const r = gd > 330 ? 20 : gd > 220 ? 10 : clamp(8 + (220 - gd) * 0.05, 8, 17);
      let tx = ox + (gdx / gd) * r, ty = CY + clamp((gdy / gd) * r * 1.6 + gdy * 0.04, -GH + 3, GH - 3), f = 0.85;
      if ((tx - ox) * d < 4) tx = ox + d * 4;
      const inBox = Math.abs(b.x - ox) < 80 && Math.abs(b.y - CY) < 85;
      const bd = dist(p.x, p.y, b.x, b.y);
      // ένας εναντίον ενός: αντίπαλος με τη μπάλα μέσα στην περιοχή χωρίς αμυντικό μπροστά του → βγαίνει να κλείσει
      const o = b.owner;
      if (o && o.team !== T && inBox && !T.players.some((q) => q !== p && q.state === 'ok' && this.segDist(q.x, q.y, o.x, o.y, ox, CY) < 9)) {
        const od = dist(p.x, p.y, o.x, o.y);
        if (od < 11 && p.tackleCd <= 0) {
          // βουτιά στα πόδια: πιο σίγουρη με καλό τερματοφύλακα, αποτυχία = μένει στο έδαφος
          p.tackleCd = 0.8;
          const ch = 0.32 + ((p.attrs.gpos * 0.5 + p.attrs.div * 0.5) - 60) / 200 - (o.attrs ? (o.attrs.dri - 60) / 250 : 0);
          p.fx = (o.x - p.x) / (od || 1); p.fy = (o.y - p.y) / (od || 1);
          if (Math.random() < ch) { o.state = 'stun'; o.st = 0.4; o.s.lost++; this.take(p); p.hold = 0.8; p.pose = 'catch'; p.poseT = 0.5; this.snd('catch'); this.snd('applause'); this.say('ΕΞΟΔΟΣ!', SC.up(p.name), 1, '#ffd23f'); }
          else { p.state = 'dive'; p.st = 0.55; p.vx = p.fx * 70; p.vy = p.fy * 70; p.vz = 5; p.diveLow = true; p.diveDir = Math.sign(p.fy * -d) || 1; }
          return;
        }
        return this.moveTo(p, o.x + (ox - o.x) * 0.25, o.y + (CY - o.y) * 0.25, 1.2);
      }
      if (!b.owner && b.vx * -d > 60) {
        const t = (p.x - b.x) / b.vx;
        if (t > 0 && t < 1.3) {
          // πρόβλεψη πορείας: λαμβάνει υπόψη και την καμπύλη της μπάλας (aftertouch/φάλτσο)
          const lat = (b.aft > 0 ? (b.aftLat || 0) : 0) + (b.side || 0), vl = Math.hypot(b.vx, b.vy) || 1;
          const py = b.y + b.vy * t + (b.vx / vl) * lat * 0.5 * t * t;
          ty = clamp(py, CY - GH - 4, CY + GH + 4); f = 1.2;
          // βουτιά: λίγο νωρίτερα στα σουτ από μακριά (περισσότερος χρόνος αντίδρασης)
          const far = dist(b.x, b.y, ox, CY) > 90;
          if (b.shot && Math.abs(py - p.y) > (t < 0.12 ? 5 : 8) && t < (far ? 0.4 : 0.32) && Math.abs(py - CY) < GH + 6) {
            const s = Math.sign(py - p.y);
            const zt = b.z + b.vz * t - (GRAV / 2) * t * t;
            // δύναμη βουτιάς ανάλογη με την απόσταση/χρόνο (δεν «προσπερνάει» τη μπάλα)
            // όριο: ποιότητα τερματοφύλακα, γωνίες πιο δύσκολες, μικρό λάθος «ανάγνωσης» της φάσης
            const q = p.attrs.div, corner = Math.abs(py - CY) > GH - 9 ? 0.8 : 1;
            const cap = (95 + q * 0.75 + this.dk(T) * 10) * corner, err = rand(-1, 1) * (1 - q / 100) * 16;
            p.state = 'dive'; p.st = 0.5; p.vy = s * clamp(((Math.abs(py - p.y) + err) / Math.max(0.1, t)) * 1.1, 50, cap); p.vx = 0; p.diveDir = s * -T.dir * -1; p.vz = zt > 12 ? 85 : zt > 5 ? 45 : 10; p.diveLow = zt < 5;
            return;
          }
        }
      } else if (inBox && (!b.owner || b.owner.team !== T) && bd < 60) { tx = b.x; ty = b.y; f = 1.1; }
      else if (b.owner && b.owner.team !== T && Math.abs(b.x - ox) < 160) tx = ox + d * 16;
      this.moveTo(p, tx, ty, f);
    }

    oppNear(p) { let m = 1e9; this.other(p.team).players.forEach((o) => { m = Math.min(m, dist(o.x, o.y, p.x, p.y)); }); return m; }
    // ο τερματοφύλακας κρατά τη μπάλα στα χέρια: κανείς αντίπαλος δεν τον πλησιάζει/μαρκάρει (όπως στο κανονικό ποδόσφαιρο)
    gkProtect() {
      const b = this.ball, g = b.owner, R = 20;
      if (!g || g.role !== 'gk' || this.state !== 'play') return;
      this.other(g.team).players.forEach((o) => {
        const dx = o.x - g.x, dy = o.y - g.y, d = Math.hypot(dx, dy) || 0.01;
        if (d >= R) return;
        const nx = dx / d, ny = dy / d, k = Math.min(1, (R - d) * 0.18);
        o.x += nx * (R - d) * k; o.y += ny * (R - d) * k;
        const vin = o.vx * nx + o.vy * ny; if (vin < 0) { o.vx -= vin * nx; o.vy -= vin * ny; }
        if (o.state === 'slide') { o.state = 'rec'; o.st = 0.25; o.vx *= 0.3; o.vy *= 0.3; }
        o.lunge = null; o.tackleCd = Math.max(o.tackleCd, 0.3);
      });
    }

    gkDistribute(p) {
      const T = p.team;
      this.ball.gkProt = { t: this.t, T, x: p.x, y: p.y };
      let t = this.bestPass(p, false);
      // κοντή λύση ελεύθερη → πέταγμα με το χέρι· αλλιώς δυνατό λάκτισμα μακριά (προς τον πιο προωθημένο)
      if (t && dist(p.x, p.y, t.x, t.y) < 130) { this.pass(p, t, false); p.pose = 'gkthrow'; p.poseT = 0.45; return; }
      let bx = -1e9; T.players.forEach((q) => { if (q === p) return; const v = q.x * T.dir; if (v > bx) { bx = v; t = q; } });
      this.pass(p, t, true); p.pose = 'gkkick'; p.poseT = 0.5;
    }

    // ---------- Κίνηση ----------
    movePlayers() {
      const all = this.all();
      const b = this.ball;
      all.forEach((p) => {
        p.kickCd -= DT; p.tackleCd -= DT; p.trickCd -= DT; p.immune -= DT; p.call -= DT;
        if (p.poseT > 0) { p.poseT -= DT; if (p.poseT <= 0) p.pose = ''; }
        if (p.state === 'slide') { p.st -= DT; p.vx *= 0.965; p.vy *= 0.965; if (p.st <= 0) { p.state = 'rec'; p.st = 0.3; } }
        else if (p.state === 'rec' || p.state === 'stun') {
          p.vx *= 0.82; p.vy *= 0.82; p.st -= DT;
          // μετά την πτώση σηκώνεται (κίνηση «σήκωμα») πριν συνεχίσει
          if (p.st <= 0) { if (p.state === 'stun' && p.fallen) { p.state = 'rec'; p.st = 0.42; p.getup = true; p.fallen = false; } else { p.state = 'ok'; p.fallen = false; p.getup = false; } }
        }
        else if (p.state === 'dive') { p.st -= DT; p.vy *= 0.95; if (p.st <= 0) { p.state = 'rec'; p.st = 0.35; } }
        else {
          // επιτάχυνση με αδράνεια: γρήγορη απόκριση, φρενάρισμα στις απότομες αλλαγές κατεύθυνσης
          const cur = Math.hypot(p.vx, p.vy), tgt = Math.hypot(p.dx, p.dy), agi = p.agi || 1, carry = b.owner === p;
          let ang = 0;
          if (cur > 25 && tgt > 1) { ang = Math.atan2(p.dy, p.dx) - Math.atan2(p.vy, p.vx); ang = Math.atan2(Math.sin(ang), Math.cos(ang)); }
          if (cur > 25 && (tgt <= 1 || Math.abs(ang) < 1.75)) {
            // σε ταχύτητα: η κατεύθυνση αλλάζει σε τόξο (ορμή), όχι ακαριαία· όσο πιο γρήγορα τρέχει τόσο πιο ανοιχτή η στροφή
            // ο παίκτης που ελέγχεις αντιδρά πιο γρήγορα (όπως στα FIFA/PES): το joystick «πιάνει» αμέσως
            const usr = this.isCtrl(p) ? 1.4 : 1;
            if (tgt > 1) {
              const w = (11 - Math.min(cur, 110) * 0.06) * agi * (carry ? 0.88 : 1) * usr;
              const r = clamp(ang, -w * DT, w * DT), c = Math.cos(r), sn = Math.sin(r);
              const vx = p.vx * c - p.vy * sn; p.vy = p.vx * sn + p.vy * c; p.vx = vx;
            }
            // στην κλειστή στροφή χάνει λίγη ταχύτητα· επιτάχυνση/φρενάρισμα με όρια (φυσικό σταμάτημα)
            const want = tgt * (1 - 0.3 * clamp((Math.abs(ang) - 0.5) / 1.2, 0, 1));
            const up = (230 + (1 - Math.min(1, cur / 90)) * 160) * agi * (carry ? 0.85 : 1) * (usr > 1 ? 1.15 : 1);
            const down = (cur > 80 ? 340 : 440) * agi * (usr > 1 ? 1.2 : 1);
            const ns = cur < want ? Math.min(want, cur + up * DT) : Math.max(want, cur - down * DT);
            p.vx *= ns / cur; p.vy *= ns / cur;
          } else {
          const dot = cur > 1 && tgt > 1 ? (p.vx * p.dx + p.vy * p.dy) / (cur * tgt) : 1;
          // προοδευτική επιτάχυνση (πιο γρήγορη από στάση), δυνατό φρενάρισμα, ευκινησία ανά παίκτη
          let acc = tgt > cur ? 230 + (1 - Math.min(1, cur / 90)) * 160 : 460;
          if (cur > 30 && dot < -0.1) acc = 620;
          else if (cur > 30 && dot < 0.5) acc *= 1.25;
          if (b.owner === p) acc *= 0.85;
          acc *= p.agi || 1;
          const ex = p.dx - p.vx, ey = p.dy - p.vy, el = Math.hypot(ex, ey);
          if (el > 0) { const k = Math.min(1, (acc * DT) / el); p.vx += ex * k; p.vy += ey * k; }
          }
        }
        // κούραση μέσα στον αγώνα (για τις αλλαγές)
        const spd = Math.hypot(p.vx, p.vy), gm = (DT * 30) / this.halfLen;
        p.fit = Math.max(0.2, p.fit - gm * (0.0045 + (spd > 72 ? 0.02 : spd > 30 ? 0.004 : 0)) * (1.45 - (p.attrs ? p.attrs.sta : 60) / 100));
        p.x += p.vx * DT; p.y += p.vy * DT;
        if (p.z > 0 || p.vz) { p.vz -= 300 * DT; p.z += p.vz * DT; if (p.z <= 0) { p.z = 0; p.vz = 0; } }
        if (p.role === 'gk') {
          const d = p.team.dir;
          p.x = d > 0 ? clamp(p.x, 2, 78) : clamp(p.x, PW - 78, PW - 2);
          p.y = clamp(p.y, CY - 84, CY + 84);
        } else { p.x = clamp(p.x, 3, PW - 3); p.y = clamp(p.y, 3, PH - 3); }
      });
      for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
        const a = all[i], c = all[j], dx = c.x - a.x, dy = c.y - a.y, d = Math.hypot(dx, dy);
        if (d > 0.01 && d < 7) {
          // ο πιο δυνατός μετακινείται λιγότερο· η επαφή φρενάρει λίγο και τους δύο
          const ma = 1 + (a.attrs ? a.attrs.str : 60) / 100, mc = 1 + (c.attrs ? c.attrs.str : 60) / 100, push = 7 - d, wa = mc / (ma + mc);
          a.x -= (dx / d) * push * wa; a.y -= (dy / d) * push * wa; c.x += (dx / d) * push * (1 - wa); c.y += (dy / d) * push * (1 - wa);
          if (d < 5.5 && a.team !== c.team) { a.vx *= 1 - 0.9 * DT * (1 - wa) * 2; a.vy *= 1 - 0.9 * DT * (1 - wa) * 2; c.vx *= 1 - 0.9 * DT * wa * 2; c.vy *= 1 - 0.9 * DT * wa * 2; }
        }
      }
      this.anim();
    }

    // ομαλή στροφή και φάση τρεξίματος για την απόδοση
    anim() {
      this.all().forEach((p) => {
        const sp = Math.hypot(p.vx, p.vy);
        if (p.state === 'ok' || p.state === 'rec') {
          const l = Math.hypot(p.fx, p.fy) || 1;
          p.yx += (p.fx / l - p.yx) * 0.25; p.yy += (p.fy / l - p.yy) * 0.25;
          const n = Math.hypot(p.yx, p.yy) || 1; p.yx /= n; p.yy /= n;
        }
        p.spd = sp / 62;
        // όταν κινείται αντίθετα από εκεί που κοιτάει (π.χ. αμυντικός που οπισθοχωρεί), τα πόδια πάνε ανάποδα
        const fwd = sp > 3 ? (p.vx * p.yx + p.vy * p.yy) / sp : 1;
        p.back = fwd < -0.35;
        p.phase += (sp > 3 ? 4.2 + sp * 0.085 : 0) * DT * (p.back ? -0.85 : 1);
      });
    }

    updateRef() {
      const r = this.ref, b = this.ball;
      const tx = clamp(b.x + (b.x < PW / 2 ? 40 : -40), 10, PW - 10), ty = clamp(b.y < CY ? b.y + 55 : b.y - 55, 8, PH - 8);
      const dx = tx - r.x, dy = ty - r.y, d = Math.hypot(dx, dy);
      const sp = d > 8 ? Math.min(58, d * 2) : 0;
      r.vx += ((d ? (dx / d) * sp : 0) - r.vx) * 0.1; r.vy += ((d ? (dy / d) * sp : 0) - r.vy) * 0.1;
      r.x += r.vx * DT; r.y += r.vy * DT;
      const bx = b.x - r.x, by = b.y - r.y, bl = Math.hypot(bx, by) || 1;
      r.yx += (bx / bl - r.yx) * 0.1; r.yy += (by / bl - r.yy) * 0.1;
      const n = Math.hypot(r.yx, r.yy) || 1; r.yx /= n; r.yy /= n;
      r.spd = Math.hypot(r.vx, r.vy) / 62; r.phase += Math.hypot(r.vx, r.vy) * DT * 0.21;
    }

    // ---------- Κλεψίματα ----------
    tackles() {
      const b = this.ball, o = b.owner;
      this.all().forEach((p) => {
        const T = p.team;
        if (p.state === 'slide') {
          if (dist(p.x, p.y, b.x, b.y) < 10 && b.z < 6) {
            if (o && o.team !== p.team) {
              if (o.immune > 0 || o.role === 'gk') return;
              // φάουλ: τάκλιν από πίσω ή «πάνω στον παίκτη» πριν τη μπάλα
              const ballFirst = dist(p.x, p.y, b.x, b.y) + 1.5 < dist(p.x, p.y, o.x, o.y), behind = this.behind(p, o);
              const fch = (ballFirst ? 0.07 : 0.5) + (behind ? 0.35 : 0) - ((p.attrs ? p.attrs.def : 60) - 60) / 200;
              if (Math.random() < fch) { p.pose = ''; p.kickCd = 0.3; this.foul(p, o, 'slide'); return; }
              o.state = 'stun'; o.st = 0.45; o.fallen = true; o.s.lost++;
              this.release(p, p.fx * 120 + p.vx * 0.2, p.fy * 120 + p.vy * 0.2, 0);
              p.pose = ''; p.kickCd = 0.15; T.stats.tackles++; p.s.tk++; this.snd('tackle'); this.shake = 2;
              if (Math.random() < 0.5) this.snd('boo');
            } else if (!o && p.kickCd <= 0) { this.release(p, p.fx * 150, p.fy * 150, 10); p.pose = ''; this.snd('kick', 0.3); }
          }
          return;
        }
        if (!o || o.team === T || p.state !== 'ok' || p.tackleCd > 0 || p.role === 'gk' || o.role === 'gk' || o.immune > 0) return;
        if (this.isCtrl(p)) return; // ο δικός σου παίκτης κλέβει μόνο με τα κουμπιά
        const off = dist(o.x, o.y, b.x, b.y);
        if (Math.min(dist(p.x, p.y, o.x, o.y), dist(p.x, p.y, b.x, b.y)) < 9) {
          p.tackleCd = 0.65;
          const fd = dist(p.x, p.y, o.x, o.y) || 1;
          if ((p.fx * (o.x - p.x) + p.fy * (o.y - p.y)) / fd < 0.2) return;
          // από πίσω: συνήθως δεν «μπαίνει» (τον σκιάζει και περιμένει να γυρίσει) — λιγότερα φάουλ, πιο ρεαλιστικό
          if (this.behind(p, o) && Math.random() < 0.5) return;
          // καλό κλέψιμο: από τη μεριά της εστίας και κοιτώντας τη μπάλα (όχι από πίσω)
          const goalSide = Math.abs(p.x - this.ownX(T)) < Math.abs(o.x - this.ownX(T));
          let ch = 0.22 + (goalSide ? 0.06 : 0) + (T.r - o.team.r) / 220 + ((p.attrs.def * 0.6 + p.attrs.awa * 0.4) - 60) / 220 + Math.max(0, off - 5.5) * 0.05;
          // ο δικός σου παίκτης κρατάει πιο εύκολα τη μπάλα (ανάλογα με τη δυσκολία)
          if (this.ctrl === o) ch -= [0.07, 0.03, 0.0][SC.settings.diff ?? 1];
          ch += this.dk(T) * 0.05;
          if (o.attrs) ch -= ((o.attrs.ctl * 0.5 + o.attrs.dri * 0.5) - 60) / 220;
          ch -= this.shield(o, p);
          if (Math.random() < ch) {
            o.state = 'stun'; o.st = 0.45; o.fallen = false; o.s.lost++;
            this.take(p); T.stats.tackles++; p.s.tk++; this.snd('tackle');
          } else if (this.behind(p, o) && Math.random() < 0.06) this.foul(p, o, 'trip');
        }
      });
    }

    // ---------- Φάουλ, πλεονέκτημα, κάρτες ----------
    // ο p είναι «πίσω» από τον o (σε σχέση με το πού κοιτάει / τρέχει ο o)
    behind(p, o) { const dx = p.x - o.x, dy = p.y - o.y, d = Math.hypot(dx, dy) || 1; return (dx * (o.yx || 0) + dy * (o.yy || 0)) / d < -0.45; }
    inBox(T, x, y) { const gx = this.ownX(T); return Math.abs(x - gx) < 80 && Math.abs(y - CY) < 85; }
    foul(by, vic, how) {
      if (this.state !== 'play' || this.pendFoul) return;
      const D = by.team, T = vic.team, gx = this.goalX(T);
      D.stats.fouls++; by.s.fo = (by.s.fo || 0) + 1;
      vic.state = 'stun'; vic.st = 0.55; vic.fallen = true; vic.immune = 0.8;
      const box = this.inBox(D, vic.x, vic.y);
      // τελευταίος παίκτης: ο επιθετικός πήγαινε μόνος για γκολ (κανένας αμυντικός πιο κοντά στην εστία)
      // καθαρή ευκαιρία: ο επιθετικός με τη μπάλα, κεντρικά, κοντά στην εστία, κανένας άλλος αμυντικός πιο πίσω
      const lastMan = this.ball.owner === vic && dist(vic.x, vic.y, gx, CY) < 170 && Math.abs(vic.y - CY) < 100 && (vic.x - by.x) * T.dir > -2 &&
        !D.players.some((q) => q !== by && q.role !== 'gk' && q.state === 'ok' && Math.abs(q.x - gx) < Math.abs(vic.x - gx) - 4);
      let card = null;
      if (lastMan && !box && how !== 'push' && Math.random() < 0.35) card = 'red';
      else if (how === 'slide' && (this.behind(by, vic) || Math.hypot(by.vx, by.vy) > 120) && Math.random() < 0.3) card = 'yellow';
      else if ((lastMan && box && Math.random() < 0.5) || (this.behind(by, vic) && how !== 'push' && Math.random() < 0.08)) card = 'yellow';
      this.float(by, 'ΦΑΟΥΛ!', '#ff3b3b', 0.8); this.snd('tackle');
      this.crowdEv = { k: 'ooh', side: T.side, t: this.t };
      this.pendFoul = { by, vic, T, x: clamp(vic.x, 4, PW - 4), y: clamp(vic.y, 4, PH - 4), t: this.t, card, box };
      if (box) this.resolveFoul(false);
    }
    // μετά από λίγο: πλεονέκτημα (αν η ομάδα που δέχτηκε το φάουλ έχει τη μπάλα σε καλή θέση) ή ελεύθερο / πέναλτι
    updateFoul() {
      const f = this.pendFoul; if (!f) return;
      const o = this.ball.owner;
      if (o && o.team !== f.T) return this.resolveFoul(false);
      if (this.t - f.t > 0.7) return this.resolveFoul(!!(o && o.team === f.T && o !== f.vic));
    }
    resolveFoul(advantage) {
      const f = this.pendFoul; this.pendFoul = null; if (!f) return;
      if (advantage) { this.say('ΠΛΕΟΝΕΚΤΗΜΑ', '', 1.2, '#20c060', true); this.snd('whistle', 1); }
      if (f.card) this.giveCard(f.by, f.card);
      if (advantage) return;
      if (f.box) this.setPiece('pen', f.T, this.goalX(f.T) - f.T.dir * 56, CY);
      else this.setPiece('free', f.T, f.x, f.y);
    }
    giveCard(p, color) {
      const T = p.team;
      if (color === 'yellow') { p.yel = (p.yel || 0) + 1; if (p.yel >= 2) color = 'red'; else T.stats.yel++; }
      // ο τερματοφύλακας και ο ήρωας της καριέρας δεν αποβάλλονται (μένει κίτρινη)
      if (color === 'red' && (p.role === 'gk' || p.isPro || p === this.lockCtrl)) { color = 'yellow'; T.stats.yel++; }
      this.say(color === 'red' ? 'ΚΟΚΚΙΝΗ ΚΑΡΤΑ!' : 'ΚΙΤΡΙΝΗ ΚΑΡΤΑ', SC.up(p.name), 1.8, color === 'red' ? '#ff3b3b' : '#ffd23f', true);
      this.snd(color === 'red' ? 'boo' : 'ooh');
      if (color === 'red') { T.stats.red++; this.sendOff(p); }
    }
    sendOff(p) {
      const T = p.team, i = T.players.indexOf(p); if (i < 0) return;
      T.players.splice(i, 1); T.off.push(p); p.offField = true;
      if (this.dual) this.evq.push(['off', T.side, p.name]);
      if (this.ball.owner === p) this.ball.owner = null;
      if (this.dual) [0, 1].forEach((s) => this.withSide(s, () => { if (this.ctrl === p) this.ctrl = this.nearest(T, this.ball.x, this.ball.y, null); }));
      else if (this.ctrl === p) this.ctrl = this.nearest(T, this.ball.x, this.ball.y, null);
    }

    // ο κάτοχος με την πλάτη στον αμυντικό «προστατεύει» τη μπάλα με το σώμα (ανάλογα με τη δύναμη)
    shield(o, p) {
      const d = dist(p.x, p.y, o.x, o.y) || 1, behind = -((p.x - o.x) * o.yx + (p.y - o.y) * o.yy) / d;
      const so = o.attrs ? o.attrs.str * 0.75 + o.attrs.bal * 0.25 : 60, sp = p.attrs ? p.attrs.str : 60;
      return (behind > 0.3 ? 0.07 * behind * (0.5 + so / 100) : 0) + (so - sp) / 600;
    }

    take(p) {
      const b = this.ball;
      if (b.passFrom && b.passFrom.team === p.team && b.passFrom !== p) { p.team.stats.passOk++; b.passFrom.s.po++; }
      if (b.lastPass && b.lastPass.p.team !== p.team) b.lastPass = null;
      // ανάκτηση μπάλας → αντεπίθεση (για όσους παίζουν με αντεπιθέσεις)
      if (b.lastTouch && b.lastTouch.team !== p.team && p.team.st && p.team.st.counter) p.team.counterT = this.t + 4;
      p.pend = null;
      b.owner = p; b.passTo = null; b.passFrom = null; b.shot = null; b.lastTouch = p; b.z = p.role === 'gk' ? b.z : 0; b.vz = 0; b.aft = 0; b.curve = 0; b.side = 0; b.top = 0;
      b.dx = p.fx; b.dy = p.fy;
      // πρώτο άγγιγμα: όσο πιο γρήγορη η μπάλα και όσο λιγότερη τεχνική, τόσο πιο «βαρύ»
      const rel = Math.hypot(b.vx - p.vx, b.vy - p.vy);
      const skill = p.attrs ? p.attrs.ctl / 100 : clamp((p.team.r - 45) / 50, 0.3, 0.9);
      const toward = Math.hypot(p.vx, p.vy) > 30 && (b.vx * p.vx + b.vy * p.vy) < 0 ? 0.15 : 0;
      const mate = b.passFrom && b.passFrom.team === p.team;
      // τέλειο πρώτο άγγιγμα: ο παίκτης που ελέγχεις (στο ΕΥΚΟΛΟ όλη η ομάδα σου)· οι υπόλοιποι όπως ο υπολογιστής
      const assist = this.isCtrl(p) || this.ctrl === p || (this.isHumanTeam(p.team) && (SC.settings.diff ?? 1) === 0);
      const heavy = p.role === 'gk' || assist ? 0 : (clamp((rel - 110) / 260, 0, 1) * (1 - skill) * 0.75 + toward * clamp(rel / 300, 0, 1)) * (mate ? 0.25 : 1);
      // και με «βοήθεια» κρατάει λίγη από την ορμή της μπάλας (φυσικό πρώτο άγγιγμα, όχι μαγνήτης)
      const keep = assist ? 0.12 : 0.08 + heavy;
      b.vx = p.vx + (b.vx - p.vx) * keep; b.vy = p.vy + (b.vy - p.vy) * keep;
      p.holdT = 0;
      p.decT = rand(0.08, 0.22); p.tgt = null; p.touchT = 0; p.touchCd = heavy > 0.12 ? heavy * 1.1 : 0;
      if (this.isHumanTeam(p.team) && p.role !== 'gk' && !this.lockCtrl) this.ctrl = p;
      if (p === this.ctrl && this.buffer && (this.human !== null)) this.oneTouch(p);
    }

    // ο παίκτης σου παίρνει μπάλα στον αέρα: βολέ/κεφαλιά/πάσα/κοντρόλ με εντολή
    aerialHuman(p, T, gx, head) {
      const I = SC.input, b = this.ball;
            const bf = this.buffer && this.t - this.buffer.t < 0.8 ? this.buffer : null;
            const shootCmd = (bf && bf.k === 'a4') || I.a4;
            const [ax, ay] = this.aimDir(p);
            if (shootCmd && (gx - p.x) * T.dir > 0) {
              this.buffer = null;
              const acc = p.attrs ? 0.5 + (p.attrs.fin * 0.6 + p.attrs.sho * 0.4) / 300 : 0.6 + (T.r - 60) / 120;
              const pw = head ? 0.35 + (bf && bf.p ? bf.p : 0.6) * 0.45 : 0.5 + (bf && bf.p ? bf.p : 0.6) * 0.5;
              this.shoot(p, pw, I.y ? I.y * (GH - 6) : rand(-GH + 8, GH - 8), acc, true);
              this.float(p, head ? 'ΚΕΦΑΛΙΑ!' : 'ΒΟΛΕ!', '#ffd23f', 1); this.snd(head ? 'header' : 'kick', 0.8);
              return true;
            }
            if (bf && (bf.k === 'a1' || bf.k === 'a2' || bf.k === 'a3')) {
              this.buffer = null; b.z = Math.min(b.z, 2);
              if (bf.k === 'a3') this.longBall(p, 0.6); else this.humanPass(p, false, 0.3);
              this.float(p, head ? 'ΚΕΦΑΛΙΑ ΠΑΣΑ' : 'ΠΑΣΑ ΣΤΟΝ ΑΕΡΑ', '#cfd8dc', 0.8);
              return true;
            }
            if (!head) { this.take(p); this.float(p, 'ΚΟΝΤΡΟΛ', '#cfd8dc', 0.7); return true; }
            // πάσα για σένα: περιμένει να κατέβει η μπάλα για κοντρόλ
            if (b.passTo === p || (b.passFrom && b.passFrom.team === T)) return true;
            // κεφαλιά προς την κατεύθυνση του joystick
            this.release(p, ax * 130, ay * 130, 45, true); b.lastTouch = p; this.snd('header', 0.5);
            return true;
          }

    claim() {
      const b = this.ball;
      if (b.owner || b.kq) return;
      const sp = Math.hypot(b.vx, b.vy);
      // ψηλές μπάλες: κεφαλιές, βολέ, κοντρόλ με το στήθος
      const gp = b.gkProt && this.t - b.gkProt.t < 0.5 ? b.gkProt : null;
      if (b.z >= 6.5 && b.z < 22) {
        let best = null, bd = 1e9;
        this.all().forEach((p) => { if (gp && p.team !== gp.T && dist(p.x, p.y, gp.x, gp.y) < 30) return; if (p.role === 'gk' || p.state !== 'ok' || p.kickCd > 0) return; if (b.shot && b.shot.fk && b.shot.team !== p.team && (p.wall || b.z > 14.5)) return; const d = dist(p.x, p.y, b.x, b.y); if (d < 8 && d < bd) { bd = d; best = p; } });
        if (best) {
          const p = best, T = p.team, gx = this.goalX(T), dG = dist(p.x, p.y, gx, CY);
          const head = b.z > 11;
          if (head) { p.pose = 'header'; p.poseT = 0.4; p.vz = 70; }
          const human = this.isCtrl(p);
          if (human && this.withSide(T.side, () => this.aerialHuman(p, T, gx, head))) return;
          if (dG < 150 && (gx - p.x) * T.dir > 0) {
            const acc = p.attrs ? 0.5 + (p.attrs.fin * 0.6 + p.attrs.sho * 0.4) / 300 : 0.55 + (T.r - 60) / 120;
            this.shoot(p, head ? 0.55 : 0.75, human && I.y ? I.y * (GH - 6) : rand(-GH + 6, GH - 6), acc, true);
            this.float(p, head ? 'ΚΕΦΑΛΙΑ!' : 'ΒΟΛΕ!', '#ffd23f', 1);
            return;
          }
          if (!head && (b.passTo === p || Math.random() < 0.6)) { this.take(p); this.float(p, 'ΚΟΝΤΡΟΛ', '#cfd8dc', 0.7); return; }
          if (b.passFrom && b.passFrom.team === T) return; // δική μας ψηλή πάσα: την αφήνει να πέσει
          const d = T.dir;
          this.release(p, d * rand(100, 150), rand(-60, 60), 55, true);
          b.lastTouch = p;
          return;
        }
      }
      let best = null, bd = 1e9;
      this.all().forEach((p) => {
        if (p.state === 'stun' || p.state === 'rec' || p.state === 'slide' || p.kickCd > 0) return;
        if (gp && p.team !== gp.T && dist(p.x, p.y, gp.x, gp.y) < 30) return;
        const gk = p.role === 'gk';
        // δυνατό σουτ αντιπάλου: ο αμυντικός πρέπει να είναι πάνω στη γραμμή της μπάλας (όχι «καθαρό» σταμάτημα από 6 μέτρα)
        const vsShot = !gk && b.shot && b.shot.team !== p.team && sp > 160;
        // ακτίνα τερματοφύλακα: στη βουτιά ανάλογα με την ποιότητά του, λίγο μικρότερη για μπάλες στο «παραθυράκι»/χαμηλά στη γωνία
        const reach = gk ? (p.state === 'dive' ? (b.shot ? 8.5 + (p.attrs ? p.attrs.div * 0.6 + p.attrs.ref * 0.4 : 65) / 40 - (b.z > 13 || b.z < 1.5 ? 1.2 : 0) - (b.shot.pen && Math.abs(b.y - CY) > 14 ? 3.8 : 0) + (b.shot.air ? 1.5 : 0) : 13) : b.shot && b.shot.pen ? 6.5 : 8.5) : vsShot ? 3.6 : b.passTo === p ? 9.5 : 6.5;
        const zmax = gk ? 21 : b.passTo === p ? 8 : 6.5;
        const d = dist(p.x, p.y, b.x, b.y);
        if (d < reach && b.z < zmax && d < bd) { bd = d; best = p; }
      });
      if (!best) return;
      const p = best;
      // σουτ που χτυπάει σε αμυντικό: συνήθως κόντρα (η μπάλα αλλάζει πορεία), όχι κοντρόλ
      if (p.role !== 'gk' && b.shot && b.shot.team !== p.team && sp > 160 && Math.random() < 0.7) {
        b.vx = b.vx * rand(-0.35, 0.25) + rand(-60, 60); b.vy = b.vy * rand(-0.3, 0.4) + rand(-70, 70); b.vz = rand(5, 55); b.z = Math.max(b.z, 1);
        b.lastTouch = p; b.shot = null; p.kickCd = 0.3; this.float(p, 'ΚΟΝΤΡΑ!', '#cfd8dc', 0.7); this.snd('block'); this.crowdEv = { k: 'ooh', side: this.other(p.team).side, t: this.t };
        return;
      }
      if (p.role === 'gk') {
        const T = p.team;
        if (b.shot && b.shot.team !== T) {
          if (b.shot.tried) return;
          b.shot.tried = true;
          // πέναλτι: ακόμα κι όταν μαντεύει σωστά, μια καλή εκτέλεση στη γωνία μπαίνει συχνά
          if (b.shot.pen && Math.random() > clamp(0.45 + ((p.attrs.ref * 0.5 + p.attrs.div * 0.5) - 60) / 150 - (Math.abs(b.y - CY) > 16 ? 0.15 : 0) - (sp > 380 ? 0.1 : 0), 0.12, 0.75)) return;
          // πιάσιμο: εύκολα στα μέτρια σουτ, πιο δύσκολα στις κανονιές και στις βουτιές
          const sd = b.shot.by ? dist(b.shot.by.x, b.shot.by.y, this.ownX(T), CY) : 100;
          let ch = clamp(1.7 - sp / 520 + (p.attrs.han - 65) / 140 + clamp((sd - 100) / 200, 0, 0.15) + this.dk(T) * 0.05, 0.45, 0.96);
          if (p.state === 'dive') ch *= 0.9;
          b.shot.team.stats.on++; T.stats.saves++; if (b.shot.by) b.shot.by.s.on++;
          this.crowdEv = { k: 'save', side: T.side, t: this.t };
          this.snd('ooh');
          // ψηλή δυνατή μπάλα: γροθιά
          if (b.z > 13 && sp > 260 && Math.random() < 0.5) {
            const d = T.dir;
            this.release(p, d * rand(110, 160), rand(-1, 1) * 90, 70, true);
            p.pose = 'punch'; p.poseT = 0.35; p.kickCd = 0.4; this.snd('catch'); this.float(p, 'ΓΡΟΘΙΑ!', '#ffd23f', 0.8);
            return;
          }
          if (Math.random() < ch) { this.take(p); p.hold = 1.0; p.pose = 'catch'; p.poseT = 0.5; this.snd('catch'); this.snd('applause'); this.say('ΤΗΝ ΜΠΛΟΚΑΡΕ!', SC.up(p.name), 1, '#ffd23f'); }
          else {
            const d = T.dir;
            const side = Math.sign(b.y - CY) || (Math.random() < 0.5 ? -1 : 1);
            // απόκρουση: προς τα έξω/στο πλάι, όχι πίσω στη μέση της περιοχής· συχνά άουτ για κόρνερ
            if (Math.random() < 0.35) this.release(p, -d * rand(20, 60), side * rand(90, 150), rand(40, 80));
            else this.release(p, Math.abs(b.vx) * 0.2 * d + rand(5, 25) * d, side * rand(110, 170), rand(30, 70));
            p.kickCd = 0.4; this.snd('catch'); this.say('ΑΠΟΚΡΟΥΣΗ!', '', 0.8, '#ffd23f');
          }
          return;
        }
        const ox = this.ownX(T);
        if (Math.abs(b.x - ox) < 80 && Math.abs(b.y - CY) < 85) {
          // σέντρα/ψηλή μπάλα: δεν την πιάνει πάντα — γροθιά ή «χάνει» τη μπάλα (ευκαιρία για τον επιθετικό)
          if (b.z > 8 && b.passFrom && b.passFrom.team !== T) {
            if (p.claimT > this.t) return;
            p.claimT = this.t + 0.6;
            const r = Math.random(), ok = 0.5 + ((p.attrs.han * 0.5 + p.attrs.gpos * 0.5) - 60) / 160;
            if (r > ok + 0.28) { p.kickCd = 0.35; this.float(p, 'ΤΗΝ ΕΧΑΣΕ!', '#cfd8dc', 0.7); return; }
            if (r > ok) { this.release(p, T.dir * rand(100, 150), rand(-1, 1) * 80, 65, true); p.pose = 'punch'; p.poseT = 0.35; p.kickCd = 0.4; this.snd('catch'); this.float(p, 'ΓΡΟΘΙΑ!', '#ffd23f', 0.8); return; }
          }
          this.take(p); p.hold = 0.8; p.pose = 'catch'; p.poseT = 0.4; this.snd('catch'); return;
        }
      }
      // γρήγορη πάσα αντιπάλου: δεν την κόβει πάντα (μπορεί να του περάσει)
      if (b.passFrom && b.passFrom.team !== p.team && p.role !== 'gk') {
        const hum = this.isHumanTeam(b.passFrom.team);
        if ((hum && (bd > 4.5 || Math.random() < (sp > 120 ? 0.55 : 0.3))) || (!hum && sp > 170 && Math.random() < 0.5)) { p.kickCd = 0.25; return; }
      }
      if (sp > 280 && p.role !== 'gk' && Math.random() < 0.5) {
        b.vx *= -0.3; b.vy += rand(-60, 60); b.lastTouch = p; p.kickCd = 0.25; this.snd('kick', 0.2); return;
      }
      this.take(p);
    }

    // μπάλα στο πόδι που φτάνει στη γραμμή μέσα στα δοκάρια: τη σπρώχνει στα δίχτυα (γκολ)
    walkIn(p) {
      const b = this.ball;
      const gl = b.x > PW - 2.5 ? PW : b.x < 2.5 ? 0 : null;
      if (gl === null || Math.abs(b.y - CY) > GH - 1.5 || p.role === 'gk') return false;
      const s = gl ? 1 : -1;
      b.owner = null; b.x = gl ? PW - 1 : 1; b.vx = s * Math.max(90, Math.abs(p.vx) + 40); b.vy = p.vy * 0.3; b.z = 0; b.vz = 0;
      b.lastTouch = p; p.kickCd = 0.3;
      return true;
    }

    // ---------- Στημένα: πλάγιο με το πόδι και κόρνερ ----------
    setPiece(kind, T, x, y) {
      const b = this.ball, O = this.other(T);
      b.owner = null; b.vx = b.vy = b.vz = 0; b.z = 0; b.shot = null; b.passTo = null; b.passFrom = null; b.trail.length = 0;
      b.x = x; b.y = y;
      const outs = T.players.filter((q) => q.role !== 'gk');
      let tk = null, bd = 1e9; outs.forEach((q) => { const d = dist(q.x, q.y, x, y); if (d < bd) { bd = d; tk = q; } });
      // πέναλτι: το χτυπάει ο καλύτερος σουτέρ (ή ο ήρωας της καριέρας)
      if (kind === 'pen') tk = this.lockCtrl && this.lockCtrl.team === T ? this.lockCtrl : outs.slice().sort((a, c) => (c.attrs.fin + c.attrs.com) - (a.attrs.fin + a.attrs.com))[0];
      this.all().forEach((q) => (q.wall = false));
      const inY = y < CY ? 1 : -1, inX = x < PW / 2 ? 1 : -1;
      tk.x = x - (kind === 'corner' ? inX * 3 : 0); tk.y = y - inY * 3; tk.state = 'ok'; tk.vx = tk.vy = 0;
      tk.fx = kind === 'corner' ? inX * 0.6 : 0; tk.fy = inY; { const l = Math.hypot(tk.fx, tk.fy); tk.fx /= l; tk.fy /= l; }
      if (kind === 'free' || kind === 'pen') {
        const gx = this.goalX(T), dx = gx - x, dy = CY - y, dl = Math.hypot(dx, dy) || 1;
        tk.x = x - (dx / dl) * 4; tk.y = y - (dy / dl) * 4; tk.fx = dx / dl; tk.fy = dy / dl;
        O.players.concat(T.players).forEach((q) => { q.vx = q.vy = 0; q.run = null; if (q.state !== 'ok') { q.state = 'ok'; q.fallen = false; } });
        if (kind === 'pen') {
          // όλοι έξω από την περιοχή, ο τερματοφύλακας στη γραμμή
          this.all().forEach((q, i) => { if (q === tk || q.role === 'gk') return; q.x = gx - T.dir * rand(96, 112); q.y = CY + (i % 2 ? 1 : -1) * rand(20, 80); });
          const g = O.players[0]; g.x = gx - T.dir * 2; g.y = CY; g.fx = -T.dir; g.fy = 0;
        } else {
          // τείχος: 2 αμυντικοί στα 18 μέτρα ανάμεσα στη μπάλα και την εστία (αν το ελεύθερο είναι «σουτάρισμα»)
          const near = dl < 210;
          const wall = O.players.filter((q) => q.role !== 'gk').sort((a, c) => dist(a.x, a.y, x, y) - dist(c.x, c.y, x, y)).slice(0, near ? 2 : 0);
          const nx = -dy / dl, ny = dx / dl;
          wall.forEach((q, i) => { q.x = q.wx = x + (dx / dl) * 18 + nx * (i - 0.5) * 3.6; q.y = q.wy = y + (dy / dl) * 18 + ny * (i - 0.5) * 3.6; q.wall = true; q.fx = -dx / dl; q.fy = -dy / dl; });
          // οι υπόλοιποι αντίπαλοι τουλάχιστον 18 μακριά από τη μπάλα
          O.players.forEach((q) => { if (q.wall || q.role === 'gk') return; const d = dist(q.x, q.y, x, y); if (d < 20) { q.x = x + ((q.x - x) / (d || 1)) * 20; q.y = y + ((q.y - y) / (d || 1)) * 20; } });
          const g = O.players[0]; g.x = gx - T.dir * 4; g.y = CY - Math.sign(y - CY) * 6;
        }
      }
      if (kind === 'corner') {
        // επιθετικοί στην περιοχή, αμυντικοί πάνω τους
        const gx = this.goalX(T), d = T.dir;
        const spots = [[22, -12], [16, 10], [34, 2], [62, -20]];
        outs.filter((q) => q !== tk).forEach((q, i) => { const s = spots[i % 4]; q.x = gx - d * s[0]; q.y = CY + s[1]; q.vx = q.vy = 0; q.state = 'ok'; q.run = null; });
        O.players.filter((q) => q.role !== 'gk').forEach((q, i) => { const s = spots[i % 4]; q.x = gx - d * (s[0] - 4); q.y = CY + s[1] + 4; q.vx = q.vy = 0; q.state = 'ok'; });
        const g = O.players[0]; g.x = gx - d * 5; g.y = CY; g.state = 'ok';
      }
      b.owner = tk; b.lastTouch = tk; tk.holdT = 0;
      if (this.dual) { this.withSide(T.side, () => (this.ctrl = tk)); this.withSide(O.side, () => (this.ctrl = this.nearest(O, x, y, null))); }
      else {
        if (this.isHumanTeam(T) && !this.lockCtrl) this.ctrl = tk;
        if (this.isHumanTeam(O) && !this.lockCtrl) this.ctrl = this.nearest(O, x, y, null);
      }
      this.sp = { kind, T, taker: tk, x, y, t: 0 };
      this.state = 'set';
      const hint = kind === 'pen' ? (this.isHumanTeam(T) ? 'ΚΡΑΤΑ ΣΟΥΤ · JOYSTICK = ΓΩΝΙΑ' : this.isHumanTeam(O) ? 'ΒΟΥΤΙΑ: ΚΙΝΗΣΕ ΤΟ JOYSTICK' : SC.up(T.t.name)) : kind === 'free' && this.isHumanTeam(T) ? 'ΣΟΥΤ / ΠΑΣΑ / ΣΕΝΤΡΑ' : SC.up(T.t.name);
      this.say({ corner: 'ΚΟΡΝΕΡ', kick: 'ΠΛΑΓΙΟ', free: 'ΦΑΟΥΛ · ΕΛΕΥΘΕΡΟ', pen: 'ΠΕΝΑΛΤΙ!' }[kind] || 'ΠΛΑΓΙΟ', hint, kind === 'pen' ? 2.2 : 1.4, kind === 'pen' ? '#ff3b3b' : '#ffd23f', true);
      this.snd('whistle', kind === 'pen' || kind === 'free' ? 2 : 1);
      if (kind === 'pen') this.snd('ooh');
      if (this.dual) [0, 1].forEach((s) => this.withSide(s, () => { this.mode = s === T.side ? 'att' : 'def'; SC.input.setMode && SC.input.setMode(this.mode, false); }));
      else if (this.human !== null && !this.demo) SC.input.setMode && SC.input.setMode(this.isHumanTeam(T) ? 'att' : 'def', !!this.lockCtrl);
    }

    updateSet() {
      if (this.dual && this._in !== this.sp.T.side) return this.withSide(this.sp.T.side, () => this.updateSet());
      const sp = this.sp, b = this.ball, tk = sp.taker, T = sp.T, I = SC.input;
      sp.t += DT;
      this.clockStop = true;
      // κόρνερ: οι επιθετικοί παίρνουν θέσεις στην περιοχή (πρώτο δοκάρι, πέναλτι, δεύτερο δοκάρι, «δεύτερη μπάλα»),
      // οι αμυντικοί μαρκάρουν από τη μεριά της εστίας
      const gxC = this.goalX(T), side = sp.y < CY ? -1 : 1;
      const SPOTS = [[20, side * 12], [40, 0], [30, -side * 22], [70, side * 30]];
      const att = T.players.filter((p) => p !== tk && p.role !== 'gk'), dfs = this.other(T).players.filter((p) => p.role !== 'gk');
      this.all().forEach((p) => {
        if (p.wall) { p.x = p.wx; p.y = p.wy; p.vx = p.vy = 0; }
        if (p === tk || p.role === 'gk' || p.wall || sp.kind === 'pen' || (sp.kind === 'free' && p.team !== T)) { p.dx = p.dy = 0; return; }
        if (sp.kind === 'corner') {
          if (p.team === T) { const k = att.indexOf(p), s0 = SPOTS[k % 4]; p.cs = { x: gxC - T.dir * s0[0], y: CY + s0[1] }; return this.moveTo(p, p.cs.x, p.cs.y, 0.9); }
          const q = att[dfs.indexOf(p) % Math.max(1, att.length)];
          if (q) { const tx = (q.cs ? q.cs.x : q.x) + T.dir * 6, ty = q.cs ? q.cs.y : q.y; return this.moveTo(p, tx, ty, 0.9); }
        }
        this.formation(p, p.team === T ? 1 : -1, 0.6);
      });
      this.movePlayers();
      if (sp.kind === 'free' || sp.kind === 'pen') { const gx = this.goalX(T), dx = gx - sp.x, dy = CY - sp.y, dl = Math.hypot(dx, dy) || 1; tk.x = sp.x - (dx / dl) * 4; tk.y = sp.y - (dy / dl) * 4; }
      else tk.x = sp.x - (sp.kind === 'corner' ? Math.sign(PW / 2 - sp.x) * 3 : 0), tk.y = sp.y - (sp.y < CY ? -3 : 3);
      tk.dx = tk.dy = 0; tk.vx = tk.vy = 0;
      b.x = sp.x; b.y = clamp(sp.y, 1, PH - 1); b.vx = b.vy = 0; b.z = 0;
      this.updateRef(); SC.R.follow(this);
      const human = this.isHumanTeam(T) && !this.demo;
      const pressed = (k) => I[k] && !this.prev[k];
      if (sp.kind === 'free' || sp.kind === 'pen') return this.updateDeadBall(sp, tk, T, human, I, pressed);
      let go = null;
      if (sp.t > 0.7) {
        if (human) {
          if (pressed('a1') || pressed('a2')) go = 'short';
          else if (pressed('a3') || pressed('a4')) go = 'cross';
          else if (sp.t > 6) go = sp.kind === 'corner' ? 'cross' : 'short';
          if (I.x || I.y) { const l = Math.hypot(I.x, I.y); tk.fx = I.x / l; tk.fy = I.y / l; }
        } else if (sp.t > 1.1) go = sp.kind === 'corner' ? (Math.random() < 0.75 ? 'cross' : 'short') : 'short';
      }
      if (human) ['a1', 'a2', 'a3', 'a4', 'sw', 'trick'].forEach((k) => (this.prev[k] = I[k]));
      if (!go) return;
      this.state = 'play'; this.clockStop = false;
      if (go === 'cross') {
        // σέντρα στον συμπαίκτη της περιοχής που είναι πιο κοντά στο σημείο που σημαδεύεις
        const gx = this.goalX(T), aimX = gx - T.dir * (sp.kind === 'corner' ? 34 : 20), aimY = CY + (human && I.y ? I.y * 20 : 0);
        let q = null, qd = 1e9;
        T.players.forEach((m) => { if (m === tk || m.role === 'gk') return; const d = dist(m.x, m.y, aimX, aimY) + (human ? 0 : rand(0, 25)); if (d < qd) { qd = d; q = m; } });
        if (sp.kind === 'kick' && human) this.longBall(tk, 0.6); else this.pass(tk, q, true);
      } else if (human) this.humanPass(tk, false, 0.3);
      else { const q = this.bestPass(tk, false) || this.nearest(T, tk.x, tk.y, tk); this.pass(tk, q, false); }
      tk.kickCd = 0.3;
    }

    // ---------- Ελεύθερο / πέναλτι ----------
    // Παίκτης: ΣΟΥΤ (κράτημα = δύναμη, joystick = σημάδι), ΠΑΣΑ/ΚΑΘΕΤΗ = κοντή πάσα, ΜΑΚΡΙΑ = σέντρα. Υπολογιστής: αποφασίζει μόνος.
    updateDeadBall(sp, tk, T, human, I, pressed) {
      const gx = this.goalX(T), dG = dist(sp.x, sp.y, gx, CY), shootable = sp.kind === 'pen' || (dG < 210 && Math.abs(sp.y - CY) < 130);
      let go = null, pw = 0.6;
      if (human) {
        if (I.x || I.y) { const l = Math.hypot(I.x, I.y); sp.aimY = I.y / l; }
        if (I.a4 && shootable) { sp.ch = Math.min(1, (sp.ch || 0) + DT / 0.7); this.charging = 'shoot'; this.charge = sp.ch; }
        else if (sp.ch) { go = 'shoot'; pw = sp.ch; sp.ch = 0; this.charging = null; this.charge = 0; }
        else if (sp.t > 0.6 && (pressed('a1') || pressed('a2'))) go = 'short';
        else if (sp.t > 0.6 && pressed('a3')) go = 'cross';
        else if (sp.t > 9) go = shootable ? 'shoot' : 'short';
        ['a1', 'a2', 'a3', 'a4', 'sw', 'trick'].forEach((k) => (this.prev[k] = I[k]));
      } else if (sp.t > 1.6) {
        go = shootable && (sp.kind === 'pen' || Math.random() < 0.65) ? 'shoot' : dG < 260 ? 'cross' : 'short';
        pw = rand(0.55, 0.9); sp.aimY = (Math.random() < 0.5 ? -1 : 1) * (sp.kind === 'pen' ? (Math.random() < 0.1 ? 0 : rand(0.7, 1)) : rand(0.4, 1));
      }
      if (!go) return;
      this.state = 'play'; this.clockStop = false;
      const aim = (sp.aimY || 0) * (GH - 6);
      if (go === 'shoot') sp.kind === 'pen' ? this.penShot(tk, aim, pw, human) : this.fkShot(tk, aim, pw);
      else if (go === 'cross') { const q = T.players.filter((m) => m !== tk && m.role !== 'gk').sort((a, c) => dist(a.x, a.y, gx, CY) - dist(c.x, c.y, gx, CY))[0]; if (q) this.pass(tk, q, true); }
      else if (human) this.humanPass(tk, false, 0.3);
      else { const q = this.bestPass(tk, false) || this.nearest(T, tk.x, tk.y, tk); if (q) this.pass(tk, q, false); }
      tk.kickCd = 0.3;
      this.wallT = this.t + 1.5;
    }
    // ελεύθερο απευθείας: πάνω από το τείχος και «κάθεται» κάτω από το δοκάρι, με φάλτσο
    fkShot(p, aimY, power) {
      const T = p.team, b = this.ball, gx = this.goalX(T);
      const skill = p.attrs ? (p.attrs.lon * 0.5 + p.attrs.pas * 0.3 + p.attrs.com * 0.2) / 100 : 0.65;
      const ty = CY + aimY + rand(-1, 1) * (1 - skill) * 26 + rand(-1, 1) * Math.max(0, power - 0.85) * 30;
      const dx = gx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy) || 1;
      const sp = 255 + power * 150, t = d / sp, tw = Math.min(t * 0.8, 18 / sp);
      const zt = clamp(rand(4, BAR - 3) + (power - 0.7) * 14, 2, BAR + 6);
      // η μπάλα πρέπει να περάσει πάνω από τα κεφάλια του τείχους (~19) και να «κάτσει» κάτω από το δοκάρι
      const zw = 19 + (1 - power) * 2, g = Math.max(GRAV, (2 * (zw - (zt * tw) / t)) / (tw * (t - tw)));
      const vz = (zt + (g / 2) * t * t) / t;
      const th = 0.09 * Math.sign((ty - CY) || 1) * Math.sign(dx || 1), c = Math.cos(th), sn = Math.sin(th);
      const ux = (dx / d) * c - (dy / d) * sn, uy = (dx / d) * sn + (dy / d) * c;
      this.release(p, ux * sp, uy * sp, vz); b.z = 1;
      b.shot = { team: T, by: p, tried: false, t0: this.t, dip: g - GRAV, fk: true };
      b.side = -Math.sign(th) * (2 * sp * sp * Math.sin(Math.abs(th))) / d; b.sideT = t * 1.15;
      p.pose = 'kick'; p.poseT = 0.3; T.stats.shots++; p.s.sh++;
      this.snd('kick', 0.8); this.float(p, 'ΕΛΕΥΘΕΡΟ!', '#ffd23f', 0.8);
    }
    // πέναλτι: ο τερματοφύλακας «διαλέγει» πλευρά τη στιγμή του σουτ (ο παίκτης με το joystick, ο υπολογιστής μαντεύει)
    penShot(p, aimY, power, human) {
      const T = p.team, O = this.other(T), g = O.players[0], b = this.ball;
      const acc = clamp(0.62 + (p.attrs ? p.attrs.fin * 0.5 + p.attrs.com * 0.5 : 60) / 260 - Math.max(0, power - 0.85) * 0.8, 0.3, 0.98);
      this.shoot(p, 0.45 + power * 0.5, aimY, acc, false, power < 0.45 ? 'place' : 'normal');
      b.shot.pen = true; b.side = 0;
      const ty = CY + aimY, aimS = Math.abs(aimY) < 9 ? 0 : Math.sign(aimY);
      let s;
      if (this.isHumanTeam(O) && !this.dual && !this.demo && Math.abs(SC.input.y) > 0.3) s = Math.sign(SC.input.y);
      else s = Math.random() < 0.06 + ((g.attrs ? g.attrs.ref : 60) - 50) / 300 ? aimS : SC.pick([-1, 0, 1]);
      g.penS = s;
      if (s) { g.state = 'dive'; g.st = 0.6; g.vy = s * 140; g.vx = 0; g.vz = 40; g.diveDir = s * -O.dir * -1; }
      void ty;
    }

    // ---------- Τερματοφύλακας με τη μπάλα στα χέρια (ομάδα του παίκτη) ----------
    gkHolding() {
      const b = this.ball, g = b.owner;
      return g && g.role === 'gk' && this.human !== null && !this.demo && this.isHumanTeam(g.team) && this.state === 'play' ? g : null;
    }
    humanGK(g) {
      const I = SC.input, T = g.team;
      const pressed = (k) => I[k] && !this.prev[k];
      if (this.mode !== 'att') { this.mode = 'att'; SC.input.setMode && SC.input.setMode('att', !!this.lockCtrl); }
      g.holdT = (g.holdT || 0) + DT;
      g.dx = g.dy = 0; g.vx *= 0.8; g.vy *= 0.8;
      if (I.x || I.y) { const l = Math.hypot(I.x, I.y); g.fx = I.x / l; g.fy = I.y / l; } else { g.fx = T.dir; g.fy = 0; }
      const prevKeys = () => ['a1', 'a2', 'a3', 'a4', 'sw', 'trick'].forEach((k) => (this.prev[k] = I[k]));
      if (g.holdT > 0.35) {
        if (pressed('a1') || pressed('a2')) { prevKeys(); this.ball.gkProt = { t: this.t, T, x: g.x, y: g.y }; return this.humanPass(g, false, 0.3); }
        if (pressed('a3') || pressed('a4')) { prevKeys(); this.ball.gkProt = { t: this.t, T, x: g.x, y: g.y }; return this.longBall(g, 0.8); }
      }
      prevKeys();
      // πάνω από 5 δευτερόλεπτα στα χέρια: κόρνερ για τον αντίπαλο
      if (g.holdT > 5) {
        this.say('5 ΔΕΥΤΕΡΟΛΕΠΤΑ!', 'ΚΟΡΝΕΡ', 1.2, '#ffd23f', true);
        const ex = this.ownX(T);
        this.setPiece('corner', this.other(T), ex === 0 ? 0.5 : PW - 0.5, g.y < CY ? 0.5 : PH - 0.5);
      }
    }

    // ---------- Μπάλα ----------
    updateBall() {
      const b = this.ball;
      if (b.kq) {
        // λίγα ms μέχρι την επαφή: η μπάλα μένει στο πόδι του παίκτη
        const q = b.kq, p = q.p; q.t -= DT;
        b.x += (p.x + p.fx * 2.6 - b.x) * 0.5; b.y += (p.y + p.fy * 2.6 + 0.4 - b.y) * 0.5; b.vx = b.vy = 0;
        if (q.t > 0 && p.state === 'ok') return;
        b.kq = null; b.vx = q.vx; b.vy = q.vy; b.vz = q.vz; b.z = q.vz > 0 ? 1 : 0;
        if (b.shot) b.shot.t0 = this.t;
      }
      if (b.owner) {
        const p = b.owner;
        b.trail.length = 0; b.z = 0; b.vz = 0;
        if (p.role === 'gk') {
          // ο τερματοφύλακας κρατάει τη μπάλα στα χέρια, στο ύψος του στήθους
          b.x += (p.x + p.fx * 1.6 - b.x) * 0.6; b.y += (p.y + p.fy * 1.2 + 1.2 - b.y) * 0.6; b.vx = p.vx; b.vy = p.vy; b.z = p.z + 8.5;
          p.pose = 'catch'; p.poseT = 0.12;
          return;
        }
        const ps = Math.hypot(p.vx, p.vy);
        // ο δικός σου παίκτης: «κολλημένη» μπάλα στο πόδι, όπως στο FIFA / ISS (μικρά αγγίγματα με τον ρυθμό του βήματος)
        if (this.isCtrl(p)) {
          // ντρίμπλα με αγγίγματα: η μπάλα κυλάει λίγο μπροστά και ο παίκτης την ξαναγγίζει στον ρυθμό του βήματος.
          // Υποβοήθηση ώστε να μένει πάντα κοντά (εύκολος έλεγχος, όπως στο FIFA / ISS), καλύτερη με υψηλή ντρίμπλα.
          const dri = p.attrs ? (p.attrs.dri * 0.6 + p.attrs.ctl * 0.4) / 100 : 0.7, run = clamp(ps / 90, 0, 1), want = Math.hypot(p.dx, p.dy);
          b.x += b.vx * DT; b.y += b.vy * DT;
          b.vx *= 1 - 2 * DT; b.vy *= 1 - 2 * DT;
          const dx = b.x - p.x, dy = b.y - p.y, d = Math.hypot(dx, dy);
          const ahead = dx * p.fx + dy * p.fy, lat = -dx * p.fy + dy * p.fx;
          p.touchCd = (p.touchCd || 0) - DT;
          if (p.state !== 'ok' || (ps < 12 && want < 5)) {
            // ακίνητος: σταματάει τη μπάλα μπροστά στο πόδι
            const tx = p.x + p.fx * 3.2, ty = p.y + p.fy * 3.2 + 0.5;
            b.vx += ((tx - b.x) * 10 - b.vx) * 0.4; b.vy += ((ty - b.y) * 10 - b.vy) * 0.4;
          } else if (d < 10 && ((p.touchCd <= 0 && ahead < 3 + run * 2.5) || Math.abs(lat) > 2.2 || ahead < 1.2)) {
            // άγγιγμα προς την κατεύθυνση του joystick (στις στροφές αμέσως)
            const along = Math.max(0, p.vx * p.fx + p.vy * p.fy);
            const sp = Math.max(along, want * 0.6) * (p.sprinting ? 1.22 : 1.12) + 5;
            b.x += (p.x + p.fx * 3 - b.x) * 0.45; b.y += (p.y + p.fy * 3 + 0.5 - b.y) * 0.45;
            b.vx = p.fx * sp; b.vy = p.fy * sp;
            p.touchCd = (p.sprinting ? 0.3 : 0.2) * (1.15 - dri * 0.3);
            if (!p.pose) { p.pose = 'touch'; p.poseT = 0.12; }
          }
          // υποβοήθηση: αν η μπάλα απομακρύνεται, ο παίκτης την «μαζεύει»
          if (d > 4) { const k = (d - 4) * (4 + dri * 4) * DT; b.vx += (p.x + p.fx * 3.5 - b.x) * k; b.vy += (p.y + p.fy * 3.5 - b.y) * k; }
          if (d > 8) { b.x = p.x + (dx / d) * 8; b.y = p.y + (dy / d) * 8; }
          if (this.walkIn(p)) return;
          b.x = clamp(b.x, 1, PW - 1); b.y = clamp(b.y, 1, PH - 1);
          b.spin += Math.hypot(b.vx, b.vy) * DT * 0.25;
          return;
        }
        // ντρίμπλα με πραγματική φυσική: η μπάλα κυλάει μόνη της και ο παίκτης την ξαναγγίζει
        b.x += b.vx * DT; b.y += b.vy * DT;
        b.vx *= 1 - 3.2 * DT; b.vy *= 1 - 3.2 * DT;
        const dx = b.x - p.x, dy = b.y - p.y, d = Math.hypot(dx, dy);
        p.touchCd = (p.touchCd || 0) - DT;
        const aligned = d > 0.1 ? (dx * p.fx + dy * p.fy) / d : 1;
        if (ps < 14 && (Math.hypot(p.dx, p.dy) < 5)) {
          // ακίνητος: σταματάει τη μπάλα στο πόδι
          const tx = p.x + p.fx * 3.5, ty = p.y + p.fy * 3.5 + 0.5;
          b.vx += ((tx - b.x) * 9 - b.vx) * 0.35; b.vy += ((ty - b.y) * 9 - b.vy) * 0.35;
        } else if (d < 7.5 && (p.touchCd <= 0 || aligned < 0.55)) {
          // άγγιγμα: η μπάλα σπρώχνεται προς τα εκεί που θέλει να πάει ο παίκτης (γρήγορες στροφές)
          const want = Math.hypot(p.dx, p.dy) || ps;
          // μικρά, κοντινά αγγίγματα (η μπάλα μένει κοντά στο πόδι, λίγο πιο μακριά στο σπριντ)
          const k = p.sprinting ? 1.3 : 1.12;
          const along = Math.max(0, p.vx * p.fx + p.vy * p.fy);
          const sp = Math.max(along, want * 0.5) * k + 5;
          b.vx = p.fx * sp; b.vy = p.fy * sp;
          b.x = p.x + p.fx * 3.5; b.y = p.y + p.fy * 3.5 + 0.5;
          p.touchCd = p.sprinting ? 0.32 : 0.22;
          if (!p.pose) { p.pose = 'touch'; p.poseT = 0.14; }
        }
        if (this.walkIn(p)) return;
        b.x = clamp(b.x, 1, PW - 1);
        if (b.y < 1) { b.y = 1; b.vy = Math.abs(b.vy) * 0.5; }
        if (b.y > PH - 1) { b.y = PH - 1; b.vy = -Math.abs(b.vy) * 0.5; }
        b.spin += Math.hypot(b.vx, b.vy) * DT * 0.25;
        // ήπιο «κράτημα»: αν η μπάλα απομακρύνεται πολύ, ο παίκτης την προλαβαίνει πιο εύκολα
        if (d > 6 && d < 16 && ps > 14) { const tx = p.x + p.fx * 4, ty = p.y + p.fy * 4; b.vx += (tx - b.x) * 5 * DT; b.vy += (ty - b.y) * 5 * DT; }
        // μπάλα που ξέφυγε πολύ: αντίπαλος δίπλα της μπορεί να την κόψει
        if (d > 11) {
          const o = this.other(p.team).players.find((q) => q.state === 'ok' && q.kickCd <= 0 && dist(q.x, q.y, b.x, b.y) < 5 && dist(q.x, q.y, b.x, b.y) + 3 < d && Math.random() < 0.3);
          if (o) { p.s.lost++; this.take(o); this.float(o, 'ΚΟΨΙΜΟ', '#cfd8dc', 0.6); return; }
        }
        if (d > 20) { b.owner = null; b.lastTouch = p; }
        return;
      }
      const ox = b.x, oy = b.y;
      // καμπύλη (aftertouch ή φάλτσο)
      if (b.aft > 0) {
        b.aft -= DT;
        if (b.curve) { const v = Math.hypot(b.vx, b.vy) || 1; b.vx += (-b.vy / v) * b.curve * DT * 3; b.vy += (b.vx / v) * b.curve * DT * 3; }
      }
      // φάλτσο: πλάγια επιτάχυνση από την περιστροφή της μπάλας (φαινόμενο Magnus)
      if (b.side) {
        const v = Math.hypot(b.vx, b.vy) || 1, k = b.side * DT;
        const vx = b.vx + (-b.vy / v) * k; b.vy += (b.vx / v) * k; b.vx = vx;
        b.sideT = (b.sideT || 0) - DT;
        if (b.sideT <= 0) { b.side *= 1 - (b.z > 0 ? 0.6 : 2.5) * DT; if (Math.abs(b.side) < 3) b.side = 0; }
      }
      b.x += b.vx * DT; b.y += b.vy * DT;
      const v0 = Math.hypot(b.vx, b.vy);
      if (b.z > 0 || b.vz > 0) {
        b.vz -= (GRAV + (b.shot && b.shot.dip ? b.shot.dip : 0)) * DT; b.z += b.vz * DT;
        // αντίσταση αέρα: μεγαλύτερη στις γρήγορες μπάλες
        const k = 1 - (0.12 + 0.00045 * v0) * DT; b.vx *= k; b.vy *= k;
        // αναπήδηση: χάνει ύψος και ταχύτητα σε κάθε σκάσιμο· η κόντρα περιστροφή (σκαφτό) τη φρενάρει, το topspin την κρατάει
        if (b.z <= 0) {
          b.z = 0;
          if (b.vz < -30) { const t = b.top || 0, f = clamp(0.86 + t * 0.07, 0.74, 0.93); b.vz = -b.vz * (0.48 - t * 0.04); b.vx *= f; b.vy *= f; b.top = t * 0.55; this.snd('bounce', Math.min(1, -b.vz / 160)); }
          else b.vz = 0;
        }
      } else if (v0 > 0) {
        // κύλιση στο χορτάρι: τριβή κύλισης + μικρή σταθερή αντίσταση (η μπάλα σταματάει φυσικά, όχι «ατελείωτα»)
        const k = Math.max(0, 1 - 0.95 * DT - (16 * DT) / v0); b.vx *= k; b.vy *= k;
      }
      const sp = Math.hypot(b.vx, b.vy);
      if (sp < 3 && b.z === 0) { b.vx = b.vy = 0; }
      b.spin += sp * DT * 0.25;
      if (sp > 240 && b.shot) { b.trail.push([b.x, b.y, b.z]); if (b.trail.length > 6) b.trail.shift(); } else if (b.trail.length) b.trail.shift();

      if (this.state === 'goal') {
        const n = this.net[b.x < PW / 2 ? 0 : 1];
        if (b.x < 0) { if (b.x < -GD + 2) { b.x = -GD + 2; if (b.vx < -20) { n.amt = Math.min(6, -b.vx / 50); n.y = b.y; n.z = b.z; } b.vx *= -0.15; } b.y = clamp(b.y, CY - GH + 2, CY + GH - 2); b.vx *= 0.9; b.vy *= 0.9; if (b.z > 0) b.z = Math.min(b.z, BAR - 2); }
        if (b.x > PW) { if (b.x > PW + GD - 2) { b.x = PW + GD - 2; if (b.vx > 20) { n.amt = Math.min(6, b.vx / 50); n.y = b.y; n.z = b.z; } b.vx *= -0.15; } b.y = clamp(b.y, CY - GH + 2, CY + GH - 2); b.vx *= 0.9; b.vy *= 0.9; if (b.z > 0) b.z = Math.min(b.z, BAR - 2); }
        return;
      }
      if (this.state !== 'play') return;
      // αμυντικός μπαίνει μπροστά στο σουτ: μπλοκ και κόντρα
      // τείχος: η μπάλα χτυπάει στο τείχος αν περάσει χαμηλά
      if (b.shot && b.shot.fk && !b.shot.blocked && b.z < 14) {
        const q = this.t < (this.wallT || 0) && b.z < 13 && this.other(b.shot.team).players.find((q) => q.wall && dist(q.x, q.y, b.x, b.y) < 2.6);
        if (q) { b.shot.blocked = true; b.vx = -b.vx * rand(0.15, 0.35) + rand(-40, 40); b.vy = rand(-90, 90); b.vz = rand(20, 60); b.lastTouch = q; b.shot = null; b.side = 0; this.float(q, 'ΣΤΟ ΤΕΙΧΟΣ!', '#cfd8dc', 0.8); this.snd('block'); this.snd('ooh'); }
      }
      if (b.shot && !b.shot.blocked && b.z < 9) {
        const q = this.other(b.shot.team).players.find((q) => q.role !== 'gk' && q !== b.shot.by && dist(q.x, q.y, b.x, b.y) < 4.5);
        if (q) {
          b.shot.blocked = true;
          if (Math.random() < 0.6) {
            b.vx = -b.vx * rand(0.1, 0.35) + rand(-50, 50); b.vy = b.vy * 0.3 + rand(-80, 80); b.vz = rand(0, 60); b.z = Math.max(b.z, 1);
            b.lastTouch = q; b.shot = null; this.float(q, 'ΜΠΛΟΚ!', '#cfd8dc', 0.8); this.snd('block'); this.snd('ooh');
          }
        }
      }
      // πλάγιο: η μπάλα βγήκε από την πλάγια γραμμή → πλάγιο με το πόδι για την άλλη ομάδα
      if (b.y < -1 || b.y > PH + 1) {
        const lt = b.lastTouch, T = lt ? this.other(lt.team) : this.teams[b.vx > 0 ? 1 : 0];
        return this.setPiece('kick', T, clamp(b.x, 6, PW - 6), b.y < 0 ? 0.5 : PH - 0.5);
      }
      // δοκάρια
      if (b.z < BAR) [0, PW].forEach((ex) => [CY - GH, CY + GH].forEach((py) => {
        const dx = b.x - ex, dy = b.y - py, d = Math.hypot(dx, dy);
        if (d < 3 && d > 0) {
          const nx = dx / d, ny = dy / d, vn = b.vx * nx + b.vy * ny;
          if (vn < 0) { const e = rand(0.55, 0.8); b.vx -= 2 * vn * nx; b.vy -= 2 * vn * ny; b.vx *= e; b.vy *= e; if (b.z > 0) b.vz += rand(-10, 25); b.side = -(b.side || 0) * 0.3; b.top = 0; b.x = ex + nx * 3; b.y = py + ny * 3; this.crowdEv = { k: 'ooh', side: b.lastTouch ? b.lastTouch.team.side : 0, t: this.t }; this.snd('post'); this.snd('ooh'); this.say('ΔΟΚΑΡΙ!', '', 1, '#ffffff'); this.shake = 3; }
        }
      }));
      // γραμμή τέρματος
      [0, PW].forEach((ex) => {
        const crossed = ex === 0 ? b.x < 0 && ox >= 0 : b.x > PW && ox <= PW;
        if (!crossed) return;
        const t = (ex - ox) / (b.x - ox || 1), yc = oy + (b.y - oy) * t;
        const inMouth = Math.abs(yc - CY) < GH - 1;
        if (inMouth && b.z < BAR - 1.5) return this.goal(ex);
        if (inMouth && b.z < BAR + 2.5) {
          // οριζόντιο: από κάτω η μπάλα σκάει προς τα κάτω (μπορεί να μπει), από πάνω φεύγει ψηλά/έξω
          this.snd('post'); this.shake = 3; b.side = 0; b.top = 0;
          if (b.z < BAR + 0.5) {
            if (Math.random() < 0.5) { this.say('ΔΟΚΑΡΙ ΚΑΙ ΜΕΣΑ!', '', 1); b.vz = -Math.abs(b.vz) * 0.4 - 40; return this.goal(ex); }
            b.x = ex === 0 ? 1 : PW - 1; b.vx *= -rand(0.3, 0.5); b.vy *= 0.8; b.vz = -Math.abs(b.vz) * 0.4 - 30; b.z = BAR - 2;
          } else { b.x = ex === 0 ? 1 : PW - 1; b.vx *= -rand(0.3, 0.45); b.vz = Math.abs(b.vz) * 0.5 + 30; b.z = BAR + 3; }
          this.crowdEv = { k: 'ooh', side: b.lastTouch ? b.lastTouch.team.side : 0, t: this.t }; this.snd('ooh'); this.say('ΟΡΙΖΟΝΤΙΟ!', '', 1); return;
        }
        this.out(ex);
      });
    }

    goal(ex) {
      const T = this.teams.find((t) => this.goalX(t) === ex);
      const b = this.ball, sc = b.lastTouch;
      T.score++;
      const own = sc && sc.team !== T;
      if (b.shot && b.shot.team === T) { T.stats.on++; if (b.shot.by) b.shot.by.s.on++; }
      const min = this.minute();
      let assist = null;
      if (!own && sc) {
        sc.s.g++;
        const lp = b.lastPass;
        if (lp && lp.p.team === T && lp.p !== sc && this.t - lp.t < 9) { assist = lp.p; assist.s.a++; }
      }
      T.stats.scorers.push({ name: sc ? sc.name : '—', min, own, assist: assist && assist.name, pro: sc && sc.isPro });
      this.lastScorer = T.side; this.state = 'goal'; this.timer = 4.4; this.scoringTeam = T;
      this.lastGoal = { T, p: own ? null : sc, min, own, t: this.t };
      // τηλεοπτική επανάληψη του γκολ σε αργή κίνηση + κοντινό στον σκόρερ
      if (!this.demo && SC.settings.replay !== false && this.hist && this.hist.length > 30) {
        this.replay = { delay: 1.6, i: 0, speed: 0.6, start: Math.max(0, this.hist.length - 72), scorer: own ? null : sc, phase: 'wait', angle: Math.random() < 0.5 ? 'goal' : 'side' };
        this.goalRec = 0.7; this.timer = 1.6 + (93 / 30) / 0.6 + 0.6 + 2.0;
      }
      this.slow = 0.9; this.slowAcc = 0;
      this.celeb = own || !sc ? null : { p: sc, style: SC.pick(['kneel', 'plane', 'cheer', 'shh', 'ear', 'fist', 'dance']), t0: this.t, said: false, tx: clamp(sc.x + T.dir * 40, 20, PW - 20), ty: PH - 14 };
      // με το τηλεοπτικό HUD το γκολ φαίνεται στην μπάρα πάνω αριστερά (με κάρτα)· το μεγάλο πανό μόνο χωρίς αυτό (2D/online θεατής)
      if (!(SC.hud && SC.hud.hasMap && !this.guest)) this.say('ΓΚΟΛ!', (sc ? (sc.num != null ? sc.num + ' ' : '') + SC.up(sc.name) : '') + (own ? ' (ΑΥΤ.)' : '') + '  ' + min + "'", 3.4, '#FF7A2F', true);
      this.snd('goal'); this.shake = 6;
      this.chantT = 4.5;
      for (let i = 0; i < 90; i++) this.parts.push({ x: b.x, y: b.y, z: rand(8, 22), vx: rand(-80, 80), vy: rand(-80, 80), vz: rand(40, 140), g: 80, c: SC.pick([T.kit.shirt, T.kit.second, '#ffffff', '#FF7A2F', '#ffd23f']), life: rand(1.6, 3), sz: 0.6 });
    }

    out(ex) {
      const D = this.teams.find((t) => this.ownX(t) === ex);
      const lt = this.ball.lastTouch;
      if (lt && lt.team === D) return this.setPiece('corner', this.other(D), ex === 0 ? 0.5 : PW - 0.5, this.ball.y < CY ? 0.5 : PH - 0.5);
      const gk = D.players[0];
      if (this.ball.shot) { this.crowdEv = { k: 'ooh', side: this.ball.shot.team.side, t: this.t }; this.snd('ooh'); this.float(this.ball.shot.by || gk, 'ΑΟΥΤ!', '#cfd8dc', 0.9); }
      gk.x = ex === 0 ? 10 : PW - 10; gk.y = CY; gk.state = 'ok';
      this.take(gk); gk.hold = 0.9;
      this.ball.x = gk.x + D.dir * 5; this.ball.y = CY;
      this.state = 'out'; this.timer = 0.9;
      this.say('ΑΟΥΤ', 'ΑΠΟΚΑΤΑΣΤΑΣΗ', 0.9, '#cfd8dc');
      this.snd('whistle', 1);
    }

    celebrate() {
      const T = this.scoringTeam, c = this.celeb;
      const el = this.t - (c ? c.t0 : 0);
      this.all().forEach((p) => {
        if (c && p === c.p) {
          const d = dist(p.x, p.y, c.tx, c.ty);
          if (el < 1.7 && d > 8) {
            this.moveTo(p, c.tx, c.ty, 1.35);
            p.pose = c.style === 'plane' ? 'plane' : c.style === 'kneel' && el > 1.1 ? 'kneel' : ''; p.poseT = 0.2;
          } else {
            p.dx *= 0.9; p.dy *= 0.9; p.fx = 0; p.fy = 1;
            p.pose = c.style === 'plane' ? 'cheer' : c.style; p.poseT = 0.2;
            if (!c.said) { c.said = true; this.float(p, TAUNTS[c.style], '#FF7A2F', 1.8); }
          }
        } else if (p.team === T && p.role !== 'gk') {
          const tgt = c ? c.p : this.ball;
          const a = this.t * 1.2 + p.i * 1.7;
          this.moveTo(p, clamp(tgt.x + Math.cos(a) * 12, 6, PW - 6), clamp(tgt.y + Math.sin(a) * 9, 6, PH - 6), 1.2);
          if (el > 2) { p.pose = 'cheer'; p.poseT = 0.2; }
        } else { p.dx *= 0.9; p.dy *= 0.9; p.pose = ''; }
      });
      this.movePlayers();
    }

    // ================= ΑΠΟΔΟΣΗ =================
    render(ctx, vw, vh) {
      const hum = this.human !== null;
      this.all().forEach((p) => {
        p.marker = hum && p === this.ctrl && this.state !== 'goal' ? (p.isPro ? '#ffd23f' : '#3ee6d4') : null;
        p.label = p.marker && (p.isPro || this.t - (this.swLabelT || -9) < 1.3) ? SC.up(p.name).slice(0, 12) : null;
        if (hum && this.state === 'play' && this.gkHolding() === p) { p.marker = '#ffd23f'; p.label = 'ΠΑΣΑ · ' + Math.max(0, Math.ceil(5 - (p.holdT || 0))); }
        if (hum && this.state === 'set' && this.sp && this.sp.taker === p && this.isHumanTeam(p.team)) { p.marker = '#ffd23f'; p.label = this.sp.kind === 'corner' ? 'ΚΟΡΝΕΡ' : 'ΠΛΑΓΙΟ'; }
        p.charge = p.marker && this.charging && (this.chargeT > 0.1 || this.charging === 'long' || this.charging === 'shoot') ? this.charge : null;
        p.at = this.t;
        p.stars = p.state === 'stun' && !p.fallen;
        p.dribble = this.ball.owner === p && p.role !== 'gk';
        p.rpose = p.state === 'slide' ? 'slide' : p.state === 'dive' ? 'dive' : p.state === 'stun' && p.fallen ? 'fall' : p.state === 'rec' && p.getup ? 'getup' : p.pose;
      });
      // γραφικά 3D (BETA) με το 2D ως εφεδρικό
      if (SC.settings.gfx === '3d' && SC.GL && SC.GL.ok) {
        SC.R.setup(vw, vh, SC.Q || 1);
        ctx.clearRect(0, 0, vw, vh);
        if (SC.GL.render(this, vw, vh)) SC.GL.overlay(this, ctx, vw, vh);
        else SC.R.render(this, ctx, vw, vh, SC.Q || 1);
      } else { SC.GL && SC.GL.hide(); SC.R.render(this, ctx, vw, vh, SC.Q || 1); }
      if (!this.demo) this.renderHUD(ctx, vw, vh);
      const rpOn = this.guest ? this.replayOn : this.replay && this.replay.phase === 'play';
      if (rpOn) this.renderReplay(ctx, vw, vh); else this.renderBanner(ctx, vw, vh);
    }

    txt(ctx, s, x, y, col, align = 'left', size = 8) {
      ctx.font = `${size}px "Press Start 2P", monospace`;
      ctx.textAlign = align; ctx.textBaseline = 'top';
      ctx.fillStyle = '#000000'; ctx.fillText(s, x + 1, y + 1);
      ctx.fillStyle = col; ctx.fillText(s, x, y);
    }

    // μίνι χάρτης (το υπόλοιπο HUD είναι σε DOM: hud.js)
    renderHUD(ctx, vw, vh) {
      SC.hud && SC.hud.update(this);
      if (SC.hud && SC.hud.hasMap) return;   // ο μίνι-χάρτης είναι στο HUD (κάτω στη μέση)
      const touch = SC.input.touch;
      const mw = 74, mh = Math.round((mw * PH) / PW), mx = vw - mw - 6, my = touch ? 34 : vh - mh - 6;
      ctx.fillStyle = 'rgba(11,11,14,0.55)'; ctx.beginPath(); ctx.roundRect(mx - 2, my - 2, mw + 4, mh + 4, 3); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 0.6; ctx.strokeRect(mx, my, mw, mh); ctx.beginPath(); ctx.moveTo(mx + mw / 2, my); ctx.lineTo(mx + mw / 2, my + mh); ctx.stroke();
      this.all().forEach((p) => {
        const me = p === this.ctrl;
        ctx.fillStyle = me ? (p.isPro ? '#ffd23f' : '#FF7A2F') : p.team.kit.shirt;
        ctx.beginPath(); ctx.arc(mx + (p.x / PW) * mw, my + (p.y / PH) * mh, me ? 1.8 : 1.3, 0, 7); ctx.fill();
        if (!me) { ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 0.4; ctx.stroke(); }
      });
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(mx + (this.ball.x / PW) * mw, my + (this.ball.y / PH) * mh, 1.1, 0, 7); ctx.fill();
    }

    // ταινία «επανάληψης»: μαύρες μπάρες, κόκκινη τελεία, οδηγία για παράλειψη
    renderReplay(ctx, vw, vh) {
      const h = Math.round(vh * 0.09);
      ctx.fillStyle = 'rgba(0,0,0,0.78)'; ctx.fillRect(0, 0, vw, h); ctx.fillRect(0, vh - h, vw, h);
      if (Math.floor(this.t * 2) % 2 === 0) { ctx.fillStyle = '#ff3b3b'; ctx.beginPath(); ctx.arc(12, vh - h / 2, 3, 0, 7); ctx.fill(); }
      this.txt(ctx, 'ΕΠΑΝΑΛΗΨΗ', 20, Math.round(vh - h / 2 + 3), '#ffffff', 'left', 8);
      if (!this.guest && !this.dual) this.txt(ctx, 'ΠΑΤΑ ΓΙΑ ΣΥΝΕΧΕΙΑ', vw - 10, Math.round(vh - h / 2 + 3), '#9aa0aa', 'right', 6);
    }

    renderBanner(ctx, vw, vh) {
      const bn = this.banner;
      if (!bn) return;
      const k = 1 - bn.t / bn.max;
      const cy = Math.round(vh * 0.4);
      if (bn.big) {
        const size = bn.text.length > 12 ? 8 : 16;
        const slide = k < 0.12 ? (1 - k / 0.12) * vw : 0;
        ctx.fillStyle = 'rgba(11,11,14,0.78)'; ctx.fillRect(0, cy - 8, vw, size + (bn.sub ? 30 : 16));
        ctx.fillStyle = '#E05B1F'; ctx.fillRect(0, cy - 8, vw, 2); ctx.fillRect(0, cy + size + (bn.sub ? 20 : 6), vw, 2);
        const col = bn.text === 'ΓΚΟΛ!' ? (Math.floor(this.t * 10) % 2 ? '#FF7A2F' : '#ffffff') : bn.color;
        if (bn.text === 'ΓΚΟΛ!') [...bn.text].forEach((ch, i) => this.txt(ctx, ch, Math.round(vw / 2 - 40 + i * 20 + slide), cy - Math.round(Math.abs(Math.sin(this.t * 8 + i)) * 4), col, 'center', 16));
        else this.txt(ctx, bn.text, Math.round(vw / 2 + slide), cy, col, 'center', size);
        if (bn.sub) this.txt(ctx, bn.sub.slice(0, Math.floor(vw / 8) - 1), Math.round(vw / 2 - slide), cy + size + 8, '#ffffff', 'center', 8);
      } else {
        this.txt(ctx, bn.text, Math.round(vw / 2), cy, bn.color, 'center', 8);
        if (bn.sub) this.txt(ctx, bn.sub, Math.round(vw / 2), cy + 12, '#cfd8dc', 'center', 8);
      }
    }

    summary() {
      const [A, B] = this.teams;
      const tp = A.stats.poss + B.stats.poss || 1;
      return {
        home: A.t, away: B.t, ga: A.score, gb: B.score,
        rows: [
          ['ΚΑΤΟΧΗ', Math.round((A.stats.poss / tp) * 100) + '%', Math.round((B.stats.poss / tp) * 100) + '%'],
          ['ΣΟΥΤ', A.stats.shots, B.stats.shots],
          ['ΣΤΟΝ ΣΤΟΧΟ', A.stats.on, B.stats.on],
          ['ΠΑΣΕΣ', A.stats.passes, B.stats.passes],
          ['ΕΠΙΤΥΧ. ΠΑΣΕΣ', A.stats.passOk, B.stats.passOk],
          ['ΚΛΕΨΙΜΑΤΑ', A.stats.tackles, B.stats.tackles],
          ['ΚΟΛΠΑ', A.stats.tricks, B.stats.tricks],
          ['ΑΠΟΚΡΟΥΣΕΙΣ', A.stats.saves, B.stats.saves],
          ['ΦΑΟΥΛ', A.stats.fouls, B.stats.fouls],
          ['ΚΑΡΤΕΣ', A.stats.yel + (A.stats.red ? ' + ' + A.stats.red + 'Κ' : ''), B.stats.yel + (B.stats.red ? ' + ' + B.stats.red + 'Κ' : '')],
        ],
        scorers: [A.stats.scorers, B.stats.scorers],
        pro: this.lockCtrl ? Object.assign({ won: (this.lockCtrl.team.score > this.other(this.lockCtrl.team).score) - (this.lockCtrl.team.score < this.other(this.lockCtrl.team).score) }, this.lockCtrl.s) : null,
      };
    }
  }

  SC.Match = Match;
  SC.DT = DT;
})(window.SC);
