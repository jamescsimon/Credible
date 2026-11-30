/* Task Manager: the finished puzzle's result (score, how you compare with everyone else, share text), explanation and sources. */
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

  function label(u) {
    try { var x = new URL(u), p = x.pathname === '/' ? '' : x.pathname.replace(/\/$/, ''), t = x.hostname.replace(/^www\./, '') + p; return t.length > 52 ? t.slice(0, 49) + '…' : t; } catch (e) { return u; }
  }

  /* ---------- Result tab: laid out like the XP Task Manager's Performance page ---------- */
  var TIME_FULL_SEC = 600; // the Time gauge is full at ten minutes
  function box(title, inner, cls) { return '<div class="tm-box' + (cls ? ' ' + cls : '') + '"><div class="tm-lbl">' + title + '</div>' + inner + '</div>'; }
  function gauge(share, text) {
    return '<div class="tm-screen tm-gauge"><div class="tm-bar" aria-hidden="true"><i style="height:' + Math.round(100 * Math.max(0, Math.min(1, share))) + '%"></i></div><div>' + text + '</div></div>';
  }
  /* A graph screen with the estimated bell curve of all players and a marker for this player. With only a message, an empty screen.
     o: {mu, sd, value, max (optional), flip (low values on the right), valueLabel, avgLabel} */
  function curve(o, message) {
    if (message) return '<div class="tm-screen tm-plot"><div class="tm-none">' + message + '</div></div>';
    var W = 300, T = 22, base = 84;   // the strips above and below the curve hold the two labels
    var lo = Math.max(0, o.mu - 3 * o.sd), hi = o.mu + 3 * o.sd;
    lo = Math.max(0, Math.min(lo, o.value - 0.4 * o.sd)); hi = Math.max(hi, o.value + 0.4 * o.sd);
    if (o.max) hi = Math.min(o.max, hi);
    var X = function (v) { var f = (v - lo) / (hi - lo); return 8 + (o.flip ? 1 - f : f) * (W - 16); };
    var peak = pdf(o.mu, o.mu, o.sd), Y = function (v) { return base - pdf(v, o.mu, o.sd) / peak * (base - T); };
    var pts = [], i;
    for (i = 0; i <= 60; i++) { var v = lo + (hi - lo) * i / 60; pts.push(X(v).toFixed(1) + ',' + Y(v).toFixed(1)); }
    var xv = X(o.value).toFixed(1), xm = X(o.mu).toFixed(1);
    var left = function (x) { return (x / W * 100).toFixed(1) + '%'; }, inside = function (x) { return left(Math.max(30, Math.min(W - 30, +x))); };
    return '<div class="tm-screen tm-plot"><svg viewBox="0 0 ' + W + ' 104" preserveAspectRatio="none" role="img" aria-label="' + esc('Average ' + o.avgLabel + ', you ' + o.valueLabel) + '">' +
      '<polygon class="area" points="' + X(lo).toFixed(1) + ',' + base + ' ' + pts.join(' ') + ' ' + X(hi).toFixed(1) + ',' + base + '"/>' +
      '<polyline points="' + pts.join(' ') + '"/>' +
      '<line class="avg" x1="' + xm + '" y1="' + T + '" x2="' + xm + '" y2="' + base + '"/>' +
      '<line class="you" x1="' + xv + '" y1="' + Y(o.value).toFixed(1) + '" x2="' + xv + '" y2="' + base + '"/></svg>' +
      '<i class="tm-dot" style="left:' + left(+xv) + ';top:' + (Y(o.value) / 104 * 100).toFixed(1) + '%"></i>' +
      '<span class="tm-avg" style="left:' + inside(xm) + '">avg ' + esc(o.avgLabel) + '</span>' +
      '<span class="tm-you" style="left:' + inside(xv) + '">you: ' + esc(o.valueLabel) + '</span></div>';
  }

  /* The Time and Score graphs, each with a one-line verdict. */
  function comparisons(score) {
    var S = C.state.get(), a = C.puzzle.stats;
    if (!a || !a.completed) { var none = curve(null, 'No one has finished this question yet.'); return { time: none, score: none }; }
    var secs = S.elapsed / 1000, avg = a.avgScore;
    var sdS = Math.max(10, 0.45 * a.avgTimeSec), sdP = 180;
    var phrase = function (p, good, bad) { return '<div class="tm-verdict">' + (p >= 50 ? good + ' about ' + p : bad + ' about ' + (100 - p)) + '% of players.</div>'; };
    return {
      // faster times are drawn on the right, so that further right is better on both graphs
      time: curve({ flip: true, mu: a.avgTimeSec, sd: sdS, value: secs, valueLabel: C.game.fmtTime(S.elapsed), avgLabel: C.game.fmtTime(a.avgTimeSec * 1000) }) +
        phrase(beat(secs, a.avgTimeSec, sdS), 'You were faster than', 'You were slower than'),
      score: avg === null ? curve(null, 'No scores have been recorded for this question yet.')
        : curve({ mu: avg, sd: sdP, value: score, max: 1000, valueLabel: String(score), avgLabel: String(Math.round(avg)) }) +
          phrase(beat(-score, -avg, sdP), 'You scored higher than', 'You scored lower than')   // negated: a higher score is better
    };
  }
  var signed = function (n) { return n > 0 ? '+' + n : (n < 0 ? '−' + -n : '0'); };

  function result(cats) {
    var S = C.state.get(), P = C.game.puzzle, b = C.game.score(), end = Math.floor(S.elapsed / 1000), time = C.game.fmtTime(S.elapsed);
    var rating = P.credibility.score, last = S.guesses[S.guesses.length - 1];
    var rows = [
      ['Starting points', b.start],
      ['Time (' + time + ')', signed(b.time)],
      ['Clues found (' + b.found + ' of ' + b.clueTotal + ')', signed(b.clues)],
      [S.status === 'solved' ? 'Solved on try ' + S.guesses.length : 'Out of tries', signed(b.tries)],
      [b.off === null ? 'No rating needed' : (b.off ? 'Rating off by ' + b.off : 'Rating exactly right'), signed(b.rating)]
    ];
    var table = '<table><tbody>' + rows.map(function (r) { return '<tr><th scope="row">' + r[0] + '</th><td>' + r[1] + '</td></tr>'; }).join('') +
      '</tbody><tfoot><tr><th scope="row">Total' + (b.sum < 0 ? ' (lowest is 0)' : '') + '</th><td>' + b.total + ' / 1000</td></tr></tfoot></table>';
    var meter = '<span class="tm-meter" aria-hidden="true">' + [1, 2, 3, 4, 5].map(function (n) { return n <= rating ? '<i class="on"></i>' : '<i></i>'; }).join('') + '</span>';

    var vs = comparisons(b.total);

    return '<div class="tm-perf">' +
      box('Time', gauge(end / TIME_FULL_SEC, time)) + box('Time Comparison', vs.time) +
      box('Score', gauge(b.total / 1000, b.total)) + box('Score Comparison', vs.score) +
      '</div>' + (C.puzzle.stats && C.puzzle.stats.completed ? '<div class="muted small">Curves and percentages are rough estimates from the averages.</div>' : '') +
      '<div class="tm-lower">' +
      box('Correct ' + (P.answers.length > 1 ? 'categories (any one counts)' : 'category'), '<div><b>' + cats.join(', ') + '</b></div>') +
      box('Credibility rating', rating ? '<div><b>' + rating + ' / 5</b> ' + meter + (last && last.r ? ' <div class="muted small">You rated it ' + last.r + ' / 5</div>' : '') + '</div>'
        : '<div class="muted">This question has no rating.</div>') +
      box('Score', table, 'tm-score') +
      box('Share your score!', '<pre class="tm-share">' + esc(C.game.shareText()) + '</pre><button type="button" class="xp-btn" data-act="copy">' + (copied ? 'Copied!' : 'Copy result') + '</button>') +
      '</div>';
  }

  function render() {
    var S = C.state.get(), P = C.game.puzzle, over = C.game.isOver();
    var tabs = ['result', 'explanation'], names = { result: 'Result', explanation: 'Explanation' };
    var head = '<div class="tm-tabs" role="tablist">' + tabs.map(function (t) {
      return '<button type="button" role="tab" class="tm-tab' + (t === tabNow ? ' on' : '') + '" data-tab="' + t + '" aria-selected="' + (t === tabNow) + '">' + names[t] + '</button>';
    }).join('') + '</div>';
    var cats = P.answers.map(function (a) { return esc(C.game.categoryName(a)); });
    var body;
    if (!over) {
      body = '<div class="tm-lock"><div class="tm-big">Puzzle in progress</div><p>Results unlock when you finish.</p></div>';
    } else if (tabNow === 'result') {
      body = result(cats);
    } else {
      var all = [P.source].concat(P.clues);
      body = '<div class="tm-box"><div class="tm-lbl">' + cats.join(' + ') + '</div><p>' + esc(P.explanation) + '</p></div>' +
        (P.credibility.why ? '<div class="tm-box"><div class="tm-lbl">Why the credibility rating is ' + (P.credibility.score || '?') + ' / 5</div><p>' + esc(P.credibility.why) + '</p></div>' : '') +
        '<div class="tm-box"><div class="tm-lbl">The article and its clue pages\' links</div>' + all.map(function (u, i) {
          var seen = S.visited.map(C.game.pageKey).indexOf(C.game.pageKey(u)) !== -1;
          return '<div class="tm-src"><a href="#" data-src="' + i + '">' + esc(label(u)) + '</a><div class="muted small">' + (seen ? 'Opened' : 'Not opened') + '</div></div>';
        }).join('') + '</div>';
    }
    var menu = '<div class="tm-menu" aria-hidden="true"><span>File</span><span>Options</span><span>View</span><span>Help</span></div>';
    root.innerHTML = menu + head + '<div class="tm-body ' + (tabNow === 'result' ? 'xp' : 'aero') + '">' + body + '</div>';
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
