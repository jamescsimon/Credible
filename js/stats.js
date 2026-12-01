/* Anonymous play data for the student research project, sent to the Google Sheet (Apps Script web app).
   One record per player per puzzle, re-sent as the player progresses; the sheet updates that player's row, so a repeat
   never counts twice. Collected: a random ID, the question, results, times and counts. Never collected: names, accounts,
   typed search words or the addresses of pages visited. Nothing is sent when the player has turned it off (Start menu >
   Your Data), before the instructions are dismissed, or when config.sheetUrl is empty. */
(function (C) {
  var cfg = C.config, P = C.puzzle;
  var ID_KEY = 'credible_player_id', OFF_KEY = 'credible_tracking_off', BOX_KEY = 'credible_outbox';
  var MINE = 'credible:telemetry:' + P.date + ':' + P.sourceText;   // survives "Reset demo"
  var counted = false, busy = {}, lastSent = '';

  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* ignore */ } }
  function json(k) { try { return JSON.parse(get(k)) || {}; } catch (e) { return {}; } }

  function enabled() { return get(OFF_KEY) !== '1'; }
  function playerId() {
    var id = get(ID_KEY);
    if (!id) {
      id = window.crypto && crypto.randomUUID ? crypto.randomUUID()
        : 'p-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);   // randomUUID needs https or localhost
      set(ID_KEY, id);
    }
    return id;
  }

  /* How this player is doing on this puzzle right now. */
  function performance() {
    var S = C.state.get(), key = C.game.pageKey, article = key(P.source), pages = {};
    ((S.browser && S.browser.log) || []).forEach(function (h) { if (h.k === 'visit' && key(h.v) !== article) pages[key(h.v)] = 1; });
    var score = C.game.score(), over = C.game.isOver(), last = S.guesses[S.guesses.length - 1];
    var done = function (v) { return over ? v : ''; };      // the score is only settled once the puzzle is over
    return {
      outcome: S.status === 'playing' ? 'unfinished' : S.status,
      guess_count: S.guesses.length,
      guess_log: S.guesses.map(function (g) {
        var result = C.game.isCorrect(g.c) ? 'right' : 'wrong';
        return C.game.categoryName(g.c) + (g.r ? ' ' + g.r + '/5' : '') + ' ' + result;
      }).join('; '),
      first_guess_sec: S.firstGuessMs === null || S.firstGuessMs === undefined ? '' : Math.round(S.firstGuessMs / 1000),
      play_time_sec: Math.round(S.elapsed / 1000),
      pages_viewed: Object.keys(pages).length,
      clues_found: score.found,
      searches: S.searches || 0,
      // the score and what went into it (see config.scoring)
      score: done(score.total), score_start: done(score.start), score_tries: done(score.tries), score_rating: done(score.rating),
      score_clues: done(score.clues), score_time: done(score.time),
      final_rating: done(last && last.r ? last.r : ''), rating_off: done(score.off === null ? '' : score.off),
      clue_total: score.clueTotal
    };
  }

  function snapshot() {
    var mine = json(MINE), now = new Date().toISOString();
    if (!counted) { counted = true; mine.visits = (mine.visits || 0) + 1; mine.first = mine.first || now; }
    var perf = mine.final || performance();               // the first finished attempt is the one that counts
    if (!mine.final && C.game.isOver()) mine.final = perf;
    set(MINE, JSON.stringify(mine));
    return Object.assign({ player_id: playerId(), puzzle_date: P.date, source: P.sourceText, visits: mine.visits, first_visit: mine.first, last_visit: now }, perf);
  }

  function active() { return !!cfg.sheetUrl && enabled() && !!C.state.get().started; }

  /* Queue the latest snapshot, then try to send everything waiting. */
  function record() {
    if (!active()) return;
    var box = json(BOX_KEY), snap = snapshot();
    box[P.date + '|' + P.sourceText] = snap;
    set(BOX_KEY, JSON.stringify(box));
    lastSent = JSON.stringify(performance());
    flush();
  }

  /* A record stays queued until the sheet confirms it, so a failed upload is retried later. */
  function flush() {
    if (!cfg.sheetUrl || !enabled()) return;
    var box = json(BOX_KEY);
    Object.keys(box).forEach(function (k) {
      if (busy[k]) return;
      busy[k] = true;
      var body = JSON.stringify(box[k]), again = false;
      var done = function () { busy[k] = false; if (again) flush(); };
      // text/plain keeps this a "simple" request: Apps Script web apps do not answer CORS preflights.
      fetch(cfg.sheetUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: body, keepalive: true })
        .then(function (r) { return r.json(); })
        .then(function (d) {
          if (!d.ok && !d.permanent) return;               // the sheet had a passing problem: keep it
          var now = json(BOX_KEY);
          if (!now[k]) return;
          if (JSON.stringify(now[k]) === body) { delete now[k]; set(BOX_KEY, JSON.stringify(now)); }
          else again = true;                               // it changed while sending
        })
        .then(done, done);
    });
  }

  function setEnabled(on) {
    set(OFF_KEY, on ? null : '1');
    if (on) record(); else set(BOX_KEY, null);             // drop anything not yet sent
  }

  C.state.on(function (what) { if (what === 'started' || what === 'wrong' || what === 'solved' || what === 'failed') record(); });
  setInterval(function () { if (active() && JSON.stringify(performance()) !== lastSent) record(); }, 60000);
  document.addEventListener('visibilitychange', function () { if (document.hidden) record(); });
  window.addEventListener('pagehide', record);
  window.addEventListener('online', flush);
  // once every app has loaded: count this visit and retry anything still waiting
  setTimeout(function () { record(); flush(); }, 1500);
  C.stats = { enabled: enabled, setEnabled: setEnabled, record: record, flush: flush };
})(window.Credible);
