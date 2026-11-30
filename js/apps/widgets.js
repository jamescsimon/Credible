/* Desktop widgets: Alarm Clock (elapsed play time) and Media Player (sound settings). */
(function (C) {
  function buildTimer(body) {
    body.classList.add('clk');
    body.innerHTML = '<div class="clk-face"><div class="clk-led" id="clk-led">0:00</div><div class="clk-cap">time played</div></div>';
    var led = body.querySelector('#clk-led');
    function upd() { led.textContent = C.game.fmtTime(C.state.get().elapsed); }
    C.state.on(function (w) { if (w !== 'browse') upd(); });
    upd();
  }

  function svg(d) { return '<svg viewBox="0 0 16 16" aria-hidden="true">' + d + '</svg>'; }
  var SPEAKER = '<path d="M2 6h3l4-3.5v11L5 10H2z"/>';
  var ICON = {
    play: svg('<path d="M4.5 2.5 13.5 8l-9 5.5z"/>'),
    pause: svg('<path d="M3.5 3h3.2v10H3.5zm5.8 0h3.2v10H9.3z"/>'),
    sound: svg(SPEAKER + '<path class="ln" d="M11 5.5q2 2.5 0 5M13 3.8q3.2 4.2 0 8.4"/>'),
    muted: svg(SPEAKER + '<path class="ln" d="m10.8 5.8 4 4.4m0-4.4-4 4.4"/>')
  };

  /* Spectrum bars driven by the song itself: each bar is one frequency band (bass on the left, treble on the
     right), with a peak cap that hangs and then falls. */
  function visualizer(canvas, music) {
    var BARS = 24, LOW = 40, HIGH = 14000;
    var AC = window.AudioContext || window.webkitAudioContext;
    var still = window.matchMedia('(prefers-reduced-motion: reduce)');
    var g = canvas.getContext('2d');
    var audio = null, analyser = null, data = null, frame = 0;
    var level = new Array(BARS).fill(0), peak = new Array(BARS).fill(0), hold = new Array(BARS).fill(0);

    function connect() {
      // On file:// pages the browser silences audio routed through an analyser, so leave the music alone there.
      if (!AC || location.protocol === 'file:') return;
      audio = audio || new AC();
      // Route the music only once the context is running; a suspended one would swallow the sound.
      audio.resume().then(function () {
        if (analyser) return;
        analyser = audio.createAnalyser();
        analyser.fftSize = 2048; analyser.smoothingTimeConstant = 0.7;
        analyser.minDecibels = -85; analyser.maxDecibels = -15;
        data = new Uint8Array(analyser.frequencyBinCount);
        audio.createMediaElementSource(music).connect(analyser);
        analyser.connect(audio.destination);
        wake();
      }).catch(function () { /* no visualizer; the music still plays */ });
    }
    /* Loudness (0 to 1) of bar i. Bands are spaced logarithmically, the way pitch is heard. */
    function band(i) {
      var hz = audio.sampleRate / analyser.fftSize;
      var from = Math.floor(LOW * Math.pow(HIGH / LOW, i / BARS) / hz);
      var to = Math.max(from + 1, Math.floor(LOW * Math.pow(HIGH / LOW, (i + 1) / BARS) / hz));
      var max = 0;
      for (var k = from; k < to; k++) max = Math.max(max, data[k]);
      return Math.pow(max / 255, 1.6) * (0.85 + 0.4 * i / BARS); // lift the naturally quieter treble
    }
    function draw() {
      var r = window.devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w) return; // window is minimized or closed
      if (canvas.width !== Math.round(w * r)) { canvas.width = Math.round(w * r); canvas.height = Math.round(h * r); }
      g.setTransform(r, 0, 0, r, 0, 0);
      g.clearRect(0, 0, w, h);
      var base = h - 8, gap = 2, bw = (w - gap * (BARS - 1)) / BARS;
      var fill = g.createLinearGradient(0, 0, 0, base);
      fill.addColorStop(0, '#f4ff9a'); fill.addColorStop(0.35, '#7dff6a'); fill.addColorStop(1, '#00b7d8');
      for (var i = 0; i < BARS; i++) {
        var x = i * (bw + gap), bh = Math.max(2, level[i] * (base - 3));
        g.fillStyle = fill; g.fillRect(x, base - bh, bw, bh);
        g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x, base - bh, bw / 2, bh); // glassy left half
        g.globalAlpha = 0.22; g.fillStyle = '#35d6e8'; g.fillRect(x, base + 1, bw, Math.min(7, bh * 0.35)); g.globalAlpha = 1; // reflection
        if (peak[i] > 0.02) { g.fillStyle = '#fff'; g.fillRect(x, base - peak[i] * (base - 3) - 3, bw, 2); }
      }
    }
    function tick() {
      var live = analyser && !music.paused, moving = false;
      if (live) analyser.getByteFrequencyData(data);
      for (var i = 0; i < BARS; i++) {
        var v = live ? Math.min(1, band(i)) : 0;
        level[i] = Math.max(v, level[i] - 0.045);
        if (level[i] >= peak[i]) { peak[i] = level[i]; hold[i] = 24; }
        else if (hold[i] > 0) hold[i]--;
        else peak[i] = Math.max(0, peak[i] - 0.016);
        if (level[i] > 0 || peak[i] > 0) moving = true;
      }
      draw();
      frame = live || moving ? requestAnimationFrame(tick) : 0;
    }
    function wake() { if (!frame && !still.matches) frame = requestAnimationFrame(tick); }
    music.addEventListener('play', wake);
    requestAnimationFrame(draw); // flat bars until the music starts
    return { connect: connect };
  }

  function buildMedia(body) {
    body.classList.add('mp');
    body.innerHTML =
      '<div class="mp-screen"><div class="mp-title">dream OS <span>by alyzea</span></div><canvas class="mp-viz" aria-hidden="true"></canvas></div>' +
      '<div class="mp-ctl"><button type="button" class="mp-btn mp-play" data-m="play" aria-pressed="false" title="Play / pause music"></button>' +
      '<button type="button" class="mp-btn" data-m="mute" aria-pressed="false" title="Mute sounds"></button>' +
      '<label class="mp-vol">Volume <input type="range" min="0" max="100" step="5" aria-label="Volume"></label></div>';
    var mute = body.querySelector('[data-m=mute]'), vol = body.querySelector('input'), playBtn = body.querySelector('[data-m=play]');
    var music = new Audio('images/alyzea%20-%20dream%20OS.mp3');
    music.loop = true; music.preload = 'none';
    var viz = visualizer(body.querySelector('.mp-viz'), music);
    function startMusic() {
      var s = C.state.get().sound;
      if (s.music === false) return;
      viz.connect();
      music.play().then(function () { upd(); }, function () { /* needs a user gesture first */ });
    }
    function upd() {
      var s = C.state.get().sound;
      music.volume = s.volume; music.muted = !!s.muted;
      var playing = !music.paused;
      playBtn.innerHTML = playing ? ICON.pause : ICON.play; playBtn.setAttribute('aria-pressed', String(playing));
      mute.innerHTML = s.muted ? ICON.muted : ICON.sound; mute.setAttribute('aria-pressed', String(!!s.muted));
      vol.value = Math.round(s.volume * 100);
      vol.style.setProperty('--fill', vol.value + '%');
      var tray = document.getElementById('tray-sound'); if (tray) tray.innerHTML = s.muted ? '&#128263;' : '&#128266;';
    }
    body.addEventListener('click', function (e) {
      var b = e.target.closest('[data-m]'); if (!b) return;
      var s = C.state.get().sound;
      var k = b.getAttribute('data-m');
      if (k === 'mute') { s.muted = !s.muted; C.state.emit('sound'); }
      else if (music.paused) { s.music = true; C.state.save(); startMusic(); }
      else { s.music = false; music.pause(); upd(); C.state.save(); }
    });
    vol.addEventListener('input', function () { C.state.get().sound.volume = vol.value / 100; C.state.emit('sound'); });
    vol.addEventListener('change', function () { C.sound.play('click'); });
    C.state.on(function (w) { if (w === 'sound') upd(); });
    music.addEventListener('pause', upd); music.addEventListener('play', upd);
    // Browsers block autoplay: begin on the first click/key anywhere unless the player paused it.
    function first(e) { if (e && e.target.closest && e.target.closest('[data-m=play]')) return; document.removeEventListener('pointerdown', first); document.removeEventListener('keydown', first); startMusic(); }
    document.addEventListener('pointerdown', first); document.addEventListener('keydown', first);
    upd();
  }
  C.widgets = { buildTimer: buildTimer, buildMedia: buildMedia };
})(window.Credible);
