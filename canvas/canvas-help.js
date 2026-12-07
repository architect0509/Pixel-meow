/* =====================================================================
   Pixel-meow 기능 사용법 (canvas-help.js)
   - 오른쪽 '관리'의 ? 버튼, F1 또는 ? 키로 엽니다.
   - 각 기능마다 마우스 커서·클릭·단축키·자막이 들어간 데모 영상을 재생합니다.
     (영상 파일이 아니라 캔버스에 그려지는 스크립트 애니메이션이라 가볍고 선명합니다)
   - canvas.js 다음에 로드됩니다.
   ===================================================================== */
(function () {
  'use strict';

  var SW = 600, SH = 360;
  var ACCENT = '#e9bd0c';
  var FONT = '"Noto Sans KR", "Malgun Gothic", sans-serif';
  var C = {
    ink: '#262b44', red: '#e43b44', blue: '#3b5dc9', sky: '#41a6f6', yellow: '#feae34', green: '#63c74d',
    dgreen: '#3e8948', skin: '#e4a672', white: '#f4f4f4', brown: '#8f563b', purple: '#68386c', gray: '#8b9bb4',
    slime: '#a7f070', mid: '#5a8fd6', black: '#181425'
  };

  /* ------------------------------------------------------------------
     기본 유틸
     ------------------------------------------------------------------ */
  var K = function (x, y) { return x + ',' + y; };
  var ease = function (t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; };
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };

  function linePts(a, b) {
    var out = [], x0 = a[0], y0 = a[1], x1 = b[0], y1 = b[1];
    var dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1, err = dx - dy;
    while (true) {
      out.push([x0, y0]);
      if (x0 === x1 && y0 === y1) break;
      var e2 = 2 * err;
      if (e2 > -dy) { err -= dy; x0 += sx; }
      if (e2 < dx) { err += dx; y0 += sy; }
    }
    return out;
  }

  function poly(points) {
    var out = [];
    for (var i = 0; i < points.length - 1; i++) {
      linePts(points[i], points[i + 1]).forEach(function (p) {
        var l = out[out.length - 1];
        if (!l || l[0] !== p[0] || l[1] !== p[1]) out.push(p);
      });
    }
    if (points.length === 1) out.push(points[0]);
    return out;
  }

  // 마우스를 가로/세로로만 조금씩 움직인 것처럼 (L자 모서리가 생기는 경로)
  function orthoPath(points) {
    var out = [points[0].slice()];
    for (var i = 1; i < points.length; i++) {
      var cur = out[out.length - 1].slice(), t = points[i];
      while (cur[0] !== t[0]) { cur[0] += Math.sign(t[0] - cur[0]); out.push(cur.slice()); }
      while (cur[1] !== t[1]) { cur[1] += Math.sign(t[1] - cur[1]); out.push(cur.slice()); }
    }
    return out;
  }

  function rectCells(x0, y0, x1, y1, fill) {
    var out = [];
    var ax = Math.min(x0, x1), bx = Math.max(x0, x1), ay = Math.min(y0, y1), by = Math.max(y0, y1);
    for (var y = ay; y <= by; y++) for (var x = ax; x <= bx; x++) {
      if (fill || x === ax || x === bx || y === ay || y === by) out.push([x, y]);
    }
    return out;
  }

  function discCells(cx, cy, r) {
    var out = [];
    for (var y = Math.floor(cy - r - 1); y <= cy + r + 1; y++) for (var x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) {
      var dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      if (dx * dx + dy * dy <= r * r) out.push([x, y]);
    }
    return out;
  }

  function ringPath(cx, cy, r, startDeg, endDeg) {
    var pts = [];
    for (var a = startDeg; a <= endDeg; a += 4) {
      var rad = a * Math.PI / 180;
      pts.push([Math.round(cx - 0.5 + Math.cos(rad) * r), Math.round(cy - 0.5 + Math.sin(rad) * r)]);
    }
    return poly(pts);
  }

  function hexRgb(h) { var n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function rgbHex(c) { return '#' + c.map(function (v) { return clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0'); }).join(''); }
  function mulHex(a, b) { var x = hexRgb(a), y = hexRgb(b); return rgbHex([x[0] * y[0] / 255, x[1] * y[1] / 255, x[2] * y[2] / 255]); }
  function shiftHex(h, dir) {
    var c = hexRgb(h);
    if (typeof pmShiftColor === 'function') return rgbHex(pmShiftColor(c[0], c[1], c[2], dir));
    return rgbHex(c.map(function (v) { return v + dir * 30; }));
  }
  function bayer(x, y) { return typeof pmBayer === 'function' ? pmBayer(x, y) : (((x + y) & 1) ? 0.75 : 0.25); }

  function rampColors(base, hue) {
    var c = hexRgb(base), r = c[0] / 255, g = c[1] / 255, b = c[2] / 255;
    var max = Math.max(r, g, b), min = Math.min(r, g, b), h = 0, s = 0, l = (max + min) / 2;
    if (max !== min) {
      var d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h /= 6;
    }
    var out = [];
    for (var i = 0; i < 10; i++) {
      var ls = 0.9 - i * 0.08;
      if (hue && typeof pmRampColor === 'function') out.push(pmRampColor(h * 360, s * 100, ls * 100));
      else if (typeof hslToHex === 'function') out.push(hslToHex(h * 360, s * 100, ls * 100));
      else out.push(base);
    }
    return out;
  }

  /* ------------------------------------------------------------------
     데모 상태
     ------------------------------------------------------------------ */
  function freshState(demo) {
    var cfg = demo.cfg;
    var st = {
      W: cfg.W || 16, H: cfg.H || 16, frames: [], af: 0, al: (cfg.layers || 1) - 1,
      primary: cfg.primary || C.red, secondary: cfg.secondary || C.blue,
      tool: cfg.tool || (cfg.tools ? cfg.tools[0] : 'pencil'), on: {},
      cursor: { x: 520, y: 300 }, down: null, ring: null, mods: [], keys: [], caption: '',
      sel: null, lasso: null, marks: null, preview: null, popup: null, gline: null,
      tags: [], playIdx: null, ghost: null, slider: null, rot: null, symX: false, symY: false,
      tile: false, dither: 100, brush: null, palName: cfg.palName || '', palColors: cfg.palColors || [], hue: false
    };
    for (var f = 0; f < (cfg.frames0 || cfg.frames || 1); f++) {
      var layers = [];
      for (var l = 0; l < (cfg.layers || 1); l++) layers.push({ name: '레이어 ' + (l + 1), cells: {}, blend: 'normal', lock: false });
      st.frames.push({ dur: null, linked: false, layers: layers });
    }
    if (demo.init) demo.init(st);
    return st;
  }

  function layer(st, f, l) {
    return st.frames[f === undefined ? st.af : f].layers[l === undefined ? st.al : l];
  }
  function inb(st, x, y) { return x >= 0 && y >= 0 && x < st.W && y < st.H; }
  function setC(st, x, y, c, f, l) {
    if (!inb(st, x, y)) return;
    var ly = layer(st, f, l);
    if (c == null) delete ly.cells[K(x, y)]; else ly.cells[K(x, y)] = c;
  }
  function fill(st, cells, c, f, l) { cells.forEach(function (p) { setC(st, p[0], p[1], c, f, l); }); }

  // 실제 앱처럼 대칭·타일·알파 잠금·디더를 반영해 칠하기
  function paint(st, x, y, c) {
    var pts = [[x, y]];
    if (st.symX) pts = pts.concat(pts.map(function (p) { return [st.W - 1 - p[0], p[1]]; }));
    if (st.symY) pts = pts.concat(pts.map(function (p) { return [p[0], st.H - 1 - p[1]]; }));
    pts.forEach(function (p) {
      var a = p[0], b = p[1];
      if (st.tile) { a = ((a % st.W) + st.W) % st.W; b = ((b % st.H) + st.H) % st.H; }
      if (!inb(st, a, b)) return;
      var ly = layer(st);
      if (ly.lock && !ly.cells[K(a, b)]) return;
      if (st.dither < 100 && bayer(a, b) >= st.dither / 100) return;
      if (c == null) { delete ly.cells[K(a, b)]; return; }
      ly.cells[K(a, b)] = c;
      if (st.frames[st.af].linked) {
        st.frames.forEach(function (fr) { if (fr.linked && fr !== st.frames[st.af]) fr.layers[st.al].cells[K(a, b)] = c; });
      }
    });
  }

  function region(st, x, y) {
    var ly = layer(st), target = ly.cells[K(x, y)], seen = {}, out = [], stack = [[x, y]];
    if (!target) return out;
    while (stack.length) {
      var p = stack.pop(), k = K(p[0], p[1]);
      if (seen[k] || !inb(st, p[0], p[1]) || ly.cells[k] !== target) continue;
      seen[k] = 1; out.push(p);
      stack.push([p[0] + 1, p[1]], [p[0] - 1, p[1]], [p[0], p[1] + 1], [p[0], p[1] - 1]);
    }
    return out;
  }

  function cellSet(cells) { var s = {}; cells.forEach(function (p) { s[K(p[0], p[1])] = 1; }); return s; }

  function polyMask(st, pts) {
    var poly2 = pts.map(function (p) { return [p[0] + 0.5, p[1] + 0.5]; }), out = {};
    for (var y = 0; y < st.H; y++) for (var x = 0; x < st.W; x++) {
      var px = x + 0.5, py = y + 0.5, inside = false;
      for (var i = 0, j = poly2.length - 1; i < poly2.length; j = i++) {
        var xi = poly2[i][0], yi = poly2[i][1], xj = poly2[j][0], yj = poly2[j][1];
        if (((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / (yj - yi) + xi)) inside = !inside;
      }
      if (inside) out[K(x, y)] = 1;
    }
    pts.forEach(function (p) { out[K(p[0], p[1])] = 1; });
    return out;
  }

  /* ------------------------------------------------------------------
     화면 배치
     ------------------------------------------------------------------ */
  var measureCtx = document.createElement('canvas').getContext('2d');

  function makeLayout(cfg) {
    measureCtx.font = '12px ' + FONT;
    var lay = { tools: {}, btns: {}, panels: {}, frameRects: [], timerRects: [], layerRects: [], palRects: [], rampRects: [[], []] };
    (cfg.tools || []).forEach(function (id, i) { lay.tools[id] = { x: 14, y: 56 + i * 38, w: 32, h: 32 }; });
    var bx = 64;
    (cfg.btns || []).forEach(function (b) {
      var w = Math.ceil(measureCtx.measureText(b.label).width) + 20 + (b.icon ? 16 : 0);
      lay.btns[b.id] = { x: bx, y: 12, w: w, h: 26, label: b.label, icon: b.icon };
      bx += w + 6;
    });
    var W = cfg.W || 16, H = cfg.H || 16, area = 272;
    var cell;
    if (cfg.tileLayout) {
      cell = Math.floor(area / (3 * Math.max(W, H)));
      lay.grid = { cell: cell, x: 64 + (area - 3 * W * cell) / 2 + W * cell, y: 50 + (area - 3 * H * cell) / 2 + H * cell, W: W, H: H };
    } else {
      cell = Math.floor(area / Math.max(W, H));
      lay.grid = { cell: cell, x: 64 + (area - W * cell) / 2, y: 50 + (area - H * cell) / 2, W: W, H: H };
    }
    var py = 50, px = 360, pw = 226;
    (cfg.panels || []).forEach(function (p) {
      var h = 60;
      if (p === 'colors') h = 64;
      else if (p === 'frames') h = 112;
      else if (p === 'layers') h = 30 + 32 * (cfg.layers || 1);
      else if (p === 'palette') h = 34 + (cfg.palRows || 2) * 26;
      else if (p === 'ramp') h = 92;
      else if (p === 'slider') h = 66;
      lay.panels[p] = { x: px, y: py, w: pw, h: h };
      py += h + 10;
    });
    var r;
    if ((r = lay.panels.colors)) {
      lay.color = { primary: { x: r.x + 14, y: r.y + 24, w: 30, h: 30 }, secondary: { x: r.x + 70, y: r.y + 24, w: 30, h: 30 } };
    }
    if ((r = lay.panels.frames)) {
      for (var i = 0; i < (cfg.frames || 1); i++) {
        var fr = { x: r.x + 10 + i * 52, y: r.y + 42, w: 44, h: 44 };
        lay.frameRects.push(fr);
        lay.timerRects.push({ x: fr.x + fr.w - 9, y: fr.y + fr.h - 9, w: 14, h: 14 });
      }
    }
    if ((r = lay.panels.layers)) {
      var n = cfg.layers || 1;
      for (var li = 0; li < n; li++) lay.layerRects[li] = { x: r.x + 8, y: r.y + 24 + (n - 1 - li) * 32, w: r.w - 16, h: 28 };
    }
    if ((r = lay.panels.palette)) {
      for (var pi = 0; pi < (cfg.palRows || 2) * 8; pi++) lay.palRects.push({ x: r.x + 10 + (pi % 8) * 26, y: r.y + 28 + Math.floor(pi / 8) * 26, w: 22, h: 22 });
    }
    if ((r = lay.panels.ramp)) {
      for (var row = 0; row < 2; row++) for (var ri = 0; ri < 10; ri++) lay.rampRects[row].push({ x: r.x + 64 + ri * 15, y: r.y + 28 + row * 30, w: 14, h: 22 });
    }
    if ((r = lay.panels.slider)) lay.slider = { x: r.x + 16, y: r.y + 42, w: r.w - 32 };
    return lay;
  }

  function targetPos(lay, t) {
    var mid = function (r) { return { x: r.x + r.w / 2, y: r.y + r.h / 2 }; };
    if (Array.isArray(t)) { var g = lay.grid; return { x: g.x + (t[0] + 0.5) * g.cell, y: g.y + (t[1] + 0.5) * g.cell }; }
    if (t && typeof t === 'object') return t;
    var parts = String(t).split(':'), kind = parts[0], id = parts[1];
    if (kind === 'tool') return mid(lay.tools[id]);
    if (kind === 'btn') return mid(lay.btns[id]);
    if (kind === 'frame') return mid(lay.frameRects[+id]);
    if (kind === 'timer') return mid(lay.timerRects[+id]);
    if (kind === 'layer') return mid(lay.layerRects[+id]);
    if (kind === 'pal') return mid(lay.palRects[+id]);
    if (kind === 'color') return mid(lay.color[id]);
    if (kind === 'slider') return { x: lay.slider.x + parseFloat(id) * lay.slider.w, y: lay.slider.y };
    return { x: 300, y: 180 };
  }

  /* ------------------------------------------------------------------
     데모 스크립트 빌더
     ------------------------------------------------------------------ */
  function Builder(demo) {
    this.demo = demo;
    this.lay = makeLayout(demo.cfg);
    this.t = 400;
    this.actions = [];
    this.steps = [];
    this.cur = { x: 520, y: 300 };
  }
  Builder.prototype.push = function (d, apply) { this.actions.push({ s: this.t, d: d, apply: apply }); this.t += d; return this; };
  Builder.prototype.fx = function (fn) { return this.push(0, function (st) { fn(st); }); };
  Builder.prototype.wait = function (ms) { return this.push(ms, function () {}); };
  Builder.prototype.caption = function (text) {
    this.steps.push({ t: this.t, text: text });
    return this.push(0, function (st) { st.caption = text; });
  };
  Builder.prototype.move = function (target, ms) {
    var from = this.cur, to = targetPos(this.lay, target);
    this.cur = to;
    return this.push(ms || 550, function (st, p) {
      var e = ease(p);
      st.cursor = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e };
    });
  };
  // 클릭: opts.button('left'|'right'), opts.mods(['Shift']), fn = 클릭 시 실행
  Builder.prototype.click = function (target, fn, opts) {
    opts = opts || {};
    if (target !== null && target !== undefined) this.move(target, opts.moveMs);
    var at = this.cur, mods = opts.mods || [], button = opts.button || 'left';
    if (mods.length) this.push(260, function (st) { st.mods = mods; });
    this.push(0, function (st) { if (fn) fn(st); });
    this.push(260, function (st, p) {
      if (p < 1) { st.down = button; st.mods = mods; }
      st.ring = { x: at.x, y: at.y, p: p };
    });
    return this.wait(opts.after === undefined ? 260 : opts.after);
  };
  // 드래그: cells 순서대로 커서 이동, each(st, cell, i) 는 지나간 칸마다, frame(st, cur, done) 은 매 프레임
  Builder.prototype.drag = function (cells, ms, each, opts) {
    opts = opts || {};
    var lay = this.lay, button = opts.button || 'left', mods = opts.mods || [];
    this.move(cells[0], opts.moveMs);
    if (mods.length) this.push(220, function (st) { st.mods = mods; });
    var pts = cells.map(function (c) { return targetPos(lay, c); });
    this.cur = pts[pts.length - 1];
    var start = opts.start, frame = opts.frame;
    this.push(ms, function (st, p) {
      var n = cells.length, f = p * (n - 1), i0 = Math.floor(f), fr = f - i0;
      var a = pts[i0], b = pts[Math.min(n - 1, i0 + 1)];
      st.cursor = { x: a.x + (b.x - a.x) * fr, y: a.y + (b.y - a.y) * fr };
      if (p < 1) { st.down = button; st.mods = mods; }
      if (start) start(st);
      var k = p >= 1 ? n : Math.min(n, i0 + 1);
      if (each) for (var i = 0; i < k; i++) each(st, cells[i], i);
      if (frame) frame(st, cells[k - 1], p >= 1);
    });
    return this.wait(opts.after === undefined ? 300 : opts.after);
  };
  Builder.prototype.key = function (label, fn, ms) {
    this.push(0, function (st) { if (fn) fn(st); });
    return this.push(ms || 800, function (st, p) { if (p < 1) st.keys = [label]; });
  };
  Builder.prototype.anim = function (ms, fn) { return this.push(ms, fn); };

  /* ------------------------------------------------------------------
     그리기
     ------------------------------------------------------------------ */
  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  function box(ctx, r, fillCol, on) {
    ctx.fillStyle = '#000';
    ctx.fillRect(r.x - 1, r.y - 1, r.w + 2, r.h + 2);
    ctx.fillStyle = on ? ACCENT : fillCol;
    ctx.fillRect(r.x, r.y, r.w, r.h);
    if (!on) { ctx.fillStyle = 'rgba(255,255,255,0.06)'; ctx.fillRect(r.x, r.y, r.w, 2); }
  }

  var rotCache = {};
  function rotatedCells(st, base, angle) {
    var key = angle + '|' + st.W;
    if (rotCache[key]) return rotCache[key];
    var img = new ImageData(st.W, st.H);
    Object.keys(base).forEach(function (k) {
      var p = k.split(',').map(Number), c = hexRgb(base[k]), i = (p[1] * st.W + p[0]) * 4;
      img.data[i] = c[0]; img.data[i + 1] = c[1]; img.data[i + 2] = c[2]; img.data[i + 3] = 255;
    });
    var out = {};
    if (typeof pmTransformImage === 'function') {
      var res = pmTransformImage(img, angle, 100, 'rotsprite');
      var d = res.getContext('2d').getImageData(0, 0, res.width, res.height).data;
      var ox = Math.round(st.W / 2 - res.width / 2), oy = Math.round(st.H / 2 - res.height / 2);
      for (var y = 0; y < res.height; y++) for (var x = 0; x < res.width; x++) {
        var j = (y * res.width + x) * 4;
        if (d[j + 3] > 0) out[K(x + ox, y + oy)] = rgbHex([d[j], d[j + 1], d[j + 2]]);
      }
    } else out = base;
    rotCache[key] = out;
    return out;
  }

  function composite(st, fi) {
    var fr = st.frames[fi], out = {};
    fr.layers.forEach(function (ly) {
      Object.keys(ly.cells).forEach(function (k) {
        var c = ly.cells[k];
        out[k] = (ly.blend === 'multiply' && out[k]) ? mulHex(out[k], c) : c;
      });
    });
    if (st.rot !== null && fi === st.af) out = rotatedCells(st, out, st.rot);
    return out;
  }

  function drawCells(ctx, cells, ox, oy, cell, alpha) {
    ctx.globalAlpha = alpha;
    Object.keys(cells).forEach(function (k) {
      var p = k.split(',');
      ctx.fillStyle = cells[k];
      ctx.fillRect(ox + (+p[0]) * cell, oy + (+p[1]) * cell, cell, cell);
    });
    ctx.globalAlpha = 1;
  }

  function drawCursor(ctx, st) {
    var x = st.cursor.x, y = st.cursor.y;
    if (st.ring && st.ring.p < 1) {
      ctx.strokeStyle = 'rgba(233,189,12,' + (1 - st.ring.p) + ')';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(st.ring.x, st.ring.y, 6 + st.ring.p * 16, 0, Math.PI * 2); ctx.stroke();
    }
    if (st.down) {
      ctx.fillStyle = st.down === 'right' ? 'rgba(65,166,246,0.35)' : 'rgba(233,189,12,0.35)';
      ctx.beginPath(); ctx.arc(x, y, 11, 0, Math.PI * 2); ctx.fill();
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(0, 17); ctx.lineTo(4.5, 13); ctx.lineTo(7.5, 20); ctx.lineTo(10.5, 18.6);
    ctx.lineTo(7.6, 11.8); ctx.lineTo(13, 11.8); ctx.closePath();
    ctx.fillStyle = '#fff'; ctx.fill();
    ctx.lineWidth = 1.5; ctx.strokeStyle = '#000'; ctx.stroke();
    ctx.restore();
    var badges = [];
    if (st.down === 'right') badges.push(['우클릭', '#41a6f6']);
    st.mods.forEach(function (m) { badges.push([m, ACCENT]); });
    var bx = x + 16, by = y + 18;
    ctx.font = 'bold 10px ' + FONT;
    badges.forEach(function (b) {
      var w = ctx.measureText(b[0]).width + 10;
      ctx.fillStyle = '#000'; rr(ctx, bx - 1, by - 1, w + 2, 18, 4); ctx.fill();
      ctx.fillStyle = b[1]; rr(ctx, bx, by, w, 16, 3); ctx.fill();
      ctx.fillStyle = '#111'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(b[0], bx + 5, by + 8.5);
      bx += w + 4;
    });
  }

  function drawKeys(ctx, st) {
    if (!st.keys.length) return;
    ctx.font = 'bold 15px ' + FONT;
    var label = st.keys[0];
    var w = Math.max(40, ctx.measureText(label).width + 26), x = 64, y = SH - 40;
    ctx.fillStyle = '#000'; rr(ctx, x - 2, y - 2, w + 4, 34, 6); ctx.fill();
    ctx.fillStyle = '#e8e8e8'; rr(ctx, x, y, w, 26, 5); ctx.fill();
    ctx.fillStyle = '#bdbdbd'; ctx.fillRect(x + 3, y + 24, w - 6, 4);
    ctx.fillStyle = '#111'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(label, x + w / 2, y + 13);
    ctx.font = '11px ' + FONT; ctx.fillStyle = '#bbb'; ctx.textAlign = 'left';
    ctx.fillText('키 입력', x + w + 8, y + 14);
  }

  function drawPopup(ctx, st) {
    var p = st.popup;
    if (!p) return;
    ctx.font = '12px ' + FONT;
    var lines = p.text.split('\n');
    var w = Math.max.apply(null, lines.map(function (l) { return ctx.measureText(l).width; })) + 22, h = lines.length * 18 + 12;
    var x = clamp(p.x, 4, SW - w - 4), y = clamp(p.y, 4, SH - h - 4);
    ctx.fillStyle = '#000'; ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
    ctx.fillStyle = '#2b2b33'; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = ACCENT; ctx.fillRect(x, y, 3, h);
    ctx.fillStyle = '#eee'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    lines.forEach(function (l, i) {
      if (p.hl === i) { ctx.fillStyle = 'rgba(233,189,12,0.25)'; ctx.fillRect(x + 4, y + 5 + i * 18, w - 8, 18); ctx.fillStyle = ACCENT; }
      else ctx.fillStyle = '#eee';
      ctx.fillText(l, x + 11, y + 8 + i * 18);
    });
  }

  function drawPanels(ctx, st, lay, cfg) {
    Object.keys(lay.panels).forEach(function (name) {
      var r = lay.panels[name];
      ctx.fillStyle = '#000'; ctx.fillRect(r.x - 2, r.y - 2, r.w + 4, r.h + 4);
      ctx.fillStyle = '#25252b'; ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.font = 'bold 11px ' + FONT; ctx.fillStyle = ACCENT; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      var title = { colors: '색', frames: '프레임', layers: '레이어', palette: '팔레트 · ' + st.palName, ramp: '10단계 램프', slider: '변형' }[name];
      ctx.fillText(title, r.x + 8, r.y + 6);

      if (name === 'colors') {
        [['primary', st.primary == null ? '주 색 (투명)' : '주 색', st.primary], ['secondary', '보조 색', st.secondary]].forEach(function (c) {
          var b = lay.color[c[0]];
          ctx.fillStyle = '#000'; ctx.fillRect(b.x - 2, b.y - 2, b.w + 4, b.h + 4);
          if (c[2] == null) {
            for (var cy2 = 0; cy2 < 3; cy2++) for (var cx2 = 0; cx2 < 3; cx2++) { ctx.fillStyle = (cx2 + cy2) & 1 ? '#bbb' : '#fff'; ctx.fillRect(b.x + cx2 * b.w / 3, b.y + cy2 * b.h / 3, b.w / 3, b.h / 3); }
          } else { ctx.fillStyle = c[2]; ctx.fillRect(b.x, b.y, b.w, b.h); }
          ctx.font = '10px ' + FONT; ctx.fillStyle = '#aaa'; ctx.textBaseline = 'middle';
          ctx.fillText(c[1], b.x + b.w + 6, b.y + b.h / 2);
        });
      } else if (name === 'frames') {
        st.tags.forEach(function (t) {
          var a = lay.frameRects[t.from], b = lay.frameRects[t.to];
          if (!a || !b) return;
          ctx.fillStyle = t.color; ctx.fillRect(a.x, r.y + 24, b.x + b.w - a.x, 12);
          ctx.fillStyle = '#111'; ctx.font = 'bold 9px ' + FONT; ctx.textBaseline = 'middle';
          ctx.fillText(t.name, a.x + 4, r.y + 30.5);
        });
        st.frames.forEach(function (fr, i) {
          var b = lay.frameRects[i];
          if (!b) return;
          var active = (st.playIdx !== null ? st.playIdx : st.af) === i;
          ctx.fillStyle = '#000'; ctx.fillRect(b.x - 2, b.y - 2, b.w + 4, b.h + 4);
          if (active) { ctx.fillStyle = ACCENT; ctx.fillRect(b.x - 3, b.y - 3, b.w + 6, b.h + 6); ctx.fillStyle = '#000'; ctx.fillRect(b.x - 1, b.y - 1, b.w + 2, b.h + 2); }
          ctx.fillStyle = '#1b1b20'; ctx.fillRect(b.x, b.y, b.w, b.h);
          drawCells(ctx, composite(st, i), b.x, b.y, b.w / st.W, 1);
          ctx.font = '9px ' + FONT; ctx.fillStyle = active ? ACCENT : '#888'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
          var lbl = (i + 1) + (fr.dur ? '·' + fr.dur + 'ms' : '');
          ctx.fillText(lbl, b.x + b.w / 2 - (fr.linked ? 6 : 0), b.y + b.h + 5);
          if (fr.linked) pmIconDraw(ctx, 'link', b.x + b.w / 2 + ctx.measureText(lbl).width / 2 - 3, b.y + b.h + 5, 1, '#4fc3f7');
          var tr = lay.timerRects[i];
          ctx.fillStyle = '#000'; ctx.fillRect(tr.x - 1, tr.y - 1, tr.w + 2, tr.h + 2);
          ctx.fillStyle = '#5b5b5b'; ctx.fillRect(tr.x, tr.y, tr.w, tr.h);
          ctx.font = '9px ' + FONT; ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle';
          pmIconDraw(ctx, 'timer', tr.x + 2.5, tr.y + 2.5, 1, '#fff');
          if (st.playIdx === i) {
            ctx.fillStyle = ACCENT; ctx.beginPath();
            ctx.moveTo(b.x + b.w / 2 - 5, b.y - 12); ctx.lineTo(b.x + b.w / 2 + 5, b.y - 12); ctx.lineTo(b.x + b.w / 2, b.y - 5); ctx.fill();
          }
          ctx.textAlign = 'left';
        });
      } else if (name === 'layers') {
        st.frames[st.af].layers.forEach(function (ly, i) {
          var b = lay.layerRects[i];
          if (!b) return;
          ctx.fillStyle = '#000'; ctx.fillRect(b.x - 1, b.y - 1, b.w + 2, b.h + 2);
          ctx.fillStyle = i === st.al ? '#3a3420' : '#2e2e36'; ctx.fillRect(b.x, b.y, b.w, b.h);
          if (i === st.al) { ctx.fillStyle = ACCENT; ctx.fillRect(b.x, b.y, 3, b.h); }
          ctx.fillStyle = '#1b1b20'; ctx.fillRect(b.x + 8, b.y + 3, 22, 22);
          drawCells(ctx, ly.cells, b.x + 8, b.y + 3, 22 / st.W, 1);
          ctx.font = '11px ' + FONT; ctx.fillStyle = '#ddd'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
          if (ly.lock) pmIconDraw(ctx, 'lock', b.x + 38, b.y + b.h / 2 - 5, 10 / 9, ACCENT);
          ctx.fillText(ly.name, b.x + 38 + (ly.lock ? 14 : 0), b.y + b.h / 2);
          ctx.textAlign = 'right'; ctx.fillStyle = ly.blend === 'normal' ? '#777' : ACCENT;
          ctx.fillText(ly.blend === 'multiply' ? '곱하기' : '보통', b.x + b.w - 8, b.y + b.h / 2);
          ctx.textAlign = 'left';
        });
      } else if (name === 'palette') {
        st.palColors.forEach(function (c, i) {
          var b = lay.palRects[i];
          if (!b) return;
          ctx.fillStyle = '#000'; ctx.fillRect(b.x - 1, b.y - 1, b.w + 2, b.h + 2);
          ctx.fillStyle = c; ctx.fillRect(b.x, b.y, b.w, b.h);
          if (c.toLowerCase() === st.primary.toLowerCase()) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.strokeRect(b.x - 2, b.y - 2, b.w + 4, b.h + 4); }
        });
      } else if (name === 'ramp') {
        [['기본', false], ['휴 시프트', true]].forEach(function (row, ri) {
          var cols = rampColors(st.rampBase || C.red, row[1]);
          var on = st.hue === row[1];
          ctx.font = '10px ' + FONT; ctx.fillStyle = on ? ACCENT : '#888'; ctx.textBaseline = 'middle';
          ctx.fillText(row[0], r.x + 8, lay.rampRects[ri][0].y + 11);
          cols.forEach(function (c, i) {
            var b = lay.rampRects[ri][i];
            ctx.fillStyle = c; ctx.fillRect(b.x, b.y, b.w, b.h);
          });
          if (on) {
            var a = lay.rampRects[ri][0];
            ctx.strokeStyle = ACCENT; ctx.lineWidth = 2; ctx.strokeRect(a.x - 2, a.y - 2, 10 * 15 + 3, a.h + 4);
          }
        });
      } else if (name === 'slider' && st.slider) {
        var s = lay.slider;
        ctx.font = '11px ' + FONT; ctx.fillStyle = '#aaa'; ctx.textBaseline = 'middle';
        ctx.fillText('각도  ' + Math.round(st.slider.value) + '°   ·   크기 100%   ·   RotSprite', r.x + 10, r.y + 24);
        ctx.fillStyle = '#111'; ctx.fillRect(s.x, s.y - 3, s.w, 6);
        var kx = s.x + (st.slider.value + 180) / 360 * s.w;
        ctx.fillStyle = ACCENT; ctx.fillRect(s.x, s.y - 3, kx - s.x, 6);
        ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(kx, s.y, 8, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = ACCENT; ctx.beginPath(); ctx.arc(kx, s.y, 6, 0, Math.PI * 2); ctx.fill();
      }
    });
  }

  function render(ctx, st, lay, cfg) {
    ctx.fillStyle = '#17171b';
    ctx.fillRect(0, 0, SW, SH);
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    for (var dy = 6; dy < SH; dy += 18) for (var dx = 6; dx < SW; dx += 18) ctx.fillRect(dx, dy, 1, 1);
    // 상단 리본 / 왼쪽 도구
    ctx.fillStyle = '#26262c'; ctx.fillRect(0, 0, SW, 46);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 46, SW, 2);
    ctx.fillStyle = '#1f1f24'; ctx.fillRect(0, 48, 56, SH - 48);
    Object.keys(lay.btns).forEach(function (id) {
      var b = lay.btns[id];
      box(ctx, b, '#2e2e36', !!st.on[id]);
      ctx.font = '12px ' + FONT; ctx.fillStyle = st.on[id] ? '#111' : '#ddd'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      if (b.icon) {
        pmIconDraw(ctx, b.icon, b.x + 9, b.y + 7, 13 / 9, st.on[id] ? '#111' : ACCENT);
        ctx.fillText(b.label, b.x + 16 + (b.w - 16) / 2, b.y + b.h / 2 + 1);
      } else ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 1);
    });
    var glyph = { pencil: 'pencil', eraser: 'eraser', bucket: 'bucket', shape: 'rect', select: 'rectSel', gradient: 'gradient', shade: 'shade', eyedropper: 'dropper' };
    Object.keys(lay.tools).forEach(function (id) {
      var b = lay.tools[id];
      box(ctx, b, '#2e2e36', st.tool === id);
      pmIconDraw(ctx, glyph[id] || 'pencil', b.x + 7, b.y + 7, 2, st.tool === id ? '#111' : '#ddd');
    });

    // 캔버스
    var g = lay.grid, cell = g.cell, fi = st.playIdx !== null ? st.playIdx : st.af;
    var comp = composite(st, fi);
    if (st.tile) {
      for (var ty = -1; ty <= 1; ty++) for (var tx = -1; tx <= 1; tx++) {
        if (!tx && !ty) continue;
        drawCells(ctx, comp, g.x + tx * st.W * cell, g.y + ty * st.H * cell, cell, 0.45);
      }
    }
    ctx.fillStyle = '#000'; ctx.fillRect(g.x - 3, g.y - 3, st.W * cell + 6, st.H * cell + 6);
    for (var y = 0; y < st.H; y++) for (var x = 0; x < st.W; x++) {
      ctx.fillStyle = (x + y) & 1 ? '#22222a' : '#1b1b21';
      ctx.fillRect(g.x + x * cell, g.y + y * cell, cell, cell);
    }
    if (st.ghost) drawCells(ctx, st.ghost, g.x, g.y, cell, 0.28);
    drawCells(ctx, comp, g.x, g.y, cell, 1);
    if (st.preview) drawCells(ctx, st.preview, g.x, g.y, cell, 0.75);
    ctx.strokeStyle = 'rgba(255,255,255,0.05)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (var gx = 0; gx <= st.W; gx++) { ctx.moveTo(g.x + gx * cell + 0.5, g.y); ctx.lineTo(g.x + gx * cell + 0.5, g.y + st.H * cell); }
    for (var gy = 0; gy <= st.H; gy++) { ctx.moveTo(g.x, g.y + gy * cell + 0.5); ctx.lineTo(g.x + st.W * cell, g.y + gy * cell + 0.5); }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(233,189,12,0.9)'; ctx.lineWidth = 2;
    if (st.symX) { ctx.beginPath(); ctx.moveTo(g.x + st.W * cell / 2, g.y); ctx.lineTo(g.x + st.W * cell / 2, g.y + st.H * cell); ctx.stroke(); }
    if (st.symY) { ctx.beginPath(); ctx.moveTo(g.x, g.y + st.H * cell / 2); ctx.lineTo(g.x + st.W * cell, g.y + st.H * cell / 2); ctx.stroke(); }
    if (st.sel) {
      var sel = st.sel;
      ctx.fillStyle = 'rgba(70,130,255,0.25)';
      ctx.beginPath();
      Object.keys(sel).forEach(function (k) {
        var p = k.split(',').map(Number), X = g.x + p[0] * cell, Y = g.y + p[1] * cell;
        ctx.fillRect(X, Y, cell, cell);
        if (!sel[K(p[0] - 1, p[1])]) { ctx.moveTo(X, Y); ctx.lineTo(X, Y + cell); }
        if (!sel[K(p[0] + 1, p[1])]) { ctx.moveTo(X + cell, Y); ctx.lineTo(X + cell, Y + cell); }
        if (!sel[K(p[0], p[1] - 1)]) { ctx.moveTo(X, Y); ctx.lineTo(X + cell, Y); }
        if (!sel[K(p[0], p[1] + 1)]) { ctx.moveTo(X, Y + cell); ctx.lineTo(X + cell, Y + cell); }
      });
      ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.stroke();
      ctx.strokeStyle = '#fff'; ctx.setLineDash([4, 4]); ctx.stroke(); ctx.setLineDash([]);
    }
    if (st.lasso && st.lasso.length > 1) {
      ctx.strokeStyle = ACCENT; ctx.lineWidth = 2; ctx.setLineDash([5, 3]);
      ctx.beginPath();
      st.lasso.forEach(function (p, i) {
        var X = g.x + (p[0] + 0.5) * cell, Y = g.y + (p[1] + 0.5) * cell;
        if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y);
      });
      ctx.stroke(); ctx.setLineDash([]);
    }
    if (st.marks) {
      ctx.strokeStyle = '#ff3b3b'; ctx.lineWidth = 2;
      st.marks.forEach(function (p) {
        ctx.beginPath(); ctx.arc(g.x + (p[0] + 0.5) * cell, g.y + (p[1] + 0.5) * cell, cell * 0.95, 0, Math.PI * 2); ctx.stroke();
      });
    }
    if (st.gline) {
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(g.x + (st.gline[0][0] + 0.5) * cell, g.y + (st.gline[0][1] + 0.5) * cell);
      ctx.lineTo(g.x + (st.gline[1][0] + 0.5) * cell, g.y + (st.gline[1][1] + 0.5) * cell);
      ctx.stroke(); ctx.setLineDash([]);
    }
    if (st.brush && st.tool === 'pencil') {
      var cx = Math.floor((st.cursor.x - g.x) / cell), cy = Math.floor((st.cursor.y - g.y) / cell);
      if (inb(st, cx, cy)) {
        var gh = {};
        st.brush.forEach(function (b) { gh[K(cx + b[0], cy + b[1])] = b[2]; });
        drawCells(ctx, gh, g.x, g.y, cell, 0.5);
      }
    }
    drawPanels(ctx, st, lay, cfg);
    drawKeys(ctx, st);
    drawPopup(ctx, st);
    drawCursor(ctx, st);
  }

  /* ------------------------------------------------------------------
     기능별 데모
     ------------------------------------------------------------------ */
  var DEMOS = [];
  function D(def) { DEMOS.push(def); }

  // 1. 대칭
  D({
    id: 'sym', cat: '그리기 보조', icon: 'mirrorX', title: '좌우 · 상하 대칭', key: 'M / Shift+M',
    desc: '한쪽만 그리면 반대쪽에 거울처럼 같이 그려져요. 캐릭터 얼굴, 몸통, 아이템처럼 대칭인 그림을 절반의 시간에 그릴 수 있어요.',
    tips: ['대칭 축(노란 선)은 캔버스 정중앙이에요.', '연필·지우개·직선·도형·채우기·빛·쉐이딩 모두 대칭이 적용돼요.', '좌우와 상하를 같이 켜면 네 방향 대칭이에요.'],
    cfg: { tools: ['pencil'], btns: [{ id: 'symX', icon: 'mirrorX', label: '좌우' }, { id: 'symY', icon: 'mirrorY', label: '상하' }], panels: ['colors'], primary: C.skin, secondary: C.ink },
    tryIt: function () { setTool('pencil'); if (!PM.symX) pmSetAssist('symX', true); },
    script: function (b) {
      b.caption('상단 "그리기 보조"에서 [[mirrorX]] 좌우대칭을 켜요 (단축키 M)');
      b.click('btn:symX', function (st) { st.on.symX = st.symX = true; });
      b.caption('왼쪽 절반만 그리면 오른쪽에 거울처럼 같이 그려져요');
      b.drag(poly([[6, 2], [4, 3], [3, 5], [3, 9], [4, 11], [6, 13], [7, 13]]), 1700, function (st, p) { paint(st, p[0], p[1], st.primary); });
      b.fx(function (st) { st.primary = C.ink; });
      b.drag(poly([[5, 6], [5, 7]]), 400, function (st, p) { paint(st, p[0], p[1], st.primary); });
      b.drag(poly([[5, 10], [7, 11]]), 500, function (st, p) { paint(st, p[0], p[1], st.primary); });
      b.wait(500);
      b.caption('[[mirrorY]] 상하대칭까지 켜면 네 방향으로 대칭돼요 (Shift+M)');
      b.click('btn:symY', function (st) { st.on.symY = st.symY = true; });
      b.fx(function (st) { st.primary = C.yellow; });
      b.drag(poly([[1, 1], [2, 1], [2, 2]]), 600, function (st, p) { paint(st, p[0], p[1], st.primary); });
      b.wait(1400);
    }
  });

  // 2. 픽셀 퍼펙트
  var stairA = orthoPath([[1, 2], [3, 2], [4, 3], [5, 4], [6, 4], [7, 5], [7, 6]]);
  var stairB = stairA.map(function (p) { return [p[0] + 7, p[1] + 7]; });
  function ppCorners(path) {
    var out = [];
    for (var i = 1; i < path.length - 1; i++) {
      var a = path[i - 1], b = path[i], c = path[i + 1];
      if (Math.abs(a[0] - c[0]) === 1 && Math.abs(a[1] - c[1]) === 1) out.push(b);
    }
    return out;
  }
  D({
    id: 'pixelperfect', cat: '그리기 보조', icon: 'pp', title: '픽셀 퍼펙트', key: 'P',
    desc: '마우스로 곡선을 그리면 생기는 L자 군더더기 픽셀을 그리는 순간 자동으로 지워 줘요. 손으로 하나씩 지우던 작업이 사라져요.',
    tips: ['연필 두께가 1px일 때 동작해요.', '도트 외곽선, 머리카락, 곡선 라인 작업에서 특히 좋아요.'],
    cfg: { tools: ['pencil'], btns: [{ id: 'pp', icon: 'pp', label: '픽셀 퍼펙트' }], panels: ['colors'], primary: C.ink },
    tryIt: function () { setTool('pencil'); toolOptions.pencilSize = 1; updateToolRibbon(); if (!PM.pixelPerfect) pmSetAssist('pixelPerfect', true); },
    script: function (b) {
      b.caption('PP가 꺼진 상태로 곡선을 그려 볼게요');
      b.drag(stairA, 1500, function (st, p) { paint(st, p[0], p[1], st.primary); });
      b.fx(function (st) { st.marks = ppCorners(stairA); });
      b.caption('빨간 동그라미처럼 L자로 튀어나온 픽셀이 생겨 선이 두꺼워 보여요');
      b.wait(1800);
      b.fx(function (st) { st.marks = null; });
      b.caption('[[pp]] 픽셀퍼펙트를 켜고 (단축키 P) 같은 선을 다시 그리면…');
      b.click('btn:pp', function (st) { st.on.pp = true; });
      b.drag(stairB, 1500, function (st, p, i) {
        if (i === 0) st._pp = [];
        st._pp.push(p.slice());
        paint(st, p[0], p[1], st.primary);
        var a = st._pp;
        if (a.length >= 3) {
          var x = a[a.length - 3], m = a[a.length - 2], c = a[a.length - 1];
          if (Math.abs(x[0] - c[0]) === 1 && Math.abs(x[1] - c[1]) === 1) { setC(st, m[0], m[1], null); a.splice(a.length - 2, 1); }
        }
      });
      b.caption('그리는 즉시 모서리가 정리돼서 깔끔한 1px 선이 돼요');
      b.wait(2000);
    }
  });

  // 3. 타일 모드
  D({
    id: 'tile', cat: '그리기 보조', icon: 'tile', title: '타일 모드', key: 'T',
    desc: '그림을 3×3으로 반복해서 보여 주고, 가장자리를 넘어가게 그리면 반대편으로 이어서 그려져요. 이음매 없는 바닥·벽·패턴 타일을 만들 때 써요.',
    tips: ['주변 8칸은 미리보기라 클릭은 가운데 캔버스에서 시작하세요.', '드래그 중에는 밖으로 나가도 계속 이어서 그려져요.', '맵 메이커로 보낼 타일셋을 만들 때 특히 좋아요.'],
    cfg: { W: 8, H: 8, tileLayout: true, tools: ['pencil'], btns: [{ id: 'tile', icon: 'tile', label: '타일' }], panels: ['colors'], primary: C.dgreen, secondary: C.green },
    init: function (st) { fill(st, rectCells(0, 0, 7, 7, true), C.green); fill(st, [[1, 5], [2, 4], [5, 1]], C.slime); },
    tryIt: function () { if (!PM.tileMode) pmSetAssist('tileMode', true); setTool('pencil'); },
    script: function (b) {
      b.caption('[[tile]] 타일모드를 켜면 그림이 3×3으로 반복되어 보여요 (단축키 T)');
      b.click('btn:tile', function (st) { st.on.tile = st.tile = true; });
      b.wait(600);
      b.caption('오른쪽 가장자리를 넘어가게 그리면 왼쪽으로 이어져요');
      b.drag(poly([[3, 2], [6, 3], [11, 3]]), 1600, function (st, p) { paint(st, p[0], p[1], st.primary); });
      b.caption('아래로 넘어가도 위쪽으로 이어져요');
      b.drag(poly([[2, 5], [2, 10]]), 1100, function (st, p) { paint(st, p[0], p[1], st.primary); });
      b.caption('반복해도 끊김 없는 풀밭 타일 완성!');
      b.wait(1800);
    }
  });

  // 4. 알파 잠금
  D({
    id: 'alphalock', cat: '그리기 보조', icon: 'lock', title: '알파 잠금', key: 'L',
    desc: '이미 칠해진 픽셀 위에만 그려지게 레이어를 잠가요. 명암이나 무늬를 넣을 때 테두리 밖으로 넘치지 않아요.',
    tips: ['레이어 블록의 [[lock]] 버튼, 레이어 설정, 단축키 L 어느 것으로든 켤 수 있어요.', '레이어마다 따로 켜져요.', '연필·직선·도형·채우기·빛·그라데이션·사용자 브러시에 모두 적용돼요.'],
    cfg: { tools: ['pencil'], btns: [{ id: 'lock', icon: 'lock', label: '알파잠금' }], panels: ['colors', 'layers'], primary: C.sky, secondary: C.blue },
    init: function (st) { fill(st, discCells(8, 8, 6), C.blue); },
    tryIt: function () { var l = pmActiveLayer(); if (l && !l.alphaLock) pmToggleAlphaLock(l); },
    script: function (b) {
      b.caption('파란 공에 하이라이트를 넣으려고 해요');
      b.wait(600);
      b.caption('[[lock]] 알파잠금을 켜요 (단축키 L, 레이어 블록의 [[lock]] 버튼도 같아요)');
      b.click('btn:lock', function (st) { st.on.lock = true; layer(st).lock = true; });
      b.caption('공 바깥까지 대충 칠해도…');
      b.drag(poly([[0, 4], [15, 4]]), 1300, function (st, p) { paint(st, p[0], p[1], st.primary); paint(st, p[0], p[1] + 1, st.primary); });
      b.fx(function (st) { st.primary = C.ink; });
      b.drag(poly([[15, 12], [0, 12]]), 1300, function (st, p) { paint(st, p[0], p[1], st.primary); paint(st, p[0], p[1] + 1, st.primary); });
      b.caption('칠해진 공 안에만 색이 들어가요');
      b.wait(1800);
    }
  });

  // 5. 스포이드 · 투명 · 보조 색
  D({
    id: 'colors', cat: '색 · 팔레트', icon: 'dropper', title: '스포이드 · 투명 · 보조 색', key: 'R / 우클릭 · X',
    desc: '그리는 중에 우클릭하면 그 자리 색을 바로 집어요 (스포이드 도구는 R). 빈 칸(배경)을 찍으면 "투명"이 골라져서, 칠하면 지워지고 채우기는 투명으로 채워져요. X로 주 색과 보조 색을 바꿔요.',
    tips: ['연필·직선·도형·채우기·그라데이션 등 그리기 도구 사용 중 우클릭 = 스포이드예요. Alt+클릭도 같아요.', '투명일 때는 색 상자에 체크무늬가 보여요. 다른 색을 고르면 원래대로 칠해져요.', '보조 색은 그라데이션의 끝 색으로 쓰여요. 투명으로 두면 점점 사라지는 그라데이션이 돼요.', '팔레트·램프 칸을 우클릭하면 보조 색으로 지정돼요.'],
    cfg: { tools: ['pencil', 'eyedropper'], panels: ['colors'], primary: C.red, secondary: C.yellow },
    init: function (st) { fill(st, discCells(11, 11, 3.2), C.blue); },
    tryIt: function () { setTool('pencil'); pmHelpPulse('#eyedropperBtn'); },
    script: function (b) {
      b.caption('주 색(빨강)으로 선을 그려요');
      b.drag(poly([[1, 3], [14, 3]]), 1100, function (st, p) { paint(st, p[0], p[1], st.primary); });
      b.caption('파란 그림을 우클릭하면 그 색을 바로 집어요 (스포이드 · 단축키 R)');
      b.click([11, 11], function (st) { st.primary = C.blue; }, { button: 'right' });
      b.drag(poly([[1, 6], [8, 6]]), 800, function (st, p) { paint(st, p[0], p[1], st.primary); });
      b.caption('빈 칸(배경)을 우클릭하면 "투명"이 골라져요');
      b.click([4, 12], function (st) { st.primary = null; }, { button: 'right' });
      b.wait(500);
      b.caption('투명으로 그으면 지워져요. 채우기는 투명으로 채워요');
      b.drag(poly([[6, 1], [6, 8]]), 900, function (st, p) { paint(st, p[0], p[1], null); });
      b.caption('X로 주 색과 보조 색을 바꿔요');
      b.key('X', function (st) { var t = st.primary; st.primary = st.secondary; st.secondary = t; });
      b.drag(poly([[1, 9], [6, 9]]), 700, function (st, p) { paint(st, p[0], p[1], st.primary); });
      b.wait(1400);
    }
  });

  // 6. 팔레트
  var PICO = ['#000000', '#1d2b53', '#7e2553', '#008751', '#ab5236', '#5f574f', '#c2c3c7', '#fff1e8', '#ff004d', '#ffa300', '#ffec27', '#00e436', '#29adff', '#83769c', '#ff77a8', '#ffccaa'];
  var ENDESGA = ['#be4a2f', '#d77643', '#ead4aa', '#e4a672', '#b86f50', '#733e39', '#3e2731', '#a22633', '#e43b44', '#f77622', '#feae34', '#fee761', '#63c74d', '#3e8948', '#265c42', '#193c3e', '#124e89', '#0099db', '#2ce8f5', '#ffffff', '#c0cbdc', '#8b9bb4', '#5a6988', '#3a4466'];
  D({
    id: 'palette', cat: '색 · 팔레트', icon: 'palette', title: '팔레트 (프리셋 · 내 팔레트)', key: '',
    desc: '팔레트 패널의 "팔레트" 탭에서 PICO-8, Endesga 32 같은 유명 팔레트를 쓰거나 내 팔레트를 만들어 저장해요. Lospec에서 받은 .hex / .gpl 파일도 불러올 수 있어요.',
    tips: ['클릭은 주 색, 우클릭은 보조 색, Alt+클릭은 색 삭제예요.', '프리셋에 색을 추가하면 자동으로 "내 것" 복사본이 생겨요.', '"사용 색 → 새 팔레트"로 지금 그림의 색을 팔레트로 저장해요.', '내 팔레트는 이 브라우저에 저장돼요.'],
    cfg: { tools: ['pencil'], btns: [{ id: 'tab', label: '팔레트 탭' }, { id: 'add', label: '+ 색' }, { id: 'imp', label: '불러오기' }], panels: ['palette', 'colors'], palRows: 3, palName: 'PICO-8', palColors: PICO, primary: '#ffffff', secondary: '#000000' },
    tryIt: function () { var t = document.querySelector('.pm-pal-tab[data-tab="mine"]'); if (t) t.click(); pmHelpPulse('#palettePanel'); },
    script: function (b) {
      b.caption('팔레트 패널 위쪽의 "팔레트" 탭을 눌러요');
      b.click('btn:tab', function (st) { st.on.tab = true; });
      b.caption('색을 클릭하면 주 색이 돼요');
      b.click('pal:8', function (st) { st.primary = PICO[8]; });
      b.drag(poly([[2, 4], [13, 4]]), 900, function (st, p) { paint(st, p[0], p[1], st.primary); });
      b.caption('우클릭하면 보조 색이 돼요');
      b.click('pal:12', function (st) { st.secondary = PICO[12]; }, { button: 'right' });
      b.drag(poly([[2, 7], [13, 7]]), 900, function (st, p) { paint(st, p[0], p[1], st.secondary); }, { button: 'right' });
      b.caption('"불러오기"로 .hex · .gpl · .txt · .pal 팔레트 파일을 가져와요');
      b.click('btn:imp', function (st) { st.popup = { x: 230, y: 50, text: 'endesga-32.hex  불러오기 완료 (32색)' }; st.palName = 'endesga-32'; st.palColors = ENDESGA; });
      b.wait(1400);
      b.fx(function (st) { st.popup = null; });
      b.caption('"+ 색"으로 지금 주 색을 내 팔레트에 추가할 수도 있어요');
      b.click('pal:10', function (st) { st.primary = ENDESGA[10]; });
      b.drag(poly([[2, 10], [13, 10]]), 900, function (st, p) { paint(st, p[0], p[1], st.primary); });
      b.wait(1400);
    }
  });

  // 7. 휴 시프트 램프
  function sphere(st, ramp) {
    discCells(8, 8, 6.2).forEach(function (p) {
      var d = Math.hypot(p[0] + 0.5 - 5.5, p[1] + 0.5 - 5.5);
      var idx = clamp(Math.round(1 + d * 0.72), 1, 8);
      setC(st, p[0], p[1], ramp[idx]);
    });
  }
  D({
    id: 'ramp', cat: '색 · 팔레트', icon: 'ramp', title: '휴 시프트 램프', key: '',
    desc: '색상 설정 옆 10단계 램프에 휴 시프트를 적용해요. 어두운 쪽은 푸르게, 밝은 쪽은 노랗게 색조가 살짝 돌아가서 명암이 탁하지 않고 생생해 보여요.',
    tips: ['"휴 시프트" 체크박스로 켜고 끌 수 있어요 (기본: 켜짐).', '"→팔레트" 버튼으로 램프 10색을 내 팔레트에 넣어요.', '램프 칸을 우클릭하면 보조 색으로 지정돼요.'],
    cfg: { tools: ['pencil'], btns: [{ id: 'hue', icon: 'check', label: '휴 시프트' }], panels: ['ramp'] },
    init: function (st) { st.rampBase = '#c8403c'; },
    tryIt: function () { setTool('pencil'); pmHelpPulse('#pmHueShiftCheck'); },
    script: function (b) {
      b.caption('밝기만 바뀌는 기본 램프로 공을 칠하면…');
      b.anim(1200, function (st, p) { if (p > 0.1) sphere(st, rampColors(st.rampBase, false)); });
      b.caption('어두운 부분이 칙칙한 갈색이 돼요');
      b.wait(1400);
      b.caption('"휴 시프트"를 켜면 어두운 쪽은 보라로, 밝은 쪽은 주황으로 색조가 돌아가요');
      b.click('btn:hue', function (st) { st.on.hue = true; st.hue = true; });
      b.anim(1200, function (st, p) { sphere(st, rampColors(st.rampBase, p > 0.15)); });
      b.caption('같은 공인데 훨씬 생생하고 입체감 있어 보여요');
      b.wait(2200);
    }
  });

  // 8. 디더링
  D({
    id: 'dither', cat: '도구', icon: 'dither', title: '디더링 패턴', key: '',
    desc: '연필·직선·도형·채우기 옵션의 "패턴"에서 비율을 고르면 체크무늬처럼 칸을 건너뛰며 칠해요. 픽셀아트 특유의 그라데이션과 질감을 쉽게 표현해요.',
    tips: ['50%는 정확한 체크무늬, 25% · 12.5%는 은은한 그림자와 질감에 좋아요.', '패턴은 캔버스 기준으로 고정돼서 여러 번 칠해도 무늬가 어긋나지 않아요.', '알파 잠금과 함께 쓰면 그림 안에만 질감이 들어가요.'],
    cfg: { tools: ['shape'], btns: [{ id: 'd100', label: '패턴: 없음' }, { id: 'd50', label: '50%' }, { id: 'd25', label: '25%' }], panels: ['colors'], primary: C.purple, secondary: C.ink },
    init: function (st) { st.on.d100 = true; },
    tryIt: function () { setTool('shape'); toolOptions.dither = 50; toolOptions.shapeFill = true; updateToolRibbon(); },
    script: function (b) {
      var rectDrag = function (a, z, ms) {
        b.drag(poly([a, z]), ms, null, {
          frame: function (st, cur, done) {
            var cells = rectCells(a[0], a[1], cur[0], cur[1], true).filter(function (p) { return st.dither >= 100 || bayer(p[0], p[1]) < st.dither / 100; });
            if (done) { fill(st, cells, st.primary); st.preview = null; }
            else { st.preview = {}; cells.forEach(function (p) { st.preview[K(p[0], p[1])] = st.primary; }); }
          }
        });
      };
      b.caption('도형 도구 옵션의 "패턴"에서 50%를 골라요');
      b.click('btn:d50', function (st) { st.on = { d50: true }; st.dither = 50; });
      b.caption('채운 사각형을 그리면 체크무늬로 칠해져요');
      rectDrag([1, 1], [14, 6], 1200);
      b.caption('25%로 바꾸면 더 성긴 무늬 — 은은한 그림자에 좋아요');
      b.click('btn:d25', function (st) { st.on = { d25: true }; st.dither = 25; });
      rectDrag([1, 9], [14, 14], 1200);
      b.wait(1800);
    }
  });

  // 9. 그라데이션
  D({
    id: 'gradient', cat: '도구', icon: 'gradient', title: '그라데이션 도구', key: 'S',
    desc: '주 색에서 보조 색으로 드래그한 방향을 따라 디더링 그라데이션을 채워요. 하늘, 노을, 금속 광택처럼 넓은 면의 명암을 한 번에 넣어요.',
    tips: ['선택 영역이 있으면 그 안에, 없으면 클릭한 곳과 같은 색으로 이어진 영역에 칠해요.', '옵션에서 "디더링"을 끄면 두 색으로 딱 나뉘어요.', '알파 잠금이 켜져 있으면 칠해진 곳에만 들어가요.'],
    cfg: { tools: ['pencil', 'gradient'], panels: ['colors'], primary: '#29366f', secondary: '#ffcd75' },
    init: function (st) { fill(st, discCells(8, 8, 6.5), '#5d275d'); },
    tryIt: function () { setTool('gradient'); },
    script: function (b) {
      b.caption('그라데이션 도구를 골라요 (단축키 S)');
      b.click('tool:gradient', function (st) { st.tool = 'gradient'; });
      b.caption('주 색(남색) → 보조 색(노랑) 방향으로 드래그해요');
      var area = discCells(8, 8, 6.5);
      b.drag(poly([[3, 13], [13, 3]]), 1600, null, {
        frame: function (st, cur, done) {
          var a = [3, 13], vx = cur[0] - a[0], vy = cur[1] - a[1], l2 = vx * vx + vy * vy || 1;
          var out = {};
          area.forEach(function (p) {
            var t = clamp(((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / l2, 0, 1);
            out[K(p[0], p[1])] = t > bayer(p[0], p[1]) ? st.secondary : st.primary;
          });
          if (done) { Object.keys(out).forEach(function (k) { layer(st).cells[k] = out[k]; }); st.preview = null; st.gline = null; }
          else { st.preview = out; st.gline = [a, cur]; }
        }
      });
      b.caption('원 안(같은 색 영역)에만 디더링 그라데이션이 채워졌어요');
      b.wait(2200);
    }
  });

  // 10. 쉐이딩
  D({
    id: 'shade', cat: '도구', icon: 'shade', title: '쉐이딩 도구', key: 'D',
    desc: '이미 칠한 색을 문지르면 한 단계 어둡게, Shift를 누르고 문지르면 밝게 바꿔요. 색을 매번 고르지 않고 명암을 쌓아 올릴 수 있어요.',
    tips: ['한 획에 한 픽셀은 한 단계만 바뀌어요. 여러 번 문지르면 단계가 쌓여요.', '"자동 램프"는 색조까지 살짝 돌려 주고, "내 팔레트 기준"은 팔레트 안의 다음 색으로 바꿔요.', '빈 칸(투명)은 건드리지 않아요.'],
    cfg: { tools: ['pencil', 'shade'], panels: ['colors'], primary: C.mid, secondary: C.white },
    init: function (st) { fill(st, discCells(8, 8, 6.5), C.mid); },
    tryIt: function () { setTool('shade'); },
    script: function (b) {
      var shadeEach = function (dir) {
        return function (st, p, i) {
          if (i === 0) st._vis = {};
          [[0, 0], [1, 0], [0, 1]].forEach(function (o) {
            var x = p[0] + o[0], y = p[1] + o[1], k = K(x, y), c = layer(st).cells[k];
            if (!c || st._vis[k]) return;
            st._vis[k] = 1;
            layer(st).cells[k] = shiftHex(c, dir);
          });
        };
      };
      b.caption('쉐이딩 도구를 골라요 (단축키 D)');
      b.click('tool:shade', function (st) { st.tool = 'shade'; });
      b.caption('문지르면 한 단계 어두워져요');
      b.drag(ringPath(8, 8, 5, 10, 120), 1500, shadeEach(-1));
      b.caption('한 번 더 문지르면 한 단계 더 — 명암이 쌓여요');
      b.drag(ringPath(8, 8, 5.5, 30, 100), 1200, shadeEach(-1));
      b.caption('Shift를 누르고 문지르면 밝아져요');
      b.drag(ringPath(8, 8, 3, 190, 280), 1200, shadeEach(1), { mods: ['Shift'] });
      b.wait(2000);
    }
  });

  // 11. 외곽선
  function slime(st) {
    fill(st, discCells(8, 9.5, 5), C.slime);
    fill(st, rectCells(3, 10, 12, 13, true), C.slime);
    fill(st, [[6, 9], [10, 9]], C.ink);
  }
  function outline(st, eight) {
    var cells = layer(st).cells, add = [];
    var dirs = eight ? [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] : [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (var y = 0; y < st.H; y++) for (var x = 0; x < st.W; x++) {
      if (cells[K(x, y)]) continue;
      if (dirs.some(function (d) { return cells[K(x + d[0], y + d[1])]; })) add.push([x, y]);
    }
    fill(st, add, st.primary);
  }
  D({
    id: 'outline', cat: '도구', icon: 'outline', title: '외곽선 자동 추가', key: 'Shift+클릭: 8방향',
    desc: '편집/정렬의 "외곽선" 버튼을 누르면 현재 레이어 그림 둘레에 현재 색으로 1px 테두리를 둘러 줘요.',
    tips: ['기본은 상하좌우 4방향, Shift+클릭하면 대각선까지 8방향이에요.', '선택 영역이 있으면 그 안의 그림에만 외곽선을 넣어요.', '외곽선을 별도 레이어로 넣고 싶다면 그림 레이어를 복제한 뒤 쓰세요.'],
    cfg: { tools: ['pencil'], btns: [{ id: 'outline', icon: 'outline', label: '외곽선' }], panels: ['colors'], primary: C.black, secondary: C.white },
    init: function (st) { slime(st); },
    tryIt: function () { pmHelpPulse('#pmOutlineBtn'); },
    script: function (b) {
      b.caption('외곽선을 넣고 싶은 그림이에요. 주 색은 검정');
      b.wait(1000);
      b.caption('편집/정렬의 "외곽선"을 누르면 4방향 테두리가 생겨요');
      b.click('btn:outline', function (st) { outline(st, false); });
      b.wait(1500);
      b.caption('Shift+클릭하면 대각선까지 채운 8방향 외곽선 (되돌린 뒤 다시 해 볼게요)');
      b.key('Ctrl+Z', function (st) { layer(st).cells = {}; slime(st); });
      b.click('btn:outline', function (st) { outline(st, true); }, { mods: ['Shift'] });
      b.wait(2000);
    }
  });

  // 12. 변형
  function sword(st) {
    poly([[3, 12], [11, 4]]).forEach(function (p) { setC(st, p[0], p[1], C.gray); setC(st, p[0] + 1, p[1], '#c0cbdc'); });
    fill(st, [[4, 9], [5, 10], [6, 11], [3, 10]], C.yellow);
    fill(st, [[2, 13], [3, 13], [2, 12]], C.brown);
  }
  D({
    id: 'transform', cat: '도구', icon: 'rotate', title: '변형 (자유 회전 · 크기)', key: '',
    desc: '선택 영역(없으면 레이어 그림 전체)을 원하는 각도로 돌리거나 크기를 바꿔요. RotSprite 방식이라 회전해도 픽셀 모양이 뭉개지지 않아요.',
    tips: ['캔버스에서 실시간으로 미리 보면서 조절해요.', '-90° · 45° · 180° 같은 빠른 버튼과 50% · 200% 크기 버튼이 있어요.', '"최근접" 방식은 더 빠르지만 각진 결과가 나와요.', '취소하면 원래대로 돌아가요.'],
    cfg: { tools: ['select'], btns: [{ id: 'tf', icon: 'rotate', label: '변형' }], panels: ['slider'] },
    init: function (st) { sword(st); },
    tryIt: function () { pmHelpPulse('#pmTransformBtn'); },
    script: function (b) {
      b.caption('편집/정렬의 "변형"을 눌러요');
      b.click('btn:tf', function (st) { st.slider = { value: 0 }; st.rot = 0; });
      b.caption('각도 슬라이더를 움직이면 캔버스에서 바로 회전돼 보여요');
      b.move('slider:0.5', 500);
      var lay = b.lay;
      var from = targetPos(lay, 'slider:0.5'), to = targetPos(lay, 'slider:0.625');
      b.cur = to;
      b.anim(1600, function (st, p) {
        var e = ease(p), v = Math.round(e * 45);
        st.cursor = { x: from.x + (to.x - from.x) * e, y: from.y };
        if (p < 1) st.down = 'left';
        st.slider.value = v; st.rot = v;
      });
      b.caption('45° 회전 — 계단 모양 없이 깔끔한 픽셀 선이 유지돼요');
      b.wait(1600);
      var to2 = targetPos(lay, 'slider:0.25');
      b.anim(1600, function (st, p) {
        var e = ease(p), v = Math.round(45 + (-90 - 45) * e);
        st.cursor = { x: to.x + (to2.x - to.x) * e, y: to.y };
        if (p < 1) st.down = 'left';
        st.slider.value = v; st.rot = v;
      });
      b.cur = to2;
      b.caption('"적용"을 누르면 확정, "취소"면 원래대로');
      b.wait(1600);
    }
  });

  // 13. 선택
  D({
    id: 'select', cat: '선택 · 채우기', icon: 'wand', title: '선택: 마법봉 · 올가미 · 더하기/빼기', key: 'W · Ctrl+A · Ctrl+Shift+I',
    desc: '선택 도구 옵션에서 사각형 / 올가미 / 마법봉 / 같은 색 중 고를 수 있어요. Shift로 선택을 더하고 Alt로 빼요. 선택한 부분만 이동·복사·삭제·회전·변형돼요.',
    tips: ['마법봉: 클릭한 곳과 이어진 같은 색 / 같은 색: 떨어져 있어도 같은 색 전부.', '"오차" 값을 올리면 비슷한 색까지 선택돼요.', 'Ctrl+A 전체, Ctrl+Shift+I 반전, Esc / Ctrl+D 해제.', '[[flower]] 브러시로 버튼으로 선택한 그림을 연필 브러시로 쓸 수 있어요.'],
    cfg: { tools: ['select'], btns: [{ id: 'rect', icon: 'rectSel', label: '사각형' }, { id: 'lasso', icon: 'lasso', label: '올가미' }, { id: 'wand', icon: 'wand', label: '마법봉' }, { id: 'color', icon: 'sameColor', label: '같은색' }] },
    init: function (st) {
      st.on.rect = true;
      fill(st, rectCells(1, 1, 5, 5, true), C.red);
      fill(st, rectCells(8, 1, 12, 5, true), C.blue);
      fill(st, discCells(8, 11, 3.6), C.green);
      fill(st, [[2, 12], [3, 13], [13, 13]], C.yellow);
    },
    tryIt: function () { setTool('select'); PM.selMode = 'wand'; updateToolRibbon(); },
    script: function (b) {
      b.caption('선택 옵션에서 [[wand]] 마법봉을 골라요');
      b.click('btn:wand', function (st) { st.on = { wand: true }; });
      b.caption('그림을 클릭하면 이어진 같은 색 덩어리가 선택돼요');
      b.click([3, 3], function (st) { st.sel = cellSet(region(st, 3, 3)); });
      b.wait(500);
      b.caption('Shift+클릭으로 선택을 더해요');
      b.click([10, 3], function (st) { Object.assign(st.sel, cellSet(region(st, 10, 3))); }, { mods: ['Shift'] });
      b.wait(500);
      b.caption('Alt+클릭으로 선택에서 빼요');
      b.click([3, 3], function (st) { Object.keys(cellSet(region(st, 3, 3))).forEach(function (k) { delete st.sel[k]; }); }, { mods: ['Alt'] });
      b.wait(500);
      b.caption('[[lasso]] 올가미로는 원하는 모양을 자유롭게 감싸요');
      b.click('btn:lasso', function (st) { st.on = { lasso: true }; });
      var lassoPts = poly([[4, 7], [12, 7], [13, 13], [5, 15], [3, 11], [4, 7]]);
      b.drag(lassoPts, 1800, null, {
        frame: function (st, cur, done) {
          var idx = lassoPts.indexOf(cur);
          if (done) { st.lasso = null; st.sel = polyMask(st, lassoPts); }
          else st.lasso = lassoPts.slice(0, idx + 1);
        }
      });
      b.caption('Delete를 누르면 선택한 부분만 지워져요');
      b.key('Delete', function (st) { Object.keys(st.sel).forEach(function (k) { delete layer(st).cells[k]; }); st.sel = null; });
      b.wait(1500);
    }
  });

  // 14. 사용자 브러시
  var FLOWER = [[0, -1, C.red], [-1, 0, C.red], [1, 0, C.red], [0, 1, C.red], [0, 0, C.yellow]];
  D({
    id: 'brush', cat: '선택 · 채우기', icon: 'flower', title: '선택 영역 → 사용자 브러시', key: '',
    desc: '그려 둔 작은 그림을 선택하고 [[flower]] 브러시로 버튼을 누르면 연필이 그 모양의 도장이 돼요. 풀, 꽃, 별, 벽돌처럼 반복되는 무늬를 빠르게 찍어요.',
    tips: ['연필 옵션의 "색 입히기"를 켜면 브러시 모양에 현재 주 색을 입혀서 찍어요.', '"기본 브러시"로 원래 연필로 돌아가요.', '대칭·타일 모드와 같이 쓸 수 있어요.'],
    cfg: { tools: ['select', 'pencil'], btns: [{ id: 'brush', icon: 'flower', label: '브러시로' }], panels: ['colors'], primary: C.red, secondary: C.yellow },
    init: function (st) { st.tool = 'select'; FLOWER.forEach(function (f) { setC(st, 2 + f[0], 2 + f[1], f[2]); }); },
    tryIt: function () { setTool('select'); PM.selMode = 'rect'; updateToolRibbon(); },
    script: function (b) {
      b.caption('브러시로 쓸 꽃 그림을 사각형으로 선택해요');
      b.drag(poly([[1, 1], [3, 3]]), 800, null, { frame: function (st, cur) { st.sel = cellSet(rectCells(1, 1, cur[0], cur[1], true)); } });
      b.caption('선택 옵션의 [[flower]] 브러시로 버튼을 눌러요');
      b.click('btn:brush', function (st) { st.brush = FLOWER; st.sel = null; st.tool = 'pencil'; });
      b.caption('이제 클릭할 때마다 꽃이 도장처럼 찍혀요');
      [[7, 4], [12, 3], [5, 9], [10, 8], [13, 12], [3, 13], [8, 13]].forEach(function (c) {
        b.click(c, function (st) { FLOWER.forEach(function (f) { setC(st, c[0] + f[0], c[1] + f[1], f[2]); }); }, { moveMs: 380, after: 120 });
      });
      b.wait(1600);
    }
  });

  // 15. 채우기 색 교체
  function bucketFrames(st) {
    for (var f = 0; f < 3; f++) {
      fill(st, rectCells(0, 13, 15, 15, true), C.brown, f, 0);
      fill(st, discCells(4 + f * 4, 7 - f, 2.3), C.red, f, 0);
      fill(st, [[13 - f, 3], [2, 11 - f]], C.red, f, 0);
    }
  }
  D({
    id: 'bucket', cat: '선택 · 채우기', icon: 'bucket', title: '채우기: 같은 색 전체 · 모든 프레임', key: '',
    desc: '채우기 옵션에서 "같은 색 전체"를 고르면 떨어져 있어도 같은 색을 전부 바꿔요(색 교체). "모든 프레임"까지 켜면 애니메이션 전체의 색이 한 번에 바뀌어요.',
    tips: ['캐릭터 옷 색, 팀 색 바꾸기에 딱이에요.', '"모든 프레임"은 같은 위치(순서)의 레이어에 적용돼요.', 'Ctrl+Z 한 번으로 모든 프레임이 함께 되돌아가요.', '패턴(디더)도 함께 적용할 수 있어요.'],
    cfg: { tools: ['bucket'], btns: [{ id: 'global', label: '같은 색 전체' }, { id: 'all', label: '모든 프레임' }], panels: ['frames', 'colors'], frames: 3, primary: C.green, secondary: C.ink },
    init: function (st) { bucketFrames(st); st.on.cont = true; },
    tryIt: function () { setTool('bucket'); PM.bucketGlobal = true; updateToolRibbon(); },
    script: function (b) {
      b.caption('채우기 옵션에서 "같은 색 전체"를 골라요');
      b.click('btn:global', function (st) { st.on.global = true; });
      b.caption('"모든 프레임"도 켜요');
      b.click('btn:all', function (st) { st.on.all = true; });
      b.caption('빨간 공을 클릭하면…');
      b.click([4, 7], function (st) {
        st.frames.forEach(function (fr) {
          var c = fr.layers[0].cells;
          Object.keys(c).forEach(function (k) { if (c[k] === C.red) c[k] = st.primary; });
        });
      });
      b.caption('떨어진 빨간 점까지, 세 프레임 모두 초록색으로 바뀌었어요');
      b.wait(900);
      b.click('frame:1', function (st) { st.af = 1; }, { moveMs: 450 });
      b.click('frame:2', function (st) { st.af = 2; }, { moveMs: 400 });
      b.wait(1600);
    }
  });

  // 16. 프레임 길이 · 구간 · 핑퐁
  function ballFrames(st) {
    var ys = [3, 6, 9, 11];
    for (var f = 0; f < 4; f++) {
      fill(st, rectCells(0, 14, 15, 15, true), C.dgreen, f, 0);
      fill(st, discCells(8, ys[f] + 1.5, f === 3 ? 2.2 : 2.5), C.red, f, 0);
      if (f === 3) fill(st, rectCells(5, 13, 10, 13, true), C.red, f, 0);
    }
  }
  D({
    id: 'anim', cat: '애니메이션', icon: 'timer', title: '프레임 길이 · 구간 · 핑퐁', key: '',
    desc: '프레임마다 보여 줄 시간(ms)을 따로 정하고, idle·walk 같은 구간을 만들어 그 부분만 반복 재생해요. 핑퐁을 켜면 끝까지 갔다가 거꾸로 돌아와요.',
    tips: ['프레임 블록 오른쪽 아래의 [[timer]] 버튼으로 길이를 정해요. 비워 두면 FPS 기본값이에요.', '[[tag]] 구간 관리 창에서 프레임 줄을 드래그해 구간을 만들고 이름·범위·색을 바로 고칠 수 있어요.', '하단 프레임 줄의 [[gear]] 애니메이션 설정에서 FPS·구간·핑퐁·어니언 스키닝을 한 번에 관리해요.', '재생, 미리보기, GIF 저장 모두 구간·길이·핑퐁을 따라가요.', '구간 색은 프레임 번호 색으로도 표시돼요.', '통합 PNG / 개별 프레임 저장은 항상 전체 프레임을 내보내요.'],
    cfg: { tools: ['pencil'], btns: [{ id: 'tag', icon: 'tag', label: '구간 관리' }, { id: 'pp', icon: 'pingpong', label: '핑퐁' }, { id: 'play', icon: 'play', label: '재생' }], panels: ['frames'], frames: 4 },
    init: function (st) { ballFrames(st); },
    tryIt: function () { pmHelpPulse('#pmAnimSettingsBtn'); },
    script: function (b) {
      b.caption('공이 떨어져 찌그러지는 4프레임 애니메이션이에요');
      b.wait(800);
      b.caption('4번 프레임의 [[timer]] 버튼을 눌러 이 프레임만 250ms 동안 보여 주게 해요');
      b.click('timer:3', function (st) { st.popup = { x: 380, y: 210, text: '이 프레임을 보여줄 시간(ms)\n250' }; });
      b.wait(1100);
      b.fx(function (st) { st.popup = null; st.frames[3].dur = 250; });
      b.wait(400);
      b.caption('[[tag]] 구간 관리 창에서 2~4번 프레임을 드래그해 "bounce" 구간을 만들어요');
      b.click('btn:tag', function (st) { st.popup = { x: 120, y: 50, text: '구간 관리\n프레임 2–4 드래그 → 새 구간\n이름: bounce' }; });
      b.wait(1100);
      b.fx(function (st) { st.popup = null; st.tags = [{ from: 1, to: 3, name: 'bounce', color: '#4fc3f7' }]; });
      b.caption('핑퐁을 켜면 2→3→4→3→2… 처럼 왕복해요');
      b.click('btn:pp', function (st) { st.on.pp = true; });
      b.caption('재생하면 구간·길이·핑퐁이 그대로 적용돼요 (GIF 저장도 똑같이)');
      b.click('btn:play', function (st) { st.on.play = true; });
      var seq = [1, 2, 3, 2], durs = [166, 166, 250, 166];
      b.anim(4200, function (st, p) {
        var t = p * 4200, i = 0, acc = 0;
        while (true) { var d = durs[i % 4]; if (acc + d > t) break; acc += d; i++; }
        st.playIdx = seq[i % 4];
        if (p >= 1) st.playIdx = null;
      });
      b.wait(400);
    }
  });

  // 17. 링크 프레임
  function hero(st, f) {
    fill(st, rectCells(6, 6, 9, 11, true), C.blue, f, 0);
    fill(st, rectCells(6, 3, 9, 5, true), C.skin, f, 0);
    fill(st, [[7, 4], [9, 4]], C.ink, f, 0);
    fill(st, rectCells(6, 12, 6, 14, true), C.ink, f, 0);
    fill(st, rectCells(9, 12, 9, 14, true), C.ink, f, 0);
  }
  D({
    id: 'link', cat: '애니메이션', icon: 'link', title: '링크 프레임', key: '',
    desc: '[[link]] 링크 복제로 만든 프레임은 원본과 그림을 공유해요. 한쪽을 고치면 링크된 모든 프레임이 같이 바뀌어서, 배경이나 몸통처럼 여러 프레임에 공통인 부분을 한 번에 수정해요.',
    tips: ['링크는 레이어 단위예요. 레이어 이름 앞의 [[link]] 표시로 확인할 수 있어요.', '같은 버튼이 링크된 프레임에서는 "링크 해제"로 바뀌어요.', '프로젝트 저장/갤러리 저장 후에도 링크가 유지돼요.'],
    cfg: { tools: ['pencil'], btns: [{ id: 'link', icon: 'link', label: '링크 복제' }, { id: 'unlink', label: '링크 해제' }], panels: ['frames', 'colors'], frames: 2, frames0: 1, primary: C.red, secondary: C.ink },
    init: function (st) { hero(st, 0); },
    tryIt: function () { pmHelpPulse('#pmLinkDupBtn'); },
    script: function (b) {
      b.caption('[[link]] 링크 복제를 누르면 링크된 복사본 프레임이 바로 뒤에 생겨요');
      b.click('btn:link', function (st) {
        var src = st.frames[0];
        src.linked = true;
        st.frames.push({ dur: null, linked: true, layers: [{ name: '레이어 1', cells: Object.assign({}, src.layers[0].cells), blend: 'normal', lock: false }] });
        st.af = 1;
      });
      b.caption('복사본(2번)에 빨간 모자를 그리면…');
      b.drag(poly([[5, 2], [10, 2]]), 900, function (st, p) { paint(st, p[0], p[1], st.primary); });
      b.drag(poly([[6, 1], [9, 1]]), 600, function (st, p) { paint(st, p[0], p[1], st.primary); });
      b.caption('1번 원본 프레임에도 똑같이 그려져요');
      b.click('frame:0', function (st) { st.af = 0; });
      b.wait(1500);
      b.caption('같은 버튼이 "링크 해제"로 바뀌어요. 풀면 다시 프레임마다 따로 그려요');
      b.click('btn:unlink', function (st) { st.frames.forEach(function (fr) { fr.linked = false; }); });
      b.wait(1400);
    }
  });

  // 18. 블렌드 모드 · 병합
  function scene(st) {
    fill(st, rectCells(0, 0, 15, 15, true), '#94c5f8', 0, 0);
    fill(st, discCells(11, 4, 2.6), C.yellow, 0, 0);
    fill(st, rectCells(0, 11, 15, 15, true), C.green, 0, 0);
    fill(st, rectCells(3, 7, 6, 11, true), '#e8b796', 0, 0);
    fill(st, rectCells(2, 6, 7, 6, true), C.red, 0, 0);
    fill(st, rectCells(0, 10, 9, 15, true), '#8a7ad6', 0, 1);
  }
  D({
    id: 'blend', cat: '레이어 · 기타', icon: 'blend', title: '블렌드 모드 · 레이어 병합', key: '',
    desc: '레이어 [[gear]] 설정에서 블렌드 모드를 고르면 아래 레이어와 섞이는 방식이 바뀌어요. 곱하기로 그림자, 스크린·더하기로 빛을 따로 그릴 수 있어요. "아래 레이어와 병합"으로 결과를 한 장으로 합쳐요.',
    tips: ['보통·곱하기·스크린·오버레이·어둡게·밝게·닷지·번·차이·더하기·색조·색상 12종.', 'PNG / GIF로 내보낼 때도 블렌드와 레이어 투명도가 그대로 반영돼요.', '병합도 Ctrl+Z로 되돌릴 수 있어요.'],
    cfg: { tools: ['pencil'], btns: [{ id: 'gear', icon: 'gear', label: '레이어 설정' }, { id: 'merge', label: '아래 레이어와 병합' }], panels: ['layers'], layers: 2 },
    init: function (st) { scene(st); st.frames[0].layers[1].name = '그림자'; st.frames[0].layers[0].name = '배경'; },
    tryIt: function () { pmHelpPulse('#layerList'); },
    script: function (b) {
      b.caption('"그림자" 레이어가 보통 모드라 아래 그림을 덮어 버려요');
      b.wait(1200);
      b.caption('레이어 [[gear]] 설정에서 블렌드 모드를 "곱하기"로 바꾸면…');
      b.click('btn:gear', function (st) { st.popup = { x: 120, y: 44, text: '블렌드 모드\n보통\n곱하기\n스크린\n오버레이\n…', hl: 1 }; });
      b.wait(500);
      b.fx(function (st) { st.popup.hl = 2; });
      b.wait(800);
      b.fx(function (st) { st.popup = null; st.frames[0].layers[1].blend = 'multiply'; });
      b.caption('아래 색과 곱해져서 자연스러운 그림자가 돼요');
      b.wait(1800);
      b.caption('"아래 레이어와 병합"으로 두 레이어를 하나로 합쳐요');
      b.click('btn:merge', function (st) {
        var fr = st.frames[0], comp = composite(st, 0);
        fr.layers = [{ name: '배경', cells: comp, blend: 'normal', lock: false }];
        st.al = 0;
      });
      b.wait(1800);
    }
  });

  // 19. 참조 이미지
  var catGhost = (function () {
    var g = {};
    ringPath(8, 9, 5.5, 0, 360).forEach(function (p) { g[K(p[0], p[1])] = '#ffffff'; });
    poly([[3, 6], [3, 1], [6, 4]]).concat(poly([[12, 6], [12, 1], [9, 4]])).forEach(function (p) { g[K(p[0], p[1])] = '#ffffff'; });
    [[6, 8], [10, 8], [8, 10]].forEach(function (p) { g[K(p[0], p[1])] = '#ffffff'; });
    return g;
  })();
  D({
    id: 'reference', cat: '레이어 · 기타', icon: 'image', title: '참조 이미지 (밑그림)', key: '',
    desc: '설정 패널의 "참조 이미지 → 불러오기"로 사진이나 스케치를 캔버스에 반투명하게 깔아 두고 따라 그려요. 저장이나 내보내기에는 들어가지 않아요.',
    tips: ['투명도 슬라이더로 진하기를 조절해요.', '"그림 위에 표시"를 켜면 그림 위에 겹쳐 보여요.', '"제거"로 언제든 치울 수 있어요.'],
    cfg: { tools: ['pencil'], btns: [{ id: 'ref', icon: 'image', label: '참조 이미지 불러오기' }], panels: ['colors'], primary: C.ink, secondary: C.white },
    tryIt: function () { var p = document.getElementById('postPanel'); if (p && p.classList.contains('collapsed')) document.getElementById('togglePostBtn').click(); setTimeout(function () { pmHelpPulse('#pmRefLoadBtn'); }, 350); },
    script: function (b) {
      b.caption('[[gear]] 설정 패널의 참조 이미지 칸을 누르거나 그림을 끌어다 놓아요');
      b.click('btn:ref', function (st) { st.ghost = catGhost; });
      b.wait(600);
      b.caption('반투명한 밑그림 선을 따라 그리기만 하면 돼요');
      b.drag(ringPath(8, 9, 5.5, -90, 270), 2600, function (st, p) { paint(st, p[0], p[1], st.primary); });
      b.drag(poly([[3, 6], [3, 1], [6, 4]]), 700, function (st, p) { paint(st, p[0], p[1], st.primary); });
      b.drag(poly([[12, 6], [12, 1], [9, 4]]), 700, function (st, p) { paint(st, p[0], p[1], st.primary); });
      b.caption('밑그림은 저장·내보내기에 포함되지 않아요');
      b.fx(function (st) { st.ghost = null; });
      b.wait(1800);
    }
  });

  var CATS = ['그리기 보조', '도구', '색 · 팔레트', '선택 · 채우기', '애니메이션', '레이어 · 기타'];

  var SHORTCUTS = [
    ['그리기 (1·2·3·4)', [['1', '연필'], ['2', '직선'], ['3', '지우개'], ['4', '도형']]],
    ['도구 (Q·W·E)', [['Q', '손 (화면 이동)'], ['W', '선택'], ['E', '선택 영역 이동']]],
    ['채색 (A·S·D·F)', [['A', '채우기'], ['S', '그라데이션'], ['D', '쉐이딩 (Shift: 밝게)'], ['F', '빛']]],
    ['스포이드 · 색', [['R', '스포이드 도구'], ['우클릭', '그리는 중 바로 스포이드'], ['Alt+클릭', '빠른 스포이드'], ['빈 칸 찍기', '투명 선택 (칠하면 지움)'], ['X', '주 색 ↔ 보조 색 바꾸기']]],
    ['그리기 보조', [['M', '좌우 대칭'], ['Shift+M', '상하 대칭'], ['P', '픽셀 퍼펙트'], ['T', '타일 모드'], ['L', '현재 레이어 알파 잠금'], ['[ / ]', '브러시 두께 −/+']]],
    ['선택', [['Ctrl+A', '전체 선택'], ['Ctrl+Shift+I', '선택 반전'], ['Esc / Ctrl+D', '선택 해제'], ['Shift+클릭', '선택 더하기'], ['Alt+클릭', '선택 빼기'], ['Delete', '선택 영역 지우기'], ['Ctrl+C / X / V', '복사 / 잘라내기 / 붙여넣기']]],
    ['편집 · 보기', [['Ctrl+Z / Ctrl+Y', '되돌리기 / 다시 실행'], ['Z / C', '이전 / 다음 프레임'], ['0', '화면 위치·확대 초기화'], ['휠', '확대 / 축소'], ['F1 · ?', '이 사용법 창 열기']]]
  ];

  /* ------------------------------------------------------------------
     플레이어
     ------------------------------------------------------------------ */
  function compile(demo) {
    var b = new Builder(demo);
    demo.script(b);
    b.wait(600);
    return { lay: b.lay, actions: b.actions, steps: b.steps, total: b.t };
  }

  var ui = null;
  var player = { demo: null, comp: null, t: 0, playing: false, speed: 1, last: 0, raf: null, endHold: 0, lastStep: -1 };

  function renderAt(t) {
    var comp = player.comp, demo = player.demo;
    var st = freshState(demo);
    for (var i = 0; i < comp.actions.length; i++) {
      var a = comp.actions[i];
      if (a.s > t) break;
      var p = a.d ? clamp((t - a.s) / a.d, 0, 1) : 1;
      // 클릭·키·보조키 표시는 '진행 중인' 동작에서만 보이도록 매번 초기화
      st.down = null; st.keys = []; st.mods = []; st.ring = null;
      a.apply(st, p);
    }
    render(ui.ctx, st, comp.lay, demo.cfg);
    if (ui.caption.dataset.raw !== st.caption) {
      ui.caption.dataset.raw = st.caption;
      ui.caption.innerHTML = rich(st.caption);
      ui.caption.classList.remove('hm-cap-in');
      void ui.caption.offsetWidth;
      ui.caption.classList.add('hm-cap-in');
    }
    // 진행 표시
    ui.seek.value = String(Math.round(t / comp.total * 1000));
    ui.seekFill.style.width = (t / comp.total * 100) + '%';
    ui.time.textContent = fmt(t) + ' / ' + fmt(comp.total);
    var cur = -1;
    comp.steps.forEach(function (s, i) { if (t >= s.t) cur = i; });
    if (cur !== player.lastStep) {
      player.lastStep = cur;
      Array.prototype.forEach.call(ui.steps.children, function (li, i) {
        li.classList.toggle('done', i < cur);
        li.classList.toggle('current', i === cur);
      });
    }
  }

  // [[아이콘이름]] 표시를 픽셀 아이콘으로 바꿔서 HTML 로
  function rich(text) {
    return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/\[\[(\w+)\]\]/g, function (m, n) { return pmIcon(n, 12, 'hm-inline-ic'); });
  }

  function fmt(ms) { var s = Math.floor(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }

  function tick(now) {
    player.raf = null;
    if (!ui || !ui.root.classList.contains('open')) return;
    var dt = player.last ? now - player.last : 16;
    player.last = now;
    if (player.playing) {
      if (player.t >= player.comp.total) {
        player.endHold += dt;
        if (player.endHold > 1300) { player.t = 0; player.endHold = 0; }
      } else {
        player.t = Math.min(player.comp.total, player.t + dt * player.speed);
      }
      renderAt(player.t);
    }
    player.raf = requestAnimationFrame(tick);
  }

  function setPlaying(on) {
    player.playing = on;
    ui.playBtn.innerHTML = on ? pmIcon('pause', 12) : pmIcon('play', 12);
    ui.playBtn.title = on ? '일시정지 (Space)' : '재생 (Space)';
    ui.bigPlay.classList.toggle('show', !on);
    player.last = 0;
    if (!player.raf) player.raf = requestAnimationFrame(tick);
  }

  function seek(t) {
    player.t = clamp(t, 0, player.comp.total);
    player.endHold = 0;
    renderAt(player.t);
  }

  /* ------------------------------------------------------------------
     창 UI
     ------------------------------------------------------------------ */
  function buildUI() {
    var root = document.createElement('div');
    root.id = 'helpModal';
    root.className = 'hm-overlay';
    root.innerHTML =
      '<div class="hm-window" role="dialog" aria-label="기능 사용법">' +
        '<aside class="hm-side">' +
          '<div class="hm-brand"><span class="hm-brand-icon">?</span><div><b>기능 사용법</b><small>Pixel-meow 3.1</small></div></div>' +
          '<input class="hm-search" type="text" placeholder="기능 검색 (예: 대칭, 팔레트)">' +
          '<nav class="hm-list"></nav>' +
        '</aside>' +
        '<section class="hm-main">' +
          '<header class="hm-head">' +
            '<div class="hm-head-text"><div class="hm-cat"></div><h2 class="hm-title"></h2></div>' +
            '<span class="hm-key"></span>' +
            '<div class="hm-nav"><button class="hm-prev" title="이전 기능">' + pmIcon('prev', 12) + '</button><button class="hm-next" title="다음 기능">' + pmIcon('next', 12) + '</button></div>' +
            '<button class="hm-close" title="닫기 (Esc)">' + pmIcon('close', 12) + '</button>' +
          '</header>' +
          '<div class="hm-body">' +
            '<p class="hm-desc"></p>' +
            '<div class="hm-player">' +
              '<div class="hm-screen">' +
                '<canvas class="hm-canvas"></canvas>' +
                '<div class="hm-caption"></div>' +
                '<button class="hm-bigplay" title="재생">' + pmIcon('play', 26) + '</button>' +
              '</div>' +
              '<div class="hm-controls">' +
                '<button class="hm-play" title="일시정지 (Space)">' + pmIcon('pause', 12) + '</button>' +
                '<button class="hm-restart" title="처음부터">' + pmIcon('restart', 12) + '</button>' +
                '<div class="hm-seek-wrap"><div class="hm-seek-fill"></div><input class="hm-seek" type="range" min="0" max="1000" value="0"></div>' +
                '<span class="hm-time">0:00 / 0:00</span>' +
                '<select class="hm-speed" title="재생 속도"><option value="0.5">0.5×</option><option value="1" selected>1×</option><option value="1.5">1.5×</option><option value="2">2×</option></select>' +
              '</div>' +
            '</div>' +
            '<div class="hm-bottom">' +
              '<div class="hm-steps-box"><div class="hm-box-title">따라 하기</div><ol class="hm-steps"></ol></div>' +
              '<div class="hm-tips-box"><div class="hm-box-title">' + pmIcon('bulb', 12) + ' 팁</div><ul class="hm-tips"></ul>' +
                '<button class="hm-try">직접 해보기 →</button></div>' +
            '</div>' +
            '<div class="hm-shortcuts"></div>' +
          '</div>' +
        '</section>' +
      '</div>';
    document.body.appendChild(root);

    var q = function (s) { return root.querySelector(s); };
    var canvas = q('.hm-canvas');
    var dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    canvas.width = SW * dpr; canvas.height = SH * dpr;
    var ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);

    ui = {
      root: root, ctx: ctx, canvas: canvas,
      list: q('.hm-list'), search: q('.hm-search'),
      cat: q('.hm-cat'), title: q('.hm-title'), key: q('.hm-key'), desc: q('.hm-desc'),
      caption: q('.hm-caption'), bigPlay: q('.hm-bigplay'),
      playBtn: q('.hm-play'), seek: q('.hm-seek'), seekFill: q('.hm-seek-fill'), time: q('.hm-time'), speed: q('.hm-speed'),
      steps: q('.hm-steps'), tips: q('.hm-tips'), tryBtn: q('.hm-try'),
      player: q('.hm-player'), bottom: q('.hm-bottom'), shortcuts: q('.hm-shortcuts')
    };

    // 목록
    var html = '';
    CATS.forEach(function (cat) {
      html += '<div class="hm-group" data-cat="' + cat + '"><div class="hm-group-title">' + cat + '</div>';
      DEMOS.filter(function (d) { return d.cat === cat; }).forEach(function (d) {
        html += '<button class="hm-item" data-id="' + d.id + '"><span class="hm-item-icon">' + pmIcon(d.icon, 13) + '</span><span class="hm-item-name">' + d.title + '</span>' +
          (d.key && d.key.split(' ')[0].length <= 3 ? '<span class="hm-item-key">' + d.key.split(' ')[0] + '</span>' : '') + '</button>';
      });
      html += '</div>';
    });
    html += '<div class="hm-group" data-cat="단축키"><div class="hm-group-title">모아 보기</div><button class="hm-item" data-id="shortcuts"><span class="hm-item-icon">' + pmIcon('keyboard', 13) + '</span><span class="hm-item-name">단축키 전체</span></button></div>';
    ui.list.innerHTML = html;
    ui.list.addEventListener('click', function (e) {
      var it = e.target.closest('.hm-item');
      if (it) select(it.dataset.id);
    });

    ui.search.addEventListener('input', function () {
      var v = ui.search.value.trim().toLowerCase();
      root.querySelectorAll('.hm-item').forEach(function (it) {
        var d = DEMOS.find(function (x) { return x.id === it.dataset.id; });
        var hay = (it.textContent + ' ' + (d ? d.desc + ' ' + d.tips.join(' ') : '단축키 키보드')).toLowerCase();
        it.style.display = !v || hay.indexOf(v) !== -1 ? '' : 'none';
      });
      root.querySelectorAll('.hm-group').forEach(function (g) {
        var any = Array.prototype.some.call(g.querySelectorAll('.hm-item'), function (i) { return i.style.display !== 'none'; });
        g.style.display = any ? '' : 'none';
      });
    });

    ui.playBtn.addEventListener('click', function () { setPlaying(!player.playing); });
    ui.bigPlay.addEventListener('click', function () { if (player.t >= player.comp.total) seek(0); setPlaying(true); });
    canvas.addEventListener('click', function () { setPlaying(!player.playing); });
    q('.hm-restart').addEventListener('click', function () { seek(0); setPlaying(true); });
    ui.seek.addEventListener('input', function () { seek(ui.seek.value / 1000 * player.comp.total); });
    ui.seek.addEventListener('pointerdown', function () { ui.wasPlaying = player.playing; setPlaying(false); });
    ui.seek.addEventListener('pointerup', function () { if (ui.wasPlaying) setPlaying(true); });
    ui.speed.addEventListener('change', function () { player.speed = parseFloat(ui.speed.value) || 1; });
    ui.steps.addEventListener('click', function (e) {
      var li = e.target.closest('li');
      if (!li) return;
      seek(+li.dataset.t + 1);
      setPlaying(true);
    });
    q('.hm-close').addEventListener('click', close);
    root.addEventListener('pointerdown', function (e) { if (e.target === root) close(); });
    q('.hm-prev').addEventListener('click', function () { step(-1); });
    q('.hm-next').addEventListener('click', function () { step(1); });
    ui.tryBtn.addEventListener('click', function () {
      var d = player.demo;
      close();
      if (d && d.tryIt) { try { d.tryIt(); } catch (err) { console.error(err); } }
    });

    // 단축키 표
    ui.shortcuts.innerHTML = SHORTCUTS.map(function (g) {
      return '<div class="hm-sc-group"><div class="hm-box-title">' + g[0] + '</div>' +
        g[1].map(function (r) { return '<div class="hm-sc-row"><span class="hm-kbd">' + r[0].split(' / ').join('</span> <span class="hm-sep">/</span> <span class="hm-kbd">') + '</span><span>' + r[1] + '</span></div>'; }).join('') + '</div>';
    }).join('');
  }

  var ORDER = function () { return DEMOS.map(function (d) { return d.id; }).concat(['shortcuts']); };
  var currentId = null;

  function step(dir) {
    var o = ORDER(), i = o.indexOf(currentId);
    select(o[(i + dir + o.length) % o.length]);
  }

  function select(id) {
    currentId = id;
    try { localStorage.setItem('pixelmeow_help_last', id); } catch (e) {}
    ui.root.querySelectorAll('.hm-item').forEach(function (it) { it.classList.toggle('active', it.dataset.id === id); });
    var active = ui.root.querySelector('.hm-item.active');
    if (active && active.scrollIntoView) active.scrollIntoView({ block: 'nearest' });

    if (id === 'shortcuts') {
      setPlaying(false);
      ui.cat.textContent = '모아 보기';
      ui.title.textContent = '단축키 전체';
      ui.key.style.display = 'none';
      ui.desc.textContent = '자주 쓰는 키를 손에 익히면 작업 속도가 훨씬 빨라져요. 입력창에 글자를 치고 있을 때는 단축키가 동작하지 않아요.';
      ui.player.style.display = 'none';
      ui.bottom.style.display = 'none';
      ui.shortcuts.style.display = 'grid';
      return;
    }
    var d = DEMOS.find(function (x) { return x.id === id; }) || DEMOS[0];
    currentId = d.id;
    ui.player.style.display = '';
    ui.bottom.style.display = '';
    ui.shortcuts.style.display = 'none';
    ui.cat.textContent = d.cat;
    ui.title.textContent = d.title;
    ui.key.textContent = d.key || '';
    ui.key.style.display = d.key ? '' : 'none';
    ui.desc.innerHTML = rich(d.desc);
    ui.tips.innerHTML = d.tips.map(function (t) { return '<li>' + rich(t) + '</li>'; }).join('');
    player.demo = d;
    player.comp = compile(d);
    player.lastStep = -2;
    ui.steps.innerHTML = player.comp.steps.map(function (s, i) {
      return '<li data-t="' + s.t + '"><span class="hm-step-n">' + (i + 1) + '</span><span>' + rich(s.text) + '</span></li>';
    }).join('');
    seek(0);
    setPlaying(true);
  }

  function open(id) {
    if (!ui) buildUI();
    ui.root.classList.add('open');
    var last = null;
    try { last = localStorage.getItem('pixelmeow_help_last'); } catch (e) {}
    select(id || currentId || last || 'sym');
    if (!player.raf) player.raf = requestAnimationFrame(tick);
  }

  function close() {
    if (!ui) return;
    ui.root.classList.remove('open');
    player.playing = false;
  }

  // 닫은 뒤 해당 버튼/영역을 잠깐 반짝여서 위치를 알려 준다
  window.pmHelpPulse = function (sel) {
    var el = document.querySelector(sel);
    if (!el) return;
    if (typeof pmRevealRibbon === 'function') pmRevealRibbon(el);
    var target = el.closest('.color-picker-wrapper, label') || el;
    target.classList.remove('pm-help-pulse');
    void target.offsetWidth;
    target.classList.add('pm-help-pulse');
    setTimeout(function () { target.classList.remove('pm-help-pulse'); }, 2600);
  };

  window.pmOpenHelp = open;

  // 도구 옵션 리본 끝에 "? 사용법" 바로가기
  var TOOL_HELP = { pencil: 'pixelperfect', line: 'dither', shape: 'dither', bucket: 'bucket', select: 'select', gradient: 'gradient', shade: 'shade', eyedropper: 'colors', eraser: 'sym', light: 'alphalock', move: 'select', hand: 'shortcuts' };
  window.pmHelpRibbonHook = function () {
    var g = document.getElementById('toolRibbonGroup');
    if (!g) return;
    var btn = g.querySelector('.pm-help-link');
    if (!btn) {
      btn = document.createElement('button');
      btn.className = 'pm-help-link';
      btn.textContent = '?';
      btn.addEventListener('click', function () { open(btn.dataset.demo); });
      g.appendChild(btn);
    }
    btn.dataset.demo = TOOL_HELP[currentTool] || 'sym';
    btn.title = '이 도구 사용법 영상 보기';
  };

  // 단축키: F1 / ? 로 열기, 창이 열려 있으면 뒤의 에디터 단축키를 막는다
  window.addEventListener('keydown', function (e) {
    var openNow = ui && ui.root.classList.contains('open');
    var typing = e.target && (e.target.tagName === 'INPUT' && e.target.type !== 'range' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA');
    if (!openNow) {
      if (typing) return;
      if (e.key === 'F1' || (e.key === '?' && !e.ctrlKey && !e.altKey)) { e.preventDefault(); e.stopImmediatePropagation(); open(); }
      return;
    }
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (!typing && e.key === ' ') { e.preventDefault(); setPlaying(!player.playing); }
    else if (!typing && e.key === 'ArrowRight') { e.preventDefault(); seek(player.t + 2000); }
    else if (!typing && e.key === 'ArrowLeft') { e.preventDefault(); seek(player.t - 2000); }
    else if (!typing && e.key === 'ArrowDown') { e.preventDefault(); step(1); }
    else if (!typing && e.key === 'ArrowUp') { e.preventDefault(); step(-1); }
    e.stopImmediatePropagation();
  }, true);

  window.pmHelpRibbonHook();
  var helpBtn = document.getElementById('helpOpenBtn');
  if (helpBtn) helpBtn.addEventListener('click', function () { open(); });

  // 처음 한 번만 안내
  try {
    if (!localStorage.getItem('pixelmeow_help_seen')) {
      localStorage.setItem('pixelmeow_help_seen', '1');
      setTimeout(function () {
        if (typeof showToast === 'function') showToast('새 기능 사용법은 오른쪽 ? 버튼이나 F1 키로 볼 수 있어요');
        pmHelpPulse('#helpOpenBtn');
      }, 1200);
    }
  } catch (e) {}

  // 테스트/디버그용
  window.__pmHelp = { DEMOS: DEMOS, open: open, close: close, seek: function (t) { seek(t); }, player: player, select: select };
})();
