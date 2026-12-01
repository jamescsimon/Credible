/* Window manager: focus/z-order, drag, resize, minimize, close, reopen, keep-on-screen. */
(function (C) {
  var TASKBAR = 30, KEEP = 110; // px of a window that must stay reachable
  var defs = {}, els = {}, z = 10, activeId = null;
  var layer = document.getElementById('windows');
  var tasks = document.getElementById('tasks');

  function vw() { return window.innerWidth; }
  function vh() { return window.innerHeight - TASKBAR; }
  function ws(id) { var S = C.state.get(); return S.windows[id] || (S.windows[id] = {}); }

  /* The size the player chose (resizable windows only), else the default; never larger than the screen. */
  function size(d) {
    var s = d.resizable ? ws(d.id) : {};
    return { w: s.w ? Math.min(s.w, vw()) : Math.min(d.w, vw() - 12), h: s.h ? Math.min(s.h, vh()) : Math.min(d.h, vh() - 12) };
  }
  function clamp(id) {
    var el = els[id], s = ws(id), d = size(defs[id]);
    var w = el.offsetWidth || d.w;
    s.x = Math.max(KEEP - w, Math.min(vw() - KEEP, s.x));
    s.y = Math.max(0, Math.min(vh() - 28, s.y));
    el.style.left = s.x + 'px'; el.style.top = s.y + 'px';
  }

  function define(d) {
    defs[d.id] = d;
    var s = ws(d.id);
    var sz = size(d);
    if (typeof s.open === 'undefined') s.open = !!d.open;
    if (typeof s.min === 'undefined') s.min = false;
    if (typeof s.x === 'undefined') {
      var p = typeof d.pos === 'function' ? d.pos(vw(), vh(), sz) : { x: 40, y: 40 };
      s.x = p.x; s.y = p.y;
    }

    var el = document.createElement('div');
    el.className = 'win' + (d.widget ? ' widget' : '');
    el.id = 'win-' + d.id;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', d.title);
    el.style.width = sz.w + 'px';
    el.style.height = d.autoHeight ? 'auto' : sz.h + 'px';
    el.innerHTML =
      '<div class="titlebar"><span class="t-icon">' + (d.icon || '') + '</span><span class="t-text"></span>' +
      '<button class="tb-btn tb-min" type="button" title="Minimize" aria-label="Minimize">&#8211;</button>' +
      '<button class="tb-btn tb-close" type="button" title="Close" aria-label="Close">&#10005;</button></div>' +
      '<div class="winbody"></div>';
    el.querySelector('.t-text').textContent = d.title;
    layer.appendChild(el);
    els[d.id] = el;

    // Taskbar button
    var tb = document.createElement('button');
    tb.type = 'button'; tb.className = 'task-btn'; tb.id = 'task-' + d.id;
    tb.innerHTML = '<span class="t-icon">' + (d.icon || '') + '</span><span class="t-label"></span>';
    tb.querySelector('.t-label').textContent = d.title;
    tb.addEventListener('click', function () {
      var st = ws(d.id);
      if (st.min) open(d.id);
      else if (activeId === d.id) minimize(d.id);
      else focus(d.id);
    });
    tasks.appendChild(tb);

    el.addEventListener('pointerdown', function () { if (activeId !== d.id) focus(d.id); });
    el.querySelector('.tb-min').addEventListener('click', function () { minimize(d.id); });
    el.querySelector('.tb-close').addEventListener('click', function () { close(d.id); });
    el.querySelector('.titlebar').addEventListener('dblclick', function (e) {
      if (!e.target.closest('.tb-btn')) minimize(d.id);
    });
    drag(d.id);
    if (d.resizable) resizers(d.id);

    d.build(el.querySelector('.winbody'), el);
    clamp(d.id);
    render(d.id);
  }

  /* Follow the pointer from a press on `handle` until release, reporting the distance moved. Embedded pages stop taking
     the pointer meanwhile, so a fast movement over a frame is not lost to it. */
  function track(id, handle, e, onMove) {
    var el = els[id], sx = e.clientX, sy = e.clientY;
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    el.classList.add('dragging'); layer.classList.add('busy');
    function move(ev) { onMove(ev.clientX - sx, ev.clientY - sy); }
    function up() {
      handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', up);
      handle.removeEventListener('lostpointercapture', up);
      el.classList.remove('dragging'); layer.classList.remove('busy'); C.state.save();
    }
    handle.addEventListener('pointermove', move); handle.addEventListener('pointerup', up);
    handle.addEventListener('lostpointercapture', up);   // also covers a cancelled pointer
  }

  function drag(id) {
    var bar = els[id].querySelector('.titlebar');
    bar.addEventListener('pointerdown', function (e) {
      if (e.target.closest('.tb-btn') || e.button !== 0) return;
      var s = ws(id), ox = s.x, oy = s.y;
      track(id, bar, e, function (dx, dy) { s.x = ox + dx; s.y = oy + dy; clamp(id); });
    });
  }

  /* Handles on all four edges and corners; the letters say which sides a handle moves. */
  function resizers(id) {
    var el = els[id], d = defs[id];
    ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].forEach(function (dir) {
      var h = document.createElement('div');
      h.className = 'rs rs-' + dir;
      h.setAttribute('aria-hidden', 'true');
      el.appendChild(h);
      h.addEventListener('pointerdown', function (e) {
        if (e.button !== 0) return;
        var s = ws(id), ox = s.x, oy = s.y, ow = el.offsetWidth, oh = el.offsetHeight;
        // `room` is how far this side can grow before leaving the screen
        function fit(v, min, room, screen) { return Math.max(Math.min(min, screen), Math.min(v, Math.max(room, min), screen)); }
        track(id, h, e, function (dx, dy) {
          if (/[ew]/.test(dir)) {
            var west = dir.indexOf('w') !== -1;
            s.w = fit(west ? ow - dx : ow + dx, d.minW || 150, Math.max(ow, west ? ox + ow : vw() - ox), vw());
            if (west) s.x = ox + ow - s.w;
            el.style.width = s.w + 'px';
          }
          if (/[ns]/.test(dir)) {
            var north = dir.indexOf('n') !== -1;
            s.h = fit(north ? oh - dy : oh + dy, d.minH || 100, Math.max(oh, north ? oy + oh : vh() - oy), vh());
            if (north) s.y = oy + oh - s.h;
            el.style.height = s.h + 'px';
          }
          clamp(id);
        });
      });
    });
  }

  function render(id) {
    var s = ws(id), el = els[id], tb = document.getElementById('task-' + id);
    var shown = s.open && !s.min;
    el.style.display = shown ? '' : 'none';
    tb.style.display = s.open ? '' : 'none';
    tb.classList.toggle('active', shown && activeId === id);
    el.classList.toggle('inactive', activeId !== id);
  }
  function renderAll() { Object.keys(defs).forEach(render); }

  function focus(id) {
    var s = ws(id);
    if (!s.open || s.min) return;
    activeId = id; els[id].style.zIndex = ++z;
    renderAll();
  }
  function open(id, quiet) {
    var s = ws(id), was = s.open && !s.min;
    s.open = true; s.min = false;
    clamp(id); render(id); focus(id);
    if (!was && !quiet) C.sound.play('open');
    if (defs[id].onOpen) defs[id].onOpen();
    C.state.save();
  }
  function minimize(id) {
    ws(id).min = true;
    if (activeId === id) activeId = null;
    renderAll(); C.state.save();
    // focus the top-most remaining window
    var top = null, tz = -1;
    Object.keys(els).forEach(function (k) {
      var st = ws(k);
      if (st.open && !st.min && +els[k].style.zIndex > tz) { tz = +els[k].style.zIndex; top = k; }
    });
    if (top) focus(top);
    if (defs[id].onDismiss) defs[id].onDismiss();
  }
  function close(id) {
    var s = ws(id); s.open = false; s.min = false;
    if (activeId === id) activeId = null;
    renderAll(); C.state.save();
    if (defs[id].onDismiss) defs[id].onDismiss();
  }
  function setTitle(id, t) {
    els[id].querySelector('.t-text').textContent = t;
    document.getElementById('task-' + id).querySelector('.t-label').textContent = t;
  }

  window.addEventListener('resize', function () {
    Object.keys(els).forEach(function (id) {
      var d = size(defs[id]); els[id].style.width = d.w + 'px';
      if (!defs[id].autoHeight) els[id].style.height = d.h + 'px';
      clamp(id);
    });
  });

  C.wm = {
    define: define, open: open, close: close, minimize: minimize, focus: focus, setTitle: setTitle,
    isOpen: function (id) { var s = ws(id); return !!(s.open && !s.min); },
    el: function (id) { return els[id]; },
    reflow: function () { Object.keys(els).forEach(clamp); },
    initialFocus: function () {
      var top = null, tz = -1, i = 0;
      Object.keys(defs).forEach(function (k) { var st = ws(k); i++; if (st.open && !st.min && i >= tz) { tz = i; top = k; } });
      if (top) focus(top); else renderAll();
    }
  };
})(window.Credible);
