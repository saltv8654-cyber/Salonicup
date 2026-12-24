// SALONICUP ARCADE — εκκίνηση, βρόχος παιχνιδιού, ροή αγώνα
(function (SC) {
  const cv = document.getElementById('game');
  const ctx = cv.getContext('2d');
  let vw = 384, vh = 216;

  function resize() {
    const W = innerWidth, H = innerHeight;
    const target = W < H ? 290 : 270;
    const s = Math.max(1, Math.min(W, H) / target);
    vw = Math.round(W / s); vh = Math.round(H / s);
    SC.VW = vw; SC.VH = vh;
    // ο καμβάς αποδίδεται στην ανάλυση της συσκευής (καθαρές γραμμές), οι μονάδες μένουν λογικές
    const dpr = window.devicePixelRatio || 1;
    SC.Q = Math.max(1, Math.min(3, (W * dpr) / vw, 1400 / vw));
    cv.width = Math.round(vw * SC.Q); cv.height = Math.round(vh * SC.Q);
  }
  addEventListener('resize', resize);
  resize();

  // ---- ροή αγώνα ----
  let ctxMatch = null;
  SC.startDemo = () => {
    if (SC.match && !SC.match.demo) return;
    if (SC.match && SC.match.demo && SC.match.state !== 'fulltime') return;
    const L = SC.pick(SC.leagues.filter((l) => l.teams.length > 3));
    const ts = L.teams.slice().sort(() => Math.random() - 0.5);
    SC.match = new SC.Match({ home: ts[0], away: ts[1], human: null, demo: true, halfLen: 75, onHalf: (m) => m.secondHalf(), onEnd: (m) => setTimeout(() => { if (SC.match === m) { SC.match = null; SC.startDemo(); } }, 2500) });
  };

  SC.play = (o) => {
    SC.fullscreen();
    ctxMatch = o;
    SC.ui.hide();
    SC.sfx.init(); SC.sfx.start(); SC.sfx.crowd(true);
    SC.match = new SC.Match({
      home: o.home, away: o.away, human: o.human, pro: o.pro, squads: o.squads,
      onHalf: (m) => setTimeout(() => SC.ui.halftime(m), 1600),
      onEnd: (m) => setTimeout(() => SC.ui.fulltime(m, ctxMatch), 1800),
    });
    SC.input.showTouch(true);
    SC.input.setMode('att', !!o.pro);
    SC.hud.show(SC.match);
    document.getElementById('pauseBtn').hidden = false;
  };
  // ---- online αγώνας ----
  let netN = 0;
  function netStep(m) {
    const N = SC.net;
    if (m.dual) {
      // host: στιγμιότυπο ~30/δευτ. απευθείας ή ~15/δευτ. μέσω Supabase, γεγονότα (ήχοι κ.λπ.) αμέσως
      netN++;
      if (netN % (N.mode === 'p2p' ? 2 : 4) === 0) { const s = m.snapshot(); s.tt = s.t; s.t = 's'; N.sendU(s); }
      if (m.evq.length) { N.sendR({ t: 'e', ev: m.evq }); m.evq = []; }
    } else if (m.guest) N.sendInput(SC.input);
    if (m.state !== 'fulltime' && !N.alive() && !m.lostShown) { m.lostShown = true; SC.ui.netLost(); }
  }
  SC.playOnline = (o) => {
    SC.fullscreen();
    ctxMatch = o;
    SC.ui.hide();
    SC.sfx.init(); SC.sfx.start(); SC.sfx.crowd(true);
    const host = o.role === 'host';
    SC.match = new SC.Match({
      home: o.home, away: o.away, human: host ? 0 : 1, squads: o.squads, halfLen: o.half,
      online: o.role, remoteInput: SC.net.remoteInput,
      onHalf: (m) => { if (host) setTimeout(() => { if (SC.match === m) m.secondHalf(); }, 3500); },
      onEnd: (m) => { if (host) { SC.net.sendR({ t: 'end', s: SC.serialSummary(m.summary()) }); setTimeout(() => SC.ui.fulltime(m, ctxMatch), 1800); } },
    });
    SC.input.showTouch(true);
    SC.input.setMode('att', false);
    SC.hud.show(SC.match);
    document.getElementById('pauseBtn').hidden = false;
  };
  SC.serialSummary = (s) => Object.assign({}, s, { home: s.home.id, away: s.away.id, pro: null });
  SC.endMatch = () => {
    SC.hud.hide();
    SC.sfx.crowd(false);
    SC.input.showTouch(false);
    document.getElementById('pauseBtn').hidden = true;
    SC.match = null;
    SC.startDemo();
  };
  SC.quitMatch = () => { SC.endMatch(); SC.ui.home(); };
  SC.pauseGame = () => {
    const m = SC.match;
    if (m && m.online) { if (!document.hidden) SC.ui.netMenu(); return; } // online: ο αγώνας δεν σταματάει
    if (!m || m.demo || m.paused || m.state === 'halftime' || m.state === 'fulltime') return;
    m.paused = true; SC.input.showTouch(false); SC.sfx.crowd(false); SC.ui.pause();
  };
  SC.resume = () => { const m = SC.match; if (!m) return; SC.ui.hide(); m.paused = false; SC.input.showTouch(true); SC.sfx.crowd(true); };
  SC.onPauseKey = () => { const m = SC.match; if (!m || m.demo) return; if (m.paused) SC.resume(); else SC.pauseGame(); };
  document.getElementById('pauseBtn').addEventListener('click', SC.pauseGame);
  document.addEventListener('visibilitychange', () => { if (document.hidden) SC.pauseGame(); });

  // ---- βρόχος σταθερού βήματος ----
  let last = performance.now(), acc = 0;
  function frame(now) {
    acc += Math.min(0.1, (now - last) / 1000); last = now;
    const m = SC.match;
    while (acc >= SC.DT) {
      acc -= SC.DT;
      if (m) { if (!m.demo) SC.input.update(); m.update(); if (m.online) netStep(m); }
    }
    ctx.setTransform(SC.Q, 0, 0, SC.Q, 0, 0);
    if (m) m.render(ctx, vw, vh); else { ctx.fillStyle = '#0b0b0e'; ctx.fillRect(0, 0, vw, vh); }
    requestAnimationFrame(frame);
  }

  // ---- πλήρης οθόνη: χωρίς καρτέλες και μπάρα του browser ----
  // Οι browsers την επιτρέπουν μόνο μετά από άγγιγμα, γι' αυτό τη ζητάμε στο πρώτο άγγιγμα
  // και ξανά όταν ξεκινάει αγώνας (αν ο παίκτης βγήκε).
  const isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
  const standalone = () => (window.matchMedia && matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches) || navigator.standalone === true;
  SC.fullscreen = () => {
    if (!SC.settings.full || isFull() || standalone()) return;
    const el = document.documentElement;
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!req) return SC.iosHint && SC.iosHint();
    try { const p = req.call(el, { navigationUI: 'hide' }); if (p && p.catch) p.catch(() => {}); } catch (e) {}
  };
  SC.exitFullscreen = () => { try { if (isFull()) (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch (e) {} };
  // iPhone: ο Safari δεν έχει πλήρη οθόνη για σελίδες → μια φορά οδηγία για «Προσθήκη στην οθόνη Αφετηρίας»
  SC.iosHint = () => {
    const ios = /iPhone|iPod/.test(navigator.userAgent);
    if (!ios || standalone() || SC.store.get('iosHint', false)) return;
    SC.store.set('iosHint', true);
    const d = document.createElement('div');
    d.className = 'ioshint';
    d.innerHTML = '<b>ΠΛΗΡΗΣ ΟΘΟΝΗ ΣΤΟ IPHONE</b><span>Πάτα Κοινοποίηση ⬆️ και μετά «Προσθήκη στην οθόνη Αφετηρίας». Το παιχνίδι θα ανοίγει από εκεί χωρίς καρτέλες.</span><button>ΟΚ</button>';
    d.querySelector('button').onclick = () => d.remove();
    document.getElementById('app').appendChild(d);
  };
  addEventListener('pointerdown', () => SC.fullscreen(), { once: true, capture: true });

  // iPhone: ο Safari αγνοεί το «user-scalable=no» και κάνει zoom σε γρήγορα διπλά πατήματα ή με δύο δάχτυλα.
  // Το σταματάμε, εκτός από τα πεδία κειμένου.
  const typing = (e) => e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
  ['gesturestart', 'gesturechange', 'gestureend'].forEach((n) => document.addEventListener(n, (e) => e.preventDefault(), { passive: false }));
  document.addEventListener('dblclick', (e) => { if (!typing(e)) e.preventDefault(); }, { passive: false });
  let lastTouchEnd = 0;
  document.addEventListener('touchend', (e) => { const now = Date.now(); if (now - lastTouchEnd < 350 && !typing(e) && !e.target.closest('#screen button, #screen a')) e.preventDefault(); lastTouchEnd = now; }, { passive: false });
  document.addEventListener('touchmove', (e) => { if (e.touches.length > 1 || (e.scale && e.scale !== 1)) e.preventDefault(); }, { passive: false });

  // ---- εκκίνηση ----
  async function boot() {
    const bar = document.getElementById('loadbar');
    const srcs = [...new Set(SC.leagues.flatMap((l) => [l.logo, ...l.teams.map((t) => t.logo)]).filter(Boolean))];
    let n = 0;
    const fontP = document.fonts ? document.fonts.load('8px "Press Start 2P"').catch(() => {}) : Promise.resolve();
    await Promise.all(srcs.map((s) => SC.loadImage(s).then(() => { n++; if (bar) bar.style.width = (n / srcs.length) * 100 + '%'; })));
    await Promise.race([fontP, new Promise((r) => setTimeout(r, 2500))]);
    document.getElementById('loading').remove();
    SC.input.setupTouch();
    SC.ui.home();
    if (SC.settings.gfx === '3d' && SC.GL) SC.GL.enable();
    // link πρόσκλησης: .../arcade/?room=ΚΩΔΙΚΟΣ
    const room = SC.net && SC.net.clean(new URLSearchParams(location.search).get('room'));
    if (room) SC.ui.onlineJoin(room);
    requestAnimationFrame(frame);
  }
  boot();
})(window.SC);
