// SALONICUP ARCADE — ήχοι chiptune και κερκίδα που τραγουδάει (Web Audio, χωρίς αρχεία)
(function (SC) {
  let ac = null, master = null, crowdBus = null, noiseBuf = null, murmur = null, choirA = null, choirB = null;
  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
  // φωνήεντα (formants F1, F2)
  const VOW = { a: [760, 1250], e: [520, 1800], i: [330, 2200], o: [520, 900], u: [350, 750] };

  function impulse(sec, decay) {
    const len = ac.sampleRate * sec, b = ac.createBuffer(2, len, ac.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay); }
    return b;
  }

  function init() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    try {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      master = ac.createGain(); master.gain.value = 0.55; master.connect(ac.destination);
      noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
      const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      // κερκίδα: ξηρό + αντήχηση γηπέδου
      crowdBus = ac.createGain(); crowdBus.gain.value = 0;
      const dry = ac.createGain(); dry.gain.value = 0.55;
      const conv = ac.createConvolver(); conv.buffer = impulse(2.6, 2.6);
      const wet = ac.createGain(); wet.gain.value = 0.5;
      crowdBus.connect(dry); dry.connect(master); crowdBus.connect(conv); conv.connect(wet); wet.connect(master);
      // βουητό κόσμου
      const s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
      const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 500; f.Q.value = 0.6;
      murmur = ac.createGain(); murmur.gain.value = 0.05;
      s.connect(f); f.connect(murmur); murmur.connect(crowdBus); s.start();
      choirA = choir(10, 0.05); choirB = choir(10, 0.06);
    } catch (e) { ac = null; }
  }
  const on = () => ac && SC.settings.sound;

  // ---------- χορωδία κερκίδας ----------
  function choir(n, amp) {
    const pre = ac.createGain();
    const f1 = ac.createBiquadFilter(); f1.type = 'bandpass'; f1.Q.value = 4;
    const f2 = ac.createBiquadFilter(); f2.type = 'bandpass'; f2.Q.value = 6;
    const g2 = ac.createGain(); g2.gain.value = 0.6;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3200;
    const out = ac.createGain(); out.gain.value = 1;
    pre.connect(f1); pre.connect(f2); f1.connect(lp); f2.connect(g2); g2.connect(lp); lp.connect(out); out.connect(crowdBus);
    const voices = [];
    for (let i = 0; i < n; i++) {
      const o = ac.createOscillator(); o.type = 'sawtooth'; o.detune.value = (Math.random() - 0.5) * 50;
      const l = ac.createOscillator(); l.frequency.value = 4.2 + Math.random() * 2; const lg = ac.createGain(); lg.gain.value = 12;
      l.connect(lg); lg.connect(o.detune);
      const g = ac.createGain(); g.gain.value = 0;
      o.connect(g); g.connect(pre); o.start(); l.start();
      voices.push({ o, g, ratio: i % 4 === 3 ? 2 : i % 5 === 4 ? 0.5 : 1, jit: Math.random() * 0.07, amp: amp * (0.6 + Math.random() * 0.6) });
    }
    const ns = ac.createBufferSource(); ns.buffer = noiseBuf; ns.loop = true; const ng = ac.createGain(); ng.gain.value = 0; ns.connect(ng); ng.connect(pre); ns.start();
    return { f1, f2, voices, ng, out };
  }
  function sing(ch, t, midi, dur, vowel, vol = 1, glide = 0) {
    const F = VOW[vowel] || VOW.o;
    ch.f1.frequency.setTargetAtTime(F[0], t, 0.03); ch.f2.frequency.setTargetAtTime(F[1], t, 0.03);
    ch.voices.forEach((v) => {
      const tj = t + v.jit;
      v.o.frequency.setTargetAtTime(hz(midi) * v.ratio, tj, 0.02);
      if (glide) v.o.frequency.setTargetAtTime(hz(midi + glide) * v.ratio, tj + dur * 0.3, dur * 0.4);
      v.g.gain.setTargetAtTime(v.amp * vol, tj, 0.035);
      v.g.gain.setTargetAtTime(v.amp * vol * 0.72, tj + Math.min(0.25, dur * 0.4), 0.12);
      v.g.gain.setTargetAtTime(0, tj + dur * 0.86, 0.05);
    });
    ch.ng.gain.setTargetAtTime(0.03 * vol, t, 0.04); ch.ng.gain.setTargetAtTime(0, t + dur * 0.86, 0.05);
  }
  function hush(ch) {
    const t = ac.currentTime;
    ch.voices.forEach((v) => { v.g.gain.cancelScheduledValues(t); v.o.frequency.cancelScheduledValues(t); v.g.gain.setTargetAtTime(0, t, 0.05); });
    ch.ng.gain.cancelScheduledValues(t); ch.ng.gain.setTargetAtTime(0, t, 0.05);
    ch.f1.frequency.cancelScheduledValues(t); ch.f2.frequency.cancelScheduledValues(t);
  }

  function tone(freq, dur, type = 'square', vol = 0.15, slide = 0, delay = 0, dest) {
    if (!on()) return;
    const t = ac.currentTime + delay;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(dest || master); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, vol = 0.2, freq = 1200, q = 1, delay = 0, attack = 0.005, dest) {
    if (!on()) return;
    const t = ac.currentTime + delay;
    const s = ac.createBufferSource(); s.buffer = noiseBuf; s.loopStart = Math.random(); s.loop = true;
    const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const g = ac.createGain(); g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest || master); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  // παλαμάκια πολλών ανθρώπων και τύμπανο κερκίδας
  const clap = (delay, vol = 0.12) => { for (let i = 0; i < 6; i++) noise(0.06, vol, 1400 + Math.random() * 900, 1.2, delay + Math.random() * 0.025, 0.002, crowdBus); };
  const drum = (delay, vol = 0.5) => { tone(110, 0.28, 'sine', vol, -70, delay, crowdBus); noise(0.05, 0.08, 300, 1, delay, 0.002, crowdBus); };

  // ---------- συνθήματα (μελωδίες κοινού κτήματος ή πρωτότυπες) ----------
  const T = -10; // μεταφορά για ανδρικές φωνές
  const hereWeGo = () => { const ph = (n) => [[n, 0.5, 'i'], [n, 0.5, 'e'], [n, 1, 'o']]; const line = (n, m) => [...ph(n), ...ph(n), [n, 0.5, 'i'], [n, 0.5, 'e'], [m, 0.5, 'o'], [n, 0.5, 'o'], [null, 1]]; return [...line(64, 65), ...line(62, 64), ...line(64, 65), ...line(62, 60)]; };
  const CHANTS = [
    { name: 'HERE WE GO', bpm: 150, seq: hereWeGo(), drums: 'beat' },
    { name: 'GLORY GLORY', bpm: 120, drums: 'beat', seq: [[67, 1.5, 'o'], [65, 0.5, 'i'], [64, 1, 'o'], [60, 1, 'i'], [60, 0.5, 'a'], [62, 0.5, 'e'], [64, 0.5, 'u'], [65, 1.5, 'a'], [null, 1], [69, 1.5, 'o'], [67, 0.5, 'i'], [65, 1, 'o'], [62, 1, 'i'], [62, 0.5, 'a'], [64, 0.5, 'e'], [65, 0.5, 'u'], [67, 1.5, 'a'], [null, 1], [67, 1.5, 'o'], [65, 0.5, 'i'], [64, 1, 'o'], [60, 1, 'i'], [60, 0.5, 'a'], [62, 0.5, 'e'], [64, 0.5, 'u'], [65, 1.5, 'a'], [67, 1, 'i'], [69, 1, 'u'], [67, 1, 'i'], [65, 1, 'a'], [64, 1, 'i'], [62, 1, 'o'], [60, 2, 'o']] },
    { name: 'WHEN THE SAINTS', bpm: 168, drums: 'beat', seq: [[60, 1, 'o'], [64, 1, 'e'], [65, 1, 'e'], [67, 4, 'e'], [60, 1, 'o'], [64, 1, 'o'], [65, 1, 'a'], [67, 4, 'i'], [60, 1, 'o'], [64, 1, 'e'], [65, 1, 'e'], [67, 2, 'e'], [64, 2, 'o'], [60, 2, 'a'], [64, 2, 'i'], [62, 5, 'i'], [null, 1], [64, 1, 'o'], [64, 1, 'e'], [62, 1, 'o'], [60, 3, 'a'], [60, 1, 'e'], [64, 2, 'u'], [67, 2, 'e'], [67, 1, 'e'], [65, 4, 'a'], [64, 1, 'o'], [65, 1, 'e'], [67, 2, 'e'], [64, 2, 'o'], [60, 2, 'a'], [62, 2, 'i'], [60, 5, 'i']] },
    { name: 'ΩΩΩ-Ο-Ο', bpm: 132, drums: 'beat', seq: [[64, 1, 'o'], [64, 0.5, 'o'], [67, 1.5, 'o'], [64, 1, 'o'], [62, 2, 'o'], [null, 2], [64, 1, 'o'], [64, 0.5, 'o'], [67, 1.5, 'o'], [69, 1, 'o'], [67, 2, 'o'], [null, 2], [64, 1, 'o'], [64, 0.5, 'o'], [67, 1.5, 'o'], [64, 1, 'o'], [62, 2, 'o'], [null, 1], [60, 1, 'o'], [62, 1, 'o'], [64, 4, 'o']] },
    { name: 'ΠΑΛΑΜΑΚΙΑ', bpm: 126, drums: 'clap', seq: [] },
  ];
  let lastChant = -1;
  function playChant(c) {
    const spb = 60 / c.bpm, t0 = ac.currentTime + 0.1;
    let beat = 0;
    if (c.seq.length) {
      c.seq.forEach(([m, b, v]) => { if (m != null) sing(choirA, t0 + beat * spb, m + T, b * spb, v, 1); beat += b; });
    } else beat = 32;
    for (let k = 0; k < beat; k++) {
      if (c.drums === 'beat') { if (k % 2 === 0) drum(t0 - ac.currentTime + k * spb, 0.35); if (k % 2 === 1) clap(t0 - ac.currentTime + k * spb, 0.07); }
      if (c.drums === 'clap') {
        const bar = k % 4;
        if (bar === 0 || bar === 1) clap(t0 - ac.currentTime + k * spb, 0.12);
        if (bar === 2) { clap(t0 - ac.currentTime + k * spb, 0.12); clap(t0 - ac.currentTime + (k + 0.5) * spb, 0.12); }
        if (bar === 3) { clap(t0 - ac.currentTime + k * spb, 0.12); sing(choirA, t0 + k * spb, 57 + T + 12, spb * 0.8, 'e', 1.3); }
        if (k % 2 === 0) drum(t0 - ac.currentTime + k * spb, 0.4);
      }
    }
    return beat * spb + 0.3;
  }

  SC.sfx = {
    init,
    blip() { tone(880, 0.06, 'square', 0.08); tone(1320, 0.05, 'square', 0.06, 0, 0.05); },
    back() { tone(520, 0.08, 'square', 0.08, -200); },
    // διαφορετικός ήχος για σουτ (πιο «σκασμένος» όσο πιο δυνατό), πάσα, μακριά, κεφαλιά, μπλοκ
    kick(p = 0.5) { tone(120 + p * 70, 0.1 + p * 0.05, 'triangle', 0.3 + p * 0.15, -90); noise(0.04 + p * 0.04, 0.14 + p * 0.12, 2200 + p * 800, 0.8); if (p > 0.85) noise(0.12, 0.1, 5000, 0.5, 0.01); },
    pass() { tone(240, 0.05, 'triangle', 0.2, -90); noise(0.025, 0.07, 3200); },
    header() { tone(180, 0.07, 'sine', 0.25, -60); noise(0.04, 0.1, 1200, 1); },
    block() { tone(95, 0.12, 'sine', 0.35, -40); noise(0.06, 0.15, 700, 0.8); },
    applause() { if (!on()) return; for (let i = 0; i < 28; i++) clap(Math.random() * 1.6, 0.05 + Math.random() * 0.05); },
    tension(level) { if (!murmur || !on()) return; murmur.gain.setTargetAtTime(0.045 + level * 0.09, ac.currentTime, 0.4); },
    post() { tone(1400, 0.25, 'square', 0.08, -300); tone(2100, 0.2, 'square', 0.05, -500); },
    catch() { noise(0.08, 0.2, 600, 1); },
    // σκάσιμο μπάλας στο χορτάρι: πιο δυνατό/βαθύ όσο πιο ψηλά έπεσε
    bounce(p = 0.5) { if (p < 0.15) return; tone(70 + p * 40, 0.06, 'sine', 0.08 + p * 0.14, -30); noise(0.02, 0.04 + p * 0.06, 900, 1); },
    tackle() { noise(0.18, 0.15, 900, 0.7); },
    whistle(n = 1, long = false) {
      for (let i = 0; i < n; i++) {
        const d = long && i === n - 1 ? 0.8 : 0.22;
        if (!on()) return;
        const t = ac.currentTime + i * 0.32;
        const o = ac.createOscillator(), l = ac.createOscillator(), lg = ac.createGain(), g = ac.createGain();
        o.type = 'square'; o.frequency.value = 2650; l.frequency.value = 38; lg.gain.value = 120;
        l.connect(lg); lg.connect(o.frequency);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.06, t + 0.02); g.gain.setValueAtTime(0.06, t + d - 0.04); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
        o.connect(g); g.connect(master); o.start(t); l.start(t); o.stop(t + d + 0.02); l.stop(t + d + 0.02);
      }
    },
    goal() {
      if (!on()) return;
      hush(choirA);
      noise(3.2, 0.4, 700, 0.4, 0, 0.2, crowdBus);
      noise(2.8, 0.25, 1600, 0.6, 0.1, 0.3, crowdBus);
      sing(choirB, ac.currentTime + 0.05, 57 + T + 12, 2.6, 'a', 1.6, 3);
      [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, 0.14, 'square', 0.07, 0, i * 0.1));
      for (let i = 0; i < 8; i++) drum(0.6 + i * 0.22, 0.45);
    },
    ooh() { if (!on()) return; sing(choirB, ac.currentTime + 0.02, 62 + T, 1.2, 'u', 1.3, -5); noise(1.1, 0.12, 450, 0.5, 0, 0.15, crowdBus); },
    ole() { if (!on()) return; const t = ac.currentTime + 0.02; sing(choirB, t, 64 + T, 0.22, 'o', 1.5); sing(choirB, t + 0.24, 69 + T, 0.7, 'e', 1.5); },
    boo() { if (!on()) return; sing(choirB, ac.currentTime + 0.02, 48 + T + 12, 1.4, 'u', 1.2, -2); noise(1.3, 0.08, 300, 0.6, 0, 0.2, crowdBus); },
    laugh() {
      if (!on()) return;
      const t = ac.currentTime + 0.02;
      [0, 1, 2, 3, 4].forEach((i) => sing(choirB, t + i * 0.16, 66 + T - i, 0.11, 'a', 1.2));
      for (let i = 0; i < 3; i++) tone(2200 + Math.random() * 700, 0.35, 'sine', 0.05, 400, 0.1 + i * 0.25, crowdBus);
    },
    // ξεκινάει τυχαίο σύνθημα· επιστρέφει όνομα και διάρκεια
    chant(name) {
      if (!on()) return null;
      let i = name ? CHANTS.findIndex((c) => c.name === name) : -1;
      if (i < 0) { do { i = (Math.random() * CHANTS.length) | 0; } while (i === lastChant && CHANTS.length > 1); }
      lastChant = i;
      const c = CHANTS[i];
      return { name: c.name, dur: playChant(c) };
    },
    start() { [392, 523, 659, 784].forEach((f, i) => tone(f, 0.12, 'square', 0.08, 0, i * 0.09)); },
    win() { [523, 659, 784, 659, 784, 1047].forEach((f, i) => tone(f, 0.16, 'square', 0.09, 0, i * 0.13)); },
    lose() { [440, 392, 349, 262].forEach((f, i) => tone(f, 0.22, 'triangle', 0.12, 0, i * 0.2)); },
    crowd(onoff) {
      if (!ac) return;
      const t = ac.currentTime;
      crowdBus.gain.cancelScheduledValues(t);
      crowdBus.gain.setTargetAtTime(onoff && SC.settings.sound ? 1 : 0, t, 0.2);
      if (!onoff) { hush(choirA); hush(choirB); }
    },
  };
})(window.SC);
