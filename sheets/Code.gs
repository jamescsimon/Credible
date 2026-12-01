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
 *
 * doGet  ?date=YYYY-MM-DD&start=YYYY-MM-DD -> {table: [header, that day's row], dates: [every playable date]}. Other days'
 *        answers and the users tab are never sent. A "Date Playable" column makes a question playable from that date: the
 *        row dated that day (else the latest earlier one) is used, and a day before the first date returns {error, firstDate}.
 *        Without a date column, questions are used one per day in row order starting on `start`, then repeat.
 * doPost one player's record for one puzzle -> adds or updates that player's row, then recalculates the question's averages.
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
  var done = mine.filter(function (r) { var o = text_(r[uh.indexOf('outcome')]); return o === 'solved' || o === 'failed'; });
  var solved = done.filter(function (r) { return text_(r[uh.indexOf('outcome')]) === 'solved'; });
  var avg = function (rows, name, empty) {
    var vals = rows.map(function (r) { return r[uh.indexOf(name)]; }).filter(function (x) { return x !== '' && x !== null && x !== undefined; });
    return vals.length ? round_(vals.reduce(function (a, x) { return a + (Number(x) || 0); }, 0) / vals.length) : empty;
  };
  var stats = {
    // finished players only
    players_completed: done.length, players_solved: solved.length, avg_guesses: avg(done, 'guess_count', 0), avg_time_sec: avg(done, 'play_time_sec', 0),
    // everyone who started
    players_started: mine.length,
    first_try_solved: solved.filter(function (r) { return Number(r[uh.indexOf('guess_count')]) === 1; }).length,
    avg_first_guess_sec: avg(mine, 'first_guess_sec', ''), avg_visits: avg(mine, 'visits', ''),
    avg_pages_viewed: avg(mine, 'pages_viewed', ''), avg_clues_found: avg(mine, 'clues_found', ''), avg_searches: avg(mine, 'searches', ''),
    // finished players with a recorded score
    avg_score: avg(done, 'score', ''), avg_score_tries: avg(done, 'score_tries', ''), avg_score_rating: avg(done, 'score_rating', ''),
    avg_score_clues: avg(done, 'score_clues', ''), avg_score_time: avg(done, 'score_time', ''), avg_rating_off: avg(done, 'rating_off', '')
  };
  var head = columns_(questions, questions.getDataRange().getValues()[0], QUESTION_STATS);
  QUESTION_STATS.forEach(function (n) { set_(questions, row, head.indexOf(n), stats[n]); });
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
/** Adds any missing columns at the right; returns the lower-case headers. */
function columns_(sh, headRow, names) {
  var head = lower_(headRow);
  while (head.length && head[head.length - 1] === '') head.pop();
  names.forEach(function (n) {
    if (head.indexOf(n) >= 0) return;
    if (head.length >= sh.getMaxColumns()) sh.insertColumnAfter(sh.getMaxColumns());   // writing past the grid is an error
    sh.getRange(1, head.length + 1).setValue(n); head.push(n);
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
function set_(sh, rowIdx, colIdx, v) { sh.getRange(rowIdx + 1, colIdx + 1).setValue(v); }
function round_(x) { return Math.round(x * 100) / 100; }
function reply_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
