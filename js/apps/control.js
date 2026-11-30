/* Control Panel: pick a category and a credibility rating (together they are one answer), guesses left and feedback. */
(function (C) {
  var root;
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

  function render() {
    var S = C.state.get(), over = C.game.isOver(), rated = C.game.ratingRequired();
    var pips = '';
    for (var i = 0; i < C.game.max; i++) {
      var g = S.guesses[i], cls = !g ? 'pip' : (C.game.isSolved(g) ? 'pip ok' : (C.game.isCorrect(g.c) ? 'pip part' : 'pip bad'));
      pips += '<span class="' + cls + '"></span>';
    }
    var tiles = C.categories.map(function (c) {
      var rejected = C.game.ruledOut(c.id), correct = S.status === 'solved' && C.game.isCorrect(c.id);
      var revealed = S.status === 'failed' && C.game.isCorrect(c.id);
      var cls = 'cp-tile' + (S.selected === c.id ? ' sel' : '') + (rejected ? ' rejected' : '') + (correct || revealed ? ' correct' : '');
      var off = over || rejected;
      return '<button type="button" class="' + cls + '" data-cat="' + c.id + '"' + (off ? ' disabled' : '') + ' aria-pressed="' + (S.selected === c.id) + '">' +
        '<span class="cp-ico">' + c.icon + '</span><span class="cp-txt"><b>' + esc(c.name) + '</b><span>' + esc(c.def) + '</span></span>' +
        (rejected ? '<span class="cp-mark">Ruled out</span>' : '') + (correct ? '<span class="cp-mark">Correct</span>' : '') + (revealed ? '<span class="cp-mark">Answer</span>' : '') + '</button>';
    }).join('');

    var history = S.guesses.map(function (g, i) {
      var cls = C.game.isSolved(g) ? 'ok' : (C.game.isCorrect(g.c) ? 'part' : 'bad');
      return '<div class="cp-box cp-guess ' + cls + '"' + (i === S.guesses.length - 1 ? ' role="status"' : '') + '><div class="cp-bh">Guess ' + (i + 1) + '</div><div class="cp-bb small">' +
        '<div><b>' + esc(C.game.categoryName(g.c)) + '</b>' + (rated && g.r ? '<br>Rated ' + g.r + ' / 5' : '') + '</div>' +
        C.game.feedback(g).map(function (line) { return '<div>' + esc(line) + '</div>'; }).join('') + '</div></div>';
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

    root.innerHTML =
      '<div class="cp-pane">' +
      '<div class="cp-box"><div class="cp-bh">Guesses remaining</div><div class="cp-bb"><div class="pips" aria-label="' + C.game.left() + ' of ' + C.game.max + ' guesses left">' + pips + '</div></div></div>' +
      history + '</div>' +
      '<div class="cp-main"><div class="cp-scroll"><h2>Pick a category</h2>' +
      '<div class="cp-grid">' + tiles + '</div>' + outOf + '</div>' + answer + '</div>';
    updateAnswer();
  }

  /* Cheap refresh of the slider number and button, so dragging the slider does not rebuild (and drop) the slider itself. */
  function updateAnswer() {
    var S = C.state.get(), over = C.game.isOver();
    var duplicate = !over && S.selected && C.game.duplicate(S.selected, C.game.ratingRequired() ? S.rating : 0);
    var btn = root.querySelector('[data-act=submit]'), input = root.querySelector('#cp-r');
    btn.disabled = over || !S.selected || !!duplicate;
    btn.textContent = over ? 'Puzzle complete' : (duplicate ? 'Already guessed' : 'Submit answer');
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
