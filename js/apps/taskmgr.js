/* Task Manager: the finished puzzle's result, explanation, sources, how you compare with everyone else, and share text. */
(function (C) {
  var root, tabNow = 'result', copied = false;
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

  /* ---------- estimated bell curve ----------
     Only averages are stored (no individual scores), so the spread is assumed: a normal (Gaussian) distribution centred on the
     average, with a made-up standard deviation. The curve and the "better than N%" figure are estimates, not measurements. */
  function erf(x) { // Abramowitz & Stegun 7.1.26
    var s = x < 0 ? -1 : 1; x = Math.abs(x);
    var t = 1 / (1 + 0.3275911 * x);
    var y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return s * y;
  }
  var cdf = function (z) { return 0.5 * (1 + erf(z / Math.SQRT2)); };
  var pdf = function (x, mu, sd) { var z = (x - mu) / sd; return Math.exp(-0.5 * z * z) / (sd * Math.sqrt(2 * Math.PI)); };

  /* Share of players you beat, where lower is better (fewer tries, less time). */
  function beat(value, mu, sd) { return Math.max(1, Math.min(99, Math.round(100 * (1 - cdf((value - mu) / sd))))); }

  function chart(o) { // o: {id, mu, sd, value, title, valueLabel, avgLabel, better, good}
    var W = 320, H = 126, L = 10, R = 10, T = 22, Bt = 24, base = H - Bt;
    var lo = Math.max(0, o.mu - 3 * o.sd), hi = o.mu + 3 * o.sd;
    lo = Math.max(0, Math.min(lo, o.value - 0.4 * o.sd)); hi = Math.max(hi, o.value + 0.4 * o.sd);
    var X = function (v) { return L + (v - lo) / (hi - lo) * (W - L - R); };
    var peak = pdf(o.mu, o.mu, o.sd), Y = function (v) { return base - pdf(v, o.mu, o.sd) / peak * (base - T); };
    var pts = [], i;
    for (i = 0; i <= 60; i++) { var v = lo + (hi - lo) * i / 60; pts.push(X(v).toFixed(1) + ',' + Y(v).toFixed(1)); }
    var area = 'M' + X(lo).toFixed(1) + ',' + base + ' L' + pts.join(' L') + ' L' + X(hi).toFixed(1) + ',' + base + ' Z';
    var xv = X(o.value).toFixed(1), yv = Y(o.value).toFixed(1), xm = X(o.mu).toFixed(1);
    var fill = 'ae-fill-' + o.id, orb = 'ae-orb-' + o.id;
    return '<div class="ae-panel"><div class="ae-cap">' + esc(o.title) + '</div><div class="ae-in">' +
      '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(o.title + ': ' + o.better) + '">' +
      '<defs><linearGradient id="' + fill + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#35bdf5" stop-opacity=".9"/><stop offset="1" stop-color="#b4f06a" stop-opacity=".55"/></linearGradient>' +
      '<radialGradient id="' + orb + '" cx=".38" cy=".3" r=".75"><stop offset="0" stop-color="#fff"/><stop offset=".35" stop-color="#ffc247"/><stop offset="1" stop-color="#d85a00"/></radialGradient></defs>' +
      '<path d="' + area + '" fill="url(#' + fill + ')"/>' +
      '<polyline points="' + pts.join(' ') + '" fill="none" stroke="#0a6fc2" stroke-width="2" stroke-linejoin="round"/>' +
      '<line x1="' + xm + '" y1="' + T + '" x2="' + xm + '" y2="' + base + '" stroke="#0b3f72" stroke-dasharray="3 3"/>' +
      '<text x="' + xm + '" y="' + (T - 9) + '" font-size="9" text-anchor="middle" fill="#0b3f72">avg ' + esc(o.avgLabel) + '</text>' +
      '<line x1="' + L + '" y1="' + base + '" x2="' + (W - R) + '" y2="' + base + '" stroke="#3f8f2c" stroke-width="1.5"/>' +
      '<line x1="' + xv + '" y1="' + yv + '" x2="' + xv + '" y2="' + base + '" stroke="#d85a00" stroke-width="2"/>' +
      '<circle cx="' + xv + '" cy="' + yv + '" r="6" fill="url(#' + orb + ')" stroke="#fff" stroke-width="1.5"/>' +
      '<text x="' + Math.min(W - 28, Math.max(28, +xv)).toFixed(1) + '" y="' + (H - 9) + '" font-size="10" font-weight="bold" text-anchor="middle" fill="#a84300">you: ' + esc(o.valueLabel) + '</text></svg>' +
      '<div class="ae-verdict' + (o.good ? '' : ' low') + '">' + esc(o.better) + '</div></div></div>';
  }

  function banner(sub) {
    return '<div class="ae-head"><span class="ae-globe" aria-hidden="true"></span><div><div class="ae-title">Everyone else</div><div class="ae-sub">' + sub + '</div></div></div>';
  }
  function tile(value, name) { return '<div class="ae-tile"><b>' + value + '</b><span>' + name + '</span></div>'; }

  function everyone() {
    var S = C.state.get(), a = C.puzzle.stats;
    if (!a || !a.completed) return banner('No one has finished this question yet.');
    var tries = S.guesses.length, secs = S.elapsed / 1000;
    var sdT = Math.max(0.5, 0.35 * a.avgGuesses), sdS = Math.max(10, 0.45 * a.avgTimeSec);
    var pT = beat(tries, a.avgGuesses, sdT), pS = beat(secs, a.avgTimeSec, sdS);
    var phrase = function (p, good, bad) { return p >= 50 ? good + ' about ' + p + '% of players' : bad + ' about ' + (100 - p) + '% of players'; };
    return banner('How you compare so far') +
      '<div class="ae-stats">' + tile(a.completed, 'player' + (a.completed === 1 ? '' : 's') + ' finished') + tile(Math.round(100 * a.solved / a.completed) + '%', 'solved') +
      tile(a.avgGuesses.toFixed(1), 'average tries') + tile(C.game.fmtTime(a.avgTimeSec * 1000), 'average time') + '</div>' +
      chart({ id: 'time', title: 'Time', mu: a.avgTimeSec, sd: sdS, value: secs, valueLabel: C.game.fmtTime(S.elapsed), avgLabel: C.game.fmtTime(a.avgTimeSec * 1000),
        better: 'You were ' + phrase(pS, 'faster than', 'slower than') + '.', good: pS >= 50 }) +
      chart({ id: 'tries', title: 'Tries', mu: a.avgGuesses, sd: sdT, value: tries, valueLabel: String(tries), avgLabel: a.avgGuesses.toFixed(1),
        better: 'You used ' + (pT >= 50 ? 'fewer tries than about ' + pT : 'more tries than about ' + (100 - pT)) + '% of players.', good: pT >= 50 }) +
      '<div class="ae-note">Curves and percentages are rough estimates from the averages.</div>';
  }

  function label(u) {
    try { var x = new URL(u), p = x.pathname === '/' ? '' : x.pathname.replace(/\/$/, ''), t = x.hostname.replace(/^www\./, '') + p; return t.length > 52 ? t.slice(0, 49) + '…' : t; } catch (e) { return u; }
  }

  function render() {
    var S = C.state.get(), P = C.game.puzzle, over = C.game.isOver();
    var tabs = ['result', 'everyone', 'explanation', 'sources'], names = { result: 'Result', everyone: 'Everyone', explanation: 'Explanation', sources: 'Sources' };
    var head = '<div class="tm-tabs" role="tablist">' + tabs.map(function (t) {
      return '<button type="button" role="tab" class="tm-tab' + (t === tabNow ? ' on' : '') + '" data-tab="' + t + '" aria-selected="' + (t === tabNow) + '">' + names[t] + '</button>';
    }).join('') + '</div>';
    var cats = P.answers.map(function (a) { return esc(C.game.categoryName(a)); });
    var body;
    if (!over) {
      body = '<div class="tm-lock"><div class="tm-big">Puzzle in progress</div><p>Results unlock when you finish.</p></div>';
    } else if (tabNow === 'result') {
      var solved = S.status === 'solved', last = S.guesses[S.guesses.length - 1], score = P.credibility.score;
      body = '<div class="tm-panels"><div class="tm-graph ' + (solved ? 'ok' : 'bad') + '"><div class="tm-lbl">Outcome</div><div class="tm-big">' + (solved ? 'Solved' : 'Unsuccessful') + '</div></div>' +
        '<div class="tm-graph"><div class="tm-lbl">Guesses used</div><div class="tm-big">' + S.guesses.length + ' / ' + C.game.max + '</div></div>' +
        '<div class="tm-graph"><div class="tm-lbl">Time played</div><div class="tm-big">' + C.game.fmtTime(S.elapsed) + '</div></div></div>' +
        '<div class="tm-box"><div class="tm-lbl">Correct ' + (P.answers.length > 1 ? 'categories (any one counts)' : 'category') + '</div><div><b>' + cats.join(', ') + '</b></div></div>' +
        (score ? '<div class="tm-box"><div class="tm-lbl">Credibility rating</div><div><b>' + score + ' / 5</b> <span class="tm-meter" aria-hidden="true">' + [1, 2, 3, 4, 5].map(function (n) { return n <= score ? '<i class="on"></i>' : '<i></i>'; }).join('') + '</span>' +
          (last && last.r ? ' <span class="muted small">, your last guess: ' + last.r + ' / 5</span>' : '') + '</div></div>' : '') +
        '<div class="tm-box"><div class="tm-lbl">Share your result!</div><pre class="tm-share">' + esc(C.game.shareText()) + '</pre>' +
        '<button type="button" class="xp-btn" data-act="copy">' + (copied ? 'Copied!' : 'Copy result') + '</button></div>';
    } else if (tabNow === 'everyone') {
      body = everyone();
    } else if (tabNow === 'explanation') {
      body = '<div class="tm-box"><div class="tm-lbl">' + cats.join(' + ') + '</div><p>' + esc(P.explanation) + '</p></div>' +
        (P.credibility.why ? '<div class="tm-box"><div class="tm-lbl">Why the credibility rating is ' + (P.credibility.score || '?') + ' / 5</div><p>' + esc(P.credibility.why) + '</p></div>' : '');
    } else {
      var all = [P.source].concat(P.clues);
      body = '<div class="tm-box"><div class="tm-lbl">The article and its clue pages\' links</div>' + all.map(function (u, i) {
        var seen = S.visited.indexOf(u.replace(/#.*$/, '')) !== -1;
        return '<div class="tm-src"><a href="#" data-src="' + i + '">' + esc(label(u)) + '</a><div class="muted small">' + (seen ? 'Opened' : 'Not opened') + '</div></div>';
      }).join('') + '</div>';
    }
    root.innerHTML = head + '<div class="tm-body ' + (tabNow === 'result' ? 'xp' : 'aero') + '">' + body + '</div>';
  }

  function build(body) {
    body.classList.add('tm'); root = body;
    body.addEventListener('click', function (e) {
      var t = e.target.closest('[data-tab]'), c = e.target.closest('[data-act=copy]'), o = e.target.closest('[data-src]');
      if (t) { tabNow = t.getAttribute('data-tab'); render(); return; }
      if (o) { e.preventDefault(); C.browser.open([C.puzzle.source].concat(C.puzzle.clues)[+o.getAttribute('data-src')]); return; }
      if (c) {
        var txt = C.game.shareText();
        var done = function () { copied = true; render(); setTimeout(function () { copied = false; render(); }, 1800); };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, fallback);
        else fallback();
        function fallback() {
          var ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta); ta.select();
          try { document.execCommand('copy'); } catch (err) { /* ignore */ }
          ta.remove(); done();
        }
      }
    });
    C.state.on(function (what) { if (what !== 'browse' && what !== 'rating') render(); });
    render();
  }
  C.taskManager = { build: build, _math: { cdf: cdf, beat: beat } };
})(window.Credible);
