/* Internet Browser: shows the real article (and any page the player opens) in an embedded frame, and keeps a history.
   A page inside a frame from another site cannot be observed, so clicks inside pages are recorded only when they load
   through the proxy; otherwise just the address bar and the Results window are. "Open in new tab" covers sites that fail. */
(function (C) {
  var P = C.puzzle;
  var SEARCH = 'https://duckduckgo.com/?q=';
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

  function safe(u) {
    try { var x = new URL(String(u).trim()); return (x.protocol === 'http:' || x.protocol === 'https:') ? x.href : null; } catch (e) { return null; }
  }
  /* Same page regardless of #fragment. */
  var same = function (u) { return String(u).replace(/#.*$/, ''); };
  function label(u) {
    try {
      var x = new URL(u), p = x.pathname === '/' ? '' : x.pathname.replace(/\/$/, '');
      var s = x.hostname.replace(/^www\./, '') + p;
      return s.length > 46 ? s.slice(0, 43) + '…' : s;
    } catch (e) { return u; }
  }

  // On localhost use the local proxy (node proxy/server.js). Anywhere else use the hosted one (proxy/worker.js). Never probe
  // localhost from a public page: the visitor has no such proxy and Chrome would ask them for local-network permission.
  var onLocal = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  var PROXY = ((onLocal ? (C.config.localProxyUrl || C.config.proxyUrl) : C.config.proxyUrl) || '').replace(/\/+$/, '');
  var proxyOn = false, ready = !PROXY, expect = null, pending = false;   // pending: a clicked link has not answered yet
  var els = {}, loaded = null;
  /* config.directSites: sites loaded straight from the web even when the proxy is on, as in a normal tab. */
  function isDirect(u) {
    try {
      var host = new URL(u).hostname.replace(/^www\./, '');
      return (C.config.directSites || []).some(function (d) { d = String(d).toLowerCase().replace(/^www\./, ''); return host === d || host.slice(-d.length - 1) === '.' + d; });
    } catch (e) { return false; }
  }
  var srcFor = function (u) { return proxyOn && !isDirect(u) ? PROXY + '/?url=' + encodeURIComponent(u) : u; };
  /* A proxy on the app's own origin would let framed pages touch the app, so then the frame gets no same-origin right. */
  function applySandbox() {
    var sameOrigin = proxyOn && new URL(PROXY, location.href).origin === location.origin;
    // no "allow-popups": nothing inside the frame can open a new tab
    els.frame.setAttribute('sandbox', 'allow-scripts allow-forms' + (sameOrigin ? '' : ' allow-same-origin'));
  }
  function B() {
    var S = C.state.get(), b = S.browser;
    if (!b || !Array.isArray(b.stack) || !Array.isArray(b.log)) {
      b = S.browser = { stack: [P.source], i: 0, log: [{ k: 'visit', v: P.source }], side: true };
      C.game.markVisited(P.source);
    }
    return b;
  }
  var cur = function (b) { return b.stack[b.i]; };

  var pageKey = C.game.pageKey;
  function sameEntry(x, y) { return x.k === y.k && (x.k === 'visit' ? pageKey(x.v) === pageKey(y.v) : x.v === y.v); }
  /* Add to History, unless it repeats the newest entry. */
  function record(b, entry) {
    var last = b.log[b.log.length - 1];
    if (last && sameEntry(last, entry)) return;
    b.log.push(entry);
    if (b.log.length > 200) b.log.shift();
  }
  /* Remove back-to-back repeats (a redirect can create one; older saves have them), so Back always changes the page. */
  function tidy(b) {
    for (var i = b.stack.length - 1; i > 0; i--) {
      if (pageKey(b.stack[i]) === pageKey(b.stack[i - 1])) { b.stack.splice(i, 1); if (b.i >= i) b.i--; }
    }
    for (var n = b.log.length - 1; n > 0; n--) {
      if (sameEntry(b.log[n], b.log[n - 1])) { if (b.log[n].t) b.log[n - 1].t = b.log[n].t; b.log.splice(n, 1); }
    }
  }
  /* A fresh frame for every page the app asks for: the page being left is destroyed, so it cannot report in late and be
     mistaken for the new one. */
  function show(src) {
    pending = false;
    var old = els.frame, f = old.cloneNode(false);
    f.removeAttribute('src');
    els.frame = f;
    applySandbox();
    f.src = src;
    old.replaceWith(f);
  }

  /* What the History tab lists: each page or search once, newest first. Only a view, b.log (read by stats) is not changed. */
  function uniqueEntries(log) {
    var seen = Object.create(null), list = [];
    for (var i = log.length - 1; i >= 0; i--) {
      var h = log[i], key = h.k + ' ' + (h.k === 'visit' ? pageKey(h.v) : h.v);
      if (!seen[key]) list.push(seen[key] = { k: h.k, v: h.v, t: h.t });
      else if (!seen[key].t) seen[key].t = h.t;          // the newest visit may not have reported its title
    }
    return list;
  }

  function render() {
    var b = B(), u = cur(b);
    els.back.disabled = b.i <= 0; els.fwd.disabled = b.i >= b.stack.length - 1;
    els.addr.value = u;
    var s = srcFor(u);
    if (ready && loaded !== s) { loaded = s; expect = u; show(s); }
    els.status.textContent = proxyOn && isDirect(u)
      ? 'This site is loaded directly, as in a normal tab, so links clicked inside it are not recorded. If it stays blank, use ↗ to open it in a new tab.'
      : proxyOn
      ? ''
      : onLocal
        ? '⚠ The page proxy is off, so many links and sites will not open here. Run "node proxy/server.js" in the Credible folder, then refresh.'
        : 'Pages load straight from the web. Some sites refuse to be embedded and stay blank, and links that ask for a new tab do nothing: use ↗ to open the page in a new tab. Links clicked inside a page are not recorded in History.';
    els.body.classList.toggle('noside', !b.side);
    els.panel.setAttribute('aria-pressed', String(!!b.side));

    var entries = uniqueEntries(b.log);
    var hist = entries.map(function (h) {
      return h.k === 'search' ? '<li class="br-h"><span class="br-hi"></span> ' + esc(h.v) + '</li>'
        : '<li class="br-h"><button type="button" class="br-link" data-hist="' + esc(h.v) + '" title="' + esc(h.v) + '"><span class="br-hi"></span> ' + esc(h.t ? h.t.slice(0, 60) : label(h.v)) + '</button></li>';
    }).join('');
    els.side.innerHTML = '<h4>History <span class="muted small">(' + entries.length + ')</span></h4><ul>' + hist + '</ul>';
    C.wm.setTitle('browser', label(u) + ' - Internet Browser');
  }

  function go(u) {
    u = safe(u); if (!u) return false;
    var b = B();
    C.game.begin();
    if (pageKey(cur(b)) !== pageKey(u)) {
      b.stack = b.stack.slice(0, b.i + 1); b.stack.push(u); b.i = b.stack.length - 1;
    } else loaded = null;   // same address: load it again, in case the frame is stuck on a page that never reported in
    record(b, { k: 'visit', v: u });
    C.game.markVisited(u);
    C.sound.play('click');
    C.state.emit('browse');
    return true;
  }

  function submitAddr() {
    var v = els.addr.value.trim();
    if (!v) return;
    if (/^(https?:\/\/\S+|\S+\.\S+)$/i.test(v)) { if (go(/^[a-z][a-z0-9+.-]*:/i.test(v) ? v : 'https://' + v)) return; }
    // Anything else is a web search. Results open in a real tab (they cannot be shown inside the frame) and the query is logged.
    var b = B();
    record(b, { k: 'search', v: v });
    C.game.begin();
    C.state.get().searches++;                            // only the number is ever reported, not the words
    C.state.emit('browse');
    window.open(SEARCH + encodeURIComponent(v), '_blank', 'noopener,noreferrer');
  }

  function build(body) {
    body.classList.add('br');
    body.innerHTML =
      '<div class="br-bar"><button type="button" class="br-b" data-act="back" title="Back">◀ Back</button><button type="button" class="br-b" data-act="fwd" title="Forward" aria-label="Forward">▶</button>' +
      '<button type="button" class="br-b" data-act="home" title="Back to the article">⌂ Home</button>' +
      '<input class="br-addr" type="text" spellcheck="false" aria-label="Address bar or search" placeholder="Type a web address, or search the web">' +
      '<button type="button" class="br-b" data-act="go">Go</button>' +
      '<button type="button" class="br-b" data-act="ext" title="Open this page in a new browser tab">↗</button>' +
      '<button type="button" class="br-b" data-act="panel" title="History" aria-pressed="true">☰</button></div>' +
      '<div class="br-main"><div class="br-frame"><iframe title="Embedded content" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen ' +
      'referrerpolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-same-origin allow-forms"></iframe></div>' +
      '<aside class="br-side" aria-label="History"></aside></div>' +
      '<div class="br-status"></div>';
    els = { body: body, frame: body.querySelector('iframe'), addr: body.querySelector('.br-addr'), side: body.querySelector('.br-side'),
      status: body.querySelector('.br-status'), back: body.querySelector('[data-act=back]'), fwd: body.querySelector('[data-act=fwd]'), panel: body.querySelector('[data-act=panel]') };

    body.addEventListener('click', function (e) {
      var act = e.target.closest('[data-act]'), hi = e.target.closest('[data-hist]'), b = B();
      if (hi) { go(hi.getAttribute('data-hist')); return; }
      if (!act) return;
      var k = act.getAttribute('data-act');
      if (k === 'back' && b.i > 0) { b.i--; C.state.emit('browse'); }
      else if (k === 'fwd' && b.i < b.stack.length - 1) { b.i++; C.state.emit('browse'); }
      else if (k === 'home') go(P.source);
      else if (k === 'go') submitAddr();
      else if (k === 'ext') window.open(cur(b), '_blank', 'noopener,noreferrer');
      else if (k === 'panel') { b.side = !b.side; C.state.emit('browse'); }
    });
    els.addr.addEventListener('keydown', function (e) { if (e.key === 'Enter') submitAddr(); });
    C.state.on(function (what) { if (what === 'browse') render(); });
    window.addEventListener('message', onFrameMessage);
    tidy(B());
    render();
    if (PROXY) {
      // Use the proxy only if it is reachable; otherwise fall back to loading pages directly.
      var settle = function (on) { if (ready) return; proxyOn = on; ready = true; render(); };
      fetch(PROXY + '/?ping', { mode: 'no-cors', signal: AbortSignal.timeout ? AbortSignal.timeout(2500) : undefined }).then(function () { settle(true); }, function () { settle(false); });
    }
  }

  /* The proxied page tells us which address it really is (after redirects and in-page link clicks). */
  function onFrameMessage(e) {
    var d = e.data;
    if (!d || (d.credible !== 'loaded' && d.credible !== 'going') || !els.frame || e.source !== els.frame.contentWindow || !proxyOn) return;
    var u = safe(d.url); if (!u) return;
    var b = B(), now = cur(b), title = String(d.title || '').trim();
    if (d.credible === 'going') {                          // a link was just clicked: list it now, whether or not it ever loads
      C.game.begin();
      if (pageKey(u) === pageKey(now)) return;
      if (pending) b.stack[b.i] = u;                       // the click before this never loaded: nothing to go Back to
      else { b.stack = b.stack.slice(0, b.i + 1); b.stack.push(u); b.i = b.stack.length - 1; }
      record(b, { k: 'visit', v: u });
      C.game.markVisited(same(u));
      C.sound.play('click');
      pending = true; expect = u;
      loaded = isDirect(u) ? null : srcFor(u);             // a direct site replaces the proxied load that just began
      tidy(b);
      C.state.emit('browse');
      return;
    }
    var asked = expect; expect = null; pending = false;
    if (pageKey(u) !== pageKey(now)) {
      if (asked) {                                       // the address we asked for redirected: keep one history entry
        b.stack[b.i] = u;
        var last = b.log[b.log.length - 1]; if (last && last.k === 'visit' && pageKey(last.v) === pageKey(asked)) last.v = u;
      } else {                                           // the player clicked a link inside the page
        b.stack = b.stack.slice(0, b.i + 1); b.stack.push(u); b.i = b.stack.length - 1;
        record(b, { k: 'visit', v: u });
        C.sound.play('click');
      }
      C.game.markVisited(same(u));
    } else b.stack[b.i] = u;
    loaded = srcFor(u);                                  // the frame already shows it: do not load it again
    tidy(b);
    for (var i = b.log.length - 1; i >= 0; i--) { if (b.log[i].k === 'visit' && pageKey(b.log[i].v) === pageKey(u)) { if (title) b.log[i].t = title; break; } }
    C.state.emit('browse');
  }

  C.browser = {
    build: build,
    /* Open any web address in the browser window, e.g. a source from the results screen. */
    open: function (url) { C.wm.open('browser'); go(url); }
  };
})(window.Credible);
