/* Control Panel: pick a category and a credibility rating (together they are one answer), guesses left and feedback. */
(function (C) {
  var root;
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var ICON_DIR = 'images/disorder-icons/';   // one <category id>.png each (see README)

  /* Explorer-style menu bar and toolbar. Scenery only: nothing in it is clickable. */
  function art(inner) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + inner + '</svg>'; }
  function ball(fill, path) { return art('<circle cx="12" cy="12" r="10.5" fill="' + fill + '" stroke="#fff"/><path d="' + path + '" fill="none" stroke="#fff" stroke-width="3"/>'); }
  function tool(icon, label, cls) { return '<span class="cp-tool' + (cls ? ' ' + cls : '') + '">' + icon + (label ? '<span>' + label + '</span>' : '') + '</span>'; }
  var folder = '<path d="M2 6h7l2 2h10v12H2z" fill="#f4cf5a" stroke="#a8842a"/>';
  var flag = art('<path d="M3 6q4-3 8 0v5q-4-3-8 0z" fill="#e8542c"/><path d="M13 6.5q4 3 8 0v5q-4 3-8 0z" fill="#6cb52d"/>' +
    '<path d="M3 13q4-3 8 0v5q-4-3-8 0z" fill="#2f77d8"/><path d="M13 13.5q4 3 8 0v5q-4 3-8 0z" fill="#f6b916"/>');
  var CHROME =
    '<div class="cp-menu" aria-hidden="true"><span>File</span><span>Edit</span><span>View</span><span>Favorites</span><span>Tools</span><span>Help</span><i class="cp-flag">' + flag + '</i></div>' +
    '<div class="cp-tools" aria-hidden="true">' +
    tool(ball('#3c9b34', 'M18 12H7M12 6.5L6.5 12l5.5 5.5'), 'Back', 'drop') +
    tool(ball('#b9b9ae', 'M6 12h11M12 6.5l5.5 5.5-5.5 5.5'), '', 'drop off') +
    tool(art(folder + '<path d="M12 18v-9M7.5 12.5L12 8l4.5 4.5" fill="none" stroke="#2f8f2a" stroke-width="3"/>')) +
    '<i class="cp-sep"></i>' +
    tool(art('<circle cx="10" cy="10" r="7" fill="#cfe8ff" stroke="#6a7f96" stroke-width="2"/><path d="M15 15l7 7" stroke="#b9822e" stroke-width="4"/>'), 'Search') +
    tool(art(folder + '<path d="M2 20l3-9h18l-2 9z" fill="#ffe28a" stroke="#a8842a"/>'), 'Folders') +
    '<i class="cp-sep"></i>' +
    tool(art('<rect x="2" y="4" width="20" height="16" fill="#fff" stroke="#7a7a6e"/><path d="M5 8h3v3H5zM11 8h3v3h-3zM17 8h2v3h-2zM5 14h3v3H5zM11 14h3v3h-3zM17 14h2v3h-2z" fill="#4a6ea8"/>'), '', 'drop') +
    '</div>';
  var TASK_ICON = '<svg class="cp-bico" viewBox="0 0 32 32" aria-hidden="true"><path d="M3 5l19-3 4 23-19 4z" fill="#e9f0fc" stroke="#33518f" stroke-width="1.5"/><path d="M8 15l5 6L28 5" fill="none" stroke="#c9341f" stroke-width="4"/></svg>';
  /* A task-pane box. The round chevron is decoration, as in the rest of the chrome. */
  function box(head, body, cls, attrs) {
    return '<div class="cp-box ' + cls + '"' + (attrs || '') + '><div class="cp-bh">' + head + '<i class="cp-chev" aria-hidden="true"></i></div><div class="cp-bb">' + body + '</div></div>';
  }

  function render() {
    var S = C.state.get(), over = C.game.isOver(), rated = C.game.ratingRequired();
    var pips = '';
    for (var i = 0; i < C.game.max; i++) {
      var g = S.guesses[i], cls = !g ? 'pip' : (C.game.isCorrect(g.c) ? 'pip ok' : 'pip bad');
      pips += '<span class="' + cls + '"></span>';
    }
    var tiles = C.categories.map(function (c) {
      var rejected = C.game.ruledOut(c.id), correct = S.status === 'solved' && C.game.isCorrect(c.id);
      var revealed = S.status === 'failed' && C.game.isCorrect(c.id);
      var cls = 'cp-tile' + (S.selected === c.id ? ' sel' : '') + (rejected ? ' rejected' : '') + (correct || revealed ? ' correct' : '');
      var off = over || rejected;
      return '<button type="button" class="' + cls + '" data-cat="' + c.id + '"' + (off ? ' disabled' : '') + ' aria-pressed="' + (S.selected === c.id) + '">' +
        '<img class="cp-ico" src="' + ICON_DIR + c.id + '.png" alt="" width="44" height="44" draggable="false"><span class="cp-txt"><b>' + esc(c.name) + '</b><span>' + esc(c.def) + '</span></span>' +
        (rejected ? '<span class="cp-mark">Ruled out</span>' : '') + (correct ? '<span class="cp-mark">Correct</span>' : '') + (revealed ? '<span class="cp-mark">Answer</span>' : '') + '</button>';
    }).join('');

    var history = S.guesses.map(function (g, i) {
      var cls = C.game.isCorrect(g.c) ? 'ok' : 'bad';
      return box('Guess ' + (i + 1),
        '<div><b>' + esc(C.game.categoryName(g.c)) + '</b>' + (rated && g.r ? '<br>Rated ' + g.r + ' / 5' : '') + '</div>' +
        C.game.feedback(g).map(function (line) { return '<div>' + esc(line) + '</div>'; }).join(''),
        'cp-guess ' + cls, i === S.guesses.length - 1 ? ' role="status"' : '');
    }).join('');

    var outOf = S.status === 'failed' ? '<div class="cp-fb bad">Out of guesses. The answer is revealed in the results.</div>' : '';

    var slider = '';
    if (rated) {
      slider = '<div class="cp-slider"><input id="cp-r" type="range" min="1" max="5" step="1" value="' + S.rating + '"' + (over ? ' disabled' : '') + '>' +
        '<span class="cp-knob" aria-hidden="true"></span></div>';
    }
    var answer = '<div class="cp-rate">' +
      (rated ? '<label for="cp-r"><b>Credibility rating</b> <span class="muted small">1 = not credible, 5 = very credible</span></label>' : '') +
      '<div class="cp-rr">' + slider + '<button type="button" class="xp-btn" data-act="submit"></button></div></div>';

    var old = root.querySelector('.cp-scroll'), top = old ? old.scrollTop : 0;
    root.innerHTML = CHROME +
      '<div class="cp-body"><div class="cp-pane">' +
      box(TASK_ICON + 'Control Panel', '<div>Guesses remaining</div><div class="pips" aria-label="' + C.game.left() + ' of ' + C.game.max + ' guesses left">' + pips + '</div>', 'cp-first') +
      history + '</div>' +
      '<div class="cp-main"><div class="cp-scroll"><h2>Pick a category</h2>' +
      '<div class="cp-grid">' + tiles + '</div>' + outOf + '</div>' + answer + '</div></div>';
    root.querySelector('.cp-scroll').scrollTop = top;   // picking a category must not jump back to the top
    updateAnswer();
  }

  /* Cheap refresh of the slider number and button, so dragging the slider does not rebuild (and drop) the slider itself. */
  function updateAnswer() {
    var S = C.state.get(), over = C.game.isOver();
    var btn = root.querySelector('[data-act=submit]'), input = root.querySelector('#cp-r');
    btn.disabled = over || !S.selected;
    btn.textContent = over ? 'Puzzle complete' : 'Submit answer';
    if (!input) return;
    input.setAttribute('aria-valuetext', S.rating + ' out of 5');
    input.parentNode.style.setProperty('--p', (S.rating - 1) / 4);
    root.querySelector('.cp-knob').textContent = S.rating;
  }

  function build(body) {
    body.classList.add('cp'); root = body;
    body.addEventListener('click', function (e) {
      var t = e.target.closest('[data-cat]'), a = e.target.closest('[data-act]');
      if (t && !t.disabled) { C.sound.play('click'); C.game.select(t.getAttribute('data-cat')); return; }
      if (!a) return;
      e.preventDefault();
      if (a.getAttribute('data-act') === 'submit') {
        var S = C.state.get(), res = C.game.submit(S.selected, S.rating);
        if (res) C.sound.play(res.correct ? 'right' : 'wrong');
      }
    });
    body.addEventListener('input', function (e) { if (e.target.id === 'cp-r') C.game.setRating(e.target.value); });
    C.state.on(function (what) {
      if (what === 'rating') updateAnswer();
      else if (what !== 'tick' && what !== 'browse') render();
    });
    render();
  }
  C.controlPanel = { build: build };
})(window.Credible);
