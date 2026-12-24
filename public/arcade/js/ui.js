// SALONICUP ARCADE — μενού και οθόνες (ελληνικά)
(function (SC) {
  const $ = (s) => document.querySelector(s);
  const E = SC.esc;
  const scr = () => $('#screen');
  const UI = (SC.ui = {});

  const stars = (r) => { const n = SC.clamp(Math.round(((r - 55) / 35) * 4) + 1, 1, 5); return '<span class="stars" aria-label="Δύναμη ' + n + ' από 5">' + '★'.repeat(n) + '<i>' + '★'.repeat(5 - n) + '</i></span>'; };
  const kitCss = (t) => { const k = SC.baseKit(t); if (k.pat === 'stripes') return `repeating-linear-gradient(90deg,${k.shirt} 0 6px,${k.second} 6px 10px)`; if (k.pat === 'halves') return `linear-gradient(90deg,${k.shirt} 50%,${k.second} 50%)`; return k.shirt; };
  const logo = (t, cls = '') => t.logo ? `<img class="lg ${cls}" src="${E(t.logo)}" alt="" loading="lazy">` : `<span class="lg ph ${cls}">${E(SC.abbr(t.name))}</span>`;
  const btn = (id, label, cls = '') => `<button class="btn ${cls}" data-a="${id}">${label}</button>`;

  function show(html, onClick) {
    const s = scr();
    s.innerHTML = `<div class="wrap">${html}</div>`;
    s.hidden = false; s.scrollTop = 0;
    s.classList.toggle('ov', !!(SC.match && !SC.match.demo));
    s.onclick = (e) => {
      const b = e.target.closest('[data-a]');
      if (!b) return;
      SC.sfx.init();
      if (b.dataset.a === 'back') SC.sfx.back(); else SC.sfx.blip();
      onClick && onClick(b.dataset.a, b);
    };
    const f = s.querySelector('.btn, .card'); f && f.focus({ preventScroll: true });
  }
  UI.hide = () => { scr().hidden = true; scr().innerHTML = ''; };
  const header = (title, back = true) => `<header class="hd">${back ? '<button class="btn sm" data-a="back">◄ ΠΙΣΩ</button>' : ''}<h2>${title}</h2></header>`;

  // ---------- Αρχική ----------
  UI.home = () => {
    SC.startDemo();
    const career = SC.store.get('career', null), cup = SC.store.get('cup', null), pro = SC.career.load();
    show(`
      <div class="title">
        <img class="brand" src="logos/salonicup.png" alt="SALONICUP">
        <h1>SALONICUP<br><span>ARCADE</span></h1>
        <p class="blink">PRESS START</p>
      </div>
      <nav class="menu">
        ${pro ? btn('contPro', '► CONTINUE CAREER: ' + E(SC.up(pro.prof.name)), 'hot') : ''}
        ${career ? btn('contLeague', '► CONTINUE CHAMPIONSHIP', 'hot') : ''}
        ${cup && !cup.done ? btn('contCup', '► CONTINUE CUP', 'hot') : ''}
        ${btn('pro', pro ? 'NEW CAREER' : 'CAREER')}
        ${btn('league', 'CHAMPIONSHIP')}
        ${btn('quick', 'QUICK MATCH')}
        ${btn('online', 'ONLINE 1 VS 1')}
        ${btn('cup', 'CUP')}
        ${btn('controls', 'CONTROLS')}
        ${btn('settings', 'SETTINGS')}
      </nav>
      <p class="foot">TEAMS, LOGOS, KITS & PLAYERS FROM THE SALONICUP APP · SEASON 2026-27</p>`, (a) => {
      if (a === 'pro') return pro ? UI.confirm('ΝΕΑ ΚΑΡΙΕΡΑ; Η ΤΩΡΙΝΗ ΘΑ ΣΒΗΣΤΕΙ.', () => { SC.career.del(); UI.proCreate(); }, UI.home) : UI.proCreate();
      if (a === 'contPro') return UI.proHub();
      if (a === 'league') UI.pickLeague('league');
      if (a === 'quick') UI.pickLeague('quick');
      if (a === 'online') UI.online();
      if (a === 'cup') UI.cupPool();
      if (a === 'controls') UI.controls();
      if (a === 'settings') UI.settings();
      if (a === 'contLeague') UI.leagueHub();
      if (a === 'contCup') UI.cupHub();
    });
  };

  // ---------- Επιλογή διοργάνωσης ----------
  UI.pickLeague = (mode) => {
    const title = mode === 'league' ? 'ΔΙΑΛΕΞΕ ΠΡΩΤΑΘΛΗΜΑ' : 'ΔΙΑΛΕΞΕ ΔΙΟΡΓΑΝΩΣΗ';
    show(header(title) + `<div class="grid lgrid">${SC.leagues.map((L) => `
      <button class="card league" data-a="L:${E(L.id)}">
        <img class="llogo" src="${E(L.logo)}" alt="">
        <b>${E(SC.up(L.name))}</b><small>${L.teams.length} ΟΜΑΔΕΣ</small>
      </button>`).join('')}</div>`, (a) => {
      if (a === 'back') return UI.home();
      const id = a.slice(2);
      if (mode === 'league') UI.pickTeam({ leagueId: id, title: 'ΔΙΑΛΕΞΕ ΤΗΝ ΟΜΑΔΑ ΣΟΥ', back: () => UI.pickLeague(mode), onPick: (t) => { SC.store.set('career', SC.newLeague(id, t.id)); UI.leagueHub(); } });
      else UI.pickTeam({ leagueId: id, title: 'ΔΙΑΛΕΞΕ ΤΗΝ ΟΜΑΔΑ ΣΟΥ', back: () => UI.pickLeague(mode), onPick: (me) => UI.pickTeam({ leagueId: id, tabs: true, exclude: me.id, title: 'ΔΙΑΛΕΞΕ ΑΝΤΙΠΑΛΟ', back: () => UI.pickLeague(mode), onPick: (op) => UI.preMatch(me, op, 0, { onDone: () => UI.home(), back: () => UI.home() }) }) });
    });
  };

  // ---------- Επιλογή ομάδας ----------
  UI.pickTeam = (o) => {
    let lid = o.leagueId;
    const render = () => {
      const L = SC.leagues.find((l) => l.id === lid);
      const tabs = o.tabs ? `<div class="tabs scroll">${SC.leagues.map((l) => `<button class="tab ${l.id === lid ? 'on' : ''}" data-a="T:${E(l.id)}">${E(SC.up(l.name))}</button>`).join('')}</div>` : '';
      show(header(o.title) + tabs + `<div class="grid tgrid">${L.teams.filter((t) => t.id !== o.exclude).map((t) => `
        <button class="card team" data-a="P:${E(t.id)}">
          ${logo(t)}
          <span class="kit" style="background:${kitCss(t)}"></span>
          <b>${E(SC.up(t.name))}</b>
          ${stars(t.r)}
        </button>`).join('')}</div>`, (a) => {
        if (a === 'back') return o.back();
        if (a.startsWith('T:')) { lid = a.slice(2); return render(); }
        if (a.startsWith('P:')) o.onPick(SC.team(a.slice(2)));
      });
    };
    render();
  };

  // ---------- Πριν τον αγώνα ----------
  UI.preMatch = (home, away, human, o) => {
    const teams = [home, away];
    const proFor = (i) => (o.pro && o.pro.side === i ? o.pro : null);
    const squads = teams.map((t, i) => SC.squad(t, proFor(i)));
    let sel = null, msg = '';
    const ROLE = ['ΤΕΡ', 'ΑΜΥ', 'ΑΜΥ', 'ΕΠΙ', 'ΕΠΙ'];
    const render = () => {
      const side = (t, si) => {
        const me = human === si, list = squads[si];
        const rk = (i) => (i === 0 ? 'gk' : i < 3 ? 'def' : 'fwd');
        const ov = (p, i) => { const r = rk(Math.min(i, 4)); return SC.ovr(SC.fullAttrs(SC.playerAttrs(t, p, r), r, t.id + '|' + p.name), r); };
        const teamOvr = Math.round(list.slice(0, 5).reduce((n, p, i) => n + ov(p, i), 0) / 5);
        const row = (p, i) => me
          ? `<button class="lu ${p.pro ? 'pro' : ''} ${sel === i ? 'sel' : ''}" data-a="L:${i}"><span>${i < 5 ? ROLE[i] : 'ΠΑΓ'}</span>${p.num != null ? E(p.num) : ''} ${E(SC.up(p.name))}${p.goals ? `<small>${p.goals}Γ ${p.ast || 0}Α</small>` : '<small></small>'}<em class="po">${ov(p, i)}</em></button>`
          : `<li class="${p.pro ? 'pro' : ''}"><span>${i < 5 ? ROLE[i] : 'ΠΑΓ'}</span>${p.num != null ? E(p.num) : ''} ${E(SC.up(p.name))}<em class="po">${ov(p, i)}</em></li>`;
        // κάρτα παίκτη: συνολικός βαθμός και αναλυτικά χαρακτηριστικά ανά ομάδα (τερματοφύλακας: μόνο τα δικά του + βασικά)
        const card = me && sel !== null && list[sel] ? (() => { const r = rk(Math.min(sel, 4)), a = SC.fullAttrs(SC.playerAttrs(t, list[sel], r), r, t.id + '|' + list[sel].name);
          const groups = SC.ATTRX.filter(([g]) => (r === 'gk') === (g === 'ΤΕΡΜΑΤΟΦΥΛΑΚΑΣ') || g === 'ΣΩΜΑΤΙΚΑ');
          return `<div class="pattr"><b>${E(SC.up(list[sel].name))} · ${SC.ovr(a, r)}</b>${groups.map(([g, ks]) => `<small>${g}</small>` + ks.map(([k, l]) => `<span>${l.slice(0, 5)}<i style="width:${a[k]}%"></i><em>${a[k]}</em></span>`).join('')).join('')}</div>`; })() : '';
        return `
        <div class="side">
          ${logo(t, 'big')}
          <h3>${E(SC.up(t.name))}</h3>
          <small>${E(SC.up(t.league.name))}</small>
          ${stars(t.r)}
          <div class="tovr"><b>${teamOvr}</b><small>ΣΥΝΟΛΟ ΠΕΝΤΑΔΑΣ</small></div>
          ${me ? '<em class="you">ΕΣΥ</em>' : '<em class="cpu">CPU</em>'}
          ${(() => { const c = me ? SC.TACTICS.mine() : SC.TACTICS.cpu(t), nm = SC.TACTICS.STYLES[c.style].n; return me ? `<div class="chips tacpre">${btn('tf', 'ΣΧΗΜΑ ' + c.form)}${btn('ts', nm)}</div>` : `<p class="tacline">${c.form} · ${nm}</p>`; })()}
          ${card}
          ${me ? `<h4 class="luh">ΑΡΧΙΚΗ ΠΕΝΤΑΔΑ</h4><div class="lus">${list.slice(0, 5).map(row).join('')}</div>${list.length > 5 ? `<h4 class="luh">ΠΑΓΚΟΣ</h4><div class="lus">${list.slice(5).map((p, k) => row(p, k + 5)).join('')}</div>` : ''}`
            : `<ol class="lineup">${list.slice(0, 5).map(row).join('')}</ol>`}
        </div>`;
      };
      show(header(o.title || 'ΑΓΩΝΑΣ', true) + `
        <div class="vs">${side(home, 0)}<div class="vsx">VS</div>${side(away, 1)}</div>
        <p class="note">${msg || (human !== null && human !== undefined ? 'Πάτα έναν παίκτη και μετά έναν άλλον για να αλλάξουν θέση (ή να μπει από τον πάγκο). Η πεντάδα σου αποθηκεύεται.' : '')}</p>
        ${o.pro ? '<p class="note">ΚΑΡΙΕΡΑ: ελέγχεις μόνο τον δικό σου παίκτη. Στην επίθεση το κουμπί «ΖΗΤΑ ΠΑΣΑ» ζητάει τη μπάλα.</p>' : ''}
        <nav class="menu row">${btn('go', '► ΕΝΑΡΞΗ', 'hot')}${o.sim ? btn('sim', 'ΠΡΟΣΟΜΟΙΩΣΗ') : ''}</nav>`, (a) => {
        if (a === 'back') return o.back();
        if (a === 'sim') return o.sim();
        if (a === 'tf' || a === 'ts') {
          // αλλαγή σχηματισμού / στυλ πριν τον αγώνα (αποθηκεύεται για τους επόμενους)
          const c = SC.TACTICS.mine(), F = Object.keys(SC.TACTICS.FORMS), S = Object.keys(SC.TACTICS.STYLES);
          if (a === 'tf') c.form = F[(F.indexOf(c.form) + 1) % F.length]; else c.style = S[(S.indexOf(c.style) + 1) % S.length];
          SC.settings.tac = c; SC.saveSettings(); SC.sfx.blip(); return render();
        }
        if (a.startsWith('L:')) {
          const i = +a.slice(2), list = squads[human];
          if (sel === null) { sel = i; msg = ''; return render(); }
          const j = sel; sel = null;
          if (i !== j) {
            const pi = list[i], pj = list[j];
            if ((pi.pro && j >= 5) || (pj.pro && i >= 5)) msg = 'Ο ΔΙΚΟΣ ΣΟΥ ΠΑΙΚΤΗΣ ΠΑΙΖΕΙ ΠΑΝΤΑ.';
            else { list[i] = pj; list[j] = pi; SC.saveSquad(teams[human], list, proFor(human)); msg = ''; }
          }
          return render();
        }
        if (a === 'go') SC.play({ home, away, human, cup: o.cup, pro: o.pro, squads, onDone: o.onDone });
      });
    };
    render();
  };

  // ---------- Αλλαγές μέσα στον αγώνα ----------
  UI.tactics = (m, back) => {
    const T = m.teams[m.human], TC = SC.TACTICS;
    const render = () => {
      const f = TC.FORMS[T.tac.form];
      const dots = [[0.04, 0.5, 'gk']].concat(f).map(([x, y, r]) => `<i class="d ${r}" style="left:${x * 100}%;top:${y * 100}%"></i>`).join('');
      show(`<h2 class="big">ΤΑΚΤΙΚΗ</h2><p class="sub">${E(SC.up(T.t.name))} · ${T.tac.form} · ${TC.STYLES[T.tac.style].n}</p>
      <div class="tac">
        <div class="panel"><h4>ΣΧΗΜΑΤΙΣΜΟΣ</h4><div class="minipitch">${dots}</div><div class="chips">${Object.keys(TC.FORMS).map((k) => btn('f:' + k, k, k === T.tac.form ? 'hot' : '')).join('')}</div></div>
        <div class="panel"><h4>ΣΤΥΛ ΠΑΙΧΝΙΔΙΟΥ</h4><div class="chips col">${Object.entries(TC.STYLES).map(([k, v]) => btn('s:' + k, v.n, k === T.tac.style ? 'hot' : '')).join('')}</div></div>
      </div>
      <nav class="menu row">${btn('done', '► ΕΠΙΣΤΡΟΦΗ', 'hot')}</nav>`, (a) => {
        if (a === 'done') return back();
        const form = a.startsWith('f:') ? a.slice(2) : T.tac.form, style = a.startsWith('s:') ? a.slice(2) : T.tac.style;
        m.setTactic(T, form, style); T.style0 = style;
        SC.settings.tac = { form, style }; SC.saveSettings(); SC.sfx.blip();
        render();
      });
    };
    render();
  };

  UI.subs = (m, back) => {
    const T = m.teams[m.human];
    let sel = null, msg = '';
    const ROLE = ['ΤΕΡ', 'ΑΜΥ', 'ΑΜΥ', 'ΕΠΙ', 'ΕΠΙ'], POS = { gk: 'ΤΕΡ', def: 'ΑΜΥ', mid: 'ΜΕΣ', fwd: 'ΕΠΙ' };
    const fit = (f) => `<div class="fit"><i style="width:${Math.round(f * 100)}%;background:${f > 0.7 ? '#20c060' : f > 0.45 ? '#ffd23f' : '#ff3b3b'}"></i></div>`;
    const render = () => show(`<h2 class="big">ΑΛΛΑΓΕΣ</h2><p class="sub">${T.subs} / 5 ΑΛΛΑΓΕΣ · ΔΙΑΛΕΞΕ ΠΑΙΚΤΗ ΣΤΟ ΓΗΠΕΔΟ ΚΑΙ ΜΕΤΑ ΑΠΟ ΤΟΝ ΠΑΓΚΟ</p>
      <div class="subs">
        <div class="panel"><h4>ΣΤΟ ΓΗΠΕΔΟ</h4>${T.players.map((p, i) => `<button class="lu ${p.isPro ? 'pro' : ''} ${sel === i ? 'sel' : ''}" data-a="F:${i}" ${p.isPro ? 'disabled' : ''}><span>${POS[p.pos] || ROLE[i]}</span>${p.num != null ? E(p.num) : ''} ${E(SC.up(p.name))}${fit(p.fit)}</button>`).join('')}</div>
        <div class="panel"><h4>ΠΑΓΚΟΣ</h4>${T.bench.length ? T.bench.map((b, i) => `<button class="lu" data-a="B:${i}"><span>ΠΑΓ</span>${b.num != null ? E(b.num) : ''} ${E(SC.up(b.name))}${fit(b.fit)}</button>`).join('') : '<p class="note">Δεν υπάρχουν αναπληρωματικοί.</p>'}</div>
      </div>
      ${msg ? `<p class="note">${msg}</p>` : ''}
      <nav class="menu row">${btn('done', '► ΕΠΙΣΤΡΟΦΗ', 'hot')}</nav>`, (a) => {
      if (a === 'done') return back();
      if (a.startsWith('F:')) { sel = +a.slice(2); msg = ''; return render(); }
      if (a.startsWith('B:')) {
        if (sel === null) { msg = 'ΔΙΑΛΕΞΕ ΠΡΩΤΑ ΠΟΙΟΣ ΒΓΑΙΝΕΙ.'; return render(); }
        if (T.subs >= 5) { msg = 'ΕΧΕΙΣ ΚΑΝΕΙ ΟΛΕΣ ΤΙΣ ΑΛΛΑΓΕΣ.'; return render(); }
        m.substitute(T, sel, +a.slice(2)); sel = null; SC.sfx.whistle(1); return render();
      }
    });
    render();
  };

  // ---------- Ημίχρονο / τέλος ----------
  const statsTable = (s) => `
    <div class="score">
      <div>${logo(s.home)}<b>${E(SC.up(s.home.name))}</b></div>
      <strong>${s.ga} - ${s.gb}</strong>
      <div>${logo(s.away)}<b>${E(SC.up(s.away.name))}</b></div>
    </div>
    <div class="scorers">${[0, 1].map((i) => `<ul>${s.scorers[i].map((g) => `<li class="${g.pro ? 'pro' : ''}">● ${E(SC.up(g.name))}${g.own ? ' (ΑΥΤ.)' : ''} ${g.min}'${g.assist ? ' <small>(' + E(SC.up(g.assist)) + ')</small>' : ''}</li>`).join('')}</ul>`).join('')}</div>
    <table class="stats">${s.rows.map(([k, a, b]) => {
      const na = parseFloat(a) || 0, nb = parseFloat(b) || 0, t = na + nb || 1;
      return `<tr><td>${E(a)}</td><td><span>${k}</span><div class="bar"><i style="width:${(na / t) * 100}%"></i><u style="width:${(nb / t) * 100}%"></u></div></td><td>${E(b)}</td></tr>`;
    }).join('')}</table>`;

  UI.halftime = (m) => {
    SC.input.showTouch(false); $('#pauseBtn').hidden = true;
    show(`<h2 class="big">ΗΜΙΧΡΟΝΟ</h2>` + statsTable(m.summary()) + `<nav class="menu row">${btn('go', '► Β΄ ΗΜΙΧΡΟΝΟ', 'hot')}${m.teams[m.human] && !m.dual ? btn('tac', 'ΤΑΚΤΙΚΗ') : ''}${m.teams[m.human] && m.teams[m.human].bench.length ? btn('subs', 'ΑΛΛΑΓΕΣ') : ''}${btn('quit', 'ΕΓΚΑΤΑΛΕΙΨΗ')}</nav>`, (a) => {
      if (a === 'subs') return UI.subs(m, () => UI.halftime(m));
      if (a === 'tac') return UI.tactics(m, () => UI.halftime(m));
      if (a === 'go') { UI.hide(); SC.input.showTouch(true); $('#pauseBtn').hidden = false; m.secondHalf(); }
      if (a === 'quit') SC.quitMatch();
    });
  };

  UI.fulltime = (m, ctx) => {
    SC.input.showTouch(false); $('#pauseBtn').hidden = true;
    const s = m.summary();
    const my = ctx.human === 0 ? s.ga - s.gb : s.gb - s.ga;
    let pens = null;
    if (ctx.cup && s.ga === s.gb) pens = SC.simPens(s.home.id, s.away.id);
    const res = { ga: s.ga, gb: s.gb, pens, pro: s.pro, sa: s.scorers[0].filter((g) => !g.own).map((g) => g.name), sb: s.scorers[1].filter((g) => !g.own).map((g) => g.name) };
    let proHtml = '';
    if (s.pro) {
      const r = SC.career.rate(s.pro);
      proHtml = `<div class="panel prorate"><h4>Η ΑΠΟΔΟΣΗ ΣΟΥ</h4><div class="rate ${r >= 7.5 ? 'hi' : r < 6 ? 'lo' : ''}">${r.toFixed(1)}</div><p>ΓΚΟΛ ${s.pro.g} · ΑΣΙΣΤ ${s.pro.a} · ΣΟΥΤ ${s.pro.sh} · ΠΑΣΕΣ ${s.pro.po}/${s.pro.pa} · ΚΛΕΨΙΜΑΤΑ ${s.pro.tk} · ΚΟΛΠΑ ${s.pro.tr}</p></div>`;
    }
    let verdict = my > 0 ? 'ΝΙΚΗ!' : my < 0 ? 'ΗΤΤΑ' : 'ΙΣΟΠΑΛΙΑ';
    let penHtml = '';
    if (pens) {
      const pa = pens[0].filter(Boolean).length, pb = pens[1].filter(Boolean).length;
      const iWin = ctx.human === 0 ? pa > pb : pb > pa;
      verdict = iWin ? 'ΝΙΚΗ ΣΤΑ ΠΕΝΑΛΤΙ!' : 'ΗΤΤΑ ΣΤΑ ΠΕΝΑΛΤΙ';
      penHtml = `<div class="pens"><h3>ΠΕΝΑΛΤΙ 5-5</h3>${[0, 1].map((i) => `<div class="prow"><b>${E(SC.abbr((i ? s.away : s.home).name))}</b>${pens[i].map((k, j) => `<i class="pk ${k ? 'ok' : 'no'}" style="animation-delay:${(j * 2 + i) * 0.35}s"></i>`).join('')}<em>${i ? pb : pa}</em></div>`).join('')}</div>`;
      res.win = iWin;
    } else res.win = my > 0;
    (res.win ? SC.sfx.win : my < 0 || pens ? SC.sfx.lose : SC.sfx.blip)();
    show(`<h2 class="big ${res.win ? 'win' : ''}">${verdict}</h2><p class="sub">ΤΕΛΙΚΟ ΣΦΥΡΙΓΜΑ</p>` + proHtml + statsTable(s) + penHtml + `<nav class="menu row">${btn('ok', '► ΣΥΝΕΧΕΙΑ', 'hot')}</nav>`, (a) => {
      if (a === 'ok') { SC.endMatch(); ctx.onDone && ctx.onDone(res); }
    });
  };

  UI.pause = () => {
    show(`<h2 class="big">ΠΑΥΣΗ</h2><nav class="menu">${btn('go', '► ΣΥΝΕΧΕΙΑ', 'hot')}${SC.match && SC.match.teams[SC.match.human] && !SC.match.dual ? btn('tac', 'ΤΑΚΤΙΚΗ') : ''}${SC.match && SC.match.teams[SC.match.human] && SC.match.teams[SC.match.human].bench.length ? btn('subs', 'ΑΛΛΑΓΕΣ') : ''}${SC.settings.gfx === '3d' ? btn('cam', 'ΚΑΜΕΡΑ: ' + ({ tv: 'ΤΗΛΕΟΠΤΙΚΗ', wide: 'ΠΛΑΤΙΑ', dyn: 'ΔΥΝΑΜΙΚΗ' }[SC.settings.cam] || 'ΤΗΛΕΟΠΤΙΚΗ')) : ''}${btn('snd', 'ΗΧΟΣ: ' + (SC.settings.sound ? 'ΝΑΙ' : 'ΟΧΙ'))}${btn('quit', 'ΕΓΚΑΤΑΛΕΙΨΗ ΑΓΩΝΑ')}</nav>`, (a) => {
      if (a === 'go') SC.resume();
      if (a === 'subs') return UI.subs(SC.match, UI.pause);
      if (a === 'tac') return UI.tactics(SC.match, UI.pause);
      if (a === 'cam') { const L = ['tv', 'wide', 'dyn']; SC.settings.cam = L[(L.indexOf(SC.settings.cam) + 1) % 3]; SC.saveSettings(); UI.pause(); }
      if (a === 'snd') { SC.settings.sound = !SC.settings.sound; SC.saveSettings(); if (!SC.settings.sound) SC.sfx.crowd(false); else SC.sfx.crowd(true); UI.pause(); }
      if (a === 'quit') SC.quitMatch();
    });
  };

  // ---------- Πρωτάθλημα ----------
  const tableHtml = (ids, results, my) => `
    <div class="scroll"><table class="tbl"><thead><tr><th>#</th><th class="l">ΟΜΑΔΑ</th><th>Α</th><th>Ν</th><th>Ι</th><th>Η</th><th>ΓΚΟΛ</th><th>ΔΤ</th><th>Β</th></tr></thead><tbody>
    ${SC.table(ids, results).map((r, i) => { const t = SC.team(r.id); return `<tr class="${r.id === my ? 'me' : ''}"><td>${i + 1}</td><td class="l">${logo(t, 'xs')}${E(SC.up(t.name))}</td><td>${r.p}</td><td>${r.w}</td><td>${r.d}</td><td>${r.l}</td><td>${r.gf}:${r.ga}</td><td>${r.gf - r.ga > 0 ? '+' : ''}${r.gf - r.ga}</td><td><b>${r.pts}</b></td></tr>`; }).join('')}
    </tbody></table></div>`;
  const scorersHtml = (rounds, my, proName) => {
    const top = SC.topScorers(rounds);
    if (!top.length) return '';
    return `<div class="panel"><h4>ΣΚΟΡΕΡ</h4><ol class="tops">${top.map((e) => { const t = SC.team(e.team); return `<li class="${e.team === my ? 'me' : ''} ${proName && e.name === proName ? 'pro' : ''}">${logo(t, 'xs')}<span>${E(SC.up(e.name))}</span><small>${E(SC.up(t.name))}</small><b>${e.g}</b></li>`; }).join('')}</ol></div>`;
  };
  const resLine = (m, my) => { const a = SC.team(m.a), b = SC.team(m.b); return `<li class="${m.a === my || m.b === my ? 'me' : ''}"><span>${E(SC.up(a.name))}</span><b>${m.ga ?? '-'} : ${m.gb ?? '-'}</b><span>${E(SC.up(b.name))}</span></li>`; };

  UI.leagueHub = () => {
    const c = SC.store.get('career', null);
    if (!c) return UI.home();
    const L = SC.leagues.find((l) => l.id === c.leagueId);
    const me = SC.team(c.my);
    if (!L || !me) { SC.store.del('career'); return UI.home(); }
    const done = c.round >= c.rounds.length;
    const fx = SC.myFixture(c);
    const last = c.round > 0 ? c.rounds[c.round - 1] : null;
    const tab = SC.table(c.ids, c.rounds);
    const pos = tab.findIndex((r) => r.id === c.my) + 1;
    let top = '';
    if (done) {
      top = `<div class="panel champ"><h3>${pos === 1 ? '★ ΠΡΩΤΑΘΛΗΤΗΣ!' : 'ΤΕΛΟΣ ΣΕΖΟΝ'}</h3><p>${E(SC.up(me.name))} — ${pos}η ΘΕΣΗ, ${tab[pos - 1].pts} ΒΑΘΜΟΙ</p><nav class="menu row">${btn('new', 'ΝΕΟ ΠΡΩΤΑΘΛΗΜΑ', 'hot')}</nav></div>`;
    } else if (fx) {
      const h = SC.team(fx.a), a = SC.team(fx.b);
      top = `<div class="panel fix"><small>ΑΓΩΝΙΣΤΙΚΗ ${c.round + 1} / ${c.rounds.length}</small>
        <div class="score">${'<div>' + logo(h) + '<b>' + E(SC.up(h.name)) + '</b></div>'}<strong>VS</strong>${'<div>' + logo(a) + '<b>' + E(SC.up(a.name)) + '</b></div>'}</div>
        <nav class="menu row">${btn('play', '► ΠΑΙΞΕ', 'hot')}${btn('sim', 'ΠΡΟΣΟΜΟΙΩΣΗ')}</nav></div>`;
    } else {
      top = `<div class="panel fix"><small>ΑΓΩΝΙΣΤΙΚΗ ${c.round + 1}</small><p>ΡΕΠΟ ΓΙΑ ΤΗΝ ΟΜΑΔΑ ΣΟΥ</p><nav class="menu row">${btn('rest', '► ΕΠΟΜΕΝΗ')}</nav></div>`;
    }
    show(header(`<img class="hlogo" src="${E(L.logo)}" alt="">${E(SC.up(L.name))}`) + `
      <div class="hub">
        <div>${top}${last ? `<div class="panel"><h4>ΑΠΟΤΕΛΕΣΜΑΤΑ ΑΓΩΝΙΣΤΙΚΗΣ ${c.round}</h4><ul class="res">${last.map((m) => resLine(m, c.my)).join('')}</ul></div>` : ''}</div>
        <div class="panel"><h4>ΒΑΘΜΟΛΟΓΙΑ</h4>${tableHtml(c.ids, c.rounds, c.my)}</div>
      </div>
      ${scorersHtml(c.rounds, c.my)}
      <nav class="menu row">${btn('quitc', 'ΔΙΑΓΡΑΦΗ ΣΕΖΟΝ', 'sm')}</nav>`, (a) => {
      if (a === 'back') return UI.home();
      if (a === 'new') { SC.store.del('career'); return UI.pickLeague('league'); }
      if (a === 'quitc') return UI.confirm('ΔΙΑΓΡΑΦΗ ΤΗΣ ΣΕΖΟΝ;', () => { SC.store.del('career'); UI.home(); }, UI.leagueHub);
      if (a === 'rest') { SC.finishRound(c); SC.store.set('career', c); return UI.leagueHub(); }
      if (a === 'sim') { const s = SC.simScore(fx.a, fx.b); fx.ga = s[0]; fx.gb = s[1]; SC.finishRound(c); SC.store.set('career', c); return UI.leagueHub(); }
      if (a === 'play') {
        const human = fx.a === c.my ? 0 : 1;
        UI.preMatch(SC.team(fx.a), SC.team(fx.b), human, {
          title: 'ΑΓΩΝΙΣΤΙΚΗ ' + (c.round + 1), back: UI.leagueHub,
          onDone: (r) => { fx.ga = r.ga; fx.gb = r.gb; fx.sa = r.sa; fx.sb = r.sb; SC.finishRound(c); SC.store.set('career', c); UI.leagueHub(); },
        });
      }
    });
  };

  // ---------- Κύπελλο ----------
  UI.cupPool = () => {
    show(header('ΚΥΠΕΛΛΟ — ΣΥΜΜΕΤΟΧΕΣ') + `<div class="grid lgrid">
      <button class="card league" data-a="ALL"><img class="llogo" src="logos/salonicup.png" alt=""><b>ΟΛΕΣ ΟΙ ΔΙΟΡΓΑΝΩΣΕΙΣ</b><small>16 ΟΜΑΔΕΣ ΑΠΟ ΟΛΑ ΤΑ ΠΡΩΤΑΘΛΗΜΑΤΑ</small></button>
      ${SC.leagues.map((L) => `<button class="card league" data-a="L:${E(L.id)}"><img class="llogo" src="${E(L.logo)}" alt=""><b>${E(SC.up(L.name))}</b><small>8 ΟΜΑΔΕΣ</small></button>`).join('')}
    </div>`, (a) => {
      if (a === 'back') return UI.home();
      const pool = a === 'ALL' ? null : a.slice(2);
      UI.pickTeam({
        leagueId: pool || SC.leagues[0].id, tabs: !pool, title: 'ΔΙΑΛΕΞΕ ΤΗΝ ΟΜΑΔΑ ΣΟΥ', back: UI.cupPool,
        onPick: (me) => {
          const src = pool ? SC.leagues.find((l) => l.id === pool).teams : SC.leagues.flatMap((l) => l.teams);
          const seen = new Set([SC.up(me.name)]);
          const others = src.filter((t) => t.id !== me.id).sort(() => Math.random() - 0.5).filter((t) => { const k = SC.up(t.name); if (seen.has(k)) return false; seen.add(k); return true; });
          const ids = [me.id, ...others.slice(0, (pool ? 8 : 16) - 1).map((t) => t.id)];
          SC.store.set('cup', SC.newCup(ids, me.id));
          UI.cupHub();
        },
      });
    });
  };

  UI.cupHub = () => {
    const c = SC.store.get('cup', null);
    if (!c || c.rounds.flat().some((m) => !SC.team(m.a) || !SC.team(m.b))) { SC.store.del('cup'); return UI.home(); }
    const me = SC.team(c.my);
    const cur = c.rounds[c.round];
    const fx = cur && c.alive ? cur.find((m) => m.a === c.my || m.b === c.my) : null;
    let top;
    if (c.champion) {
      const ch = SC.team(c.champion);
      c.done = true; SC.store.set('cup', c);
      top = `<div class="panel champ"><h3>${c.champion === c.my ? '★ ΚΥΠΕΛΛΟΥΧΟΣ!' : 'ΚΥΠΕΛΛΟΥΧΟΣ'}</h3>${logo(ch, 'big')}<p>${E(SC.up(ch.name))}</p><nav class="menu row">${btn('new', 'ΝΕΟ ΚΥΠΕΛΛΟ', 'hot')}</nav></div>`;
    } else if (fx) {
      const h = SC.team(fx.a), a = SC.team(fx.b);
      top = `<div class="panel fix"><small>${SC.cupRoundName(cur.length * 2)}</small><div class="score"><div>${logo(h)}<b>${E(SC.up(h.name))}</b></div><strong>VS</strong><div>${logo(a)}<b>${E(SC.up(a.name))}</b></div></div><nav class="menu row">${btn('play', '► ΠΑΙΞΕ', 'hot')}${btn('sim', 'ΠΡΟΣΟΜΟΙΩΣΗ')}</nav></div>`;
    } else {
      top = `<div class="panel champ"><h3>ΑΠΟΚΛΕΙΣΤΗΚΕΣ</h3><p>${E(SC.up(me.name))}</p><nav class="menu row">${btn('simall', '► ΔΕΣ ΤΟΝ ΝΙΚΗΤΗ')}${btn('new', 'ΝΕΟ ΚΥΠΕΛΛΟ', 'hot')}</nav></div>`;
    }
    const bracket = c.rounds.map((r) => `<div class="rnd"><h4>${SC.cupRoundName(r.length * 2)}</h4><ul class="res">${r.map((m) => {
      const pens = m.pens ? ` <small>(${m.pens[0].filter(Boolean).length}-${m.pens[1].filter(Boolean).length} πεν.)</small>` : '';
      return `<li class="${m.a === c.my || m.b === c.my ? 'me' : ''}"><span class="${m.w === m.a ? 'w' : ''}">${E(SC.up(SC.team(m.a).name))}</span><b>${m.ga ?? '-'} : ${m.gb ?? '-'}${pens}</b><span class="${m.w === m.b ? 'w' : ''}">${E(SC.up(SC.team(m.b).name))}</span></li>`;
    }).join('')}</ul></div>`).join('');
    show(header('ΚΥΠΕΛΛΟ SALONICUP') + top + `<div class="panel"><div class="bracket scroll">${bracket}</div></div>`, (a) => {
      if (a === 'back') return UI.home();
      if (a === 'new') { SC.store.del('cup'); return UI.cupPool(); }
      if (a === 'simall') { while (!c.champion) SC.cupFinishRound(c); SC.store.set('cup', c); return UI.cupHub(); }
      if (a === 'sim') { SC.cupFinishRound(c); SC.store.set('cup', c); return UI.cupHub(); }
      if (a === 'play') {
        const human = fx.a === c.my ? 0 : 1;
        UI.preMatch(SC.team(fx.a), SC.team(fx.b), human, {
          title: SC.cupRoundName(cur.length * 2), cup: true, back: UI.cupHub,
          onDone: (r) => { fx.ga = r.ga; fx.gb = r.gb; fx.pens = r.pens; SC.cupResolve(fx); SC.cupFinishRound(c); SC.store.set('cup', c); UI.cupHub(); },
        });
      }
    });
  };

  // ---------- Βοηθητικά ----------
  // ================= ONLINE 1 VS 1 =================
  const N = () => SC.net;
  const pickMine = (title, back, onPick) => UI.pickTeam({ leagueId: SC.leagues[0].id, tabs: true, title, back, onPick });
  const lobby = (title, body, extra = '') => show(header(title) + `<div class="panel lobby">${body}</div>${extra}`, (a, b) => lobbyAct && lobbyAct(a, b));
  let lobbyAct = null;
  const statusEl = (t) => { const e = $('#netStatus'); if (e) e.innerHTML = t; };

  UI.online = () => {
    N().close(true);
    show(header('ONLINE 1 ΕΝΑΝΤΙΟΝ 1') + `
      <div class="panel lobby"><p>Παίξε με έναν φίλο σου από άλλο κινητό. Ο ένας φτιάχνει δωμάτιο και στέλνει τον κωδικό, ο άλλος μπαίνει με τον κωδικό.</p></div>
      <nav class="menu">${btn('host', 'ΦΤΙΑΞΕ ΔΩΜΑΤΙΟ', 'hot')}${btn('join', 'ΜΠΕΣ ΜΕ ΚΩΔΙΚΟ')}</nav>`, (a) => {
      if (a === 'back') return UI.home();
      if (a === 'host') pickMine('ΔΙΑΛΕΞΕ ΤΗΝ ΟΜΑΔΑ ΣΟΥ', UI.online, (t) => UI.onlineHost(t));
      if (a === 'join') UI.onlineJoin('');
    });
  };

  const netHandlers = (role) => {
    const n = N();
    n.on.lost = (why) => { if (SC.match && SC.match.online) { if (!SC.match.lostShown) { SC.match.lostShown = true; UI.netLost(); } } else if (why === 'bye') { statusEl('Ο ΑΝΤΙΠΑΛΟΣ ΑΠΟΧΩΡΗΣΕ' + (role === 'host' ? '. ΠΕΡΙΜΕΝΟΥΜΕ ΑΛΛΟΝ…' : '')); if (role === 'host') { n.peer = null; } } };
    let waitTxt = null;
    n.on.offline = () => { const e = $('#netStatus'); if (e && !waitTxt) { waitTxt = e.innerHTML; } statusEl('ΕΠΑΝΑΣΥΝΔΕΣΗ…'); };
    n.on.online = () => { if (waitTxt) { statusEl(waitTxt); waitTxt = null; } };
    n.on.msg = (g) => {
      const m = SC.match;
      if (g.t === 'start' && role === 'guest') {
        SC.playOnline({ role: 'guest', home: SC.team(g.home), away: SC.team(g.away), squads: g.squads, half: g.half, onDone: () => { N().close(); UI.home(); }, human: 1, online: true });
      } else if (g.t === 'e' && m && m.guest) m.netEvents(g.ev);
      else if (g.t === 'end' && m && m.guest) {
        const s = Object.assign({}, g.s, { home: SC.team(g.s.home), away: SC.team(g.s.away) });
        m.summary = () => s; m.state = 'fulltime';
        setTimeout(() => UI.fulltime(m, { human: 1, online: true, onDone: () => { N().close(); UI.home(); } }), 1500);
      }
    };
  };

  UI.onlineHost = async (t) => {
    const n = N();
    const squad = SC.squad(t).map((e) => ({ id: e.id, name: e.name, num: e.num, goals: e.goals, ast: e.ast, cards: e.cards }));
    lobbyAct = (a) => { if (a === 'back' || a === 'cancel') { N().close(); UI.online(); } if (a === 'share') share(); if (a === 'copy') copy(); };
    lobby('ΔΩΜΑΤΙΟ', `<p>ΣΥΝΔΕΣΗ…</p>`);
    netHandlers('host');
    let code;
    try { code = await n.host(t.id, squad); } catch (e) { return lobby('ΔΩΜΑΤΙΟ', `<p>Δεν έγινε σύνδεση. Έλεγξε το ίντερνετ και δοκίμασε ξανά.</p>`); }
    const base = location.origin + location.pathname.replace(/index\.html$/, '');
    const link = base + '?room=' + code;
    const share = () => { if (navigator.share) navigator.share({ title: 'SALONICUP ARCADE', text: 'Παίξε μαζί μου στο SALONICUP ARCADE! Κωδικός: ' + code, url: link }).catch(() => {}); else copy(); };
    const copy = () => { try { navigator.clipboard.writeText(link).then(() => statusEl('ΤΟ LINK ΑΝΤΙΓΡΑΦΗΚΕ')); } catch (_) {} };
    lobby('ΔΩΜΑΤΙΟ', `
      <p class="mut">Η ΟΜΑΔΑ ΣΟΥ</p><b class="lteam">${logo(t, 'sm')} ${E(SC.up(t.name))}</b>
      <p class="mut">ΚΩΔΙΚΟΣ ΔΩΜΑΤΙΟΥ</p><div class="code">${code}</div>
      <p id="netStatus" class="blink">ΠΕΡΙΜΕΝΟΥΜΕ ΑΝΤΙΠΑΛΟ…</p>`,
      `<nav class="menu">${btn('share', 'ΣΤΕΙΛΕ ΣΤΟΝ ΦΙΛΟ ΣΟΥ', 'hot')}${btn('copy', 'ΑΝΤΙΓΡΑΦΗ LINK')}${btn('cancel', 'ΑΚΥΡΩΣΗ')}</nav>`);
    n.on.paired = (d) => { const o = SC.team(d.team); statusEl(`ΑΝΤΙΠΑΛΟΣ: <b>${E(SC.up(o ? o.name : '?'))}</b><br>ΣΥΝΔΕΣΗ…`); };
    n.on.ready = () => {
      const away = SC.team(n.guestTeam);
      if (!away) return statusEl('ΑΓΝΩΣΤΗ ΟΜΑΔΑ ΑΝΤΙΠΑΛΟΥ');
      statusEl(`ΑΝΤΙΠΑΛΟΣ: <b>${E(SC.up(away.name))}</b><br>ΞΕΚΙΝΑΜΕ!`);
      const sq2 = (n.guestSquad && n.guestSquad.length >= 5 ? n.guestSquad : SC.squad(away));
      const start = { t: 'start', home: t.id, away: away.id, squads: [squad, sq2], half: SC.settings.half };
      setTimeout(() => {
        if (N().role !== 'host') return;
        N().sendR(start);
        SC.playOnline({ role: 'host', home: t, away, squads: start.squads, half: start.half, human: 0, online: true, onDone: () => { N().close(); UI.home(); } });
      }, 1200);
    };
  };

  UI.onlineJoin = (pre) => {
    N().close(true);
    show(header('ΜΠΕΣ ΜΕ ΚΩΔΙΚΟ') + `
      <div class="panel lobby"><p class="mut">ΚΩΔΙΚΟΣ ΔΩΜΑΤΙΟΥ</p>
      <input id="roomCode" class="codein" maxlength="5" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${E(pre || '')}" aria-label="Κωδικός δωματίου" placeholder="ΧΧΧΧΧ">
      <p id="netStatus"></p></div>
      <nav class="menu">${btn('go', 'ΣΥΝΕΧΕΙΑ ►', 'hot')}</nav>`, (a) => {
      if (a === 'back') return UI.online();
      if (a === 'go') {
        const code = N().clean($('#roomCode').value);
        if (code.length !== 5) return statusEl('Ο ΚΩΔΙΚΟΣ ΕΧΕΙ 5 ΓΡΑΜΜΑΤΑ/ΑΡΙΘΜΟΥΣ');
        pickMine('ΔΙΑΛΕΞΕ ΤΗΝ ΟΜΑΔΑ ΣΟΥ', () => UI.onlineJoin(code), (t) => UI.onlineGuest(code, t));
      }
    });
  };

  UI.onlineGuest = async (code, t) => {
    const n = N();
    const squad = SC.squad(t).map((e) => ({ id: e.id, name: e.name, num: e.num, goals: e.goals, ast: e.ast, cards: e.cards }));
    lobbyAct = (a) => { if (a === 'back' || a === 'cancel') { N().close(); UI.online(); } };
    lobby('ΔΩΜΑΤΙΟ ' + E(code), `<p class="mut">Η ΟΜΑΔΑ ΣΟΥ</p><b class="lteam">${logo(t, 'sm')} ${E(SC.up(t.name))}</b><p id="netStatus" class="blink">ΑΝΑΖΗΤΗΣΗ ΔΩΜΑΤΙΟΥ…</p>`, `<nav class="menu">${btn('cancel', 'ΑΚΥΡΩΣΗ')}</nav>`);
    netHandlers('guest');
    n.on.paired = (d) => { const o = SC.team(d.team); statusEl(`ΑΝΤΙΠΑΛΟΣ: <b>${E(SC.up(o ? o.name : '?'))}</b><br>ΣΥΝΔΕΣΗ…`); };
    n.on.ready = () => statusEl('ΣΥΝΔΕΘΗΚΑΜΕ! Ο ΑΝΤΙΠΑΛΟΣ ΞΕΚΙΝΑΕΙ ΤΟΝ ΑΓΩΝΑ…');
    n.on.full = () => statusEl('ΤΟ ΔΩΜΑΤΙΟ ΕΙΝΑΙ ΓΕΜΑΤΟ');
    try { await n.join(code, t.id, squad); } catch (e) { return statusEl('Δεν έγινε σύνδεση. Έλεγξε το ίντερνετ.'); }
    setTimeout(() => { if (N().role === 'guest' && !N().peer) statusEl('ΔΕΝ ΒΡΕΘΗΚΕ ΔΩΜΑΤΙΟ ΜΕ ΑΥΤΟΝ ΤΟΝ ΚΩΔΙΚΟ. ΠΕΡΙΜΕΝΟΥΜΕ…'); }, 10000);
  };

  // μενού κατά τη διάρκεια online αγώνα (ο αγώνας συνεχίζει)
  UI.netMenu = () => show(`<h2 class="big">ONLINE ΑΓΩΝΑΣ</h2><p class="sub">Ο ΑΓΩΝΑΣ ΣΥΝΕΧΙΖΕΤΑΙ</p><nav class="menu">${btn('go', '► ΣΥΝΕΧΕΙΑ', 'hot')}${btn('quit', 'ΑΠΟΧΩΡΗΣΗ')}</nav>`, (a) => {
    if (a === 'go') return UI.hide();
    if (a === 'quit') { N().close(); SC.endMatch(); UI.home(); }
  });
  UI.netLost = () => show(`<h2 class="big">Η ΣΥΝΔΕΣΗ ΧΑΘΗΚΕ</h2><p class="sub">Ο ΑΝΤΙΠΑΛΟΣ ΑΠΟΣΥΝΔΕΘΗΚΕ Ή ΒΓΗΚΕ ΑΠΟ ΤΟ ΠΑΙΧΝΙΔΙ</p><nav class="menu">${btn('quit', '► ΕΞΟΔΟΣ', 'hot')}</nav>`, (a) => {
    if (a === 'quit') { N().close(true); SC.endMatch(); UI.home(); }
  });

  UI.confirm = (q, yes, no) => show(`<h2 class="big">${q}</h2><nav class="menu row">${btn('y', 'ΝΑΙ', 'hot')}${btn('n', 'ΟΧΙ')}</nav>`, (a) => (a === 'y' ? yes() : no()));

  // όνομα του πλήκτρου που έχει η ενέργεια (αλλάζει από τις Ρυθμίσεις)
  const KN = (k) => SC.input.keyName(SC.input.keyFor(k));
  UI.controls = () => show(header('ΧΕΙΡΙΣΜΟΣ') + `
    <div class="ctrl">
      <div class="panel"><h4>ΑΠΛΟΣ ΧΕΙΡΙΣΜΟΣ (ΠΡΟΕΠΙΛΟΓΗ)</h4><dl>
        <dt>ΠΑΣΑ · X</dt><dd>Η μπάλα πάει μόνη της στον καλύτερο συμπαίκτη (με joystick προτιμάει όσους είναι προς τα εκεί). Κράτημα = κάθετη στον χώρο</dd>
        <dt>ΣΟΥΤ · Z</dt><dd>Κράτα για δύναμη</dd>
        <dt>ΚΛΕΨΙΜΟ · X</dt><dd>Πάτημα = κλέψιμο, κράτημα = ο παίκτης σου πιέζει μόνος του τον αντίπαλο</dd>
        <dt>ΤΑΚΛΙΝ · Z</dt><dd>Γλίστρημα</dd>
        <dt>ΣΠΡΙΝΤ</dt><dd>Στο κινητό σπρώξε το joystick τέρμα στην άκρη. Στο πληκτρολόγιο SHIFT</dd>
        <dt>ΑΛΛΑΓΗ · SPACE</dt><dd>Στην άμυνα. Και μόνο του περνάει στον πιο κοντινό παίκτη</dd></dl>
        <p class="note">Στις ΡΥΘΜΙΣΕΙΣ μπορείς να γυρίσεις στον πλήρη χειρισμό με 4 κουμπιά.</p></div>
      <div class="panel"><h4>ΠΛΗΡΗΣ · ΕΠΙΘΕΣΗ (ΕΧΕΙΣ ΤΗ ΜΠΑΛΑ)</h4><dl>
        <dt>ΠΑΣΑ · ${KN('a1')}</dt><dd>Χαμηλή πάσα στον καλύτερο συμπαίκτη προς την κατεύθυνση του joystick</dd>
        <dt>ΚΑΘΕΤΗ · ${KN('a2')}</dt><dd>Μπαλιά στον χώρο, ο συμπαίκτης ξεκινάει κίνηση προς την εστία</dd>
        <dt>ΜΑΚΡΙΑ · ${KN('a3')}</dt><dd>Κράτα για δύναμη (μπάρα πάνω από τον παίκτη): όσο περισσότερο, τόσο πιο μακριά</dd>
        <dt>ΣΟΥΤ · ${KN('a4')}</dt><dd>Κράτα για δύναμη: λίγη = πλασέ, πολλή = κανονιά. Πάνω/κάτω για γωνία, μετά το σουτ βελάκια για φάλτσο. Γρήγορο πάτημα κοντά στην περιοχή = λόμπα</dd>
        <dt>ΚΟΛΠΟ · ${KN('trick')}</dt><dd>Ποδιά, καπελάκι, ρουλέτα ή ψαλιδάκι</dd>
        <dt>ΠΡΩΤΗ ΕΠΑΦΗ</dt><dd>Πάτα πάσα/σουτ πριν φτάσει η μπάλα στον παίκτη σου για άμεσο παιχνίδι</dd></dl></div>
      <div class="panel"><h4>ΠΛΗΡΗΣ · ΑΜΥΝΑ</h4><dl>
        <dt>ΚΛΕΨΙΜΟ · ${KN('a1')}</dt><dd>Όρθιο κλέψιμο, πρέπει να είσαι κοντά</dd>
        <dt>ΠΙΕΣΗ · ${KN('a2')}</dt><dd>Κράτα: ο παίκτης σου κλείνει αυτόματα τον αντίπαλο</dd>
        <dt>ΣΩΜΑ · ${KN('a3')}</dt><dd>Μάχη με τον ώμο, κερδίζει ο πιο δυνατός</dd>
        <dt>ΤΑΚΛΙΝ · ${KN('a4')}</dt><dd>Γλίστρημα. Αν αστοχήσεις, μένεις εκτός φάσης</dd>
        <dt>ΑΛΛΑΓΗ · ${KN('sw')}</dt><dd>Περνάς στον καλύτερο παίκτη για τη φάση, ξανά πάτημα = επόμενος</dd></dl></div>
      <div class="panel"><h4>ΣΤΗΜΕΝΑ & ΤΕΡΜΑΤΟΦΥΛΑΚΑΣ</h4><dl>
        <dt>ΠΛΑΓΙΟ (ΜΕ ΤΟ ΠΟΔΙ)</dt><dd>ΠΑΣΑ = χαμηλή πάσα σε συμπαίκτη, ΣΟΥΤ / ΜΑΚΡΙΑ = μακρινή μπαλιά. Στόχευση με το joystick</dd>
        <dt>ΚΟΡΝΕΡ</dt><dd>ΣΟΥΤ / ΜΑΚΡΙΑ = σέντρα στην περιοχή (πάνω/κάτω διαλέγει σημείο), ΠΑΣΑ = κοντό κόρνερ. Κόρνερ δίνεται όταν τη βγάζει ο αμυντικός</dd>
        <dt>ΤΕΡΜΑΤΟΦΥΛΑΚΑΣ</dt><dd>Όταν την κρατάει, αποφασίζεις εσύ: ΠΑΣΑ = χαμηλή, ΣΟΥΤ / ΜΑΚΡΙΑ = μακρινή. Έχεις 5 δευτερόλεπτα, αλλιώς κόρνερ για τον αντίπαλο</dd></dl></div>
      <div class="panel"><h4>ΚΟΛΠΑ & JOCKEY</h4><dl>
        <dt>SWIPE ΣΤΗΝ ΟΘΟΝΗ (ΔΕΞΙΑ)</dt><dd>Μπροστά = φόρα (ή ποδιά/καπελάκι με αντίπαλο μπροστά), πλάγια = ψαλιδάκι, πίσω = drag-back. Στον υπολογιστή: ${KN('trick')} + κατεύθυνση</dd>
        <dt>JOCKEY (ΑΥΤΟΜΑΤΟ)</dt><dd>Κοντά στον αντίπαλο που έχει τη μπάλα, ο αμυντικός σου τον κοιτάει και κινείται με πλάγια βήματα: κλέβεις πιο εύκολα. Με σπριντ ή πίεση φεύγει από τη στάση</dd>
        <dt>ΕΛΕΥΘΕΡΟ / ΠΕΝΑΛΤΙ</dt><dd>Joystick = σημάδι (πάνω/κάτω γωνία), κράτα ΣΟΥΤ για δύναμη. Στο πέναλτι του αντιπάλου, κίνησε το joystick για να βουτήξει ο τερματοφύλακάς σου</dd></dl></div>
      <div class="panel"><h4>ΓΕΝΙΚΑ</h4><dl>
        <dt>ΒΕΛΑΚΙΑ / WASD · JOYSTICK</dt><dd>Κίνηση 360°. Η μπάλα κυλάει μπροστά σου, στο σπριντ φεύγει πιο μακριά</dd>
        <dt>ΣΠΡΙΝΤ · ${KN('sprint')}</dt><dd>Κουμπί δίπλα στο joystick στο κινητό. Η μπάρα πάνω αριστερά δείχνει την αντοχή</dd>
        <dt>ESC / P</dt><dd>Παύση και αλλαγές παικτών</dd>
        <dt>ΑΛΛΑΓΗ ΠΛΗΚΤΡΩΝ</dt><dd>ΡΥΘΜΙΣΕΙΣ → ΠΛΗΚΤΡΑ</dd></dl>
        <p class="note">Τα κουμπιά στο κινητό αλλάζουν αυτόματα σε επίθεση/άμυνα. Κεφαλιές και βολέ βγαίνουν μόνες τους στις σέντρες. Ο τερματοφύλακας παίζει αυτόματα. Το γήπεδο έχει μπάντες: δεν υπάρχει πλάγιο άουτ.</p></div>
    </div>`, (a) => a === 'back' && UI.home());

  UI.settings = () => {
    const S = SC.settings;
    const opt = (k, v, l) => `<button class="tab ${S[k] === v ? 'on' : ''}" data-a="${k}:${v}">${l}</button>`;
    show(header('ΡΥΘΜΙΣΕΙΣ') + `
      <div class="panel set"><h4>ΔΙΑΡΚΕΙΑ ΗΜΙΧΡΟΝΟΥ (ΠΡΑΓΜΑΤΙΚΟΣ ΧΡΟΝΟΣ)</h4><div class="tabs">${opt('half', 90, '1.5 ΛΕΠΤΟ')}${opt('half', 120, '2 ΛΕΠΤΑ')}${opt('half', 180, '3 ΛΕΠΤΑ')}${opt('half', 240, '4 ΛΕΠΤΑ')}</div>
      <h4>ΧΕΙΡΙΣΜΟΣ</h4><div class="tabs">${opt('ctrl', 'simple', 'ΑΠΛΟΣ (2 ΚΟΥΜΠΙΑ)')}${opt('ctrl', 'full', 'ΠΛΗΡΗΣ (4 ΚΟΥΜΠΙΑ)')}</div>
      <p class="note" style="text-align:left;margin:0">Απλός: ΠΑΣΑ (κράτημα = κάθετη) και ΣΟΥΤ στην επίθεση, ΚΛΕΨΙΜΟ (κράτημα = πίεση) και ΤΑΚΛΙΝ στην άμυνα.</p>
      <h4>ΓΡΑΦΙΚΑ</h4><div class="tabs">${opt('gfx', '2d', '2D ΚΛΑΣΙΚΑ')}${opt('gfx', '3d', '3D NEON')}</div>
      ${S.gfx === '3d' ? `<h4>ΠΟΙΟΤΗΤΑ 3D</h4><div class="tabs">${opt('gq', 'low', 'ΧΑΜΗΛΗ')}${opt('gq', 'med', 'ΜΕΣΑΙΑ')}${opt('gq', 'high', 'ΥΨΗΛΗ')}${opt('gq', 'ultra', 'ULTRA')}</div><p class="note" style="text-align:left;margin:0">ΧΑΜΗΛΗ: παλιά κινητά · ΜΕΣΑΙΑ: τα περισσότερα κινητά · ΥΨΗΛΗ: δυνατά κινητά/υπολογιστές (σκιές) · ULTRA: υπολογιστής με καλή κάρτα γραφικών. Αν το παιχνίδι «κολλάει», η ποιότητα πέφτει μόνη της.</p><h4>ΣΤΑΔΙΟ</h4><div class="tabs">${opt('stad', 'day', 'ΗΜΕΡΑ')}${opt('stad', 'neon', 'NEON (ΒΡΑΔΥ)')}</div><h4>ΚΑΜΕΡΑ 3D</h4><div class="tabs">${opt('cam', 'tv', 'ΤΗΛΕΟΠΤΙΚΗ')}${opt('cam', 'wide', 'ΠΛΑΤΙΑ')}${opt('cam', 'dyn', 'ΔΥΝΑΜΙΚΗ')}</div>` : ''}
      <h4>ΑΥΤΟΜΑΤΟ ΣΠΡΙΝΤ (JOYSTICK ΤΕΡΜΑ ΣΤΗΝ ΑΚΡΗ)</h4><div class="tabs">${opt('autoSprint', true, 'ΝΑΙ')}${opt('autoSprint', false, 'ΟΧΙ')}</div>
      <h4>ΔΥΣΚΟΛΙΑ</h4><div class="tabs">${opt('diff', 0, 'ΕΥΚΟΛΟ')}${opt('diff', 1, 'ΚΑΝΟΝΙΚΟ')}${opt('diff', 2, 'ΔΥΣΚΟΛΟ')}</div>
      <h4>ΗΧΟΣ</h4><div class="tabs">${opt('sound', true, 'ΝΑΙ')}${opt('sound', false, 'ΟΧΙ')}</div>
      <h4>ΠΛΗΡΗΣ ΟΘΟΝΗ</h4><div class="tabs">${opt('full', true, 'ΝΑΙ')}${opt('full', false, 'ΟΧΙ')}</div>
      <h4>ΕΠΑΝΑΛΗΨΗ ΓΚΟΛ</h4><div class="tabs">${opt('replay', true, 'ΝΑΙ')}${opt('replay', false, 'ΟΧΙ')}</div>
      <h4>ΠΛΗΚΤΡΟΛΟΓΙΟ</h4><nav class="menu row">${btn('keys', 'ΠΛΗΚΤΡΑ')}</nav></div>`, (a) => {
      if (a === 'back') return UI.home();
      if (a === 'keys') return UI.keys();
      const [k, v] = a.split(':');
      S[k] = k === 'sound' || k === 'autoSprint' || k === 'full' || k === 'replay' ? v === 'true' : k === 'ctrl' || k === 'gfx' || k === 'gq' || k === 'cam' || k === 'stad' ? v : +v;
      if (k === 'gq' && SC.GL) SC.GL.setQ(v);
      if (k === 'gfx' && v === '3d' && SC.GL) SC.GL.enable();
      SC.saveSettings();
      if (k === 'full') S.full ? SC.fullscreen() : SC.exitFullscreen();
      UI.settings();
    });
  };

  // ΠΛΗΚΤΡΑ: πάτα μια ενέργεια και μετά το πλήκτρο που θέλεις (αν είναι πιασμένο, γίνεται ανταλλαγή)
  UI.keys = (wait) => {
    const IN = SC.input;
    show(header('ΠΛΗΚΤΡΑ') + `<div class="panel set"><p class="note" style="text-align:left;margin:0">${wait ? 'ΠΑΤΗΣΕ ΤΟ ΠΛΗΚΤΡΟ ΓΙΑ: <b>' + E(IN.ACTIONS.find((x) => x[0] === wait)[1]) + '</b> (ESC = ΑΚΥΡΟ)' : 'Διάλεξε ενέργεια και πάτα το πλήκτρο που θέλεις. Κίνηση: ΒΕΛΑΚΙΑ / WASD.'}</p>
      <div class="keys">${IN.ACTIONS.map(([k, l]) => `<button class="btn keyrow ${wait === k ? 'hot' : ''}" data-a="k:${k}"><span>${E(l)}</span><b>${E(IN.keyName(IN.keyFor(k)))}</b></button>`).join('')}</div>
      <nav class="menu row">${btn('reset', 'ΕΠΑΝΑΦΟΡΑ')}</nav></div>`, (a) => {
      if (a === 'back') { IN._cap = null; return UI.settings(); }
      if (a === 'reset') { SC.settings.keys = {}; SC.saveSettings(); IN.rebuildKeys(); return UI.keys(); }
      if (a.startsWith('k:')) { const k = a.slice(2); IN.captureKey(k, () => UI.keys()); return UI.keys(k); }
    });
  };

  // ================= ΚΑΡΙΕΡΑ =================
  const CR = () => SC.career;
  const DEF_DRAFT = () => ({ name: '', num: 10, pos: 'ΕΠΙΘΕΤΙΚΟΣ', look: { skin: SC.SKINS[1], hair: SC.HAIRS[0], style: 0, boots: '#111111' }, attrs: { pac: 55, acc: 55, sho: 55, pas: 55, dri: 55, str: 55, sta: 55, def: 55 } });
  const START_TOTAL = 55 * 8 + 30, START_MAX = 80;
  let previewTok = 0;
  // 3D προεπισκόπηση του ήρωα (ίδιο μοντέλο με τον αγώνα 3D)· αν δεν υπάρχει WebGL, η κλασική 2D
  const hasGL = (() => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; } })();
  function startPreview(cv, prof, kitSrc) {
    const tok = ++previewTok;
    const kit = SC.kitFor(kitSrc ? SC.baseKit(kitSrc) : { shirt: '#E05B1F', second: '#0B0B0E', pat: 'solid' }, false);
    if (hasGL && SC.GL && SC.GL.preview) {
      cv.width = 240; cv.height = 340;
      const o = { team: { side: 0 }, kit, look: prof.look, num: prof.num, name: prof.name || 'pro' };
      SC.GL.preview(cv, () => Object.assign(o, { look: prof.look, num: prof.num, name: prof.name || 'pro' }));
      // μέχρι να φορτώσει το 3D, δείχνει το 2D
    }
    const fake = { t: 0, txt: () => {} };
    const loop = (now) => {
      if (tok !== previewTok || !cv.isConnected || cv._gl3) return;
      const t = now / 1000; fake.t = t;
      SC.R.preview(cv, { yx: Math.cos(t * 0.8), yy: Math.sin(t * 0.8), phase: t * 7, spd: 0.55, kit, look: prof.look, num: prof.num }, fake);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
  const sliders = (attrs, min, maxOf) => `<div class="attrs">${CR().ATTR.map(([k, l]) => `<label class="at sl"><span>${l}</span><div class="slw"><div class="ab"><i id="atf_${k}" style="width:${attrs[k]}%"></i></div> <input type="range" id="at_${k}" min="0" max="99" step="1" value="${attrs[k]}" aria-label="${l}"></div><b id="atv_${k}">${attrs[k]}</b></label>`).join('')}</div>`;
  const attrBars = (attrs, plus) => `<div class="attrs">${CR().ATTR.map(([k, l]) => `<div class="at"><span>${l}</span><div class="ab"><i style="width:${attrs[k]}%"></i></div><b>${attrs[k]}</b>${plus ? plus(k) : ''}</div>`).join('')}</div>`;

  UI.proCreate = () => {
    const d = Object.assign(DEF_DRAFT(), SC.store.get('proDraft', {}));
    d.attrs = Object.assign(DEF_DRAFT().attrs, d.attrs);
    const save = () => SC.store.set('proDraft', d);
    const sum = () => CR().ATTR.reduce((n, [k]) => n + d.attrs[k], 0);
    const render = (err) => {
      const left = START_TOTAL - sum();
      const sw = (key, arr, cur) => arr.map((c, i) => `<button class="swc ${c === cur ? 'on' : ''}" style="background:${c}" data-a="${key}:${i}" aria-label="${key} ${i + 1}"></button>`).join('');
      show(header('ΦΤΙΑΞΕ ΤΟΝ ΠΑΙΚΤΗ ΣΟΥ') + `
        <div class="pcreate">
          <div class="panel pv"><canvas id="pv" width="120" height="170"></canvas><div class="ovr"><b id="ovr">${CR().overall(d)}</b><small>ΣΥΝΟΛΟ</small></div></div>
          <div class="panel form">
            <label>ΟΝΟΜΑ (ΟΠΩΣ ΘΑ ΓΡΑΦΕΤΑΙ ΣΤΗ ΦΑΝΕΛΑ)<input id="proName" maxlength="16" autocomplete="off" value="${E(d.name)}" placeholder="π.χ. ΠΑΠΑΔΟΠΟΥΛΟΣ"></label>
            ${err ? `<p class="err">${err}</p>` : ''}
            <label>ΝΟΥΜΕΡΟ<input id="proNum" type="number" min="1" max="99" inputmode="numeric" value="${E(d.num)}"></label>
            <h4>ΘΕΣΗ</h4><div class="tabs">${CR().POS.map((p) => `<button class="tab ${d.pos === p ? 'on' : ''}" data-a="pos:${p}">${p}</button>`).join('')}</div>
            <h4>ΔΕΡΜΑ</h4><div class="sws">${sw('skin', SC.SKINS, d.look.skin)}</div>
            <h4>ΜΑΛΛΙΑ</h4><div class="sws">${sw('hair', SC.HAIRS, d.look.hair)}</div>
            <div class="tabs">${SC.HAIR_STYLES.map((h, i) => `<button class="tab ${d.look.style === i ? 'on' : ''}" data-a="style:${i}">${h}</button>`).join('')}</div>
            <h4>ΓΕΝΙΑ</h4><div class="tabs"><button class="tab ${!d.look.beard ? 'on' : ''}" data-a="beard:0">ΟΧΙ</button><button class="tab ${d.look.beard ? 'on' : ''}" data-a="beard:1">ΝΑΙ</button></div>
            <h4>ΠΑΠΟΥΤΣΙΑ</h4><div class="sws">${sw('boots', ['#111111', '#f4f4f4', '#E05B1F', '#1f6fe0', '#d4d400'], d.look.boots)}</div>
            <h4>ΥΨΟΣ</h4><div class="tabs">${['ΚΟΝΤΟΣ', 'ΜΕΤΡΙΟΣ', 'ΨΗΛΟΣ'].map((l, i) => `<button class="tab ${(d.look.body ? d.look.body.h : 1) === i ? 'on' : ''}" data-a="bh:${i}">${l}</button>`).join('')}</div>
            <h4>ΣΩΜΑΤΟΤΥΠΟΣ</h4><div class="tabs">${['ΛΕΠΤΟΣ', 'ΑΘΛΗΤΙΚΟΣ', 'ΔΥΝΑΤΟΣ'].map((l, i) => `<button class="tab ${(d.look.body ? d.look.body.b : 1) === i ? 'on' : ''}" data-a="bb:${i}">${l}</button>`).join('')}</div>
            <h4>ΧΑΡΑΚΤΗΡΙΣΤΙΚΑ · ΔΙΑΘΕΣΙΜΟΙ ΠΟΝΤΟΙ: <span class="pts" id="ptsLeft">${left}</span></h4>
            ${sliders(d.attrs, 40, () => START_MAX)}
          </div>
        </div>
        <nav class="menu row">${btn('next', '► ΔΙΑΛΕΞΕ ΟΜΑΔΑ', 'hot')}</nav>`, (a) => {
        if (a === 'back') return UI.home();
        const [k, v, w] = a.split(':');
        if (k === 'pos') d.pos = v;
        if (k === 'skin') d.look.skin = SC.SKINS[+v];
        if (k === 'hair') d.look.hair = SC.HAIRS[+v];
        if (k === 'style') d.look.style = +v;
        if (k === 'beard') d.look.beard = v === '1';
        if (k === 'boots') d.look.boots = ['#111111', '#f4f4f4', '#E05B1F', '#1f6fe0', '#d4d400'][+v];
        if (k === 'bh' || k === 'bb') { d.look.body = Object.assign({ h: 1, b: 1 }, d.look.body); d.look.body[k === 'bh' ? 'h' : 'b'] = +v; }
        if (k === 'at') { const n = d.attrs[v] + +w; if (n >= 40 && n <= START_MAX && (+w < 0 || sum() < START_TOTAL)) d.attrs[v] = n; }
        save();
        if (k === 'next') {
          if (!d.name.trim()) return render('ΓΡΑΨΕ ΟΝΟΜΑ ΓΙΑ ΤΟΝ ΠΑΙΚΤΗ ΣΟΥ');
          const prof = { name: d.name.trim(), num: SC.clamp(Math.round(+d.num) || 10, 1, 99), pos: d.pos, look: Object.assign({ body: { h: 1, b: 1 } }, d.look), attrs: Object.assign({}, d.attrs) };
          return UI.pickTeam({ leagueId: SC.leagues[0].id, tabs: true, title: 'ΣΕ ΠΟΙΑ ΟΜΑΔΑ ΘΑ ΠΑΙΞΕΙΣ;', back: UI.proCreate, onPick: (t) => { const c = CR().create(prof, t.id); CR().save(c); SC.store.del('proDraft'); UI.proHub(); } });
        }
        render();
      });
      const nm = document.getElementById('proName'), nu = document.getElementById('proNum');
      nm.addEventListener('input', () => { d.name = nm.value; save(); });
      nu.addEventListener('input', () => { d.num = nu.value; save(); });
      startPreview(document.getElementById('pv'), d, null);
      // sliders: κάθε χαρακτηριστικό ως 80, το σύνολο δεν ξεπερνά τους διαθέσιμους πόντους
      CR().ATTR.forEach(([k]) => {
        const r = document.getElementById('at_' + k);
        r.addEventListener('input', () => {
          const others = sum() - d.attrs[k];
          let v = SC.clamp(+r.value, 40, START_MAX);
          const maxV = START_TOTAL - others;
          if (v > maxV) v = maxV;
          r.value = v;
          d.attrs[k] = v; save();
          document.getElementById('atv_' + k).textContent = v;
          document.getElementById('atf_' + k).style.width = v + '%';
          document.getElementById('ptsLeft').textContent = START_TOTAL - sum();
          document.getElementById('ovr').textContent = CR().overall(d);
        });
      });
    };
    render();
  };

  UI.proHub = () => {
    const c = CR().load();
    if (!c || !SC.team(c.teamId)) { CR().del(); return UI.home(); }
    const t = SC.team(c.teamId), L = c.league, pr = c.prof;
    const done = L.round >= L.rounds.length;
    const fx = SC.myFixture(L);
    const tab = SC.table(L.ids, L.rounds);
    const pos = tab.findIndex((r) => r.id === c.teamId) + 1;
    if (done && !c.offers) { c.offers = CR().offers(c); CR().save(c); }
    let top;
    if (done) {
      top = `<div class="panel champ"><h3>ΤΕΛΟΣ ΣΕΖΟΝ ${c.season}</h3><p>${E(SC.up(t.name))}: ${pos}η ΘΕΣΗ · ${c.cur.g} ΓΚΟΛ · ${c.cur.a} ΑΣΙΣΤ · Μ.Ο. ${CR().avg(c).toFixed(1)}</p>
        <h4>ΠΡΟΤΑΣΕΙΣ ΜΕΤΑΓΡΑΦΗΣ</h4><div class="grid tgrid">${c.offers.map((id) => { const o = SC.team(id); return `<button class="card team" data-a="off:${E(id)}">${logo(o)}<b>${E(SC.up(o.name))}</b><small>${E(SC.up(o.league.name))}</small>${stars(o.r)}</button>`; }).join('')}</div>
        <nav class="menu row">${btn('stay', 'ΜΕΝΩ ΣΤΗΝ ' + E(SC.up(t.name)), 'hot')}</nav></div>`;
    } else if (fx) {
      const h = SC.team(fx.a), a = SC.team(fx.b);
      top = `<div class="panel fix"><small>ΣΕΖΟΝ ${c.season} · ΑΓΩΝΙΣΤΙΚΗ ${L.round + 1} / ${L.rounds.length}</small>
        <div class="score"><div>${logo(h)}<b>${E(SC.up(h.name))}</b></div><strong>VS</strong><div>${logo(a)}<b>${E(SC.up(a.name))}</b></div></div>
        <nav class="menu row">${btn('play', '► ΠΑΙΞΕ', 'hot')}${btn('sim', 'ΠΡΟΣΟΜΟΙΩΣΗ')}</nav></div>`;
    } else top = `<div class="panel fix"><small>ΑΓΩΝΙΣΤΙΚΗ ${L.round + 1}</small><p>ΡΕΠΟ</p><nav class="menu row">${btn('rest', '► ΕΠΟΜΕΝΗ')}</nav></div>`;
    const last = c.last ? `<div class="panel lastm"><h4>ΤΕΛΕΥΤΑΙΟΣ ΑΓΩΝΑΣ</h4><div class="rate ${c.last.r >= 7.5 ? 'hi' : c.last.r < 6 ? 'lo' : ''}">${c.last.r.toFixed(1)}</div><p>ΓΚΟΛ ${c.last.g} · ΑΣΙΣΤ ${c.last.a} · +${c.last.gain} XP${c.last.ups ? ' · <b>ΑΝΕΒΗΚΕΣ ΕΠΙΠΕΔΟ!</b>' : ''}</p></div>` : '';
    const need = CR().need(c.level);
    show(header('ΚΑΡΙΕΡΑ') + `
      <div class="hub">
        <div>
          <div class="panel procard">
            <div class="pv"><canvas id="pv" width="110" height="150"></canvas></div>
            <div class="pinfo">
              <div class="ovr big"><b>${CR().overall(pr)}</b><small>${E(pr.pos)}</small></div>
              <h3>${E(pr.num)} ${E(SC.up(pr.name))}</h3>
              <p class="pteam">${logo(t, 'xs')}${E(SC.up(t.name))} · ${E(SC.up(t.league.name))}</p>
              <p class="lvl">ΕΠΙΠΕΔΟ ${c.level}</p><div class="xp"><i style="width:${(c.xp / need) * 100}%"></i></div><small class="dim">${c.xp} / ${need} XP</small>
            </div>
            ${c.points ? `<p class="pts full">ΠΟΝΤΟΙ ΓΙΑ ΒΕΛΤΙΩΣΗ: <span id="ptsLeft">${c.points}</span> · ΣΥΡΕ ΤΑ SLIDERS</p>` : ''}
            <div class="full">${c.points ? sliders(pr.attrs, 0, (k) => Math.min(99, pr.attrs[k] + c.points)) + `<nav class="menu row">${btn('apply', 'ΑΠΟΘΗΚΕΥΣΗ ΒΕΛΤΙΩΣΗΣ', 'hot')}</nav>` : attrBars(pr.attrs)}</div>
            <div class="sstats full"><div><b>${c.cur.apps}</b><small>ΣΥΜΜΕΤΟΧΕΣ</small></div><div><b>${c.cur.g}</b><small>ΓΚΟΛ</small></div><div><b>${c.cur.a}</b><small>ΑΣΙΣΤ</small></div><div><b>${CR().avg(c) ? CR().avg(c).toFixed(1) : '-'}</b><small>Μ.Ο.</small></div></div>
          </div>
          ${last}
        </div>
        <div>${top}<div class="panel"><h4>ΒΑΘΜΟΛΟΓΙΑ ${E(SC.up(t.league.name))}</h4>${tableHtml(L.ids, L.rounds, c.teamId)}</div>
        ${scorersHtml(L.rounds, c.teamId, pr.name)}
        ${c.history.length ? `<div class="panel"><h4>ΙΣΤΟΡΙΚΟ</h4><ul class="res">${c.history.map((h) => `<li><span>ΣΕΖΟΝ ${h.season} · ${E(SC.up(h.team))}</span><b>${h.g}Γ ${h.a}Α</b><span>${h.pos}η · ${h.avg.toFixed(1)}</span></li>`).join('')}</ul></div>` : ''}
        </div>
      </div>
      <nav class="menu row">${btn('quitp', 'ΔΙΑΓΡΑΦΗ ΚΑΡΙΕΡΑΣ', 'sm')}</nav>`, (a) => {
      if (a === 'back') return UI.home();
      if (a === 'quitp') return UI.confirm('ΔΙΑΓΡΑΦΗ ΚΑΡΙΕΡΑΣ;', () => { CR().del(); UI.home(); }, UI.proHub);
      if (a === 'apply') return UI._applyPro && UI._applyPro();
      if (a.startsWith('up:')) { const k = a.slice(3); if (c.points > 0 && pr.attrs[k] < 99) { pr.attrs[k]++; c.points--; CR().save(c); } return UI.proHub(); }
      if (a === 'stay') { CR().newSeason(c, c.teamId); CR().save(c); return UI.proHub(); }
      if (a.startsWith('off:')) { CR().newSeason(c, a.slice(4)); CR().save(c); return UI.proHub(); }
      if (a === 'rest') { SC.finishRound(L); CR().save(c); return UI.proHub(); }
      if (a === 'sim') {
        const s = SC.simScore(fx.a, fx.b); fx.ga = s[0]; fx.gb = s[1];
        const mine = fx.a === c.teamId ? s[0] - s[1] : s[1] - s[0];
        const st = CR().simMine(c, Math.sign(mine));
        const myG = fx.a === c.teamId ? s[0] : s[1];
        st.g = Math.min(st.g, myG);
        fx.sa = SC.simScorers(fx.a, s[0]); fx.sb = SC.simScorers(fx.b, s[1]);
        const mineList = fx.a === c.teamId ? fx.sa : fx.sb;
        for (let i = 0; i < st.g; i++) mineList[i] = pr.name;
        CR().afterMatch(c, st);
        SC.finishRound(L); CR().save(c); return UI.proHub();
      }
      if (a === 'play') {
        const human = fx.a === c.teamId ? 0 : 1;
        UI.preMatch(SC.team(fx.a), SC.team(fx.b), human, {
          title: 'ΣΕΖΟΝ ' + c.season + ' · ΑΓΩΝΙΣΤΙΚΗ ' + (L.round + 1), back: UI.proHub,
          pro: { side: human, slot: CR().SLOT[pr.pos] || 3, prof: pr },
          onDone: (r) => { fx.ga = r.ga; fx.gb = r.gb; fx.sa = r.sa; fx.sb = r.sb; if (r.pro) CR().afterMatch(c, r.pro); SC.finishRound(L); CR().save(c); UI.proHub(); },
        });
      }
    });
    startPreview(document.getElementById('pv'), pr, t);
    // βελτίωση με sliders: δεν πέφτει κάτω από την τωρινή τιμή, σύνολο ως τους διαθέσιμους πόντους
    if (c.points) {
      const base = Object.assign({}, pr.attrs), pend = Object.assign({}, pr.attrs);
      const spent = () => CR().ATTR.reduce((n, [k]) => n + pend[k] - base[k], 0);
      CR().ATTR.forEach(([k]) => {
        const r = document.getElementById('at_' + k);
        r.addEventListener('input', () => {
          let v = Math.max(base[k], +r.value);
          const rest = spent() - (pend[k] - base[k]);
          v = Math.min(v, base[k] + c.points - rest);
          r.value = v; pend[k] = v;
          document.getElementById('atv_' + k).textContent = v;
          document.getElementById('atf_' + k).style.width = v + '%';
          document.getElementById('ptsLeft').textContent = c.points - spent();
        });
      });
      UI._applyPro = () => { const n = spent(); if (!n) return; CR().ATTR.forEach(([k]) => (pr.attrs[k] = pend[k])); c.points -= n; CR().save(c); UI.proHub(); };
    }
  };
})(window.SC);
