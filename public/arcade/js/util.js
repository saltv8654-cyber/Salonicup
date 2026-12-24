// SALONICUP ARCADE — βοηθητικές συναρτήσεις
window.SC = window.SC || {};
(function (SC) {
  SC.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  SC.rand = (a, b) => a + Math.random() * (b - a);
  SC.pick = (arr) => arr[(Math.random() * arr.length) | 0];
  SC.dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
  SC.lerp = (a, b, t) => a + (b - a) * t;

  SC.hex2rgb = (h) => {
    h = (h || '#888888').replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  SC.rgb2hex = (r, g, b) => '#' + [r, g, b].map((v) => SC.clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
  SC.shade = (hex, f) => { const [r, g, b] = SC.hex2rgb(hex); return f < 0 ? SC.rgb2hex(r * (1 + f), g * (1 + f), b * (1 + f)) : SC.rgb2hex(r + (255 - r) * f, g + (255 - g) * f, b + (255 - b) * f); };
  SC.cdist = (a, b) => { const x = SC.hex2rgb(a), y = SC.hex2rgb(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
  SC.lum = (hex) => { const [r, g, b] = SC.hex2rgb(hex); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };

  // Κεφαλαία χωρίς τόνους (ελληνική τυπογραφική σύμβαση για κεφαλαία)
  SC.up = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  SC.esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Συντομογραφία 3 γραμμάτων για το σκορμπορντ
  SC.abbr = (name) => {
    const w = SC.up(name).replace(/[^A-ZΑ-Ω0-9 ]/g, ' ').split(/\s+/).filter((x) => x && !['FC', 'F', 'C', 'B'].includes(x));
    if (!w.length) return SC.up(name).slice(0, 3);
    if (w.length === 1) return w[0].slice(0, 3);
    return (w[0][0] + w[w.length - 1].slice(0, 2)).slice(0, 3);
  };

  SC.store = {
    get(k, d) { try { const v = localStorage.getItem('sca_' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('sca_' + k, JSON.stringify(v)); } catch (e) {} },
    del(k) { try { localStorage.removeItem('sca_' + k); } catch (e) {} },
  };

  // προεπιλογές: 3D στην ULTRA (πέφτει μόνη της αν η συσκευή δεν τα βγάζει πέρα), δυναμική κάμερα, εύκολο επίπεδο, όλα ΝΑΙ
  const DEFS = { half: 120, diff: 0, sound: true, ctrl: 'simple', autoSprint: true, gfx: '3d', gq: 'ultra', full: true, replay: true, cam: 'dyn' };
  SC.settings = Object.assign({}, DEFS, SC.store.get('settings', {}));
  // μία φορά: οι νέες προεπιλογές εφαρμόζονται και σε όσους είχαν ήδη αποθηκευμένες ρυθμίσεις (μετά αλλάζουν ελεύθερα)
  if ((SC.settings.sv || 0) < 2) {
    ['diff', 'sound', 'autoSprint', 'gfx', 'gq', 'full', 'replay', 'cam'].forEach((k) => (SC.settings[k] = DEFS[k]));
    SC.settings.sv = 2;
    SC.store.set('settings', SC.settings);
  }
  SC.saveSettings = () => SC.store.set('settings', SC.settings);

  // ---- Δεδομένα ομάδων ----
  SC.leagues = window.SC_DATA || [];
  SC.teams = {};
  SC.leagues.forEach((L) => L.teams.forEach((t) => { t.league = L; SC.teams[t.id] = t; }));
  SC.team = (id) => SC.teams[id];

  // Βασική εμφάνιση φανέλας ομάδας (όταν λείπουν χρώματα στη βάση, ουδέτερο γκρι)
  SC.baseKit = (t) => ({ shirt: t.c1 || '#9aa0a6', second: t.c2 || '#111318', pat: t.c1 ? t.pat : 'solid' });

  // Επιλογή φανελών ώστε να μη μοιάζουν οι δύο ομάδες
  SC.pickKits = (home, away) => {
    const h = SC.baseKit(home);
    let a = SC.baseKit(away);
    if (SC.cdist(h.shirt, a.shirt) < 110) {
      const alts = [away.c2, '#ffffff', '#111318', '#E05B1F'].filter(Boolean);
      let best = alts[0], bd = -1;
      alts.forEach((c) => { const d = SC.cdist(c, h.shirt); if (d > bd) { bd = d; best = c; } });
      a = { shirt: best, second: a.shirt, pat: 'solid' };
    }
    const gkc = ['#20c060', '#f5d800', '#ff5fa2', '#00c8ff', '#8a8a8a'];
    const gk = (avoid) => gkc.slice().sort((x, y) => Math.min(...avoid.map((c) => SC.cdist(y, c))) - Math.min(...avoid.map((c) => SC.cdist(x, c))));
    const g = gk([h.shirt, a.shirt]);
    h.gk = g[0]; a.gk = g[1];
    return [h, a];
  };

  // Αρχική πεντάδα: οι πρώτοι 4 σε γκολ/ασίστ ως παίκτες γηπέδου, ο 5ος ως τερματοφύλακας
  // (η βάση δεν έχει θέση παίκτη, οπότε ο τερματοφύλακας ορίζεται από το παιχνίδι)
  // Ρόστερ με σειρά: [0] τερματοφύλακας, [1-2] αμυντικοί, [3-4] επιθετικοί, [5+] πάγκος.
  // Προεπιλογή: οι 4 πρώτοι σε γκολ/ασίστ στο γήπεδο, ο 5ος στην εστία. Ο χρήστης μπορεί να αλλάξει τη σειρά.
  SC.roster = (t) => {
    const pl = (t.pl || []).map((p, i) => ({ id: i, name: p[0], num: p[1] ?? i + 1, goals: p[2] || 0, ast: p[3] || 0, cards: p[4] || 0 }));
    while (pl.length < 5) pl.push({ id: pl.length, name: 'Νο ' + (pl.length + 1), num: pl.length + 1, goals: 0, ast: 0, cards: 0 });
    return pl;
  };
  SC.squad = (t, pro) => {
    const r = SC.roster(t);
    let order = SC.store.get('lineup:' + t.id, null);
    let list;
    if (Array.isArray(order) && order.length === r.length && order.every((i) => r[i])) list = order.map((i) => r[i]);
    else list = [r[4], r[0], r[1], r[2], r[3], ...r.slice(5)];
    if (pro) {
      // ο παίκτης καριέρας μπαίνει στη θέση του, ο παίκτης που βγαίνει πάει στον πάγκο
      const pe = { id: 'pro', name: pro.prof.name, num: pro.prof.num, pro: true, attrs: pro.prof.attrs };
      list = list.filter((x) => x.id !== 'pro');
      const out = list[pro.slot];
      list[pro.slot] = pe;
      if (out) list.push(out);
      const po = SC.store.get('lineupPro:' + t.id, null);
      if (Array.isArray(po)) { const byId = new Map(list.map((x) => [String(x.id), x])); const re = po.map((k) => byId.get(String(k))).filter(Boolean); if (re.length === list.length) list = re; }
    }
    return list;
  };
  // ---- Χαρακτηριστικά παικτών ----
  // Από πραγματικά στοιχεία SALONICUP: δύναμη ομάδας (βαθμοί/αγώνα), γκολ, ασίστ, κάρτες ανά παίκτη, και θέση στην πεντάδα.
  // Ό,τι δεν υπάρχει στη βάση (ταχύτητα, δύναμη κ.λπ.) παίρνει σταθερή μικρή διακύμανση ανά παίκτη (ίδια σε κάθε αγώνα).
  SC.ATTR8 = [['pac', 'ΤΑΧΥΤΗΤΑ'], ['acc', 'ΕΠΙΤΑΧΥΝΣΗ'], ['sho', 'ΣΟΥΤ'], ['pas', 'ΠΑΣΑ'], ['dri', 'ΝΤΡΙΜΠΛΑ'], ['str', 'ΔΥΝΑΜΗ'], ['sta', 'ΑΝΤΟΧΗ'], ['def', 'ΑΜΥΝΑ']];
  SC.playerAttrs = (t, e, role) => {
    if (e.attrs) return SC.fillAttrs(e.attrs);
    const pl = t.pl || [];
    const maxG = Math.max(1, ...pl.map((p) => p[2] || 0)), maxA = Math.max(1, ...pl.map((p) => p[3] || 0));
    let h = 7; for (const ch of t.id + String(e.name)) h = (h * 31 + ch.charCodeAt(0)) % 100003;
    const rnd = (k) => (((h * (k + 3) * 9301 + 49297) % 233280) / 233280);
    const base = 48 + ((t.r || 70) - 55) * 0.75;
    const gN = (e.goals || 0) / maxG, aN = (e.ast || 0) / maxA, cards = Math.min(4, e.cards || 0);
    const R = (v) => SC.clamp(Math.round(v), 35, 95);
    const pac = R(base + rnd(4) * 18 - 6 + (role === 'fwd' ? 3 : role === 'gk' ? -8 : 0));
    return {
      pac, acc: R(pac + rnd(5) * 10 - 5),
      sho: R(base + gN * 22 + (role === 'fwd' ? 5 : role === 'def' ? -6 : -15) + rnd(1) * 8 - 4),
      pas: R(base + aN * 20 + rnd(2) * 10 - 5),
      dri: R(base + (gN * 0.6 + aN * 0.4) * 16 + rnd(3) * 10 - 5 + (role === 'gk' ? -10 : 0)),
      str: R(base + rnd(6) * 16 - 6 + (role === 'def' ? 6 : 0) + cards * 1.5),
      sta: R(base + rnd(7) * 16 - 6),
      def: R(base + (role === 'def' ? 10 : role === 'gk' ? 12 : -6) + rnd(8) * 10 - 5 + cards),
    };
  };
  // παλιές αποθηκεύσεις καριέρας είχαν 5 χαρακτηριστικά: τα υπόλοιπα συμπληρώνονται
  SC.fillAttrs = (a) => Object.assign({ acc: a.pac || 55, str: 55, def: 50 }, a);
  SC.ovr = (a, role) => {
    const w = role === 'gk' ? { def: 3, acc: 1, str: 1, pas: 0.5 } : role === 'def' ? { def: 2.2, str: 1.4, pac: 1, pas: 1, sta: 1, acc: 0.8 } : { sho: 2, dri: 1.5, pac: 1.3, acc: 1, pas: 1, sta: 0.5 };
    let s = 0, n = 0; Object.keys(w).forEach((k) => { s += (a[k] || 50) * w[k]; n += w[k]; });
    return Math.round(s / n);
  };
  SC.saveSquad = (t, list, pro) => { if (pro) SC.store.set('lineupPro:' + t.id, list.map((x) => x.id)); else SC.store.set('lineup:' + t.id, list.map((x) => x.id)); };
  SC.lineup = (t) => SC.squad(t).slice(0, 5);

  // Εικόνες λογοτύπων (μικρά canvas για καθαρό pixel look)
  SC.img = {};
  SC.logoCanvas = {};
  SC.loadImage = (src) => new Promise((res) => { if (!src) return res(null); if (SC.img[src]) return res(SC.img[src]); const i = new Image(); i.onload = () => { SC.img[src] = i; res(i); }; i.onerror = () => res(null); i.src = src; });
  SC.smallLogo = (t, size) => {
    const key = t.id + ':' + size;
    if (SC.logoCanvas[key]) return SC.logoCanvas[key];
    const im = SC.img[t.logo];
    if (!im) return null;
    const c = document.createElement('canvas'); c.width = c.height = size;
    const x = c.getContext('2d'); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    x.drawImage(im, 0, 0, size, size);
    SC.logoCanvas[key] = c;
    return c;
  };
})(window.SC);
