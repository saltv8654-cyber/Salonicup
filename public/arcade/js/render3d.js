// SALONICUP ARCADE — τηλεοπτική κάμερα με προοπτική (τύπου ISS Pro) και παίκτες με σκελετό
(function (SC) {
  const G = SC.G;
  const { PW, PH, GH, GD, BAR, CY } = G;
  const R = (SC.R = {});
  const CAMD = 640;
  const cam = { F: 1000, H: 200, HZ: 0, vw: 480, vh: 270, x: PW / 2, v: 0, sMid: 2, zoom: 1 };
  R.cam = cam;
  let vignette = null, sky = null, standCache = null;

  R.setup = (vw, vh, q = 1) => {
    if (cam.vw === vw && cam.vh === vh && cam.q === q && vignette) return;
    cam.q = q;
    const portrait = vw < vh;
    cam.sMid = vw / (portrait ? 150 : 245);
    cam.F = cam.sMid * (CAMD + PH / 2);
    const span = vh * (portrait ? 0.74 : 0.64);
    cam.H = span / (cam.F * (1 / CAMD - 1 / (CAMD + PH)));
    cam.HZ = vh * 0.94 - (cam.H * cam.F) / CAMD;
    cam.vw = vw; cam.vh = vh;
    const c = document.createElement('canvas'); c.width = vw; c.height = vh;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(vw / 2, vh * 0.55, vh * 0.2, vw / 2, vh * 0.55, Math.max(vw, vh) * 0.75);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.38)');
    x.fillStyle = g; x.fillRect(0, 0, vw, vh);
    vignette = c;
    standCache = null;
  };

  const dep = (y) => CAMD + (PH - y);
  // προβολή με ελαφρύ δυναμικό zoom γύρω από το κέντρο της εικόνας
  const P = (R.P = (x, y, z = 0) => { const s = cam.F / dep(y), k = cam.zoom, cy = cam.vh * 0.6; return [cam.vw / 2 + (x - cam.x) * s * k, cy + (cam.HZ + (cam.H - z) * s - cy) * k, s * k]; });

  // τηλεοπτική κάμερα: ομαλό «ελατήριο», βλέπει μπροστά προς την επίθεση, ελάχιστο zoom-out σε ψηλές/γρήγορες μπάλες
  R.follow = (m, snap) => {
    const b = m.ball;
    let lead = b.owner ? b.owner.team.dir * 22 + b.owner.vx * 0.35 : b.vx * 0.22;
    if (b.owner) { const gx = b.owner.team.dir > 0 ? PW : 0; if (Math.abs(gx - b.x) < 200) lead += b.owner.team.dir * 18; }
    let tx = b.x + lead;
    // τηλεοπτικές λήψεις: επανάληψη (πιο κοντά στη μπάλα), κοντινό στον σκόρερ
    if (m.camMode) tx = m.camMode.k === 'close' && m.camMode.p ? m.camMode.p.x : b.x;
    if (snap) { cam.x = tx; cam.v = 0; }
    else { cam.v += (tx - cam.x) * 0.012 - cam.v * 0.2; cam.v = SC.clamp(cam.v, -9, 9); cam.x += cam.v; }
    const sp = Math.hypot(b.vx, b.vy);
    const nearGoal = Math.min(b.x, PW - b.x) < 110 && b.z < 4 ? 0.025 : 0;
    let tz = 1 + nearGoal - SC.clamp(b.z / 70, 0, 0.07) - SC.clamp((sp - 200) / 3000, 0, 0.04);
    if (m.camMode) tz = m.camMode.k === 'close' ? 1.6 : 1.25;
    cam.zoom += (tz - cam.zoom) * (snap ? 1 : 0.025);
    const hw = cam.vw / 2 / cam.sMid / cam.zoom;
    if (hw * 2 > PW + 140) cam.x = PW / 2;
    else cam.x = SC.clamp(cam.x, hw - 70, PW + 70 - hw);
  };

  // ---------- κερκίδα ----------
  function stand(m) {
    const yb = -16;
    const sSt = cam.F / dep(yb - 14);
    const top = cam.HZ + (cam.H - 4.5) * (cam.F / dep(yb)); // χωρίς zoom: η υφή δεν ξαναφτιάχνεται
    const q = Math.min(cam.q || 1, 2.5);
    const key = Math.round(sSt * 100) + ':' + Math.round(top) + ':' + m.uid + ':' + q;
    if (!standCache || standCache.key !== key) {
      standCache = { key, s: sSt, w: (PW + 500) * sSt, h: top + 2, frames: SC.buildCrowd((PW + 500) * sSt, top + 2, m.teams[0].kit, m.teams[1].kit, q), tile: null };
      standCache.tile = SC.crowdTile(m.teams[0].kit, m.teams[1].kit);
    }
    return standCache;
  }

  function poly(ctx, pts, fill) { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); }
  function line(ctx, a, b) { ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); }

  // ---------- απόδοση ----------
  R.render = (m, ctx, vw, vh, q) => {
    R.setup(vw, vh, q || 1);
    ctx.imageSmoothingEnabled = false;
    const sh = m.shake ? [SC.rand(-1, 1) * m.shake, SC.rand(-1, 1) * m.shake] : [0, 0];
    ctx.save(); ctx.translate(Math.round(sh[0]), Math.round(sh[1]));
    ctx.fillStyle = '#07080c'; ctx.fillRect(-4, -4, vw + 8, vh + 8);

    // κερκίδα απέναντι
    const st = stand(m);
    const mood = m.crowdMood || 'idle';
    const beat = Math.floor(m.t * (mood === 'cheer' ? 7 : mood === 'chant' ? 2.6 : 1.2));
    const fr = mood === 'cheer' ? (beat % 2 ? 2 : 3) : mood === 'chant' ? (beat % 2 ? 1 : 3) : beat % 2 ? 1 : 0;
    ctx.imageSmoothingEnabled = true;
    { const k = cam.zoom, cy = vh * 0.6; ctx.save(); ctx.translate(vw / 2, cy); ctx.scale(k, k); ctx.translate(-vw / 2, -cy);
      ctx.drawImage(st.frames[fr], vw / 2 + (-250 - cam.x) * st.s, 0, st.w, st.h); ctx.restore(); }
    // φλας φωτογράφων
    const flashN = mood === 'cheer' ? 6 : 1;
    for (let i = 0; i < flashN; i++) if (Math.random() < 0.25) { ctx.fillStyle = '#fff'; ctx.fillRect(Math.random() * vw, Math.random() * P(0, -16, 4)[1], 2, 2); }

    // κερκίδες πίσω από τις εστίες
    const pat = ctx.createPattern(st.tile, 'repeat');
    [[-34, -1], [PW + 34, 1]].forEach(([ex, d]) => {
      poly(ctx, [P(ex, -16, 0), P(ex, PH + 40, 0), P(ex + d * 60, PH + 40, 60), P(ex + d * 60, -16, 60)], pat);
      poly(ctx, [P(ex, -16, 0), P(ex, PH + 40, 0), P(ex + d * 60, PH + 40, 60), P(ex + d * 60, -16, 60)], 'rgba(8,9,14,0.35)');
    });

    // χορτάρι
    poly(ctx, [P(-34, -16), P(PW + 34, -16), P(PW + 34, PH + 60), P(-34, PH + 60)], '#25802f');
    for (let x0 = -35, i = 0; x0 < PW + 35; x0 += 35, i++) {
      const x1 = Math.min(x0 + 35, PW + 34), xa = Math.max(x0, -34);
      poly(ctx, [P(xa, -16), P(x1, -16), P(x1, PH + 60), P(xa, PH + 60)], i % 2 ? '#2c8f37' : '#319c3c');
    }
    // γραμμές
    ctx.strokeStyle = 'rgba(245,245,245,0.9)'; ctx.lineWidth = Math.max(1, cam.sMid * 0.55);
    ctx.beginPath();
    const rect = (x0, y0, x1, y1) => { line(ctx, P(x0, y0), P(x1, y0)); line(ctx, P(x1, y0), P(x1, y1)); line(ctx, P(x1, y1), P(x0, y1)); line(ctx, P(x0, y1), P(x0, y0)); };
    rect(0, 0, PW, PH); line(ctx, P(PW / 2, 0), P(PW / 2, PH));
    rect(0, CY - 85, 80, CY + 85); rect(PW - 80, CY - 85, PW, CY + 85);
    rect(0, CY - 48, 26, CY + 48); rect(PW - 26, CY - 48, PW, CY + 48);
    const arc = (cx, cy, r, a0, a1) => { let first = true; for (let a = a0; a <= a1 + 1e-6; a += (a1 - a0) / 40) { const p = P(cx + Math.cos(a) * r, cy + Math.sin(a) * r); first ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1]); first = false; } };
    arc(PW / 2, CY, 44, 0, Math.PI * 2);
    arc(56, CY, 34, -0.78, 0.78); arc(PW - 56, CY, 34, Math.PI - 0.78, Math.PI + 0.78);
    arc(0, 0, 5, 0, Math.PI / 2); arc(PW, 0, 5, Math.PI / 2, Math.PI); arc(0, PH, 5, -Math.PI / 2, 0); arc(PW, PH, 5, Math.PI, Math.PI * 1.5);
    ctx.stroke();
    ctx.fillStyle = '#f5f5f5';
    [[PW / 2, CY], [56, CY], [PW - 56, CY]].forEach(([x, y]) => { const p = P(x, y); ctx.fillRect(p[0] - p[2] * 0.6, p[1] - p[2] * 0.3, p[2] * 1.2, p[2] * 0.6); });

    // διαφημιστικές LED
    boards(m, ctx);

    // πίσω δίχτυα
    [0, PW].forEach((ex, i) => net(m, ctx, ex, i, false));

    // σκιές
    const all = m.teams[0].players.concat(m.teams[1].players);
    const men = all.slice(); if (m.ref) men.push(m.ref);
    men.forEach((p) => {
      shadows(ctx, p.x, p.y, 2.2, 0.34);
      // κύκλος στο έδαφος κάτω από τον παίκτη που ελέγχεις
      if (p.marker) { const c = P(p.x, p.y); ctx.strokeStyle = p.marker; ctx.lineWidth = Math.max(1, c[2] * 0.45); ctx.beginPath(); ctx.ellipse(c[0], c[1], c[2] * 3.4, c[2] * 1.25, 0, 0, 7); ctx.stroke(); ctx.globalAlpha = 0.25; ctx.fillStyle = p.marker; ctx.fill(); ctx.globalAlpha = 1; }
    });
    const b = m.ball;
    { const p = P(b.x, b.y); ctx.fillStyle = `rgba(0,0,0,${SC.clamp(0.45 - b.z / 60, 0.12, 0.45)})`; ctx.beginPath(); ctx.ellipse(p[0], p[1], p[2] * 1.1, p[2] * 0.45, 0, 0, 7); ctx.fill(); }

    // παίκτες + μπάλα με σειρά βάθους
    const ents = men.map((p) => ({ y: p.y, p }));
    ents.push({ y: b.y + 0.3, ball: true });
    ents.sort((a, c) => a.y - c.y);
    ents.forEach((e) => (e.ball ? drawBall(ctx, m) : drawMan(ctx, m, e.p)));

    // πλαίσια εστιών και μπροστινό δίχτυ
    [0, PW].forEach((ex, i) => net(m, ctx, ex, i, true));
    // σημαιάκια κόρνερ
    [[0, 0], [PW, 0], [0, PH], [PW, PH]].forEach(([x, y], i) => {
      const a = P(x, y), t = P(x, y, 7);
      ctx.strokeStyle = '#e6e6e6'; ctx.lineWidth = Math.max(1, a[2] * 0.3); ctx.beginPath(); line(ctx, a, t); ctx.stroke();
      const w = Math.sin(m.t * 6 + i) * 1.2;
      ctx.fillStyle = '#FF7A2F'; ctx.beginPath(); ctx.moveTo(t[0], t[1]); ctx.lineTo(t[0] + (3 + w) * t[2] * 0.9, t[1] + t[2] * (1.2 + w * 0.3)); ctx.lineTo(t[0], t[1] + t[2] * 2.4); ctx.fill();
    });

    // σωματίδια
    m.parts.forEach((q) => { const p = P(q.x, q.y, q.z); ctx.fillStyle = q.c; const sz = Math.max(1.5, p[2] * (q.sz || 0.7)); ctx.globalAlpha = q.a ?? 1; ctx.fillRect(p[0], p[1], sz, sz); ctx.globalAlpha = 1; });
    // καπνογόνα στην κερκίδα
    (m.flares || []).forEach((f) => { ctx.fillStyle = f.c; ctx.globalAlpha = f.a; ctx.beginPath(); ctx.arc(vw / 2 + (f.x - cam.x) * st.s, f.y, f.r, 0, 7); ctx.fill(); ctx.globalAlpha = 1; });

    ctx.imageSmoothingEnabled = true; ctx.drawImage(vignette, 0, 0);
    // πλωτά μηνύματα (κόλπα, πειράγματα)
    m.floats.forEach((f) => {
      const p = P(f.x, f.y, f.z + 18 + (1 - f.t / f.max) * 6);
      ctx.globalAlpha = Math.min(1, f.t * 3);
      m.txt(ctx, f.text, Math.round(p[0]), Math.round(p[1]), f.col, 'center', 8);
      ctx.globalAlpha = 1;
    });
    ctx.restore();
  };

  function shadows(ctx, x, y, r, a) {
    const p = P(x, y);
    ctx.fillStyle = `rgba(0,0,0,${a})`;
    ctx.beginPath(); ctx.ellipse(p[0], p[1], p[2] * r, p[2] * r * 0.4, 0, 0, 7); ctx.fill();
    // 4 σκιές από τους προβολείς
    ctx.fillStyle = 'rgba(0,0,0,0.09)';
    [[1, 1], [-1, 1], [1, -1], [-1, -1]].forEach(([dx, dy]) => {
      const q = P(x + dx * 5, y + dy * 4);
      const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
      ctx.beginPath(); ctx.ellipse(mx, my, Math.hypot(q[0] - p[0], q[1] - p[1]) / 2 + p[2], p[2] * 0.7, Math.atan2(q[1] - p[1], q[0] - p[0]), 0, 7); ctx.fill();
    });
  }

  function boards(m, ctx) {
    const flash = m.state === 'goal';
    const msgs = flash ? ['ΓΚΟΛ!', SC.up(m.scoringTeam ? m.scoringTeam.t.name : '')] : ['SALONICUP', SC.up(m.leagueName || 'ARCADE'), 'ΘΕΣΣΑΛΟΝΙΚΗ 8X8', 'SALONICUP ARCADE'];
    const yb = -16, segW = 130;
    const rot = Math.floor(m.t / 3.5);
    for (let x0 = -40, i = 0; x0 < PW + 40; x0 += segW, i++) {
      const a = P(x0, yb, 4.2), c = P(Math.min(x0 + segW - 3, PW + 40), yb, 0);
      if (c[0] < -10 || a[0] > cam.vw + 10) continue;
      const w = c[0] - a[0], h = c[1] - a[1];
      const on = flash ? Math.floor(m.t * 8 + i) % 2 : (i + rot) % 2;
      ctx.fillStyle = on ? '#E05B1F' : '#0B0B0E'; ctx.fillRect(a[0], a[1], w, h);
      // κουκκίδες LED
      ctx.fillStyle = 'rgba(0,0,0,0.18)'; for (let yy = a[1] + 1; yy < a[1] + h; yy += 2) ctx.fillRect(a[0], yy, w, 0.6);
      ctx.save(); ctx.beginPath(); ctx.rect(a[0], a[1], w, h); ctx.clip();
      ctx.fillStyle = on ? '#0B0B0E' : '#FF7A2F';
      ctx.font = `${Math.max(6, Math.round(h * 0.6))}px "Press Start 2P", monospace`; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
      const txt = msgs[(i + rot) % msgs.length];
      const k = (m.t % 3.5) / 3.5, slideIn = k < 0.1 ? (1 - k / 0.1) * h * 1.2 : 0;
      ctx.fillText(txt, a[0] + w / 2, a[1] + h / 2 + 1 + slideIn);
      ctx.restore();
      ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.fillRect(a[0], a[1], w, 1);
    }
    // πλαϊνές πίσω από τις εστίες
    [[-30, -1], [PW + 30, 1]].forEach(([ex]) => poly(ctx, [P(ex, -16, 4), P(ex, PH + 30, 4), P(ex, PH + 30, 0), P(ex, -16, 0)], '#15151b'));
  }

  // ---------- εστίες με δίχτυα ----------
  function net(m, ctx, ex, idx, front) {
    const d = ex === 0 ? -1 : 1, bx = ex + d * GD, bz = BAR * 0.72;
    const n = m.net[idx];
    const bul = (y, z) => (n.amt ? n.amt * Math.exp(-((y - n.y) ** 2 + (z - n.z) ** 2) / 90) * d : 0);
    if (!front) {
      ctx.strokeStyle = 'rgba(235,235,235,0.42)'; ctx.lineWidth = 1;
      ctx.beginPath();
      for (let y = CY - GH; y <= CY + GH + 0.1; y += 4) {
        for (let z = 0; z < bz; z += bz / 4) { line(ctx, P(bx + bul(y, z), y, z), P(bx + bul(y, z + bz / 4), y, z + bz / 4)); }
        line(ctx, P(ex, y, BAR), P(bx + bul(y, bz), y, bz));
      }
      for (let z = 0; z <= bz + 0.1; z += 3) for (let y = CY - GH; y < CY + GH; y += 4) line(ctx, P(bx + bul(y, z), y, z), P(bx + bul(y + 4, z), y + 4, z));
      // μακρινό πλαϊνό δίχτυ
      for (let k = 0; k <= GD; k += 3.5) line(ctx, P(ex + d * k, CY - GH, 0), P(ex + d * k, CY - GH, BAR - (BAR - bz) * (k / GD)));
      ctx.stroke();
      return;
    }
    // κοντινό πλαϊνό δίχτυ
    ctx.strokeStyle = 'rgba(235,235,235,0.35)'; ctx.lineWidth = 1; ctx.beginPath();
    for (let k = 0; k <= GD; k += 3.5) line(ctx, P(ex + d * k, CY + GH, 0), P(ex + d * k, CY + GH, BAR - (BAR - bz) * (k / GD)));
    for (let z = 0; z <= BAR; z += 3) line(ctx, P(ex, CY + GH, z), P(bx, CY + GH, Math.min(z, bz)));
    ctx.stroke();
    // δοκάρια
    const s = P(ex, CY, 0)[2];
    const post = (y) => { const a = P(ex, y, 0), b = P(ex, y, BAR); ctx.beginPath(); line(ctx, a, b); ctx.stroke(); };
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = s * 0.8 + 1.5;
    post(CY - GH); post(CY + GH); ctx.beginPath(); line(ctx, P(ex, CY - GH, BAR), P(ex, CY + GH, BAR)); ctx.stroke();
    ctx.strokeStyle = '#fafafa'; ctx.lineWidth = s * 0.8;
    post(CY - GH); post(CY + GH); ctx.beginPath(); line(ctx, P(ex, CY - GH, BAR), P(ex, CY + GH, BAR)); ctx.stroke();
    ctx.lineCap = 'butt';
  }

  // ---------- μπάλα ----------
  function drawBall(ctx, m) {
    const b = m.ball;
    (b.trail || []).forEach((t, i) => { const p = P(t[0], t[1], t[2] + 1.1); ctx.fillStyle = `rgba(255,255,255,${0.08 + i * 0.05})`; ctx.beginPath(); ctx.arc(p[0], p[1], p[2] * 0.9, 0, 7); ctx.fill(); });
    const p = P(b.x, b.y, b.z + 1.1), r = Math.max(1.6, p[2] * 1.1);
    ctx.fillStyle = '#0b0b0e'; ctx.beginPath(); ctx.arc(p[0], p[1], r + 0.8, 0, 7); ctx.fill();
    ctx.fillStyle = '#f6f6f6'; ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, 7); ctx.fill();
    ctx.fillStyle = '#1c1c1c';
    const a = b.spin;
    for (let k = 0; k < 3; k++) { const aa = a + (k * Math.PI * 2) / 3; const cx = Math.cos(aa) * r * 0.5, cy = Math.sin(aa * 0.7 + k) * r * 0.45; if (Math.cos(aa) > -0.3) { ctx.beginPath(); ctx.arc(p[0] + cx, p[1] + cy, r * 0.3, 0, 7); ctx.fill(); } }
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.arc(p[0] + r * 0.3, p[1] + r * 0.3, r * 0.7, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fillRect(p[0] - r * 0.45, p[1] - r * 0.55, Math.max(1, r * 0.4), Math.max(1, r * 0.35));
  }

  // ---------- σκελετός: θέσεις αρθρώσεων ανά κίνηση (τοπικές συντεταγμένες l, f, u) ----------
  // Κάθε ενέργεια έχει δική της κίνηση: τρέξιμο, σπριντ, ντρίμπλα, κοντή/μακριά πάσα, σουτ,
  // κλέψιμο, τάκλιν, άλμα, κεφαλιά, πανηγυρισμοί, τερματοφύλακας.
  function joints(o, pose) {
    const sp = SC.clamp(o.spd || 0, 0, 1.6), run = Math.min(1, sp), sprint = SC.clamp((sp - 1.05) / 0.4, 0, 1);
    const drib = !!o.dribble && !pose;
    const ph = o.phase || 0;
    const A = (0.12 + run * 0.7 + sprint * 0.18) * (drib ? 0.78 : 1);
    const pt = o.poseT || 0;
    const prog = (dur) => SC.clamp(1 - pt / dur, 0, 1);
    let lean = run * 0.8 + sprint * 0.8 + (drib ? 0.45 : 0);
    if (pose === 'kick') lean -= 0.5; if (pose === 'long') lean -= 0.9; if (pose === 'place') lean += 0.3; if (pose === 'volley') lean -= 1.3; if (pose === 'chip') lean -= 0.6; if (pose === 'tackle') lean += 0.9; if (pose === 'catch') lean += 0.6;
    if (pose === 'header') lean += 1.6 * Math.sin(prog(0.4) * Math.PI);
    const bob = run * Math.abs(Math.sin(ph)) * 0.45;
    // ακίνητος: ανάσα και μικρή μεταφορά βάρους (όχι «άγαλμα»)
    const idle = !run && !pose ? 1 : 0, it = (o.at || 0) + (o.x || 0) * 0.13;
    const breathe = idle * Math.sin(it * 2.2) * 0.12, sway = idle * Math.sin(it * 0.9) * 0.25;
    let hipZ = 7.1 + bob - (pose === 'tackle' ? 1.0 : 0) - (pose === 'shoulder' ? 0.4 : 0) - (drib ? 0.25 : 0);
    const legs = [], arms = [];
    const kneel = pose === 'kneel', slide = pose === 'slide', cheer = pose === 'cheer' || pose === 'kneel' || pose === 'dive' || pose === 'jump', plane = pose === 'plane';
    if (kneel) hipZ = 4.2;
    if (slide) hipZ = 2.4;
    const sideLean = pose === 'shoulder' ? 0.9 : 0;
    [-1, 1].forEach((sd) => {
      const phs = ph + (sd > 0 ? 0 : Math.PI);
      let a = A * Math.sin(phs), b = 0.12 + run * 1.15 * (0.5 + 0.5 * Math.sin(phs + 1.4));
      if (pose === 'kick' && sd > 0) { const t = prog(0.26); a = -0.8 + 2.5 * Math.min(1, t * 1.3); b = t < 0.4 ? 1.1 : 0.2; }
      if (pose === 'kick' && sd < 0) { a = 0.15; b = 0.35; }
      if (pose === 'pass' && sd > 0) { const t = prog(0.26); a = -0.35 + 1.2 * Math.min(1, t * 1.4); b = 0.3; }
      if (pose === 'pass' && sd < 0) { a = 0.05; b = 0.25; }
      if (pose === 'long' && sd > 0) { const t = prog(0.32); a = -1.1 + 2.9 * Math.min(1, t * 1.2); b = t < 0.45 ? 1.4 : 0.1; }
      if (pose === 'long' && sd < 0) { a = 0.3; b = 0.5; }
      if (pose === 'touch' && sd > 0) { const t = prog(0.14); a = 0.55 * Math.sin(t * Math.PI); b = 0.25; }
      // πλασέ με το εσωτερικό, βολέ με το πόδι ψηλά, λόμπα «σκουπιστή»
      if (pose === 'place' && sd > 0) { const t = prog(0.26); a = -0.35 + 1.25 * Math.min(1, t * 1.4); b = 0.45; }
      if (pose === 'place' && sd < 0) { a = 0.1; b = 0.4; }
      if (pose === 'volley' && sd > 0) { const t = prog(0.26); a = -0.2 + 1.9 * Math.min(1, t * 1.3); b = 0.15; }
      if (pose === 'volley' && sd < 0) { a = -0.1; b = 0.5; }
      if (pose === 'chip' && sd > 0) { const t = prog(0.26); a = -0.5 + 1.3 * Math.min(1, t * 1.3); b = 0.7 - t * 0.4; }
      if (pose === 'dance') { const k = Math.sin((o.at || 0) * 8 + sd); a = 0.15 * k; b = 0.3 + 0.2 * Math.max(0, k); }
      // σπριντ: ψηλότερο γόνατο στη φάση που το πόδι έρχεται μπροστά
      if (!pose && sprint > 0) { a += sprint * 0.22 * Math.max(0, Math.sin(phs)); b += sprint * 0.45 * Math.max(0, Math.cos(phs)); }
      if (pose === 'tackle') { a = sd > 0 ? 1.05 : -0.35; b = sd > 0 ? 0.1 : 0.6; }
      if (pose === 'shoulder') { a = sd > 0 ? 0.25 : -0.2; b = 0.4; }
      if (slide) { a = sd > 0 ? 1.5 : 1.0; b = sd > 0 ? 0.05 : 1.3; }
      if (kneel) { a = 0.05; b = 1.55; }
      if (pose === 'jump' || pose === 'header') { a = 0.35 * sd; b = 0.9; }
      if (!run && !pose) { a = 0.04 * sd; b = 0.1 + (sd > 0 ? Math.max(0, sway) : Math.max(0, -sway)) * 0.4; }
      // στροφή λεκάνης/ώμων στο τρέξιμο (οι ώμοι αντίθετα από τους γοφούς)
      const twist = !pose ? Math.sin(ph) * run : 0;
      const hip = [sd * 1.25 + sideLean * 0.3 + sway * 0.4, sd * twist * 0.18, hipZ];
      const knee = [hip[0], hip[1] + Math.sin(a) * 3.7, hip[2] - Math.cos(a) * 3.7];
      const a2 = a - b;
      const ank = [knee[0], knee[1] + Math.sin(a2) * 3.5, knee[2] - Math.cos(a2) * 3.5];
      const toe = [ank[0], ank[1] + Math.cos(a2) * 1.5 * (kneel ? -1 : 1), ank[2] + (kneel ? 0 : 0.15)];
      legs.push({ hip, knee, ank, toe, sd });
      let c = -A * 0.95 * Math.sin(phs) * (1 + sprint * 0.3), c2 = c + 0.35 + run * 1.15;
      const sh = [sd * 2.05 + sideLean + sway * 0.25, lean * 0.55 - sd * twist * 0.35, 11.5 + bob + breathe - (pose === 'tackle' ? 0.9 : 0) - (sd > 0 ? sideLean * 0.5 : 0)];
      if (idle) { c = 0.08 * sd * 0 + 0.06; c2 = c + 0.25; }
      let el, hd;
      if (cheer) { el = [sd * 2.6, sh[1] + 0.2, sh[2] + 2.4]; hd = [sd * 2.9, sh[1] + 0.3, sh[2] + 4.7]; }
      else if (plane) { el = [sd * 4.4, sh[1] - 0.3, sh[2] - 0.2]; hd = [sd * 6.6, sh[1] - 0.6, sh[2] + 0.1]; }
      else if (pose === 'volley' || pose === 'chip') { el = [sd * 3.4, sh[1] - 0.4, sh[2] - 0.2]; hd = [sd * 5, sh[1] - 0.8, sh[2] + 0.4]; }
      else if (pose === 'dance') { const k = Math.sin((o.at || 0) * 8 + (sd > 0 ? 0 : Math.PI)); el = [sd * 2.8, sh[1] + 0.5, sh[2] + 1.2 * k]; hd = [sd * 2.2, sh[1] + 1.2, sh[2] + 2.6 * k + 0.8]; }
      else if (pose === 'header') { el = [sd * 3.6, sh[1] - 1.0, sh[2] + 0.4]; hd = [sd * 5.2, sh[1] - 1.8, sh[2] + 0.2]; }
      else if (pose === 'long' && sd < 0) { el = [-3.6, sh[1] + 0.6, sh[2] + 0.6]; hd = [-5.4, sh[1] + 1.0, sh[2] + 1.6]; }
      else if (pose === 'fist' && sd > 0) { const k = Math.abs(Math.sin((o.at || 0) * 9)); el = [2.6, sh[1] + 0.6, sh[2] + 1.0 + k]; hd = [2.4, sh[1] + 0.8, sh[2] + 3.0 + k * 1.5]; }
      else if (pose === 'punch' && sd > 0) { el = [1.6, sh[1] + 1.2, sh[2] + 2.6]; hd = [1.0, sh[1] + 2.2, sh[2] + 5.2]; }
      else if (pose === 'catch') { el = [sd * 1.7, sh[1] + 2.0, sh[2] - 1.0]; hd = [sd * 0.6, sh[1] + 2.9, sh[2] - 1.6]; }
      else if (pose === 'shh' && sd > 0) { el = [1.6, sh[1] + 1.8, sh[2] - 0.9]; hd = [0.3, sh[1] + 1.9, sh[2] + 1.9]; }
      else if (pose === 'ear' && sd > 0) { el = [3.2, sh[1], sh[2] + 0.8]; hd = [1.9, sh[1] + 0.1, sh[2] + 2.8]; }
      else if (pose === 'shoulder') { el = [sh[0] + sd * 0.4, sh[1] + 0.6, sh[2] - 2.3]; hd = [sh[0], sh[1] + 1.6, sh[2] - 3.8]; }
      else if (slide) { el = [sd * 2.6, sh[1] - 1.5, sh[2] - 1.8]; hd = [sd * 2.9, sh[1] - 2.2, sh[2] - 4]; }
      else {
        if (pose === 'kick' || pose === 'pass' || pose === 'tackle' || pose === 'long') { c = sd < 0 ? 0.9 : -0.6; c2 = c + 0.4; }
        if (drib) { c *= 0.6; c2 = c + 0.9; }
        el = [sd * 2.3, sh[1] + Math.sin(c) * 2.6, sh[2] - Math.cos(c) * 2.6];
        hd = [sd * 2.35, el[1] + Math.sin(c2) * 2.3, el[2] - Math.cos(c2) * 2.3];
      }
      if (slide) { sh[1] -= 2.2; sh[2] = 6.2; }
      arms.push({ sh, el, hd, sd });
    });
    const torsoTop = [sideLean * 0.8 + sway * 0.25, lean * 0.55 - (slide ? 2.2 : 0), (slide ? 6.2 : 11.5) + bob + breathe - (pose === 'tackle' ? 0.9 : 0)];
    // κεφάλι: σκυμμένο στην ντρίμπλα, «καρφωτό» στην κεφαλιά
    const nod = (drib ? 0.5 : 0) + (pose === 'header' ? 1.1 * Math.sin(prog(0.4) * Math.PI) : 0) + (pose === 'shh' ? 0.3 : 0);
    return { legs, arms, torsoTop, nod };
  }
  const mix3 = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
  function mixJ(A, B, t) {
    const m = (a, b, keys) => { const o = { sd: b.sd }; keys.forEach((k) => (o[k] = mix3(a[k], b[k], t))); return o; };
    return {
      legs: B.legs.map((g, i) => m(A.legs[i], g, ['hip', 'knee', 'ank', 'toe'])),
      arms: B.arms.map((g, i) => m(A.arms[i], g, ['sh', 'el', 'hd'])),
      torsoTop: mix3(A.torsoTop, B.torsoTop, t), nod: A.nod + (B.nod - A.nod) * t,
    };
  }
  const ROT = { dive: 1, fall: 1, spin: 1 };

  // σκελετός σε συντεταγμένες κόσμου (για τα γραφικά 3D): ίδιες κινήσεις με το 2D
  R.rig = (m, o) => {
    let fx = o.yx, fy = o.yy;
    const pose = (o.rpose ?? o.pose) || '';
    if (pose === 'spin') { const a = Math.atan2(fy, fx) + (1 - o.poseT / 0.42) * Math.PI * 2; fx = Math.cos(a); fy = Math.sin(a); }
    const rx = -fy, ry = fx, z0 = o.z || 0;
    let X = (l, f, u) => [o.x + rx * l + fx * f, o.y + ry * l + fy * f, z0 + u];
    if (pose === 'dive' || pose === 'fall') {
      const dd = pose === 'dive' ? o.diveDir || 1 : 1; const base = X;
      X = pose === 'dive' ? (l, f, u) => base((u - 6) * dd + l * 0.15, f, 2.2 + l * dd * -0.5) : (l, f, u) => base(l, f + (u - 1) * -0.85, 0.8 + u * 0.25);
    }
    let J = joints(o, pose);
    const bl = o._bl3 || (o._bl3 = { pose, t0: -9, from: null, last: null });
    if (pose !== bl.pose) { bl.from = bl.last; bl.t0 = m.t; bl.prev = bl.pose; bl.pose = pose; }
    const bt = (m.t - bl.t0) / 0.14;
    if (bl.from && bt < 1 && !ROT[pose] && !ROT[bl.prev]) { const e = bt * bt * (3 - 2 * bt); J = mixJ(bl.from, J, e); }
    bl.last = J;
    return { J, W: (v) => X(v[0], v[1], v[2]), mix: mix3 };
  };

  // ---------- παίκτης με σκελετό ----------
  // τοπικές συντεταγμένες: l = δεξιά, f = μπροστά, u = πάνω
  function drawMan(ctx, m, o) {
    const kit = o.kit, look = o.look;
    let fx = o.yx, fy = o.yy;
    const pose = (o.rpose ?? o.pose) || '';
    if (pose === 'spin') { const a = Math.atan2(fy, fx) + (1 - o.poseT / 0.42) * Math.PI * 2; fx = Math.cos(a); fy = Math.sin(a); }
    const rx = -fy, ry = fx;
    const z0 = o.z || 0;
    let X = (l, f, u) => { const wx = o.x + rx * l + fx * f, wy = o.y + ry * l + fy * f; const p = P(wx, wy, z0 + u); p.push(wy); return p; };
    if (pose === 'dive' || pose === 'fall') {
      const dd = pose === 'dive' ? o.diveDir || 1 : 1; const base = X;
      // περιστροφή του σώματος στο πλάι (βουτιά / πτώση)
      X = pose === 'dive' ? (l, f, u) => base((u - 6) * dd + l * 0.15, f, 2.2 + l * dd * -0.5) : (l, f, u) => base(l, f + (u - 1) * -0.85, 0.8 + u * 0.25);
    }
    // ομαλή μετάβαση από την προηγούμενη κίνηση (0.14s)
    let J = joints(o, pose);
    const bl = o._bl || (o._bl = { pose, t0: -9, from: null, last: null });
    if (pose !== bl.pose) { bl.from = bl.last; bl.t0 = m.t; bl.prev = bl.pose; bl.pose = pose; }
    const bt = (m.t - bl.t0) / 0.14;
    if (bl.from && bt < 1 && !ROT[pose] && !ROT[bl.prev]) { const e = bt * bt * (3 - 2 * bt); J = mixJ(bl.from, J, e); }
    bl.last = J;
    const { legs, arms, torsoTop } = J;
    const segs = [];
    const seg = (a, b, w, col, w2) => segs.push({ a, b, w, w2: w2 ?? w, col, d: (a[3] + b[3]) / 2 });
    const W = (v) => X(v[0], v[1], v[2]);
    const lerp3 = mix3;
    legs.forEach((g) => {
      const H = W(g.hip), K = W(g.knee), An = W(g.ank), T = W(g.toe);
      const mid = lerp3(g.hip, g.knee, 0.48);
      seg(H, W(mid), 2.35, kit.shorts, 2.15);
      seg(W(mid), K, 1.85, look.skin, 1.35);
      const kb = lerp3(g.knee, g.ank, 0.16);
      seg(K, W(kb), 1.45, kit.band, 1.45);
      const calf = lerp3(g.knee, g.ank, 0.45);
      seg(W(kb), W(calf), 1.55, kit.socks, 1.4);
      seg(W(calf), An, 1.4, kit.socks, 0.95);
      seg(An, T, 1.2, look.boots, 0.85);
    });
    arms.forEach((a) => {
      const S = W(a.sh), E = W(a.el), Hh = W(a.hd);
      const slv = lerp3(a.sh, a.el, 0.5);
      seg(S, W(slv), 1.55, kit.shirt, 1.3);
      if (!kit.gk) seg(W(lerp3(a.sh, a.el, 0.44)), W(slv), 1.32, kit.second !== kit.shirt ? kit.second : SC.shade(kit.shirt, -0.3), 1.3);
      seg(W(slv), E, 1.15, kit.gk ? kit.shirt : look.skin, 1.0);
      seg(E, Hh, 1.0, kit.gk ? kit.shirt : look.skin, 0.8);
      segs.push({ circle: Hh, r: kit.gk ? 0.95 : 0.62, col: kit.gk ? '#f2f2f2' : look.skin, d: Hh[3] + 0.01 });
    });
    // κορμός
    const shL = W(arms[0].sh), shR = W(arms[1].sh), hpL = W(legs[0].hip), hpR = W(legs[1].hip);
    const neck = W([torsoTop[0], torsoTop[1] + 0.1, torsoTop[2] + 0.8]);
    const hl = [torsoTop[0], torsoTop[1] + 0.25 + J.nod, torsoTop[2] + 2.55 - J.nod * 0.3];
    const head = W(hl);
    segs.push({ torso: [shL, shR, hpR, hpL], d: o.y, neck, head, hl });
    segs.sort((a, b) => a.d - b.d);
    const outline = '#0a0a0e';
    segs.forEach((g) => {
      if (g.circle) { const r = Math.max(0.8, g.r * g.circle[2]); ctx.fillStyle = outline; ctx.beginPath(); ctx.arc(g.circle[0], g.circle[1], r + 0.5, 0, 7); ctx.fill(); ctx.fillStyle = g.col; ctx.beginPath(); ctx.arc(g.circle[0], g.circle[1], r, 0, 7); ctx.fill(); return; }
      if (g.torso) { drawTorso(ctx, g, o, kit, look, fx, fy, X, torsoTop); return; }
      const r1 = Math.max(0.5, g.w * g.a[2] * 0.3), r2 = Math.max(0.5, g.w2 * g.b[2] * 0.3);
      limb(ctx, g.a, g.b, r1 + 0.45, r2 + 0.45, outline);
      limb(ctx, g.a, g.b, r1, r2, g.col);
    });
    // δείκτης ελεγχόμενου παίκτη
    if (o.marker) {
      const t = W([0, 0, 18.5 + Math.sin(m.t * 6) * 0.5]);
      ctx.fillStyle = '#0b0b0e'; ctx.beginPath(); ctx.moveTo(t[0] - 4, t[1] - 4); ctx.lineTo(t[0] + 4, t[1] - 4); ctx.lineTo(t[0], t[1] + 1.5); ctx.fill();
      ctx.fillStyle = o.marker; ctx.beginPath(); ctx.moveTo(t[0] - 3, t[1] - 3.5); ctx.lineTo(t[0] + 3, t[1] - 3.5); ctx.lineTo(t[0], t[1]); ctx.fill();
      if (o.label) m.txt(ctx, o.label, Math.round(t[0]), Math.round(t[1] - 14), o.marker, 'center', 8);
    }
    if (o.charge != null) {
      const t = W([0, 0, -1.5]);
      ctx.fillStyle = '#0b0b0e'; ctx.fillRect(t[0] - 9, t[1] + 2, 18, 4);
      ctx.fillStyle = o.charge > 0.93 ? '#ff3b3b' : '#FF7A2F'; ctx.fillRect(t[0] - 8, t[1] + 3, 16 * o.charge, 2);
    }
    if (o.stars) { ctx.fillStyle = '#ffd23f'; for (let i = 0; i < 3; i++) { const a = m.t * 8 + i * 2.1; const t = W([Math.cos(a) * 2, Math.sin(a) * 2, 16]); ctx.fillRect(t[0], t[1], 1.5, 1.5); } }
  }

  function limb(ctx, a, b, r1, r2, col) {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 0.001;
    const nx = -dy / l, ny = dx / l;
    ctx.fillStyle = col; ctx.beginPath();
    ctx.moveTo(a[0] + nx * r1, a[1] + ny * r1); ctx.lineTo(b[0] + nx * r2, b[1] + ny * r2);
    ctx.lineTo(b[0] - nx * r2, b[1] - ny * r2); ctx.lineTo(a[0] - nx * r1, a[1] - ny * r1); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.arc(a[0], a[1], r1, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(b[0], b[1], r2, 0, 7); ctx.fill();
  }

  function drawTorso(ctx, g, o, kit, look, fx, fy, X, top) {
    const [a, b, c, d] = g.torso;
    // σορτσάκι
    const dn = (p, k) => [p[0], p[1] + p[2] * 1.7, p[2]];
    const outline = '#0a0a0e';
    ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(d[0], d[1]); ctx.lineTo(c[0], c[1]); const c2 = dn(c), d2 = dn(d); ctx.lineTo(c2[0], c2[1]); ctx.lineTo(d2[0], d2[1]); ctx.closePath();
    ctx.fillStyle = kit.shorts; ctx.strokeStyle = outline; ctx.lineWidth = 1.2; ctx.stroke(); ctx.fill();
    // φανέλα
    const pts = [a, b, c, d];
    const path = () => { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); };
    path(); ctx.strokeStyle = outline; ctx.lineWidth = 0.9; ctx.stroke(); ctx.fillStyle = kit.shirt; ctx.fill();
    ctx.save(); path(); ctx.clip();
    if (kit.pat === 'stripes') {
      ctx.strokeStyle = kit.second; ctx.lineWidth = Math.max(1, a[2] * 0.6);
      ctx.beginPath(); [-1.25, 0, 1.25].forEach((l) => { const p = X(l, top[1], top[2] + 0.5), q = X(l * 0.9, 0, 6.5); line(ctx, p, q); }); ctx.stroke();
    } else if (kit.pat === 'halves') {
      const p = X(0, top[1], top[2] + 1), q = X(0, 0, 6.5);
      ctx.fillStyle = kit.second; ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c[0], c[1]); ctx.lineTo(q[0], q[1]); ctx.closePath(); ctx.fill();
    }
    // σκίαση: η πλευρά μακριά από το φως πιο σκούρα
    const right = b[0] > a[0] ? [b, c] : [a, d];
    const mt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], mb = [(c[0] + d[0]) / 2, (c[1] + d[1]) / 2];
    ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.beginPath(); ctx.moveTo(mt[0], mt[1]); ctx.lineTo(right[0][0], right[0][1]); ctx.lineTo(right[1][0], right[1][1]); ctx.lineTo(mb[0], mb[1]); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), 1.2);
    ctx.restore();
    // νούμερο στην πλάτη
    if (fy < -0.35 && o.num != null && a[2] > 1.3) {
      const cx = (a[0] + b[0] + c[0] + d[0]) / 4, cy = (a[1] + b[1] + c[1] + d[1]) / 4;
      ctx.font = `${Math.max(5, Math.round(a[2] * 1.9))}px "Press Start 2P", monospace`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = SC.lum(kit.shirt) > 0.55 ? '#111' : (kit.pat === 'solid' ? kit.second !== '#111318' ? kit.second : '#fff' : '#fff');
      if (SC.cdist(ctx.fillStyle, kit.shirt) < 60) ctx.fillStyle = SC.lum(kit.shirt) > 0.5 ? '#111' : '#fff';
      ctx.fillText(String(o.num), cx, cy);
    }
    // λαιμός & κεφάλι
    const r = Math.max(1.4, g.head[2] * 1.3);
    ctx.strokeStyle = outline; ctx.lineWidth = r * 0.9 + 1.2; ctx.lineCap = 'round'; ctx.beginPath(); line(ctx, g.neck, g.head); ctx.stroke();
    ctx.strokeStyle = look.skin; ctx.lineWidth = r * 0.9; ctx.beginPath(); line(ctx, g.neck, g.head); ctx.stroke();
    ctx.fillStyle = outline; ctx.beginPath(); ctx.ellipse(g.head[0], g.head[1], r + 0.5, r * 1.12 + 0.5, 0, 0, 7); ctx.fill();
    ctx.fillStyle = look.skin; ctx.beginPath(); ctx.ellipse(g.head[0], g.head[1], r, r * 1.12, 0, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(60,30,10,0.18)'; ctx.beginPath(); ctx.ellipse(g.head[0] + r * 0.35, g.head[1] + r * 0.1, r * 0.65, r * 1.0, 0, 0, 7); ctx.fill();
    // πρόσωπο, αυτιά, μαλλιά (σημεία σε τοπικές συντεταγμένες γύρω από το κέντρο του κεφαλιού)
    const H = g.hl, hw = g.head[3];
    const F = (l, f, u) => X(H[0] + l, H[1] + f, H[2] + u);
    const front = (p) => p[3] > hw + 0.25;
    [[-1.2, 0], [1.2, 0]].forEach(([l]) => { const e = F(l, -0.05, 0.05); if (e[3] > hw - 0.35) { ctx.fillStyle = outline; ctx.beginPath(); ctx.arc(e[0], e[1], r * 0.32 + 0.4, 0, 7); ctx.fill(); ctx.fillStyle = look.skin; ctx.beginPath(); ctx.arc(e[0], e[1], r * 0.32, 0, 7); ctx.fill(); } });
    const back = F(0, -0.8, 0.95), hr = look.style === 1 ? r * 0.9 : r * 0.93;
    ctx.fillStyle = look.style === 1 ? SC.shade(look.hair, 0.15) + 'aa' : look.hair;
    if (look.style !== 4) { ctx.beginPath(); ctx.arc(back[0], back[1], hr, 0, 7); ctx.fill(); }
    if (look.style === 2) { const n2 = F(0, -1.15, -1.6); ctx.strokeStyle = look.hair; ctx.lineCap = 'round'; ctx.lineWidth = r * 1.3; ctx.beginPath(); line(ctx, back, n2); ctx.stroke(); }
    if (look.style === 3) { ctx.beginPath(); ctx.arc(back[0], back[1] - r * 0.3, hr * 1.15, 0, 7); ctx.fill(); }
    if (look.style === 4) { const m1 = F(0, 0.9, 1.15), m2 = F(0, -1.2, 0.6); ctx.fillStyle = SC.shade(look.hair, 0.1) + '88'; ctx.beginPath(); ctx.arc(back[0], back[1], r * 0.9, 0, 7); ctx.fill(); ctx.strokeStyle = look.hair; ctx.lineCap = 'round'; ctx.lineWidth = r * 0.55; ctx.beginPath(); line(ctx, m1, F(0, 0, 1.55)); line(ctx, F(0, 0, 1.55), m2); ctx.stroke(); }
    ctx.lineCap = 'butt';
    if (r > 1.9) {
      const dot = (p, w, h, c) => { if (!front(p)) return; ctx.fillStyle = c; ctx.fillRect(p[0] - w / 2, p[1] - h / 2, w, h); };
      if (look.beard) { const bc = F(0, 0.95, -0.65); if (front(bc)) { ctx.fillStyle = SC.shade(look.hair, 0) + 'b0'; ctx.beginPath(); ctx.ellipse(bc[0], bc[1], r * 0.62, r * 0.42, 0, 0, 7); ctx.fill(); } }
      const u = Math.max(0.7, r * 0.22);
      dot(F(-0.45, 1.08, 0.22), u, u, '#140c0c'); dot(F(0.45, 1.08, 0.22), u, u, '#140c0c');
      dot(F(-0.45, 1.05, 0.58), u * 1.4, u * 0.5, SC.shade(look.hair, -0.2)); dot(F(0.45, 1.05, 0.58), u * 1.4, u * 0.5, SC.shade(look.hair, -0.2));
      dot(F(0, 1.3, -0.05), u * 0.8, u * 0.9, SC.shade(look.skin, -0.22));
      const open = o.rpose === 'cheer' || o.rpose === 'kneel' || o.rpose === 'fist' || o.rpose === 'plane';
      dot(F(0, 1.12, -0.55), u * (open ? 1.3 : 1.6), u * (open ? 1.2 : 0.5), open ? '#3a0d0d' : SC.shade(look.skin, -0.35));
    }
  }
  R.drawMan = drawMan;
  // προεπισκόπηση παίκτη (δημιουργία καριέρας)
  R.preview = (cv, o, m) => {
    const ctx = cv.getContext('2d'), w = cv.width, h = cv.height;
    const save = Object.assign({}, cam);
    const s = h / 21;
    Object.assign(cam, { vw: w, vh: h, F: s * CAMD, H: 26, x: PW / 2 });
    cam.HZ = h * 0.92 - 26 * s;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(w / 2, h * 0.92, s * 3, s * 0.7, 0, 0, 7); ctx.fill();
    drawMan(ctx, m, Object.assign({ x: PW / 2, y: PH, z: 0 }, o));
    Object.assign(cam, save);
  };
})(window.SC);
