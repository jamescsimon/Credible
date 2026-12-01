/* Shows the instructions while the question is still loading, so there is something to read meanwhile.
   The window manager needs the question to start, so this is a stand-in that main.js swaps for the real window. */
(function (C) {
  var layer = document.getElementById('windows');
  var el = null, state = null;   // state: 'reading', or how the player dismissed it ('minimize' / 'close')

  /* Players who have already put the instructions away for this day just see the loading screen. */
  function returning() {
    try {
      var day = localStorage.getItem('credible:day:' + C.view) || C.view;   // a day without its own question plays an earlier one
      var s = JSON.parse(localStorage.getItem('credible:' + day + ':' + day));
      return !!(s && s.welcomed && !s.desktopPending);
    } catch (e) { return false; }
  }

  /* A window in the same place and style as the window manager's. */
  function frame(d, buttons) {
    var vw = window.innerWidth, vh = window.innerHeight - 30, size = { w: Math.min(d.w, vw - 12), h: Math.min(d.h, vh - 12) };
    var p = d.pos(vw, vh, size), w = document.createElement('div');
    w.className = 'win';
    w.setAttribute('role', 'dialog');
    w.setAttribute('aria-label', d.title);
    w.style.cssText = 'left:' + p.x + 'px;top:' + Math.max(0, p.y) + 'px;width:' + size.w + 'px;height:auto;z-index:10';
    w.innerHTML = '<div class="titlebar"><span class="t-icon"><span class="mini">' + C.icons.info + '</span></span><span class="t-text">' + d.title + '</span>' +
      (buttons ? '<button class="tb-btn tb-min" type="button" title="Minimize" aria-label="Minimize">&#8211;</button>' +
        '<button class="tb-btn tb-close" type="button" title="Close" aria-label="Close">&#10005;</button>' : '') +
      '</div><div class="winbody"></div>';
    layer.appendChild(w);
    return w;
  }
  function remove() { if (el) el.remove(); el = null; }

  /* Put the instructions away before the question has arrived: say what is being waited for. */
  function dismiss(how) {
    state = how;
    remove();
    var d = C.info.helpWindow;
    el = frame({ title: 'Please wait', w: 300, h: 90, pos: d.pos }, false);
    var body = el.querySelector('.winbody');
    body.className = 'winbody doc';
    body.setAttribute('role', 'status');
    body.textContent = 'Loading today’s question…';
  }

  C.intro = {
    show: function () {
      if (returning()) return;
      state = 'reading';
      el = frame(C.info.helpWindow, true);
      C.info.buildHelp(el.querySelector('.winbody'));
      el.querySelector('.tb-min').addEventListener('click', function () { dismiss('minimize'); });
      el.querySelector('.tb-close').addEventListener('click', function () { dismiss('close'); });
      el.querySelector('.titlebar').addEventListener('dblclick', function (e) { if (!e.target.closest('.tb-btn')) dismiss('minimize'); });
      document.getElementById('boot').hidden = true;
    },
    /* Remove the stand-in and report what the player did with it (null if it was never shown). */
    take: function () { remove(); return state; }
  };
})(window.Credible);
