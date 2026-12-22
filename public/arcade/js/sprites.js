// SALONICUP ARCADE — σταθερές γηπέδου, εμφάνιση παικτών, υφές κερκίδας
(function (SC) {
  // Διαστάσεις γηπέδου (μονάδες κόσμου)
  const G = SC.G = { PW: 560, PH: 340, GH: 30, GD: 14, BAR: 18 };
  G.CY = G.PH / 2;

  SC.SKINS = ['#f2c7a0', '#e3b08a', '#c98c5e', '#a8693f', '#7a4a2a', '#f6d6bd'];
  SC.HAIRS = ['#1d140e', '#3a2616', '#6b4423', '#a8733a', '#d9b45a', '#0d0d0d', '#8a8a8a', '#b33a1a'];
  SC.HAIR_STYLES = ['ΚΟΝΤΑ', 'ΞΥΡΙΣΜΕΝΟ', 'ΜΑΚΡΙΑ', 'ΣΓΟΥΡΑ', 'ΜΟΧΙΚΑΝΟ'];

  // σταθερή «τυχαία» εμφάνιση ανά παίκτη
  SC.look = (seed) => {
    const r = (n) => { seed = (seed * 9301 + 49297) % 233280; return Math.floor((seed / 233280) * n); };
    return { skin: SC.SKINS[r(SC.SKINS.length)], hair: SC.HAIRS[r(6)], style: r(10) < 5 ? 0 : r(4) + 1, beard: r(4) === 0, boots: ['#111111', '#f4f4f4', '#E05B1F', '#1f6fe0', '#d4d400'][r(5)] };
  };

  // Στολή παίκτη για απόδοση
  SC.kitFor = (k, gk) => {
    if (gk) return { shirt: k.gk, second: SC.shade(k.gk, -0.35), pat: 'solid', shorts: '#1b1d24', socks: k.gk, band: '#1b1d24', gk: true };
    let shorts = k.second && SC.cdist(k.second, k.shirt) > 40 ? k.second : SC.lum(k.shirt) > 0.55 ? '#1b1d24' : '#f2f2f2';
    return { shirt: k.shirt, second: k.second || '#111318', pat: k.pat, shorts, socks: k.shirt, band: shorts, gk: false };
  };

  // ---- Κερκίδα: λωρίδα με κόσμο (4 καρέ: ηρεμία, λίκνισμα, χέρια ψηλά, κασκόλ) ----
  SC.buildCrowd = (W, H, home, away, q = 1) => {
    W = Math.max(64, Math.ceil(W)); H = Math.max(24, Math.ceil(H));
    let s = 777;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const roofH = Math.max(10, Math.round(H * 0.16));
    const people = [];
    const tierH = 6;
    for (let y = H - 4, row = 0; y > roofH + 4; y -= tierH, row++) {
      for (let x = (row % 2) * 2; x < W; x += 4) {
        if (rnd() < 0.06) continue;
        const side = x < W / 2 ? home : away;
        const r = rnd();
        const col = r < 0.62 ? (rnd() < 0.7 ? side.shirt : side.second || '#111') : SC.pick(['#2a2a33', '#3d3d48', '#5a5a66', '#7a1e1e', '#1e3a7a', '#dddddd']);
        people.push({ x, y, col, skin: SC.SKINS[(rnd() * 5) | 0], hair: SC.HAIRS[(rnd() * 6) | 0], r: rnd(), scarf: side.shirt, scarf2: side.second || '#fff' });
      }
    }
    const flags = [];
    for (let i = 0; i < 9; i++) { const side = i % 2 ? away : home; flags.push({ x: ((i + 0.5) / 9) * W + (rnd() - 0.5) * 30, y: roofH + 6 + rnd() * (H - roofH - 26), w: 22 + rnd() * 16, h: 11 + rnd() * 5, a: side.shirt, b: side.second || '#111', vert: rnd() < 0.5 }); }
    const frames = [];
    for (let f = 0; f < 4; f++) {
      const c = document.createElement('canvas'); c.width = Math.ceil(W * q); c.height = Math.ceil(H * q);
      const x = c.getContext('2d'); x.scale(q, q);
      const g = x.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#0d0f16'); g.addColorStop(1, '#1b1d26');
      x.fillStyle = g; x.fillRect(0, 0, W, H);
      for (let y = H - 4; y > roofH; y -= tierH) { x.fillStyle = '#121219'; x.fillRect(0, y + 3, W, 1); }
      people.forEach((p) => {
        const up = (f === 1 && p.r > 0.5) || f === 2 ? 1 : 0;
        const y = p.y - up;
        x.fillStyle = p.col; x.fillRect(p.x, y, 3, 3);
        x.fillStyle = p.skin; x.fillRect(p.x + 0.5, y - 2, 2, 2);
        x.fillStyle = p.hair; x.fillRect(p.x + 0.5, y - 2.5, 2, 0.8);
        if (f === 2 && p.r > 0.25) { x.fillStyle = p.skin; x.fillRect(p.x - 0.5, y - 4, 1, 3); x.fillRect(p.x + 2.5, y - 4, 1, 3); }
        if (f === 3 && p.r > 0.35) { x.fillStyle = p.scarf; x.fillRect(p.x - 1, y - 4, 5, 1); x.fillStyle = p.scarf2; x.fillRect(p.x + 1, y - 4, 1, 1); }
      });
      flags.forEach((fl, i) => {
        for (let k = 0; k < fl.w; k++) {
          const wv = Math.sin(k * 0.35 + f * 1.6 + i) * 1.5;
          const t = k / fl.w;
          x.fillStyle = fl.vert ? (Math.floor(t * 3) % 2 ? fl.b : fl.a) : fl.a; x.fillRect(fl.x + k, fl.y + wv, 1, fl.h);
          if (!fl.vert) { x.fillStyle = fl.b; x.fillRect(fl.x + k, fl.y + wv + fl.h * 0.35, 1, fl.h * 0.3); }
        }
      });
      // στέγη με προβολείς
      x.fillStyle = '#07080c'; x.fillRect(0, 0, W, roofH);
      x.fillStyle = '#24262f'; x.fillRect(0, roofH - 2, W, 2);
      for (let lx = 30; lx < W; lx += 90) {
        const gr = x.createRadialGradient(lx, roofH - 3, 0, lx, roofH - 3, 26);
        gr.addColorStop(0, 'rgba(255,250,225,0.55)'); gr.addColorStop(1, 'rgba(255,250,225,0)');
        x.fillStyle = gr; x.fillRect(lx - 26, roofH - 29, 52, 52);
        x.fillStyle = '#fffbe6'; x.fillRect(lx - 6, roofH - 4, 12, 2);
      }
      frames.push(c);
    }
    return frames;
  };

  // μικρό μοτίβο κόσμου για τις κερκίδες πίσω από τις εστίες
  SC.crowdTile = (home, away) => {
    const c = document.createElement('canvas'); c.width = 48; c.height = 36;
    const x = c.getContext('2d');
    x.fillStyle = '#16171f'; x.fillRect(0, 0, 48, 36);
    let s = 99;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let y = 2; y < 36; y += 5) for (let i = (y % 2) * 2; i < 48; i += 4) {
      x.fillStyle = rnd() < 0.5 ? home.shirt : rnd() < 0.5 ? away.shirt : '#3a3a46'; x.fillRect(i, y + 1, 3, 2);
      x.fillStyle = SC.SKINS[(rnd() * 5) | 0]; x.fillRect(i + 0.5, y - 1, 2, 2);
    }
    return c;
  };
})(window.SC);
