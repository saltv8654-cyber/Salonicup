// SALONICUP ARCADE — HUD αγώνα σε DOM (καθαρό σε κάθε ανάλυση), τηλεοπτικό στυλ κινητού ποδοσφαίρου:
// σκορ πάνω αριστερά, σχηματισμός/μενού πάνω δεξιά, μίνι-χάρτης κάτω στη μέση, ονόματα κάτω από τους παίκτες, μπάρα γκολ με κάρτα
(function (SC) {
  const H = (SC.hud = {});
  let el = null, last = {}, mapCv = null, mapCtx = null, tags = [];
  const E = (s) => SC.esc(s);
  const logo = (t) => (t.logo ? `<img src="${E(t.logo)}" alt="">` : `<span class="ph">${E(SC.abbr(t.name))}</span>`);
  const POS = { gk: 'ΤΕΡ', def: 'ΑΜΥ', mid: 'ΜΕΣ', fwd: 'ΕΠΙ' };
  const short = (n) => { const s = SC.up(n || ''); const parts = s.split(' '); return (parts.length > 1 ? parts[parts.length - 1] : s).slice(0, 13); };

  H.show = (m) => {
    el = document.getElementById('hud');
    const [A, B] = m.teams;
    const lg = (m.o.home.league && m.o.home.league.logo) || '';
    const human = m.human !== null && !m.dual ? m.teams[m.human] : null;
    el.innerHTML = `
      <div class="fsb" id="hSb">
        <div class="ft">${E(SC.abbr(A.t.name))}</div>
        <div class="fs"><span id="hSa">0</span></div>
        <div class="fl">${lg ? `<img src="${E(lg)}" alt="">` : logo(A.t)}</div>
        <div class="fs"><span id="hSbb">0</span></div>
        <div class="ft">${E(SC.abbr(B.t.name))}</div>
        <div class="fclk" id="hClk">00:00</div>
      </div>
      <div class="fgoal" id="hGoal" hidden></div>
      ${human ? `<button class="ftac" id="hTac" type="button"><i>⟷</i><span id="hTacT"></span></button>` : ''}
      <div class="chant" id="hChant" hidden></div>
      <div class="fmap" id="hMapW"><canvas id="hMap"></canvas><div class="fnames"><span id="hN1"></span><span id="hN2"></span></div></div>
      <div class="ftag" id="hTag1" hidden></div><div class="ftag opp" id="hTag2" hidden></div>`;
    el.hidden = false; last = {};
    mapCv = document.getElementById('hMap'); mapCtx = mapCv.getContext('2d');
    tags = [document.getElementById('hTag1'), document.getElementById('hTag2')];
    const tb = document.getElementById('hTac');
    if (tb) tb.addEventListener('click', (e) => { e.stopPropagation(); if (SC.pauseGame) SC.pauseGame(); setTimeout(() => SC.UI.tactics && SC.UI.tactics(SC.match, SC.UI.pause), 30); });
    H.hasMap = true;
  };
  H.hide = () => { if (el) { el.hidden = true; el.innerHTML = ''; } H.hasMap = false; };

  const set = (id, v, pop) => {
    if (last[id] === v) return;
    last[id] = v;
    const n = document.getElementById(id);
    if (!n) return;
    n.textContent = v;
    if (pop) { n.classList.remove('pop'); void n.offsetWidth; n.classList.add('pop'); }
  };
  const vis = (id, on) => { const k = id + ':v'; if (last[k] === on) return; last[k] = on; const n = document.getElementById(id); if (n) n.hidden = !on; };

  // μίνι-χάρτης: δικοί σου = λευκοί κύκλοι, αντίπαλοι = σκούρα τρίγωνα, μπάλα = κίτρινος σταυρός, ο παίκτης σου = γαλάζιος
  function drawMap(m) {
    const { PW, PH } = SC.G, r = mapCv.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.round(r.width * dpr), Hh = Math.round(r.height * dpr);
    if (!W || !Hh) return;
    if (mapCv.width !== W || mapCv.height !== Hh) { mapCv.width = W; mapCv.height = Hh; }
    const x = mapCtx, k = dpr, px = (v) => (v / PW) * W, py = (v) => (v / PH) * Hh;
    x.clearRect(0, 0, W, Hh);
    x.fillStyle = 'rgba(40,70,35,0.55)'; x.fillRect(0, 0, W, Hh);
    x.strokeStyle = 'rgba(255,255,255,0.55)'; x.lineWidth = 1 * k; x.strokeRect(0.5 * k, 0.5 * k, W - k, Hh - k);
    x.beginPath(); x.moveTo(W / 2, 0); x.lineTo(W / 2, Hh); x.stroke();
    x.beginPath(); x.arc(W / 2, Hh / 2, Hh * 0.16, 0, 7); x.stroke();
    [[0, 1], [PW, -1]].forEach(([gx, d]) => { x.strokeRect(px(gx) - (d < 0 ? px(80) : 0), py(SC.G.CY - 85), px(80), py(170)); });
    const me = m.human !== null && !m.dual ? m.teams[m.human] : m.teams[0];
    m.all().forEach((p) => {
      if (p.offField) return;
      const X = px(p.x), Y = py(p.y), s = 3.2 * k;
      if (p.team === me) { x.fillStyle = p === m.ctrl ? '#3ee6d4' : '#ffffff'; x.beginPath(); x.arc(X, Y, s, 0, 7); x.fill(); x.strokeStyle = 'rgba(0,0,0,0.5)'; x.lineWidth = 0.8 * k; x.stroke(); }
      else { x.fillStyle = '#1b1f2a'; x.strokeStyle = 'rgba(255,255,255,0.85)'; x.lineWidth = 0.9 * k; x.beginPath(); x.moveTo(X, Y - s * 1.15); x.lineTo(X + s, Y + s * 0.8); x.lineTo(X - s, Y + s * 0.8); x.closePath(); x.fill(); x.stroke(); }
    });
    const b = m.ball, bx = px(b.x), by = py(b.y), c = 4 * k;
    x.strokeStyle = '#ffd23f'; x.lineWidth = 2 * k; x.beginPath(); x.moveTo(bx - c, by); x.lineTo(bx + c, by); x.moveTo(bx, by - c); x.lineTo(bx, by + c); x.stroke();
  }

  // ονόματα κάτω από τα πόδια (ο παίκτης σου + ο αντίπαλος με τη μπάλα) — μόνο στο 3D (θέση από την κάμερα)
  function placeTags(m) {
    const gl = SC.settings.gfx === '3d' && SC.GL && SC.GL.ok && SC.GL.project;
    const list = [];
    if (gl && m.state !== 'goal' && !m.camMode) {
      if (m.ctrl && m.human !== null) list.push([m.ctrl, true]);
      const o = m.ball.owner;
      if (o && o !== m.ctrl) list.push([o, false]);
    }
    const sx = innerWidth / (SC.VW || 1), sy = innerHeight / (SC.VH || 1);
    tags.forEach((t, i) => {
      const e = list[i];
      if (!e) { if (!t.hidden) t.hidden = true; return; }
      const [p, mine] = e, pr = SC.GL.project(p.x, p.y + 4, 0, SC.VW, SC.VH);
      const txt = short(p.name), key = txt + (mine ? 1 : 0) + Math.round((p.stam || 1) * 10);
      if (t._k !== key) { t._k = key; t.classList.toggle('opp', !mine); t.innerHTML = (mine ? `<i class="st"><b style="width:${Math.round((p.stam || 1) * 100)}%"></b></i>` : '') + E(txt); }
      t.style.transform = `translate(${Math.round(pr[0] * sx)}px, ${Math.round(pr[1] * sy)}px) translate(-50%, 2px)`;
      if (t.hidden) t.hidden = false;
    });
  }

  // μπάρα γκολ (αντί για το σκορ για λίγα δευτερόλεπτα) με κάρτα του σκόρερ
  function goalBar(m) {
    const g = m.lastGoal, on = !!(g && m.t - g.t < 6 && !m.demo);
    vis('hGoal', on); vis('hSb', !on);
    if (!on) return;
    const key = 'g' + g.t;
    if (last.goal === key) return; last.goal = key;
    const p = g.p, T = g.T, ovr = p && p.attrs && SC.ovr ? SC.ovr(p.attrs, p.role) : null;
    document.getElementById('hGoal').innerHTML = `
      <div class="gb"><div class="gt">${E(SC.abbr(T.t.name))}</div><div class="gw">${g.own ? 'ΑΥΤΟΓΚΟΛ' : 'ΓΚΟΛ'}</div></div>
      <div class="gs"><b>${g.min}'</b><span>${E(p ? short(p.name) : '—')}</span></div>
      ${p ? `<div class="gc"><em>${ovr != null ? ovr : ''}</em><small>${POS[p.pos] || ''}</small><div class="gn">${p.num != null ? E(p.num) : ''}</div><span>${E(short(p.name))}</span><i>${logo(T.t)}</i></div>` : ''}`;
  }

  H.update = (m) => {
    if (!el || el.hidden) return;
    set('hSa', String(m.teams[0].score), true);
    set('hSbb', String(m.teams[1].score), true);
    // ρολόι αγώνα σε λεπτά:δευτερόλεπτα (τηλεοπτικό)
    const tot = m.minute(), sec = Math.floor(((m.clock || 0) / (m.halfLen || 1)) * 30 * 60) % 60;
    set('hClk', String(tot).padStart(2, '0') + ':' + String(sec).padStart(2, '0'));
    const ch = m.chant && m.state === 'play';
    vis('hChant', !!ch);
    if (ch) set('hChant', '♫ ' + m.chant.name);
    const hu = m.human !== null && !m.dual ? m.teams[m.human] : null;
    if (hu && hu.tac) set('hTacT', hu.tac.form + ' ' + SC.TACTICS.STYLES[hu.tac.style].n);
    goalBar(m);
    // μίνι-χάρτης (κάτω στη μέση) και ονόματα
    const showMap = innerWidth >= 600 && innerWidth > innerHeight;
    vis('hMapW', showMap); H.hasMap = showMap;
    if (showMap) {
      drawMap(m);
      const o = m.ball.owner;
      set('hN1', m.ctrl ? short(m.ctrl.name) : '');
      set('hN2', o && o !== m.ctrl ? short(o.name) : '');
    }
    placeTags(m);
  };
})(window.SC);
