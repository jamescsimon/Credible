/**
 * Credible: Google Apps Script for the question spreadsheet.
 * Deploy: Extensions > Apps Script > paste this > Deploy > New deployment > Web app
 *         (Execute as: Me, Who has access: Anyone) > copy the /exec URL into data/config.js as sheetUrl.
 * After changing this file: Deploy > Manage deployments > edit > Version: New version > Deploy (the URL stays the same).
 *
 * Tab "questions": one row per question (see data/questions.csv). Headers are found by name:
 *   Original Source | Information Distorders? | Reasoning | Credibility (1-5) | Reasoning | Supporting Clue ...
 *   and, at the right, the averages below (QUESTION_STATS), added automatically and calculated from the "users" tab.
 * Tab "users" (created automatically): one row per player per puzzle (USER_COLUMNS). Players are random IDs.
 * Tab "analytics" (created if missing), calculated from the other two:
 *   - a row per information disorder (column A) under a header row containing "players_started";
 *   - under the "Do people get better scores..." title, how scores change with practice. Columns A-J below that title are
 *     rewritten every time, so keep notes elsewhere.
 *
 * doGet  ?date=YYYY-MM-DD&start=YYYY-MM-DD -> {table: [header, that day's row], dates: [every playable date]}. Other days'
 *        answers and the users tab are never sent. A "Date Playable" column makes a question playable from that date: the
 *        row dated that day (else the latest earlier one) is used, and a day before the first date returns {error, firstDate}.
 *        After the last date the questions loop: the day after it gets the first question, then the second, and so on. No rows are
 *        added to the sheet, so statistics stay with the one row per question. Add a row with a later date to end the looping early.
 *        Without a date column, questions are used one per day in row order starting on `start`, then repeat.
 * doPost one player's record for one puzzle -> adds or updates that player's row, then recalculates the question's averages
 *        and the analytics tab.
 *        Sending the same record again changes nothing, and only the first finished attempt counts.
 */
var TAB = 'questions';
var USERS = 'users';
var MAX_GUESSES = 3;          // keep in step with data/config.js
var MAX_SECONDS = 6 * 3600;   // ignore absurd times (a tab left open overnight)
var USER_COLUMNS = ['player_id', 'puzzle_date', 'source', 'outcome', 'guess_count', 'guess_log', 'first_guess_sec', 'play_time_sec',
  'visits', 'pages_viewed', 'clues_found', 'searches', 'first_visit', 'last_visit',
  // finished players only: score = start + tries + rating + clues + time, kept between 0 and 1000
  'score', 'score_start', 'score_tries', 'score_rating', 'score_clues', 'score_time', 'final_rating', 'rating_off', 'clue_total'];
var QUESTION_STATS = ['players_completed', 'players_solved', 'avg_guesses', 'avg_time_sec',
  'players_started', 'first_try_solved', 'avg_first_guess_sec', 'avg_visits', 'avg_pages_viewed', 'avg_clues_found', 'avg_searches',
  'avg_score', 'avg_score_tries', 'avg_score_rating', 'avg_score_clues', 'avg_score_time', 'avg_rating_off'];

var ANALYTICS = 'analytics';
var ANALYTICS_COLUMNS = ['players_completed', 'players_solved', 'avg_guesses', 'avg_time_sec', 'players_started', 'first_try_solved',
  'avg_first_guess_sec', 'avg_visits', 'avg_pages_viewed', 'avg_clues_found', 'avg_searches', 'questions', 'players_failed', 'failed_rate',
  'players_unfinished', 'unfinished_rate', 'avg_score', 'avg_score_tries', 'avg_score_rating', 'avg_score_clues', 'avg_score_time', 'avg_rating_off'];
// one entry per row of the disorder table: its label, then the spellings accepted (compared without case, spaces or punctuation)
var DISORDERS = [
  ['Satire or Parody', 'satire', 'satireorparody'], ['False Connection', 'falseconnection'], ['Misleading Content', 'misleading', 'misleadingcontent'],
  ['False Context', 'falsecontext'], ['Imposter Content', 'imposter', 'impostercontent'], ['Manipulated Content', 'manipulated', 'manipulatedcontent'],
  ['Fabricated Content', 'fabricated', 'fabricatedcontent'], ['None', 'none', 'noinformationdisorderidentified']
];
var LEARNING_TITLE = 'Do people get better scores the more they play the game?';
var LEARNING_WIDTH = 10;

function doGet(e) {
  try {
    var date = String((e && e.parameter && e.parameter.date) || '');
    var start = String((e && e.parameter && e.parameter.start) || date);
    var t = readTable_(), head = t.head, rows = t.rows;
    var iSrc = idx_(head, isSource_);
    var iDate = idx_(head, function (h) { return h.indexOf('date') === 0; });
    rows = rows.filter(function (r) { return String(r[iSrc]).trim() !== ''; });
    if (!rows.length) return reply_({ error: 'no questions' });
    var row, dates = [];
    if (iDate >= 0 && rows.some(function (r) { return r[iDate] !== ''; })) {
      var dated = rows.filter(function (r) { return r[iDate] !== ''; }).sort(function (a, b) { return a[iDate] < b[iDate] ? -1 : 1; });
      dates = dated.map(function (r) { return r[iDate]; });
      row = dated.filter(function (r) { return r[iDate] === date; })[0] || dated.filter(function (r) { return r[iDate] <= date; }).pop();
      if (!row) return reply_({ error: 'no question is playable yet', firstDate: dated[0][iDate] });
      // Past the last date the questions start over from the first, one a day. The copy is dated with the day being played, so
      // a repeat counts as a new puzzle (its own saved progress and play record) instead of looking like the first time.
      var last = dated[dated.length - 1][iDate];
      if (date > last) {
        var k = dayNumber_(date) - dayNumber_(last) - 1;
        row = dated[k % dated.length].slice();
        row[iDate] = date;
      }
    } else {
      var n = rows.length, i = (dayNumber_(date) - dayNumber_(start)) % n;
      row = rows[(i + n) % n];
    }
    return reply_({ table: [head].concat([row]), dates: dates });
  } catch (err) {
    return reply_({ error: String(err) });
  }
}

function doPost(e) {
  var rec;
  try { rec = clean_(JSON.parse(e.postData.contents)); } catch (err) { rec = null; }
  // "permanent" tells the game not to retry a record that can never be accepted
  if (!rec) return reply_({ ok: false, permanent: true, error: 'bad input' });
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);                       // two players finishing at once must not overwrite each other
    var questions = sheet_(TAB, false);
    if (findQuestion_(questions, rec.source) < 0) return reply_({ ok: false, permanent: true, error: 'question not found' });
    var users = sheet_(USERS, true);
    saveUser_(users, rec);
    updateQuestion_(questions, users, rec.source);
    // the play is already saved: a problem on the analytics tab must not make the game send it again
    try { updateAnalytics_(questions, users); } catch (err) { console.warn('analytics: ' + err); }
    return reply_({ ok: true });
  } catch (err) {
    return reply_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

/** Adds a "Credible" menu, for after updating this script or editing or deleting rows in the users tab by hand. */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Credible').addItem('Recalculate averages', 'recalculateAll').addToUi();
}
function recalculateAll() {
  var questions = sheet_(TAB, false), users = sheet_(USERS, true);
  columns_(users, users.getDataRange().getValues()[0], USER_COLUMNS);   // show new columns without waiting for a player
  var v = questions.getDataRange().getValues(), iSrc = idx_(v[0], isSource_);
  for (var r = 1; r < v.length; r++) { var s = String(v[r][iSrc]).trim(); if (s) updateQuestion_(questions, users, s); }
  updateAnalytics_(questions, users);
}

/* ---------- users tab ---------- */
/** Checks and tidies what arrived. Anyone can post to a web app, so nothing is trusted. */
function clean_(d) {
  var id = String(d.player_id || ''), date = String(d.puzzle_date || ''), source = String(d.source || '').trim();
  var outcome = String(d.outcome || '');
  if (!/^[A-Za-z0-9-]{8,64}$/.test(id) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !source || source.length > 4000) return null;
  if (['solved', 'failed', 'unfinished'].indexOf(outcome) < 0) return null;
  var num = function (v, max) { var n = Math.round(Number(v)); return isFinite(n) && n > 0 ? Math.min(n, max) : 0; };
  var stamp = function (v) { v = String(v || ''); return /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(v) ? v : new Date().toISOString(); };
  var guesses = num(d.guess_count, MAX_GUESSES);
  if (outcome !== 'unfinished' && !guesses) return null;
  // score parts stay blank until finished (and for older copies of the game), so averages only count real values
  var part = function (v, min, max) {
    if (outcome === 'unfinished' || v === '' || v === null || v === undefined) return '';
    var n = Math.round(Number(v));
    return isFinite(n) ? Math.max(min, Math.min(max, n)) : '';
  };
  return {
    player_id: id, puzzle_date: date, source: source, outcome: outcome, guess_count: guesses,
    guess_log: String(d.guess_log || '').slice(0, 500),
    first_guess_sec: guesses && d.first_guess_sec !== '' ? num(d.first_guess_sec, MAX_SECONDS) : '',
    play_time_sec: num(d.play_time_sec, MAX_SECONDS), visits: Math.max(1, num(d.visits, 10000)),
    pages_viewed: num(d.pages_viewed, 500), clues_found: num(d.clues_found, 100), searches: num(d.searches, 500),
    first_visit: stamp(d.first_visit), last_visit: stamp(d.last_visit),
    score: part(d.score, 0, 1000), score_start: part(d.score_start, 0, 1000), score_tries: part(d.score_tries, -1000, 1000),
    score_rating: part(d.score_rating, -1000, 1000), score_clues: part(d.score_clues, 0, 1000), score_time: part(d.score_time, -100000, 0),
    final_rating: part(d.final_rating, 1, 5), rating_off: part(d.rating_off, 0, 4),
    clue_total: d.clue_total === undefined ? '' : num(d.clue_total, 100)
  };
}

function saveUser_(sh, rec) {
  var v = sh.getDataRange().getValues(), head = columns_(sh, v[0], USER_COLUMNS);
  var col = function (n) { return head.indexOf(n); };
  var row = -1;
  for (var r = 1; r < v.length; r++) {
    if (text_(v[r][col('player_id')]) === rec.player_id && day_(v[r][col('puzzle_date')]) === rec.puzzle_date &&
        plain_(v[r][col('source')]) === rec.source) { row = r; break; }
  }
  var write = USER_COLUMNS;
  if (row >= 0) {
    var old = function (n) { return v[row][col(n)]; };
    var finished = text_(old('outcome')) !== 'unfinished';
    var stale = rec.outcome === 'unfinished' && (rec.guess_count < Number(old('guess_count')) || rec.play_time_sec < Number(old('play_time_sec')));
    rec.visits = Math.max(rec.visits, Number(old('visits')) || 0);
    // a finished attempt is never replaced; an older or restarted one only counts as another visit
    write = finished || stale ? ['visits', 'last_visit'] : USER_COLUMNS.filter(function (n) { return n !== 'first_visit'; });
  } else row = v.length;
  if (row >= sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 100);   // a new tab only has 1000 rows
  write.forEach(function (n) { set_(sh, row, col(n), safe_(rec[n])); });
}

/* ---------- averages on the questions tab ---------- */
function updateQuestion_(questions, users, source) {
  var row = findQuestion_(questions, source);
  if (row < 0) return;
  var u = users.getDataRange().getValues(), uh = lower_(u[0]);
  var mine = u.slice(1).filter(function (r) { return plain_(r[uh.indexOf('source')]) === source; });
  var stats = stats_(mine, uh, 0);
  var head = columns_(questions, questions.getDataRange().getValues()[0], QUESTION_STATS);
  QUESTION_STATS.forEach(function (n) { set_(questions, row, head.indexOf(n), stats[n]); });
}

/** Statistics for a set of users rows. `none` is shown for average guesses and time when nobody has finished. */
function stats_(mine, uh, none) {
  var done = mine.filter(finished_(uh));
  var solved = done.filter(function (r) { return text_(r[uh.indexOf('outcome')]) === 'solved'; });
  var avg = function (rows, name, empty) {
    var vals = rows.map(function (r) { return r[uh.indexOf(name)]; }).filter(function (x) { return x !== '' && x !== null && x !== undefined; });
    return vals.length ? round_(mean_(vals)) : empty;
  };
  return {
    // finished players only
    players_completed: done.length, players_solved: solved.length, avg_guesses: avg(done, 'guess_count', none), avg_time_sec: avg(done, 'play_time_sec', none),
    // everyone who started
    players_started: mine.length,
    first_try_solved: solved.filter(function (r) { return Number(r[uh.indexOf('guess_count')]) === 1; }).length,
    avg_first_guess_sec: avg(mine, 'first_guess_sec', ''), avg_visits: avg(mine, 'visits', ''),
    avg_pages_viewed: avg(mine, 'pages_viewed', ''), avg_clues_found: avg(mine, 'clues_found', ''), avg_searches: avg(mine, 'searches', ''),
    // finished players with a recorded score
    avg_score: avg(done, 'score', ''), avg_score_tries: avg(done, 'score_tries', ''), avg_score_rating: avg(done, 'score_rating', ''),
    avg_score_clues: avg(done, 'score_clues', ''), avg_score_time: avg(done, 'score_time', ''), avg_rating_off: avg(done, 'rating_off', '')
  };
}
function finished_(uh) {
  return function (r) { var o = text_(r[uh.indexOf('outcome')]); return o === 'solved' || o === 'failed'; };
}

/* ---------- analytics tab ---------- */
function updateAnalytics_(questions, users) {
  var layout = analyticsSheet_();
  var u = users.getDataRange().getValues(), uh = lower_(u[0]);
  var plays = u.slice(1).filter(function (r) { return text_(r[uh.indexOf('player_id')]) !== ''; });
  compareDisorders_(layout, questions.getDataRange().getValues(), plays, uh);
  learning_(layout, plays, uh);
}

/** Finds the tab and its two sections, laying them out if the tab is new or empty. Row numbers count from 0. */
function analyticsSheet_() {
  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName(ANALYTICS) || ss.getSheetByName('Analytics') || ss.insertSheet(ANALYTICS);
  var v = sh.getDataRange().getValues();
  if (v.every(function (r) { return r.join('') === ''; })) {
    set_(sh, 0, 0, 'How different information disorders are harder to identify than others?');
    set_(sh, 1, 0, 'disorder');
    columns_(sh, ['disorder'], ANALYTICS_COLUMNS, 2);
    DISORDERS.forEach(function (d, i) { set_(sh, i + 2, 0, d[0]); });
    set_(sh, 13, 0, LEARNING_TITLE);
    v = sh.getDataRange().getValues();
  }
  var head = -1, title = -1;
  v.forEach(function (r, i) {
    if (head < 0 && lower_(r).indexOf('players_started') >= 0) head = i;
    if (title < 0 && key_(r[0]).indexOf('dopeoplegetbetterscores') === 0) title = i;
  });
  if (head < 0) throw new Error('The "' + ANALYTICS + '" tab needs a header row containing "players_started".');
  if (title < 0) {
    title = Math.max(sh.getLastRow() + 1, head + DISORDERS.length + 2);
    rows_(sh, title + 1);
    set_(sh, title, 0, LEARNING_TITLE);
  }
  return { sheet: sh, head: head, title: title };
}

/** Which disorders are harder: the question statistics pooled over every play of the questions listing that disorder, so each
    question counts in proportion to the number of players who tried it. A question listing several counts under each. */
function compareDisorders_(layout, q, plays, uh) {
  var sh = layout.sheet, v = sh.getDataRange().getValues();
  var head = columns_(sh, v[layout.head], ANALYTICS_COLUMNS, layout.head + 1);
  var iSrc = idx_(q[0], isSource_);
  var iDis = idx_(q[0], function (h) { return h.indexOf('information') === 0 || h.indexOf('disorder') >= 0 || h.indexOf('distorder') >= 0; });
  if (iSrc < 0 || iDis < 0) throw new Error('The questions tab needs "Original Source" and "Information Distorders?" columns.');
  var end = layout.title > layout.head ? Math.min(layout.title, v.length) : v.length;
  var listed = function (d) {
    return q.slice(1).filter(function (row) {
      return String(row[iDis]).split(/[,;\n]/).some(function (x) { return d.indexOf(key_(x), 1) > 0; });
    }).map(function (row) { return String(row[iSrc]).trim(); }).filter(String);
  };
  for (var r = layout.head + 1; r < end; r++) {
    var d = disorder_(v[r][0]);
    if (!d) continue;
    var sources = listed(d);
    var s = stats_(plays.filter(function (p) { return sources.indexOf(plain_(p[uh.indexOf('source')])) >= 0; }), uh, '');
    s.questions = sources.length;
    s.players_failed = s.players_completed - s.players_solved;
    s.failed_rate = s.players_completed ? round_(s.players_failed / s.players_completed) : '';
    s.players_unfinished = s.players_started - s.players_completed;
    s.unfinished_rate = s.players_started ? round_(s.players_unfinished / s.players_started) : '';
    setRow_(sh, r, head, ANALYTICS_COLUMNS, s);
    ['failed_rate', 'unfinished_rate'].forEach(function (n) { sh.getRange(r + 1, head.indexOf(n) + 1).setNumberFormat('0%'); });
  }
}
function disorder_(label) {
  var k = key_(label);
  return k ? DISORDERS.filter(function (d) { return d.indexOf(k, 1) > 0; })[0] : null;
}

/** Does practice help: score against the number of puzzles that player had finished before (ordered by first visit,
    not puzzle date, because the calendar lets people play days in any order). */
function learning_(layout, plays, uh) {
  var col = function (n) { return uh.indexOf(n); };
  var done = plays.filter(finished_(uh)).map(function (r) {
    var raw = col('score') < 0 ? '' : r[col('score')];
    return { player: text_(r[col('player_id')]), source: plain_(r[col('source')]), when: time_(r[col('first_visit')]),
      score: raw === '' || raw === null || raw === undefined ? null : Number(raw) };
  }).sort(function (a, b) { return a.when - b.when; });
  var count = {};
  done.forEach(function (d) { var k = 'p:' + d.player; d.prior = count[k] || 0; count[k] = d.prior + 1; });
  var scored = done.filter(function (d) { return d.score !== null && isFinite(d.score); });

  // each score against the average of the OTHER players on the same question, so harder or easier questions even out
  var all = {}, own = {};
  var add = function (map, k, x) { var t = map[k] || (map[k] = { n: 0, sum: 0 }); t.n++; t.sum += x; };
  scored.forEach(function (d) { add(all, d.source, d.score); add(own, d.player + ' ' + d.source, d.score); });
  scored.forEach(function (d) {
    var a = all[d.source], o = own[d.player + ' ' + d.source];
    d.vs = a.n > o.n ? d.score - (a.sum - o.sum) / (a.n - o.n) : null;
  });

  var points = function (field) {
    return scored.filter(function (d) { return d[field] !== null; }).map(function (d) { return { g: d.player, x: d.prior, y: d[field] }; });
  };
  var pooled = fit_(points('score'), false);
  var fits = [['All finished scores', pooled], ['Same player over time', fit_(points('score'), true)],
    ['Same player over time, compared with others on the same question', fit_(points('vs'), true)]];
  var show = function (x) { return x === '' ? '' : round_(x); };

  var out = [
    ['predicted score = at_first_puzzle + points_per_extra_puzzle x puzzles finished before'],
    ['comparison', 'points_per_extra_puzzle', 'low_95', 'high_95', 'at_first_puzzle', 'r', 'r_squared', 'scores_used', 'players', 'verdict']
  ].concat(fits.map(function (f) {
    var m = f[1];
    return [f[0], show(m.slope), show(m.low), show(m.high), show(m.start), show(m.r), m.r === '' ? '' : round_(m.r * m.r), m.n, m.players, m.verdict];
  }));
  out.push([], ['puzzles_finished_before', 'scores_used', 'players', 'avg_score', 'avg_vs_others', 'predicted_score']);
  var steps = {};
  scored.forEach(function (d) { (steps[d.prior] || (steps[d.prior] = [])).push(d); });
  Object.keys(steps).map(Number).sort(function (a, b) { return a - b; }).forEach(function (n) {
    var g = steps[n], vs = g.map(function (d) { return d.vs; }).filter(function (x) { return x !== null; });
    out.push([n, g.length, distinct_(g.map(function (d) { return d.player; })), round_(mean_(g.map(function (d) { return d.score; }))),
      vs.length ? round_(mean_(vs)) : '', pooled.slope === '' ? '' : round_(pooled.start + pooled.slope * n)]);
  });
  out.forEach(function (r) { while (r.length < LEARNING_WIDTH) r.push(''); });

  var sh = layout.sheet, first = layout.title + 2;                       // sheet row just under the title
  rows_(sh, first + out.length - 1);
  while (sh.getMaxColumns() < LEARNING_WIDTH) sh.insertColumnAfter(sh.getMaxColumns());
  var last = sh.getLastRow();
  if (last >= first) sh.getRange(first, 1, last - first + 1, LEARNING_WIDTH).clearContent();
  sh.getRange(first, 1, out.length, LEARNING_WIDTH).setValues(out);
}

/** Least-squares line y = start + slope * x with a 95% range for the slope. With `within`, each player is compared only with
    themselves (their own averages are subtracted first), so keener or stronger players staying longer cannot create a trend. */
function fit_(points, within) {
  var groups = {};
  points.forEach(function (p) { var k = within ? 'p:' + p.g : 'all'; (groups[k] || (groups[k] = [])).push(p); });
  var used = [], means = 0, sxx = 0, sxy = 0, syy = 0;
  var x = function (p) { return p.x; }, y = function (p) { return p.y; };
  Object.keys(groups).forEach(function (k) {
    var g = groups[k];
    if (within && g.length < 2) return;                                  // one puzzle shows no change
    var mx = mean_(g.map(x)), my = mean_(g.map(y));
    g.forEach(function (p) { sxx += (p.x - mx) * (p.x - mx); sxy += (p.x - mx) * (p.y - my); syy += (p.y - my) * (p.y - my); used.push(p); });
    means++;
  });
  var out = { slope: '', low: '', high: '', start: '', r: '', n: used.length,
    players: distinct_(used.map(function (p) { return p.g; })), verdict: 'not enough data' };
  if (!(sxx > 0)) return out;
  var b = sxy / sxx, df = used.length - means - 1;
  out.slope = b;
  out.start = mean_(used.map(y)) - b * mean_(used.map(x));
  if (syy > 0) out.r = sxy / Math.sqrt(sxx * syy);
  if (df >= 3) {
    var half = t95_(df) * Math.sqrt(Math.max(0, syy - b * sxy) / df / sxx);
    out.low = b - half; out.high = b + half;
    out.verdict = out.low > 0 ? 'positive: scores rise with practice' : (out.high < 0 ? 'negative: scores fall with practice' : 'no clear relationship yet');
  }
  return out;
}
/** Two-sided 95% critical value of Student's t. */
function t95_(df) {
  var t = [12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.16, 2.145, 2.131,
    2.12, 2.11, 2.101, 2.093, 2.086, 2.08, 2.074, 2.069, 2.064, 2.06, 2.056, 2.052, 2.048, 2.045, 2.042];
  return df <= t.length ? t[df - 1] : 1.96 + 2.4 / df;
}

function findQuestion_(sh, source) {
  var v = sh.getDataRange().getValues(), iSrc = idx_(v[0], isSource_);
  for (var r = 1; r < v.length; r++) { if (String(v[r][iSrc]).trim() === source) return r; }
  return -1;
}

/* ---------- helpers ---------- */
function sheet_(name, create) {
  var ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName(name);
  if (!sh && create) { sh = ss.insertSheet(name); columns_(sh, [], USER_COLUMNS); sh.setFrozenRows(1); }
  if (!sh) throw new Error('No tab named "' + name + '".');
  return sh;
}
/** Adds any missing columns at the right of the header row (row 1 unless given); returns the lower-case headers. */
function columns_(sh, headRow, names, rowNumber) {
  var head = lower_(headRow);
  while (head.length && head[head.length - 1] === '') head.pop();
  names.forEach(function (n) {
    if (head.indexOf(n) >= 0) return;
    if (head.length >= sh.getMaxColumns()) sh.insertColumnAfter(sh.getMaxColumns());   // writing past the grid is an error
    sh.getRange(rowNumber || 1, head.length + 1).setValue(n); head.push(n);
  });
  return head;
}
/** The questions tab as text: {head, rows}. Dates become YYYY-MM-DD. */
function readTable_() {
  var v = sheet_(TAB, false).getDataRange().getValues();
  var rawHead = v.shift().map(function (h) { return String(h).trim(); });
  var rows = v.filter(function (r) { return r.join('') !== ''; }).map(function (r) { return r.map(day_); });
  return { head: rawHead, rows: rows };
}
function day_(c) { return c instanceof Date ? Utilities.formatDate(c, SpreadsheetApp.getActive().getSpreadsheetTimeZone(), 'yyyy-MM-dd') : String(c); }
function text_(c) { return String(c).trim(); }
/** Text starting like a formula is stored with a leading apostrophe so the sheet never runs it. */
function safe_(x) { return typeof x === 'string' && /^[=+\-@\t\r]/.test(x) ? "'" + x : x; }
function plain_(c) { return String(c).replace(/^'/, '').trim(); }
function lower_(row) { return row.map(function (h) { return String(h).trim().toLowerCase(); }); }
function isSource_(h) { return h === 'original source' || h === 'source'; }
function idx_(head, pred) { for (var i = 0; i < head.length; i++) { if (pred(String(head[i]).trim().toLowerCase())) return i; } return -1; }
function dayNumber_(iso) { var p = String(iso).split('-'); return Math.floor(Date.UTC(+p[0], +p[1] - 1, +p[2]) / 864e5); }
/** Writes the named values into one row, one call for each run of neighbouring columns (many single writes are slow). */
function setRow_(sh, rowIdx, head, names, values) {
  var cells = names.map(function (n) { return { c: head.indexOf(n), v: values[n] }; }).sort(function (a, b) { return a.c - b.c; });
  for (var i = 0, j; i < cells.length; i = j) {
    for (j = i + 1; j < cells.length && cells[j].c === cells[j - 1].c + 1; j++);
    sh.getRange(rowIdx + 1, cells[i].c + 1, 1, j - i).setValues([cells.slice(i, j).map(function (x) { return x.v; })]);
  }
}
function rows_(sh, needed) { if (needed > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), needed - sh.getMaxRows()); }
function key_(s) { return String(s).toLowerCase().replace(/[^a-z0-9]/g, ''); }
function time_(c) { return c instanceof Date ? c.getTime() : Date.parse(String(c)) || 0; }
function mean_(a) { return a.reduce(function (s, x) { return s + (Number(x) || 0); }, 0) / a.length; }
function distinct_(a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }).length; }
function set_(sh, rowIdx, colIdx, v) { sh.getRange(rowIdx + 1, colIdx + 1).setValue(v); }
function round_(x) { return Math.round(x * 100) / 100; }
function reply_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
