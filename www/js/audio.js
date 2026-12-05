/* Musiques et bruitages créés dans l'appli avec Web Audio : aucun fichier, aucun droit d'auteur, aucune SACEM. */
(function (G) {
  var R = (G.Rami = G.Rami || {});
  var ctx = null, master = null, musicBus = null, sfxBus = null, timer = null, current = null, noiseBuf = null;
  var state = { music: true, sfx: true, volume: 0.5, sfxVol: 0.8, chips: true, uiSfx: true };
  var TRACKS = { home: 'Accueil', calm: 'Salon calme', jazz: 'Soirée jazz', rain: 'Pluie douce', piano: 'Piano du soir', bossa: 'Bossa légère', night: 'Nuit étoilée' };

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    var AC = G.AudioContext || G.webkitAudioContext; if (!AC) return false;
    ctx = new AC(); master = ctx.createGain(); master.gain.value = state.volume; master.connect(ctx.destination);
    musicBus = ctx.createGain(); musicBus.gain.value = 0.55; musicBus.connect(master);
    sfxBus = ctx.createGain(); sfxBus.gain.value = state.sfxVol * 1.1; sfxBus.connect(master);
    var len = ctx.sampleRate * 2; noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate); var d = noiseBuf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    loadSamples(); return true;
  }
  // ----- Vrais enregistrements (cartes sur tapis, jetons) : décodés une fois au démarrage -----
  var bufs = {}, loading = false, live = [];
  function loadSamples() {
    if (loading || !R.SFXDATA || !ctx) return; loading = true;
    Object.keys(R.SFXDATA).forEach(function (k) {
      try {
        var b = atob(R.SFXDATA[k]), a = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i);
        var pr = ctx.decodeAudioData(a.buffer, function (buf) { bufs[k] = buf; }, function () {}); if (pr && pr.catch) pr.catch(function () {});
      } catch (e) {}
    });
  }
  // joue un enregistrement au hasard parmi la liste (petite variation de hauteur pour que ce ne soit jamais identique)
  function smp(t, names, o) {
    o = o || {}; var list = names.filter(function (n) { return bufs[n]; }); if (!list.length) return false;
    var s = ctx.createBufferSource(); s.buffer = bufs[list[Math.floor(Math.random() * list.length)]];
    s.playbackRate.value = (o.rate || 1) * (1 + (Math.random() - 0.5) * 0.06);
    var g = ctx.createGain(), node = g; g.gain.value = (o.v == null ? 1 : o.v) * 0.9; s.connect(g);
    if (ctx.createStereoPanner) { var pn = ctx.createStereoPanner(); pn.pan.value = o.pan != null ? o.pan : (Math.random() - 0.5) * 0.2; g.connect(pn); node = pn; }
    node.connect(sfxBus); s.start(t); live.push(s); s.onended = function () { var i = live.indexOf(s); if (i >= 0) live.splice(i, 1); };
    return true;
  }
  function stopAll() { live.slice().forEach(function (s) { try { s.stop(); } catch (e) {} }); live = []; }
  function f(n) { return 440 * Math.pow(2, (n - 69) / 12); }
  function tone(bus, freq, t, dur, type, vol, attack) {
    var o = ctx.createOscillator(), g = ctx.createGain(); o.type = type || 'sine'; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + (attack || 0.01)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(bus); o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(bus, t, dur, vol, freq, q, type) {
    var s = ctx.createBufferSource(); s.buffer = noiseBuf; var fl = ctx.createBiquadFilter(); fl.type = type || 'bandpass'; fl.frequency.value = freq; fl.Q.value = q || 1;
    var g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl); fl.connect(g); g.connect(bus); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }

  // ----- Bruitages de cartes réalistes (frottements de carton, claquements, petite pièce) — sans aucune note de musique -----
  var room = null, sfxOut = null;
  function out() {
    if (sfxOut && sfxOut.context === ctx) return sfxOut;
    sfxOut = ctx.createGain(); var lim = ctx.createDynamicsCompressor(); lim.threshold.value = -10; lim.knee.value = 6; lim.ratio.value = 8; lim.attack.value = 0.002; lim.release.value = 0.12; sfxOut.connect(lim); lim.connect(sfxBus);
    var len = Math.floor(ctx.sampleRate * 0.32), ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (var ch = 0; ch < 2; ch++) { var d = ir.getChannelData(ch); for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2) * 0.5; }
    room = ctx.createConvolver(); room.buffer = ir; var wet = ctx.createGain(); wet.gain.value = 0.14; room.connect(wet); wet.connect(sfxBus); sfxOut.connect(room);
    return sfxOut;
  }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  // frottement / claquement de carton
  function paper(t, o) {
    var src = ctx.createBufferSource(); src.buffer = noiseBuf;
    var bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = o.q || 0.8; bp.frequency.setValueAtTime(o.f, t); if (o.f2) bp.frequency.exponentialRampToValueAtTime(o.f2, t + o.dur);
    var hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 450;
    var g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.v * 3.2, t + (o.a || 0.004)); g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    var node = g;
    if (ctx.createStereoPanner) { var pn = ctx.createStereoPanner(); pn.pan.value = o.pan || 0; g.connect(pn); node = pn; }
    src.connect(bp); bp.connect(hp); hp.connect(g); node.connect(out());
    src.start(t, Math.random() * 1.5); src.stop(t + o.dur + 0.05);
  }
  // petit choc sourd de la carte sur le tapis
  function thump(t, v) {
    var src = ctx.createBufferSource(); src.buffer = noiseBuf; var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260; lp.Q.value = 0.6;
    var g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v * 2.4, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    src.connect(lp); lp.connect(g); g.connect(out()); src.start(t, Math.random()); src.stop(t + 0.1);
  }
  var PLACE = ['card-place-1', 'card-place-2', 'card-place-3', 'card-place-4'], SLIDE = ['card-slide-2', 'card-slide-3', 'card-slide-7', 'card-slide-8'],
    TICK = ['card-slide-1', 'card-slide-5'], SHOVE = ['card-shove-1', 'card-shove-2', 'card-shove-3', 'card-shove-4'], CHIPS = ['chips-stack-1', 'chips-stack-3', 'chips-stack-5'];
  var REAL = {
    select: function (t) { return smp(t, TICK, { v: 0.35, rate: 1.2 }); },
    flick: function (t) { return !state.uiSfx || smp(t, TICK, { v: 0.3, rate: 1.1 }); },
    draw: function (t) { return smp(t, SLIDE, { v: 0.8 }); },
    slide: function (t) { return smp(t, SHOVE, { v: 0.7 }); },
    place: function (t, v) { return smp(t, PLACE, { v: 0.9 * (v || 1) }); },
    meld: function (t) { if (!bufs['card-place-1']) return false; for (var i = 0; i < 3; i++) smp(t + i * 0.13 + rnd(0, 0.02), PLACE, { v: 0.8, pan: (i - 1) * 0.15 }); return true; },
    discard: function (t) { if (!smp(t, SHOVE, { v: 0.55 })) return false; smp(t + 0.2, PLACE, { v: 0.85 }); return true; },
    deal: function (t) { if (!bufs['card-slide-1']) return false; for (var i = 0; i < 12; i++) smp(t + i * 0.085 + rnd(0, 0.012), TICK.concat(['card-place-2']), { v: rnd(0.5, 0.7), pan: rnd(-0.35, 0.35) }); return true; },
    shuffle: function (t) { return smp(t, ['card-shuffle'], { v: 0.85 }); },
    error: function (t) { if (!smp(t, ['card-place-2'], { v: 0.45, rate: 0.72 })) return false; smp(t + 0.14, ['card-place-2'], { v: 0.35, rate: 0.68 }); return true; },
    open: function (t) { if (!REAL.meld(t)) return false; if (state.chips) { smp(t + 0.45, CHIPS, { v: 0.8 }); smp(t + 0.62, CHIPS, { v: 0.7 }); } return true; },
    win: function (t) { if (!smp(t, ['card-fan-1'], { v: 0.8 })) return false; if (state.chips) smp(t + 0.25, ['chips-handle-5'], { v: 0.9 }); return true; },
    turn: function (t) { return state.chips ? smp(t, ['chip-lay-1', 'chip-lay-3'], { v: 0.45 }) : smp(t, TICK, { v: 0.3 }); },
    chips: function (t) { return smp(t, ['chips-collide-1', 'chips-collide-3', 'chips-handle-1'], { v: 0.8 }); }
  };
  var SFX = {
    select: function (t) { paper(t, { f: 5200, q: 1.3, dur: 0.03, v: 0.09, a: 0.002 }); },
    draw: function (t) { paper(t, { f: 2400, f2: 4200, dur: 0.17, v: 0.2, a: 0.035, q: 0.7, pan: rnd(-0.1, 0.1) }); paper(t + 0.15, { f: 5200, dur: 0.03, v: 0.13, a: 0.002 }); },
    flick: function (t) { paper(t, { f: 2800, f2: 4000, dur: 0.11, v: 0.13, a: 0.02, pan: rnd(-0.3, 0.3) }); },
    slide: function (t) { paper(t, { f: 1700, f2: 3200, dur: 0.24, v: 0.18, a: 0.06, q: 0.6 }); },
    place: function (t, v) { v = v || 1; paper(t, { f: 3200, f2: 2200, dur: 0.07, v: 0.14 * v, a: 0.012 }); thump(t + 0.05, 0.3 * v); paper(t + 0.05, { f: 4300, dur: 0.028, v: 0.18 * v, a: 0.001 }); },
    meld: function (t) { for (var i = 0; i < 3; i++) SFX.place(t + i * 0.09 + rnd(0, 0.02), 0.85); },
    discard: function (t) { SFX.slide(t); SFX.place(t + 0.18); },
    deal: function (t) { for (var i = 0; i < 12; i++) { var p = rnd(-0.35, 0.35); paper(t + i * 0.075 + rnd(0, 0.01), { f: rnd(2600, 4200), f2: 2000, dur: 0.06, v: rnd(0.12, 0.17), a: 0.004, pan: p }); thump(t + i * 0.075 + 0.04, 0.07); } },
    shuffle: function (t) {
      var n = 46; for (var i = 0; i < n; i++) { var x = Math.pow(i / n, 1.15); paper(t + 0.9 * x, { f: rnd(4200, 6800), q: 2, dur: 0.018, v: rnd(0.07, 0.12), a: 0.001, pan: (i % 2 ? -1 : 1) * (0.35 - 0.3 * x) }); }
      paper(t + 0.95, { f: 1500, f2: 3600, dur: 0.36, v: 0.15, a: 0.09, q: 0.5 }); thump(t + 1.32, 0.24); paper(t + 1.32, { f: 4500, dur: 0.03, v: 0.12, a: 0.001 });
    },
    error: function (t) { thump(t, 0.26); thump(t + 0.13, 0.2); },
    open: function (t) { SFX.meld(t); [72, 76, 79, 84].forEach(function (n, i) { tone(sfxBus, f(n), t + 0.32 + i * 0.08, 0.5, 'sine', 0.06); }); },
    win: function (t) { [67, 72, 76, 79, 84].forEach(function (n, i) { tone(sfxBus, f(n), t + i * 0.1, 0.6, 'triangle', 0.12); }); },
    turn: function (t) { tone(sfxBus, f(76), t, 0.15, 'sine', 0.07); }
  };
  var SFX_TEST = ['select', 'draw', 'place', 'meld', 'discard', 'deal', 'shuffle', 'turn', 'open', 'win', 'error'];
  var LEN = { select: 0.4, draw: 0.7, place: 0.7, meld: 0.9, discard: 1, deal: 1.4, shuffle: 3, turn: 0.5, open: 1.3, win: 1.3, error: 0.6, chips: 0.6 };
  function play(name, t) { if (REAL[name] && REAL[name](t)) return; if (SFX[name]) SFX[name](t); }
  function sfx(name) { if (!state.sfx || !ensure()) return; play(name, ctx.currentTime + 0.01); }
  // écoute d'un seul bruitage à la fois (réglages) : renvoie la durée pour remettre le bouton à zéro
  function preview(name) { if (!ensure()) return 0; stopAll(); play(name, ctx.currentTime + 0.02); return LEN[name] || 1; }
  // rend une suite de bruitages hors ligne (pour écouter un aperçu sans jouer)
  function renderDemo(names, gap) {
    var OAC = G.OfflineAudioContext || G.webkitOfflineAudioContext; if (!OAC) return Promise.reject(new Error('none'));
    var keep = { ctx: ctx, sfxBus: sfxBus, noiseBuf: noiseBuf, sfxOut: sfxOut, room: room }, total = names.length * (gap || 1.6) + 0.5;
    ctx = new OAC(2, Math.ceil(44100 * total), 44100); sfxBus = ctx.createGain(); sfxBus.gain.value = 0.9; sfxBus.connect(ctx.destination); sfxOut = null;
    var len = ctx.sampleRate * 2; noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate); var d = noiseBuf.getChannelData(0); for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    var keepLive = live; names.forEach(function (n, i) { play(n, 0.2 + i * (gap || 1.6)); }); live = keepLive;
    var off = ctx; ctx = keep.ctx; sfxBus = keep.sfxBus; noiseBuf = keep.noiseBuf; sfxOut = keep.sfxOut; room = keep.room;
    return off.startRendering();
  }

  // ----- Musiques génératives (un seul morceau à la fois) -----
  var CH = [[57, 60, 64, 67], [53, 57, 60, 64], [48, 55, 60, 64], [55, 59, 62, 65]]; // Am7 Fmaj7 Cmaj7 G6
  var PENTA = [69, 72, 74, 76, 79, 81, 84];
  var gens = {
    calm: function (beat, t, step) {
      if (beat % 8 === 0) { var ch = CH[(beat / 8) % CH.length]; ch.forEach(function (n) { tone(musicBus, f(n), t, step * 8.5, 'sine', 0.07, 1.2); tone(musicBus, f(n + 12), t + 0.02, step * 8, 'triangle', 0.02, 1.5); }); }
      if (beat % 2 === 0 && Math.random() < 0.55) tone(musicBus, f(PENTA[Math.floor(Math.random() * PENTA.length)]), t, step * 3, 'sine', 0.06, 0.02);
    },
    jazz: function (beat, t, step) {
      var II = [[50, 53, 57, 60], [55, 59, 62, 65], [48, 52, 55, 59], [48, 52, 55, 59]], ch = II[Math.floor(beat / 8) % 4];
      if (beat % 4 === 0) tone(musicBus, f(ch[0] - 12), t, step * 3.5, 'triangle', 0.16, 0.01);
      if (beat % 8 === 2 || beat % 8 === 5) ch.slice(1).forEach(function (n) { tone(musicBus, f(n + 12), t, step * 2.5, 'sine', 0.045, 0.02); });
      if (beat % 2 === 1) noise(musicBus, t, 0.09, 0.03, 7000, 0.7, 'highpass');
      if (beat % 4 === 2 && Math.random() < 0.6) tone(musicBus, f(ch[Math.floor(Math.random() * 4)] + 24), t + step * 0.1, step * 2, 'sine', 0.05, 0.01);
    },
    rain: function (beat, t, step) {
      for (var i = 0; i < 3; i++) noise(musicBus, t + Math.random() * step, 0.25, 0.045, 3500 + Math.random() * 3000, 0.5, 'bandpass');
      if (beat % 16 === 0) noise(musicBus, t, step * 15, 0.03, 900, 0.4, 'lowpass');
      if (beat % 8 === 0 && Math.random() < 0.7) tone(musicBus, f(PENTA[Math.floor(Math.random() * 5)] - 12), t, step * 6, 'sine', 0.06, 0.4);
    }
  };
  // 3 nouvelles pistes
  gens.home = function (beat, t, step) { // ambiance d'accueil : nappe douce + petites notes qui scintillent
    var H = [[57, 64, 67, 71], [53, 60, 64, 69], [48, 55, 60, 64], [55, 62, 67, 71]], ch = H[Math.floor(beat / 16) % 4];
    if (beat % 16 === 0) ch.forEach(function (n) { tone(musicBus, f(n), t, step * 16.5, 'sine', 0.045, 2.2); });
    if (beat % 2 === 0 && Math.random() < 0.5) tone(musicBus, f(ch[Math.floor(Math.random() * 4)] + 24), t, step * 4, 'triangle', 0.028, 0.01);
  };
  gens.piano = function (beat, t, step) {
    var P = [[57, 60, 64, 69], [53, 57, 60, 65], [55, 59, 62, 67], [52, 55, 59, 64]], ch = P[Math.floor(beat / 8) % 4];
    if (beat % 8 === 0) tone(musicBus, f(ch[0] - 12), t, step * 8, 'triangle', 0.09, 0.01);
    var arp = [0, 1, 2, 3, 2, 1, 2, 3][beat % 8]; tone(musicBus, f(ch[arp] + 12), t, step * 3, 'triangle', 0.05, 0.005);
    if (beat % 8 === 6 && Math.random() < 0.5) tone(musicBus, f(ch[3] + 24), t, step * 4, 'sine', 0.035, 0.01);
  };
  gens.bossa = function (beat, t, step) {
    var B = [[50, 57, 60, 65], [55, 59, 62, 65], [48, 55, 59, 64], [45, 52, 55, 60]], ch = B[Math.floor(beat / 16) % 4], b = beat % 16;
    if (b === 0 || b === 6 || b === 8 || b === 14) tone(musicBus, f((b < 8 ? ch[0] : ch[0] + 7) - 12), t, step * 2.5, 'sine', 0.15, 0.01);
    if ([0, 3, 6, 10, 12].indexOf(b) >= 0) noise(musicBus, t, 0.05, 0.05, 2600, 3, 'bandpass');
    if ([2, 5, 9, 13].indexOf(b) >= 0) ch.slice(1).forEach(function (n) { tone(musicBus, f(n + 12), t, step * 1.6, 'sine', 0.035, 0.01); });
    if (b % 2 === 1) noise(musicBus, t, 0.04, 0.02, 8000, 0.7, 'highpass');
  };
  gens.night = function (beat, t, step) {
    var N = [[48, 55, 62, 64], [45, 52, 59, 62], [41, 48, 55, 60], [43, 50, 57, 62]];
    if (beat % 16 === 0) N[(beat / 16) % 4].forEach(function (n) { tone(musicBus, f(n), t, step * 17, 'sine', 0.05, 3); });
    if (beat % 3 === 0 && Math.random() < 0.45) tone(musicBus, f([76, 79, 81, 84, 86, 88][Math.floor(Math.random() * 6)]), t, step * 5, 'sine', 0.035, 0.005);
  };
  function stop() { if (timer) { clearInterval(timer); timer = null; } current = null; }
  function start(name) {
    if (!ensure()) return; stop(); current = name; var beat = 0, step = { home: 0.36, jazz: 0.3, rain: 0.5, piano: 0.32, bossa: 0.17, night: 0.42 }[name] || 0.45;
    var next = ctx.currentTime + 0.1;
    timer = setInterval(function () { while (next < ctx.currentTime + 0.4) { gens[name](beat, next, step); beat++; next += step; } }, 120);
  }
  R.Audio = {
    TRACKS: TRACKS, sfx: sfx,
    config: function (o) { Object.assign(state, o); if (master) master.gain.value = state.volume; if (sfxBus && sfxBus.context === ctx) sfxBus.gain.value = state.sfxVol * 1.1; if (!state.sfx) stopAll(); if (!state.music) stop(); },
    SFX_TEST: SFX_TEST, renderDemo: renderDemo, preview: preview, stopSfx: stopAll,
    unlock: ensure, play: start, stop: stop, current: function () { return current; },
    toggle: function (name) { if (current === name) { stop(); return false; } start(name); return true; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
