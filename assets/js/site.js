// Project filters
(function () {
  var buttons = document.querySelectorAll('.filters button');
  var rows = document.querySelectorAll('.index li');
  buttons.forEach(function (b) {
    b.addEventListener('click', function () {
      var tag = b.dataset.filter;
      var apply = function () {
        buttons.forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
        rows.forEach(function (r) { r.hidden = tag !== 'all' && r.dataset.tags.split(' ').indexOf(tag) < 0; });
      };
      var calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (document.startViewTransition && !calm) document.startViewTransition(apply); else apply();
    });
  });
})();

// Failover demo: least-connections balancing with retry on another replica
(function () {
  var svg = document.getElementById('flow');
  if (!svg) return;
  var NS = 'http://www.w3.org/2000/svg';
  var still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var LB = { x: 172, y: 130 }, SRC = { x: 70, y: 130 };
  var reps = [0, 1, 2].map(function (i) {
    return { up: true, x: 360, y: 46 + i * 84, el: document.getElementById('r' + i) };
  });
  var buttons = document.querySelectorAll('.kill button');
  var out = { ok: document.getElementById('ok'), retried: document.getElementById('retried'), lost: document.getElementById('lost') };
  var count = { ok: 0, retried: 0, lost: 0 };
  var handled = [0, 0, 0], burst = 0;
  var live = [], visible = true, last = 0, spawnAt = 0, turn = 0;

  function pick() {
    var up = reps.filter(function (r) { return r.up; });
    var load = function (r) { return live.filter(function (p) { return p.to === r; }).length; };
    var min = Math.min.apply(null, up.map(load));
    var best = up.filter(function (r) { return load(r) === min; });
    return best[turn++ % best.length];
  }
  function show() { for (var k in out) out[k].textContent = count[k]; }
  function spawn() {
    var c = document.createElementNS(NS, 'circle');
    c.setAttribute('r', 5); c.setAttribute('fill', '#2438e8');
    if (still) c.setAttribute('opacity', 0);
    svg.insertBefore(c, svg.querySelector('rect')); // travel behind the boxes
    live.push({ el: c, from: SRC, mid: true, to: null, t: 0 });
  }
  function step(p, dt) {
    var end = p.mid ? LB : p.to;
    p.t += dt / (p.mid ? 450 : 850);
    var t = Math.min(p.t, 1);
    p.x = p.from.x + (end.x - p.from.x) * t;
    p.y = p.from.y + (end.y - p.from.y) * t;
    p.el.setAttribute('cx', p.x); p.el.setAttribute('cy', p.y);
    if (p.t < 1) return true;
    if (p.mid) { p.mid = false; p.from = LB; p.to = pick(); p.t = 0; return true; }
    var i = reps.indexOf(p.to);
    handled[i]++; p.to.el.querySelector('.state').textContent = handled[i] + ' handled';
    count.ok++; show(); p.el.remove(); return false;
  }
  function frame(now) {
    var dt = Math.min(now - last, 50); last = now;
    if (visible) {
      spawnAt -= dt;
      if (spawnAt <= 0) {
        spawn();
        if (burst > 0) { burst--; spawnAt = 45; } else spawnAt = 260;
      }
      live = live.filter(function (p) { return step(p, dt); });
    }
    requestAnimationFrame(frame);
  }
  buttons.forEach(function (b, i) {
    b.addEventListener('click', function () {
      var r = reps[i];
      r.up = !r.up;
      b.setAttribute('aria-pressed', String(!r.up));
      b.textContent = (r.up ? 'Stop' : 'Restart') + ' replica ' + (i + 1);
      r.el.classList.toggle('down', !r.up);
      r.el.querySelector('.state').textContent = r.up ? handled[i] + ' handled' : 'stopped';
      if (!r.up) {
        // requests in flight to the dead replica go back to the balancer
        live.forEach(function (p) {
          if (p.to === r) {
            p.from = { x: p.x, y: p.y }; p.mid = true; p.to = null; p.t = 0;
            p.el.setAttribute('fill', '#c92f27'); count.retried++;
          }
        });
        show();
      }
      var upCount = reps.filter(function (x) { return x.up; }).length;
      buttons.forEach(function (x, j) { x.disabled = upCount === 1 && reps[j].up; });
    });
  });
  document.getElementById('burst').addEventListener('click', function () { burst += 30; spawnAt = 0; });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (e) { visible = e[0].isIntersecting; }).observe(svg);
  }
  requestAnimationFrame(function (n) { last = n; requestAnimationFrame(frame); });
})();

// Clock page replacement, following evict() in the pager: a queue where a
// referenced page gets its bit cleared and a second chance
(function () {
  var list = document.getElementById('frames');
  if (!list) return;
  var SIZE = 4, queue, stats, timer = null;
  var explain = document.getElementById('explain'), auto = document.getElementById('auto');
  function el(tag, text, cls) {
    var e = document.createElement(tag); e.textContent = text; if (cls) e.className = cls; return e;
  }
  function render(touched) {
    list.textContent = '';
    for (var i = 0; i < SIZE; i++) {
      var p = queue[i], li = document.createElement('li');
      if (p) {
        li.appendChild(el('b', p.name));
        li.appendChild(el('span', p.ref ? 'referenced' : 'not referenced', p.ref ? 'on' : ''));
        li.appendChild(el('span', p.dirty ? 'dirty' : 'clean', p.dirty ? 'on' : ''));
        if (p.name === touched) li.className = 'touched';
      } else li.appendChild(el('span', 'free'));
      list.appendChild(li);
    }
    for (var k in stats) document.getElementById(k).textContent = stats[k];
  }
  function access(name, write) {
    var page = queue.filter(function (p) { return p.name === name; })[0];
    var msg;
    if (page) {
      stats.hits++;
      page.ref = true; page.dirty = page.dirty || write;
      msg = 'Hit: ' + name + ' is already in memory, so it is marked referenced' + (write ? ' and dirty.' : '.');
    } else {
      stats.faults++;
      msg = 'Fault: ' + name + ' is not in memory. ';
      if (queue.length === SIZE) {
        var spared = [];
        while (queue[0].ref) { var s = queue.shift(); s.ref = false; spared.push(s.name); queue.push(s); }
        var out = queue.shift();
        if (out.dirty) stats.writes++;
        if (spared.length) msg += 'Second chance for ' + spared.join(', ') + '. ';
        msg += 'Evicted ' + out.name + (out.dirty ? ', writing it to disk first.' : ' with no disk write, since it was clean.');
      } else msg += 'Loaded into a free frame.';
      queue.push({ name: name, ref: true, dirty: write });
    }
    explain.textContent = msg;
    render(name);
  }
  function stop() { clearInterval(timer); timer = null; auto.textContent = 'Run automatically'; }
  function reset() {
    stop(); queue = []; stats = { hits: 0, faults: 0, writes: 0 };
    explain.textContent = 'Memory is empty. Pick a page.'; render();
  }
  document.querySelectorAll('.pads [data-page]').forEach(function (b) {
    b.addEventListener('click', function () { stop(); access(b.dataset.page, b.dataset.op === 'w'); });
  });
  document.getElementById('reset').addEventListener('click', reset);
  auto.addEventListener('click', function () {
    if (timer) return stop();
    auto.textContent = 'Pause';
    var tick = function () { access('ABCDEF'[Math.floor(Math.random() * 6)], Math.random() < 0.3); };
    tick(); timer = setInterval(tick, 1600);
  });
  reset();
})();

// Theme, command palette, chart reveal, current section
(function () {
  var root = document.documentElement;
  var themeBtn = document.getElementById('theme');
  var system = window.matchMedia('(prefers-color-scheme: dark)');
  function dark() { return root.dataset.theme ? root.dataset.theme === 'dark' : system.matches; }
  function paint() {
    root.dataset.theme = dark() ? 'dark' : 'light';
    themeBtn.textContent = dark() ? 'Light' : 'Dark';
    themeBtn.setAttribute('aria-label', 'Switch to ' + (dark() ? 'light' : 'dark') + ' theme');
  }
  function toggle() {
    root.dataset.theme = dark() ? 'light' : 'dark';
    try { localStorage.setItem('theme', root.dataset.theme); } catch (e) {}
    paint();
  }
  paint();
  themeBtn.addEventListener('click', toggle);

  var GH = 'https://github.com/Mitulol/';
  var items = [
    ['Selected work', 'section', 'index.html#work'], ['Memory pager demo', 'demo', 'index.html#pager'],
    ['Games', 'section', 'index.html#games'], ['Experience', 'section', 'index.html#experience'], ['Contact', 'section', 'index.html#contact'],
    ['Connect Fore!', 'game', 'connect-fore.html'], ['Echo Heist', 'game', 'echo-heist.html'], ['Metroid recreation', 'game', 'metroid.html'],
    ['Fleet Policy Manager', 'distributed systems', GH + 'Fleet-Policy-Manager'], ['SnapTrack API', 'backend', GH + 'snaptrack-api'],
    ['go-mysql-server contribution', 'open source, Go', 'https://github.com/dolthub/go-mysql-server/commit/fb249ec'],
    ['Kubernetes Reliability Sentinel', 'Go', GH + 'kube-reliability-sentinel'], ['RAG evaluation harness', 'machine learning', GH + 'foundry-rag'],
    ['Display compositor', 'C++', GH + 'compositor-sim'], ['Network file server', 'C++', GH + 'network-file-server'],
    ['Virtual memory pager', 'C++', GH + 'virtual-memory-pager'], ['Thread library', 'C++', GH + 'user-thread-library'],
    ['Distributed MapReduce', 'Python', GH + 'MapReduce'], ['Reliable transport protocol', 'C++ networking', GH + 'Reliable-Transport-Protocol'],
    ['Adaptive video streaming', 'C++ networking', GH + 'Adaptive-Video-Streaming'], ['Search engine', 'Python', GH + 'SearchEngine'],
    ['Image classifier', 'PyTorch machine learning', GH + 'Deep-Learning-Image-Classifier'], ['Insta485', 'web, React, Flask', GH + 'Instagram-Clone'],
    ['Email Mitul', 'contact', 'mailto:mitgoel@umich.edu'], ['LinkedIn', 'contact', 'https://www.linkedin.com/in/mitul-goel'],
    ['Switch theme', 'light or dark', toggle]
  ];
  var dlg = document.getElementById('palette'), input = dlg.querySelector('input'), ul = document.getElementById('results');
  var shown = [], sel = 0;
  function run(item) {
    if (!item) return;
    dlg.close();
    if (typeof item[2] === 'function') item[2](); else location.href = item[2];
  }
  function mark() {
    Array.prototype.forEach.call(ul.children, function (li, i) { li.setAttribute('aria-selected', String(i === sel)); });
    if (ul.children[sel]) { ul.children[sel].scrollIntoView({ block: 'nearest' }); input.setAttribute('aria-activedescendant', 'opt' + sel); }
  }
  function search() {
    var words = input.value.toLowerCase().split(/\s+/);
    shown = items.filter(function (it) {
      var text = (it[0] + ' ' + it[1]).toLowerCase();
      return words.every(function (w) { return text.indexOf(w) > -1; });
    });
    ul.textContent = ''; sel = 0;
    shown.forEach(function (it, i) {
      var li = document.createElement('li'), name = document.createElement('span'), kind = document.createElement('small');
      li.id = 'opt' + i; li.setAttribute('role', 'option');
      name.textContent = it[0]; kind.textContent = it[1];
      li.appendChild(name); li.appendChild(kind);
      li.addEventListener('click', function () { run(it); });
      ul.appendChild(li);
    });
    mark();
  }
  function open() { if (dlg.open) return; input.value = ''; search(); dlg.showModal(); input.focus(); }
  document.getElementById('open-palette').addEventListener('click', open);
  input.addEventListener('input', search);
  input.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % (shown.length || 1); mark();
    } else if (e.key === 'Enter') { e.preventDefault(); run(shown[sel]); }
  });
  dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
  document.addEventListener('keydown', function (e) {
    var typing = /^(INPUT|TEXTAREA)$/.test(e.target.tagName);
    if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && !typing)) { e.preventDefault(); open(); }
  });
  if (/Mac|iPhone|iPad/.test(navigator.platform)) document.querySelector('#open-palette kbd').textContent = '\u2318 K';

  var figures = document.querySelectorAll('.figure');
  if (!('IntersectionObserver' in window)) return figures.forEach(function (f) { f.classList.add('seen'); });
  var reveal = new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('seen'); reveal.unobserve(e.target); } });
  }, { threshold: 0.5 });
  figures.forEach(function (f) { reveal.observe(f); });

  var links = document.querySelectorAll('.top nav a');
  var spy = new IntersectionObserver(function (es) {
    es.forEach(function (e) {
      links.forEach(function (a) {
        if (a.hash === '#' + e.target.id) a.classList.toggle('here', e.isIntersecting);
      });
    });
  }, { rootMargin: '-45% 0px -50% 0px' });
  document.querySelectorAll('#work,#games,#experience,#contact').forEach(function (s) { spy.observe(s); });
})();
