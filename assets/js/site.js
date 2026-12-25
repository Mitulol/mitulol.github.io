// Project filters
(function () {
  var buttons = document.querySelectorAll('.filters button');
  var rows = document.querySelectorAll('.index li');
  buttons.forEach(function (b) {
    b.addEventListener('click', function () {
      var tag = b.dataset.filter;
      buttons.forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      rows.forEach(function (r) { r.hidden = tag !== 'all' && r.dataset.tags.split(' ').indexOf(tag) < 0; });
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
    count.ok++; show(); p.el.remove(); return false;
  }
  function frame(now) {
    var dt = Math.min(now - last, 50); last = now;
    if (visible) {
      spawnAt -= dt;
      if (spawnAt <= 0) { spawn(); spawnAt = 260; }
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
      r.el.querySelector('.state').textContent = r.up ? 'healthy' : 'stopped';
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
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (e) { visible = e[0].isIntersecting; }).observe(svg);
  }
  requestAnimationFrame(function (n) { last = n; requestAnimationFrame(frame); });
})();
