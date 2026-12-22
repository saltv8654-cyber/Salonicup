// SALONICUP ARCADE — λειτουργία καριέρας (ο δικός σου παίκτης)
(function (SC) {
  const POS = ['ΕΠΙΘΕΤΙΚΟΣ', 'ΜΕΣΟΣ', 'ΑΜΥΝΤΙΚΟΣ'];
  const SLOT = { 'ΕΠΙΘΕΤΙΚΟΣ': 3, 'ΜΕΣΟΣ': 4, 'ΑΜΥΝΤΙΚΟΣ': 1 };
  const ATTR = SC.ATTR8;
  const W = {
    'ΕΠΙΘΕΤΙΚΟΣ': { pac: 1.2, acc: 1, sho: 1.5, pas: 0.8, dri: 1.2, str: 0.5, sta: 0.5, def: 0.2 },
    'ΜΕΣΟΣ': { pac: 0.9, acc: 0.9, sho: 0.9, pas: 1.5, dri: 1.1, str: 0.7, sta: 1, def: 0.7 },
    'ΑΜΥΝΤΙΚΟΣ': { pac: 1, acc: 0.8, sho: 0.4, pas: 0.9, dri: 0.6, str: 1.4, sta: 1, def: 1.8 },
  };
  const poisson = (l) => { const L = Math.exp(-l); let k = 0, p = 1; do { k++; p *= Math.random(); } while (p > L); return k - 1; };

  const C = (SC.career = {
    POS, ATTR, SLOT,
    load: () => { const c = SC.store.get('pro', null); if (c && c.prof) c.prof.attrs = SC.fillAttrs(c.prof.attrs); return c; },
    save: (c) => SC.store.set('pro', c),
    del: () => SC.store.del('pro'),
    overall(p) { const w = W[p.pos] || W['ΜΕΣΟΣ']; let s = 0, n = 0; ATTR.forEach(([k]) => { s += p.attrs[k] * w[k]; n += w[k]; }); return Math.round(s / n); },
    need: (lv) => 80 + lv * 20,
    create(prof, teamId) {
      const t = SC.team(teamId);
      return { prof, xp: 0, level: 1, points: 0, teamId, season: 1, history: [], cur: { apps: 0, g: 0, a: 0, r: [] }, league: SC.newLeague(t.league.id, teamId), last: null };
    },
    // βαθμολογία αγώνα 3-10
    rate(s) {
      const r = 6 + s.g * 1.1 + s.a * 0.75 + s.on * 0.15 + s.po * 0.04 + s.tk * 0.22 + s.tr * 0.12 - s.lost * 0.12 + (s.won > 0 ? 0.4 : s.won < 0 ? -0.3 : 0);
      return Math.round(SC.clamp(r, 3, 10) * 10) / 10;
    },
    afterMatch(c, s) {
      const r = C.rate(s);
      c.cur.apps++; c.cur.g += s.g; c.cur.a += s.a; c.cur.r.push(r);
      const gain = Math.round(r * 10 + s.g * 15 + s.a * 10);
      c.xp += gain;
      let ups = 0;
      while (c.xp >= C.need(c.level)) { c.xp -= C.need(c.level); c.level++; c.points += 3; ups++; }
      c.last = { r, g: s.g, a: s.a, gain, ups };
      return c.last;
    },
    simMine(c, won) {
      const pos = c.prof.pos, at = c.prof.attrs;
      const g = poisson((pos === 'ΕΠΙΘΕΤΙΚΟΣ' ? 0.55 : pos === 'ΜΕΣΟΣ' ? 0.3 : 0.1) * (at.sho / 70));
      const a = poisson((pos === 'ΜΕΣΟΣ' ? 0.4 : 0.22) * (at.pas / 70));
      return { g, a, on: g + poisson(1), po: 6 + poisson(6), tk: poisson(pos === 'ΑΜΥΝΤΙΚΟΣ' ? 3 : 1), tr: poisson(1), lost: poisson(2), won };
    },
    avg: (c) => (c.cur.r.length ? Math.round((c.cur.r.reduce((x, y) => x + y, 0) / c.cur.r.length) * 10) / 10 : 0),
    // προτάσεις μεταγραφής στο τέλος της σεζόν
    offers(c) {
      const cur = SC.team(c.teamId), avg = C.avg(c) || 6;
      const target = cur.r + (avg - 6.4) * 9 + (C.overall(c.prof) - 65) * 0.3;
      const seen = new Set([SC.up(cur.name)]);
      return SC.leagues.flatMap((l) => l.teams).filter((t) => t.id !== cur.id && t.pl && t.pl.length)
        .map((t) => ({ t, d: Math.abs(t.r - target) + Math.random() * 6 }))
        .sort((a, b) => a.d - b.d)
        .filter(({ t }) => { const k = SC.up(t.name); if (seen.has(k)) return false; seen.add(k); return true; })
        .slice(0, 3).map(({ t }) => t.id);
    },
    newSeason(c, teamId) {
      const t = SC.team(c.teamId);
      const tab = SC.table(c.league.ids, c.league.rounds);
      c.history.push({ season: c.season, team: t.name, league: t.league.name, apps: c.cur.apps, g: c.cur.g, a: c.cur.a, avg: C.avg(c), pos: tab.findIndex((r) => r.id === c.teamId) + 1 });
      c.season++; c.teamId = teamId; c.cur = { apps: 0, g: 0, a: 0, r: [] };
      const nt = SC.team(teamId);
      c.league = SC.newLeague(nt.league.id, teamId);
      c.last = null; c.offers = null;
    },
  });
})(window.SC);
