(function () {
  'use strict';

  var TOTAL = 30, PIN_LEN = 7, REFUSE_PIN = '0000000';
  var START_DATE = '2026-12-25';
  var K_SEEN = 's1', K_SOUND = 's2', K_OPEN = 'o1';
  var DB = 'v1', STORE = 'k';

  var $ = function (id) { return document.getElementById(id); };
  var lock = $('lock'), dots = $('dots'), keypad = $('keypad');
  var stage = $('stage'), titleEl = $('title'), metaLine = $('metaLine'), inviteEl = $('invite');
  var countLine = $('countLine'), leftLine = $('leftLine');
  var plaqueName = $('plaqueName'), plaqueSub = $('plaqueSub');
  var grid = $('grid'), openBtn = $('openBtn'), openLabel = $('openLabel');
  var dayScreen = $('dayScreen'), dCaps = $('dCaps'), dTitle = $('dTitle'), dSub = $('dSub'), dLabel = $('dLabel');
  var envelope = $('envelope'), seal = $('seal'), letter = $('letter');
  var salutationEl = $('salutation'), letterPhoto = $('letterPhoto'), letterImg = $('letterImg');
  var letterText = $('letterText'), letterSign = $('letterSign'), photoBlock = $('photoBlock');
  var letterVideo = $('letterVideo'), videoEl = $('videoEl'), videoNote = $('videoNote');
  var trick = $('trick'), trickBtn = $('trickBtn'), trickLabel = $('trickLabel'), trickReply = $('trickReply');
  var trick2 = $('trick2'), trick2Btn = $('trick2Btn'), trick2Label = $('trick2Label'), trick2Reply = $('trick2Reply');
  var openLetterBtn = $('openLetter'), openLetterLabel = $('openLetterLabel');
  var closeDayBtn = $('closeDay'), closeDayLabel = $('closeDayLabel'), dayClose = $('dayClose');
  var revealBtn = $('revealBtn'), revealLabel = $('revealLabel'), gallery = $('gallery');
  var toastEl = $('toast'), song = $('song'), soundBtn = $('soundBtn'), lockBtn = $('lockBtn');
  var welcomeEl = $('welcome'), welcomeBtn = $('welcomeBtn'), welcomeBtnLabel = $('welcomeBtnLabel');
  var welcomeText = $('welcomeText'), welcomeReply = $('welcomeReply'), welcomeClose = $('welcomeClose'), welcomeSong = $('welcomeSong');

  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var audioBroken = false, soundOn = true, key = null, keyRaw = null, ui = null;
  var mode = 'real', textsPath = 'd.json';
  var unlocked = 1, lastYMD = '', busy = false, objUrl = null, textsP = null, textsList = null;
  var currentDay = 0, currentRec = null, dayOpen = false;
  var master = false, galleryUrls = [], gallerySeq = 0, wantReveal = false, videoUrl = null, songHeldForVideo = false;

  try { soundOn = localStorage.getItem(K_SOUND) !== 'off'; } catch (e) {}

  /* ---------- helpers ---------- */
  function ar(n) {
    var s = '', d = String(n);
    for (var i = 0; i < d.length; i++) s += String.fromCharCode(1632 + (+d[i]));
    return s;
  }
  function b64(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s);
  }
  function b64d(s) {
    var bin = atob(s), u = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u;
  }
  function cairoYMD(d) {
    try {
      return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
    } catch (e) {
      var t = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
      return t.toISOString().slice(0, 10);
    }
  }
  function daysBetween(a, b) {
    var A = Date.parse(a + 'T00:00:00Z'), B = Date.parse(b + 'T00:00:00Z');
    if (isNaN(A) || isNaN(B)) return 0;
    return Math.round((B - A) / 86400000);
  }
  function cairoOffset(ms) {
    var d = new Date(ms);
    var p = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Africa/Cairo', hour12: false,
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
    }).formatToParts(d).reduce(function (a, x) { a[x.type] = x.value; return a; }, {});
    var asUTC = Date.UTC(+p.year, +p.month - 1, +p.day, (+p.hour) % 24, +p.minute, +p.second);
    return asUTC - ms;
  }
  function nextCairoMidnight(nowMs) {
    var off = cairoOffset(nowMs);
    var local = nowMs + off;
    var nextLocal = Math.floor(local / 86400000) * 86400000 + 86400000;
    var guess = nextLocal - off;
    var off2 = cairoOffset(guess);
    return nextLocal - off2;
  }
  function fmtDate(d) {
    try { return new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', weekday: 'long', day: 'numeric', month: 'long' }).format(d); }
    catch (e) { return ''; }
  }
  function fmtDateAr(d) {
    try { return new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', weekday: 'long', day: 'numeric', month: 'long' }).format(d); }
    catch (e) { return ''; }
  }
  function fmtTime(d) {
    try { return new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Cairo', hour: 'numeric', minute: '2-digit', hour12: true }).format(d); }
    catch (e) { return ''; }
  }
  function dayDate(d) {
    var p = START_DATE.split('-');
    return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + (d - 1), 12, 0, 0));
  }
  function seenList() { try { return JSON.parse(localStorage.getItem(K_SEEN) || '[]') || []; } catch (e) { return []; } }
  function markSeen(d) {
    var s = seenList();
    if (s.indexOf(d) === -1) { s.push(d); try { localStorage.setItem(K_SEEN, JSON.stringify(s)); } catch (e) {} }
  }
  var toastTimer = null;
  function toast(msg) {
    if (!msg) return;
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 3200);
  }

  /* ---------- crypto ---------- */
  var metaCache = {};
  function meta(path) {
    if (!metaCache[path]) {
      metaCache[path] = fetch(path, { cache: 'no-store' }).then(function (r) {
        if (!r.ok) throw new Error('net');
        return r.json();
      }).catch(function (e) { metaCache[path] = null; throw e; });
    }
    return metaCache[path];
  }
  function deriveFrom(pin, m) {
    var salt = b64d(m.salt);
    return crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey'])
      .then(function (base) {
        return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: salt, iterations: m.iter, hash: 'SHA-256' },
          base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
      });
  }
  function derive(pin, path) {
    return meta(path).then(function (m) { return deriveFrom(pin, m); });
  }
  // m.json and m2.json each wrap the same content key with a different code.
  function unwrapK(pin, path) {
    return meta(path).then(function (m) {
      if (!m || !m.w) throw new Error('nowrap');
      return deriveFrom(pin, m).then(function (dk) {
        return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(m.w.iv) }, dk, b64d(m.w.ct));
      });
    });
  }
  // Every asset carries its own random salt; its key is HKDF(content key, salt).
  var fkeys = {};
  function keyFor(saltB64) {
    if (!saltB64) return Promise.resolve(key);
    if (!fkeys[saltB64]) {
      fkeys[saltB64] = crypto.subtle.importKey('raw', keyRaw, 'HKDF', false, ['deriveKey'])
        .then(function (h) {
          return crypto.subtle.deriveKey(
            { name: 'HKDF', hash: 'SHA-256', salt: b64d(saltB64), info: new TextEncoder().encode('n7k42 day') },
            h, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
        });
    }
    return fkeys[saltB64];
  }
  function importK(raw) {
    keyRaw = raw;
    fkeys = {};
    return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['decrypt']).then(function (k) {
      key = k;
      return k;
    });
  }
  function decJSON(path, k) {
    return fetch(path, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('net');
      return r.json();
    }).then(function (j) {
      return keyFor(j.s).then(function (kk) {
        return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(j.iv) }, kk || k, b64d(j.ct));
      });
    }).then(function (buf) {
      return JSON.parse(new TextDecoder().decode(buf));
    });
  }
  function decBytes(rec, k) {
    return keyFor(rec.s).then(function (kk) {
      return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(rec.iv) }, kk || k, b64d(rec.ct));
    });
  }
  function loadTexts() {
    if (!textsP) textsP = decJSON(textsPath, key).then(function (list) { textsList = list; return list; }).catch(function (e) { textsP = null; textsList = null; throw e; });
    return textsP;
  }

  /* ---------- remember key ---------- */
  function db() {
    return new Promise(function (res, rej) {
      var r = indexedDB.open(DB, 1);
      r.onupgradeneeded = function () { r.result.createObjectStore(STORE); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
  }
  function remember(k, m) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var t = d.transaction(STORE, 'readwrite');
        t.objectStore(STORE).put({ k: k, m: m }, 'key');
        t.oncomplete = function () { res(true); };
        t.onerror = function () { rej(t.error); };
      });
    }).catch(function () {});
  }
  function recall() {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var t = d.transaction(STORE, 'readonly');
        var q = t.objectStore(STORE).get('key');
        q.onsuccess = function () {
          var v = q.result || null;
          if (v && v.algorithm) return res({ k: v, m: 'real' });
          if (v && v.k) return res(v);
          res(null);
        };
        q.onerror = function () { rej(q.error); };
      });
    }).catch(function () { return null; });
  }

  /* ---------- audio ---------- */
  song.muted = !soundOn;
  soundBtn.classList.toggle('off', !soundOn);
  soundBtn.setAttribute('aria-pressed', soundOn ? 'true' : 'false');
  song.addEventListener('error', function () { audioBroken = true; soundBtn.hidden = true; });
  var primed = false, priming = false, started = false;
  function primeAudio() {
    if (started || primed || priming || audioBroken) return;
    priming = true;
    var v = song.volume;
    song.volume = 0;
    var done = function (ok) {
      if (ok && !started) { primed = true; try { song.pause(); song.currentTime = 0; } catch (e) {} }
      song.volume = v;
      priming = false;
    };
    try {
      var p = song.play();
      if (p && p.then) p.then(function () { done(true); }).catch(function () { done(false); });
      else done(true);
    } catch (e) { done(false); }
  }
  function armFirstTap() {
    if (audioBroken || !soundOn) return;
    var retry = function () {
      document.removeEventListener('pointerdown', retry, true);
      tryPlay();
    };
    document.addEventListener('pointerdown', retry, true);
  }
  function tryPlay() {
    if (audioBroken || !soundOn) return;
    started = true;
    try { song.currentTime = 0; } catch (e) {}
    try {
      var p = song.play();
      if (p && p.catch) p.catch(function () { armFirstTap(); });
    } catch (e) { armFirstTap(); }
  }
  // Each drawer can carry its own track (entry.s); otherwise the default song plays.
  // His song is the site's default for one day only: until the start of 31 December, Cairo.
  var HIS_SONG = 'song7.mp3', BASE_SONG = 's.mp3', HIS_UNTIL = '2026-12-31';
  var NY_SONG = 'n.mp3', NY_FROM = '2026-12-31', NY_UNTIL = '2027-01-02';
  function defaultSong() {
    var d = cairoYMD(new Date());
    if (d >= NY_FROM && d < NY_UNTIL) return NY_SONG;
    return d < HIS_UNTIL ? HIS_SONG : BASE_SONG;
  }
  var DEFAULT_SONG = defaultSong();
  var curSong = DEFAULT_SONG, songFade = null;
  function switchSong(src, restart) {
    src = src || DEFAULT_SONG;
    if (src === curSong && !restart) return;
    curSong = src;
    clearInterval(songFade);
    if (song.getAttribute('src') !== src) {
      song.setAttribute('src', src);
      try { song.load(); } catch (e) {}
    }
    if (!soundOn || audioBroken) return;
    try { song.currentTime = 0; } catch (e) {}
    var p = song.play();
    if (p && p.catch) p.catch(function () { armFirstTap(); });
  }
  function fadeSong(src) {
    if (!soundOn || audioBroken || reduced || curSong === src) return switchSong(src, true);
    var from = song.volume, t0 = performance.now();
    clearInterval(songFade);
    songFade = setInterval(function () {
      var p = Math.min(1, (performance.now() - t0) / 240);
      song.volume = Math.max(0, from * (1 - p));
      if (p < 1) return;
      clearInterval(songFade);
      switchSong(src, true);
      var t1 = performance.now();
      songFade = setInterval(function () {
        var q = Math.min(1, (performance.now() - t1) / 420);
        song.volume = q;
        if (q >= 1) { clearInterval(songFade); song.volume = 1; }
      }, 40);
    }, 40);
  }

  soundBtn.addEventListener('click', function () {
    soundOn = !soundOn;
    try { localStorage.setItem(K_SOUND, soundOn ? 'on' : 'off'); } catch (e) {}
    song.muted = !soundOn;
    soundBtn.classList.toggle('off', !soundOn);
    soundBtn.setAttribute('aria-pressed', soundOn ? 'true' : 'false');
    if (soundOn) tryPlay();
  });

  /* ---------- lock ---------- */
  var buf = '';
  function paintDots() {
    var html = '';
    for (var i = 0; i < PIN_LEN; i++) html += '<span class="dot' + (i < buf.length ? ' on' : '') + '"></span>';
    dots.innerHTML = html;
  }
  function wrong() {
    lock.classList.add('shake');
    setTimeout(function () { lock.classList.remove('shake'); }, 460);
    buf = ''; busy = false;
    lock.classList.remove('busy');
    paintDots();
  }

  function press(k) {
    if (busy) return;
    hideRefusal();
    if (k === 'del') { buf = buf.slice(0, -1); paintDots(); return; }
    if (buf.length >= PIN_LEN) return;
    buf += k;
    paintDots();
    if (buf.length === PIN_LEN) setTimeout(checkPin, 160);
  }
  function checkPin() {
    if (busy) return;
    var pin = buf;
    if (pin.length !== PIN_LEN) return;
    busy = true;
    lock.classList.add('busy');
    unwrapK(pin, 'm.json').then(function (raw) {
      master = false;
      return importK(raw);
    }).catch(function () {
      return unwrapK(pin, 'm2.json').then(function (raw) { master = true; return importK(raw); });
    }).then(function (k) {
      mode = 'real';
      textsPath = 'd.json';
      textsP = null;
      textsList = null;
      return decJSON('u.json', k).then(function (u) { ui = u; });
    }).then(function () {
      remember(key, 'real');
      buf = ''; paintDots(); busy = false;
      lock.classList.remove('busy');
      hideRefusal();
      enterApp(true);
    }).catch(function () {
      busy = false;
      lock.classList.remove('busy');
      if (pin === REFUSE_PIN) { buf = ''; paintDots(); showRefusal(); }
      else wrong();
    });
  }

  function showRefusal() {
    var el = $('refuseLine');
    if (el) el.classList.add('show');
  }
  function hideRefusal() {
    var el = $('refuseLine');
    if (el) el.classList.remove('show');
  }

  keypad.addEventListener('click', function (e) {
    var b = e.target.closest('.key');
    if (!b) return;
    primeAudio();
    press(b.getAttribute('data-k'));
  });
  document.addEventListener('keydown', function (e) {
    if (lock.classList.contains('gone')) return;
    if (/^[0-9]$/.test(e.key)) press(e.key);
    else if (e.key === 'Backspace') { e.preventDefault(); press('del'); }
    else if (e.key === 'Enter' && buf.length === PIN_LEN) checkPin();
  });

  /* ---------- grid ---------- */
  var SANTA_ART = '<svg class="art" viewBox="0 0 100 100" aria-hidden="true">' +
    '<path d="M21 47c0-14.5 13-26 29-26s29 11.5 29 26" fill="#c8333f"/>' +
    '<path d="M50 21c8 0 13-5 13.5-12 4.5 8 .5 16-7 19" fill="#c8333f"/>' +
    '<circle cx="65" cy="8.5" r="5.6" fill="#fffdf6"/>' +
    '<rect x="16" y="42" width="68" height="11.5" rx="5.8" fill="#fffdf6"/>' +
    '<circle cx="50" cy="62" r="20" fill="#f7dfc6"/>' +
    '<circle cx="43" cy="58" r="2.5" fill="#3b2a2a"/>' +
    '<circle cx="57" cy="58" r="2.5" fill="#3b2a2a"/>' +
    '<circle cx="50" cy="65" r="3.2" fill="#e08a8a"/>' +
    '<path d="M31 67c0 15.5 8.6 26 19 26s19-10.5 19-26c-4.6 7.6-11 11-19 11s-14.4-3.4-19-11z" fill="#fffdf6"/>' +
    '<path d="M45 79.5c3.4 2.6 6.6 2.6 10 0" fill="none" stroke="#cf9a9a" stroke-width="1.5" stroke-linecap="round"/>' +
    '</svg>';
  var WASHER_ART = '<svg class="art" viewBox="0 0 100 100" aria-hidden="true">' +
    '<rect x="13" y="10" width="74" height="82" rx="8" fill="#f5f8fb" stroke="rgba(70,85,105,.22)"/>' +
    '<rect x="13" y="10" width="74" height="17" rx="8" fill="#dbe3ec"/>' +
    '<rect x="13" y="20" width="74" height="7" fill="#dbe3ec"/>' +
    '<circle cx="24" cy="19" r="3.2" fill="#9aabc0"/>' +
    '<circle cx="34" cy="19" r="2" fill="#b6c3d2"/>' +
    '<rect x="62" y="16" width="18" height="6" rx="3" fill="#b6c3d2"/>' +
    '<circle cx="50" cy="60" r="25" fill="#cfdae6"/>' +
    '<circle cx="50" cy="60" r="19.5" fill="#3d4c60"/>' +
    '<path d="M36 52c7-6 17-7 24-2" fill="none" stroke="rgba(255,255,255,.5)" stroke-width="3" stroke-linecap="round"/>' +
    '<circle cx="44" cy="66" r="4" fill="rgba(255,255,255,.2)"/>' +
    '</svg>';
  var SHAPE = { 1: 'wide', 4: 'tall santa', 7: 'wide washer', 15: 'wide', 19: 'tin', 21: 'wide' };

  function computeUnlocked() {
    var now = cairoYMD(new Date());
    var diff = daysBetween(START_DATE, now);
    if (diff < 0) diff = 0;
    unlocked = Math.min(TOTAL, 1 + diff);
    return now;
  }

  // With the master code every drawer is open, present and future.
  function gate() { return master ? TOTAL : unlocked; }

  function render() {
    var now = computeUnlocked();
    lastYMD = now;
    metaLine.textContent = ui.meta.replace('{date}', fmtDate(new Date())).replace('{n}', String(unlocked));
    inviteEl.textContent = ui.invite;
    leftLine.textContent = unlocked >= TOTAL ? ui.lastLine : ui.left.replace('{n}', String(TOTAL - unlocked));
    var seen = seenList(), html = '', top = gate();
    for (var d = 1; d <= TOTAL; d++) {
      var cls = 'dr t' + (((d - 1) % 11) + 1);
      if (d > top) cls += ' locked';
      if (d === unlocked) cls += ' today';
      if (d === 29) cls += ' d29';
      if (d === TOTAL) cls += ' d30';
      if (SHAPE[d]) cls += ' ' + SHAPE[d];
      var extra = d === TOTAL ? '<span class="lbl">' + ui.finaleLabel + '</span>' : '';
      html += '<button class="' + cls + '" type="button" data-day="' + d + '" aria-label="' + ar(d) + '">' +
        (d === unlocked ? '<span class="paper" aria-hidden="true"></span>' : '') +
        '<span class="lid" aria-hidden="true"></span>' +
        (d === 4 ? SANTA_ART : (d === 7 ? WASHER_ART : '')) +
        '<span class="rb v" aria-hidden="true"></span><span class="rb h" aria-hidden="true"></span>' +
        '<span class="bow" aria-hidden="true"></span>' +
        '<span class="tag"><span class="n">' + ar(d) + '</span></span>' + extra + '</button>';
    }
    grid.innerHTML = html;
    sizeCells();
    tickCountdown();
  }

  function sizeCells() {
    var w = grid.clientWidth;
    if (!w) return;
    grid.style.gridAutoRows = Math.max(26, (w - 20) / 5).toFixed(2) + 'px';
  }
  if (window.ResizeObserver) { new ResizeObserver(sizeCells).observe(grid); }
  else { window.addEventListener('resize', sizeCells); }

  var cdTimer = null;
  function tickCountdown() {
    if (!ui) return;
    var now = Date.now();
    var target = nextCairoMidnight(now);
    var left = target - now;
    var t;
    if (left <= 1000) t = ui.cdNow;
    else {
      var h = Math.floor(left / 3600000), m = Math.floor((left % 3600000) / 60000);
      if (h > 0) t = h + ui.h + (m > 0 ? ' ' + m + ui.m : '');
      else t = Math.max(1, m) + ui.m;
    }
    countLine.textContent = ui.cd.replace('{t}', t).replace('{date}', fmtDate(new Date(target))).replace('{time}', fmtTime(new Date(target)));
  }

  grid.addEventListener('click', function (e) {
    var b = e.target.closest('.dr');
    if (!b) return;
    var d = parseInt(b.getAttribute('data-day'), 10);
    if (d > gate()) {
      toast(ui.locked.replace('{date}', fmtDateAr(dayDate(d))));
      return;
    }
    b.classList.add('pulling');
    var bd = $('board');
    if (bd) bd.classList.add('lift');
    setTimeout(function () {
      b.classList.remove('pulling');
      if (bd) bd.classList.remove('lift');
    }, 380);
    openDay(d);
  });

  /* ---------- wardrobe ---------- */
  function openWardrobe(remember) {
    stage.classList.add('open');
    if (remember) { try { localStorage.setItem(K_OPEN, '1'); } catch (e) {} }
    setTimeout(tickCountdown, 300);
  }
  openBtn.addEventListener('click', function () { primeAudio(); openWardrobe(true); });

  /* ---------- day screen ---------- */
  // One drawer can ask for its own atmosphere; everything else keeps the house style.
  function setMood(mood) {
    dayScreen.classList.toggle('mood-sad', mood === 'sad');
  }
  function openDay(d) {
    currentDay = d;
    currentRec = null;
    wantReveal = false;
    var known = textsList && textsList[d - 1];
    setMood(known && known.mood);
    var finale = d === TOTAL;
    dCaps.textContent = fmtDateAr(dayDate(d));
    dTitle.textContent = (ui.ordinals && ui.ordinals[d - 1]) || (ui.dayTitle + ' ' + ar(d));
    dSub.textContent = finale ? ui.finaleSub : ui.daySub;
    dLabel.textContent = ui.dayLabel;
    salutationEl.textContent = ui.salutation;
    letterSign.textContent = ui.sign;
    letterText.textContent = '';
    letterText.classList.remove('multi','pending');
    salutationEl.style.display = '';
    letterSign.style.display = '';
    if (objUrl) { URL.revokeObjectURL(objUrl); objUrl = null; }
    letterImg.removeAttribute('src');
    letterPhoto.hidden = true;
    letterPhoto.classList.remove('fit');
    letterPhoto.style.aspectRatio = '';
    letterPhoto.style.maxHeight = '';
    photoBlock.hidden = true;
    hideVideo();
    revealBtn.hidden = true;
    revealBtn.disabled = false;
    revealLabel.textContent = '';
    gallerySeq++;
    gallery.innerHTML = '';
    gallery.hidden = true;
    for (var gi = 0; gi < galleryUrls.length; gi++) URL.revokeObjectURL(galleryUrls[gi]);
    galleryUrls = [];
    envelope.classList.remove('open');
    dayScreen.classList.remove('letter-open','long');
    openLetterLabel.textContent = ui.openLetter;
    closeDayLabel.textContent = ui.closeDay;
    dayScreen.hidden = false;
    dayOpen = true;
    requestAnimationFrame(function () { dayScreen.classList.add('in'); });
    dayScreen.scrollTop = 0;
    markSeen(d);

    loadTexts().then(function (list) {
      var rec = list[d - 1] || { t: '' };
      var head = { t: rec.t, b: rec.b, g: rec.g, gt: rec.gt, s: rec.s, v: rec.v, pw: rec.pw, ph: rec.ph, mood: rec.mood, blocked: false };
      if (!rec.p) return head;
      return fetch(rec.p + '.json', { cache: 'no-store' }).then(function (r) {
        if (!r.ok) throw new Error('net');
        return r.json();
      }).then(function (env) {
        return decBytes(env, key).then(function (buf) {
          return { t: rec.t, b: rec.b, g: rec.g, gt: rec.gt, s: rec.s, v: rec.v, pw: rec.pw, ph: rec.ph, mood: rec.mood, buf: buf, mime: env.mime };
        });
      });
    }).then(function (rec) {
      if (currentDay !== d) return;
      currentRec = rec;
      setMood(rec.mood);
      var want = rec.s || DEFAULT_SONG;
      if (want !== curSong) fadeSong(want);
      if (wantReveal) { wantReveal = false; revealLetter(); }
      if (rec.v) loadVideo(d, rec.v);
    }).catch(function () {
      if (currentDay !== d) return;
      currentRec = { t: ui.retry };
      if (wantReveal) { wantReveal = false; revealLetter(); }
    });
  }

  // The video arrives on its own; his words are readable straight away.
  function loadVideo(d, name) {
    fetch(name + '.bin', { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('net');
      return r.arrayBuffer();
    }).then(function (ab) {
      var saltB = b64(new Uint8Array(ab, 0, 16));
      return keyFor(saltB).then(function (kk) {
        return crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(ab, 16, 12) }, kk || key, new Uint8Array(ab, 28));
      });
    }).then(function (buf) {
      if (currentDay !== d || !currentRec || currentRec.v !== name) return;
      currentRec.vbuf = buf;
      currentRec.vmime = 'video/mp4';
      if (dayOpen && dayScreen.classList.contains('letter-open')) attachVideo();
    }).catch(function () {});
  }
  function attachVideo() {
    if (!currentRec || !currentRec.vbuf) return;
    if (videoUrl) { URL.revokeObjectURL(videoUrl); videoUrl = null; }
    videoUrl = URL.createObjectURL(new Blob([currentRec.vbuf], { type: currentRec.vmime || 'video/mp4' }));
    videoEl.src = videoUrl;
    letterVideo.hidden = false;
    if (videoNote) videoNote.hidden = true;
  }

  // A tap while the drawer is still loading is remembered, not dropped.
  function hideVideo() {
    try { videoEl.pause(); } catch (e) {}
    videoEl.removeAttribute('src');
    try { videoEl.load(); } catch (e) {}
    letterVideo.hidden = true;
    if (videoNote) { videoNote.hidden = true; videoNote.textContent = ''; }
    if (videoUrl) { URL.revokeObjectURL(videoUrl); videoUrl = null; }
    resumeSongAfterVideo();
  }
  function resumeSongAfterVideo() {
    if (!songHeldForVideo) return;
    songHeldForVideo = false;
    if (!soundOn || audioBroken) return;
    var p = song.play();
    if (p && p.catch) p.catch(function () {});
  }
  // The video never starts on its own; when she plays it, the song steps aside.
  videoEl.addEventListener('play', function () {
    if (!song.paused) { songHeldForVideo = true; try { song.pause(); } catch (e) {} }
  });
  videoEl.addEventListener('pause', resumeSongAfterVideo);
  videoEl.addEventListener('ended', resumeSongAfterVideo);

  function revealLetter() {
    if (dayOpen === false) return;
    if (!currentRec) {
      wantReveal = true;
      envelope.classList.add('open');
      dayScreen.classList.add('letter-open');
      letterText.textContent = ui.loading || '';
      letterText.classList.add('pending');
      salutationEl.style.display = 'none';
      letterSign.style.display = 'none';
      return;
    }
    var pending = !currentRec.t;
    letterText.textContent = pending ? ui.pending : currentRec.t;
    letterText.classList.toggle('pending', pending);
    dayScreen.classList.toggle('long', !pending);
    photoBlock.hidden = !(currentRec.blocked && ui.photoBlocked);
    if (!photoBlock.hidden) photoBlock.textContent = ui.photoBlocked;
    salutationEl.style.display = pending ? 'none' : '';
    letterSign.style.display = pending ? 'none' : '';
    if (!pending) {
    letterText.classList.toggle('multi', (currentRec.t || '').indexOf('\n') !== -1 || (currentRec.t || '').length > 95);
    if (currentRec.buf) {
      var blob = new Blob([currentRec.buf], { type: currentRec.mime || 'image/jpeg' });
      objUrl = URL.createObjectURL(blob);
      letterImg.src = objUrl;
      // a photo that must be shown whole gets its own frame shape instead of the 4:5 crop
      if (currentRec.pw && currentRec.ph) {
        letterPhoto.classList.add('fit');
        letterPhoto.style.aspectRatio = currentRec.pw + ' / ' + currentRec.ph;
        letterPhoto.style.maxHeight = (currentRec.mood === 'sad') ? '36vh' : '46vh';
      } else {
        letterPhoto.classList.remove('fit');
        letterPhoto.style.aspectRatio = '';
        letterPhoto.style.maxHeight = '';
      }
      letterPhoto.hidden = false;
    }
    if (currentRec.v) {
      if (currentRec.vbuf) attachVideo();
      else if (videoNote) { videoNote.textContent = ui.loading || ''; videoNote.hidden = false; }
    }
    revealLabel.textContent = currentRec.b || '';
    revealBtn.hidden = !currentRec.b;
    revealBtn.disabled = false;
    }
    envelope.classList.add('open');
    dayScreen.classList.add('letter-open');
  }
  seal.addEventListener('click', revealLetter);
  openLetterBtn.addEventListener('click', revealLetter);

  // Day 6 style reveal: the photos and their text exist only after the tap.
  revealBtn.addEventListener('click', function () {
    if (!currentRec || !currentRec.g || !currentRec.g.length || revealBtn.disabled) return;
    revealBtn.disabled = true;
    var names = currentRec.g.slice();
    var seq = ++gallerySeq;
    Promise.all(names.map(function (n) {
      return fetch(n + '.json', { cache: 'no-store' }).then(function (r) {
        if (!r.ok) throw new Error('net');
        return r.json();
      }).then(function (env) {
        return decBytes(env, key).then(function (buf) { return { buf: buf, mime: env.mime }; });
      });
    })).then(function (items) {
      if (seq !== gallerySeq || !dayOpen) return;
      gallery.innerHTML = '';
      items.forEach(function (it) {
        var url = URL.createObjectURL(new Blob([it.buf], { type: it.mime || 'image/jpeg' }));
        galleryUrls.push(url);
        var fig = document.createElement('figure');
        fig.className = 'gal-shot';
        var img = document.createElement('img');
        img.alt = '';
        img.src = url;
        fig.appendChild(img);
        gallery.appendChild(fig);
      });
      if (currentRec.gt) {
        var p = document.createElement('p');
        p.className = 'gal-text';
        p.textContent = currentRec.gt;
        gallery.appendChild(p);
      }
      gallery.hidden = false;
      revealBtn.hidden = true;
      setTimeout(function () {
        try { gallery.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { letter.scrollTop = letter.scrollHeight; }
      }, 80);
    }).catch(function () {
      revealBtn.disabled = false;
    });
  });

  function closeDay() {
    if (!dayOpen) return;
    dayOpen = false;
    wantReveal = false;
    if (curSong !== DEFAULT_SONG) fadeSong(DEFAULT_SONG);
    setMood(null);
    dayScreen.classList.remove('in');
    setTimeout(function () {
      dayScreen.hidden = true;
      dayScreen.classList.remove('letter-open','long');
      envelope.classList.remove('open');
      if (objUrl) { URL.revokeObjectURL(objUrl); objUrl = null; }
      letterImg.removeAttribute('src');
      letterPhoto.hidden = true;
      photoBlock.hidden = true;
      hideVideo();
      revealBtn.hidden = true;
      gallerySeq++;
      gallery.innerHTML = '';
      gallery.hidden = true;
      for (var gj = 0; gj < galleryUrls.length; gj++) URL.revokeObjectURL(galleryUrls[gj]);
      galleryUrls = [];
    }, 420);
  }
  dayClose.addEventListener('click', closeDay);
  closeDayBtn.addEventListener('click', closeDay);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeDay(); });

  /* ---------- enter ---------- */
  function buildFloat() {
    var host = $('float');
    if (!host || !ui || !ui.float || !ui.float.length) return;
    var spots = [
      ['left', 'bottom:152px', 0, 0.7, 1], ['right', 'bottom:126px', 1, 0.66, 1],
      ['left', 'bottom:100px', 5, 0.74, 1], ['right', 'bottom:74px', 3, 0.64, 1],
      ['left', 'bottom:50px', 1, 0.68, 1]
    ];
    var out = '';
    for (var i = 0; i < spots.length; i++) {
      var s = spots[i];
      out += '<span class="fz"' + (s[4] ? ' data-low="1"' : '') + ' style="' + s[1] + ';' + s[0] + ':' + (5 + (i % 3) * 3) + '%;--sz:' + s[3] +
        'rem;--d:' + (16 + (i % 5) * 4) + 's;--dl:-' + (i * 2.7).toFixed(1) +
        's;--r:' + ((i % 5) - 2) + 'deg;--o:' + (0.3 + (i % 3) * 0.08).toFixed(2) + '">' +
        ui.float[s[2] % ui.float.length] + '</span>';
    }
    if (ui.closing) out += '<span class="closing">' + ui.closing + '</span>';
    host.innerHTML = out;
  }

  function applyStrings() {
    titleEl.textContent = ui.title;
    plaqueName.textContent = ui.plaqueName;
    plaqueSub.textContent = ui.plaqueSub;
    openLabel.textContent = ui.openBtn;
    document.title = ui.title;
    var ab = $('aboveLine');
    if (ab && ui.above) ab.textContent = ui.above;
    if (trickLabel) trickLabel.textContent = ui.trickBtn || '';
    if (trickReply) trickReply.textContent = ui.trickReply || ui.welcomeReply || '';
    if (trick2Label) trick2Label.textContent = ui.trick2Btn || '';
    if (trick2Reply) trick2Reply.textContent = ui.trick2Reply || '';
    buildFloat();
  }

  /* ---------- welcome ---------- */
  function showWelcome() {
    if (!welcomeEl || !ui || !ui.welcome) return;
    welcomeBtnLabel.textContent = ui.welcomeBtn || '';
    welcomeText.textContent = ui.welcome;
    if (welcomeSong) {
      welcomeSong.textContent = ui.welcomeSong || '';
      welcomeSong.hidden = !ui.welcomeSong;
    }
    welcomeReply.textContent = ui.welcomeReply || '';
    welcomeReply.hidden = true;
    welcomeBtn.disabled = false;
    welcomeEl.classList.remove('revealed');
    welcomeEl.hidden = false;
    requestAnimationFrame(function () { welcomeEl.classList.add('in'); });
  }
  function hideWelcome() {
    if (!welcomeEl || welcomeEl.hidden) return;
    welcomeEl.classList.remove('in');
    setTimeout(function () { welcomeEl.hidden = true; welcomeEl.classList.remove('revealed'); }, 460);
  }
  if (welcomeBtn) welcomeBtn.addEventListener('click', function () {
    if (welcomeBtn.disabled) return;
    welcomeBtn.disabled = true;
    welcomeEl.classList.add('revealed');
    welcomeReply.hidden = false;
  });
  if (welcomeClose) welcomeClose.addEventListener('click', hideWelcome);
  // the same little trick, always on the wardrobe, and repeatable
  if (trickBtn) trickBtn.addEventListener('click', function () {
    if (!trickReply) return;
    trickReply.hidden = false;
    trickReply.style.animation = 'none';
    void trickReply.offsetWidth;
    trickReply.style.animation = '';
  });
  if (trick2Btn) trick2Btn.addEventListener('click', function () {
    if (!trick2Reply) return;
    trick2Reply.hidden = false;
    trick2Reply.style.animation = 'none';
    void trick2Reply.offsetWidth;
    trick2Reply.style.animation = '';
  });
  if (welcomeEl) welcomeEl.addEventListener('click', function (e) { if (e.target === welcomeEl) hideWelcome(); });

  function enterApp(fresh) {
    applyStrings();
    loadTexts().catch(function () {});
    lock.classList.add('gone');
    stage.hidden = false;
    render();
    requestAnimationFrame(function () { stage.classList.add('in'); });
    var wasOpen = false;
    try { wasOpen = localStorage.getItem(K_OPEN) === '1'; } catch (e) {}
    if (wasOpen) { stage.classList.add('open'); }
    if (fresh) { if (song.paused) tryPlay(); } else armFirstTap();
    setTimeout(function () { lock.style.display = 'none'; }, 720);
    if (fresh) setTimeout(showWelcome, 850);
  }

  function forget() {
    return db().then(function (d) {
      return new Promise(function (res) {
        try {
          var t = d.transaction(STORE, 'readwrite');
          t.objectStore(STORE).delete('key');
          t.oncomplete = function () { res(true); };
          t.onerror = function () { res(false); };
        } catch (e) { res(false); }
      });
    }).catch(function () { return false; });
  }

  function boot() {
    paintDots();
    lock.style.display = '';
    lock.classList.remove('gone');
    stage.hidden = true;
    forget();
    // the track starts with the page, before any code is entered
    var d0 = defaultSong();
    curSong = d0;
    if (song.getAttribute('src') !== d0) song.setAttribute('src', d0);
    tryPlay();
    armFirstTap();
  }

  /* ---------- midnight ---------- */
  setInterval(function () {
    if (!ui) return;
    tickCountdown();
    if (document.hidden) return;
    var now = cairoYMD(new Date());
    var wantDefault = defaultSong();
    if (wantDefault !== DEFAULT_SONG) {
      var wasDefault = curSong === DEFAULT_SONG;
      DEFAULT_SONG = wantDefault;
      if (wasDefault && !dayOpen) fadeSong(DEFAULT_SONG);
    }
    if (now !== lastYMD) {
      var before = unlocked;
      render();
      if (unlocked > before) toast(unlocked === TOTAL ? ui.lastDay : ui.newDay);
    }
  }, 1000);

  function makeSnow() {
    var host = $('snow'); if (!host) return;
    var out = '';
    for (var i = 0; i < 14; i++) {
      out += '<i style="--x:' + (Math.random() * 100).toFixed(1) + '%;--s:' + (2 + Math.random() * 3).toFixed(1) +
        'px;--d:' + (9 + Math.random() * 10).toFixed(1) + 's;--dl:-' + (Math.random() * 19).toFixed(1) +
        's;--dx:' + ((Math.random() * 2 - 1) * 14).toFixed(0) + 'px;--o:' + (0.35 + Math.random() * 0.5).toFixed(2) + '"></i>';
    }
    host.innerHTML = out;
  }
  makeSnow();

  if (lockBtn) {
    lockBtn.addEventListener('click', function () {
      forget().then(function () { location.reload(); });
    });
  }

  boot();
})();
