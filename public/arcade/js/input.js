// SALONICUP ARCADE — χειρισμός: πληκτρολόγιο και αφής (joystick + κουμπιά που αλλάζουν σε επίθεση/άμυνα)
(function (SC) {
  // a1..a4: οι 4 θέσεις κουμπιών ενέργειας, sw: αλλαγή παίκτη
  const I = SC.input = { x: 0, y: 0, a1: false, a2: false, a3: false, a4: false, sw: false, trick: false, sprint: false, touch: false, mode: 'att' };
  const keys = new Set();
  // πλήκτρα: J πάσα · K σουτ · L κάθετη · O μακριά · I σπριντ · Space αλλαγή · U κόλπο (αλλάζουν από τις Ρυθμίσεις)
  const DEFKEYS = { a1: 'KeyJ', a4: 'KeyK', a2: 'KeyL', a3: 'KeyO', sprint: 'KeyI', sw: 'Space', trick: 'KeyU' };
  const ALT = { a1: ['KeyX'], a4: ['KeyZ'], a2: ['KeyV'], a3: ['KeyB'], sprint: ['ShiftLeft', 'ShiftRight'], sw: ['KeyQ'], trick: ['KeyC'] };
  const map = { left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'] };
  I.ACTIONS = [['a1', 'ΠΑΣΑ / ΚΛΕΨΙΜΟ'], ['a4', 'ΣΟΥΤ / ΤΑΚΛΙΝ'], ['a2', 'ΚΑΘΕΤΗ / ΠΙΕΣΗ'], ['a3', 'ΜΑΚΡΙΑ / ΣΩΜΑ'], ['sprint', 'ΣΠΡΙΝΤ'], ['sw', 'ΑΛΛΑΓΗ ΠΑΙΚΤΗ'], ['trick', 'ΚΟΛΠΟ']];
  I.DEFKEYS = DEFKEYS;
  I.keyFor = (k) => ((SC.settings && SC.settings.keys) || {})[k] || DEFKEYS[k];
  I.keyName = (c) => (c || '').replace(/^Key/, '').replace(/^Digit/, '').replace('ShiftLeft', 'SHIFT').replace('ShiftRight', 'SHIFT').replace('Space', 'SPACE').replace('Arrow', '').toUpperCase();
  // ξαναχτίζει την αντιστοίχιση (μετά από αλλαγή πλήκτρου): το επιλεγμένο πλήκτρο + τα εναλλακτικά που δεν χρησιμοποιούνται αλλού
  I.rebuildKeys = () => {
    const chosen = {}; Object.keys(DEFKEYS).forEach((k) => (chosen[k] = I.keyFor(k)));
    const used = new Set(Object.values(chosen));
    Object.keys(DEFKEYS).forEach((k) => { map[k] = [chosen[k]].concat(ALT[k].filter((c) => !used.has(c))); });
  };
  I.rebuildKeys();
  // «κάρφωμα» πλήκτρου από τις Ρυθμίσεις: το επόμενο πάτημα πάει στη συγκεκριμένη ενέργεια (με ανταλλαγή αν ήταν πιασμένο)
  I.captureKey = (k, done) => { I._cap = { k, done }; };
  const LABELS = {
    att: { b1: 'ΠΑΣΑ', b2: 'ΚΑΘΕΤΗ', b3: 'ΜΑΚΡΙΑ', b4: 'ΣΟΥΤ', bSw: 'ΚΙΝΗΣΗ' },
    def: { b1: 'ΚΛΕΨΙΜΟ', b2: 'ΠΙΕΣΗ', b3: 'ΣΩΜΑ', b4: 'ΤΑΚΛΙΝ', bSw: 'ΑΛΛΑΓΗ' },
  };
  // εικονίδια κουμπιών (SVG, χωρίς εξωτερικά αρχεία)
  const ICON = {
    pass: '<path d="M4 12h14M13 6l6 6-6 6"/>',
    through: '<path d="M3 12h16M15 7l5 5-5 5M9 3v5M9 16v5"/>',
    long: '<path d="M3 18C7 5 16 4 20 12"/><path d="M20 12l-5-.5M20 12l.8-5"/>',
    shoot: '<circle cx="16" cy="12" r="5"/><path d="M2 8h7M1 12h8M3 16h6"/>',
    press: '<path d="M2 12h7M6 8l4 4-4 4M22 12h-7M18 8l-4 4 4 4"/>',
    tackle: '<path d="M4 5v9h9l6 3v3H4z"/>',
    slide: '<path d="M2 19h20M4 15l7-5 4 2 6-4"/><circle cx="7" cy="7" r="2"/>',
    shoulder: '<circle cx="12" cy="6" r="3"/><path d="M5 21c0-6 3-9 7-9s7 3 7 9"/>',
    sw: '<path d="M4 10a8 8 0 0 1 14-4l2 2M20 14a8 8 0 0 1-14 4l-2-2M20 3v5h-5M4 21v-5h5"/>',
    call: '<path d="M8 13V5a1.5 1.5 0 0 1 3 0v6M11 11V3.5a1.5 1.5 0 0 1 3 0V11M14 11V5a1.5 1.5 0 0 1 3 0v8c0 4-2.5 7-6 7-3 0-4.5-1.5-6-4l-2-3.5a1.5 1.5 0 0 1 2.5-1.6L8 13"/>',
    sprint: '<path d="M13 2 5 14h6l-1 8 8-12h-6z"/>',
    trick: '<path d="M12 3l2.2 6.3L21 11l-6.8 1.9L12 20l-2.2-7.1L3 11l6.8-1.7z"/>',
  };
  const svg = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${ICON[k]}</svg>`;
  const ICONS = { att: { b1: 'pass', b2: 'through', b3: 'long', b4: 'shoot' }, def: { b1: 'tackle', b2: 'press', b3: 'shoulder', b4: 'slide' } };
  const has = (k) => map[k].some((c) => keys.has(c));
  let stick = { x: 0, y: 0 }, stickMag = 0;
  const tb = { a1: false, a2: false, a3: false, a4: false, sw: false, trick: false, sprint: false };
  // «μάνταλο»: ένα πολύ γρήγορο πάτημα (πάτημα+άφημα μέσα στο ίδιο καρέ) μετράει πάντα για τουλάχιστον ένα καρέ
  const latch = { a1: false, a2: false, a3: false, a4: false, sw: false, trick: false, sprint: false };

  addEventListener('keydown', (e) => {
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (I._cap) {
      e.preventDefault(); const { k, done } = I._cap; I._cap = null;
      if (e.code !== 'Escape' && !/^Arrow|^Key[WASD]$/.test(e.code)) {
        const keys = Object.assign({}, (SC.settings.keys || {})); const cur = I.keyFor(k);
        Object.keys(DEFKEYS).forEach((o) => { if (o !== k && I.keyFor(o) === e.code) keys[o] = cur; });
        keys[k] = e.code; SC.settings.keys = keys; SC.saveSettings(); I.rebuildKeys();
      }
      return done && done();
    }
    if (SC.match && SC.match.active && !SC.match.paused && !SC.match.demo && Object.values(map).flat().includes(e.code)) e.preventDefault();
    if (e.code === 'Escape' || e.code === 'KeyP') SC.onPauseKey && SC.onPauseKey();
    keys.add(e.code);
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => { keys.clear(); Object.keys(tb).forEach((k) => (tb[k] = false)); });

  I.update = () => {
    let x = (has('right') ? 1 : 0) - (has('left') ? 1 : 0);
    let y = (has('down') ? 1 : 0) - (has('up') ? 1 : 0);
    if (stick.x || stick.y) { x = stick.x; y = stick.y; }
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    I.x = x; I.y = y;
    ['a1', 'a2', 'a3', 'a4', 'sw', 'trick', 'sprint'].forEach((k) => { I[k] = has(k) || tb[k] || latch[k]; latch[k] = false; });
    // αυτόματο σπριντ: joystick τέρμα στην άκρη
    I.autoSprint = SC.settings.autoSprint !== false && stickMag > 0.92;
    // χειρονομία (swipe) για κόλπο: μένει διαθέσιμη μέχρι να τη «φάει» ο αγώνας ή να περάσουν 0.4"
    if (I.swipe && performance.now() - I.swipe.t > 400) I.swipe = null;
    if (I.bgest && performance.now() - I.bgest.t > 300) I.bgest = null;
    // πληκτρολόγιο: κόλπο (U) κρατημένο + σουτ/πάσα = σκαφτό/κρεμαστή
    if (has('trick') && (has('a4') || has('a1'))) I.kmod = 'up'; else if (!has('a4') && !has('a1')) I.kmod = null;
  };

  // αλλάζει ετικέτες/χρώματα των κουμπιών ανάλογα με το ποιος έχει τη μπάλα
  I.setMode = (mode, career) => {
    I.mode = mode;
    const wrap = document.getElementById('touch');
    if (!wrap) return;
    wrap.classList.toggle('def', mode === 'def');
    wrap.classList.toggle('att', mode === 'att');
    const L = LABELS[mode];
    Object.keys(L).forEach((id) => { const b = document.getElementById(id); if (!b) return; const ic = ICONS[mode][id] || (id === 'bSw' ? 'sw' : null); b.innerHTML = (ic ? svg(ic) : '') + '<span></span>'; b.querySelector('span').textContent = L[id]; });
    // ΑΛΛΑΓΗ ΠΑΙΚΤΗ: πάντα διαθέσιμη, σε επίθεση και άμυνα, σε απλό και πλήρη χειρισμό.
    // Καριέρα: ελέγχεις μόνο τον δικό σου παίκτη, οπότε η ίδια θέση γίνεται «ΖΗΤΑ ΠΑΣΑ» (άλλο εικονίδιο/χρώμα) και μόνο στην επίθεση.
    const sw = document.getElementById('bSw');
    sw.classList.toggle('call', !!career);
    if (career) { sw.innerHTML = svg('call') + '<span>ΖΗΤΑ ΠΑΣΑ</span>'; sw.hidden = mode === 'def'; }
    else if (mode === 'att') { sw.innerHTML = svg('through') + '<span>ΚΙΝΗΣΗ</span>'; sw.hidden = false; }
    else { sw.innerHTML = svg('sw') + '<span>ΑΛΛΑΓΗ</span>'; sw.hidden = false; }
    const simple = SC.settings.ctrl === 'simple';
    wrap.classList.toggle('simple', simple);
    // τηλεοπτικό στυλ κινητού: ΣΠΡΙΝΤ πάντα ορατό στο δεξί σύμπλεγμα (swipe πάνω του = κόλπο), ΚΑΘΕΤΗ ορατή στην επίθεση
    const spb = document.getElementById('bSprint');
    spb.hidden = false; spb.innerHTML = '<span>' + (mode === 'att' ? 'ΣΠΡΙΝΤ<br><small>&amp;</small> ΚΟΛΠΟ' : 'ΣΠΡΙΝΤ') + '</span>';
    document.getElementById('bTrick').hidden = simple || mode === 'def';
    document.getElementById('b2').hidden = simple && mode === 'def';
    document.getElementById('b3').hidden = simple;
  };

  // ---- Αφή ----
  I.setupTouch = () => {
    const wrap = document.getElementById('touch');
    const base = document.getElementById('stick'), knob = document.getElementById('knob');
    I.touch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
    let sid = null, cx = 0, cy = 0;
    const R = 48;
    const zone = document.getElementById('stickZone');
    zone.addEventListener('pointerdown', (e) => {
      if (sid !== null) return;
      sid = e.pointerId; zone.setPointerCapture(e.pointerId);
      const r = zone.getBoundingClientRect();
      cx = e.clientX; cy = e.clientY;
      base.style.left = (e.clientX - r.left) + 'px'; base.style.top = (e.clientY - r.top) + 'px';
      base.classList.add('on'); move(e); SC.sfx.init();
    });
    const move = (e) => {
      if (e.pointerId !== sid) return;
      let dx = e.clientX - cx, dy = e.clientY - cy;
      // «αιωρούμενο» joystick: αν το δάχτυλο φύγει πολύ έξω, το κέντρο το ακολουθεί (γρήγορη αλλαγή κατεύθυνσης χωρίς μεγάλη διαδρομή)
      const l0 = Math.hypot(dx, dy);
      if (l0 > R * 1.35) { const k = (l0 - R * 1.35) / l0; cx += dx * k; cy += dy * k; dx = e.clientX - cx; dy = e.clientY - cy; const r = zone.getBoundingClientRect(); base.style.left = (cx - r.left) + 'px'; base.style.top = (cy - r.top) + 'px'; }
      const l = Math.hypot(dx, dy);
      if (l > R) { dx *= R / l; dy *= R / l; }
      knob.style.transform = `translate(${dx}px,${dy}px)`;
      // αναλογικό 360°: μικρή νεκρή ζώνη, μετά ομαλή καμπύλη
      const dead = 6, m = Math.min(1, Math.max(0, (Math.min(l, R) - dead) / (R - dead)));
      stick = l < dead ? { x: 0, y: 0 } : { x: (dx / Math.min(l, R) || 0) * m, y: (dy / Math.min(l, R) || 0) * m };
      stickMag = l < dead ? 0 : m;
    };
    zone.addEventListener('pointermove', move);
    // ζώνη χειρονομιών (δεξιά, πάνω από τα κουμπιά): γρήγορο swipe = κόλπο προς εκείνη την κατεύθυνση
    const sz = document.getElementById('swipeZone');
    if (sz) {
      let st = null;
      sz.addEventListener('pointerdown', (e) => { st = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId }; try { sz.setPointerCapture(e.pointerId); } catch (_) {} });
      const fin = (e) => { if (!st || e.pointerId !== st.id) return; const dx = e.clientX - st.x, dy = e.clientY - st.y, l = Math.hypot(dx, dy), dt = performance.now() - st.t; st = null;
        if (l > 28 && dt < 450) { I.swipe = { x: dx / l, y: dy / l, t: performance.now() }; if (navigator.vibrate) try { navigator.vibrate(10); } catch (_) {} } };
      sz.addEventListener('pointerup', fin); sz.addEventListener('pointercancel', () => (st = null));
    }
    const end = (e) => { if (e.pointerId !== sid) return; sid = null; stick = { x: 0, y: 0 }; stickMag = 0; knob.style.transform = ''; base.classList.remove('on'); };
    zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);
    const bind = (id, k) => {
      const b = document.getElementById(id);
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); tb[k] = true; latch[k] = true; b._g = { x: e.clientX, y: e.clientY }; b.classList.add('on'); SC.sfx.init(); if (navigator.vibrate) try { navigator.vibrate(8); } catch (_) {} });
      // χειρονομία πάνω στο κουμπί (σύρσιμο πριν το άφημα): πάνω = σκαφτό / κρεμαστή, πλάι = φάλτσο
      const up = (e) => { tb[k] = false; b.classList.remove('on');
        if (e && e.type === 'pointerup' && b._g) { const dx = e.clientX - b._g.x, dy = e.clientY - b._g.y, l = Math.hypot(dx, dy); if (l > 26) I.bgest = { k, dir: -dy > Math.abs(dx) ? 'up' : Math.abs(dx) > -dy && Math.abs(dx) > Math.abs(dy) ? 'side' : 'down', v: { x: dx / l, y: dy / l }, t: performance.now() }; }
        b._g = null; };
      b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
    };
    ['bSprint', 'bTrick'].forEach((id) => { const b = document.getElementById(id); b.insertAdjacentHTML('afterbegin', svg(id === 'bSprint' ? 'sprint' : 'trick')); });
    I.setMode(I.mode || 'att', false);
    bind('b1', 'a1'); bind('b2', 'a2'); bind('b3', 'a3'); bind('b4', 'a4'); bind('bSw', 'sw'); bind('bTrick', 'trick'); bind('bSprint', 'sprint');
    wrap.addEventListener('contextmenu', (e) => e.preventDefault());
  };
  I.showTouch = (on) => { document.getElementById('touch').hidden = !(on && I.touch); };
})(window.SC);
