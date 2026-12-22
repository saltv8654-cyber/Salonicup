// SALONICUP ARCADE — online αγώνας 2 παικτών
// Εύρεση αντιπάλου με κωδικό δωματίου μέσω Supabase Realtime (broadcast).
// Μετά τα δύο κινητά μιλάνε απευθείας (WebRTC). Αν αυτό δεν γίνεται, τα μηνύματα περνάνε από το Supabase.
// Ο host τρέχει τον αγώνα, ο guest στέλνει τον χειρισμό του και δείχνει ό,τι του στέλνει ο host.
(function (SC) {
  const REF = 'ulnllizqtgenkdgzdnus';
  const KEY = 'sb_publishable_5hvQz0m4xWGVrQUOyPFkTQ_-WCYKGyJ'; // δημόσιο κλειδί (publishable), όχι μυστικό
  const WS_URL = `wss://${REF}.supabase.co/realtime/v1/websocket?apikey=${KEY}&vsn=1.0.0`;
  const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const INPUT_KEYS = ['x', 'y', 'a1', 'a2', 'a3', 'a4', 'sw', 'trick', 'sprint', 'autoSprint'];

  const mkInput = () => ({ x: 0, y: 0, a1: false, a2: false, a3: false, a4: false, sw: false, trick: false, sprint: false, autoSprint: false, touch: true, mode: 'att', setMode(m) { this.mode = m; } });
  const N = (SC.net = { role: null, code: null, mode: null, peer: null, snaps: [], remoteInput: mkInput(), seen: 0, on: {} });
  const me = Math.random().toString(36).slice(2, 10);
  let ws = null, topic = null, ref = 1, hb = null, pc = null, dcU = null, dcR = null, readyT = null, helloT = null, keepT = null, lastIn = '', lastInT = 0;

  const emit = (k, d) => N.on[k] && N.on[k](d);
  N.newCode = () => Array.from({ length: 5 }, () => ALPH[Math.floor(Math.random() * ALPH.length)]).join('');
  N.clean = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);

  // ---------- Supabase Realtime (πρωτόκολλο Phoenix, χωρίς βιβλιοθήκη) ----------
  function wsSend(event, payload) { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ topic, event, payload, ref: String(ref++), join_ref: '1' })); }
  function sig(k, d) { wsSend('broadcast', { type: 'broadcast', event: 'm', payload: { from: me, k, d } }); }
  // Σύνδεση στο κανάλι του δωματίου. Στο κινητό η σύνδεση κόβεται όταν η εφαρμογή πάει στο παρασκήνιο
  // (π.χ. όταν στέλνεις τον κωδικό στο Viber), οπότε ξανασυνδεόμαστε μόνοι μας στο ίδιο δωμάτιο.
  let reconnT = null, tries = 0;
  function open(code) {
    topic = 'realtime:sca-' + code;
    return new Promise((res, rej) => {
      const w = new WebSocket(WS_URL);
      ws = w;
      let joined = false;
      const to = setTimeout(() => { if (!joined) { rej(new Error('timeout')); try { w.close(); } catch (_) {} } }, 10000);
      w.onopen = () => {
        w.send(JSON.stringify({ topic, event: 'phx_join', payload: { config: { broadcast: { self: false, ack: false }, presence: { key: '' }, private: false } }, ref: String(ref++), join_ref: '1' }));
        clearInterval(hb);
        hb = setInterval(() => w.readyState === 1 && w.send(JSON.stringify({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(ref++) })), 25000);
      };
      w.onmessage = (e) => {
        let m; try { m = JSON.parse(e.data); } catch (_) { return; }
        if (m.event === 'phx_reply' && m.topic === topic && m.payload && m.payload.status === 'ok' && !joined) { joined = true; tries = 0; clearTimeout(to); res(); emit('online'); }
        if (m.event === 'broadcast' && m.payload && m.payload.event === 'm') onSig(m.payload.payload || {});
      };
      w.onerror = () => { if (!joined) { clearTimeout(to); rej(new Error('ws')); } };
      w.onclose = () => { if (ws === w && N.role) scheduleReconnect(); };
    });
  }
  function scheduleReconnect(now) {
    if (!N.role || reconnT) return;
    emit('offline');
    reconnT = setTimeout(() => {
      reconnT = null;
      if (!N.role || (ws && ws.readyState <= 1)) return;
      tries++;
      open(N.code).then(() => { if (N.role === 'guest' && !N.peer) sig('hello', { team: N.myTeam, squad: N.mySquad }); if (N.role === 'host' && N.peer) sig('welcome', { to: N.peer, team: N.myTeam }); })
        .catch(() => scheduleReconnect());
    }, now ? 0 : Math.min(5000, 600 * (tries + 1)));
  }
  // όταν ο παίκτης γυρίζει στην εφαρμογή, ελέγχουμε αμέσως τη σύνδεση
  document.addEventListener('visibilitychange', () => { if (!document.hidden && N.role && (!ws || ws.readyState > 1)) { clearTimeout(reconnT); reconnT = null; scheduleReconnect(true); } });
  N._drop = () => ws && ws.close();

  // ---------- σήματα δωματίου ----------
  function onSig(m) {
    if (!m || m.from === me) return;
    const d = m.d || {};
    if (d.to && d.to !== me) return;
    if (m.from === N.peer) N.seen = Date.now();
    if (m.k === 'hello' && N.role === 'host') {
      if (N.peer && N.peer !== m.from) return sig('full', { to: m.from });
      const first = !N.peer;
      N.peer = m.from; N.seen = Date.now(); N.guestTeam = d.team; N.guestSquad = d.squad;
      sig('welcome', { to: m.from, team: N.myTeam });
      if (first) { emit('paired', { team: d.team }); startRTC(true); }
    } else if (m.k === 'welcome' && N.role === 'guest' && !N.peer) {
      N.peer = m.from; N.seen = Date.now(); N.hostTeam = d.team;
      clearInterval(helloT);
      emit('paired', { team: d.team }); startRTC(false);
    } else if (m.k === 'full' && N.role === 'guest') emit('full');
    else if (m.from !== N.peer) return;
    else if (m.k === 'offer') onOffer(d.sdp);
    else if (m.k === 'answer') pc && pc.setRemoteDescription(d.sdp).catch(() => {});
    else if (m.k === 'ice') pc && d.c && pc.addIceCandidate(d.c).catch(() => {});
    else if (m.k === 'g') onGame(d.g);
    else if (m.k === 'bye') emit('lost', 'bye');
  }

  // ---------- απευθείας σύνδεση (WebRTC) ----------
  function startRTC(isHost) {
    N.mode = null;
    clearTimeout(readyT);
    // αν σε 7" δεν έχει γίνει απευθείας σύνδεση, συνεχίζουμε μέσω Supabase
    readyT = setTimeout(() => { if (!N.mode) { N.mode = 'relay'; emit('ready'); } }, 7000);
    clearInterval(keepT);
    keepT = setInterval(() => N.sendR({ t: 'k' }), 1000);
    try { pc && pc.close(); } catch (_) {}
    pc = dcU = dcR = null;
    if (!window.RTCPeerConnection) return;
    try {
      pc = new RTCPeerConnection({ iceServers: ICE });
      pc.onicecandidate = (e) => e.candidate && sig('ice', { to: N.peer, c: e.candidate.toJSON ? e.candidate.toJSON() : e.candidate });
      pc.onconnectionstatechange = () => { if (pc && pc.connectionState === 'failed' && N.mode === 'p2p') { N.mode = 'relay'; } };
      if (isHost) {
        bind(pc.createDataChannel('u', { ordered: false, maxRetransmits: 0 }));
        bind(pc.createDataChannel('r'));
        pc.createOffer().then((o) => pc.setLocalDescription(o)).then(() => sig('offer', { to: N.peer, sdp: pc.localDescription })).catch(() => {});
      } else pc.ondatachannel = (e) => bind(e.channel);
    } catch (_) { pc = null; }
  }
  function onOffer(sdp) {
    if (!pc) return;
    pc.setRemoteDescription(sdp).then(() => pc.createAnswer()).then((a) => pc.setLocalDescription(a)).then(() => sig('answer', { to: N.peer, sdp: pc.localDescription })).catch(() => {});
  }
  function bind(ch) {
    if (ch.label === 'u') dcU = ch; else dcR = ch;
    ch.onmessage = (e) => { try { onGame(JSON.parse(e.data)); } catch (_) {} };
    ch.onopen = () => { if (dcU && dcR && dcU.readyState === 'open' && dcR.readyState === 'open' && N.mode !== 'p2p') { const first = !N.mode; N.mode = 'p2p'; if (first) emit('ready'); } };
    ch.onclose = () => { if (N.mode === 'p2p') N.mode = 'relay'; };
  }
  const dcOpen = (c) => c && c.readyState === 'open';

  // ---------- μηνύματα αγώνα ----------
  N.sendU = (o) => { if (dcOpen(dcU)) dcU.send(JSON.stringify(o)); else sig('g', { to: N.peer, g: o }); };
  N.sendR = (o) => { if (dcOpen(dcR)) dcR.send(JSON.stringify(o)); else sig('g', { to: N.peer, g: o }); };
  // ο guest στέλνει τον χειρισμό του όταν αλλάζει (και κάθε 100 ms για σιγουριά)
  N.sendInput = (I) => {
    const o = { t: 'i' }; INPUT_KEYS.forEach((k) => (o[k] = typeof I[k] === 'number' ? Math.round(I[k] * 100) / 100 : !!I[k]));
    const s = JSON.stringify(o), now = performance.now();
    if (s === lastIn && now - lastInT < 100) return;
    if (N.mode !== 'p2p' && s !== lastIn && now - lastInT < 40) return;
    lastIn = s; lastInT = now;
    N.sendR(o);
  };
  function onGame(g) {
    if (!g) return;
    N.seen = Date.now();
    if (g.t === 's') { const S = N.snaps; if (S.length && g.tt <= S[S.length - 1].t) return; g.t = g.tt; S.push(g); if (S.length > 40) S.shift(); return; }
    if (g.t === 'i') { INPUT_KEYS.forEach((k) => (N.remoteInput[k] = g[k])); return; }
    if (g.t === 'k') return;
    emit('msg', g);
  }

  // ---------- δωμάτιο ----------
  N.host = async (team, squad) => {
    N.close(true);
    N.role = 'host'; N.code = N.newCode(); N.myTeam = team; N.mySquad = squad;
    await open(N.code);
    return N.code;
  };
  N.join = async (code, team, squad) => {
    N.close(true);
    N.role = 'guest'; N.code = N.clean(code); N.myTeam = team; N.mySquad = squad;
    await open(N.code);
    const hello = () => sig('hello', { team, squad });
    hello(); helloT = setInterval(hello, 1000);
  };
  N.close = (quiet) => {
    const wasRole = N.role;
    N.role = null;
    try { if (!quiet && wasRole && N.peer) sig('bye', { to: N.peer }); } catch (_) {}
    clearInterval(hb); clearInterval(helloT); clearInterval(keepT); clearTimeout(readyT); clearTimeout(reconnT); reconnT = null; tries = 0;
    try { dcU && dcU.close(); dcR && dcR.close(); pc && pc.close(); } catch (_) {}
    const w = ws; ws = null; setTimeout(() => { try { w && w.close(); } catch (_) {} }, quiet ? 0 : 300);
    pc = dcU = dcR = null; N.peer = null; N.mode = null; N.snaps = []; N.remoteInput = mkInput(); N.code = null; lastIn = '';
  };
  N.alive = () => Date.now() - N.seen < 8000;
  addEventListener('pagehide', (e) => { if (N.role && !e.persisted) N.close(); });
})(window.SC);
