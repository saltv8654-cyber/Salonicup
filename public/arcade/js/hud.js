// SALONICUP ARCADE — HUD αγώνα σε DOM (καθαρό σε κάθε ανάλυση)
(function (SC) {
  const H = (SC.hud = {});
  let el = null, last = {};
  const E = (s) => SC.esc(s);
  const logo = (t) => (t.logo ? `<img src="${E(t.logo)}" alt="">` : `<span class="ph">${E(SC.abbr(t.name))}</span>`);

  H.show = (m) => {
    el = document.getElementById('hud');
    const [A, B] = m.teams;
    const lg = (m.o.home.league && m.o.home.league.logo) || '';
    el.innerHTML = `
      <div class="sb">${lg ? `<div class="lgl"><img src="${E(lg)}" alt=""></div>` : ''}
        <div class="tm"><i style="background:${E(A.kit.shirt)}"></i>${logo(A.t)}<b>${E(SC.abbr(A.t.name))}</b></div>
        <div class="sc"><span id="hSa">0</span><em>:</em><span id="hSb">0</span></div>
        <div class="tm r"><b>${E(SC.abbr(B.t.name))}</b>${logo(B.t)}<i style="background:${E(B.kit.shirt)}"></i></div>
      </div>
      <div class="clk"><span id="hHalf">Α΄</span><span id="hClk">0'</span></div>
      <div class="car" id="hCar" hidden><i id="hCarC"></i><span id="hCarN"></span></div>
      <div class="chant" id="hChant" hidden></div>
      <div class="stam" id="hStamW"><small>ΣΠΡΙΝΤ</small><div><i id="hSt"></i></div></div>`;
    el.hidden = false; last = {};
  };
  H.hide = () => { if (el) { el.hidden = true; el.innerHTML = ''; } };

  const set = (id, v, pop) => {
    if (last[id] === v) return;
    last[id] = v;
    const n = document.getElementById(id);
    if (!n) return;
    n.textContent = v;
    if (pop) { n.classList.remove('pop'); void n.offsetWidth; n.classList.add('pop'); }
  };
  const vis = (id, on) => { const k = id + ':v'; if (last[k] === on) return; last[k] = on; const n = document.getElementById(id); if (n) n.hidden = !on; };

  H.update = (m) => {
    if (!el || el.hidden) return;
    set('hSa', String(m.teams[0].score), true);
    set('hSb', String(m.teams[1].score), true);
    set('hHalf', m.half === 1 ? 'Α΄' : 'Β΄');
    set('hClk', String(m.minute()).padStart(2, '0') + "'");
    const o = m.ball.owner;
    const showCar = !!(o && m.state === 'play');
    vis('hCar', showCar);
    if (showCar) {
      set('hCarN', (o.num != null ? o.num + ' ' : '') + SC.up(o.name));
      const c = o.role === 'gk' ? o.kit.shirt : o.team.kit.shirt;
      if (last.carC !== c) { last.carC = c; document.getElementById('hCarC').style.background = c; }
    }
    const ch = m.chant && m.state === 'play';
    vis('hChant', !!ch);
    if (ch) set('hChant', '♫ ' + m.chant.name);
    if (m.ctrl) {
      const w = Math.round(m.ctrl.stam * 100) + '%';
      if (last.st !== w) { last.st = w; const n = document.getElementById('hSt'); n.style.width = w; n.classList.toggle('low', m.ctrl.stam < 0.25); }
    }
  };
})(window.SC);
