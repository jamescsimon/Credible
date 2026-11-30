/* Game state, persistence and rules. */
(function (C) {
  var cfg = C.config;
  var puzzle = C.puzzle;
  var KEY = 'credible:' + puzzle.id + ':' + puzzle.date;
  var blocked = false; // true while resetting so nothing re-saves

  /* Addresses that differ only by http/https, "www.", a final slash or a #fragment are one page. */
  function pageKey(u) { return String(u).replace(/#.*$/, '').replace(/^https?:\/\/(www\.)?/i, '').replace(/\/+(?=\?|$)/, ''); }
  var clueKeys = [];
  puzzle.clues.forEach(function (u) {
    var k = pageKey(u);
    if (k !== pageKey(puzzle.source) && clueKeys.indexOf(k) < 0) clueKeys.push(k);
  });
  var isCorrect = function (id) { return puzzle.answers.indexOf(id) !== -1; };

  function fresh() {
    return {
      v: 2, guesses: [], status: 'playing', elapsed: 0, selected: null, rating: 3,
      visited: [], sound: { muted: false, volume: 0.6 }, windows: {}, browser: null, welcomed: false, resultSeen: false,
      started: false, searches: 0, firstGuessMs: null,
      found: {},      // clue page -> play time (ms) when first opened; only grows while the puzzle is unfinished
      activity: []    // play time (s) of each page opened, search and guess, for the Task Manager's history graph
    };
  }

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) {
        var saved = JSON.parse(raw), s = Object.assign(fresh(), saved);
        // older saves stored a guess as just a category id
        s.guesses = (s.guesses || []).map(function (g) { return typeof g === 'string' ? { c: g, r: 0 } : g; });
        if (s.elapsed > 0 || s.guesses.length) s.started = true;
        // saves from before scoring: credit clue pages already opened
        if (!saved.found) s.visited.forEach(function (u) { if (clueKeys.indexOf(pageKey(u)) !== -1) s.found[pageKey(u)] = s.elapsed; });
        // saves from the old rules, where the right category with the wrong rating did not end the puzzle
        for (var i = 0; i < s.guesses.length; i++) {
          if (isCorrect(s.guesses[i].c)) { s.guesses = s.guesses.slice(0, i + 1); s.status = 'solved'; break; }
        }
        return s;
      }
    } catch (e) { /* storage unavailable: play without persistence */ }
    return fresh();
  }

  var S = load();
  var listeners = [];

  function save() {
    if (blocked) return;
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* ignore */ }
  }

  function emit(what) {
    save();
    listeners.slice().forEach(function (fn) { fn(what || 'change'); });
  }

  /* The clock starts once the instructions are out of the way, or as soon as the player does anything. */
  function begin() {
    if (S.started) return;
    S.started = true; emit('started');
  }

  /* ---------- points (see config.scoring) ---------- */
  var points = cfg.scoring;
  function timePenalty(sec) { return Math.max(0, Math.floor((sec - points.graceSec) / points.stepSec)) * points.stepPenalty; }
  function cluePoints(n) { return clueKeys.length ? Math.round(points.cluePool * n / clueKeys.length) : points.cluePool; }
  var limit = function (n) { return Math.max(0, Math.min(1000, n)); };
  function noteActivity() {
    S.activity.push(Math.floor(S.elapsed / 1000));
    if (S.activity.length > 500) S.activity.shift();
  }

  var game = {
    begin: begin,
    puzzle: puzzle,
    max: cfg.maxGuesses,
    pageKey: pageKey,
    /* A question can have several correct categories; any of them is right and ends the puzzle. */
    isCorrect: isCorrect,
    /* The credibility rating (1-5) is part of the answer when the question has one. It earns points but does not decide solving. */
    ratingRequired: function () { return puzzle.credibility.score > 0; },
    isOver: function () { return S.status !== 'playing'; },
    /* A category that was guessed and is wrong is ruled out. */
    ruledOut: function (id) { return S.guesses.some(function (g) { return g.c === id; }) && !isCorrect(id); },
    /* The score and where it came from. Tries and rating count once the puzzle is over; the final guess's rating is scored. */
    score: function () {
      var found = clueKeys.filter(function (k) { return S.found[k] !== undefined; }).length;
      var b = { start: points.start, time: -timePenalty(Math.floor(S.elapsed / 1000)), found: found, clueTotal: clueKeys.length, clues: cluePoints(found),
        tries: 0, rating: 0, off: null };
      if (game.isOver()) {
        b.tries = S.status === 'solved' ? points.tries[Math.min(S.guesses.length, points.tries.length) - 1] : points.outOfTries;
        if (game.ratingRequired()) b.off = Math.abs(S.guesses[S.guesses.length - 1].r - puzzle.credibility.score);
        b.rating = points.rating[Math.min(b.off || 0, points.rating.length - 1)];   // a question without a rating gets full marks
      }
      b.sum = b.start + b.time + b.clues + b.tries + b.rating;
      b.total = limit(b.sum);
      return b;
    },
    /* [second, score] steps from the start of this attempt to its final score. */
    scoreHistory: function () {
      var end = Math.floor(S.elapsed / 1000), times = [0, end], t;
      for (t = points.graceSec + points.stepSec; t < end; t += points.stepSec) times.push(t);
      var foundAt = clueKeys.filter(function (k) { return S.found[k] !== undefined; }).map(function (k) { return Math.floor(S.found[k] / 1000); });
      var out = times.concat(foundAt).sort(function (a, b) { return a - b; }).map(function (at) {
        var n = foundAt.filter(function (f) { return f <= at; }).length;
        return [at, limit(points.start - timePenalty(at) + cluePoints(n))];
      });
      out.push([end, game.score().total]);
      return out;
    },
    /* A search, for the activity graph (page visits and guesses are noted where they happen). */
    noteSearch: function () { if (!game.isOver()) noteActivity(); },
    left: function () { return cfg.maxGuesses - S.guesses.length; },
    select: function (id) {
      if (game.isOver() || game.ruledOut(id)) return;
      begin();
      S.selected = id; emit('select');
    },
    setRating: function (r) {
      r = Math.max(1, Math.min(5, Math.round(Number(r) || 3)));
      if (game.isOver() || r === S.rating) return;
      S.rating = r; emit('rating');
    },
    feedback: function (g) { return [isCorrect(g.c) ? 'Correct!' : 'Category: that doesn’t fit this article.']; },
    /* Submit a category and a credibility rating together. Investigation never calls this. Returns whether it was correct, or null if rejected. */
    submit: function (id, rating) {
      rating = game.ratingRequired() ? Math.max(1, Math.min(5, Math.round(Number(rating) || 0))) : 0;
      if (game.isOver() || !id || game.left() <= 0 || game.ruledOut(id)) return null;
      if (game.ratingRequired() && !rating) return null;
      var cat = C.categories.filter(function (c) { return c.id === id; })[0];
      if (!cat) return null;
      var g = { c: id, r: rating };
      begin();
      if (!S.guesses.length) S.firstGuessMs = S.elapsed;
      S.guesses.push(g);
      noteActivity();
      var correct = isCorrect(g.c);
      if (correct) S.status = 'solved';
      else if (game.left() <= 0) S.status = 'failed';
      S.selected = null;
      emit(correct ? 'solved' : (S.status === 'failed' ? 'failed' : 'wrong'));
      return { correct: correct };
    },
    markVisited: function (pageId) {
      pageId = String(pageId).replace(/#.*$/, '');
      if (S.visited.indexOf(pageId) === -1) S.visited.push(pageId);
      if (!game.isOver()) {                  // pages opened after the puzzle ends earn nothing
        var k = pageKey(pageId);
        if (clueKeys.indexOf(k) !== -1 && S.found[k] === undefined) S.found[k] = S.elapsed;
        noteActivity();
      }
      save();
    },
    categoryName: function (id) {
      var c = C.categories.filter(function (x) { return x.id === id; })[0];
      return c ? c.name : id;
    },
    fmtTime: function (ms) {
      var s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
      var p = function (n) { return (n < 10 ? '0' : '') + n; };
      return (h ? h + ':' + p(m) : m) + ':' + p(sec);
    },
    /* Spoiler-free: no category names, no explanation. */
    shareText: function () {
      // green = right category, red = wrong category
      var sq = S.guesses.map(function (g) { return isCorrect(g.c) ? '\u{1F7E9}' : '\u{1F7E5}'; });
      while (sq.length < cfg.maxGuesses) sq.push('⬜');
      var head = 'Credible ' + puzzle.date + ', ' + (S.status === 'solved' ? 'Solved' : 'Not solved');
      return head + '\n' + sq.join('') + ' ' + S.guesses.length + '/' + cfg.maxGuesses +
        '\nScore: ' + game.score().total + '/1000\n⏱ ' + game.fmtTime(S.elapsed);
    },
    reset: function () {
      blocked = true;
      try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
      location.reload();
    }
  };

  // Elapsed play time: counts only while the puzzle is unfinished and the tab is visible.
  var last = Date.now(), saveCounter = 0;
  setInterval(function () {
    var now = Date.now(), dt = now - last; last = now;
    if (S.status !== 'playing' || document.hidden) return;
    if (!S.started) {
      var help = S.windows.help;
      if (!help || (help.open && !help.min)) return;     // still reading the instructions
      begin();
      return;
    }
    S.elapsed += Math.min(dt, 2000);
    if (++saveCounter % 5 === 0) save();
    listeners.slice().forEach(function (fn) { fn('tick'); });
  }, 1000);
  window.addEventListener('beforeunload', save);

  C.state = { get: function () { return S; }, save: save, emit: emit, on: function (fn) { listeners.push(fn); } };
  C.game = game;
})(window.Credible);
