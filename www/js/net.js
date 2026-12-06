/* Raamii en ligne : salons entre amis (chacun sur son téléphone), partie en temps réel et micro / caméra en direct.
   - Les messages passent par Supabase Realtime (gratuit). Sans serveur configuré, un mode « test local » (même navigateur) sert aux essais.
   - Le téléphone qui crée le salon (l'hôte) fait tourner la partie : les autres lui envoient leurs coups, il renvoie l'état de la table à tous.
   - Le son et la vidéo passent directement de téléphone à téléphone (WebRTC). */
(function (G) {
  'use strict';
  var R = (G.Rami = G.Rami || {}), S = R.Store;
  var ALPH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  function rnd(n, a) { var s = ''; a = a || ALPH; for (var i = 0; i < n; i++) s += a[Math.floor(Math.random() * a.length)]; return s; }
  var uid = S.get('uid'); if (!uid) { uid = rnd(12, 'abcdefghijkmnpqrstuvwxyz0123456789'); S.set('uid', uid); }
  var qp = (G.location && G.location.search || '').match(/[?&]netuid=(\w+)/); if (qp) uid = qp[1]; // essais : plusieurs joueurs dans le même navigateur

  // ---------------- Transports ----------------
  function cloudCfg() { var c = G.RAAMII_CLOUD || {}; return c.url && c.anonKey && G.supabase && G.supabase.createClient ? c : null; }
  var sbc = null;
  function SupaT(code) {
    var self = this, cfg = cloudCfg();
    if (!sbc) sbc = G.supabase.createClient(cfg.url, cfg.anonKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'raamii-net' } });
    var ch = sbc.channel('raamii-salon-' + code, { config: { broadcast: { self: false, ack: false }, presence: { key: uid } } });
    this.open = function (onMsg, onPres, meta) {
      ch.on('broadcast', { event: 'm' }, function (e) { onMsg(e.payload); });
      ch.on('presence', { event: 'sync' }, function () { var st = ch.presenceState(), out = {}; Object.keys(st).forEach(function (k) { var m = st[k][st[k].length - 1]; if (m) out[k] = m; }); onPres(out); });
      return new Promise(function (ok, ko) {
        var done = false;
        ch.subscribe(function (status) {
          if (status === 'SUBSCRIBED' && !done) { done = true; ch.track(meta).then(function () { ok(); }, function () { ok(); }); }
          else if ((status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') && !done) { done = true; ko(new Error('net')); }
        });
        setTimeout(function () { if (!done) { done = true; ko(new Error('net')); } }, 12000);
      });
    };
    this.send = function (m) { ch.send({ type: 'broadcast', event: 'm', payload: m }); };
    this.track = function (meta) { ch.track(meta); };
    this.close = function () { try { ch.untrack(); sbc.removeChannel(ch); } catch (e) {} };
  }
  // Serveur gratuit Firebase (Realtime Database) : messages et présence du salon
  function fbCfg() { var c = G.RAAMII_FIREBASE || {}; return c.databaseURL && G.firebase && G.firebase.initializeApp ? c : null; }
  var fbApp = null;
  function FireT(code) {
    var cfg = fbCfg(); if (!fbApp) fbApp = G.firebase.initializeApp({ databaseURL: cfg.databaseURL, projectId: cfg.projectId || 'ramis' }, 'ramis-net');
    var db = fbApp.database(), root = db.ref('salons/' + code), mRef = root.child('m'), pRef = root.child('p'), me = pRef.child(uid), off = 0, mine = [], q = null;
    db.ref('.info/serverTimeOffset').once('value', function (s) { off = s.val() || 0; });
    this.open = function (onMsg, onPres, meta) {
      return new Promise(function (ok, ko) {
        var done = false, t0 = Date.now() + off - 2000;
        me.onDisconnect().remove();
        me.set(JSON.stringify(meta)).then(function () {
          pRef.on('value', function (s) { var o = {}, v = s.val() || {}; Object.keys(v).forEach(function (k) { try { o[k] = JSON.parse(v[k]); } catch (e) {} }); onPres(o); });
          q = mRef.orderByChild('t').startAt(t0); q.on('child_added', function (s) { var v = s.val(); if (!v || v.u === uid) return; try { onMsg(JSON.parse(v.j)); } catch (e) {} });
          if (!done) { done = true; ok(); }
        }, function () { if (!done) { done = true; ko(new Error('net')); } });
        setTimeout(function () { if (!done) { done = true; ko(new Error('net')); } }, 12000);
      });
    };
    // chaque message est effacé au bout d'une minute pour garder la base légère
    this.send = function (m) { var r = mRef.push({ j: JSON.stringify(m), u: uid, t: G.firebase.database.ServerValue.TIMESTAMP }); mine.push(r); try { r.onDisconnect().remove(); } catch (e) {} setTimeout(function () { r.remove().catch(function () {}); try { r.onDisconnect().cancel(); } catch (e) {} mine = mine.filter(function (x) { return x !== r; }); }, 60000); };
    this.track = function (meta) { me.set(JSON.stringify(meta)); };
    this.close = function () { try { if (q) q.off(); pRef.off(); me.remove(); mine.forEach(function (r) { r.remove().catch(function () {}); }); } catch (e) {} };
  }
  // Essais sans serveur : plusieurs onglets du même navigateur
  function LocalT(code) {
    var bc = new BroadcastChannel('raamii-salon-' + code), peers = {}, me = null, onP = null, hb = null;
    function pres() { var o = {}; var now = Date.now(); Object.keys(peers).forEach(function (k) { if (now - peers[k].t < 5000) o[k] = peers[k].m; }); if (me) o[uid] = me; onP && onP(o); }
    this.open = function (onMsg, onPres, meta) {
      me = meta; onP = onPres;
      bc.onmessage = function (e) { var m = e.data; if (m.__p) { if (m.bye) delete peers[m.u]; else peers[m.u] = { m: m.meta, t: Date.now() }; pres(); return; } onMsg(m); };
      hb = setInterval(function () { bc.postMessage({ __p: 1, u: uid, meta: me }); pres(); }, 1500);
      bc.postMessage({ __p: 1, u: uid, meta: me }); setTimeout(pres, 50);
      return new Promise(function (ok) { setTimeout(ok, 300); });
    };
    this.send = function (m) { bc.postMessage(m); };
    this.track = function (meta) { me = meta; bc.postMessage({ __p: 1, u: uid, meta: me }); pres(); };
    this.close = function () { clearInterval(hb); try { bc.postMessage({ __p: 1, u: uid, bye: 1 }); bc.close(); } catch (e) {} };
  }
  function available() { return !!fbCfg() || !!cloudCfg() || S.get('netLocal') === true; }

  // ---------------- Salon ----------------
  var T = null, code = null, role = null, members = {}, meta = null, L = {}, seats = [], inGame = false, hostUid = null, joinTimer = null;
  function on(ev, fn) { L[ev] = fn; }
  function fire(ev, a, b) { if (L[ev]) try { L[ev](a, b); } catch (e) { console.error(e); } }
  function send(m) { if (!T) return; m.from = uid; T.send(m); }
  function list() { return Object.keys(members).map(function (k) { return members[k]; }).sort(function (a, b) { return (b.host ? 1 : 0) - (a.host ? 1 : 0) || a.at - b.at; }); }
  var presSig = '';
  function onPres(p) {
    var sig = JSON.stringify(p); if (sig === presSig) return; presSig = sig;
    var before = members; members = p;
    var h = list().filter(function (m) { return m.host; })[0]; hostUid = h ? h.uid : null;
    if (role === 'client' && hostUid) { clearTimeout(joinTimer); joinTimer = null; }
    if (role === 'client' && !hostUid && code && !joinTimer) { joinTimer = setTimeout(function () { joinTimer = null; if (!hostUid) { var c0 = code; leave(); fire('end', inGame ? 'hostLeft' : 'noRoom', c0); } }, inGame ? 15000 : 7000); }
    Object.keys(before).forEach(function (k) { if (!p[k] && k !== uid) { Rtc.drop(k); fire('left', k); } });
    Object.keys(p).forEach(function (k) { if (!before[k] && k !== uid) fire('joined', k); if (k !== uid) Rtc.ensure(k); });
    fire('lobby');
  }
  function onMsg(m) {
    if (!m || m.from === uid || (m.to && m.to !== uid)) return;
    if (m.k === 'sig') { Rtc.signal(m.from, m.d); return; }
    if (role === 'host') { if (m.k === 'act') fire('act', m.from, m); else if (m.k === 'hello') fire('hello', m.from); return; }
    if (m.k === 'start') { seats = m.seats; inGame = true; fire('start', m); }
    else if (m.k === 'st') { if (m.seats) seats = m.seats; fire('state', m); }
    else if (m.k === 'err') fire('err', m.err);
    else if (m.k === 'lobbyBack') { inGame = false; fire('lobbyBack'); }
    else if (m.k === 'opts') fire('opts', m.o);
    else if (m.k === 'kick') { leave(); fire('end', 'kicked'); }
  }
  function open(c, r, name, color) {
    leave(); code = c; role = r; members = {}; seats = []; inGame = false;
    meta = { uid: uid, name: name, color: color, host: r === 'host', at: Date.now(), mic: false, cam: false };
    T = S.get('netLocal') === true ? new LocalT(c) : fbCfg() ? new FireT(c) : cloudCfg() ? new SupaT(c) : new LocalT(c);
    return T.open(onMsg, onPres, meta).then(function () {
      if (r === 'client') { send({ k: 'hello' }); joinTimer = setTimeout(function () { joinTimer = null; if (!hostUid) { leave(); fire('end', 'noRoom', c); } }, 7000); }
      return c;
    }, function (e) { leave(); throw e; });
  }
  function leave() {
    clearTimeout(joinTimer); joinTimer = null;
    if (T) { T.close(); T = null; }
    Rtc.dropAll(); presSig = ''; code = null; role = null; members = {}; seats = []; inGame = false; hostUid = null;
  }
  function setMedia(mic, cam) { if (!meta) return; meta.mic = !!mic; meta.cam = !!cam; if (T) T.track(meta); }

  // ---------------- Son et vidéo (WebRTC, de téléphone à téléphone) ----------------
  var ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  var Rtc = (function () {
    var peers = {}, remote = {}, audioBox = null, local = null;
    function box() { if (!audioBox) { audioBox = document.createElement('div'); audioBox.style.cssText = 'position:fixed;width:0;height:0;overflow:hidden'; document.body.appendChild(audioBox); } return audioBox; }
    function ensure(k) {
      if (peers[k] || !G.RTCPeerConnection) return;
      var pc = new RTCPeerConnection({ iceServers: ICE }), p = { pc: pc, polite: uid > k, making: false, ignore: false, a: null, v: null, q: [] };
      peers[k] = p;
      // celui qui appelle prépare un canal son + un canal vidéo ; l'autre reprend ceux de l'appel reçu
      if (!p.polite) { p.a = pc.addTransceiver('audio', { direction: 'sendrecv' }).sender; p.v = pc.addTransceiver('video', { direction: 'sendrecv' }).sender; apply(p); }
      pc.onicecandidate = function (e) { if (e.candidate) send({ k: 'sig', to: k, d: { c: e.candidate.toJSON ? e.candidate.toJSON() : e.candidate } }); };
      pc.onnegotiationneeded = function () {
        if (p.polite) return; // un seul des deux lance l'appel
        p.making = true;
        pc.setLocalDescription().then(function () { send({ k: 'sig', to: k, d: { sdp: { type: pc.localDescription.type, sdp: pc.localDescription.sdp } } }); }).catch(function () {}).then(function () { p.making = false; });
      };
      pc.ontrack = function (e) {
        var s = remote[k] || (remote[k] = new MediaStream()); if (s.getTracks().indexOf(e.track) < 0) s.addTrack(e.track);
        if (e.track.kind === 'audio') { var au = document.getElementById('au-' + k); if (!au) { au = document.createElement('audio'); au.id = 'au-' + k; au.autoplay = true; au.setAttribute('playsinline', ''); box().appendChild(au); } au.srcObject = s; au.play && au.play().catch(function () {}); }
        if (R.Media) R.Media.setRemote(k, s);
      };
      pc.oniceconnectionstatechange = function () { if (pc.iceConnectionState === 'failed' && !p.polite) { try { pc.restartIce(); } catch (e) {} } };
    }
    function signal(k, d) {
      ensure(k); var p = peers[k]; if (!p) return; var pc = p.pc;
      if (d.sdp) {
        var collision = d.sdp.type === 'offer' && (p.making || pc.signalingState !== 'stable');
        p.ignore = !p.polite && collision; if (p.ignore) return;
        pc.setRemoteDescription(d.sdp).then(function () {
          p.q.splice(0).forEach(function (c) { pc.addIceCandidate(c).catch(function () {}); });
          if (d.sdp.type === 'offer') {
            if (!p.a) pc.getTransceivers().forEach(function (tr) { var kind = tr.receiver && tr.receiver.track && tr.receiver.track.kind; if (kind === 'audio' && !p.a) { p.a = tr.sender; tr.direction = 'sendrecv'; } else if (kind === 'video' && !p.v) { p.v = tr.sender; tr.direction = 'sendrecv'; } });
            apply(p);
            return pc.setLocalDescription().then(function () { send({ k: 'sig', to: k, d: { sdp: { type: pc.localDescription.type, sdp: pc.localDescription.sdp } } }); });
          }
        }).catch(function () {});
      } else if (d.c) { if (!pc.remoteDescription) p.q.push(d.c); else pc.addIceCandidate(d.c).catch(function () {}); }
    }
    function apply(p) {
      var at = local && local.getAudioTracks()[0] || null, vt = local && local.getVideoTracks()[0] || null;
      try { if (p.a) p.a.replaceTrack(at); if (p.v) p.v.replaceTrack(vt); } catch (e) {}
    }
    function setLocal(s) { local = s; Object.keys(peers).forEach(function (k) { apply(peers[k]); }); }
    function drop(k) { var p = peers[k]; if (p) { try { p.pc.close(); } catch (e) {} delete peers[k]; } delete remote[k]; var au = document.getElementById('au-' + k); if (au) au.remove(); if (R.Media) R.Media.setRemote(k, null); }
    function dropAll() { Object.keys(peers).forEach(drop); }
    return { ensure: ensure, signal: signal, setLocal: setLocal, drop: drop, dropAll: dropAll, remote: function (k) { return remote[k]; } };
  })();

  R.Net = {
    available: available, cloud: function () { return !!fbCfg() || !!cloudCfg(); }, uid: function () { return uid; },
    on: on, send: send, members: list, member: function (k) { return members[k]; },
    create: function (name, color) { return open(rnd(6), 'host', name, color); },
    join: function (c, name, color) { return open(String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, ''), 'client', name, color); },
    leave: leave, code: function () { return code; }, role: function () { return role; }, active: function () { return !!code; },
    host: function () { return role === 'host'; }, hostUid: function () { return hostUid; },
    seats: function () { return seats; }, setSeats: function (s) { seats = s; }, setInGame: function (b) { inGame = b; }, inGame: function () { return inGame; },
    seatOf: function (k) { return seats.indexOf(k); }, uidAt: function (i) { return seats[i] || null; },
    setMedia: setMedia, setLocalStream: Rtc.setLocal, remote: Rtc.remote
  };
})(typeof window !== 'undefined' ? window : globalThis);
