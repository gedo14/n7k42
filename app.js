(function () {
  'use strict';

  var TOTAL = 30;
  var PIN_LEN = 7;
  var START_DATE = '2026-12-24';
  var K_SEEN = 's1';
  var K_SOUND = 's2';
  var DB = 'v1', STORE = 'k';

  var $ = function (id) { return document.getElementById(id); };
  var lock = $('lock'), lockInner = $('lockInner'), dots = $('dots'), keypad = $('keypad');
  var app = $('app'), daysEl = $('days'), progressEl = $('progress'), taglineEl = $('tagline'), footEl = $('foot');
  var sheet = $('sheet'), sheetCard = $('sheetCard'), sheetDay = $('sheetDay'), sheetText = $('sheetText');
  var sheetPhoto = $('sheetPhoto'), sheetImg = $('sheetImg'), sheetBackdrop = $('sheetBackdrop');
  var sheetClose = $('sheetClose'), fx = $('fx'), toastEl = $('toast'), sheetSign = $('sheetSign');
  var song = $('song'), soundBtn = $('soundBtn');

  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var audioBroken = false, soundOn = true, key = null, ui = null, unlocked = 1, lastYMD = '';
  var sheetOpen = false, busy = false, objUrl = null;

  try { soundOn = localStorage.getItem(K_SOUND) !== 'off'; } catch (e) {}

  /* ---------- tiny helpers ---------- */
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
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 2400);
  }

  /* ---------- crypto ---------- */
  function meta() {
    return fetch('m.json', { cache: 'no-store' }).then(function (r) { return r.json(); });
  }
  function derive(pin) {
    return meta().then(function (m) {
      var salt = b64d(m.salt);
      return crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey'])
        .then(function (base) {
          return crypto.subtle.deriveKey(
            { name: 'PBKDF2', salt: salt, iterations: m.iter, hash: 'SHA-256' },
            base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']
          );
        });
    });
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
  var textsP = null;
  function loadTexts() {
    if (!textsP) {
      textsP = decJSON('d.json', key).catch(function (e) { textsP = null; throw e; });
    }
    return textsP;
  }
  function decBytes(rec, k) {
    return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(rec.iv) }, k, b64d(rec.ct));
  }

  /* ---------- remember the key on this device (non-extractable) ---------- */
  function db() {
    return new Promise(function (res, rej) {
      var r = indexedDB.open(DB, 1);
      r.onupgradeneeded = function () { r.result.createObjectStore(STORE); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
  }
  function remember(k) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var t = d.transaction(STORE, 'readwrite');
        t.objectStore(STORE).put(k, 'key');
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
        q.onsuccess = function () { res(q.result || null); };
        q.onerror = function () { rej(q.error); };
      });
    }).catch(function () { return null; });
  }

  /* ---------- audio ---------- */
  song.muted = !soundOn;
  soundBtn.classList.toggle('off', !soundOn);
  soundBtn.setAttribute('aria-pressed', soundOn ? 'true' : 'false');
  song.addEventListener('error', function () { audioBroken = true; soundBtn.hidden = true; });
  function tryPlay() {
    if (audioBroken || !soundOn) return;
    try { var p = song.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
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
    buf = '';
    paintDots();
    busy = false;
    lock.classList.remove('busy');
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
    derive(pin).then(function (k) {
      return decJSON('u.json', k).then(function (u) { return { k: k, u: u }; });
    }).then(function (res) {
      key = res.k; ui = res.u;
      remember(key);
      buf = '';
      paintDots();
      busy = false;
      lock.classList.remove('busy');
      enterApp(true);
    }).catch(function () {
      wrong();
    });
  }
  keypad.addEventListener('click', function (e) {
    var b = e.target.closest('.key');
    if (!b) return;
    press(b.getAttribute('data-k'));
  });
  document.addEventListener('keydown', function (e) {
    if (lock.classList.contains('gone')) return;
    if (/^[0-9]$/.test(e.key)) press(e.key);
    else if (e.key === 'Backspace') { e.preventDefault(); press('del'); }
    else if (e.key === 'Enter' && buf.length === PIN_LEN) checkPin();
  });

  /* ---------- state ---------- */
  function computeUnlocked() {
    var now = cairoYMD(new Date());
    var diff = daysBetween(START_DATE, now);
    if (diff < 0) diff = 0;
    unlocked = Math.min(TOTAL, 1 + diff);
    return now;
  }
  var LOCK_SVG = '<svg class="ic" viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><rect x="5" y="10.5" width="14" height="9.5" rx="2.4" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8.2 10.5V8a3.8 3.8 0 0 1 7.6 0v2.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
  var HEART_SVG = '<svg class="ic" viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><path d="M12 20.2s-6.8-4.2-8.5-8.2A4.7 4.7 0 0 1 12 7.2a4.7 4.7 0 0 1 8.5 4.8c-1.7 4-8.5 8.2-8.5 8.2z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>';
  var STAR_SVG = '<svg class="ic" viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><path d="M12 3.5l2.4 5.1 5.6.7-4.1 3.9 1 5.5-4.9-2.7-4.9 2.7 1-5.5L4 9.3l5.6-.7z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>';

  function render() {
    var now = computeUnlocked();
    lastYMD = now;
    progressEl.textContent = ui.progress.replace('{n}', ar(unlocked)).replace('{t}', ar(TOTAL));
    taglineEl.textContent = ui.tagline;
    footEl.textContent = ui.foot || '';
    var seen = seenList(), html = '';
    for (var d = 1; d <= TOTAL; d++) {
      var cls = 'day', ic = '', lbl = '';
      if (d > unlocked) { cls += ' locked'; ic = LOCK_SVG; }
      else if (d < unlocked) { cls += ' done'; ic = HEART_SVG; }
      else { cls += ' today'; if (seen.indexOf(d) === -1) cls += ' new'; }
      if (d === TOTAL) { cls += ' finale'; ic = d > unlocked ? LOCK_SVG : STAR_SVG; lbl = '<span class="lbl">' + ui.finaleLabel + '</span>'; }
      html += '<button class="' + cls + '" type="button" data-day="' + d + '" aria-label="' + ar(d) + '">' +
        '<span class="num">' + ar(d) + '</span>' + ic + lbl + '</button>';
    }
    daysEl.innerHTML = html;
  }

  daysEl.addEventListener('click', function (e) {
    var b = e.target.closest('.day');
    if (!b) return;
    var d = parseInt(b.getAttribute('data-day'), 10);
    if (d > unlocked) {
      var n = d - unlocked;
      var w = n === 1 ? ui.w1 : n === 2 ? ui.w2 : n >= 3 && n <= 10 ? ar(n) + ' ' + ui.wfew : ar(n) + ' ' + ui.wmany;
      toast(ui.soon + ' ' + w);
      return;
    }
    openDay(d);
  });

  /* ---------- sheet ---------- */
  var HEART_FX = '<svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true"><path d="M12 20.6S4.6 16 3 11.9A4.9 4.9 0 0 1 12 7.4a4.9 4.9 0 0 1 9 4.5c-1.6 4.1-9 8.7-9 8.7z" fill="currentColor"/></svg>';
  var STAR_FX = '<svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true"><path d="M12 2.5l1.9 6.2 6.6.2-5.3 3.9 1.9 6.3L12 15.2l-5.1 3.9 1.9-6.3-5.3-3.9 6.6-.2z" fill="currentColor"/></svg>';
  var fxTimer = null;
  function sparkle(count, finale) {
    if (reduced) return;
    fx.innerHTML = '';
    for (var i = 0; i < count; i++) {
      var s = document.createElement('span');
      var isHeart = Math.random() < 0.55;
      var size = (isHeart ? 9 : 7) + Math.random() * 7;
      s.innerHTML = isHeart ? HEART_FX : STAR_FX;
      s.style.width = size + 'px';
      s.style.height = size + 'px';
      s.style.color = isHeart ? 'rgba(216,180,106,.75)' : 'rgba(243,221,176,.7)';
      var side = Math.random() < 0.5;
      s.style.right = (side ? 3 + Math.random() * 8 : 89 + Math.random() * 8) + '%';
      s.style.animationDelay = (Math.random() * (finale ? 1.8 : 0.7)) + 's';
      s.style.animationDuration = (finale ? 3.6 : 2.6) + Math.random() * 1.2 + 's';
      fx.appendChild(s);
    }
    clearTimeout(fxTimer);
    fxTimer = setTimeout(function () { fx.innerHTML = ''; }, 6000);
  }

  function showSheet(d) {
    var finale = d === TOTAL;
    sheetCard.classList.toggle('finale', finale);
    sheetDay.textContent = finale ? ui.finaleDay : ui.dayLabel.replace('{n}', ar(d));
    var mark = sheetCard.querySelector('.finale-mark');
    if (mark) mark.remove();
    if (finale) {
      var el = document.createElement('div');
      el.className = 'finale-mark';
      el.innerHTML = '<span class="fm-num">' + ar(TOTAL) + '</span><span class="fm-lbl">' + ui.finaleWord + '</span>';
      sheetCard.insertBefore(el, sheetDay.nextSibling);
    }
    sheetSign.textContent = ui.sign;
    sheet.hidden = false;
    sheetOpen = true;
    document.body.style.overflow = 'hidden';
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        sheet.classList.add('open');
        sparkle(finale ? 20 : 8, finale);
      });
    });
  }

  function openDay(d) {
    var finale = d === TOTAL;
    if (objUrl) { URL.revokeObjectURL(objUrl); objUrl = null; }
    sheetImg.removeAttribute('src');
    sheetPhoto.hidden = true;
    sheetText.classList.add('loading');
    sheetText.textContent = ui.loading;
    showSheet(d);
    markSeen(d);
    var card = daysEl.querySelector('[data-day="' + d + '"]');
    if (card) card.classList.remove('new');

    var got = loadTexts().then(function (list) {
      var rec = list[d - 1] || { t: '' };
      if (!rec.p) return { t: rec.t };
      return fetch(rec.p + '.json', { cache: 'no-store' }).then(function (r) {
        if (!r.ok) throw new Error('net');
        return r.json();
      }).then(function (env) {
        return decBytes(env, key).then(function (buf) {
          return { t: rec.t, buf: buf, mime: env.mime };
        });
      });
    });
    got.then(function (rec) {
      if (!sheetOpen || sheetDay.textContent !== (finale ? ui.finaleDay : ui.dayLabel.replace('{n}', ar(d)))) return;
      sheetText.classList.remove('loading');
      sheetText.textContent = rec.t || '';
      sheetText.classList.toggle('multi', (rec.t || '').indexOf('\n') !== -1 || (rec.t || '').length > 95);
      if (rec.buf) {
        var blob = new Blob([rec.buf], { type: rec.mime || 'image/jpeg' });
        objUrl = URL.createObjectURL(blob);
        sheetImg.src = objUrl;
        sheetPhoto.hidden = false;
      }
    }).catch(function () {
      sheetText.classList.remove('loading');
      sheetText.textContent = ui.retry;
    });
  }

  function closeSheet() {
    if (!sheetOpen) return;
    sheetOpen = false;
    sheet.classList.remove('open');
    document.body.style.overflow = '';
    setTimeout(function () {
      sheet.hidden = true;
      fx.innerHTML = '';
      sheetCard.classList.remove('finale');
      if (objUrl) { URL.revokeObjectURL(objUrl); objUrl = null; }
      sheetImg.removeAttribute('src');
      sheetPhoto.hidden = true;
      sheetText.textContent = '';
    }, 420);
  }
  sheetClose.addEventListener('click', closeSheet);
  sheetBackdrop.addEventListener('click', closeSheet);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeSheet(); });

  /* ---------- enter ---------- */
  function enterApp(fresh) {
    lock.classList.add('gone');
    app.hidden = false;
    render();
    requestAnimationFrame(function () { app.classList.add('in'); });
    if (fresh) tryPlay();
    setTimeout(function () { lock.style.display = 'none'; }, 720);
  }

  function boot() {
    paintDots();
    recall().then(function (k) {
      if (!k) return;
      return decJSON('u.json', k).then(function (u) { key = k; ui = u; enterApp(false); });
    }).catch(function () {
      key = null; ui = null;
      lock.style.display = '';
      lock.classList.remove('gone');
      app.hidden = true;
    });
  }

  /* ---------- midnight ---------- */
  function tick() {
    if (document.hidden || !ui) return;
    var now = cairoYMD(new Date());
    if (now !== lastYMD && !app.hidden) {
      var before = unlocked;
      render();
      if (unlocked > before) toast(unlocked === TOTAL ? ui.lastDay : ui.newDay);
    }
  }
  setInterval(tick, 30000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) tick(); });

  boot();
})();
