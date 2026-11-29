/* Station practice: written-answer stations in the format of the lab final.
   Data in stations.js (window.STATIONS, window.STATION_SETS). State in localStorage under bio40c_st_. */
(function () {
  'use strict';
  var ST = window.STATIONS, SETS = window.STATION_SETS, NS = 'bio40c_st_';
  var KIND = { id: 'Identify', explain: 'Explain', compare: 'Compare', interpret: 'Interpret results', graph: 'Graph', trace: 'Trace the path' };
  var COLORS = ['#4da3ff', '#ff7a59', '#3ddc84', '#c792ea', '#ffb340', '#ff5b8a', '#7fd1c7'];
  var STATION_SECONDS = 15 * 60;

  function load(k, d) { try { var v = localStorage.getItem(NS + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(NS + k, JSON.stringify(v)); } catch (e) { /* private mode */ } }
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function show(v) { ['s-start', 's-station', 's-res'].forEach(function (x) { $(x).hidden = x !== v; }); window.scrollTo(0, 0); }
  function byId(id) { for (var i = 0; i < ST.length; i++) if (ST[i].id === id) return ST[i]; return null; }
  function inSet(key) { return ST.filter(function (s) { return key === 'all' || s.set === key; }); }
  function total(s) { return s.tasks.reduce(function (n, t) { return n + t.pts.length; }, 0); }

  var best = load('best', {});          // station id -> {got, of}
  var answers = load('answers', {});    // station id -> [text per task]
  var selSet = load('set', SETS[0].key);
  var timed = load('timed', true) !== false;
  // saved state can be stale (a set that no longer exists) or damaged; never let it break the page
  function plain(o) { return o && typeof o === 'object' && !Array.isArray(o); }
  if (!plain(best)) best = {};
  if (!plain(answers)) answers = {};
  if (selSet !== 'all' && !SETS.some(function (s) { return s.key === selSet; })) selSet = SETS[0].key;
  var run = null;                       // {ids, i, ticks:{id:[[bool]]}, revealed:{id:true}}
  var timer = null, left = 0;

  /* ---------- start ---------- */
  function pct(b) { return b && b.of ? Math.round(100 * b.got / b.of) : null; }
  function renderStart() {
    var chips = $('set-chips'); chips.innerHTML = '';
    SETS.concat([{ key: 'all', name: 'Everything', note: 'Every station from all sets, lab by lab. Finish all of these at 100% and you have covered every worksheet item.' }]).forEach(function (s) {
      var b = el('button', selSet === s.key ? 'on' : '', s.name);
      b.appendChild(el('span', 'n', String(inSet(s.key).length)));
      b.onclick = function () { selSet = s.key; save('set', selSet); renderStart(); };
      chips.appendChild(b);
      if (selSet === s.key) $('set-note').textContent = s.note;
    });
    var list = $('st-list'); list.innerHTML = '';
    var items = inSet(selSet);
    if (selSet === 'all') items = items.slice().sort(function (a, b) { return a.order - b.order; });
    items.forEach(function (s, i) {
      var row = el('button', 'st-row');
      row.appendChild(el('span', 'st-num', String(i + 1)));
      var mid = el('span', 'st-mid');
      mid.appendChild(el('span', 'st-title', s.title));
      mid.appendChild(el('span', 'st-lab', s.lab + ' · ' + s.tasks.length + ' tasks'));
      row.appendChild(mid);
      var p = pct(best[s.id]);
      row.appendChild(el('span', 'st-pct ' + (p == null ? '' : p === 100 ? 'ok' : p >= 70 ? 'mid' : 'bad'), p == null ? '—' : p + '%'));
      row.onclick = function () { begin([s.id]); };
      list.appendChild(row);
    });
    $('timed').checked = timed;
    $('st-begin').textContent = 'Start: ' + items.length + ' stations' + (timed ? ' × 15 minutes' : '');
    $('st-begin').onclick = function () { begin(items.map(function (s) { return s.id; })); };
  }
  $('timed').onchange = function () { timed = this.checked; save('timed', timed); renderStart(); };

  /* ---------- running a station ---------- */
  function begin(ids) { if (!ids.length) return; run = { ids: ids, i: 0, ticks: {}, revealed: {} }; showStation(); }
  function fmt(s) { var m = Math.floor(Math.abs(s) / 60), x = Math.abs(s) % 60; return (s < 0 ? '+' : '') + m + ':' + (x < 10 ? '0' : '') + x; }
  function tick() {
    left--; var t = $('st-timer');
    t.textContent = left >= 0 ? fmt(left) : 'Time — rotate  ' + fmt(left);
    t.className = 'st-timer' + (left < 0 ? ' over' : left <= 120 ? ' low' : '');
  }
  function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }

  function table(tb) {
    var wrap = el('div', 'st-tablewrap'), t = el('table', 'st-table');
    if (tb.cap) t.appendChild(el('caption', null, tb.cap));
    var tr = el('tr'); tb.head.forEach(function (h) { tr.appendChild(el('th', null, String(h))); }); t.appendChild(tr);
    tb.rows.forEach(function (r) { var x = el('tr'); r.forEach(function (c, i) { x.appendChild(el(i ? 'td' : 'th', null, String(c))); }); t.appendChild(x); });
    wrap.appendChild(t); return wrap;
  }

  function svg(tag, attrs, text) {
    var e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text; return e;
  }
  function graph(g) {
    var W = 640, H = 400, L = 62, R = 16, T = 40, B = 92, pw = W - L - R, ph = H - T - B;
    var s = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, 'class': 'st-graph', role: 'img', 'aria-label': g.title });
    function y(v) { return T + ph - (v - g.ymin) / (g.ymax - g.ymin) * ph; }
    s.appendChild(svg('text', { x: W / 2, y: 20, 'text-anchor': 'middle', 'class': 'gt' }, g.title));
    for (var v = g.ymin; v <= g.ymax + 1e-9; v += g.ystep) {
      s.appendChild(svg('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), 'class': v === 0 && g.ymin < 0 ? 'gz' : 'gg' }));
      s.appendChild(svg('text', { x: L - 8, y: y(v) + 4, 'text-anchor': 'end', 'class': 'ga' }, String(Math.round(v * 10) / 10)));
    }
    s.appendChild(svg('line', { x1: L, x2: L, y1: T, y2: T + ph, 'class': 'gx' }));
    s.appendChild(svg('line', { x1: L, x2: W - R, y1: T + ph, y2: T + ph, 'class': 'gx' }));
    s.appendChild(svg('text', { x: L + pw / 2, y: T + ph + 36, 'text-anchor': 'middle', 'class': 'gl' }, g.xl));
    s.appendChild(svg('text', { x: 16, y: T + ph / 2, 'text-anchor': 'middle', 'class': 'gl', transform: 'rotate(-90 16 ' + (T + ph / 2) + ')' }, g.yl));
    if (g.type === 'bar') {
      var gw = pw / g.xs.length, bw = gw * 0.8 / g.series.length;
      g.xs.forEach(function (name, i) {
        s.appendChild(svg('text', { x: L + gw * i + gw / 2, y: T + ph + 16, 'text-anchor': 'middle', 'class': 'ga' }, name));
        g.series.forEach(function (ser, j) {
          var val = ser[1][i], top = y(val);
          s.appendChild(svg('rect', { x: L + gw * i + gw * 0.1 + bw * j, y: top, width: bw - 2, height: T + ph - top, fill: COLORS[j] }));
        });
      });
    } else {
      var x0 = g.xs[0], x1 = g.xs[g.xs.length - 1];
      var x = function (v) { return L + (v - x0) / (x1 - x0) * pw; };
      g.xs.forEach(function (v) { s.appendChild(svg('text', { x: x(v), y: T + ph + 16, 'text-anchor': 'middle', 'class': 'ga' }, String(v))); });
      g.series.forEach(function (ser, j) {
        var pts = ser[1].map(function (v, i) { return x(g.xs[i]) + ',' + y(v); }).join(' ');
        s.appendChild(svg('polyline', { points: pts, fill: 'none', stroke: COLORS[j % COLORS.length], 'stroke-width': 2.5 }));
        ser[1].forEach(function (v, i) { s.appendChild(svg('circle', { cx: x(g.xs[i]), cy: y(v), r: 3.5, fill: COLORS[j % COLORS.length] })); });
      });
    }
    var lx = L, ly = H - 30;
    g.series.forEach(function (ser, j) {
      var w = 22 + ser[0].length * 7.2 + 14;
      if (lx + w > W - R) { lx = L; ly += 18; }
      s.appendChild(svg('rect', { x: lx, y: ly - 9, width: 14, height: 10, fill: COLORS[j % COLORS.length] }));
      s.appendChild(svg('text', { x: lx + 19, y: ly, 'class': 'ga' }, ser[0]));
      lx += w;
    });
    return s;
  }

  function showStation() {
    stopTimer();
    var s = byId(run.ids[run.i]), revealed = !!run.revealed[s.id];
    if (!Array.isArray(answers[s.id])) answers[s.id] = [];
    if (!run.ticks[s.id]) run.ticks[s.id] = s.tasks.map(function (t) { return t.pts.map(function () { return false; }); });
    $('st-head').textContent = 'Station ' + (run.i + 1) + ' of ' + run.ids.length;
    $('st-labtag').textContent = s.lab;
    $('st-name').textContent = s.title;
    $('st-setup').textContent = 'At this station: ' + s.setup;
    $('st-bar').style.width = (100 * run.i / run.ids.length) + '%';
    var box = $('st-tasks'); box.innerHTML = '';
    s.tasks.forEach(function (t, ti) {
      var c = el('div', 'card st-task');
      var h = el('div', 'st-taskhead'); h.appendChild(el('span', 'st-q', String(ti + 1))); h.appendChild(el('span', 'tag', KIND[t.k] || t.k)); c.appendChild(h);
      c.appendChild(el('p', 'st-prompt', t.q));
      if (t.img) {
        var a = el('a', 'st-img'); a.href = 'img/' + t.img; a.target = '_blank'; a.rel = 'noopener';
        var im = el('img'); im.src = 'img/' + t.img; im.alt = 'Image for task ' + (ti + 1); im.loading = 'lazy'; a.appendChild(im); c.appendChild(a);
        c.appendChild(el('div', 'hint', 'Tap the image to open it full size.'));
      }
      if (t.table) c.appendChild(table(t.table));
      if (t.k === 'graph') c.appendChild(el('div', 'st-paper', 'Draw this graph on paper, as you will in the exam. Then check it against the model.'));
      var ta = el('textarea', 'st-answer'); ta.rows = t.k === 'graph' ? 2 : 5;
      ta.placeholder = t.k === 'graph' ? 'Optional notes (what goes on each axis, the type of graph…)' : 'Write your answer as you would on the exam sheet…';
      ta.value = answers[s.id][ti] || ''; ta.disabled = revealed;
      ta.oninput = function () { answers[s.id][ti] = ta.value; save('answers', answers); };
      c.appendChild(ta);
      if (revealed) {
        var m = el('div', 'st-model'); m.appendChild(el('div', 'label', 'Model answer')); m.appendChild(el('p', null, t.a));
        if (t.graph) m.appendChild(graph(t.graph));
        m.appendChild(el('div', 'label', 'Tick each point your answer included'));
        t.pts.forEach(function (p, pi) {
          var lab = el('label', 'st-pt'), cb = el('input'); cb.type = 'checkbox'; cb.checked = run.ticks[s.id][ti][pi];
          cb.onchange = function () { run.ticks[s.id][ti][pi] = cb.checked; score(s); };
          lab.appendChild(cb); lab.appendChild(el('span', null, p)); m.appendChild(lab);
        });
        c.appendChild(m);
      }
      box.appendChild(c);
    });
    $('st-check').hidden = revealed; $('st-next').hidden = !revealed; $('st-score').hidden = !revealed;
    $('st-next').textContent = run.i + 1 < run.ids.length ? 'Next station' : 'Finish';
    $('st-timer').hidden = !timed || revealed;
    if (timed && !revealed) { left = STATION_SECONDS + 1; tick(); timer = setInterval(tick, 1000); }
    if (revealed) score(s);
    show('s-station');
  }
  function score(s) {
    var got = 0; run.ticks[s.id].forEach(function (a) { a.forEach(function (b) { if (b) got++; }); });
    var of = total(s); $('st-score').textContent = got + ' / ' + of + ' points  ·  ' + Math.round(100 * got / of) + '%';
    return { got: got, of: of };
  }
  $('st-check').onclick = function () { var s = byId(run.ids[run.i]); run.revealed[s.id] = true; showStation(); };
  function bank(s) {   // a checked station counts toward the best score and its answers are finished with
    var sc = score(s), b = best[s.id];
    if (!b || typeof b.got !== 'number' || b.of !== sc.of || sc.got >= b.got) { best[s.id] = sc; save('best', best); }
    answers[s.id] = []; save('answers', answers);
  }
  $('st-next').onclick = function () {
    bank(byId(run.ids[run.i]));
    if (++run.i < run.ids.length) showStation(); else results();
  };
  $('st-quit').onclick = function () {
    var s = byId(run.ids[run.i]);
    if (s && run.revealed[s.id]) bank(s);
    stopTimer(); renderStart(); show('s-start');
  };

  /* ---------- results ---------- */
  function results() {
    stopTimer();
    var got = 0, of = 0, box = $('res-list'); box.innerHTML = '';
    var redo = [];
    run.ids.forEach(function (id) {
      var s = byId(id), g = 0; run.ticks[id].forEach(function (a) { a.forEach(function (b) { if (b) g++; }); });
      var o = total(s); got += g; of += o; var p = Math.round(100 * g / o);
      if (p < 100) redo.push(id);
      var w = el('div', 'weak ' + (p === 100 ? 'lvl-ok' : p >= 70 ? 'lvl-mid' : 'lvl-bad'));
      var h = el('div', 'h'); h.appendChild(el('span', null, s.title)); h.appendChild(el('span', 'pct', p + '%')); w.appendChild(h);
      var m = el('div', 'meter'), bar = el('div'); bar.style.width = p + '%'; m.appendChild(bar); w.appendChild(m);
      var missed = [];
      s.tasks.forEach(function (t, ti) { t.pts.forEach(function (pt, pi) { if (!run.ticks[id][ti][pi]) missed.push(pt); }); });
      if (missed.length) { w.appendChild(el('div', 's', 'Points to review:')); var ul = el('ul'); missed.forEach(function (x) { ul.appendChild(el('li', null, x)); }); w.appendChild(ul); }
      box.appendChild(w);
    });
    var p = of ? Math.round(100 * got / of) : 0;
    $('res-score').textContent = p + '%';
    $('res-line').textContent = got + ' of ' + of + ' points across ' + run.ids.length + ' station' + (run.ids.length === 1 ? '' : 's') + '.' + (redo.length ? ' Redo the stations below 100% until every point is ticked.' : ' Every point ticked.');
    $('res-redo').hidden = !redo.length;
    $('res-redo').textContent = 'Redo the ' + redo.length + ' station' + (redo.length === 1 ? '' : 's') + ' below 100%';
    $('res-redo').onclick = function () { begin(redo); };
    show('s-res');
  }
  $('res-home').onclick = function () { renderStart(); show('s-start'); };

  $('meta').textContent = ST.length + ' stations';
  renderStart(); show('s-start');
})();
