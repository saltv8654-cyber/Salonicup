// SALONICUP ARCADE — γραφικά 3D (Three.js, BETA)
// Ξεχωριστό κομμάτι απόδοσης: η λογική του αγώνα, ο χειρισμός, οι ήχοι και τα μενού μένουν ίδια.
// Το κλασικό 2D (render3d.js) μένει πάντα διαθέσιμο ως εφεδρικό.
(function (SC) {
  const G = SC.G;
  const { PW, PH, GH, GD, BAR, CY } = G;
  const GL = (SC.GL = { ok: false, loading: null, autoFallback: true });
  let THREE, renderer, scene, camera, cv, built = null;
  const mats = new Map();
  let geo = {};
  const V = (wx, wy, wz) => new THREE.Vector3(wx, wz, wy); // κόσμος (x, y, ύψος) → three (x, ύψος, y)

  // ---------- φόρτωση (μόνο όταν επιλεγεί 3D, για να μη βαραίνει το 2D) ----------
  GL.enable = () => {
    if (GL.ok) return Promise.resolve(true);
    if (GL.loading) return GL.loading;
    GL.loading = new Promise((res) => {
      const go = () => { try { init(); GL.ok = true; res(true); } catch (e) { console.warn('3D init', e); GL.fail('init'); res(false); } };
      if (window.THREE) return go();
      const s = document.createElement('script');
      s.src = 'js/three.min.js'; s.onload = go; s.onerror = () => { GL.fail('load'); res(false); };
      document.head.appendChild(s);
    });
    return GL.loading;
  };
  GL.fail = (why) => {
    GL.ok = false; GL.loading = null; GL.failed = why;
    if (cv) cv.style.display = 'none';
    SC.settings.gfx = '2d'; SC.saveSettings();
    if (SC.match) SC.match.say && SC.match.say('ΓΡΑΦΙΚΑ 2D', 'ΤΟ 3D ΗΤΑΝ ΑΡΓΟ ΣΕ ΑΥΤΗ ΤΗ ΣΥΣΚΕΥΗ', 2.2, '#ffd23f', true);
  };
  GL.hide = () => { if (cv) cv.style.display = 'none'; };

  function init() {
    THREE = window.THREE;
    cv = document.createElement('canvas');
    cv.id = 'gl';
    const game = document.getElementById('game');
    game.parentNode.insertBefore(cv, game);
    renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: (window.devicePixelRatio || 1) < 2, powerPreference: 'high-performance' });
    cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); GL.fail('lost'); });
    scene = new THREE.Scene();
    scene.background = new THREE.Color('#07080c');
    scene.fog = new THREE.Fog('#07080c', 700, 1400);
    camera = new THREE.PerspectiveCamera(30, 16 / 9, 5, 2500);
    scene.add(new THREE.HemisphereLight(0xe8efff, 0x1d3b1f, 0.58));
    const sun = new THREE.DirectionalLight(0xfff4e0, 0.5); sun.position.set(-120, 300, 260); scene.add(sun);
    const back = new THREE.DirectionalLight(0xbfd2ff, 0.22); back.position.set(200, 160, -300); scene.add(back);
    const cyl = new THREE.CylinderGeometry(1, 1, 1, 7, 1);
    geo = {
      cyl, sph: new THREE.SphereGeometry(1, 12, 9), cap: new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.55),
      torso: new THREE.CylinderGeometry(1, 0.82, 1, 10, 1), plane: new THREE.PlaneGeometry(1, 1), ring: new THREE.RingGeometry(3.2, 4.1, 28),
    };
    resize();
    addEventListener('resize', resize);
  }
  function resize() {
    if (!renderer) return;
    const W = innerWidth, H = innerHeight, dpr = window.devicePixelRatio || 1;
    renderer.setPixelRatio(Math.min(dpr, 1.5, 1600 / W));
    renderer.setSize(W, H, false);
    camera.aspect = W / H; camera.updateProjectionMatrix();
  }

  const mat = (c, o = {}) => {
    const k = c + JSON.stringify(o);
    if (!mats.has(k)) mats.set(k, new THREE.MeshLambertMaterial(Object.assign({ color: new THREE.Color(c) }, o)));
    return mats.get(k);
  };
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const tex = (c, rep) => { const t = new THREE.CanvasTexture(c); t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy()); if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); } return t; };

  // ---------- γήπεδο ----------
  const MX0 = -60, MX1 = PW + 60, MY0 = -22, MY1 = PH + 40, PX = 3;
  function pitchTexture() {
    const c = canvas((MX1 - MX0) * PX, (MY1 - MY0) * PX), x = c.getContext('2d');
    const T = (wx, wy) => [(wx - MX0) * PX, (wy - MY0) * PX];
    x.fillStyle = '#25802f'; x.fillRect(0, 0, c.width, c.height);
    for (let x0 = -35, i = 0; x0 < PW + 35; x0 += 35, i++) {
      const a = T(Math.max(x0, -34), -16), b = T(Math.min(x0 + 35, PW + 34), PH + 60);
      x.fillStyle = i % 2 ? '#2c8f37' : '#319c3c'; x.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
    }
    // λεπτός «θόρυβος» στο χορτάρι
    for (let i = 0; i < 9000; i++) { x.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.04)'; x.fillRect(Math.random() * c.width, Math.random() * c.height, 2, 2); }
    x.strokeStyle = 'rgba(245,245,245,0.92)'; x.lineWidth = 0.7 * PX; x.beginPath();
    const L = (a, b) => { const p = T(a[0], a[1]), q = T(b[0], b[1]); x.moveTo(p[0], p[1]); x.lineTo(q[0], q[1]); };
    const rect = (x0, y0, x1, y1) => { L([x0, y0], [x1, y0]); L([x1, y0], [x1, y1]); L([x1, y1], [x0, y1]); L([x0, y1], [x0, y0]); };
    rect(0, 0, PW, PH); L([PW / 2, 0], [PW / 2, PH]);
    rect(0, CY - 85, 80, CY + 85); rect(PW - 80, CY - 85, PW, CY + 85);
    rect(0, CY - 48, 26, CY + 48); rect(PW - 26, CY - 48, PW, CY + 48);
    const arc = (cx, cy, r, a0, a1) => { const p = T(cx, cy); x.moveTo(p[0] + Math.cos(a0) * r * PX, p[1] + Math.sin(a0) * r * PX); x.arc(p[0], p[1], r * PX, a0, a1); };
    arc(PW / 2, CY, 44, 0, Math.PI * 2);
    arc(56, CY, 34, -0.78, 0.78); arc(PW - 56, CY, 34, Math.PI - 0.78, Math.PI + 0.78);
    arc(0, 0, 5, 0, Math.PI / 2); arc(PW, 0, 5, Math.PI / 2, Math.PI); arc(0, PH, 5, -Math.PI / 2, 0); arc(PW, PH, 5, Math.PI, Math.PI * 1.5);
    x.stroke();
    x.fillStyle = '#f5f5f5';
    [[PW / 2, CY], [56, CY], [PW - 56, CY]].forEach(([a, b]) => { const p = T(a, b); x.beginPath(); x.arc(p[0], p[1], PX * 0.9, 0, 7); x.fill(); });
    return tex(c);
  }

  // ---------- διαφημιστικές LED ----------
  function boardsTexture() { const c = canvas(2048, 40); return { c, t: tex(c), key: '' }; }
  function drawBoards(m, B) {
    const flash = m.state === 'goal', rot = Math.floor(m.t / 3.5);
    const key = flash ? 'g' + Math.floor(m.t * 8) : 'r' + rot + ':' + Math.floor(((m.t % 3.5) / 3.5) * 20);
    if (B.key === key) return; B.key = key;
    const msgs = flash ? ['ΓΚΟΛ!', SC.up(m.scoringTeam ? m.scoringTeam.t.name : '')] : ['SALONICUP', SC.up(m.leagueName || 'ARCADE'), 'ΘΕΣΣΑΛΟΝΙΚΗ 8X8', 'SALONICUP ARCADE'];
    const x = B.c.getContext('2d'), n = Math.ceil((PW + 80) / 130), w = B.c.width / n, h = B.c.height;
    for (let i = 0; i < n; i++) {
      const on = flash ? Math.floor(m.t * 8 + i) % 2 : (i + rot) % 2;
      x.fillStyle = on ? '#E05B1F' : '#0B0B0E'; x.fillRect(i * w, 0, w - 3, h);
      x.fillStyle = 'rgba(0,0,0,0.2)'; for (let y = 1; y < h; y += 3) x.fillRect(i * w, y, w - 3, 1);
      x.save(); x.beginPath(); x.rect(i * w, 0, w - 3, h); x.clip();
      x.fillStyle = on ? '#0B0B0E' : '#FF7A2F'; x.font = `${Math.round(h * 0.55)}px "Press Start 2P", monospace`; x.textAlign = 'center'; x.textBaseline = 'middle';
      const k = (m.t % 3.5) / 3.5, slide = !flash && k < 0.1 ? (1 - k / 0.1) * h : 0;
      x.fillText(msgs[(i + rot) % msgs.length], i * w + w / 2, h / 2 + 2 + slide); x.restore();
    }
    B.t.needsUpdate = true;
  }

  // ---------- κερκίδες ----------
  function crowdTextures(m) {
    const fr = SC.buildCrowd(1800, 300, m.teams[0].kit, m.teams[1].kit, 1);
    return fr.map((c) => tex(c));
  }

  // ---------- εστίες ----------
  function netTexture() {
    const c = canvas(64, 64), x = c.getContext('2d');
    x.strokeStyle = 'rgba(240,240,240,0.75)'; x.lineWidth = 2;
    x.beginPath(); for (let i = 0; i <= 64; i += 16) { x.moveTo(i, 0); x.lineTo(i, 64); x.moveTo(0, i); x.lineTo(64, i); } x.stroke();
    return c;
  }
  function goal(group, ex, d, netC) {
    const white = mat('#f4f4f4', { emissive: new THREE.Color('#333') });
    const post = (a, b, r) => { const mm = new THREE.Mesh(geo.cyl, white); seg(mm, a, b, r); group.add(mm); };
    const y0 = CY - GH, y1 = CY + GH, bx = ex - d * GD;
    post([ex, y0, 0], [ex, y0, BAR], 0.7); post([ex, y1, 0], [ex, y1, BAR], 0.7); post([ex, y0 - 0.7, BAR], [ex, y1 + 0.7, BAR], 0.7);
    post([bx, y0, BAR * 0.82], [ex, y0, BAR], 0.25); post([bx, y1, BAR * 0.82], [ex, y1, BAR], 0.25);
    post([bx, y0, 0], [bx, y0, BAR * 0.82], 0.25); post([bx, y1, 0], [bx, y1, BAR * 0.82], 0.25);
    const nm = (w, h) => { const t = tex(netC, [w / 3, h / 3]); return new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.DoubleSide, depthWrite: false }); };
    const quad = (pts, w, h) => {
      const g = new THREE.BufferGeometry();
      const P = pts.map((p) => V(p[0], p[1], p[2]));
      g.setAttribute('position', new THREE.Float32BufferAttribute([P[0], P[1], P[2], P[0], P[2], P[3]].flatMap((v) => [v.x, v.y, v.z]), 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2));
      const mm = new THREE.Mesh(g, nm(w, h)); group.add(mm); return mm;
    };
    const back = quad([[bx, y0, 0], [bx, y1, 0], [bx, y1, BAR * 0.82], [bx, y0, BAR * 0.82]], GH * 2, BAR);
    quad([[bx, y0, BAR * 0.82], [bx, y1, BAR * 0.82], [ex, y1, BAR], [ex, y0, BAR]], GH * 2, GD);
    quad([[bx, y0, 0], [ex, y0, 0], [ex, y0, BAR], [bx, y0, BAR * 0.82]], GD, BAR);
    quad([[bx, y1, 0], [ex, y1, 0], [ex, y1, BAR], [bx, y1, BAR * 0.82]], GD, BAR);
    return back;
  }

  // τοποθετεί έναν κύλινδρο (άξονας y) από το a στο b (συντεταγμένες κόσμου)
  const _a = { }, _m = { };
  function seg(mesh, a, b, r, r2) {
    const A = _a.A || (_a.A = new THREE.Vector3()), B = _a.B || (_a.B = new THREE.Vector3()), Y = _a.Y || (_a.Y = new THREE.Vector3()), X = _a.X || (_a.X = new THREE.Vector3()), Z = _a.Z || (_a.Z = new THREE.Vector3());
    A.set(a[0], a[2], a[1]); B.set(b[0], b[2], b[1]);
    Y.subVectors(B, A);
    const len = Math.max(0.01, Y.length()); Y.divideScalar(len);
    X.set(0, 1, 0); if (Math.abs(Y.y) > 0.9) X.set(1, 0, 0);
    Z.crossVectors(X, Y).normalize(); X.crossVectors(Y, Z).normalize();
    mesh.matrixAutoUpdate = false;
    mesh.matrix.makeBasis(X.multiplyScalar(r), Y.multiplyScalar(len), Z.multiplyScalar(r2 ?? r));
    mesh.matrix.setPosition((a[0] + b[0]) / 2, (a[2] + b[2]) / 2, (a[1] + b[1]) / 2);
    mesh.matrixWorldNeedsUpdate = true;
  }

  // ---------- σκιά (κηλίδα, φθηνή για κινητά) ----------
  let blobTex = null;
  function blob() {
    if (!blobTex) {
      const c = canvas(64, 64), x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 31);
      g.addColorStop(0, 'rgba(0,0,0,0.55)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
      blobTex = tex(c);
    }
    const mm = new THREE.Mesh(geo.plane, new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }));
    mm.rotation.x = -Math.PI / 2; mm.renderOrder = 1; return mm;
  }

  // ---------- παίκτης ----------
  function man(o) {
    const g = new THREE.Group(), kit = o.kit, look = o.look || {};
    const sleeve = kit.gk ? kit.shirt : kit.second !== kit.shirt ? kit.second : SC.shade(kit.shirt, -0.3);
    const parts = {
      legs: [0, 1].map(() => ({ thigh: kit.shorts, skin: look.skin, sock: kit.socks, boot: look.boots || '#111' })).map((c) => ({ thigh: new THREE.Mesh(geo.cyl, mat(c.thigh)), knee: new THREE.Mesh(geo.cyl, mat(c.skin)), shin: new THREE.Mesh(geo.cyl, mat(c.sock)), boot: new THREE.Mesh(geo.cyl, mat(c.boot)) })),
      arms: [0, 1].map(() => ({ up: new THREE.Mesh(geo.cyl, mat(kit.shirt)), cuff: new THREE.Mesh(geo.cyl, mat(sleeve)), fore: new THREE.Mesh(geo.cyl, mat(kit.gk ? kit.shirt : look.skin)), hand: new THREE.Mesh(geo.sph, mat(kit.gk ? '#f2f2f2' : look.skin)) })),
      torso: new THREE.Mesh(geo.torso, mat(kit.shirt)), shorts: new THREE.Mesh(geo.torso, mat(kit.shorts)),
      neck: new THREE.Mesh(geo.cyl, mat(look.skin || '#e3b08a')), head: new THREE.Mesh(geo.sph, mat(look.skin || '#e3b08a')), hair: new THREE.Mesh(geo.cap, mat(look.hair || '#222')),
      shadow: blob(),
    };
    parts.legs.forEach((l) => Object.values(l).forEach((x) => g.add(x)));
    parts.arms.forEach((l) => Object.values(l).forEach((x) => g.add(x)));
    ['torso', 'shorts', 'neck', 'head', 'hair'].forEach((k) => g.add(parts[k]));
    g.add(parts.shadow);
    if (look.style === 0 && !kit.gk) parts.hair.visible = look.hair !== look.skin;
    return { g, parts };
  }
  function pose(m, o, M) {
    const { J, W, mix } = SC.R.rig(m, o), P = M.parts;
    J.legs.forEach((lg, i) => {
      const L = P.legs[i], H = W(lg.hip), K = W(lg.knee), A = W(lg.ank), T = W(lg.toe);
      const mid = W(mix(lg.hip, lg.knee, 0.5));
      seg(L.thigh, H, mid, 1.15); seg(L.knee, mid, K, 0.85);
      seg(L.shin, K, A, 0.72); seg(L.boot, A, T, 0.55, 0.62);
    });
    J.arms.forEach((ar, i) => {
      const L = P.arms[i], S = W(ar.sh), E = W(ar.el), Hd = W(ar.hd), slv = W(mix(ar.sh, ar.el, 0.55));
      seg(L.up, S, slv, 0.72); seg(L.cuff, slv, W(mix(ar.sh, ar.el, 0.62)), 0.68);
      seg(L.fore, W(mix(ar.sh, ar.el, 0.6)), Hd, 0.5);
      L.hand.matrixAutoUpdate = false; L.hand.matrix.makeScale(0.6, 0.6, 0.6); L.hand.matrix.setPosition(Hd[0], Hd[2], Hd[1]);
    });
    const tt = J.torsoTop, hipC = mix(J.legs[0].hip, J.legs[1].hip, 0.5);
    const shC = mix(J.arms[0].sh, J.arms[1].sh, 0.5);
    // κορμός: προσανατολισμένος με τους ώμους, πιο πλατύς στο στήθος
    const sL = W(J.arms[0].sh), sR = W(J.arms[1].sh);
    const across = [sR[0] - sL[0], sR[1] - sL[1]], al = Math.hypot(across[0], across[1]) || 1;
    torso(P.torso, W([hipC[0], hipC[1], hipC[2] + 0.4]), W([shC[0], shC[1], shC[2] + 0.5]), [across[0] / al, across[1] / al], 2.25, 1.25);
    torso(P.shorts, W([hipC[0], hipC[1], hipC[2] - 0.9]), W([hipC[0], hipC[1], hipC[2] + 0.7]), [across[0] / al, across[1] / al], 2.0, 1.25);
    const neck0 = W([tt[0], tt[1], tt[2] + 0.4]), hl = W([tt[0], tt[1] + 0.25 + J.nod, tt[2] + 2.55 - J.nod * 0.3]);
    seg(P.neck, neck0, hl, 0.55);
    P.head.matrixAutoUpdate = false; P.head.matrix.makeScale(1.12, 1.25, 1.12); P.head.matrix.setPosition(hl[0], hl[2], hl[1]);
    P.hair.matrixAutoUpdate = false; P.hair.matrix.makeScale(1.2, 1.15, 1.2); P.hair.matrix.setPosition(hl[0], hl[2] + 0.12, hl[1]);
    const z = o.z || 0;
    P.shadow.position.set(o.x, 0.06, o.y + 0.6); const sc = 6.5 * Math.max(0.4, 1 - z / 40); P.shadow.scale.set(sc, sc * 0.7, 1);
  }
  function torso(mesh, a, b, dir, rx, rz) {
    const Y = new THREE.Vector3(b[0] - a[0], b[2] - a[2], b[1] - a[1]); const len = Math.max(0.1, Y.length()); Y.divideScalar(len);
    const X = new THREE.Vector3(dir[0], 0, dir[1]); X.addScaledVector(Y, -X.dot(Y)).normalize();
    const Z = new THREE.Vector3().crossVectors(X, Y).normalize();
    mesh.matrixAutoUpdate = false;
    mesh.matrix.makeBasis(X.multiplyScalar(rx), Y.multiplyScalar(len), Z.multiplyScalar(rz));
    mesh.matrix.setPosition((a[0] + b[0]) / 2, (a[2] + b[2]) / 2, (a[1] + b[1]) / 2);
  }

  // ---------- μπάλα ----------
  function ballMesh() {
    const c = canvas(128, 64), x = c.getContext('2d');
    x.fillStyle = '#f7f7f7'; x.fillRect(0, 0, 128, 64);
    x.fillStyle = '#16171c';
    [[16, 14], [48, 30], [80, 14], [112, 30], [32, 50], [96, 50], [64, 48], [0, 32]].forEach(([a, b]) => { x.beginPath(); for (let i = 0; i < 5; i++) { const t = (i / 5) * Math.PI * 2; x.lineTo(a + Math.cos(t) * 7, b + Math.sin(t) * 6); } x.fill(); });
    const mm = new THREE.Mesh(new THREE.SphereGeometry(1.25, 16, 12), new THREE.MeshLambertMaterial({ map: tex(c), emissive: new THREE.Color('#222') }));
    return mm;
  }

  // ---------- στήσιμο σκηνής για κάθε αγώνα ----------
  function build(m) {
    if (built) { scene.remove(built.root); built.root.traverse((o) => { if (o.material && o.material.map && o.material.map !== blobTex) o.material.map.dispose(); }); }
    const root = new THREE.Group();
    // έδαφος
    const pitch = new THREE.Mesh(geo.plane, new THREE.MeshLambertMaterial({ map: pitchTexture() }));
    pitch.rotation.x = -Math.PI / 2; pitch.scale.set(MX1 - MX0, MY1 - MY0, 1); pitch.position.set((MX0 + MX1) / 2, 0, (MY0 + MY1) / 2);
    root.add(pitch);
    const out = new THREE.Mesh(geo.plane, mat('#1a5a22')); out.rotation.x = -Math.PI / 2; out.scale.set(2400, 1600, 1); out.position.set(PW / 2, -0.2, PH / 2); root.add(out);
    // LED
    const B = boardsTexture();
    const bm = new THREE.Mesh(geo.plane, new THREE.MeshBasicMaterial({ map: B.t }));
    bm.scale.set(PW + 80, 4.4, 1); bm.position.set(PW / 2, 2.2, -16); root.add(bm);
    // κερκίδα απέναντι (κεκλιμένη) + στέγαστρο
    const crowd = crowdTextures(m);
    const st = new THREE.Mesh(geo.plane, new THREE.MeshBasicMaterial({ map: crowd[0] }));
    st.scale.set(PW + 500, 95, 1); st.position.set(PW / 2, 5 + 33, -20 - 33); st.rotation.x = -0.62; root.add(st);
    const roof = new THREE.Mesh(geo.plane, mat('#15161d', { side: THREE.DoubleSide })); roof.scale.set(PW + 520, 40, 1); roof.position.set(PW / 2, 78, -78); roof.rotation.x = Math.PI / 2 - 0.25; root.add(roof);
    // κερκίδες πίσω από τις εστίες
    const tileT = tex(SC.crowdTile(m.teams[0].kit, m.teams[1].kit), [8, 4]);
    [[-34, -1], [PW + 34, 1]].forEach(([ex, d]) => {
      const e = new THREE.Mesh(geo.plane, new THREE.MeshBasicMaterial({ map: tileT, color: 0xbbbbbb, side: THREE.DoubleSide }));
      e.scale.set(PH + 80, 90, 1); e.rotation.y = d > 0 ? -Math.PI / 2 : Math.PI / 2; e.rotateX(-0.6); e.position.set(ex + d * 62, 36, PH / 2); root.add(e);
    });
    // προβολείς
    [[-40, -60], [PW + 40, -60], [-40, PH + 120], [PW + 40, PH + 120]].forEach(([x, y]) => {
      const pole = new THREE.Mesh(geo.cyl, mat('#2a2c35')); seg(pole, [x, y, 0], [x, y, 150], 1.4); root.add(pole);
      const lamp = new THREE.Mesh(geo.plane, new THREE.MeshBasicMaterial({ color: 0xfff6d8 })); lamp.scale.set(16, 8, 1); lamp.position.set(x, 154, y); root.add(lamp);
    });
    // σημαίες κόρνερ
    [[0, 0], [PW, 0], [0, PH], [PW, PH]].forEach(([x, y]) => {
      const p = new THREE.Mesh(geo.cyl, mat('#f2f2f2')); seg(p, [x, y, 0], [x, y, 9], 0.25); root.add(p);
      const f = new THREE.Mesh(geo.plane, mat('#E05B1F', { side: THREE.DoubleSide })); f.scale.set(3, 2.2, 1); f.position.set(x + 1.5, 8, y); root.add(f);
    });
    // εστίες
    const netC = netTexture();
    const nets = [goal(root, 0, 1, netC), goal(root, PW, -1, netC)];
    // παίκτες + διαιτητής
    const men = new Map();
    const add = (o) => { const M = man(o); men.set(o, M); root.add(M.g); };
    m.teams.forEach((T) => T.players.forEach(add));
    if (m.ref) add(m.ref);
    const ring = new THREE.Mesh(geo.ring, new THREE.MeshBasicMaterial({ color: 0xff7a2f, transparent: true, opacity: 0.9, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.renderOrder = 2; root.add(ring);
    const ball = ballMesh(), bshadow = blob(); root.add(ball); root.add(bshadow);
    // κομφετί / σωματίδια
    const NP = 240, pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(NP * 3), 3));
    pg.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(NP * 3), 3));
    const parts = new THREE.Points(pg, new THREE.PointsMaterial({ size: 1.6, vertexColors: true }));
    parts.frustumCulled = false; root.add(parts);
    scene.add(root);
    built = { uid: m.uid, root, B, crowd, st, men, ring, ball, bshadow, nets, parts, NP, look: new Map() };
  }

  // ---------- κάμερα: ίδια λογική με την τηλεοπτική του 2D (R.cam) ----------
  const tgt = { x: 0, v: null };
  function updCamera(m, vw, vh) {
    const rc = SC.R.cam, portrait = vw < vh;
    const width = (portrait ? 112 : 220) / (rc.zoom || 1);
    const elev = portrait ? 0.56 : 0.5;
    // σε κάθετη οθόνη η κάμερα ακολουθεί και το βάθος (y) της μπάλας
    const want = PH / 2 + (m.ball.y - PH / 2) * (portrait ? 0.55 : 0.22);
    tgt.v = tgt.v == null ? want : tgt.v + (want - tgt.v) * 0.05;
    const tz = tgt.v;
    const hf = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect);
    const D = width / 2 / Math.tan(hf / 2) + PH * 0.18;
    const sh = m.shake ? [SC.rand(-1, 1) * m.shake * 0.5, SC.rand(-1, 1) * m.shake * 0.5] : [0, 0];
    const x = rc.x + sh[0];
    camera.position.set(x, Math.sin(elev) * D + sh[1], tz + Math.cos(elev) * D);
    camera.lookAt(x, 0, tz - 6);
  }

  GL.render = (m, vw, vh) => {
    if (!GL.ok) return false;
    cv.style.display = 'block';
    if (!built || built.uid !== m.uid) build(m);
    const now = performance.now();
    // αν το κινητό δεν τα βγάζει πέρα, γυρνάμε μόνοι μας σε 2D
    if (GL.autoFallback && !m.demo) {
      const f = GL._pf || (GL._pf = { last: now, n: 0, sum: 0, t0: now });
      const dt = now - f.last; f.last = now;
      if (now - f.t0 > 3000 && dt < 500) { f.sum += dt; f.n++; if (f.n >= 150) { if (f.sum / f.n > 48) { GL.fail('slow'); return false; } f.n = 0; f.sum = 0; } }
    }
    drawBoards(m, built.B);
    // κερκίδα: ίδια καρέ με το 2D ανάλογα με τη διάθεση
    const mood = m.crowdMood || 'idle', beat = Math.floor(m.t * (mood === 'cheer' ? 7 : mood === 'chant' ? 2.6 : 1.2));
    const fr = mood === 'cheer' ? (beat % 2 ? 2 : 3) : mood === 'chant' ? (beat % 2 ? 1 : 3) : beat % 2 ? 1 : 0;
    if (built.st.material.map !== built.crowd[fr]) built.st.material.map = built.crowd[fr];
    // παίκτες
    built.men.forEach((M, o) => pose(m, o, M));
    const c = m.ctrl && m.human !== null && m.state !== 'goal' ? m.ctrl : null;
    built.ring.visible = !!c && !m.demo;
    if (c) { built.ring.position.set(c.x, 0.1, c.y); built.ring.material.color.set(c.isPro ? '#ffd23f' : '#FF7A2F'); }
    // μπάλα: κύλιση ανάλογα με την ταχύτητα
    const b = m.ball, bm = built.ball;
    bm.position.set(b.x, 1.25 + (b.z || 0), b.y);
    const sp = Math.hypot(b.vx || 0, b.vy || 0);
    if (sp > 1) { const ax = new THREE.Vector3(b.vy, 0, -b.vx).normalize(); bm.rotateOnWorldAxis(ax, (sp * SC.DT) / 1.25); }
    built.bshadow.position.set(b.x, 0.07, b.y); const bs = 3.2 * Math.max(0.35, 1 - (b.z || 0) / 50); built.bshadow.scale.set(bs, bs, 1);
    // φούσκωμα διχτυού μετά από γκολ
    built.nets.forEach((n, i) => { const hit = m.state === 'goal' && m.scoringTeam && ((i === 0 && b.x < PW / 2) || (i === 1 && b.x > PW / 2)); const k = hit ? 1 + Math.sin(m.t * 12) * 0.06 : 1; n.scale.set(1, 1, 1); n.position.x = hit ? (i === 0 ? -1 : 1) * (k - 1) * 20 : 0; });
    // σωματίδια
    const pa = built.parts.geometry.attributes, list = m.parts || [], col = new THREE.Color();
    for (let i = 0; i < built.NP; i++) {
      const q = list[i];
      if (q) { pa.position.setXYZ(i, q.x, q.z || 0, q.y); col.set(q.c || '#fff'); pa.color.setXYZ(i, col.r, col.g, col.b); }
      else pa.position.setXYZ(i, 0, -50, 0);
    }
    pa.position.needsUpdate = true; pa.color.needsUpdate = true;
    updCamera(m, vw, vh);
    renderer.render(scene, camera);
    return true;
  };

  // προβολή σημείου κόσμου σε λογικές συντεταγμένες οθόνης (για το 2D επίπεδο από πάνω)
  const _v = { };
  GL.project = (wx, wy, wz, vw, vh) => {
    const v = _v.v || (_v.v = new THREE.Vector3());
    v.set(wx, wz, wy).project(camera);
    return [(v.x + 1) / 2 * vw, (1 - v.y) / 2 * vh, v.z < 1];
  };

  // δείκτες πάνω από τους παίκτες (όνομα, μπάρα δύναμης, «αστεράκια») στο 2D επίπεδο
  GL.overlay = (m, ctx, vw, vh) => {
    m.all().forEach((o) => {
      if (o.marker) {
        const t = GL.project(o.x, o.y, (o.z || 0) + 19 + Math.sin(m.t * 6) * 0.5, vw, vh);
        ctx.fillStyle = '#0b0b0e'; ctx.beginPath(); ctx.moveTo(t[0] - 4, t[1] - 4); ctx.lineTo(t[0] + 4, t[1] - 4); ctx.lineTo(t[0], t[1] + 1.5); ctx.fill();
        ctx.fillStyle = o.marker; ctx.beginPath(); ctx.moveTo(t[0] - 3, t[1] - 3.5); ctx.lineTo(t[0] + 3, t[1] - 3.5); ctx.lineTo(t[0], t[1]); ctx.fill();
        if (o.label) m.txt(ctx, o.label, Math.round(t[0]), Math.round(t[1] - 14), o.marker, 'center', 8);
      }
      if (o.charge != null) {
        const t = GL.project(o.x, o.y + 3, 0, vw, vh);
        ctx.fillStyle = '#0b0b0e'; ctx.fillRect(t[0] - 9, t[1] + 2, 18, 4);
        ctx.fillStyle = o.charge > 0.93 ? '#ff3b3b' : '#FF7A2F'; ctx.fillRect(t[0] - 8, t[1] + 3, 16 * o.charge, 2);
      }
      if (o.stars) { ctx.fillStyle = '#ffd23f'; for (let i = 0; i < 3; i++) { const a = m.t * 8 + i * 2.1; const t = GL.project(o.x + Math.cos(a) * 2, o.y + Math.sin(a) * 2, 17, vw, vh); ctx.fillRect(t[0], t[1], 1.5, 1.5); } }
    });
  };
})(window.SC);
