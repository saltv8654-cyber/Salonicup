// SALONICUP ARCADE — γραφικά 3D (Three.js, BETA)
// Ξεχωριστό κομμάτι απόδοσης: η λογική του αγώνα, ο χειρισμός, οι ήχοι και τα μενού μένουν ίδια.
// Το κλασικό 2D (render3d.js) μένει πάντα διαθέσιμο ως εφεδρικό.
(function (SC) {
  const G = SC.G;
  const { PW, PH, GH, GD, BAR, CY } = G;
  const GL = (SC.GL = { ok: false, loading: null, autoFallback: true });
  let THREE, renderer, scene, camera, cv, built = null;
  const lights = {};
  GL.q = (SC.settings && SC.settings.gq) || 'high';
  // επίπεδα ποιότητας: ανάλυση (pixel ratio), σκιές, bloom, πυκνότητα κερκίδας, antialias στο post, φώτα προβολέων
  const QL = GL.QL = {
    low: { pr: 1, prW: 1200, sh: 0, post: 0, crowd: 1.45, ms: 0, pts: 0 },
    med: { pr: 1.25, prW: 1400, sh: 0, post: 1, crowd: 1.2, ms: 0, pts: 1 },
    high: { pr: 1.5, prW: 1600, sh: 1024, post: 1, crowd: 1, ms: 4, pts: 1 },
    ultra: { pr: 2, prW: 2600, sh: 2048, post: 1, crowd: 0.88, ms: 4, pts: 1 },
  };
  GL.ORDER = ['ultra', 'high', 'med', 'low'];
  const qv = () => QL[GL.q] || QL.high;
  const mats = new Map();
  let geo = {};
  const V = (wx, wy, wz) => new THREE.Vector3(wx, wz, wy); // κόσμος (x, y, ύψος) → three (x, ύψος, y)

  // ---------- φόρτωση (μόνο όταν επιλεγεί 3D, για να μη βαραίνει το 2D) ----------
  GL.enable = () => {
    if (GL.ok) return Promise.resolve(true);
    if (GL.loading) return GL.loading;
    GL.loading = new Promise((res) => {
      const go = () => { try { init(); GL.ok = true; loadHuman(); res(true); } catch (e) { console.warn('3D init', e); GL.fail('init'); res(false); } };
      loadThree().then(go, () => { GL.fail('load'); res(false); });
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
  GL.setQ = (q) => {
    const old = QL[GL.q]; GL.q = QL[q] ? q : 'high';
    if (!renderer) return;
    const v = qv(), sh = lights.sun.shadow;
    lights.sun.castShadow = !!v.sh;
    if (v.sh && sh.mapSize.x !== v.sh) { sh.mapSize.set(v.sh, v.sh); if (sh.map) { sh.map.dispose(); sh.map = null; } }
    lights.pts.forEach((l) => (l.visible = !!v.pts));
    if (post && (post.rt.samples || 0) !== (renderer.capabilities.isWebGL2 ? v.ms : 0)) { post.rt.dispose(); post.rt = new THREE.WebGLRenderTarget(4, 4, { samples: renderer.capabilities.isWebGL2 ? v.ms : 0 }); }
    resize();
    // άλλη πυκνότητα κερκίδας: ξαναστήνεται η σκηνή στο επόμενο καρέ
    if (built && old && old.crowd !== v.crowd) built.uid = -1;
  };

  // βασικά κοινά (χωρίς οθόνη αγώνα): γεωμετρίες, για να δουλεύει και η προεπισκόπηση της καριέρας
  function initCore() {
    THREE = window.THREE;
    if (geo.cyl) return;
    const cyl = new THREE.CylinderGeometry(1, 1, 1, 7, 1);
    geo = {
      cyl, sph: new THREE.SphereGeometry(1, 12, 9), cap: new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.55),
      torso: new THREE.CylinderGeometry(1, 0.82, 1, 10, 1), plane: new THREE.PlaneGeometry(1, 1), ring: new THREE.RingGeometry(3.2, 4.1, 28),
    };
  }
  const loadThree = () => GL._three || (GL._three = new Promise((res, rej) => {
    if (window.THREE) return res();
    const s = document.createElement('script'); s.src = 'js/three.min.js'; s.onload = () => res(); s.onerror = rej; document.head.appendChild(s);
  }));
  function init() {
    THREE = window.THREE;
    cv = document.createElement('canvas');
    cv.id = 'gl';
    const game = document.getElementById('game');
    game.parentNode.insertBefore(cv, game);
    renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: (window.devicePixelRatio || 1) < 2, powerPreference: 'high-performance' });
    cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); GL.fail('lost'); });
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    scene = new THREE.Scene();
    scene.background = new THREE.Color('#07080c');
    scene.fog = new THREE.Fog('#07080c', 700, 1400);
    camera = new THREE.PerspectiveCamera(30, 16 / 9, 5, 2500);
    lights.hemi = new THREE.HemisphereLight(0xe8efff, 0x1d3b1f, 0.58); scene.add(lights.hemi);
    lights.sun = new THREE.DirectionalLight(0xfff4e0, 0.5); lights.sun.position.set(-120, 300, 260); scene.add(lights.sun); scene.add(lights.sun.target);
    // πραγματικές σκιές των παικτών (μόνο σε υψηλή ποιότητα)
    const sc = lights.sun.shadow; sc.mapSize.set(qv().sh || 1024, qv().sh || 1024); sc.bias = -0.0008; sc.normalBias = 0.4;
    Object.assign(sc.camera, { left: -150, right: 150, top: 110, bottom: -110, near: 10, far: 700 }); sc.camera.updateProjectionMatrix();
    lights.sun.castShadow = !!qv().sh;
    lights.back = new THREE.DirectionalLight(0xbfd2ff, 0.22); lights.back.position.set(200, 160, -300); scene.add(lights.back);
    // προβολείς ως πραγματικά φώτα: δίνουν γυαλάδα στο «βρεγμένο» χορτάρι
    lights.pts = LAMPS.map(([x, y]) => { const l = new THREE.PointLight(0xffffff, 0.3, 1000, 1); l.position.set(x, 150, y); l.visible = !!qv().pts; scene.add(l); return l; });
    initPost();
    initCore();
    resize();
    addEventListener('resize', resize);
  }
  function resize() {
    if (!renderer) return;
    const W = innerWidth, H = innerHeight, dpr = window.devicePixelRatio || 1;
    const v = qv(); renderer.setPixelRatio(Math.max(1, Math.min(dpr, v.pr, v.prW / W)));
    renderer.setSize(W, H, false);
    camera.aspect = W / H; camera.updateProjectionMatrix();
    sizePost();
  }

  // ---------- θέματα «neon» γηπέδου (ένα ανά γηπεδούχο) ----------
  const LAMPS = [[-40, -70], [PW + 40, -70], [-40, PH + 130], [PW + 40, PH + 130]];
  const THEMES = [
    { id: 'teal', bg: '#03090c', fog: '#071c22', grass: ['#0f3d37', '#13463f', '#0c332e'], hemi: [0x9ff0ff, 0x0c2a24, 0.5], sun: 0xbff8ff, back: 0xff4fd8, lamps: ['#7ff6ff', '#ff6be0', '#7ff6ff', '#9dffcf'], neon: ['#2ef3ff', '#ff3df2', '#ffd23f', '#5cffb0'], sky: ['#020407', '#0a2a33'], crowd: '#8fc7cc' },
    { id: 'violet', bg: '#07040e', fog: '#1a0f33', grass: ['#262252', '#2c275e', '#201c47'], hemi: [0xd8c4ff, 0x1a1238, 0.5], sun: 0xe3d0ff, back: 0x5ce8ff, lamps: ['#d3a6ff', '#ff7ad9', '#8fe9ff', '#d3a6ff'], neon: ['#b46bff', '#ff5ccf', '#62f2ff', '#ffd23f'], sky: ['#05030b', '#2a1450'], crowd: '#a894d6' },
    { id: 'crimson', bg: '#0b0405', fog: '#2a0b10', grass: ['#40211f', '#4a2725', '#361b1a'], hemi: [0xffc2b8, 0x2a1010, 0.5], sun: 0xffd6c6, back: 0xffb03b, lamps: ['#ff8a7a', '#ffc46b', '#ff8a7a', '#ff6b8f'], neon: ['#ff3b5c', '#ffb03b', '#ff7a2f', '#62f2ff'], sky: ['#070203', '#3a0d14'], crowd: '#d49a94' },
    { id: 'salonicup', bg: '#05070a', fog: '#0d1712', grass: ['#1b4a22', '#215528', '#163f1c'], hemi: [0xfff1dc, 0x13261a, 0.58], sun: 0xfff2dd, back: 0xff7a2f, lamps: ['#fff1d0', '#ffb070', '#fff1d0', '#ffd23f'], neon: ['#ff7a2f', '#ffd23f', '#2ef3ff', '#ff3df2'], sky: ['#030405', '#1c1a12'], crowd: '#c9c2b4' },
  ];
  // ΗΜΕΡΑ: ρεαλιστικό στάδιο με ήλιο (τηλεοπτικό στυλ κινητού ποδοσφαίρου) — προεπιλογή
  const DAY = { id: 'day', day: true, bg: '#9cc4e4', fog: '#cfe0ec', grass: ['#477a2b', '#578d34', '#3f6e27'], hemi: [0xeaf2ff, 0x3a5230, 0.55], sun: 0xfff3df, back: 0xdfe9ff, lamps: ['#ffffff', '#ffffff', '#ffffff', '#ffffff'], neon: ['#E05B1F', '#ffffff', '#1f6fe0', '#ffd23f'], sky: ['#4f92d0', '#dbeaf6'], crowd: '#f0f0f0' };
  GL.isDay = () => ((SC.settings && SC.settings.stad) || 'day') === 'day';
  const themeFor = (m) => {
    if (GL.isDay()) return DAY; const id = String((m.teams[0].t && m.teams[0].t.id) || ''); let h = 0; for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return THEMES[h % THEMES.length]; };
  function applyTheme(th) {
    scene.background = new THREE.Color(th.bg);
    scene.fog = th.day ? new THREE.Fog(th.fog, 900, 2600) : new THREE.Fog(th.fog, 420, 1500);
    lights.hemi.color.set(th.hemi[0]); lights.hemi.groundColor.set(th.hemi[1]); lights.hemi.intensity = th.hemi[2];
    lights.sun.color.set(th.sun); lights.sun.intensity = th.day ? 0.78 : 0.42;
    lights.back.color.set(th.back); lights.back.intensity = th.day ? 0.12 : 0.38;
    lights.pts.forEach((l, i) => { l.color.set(th.lamps[i]); l.intensity = th.day ? 0 : 0.3; });
    // μέρα: λιγότερη λάμψη και σκίαση στις γωνίες (καθαρή τηλεοπτική εικόνα)
    if (post) { post.bright.uniforms.th.value = th.day ? 0.97 : 0.86; post.comp.uniforms.vig.value = th.day ? 0.3 : 0.9; }
  }

  // ---------- λάμψη (bloom) + τελικό «χρώμα» της εικόνας ----------
  // Δικό μας απλό post-processing: φωτεινά σημεία → θόλωμα σε 1/4 ανάλυση → πρόσθεση στην εικόνα.
  let post = null;
  const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  function initPost() {
    try {
      const gl2 = renderer.capabilities.isWebGL2;
      const mk = (o) => new THREE.WebGLRenderTarget(4, 4, Object.assign({ depthBuffer: false }, o));
      const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); q.frustumCulled = false;
      const qs = new THREE.Scene(); qs.add(q);
      const sm = (fs, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false });
      post = {
        rt: new THREE.WebGLRenderTarget(4, 4, { samples: gl2 ? qv().ms : 0 }), a: mk(), b: mk(), c: mk(), q, qs, qc: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1),
        bright: sm('uniform sampler2D t; uniform float th; varying vec2 vUv; void main(){ vec3 c = texture2D(t, vUv).rgb; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(th, th + 0.25, l), 1.0); }', { t: { value: null }, th: { value: 0.86 } }),
        blur: sm('uniform sampler2D t; uniform vec2 d; varying vec2 vUv; void main(){ vec3 s = texture2D(t, vUv).rgb * 0.227; s += (texture2D(t, vUv + d * 1.385).rgb + texture2D(t, vUv - d * 1.385).rgb) * 0.316; s += (texture2D(t, vUv + d * 3.23).rgb + texture2D(t, vUv - d * 3.23).rgb) * 0.070; gl_FragColor = vec4(s, 1.0); }', { t: { value: null }, d: { value: new THREE.Vector2() } }),
        comp: sm('uniform sampler2D t; uniform sampler2D bl; uniform sampler2D bl2; uniform float k; uniform float vig; uniform vec3 tint; varying vec2 vUv; void main(){ vec3 c = texture2D(t, vUv).rgb; vec3 g = texture2D(bl, vUv).rgb * 0.6 + texture2D(bl2, vUv).rgb * 0.55; c += g * k; float l = dot(c, vec3(0.299, 0.587, 0.114)); c = mix(vec3(l), c, 1.12); c = c * c * (3.0 - 2.0 * clamp(c, 0.0, 1.0)) * 0.35 + c * 0.65; c *= vec3(1.015, 1.0, 0.985); c *= mix(vec3(1.0), tint, 0.08); vec2 v = vUv - 0.5; c *= 1.0 - dot(v, v) * vig; gl_FragColor = vec4(c, 1.0); }', { t: { value: null }, bl: { value: null }, bl2: { value: null }, k: { value: 1.0 }, vig: { value: 0.9 }, tint: { value: new THREE.Color(1, 1, 1) } }),
      };
    } catch (e) { post = null; }
  }
  function sizePost() {
    if (!post) return;
    const v = renderer.getDrawingBufferSize(new THREE.Vector2());
    post.rt.setSize(v.x, v.y);
    post.a.setSize(Math.max(2, v.x >> 2), Math.max(2, v.y >> 2)); post.b.setSize(Math.max(2, v.x >> 2), Math.max(2, v.y >> 2));
    post.c.setSize(Math.max(2, v.x >> 3), Math.max(2, v.y >> 3));
    post.w = v.x; post.h = v.y;
  }
  function pass(mat, out) { post.q.material = mat; renderer.setRenderTarget(out); renderer.render(post.qs, post.qc); }
  function draw() {
    if (!post || !qv().post) { renderer.setRenderTarget(null); renderer.render(scene, camera); return; }
    renderer.setRenderTarget(post.rt); renderer.render(scene, camera);
    const P = post, wa = P.w >> 2, ha = P.h >> 2;
    P.bright.uniforms.t.value = P.rt.texture; pass(P.bright, P.a);
    P.blur.uniforms.t.value = P.a.texture; P.blur.uniforms.d.value.set(1 / wa, 0); pass(P.blur, P.b);
    P.blur.uniforms.t.value = P.b.texture; P.blur.uniforms.d.value.set(0, 1 / ha); pass(P.blur, P.a);
    // δεύτερο, πιο πλατύ θόλωμα για «φωτοστέφανο» γύρω από τους προβολείς
    P.blur.uniforms.t.value = P.a.texture; P.blur.uniforms.d.value.set(2.5 / wa, 0); pass(P.blur, P.b);
    P.blur.uniforms.t.value = P.b.texture; P.blur.uniforms.d.value.set(0, 2.5 / ha); pass(P.blur, P.c);
    P.comp.uniforms.t.value = P.rt.texture; P.comp.uniforms.bl.value = P.a.texture; P.comp.uniforms.bl2.value = P.c.texture;
    pass(P.comp, null);
  }

  const mat = (c, o = {}) => {
    const k = c + JSON.stringify(o);
    if (!mats.has(k)) mats.set(k, new THREE.MeshLambertMaterial(Object.assign({ color: new THREE.Color(c) }, o)));
    return mats.get(k);
  };
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const tex = (c, rep) => { const t = new THREE.CanvasTexture(c); t.anisotropy = (renderer || GL._pvR) ? Math.min(4, (renderer || GL._pvR).capabilities.getMaxAnisotropy()) : 1; if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); } return t; };

  // ---------- γήπεδο ----------
  const MX0 = -60, MX1 = PW + 60, MY0 = -22, MY1 = PH + 40, PX = 3;
  function pitchTexture(th) {
    const c = canvas((MX1 - MX0) * PX, (MY1 - MY0) * PX), x = c.getContext('2d');
    const T = (wx, wy) => [(wx - MX0) * PX, (wy - MY0) * PX];
    x.fillStyle = th.grass[2]; x.fillRect(0, 0, c.width, c.height);
    const SW = th.day ? 46 : 35;   // φαρδιές λωρίδες κοψίματος στη μέρα
    for (let x0 = -SW, i = 0; x0 < PW + SW; x0 += SW, i++) {
      const a = T(Math.max(x0, -34), -16), b = T(Math.min(x0 + SW, PW + 34), PH + 60);
      x.fillStyle = th.grass[i % 2]; x.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
    }
    // κοψίματα χλοοκοπτικής και στις δύο κατευθύνσεις (σκακιέρα), πολύ απαλά
    for (let y0 = 0, j = 0; y0 < PH; y0 += PH / 8, j++) { const a = T(-34, y0), b = T(PW + 34, y0 + PH / 8); x.fillStyle = j % 2 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.03)'; x.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]); }
    // ίνες συνθετικού χλοοτάπητα: πολλές μικρές γραμμούλες ανοιχτές/σκούρες
    for (let i = 0; i < 26000; i++) { const px = Math.random() * c.width, py = Math.random() * c.height, l = Math.random() < 0.5; x.fillStyle = l ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.07)'; x.fillRect(px, py, 1, 2 + Math.random() * 2); }
    // φθορά: πιο ξερό/πατημένο χορτάρι στη μικρή περιοχή, στο σημείο του πέναλτι και στο κέντρο
    const wear = (wx, wy, rx, ry, a) => { const p = T(wx, wy); x.save(); x.translate(p[0], p[1]); x.scale(1, ry / rx); const g = x.createRadialGradient(0, 0, 0, 0, 0, rx * PX); g.addColorStop(0, `rgba(122,104,58,${a})`); g.addColorStop(0.6, `rgba(110,110,52,${a * 0.45})`); g.addColorStop(1, 'rgba(110,110,52,0)'); x.fillStyle = g; x.fillRect(-rx * PX, -rx * PX, rx * PX * 2, rx * PX * 2); x.restore(); };
    [[10, CY, 20, 34, th.day ? 0.32 : 0.18], [PW - 10, CY, 20, 34, th.day ? 0.32 : 0.18], [56, CY, 9, 9, 0.22], [PW - 56, CY, 9, 9, 0.22], [PW / 2, CY, 16, 16, 0.12], [3, CY, 5, 30, 0.35], [PW - 3, CY, 5, 30, 0.35]].forEach((w) => wear(...w));
    // πατημασιές/κηλίδες σε όλο το γήπεδο
    for (let i = 0; i < 220; i++) { const wx = Math.random() * PW, wy = Math.random() * PH; wear(wx, wy, 2 + Math.random() * 5, 2 + Math.random() * 5, 0.05 + Math.random() * 0.05); }
    x.strokeStyle = 'rgba(245,245,245,0.92)'; x.lineWidth = 0.7 * PX; x.beginPath();
    const L = (a, b) => { const p = T(a[0], a[1]), q = T(b[0], b[1]); x.moveTo(p[0], p[1]); x.lineTo(q[0], q[1]); };
    const rect = (x0, y0, x1, y1) => { L([x0, y0], [x1, y0]); L([x1, y0], [x1, y1]); L([x1, y1], [x0, y1]); L([x0, y1], [x0, y0]); };
    rect(0, 0, PW, PH); L([PW / 2, 0], [PW / 2, PH]);
    // ζώνη αλλαγών: δύο μικρές γραμμές στην πλάγια γραμμή, δεξιά κι αριστερά από το κέντρο
    [PW / 2 - 14, PW / 2 + 14].forEach((zx) => L([zx, -2.5], [zx, 1.5]));
    rect(0, CY - 85, 80, CY + 85); rect(PW - 80, CY - 85, PW, CY + 85);
    rect(0, CY - 48, 26, CY + 48); rect(PW - 26, CY - 48, PW, CY + 48);
    const arc = (cx, cy, r, a0, a1) => { const p = T(cx, cy); x.moveTo(p[0] + Math.cos(a0) * r * PX, p[1] + Math.sin(a0) * r * PX); x.arc(p[0], p[1], r * PX, a0, a1); };
    arc(PW / 2, CY, 44, 0, Math.PI * 2);
    arc(56, CY, 34, -0.78, 0.78); arc(PW - 56, CY, 34, Math.PI - 0.78, Math.PI + 0.78);
    arc(0, 0, 5, 0, Math.PI / 2); arc(PW, 0, 5, Math.PI / 2, Math.PI); arc(0, PH, 5, -Math.PI / 2, 0); arc(PW, PH, 5, Math.PI, Math.PI * 1.5);
    x.stroke();
    // τεχνικές περιοχές μπροστά από τους πάγκους (διακεκομμένες)
    x.setLineDash([2 * PX, 1.6 * PX]); x.lineWidth = 0.5 * PX; x.strokeStyle = 'rgba(245,245,245,0.75)'; x.beginPath();
    [[PW / 2 - 96, PW / 2 - 40], [PW / 2 + 40, PW / 2 + 96]].forEach(([a, b]) => { L([a, -13], [a, -2]); L([a, -2], [b, -2]); L([b, -2], [b, -13]); });
    x.stroke(); x.setLineDash([]);
    x.fillStyle = '#f5f5f5';
    [[PW / 2, CY], [56, CY], [PW - 56, CY]].forEach(([a, b]) => { const p = T(a, b); x.beginPath(); x.arc(p[0], p[1], PX * 0.9, 0, 7); x.fill(); });
    return tex(c);
  }

  // λεπτομέρεια χορτου (επαναλαμβανόμενη υφή με «λεπίδες»), φαίνεται μόνο κοντά στην κάμερα — σβήνει στο βάθος
  function detailTex() {
    const k = 'grassdet'; if (texCache.has(k)) return texCache.get(k);
    const c = canvas(256, 256), x = c.getContext('2d');
    x.fillStyle = '#808080'; x.fillRect(0, 0, 256, 256);
    let s = 77; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 9000; i++) { const px = r() * 256, py = r() * 256, l = r(), a = r() * 0.8 - 0.4, len = 3 + r() * 6;
      x.strokeStyle = l < 0.5 ? `rgba(30,30,30,${0.18 + r() * 0.2})` : `rgba(235,235,235,${0.15 + r() * 0.2})`; x.lineWidth = 0.9;
      x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.sin(a) * len, py - Math.cos(a) * len); x.stroke();
      // επανάληψη στις άκρες για να «δένει» χωρίς ραφή
      if (px > 246 || py < 10) { x.beginPath(); x.moveTo(px - (px > 246 ? 256 : 0), py + (py < 10 ? 256 : 0)); x.lineTo(px - (px > 246 ? 256 : 0) + Math.sin(a) * len, py + (py < 10 ? 256 : 0) - Math.cos(a) * len); x.stroke(); } }
    const t = tex(c, [1, 1]); t.wrapS = t.wrapT = THREE.RepeatWrapping; texCache.set(k, t); return t;
  }
  function grassDetail(m) {
    const det = detailTex();
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uDet = { value: det };
      sh.vertexShader = 'varying vec3 vWP;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = 'uniform sampler2D uDet;\nvarying vec3 vWP;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        { float dv = length(vViewPosition);
          float f = 1.0 - smoothstep(60.0, 260.0, dv);
          float d1 = texture2D(uDet, vWP.xz / 9.0).r, d2 = texture2D(uDet, vWP.xz / 37.0 + 0.31).r;
          diffuseColor.rgb *= mix(1.0, 0.7 + 0.6 * d1, f * 0.85) * (0.9 + 0.2 * d2); }`);
    };
    m.customProgramCacheKey = () => 'sca-grass';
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
      const day = built && built.th && built.th.day;
      x.fillStyle = day ? (on ? '#ffffff' : '#20275a') : on ? '#E05B1F' : '#0B0B0E'; x.fillRect(i * w, 0, w - 3, h);
      if (!day) { x.fillStyle = 'rgba(0,0,0,0.2)'; for (let y = 1; y < h; y += 3) x.fillRect(i * w, y, w - 3, 1); }
      x.save(); x.beginPath(); x.rect(i * w, 0, w - 3, h); x.clip();
      x.fillStyle = day ? (on ? '#E05B1F' : '#ffffff') : on ? '#0B0B0E' : '#FF7A2F'; x.font = day ? `900 ${Math.round(h * 0.62)}px "Roboto Condensed", sans-serif` : `${Math.round(h * 0.55)}px "Press Start 2P", monospace`; x.textAlign = 'center'; x.textBaseline = 'middle';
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

  // ---------- ζωντανή κερκίδα (θεατές σε 3D, ένα draw call) ----------
  // άτλαντας: 16 είδη θεατών (6 γηπεδούχοι, 6 φιλοξενούμενοι, 4 ουδέτεροι) × 2 στάσεις (χέρια κάτω / χέρια ψηλά με κασκόλ)
  function crowdAtlas(m) {
    const CW = 64, CH = 128, c = canvas(CW * 16, CH * 2), x = c.getContext('2d');
    let s = 4242; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const NEU = ['#2a2a33', '#4a4a58', '#7a1e1e', '#1e3a7a', '#dddddd', '#3b5a2a'];
    for (let v = 0; v < 16; v++) {
      const team = v < 6 ? 0 : v < 12 ? 1 : 2, k = team < 2 ? m.teams[team].kit : null;
      const shirt = k ? (v % 3 === 2 ? k.second || '#111' : k.shirt) : NEU[v % NEU.length];
      const band = k ? (v % 3 === 1 ? k.second || '#111' : null) : null;
      const skin = SC.SKINS[(rnd() * 6) | 0], hair = SC.HAIRS[(rnd() * 7) | 0], cap = rnd() < 0.25;
      const topV = k ? shirt : ['#2b2f3a', '#3a3f4f', '#5a2f2f', '#2f4a5a', '#e7e2d6', '#556b2f', '#6b4f2f', '#1d1d22'][(rnd() * 8) | 0];
      for (let up = 0; up < 2; up++) {
        const ox = v * CW, oy = up ? 0 : CH;   // πάνω μισό = χέρια ψηλά
        x.save(); x.translate(ox, oy); x.scale(2, 2);
        // κορμός: ώμοι, φωτοσκίαση από πάνω-αριστερά, λαιμόκοψη
        const top = topV;
        x.fillStyle = top; x.beginPath(); x.moveTo(8, 48); x.lineTo(8, 27); x.quadraticCurveTo(8, 21, 13, 21); x.lineTo(19, 21); x.quadraticCurveTo(24, 21, 24, 27); x.lineTo(24, 48); x.closePath(); x.fill();
        if (band) { x.fillStyle = band; x.fillRect(8, 31, 16, 4); }
        if (k && v % 3 === 0) { x.fillStyle = k.second || '#fff'; x.fillRect(15, 24, 2, 3); x.font = '700 7px sans-serif'; x.textAlign = 'center'; x.fillText(String(((v * 7) % 30) + 1), 16, 40); }
        const gs = x.createLinearGradient(8, 0, 24, 0); gs.addColorStop(0, 'rgba(255,255,255,0.12)'); gs.addColorStop(0.5, 'rgba(0,0,0,0)'); gs.addColorStop(1, 'rgba(0,0,0,0.28)'); x.fillStyle = gs; x.fillRect(8, 21, 16, 27);
        x.fillStyle = skin; x.beginPath(); x.moveTo(13.5, 21); x.lineTo(18.5, 21); x.lineTo(16, 24); x.closePath(); x.fill();
        // χέρια
        x.fillStyle = shirt;
        x.fillStyle = top;
        if (up) { x.fillRect(3, 6, 5, 18); x.fillRect(24, 6, 5, 18); x.fillStyle = skin; x.beginPath(); x.arc(5.5, 4.5, 2.7, 0, 7); x.arc(26.5, 4.5, 2.7, 0, 7); x.fill();
          // κασκόλ ανάμεσα στα χέρια (για τους οπαδούς)
          if (k) { x.fillStyle = k.shirt; x.fillRect(4, 3, 24, 3); x.fillStyle = k.second || '#fff'; for (let i = 6; i < 28; i += 6) x.fillRect(i, 3, 3, 3); } }
        else { x.fillRect(4, 23, 5, 16); x.fillRect(23, 23, 5, 16); x.fillStyle = skin; x.beginPath(); x.arc(6.5, 40, 2.6, 0, 7); x.arc(25.5, 40, 2.6, 0, 7); x.fill();
          if (k && v % 2 === 0) { x.fillStyle = k.shirt; x.fillRect(11, 22, 4, 16); x.fillStyle = k.second || '#fff'; x.fillRect(11, 26, 4, 3); x.fillRect(11, 33, 4, 3); } }
        // κεφάλι
        x.fillStyle = skin; x.fillRect(14.5, 18, 3, 4);
        x.fillStyle = skin; x.beginPath(); x.ellipse(16, 14.5, 5.2, 6, 0, 0, 7); x.fill();
        const hs = v % 4;
        x.fillStyle = cap ? (k ? k.shirt : '#222') : hair; x.beginPath();
        if (cap) { x.arc(16, 13, 5.6, Math.PI, 0); x.fill(); x.fillRect(16, 11.6, 8, 1.8); }
        else if (hs === 0) { x.arc(16, 13, 5.5, Math.PI * 1.05, -0.05); x.fill(); }
        else if (hs === 1) { x.arc(16, 13.5, 5.8, Math.PI * 0.9, 0.1); x.fill(); x.fillRect(10.3, 13, 2, 7); x.fillRect(19.7, 13, 2, 7); }
        else if (hs === 2) { x.globalAlpha = 0.5; x.arc(16, 12, 5.3, Math.PI, 0); x.fill(); x.globalAlpha = 1; }
        else { x.arc(16, 12.5, 5.6, Math.PI, 0); x.fill(); }
        // πρόσωπο: μάτια, φρύδια, στόμα (ανοιχτό όταν πανηγυρίζει), σκιά δεξιά
        x.fillStyle = 'rgba(20,14,10,0.75)'; x.fillRect(13.3, 14.3, 1.4, 1.2); x.fillRect(17.3, 14.3, 1.4, 1.2);
        x.fillStyle = 'rgba(20,14,10,0.35)'; x.fillRect(12.8, 13.1, 2.2, 0.6); x.fillRect(17, 13.1, 2.2, 0.6);
        x.fillStyle = up ? 'rgba(60,10,10,0.8)' : 'rgba(90,40,30,0.5)'; if (up) { x.beginPath(); x.ellipse(16, 18, 1.3, 1.1, 0, 0, 7); x.fill(); } else x.fillRect(14.8, 17.6, 2.4, 0.6);
        x.fillStyle = 'rgba(0,0,0,0.16)'; x.beginPath(); x.ellipse(18.6, 15, 2.6, 5.4, 0, 0, 7); x.fill();
        // κάθισμα / πόδια (σκούρο)
        x.fillStyle = '#121219'; x.fillRect(6, 48, 20, 6);
        x.restore();
      }
    }
    const t = tex(c); t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; return t;
  }
  function crowdMaterial(map) {
    return new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uMap: { value: null }, uT: { value: 0 }, uExc: { value: new THREE.Vector3(0.06, 0.06, 0.06) }, uUp: { value: new THREE.Vector3() }, uTint: { value: new THREE.Color(1, 1, 1) } }]),
      vertexShader: `attribute vec4 aD; uniform float uT; uniform vec3 uExc; uniform vec3 uUp; varying vec2 vUv; varying vec3 vVar;
        #include <fog_pars_vertex>
        void main() {
          float e = aD.y < 0.5 ? uExc.x : (aD.y < 1.5 ? uExc.y : uExc.z);
          float u = aD.y < 0.5 ? uUp.x : (aD.y < 1.5 ? uUp.y : uUp.z);
          float up = step(aD.w, u);
          vec3 p = position;
          // πανηγυρισμός: πηδάνε με λίγο διαφορετικό ρυθμό ο καθένας· σε ηρεμία ελαφρύ λίκνισμα
          p.y += e * max(0.0, sin(uT * (6.5 + aD.w * 4.0) + aD.z)) * 1.6 + sin(uT * 1.1 + aD.z) * 0.08;
          p.x += sin(uT * 0.7 + aD.z * 2.0) * 0.15 * (1.0 - e);
          vUv = vec2((uv.x + aD.x) / 16.0, (uv.y + up) / 2.0);
          float h = fract(aD.z * 7.131 + aD.w * 3.7); vVar = vec3(0.8 + 0.32 * h) * vec3(1.0 + 0.06 * sin(aD.z * 11.0), 1.0, 1.0 + 0.06 * cos(aD.z * 13.0)) * mix(0.72, 1.0, uv.y);
          vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `uniform sampler2D uMap; uniform vec3 uTint; varying vec2 vUv; varying vec3 vVar;
        #include <fog_pars_fragment>
        void main() { vec4 c = texture2D(uMap, vUv); if (c.a < 0.5) discard; gl_FragColor = vec4(c.rgb * uTint * vVar, 1.0);
          #include <fog_fragment>
        }`,
      fog: true,
    });
  }
  // θέσεις θεατών πάνω σε μια (κεκλιμένη) κερκίδα: σειρές καθισμάτων, κενές θέσεις, τμήματα ανά ομάδα
  function seatSpots(plane, v0, v1, rowSp, colSp, teamFn, out, rnd) {
    plane.updateMatrixWorld(true);
    const W = plane.scale.x, H = plane.scale.y, n = new THREE.Vector3(0, 0, 1).transformDirection(plane.matrixWorld);
    let row = 0;
    for (let v = v0; v < v1; v += rowSp / H, row++) for (let u = -0.5 + ((row % 2) * colSp) / W / 2; u < 0.5; u += colSp / W) {
      if (rnd() < 0.08) continue; // άδεια θέση
      const p = new THREE.Vector3(u, v, 0).applyMatrix4(plane.matrixWorld);
      const nn = n.clone(); if (nn.x * (PW / 2 - p.x) + nn.z * (PH / 2 - p.z) < 0) nn.negate();
      // διάδρομοι (σκάλες) κάθε ~60 μονάδες
      if (Math.abs(((u * W) % 60 + 60) % 60 - 30) < colSp * 0.6) continue;
      out.push({ p: p.add(nn.clone().multiplyScalar(0.5)), yaw: Math.atan2(nn.x, nn.z), team: teamFn(p, rnd) });
    }
  }
  function buildCrowd3D(root, m, planes, q, extra) {
    let s = 9001; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const spots = (extra || []).slice(), k = (QL[q] || QL.high).crowd;
    const sideTeam = (p, r) => (r() < 0.22 ? 2 : p.x < PW / 2 ? 0 : 1);
    seatSpots(planes.main, -0.47, 0.3, 6.2 * k, 4.3 * k, sideTeam, spots, rnd);
    planes.ends.forEach((e, i) => seatSpots(e, -0.46, 0.22, 6.4 * k, 4.4 * k, (p, r) => (r() < 0.12 ? 2 : i), spots, rnd));
    const g = new THREE.PlaneGeometry(1, 1); g.translate(0, 0.5, 0);
    const aD = new Float32Array(spots.length * 4);
    spots.forEach((sp, i) => { const v = sp.v != null ? sp.v : sp.team === 2 ? 12 + ((rnd() * 4) | 0) : sp.team * 6 + ((rnd() * 6) | 0); aD.set([v, sp.team, rnd() * 6.28, rnd()], i * 4); });
    g.setAttribute('aD', new THREE.InstancedBufferAttribute(aD, 4));
    const matC = crowdMaterial(); matC.uniforms.uMap.value = crowdAtlas(m);
    const im = new THREE.InstancedMesh(g, matC, spots.length);
    const o = new THREE.Object3D();
    spots.forEach((sp, i) => { o.position.copy(sp.p); o.rotation.set(0, sp.yaw, 0); o.scale.set(3.6, 7.2, 1); o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
    im.frustumCulled = false; root.add(im);
    return { im, mat: matC, n: spots.length, exc: [0.06, 0.06, 0.06], up: [0, 0, 0] };
  }
  // κερκίδα χωρίς κόσμο: σειρές καθισμάτων, διάδρομοι, είσοδοι (ο κόσμος μπαίνει από πάνω σε 3D)
  function seatTexture(W, day) {
    const c = canvas(1800, 300), x = c.getContext('2d'), H = 300, roof = 48, px = 1800 / W;
    const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, day ? '#3a3f4a' : '#0d0f16'); g.addColorStop(1, day ? '#4a505c' : '#1b1d26'); x.fillStyle = g; x.fillRect(0, 0, 1800, H);
    const rows = 13, rh = (H - roof) / rows;
    for (let r = 0; r < rows; r++) { const y = roof + r * rh; x.fillStyle = day ? (r % 2 ? '#7a2b14' : '#8a3218') : r % 2 ? '#262a35' : '#2c303c'; x.fillRect(0, y, 1800, rh * 0.62); x.fillStyle = '#0c0d12'; x.fillRect(0, y + rh * 0.62, 1800, rh * 0.38); }
    // μωσαϊκό από καθίσματα: SALONICUP (φαίνεται ανάμεσα στον κόσμο)
    x.font = `bold ${Math.round((H - roof) * 0.7)}px "Roboto Condensed", sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = 'rgba(224,91,31,0.3)';
    x.fillText('SALONICUP', 900, roof + (H - roof) / 2);
    // διάδρομοι/σκάλες κάθε 60 μονάδες και είσοδοι (vomitories)
    for (let k = -30; k < W; k += 60) {
      const X = (k + W / 2 + 30) * px - 0.5 * W * px + 900 - 900; const Xc = ((k + 30) / W + 0.5) * 1800;
      x.fillStyle = '#3a3e4a'; x.fillRect(Xc - 4, roof, 8, H - roof);
      for (let y = roof; y < H; y += 6) { x.fillStyle = '#4a4f5c'; x.fillRect(Xc - 4, y, 8, 2); }
      if (((k / 60) | 0) % 3 === 0) { x.fillStyle = '#050508'; x.fillRect(Xc - 14, roof + (H - roof) * 0.42, 28, (H - roof) * 0.16); }
    }
    // στέγη με προβολείς
    x.fillStyle = '#07080c'; x.fillRect(0, 0, 1800, roof); x.fillStyle = '#24262f'; x.fillRect(0, roof - 3, 1800, 3);
    for (let lx = 30; lx < 1800; lx += 90) { const gr = x.createRadialGradient(lx, roof - 4, 0, lx, roof - 4, 30); gr.addColorStop(0, 'rgba(255,250,225,0.55)'); gr.addColorStop(1, 'rgba(255,250,225,0)'); x.fillStyle = gr; x.fillRect(lx - 30, roof - 34, 60, 60); x.fillStyle = '#fffbe6'; x.fillRect(lx - 7, roof - 5, 14, 2); }
    return tex(c);
  }
  function seatTile() {
    const c = canvas(64, 48), x = c.getContext('2d');
    for (let r = 0; r < 8; r++) { x.fillStyle = r % 2 ? '#262a35' : '#2c303c'; x.fillRect(0, r * 6, 64, 4); x.fillStyle = '#0c0d12'; x.fillRect(0, r * 6 + 4, 64, 2); }
    x.fillStyle = '#3a3e4a'; x.fillRect(30, 0, 4, 48);
    return tex(c, [8, 4]);
  }
  // τούνελ εισόδου των ομάδων στο κέντρο, κάτω από την κερκίδα
  function tunnel(root, th) {
    const g = new THREE.Group(); g.position.set(PW / 2, 0, -17);
    const sh = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.2, 10, 18, 1, true, -Math.PI / 2, Math.PI), new THREE.MeshLambertMaterial({ color: '#E05B1F', side: THREE.DoubleSide }));
    sh.rotation.x = Math.PI / 2; sh.position.set(0, 0, 5); g.add(sh);
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(5.3, 5.3, 1, 18, 1, true, -Math.PI / 2, Math.PI), new THREE.MeshBasicMaterial({ color: th.neon[1], side: THREE.DoubleSide }));
    stripe.rotation.x = Math.PI / 2; stripe.position.set(0, 0, 9.6); g.add(stripe);
    const hole = new THREE.Mesh(geo.plane, new THREE.MeshBasicMaterial({ color: '#030305' })); hole.scale.set(10, 5.2, 1); hole.position.set(0, 2.6, 0.3); g.add(hole);
    root.add(g);
  }
  // σημαία που κυματίζει (κίνηση στον vertex shader)
  function clothMat(a, b, stripes) {
    return new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uT: { value: 0 }, uA: { value: new THREE.Color(a) }, uB: { value: new THREE.Color(b) }, uS: { value: stripes }, uAmp: { value: 1 } }]),
      vertexShader: `uniform float uT; uniform float uAmp; varying vec2 vUv; varying float vSh;
        #include <fog_pars_vertex>
        void main() { vUv = uv; vec3 p = position; float w = sin(uv.x * 7.0 - uT * 5.0 + position.y * 2.0); p.z += w * uv.x * 0.22 * uAmp; p.y -= uv.x * uv.x * 0.08; vSh = 0.8 + 0.2 * w;
          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `uniform vec3 uA; uniform vec3 uB; uniform float uS; varying vec2 vUv; varying float vSh;
        #include <fog_pars_fragment>
        void main() { float k = uS > 0.5 ? step(0.5, fract(vUv.x * 1.5)) : step(0.36, vUv.y) * step(vUv.y, 0.64); gl_FragColor = vec4(mix(uA, uB, k) * vSh, 1.0);
          #include <fog_fragment>
        }`,
      fog: true, side: THREE.DoubleSide,
    });
  }
  function flag(root, x, y, z, yaw, w, h, a, b, stripes, pole = 12) {
    const p = new THREE.Mesh(geo.cyl, mat('#d9d9d9')); seg(p, [x, z, y], [x, z, y + pole], 0.22); root.add(p);
    const m = clothMat(a, b, stripes);
    const f = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 12, 2), m);
    f.geometry.translate(0.5, -0.5, 0); f.scale.set(w, h, 1); f.position.set(x, y + pole, z); f.rotation.y = yaw; root.add(f);
    return m;
  }
  // πάγκος ομάδας: πλάτη, κάθισμα, διάφανο σκέπαστρο και αναπληρωματικοί με τη φανέλα της ομάδας
  function dugout(root, x, T, crowdTex) {
    const g = new THREE.Group(); g.position.set(x, 0, -11);
    const box = (w, h, d, c, px, py, pz, o) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), o || mat(c)); b.position.set(px, py, pz); g.add(b); return b; };
    box(30, 6, 0.6, '#14161d', 0, 3, -3.2);
    box(30, 1, 2.4, T.kit.shirt, 0, 2.2, -1.8);
    const glass = new THREE.MeshPhongMaterial({ color: '#9fd3ff', transparent: true, opacity: 0.28, shininess: 80, specular: new THREE.Color('#ffffff'), depthWrite: false, side: THREE.DoubleSide });
    const roof = box(31, 0.35, 5.5, null, 0, 7.4, -0.8, glass); roof.rotation.x = 0.12;
    box(0.35, 7, 5.5, null, -15.4, 3.6, -0.8, glass); box(0.35, 7, 5.5, null, 15.4, 3.6, -0.8, glass);
    box(30.6, 0.3, 0.3, '#2a2d36', 0, 7.3, 1.9);
    root.add(g);
    return g;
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
  // ---------- παίκτης 3D: σώμα με καμπύλες, φανέλα με νούμερο, πρόσωπο, μαλλιά ----------
  const texCache = new Map();
  const lathe = (pts, seg = 12) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  function bodyGeo() {
    if (geo.torsoL) return;
    geo.torsoL = lathe([[0.84, -0.5], [0.82, -0.28], [0.88, -0.05], [0.97, 0.18], [1.0, 0.33], [0.9, 0.45], [0.62, 0.52], [0.36, 0.55]], 18);
    geo.shortsL = lathe([[0.98, -0.5], [0.95, -0.1], [0.88, 0.5]], 16);
    geo.thighL = lathe([[0.74, -0.5], [0.9, -0.15], [1.0, 0.25], [0.97, 0.5]], 12);   // γόνατο (κάτω) → ισχίο (πάνω)
    geo.calfL = lathe([[0.58, -0.5], [0.66, -0.2], [0.98, 0.18], [0.92, 0.38], [0.78, 0.5]], 12); // αστράγαλος → γόνατο
    geo.armL = lathe([[0.74, -0.5], [0.88, 0.0], [1.0, 0.35], [0.92, 0.5]], 10);
    geo.foreL = lathe([[0.62, -0.5], [0.82, 0.1], [0.9, 0.5]], 10);
    geo.head = new THREE.SphereGeometry(1, 16, 12);
    geo.capH = new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.52);
    geo.joint = new THREE.SphereGeometry(1, 8, 6);
    geo.box = new THREE.BoxGeometry(1, 1, 1);
  }
  // φανέλα: χρώματα/σχέδιο ομάδας, γιακάς, σήμα στο στήθος, νούμερο στην πλάτη (u = 0.5)
  function shirtTex(kit, num) {
    const k = 'sh' + kit.shirt + kit.second + kit.pat + kit.gk + num;
    if (texCache.has(k)) return texCache.get(k);
    const c = canvas(256, 128), x = c.getContext('2d');
    x.fillStyle = kit.shirt; x.fillRect(0, 0, 256, 128);
    const sec = kit.second && kit.second !== '#111318' ? kit.second : SC.shade(kit.shirt, -0.35);
    if (!kit.gk && kit.pat === 'stripes') { x.fillStyle = sec; for (let i = 0; i < 256; i += 32) x.fillRect(i + 8, 0, 14, 128); }
    else if (!kit.gk && kit.pat === 'hoops') { x.fillStyle = sec; for (let i = 6; i < 128; i += 26) x.fillRect(0, i, 256, 11); }
    else if (!kit.gk && kit.pat === 'halves') { x.fillStyle = sec; x.fillRect(0, 0, 64, 128); x.fillRect(192, 0, 64, 128); }
    else if (!kit.gk && kit.pat === 'sash') { x.fillStyle = sec; x.beginPath(); x.moveTo(0, 0); x.lineTo(40, 0); x.lineTo(90, 128); x.lineTo(50, 128); x.fill(); }
    // ελαφριά σκίαση υφάσματος
    const g = x.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, 'rgba(255,255,255,0.10)'); g.addColorStop(0.55, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.22)');
    x.fillStyle = g; x.fillRect(0, 0, 256, 128);
    x.fillStyle = sec; x.fillRect(0, 0, 256, 7); // γιακάς
    const light = SC.lum(kit.shirt) > 0.55;
    const ink = light ? '#15161c' : '#ffffff';
    if (num != null) {
      x.font = '700 46px "Roboto Condensed", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.lineWidth = 5; x.strokeStyle = light ? 'rgba(255,255,255,0.6)' : 'rgba(0,0,0,0.45)'; x.strokeText(String(num), 128, 62);
      x.fillStyle = ink; x.fillText(String(num), 128, 62);
      x.font = '700 16px "Roboto Condensed", sans-serif'; x.fillText(String(num), 22, 44);
    }
    x.fillStyle = light ? '#15161c' : '#ffd23f'; x.beginPath(); x.arc(232, 40, 6, 0, 7); x.fill(); // σήμα
    const t = tex(c); texCache.set(k, t); return t;
  }
  // πρόσωπο σε υφή σφαίρας: μπροστά = u 0.25
  function faceTex(look) {
    const k = 'fc' + look.skin + look.hair + look.style + look.beard;
    if (texCache.has(k)) return texCache.get(k);
    const c = canvas(256, 128), x = c.getContext('2d');
    x.fillStyle = look.skin; x.fillRect(0, 0, 256, 128);
    const cx = 64, hair = look.hair;
    // μαλλιά στο πάνω/πίσω μέρος (ανάλογα με το στυλ)
    const bald = look.style === 1;
    x.fillStyle = hair;
    if (!bald) { x.fillRect(0, 0, 256, 34); x.beginPath(); x.ellipse(192, 34, 70, 34, 0, 0, Math.PI); x.fill(); x.fillRect(0, 0, 24, 58); x.fillRect(104, 0, 24, 58); }
    else { x.globalAlpha = 0.35; x.fillRect(0, 0, 256, 30); x.globalAlpha = 1; }
    // φρύδια, μάτια, μύτη, στόμα
    x.fillStyle = SC.shade(hair, -0.2);
    x.fillRect(cx - 24, 50, 15, 4); x.fillRect(cx + 9, 50, 15, 4);
    x.fillStyle = '#ffffff'; x.fillRect(cx - 22, 57, 11, 7); x.fillRect(cx + 11, 57, 11, 7);
    x.fillStyle = '#1b1410'; x.fillRect(cx - 18, 57, 6, 7); x.fillRect(cx + 13, 57, 6, 7);
    x.fillStyle = SC.shade(look.skin, -0.22); x.fillRect(cx - 3, 62, 6, 14);
    x.fillStyle = SC.shade(look.skin, -0.4); x.fillRect(cx - 10, 84, 20, 4);
    if (look.beard) { x.globalAlpha = 0.8; x.fillStyle = hair; x.beginPath(); x.ellipse(cx, 92, 30, 18, 0, 0, Math.PI * 2); x.fill(); x.fillStyle = look.skin; x.fillRect(cx - 9, 83, 18, 6); x.globalAlpha = 1; }
    // αυτιά (σκιά στα πλάγια)
    x.fillStyle = SC.shade(look.skin, -0.12); x.fillRect(cx + 56, 58, 10, 18); x.fillRect(cx - 66 + 256, 58, 10, 18);
    const t = tex(c); texCache.set(k, t); return t;
  }
  const pmat = (o) => new THREE.MeshPhongMaterial(Object.assign({ shininess: 8, specular: new THREE.Color('#0c0c0c') }, o));
  const manKey = (o) => (o.num ?? '') + '|' + (o.look ? o.look.skin + o.look.hair + o.look.style + o.look.beard + o.look.boots + JSON.stringify(o.look.body || '') : '') + '|' + (o.kit ? o.kit.shirt + o.kit.pat : '') + '|' + (o.name || '');
  function man(o) {
    bodyGeo();
    const g = new THREE.Group(), kit = o.kit || { shirt: '#111', second: '#ffd23f', shorts: '#111', socks: '#111' }, look = o.look || {};
    const isRef = !o.team;
    const skin = pmat({ color: look.skin || '#e3b08a', shininess: 16, specular: new THREE.Color('#2a2a2a') });
    const shirtM = pmat({ map: shirtTex(kit, isRef ? null : o.num) });
    const sleeveM = pmat({ color: kit.shirt });
    const shortsM = pmat({ color: kit.shorts });
    const sockM = pmat({ color: kit.socks || kit.shirt });
    const bootM = pmat({ color: look.boots || '#111', shininess: 40, specular: new THREE.Color('#555') });
    const gloveM = pmat({ color: '#f2f2f2' });
    const hairM = pmat({ color: look.hair || '#222', shininess: 20 });
    const M = (geom, m) => { const x = new THREE.Mesh(geom, m); x.matrixAutoUpdate = false; x.castShadow = true; g.add(x); return x; };
    const parts = {
      legs: [0, 1].map(() => ({ shorts: M(geo.thighL, shortsM), thigh: M(geo.thighL, skin), calf: M(geo.calfL, sockM), boot: M(geo.joint, bootM) })),
      arms: [0, 1].map(() => ({ sleeve: M(geo.armL, kit.gk ? shirtM : sleeveM), up: M(geo.armL, kit.gk ? sleeveM : skin), fore: M(geo.foreL, kit.gk ? sleeveM : skin), hand: M(geo.joint, kit.gk ? gloveM : skin) })),
      torso: M(geo.torsoL, shirtM), shorts: M(geo.shortsL, shortsM), neck: M(geo.cyl, skin),
      head: M(geo.head, pmat({ map: faceTex(look), shininess: 14 })),
      hair: null, hair2: null, shadow: blob(),
    };
    // όγκος μαλλιών ανά στυλ: 0 κοντά, 1 ξυρισμένο, 2 μακριά, 3 μοϊκάνα, 4 σγουρά
    const st = look.style || 0;
    if (st === 0) parts.hair = M(geo.capH, hairM);
    if (st === 2) { parts.hair = M(geo.capH, hairM); parts.hair2 = M(geo.box, hairM); }
    if (st === 3) parts.hair2 = M(geo.box, hairM);
    if (st === 4) parts.hair = M(geo.head, hairM);
    parts.shadow.material.opacity = 0.7; g.add(parts.shadow);
    return { g, parts, st, key: manKey(o) };
  }
  // ορθοκανονική βάση: Y = άξονας, Z = μπροστά (προς την κατεύθυνση του παίκτη)
  const _B = {};
  function place(mesh, a, b, fwd, rx, rz) {
    const Y = _B.Y || (_B.Y = new THREE.Vector3()), Z = _B.Z || (_B.Z = new THREE.Vector3()), X = _B.X || (_B.X = new THREE.Vector3());
    Y.set(b[0] - a[0], b[2] - a[2], b[1] - a[1]); const len = Math.max(0.05, Y.length()); Y.divideScalar(len);
    Z.set(fwd[0], 0, fwd[1]); Z.addScaledVector(Y, -Z.dot(Y));
    if (Z.lengthSq() < 1e-4) Z.set(0, 0, 1).addScaledVector(Y, -Y.z);
    Z.normalize(); X.crossVectors(Y, Z).normalize();
    mesh.matrix.makeBasis(X.multiplyScalar(rx), Y.multiplyScalar(len), Z.multiplyScalar(rz ?? rx));
    mesh.matrix.setPosition((a[0] + b[0]) / 2, (a[2] + b[2]) / 2, (a[1] + b[1]) / 2);
    mesh.matrixWorldNeedsUpdate = true;
  }
  function ball3(mesh, c, sx, sy, sz, fwd) {
    const Z = _B.Z2 || (_B.Z2 = new THREE.Vector3()), X = _B.X2 || (_B.X2 = new THREE.Vector3()), Y = _B.Y2 || (_B.Y2 = new THREE.Vector3(0, 1, 0));
    Y.set(0, 1, 0); Z.set(fwd[0], 0, fwd[1]).normalize(); X.crossVectors(Y, Z).normalize();
    mesh.matrix.makeBasis(X.multiplyScalar(sx), Y.multiplyScalar(sy), Z.multiplyScalar(sz));
    mesh.matrix.setPosition(c[0], c[2], c[1]); mesh.matrixWorldNeedsUpdate = true;
  }
  function pose(m, o, Mn) {
    const { J, W, mix } = SC.R.rig(m, o), P = Mn.parts;
    const o0 = W([0, 0, 0]), o1 = W([0, 1, 0]);
    let fwd = [o1[0] - o0[0], o1[1] - o0[1]]; { const l = Math.hypot(fwd[0], fwd[1]) || 1; fwd = [fwd[0] / l, fwd[1] / l]; }
    J.legs.forEach((lg, i) => {
      const L = P.legs[i], H = W(lg.hip), K = W(lg.knee), A = W(lg.ank), T = W(lg.toe);
      const sh = W(mix(lg.hip, lg.knee, 0.42));
      place(L.shorts, W(mix(lg.hip, lg.knee, 0.4)), W(mix(lg.hip, lg.knee, -0.05)), fwd, 0.92, 0.92);
      place(L.thigh, K, sh, fwd, 0.86, 0.86);
      place(L.calf, A, K, fwd, 0.66, 0.66);
      ball3(L.boot, [(A[0] * 0.45 + T[0] * 0.55), (A[1] * 0.45 + T[1] * 0.55), Math.max(0.45, (A[2] + T[2]) / 2)], 0.62, 0.48, 1.25, [T[0] - A[0] || fwd[0], T[1] - A[1] || fwd[1]]);
    });
    J.arms.forEach((ar, i) => {
      const L = P.arms[i], S = W(ar.sh), E = W(ar.el), Hd = W(ar.hd);
      place(L.sleeve, W(mix(ar.sh, ar.el, 0.42)), S, fwd, 0.66, 0.66);
      place(L.up, E, W(mix(ar.sh, ar.el, 0.38)), fwd, 0.52, 0.52);
      place(L.fore, Hd, E, fwd, 0.47, 0.47);
      L.hand.matrix.makeScale(0.4, 0.44, 0.4); L.hand.matrix.setPosition(Hd[0], Hd[2], Hd[1]); L.hand.matrixWorldNeedsUpdate = true;
    });
    const tt = J.torsoTop, hipC = mix(J.legs[0].hip, J.legs[1].hip, 0.5), shC = mix(J.arms[0].sh, J.arms[1].sh, 0.5);
    place(P.torso, W([hipC[0], hipC[1], hipC[2] + 0.3]), W([shC[0], shC[1], shC[2] + 0.9]), fwd, 2.2, 1.3);
    place(P.shorts, W([hipC[0], hipC[1], hipC[2] - 0.9]), W([hipC[0], hipC[1], hipC[2] + 0.6]), fwd, 1.92, 1.22);
    const neck0 = W([tt[0], tt[1], tt[2] + 0.3]), hl = W([tt[0], tt[1] + 0.25 + J.nod, tt[2] + 2.55 - J.nod * 0.3]);
    seg(P.neck, neck0, hl, 0.58);
    ball3(P.head, hl, 1.08, 1.27, 1.14, fwd);
    if (P.hair) {
      if (Mn.st === 4) ball3(P.hair, [hl[0] - fwd[0] * 0.15, hl[1] - fwd[1] * 0.15, hl[2] + 0.35], 1.32, 1.3, 1.35, fwd);
      else ball3(P.hair, [hl[0] - fwd[0] * 0.1, hl[1] - fwd[1] * 0.1, hl[2] + 0.1], 1.14, 1.33, 1.2, fwd);
    }
    if (P.hair2) {
      if (Mn.st === 3) ball3(P.hair2, [hl[0] - fwd[0] * 0.2, hl[1] - fwd[1] * 0.2, hl[2] + 1.25], 0.45, 0.6, 2.2, fwd);
      else ball3(P.hair2, [hl[0] - fwd[0] * 0.95, hl[1] - fwd[1] * 0.95, hl[2] - 0.55], 1.9, 1.7, 0.4, fwd);
    }
    const z = o.z || 0;
    P.shadow.position.set(o.x, 0.06, o.y + 0.6); const sc = 6.5 * Math.max(0.4, 1 - z / 40); P.shadow.scale.set(sc, sc * 0.7, 1);
  }

  // ================= ΑΝΘΡΩΠΙΝΟΙ ΠΑΙΚΤΕΣ (μοντέλο Quaternius, CC0) =================
  // Ένα 3D μοντέλο ανθρώπου με σκελετό. Τα κόκαλα τα κινούμε με τις ίδιες κινήσεις του παιχνιδιού
  // (τρέξιμο, σουτ, τάκλιν…), και τα ρούχα βάφονται με τα χρώματα κάθε ομάδας μέσα στον shader.
  const HUM = { ready: false };
  function loadHuman() {
    if (HUM.loading) return;
    HUM.loading = Promise.all([fetch('models/player.json').then((r) => r.json()), fetch('models/player.bin').then((r) => r.arrayBuffer()), fetch('models/anims.json').then((r) => r.json()).catch(() => null)])
      .then(([meta, bin, anims]) => {
        if (anims) loadAnims(anims, meta);
        const TL = new THREE.TextureLoader();
        const ld = (u) => { const t = TL.load(u); t.anisotropy = 4; t.flipY = false; return t; };
        HUM.meta = meta;
        HUM.tex = { body: ld('models/body.jpg'), bodyN: ld('models/body_n.jpg'), eye: ld('models/eye.jpg'), hair: ld('models/hair.jpg') };
        const arr = (d) => { const T = { float32: Float32Array, uint8: Uint8Array, uint16: Uint16Array, uint32: Uint32Array }[d.t]; return new T(bin, d.o, d.n); };
        const mk = (p, skinned) => {
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.BufferAttribute(arr(p.pos), 3));
          g.setAttribute('normal', new THREE.BufferAttribute(arr(p.nor), 3));
          g.setAttribute('uv', new THREE.BufferAttribute(arr(p.uv), 2));
          if (skinned) {
            g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(Uint16Array.from(arr(p.j)), 4));
            g.setAttribute('skinWeight', new THREE.BufferAttribute(arr(p.w), 4));
            // περιοχές ρούχων ως «one-hot», ώστε τα όρια να μη βγάζουν λάθος χρώμα
            const rg = arr(p.reg), r1 = new Float32Array(rg.length * 4), r2 = new Float32Array(rg.length * 2);
            rg.forEach((r, i) => { if (r >= 1 && r <= 4) r1[i * 4 + r - 1] = 1; else if (r === 5 || r === 6) r2[i * 2 + r - 5] = 1; });
            g.setAttribute('aR1', new THREE.BufferAttribute(r1, 4)); g.setAttribute('aR2', new THREE.BufferAttribute(r2, 2));
          }
          g.setIndex(new THREE.BufferAttribute(arr(p.idx), 1));
          return g;
        };
        HUM.geo = {}; Object.keys(meta.parts).forEach((k) => (HUM.geo[k] = mk(meta.parts[k], k === 'body' || k === 'cloth')));
        // σκελετός σε κατάσταση ηρεμίας
        const M4 = (a) => new THREE.Matrix4().fromArray(a);
        HUM.bones = meta.bones.map((b) => { const m = M4(b.m), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); m.decompose(p, q, s); return { name: b.name, parent: b.parent, p, q, s, ibm: M4(b.ibm) }; });
        HUM.idx = {}; HUM.bones.forEach((b, i) => (HUM.idx[b.name] = i));
        // παγκόσμιος προσανατολισμός (στο μοντέλο) κάθε κόκαλου στη θέση ηρεμίας + κατεύθυνση προς το παιδί του
        HUM.bwq = HUM.bones.map((b) => { const w = b.ibm.clone().invert(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); w.decompose(p, q, s); return q; });
        HUM.bwp = HUM.bones.map((b) => new THREE.Vector3().setFromMatrixPosition(b.ibm.clone().invert()));
        HUM.childDir = HUM.bones.map((b, i) => { const c = HUM.bones.findIndex((x) => x.parent === i); return c >= 0 ? HUM.bones[c].p.clone().normalize() : new THREE.Vector3(0, 1, 0); });
        const CH = { thigh_l: 'calf_l', thigh_r: 'calf_r', calf_l: 'foot_l', calf_r: 'foot_r', foot_l: 'ball_l', foot_r: 'ball_r', upperarm_l: 'lowerarm_l', upperarm_r: 'lowerarm_r', lowerarm_l: 'hand_l', lowerarm_r: 'hand_r', spine_01: 'spine_02', spine_02: 'spine_03', spine_03: 'neck_01', neck_01: 'Head' };
        Object.keys(CH).forEach((k) => { const i = HUM.idx[k], c = HUM.idx[CH[k]]; if (i != null && c != null) HUM.childDir[i] = HUM.bones[c].p.clone().normalize(); });
        // κλίμακα: το μήκος ποδιού του μοντέλου = το μήκος ποδιού των παικτών μας
        const st = SC.R.rig({ t: 0 }, { x: 0, y: 0, yx: 0, yy: 1, phase: 0, spd: 0, pose: '', at: 0 }).J;
        const ourLeg = st.legs[0].hip[2] - st.legs[0].ank[2];
        const modelLeg = HUM.bwp[HUM.idx.thigh_l].y - HUM.bwp[HUM.idx.foot_l].y;
        HUM.S = ourLeg / modelLeg;
        _h = { c: new THREE.Vector3(), d: new THREE.Vector3(), q: new THREE.Quaternion(), q2: new THREE.Quaternion(), q3: new THREE.Quaternion(), m: new THREE.Matrix4(), p: new THREE.Vector3(), s: new THREE.Vector3() };
        HUM.ready = true;
        if (built) built.uid = null; // ξαναστήνουμε τη σκηνή με τους νέους παίκτες
      })
      .catch((e) => { console.warn('human model', e); HUM.failed = true; });
  }

  // ---------- κινήσεις από motion capture (Mixamo), μεταφερμένες στον σκελετό μας ----------
  function loadAnims(A, meta) {
    const nb = A.bones.length;
    if (nb !== meta.bones.length) return;
    HUM.clips = {};
    Object.keys(A.clips).forEach((k) => {
      const c = A.clips[k], raw = atob(c.q), i16 = new Int16Array(raw.length / 2);
      for (let i = 0; i < i16.length; i++) i16[i] = raw.charCodeAt(i * 2) | (raw.charCodeAt(i * 2 + 1) << 8);
      const q = new Float32Array(i16.length); for (let i = 0; i < q.length; i++) q[i] = i16[i] / 32767;
      HUM.clips[k] = { n: c.n, T: c.T, hit: c.hit, foot: c.foot, v: c.v, dy: Float32Array.from(c.dy), q, nb };
    });
  }
  // δείγμα κίνησης τη στιγμή t (γραμμική ανάμειξη καρέ) → out: τετράδες ανά κόκαλο, επιστρέφει ύψος λεκάνης
  function sampleClip(c, t, out, loop) {
    const f = (loop ? ((t / c.T) % 1 + 1) % 1 : Math.min(1, Math.max(0, t / c.T))) * (c.n - 1);
    const a = Math.floor(f), b = Math.min(c.n - 1, a + 1), k = f - a, nb = c.nb;
    for (let i = 0; i < nb * 4; i += 4) {
      const ia = a * nb * 4 + i, ib = b * nb * 4 + i;
      let d = c.q[ia] * c.q[ib] + c.q[ia + 1] * c.q[ib + 1] + c.q[ia + 2] * c.q[ib + 2] + c.q[ia + 3] * c.q[ib + 3], sg = d < 0 ? -1 : 1;
      let x = c.q[ia] * (1 - k) + c.q[ib] * k * sg, y = c.q[ia + 1] * (1 - k) + c.q[ib + 1] * k * sg, z = c.q[ia + 2] * (1 - k) + c.q[ib + 2] * k * sg, w = c.q[ia + 3] * (1 - k) + c.q[ib + 3] * k * sg;
      const l = Math.hypot(x, y, z, w) || 1; out[i] = x / l; out[i + 1] = y / l; out[i + 2] = z / l; out[i + 3] = w / l;
    }
    return c.dy[a] * (1 - k) + c.dy[b] * k;
  }
  function mixQ(a, b, w, out) {
    for (let i = 0; i < a.length; i += 4) {
      const d = a[i] * b[i] + a[i + 1] * b[i + 1] + a[i + 2] * b[i + 2] + a[i + 3] * b[i + 3], sg = d < 0 ? -1 : 1;
      let x = a[i] * (1 - w) + b[i] * w * sg, y = a[i + 1] * (1 - w) + b[i + 1] * w * sg, z = a[i + 2] * (1 - w) + b[i + 2] * w * sg, q = a[i + 3] * (1 - w) + b[i + 3] * w * sg;
      const l = Math.hypot(x, y, z, q) || 1; out[i] = x / l; out[i + 1] = y / l; out[i + 2] = z / l; out[i + 3] = q / l;
    }
  }
  // ποια κίνηση για κάθε ενέργεια του παιχνιδιού: [κίνηση, από πότε ξεκινάει (πριν την επαφή), ταχύτητα, διάρκεια]
  function actionFor(o, pose) {
    const C = HUM.clips, run = (o.spd || 0) > 0.55;
    // σωστό πόδι: αν η κίνηση είναι με το άλλο πόδι, παίρνει την «καθρεφτισμένη» εκδοχή της
    const vf = (k) => (C[k] && C[k + 'M'] && C[k].foot !== (o.kfoot || 'r') ? k + 'M' : k);
    const at = (k0, lead, rate, dur) => { const k = vf(k0); return C[k] ? { k, t: Math.max(0, C[k].hit - lead), rate, end: Math.min(C[k].T, Math.max(0, C[k].hit - lead) + dur * rate) } : null; };
    switch (pose) {
      case 'kick': case 'volley': return at('strike', 0.1, 1.2, 0.8);
      case 'place': case 'chip': return at('strike', 0.08, 1.35, 0.65);
      // κοντή πάσα: εσωτερικό του ποδιού, μικρή κίνηση (όχι ολόκληρη «κανονιά»)
      case 'pass': return C.kick2 ? at('kick2', 0.26, 1.15, 0.5) : at('strike', 0.08, 1.35, 0.65);
      // όρθιο κλέψιμο: γρήγορο «τσίμπημα» με το πόδι προς τη μπάλα
      case 'tackle': return C.kick ? at('kick', 0.3, 1.5, 0.45) : null;
      case 'long': return at('penalty', 0.14, 1.25, 0.8);
      // προετοιμασία: πόδι πίσω και «κρατάει» μέχρι το σουτ
      case 'windup': { const k = vf('strike'); return C[k] ? { k, t: Math.max(0, C[k].hit - 0.34), rate: 0.9, end: C[k].hit - 0.1, hold: true } : null; }
      case 'getup': return C.standUp ? { k: 'standUp', t: 0.25, rate: 2.4, end: 1.6 } : null;
      case 'gkthrow': return C.gkPass ? { k: 'gkPass', t: Math.max(0, C.gkPass.hit - 0.3), rate: 1.4, end: C.gkPass.hit + 0.5 } : null;
      case 'gkkick': return C.gkDropKick ? { k: 'gkDropKick', t: C.gkDropKick.hit - 0.55, rate: 1.5, end: C.gkDropKick.hit + 0.6 } : null;
      case 'header': case 'jump': return at('header', 0.28, 1.2, 0.85);
      case 'slide': return C.tackle3 ? { k: 'tackle3', t: 0.45, rate: 1.5, end: 1.9 } : null;
      case 'fall': return C.trip ? { k: 'trip', t: 0.35, rate: 1.3, end: 1.45 } : null;
      case 'dive': {
        // δύο διαφορετικές βουτιές για κάθε πλευρά (ποικιλία)
        const alt = Math.random() < 0.5, k = (o.diveDir || 1) > 0 ? (alt && C.gkDive2 ? 'gkDive2' : 'gkDiveM') : (alt && C.gkDive2M ? 'gkDive2M' : 'gkDive');
        return C[k] ? { k, t: 0.55, rate: 1.7, end: 2.2 } : null;
      }
      case 'punch': return C.gkBlock ? { k: 'gkBlock', t: 0.6, rate: 1.6, end: 1.7 } : null;
      default: return null;
    }
  }
  // στάσεις που μένουν στο «χειροκίνητο» σύστημα (πανηγυρισμοί κ.λπ.)
  const PROC = { cheer: 1, kneel: 1, plane: 1, shh: 1, ear: 1, fist: 1, dance: 1, shoulder: 1, tackle: 1, spin: 1, catch: 1, touch: 1 };
  GL._act = (o, k, t) => { built && built.men.forEach((M, q) => { if (q === o) { M.act = { k, t, rate: 0, end: 99 }; M.actW = 1; M.lastPose = o.pose; } }); };
  GL._dbg = (o) => { let r = null; built && built.men.forEach((M, q) => { if (q === o) r = { act: M.act && M.act.k, t: M.act && M.act.t, wc: M.wc, lp: M.lastPose, hy: M.hy, hp: M.hp }; }); return r; };
  GL._bones = (o) => { let r = null; built && built.men.forEach((M, q) => { if (q === o && M.bones) r = M.bones.map((b) => [b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w, b.position.x, b.position.y, b.position.z].map((v) => +v.toFixed(4))).flat().reduce((a, v) => a + v, 0).toFixed(3); }); return r; };
  GL._feet = (o) => { let r = null; built && built.men.forEach((M, q) => { if (q === o && M.bones) { const I = HUM.idx, v = new THREE.Vector3(); r = ["foot_l", "foot_r"].map((n) => { M.bones[I[n]].getWorldPosition(v); return [v.x, v.y, v.z]; }); } }); return r; };
  function clipPose(m, o, M) {
    const C = HUM.clips; if (!C) return 0;
    const pose = (o.rpose ?? o.pose) || '';
    const nb = HUM.bones.length;
    M.qa = M.qa || new Float32Array(nb * 4); M.qb = M.qb || new Float32Array(nb * 4); M.qc = M.qc || new Float32Array(nb * 4);
    M.dt = Math.min(0.1, Math.max(0, m.t - (M.lt ?? m.t))); M.lt = m.t;
    // νέα ενέργεια;
    if (pose !== M.lastPose) {
      const a = actionFor(o, pose);
      if (a) { M.act = a; M.actW = M.actW || 0; }
      M.lastPose = pose;
    }
    // κίνηση στη θέση (ηρεμία ↔ τρέξιμο, συγχρονισμένα με τον βηματισμό του παιχνιδιού)
    const gk = o.role === 'gk';
    const idle = C[gk ? 'gkIdle' : 'idle'], jog = C.jog;
    M.it = (M.it || Math.random() * 3) + M.dt;
    let dy = sampleClip(idle, M.it, M.qa, true);
    const wj = Math.min(1, Math.max(0, ((o.spd || 0) - 0.06) / 0.3));
    // ταχύτητα και επιτάχυνση από τη μετακίνηση (δουλεύει και στην επανάληψη και στο online)
    if (M.dt > 0 && M.px !== undefined && Math.abs(o.x - M.px) + Math.abs(o.y - M.py) < 40) {
      const k = Math.min(1, M.dt * 10), ox = M.mvx || 0, oy = M.mvy || 0;
      M.mvx = ox + ((o.x - M.px) / M.dt - ox) * k; M.mvy = oy + ((o.y - M.py) / M.dt - oy) * k;
      const ka = Math.min(1, M.dt * 6); M.ax = (M.ax || 0) + ((M.mvx - ox) / M.dt - (M.ax || 0)) * ka; M.ay = (M.ay || 0) + ((M.mvy - oy) / M.dt - (M.ay || 0)) * ka;
    }
    // βηματισμός που «πατάει»: ρυθμός ανάλογος της πραγματικής ταχύτητας (μεγαλύτερος διασκελισμός στο σπριντ) → όχι γλίστρημα
    { const vNat = (jog.v || 2.5) * (HUM.S || 6) * (M.hgt || 1), vNow = Math.hypot(M.mvx || 0, M.mvy || 0), rel = vNow / vNat, strideK = Math.min(1.75, Math.max(0.9, 0.78 + 0.22 * rel));
      M.ph = (M.ph || 0) + (rel / strideK) * ((Math.PI * 2) / jog.T) * M.dt; }
    // κλίση σώματος: προς την επιτάχυνση/στροφή και λίγο μπροστά στο τρέξιμο
    { const sp0 = Math.hypot(M.mvx || 0, M.mvy || 0), fxv = sp0 > 1 ? (M.mvx || 0) / sp0 : 0, fyv = sp0 > 1 ? (M.mvy || 0) / sp0 : 0;
      let lx = (M.ax || 0) * 0.0011 + fxv * Math.min(0.09, sp0 * 0.0008), lz = (M.ay || 0) * 0.0011 + fyv * Math.min(0.09, sp0 * 0.0008);
      const ll = Math.hypot(lx, lz), mx = o.state === 'ok' ? 0.2 : 0; if (ll > mx) { lx *= mx / ll; lz *= mx / ll; }
      M.lx = (M.lx || 0) + (lx - (M.lx || 0)) * Math.min(1, M.dt * 8); M.lz = (M.lz || 0) + (lz - (M.lz || 0)) * Math.min(1, M.dt * 8); }
    if (wj > 0) {
      // κατεύθυνση κίνησης σε σχέση με το πού κοιτάει: μπροστά / πίσω / πλάγια (με ομαλή ανάμειξη)
      const mvx = M.mvx || 0, mvy = M.mvy || 0, vv = Math.hypot(mvx, mvy), v = vv || 1, yx = o.yx ?? 1, yy = o.yy ?? 0;
      const c = (mvx * yx + mvy * yy) / v, sd = (yx * mvy - yy * mvx) / v;
      const cyc = M.ph / (Math.PI * 2);
      let d2 = sampleClip(jog, cyc * jog.T, M.qb, true);
      if (!gk && vv > 8 && c < 0.7 && C.jogBack && C.strafeL && C.strafeR) {
        // σταθμισμένος μέσος όρος: μπροστά (jog) + πλάγια (strafe) + πίσω (jogBack)
        const wf = Math.max(0, c), wb = Math.max(0, -c), ws = Math.abs(sd);
        let W = wf;
        const add = (clip, w) => { if (w < 0.04) return; const dd = sampleClip(clip, cyc * clip.T, M.qc, true); const k = w / (W + w); mixQ(M.qb, M.qc, k, M.qb); d2 = d2 * (1 - k) + dd * k; W += w; };
        add(sd > 0 ? C.strafeR : C.strafeL, ws); add(C.jogBack, wb);
      }
      // τερματοφύλακας: πλάγια βήματα (sidestep) όταν μετακινείται στη γραμμή
      if (gk && vv > 6 && Math.abs(sd) > 0.6 && C.gkSide) { const dd = sampleClip(C.gkSide, cyc * C.gkSide.T, M.qc, true), k = Math.min(1, (Math.abs(sd) - 0.6) / 0.25); mixQ(M.qb, M.qc, k, M.qb); d2 = d2 * (1 - k) + dd * k; }
      mixQ(M.qa, M.qb, wj, M.qa); dy = dy * (1 - wj) + d2 * wj;
    }
    M.px = o.x; M.py = o.y;
    // ενέργεια (σουτ, κεφαλιά, τάκλιν, βουτιά…)
    if (M.act) {
      const a = M.act, c = C[a.k];
      a.t += M.dt * a.rate;
      if (a.hold && pose === M.lastPose && a.t > a.end - 0.02) a.t = a.end - 0.02;
      const left = a.end - a.t;
      M.actW = left <= 0 ? 0 : Math.min(1, (M.actW || 0) + M.dt / 0.09, left / 0.26);
      if (left <= 0) M.act = null;
      else { const d3 = sampleClip(c, a.t, M.qb, false); mixQ(M.qa, M.qb, M.actW, M.qa); dy = dy * (1 - M.actW) + d3 * M.actW; }
    }
    // πόσο «μετράει» η κίνηση: 0 όταν η στάση είναι πανηγυρισμός ή ειδική
    const want = (PROC[pose] && !M.act) || (o.state !== 'ok' && o.state !== 'rec' && !M.act) ? 0 : 1;
    M.wc = (M.wc ?? 1) + Math.max(-M.dt / 0.15, Math.min(M.dt / 0.15, want - (M.wc ?? 1)));
    return dy;
  }

  // υλικό με χρώματα ομάδας: περιοχές 0 δέρμα, 1 φανέλα, 2 σορτσάκι, 3 κάλτσες, 4 παπούτσια, 5 πήχης, 6 χέρια
  const PAT = { solid: 0, stripes: 1, hoops: 2, halves: 3, sash: 4 };
  let REFSKIN = null;
  function numTex(num, ink) {
    const k = 'num' + num + ink; if (texCache.has(k)) return texCache.get(k);
    const c = canvas(128, 128), x = c.getContext('2d');
    x.font = '700 96px "Roboto Condensed", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.lineWidth = 8; x.strokeStyle = ink === '#ffffff' ? 'rgba(0,0,0,0.35)' : 'rgba(255,255,255,0.45)'; x.strokeText(String(num), 64, 68);
    x.fillStyle = ink; x.fillText(String(num), 64, 68);
    const t = tex(c); texCache.set(k, t); return t;
  }
  // πλάτη: όνομα (καμπύλο, πάνω) + νούμερο — μπροστά: σήμα ομάδας, μικρό νούμερο και «SALONICUP» στο στήθος
  function backTex(num, name, ink) {
    const k = 'bk' + num + name + ink; if (texCache.has(k)) return texCache.get(k);
    const c = canvas(256, 256), x = c.getContext('2d');
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = ink;
    const nm = SC.up ? SC.up(name || '') : String(name || '').toUpperCase();
    if (nm) { let fs = 34; x.font = '700 ' + fs + 'px "Roboto Condensed", sans-serif'; while (x.measureText(nm).width > 220 && fs > 18) { fs -= 2; x.font = '700 ' + fs + 'px "Roboto Condensed", sans-serif'; }
      // ελαφρά καμπύλη όπως στις πραγματικές φανέλες
      const w = x.measureText(nm).width; let cx = 128 - w / 2;
      [...nm].forEach((ch) => { const cw = x.measureText(ch).width, mx = cx + cw / 2, dy = Math.pow((mx - 128) / 128, 2) * 10; x.fillText(ch, mx, 74 + dy); cx += cw; }); }
    x.font = '700 128px "Roboto Condensed", sans-serif';
    x.lineWidth = 10; x.strokeStyle = ink === '#ffffff' ? 'rgba(0,0,0,0.3)' : 'rgba(255,255,255,0.4)'; x.strokeText(String(num), 128, 172);
    x.fillStyle = ink; x.fillText(String(num), 128, 172);
    // λεπτό περίγραμμα στο νούμερο (σαν τυπωμένο θερμοκολλητικό)
    x.lineWidth = 2.5; x.strokeStyle = ink === '#ffffff' ? 'rgba(0,0,0,0.55)' : 'rgba(255,255,255,0.6)'; x.strokeText(String(num), 128, 172);
    const t = tex(c); texCache.set(k, t); return t;
  }
  function frontTex(num, team, ink, kit) {
    const tn = (team && (team.short || team.name)) || '';
    const k = 'fr' + num + tn + ink + (kit && kit.shirt); if (texCache.has(k)) return texCache.get(k);
    const c = canvas(256, 256), x = c.getContext('2d');
    x.textAlign = 'center'; x.textBaseline = 'middle';
    // σήμα: ασπίδα με τα χρώματα της ομάδας και τα αρχικά της
    const sx = 196, sy = 58, sw = 25, shh = 30, sec = (kit && kit.second) || '#ffffff';
    const shield = () => { x.beginPath(); x.moveTo(sx - sw, sy - shh); x.lineTo(sx + sw, sy - shh); x.lineTo(sx + sw, sy + 4); x.quadraticCurveTo(sx + sw, sy + shh * 0.8, sx, sy + shh + 4); x.quadraticCurveTo(sx - sw, sy + shh * 0.8, sx - sw, sy + 4); x.closePath(); };
    shield(); x.fillStyle = ink; x.fill();
    x.save(); x.scale(1, 1); x.translate(sx, sy); x.scale(0.82, 0.82); x.translate(-sx, -sy); shield(); x.fillStyle = sec === (kit && kit.shirt) ? '#ffffff' : sec; x.fill(); x.restore();
    const ini = String(tn).replace(/[^A-Za-zΑ-Ωα-ωά-ώ0-9 ]/g, '').split(/\s+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 3).toUpperCase() || 'SC';
    x.font = '700 ' + (ini.length > 2 ? 18 : 24) + 'px "Roboto Condensed", sans-serif'; x.fillStyle = ink === '#ffffff' ? '#15161c' : ink; x.fillText(ini, sx, sy + 2);
    // μικρό νούμερο απέναντι
    if (num != null) { x.font = '700 44px "Roboto Condensed", sans-serif'; x.fillStyle = ink; x.fillText(String(num), 62, 58); }
    // χορηγός στο στήθος
    x.font = '800 40px "Roboto Condensed", sans-serif'; x.fillStyle = ink; x.fillText('SALONICUP', 128, 150);
    x.font = '600 17px "Roboto Condensed", sans-serif'; x.globalAlpha = 0.85; x.fillText('8 X 8  ·  THESSALONIKI', 128, 186); x.globalAlpha = 1;
    const t = tex(c); texCache.set(k, t); return t;
  }
  // φως περιβάλλοντος για τους παίκτες (PBR): ουρανός από πάνω, χορτάρι από κάτω, κερκίδα στον ορίζοντα
  let ENV = null;
  function playerEnv() {
    const R = renderer || GL._pvR; if (!R) return null;
    const day = GL.isDay(), key = day ? 'd' : 'n';
    if (ENV && ENV.key === key) return ENV.tex;
    const sc = new THREE.Scene(), g = new THREE.SphereGeometry(10, 32, 16);
    const c = canvas(16, 256), x = c.getContext('2d'), gr = x.createLinearGradient(0, 0, 0, 256);
    if (day) { gr.addColorStop(0, '#7fb2e8'); gr.addColorStop(0.42, '#dfeaf5'); gr.addColorStop(0.5, '#6a5a50'); gr.addColorStop(0.56, '#5d6a4c'); gr.addColorStop(1, '#3d4a32'); }
    else { gr.addColorStop(0, '#0a0d16'); gr.addColorStop(0.4, '#6a6f80'); gr.addColorStop(0.5, '#2a2c34'); gr.addColorStop(0.56, '#1d3a20'); gr.addColorStop(1, '#0f2412'); }
    x.fillStyle = gr; x.fillRect(0, 0, 16, 256);
    const t = new THREE.CanvasTexture(c);
    sc.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide })));
    const pm = new THREE.PMREMGenerator(R); const rt = pm.fromScene(sc, 0.02); pm.dispose(); g.dispose(); t.dispose();
    ENV = { key, tex: rt.texture }; return ENV.tex;
  }
  function kitMat(o, opt = {}) {
    const kit = o.kit || {}, look = o.look || {}, D = HUM.meta.decal;
    const sec = kit.second && kit.second !== '#111318' ? kit.second : SC.shade(kit.shirt || '#888', -0.35);
    const light = SC.lum(kit.shirt || '#888') > 0.55;
    REFSKIN = REFSKIN || new THREE.Color('#e9b48f');
    const tint = new THREE.Color(look.skin || '#e3b08a'); tint.r /= REFSKIN.r; tint.g /= REFSKIN.g; tint.b /= REFSKIN.b;
    const hasNum = o.num != null && o.team;
    const u = {
      uShirt: { value: new THREE.Color(kit.shirt || '#222') }, uSec: { value: new THREE.Color(sec) }, uShorts: { value: new THREE.Color(kit.shorts || '#111') },
      uSocks: { value: new THREE.Color(kit.socks || kit.shirt || '#111') }, uBoots: { value: new THREE.Color(look.boots || '#111') }, uSkin: { value: tint },
      uPat: { value: kit.gk ? 0 : PAT[kit.pat] || 0 }, uGK: { value: kit.gk ? 1 : 0 }, uHasNum: { value: hasNum ? 1 : 0 },
      uNum: { value: hasNum ? backTex(o.num, o.name, light ? '#15161c' : '#ffffff') : HUM.tex.eye }, uDec: { value: new THREE.Vector4(D.x0, D.x1, D.y0, D.y1) },
      uFront: { value: o.team ? frontTex(hasNum ? o.num : null, o.team, light ? '#15161c' : '#ffffff', kit) : HUM.tex.eye }, uHasFront: { value: o.team ? 1 : 0 },
      uHair: { value: new THREE.Color(look.hair || '#2a1d14') }, uScalp: { value: o.team && look.style !== 2 && look.style !== 4 ? 1 : 0 }, uStub: { value: o.team && !look.beard && ((o.num || 0) % 3 !== 0) ? 1 : 0 },
      uCloth: { value: opt.cloth ? 1 : 0 }, uSlim: { value: opt.slim || 1 }, uSlimZ: { value: opt.slimZ || 1 },
    };
    // ΥΨΗΛΗ/ULTRA: ρεαλιστικό υλικό (PBR) με ανάγλυφο δέρματος/μυών και ανακλάσεις περιβάλλοντος· αλλιώς το ελαφρύ Phong
    const pbr = (GL.q === 'high' || GL.q === 'ultra' || !renderer) && HUM.tex.bodyN;
    const m = pbr ? new THREE.MeshStandardMaterial({ map: HUM.tex.body, normalMap: HUM.tex.bodyN, normalScale: new THREE.Vector2(0.9, 0.9), roughness: 0.6, metalness: 0, envMap: playerEnv(), envMapIntensity: GL.isDay() ? 0.55 : 0.35 })
      : new THREE.MeshPhongMaterial({ map: HUM.tex.body, shininess: 12, specular: new THREE.Color('#151515') });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = 'attribute vec4 aR1;\nattribute vec2 aR2;\nvarying vec4 vR1;\nvarying vec2 vR2;\nvarying vec3 vBind;\nvarying vec3 vBindN;\nuniform float uSlim, uSlimZ;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvR1 = aR1; vR2 = aR2; vBind = position; vBindN = normal;\n{ float fx = 1.0 - smoothstep(0.16, 0.27, abs(transformed.x)); transformed.x *= mix(1.0, uSlim, fx); transformed.z = (transformed.z + 0.03) * uSlimZ - 0.03; }');
      sh.fragmentShader = 'varying vec4 vR1;\nvarying vec2 vR2;\nvarying vec3 vBind;\nvarying vec3 vBindN;\nuniform vec3 uShirt, uSec, uShorts, uSocks, uBoots, uSkin, uHair;\nuniform float uPat, uGK, uHasNum, uCloth, uHasFront, uScalp, uStub;\nuniform sampler2D uNum, uFront;\nuniform vec4 uDec;\nfloat gRim = 0.0;\nfloat gRough = 0.6;\nfloat gNs = 1.0;\n' +
        sh.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n#ifdef USE_NORMALMAP\nroughnessFactor = gRough;\n#endif').replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n#ifdef USE_NORMALMAP\nnormal = normalize(mix(geometryNormal, normal, gNs));\n#endif').replace('#include <lights_fragment_begin>', `{ vec3 nV = normalize(normal); vec3 vV = normalize(vViewPosition); float fr = pow(1.0 - clamp(dot(nV, vV), 0.0, 1.0), 2.6); totalEmissiveRadiance += diffuseColor.rgb * fr * gRim; }
        #include <lights_fragment_begin>`).replace('#include <map_fragment>', `#include <map_fragment>
        {
          float sk = 1.0 - vR1.x - vR1.y - vR1.z - vR1.w - vR2.x - vR2.y;
          float r = 0.0, best = sk;
          if (vR1.x > best) { best = vR1.x; r = 1.0; }
          if (vR1.y > best) { best = vR1.y; r = 2.0; }
          if (vR1.z > best) { best = vR1.z; r = 3.0; }
          if (vR1.w > best) { best = vR1.w; r = 4.0; }
          if (vR2.x > best) { best = vR2.x; r = 5.0; }
          if (vR2.y > best) { best = vR2.y; r = 6.0; }
          vec3 base = diffuseColor.rgb;
          float L = uCloth > 0.5 ? 0.45 : dot(base, vec3(0.299, 0.587, 0.114));
          bool shirt = r == 1.0 || (uGK > 0.5 && r == 5.0);
          if (shirt) {
            vec3 c = uShirt;
            if (uPat == 1.0) c = mix(c, uSec, step(0.5, fract(vBind.x * 11.0 + 0.25)));
            else if (uPat == 2.0) c = mix(c, uSec, step(0.55, fract(vBind.y * 9.0)));
            else if (uPat == 3.0) c = mix(c, uSec, step(0.0, vBind.x));
            else if (uPat == 4.0) c = mix(c, uSec, step(abs(vBind.y - 1.25 + vBind.x * 1.1), 0.05));
            // πλαϊνά πάνελ και ρίγα στον ώμο/μανίκι στο δεύτερο χρώμα
            float sideP = smoothstep(0.86, 0.95, abs(vBindN.x)) * (1.0 - uGK * 0.5);
            c = mix(c, uSec, sideP * 0.85);
            // πλάτη: όνομα + νούμερο (ψηλότερα και φαρδύτερα από το απλό νούμερο)
            float dw = uDec.y - uDec.x, dh = uDec.w - uDec.z;
            if (uHasNum > 0.5 && vBind.z < -0.02) {
              vec2 nu = vec2((vBind.x - (uDec.x - dw * 0.25)) / (dw * 1.5), (vBind.y - (uDec.z - dh * 0.05)) / (dh * 1.5));
              if (nu.x > 0.0 && nu.x < 1.0 && nu.y > 0.0 && nu.y < 1.0) { vec4 t = texture2D(uNum, vec2(1.0 - nu.x, nu.y)); c = mix(c, t.rgb, t.a); }
            }
            // μπροστά: σήμα, μικρό νούμερο, χορηγός
            if (uHasFront > 0.5 && vBind.z > 0.02) {
              vec2 nu = vec2((vBind.x - (uDec.x - dw * 0.2)) / (dw * 1.4), (vBind.y - (uDec.z - dh * 0.1)) / (dh * 1.4));
              if (nu.x > 0.0 && nu.x < 1.0 && nu.y > 0.0 && nu.y < 1.0) { vec4 t = texture2D(uFront, vec2(nu.x, nu.y)); c = mix(c, t.rgb, t.a * 0.95); }
            }
            // ύφασμα: μαλακές πτυχές και πολύ λεπτή πλέξη (σβήνει από μακριά)
            float fold = sin(vBind.y * 41.0 + sin(vBind.x * 23.0) * 1.8) * sin(vBind.x * 19.0 + vBind.y * 7.0);
            c *= 1.0 - 0.07 * fold * fold;
            float kv = vBind.x * 700.0 + vBind.y * 700.0, kw = fwidth(kv);
            c *= 1.0 + 0.035 * sin(kv) * sin(vBind.y * 1400.0) * (1.0 - smoothstep(0.4, 1.2, kw));
            // γιακάς: λωρίδα στο δεύτερο χρώμα όπου η φανέλα τελειώνει στον λαιμό
            float col = smoothstep(1.44, 1.47, vBind.y) * (1.0 - smoothstep(1.52, 1.56, vBind.y)) * step(abs(vBind.x), 0.12);
            c = mix(c, uSec, col * 0.9);
            gRim = 0.2; gRough = 0.82; gNs = 0.3;
            diffuseColor.rgb = c * (0.78 + 0.2 * smoothstep(0.1, 0.6, L));
          } else if (r == 2.0) {
            // σορτσάκι: ρίγα στο πλάι και πτυχές
            vec3 c = mix(uShorts, uSec == uShorts ? uShirt : uSec, smoothstep(0.88, 0.96, abs(vBindN.x)) * 0.9);
            float fold = sin(vBind.y * 55.0 + vBind.x * 30.0); c *= 1.0 - 0.05 * fold * fold;
            gRim = 0.18; gRough = 0.75; gNs = 0.3; diffuseColor.rgb = c * (0.82 + 0.18 * smoothstep(0.1, 0.6, L));
          } else if (r == 3.0) {
            // κάλτσες: ρίγα στην κορυφή και ελαστικές «νευρώσεις»
            vec3 c = uSocks;
            float band = smoothstep(0.405, 0.415, vBind.y) * (1.0 - smoothstep(0.44, 0.45, vBind.y));
            c = mix(c, uSocks == uShirt ? uSec : uShirt, band * 0.9);
            float rib = sin(atan(vBindN.z, vBindN.x) * 28.0); c *= 1.0 - 0.06 * rib * rib;
            gRim = 0.15; gRough = 0.92; gNs = 0.3; diffuseColor.rgb = c;
          } else if (r == 4.0) {
            // παπούτσια: σόλα, λαμπερό δέρμα, ρίγα στο πλάι
            vec3 c = uBoots;
            c = mix(c, vec3(0.92), (1.0 - smoothstep(0.018, 0.03, vBind.y)) * 0.85);
            c = mix(c, vec3(0.97), smoothstep(0.8, 0.9, abs(vBindN.x)) * step(0.035, vBind.y) * (1.0 - step(0.07, vBind.y)) * 0.8);
            gRim = 0.3; gRough = 0.32; gNs = 0.2; diffuseColor.rgb = c;
          }
          else if (r == 6.0 && uGK > 0.5) diffuseColor.rgb = vec3(0.95);
          else {
            vec3 c = base * uSkin;
            if (vBind.y > 1.55 && vBind.z > 0.02) {
              float ax = abs(vBind.x);
              // κόγχες ματιών (σκιά κάτω από τα φρύδια)
              float eo = length(vec2((ax - 0.033) / 0.032, (vBind.y - 1.70) / 0.02)); c *= 1.0 - 0.22 * (1.0 - smoothstep(0.4, 1.0, eo));
              // χείλη
              float lp = (1.0 - smoothstep(0.016, 0.028, ax)) * smoothstep(1.603, 1.608, vBind.y) * (1.0 - smoothstep(1.62, 1.626, vBind.y));
              c = mix(c, c * vec3(0.82, 0.55, 0.52), lp * 0.75);
              float ml = (1.0 - smoothstep(0.02, 0.026, ax)) * (1.0 - smoothstep(0.0012, 0.003, abs(vBind.y - 1.6135)));
              c *= 1.0 - 0.35 * ml;
              // ρουθούνια
              float nn = length(vec2((ax - 0.011) / 0.007, (vBind.y - 1.643) / 0.005)); c *= 1.0 - 0.3 * (1.0 - smoothstep(0.5, 1.0, nn));
              // μάγουλα: λίγο κόκκινο
              float ch = length(vec2((ax - 0.05) / 0.025, (vBind.y - 1.645) / 0.022)); c = mix(c, c * vec3(1.08, 0.94, 0.92), (1.0 - smoothstep(0.3, 1.0, ch)) * 0.6);
            }
            // κοντά μαλλιά «φέιντ» ζωγραφισμένα στο κρανίο (πιο αληθινά από τα «αγκαθωτά» πλέγματα)
            if (uScalp > 0.5 && vBind.y > 1.6) {
              float hl = mix(1.645, 1.748, smoothstep(-0.07, 0.085, vBind.z));
              float side = smoothstep(0.045, 0.085, abs(vBind.x)) * smoothstep(-0.02, 0.06, vBind.z);
              hl = mix(hl, 1.712, side * 0.8);
              float amt = smoothstep(hl - 0.004, hl + 0.012, vBind.y);
              float fade = mix(0.55, 1.0, smoothstep(hl + 0.01, hl + 0.05, vBind.y));
              float grain = fract(sin(dot(floor(vBind.xz * 900.0 + vBind.y * 300.0), vec2(12.9898, 78.233))) * 43758.5453);
              vec3 hc = uHair * (0.75 + 0.35 * grain);
              c = mix(c, hc, amt * fade * 0.95);
            }
            // γένια «3 ημερών» στο σαγόνι
            if (uStub > 0.5 && vBind.z > 0.02 && vBind.y > 1.565 && vBind.y < 1.64) {
              float ax2 = abs(vBind.x);
              float jaw = (1.0 - smoothstep(1.625, 1.64, vBind.y)) * smoothstep(1.565, 1.58, vBind.y) * (1.0 - smoothstep(0.06, 0.075, ax2));
              float notLip = 1.0 - (1.0 - smoothstep(0.02, 0.03, ax2)) * smoothstep(1.598, 1.602, vBind.y) * (1.0 - smoothstep(1.625, 1.63, vBind.y));
              float gr2 = fract(sin(dot(floor(vBind.xy * 1200.0), vec2(12.9898, 78.233))) * 43758.5453);
              c = mix(c, uHair * 0.9, jaw * notLip * (0.18 + 0.14 * gr2));
            }
            // δέρμα: θερμότερο στα σκοτεινά σημεία (υποδόρια σκέδαση)
            c *= vec3(1.03, 0.99, 0.96);
            diffuseColor.rgb = c; gRim = 0.16; gRough = vBind.y > 1.55 ? 0.48 : 0.56; gNs = 1.0;
          }
        }`);
    };
    m.customProgramCacheKey = () => 'sca-kit' + (pbr ? '-pbr' : '');
    return m;
  }
  const HAIRS3 = ['Hair_SimpleParted', 'Hair_Buzzed', 'Hair_Long', 'Hair_SimpleParted', 'Hair_Long'];
  function human(o) {
    const H = HUM, g = new THREE.Group();
    const bones = H.bones.map((b) => { const x = new THREE.Bone(); x.name = b.name; x.position.copy(b.p); x.quaternion.copy(b.q); x.scale.copy(b.s); return x; });
    H.bones.forEach((b, i) => { if (b.parent >= 0) bones[b.parent].add(bones[i]); });
    // κάθε παίκτης λίγο διαφορετικός: ύψος και σωματότυπος (σταθερά για τον ίδιο παίκτη)
    let hs = 0; for (const ch of String(o.name || '') + (o.num || 0)) hs = (hs * 31 + ch.charCodeAt(0)) >>> 0;
    const rnd = (k) => ((hs >>> k) % 1000) / 1000;
    let hgt = 0.95 + rnd(0) * 0.1, slim = 0.84 + rnd(3) * 0.13, slimZ = 0.86 + rnd(7) * 0.12;
    // ο ήρωας της καριέρας: ύψος και σωματότυπος που διάλεξε ο παίκτης
    const bd = o.look && o.look.body;
    if (bd) { hgt = [0.95, 1, 1.05][bd.h ?? 1]; slim = [0.84, 0.91, 0.99][bd.b ?? 1]; slimZ = [0.86, 0.92, 0.99][bd.b ?? 1]; }
    const opt = { slim, slimZ };
    const mesh = new THREE.SkinnedMesh(H.geo.body, kitMat(o, opt));
    mesh.add(bones[0]);
    const skel = new THREE.Skeleton(bones, H.bones.map((b) => b.ibm.clone()));
    mesh.bind(skel);
    mesh.castShadow = true; mesh.frustumCulled = false;
    g.add(mesh);
    // ρούχα: φανέλα, σορτσάκι, κάλτσες, παπούτσια πάνω από το σώμα
    const cloth = new THREE.SkinnedMesh(H.geo.cloth, kitMat(o, Object.assign({ cloth: true }, opt)));
    cloth.bind(skel, mesh.matrixWorld); cloth.castShadow = true; cloth.frustumCulled = false;
    g.add(cloth);
    g.scale.setScalar(H.S * hgt);
    const head = bones[H.idx.Head], look = o.look || {};
    const hairM = new THREE.MeshPhongMaterial({ map: H.tex.hair, color: new THREE.Color(look.hair || '#2a1d14').multiplyScalar(1.6), shininess: 34, specular: new THREE.Color('#3a3a3a'), side: THREE.DoubleSide });
    const att = (k, mat) => { const x = new THREE.Mesh(H.geo[k], mat); x.castShadow = true; x.frustumCulled = false; head.add(x); return x; };
    att('eyes', new THREE.MeshPhongMaterial({ map: H.tex.eye, shininess: 90, specular: new THREE.Color('#9a9a9a'), emissive: new THREE.Color('#2a2a2a'), emissiveMap: H.tex.eye }));
    att('brows', hairM);
    const st3 = look.style || 0;
    if (o.team && (st3 === 0 || st3 === 3)) att('Hair_Buzzed', hairM);
    else if (!(st3 === 1 && o.team)) att(HAIRS3[st3] || 'Hair_SimpleParted', hairM);
    if (look.beard) att('Hair_Beard', hairM);
    const shadow = blob(); shadow.material.opacity = 0.55;
    const root = new THREE.Group(); root.add(g); root.add(shadow);
    return { g: root, human: true, inner: g, bones, shadow, key: manKey(o), hgt };
  }

  // κίνηση του σκελετού από τις αρθρώσεις του παιχνιδιού
  let _h = null;
  // «δεξαμενή» διανυσμάτων: ίδια αντικείμενα σε κάθε καρέ (χωρίς σκουπίδια μνήμης → χωρίς «κολλήματα» στο κινητό)
  const VP = []; let VPi = 0;
  const PV = (x = 0, y = 0, z = 0) => { const v = VP[VPi] || (VP[VPi] = new THREE.Vector3()); VPi++; return v.set(x, y, z); };
  const T3 = (w) => PV(w[0], w[2], w[1]); // κόσμος → three
  function worldQ(obj, out) { obj.matrixWorld.decompose(_h.p, out, _h.s); return out; }
  function setWorldQ(bone, qW) { worldQ(bone.parent, _h.q3); bone.quaternion.copy(_h.q3.invert().multiply(qW)); bone.updateWorldMatrix(false, false); }
  function aimBone(bone, i, dir) {
    if (dir.lengthSq() < 1e-6) return;
    bone.quaternion.copy(HUM.bones[i].q); bone.updateWorldMatrix(false, false);
    const qW = worldQ(bone, _h.q);
    const cur = _h.c.copy(HUM.childDir[i]).applyQuaternion(qW).normalize();
    _h.q2.setFromUnitVectors(cur, _h.d.copy(dir).normalize());
    setWorldQ(bone, _h.q2.multiply(qW));
  }
  function basisBone(bone, i, left, up, fwd) {
    _h.m.makeBasis(left, up, fwd); _h.q2.setFromRotationMatrix(_h.m);
    setWorldQ(bone, _h.q2.multiply(HUM.bwq[i]));
  }
  function poseHuman(m, o, M) {
    VPi = 0; if (!_h.qy) { _h.qy = new THREE.Quaternion(); _h.qt = new THREE.Quaternion(); _h.qo = new THREE.Quaternion(); }
    const { J, W, mix } = SC.R.rig(m, o), I = HUM.idx, B = M.bones;
    const o0 = W([0, 0, 0]), o1 = W([0, 1, 0]);
    const fwd = PV(o1[0] - o0[0], 0, o1[1] - o0[1]).normalize();
    const hipC = T3(W(mix(J.legs[0].hip, J.legs[1].hip, 0.5))); hipC.y *= M.hgt || 1;
    const top = T3(W(J.torsoTop));
    const up = PV().copy(top).sub(hipC).normalize();
    const f2 = PV().copy(fwd).addScaledVector(up, -fwd.dot(up)).normalize();
    const left = PV().crossVectors(up, f2).normalize();
    // ποιο πόδι/χέρι είναι αριστερό (το μοντέλο έχει αριστερά = +X)
    const lg0 = T3(W(J.legs[0].hip)).sub(hipC).dot(left) > 0 ? 0 : 1;
    const ar0 = T3(W(J.arms[0].sh)).sub(top).dot(left) > 0 ? 0 : 1;
    M.inner.children[0].updateWorldMatrix(true, false);
    B.forEach((b, i) => { b.position.copy(HUM.bones[i].p); b.quaternion.copy(HUM.bones[i].q); });
    B[0].updateWorldMatrix(false, false);
    // λεκάνη: θέση και προσανατολισμός
    const pel = B[I.pelvis];
    const upr = PV(0, 1, 0).lerp(up, 0.35).normalize(), fpel = PV().copy(fwd).addScaledVector(upr, -fwd.dot(upr)).normalize(), lpel = PV().crossVectors(upr, fpel);
    pel.position.copy(B[0].worldToLocal(PV().copy(hipC)));
    pel.updateWorldMatrix(false, false);
    basisBone(pel, I.pelvis, lpel, upr, fpel);
    const sp = PV().copy(up);
    ['spine_01', 'spine_02'].forEach((n) => { B[I[n]].updateWorldMatrix(false, false); aimBone(B[I[n]], I[n], sp); });
    // στήθος: ακολουθεί τους ώμους (στροφή κορμού στο τρέξιμο)
    const shL = T3(W(J.arms[ar0].sh)), shR = T3(W(J.arms[1 - ar0].sh));
    const lch = PV().copy(shL).sub(shR); lch.addScaledVector(up, -lch.dot(up)).normalize();
    const fch = PV().crossVectors(lch, up).normalize();
    B[I.spine_03].updateWorldMatrix(false, false); basisBone(B[I.spine_03], I.spine_03, lch, up, fch);
    const headP = T3(W([J.torsoTop[0], J.torsoTop[1] + 0.25 + J.nod, J.torsoTop[2] + 2.55 - J.nod * 0.3]));
    const hd = PV().copy(headP).sub(top).normalize().lerp(PV(0, 1, 0), 0.6).normalize(); // το κεφάλι μένει πιο όρθιο
    B[I.neck_01].updateWorldMatrix(false, false); aimBone(B[I.neck_01], I.neck_01, PV().copy(hd).lerp(up, 0.5));
    const fh = PV().copy(fwd).addScaledVector(hd, -fwd.dot(hd)).normalize();
    B[I.Head].updateWorldMatrix(false, false); basisBone(B[I.Head], I.Head, PV().crossVectors(hd, fh), hd, fh);
    // χέρια
    [['l', ar0], ['r', 1 - ar0]].forEach(([s, ai]) => {
      const a = J.arms[ai], S = T3(W(a.sh)), E = T3(W(a.el)), Hd = T3(W(a.hd));
      B[I['clavicle_' + s]].updateWorldMatrix(false, false);
      const ua = B[I['upperarm_' + s]]; ua.updateWorldMatrix(false, false); aimBone(ua, I['upperarm_' + s], PV().copy(E).sub(S));
      const la = B[I['lowerarm_' + s]]; la.updateWorldMatrix(false, false); aimBone(la, I['lowerarm_' + s], PV().copy(Hd).sub(E));
      B[I['hand_' + s]].updateWorldMatrix(false, false);
    });
    // πόδια
    [['l', lg0], ['r', 1 - lg0]].forEach(([s, li]) => {
      const l = J.legs[li], H = T3(W(l.hip)), K = T3(W(l.knee)), A = T3(W(l.ank)), T = T3(W(l.toe));
      const th = B[I['thigh_' + s]]; th.updateWorldMatrix(false, false); aimBone(th, I['thigh_' + s], PV().copy(K).sub(H));
      const ca = B[I['calf_' + s]]; ca.updateWorldMatrix(false, false); aimBone(ca, I['calf_' + s], PV().copy(A).sub(K));
      const ft = B[I['foot_' + s]]; ft.updateWorldMatrix(false, false); aimBone(ft, I['foot_' + s], PV().copy(T).sub(A).add(PV(0, -0.35, 0)));
    });
    // πάνω από το «χειροκίνητο» αποτέλεσμα, οι κινήσεις motion capture
    const dyc = clipPose(m, o, M);
    if (HUM.clips && M.wc > 0.01) {
      const q = M.qa, w = M.wc, yaw = _h.qy.setFromAxisAngle(PV(0, 1, 0), Math.atan2(fwd.x, fwd.z));
      const rq = HUM.bwq[0], tmp = _h.qt, out = _h.qo;
      B.forEach((b, i) => {
        if (i === 0) return;
        tmp.set(q[i * 4], q[i * 4 + 1], q[i * 4 + 2], q[i * 4 + 3]);
        if (i === I.pelvis) {
          // κλίση σώματος (στροφές/επιτάχυνση): περιστροφή γύρω από τον οριζόντιο άξονα κάθετο στην κλίση
          const lx = M.lx || 0, lz = M.lz || 0, la = Math.hypot(lx, lz);
          if (la > 0.002) { _h.ql = _h.ql || new THREE.Quaternion(); _h.ql.setFromAxisAngle(PV(lz / la, 0, -lx / la), la); out.copy(rq).invert().multiply(_h.ql).multiply(yaw).multiply(rq).multiply(tmp); }
          else out.copy(rq).invert().multiply(yaw).multiply(rq).multiply(tmp);
          tmp.copy(out);
        }
        b.quaternion.slerp(tmp, w);
      });
      const py = (HUM.bwp[I.pelvis].y + dyc) * HUM.S * (M.hgt || 1);
      const tp = B[0].worldToLocal(PV(hipC.x, py, hipC.z));
      pel.position.lerp(tp, w);
    }
    // το βλέμμα ακολουθεί τη μπάλα: λαιμός + κεφάλι στρίβουν (με όρια και ομαλά), όπως οι πραγματικοί παίκτες
    if (m.ball && _h.qt) {
      const b = m.ball, hb = B[I.Head], nk = B[I.neck_01];
      const can = (o.state === 'ok' || o.state === 'rec') && !(PROC[o.pose] && !M.act) && !(M.act && /kick|strike|header|scissor|penalty|tackle|Dive|Throw|DropKick|Pass|Catch|Scoop/.test(M.act.k || ''));
      hb.updateWorldMatrix(true, false);
      const hp = hb.getWorldPosition(PV()), tg = PV(b.x, 1.25 + (b.z || 0), b.y).sub(hp), d = tg.length();
      let wy = 0, wp = 0;
      if (can && d > 3) {
        tg.divideScalar(d);
        let dy = Math.atan2(tg.x, tg.z) - Math.atan2(fwd.x, fwd.z);
        while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
        if (Math.abs(dy) < 1.9) { wy = Math.max(-1.05, Math.min(1.05, dy)); wp = Math.max(-0.35, Math.min(0.55, -Math.asin(Math.max(-1, Math.min(1, tg.y))) - 0.12)); }
      }
      const k = Math.min(1, (M.dt || 0.016) * 7);
      M.hy = (M.hy || 0) + (wy - (M.hy || 0)) * k; M.hp = (M.hp || 0) + (wp - (M.hp || 0)) * k;
      if (Math.abs(M.hy) + Math.abs(M.hp) > 0.01) {
        const qy = _h.qhy || (_h.qhy = new THREE.Quaternion()), qp = _h.qhp || (_h.qhp = new THREE.Quaternion()), qw = _h.qhw || (_h.qhw = new THREE.Quaternion());
        const yv = PV(0, 1, 0);
        // λαιμός: ~35% της στροφής
        nk.updateWorldMatrix(true, false); worldQ(nk, qw); qy.setFromAxisAngle(yv, M.hy * 0.35); setWorldQ(nk, qw.premultiply(qy));
        // κεφάλι: η υπόλοιπη στροφή + σκύψιμο/σήκωμα προς τη μπάλα
        hb.updateWorldMatrix(true, false); worldQ(hb, qw); qy.setFromAxisAngle(yv, M.hy * 0.65);
        const fdir = PV(fwd.x, 0, fwd.z).applyQuaternion(_h.qhy.setFromAxisAngle(yv, M.hy)), lax = PV().crossVectors(yv, fdir).normalize();
        qy.setFromAxisAngle(yv, M.hy * 0.65); qp.setFromAxisAngle(lax, M.hp);
        setWorldQ(hb, qw.premultiply(qy).premultiply(qp));
      }
    }
    const z = o.z || 0;
    M.shadow.position.set(o.x, 0.06, o.y + 0.6); const sc = 6.5 * Math.max(0.4, 1 - z / 40); M.shadow.scale.set(sc, sc * 0.7, 1);
  }

  // ================= ΠΡΟΕΠΙΣΚΟΠΗΣΗ ΗΡΩΑ (ΚΑΡΙΕΡΑ) =================
  // Ένας μικρός δικός της renderer (εκτός οθόνης), που ζωγραφίζεται στον καμβά της σελίδας.
  GL.preview = (cv2d, getO) => {
    const tok = (GL._pvTok = (GL._pvTok || 0) + 1);
    loadThree().then(() => {
      initCore();
      if (!HUM.loading) loadHuman();
      return HUM.loading;
    }).then(() => {
      if (!HUM.ready || tok !== GL._pvTok) return;
      if (!GL._pvR) {
        GL._pvR = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
        const sc = (GL._pvS = new THREE.Scene());
        sc.add(new THREE.HemisphereLight(0xffffff, 0x334433, 0.75));
        const d = new THREE.DirectionalLight(0xfff2e0, 0.65); d.position.set(30, 60, 50); sc.add(d);
        const r = new THREE.DirectionalLight(0x7fd8ff, 0.35); r.position.set(-40, 30, -50); sc.add(r);
        GL._pvC = new THREE.PerspectiveCamera(26, 120 / 170, 1, 400);
      }
      const R = GL._pvR, S = GL._pvS, C = GL._pvC;
      const W = cv2d.width, H = cv2d.height;
      R.setPixelRatio(1); R.setSize(W, H, false);
      C.aspect = W / H; C.updateProjectionMatrix();
      // ένας ήρωας κάθε φορά στη σκηνή προεπισκόπησης
      if (GL._pvM) { S.remove(GL._pvM.g); GL._pvM = null; }
      let M = null, key = '';
      const ctx = cv2d.getContext('2d');
      const loop = (now) => {
        if (tok !== GL._pvTok || !cv2d.isConnected) return;
        const o = getO(), t = now / 1000;
        const k = manKey(o);
        if (k !== key) { if (M) S.remove(M.g); M = human(o); key = k; S.add(M.g); GL._pvM = M; }
        const a = t * 0.6;
        o.yx = Math.sin(a); o.yy = Math.cos(a); o.x = 0; o.y = 0; o.spd = 0; o.phase = 0; o.pose = ''; o.state = 'ok';
        poseHuman({ t }, o, M);
        M.shadow.visible = true;
        C.position.set(0, 11, 44); C.lookAt(0, 7.2, 0);
        R.render(S, C);
        cv2d._gl3 = true; ctx.clearRect(0, 0, W, H); ctx.drawImage(R.domElement, 0, 0, W, H);
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    }).catch(() => {});
    return true;
  };

  // ---------- μπάλα ----------
  function ballMesh() {
    const c = canvas(512, 256), x = c.getContext('2d');
    x.fillStyle = '#f7f7f7'; x.fillRect(0, 0, 512, 256);
    x.fillStyle = '#16171c'; x.strokeStyle = 'rgba(0,0,0,0.25)'; x.lineWidth = 3;
    const pent = (a, b, r, sy) => { x.beginPath(); for (let i = 0; i < 5; i++) { const t = (i / 5) * Math.PI * 2 - Math.PI / 2; x.lineTo(a + Math.cos(t) * r, b + Math.sin(t) * r * sy); } x.closePath(); x.fill(); };
    for (let i = 0; i < 5; i++) { pent(i * 102.4 + 10, 62, 22, 0.9); pent(i * 102.4 + 61, 128, 26, 1); pent(i * 102.4 + 10, 194, 22, 0.9); }
    pent(256, 8, 60, 0.15); pent(256, 248, 60, 0.15);
    for (let i = 0; i < 10; i++) { x.beginPath(); x.moveTo(i * 51.2 + 10, 62); x.lineTo(i * 51.2 + 36, 128); x.stroke(); }
    const mm = new THREE.Mesh(new THREE.SphereGeometry(1.25, 20, 14), new THREE.MeshPhongMaterial({ map: tex(c), shininess: 60, specular: new THREE.Color('#666'), emissive: new THREE.Color('#1a1a1a') }));
    mm.castShadow = true;
    return mm;
  }

  // ---------- «neon» στάδιο: διαζώματα, φωτεινές λωρίδες, γιγαντοοθόνες, ουρανός πόλης ----------
  let _fade = null;
  function fadeTex() {
    if (_fade) return _fade;
    const c = canvas(4, 64), x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 64);
    g.addColorStop(0, '#000'); g.addColorStop(1, '#fff'); x.fillStyle = g; x.fillRect(0, 0, 4, 64);
    return (_fade = tex(c));
  }
  function glowTex(col) {
    const c = canvas(128, 128), x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 2, 64, 64, 63);
    g.addColorStop(0, '#fff'); g.addColorStop(0.15, col); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128); return tex(c);
  }
  // φωτεινή λωρίδα με κείμενο που κυλάει (ανάμεσα στα διαζώματα)
  function ribbonTex(th, words) {
    const c = canvas(2048, 64), x = c.getContext('2d');
    if (th.day) {
      // μέρα: λευκή διαφημιστική λωρίδα με πορτοκαλί/σκούρα γράμματα
      x.fillStyle = '#f2f2f2'; x.fillRect(0, 0, 2048, 64); x.font = '900 40px "Roboto Condensed", sans-serif'; x.textBaseline = 'middle';
      let px = 14, i = 0; while (px < 2048) { const w = words[i % words.length]; x.fillStyle = i % 2 ? '#20275a' : '#E05B1F'; x.fillText(w, px, 34); px += x.measureText(w).width + 60; i++; }
      const t = tex(c); t.wrapS = THREE.RepeatWrapping; t.repeat.set(2, 1); return t;
    }
    x.fillStyle = '#05060a'; x.fillRect(0, 0, 2048, 64);
    x.font = '34px "Press Start 2P", monospace'; x.textBaseline = 'middle';
    let px = 10, i = 0;
    while (px < 2048) { const w = words[i % words.length], col = th.neon[i % th.neon.length]; x.fillStyle = col; x.shadowColor = col; x.shadowBlur = 14; x.fillText(w, px, 34); px += x.measureText(w).width + 70; i++; }
    const t = tex(c); t.wrapS = THREE.RepeatWrapping; t.repeat.set(2, 1); return t;
  }
  function skyTex(th) {
    const c = canvas(2048, 512), x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 512);
    if (th.day) {
      // μέρα: γαλάζιος ουρανός με σύννεφα, δέντρα/λόφοι στον ορίζοντα
      g.addColorStop(0, th.sky[0]); g.addColorStop(0.8, th.sky[1]); g.addColorStop(1, '#e9f1f6'); x.fillStyle = g; x.fillRect(0, 0, 2048, 512);
      for (let i = 0; i < 26; i++) { const cx = Math.random() * 2048, cy = 60 + Math.random() * 220, r = 30 + Math.random() * 70; for (let k = 0; k < 6; k++) { const gr = x.createRadialGradient(cx + k * r * 0.5, cy + Math.sin(k) * 12, 0, cx + k * r * 0.5, cy + Math.sin(k) * 12, r); gr.addColorStop(0, 'rgba(255,255,255,0.85)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(cx + k * r * 0.5 - r, cy - r, r * 2, r * 2); } }
      x.fillStyle = '#5d7d58'; x.beginPath(); x.moveTo(0, 512); for (let px = 0; px <= 2048; px += 32) x.lineTo(px, 450 - Math.sin(px * 0.004) * 22 - Math.random() * 10); x.lineTo(2048, 512); x.fill();
      x.fillStyle = '#3f5f3c'; for (let px = 0; px < 2048; px += 9) { const h = 20 + Math.random() * 30; x.beginPath(); x.arc(px, 482 - h * 0.4, h * 0.45, 0, 7); x.fill(); }
      const t = tex(c); t.wrapS = THREE.RepeatWrapping; t.repeat.set(2, 1); return t;
    }
    g.addColorStop(0, th.sky[0]); g.addColorStop(0.75, th.sky[1]); g.addColorStop(1, th.sky[0]);
    x.fillStyle = g; x.fillRect(0, 0, 2048, 512);
    // σιλουέτες κτιρίων με φωτισμένα παράθυρα
    let bx = 0;
    while (bx < 2048) {
      const w = 40 + Math.random() * 90, h = 120 + Math.random() * 300;
      x.fillStyle = '#04050a'; x.fillRect(bx, 512 - h, w, h);
      for (let wy = 512 - h + 8; wy < 500; wy += 12) for (let wx = bx + 6; wx < bx + w - 6; wx += 10) if (Math.random() < 0.28) { x.fillStyle = Math.random() < 0.7 ? 'rgba(255,220,160,0.55)' : th.neon[(Math.random() * th.neon.length) | 0]; x.fillRect(wx, wy, 4, 5); }
      if (Math.random() < 0.25) { const col = th.neon[(Math.random() * th.neon.length) | 0]; x.fillStyle = col; x.shadowColor = col; x.shadowBlur = 20; x.fillRect(bx + 4, 512 - h - 6, w - 8, 4); x.shadowBlur = 0; }
      bx += w + 4 + Math.random() * 20;
    }
    const t = tex(c); t.wrapS = THREE.RepeatWrapping; t.repeat.set(2, 1); return t;
  }
  function screenTex() { const c = canvas(512, 256); return { c, t: tex(c), key: '' }; }
  function drawScreen(m, S, th) {
    const a = m.teams[0], b = m.teams[1], min = m.minute ? m.minute() : 0;
    const key = a.score + ':' + b.score + ':' + min + ':' + (m.state === 'goal' ? Math.floor(m.t * 4) % 2 : 0);
    if (S.key === key) return; S.key = key;
    const x = S.c.getContext('2d');
    x.fillStyle = '#05060b'; x.fillRect(0, 0, 512, 256);
    x.strokeStyle = th.neon[0]; x.lineWidth = 6; x.strokeRect(6, 6, 500, 244);
    x.textAlign = 'center'; x.textBaseline = 'middle';
    if (m.state === 'goal' && Math.floor(m.t * 4) % 2) { x.fillStyle = th.neon[2]; x.font = '72px "Press Start 2P", monospace'; x.fillText('ΓΚΟΛ!', 256, 128); }
    else {
      const ab = (T) => SC.up(T.t.name).replace(/[^A-ZΑ-Ω0-9]/g, '').slice(0, 3);
      x.font = '30px "Press Start 2P", monospace'; x.fillStyle = a.kit.shirt; x.fillText(ab(a), 110, 92); x.fillStyle = b.kit.shirt === '#0B0B0E' ? '#fff' : b.kit.shirt; x.fillText(ab(b), 402, 92);
      x.fillStyle = '#fff'; x.font = '64px "Press Start 2P", monospace'; x.fillText(a.score + '-' + b.score, 256, 96);
      x.fillStyle = th.neon[1]; x.font = '26px "Press Start 2P", monospace'; x.fillText(min + "'", 256, 180);
      x.fillStyle = th.neon[0]; x.font = '16px "Press Start 2P", monospace'; x.fillText('SALONICUP ARCADE', 256, 226);
    }
    S.t.needsUpdate = true;
  }
  function buildNeon(root, m, th) {
    const add = (o) => (root.add(o), o);
    const basic = (o) => new THREE.MeshBasicMaterial(o);
    // ουρανός/πόλη πίσω από το γήπεδο
    const sky = add(new THREE.Mesh(new THREE.CylinderGeometry(900, 900, 520, 40, 1, true, Math.PI * 0.55, Math.PI * 0.9), basic({ map: skyTex(th), side: THREE.BackSide, fog: false })));
    sky.position.set(PW / 2, 200, PH / 2);
    // πάνω διάζωμα κερκίδας + στέγαστρο με φωτεινή άκρη
    const crowd2 = tex(SC.crowdTile(m.teams[0].kit, m.teams[1].kit), [14, 3]);
    const up = add(new THREE.Mesh(geo.plane, basic({ map: crowd2, color: 0x8a8a8a })));
    up.scale.set(PW + 520, 70, 1); up.position.set(PW / 2, 92, -112); up.rotation.x = -0.72;
    const rib = ribbonTex(th, ['SALONICUP', 'ARCADE', 'ΘΕΣΣΑΛΟΝΙΚΗ', '8X8', SC.up(m.leagueName || 'LEAGUE'), SC.up(m.teams[0].t.name), SC.up(m.teams[1].t.name)]);
    const ribbon = add(new THREE.Mesh(geo.plane, basic({ map: rib })));
    ribbon.scale.set(PW + 520, 7, 1); ribbon.position.set(PW / 2, 63, -79); ribbon.rotation.x = -0.25;
    const ribbon2 = add(new THREE.Mesh(geo.plane, basic({ map: rib, color: 0xbbbbbb })));
    ribbon2.scale.set(PW + 520, 5, 1); ribbon2.position.set(PW / 2, 6.5, -21); ribbon2.rotation.x = -0.4;
    const roof = add(new THREE.Mesh(geo.plane, new THREE.MeshLambertMaterial({ color: th.day ? '#5a606c' : '#0d0e14', side: THREE.DoubleSide })));
    roof.scale.set(PW + 540, 60, 1); roof.position.set(PW / 2, 128, -128); roof.rotation.x = Math.PI / 2 - 0.2;
    const edge = add(new THREE.Mesh(geo.plane, basic({ color: th.neon[0] })));
    edge.scale.set(PW + 540, 1.6, 1); edge.position.set(PW / 2, 122, -99);
    // σειρές προβολέων κάτω από το στέγαστρο
    const lampMat = basic({ color: 0xffffff });
    for (let i = 0; i < 14; i++) { const l = add(new THREE.Mesh(geo.plane, lampMat)); l.scale.set(14, 4, 1); l.position.set(-200 + i * ((PW + 400) / 13), 118, -96); }
    // γιγαντοοθόνες
    const S = screenTex(); drawScreen(m, S, th);
    [[-90, 1], [PW + 90, -1]].forEach(([x, d]) => {
      const sc = add(new THREE.Mesh(geo.plane, basic({ map: S.t }))); sc.scale.set(64, 32, 1); sc.position.set(x, 150, -90); sc.rotation.y = d * 0.25;
      const fr = add(new THREE.Mesh(geo.plane, basic({ color: '#05060a' }))); fr.scale.set(68, 36, 1); fr.position.set(x - d * 0.3, 150, -90.6); fr.rotation.y = d * 0.25;
    });
    // κερκίδες πίσω από τις εστίες + φωτεινές λωρίδες
    const tileT = seatTile(), ends = [];
    [[-34, -1], [PW + 34, 1]].forEach(([ex, d]) => {
      const e = add(new THREE.Mesh(geo.plane, basic({ map: tileT, color: 0xb0b0b0, side: THREE.DoubleSide }))); ends.push(e);
      e.scale.set(PH + 120, 100, 1); e.rotation.y = d > 0 ? -Math.PI / 2 : Math.PI / 2; e.rotateX(-0.6); e.position.set(ex + d * 66, 40, PH / 2);
      const r = add(new THREE.Mesh(geo.plane, basic({ map: rib, side: THREE.DoubleSide }))); r.scale.set(PH + 120, 5, 1); r.rotation.y = d > 0 ? -Math.PI / 2 : Math.PI / 2; r.position.set(ex + d * 26, 4, PH / 2);
    });
    // πύργοι προβολέων με «φωτοστέφανο»
    const glows = [];
    LAMPS.forEach(([x, y], i) => {
      const pole = add(new THREE.Mesh(geo.cyl, mat('#1c1d24'))); seg(pole, [x, y, 0], [x, y, 150], 1.4);
      const panel = add(new THREE.Mesh(geo.plane, basic({ color: 0xffffff }))); panel.scale.set(22, 10, 1); panel.position.set(x, 156, y); panel.lookAt(PW / 2, 0, PH / 2);
      if (th.day) return;   // μέρα: χωρίς φωτοστέφανα/αντανακλάσεις προβολέων
      const g = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(th.lamps[i]), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.85 }));
      g.scale.set(120, 120, 1); g.position.set(x, 156, y); add(g); glows.push(g);
      // λάμψη/αντανάκλαση του προβολέα στο βρεγμένο χορτάρι
      const sm = new THREE.Mesh(geo.plane, basic({ map: glowTex(th.lamps[i]), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.14 }));
      sm.rotation.x = -Math.PI / 2; sm.scale.set(110, 260, 1);
      sm.position.set(x + (PW / 2 - x) * 0.25, 0.06, y + (PH / 2 - y) * 0.35); sm.renderOrder = 1; add(sm);
    });
    if (th.day) return { rib, sky, S, glows, ends };
    // λεπτή «ομίχλη» φωτός πάνω από το γήπεδο
    const haze = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(th.fog), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.35 }));
    haze.scale.set(900, 260, 1); haze.position.set(PW / 2, 60, -40); add(haze);
    // neon γραμμές κατά μήκος της κερκίδας και «δέσμες» φωτός από το στέγαστρο
    [[0.33, 0], [0.7, 1]].forEach(([k, ci]) => {
      const l = add(new THREE.Mesh(geo.plane, basic({ color: th.neon[ci] })));
      l.scale.set(PW + 500, 0.9, 1); l.position.set(PW / 2, 5 + 56 * k + 1, -20 - 56 * k - 0.6); l.rotation.x = -0.62;
    });
    const beamC = canvas(32, 256), bx = beamC.getContext('2d'), bg = bx.createLinearGradient(0, 0, 0, 256);
    bg.addColorStop(0, 'rgba(255,255,255,0.9)'); bg.addColorStop(1, 'rgba(255,255,255,0)'); bx.fillStyle = bg; bx.fillRect(0, 0, 32, 256);
    const beamT = tex(beamC);
    for (let i = 0; i < 7; i++) {
      const bm = add(new THREE.Mesh(geo.plane, basic({ map: beamT, color: th.neon[i % 2 ? 1 : 0], transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })));
      bm.scale.set(18, 140, 1); bm.position.set(-60 + i * ((PW + 120) / 6), 60, -60); bm.rotation.z = (i - 3) * 0.08;
    }
    return { rib, sky, S, glows, ends };
  }
  function animNeon(m) {
    const N = built.N; if (!N) return;
    N.rib.offset.x = (m.t * 0.03) % 1;
    drawScreen(m, N.S, built.th);
    const pulse = m.state === 'goal' ? 1 + Math.sin(m.t * 14) * 0.25 : 1;
    N.glows.forEach((g, i) => { g.material.opacity = 0.75 * pulse + Math.sin(m.t * 1.7 + i) * 0.05; });
    if (post) post.comp.uniforms.k.value = m.state === 'goal' ? 1.35 : 1.0;
  }

  // ---------- στήσιμο σκηνής για κάθε αγώνα ----------
  function build(m) {
    if (built) { scene.remove(built.root); built.root.traverse((o) => { if (o.material && o.material.map && o.material.map !== blobTex) o.material.map.dispose(); }); }
    const root = new THREE.Group();
    const th = themeFor(m); applyTheme(th);
    // έδαφος: «βρεγμένο» χορτάρι που γυαλίζει κάτω από τους προβολείς
    const pitchM = new THREE.MeshPhongMaterial({ map: pitchTexture(th), specular: new THREE.Color(th.day ? '#0d0f0d' : '#2a2e33'), shininess: th.day ? 6 : 26 });
    grassDetail(pitchM);
    const pitch = new THREE.Mesh(geo.plane, pitchM);
    pitch.rotation.x = -Math.PI / 2; pitch.scale.set(MX1 - MX0, MY1 - MY0, 1); pitch.position.set((MX0 + MX1) / 2, 0, (MY0 + MY1) / 2);
    pitch.receiveShadow = true;
    root.add(pitch);
    const out = new THREE.Mesh(geo.plane, new THREE.MeshPhongMaterial({ color: th.grass[2], specular: new THREE.Color('#222'), shininess: 16 })); out.rotation.x = -Math.PI / 2; out.scale.set(2400, 1600, 1); out.position.set(PW / 2, -0.2, PH / 2); root.add(out);
    const N = buildNeon(root, m, th);
    // LED
    const B = boardsTexture();
    const bm = new THREE.Mesh(geo.plane, new THREE.MeshBasicMaterial({ map: B.t }));
    bm.scale.set(PW + 80, 4.4, 1); bm.position.set(PW / 2, 2.2, -16); root.add(bm);
    // αντανάκλαση των LED στο βρεγμένο χορτάρι
    const bref = new THREE.Mesh(geo.plane, new THREE.MeshBasicMaterial({ map: B.t, alphaMap: fadeTex(), transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false }));
    bref.rotation.x = -Math.PI / 2; bref.scale.set(PW + 80, 14, 1); bref.position.set(PW / 2, 0.08, -8.5); bref.renderOrder = 1; if (!th.day) root.add(bref);
    // κερκίδα απέναντι (κάτω διάζωμα)
    const seats = seatTexture(PW + 500, th.day), crowd = [seats, seats, seats, seats];
    const st = new THREE.Mesh(geo.plane, new THREE.MeshBasicMaterial({ map: seats, color: new THREE.Color(th.crowd) }));
    st.scale.set(PW + 500, 80, 1); st.position.set(PW / 2, 5 + 28, -20 - 28); st.rotation.x = -0.62; root.add(st);
    // πάγκοι, τούνελ, αναπληρωματικοί (κάθονται στους πάγκους και πανηγυρίζουν με την κερκίδα)
    const subs = [];
    m.teams.forEach((T, i) => { const x = PW / 2 + (i ? 68 : -68); dugout(root, x, T); for (let k = 0; k < 6; k++) subs.push({ p: new THREE.Vector3(x - 12 + k * 4.6, 1.2, -12.6), yaw: 0, team: T.side, v: T.side * 6 + (k % 2) }); });
    tunnel(root, th);
    // ζωντανή κερκίδα
    const C3 = buildCrowd3D(root, m, { main: st, ends: N.ends }, GL.q, subs);
    C3.mat.uniforms.uTint.value.set(th.crowd).multiplyScalar(0.82);
    // σημαίες: στο πάνω μέρος της κερκίδας (χρώματα ομάδων) και στα κόρνερ
    const flags = [];
    st.updateMatrixWorld(true);
    for (let i = 0; i < 8; i++) {
      const T = m.teams[i < 4 ? 0 : 1], u = -0.42 + (i / 7) * 0.84 + (i < 4 ? -0.02 : 0.02), p = new THREE.Vector3(u, 0.2, 0).applyMatrix4(st.matrixWorld);
      flags.push(flag(root, p.x, p.y, p.z + 1, i % 2 ? 0.25 : -0.25, 14, 8, T.kit.shirt, T.kit.second || '#111', i % 3 === 0 ? 1 : 0));
    }
    N.ends.forEach((e, i) => { e.updateMatrixWorld(true); const T = m.teams[i]; [-0.25, 0.25].forEach((u, j) => { const p = new THREE.Vector3(u, 0.1, 0).applyMatrix4(e.matrixWorld); flags.push(flag(root, p.x, p.y, p.z, i ? -Math.PI / 2 : Math.PI / 2, 13, 8, T.kit.shirt, T.kit.second || '#111', j)); }); });
    [[0, 0], [PW, 0], [0, PH], [PW, PH]].forEach(([x, y]) => { const fm = flag(root, x, 0, y, x ? Math.PI : 0, 3.2, 2.4, '#E05B1F', '#ffd23f', 0, 9); fm.uniforms.uAmp.value = 0.6; flags.push(fm); });
    // εστίες
    const netC = netTexture();
    const nets = [goal(root, 0, 1, netC), goal(root, PW, -1, netC)];
    // παίκτες + διαιτητής
    const men = new Map();
    const add = (o) => { const M = HUM.ready ? human(o) : man(o); men.set(o, M); root.add(M.g); };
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
    built = { uid: m.uid, root, B, crowd, st, men, ring, ball, bshadow, nets, parts, NP, look: new Map(), th, N, C3, flags };
  }

  // ---------- κάμερα: ίδια λογική με την τηλεοπτική του 2D (R.cam) ----------
  const tgt = { x: 0, v: null, w: null, e: null };
  function updCamera(m, vw, vh) {
    const rc = SC.R.cam, portrait = vw < vh;
    // τηλεοπτικό πλάνο: λίγο πιο χαμηλά και πιο ανοιχτά, ώστε να φαίνεται και το στάδιο
    // λειτουργίες κάμερας: ΤΗΛΕΟΠΤΙΚΗ (κλασικό πλάνο), ΠΛΑΤΙΑ (βλέπεις όλη τη φάση), ΔΥΝΑΜΙΚΗ (πιο χαμηλά/κοντά, «ζουμάρει» στις φάσεις)
    const mode = (SC.settings && SC.settings.cam) || 'tv', b = m.ball;
    let wW = portrait ? 120 : 250, elev = portrait ? 0.5 : 0.38, follow = portrait ? 0.55 : 0.22;
    if (mode === 'wide') { wW = portrait ? 150 : 330; elev = portrait ? 0.62 : 0.52; follow = portrait ? 0.4 : 0.12; }
    if (mode === 'dyn' && !portrait) {
      const near = Math.min(b.x, PW - b.x) < 120 ? 1 : 0, high = SC.clamp(b.z / 40, 0, 1), fast = SC.clamp((Math.hypot(b.vx, b.vy) - 150) / 250, 0, 1);
      wW = 205 - near * 30 + high * 45 + fast * 30; elev = 0.3 + high * 0.06; follow = 0.38;
    }
    tgt.w = tgt.w == null ? wW : tgt.w + (wW - tgt.w) * 0.03;
    tgt.e = tgt.e == null ? elev : tgt.e + (elev - tgt.e) * 0.03;
    const width = tgt.w; elev = tgt.e;
    // η κάμερα ακολουθεί και το βάθος (y) της μπάλας (λίγο μπροστά από εκεί που πηγαίνει)
    const want = PH / 2 + (b.y + b.vy * 0.2 - PH / 2) * follow;
    tgt.v = tgt.v == null ? want : tgt.v + (want - tgt.v) * 0.05;
    const tz = tgt.v;
    const hf = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect);
    const D = width / 2 / Math.tan(hf / 2) + PH * 0.18;
    const sh = m.shake ? [SC.rand(-1, 1) * m.shake * 0.5, SC.rand(-1, 1) * m.shake * 0.5] : [0, 0];
    const x = rc.x + sh[0];
    camera.position.set(x, Math.sin(elev) * D + sh[1], tz + Math.cos(elev) * D);
    // ο «ήλιος» των σκιών ακολουθεί το πλάνο
    lights.sun.position.set(x - 90, 260, tz - 140); lights.sun.target.position.set(x, 0, tz - 10); lights.sun.target.updateMatrixWorld();
    camera.lookAt(x, 0, tz - (portrait ? 14 : 34));
    // τηλεοπτικές λήψεις (επανάληψη γκολ / κοντινό σκόρερ), με ομαλή μετάβαση
    const cmode = m.camMode;
    if (cmode) {
      const b = m.ball, cp = GL._cp || (GL._cp = { p: camera.position.clone(), l: new THREE.Vector3(), on: 0 });
      let P, Lk;
      if (cmode.k === 'close' && cmode.p) {
        const p = cmode.p, fx = p.yx || 1, fy = p.yy || 0;
        P = new THREE.Vector3(p.x + fx * 30 - fy * 10, 11, p.y + fy * 30 + fx * 10);
        Lk = new THREE.Vector3(p.x, 9, p.y);
      } else if (cmode.angle === 'goal') {
        const gx = cmode.side ? PW : 0, sg = cmode.side ? 1 : -1;
        P = new THREE.Vector3(gx + sg * 62, 26, CY + (b.y - CY) * 0.4 + 70);
        Lk = new THREE.Vector3(b.x, 4 + b.z * 0.5, b.y);
      } else {
        P = new THREE.Vector3(b.x - (cmode.side ? 1 : -1) * 45, 13, b.y + 62);
        Lk = new THREE.Vector3(b.x, 5 + b.z * 0.5, b.y);
      }
      if (!cp.on) { cp.p.copy(P); cp.l.copy(Lk); }
      cp.p.lerp(P, cp.on ? 0.12 : 1); cp.l.lerp(Lk, cp.on ? 0.2 : 1); cp.on = 1;
      camera.position.copy(cp.p); camera.lookAt(cp.l);
    } else if (GL._cp) GL._cp.on = 0;
    if (GL.debugCam) { const d = GL.debugCam; camera.position.set(d[0], d[1], d[2]); camera.lookAt(d[3], d[4], d[5]); }
  }

  // κερκίδα που αντιδρά: γκολ (πανηγυρισμός της μιας πλευράς, σιωπή της άλλης), φάση κοντά στην εστία (ένταση),
  // χαμένη ευκαιρία (χέρια στο κεφάλι), απόκρουση (χειροκρότημα), συνθήματα (κασκόλ ψηλά), τελικό σφύριγμα
  function crowdLive(m) {
    const C = built.C3; if (!C) return;
    const e = [0.07, 0.07, 0.05], up = [0, 0, 0], b = m.ball;
    if (m.state === 'play' || m.state === 'set') m.teams.forEach((T) => {
      const gx = T.dir > 0 ? PW : 0, att = b.owner ? b.owner.team === T : b.lastTouch && b.lastTouch.team === T;
      if (att) { const k = SC.clamp(1 - (Math.abs(b.x - gx) - 40) / 200, 0, 1); e[T.side] += 0.35 * k; up[T.side] += k > 0.8 ? 0.15 : 0; }
    });
    if (m.chant) { const s = m.chant.side ?? 0; e[s] = Math.max(e[s], 0.3); up[s] = Math.max(up[s], 0.75); }
    const ev = m.crowdEv;
    if (ev && m.t - ev.t < 1.6) {
      if (ev.k === 'ooh') { up[ev.side] = 0.85; e[ev.side] = 0.12; e[2] = Math.max(e[2], 0.15); }
      if (ev.k === 'save') { e[ev.side] = 0.55; up[ev.side] = 0.5; }
    }
    const sc = m.scoringTeam;
    if ((m.state === 'goal' || m.camMode) && sc) { e[sc.side] = 1; up[sc.side] = 1; e[1 - sc.side] = 0; up[1 - sc.side] = 0; e[2] = 0.45; up[2] = 0.3; }
    if (m.state === 'fulltime' || m.state === 'halftime') { const d = m.teams[0].score - m.teams[1].score; [0, 1].forEach((i) => { const w = i === 0 ? d : -d; e[i] = w > 0 ? 0.9 : w < 0 ? 0 : 0.25; up[i] = w > 0 ? 1 : 0; }); }
    for (let i = 0; i < 3; i++) { C.exc[i] += (Math.min(1, e[i]) - C.exc[i]) * 0.08; C.up[i] += (Math.min(1, up[i]) - C.up[i]) * 0.12; }
    const u = C.mat.uniforms; u.uT.value = m.t; u.uExc.value.set(C.exc[0], C.exc[1], C.exc[2]); u.uUp.value.set(C.up[0], C.up[1], C.up[2]);
    const wind = 1 + C.exc[0] * 0.5 + C.exc[1] * 0.5;
    built.flags.forEach((f) => { f.uniforms.uT.value = m.t * wind; });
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
      if (now - f.t0 > 3000 && dt < 500) {
        f.sum += dt; f.n++;
        if (f.n >= (GL.pfN || 150)) {
          const avg = f.sum / f.n; f.n = 0; f.sum = 0;
          // αυτόματη προσαρμογή: ένα σκαλί χαμηλότερα κάθε φορά (ULTRA → ΥΨΗΛΗ → ΜΕΣΑΙΑ → ΧΑΜΗΛΗ), μετά 2D
          const i = GL.ORDER.indexOf(GL.q);
          if (avg > 30 && i >= 0 && i < GL.ORDER.length - 1) { GL.setQ(GL.ORDER[i + 1]); GL.autoQ = GL.q; }
          else if (avg > 48 && GL.q === 'low') { GL.fail('slow'); return false; }
        }
      }
    }
    drawBoards(m, built.B);
    crowdLive(m);
    // κερκίδα: ίδια καρέ με το 2D ανάλογα με τη διάθεση
    const mood = m.crowdMood || 'idle', beat = Math.floor(m.t * (mood === 'cheer' ? 7 : mood === 'chant' ? 2.6 : 1.2));
    const fr = mood === 'cheer' ? (beat % 2 ? 2 : 3) : mood === 'chant' ? (beat % 2 ? 1 : 3) : beat % 2 ? 1 : 0;
    if (built.st.material.map !== built.crowd[fr]) built.st.material.map = built.crowd[fr];
    // παίκτες
    built.men.forEach((M, o) => {
      // αποβολή: ο παίκτης φεύγει από το γήπεδο
      if (o.offField) { M.g.visible = false; return; }
      // μετά από αλλαγή παίκτη (άλλο νούμερο/εμφάνιση) ξαναφτιάχνουμε το 3D μοντέλο του
      if (M.key !== manKey(o)) { built.root.remove(M.g); M = HUM.ready ? human(o) : man(o); built.men.set(o, M); built.root.add(M.g); }
      if (M.human) poseHuman(m, o, M); else pose(m, o, M);
    });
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
    animNeon(m);
    draw();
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
