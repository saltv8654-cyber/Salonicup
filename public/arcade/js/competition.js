// SALONICUP ARCADE — πρωτάθλημα, κύπελλο, προσομοίωση αποτελεσμάτων
(function (SC) {
  const poisson = (l) => { const L = Math.exp(-l); let k = 0, p = 1; do { k++; p *= Math.random(); } while (p > L); return k - 1; };

  // Γρήγορη προσομοίωση με βάση τη «δύναμη» ομάδας (από βαθμούς/αγώνα και διαφορά τερμάτων στη βάση)
  SC.simScore = (a, b) => {
    const ra = SC.team(a).r, rb = SC.team(b).r;
    return [poisson(1.7 * Math.exp((ra - rb) / 28)), poisson(1.7 * Math.exp((rb - ra) / 28))];
  };
  SC.simPens = (a, b) => {
    const ra = SC.team(a).r, rb = SC.team(b).r;
    const k = [[], []], cnt = (x) => x.filter(Boolean).length;
    for (let i = 1; i < 30; i++) {
      k[0].push(Math.random() < 0.72 + (ra - rb) / 300);
      k[1].push(Math.random() < 0.72 + (rb - ra) / 300);
      const a = cnt(k[0]), b = cnt(k[1]);
      if (i >= 5 && a !== b) break;
      if (i < 5 && (a + 5 - i < b || b + 5 - i < a)) break;
    }
    return k;
  };

  // Round robin (μέθοδος κύκλου)
  SC.roundRobin = (ids) => {
    const t = ids.slice();
    if (t.length % 2) t.push(null);
    const n = t.length, rounds = [];
    for (let r = 0; r < n - 1; r++) {
      const pairs = [];
      for (let i = 0; i < n / 2; i++) {
        const a = t[i], b = t[n - 1 - i];
        if (a && b) pairs.push(r % 2 ? [b, a] : [a, b]);
      }
      rounds.push(pairs);
      t.splice(1, 0, t.pop());
    }
    return rounds;
  };

  SC.table = (ids, results) => {
    const T = {};
    ids.forEach((id) => (T[id] = { id, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, form: [] }));
    results.flat().forEach((m) => {
      if (!m || m.ga == null) return;
      const a = T[m.a], b = T[m.b];
      a.p++; b.p++; a.gf += m.ga; a.ga += m.gb; b.gf += m.gb; b.ga += m.ga;
      if (m.ga > m.gb) { a.w++; b.l++; a.pts += 3; a.form.push('Ν'); b.form.push('Η'); }
      else if (m.ga < m.gb) { b.w++; a.l++; b.pts += 3; b.form.push('Ν'); a.form.push('Η'); }
      else { a.d++; b.d++; a.pts++; b.pts++; a.form.push('Ι'); b.form.push('Ι'); }
    });
    return Object.values(T).sort((x, y) => y.pts - x.pts || (y.gf - y.ga) - (x.gf - x.ga) || y.gf - x.gf || SC.team(x.id).name.localeCompare(SC.team(y.id).name));
  };

  // ---------- Πρωτάθλημα ----------
  SC.newLeague = (leagueId, myId) => {
    const L = SC.leagues.find((l) => l.id === leagueId);
    const ids = L.teams.map((t) => t.id);
    const rounds = SC.roundRobin(ids.sort(() => Math.random() - 0.5));
    return { type: 'league', leagueId, my: myId, ids, rounds: rounds.map((r) => r.map(([a, b]) => ({ a, b, ga: null, gb: null }))), round: 0 };
  };
  SC.myFixture = (c) => {
    const r = c.rounds[c.round];
    return r ? r.find((m) => m.a === c.my || m.b === c.my) : null;
  };
  // σκόρερ προσομοιωμένων αγώνων: πραγματικοί παίκτες της ομάδας, με πιθανότητα ανάλογη των γκολ τους στη βάση
  SC.simScorers = (teamId, n) => {
    const t = SC.team(teamId), pl = (t && t.pl) || [];
    if (!pl.length || !n) return [];
    const w = pl.map((p) => (p[2] || 0) + 1), tot = w.reduce((a, b) => a + b, 0);
    const out = [];
    for (let i = 0; i < n; i++) { let r = Math.random() * tot, k = 0; while (r > w[k]) { r -= w[k]; k++; } out.push(pl[Math.min(k, pl.length - 1)][0]); }
    return out;
  };
  SC.finishRound = (c) => {
    c.rounds[c.round].forEach((m) => {
      if (m.ga == null) { const s = SC.simScore(m.a, m.b); m.ga = s[0]; m.gb = s[1]; }
      if (!m.sa) { m.sa = SC.simScorers(m.a, m.ga); m.sb = SC.simScorers(m.b, m.gb); }
    });
    c.round++;
  };
  SC.topScorers = (rounds, n = 10) => {
    const T = new Map();
    rounds.flat().forEach((m) => [[m.sa, m.a], [m.sb, m.b]].forEach(([list, tid]) => (list || []).forEach((name) => { const k = tid + '|' + name; const e = T.get(k) || { name, team: tid, g: 0 }; e.g++; T.set(k, e); })));
    return [...T.values()].sort((a, b) => b.g - a.g || a.name.localeCompare(b.name)).slice(0, n);
  };

  // ---------- Κύπελλο ----------
  SC.newCup = (ids, myId) => {
    const t = ids.slice().sort(() => Math.random() - 0.5);
    const pairs = [];
    for (let i = 0; i < t.length; i += 2) pairs.push({ a: t[i], b: t[i + 1], ga: null, gb: null, pens: null, w: null });
    return { type: 'cup', my: myId, size: ids.length, rounds: [pairs], round: 0, alive: true };
  };
  SC.cupRoundName = (n) => ({ 2: 'ΤΕΛΙΚΟΣ', 4: 'ΗΜΙΤΕΛΙΚΑ', 8: 'ΠΡΟΗΜΙΤΕΛΙΚΑ', 16: 'ΦΑΣΗ ΤΩΝ 16', 32: 'ΦΑΣΗ ΤΩΝ 32' }[n] || 'ΓΥΡΟΣ ' + n);
  SC.cupResolve = (m) => {
    if (m.ga > m.gb) m.w = m.a; else if (m.gb > m.ga) m.w = m.b;
    else { if (!m.pens) m.pens = SC.simPens(m.a, m.b); const pa = m.pens[0].filter(Boolean).length, pb = m.pens[1].filter(Boolean).length; m.w = pa > pb ? m.a : m.b; }
  };
  SC.cupFinishRound = (c) => {
    const r = c.rounds[c.round];
    r.forEach((m) => { if (m.ga == null) { const s = SC.simScore(m.a, m.b); m.ga = s[0]; m.gb = s[1]; } if (!m.w) SC.cupResolve(m); });
    const winners = r.map((m) => m.w);
    if (!winners.includes(c.my)) c.alive = false;
    if (winners.length === 1) { c.champion = winners[0]; c.round++; return; }
    const next = [];
    for (let i = 0; i < winners.length; i += 2) next.push({ a: winners[i], b: winners[i + 1], ga: null, gb: null, pens: null, w: null });
    c.rounds.push(next); c.round++;
  };
})(window.SC);
