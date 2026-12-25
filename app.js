(function () {
  'use strict';

  var TOTAL = 30, PIN_LEN = 7;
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
  var openLetterBtn = $('openLetter'), openLetterLabel = $('openLetterLabel');
  var closeDayBtn = $('closeDay'), closeDayLabel = $('closeDayLabel'), dayClose = $('dayClose');
  var toastEl = $('toast'), song = $('song'), soundBtn = $('soundBtn');

  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var audioBroken = false, soundOn = true, key = null, ui = null;
  var DECOY = { meta: 'x.json', ui: 'ux.json', days: 'dx.json' };
  var mode = 'real', textsPath = 'd.json';
  var unlocked = 1, lastYMD = '', busy = false, objUrl = null, textsP = null;
  var currentDay = 0, currentRec = null, dayOpen = false;

  try { soundOn = localStorage.getItem(K_SOUND) !== 'off'; } catch (e) {}

  /* ---------- helpers ---------- */
  function ar(n) {
    var s = '', d = String(n);
    for (var i = 0; i < d.length; i++) s += String.fromCharCode(1632 + (+d[i]));
    return s;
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
    try { return new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', weekday: 'long', day: 'numeric', month: 'long' }).format(d); }
    catch (e) { return ''; }
  }
  function fmtTime(d) {
    try { return new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', hour: 'numeric', minute: '2-digit', hour12: true }).format(d); }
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
  function decJSON(path, k) {
    return fetch(path, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('net');
      return r.json();
    }).then(function (j) {
      return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(j.iv) }, k, b64d(j.ct));
    }).then(function (buf) {
      return JSON.parse(new TextDecoder().decode(buf));
    });
  }
  function decBytes(rec, k) {
    return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(rec.iv) }, k, b64d(rec.ct));
  }
  function loadTexts() {
    if (!textsP) textsP = decJSON(textsPath, key).catch(function (e) { textsP = null; throw e; });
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
  var primed = false, priming = false;
  function primeAudio() {
    if (primed || priming || audioBroken) return;
    priming = true;
    var v = song.volume;
    song.volume = 0;
    var done = function (ok) {
      if (ok) { primed = true; try { song.pause(); song.currentTime = 0; } catch (e) {} }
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
    try {
      var p = song.play();
      if (p && p.catch) p.catch(function () { armFirstTap(); });
    } catch (e) { armFirstTap(); }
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
    if (k === 'del') { buf = buf.slice(0, -1); paintDots(); return; }
    if (buf.length >= PIN_LEN) return;
    buf += k;
    paintDots();
    if (buf.length === PIN_LEN) setTimeout(checkPin, 160);
  }
  function checkPin() {
    if (busy) return;
    busy = true;
    lock.classList.add('busy');
    var pin = buf;
    derive(pin, 'm.json').then(function (k) {
      return decJSON('u.json', k).then(function (u) { return { k: k, u: u, m: 'real' }; });
    }).catch(function () {
      return derive(pin, DECOY.meta).then(function (k) {
        return decJSON(DECOY.ui, k).then(function (u) { return { k: k, u: u, m: 'decoy' }; });
      });
    }).then(function (res) {
      key = res.k; ui = res.u; mode = res.m;
      textsPath = mode === 'decoy' ? DECOY.days : 'd.json';
      textsP = null;
      remember(key, mode);
      buf = ''; paintDots(); busy = false;
      lock.classList.remove('busy');
      enterApp(true);
    }).catch(function () { wrong(); });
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
  var DOODLE_HEART = '<svg class="doodle" viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path d="M12 20s-6.6-4.1-8.2-7.8A4.6 4.6 0 0 1 12 7.4a4.6 4.6 0 0 1 8.2 4.8C18.6 15.9 12 20 12 20z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>';
  var DOODLE_BOW = '<svg class="doodle" viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path d="M12 12c-2-3.4-6.4-3.4-6.4 0S10 15.4 12 12c2 3.4 6.4 3.4 6.4 0S14 8.6 12 12z" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/></svg>';
  var DOODLE_STAR = '<svg class="doodle" viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path d="M12 4l1.7 4.6 4.8.2-3.8 2.9 1.4 4.6L12 13.6l-4.1 2.7 1.4-4.6-3.8-2.9 4.8-.2z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>';
  var DOODLE_ROSE = '<svg class="doodle" viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M12 5a7 7 0 0 1 0 14 5 5 0 0 1 0-10" fill="none" stroke="currentColor" stroke-width="1.2"/></svg>';
  var DOODLES = [DOODLE_HEART, DOODLE_ROSE, DOODLE_BOW, DOODLE_STAR];
  var CORNER = '<span class="corner">&#10022;</span>';

  function computeUnlocked() {
    var now = cairoYMD(new Date());
    var diff = daysBetween(START_DATE, now);
    if (diff < 0) diff = 0;
    unlocked = Math.min(TOTAL, 1 + diff);
    return now;
  }

  function render() {
    var now = computeUnlocked();
    lastYMD = now;
    metaLine.textContent = ui.meta.replace('{date}', fmtDate(new Date())).replace('{n}', ar(unlocked));
    inviteEl.textContent = ui.invite;
    leftLine.textContent = unlocked >= TOTAL ? ui.lastLine : ui.left.replace('{n}', ar(TOTAL - unlocked));
    var seen = seenList(), html = '';
    for (var d = 1; d <= TOTAL; d++) {
      var cls = 'dr t' + (((d - 1) % 11) + 1);
      if (d > unlocked) cls += ' locked';
      if (d === unlocked) cls += ' today';
      if (d === 29) cls += ' d29';
      if (d === TOTAL) cls += ' d30';
      var extra = d === TOTAL ? '<span class="lbl">' + ui.finaleLabel + '</span>' : '';
      html += '<button class="' + cls + '" type="button" data-day="' + d + '" aria-label="' + ar(d) + '">' +
        (d === unlocked ? '<span class="paper" aria-hidden="true"></span>' : '') +
        (d === TOTAL ? '' : CORNER) +
        '<span class="n">' + ar(d) + '</span>' +
        '<span class="pull" aria-hidden="true"></span>' +
        DOODLES[(d - 1) % 4] + extra + '</button>';
    }
    grid.innerHTML = html;
    tickCountdown();
  }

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
      if (h > 0) t = ar(h) + ' ' + ui.h + (m > 0 ? ' ' + ui.and + ' ' + ar(m) + ' ' + ui.m : '');
      else t = ar(Math.max(1, m)) + ' ' + ui.m;
    }
    countLine.textContent = ui.cd.replace('{t}', t).replace('{date}', fmtDate(new Date(target))).replace('{time}', fmtTime(new Date(target)));
  }

  grid.addEventListener('click', function (e) {
    var b = e.target.closest('.dr');
    if (!b) return;
    var d = parseInt(b.getAttribute('data-day'), 10);
    if (d > unlocked) {
      toast(ui.locked.replace('{date}', fmtDate(dayDate(d))));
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
  function openDay(d) {
    currentDay = d;
    currentRec = null;
    var finale = d === TOTAL;
    dCaps.textContent = fmtDate(dayDate(d));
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
    photoBlock.hidden = true;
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
      if (mode === 'decoy' || !rec.p) return { t: rec.t, blocked: mode === 'decoy' && !!rec.x };
      return fetch(rec.p + '.json', { cache: 'no-store' }).then(function (r) {
        if (!r.ok) throw new Error('net');
        return r.json();
      }).then(function (env) {
        return decBytes(env, key).then(function (buf) { return { t: rec.t, buf: buf, mime: env.mime }; });
      });
    }).then(function (rec) {
      if (currentDay !== d) return;
      currentRec = rec;
    }).catch(function () {
      if (currentDay !== d) return;
      currentRec = { t: ui.retry };
    });
  }

  function revealLetter() {
    if (!currentRec || dayOpen === false) return;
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
      letterPhoto.hidden = false;
    }
    }
    envelope.classList.add('open');
    dayScreen.classList.add('letter-open');
  }
  seal.addEventListener('click', revealLetter);
  openLetterBtn.addEventListener('click', revealLetter);

  function closeDay() {
    if (!dayOpen) return;
    dayOpen = false;
    dayScreen.classList.remove('in');
    setTimeout(function () {
      dayScreen.hidden = true;
      dayScreen.classList.remove('letter-open','long');
      envelope.classList.remove('open');
      if (objUrl) { URL.revokeObjectURL(objUrl); objUrl = null; }
      letterImg.removeAttribute('src');
      letterPhoto.hidden = true;
      photoBlock.hidden = true;
    }, 420);
  }
  dayClose.addEventListener('click', closeDay);
  closeDayBtn.addEventListener('click', closeDay);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeDay(); });

  /* ---------- enter ---------- */
  function applyStrings() {
    titleEl.textContent = ui.title;
    plaqueName.textContent = ui.plaqueName;
    plaqueSub.textContent = ui.plaqueSub;
    openLabel.textContent = ui.openBtn;
    document.title = ui.title;
  }

  function enterApp(fresh) {
    applyStrings();
    lock.classList.add('gone');
    stage.hidden = false;
    render();
    requestAnimationFrame(function () { stage.classList.add('in'); });
    var wasOpen = false;
    try { wasOpen = localStorage.getItem(K_OPEN) === '1'; } catch (e) {}
    if (wasOpen) { stage.classList.add('open'); }
    if (fresh) tryPlay(); else armFirstTap();
    setTimeout(function () { lock.style.display = 'none'; }, 720);
  }

  function boot() {
    paintDots();
    recall().then(function (rec) {
      if (!rec) return;
      var uiPath = rec.m === 'decoy' ? DECOY.ui : 'u.json';
      return decJSON(uiPath, rec.k).then(function (u) {
        key = rec.k; ui = u; mode = rec.m;
        textsPath = rec.m === 'decoy' ? DECOY.days : 'd.json';
        textsP = null;
        enterApp(false);
      });
    }).catch(function () {
      key = null; ui = null;
      lock.style.display = '';
      lock.classList.remove('gone');
      stage.hidden = true;
    });
  }

  /* ---------- midnight ---------- */
  setInterval(function () {
    if (!ui) return;
    tickCountdown();
    if (document.hidden) return;
    var now = cairoYMD(new Date());
    if (now !== lastYMD) {
      var before = unlocked;
      render();
      if (unlocked > before) toast(unlocked === TOTAL ? ui.lastDay : ui.newDay);
    }
  }, 1000);

  boot();
})();
