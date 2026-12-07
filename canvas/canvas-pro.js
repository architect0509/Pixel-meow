/* =====================================================================
   Pixel-meow 고급 기능 (canvas-pro.js)
   - canvas.js 보다 먼저 로드되며, 함수 선언만 있고 실행은 canvas.js 가
     pmInit() 을 호출하는 시점(에디터 초기화 직전)부터 시작됩니다.
   - canvas.js 의 전역 변수(frames, gridWidth, currentColor 등)를 그대로 사용합니다.

   포함 기능
   · 그리기 보조: 좌우/상하 대칭, 픽셀 퍼펙트, 타일 모드, 레이어 알파 잠금
   · 디더링 패턴(연필/직선/도형/채우기), 그라데이션(디더) 도구, 쉐이딩 도구
   · 보조 색(우클릭으로 칠하기, X로 교체), Alt+클릭 스포이드
   · 선택 확장: 사각형/올가미/마법봉/같은 색, Shift 더하기 · Alt 빼기, 전체/반전
   · 채우기: 연속/전체(같은 색 모두 교체), 현재 레이어/모든 프레임
   · 팔레트: 프리셋, 내 팔레트 저장, .hex/.gpl/.txt/.pal 불러오기·내보내기, 휴 시프트 램프
   · 애니메이션: 프레임별 길이, 구간(태그), 핑퐁, 링크 프레임(링크드 셀)
   · 레이어: 블렌드 모드, 아래 레이어와 병합, 참조 이미지
   · 편집: 외곽선, 변형(자유 회전 RotSprite / 크기 조절), 선택 영역 → 사용자 브러시
   ===================================================================== */

var PM = {
  symX: false,
  symY: false,
  pixelPerfect: false,
  tileMode: false,
  secondaryColor: '#000000',
  hueShift: true,
  brush: null,          // { canvas, w, h }
  brushTint: false,
  selMode: 'rect',      // rect | lasso | wand | color
  selTolerance: 0,
  bucketGlobal: false,  // false = 연속 영역, true = 같은 색 전부
  bucketScope: 'layer', // layer | frames
  shadeSource: 'auto',  // auto | palette
  gradientDither: true,
  tags: [],             // { name, from, to, color }
  activeTag: -1,
  pingPong: false,
  linkCounter: 0
};

var PM_TRANSPARENT = 'transparent';
function pmIsClear(c) { return c === PM_TRANSPARENT; }
var pmSelMask = null;      // selectionRect 기준 상대 마스크 (null 이면 사각형 전체)
var pmStroke = null;       // 현재 획 정보
var pmLayerStack = null;   // 레이어 캔버스를 담는 래퍼 (블렌드 모드 격리용)
var pmTileCanvas = null;
var pmRefImg = null;
var pmSelOp = 'new';
var pmSelBase = null;
var pmLasso = null;
var pmLastPlayed = 0;
var pmTileRaf = null;

var PM_BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
var PM_TAG_COLORS = ['#e9bd0c', '#4fc3f7', '#81c784', '#ff8a65', '#ba68c8', '#f06292', '#4db6ac'];

var PM_BLENDS = [
  ['source-over', '보통', 'normal'],
  ['multiply', '곱하기', 'multiply'],
  ['screen', '스크린', 'screen'],
  ['overlay', '오버레이', 'overlay'],
  ['darken', '어둡게', 'darken'],
  ['lighten', '밝게', 'lighten'],
  ['color-dodge', '닷지', 'color-dodge'],
  ['color-burn', '번', 'color-burn'],
  ['difference', '차이', 'difference'],
  ['lighter', '더하기', 'plus-lighter'],
  ['hue', '색조', 'hue'],
  ['color', '색상', 'color']
];

var PM_PRESETS = [
  { name: 'PICO-8', colors: ['000000','1D2B53','7E2553','008751','AB5236','5F574F','C2C3C7','FFF1E8','FF004D','FFA300','FFEC27','00E436','29ADFF','83769C','FF77A8','FFCCAA'] },
  { name: 'Sweetie 16', colors: ['1A1C2C','5D275D','B13E53','EF7D57','FFCD75','A7F070','38B764','257179','29366F','3B5DC9','41A6F6','73EFF7','F4F4F4','94B0C2','566C86','333C57'] },
  { name: 'DawnBringer 16', colors: ['140C1C','442434','30346D','4E4A4E','854C30','346524','D04648','757161','597DCE','D27D2C','8595A1','6DAA2C','D2AA99','6DC2CA','DAD45E','DEEED6'] },
  { name: 'DawnBringer 32', colors: ['000000','222034','45283C','663931','8F563B','DF7126','D9A066','EEC39A','FBF236','99E550','6ABE30','37946E','4B692F','524B24','323C39','3F3F74','306082','5B6EE1','639BFF','5FCDE4','CBDBFC','FFFFFF','9BADB7','847E87','696A6A','595652','76428A','AC3232','D95763','D77BBA','8F974A','8A6F30'] },
  { name: 'Endesga 32', colors: ['BE4A2F','D77643','EAD4AA','E4A672','B86F50','733E39','3E2731','A22633','E43B44','F77622','FEAE34','FEE761','63C74D','3E8948','265C42','193C3E','124E89','0099DB','2CE8F5','FFFFFF','C0CBDC','8B9BB4','5A6988','3A4466','262B44','181425','FF0044','68386C','B55088','F6757A','E8B796','C28569'] },
  { name: 'Game Boy', colors: ['0F380F','306230','8BAC0F','9BBC0F'] }
];

/* ---------------------------------------------------------------------
   픽셀 아이콘 (이모지 대신 사용). '#' = 현재 글자색, '+' = 반투명 보조색
   --------------------------------------------------------------------- */
var PM_ICONS = {
  sharpen:  ['....#....', '...###...', '..#+#+#..', '.#+.#.+#.', '#+..#..+#', '.#+.#.+#.', '..#+#+#..', '...###...', '....#....'],
  info:     ['..#####..', '.#.....#.', '#...#...#', '#.......#', '#...#...#', '#...#...#', '.#..#..#.', '..#####..', '.........'],
  lock:     ['...###...', '..#...#..', '..#...#..', '.#######.', '.###.###.', '.###.###.', '.####+##.', '.#######.', '.........'],
  link:     ['.........', '.........', '.###.###.', '#...#...#', '#..###..#', '#...#...#', '.###.###.', '.........', '.........'],
  timer:    ['...###...', '....#....', '..#####..', '.#.....#.', '.#..#..#.', '.#..##.#.', '.#.....#.', '..#####..', '.........'],
  image:    ['#########', '#.......#', '#....++.#', '#....++.#', '#..#....#', '#.###.#.#', '#########', '.........', '.........'],
  gamepad:  ['.........', '..#####..', '.#######.', '##.###+##', '#...#+.+#', '##.###+##', '#########', '##.....##', '.........'],
  bulb:     ['...###...', '..#...#..', '.#.....#.', '.#..+..#.', '.#.....#.', '..#...#..', '...###...', '...###...', '....#....'],
  palette:  ['..#####..', '.#.....#.', '#.+..#..#', '#.......#', '#.#...+.#', '#....##.#', '.#..#..#.', '..##.....', '.........'],
  ramp:     ['.........', '......##.', '......##.', '...##.##.', '...##.##.', '++.##.##.', '++.##.##.', '++.##.##.', '.........'],
  eye:      ['.........', '.........', '..#####..', '.#..#..#.', '#..###..#', '.#..#..#.', '..#####..', '.........', '.........'],
  copy:     ['...######', '...#....#', '######..#', '#....#..#', '#....#..#', '#....####', '#....#...', '######...', '.........'],
  gear:     ['...#.#...', '.#.###.#.', '..#####..', '###...###', '.##...##.', '###...###', '..#####..', '.#.###.#.', '...#.#...'],
  keyboard: ['.........', '#########', '#.#.#.#.#', '#########', '#.#.#.#.#', '#########', '##.....##', '#########', '.........'],
  trash:    ['...###...', '#########', '.........', '.#######.', '.#.#.#.#.', '.#.#.#.#.', '.#.#.#.#.', '.#######.', '.........'],
  plus:     ['.........', '....#....', '....#....', '....#....', '#########', '....#....', '....#....', '....#....', '.........'],
  play:     ['.#.......', '.##......', '.###.....', '.####....', '.#####...', '.####....', '.###.....', '.##......', '.#.......'],
  pause:    ['.........', '.##...##.', '.##...##.', '.##...##.', '.##...##.', '.##...##.', '.##...##.', '.##...##.', '.........'],
  prev:     ['.........', '.....#...', '....##...', '...###...', '..####...', '...###...', '....##...', '.....#...', '.........'],
  next:     ['.........', '...#.....', '...##....', '...###...', '...####..', '...###...', '...##....', '...#.....', '.........'],
  restart:  ['.........', '..####.#.', '.#....##.', '#....###.', '#........', '#.......#', '.#.....#.', '..#####..', '.........'],
  reload:   ['.........', '..####.#.', '.#....##.', '#....###.', '#........', '#.......#', '.#.....#.', '..#####..', '.........'],
  close:    ['.........', '.#.....#.', '..#...#..', '...#.#...', '....#....', '...#.#...', '..#...#..', '.#.....#.', '.........'],
  tag:      ['#####....', '#....#...', '#.##..#..', '#.##...#.', '#.......#', '.#.....#.', '..#...#..', '...#.#...', '....#....'],
  flower:   ['...###...', '..#####..', '.##+++##.', '###+#+###', '.##+++##.', '..#####..', '...###...', '....#....', '....#....'],
  wand:     ['......#..', '.....###.', '......#..', '.....#...', '....#....', '...#.....', '..#......', '.#.......', '#........'],
  mirrorX:  ['.........', '.........', '..#...#..', '.##...##.', '#########', '.##...##.', '..#...#..', '.........', '.........'],
  mirrorY:  ['....#....', '...###...', '..#####..', '....#....', '....#....', '....#....', '..#####..', '...###...', '....#....'],
  pp:       ['##.......', '..#......', '..#......', '...##....', '.....#...', '.....#...', '......##.', '........#', '........#'],
  tile:     ['#########', '#+++#...#', '#+++#...#', '#+++#...#', '#########', '#...#+++#', '#...#+++#', '#...#+++#', '#########'],
  lasso:    ['..#####..', '.#.....#.', '#.......#', '#.......#', '.#.....#.', '..##.##..', '....#....', '...#.....', '...##....'],
  rectSel:  ['##.##.##.', '#.......#', '.........', '#.......#', '#.......#', '.........', '#.......#', '.##.##.##', '.........'],
  sameColor:['.........', '##....##.', '##....##.', '.........', '...##....', '...##....', '.........', '##....##.', '##....##.'],
  outline:  ['#########', '#.......#', '#.+++++.#', '#.+...+.#', '#.+...+.#', '#.+...+.#', '#.+++++.#', '#.......#', '#########'],
  rotate:   ['..####...', '.#....#.#', '#......##', '#.....###', '#........', '#.......#', '.#.....#.', '..#####..', '.........'],
  dither:   ['#.#.#.#.#', '.#.#.#.#.', '#.#.#.#.#', '.#.#.#.#.', '#.#.#.#.#', '.#.#.#.#.', '#.#.#.#.#', '.#.#.#.#.', '#.#.#.#.#'],
  gradient: ['##+#+.+..', '#+#+.+...', '##+#+.+..', '#+#+.+...', '##+#+.+..', '#+#+.+...', '##+#+.+..', '#+#+.+...', '##+#+.+..'],
  shade:    ['..#####..', '.#..+##.#', '#...+###.', '#..++###.', '#.++####.', '#+######.', '.#######.', '..#####..', '.........'],
  swap:     ['.........', '.....#...', '#########', '.....#...', '.........', '...#.....', '#########', '...#.....', '.........'],
  blend:    ['..###....', '.#...#...', '#..+++#..', '#.+#+#.#.', '#.+++..#.', '.#.#...#.', '..###..#.', '....###..', '.........'],
  pencil:   ['......##.', '.....#++#', '....#++#.', '...#++#..', '..#++#...', '.#++#....', '.###.....', '##.......', '.........'],
  eraser:   ['.........', '.....###.', '....#+++#', '...#+++#.', '..####+#.', '.#...##..', '.#...#...', '..###....', '.........'],
  bucket:   ['...#.....', '..#+#....', '.#+++#...', '#+++++#..', '.#+++#.#.', '..#+#..#.', '...#...#.', '.......#.', '.........'],
  rect:     ['.........', '#########', '#.......#', '#.......#', '#.......#', '#.......#', '#.......#', '#########', '.........'],
  dropper:  ['......##.', '.....####', '......##.', '.....#.#.', '....#+#..', '...#+#...', '..#+#....', '.##......', '.#.......'],
  chip:     ['.........', '.#######.', '.#.....#.', '.#.....#.', '.#.....#.', '.#.....#.', '.#.....#.', '.#######.', '.........'],
  check:    ['.........', '.#######.', '.#.....#.', '.#....##.', '.#.#.#.#.', '.#..#..#.', '.#.....#.', '.#######.', '.........'],
  frames:   ['.........', '###.###.#', '#.#.#.#.#', '###.###.#', '.........', '###.###.#', '#.#.#.#.#', '###.###.#', '.........'],
  up:       ['.........', '....#....', '...###...', '..#####..', '.###.###.', '##.....##', '.........', '.........', '.........'],
  down:     ['.........', '.........', '.........', '##.....##', '.###.###.', '..#####..', '...###...', '....#....', '.........'],
  pingpong: ['.........', '..#......', '.##......', '#########', '.##....#.', '..#...##.', '#########', '......##.', '.......#.']
};

function pmIcon(name, size, cls) {
  var rows = PM_ICONS[name];
  if (!rows) return '';
  var rects = '';
  rows.forEach(function (row, y) {
    var x = 0;
    while (x < row.length) {
      var ch = row.charAt(x);
      if (ch === '#' || ch === '+') {
        var x0 = x;
        while (x < row.length && row.charAt(x) === ch) x++;
        rects += '<rect x="' + x0 + '" y="' + y + '" width="' + (x - x0) + '" height="1"' + (ch === '+' ? ' opacity="0.45"' : '') + '/>';
      } else x++;
    }
  });
  size = size || 12;
  return '<svg class="pm-ic' + (cls ? ' ' + cls : '') + '" viewBox="0 0 9 9" width="' + size + '" height="' + size + '" shape-rendering="crispEdges" fill="currentColor" aria-hidden="true">' + rects + '</svg>';
}

// 캔버스에 직접 그리기 (사용법 데모용)
function pmIconDraw(ctx, name, x, y, px, color) {
  var rows = PM_ICONS[name];
  if (!rows) return;
  ctx.save();
  rows.forEach(function (row, yy) {
    for (var xx = 0; xx < row.length; xx++) {
      var ch = row.charAt(xx);
      if (ch !== '#' && ch !== '+') continue;
      ctx.globalAlpha = ch === '+' ? 0.45 : 1;
      ctx.fillStyle = color;
      ctx.fillRect(Math.round(x + xx * px), Math.round(y + yy * px), Math.ceil(px), Math.ceil(px));
    }
  });
  ctx.restore();
}

// HTML 의 <i data-pm-icon="lock"></i> 자리표시를 아이콘으로 채운다
function pmFillIcons(root) {
  (root || document).querySelectorAll('[data-pm-icon]').forEach(function (el) {
    if (el.dataset.pmIconDone) return;
    el.innerHTML = pmIcon(el.dataset.pmIcon, parseInt(el.dataset.size || '12', 10));
    el.dataset.pmIconDone = '1';
  });
}

/* ---------------------------------------------------------------------
   공통 유틸
   --------------------------------------------------------------------- */
function pmActiveLayer() {
  if (typeof activeFrameIndex === 'undefined' || activeFrameIndex < 0) return null;
  var f = frames[activeFrameIndex];
  return (f && f.layers[f.activeLayerIndex]) || null;
}

function pmHexToRgb(hex) {
  hex = String(hex || '').replace('#', '');
  if (hex.length === 3) hex = hex.split('').map(function (c) { return c + c; }).join('');
  var n = parseInt(hex.slice(0, 6), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function pmRgbToHex(r, g, b) {
  return '#' + [r, g, b].map(function (v) {
    return Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  }).join('');
}

function pmRgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  var max = Math.max(r, g, b), min = Math.min(r, g, b);
  var h = 0, s = 0, l = (max + min) / 2;
  if (max !== min) {
    var d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return [h, s, l];
}

function pmHslToRgb(h, s, l) {
  h = ((h % 360) + 360) % 360;
  s = Math.max(0, Math.min(1, s));
  l = Math.max(0, Math.min(1, l));
  var a = s * Math.min(l, 1 - l);
  var f = function (n) {
    var k = (n + h / 30) % 12;
    return 255 * (l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1));
  };
  return [f(0), f(8), f(4)];
}

// 색상환에서 hue 를 target 쪽으로 amount 도 만큼 이동 (짧은 쪽으로)
function pmHueToward(h, target, amount) {
  var diff = ((target - h + 540) % 360) - 180;
  var step = Math.sign(diff) * Math.min(Math.abs(diff), amount);
  return h + step;
}

function pmBayer(x, y) {
  return (PM_BAYER[((y & 3) << 2) | (x & 3)] + 0.5) / 16;
}

function pmDitherPass(x, y) {
  var d = parseFloat(toolOptions.dither);
  if (!d || d >= 100) return true;
  return pmBayer(x, y) < d / 100;
}

function pmMakeCanvas(w, h) {
  var c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

/* ---------------------------------------------------------------------
   대칭 / 타일 좌표 변환
   --------------------------------------------------------------------- */
function pmVariants(x, y) {
  var out = [[x, y, false, false]];
  if (PM.symX) out.push([gridWidth - 1 - x, y, true, false]);
  if (PM.symY) {
    var n = out.length;
    for (var i = 0; i < n; i++) out.push([out[i][0], gridHeight - 1 - out[i][1], out[i][2], true]);
  }
  return out;
}

function pmWrapXY(x, y) {
  if (PM.tileMode) {
    x = ((x % gridWidth) + gridWidth) % gridWidth;
    y = ((y % gridHeight) + gridHeight) % gridHeight;
    return [x, y];
  }
  if (x < 0 || y < 0 || x >= gridWidth || y >= gridHeight) return null;
  return [x, y];
}

/* ---------------------------------------------------------------------
   획(stroke) 관리
   --------------------------------------------------------------------- */
function pmBeginStroke(e) {
  var layer = pmActiveLayer();
  if (!layer) { pmStroke = null; return; }
  var right = !!(e && e.button === 2);
  var swap = right && ['pencil', 'line', 'bucket', 'shape'].indexOf(currentTool) !== -1;
  pmStroke = {
    layer: layer,
    ctx: layer.ctx,
    base: layer.ctx.getImageData(0, 0, gridWidth, gridHeight),
    visited: new Uint8Array(gridWidth * gridHeight),
    pts: [],
    swapped: swap ? currentColor : null,
    dir: (e && e.shiftKey) ? 1 : -1,   // 쉐이딩: 드래그 어둡게(-1), Shift+드래그 밝게(+1)
    alphaLock: !!layer.alphaLock,
    linkDirty: false,
    grad: null
  };
  if (swap) currentColor = PM.secondaryColor;
}

function pmEndStroke() {
  if (!pmStroke) return;
  var dirty = pmStroke.linkDirty;
  if (pmStroke.swapped !== null) currentColor = pmStroke.swapped;
  pmStroke = null;
  if (dirty) pmSyncLinked();
}

function pmIsLocked(ctx, x, y) {
  if (pmStroke) return pmStroke.alphaLock && pmStroke.base.data[(y * gridWidth + x) * 4 + 3] === 0;
  var layer = pmActiveLayer();
  if (!layer || !layer.alphaLock) return false;
  return ctx.getImageData(x, y, 1, 1).data[3] === 0;
}

// 모든 그리기 도구가 거치는 단일 픽셀 쓰기 함수
function pmPaintPixel(ctx, x, y, erase) {
  var vs = pmVariants(x, y);
  for (var i = 0; i < vs.length; i++) {
    var p = pmWrapXY(vs[i][0], vs[i][1]);
    if (!p) continue;
    var px = p[0], py = p[1], k = py * gridWidth + px;
    if (erase) {
      ctx.clearRect(px, py, 1, 1);
      continue;
    }
    if (pmStroke && pmStroke.visited[k]) continue;
    if (pmIsClear(currentColor)) {             // 투명 색: 지우기 (패턴 디더는 그대로 적용)
      if (!pmDitherPass(px, py)) continue;
      if (pmStroke) pmStroke.visited[k] = 1;
      ctx.clearRect(px, py, 1, 1);
      continue;
    }
    if (pmIsLocked(ctx, px, py)) continue;
    if (!pmDitherPass(px, py)) continue;
    if (pmStroke) pmStroke.visited[k] = 1;
    ctx.globalAlpha = currentAlpha;
    ctx.fillStyle = currentColor;
    ctx.fillRect(px, py, 1, 1);
    ctx.globalAlpha = 1.0;
  }
}

function pmRestorePixel(ctx, x, y) {
  if (!pmStroke) return;
  var vs = pmVariants(x, y);
  for (var i = 0; i < vs.length; i++) {
    var p = pmWrapXY(vs[i][0], vs[i][1]);
    if (!p) continue;
    var k = p[1] * gridWidth + p[0];
    var one = ctx.createImageData(1, 1);
    one.data.set(pmStroke.base.data.subarray(k * 4, k * 4 + 4));
    ctx.putImageData(one, p[0], p[1]);
    pmStroke.visited[k] = 0;
  }
}

// 연필/지우개 한 점 (drawLineSegment 가 선 위의 모든 점에 대해 호출)
function pmStrokePoint(x, y) {
  var layer = pmActiveLayer();
  var ctx = pmStroke ? pmStroke.ctx : (layer && layer.ctx);
  if (!ctx) return;
  var erase = currentTool === 'eraser';
  var sz = erase ? toolOptions.eraserSize : toolOptions.pencilSize;

  if (!erase && PM.brush) { pmStampBrush(ctx, x, y); return; }

  if (!erase && PM.pixelPerfect && sz === 1 && pmStroke) {
    var pts = pmStroke.pts;
    var last = pts[pts.length - 1];
    if (last && last[0] === x && last[1] === y) return;
    pts.push([x, y]);
    pmPaintPixel(ctx, x, y, false);
    if (pts.length >= 3) {
      var a = pts[pts.length - 3], b = pts[pts.length - 2], c = pts[pts.length - 1];
      var diagonal = Math.abs(a[0] - c[0]) === 1 && Math.abs(a[1] - c[1]) === 1;
      var corner = (b[0] === a[0] || b[1] === a[1]) && (b[0] === c[0] || b[1] === c[1]);
      if (diagonal && corner) {
        var dupe = pts.slice(0, -2).some(function (q) { return q[0] === b[0] && q[1] === b[1]; });
        if (!dupe) pmRestorePixel(ctx, b[0], b[1]);
        pts.splice(pts.length - 2, 1);
      }
    }
    return;
  }

  var off = Math.floor((sz - 1) / 2);
  for (var dy = 0; dy < sz; dy++) {
    for (var dx = 0; dx < sz; dx++) pmPaintPixel(ctx, x - off + dx, y - off + dy, erase);
  }
}

// 직선/도형 확정 시 픽셀 목록 그리기
function pmPlotPixels(ctx, pixels, sz) {
  sz = sz || 1;
  var off = Math.floor((sz - 1) / 2);
  pixels.forEach(function (p) {
    for (var dy = 0; dy < sz; dy++) {
      for (var dx = 0; dx < sz; dx++) pmPaintPixel(ctx, p.x - off + dx, p.y - off + dy, false);
    }
  });
}

// 직선/도형 드래그 중 미리보기 (대칭·타일·디더 반영)
function pmPreviewPixels(pixels, sz) {
  sz = sz || 1;
  var off = Math.floor((sz - 1) / 2);
  previewCtx.clearRect(0, 0, gridWidth, gridHeight);
  previewCtx.globalAlpha = pmIsClear(currentColor) ? 0.55 : currentAlpha;
  previewCtx.fillStyle = pmIsClear(currentColor) ? '#ffffff' : currentColor;
  pixels.forEach(function (p) {
    for (var dy = 0; dy < sz; dy++) {
      for (var dx = 0; dx < sz; dx++) {
        pmVariants(p.x - off + dx, p.y - off + dy).forEach(function (v) {
          var w = pmWrapXY(v[0], v[1]);
          if (w && pmDitherPass(w[0], w[1])) previewCtx.fillRect(w[0], w[1], 1, 1);
        });
      }
    }
  });
  previewCtx.globalAlpha = 1.0;
}

// 마우스를 올려두었을 때의 커서 미리보기
function pmHoverPreview(coords) {
  previewCtx.clearRect(0, 0, gridWidth, gridHeight);
  if (currentTool === 'pencil' && PM.brush) {
    previewCtx.globalAlpha = 0.6;
    pmDrawBrushAt(previewCtx, coords.x, coords.y);
    previewCtx.globalAlpha = 1;
    return;
  }
  var sz = (currentTool === 'eraser') ? toolOptions.eraserSize
    : ((currentTool === 'pencil' || currentTool === 'shade') ? toolOptions.pencilSize : 1);
  var off = Math.floor((sz - 1) / 2);
  previewCtx.fillStyle = 'rgba(255, 255, 255, 0.4)';
  for (var dy = 0; dy < sz; dy++) {
    for (var dx = 0; dx < sz; dx++) {
      pmVariants(coords.x - off + dx, coords.y - off + dy).forEach(function (v) {
        var w = pmWrapXY(v[0], v[1]);
        if (w) previewCtx.fillRect(w[0], w[1], 1, 1);
      });
    }
  }
}

/* ---------------------------------------------------------------------
   사용자 브러시
   --------------------------------------------------------------------- */
var pmTintCache = null;
function pmBrushSource() {
  var b = PM.brush;
  if (!PM.brushTint) return b.canvas;
  if (pmTintCache && pmTintCache.color === currentColor && pmTintCache.src === b.canvas) return pmTintCache.canvas;
  var c = pmMakeCanvas(b.w, b.h);
  var cx = c.getContext('2d');
  cx.drawImage(b.canvas, 0, 0);
  cx.globalCompositeOperation = 'source-in';
  cx.fillStyle = currentColor;
  cx.fillRect(0, 0, b.w, b.h);
  pmTintCache = { color: currentColor, src: b.canvas, canvas: c };
  return c;
}

function pmDrawBrushAt(ctx, x, y) {
  var b = PM.brush;
  var src = pmBrushSource();
  var ox = x - Math.floor(b.w / 2), oy = y - Math.floor(b.h / 2);
  var shifts = PM.tileMode ? [-1, 0, 1] : [0];
  pmVariants(x, y).forEach(function (v) {
    var fx = v[2], fy = v[3];
    var left = fx ? gridWidth - (ox + b.w) : ox;
    var top = fy ? gridHeight - (oy + b.h) : oy;
    shifts.forEach(function (sx) {
      shifts.forEach(function (sy) {
        ctx.save();
        ctx.translate(left + sx * gridWidth + (fx ? b.w : 0), top + sy * gridHeight + (fy ? b.h : 0));
        ctx.scale(fx ? -1 : 1, fy ? -1 : 1);
        ctx.drawImage(src, 0, 0);
        ctx.restore();
      });
    });
  });
}

function pmStampBrush(ctx, x, y) {
  ctx.save();
  ctx.globalAlpha = currentAlpha;
  if (pmIsClear(currentColor)) ctx.globalCompositeOperation = 'destination-out';
  else if (pmStroke && pmStroke.alphaLock) ctx.globalCompositeOperation = 'source-atop';
  pmDrawBrushAt(ctx, x, y);
  ctx.restore();
}

function pmSelectionToBrush() {
  var layer = pmActiveLayer();
  if (!layer || !selectionRect) { showToast('먼저 선택 도구로 영역을 지정하세요'); return; }
  var data = pmGetSelData(layer.ctx);
  var c = pmMakeCanvas(data.width, data.height);
  c.getContext('2d').putImageData(data, 0, 0);
  PM.brush = { canvas: c, w: data.width, h: data.height };
  pmTintCache = null;
  clearSelection();
  setTool('pencil');
  showToast('선택 영역을 브러시로 만들었어요 (' + data.width + '×' + data.height + ')');
}

/* ---------------------------------------------------------------------
   빛 도구 (대칭 적용)
   --------------------------------------------------------------------- */
function pmApplyLight(x, y) {
  if (pmIsClear(currentColor)) { showToast('빛 도구는 투명 색으로 쓸 수 없어요. 주 색을 골라 주세요'); return; }
  var layer = pmActiveLayer();
  var saved = toolOptions.lightOnEmpty;
  if (layer && layer.alphaLock) toolOptions.lightOnEmpty = false;
  var seen = {};
  pmVariants(x, y).forEach(function (v) {
    var p = pmWrapXY(v[0], v[1]);
    if (!p || seen[p[0] + ',' + p[1]]) return;
    seen[p[0] + ',' + p[1]] = 1;
    applyLight(p[0], p[1]);
  });
  toolOptions.lightOnEmpty = saved;
}

/* ---------------------------------------------------------------------
   채우기 (연속 / 같은 색 전부, 현재 레이어 / 모든 프레임)
   --------------------------------------------------------------------- */
function pmColorMatcher(d, target, tol) {
  return function (i) {
    return Math.abs(d[i] - target[0]) <= tol && Math.abs(d[i + 1] - target[1]) <= tol &&
      Math.abs(d[i + 2] - target[2]) <= tol && Math.abs(d[i + 3] - target[3]) <= tol;
  };
}

function pmNeighbors(k, w, h) {
  var x = k % w, y = (k / w) | 0, out = [];
  var cand = [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]];
  for (var i = 0; i < 4; i++) {
    var nx = cand[i][0], ny = cand[i][1];
    if (PM.tileMode) { nx = (nx + w) % w; ny = (ny + h) % h; }
    else if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
    out.push(ny * w + nx);
  }
  return out;
}

// 연속 영역 마스크 (채우기/마법봉/그라데이션 공용)
function pmRegionMask(d, starts, tol, global, fixedTarget) {
  var w = gridWidth, h = gridHeight;
  var mask = new Uint8Array(w * h);
  starts.forEach(function (k) {
    var i = k * 4;
    var target = fixedTarget || [d[i], d[i + 1], d[i + 2], d[i + 3]];
    var match = pmColorMatcher(d, target, tol);
    if (global) {
      for (var j = 0; j < w * h; j++) if (match(j * 4)) mask[j] = 1;
      return;
    }
    if (mask[k] || !match(i)) return;
    var stack = [k];
    mask[k] = 1;
    while (stack.length) {
      var cur = stack.pop();
      var nb = pmNeighbors(cur, w, h);
      for (var n = 0; n < nb.length; n++) {
        var nk = nb[n];
        if (!mask[nk] && match(nk * 4)) { mask[nk] = 1; stack.push(nk); }
      }
    }
  });
  return mask;
}

function pmFillLayer(layer, starts, fixedTarget) {
  var w = gridWidth, h = gridHeight;
  var img = layer.ctx.getImageData(0, 0, w, h);
  var d = img.data;
  var clear = pmIsClear(currentColor);
  var fill = clear ? [0, 0, 0] : pmHexToRgb(currentColor);
  var fillA = clear ? 0 : Math.round(currentAlpha * 255);
  var dithered = parseFloat(toolOptions.dither) < 100;
  var useStarts = starts.filter(function (k) {
    var i = k * 4;
    var t = fixedTarget || [d[i], d[i + 1], d[i + 2], d[i + 3]];
    if (clear) return dithered || t[3] !== 0;
    return dithered || !(t[0] === fill[0] && t[1] === fill[1] && t[2] === fill[2] && t[3] === fillA);
  });
  if (!useStarts.length) return false;
  var mask = pmRegionMask(d, useStarts, toolOptions.bucketTolerance || 0, PM.bucketGlobal, fixedTarget);
  var changed = false;
  for (var k = 0; k < w * h; k++) {
    if (!mask[k]) continue;
    var i = k * 4;
    if (layer.alphaLock && d[i + 3] === 0) continue;
    if (!pmDitherPass(k % w, (k / w) | 0)) continue;
    d[i] = fill[0]; d[i + 1] = fill[1]; d[i + 2] = fill[2]; d[i + 3] = fillA;
    changed = true;
  }
  if (changed) layer.ctx.putImageData(img, 0, 0);
  return changed;
}

function pmBucket(sx, sy) {
  var layer = pmActiveLayer();
  if (!layer) return;
  var starts = [];
  pmVariants(sx, sy).forEach(function (v) {
    var p = pmWrapXY(v[0], v[1]);
    if (p) starts.push(p[1] * gridWidth + p[0]);
  });
  if (!starts.length) return;

  if (PM.bucketScope === 'frames') {
    // 픽셀 히스토리 대신 프로젝트 전체 스냅샷으로 되돌리기 기록
    historyStack.pop();
    historyIndex = historyStack.length - 1;
    var layerIdx = frames[activeFrameIndex].activeLayerIndex;
    var src = layer.ctx.getImageData(0, 0, gridWidth, gridHeight).data;
    var i0 = starts[0] * 4;
    var target = [src[i0], src[i0 + 1], src[i0 + 2], src[i0 + 3]];
    var count = 0;
    pmRecord(function () {
      frames.forEach(function (f) {
        var l = f.layers[layerIdx];
        if (l && pmFillLayer(l, starts, target)) { count++; updateFramePreview(f); }
      });
    });
    updateActiveLayerPreview();
    showToast(count + '개 프레임에 적용했어요');
    return;
  }
  pmFillLayer(layer, starts, null);
  updateActiveLayerPreview();
}

/* ---------------------------------------------------------------------
   그라데이션 도구 (주 색 → 보조 색, 4×4 디더)
   --------------------------------------------------------------------- */
function pmGradientDown(c) {
  var layer = pmActiveLayer();
  if (!layer || !pmStroke) return;
  var region;
  if (selectionRect) {
    region = pmSelFull();
  } else {
    var p = pmWrapXY(c.x, c.y);
    if (!p) return;
    region = pmRegionMask(pmStroke.base.data, [p[1] * gridWidth + p[0]], toolOptions.bucketTolerance || 0, false, null);
  }
  pmStroke.grad = { region: region, a: c, b: c };
  pmGradientRender(previewCtx, true);
}

function pmGradientMove(c) {
  if (!pmStroke || !pmStroke.grad) return;
  pmStroke.grad.b = c;
  pmGradientRender(previewCtx, true);
}

function pmGradientUp(c) {
  if (!pmStroke || !pmStroke.grad) return;
  pmStroke.grad.b = c;
  previewCtx.clearRect(0, 0, gridWidth, gridHeight);
  pmGradientRender(pmStroke.ctx, false);
  updateActiveLayerPreview();
}

function pmGradientRender(ctx, isPreview) {
  var g = pmStroke.grad;
  var w = gridWidth, h = gridHeight;
  var ax = g.a.x + 0.5, ay = g.a.y + 0.5, bx = g.b.x + 0.5, by = g.b.y + 0.5;
  var vx = bx - ax, vy = by - ay, len2 = vx * vx + vy * vy;
  var c1 = pmHexToRgb(pmIsClear(currentColor) ? '#000000' : currentColor), c2 = pmHexToRgb(pmIsClear(PM.secondaryColor) ? '#000000' : PM.secondaryColor);
  var alpha = Math.round(currentAlpha * 255);
  var a1 = pmIsClear(currentColor) ? 0 : alpha, a2 = pmIsClear(PM.secondaryColor) ? 0 : alpha;
  var img = isPreview ? ctx.createImageData(w, h) : ctx.getImageData(0, 0, w, h);
  var d = img.data, base = pmStroke.base.data;
  for (var k = 0; k < w * h; k++) {
    if (!g.region[k]) continue;
    var x = k % w, y = (k / w) | 0;
    if (pmStroke.alphaLock && base[k * 4 + 3] === 0) continue;
    var t = len2 ? ((x + 0.5 - ax) * vx + (y + 0.5 - ay) * vy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    var useSecond = PM.gradientDither ? (t > pmBayer(x, y)) : (t >= 0.5);
    var col = useSecond ? c2 : c1;
    var i = k * 4;
    if ((useSecond ? a2 : a1) === 0) { if (!isPreview) { d[i] = d[i + 1] = d[i + 2] = d[i + 3] = 0; } continue; }
    d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; d[i + 3] = alpha;
  }
  ctx.putImageData(img, 0, 0);
  if (isPreview) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 0.12;
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    ctx.restore();
  }
}

/* ---------------------------------------------------------------------
   쉐이딩 도구 (칠한 색을 램프 한 단계씩 어둡게/밝게)
   --------------------------------------------------------------------- */
function pmShiftColor(r, g, b, dir) {
  if (PM.shadeSource === 'palette') {
    var pal = pmCurrentPaletteColors();
    if (pal.length) {
      var lum = function (c) { return 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]; };
      var L = lum([r, g, b]);
      var best = null, bestD = Infinity;
      pal.forEach(function (hex) {
        var c = pmHexToRgb(hex), cl = lum(c);
        if (dir < 0 ? cl >= L - 1 : cl <= L + 1) return;
        var dd = (c[0] - r) * (c[0] - r) + (c[1] - g) * (c[1] - g) + (c[2] - b) * (c[2] - b);
        if (dd < bestD) { bestD = dd; best = c; }
      });
      return best || [r, g, b];
    }
  }
  var hsl = pmRgbToHsl(r, g, b);
  var hh = hsl[0], ss = hsl[1], ll = hsl[2];
  if (ss > 0.04) hh = pmHueToward(hh, dir < 0 ? 240 : 60, 8);
  ss = Math.min(1, ss + (dir < 0 ? 0.04 : -0.02));
  ll = ll + dir * 0.09;
  return pmHslToRgb(hh, ss, ll);
}

function pmShadeAt(x, y) {
  if (!pmStroke) return;
  var ctx = pmStroke.ctx, base = pmStroke.base.data;
  var sz = toolOptions.pencilSize || 1;
  var off = Math.floor((sz - 1) / 2);
  for (var dy = 0; dy < sz; dy++) {
    for (var dx = 0; dx < sz; dx++) {
      pmVariants(x - off + dx, y - off + dy).forEach(function (v) {
        var p = pmWrapXY(v[0], v[1]);
        if (!p) return;
        var k = p[1] * gridWidth + p[0];
        if (pmStroke.visited[k]) return;
        pmStroke.visited[k] = 1;
        var i = k * 4;
        if (base[i + 3] === 0) return;
        var c = pmShiftColor(base[i], base[i + 1], base[i + 2], pmStroke.dir);
        var one = ctx.createImageData(1, 1);
        one.data[0] = Math.round(c[0]); one.data[1] = Math.round(c[1]); one.data[2] = Math.round(c[2]);
        one.data[3] = base[i + 3];
        ctx.putImageData(one, p[0], p[1]);
      });
    }
  }
}

function pmShadeLine(x0, y0, x1, y1) {
  getLinePixels(x0, y0, x1, y1).forEach(function (p) { pmShadeAt(p.x, p.y); });
}

/* ---------------------------------------------------------------------
   선택 영역 (마스크)
   --------------------------------------------------------------------- */
function pmSelFull() {
  if (!selectionRect) return null;
  var w = gridWidth, h = gridHeight, r = selectionRect;
  var full = new Uint8Array(w * h);
  for (var y = 0; y < r.h; y++) {
    for (var x = 0; x < r.w; x++) {
      if (pmSelMask && !pmSelMask[y * r.w + x]) continue;
      var X = r.x + x, Y = r.y + y;
      if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
      full[Y * w + X] = 1;
    }
  }
  return full;
}

function pmSetSelFromFull(full) {
  var w = gridWidth, h = gridHeight;
  var minX = w, minY = h, maxX = -1, maxY = -1;
  for (var k = 0; k < w * h; k++) {
    if (!full[k]) continue;
    var x = k % w, y = (k / w) | 0;
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
  if (maxX < 0) { selectionRect = null; pmSelMask = null; return; }
  var rw = maxX - minX + 1, rh = maxY - minY + 1;
  var mask = new Uint8Array(rw * rh), all = true;
  for (var yy = 0; yy < rh; yy++) {
    for (var xx = 0; xx < rw; xx++) {
      var v = full[(minY + yy) * w + minX + xx];
      mask[yy * rw + xx] = v;
      if (!v) all = false;
    }
  }
  selectionRect = { x: minX, y: minY, w: rw, h: rh };
  pmSelMask = all ? null : mask;
}

function pmGetSelData(ctx) {
  var r = selectionRect;
  var img = ctx.getImageData(r.x, r.y, r.w, r.h);
  if (pmSelMask) {
    for (var i = 0; i < pmSelMask.length; i++) {
      if (!pmSelMask[i]) { img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = img.data[i * 4 + 3] = 0; }
    }
  }
  return img;
}

function pmClearSel(ctx) {
  var r = selectionRect;
  if (!pmSelMask) { ctx.clearRect(r.x, r.y, r.w, r.h); return; }
  var img = ctx.getImageData(r.x, r.y, r.w, r.h);
  for (var i = 0; i < pmSelMask.length; i++) {
    if (pmSelMask[i]) { img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = img.data[i * 4 + 3] = 0; }
  }
  ctx.putImageData(img, r.x, r.y);
}

function pmTransformSelMask(kind) {
  if (!pmSelMask || !selectionRect) return;
  var w = selectionRect.w, h = selectionRect.h, m = pmSelMask;
  var n = new Uint8Array(w * h);
  for (var y = 0; y < h; y++) {
    for (var x = 0; x < w; x++) {
      var v = m[y * w + x];
      if (kind === 'h') n[y * w + (w - 1 - x)] = v;
      else if (kind === 'v') n[(h - 1 - y) * w + x] = v;
      else if (kind === 'rot') n[x * h + (h - 1 - y)] = v;   // 시계 방향 90도 (새 너비 = h)
    }
  }
  pmSelMask = n;
}

/* 선택 영역 테두리: 흑백 개미줄 (노랑·흰색·검정 어디서나 보임) */
var PM_SEL_FILL = 'rgba(70, 130, 255, 0.22)';
var pmAntsOffset = 0;
// 선택 표시 캔버스는 그림보다 높은 해상도로 그려야 얇은 점선이 또렷하다
function pmPrepSelectionCanvas() {
  var K = Math.max(1, Math.min(16, Math.floor(2048 / Math.max(gridWidth, gridHeight))));
  if (selectionCanvas.width !== gridWidth * K || selectionCanvas.height !== gridHeight * K) {
    selectionCanvas.width = gridWidth * K;
    selectionCanvas.height = gridHeight * K;
  }
  selectionCtx.setTransform(K, 0, 0, K, 0, 0);
  selectionCtx.imageSmoothingEnabled = false;
}
function pmAntsStroke() {
  var r = selectionCanvas.getBoundingClientRect();
  var ppc = (r.width / gridWidth) || 8;          // 화면에서 한 칸의 픽셀 수
  var lw = Math.max(1.5, Math.min(2.5, ppc * 0.12)) / ppc;
  var dash = 4 / ppc;
  selectionCtx.save();
  selectionCtx.lineWidth = lw;
  selectionCtx.setLineDash([]);
  selectionCtx.strokeStyle = '#000';
  selectionCtx.stroke();
  selectionCtx.setLineDash([dash, dash]);
  selectionCtx.lineDashOffset = -pmAntsOffset * dash / 2;
  selectionCtx.strokeStyle = '#fff';
  selectionCtx.stroke();
  selectionCtx.restore();
}
setInterval(function () {
  if (typeof selectionRect === 'undefined' || (!selectionRect && !pmLasso)) return;
  if (document.hidden) return;
  pmAntsOffset = (pmAntsOffset + 1) % 1000;
  if (pmLasso) pmDrawLassoPreview(); else drawSelectionOverlay();
}, 140);

function pmDrawMaskOverlay() {
  var r = selectionRect, m = pmSelMask, w = r.w, h = r.h;
  var inside = function (x, y) { return x >= 0 && y >= 0 && x < w && y < h && m[y * w + x]; };
  selectionCtx.fillStyle = PM_SEL_FILL;
  selectionCtx.beginPath();
  for (var y = 0; y < h; y++) {
    for (var x = 0; x < w; x++) {
      if (!m[y * w + x]) continue;
      var X = r.x + x, Y = r.y + y;
      selectionCtx.fillRect(X, Y, 1, 1);
      if (!inside(x - 1, y)) { selectionCtx.moveTo(X, Y); selectionCtx.lineTo(X, Y + 1); }
      if (!inside(x + 1, y)) { selectionCtx.moveTo(X + 1, Y); selectionCtx.lineTo(X + 1, Y + 1); }
      if (!inside(x, y - 1)) { selectionCtx.moveTo(X, Y); selectionCtx.lineTo(X + 1, Y); }
      if (!inside(x, y + 1)) { selectionCtx.moveTo(X, Y + 1); selectionCtx.lineTo(X + 1, Y + 1); }
    }
  }
  pmAntsStroke();
}

function pmRectMask(a, b) {
  var w = gridWidth, h = gridHeight, full = new Uint8Array(w * h);
  var x0 = Math.max(0, Math.min(a.x, b.x)), x1 = Math.min(w - 1, Math.max(a.x, b.x));
  var y0 = Math.max(0, Math.min(a.y, b.y)), y1 = Math.min(h - 1, Math.max(a.y, b.y));
  for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) full[y * w + x] = 1;
  return full;
}

function pmLassoMask(points) {
  var w = gridWidth, h = gridHeight, full = new Uint8Array(w * h);
  if (!points.length) return full;
  var poly = points.map(function (p) { return [p.x + 0.5, p.y + 0.5]; });
  for (var y = 0; y < h; y++) {
    for (var x = 0; x < w; x++) {
      var px = x + 0.5, py = y + 0.5, inside = false;
      for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        var xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
        if (((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / (yj - yi) + xi)) inside = !inside;
      }
      if (inside) full[y * w + x] = 1;
    }
  }
  for (var k = 0; k < points.length; k++) {
    var a = points[k], b = points[(k + 1) % points.length];
    getLinePixels(a.x, a.y, b.x, b.y).forEach(function (p) {
      if (p.x >= 0 && p.y >= 0 && p.x < w && p.y < h) full[p.y * w + p.x] = 1;
    });
  }
  return full;
}

function pmSelApply(newFull) {
  var w = gridWidth, h = gridHeight, res;
  if (pmSelOp === 'add' && pmSelBase) {
    res = new Uint8Array(w * h);
    for (var k = 0; k < w * h; k++) res[k] = (pmSelBase[k] || newFull[k]) ? 1 : 0;
  } else if (pmSelOp === 'sub') {
    res = new Uint8Array(w * h);
    if (pmSelBase) for (var j = 0; j < w * h; j++) res[j] = (pmSelBase[j] && !newFull[j]) ? 1 : 0;
  } else {
    res = newFull;
  }
  pmSetSelFromFull(res);
  drawSelectionOverlay();
}

function pmSelectDown(coords, e) {
  pmSelOp = e.shiftKey ? 'add' : (e.altKey ? 'sub' : 'new');
  pmSelBase = pmSelOp === 'new' ? null : pmSelFull();
  var mode = PM.selMode;
  if (mode === 'wand' || mode === 'color') {
    var layer = pmActiveLayer();
    if (!layer) return;
    var p = pmWrapXY(coords.x, coords.y);
    if (!p) return;
    var d = layer.ctx.getImageData(0, 0, gridWidth, gridHeight).data;
    pmSelApply(pmRegionMask(d, [p[1] * gridWidth + p[0]], PM.selTolerance, mode === 'color', null));
    updateToolRibbon();
    return;
  }
  isSelecting = true;
  selectStart = coords;
  if (mode === 'lasso') {
    pmLasso = [coords];
    pmDrawLassoPreview();
  } else {
    pmSelApply(pmRectMask(coords, coords));
  }
}

function pmSelectMove(coords) {
  if (PM.selMode === 'lasso' && pmLasso) {
    var last = pmLasso[pmLasso.length - 1];
    if (last.x !== coords.x || last.y !== coords.y) pmLasso.push(coords);
    pmDrawLassoPreview();
    return;
  }
  pmSelApply(pmRectMask(selectStart, coords));
}

function pmSelectUp() {
  isSelecting = false;
  if (PM.selMode === 'lasso' && pmLasso) {
    var pts = pmLasso;
    pmLasso = null;
    pmSelApply(pmLassoMask(pts));
  }
  updateToolRibbon();
}

function pmDrawLassoPreview() {
  drawSelectionOverlay();
  if (!pmLasso || !pmLasso.length) return;
  selectionCtx.beginPath();
  pmLasso.forEach(function (p, i) {
    if (i === 0) selectionCtx.moveTo(p.x + 0.5, p.y + 0.5);
    else selectionCtx.lineTo(p.x + 0.5, p.y + 0.5);
  });
  selectionCtx.closePath();
  pmAntsStroke();
}

function pmSelectAll() {
  selectionRect = { x: 0, y: 0, w: gridWidth, h: gridHeight };
  pmSelMask = null;
  drawSelectionOverlay();
  updateToolRibbon();
}

function pmInvertSelection() {
  var full = pmSelFull() || new Uint8Array(gridWidth * gridHeight);
  for (var k = 0; k < full.length; k++) full[k] = full[k] ? 0 : 1;
  pmSetSelFromFull(full);
  drawSelectionOverlay();
  updateToolRibbon();
}

/* ---------------------------------------------------------------------
   외곽선
   --------------------------------------------------------------------- */
function pmOutline(eightDir) {
  var layer = pmActiveLayer();
  if (!layer) return;
  if (pmIsClear(currentColor)) { showToast('투명 색으로는 외곽선을 그릴 수 없어요. 주 색을 골라 주세요'); return; }
  saveHistory();
  var w = gridWidth, h = gridHeight;
  var img = layer.ctx.getImageData(0, 0, w, h), d = img.data;
  var sel = pmSelFull();
  var src = new Uint8Array(w * h);
  for (var k = 0; k < w * h; k++) src[k] = (d[k * 4 + 3] > 0 && (!sel || sel[k])) ? 1 : 0;
  var col = pmHexToRgb(currentColor), a = Math.round(currentAlpha * 255);
  var dirs = eightDir
    ? [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]
    : [[1, 0], [-1, 0], [0, 1], [0, -1]];
  var count = 0;
  for (var y = 0; y < h; y++) {
    for (var x = 0; x < w; x++) {
      var i = (y * w + x) * 4;
      if (d[i + 3] > 0) continue;
      var hit = false;
      for (var n = 0; n < dirs.length && !hit; n++) {
        var nx = x + dirs[n][0], ny = y + dirs[n][1];
        if (PM.tileMode) { nx = (nx + w) % w; ny = (ny + h) % h; }
        else if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        if (src[ny * w + nx]) hit = true;
      }
      if (hit) { d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; d[i + 3] = a; count++; }
    }
  }
  if (!count) {
    historyStack.pop(); historyIndex = historyStack.length - 1;
    showToast('외곽선을 그릴 그림이 없어요');
    return;
  }
  layer.ctx.putImageData(img, 0, 0);
  updateActiveLayerPreview();
  updatePaletteDisplay();
  showToast('외곽선 추가 (' + (eightDir ? '8방향' : '4방향') + ')');
}

/* ---------------------------------------------------------------------
   변형: 자유 회전(RotSprite) / 크기 조절
   --------------------------------------------------------------------- */
function pmScale2x(c) {
  var w = c.w, h = c.h, s = c.d, W = w * 2;
  var o = new Uint32Array(W * h * 2);
  for (var y = 0; y < h; y++) {
    for (var x = 0; x < w; x++) {
      var P = s[y * w + x];
      var A = y > 0 ? s[(y - 1) * w + x] : P;
      var B = x < w - 1 ? s[y * w + x + 1] : P;
      var C = x > 0 ? s[y * w + x - 1] : P;
      var D = y < h - 1 ? s[(y + 1) * w + x] : P;
      var o0 = (2 * y) * W + 2 * x, o1 = (2 * y + 1) * W + 2 * x;
      o[o0] = (C === A && C !== D && A !== B) ? A : P;
      o[o0 + 1] = (A === B && A !== C && B !== D) ? B : P;
      o[o1] = (D === C && D !== B && C !== A) ? C : P;
      o[o1 + 1] = (B === D && B !== A && D !== C) ? D : P;
    }
  }
  return { w: W, h: h * 2, d: o };
}

function pmTransformImage(imgData, angleDeg, scalePct, algo) {
  var sw = imgData.width, sh = imgData.height;
  var copy = new Uint8ClampedArray(imgData.data);
  for (var i = 0; i < copy.length; i += 4) if (copy[i + 3] === 0) copy[i] = copy[i + 1] = copy[i + 2] = 0;
  var cur = { w: sw, h: sh, d: new Uint32Array(copy.buffer) };
  var k = 1;
  if (algo === 'rotsprite' && sw * sh <= 256 * 256) {
    cur = pmScale2x(pmScale2x(pmScale2x(cur)));
    k = 8;
  }
  var a = angleDeg * Math.PI / 180, s = Math.max(0.01, scalePct / 100);
  var cos = Math.cos(a), sin = Math.sin(a);
  if (Math.abs(cos) < 1e-9) cos = 0;
  if (Math.abs(sin) < 1e-9) sin = 0;
  var ow = Math.max(1, Math.round((Math.abs(sw * cos) + Math.abs(sh * sin)) * s));
  var oh = Math.max(1, Math.round((Math.abs(sw * sin) + Math.abs(sh * cos)) * s));
  var out = new ImageData(ow, oh);
  var o32 = new Uint32Array(out.data.buffer);
  for (var oy = 0; oy < oh; oy++) {
    for (var ox = 0; ox < ow; ox++) {
      var u = (ox + 0.5 - ow / 2) / s, v = (oy + 0.5 - oh / 2) / s;
      var sx = u * cos + v * sin + sw / 2;
      var sy = -u * sin + v * cos + sh / 2;
      if (sx < 0 || sy < 0 || sx >= sw || sy >= sh) continue;
      o32[oy * ow + ox] = cur.d[Math.floor(sy * k) * cur.w + Math.floor(sx * k)];
    }
  }
  var c = pmMakeCanvas(ow, oh);
  c.getContext('2d').putImageData(out, 0, 0);
  return c;
}

function pmContentBBox(ctx) {
  var w = gridWidth, h = gridHeight, d = ctx.getImageData(0, 0, w, h).data;
  var minX = w, minY = h, maxX = -1, maxY = -1;
  for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
    if (d[(y * w + x) * 4 + 3] > 0) {
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
  }
  return maxX < 0 ? null : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

function pmOpenTransform() {
  var layer = pmActiveLayer();
  if (!layer) return;
  var ctx = layer.ctx;
  var hasSel = !!selectionRect;
  var r = hasSel ? { x: selectionRect.x, y: selectionRect.y, w: selectionRect.w, h: selectionRect.h } : pmContentBBox(ctx);
  if (!r) { showToast('변형할 그림이 없어요'); return; }
  saveHistory();
  var src = hasSel ? pmGetSelData(ctx) : ctx.getImageData(r.x, r.y, r.w, r.h);
  var srcCanvas = pmMakeCanvas(src.width, src.height);
  srcCanvas.getContext('2d').putImageData(src, 0, 0);
  if (hasSel) pmClearSel(ctx); else ctx.clearRect(r.x, r.y, r.w, r.h);
  updateActiveLayerPreview();

  var overlay = document.createElement('div');
  overlay.className = 'pm-modal-overlay';
  overlay.innerHTML =
    '<div class="pm-modal">' +
      '<span class="pm-modal-title">변형 (회전 / 크기)</span>' +
      '<div class="pm-modal-row"><label>각도</label><input type="range" id="pmTfAngleRange" min="-180" max="180" value="0"><input type="number" id="pmTfAngle" value="0" min="-180" max="180" style="width:54px">°</div>' +
      '<div class="pm-modal-row pm-quick"><button data-a="-90">-90°</button><button data-a="-45">-45°</button><button data-a="0">0°</button><button data-a="45">45°</button><button data-a="90">90°</button><button data-a="180">180°</button></div>' +
      '<div class="pm-modal-row"><label>크기</label><input type="number" id="pmTfScale" value="100" min="10" max="800" style="width:60px">%' +
        '<span class="pm-quick"><button data-s="50">50%</button><button data-s="100">100%</button><button data-s="200">200%</button></span></div>' +
      '<div class="pm-modal-row"><label>방식</label><select id="pmTfAlgo"><option value="rotsprite">RotSprite (픽셀 모양 유지)</option><option value="nearest">최근접 (빠름)</option></select></div>' +
      '<div class="pm-modal-hint">' + (hasSel ? '선택 영역' : '현재 레이어 그림') + '을 변형합니다. 캔버스에서 바로 미리 볼 수 있어요.</div>' +
      '<div class="pm-modal-btns"><button id="pmTfCancel" class="pm-btn-gray">취소</button><button id="pmTfApply" class="pm-btn-blue">적용</button></div>' +
    '</div>';
  document.body.appendChild(overlay);

  var angleR = overlay.querySelector('#pmTfAngleRange');
  var angleN = overlay.querySelector('#pmTfAngle');
  var scaleN = overlay.querySelector('#pmTfScale');
  var algoS = overlay.querySelector('#pmTfAlgo');
  var result = null, rx = 0, ry = 0;

  var render = function () {
    var ang = parseFloat(angleN.value) || 0;
    var sc = parseFloat(scaleN.value) || 100;
    result = pmTransformImage(src, ang, sc, algoS.value);
    rx = Math.round(r.x + r.w / 2 - result.width / 2);
    ry = Math.round(r.y + r.h / 2 - result.height / 2);
    previewCtx.clearRect(0, 0, gridWidth, gridHeight);
    previewCtx.drawImage(result, rx, ry);
  };
  angleR.addEventListener('input', function () { angleN.value = angleR.value; render(); });
  angleN.addEventListener('input', function () { angleR.value = angleN.value; render(); });
  scaleN.addEventListener('input', render);
  algoS.addEventListener('change', render);
  overlay.querySelectorAll('[data-a]').forEach(function (b) {
    b.addEventListener('click', function () { angleN.value = angleR.value = b.dataset.a; render(); });
  });
  overlay.querySelectorAll('[data-s]').forEach(function (b) {
    b.addEventListener('click', function () { scaleN.value = b.dataset.s; render(); });
  });

  var close = function () { overlay.remove(); previewCtx.clearRect(0, 0, gridWidth, gridHeight); };
  overlay.querySelector('#pmTfCancel').addEventListener('click', function () {
    ctx.drawImage(srcCanvas, r.x, r.y);
    historyStack.pop(); historyIndex = historyStack.length - 1;
    updateActiveLayerPreview();
    close();
  });
  overlay.querySelector('#pmTfApply').addEventListener('click', function () {
    render();
    ctx.drawImage(result, rx, ry);
    if (hasSel) {
      var d = result.getContext('2d').getImageData(0, 0, result.width, result.height).data;
      var m = new Uint8Array(result.width * result.height);
      for (var i = 0; i < m.length; i++) m[i] = d[i * 4 + 3] > 0 ? 1 : 0;
      selectionRect = { x: rx, y: ry, w: result.width, h: result.height };
      pmSelMask = m;
      drawSelectionOverlay();
    }
    updateActiveLayerPreview();
    updatePaletteDisplay();
    close();
    showToast('변형을 적용했어요');
  });
  render();
}

/* ---------------------------------------------------------------------
   레이어: 합성 / 블렌드 / 메타 정보
   --------------------------------------------------------------------- */
function pmCssBlend(blend) {
  for (var i = 0; i < PM_BLENDS.length; i++) if (PM_BLENDS[i][0] === blend) return PM_BLENDS[i][2];
  return 'normal';
}

function pmApplyLayerStyle(l) {
  l.canvas.style.mixBlendMode = pmCssBlend(l.blend || 'source-over');
}

// 내보내기/미리보기용 프레임 합성 (블렌드 모드·투명도·필터 반영)
function pmCompositeFrame(f, ctx) {
  f.layers.forEach(function (l) {
    if (!l.visible) return;
    ctx.save();
    ctx.globalCompositeOperation = l.blend || 'source-over';
    var flt = l.canvas.style.filter;
    if (flt && flt !== 'none') ctx.filter = flt;
    ctx.drawImage(l.canvas, 0, 0);
    ctx.restore();
  });
}

function pmLayerMeta(l) {
  return {
    blend: l.blend || 'source-over',
    alphaLock: !!l.alphaLock,
    linkId: l.linkId || null,
    brightness: l.brightness,
    contrast: l.contrast,
    saturate: l.saturate,
    opacity: l.opacity
  };
}

function pmApplyLayerMeta(l, m) {
  if (!m) return;
  l.blend = m.blend || 'source-over';
  l.alphaLock = !!m.alphaLock;
  l.linkId = m.linkId || null;
  ['brightness', 'contrast', 'saturate', 'opacity'].forEach(function (k) {
    if (typeof m[k] === 'number') l[k] = m[k];
  });
  if (!m.filter && [l.brightness, l.contrast, l.saturate, l.opacity].some(function (v) { return typeof v === 'number' && v !== 100; })) {
    l.canvas.style.filter = 'brightness(' + (l.brightness ?? 100) + '%) contrast(' + (l.contrast ?? 100) + '%) saturate(' + (l.saturate ?? 100) + '%) opacity(' + (l.opacity ?? 100) + '%)';
  }
  pmApplyLayerStyle(l);
}

function pmFrameMeta(f) {
  return { duration: f.duration || null };
}

function pmApplyFrameMeta(f, m) {
  f.duration = (m && m.duration) ? m.duration : null;
}

function pmSetTagsFromData(data) {
  PM.tags = (data && Array.isArray(data.tags)) ? data.tags.filter(function (t) { return t && typeof t.from === 'number'; }) : [];
  PM.activeTag = -1;
  PM.pingPong = !!(data && data.pingPong);
  var pp = document.getElementById('pmPingPong');
  if (pp) pp.checked = PM.pingPong;
  pmRefreshTagSelect();
}

function pmMergeDown(layer) {
  if (activeFrameIndex < 0) return false;
  var f = frames[activeFrameIndex];
  var idx = f.layers.indexOf(layer);
  if (idx <= 0) { showToast('아래에 병합할 레이어가 없어요'); return false; }
  pmRecord(function () {
    var below = f.layers[idx - 1];
    if (layer.visible) {
      below.ctx.save();
      below.ctx.globalCompositeOperation = layer.blend || 'source-over';
      var flt = layer.canvas.style.filter;
      if (flt && flt !== 'none') below.ctx.filter = flt;
      below.ctx.drawImage(layer.canvas, 0, 0);
      below.ctx.restore();
    }
    layer.canvas.remove();
    f.layers.splice(idx, 1);
    f.activeLayerIndex = idx - 1;
    renderLayerUI();
    selectLayer(idx - 1);
    updateFramePreview(f);
  });
  showToast('아래 레이어와 병합했어요');
  return true;
}

function pmToggleAlphaLock(layer) {
  layer = layer || pmActiveLayer();
  if (!layer) return;
  layer.alphaLock = !layer.alphaLock;
  renderLayerUI();
  pmUpdateAssistUI();
  showToast(layer.alphaLock ? '알파 잠금 켬: 칠해진 픽셀 위에만 그려져요' : '알파 잠금 끔');
}

/* ---------------------------------------------------------------------
   프로젝트 스냅샷 (구조 변경 되돌리기용)
   --------------------------------------------------------------------- */
function pmCaptureProject() {
  return {
    w: gridWidth,
    h: gridHeight,
    active: activeFrameIndex,
    tags: JSON.parse(JSON.stringify(PM.tags)),
    frames: frames.map(function (f) { return snapshotFrame(f); })
  };
}

function pmRestoreProject(s) {
  if (s.w !== gridWidth || s.h !== gridHeight) {
    gridWidth = s.w; gridHeight = s.h;
    widthInput.value = gridWidth; heightInput.value = gridHeight;
    updateContainerDimensions();
    drawGrid();
  }
  frames.forEach(function (f) {
    f.layers.forEach(function (l) { l.canvas.remove(); });
    f.blockEl.remove();
  });
  frames = [];
  activeFrameIndex = -1;
  s.frames.forEach(function (fs) {
    var fo = createFrameObject(fs.id);
    fo.visible = fs.visible;
    fo.duration = fs.duration || null;
    frames.push(fo);
    fs.layers.forEach(function (ls) {
      var copy = Object.assign({}, ls);
      delete copy.insertIndex;
      createLayerForFrame(fo, copy);
    });
    fo.activeLayerIndex = fs.activeLayerIndex;
    fo.blockEl.classList.toggle('hidden-block', !fo.visible);
    fo.layers.forEach(function (l) { l.canvas.style.display = 'none'; });
  });
  PM.tags = JSON.parse(JSON.stringify(s.tags || []));
  if (PM.activeTag >= PM.tags.length) PM.activeTag = -1;
  pmRefreshTagSelect();
  renderFrameUI();
  selectFrame(Math.max(0, Math.min(s.active, frames.length - 1)));
  frames.forEach(function (f) { updateFramePreview(f); });
  updatePaletteDisplay();
}

function pmRecord(fn) {
  var before = pmCaptureProject();
  fn();
  var after = pmCaptureProject();
  pushHistoryEntry({ type: 'project', before: before, after: after });
}

/* ---------------------------------------------------------------------
   링크 프레임 (링크드 셀)
   --------------------------------------------------------------------- */
function pmNewLinkId() {
  PM.linkCounter++;
  return 'k' + Date.now().toString(36) + PM.linkCounter;
}

function pmSyncLinked() {
  var l = pmActiveLayer();
  if (!l || !l.linkId) return;
  var cur = frames[activeFrameIndex];
  frames.forEach(function (of) {
    if (of === cur) return;
    var touched = false;
    of.layers.forEach(function (ol) {
      if (ol !== l && ol.linkId === l.linkId) {
        ol.ctx.clearRect(0, 0, gridWidth, gridHeight);
        ol.ctx.drawImage(l.canvas, 0, 0);
        touched = true;
      }
    });
    if (touched) updateFramePreview(of);
  });
}

// updateActiveLayerPreview() 끝에서 호출됨
function pmAfterLayerChange() {
  var l = pmActiveLayer();
  if (l && l.linkId) {
    if (pmStroke) pmStroke.linkDirty = true;
    else pmSyncLinked();
  }
  pmRefreshTile();
}

function pmLinkDuplicate() {
  if (activeFrameIndex < 0) return;
  var at = activeFrameIndex;
  pmRecord(function () {
    var src = frames[at];
    var nf = createFrameObject();
    nf.visible = src.visible;
    nf.duration = src.duration || null;
    frames.splice(at + 1, 0, nf);
    src.layers.forEach(function (sl) {
      if (!sl.linkId) sl.linkId = pmNewLinkId();
      var nl = createLayerForFrame(nf);
      nl.name = sl.name;
      nl.visible = sl.visible;
      pmApplyLayerMeta(nl, pmLayerMeta(sl));
      nl.canvas.style.filter = sl.canvas.style.filter;
      nl.ctx.drawImage(sl.canvas, 0, 0);
    });
    nf.activeLayerIndex = src.activeLayerIndex;
    nf.layers.forEach(function (l) { l.canvas.style.display = 'none'; });
    PM.tags.forEach(function (t) {
      if (t.from > at) t.from++;
      if (t.to >= at) t.to++;
    });
    updateFramePreview(nf);
    renderFrameUI();
    selectFrame(at + 1);
  });
  showToast('링크 프레임을 만들었어요. 한쪽을 고치면 같이 바뀌어요');
}

function pmUnlinkFrame() {
  if (activeFrameIndex < 0) return;
  var f = frames[activeFrameIndex];
  if (!f.layers.some(function (l) { return l.linkId; })) { showToast('링크된 레이어가 없어요'); return; }
  pmRecord(function () {
    f.layers.forEach(function (l) { l.linkId = null; });
    pmCleanupLinks();
  });
  renderLayerUI();
  updateFrameNumbers();
  showToast('현재 프레임의 링크를 해제했어요');
}

/* ---------------------------------------------------------------------
   애니메이션: 프레임 길이 / 구간 / 핑퐁
   --------------------------------------------------------------------- */
function pmFrameDelay(idx) {
  var f = frames[idx];
  var fps = parseInt(fpsInput.value) || 6;
  return (f && f.duration) ? f.duration : 1000 / fps;
}

function pmBuildSequence() {
  var n = frames.length;
  if (!n) return [0];
  var from = 0, to = n - 1;
  var t = PM.tags[PM.activeTag];
  if (t) {
    from = Math.max(0, Math.min(n - 1, t.from));
    to = Math.max(0, Math.min(n - 1, t.to));
    if (from > to) { var tmp = from; from = to; to = tmp; }
  }
  var seq = [];
  for (var i = from; i <= to; i++) seq.push(i);
  if (PM.pingPong) for (var j = to - 1; j > from; j--) seq.push(j);
  return seq.length ? seq : [0];
}

function pmStartLoop(cb) {
  var h = { t: null, stop: false };
  var seq = pmBuildSequence();
  var pos = 0;
  var tick = function () {
    if (h.stop || !frames.length) return;
    var idx = Math.min(seq[pos % seq.length], frames.length - 1);
    cb(idx);
    pos = (pos + 1) % seq.length;
    h.t = setTimeout(tick, pmFrameDelay(idx));
  };
  tick();
  return h;
}

function pmStopLoop(h) {
  if (!h) return;
  if (typeof h === 'object') { h.stop = true; clearTimeout(h.t); }
  else clearInterval(h);
}

function pmEditFrameDuration(frameObj) {
  var cur = frameObj.duration ? String(frameObj.duration) : '';
  var fps = parseInt(fpsInput.value) || 6;
  var v = prompt('이 프레임을 보여줄 시간(ms)을 입력하세요.\n비워두면 FPS 기본값(' + Math.round(1000 / fps) + 'ms)을 따릅니다.', cur);
  if (v === null) return;
  v = v.trim();
  var n = parseInt(v, 10);
  frameObj.duration = (!v || !n || n <= 0) ? null : Math.min(10000, Math.max(10, n));
  updateFrameNumbers();
  showToast(frameObj.duration ? ('프레임 길이: ' + frameObj.duration + 'ms') : '프레임 길이: 기본값');
}

// 짝이 없는 링크(혼자 남은 링크)는 자동으로 정리
function pmCleanupLinks() {
  var count = {};
  frames.forEach(function (f) { f.layers.forEach(function (l) { if (l.linkId) count[l.linkId] = (count[l.linkId] || 0) + 1; }); });
  frames.forEach(function (f) { f.layers.forEach(function (l) { if (l.linkId && count[l.linkId] < 2) l.linkId = null; }); });
}

function pmDecorateFrames() {
  pmCleanupLinks();
  frames.forEach(function (f, idx) {
    var tag = f.blockEl.querySelector('.block-number');
    if (!tag) return;
    var t = null;
    for (var i = 0; i < PM.tags.length; i++) {
      var tg = PM.tags[i];
      if (idx >= Math.min(tg.from, tg.to) && idx <= Math.max(tg.from, tg.to)) { t = tg; break; }
    }
    var linked = f.layers.some(function (l) { return l.linkId; });
    var txt = String(idx + 1);
    if (f.duration) txt += '·' + f.duration + 'ms';
    tag.innerHTML = (t ? '<i class="pm-tag-dot" style="background:' + t.color + '"></i>' : '') + txt + (linked ? pmIcon('link', 9) : '');
    tag.style.color = t ? t.color : '';
    tag.style.fontWeight = t ? 'bold' : '';
    f.blockEl.title = (idx + 1) + '번 프레임' + (t ? ' [' + t.name + ']' : '') + ' · ' + (f.duration ? f.duration + 'ms' : '기본 길이') + (linked ? ' · 링크됨' : '') + (f.visible ? '' : ' · 숨김') + '\n우클릭: 관리 메뉴 · 드래그: 순서 변경';
  });
}

function pmRefreshTagSelect() {
  var sel = document.getElementById('pmTagSelect');
  if (!sel) return;
  sel.innerHTML = '<option value="-1">전체 프레임</option>' + PM.tags.map(function (t, i) {
    return '<option value="' + i + '">' + t.name.replace(/</g, '&lt;') + ' (' + (t.from + 1) + '–' + (t.to + 1) + ')</option>';
  }).join('');
  sel.value = String(PM.activeTag);
  if (typeof pmUpdateAnimSummary === 'function') pmUpdateAnimSummary();
  if (typeof frames !== 'undefined' && frames.length) pmDecorateFrames();
}

function pmAddTag() {
  if (!frames.length) return;
  var name = prompt('구간 이름을 입력하세요 (예: idle, walk, attack)', 'tag' + (PM.tags.length + 1));
  if (name === null || !name.trim()) return;
  var def = (activeFrameIndex + 1) + '-' + frames.length;
  var range = prompt('프레임 범위를 입력하세요 (예: 1-4)', def);
  if (range === null) return;
  var m = range.match(/(\d+)\s*[-~–]\s*(\d+)/) || range.match(/(\d+)/);
  if (!m) { showToast('범위를 이해하지 못했어요 (예: 1-4)'); return; }
  var a = parseInt(m[1], 10) - 1, b = parseInt(m[2] || m[1], 10) - 1;
  a = Math.max(0, Math.min(frames.length - 1, a));
  b = Math.max(0, Math.min(frames.length - 1, b));
  PM.tags.push({ name: name.trim().slice(0, 20), from: Math.min(a, b), to: Math.max(a, b), color: PM_TAG_COLORS[PM.tags.length % PM_TAG_COLORS.length] });
  PM.activeTag = PM.tags.length - 1;
  pmRefreshTagSelect();
  showToast('구간 "' + name.trim() + '" 추가: 재생과 GIF 저장에 이 구간이 쓰여요');
}

function pmDeleteTag() {
  if (PM.activeTag < 0 || !PM.tags[PM.activeTag]) { showToast('삭제할 구간을 먼저 고르세요'); return; }
  var t = PM.tags.splice(PM.activeTag, 1)[0];
  PM.activeTag = -1;
  pmRefreshTagSelect();
  showToast('구간 "' + t.name + '" 삭제');
}

/* ---------------------------------------------------------------------
   구간 관리 창
   --------------------------------------------------------------------- */
var pmTM = null;

function pmOpenTagManager() {
  if (pmTM) { pmTM.close(); }
  if (!frames.length) { showToast('프레임이 없어요'); return; }
  var esc = function (v) { return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); };
  var state = { a: -1, b: -1, focus: PM.activeTag >= 0 ? PM.activeTag : (PM.tags.length ? 0 : -1), dragging: false, loop: null, playing: true };
  if (state.focus >= 0 && PM.tags[state.focus]) { state.a = PM.tags[state.focus].from; state.b = PM.tags[state.focus].to; }

  var ov = document.createElement('div');
  ov.className = 'pm-tm-overlay';
  ov.innerHTML =
    '<div class="pm-tm" role="dialog" aria-label="구간 관리">' +
      '<div class="pm-tm-head">' +
        '<span class="pm-tm-title">' + pmIcon('tag', 16) + ' 구간 관리</span>' +
        '<span class="pm-tm-sub">idle · walk · attack 처럼 애니메이션을 구간으로 나눠 따로 재생하고 GIF로 저장해요</span>' +
        '<button class="pm-tm-x" title="닫기 (Esc)">' + pmIcon('close', 12) + '</button>' +
      '</div>' +
      '<div class="pm-tm-stripwrap"><div class="pm-tm-lanes"></div><div class="pm-tm-strip"></div></div>' +
      '<div class="pm-tm-selbar">' +
        '<span class="pm-tm-selinfo"></span>' +
        '<button class="pm-tm-btn pm-tm-new">' + pmIcon('plus', 11) + ' 선택 범위로 새 구간</button>' +
        '<button class="pm-tm-btn pm-tm-apply">선택 범위를 이 구간에 적용</button>' +
      '</div>' +
      '<div class="pm-tm-body">' +
        '<div class="pm-tm-listwrap">' +
          '<div class="pm-tm-listhead"><span>재생</span><span>색</span><span>이름</span><span>범위</span><span></span></div>' +
          '<div class="pm-tm-list"></div>' +
          '<div class="pm-tm-empty">아직 구간이 없어요.<br>위 프레임 줄을 드래그해서 범위를 고르고 <b>선택 범위로 새 구간</b>을 눌러 보세요.</div>' +
        '</div>' +
        '<div class="pm-tm-preview">' +
          '<div class="pm-tm-pvtitle">미리보기</div>' +
          '<div class="pm-tm-canvaswrap"><canvas class="pm-tm-canvas"></canvas></div>' +
          '<div class="pm-tm-pvinfo"></div>' +
          '<div class="pm-tm-pvctrl">' +
            '<button class="pm-tm-btn pm-tm-play"></button>' +
            '<label class="pm-switch"><input type="checkbox" class="pm-tm-pp"' + (PM.pingPong ? ' checked' : '') + '><i></i><span>핑퐁</span></label>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="pm-tm-foot">' +
        '<span class="pm-tm-tip">프레임 길이는 프레임 블록의 ' + pmIcon('timer', 10) + ' 버튼으로 바꿔요</span>' +
        '<button class="pm-tm-btn pm-tm-all">전체 프레임 재생으로</button>' +
        '<button class="pm-tm-btn pm-tm-done">완료</button>' +
      '</div>' +
    '</div>';
  document.body.appendChild(ov);
  var q = function (s) { return ov.querySelector(s); };
  var strip = q('.pm-tm-strip'), lanes = q('.pm-tm-lanes'), list = q('.pm-tm-list');
  var canvas = q('.pm-tm-canvas');
  canvas.width = gridWidth; canvas.height = gridHeight;
  var cctx = canvas.getContext('2d');
  var CELL = 58, GAP = 8;

  var range = function () {
    if (state.a < 0) return null;
    return [Math.min(state.a, state.b), Math.max(state.a, state.b)];
  };

  function renderStrip() {
    strip.innerHTML = '';
    var r = range();
    frames.forEach(function (f, i) {
      var c = document.createElement('div');
      c.className = 'pm-tm-cell' + (r && i >= r[0] && i <= r[1] ? ' sel' : '') + (i === activeFrameIndex ? ' cur' : '');
      c.dataset.i = i;
      c.innerHTML = '<img src="' + (f.imgPreviewEl ? f.imgPreviewEl.src : '') + '" alt="">' +
        '<span>' + (i + 1) + (f.duration ? '<small>' + f.duration + 'ms</small>' : '') + '</span>';
      strip.appendChild(c);
    });
    // 구간 막대 (겹치면 줄을 나눠서)
    lanes.innerHTML = '';
    var laneEnds = [];
    PM.tags.forEach(function (t, ti) {
      var a = Math.max(0, Math.min(t.from, t.to)), b = Math.min(frames.length - 1, Math.max(t.from, t.to));
      var lane = 0;
      while (laneEnds[lane] !== undefined && laneEnds[lane] >= a) lane++;
      laneEnds[lane] = b;
      var bar = document.createElement('div');
      bar.className = 'pm-tm-bar' + (ti === state.focus ? ' focus' : '');
      bar.style.left = (a * (CELL + GAP)) + 'px';
      bar.style.width = ((b - a + 1) * (CELL + GAP) - GAP) + 'px';
      bar.style.top = (lane * 17) + 'px';
      bar.style.background = t.color;
      bar.textContent = t.name;
      bar.title = t.name + ' (' + (a + 1) + '–' + (b + 1) + ')';
      bar.addEventListener('click', function () { focusTag(ti); });
      lanes.appendChild(bar);
    });
    lanes.style.height = (Math.max(1, laneEnds.length) * 17) + 'px';
    var info = q('.pm-tm-selinfo');
    info.innerHTML = r ? '선택: <b>' + (r[0] + 1) + '–' + (r[1] + 1) + '번</b> (' + (r[1] - r[0] + 1) + '프레임)' : '프레임 줄을 드래그해 범위를 고르세요';
    q('.pm-tm-new').disabled = !r;
    q('.pm-tm-apply').disabled = !r || state.focus < 0;
  }

  function renderList() {
    list.innerHTML = '';
    q('.pm-tm-empty').style.display = PM.tags.length ? 'none' : 'block';
    PM.tags.forEach(function (t, i) {
      var row = document.createElement('div');
      row.className = 'pm-tm-row' + (i === state.focus ? ' focus' : '');
      row.innerHTML =
        '<label class="pm-tm-radio" title="재생·GIF 저장에 이 구간 사용"><input type="radio" name="pmTmActive"' + (PM.activeTag === i ? ' checked' : '') + '><i></i></label>' +
        '<label class="pm-tm-color" title="구간 색" style="background:' + t.color + '"><input type="color" value="' + t.color + '"></label>' +
        '<input class="pm-tm-name" type="text" value="' + esc(t.name) + '" maxlength="20" spellcheck="false">' +
        '<span class="pm-tm-range"><input type="number" class="pm-tm-from" min="1" max="' + frames.length + '" value="' + (t.from + 1) + '">–' +
          '<input type="number" class="pm-tm-to" min="1" max="' + frames.length + '" value="' + (t.to + 1) + '"></span>' +
        '<span class="pm-tm-rowbtns">' +
          '<button class="pm-tm-ibtn pm-tm-dup" title="구간 복제">' + pmIcon('copy', 11) + '</button>' +
          '<button class="pm-tm-ibtn pm-tm-del" title="구간 삭제">' + pmIcon('trash', 11) + '</button>' +
        '</span>';
      row.addEventListener('pointerdown', function (e) { if (!e.target.closest('.pm-tm-del')) focusTag(i, true); });
      row.querySelector('input[type=radio]').addEventListener('change', function () { PM.activeTag = i; changed(); });
      row.querySelector('input[type=color]').addEventListener('input', function (e) {
        t.color = e.target.value; row.querySelector('.pm-tm-color').style.background = t.color; renderStrip(); pmRefreshTagSelect();
      });
      row.querySelector('.pm-tm-name').addEventListener('input', function (e) { t.name = e.target.value.slice(0, 20) || '구간'; renderStrip(); pmRefreshTagSelect(); });
      var clampF = function (v) { return Math.max(0, Math.min(frames.length - 1, (parseInt(v, 10) || 1) - 1)); };
      row.querySelector('.pm-tm-from').addEventListener('change', function (e) {
        t.from = clampF(e.target.value); if (t.from > t.to) t.to = t.from; state.a = t.from; state.b = t.to; changed();
      });
      row.querySelector('.pm-tm-to').addEventListener('change', function (e) {
        t.to = clampF(e.target.value); if (t.to < t.from) t.from = t.to; state.a = t.from; state.b = t.to; changed();
      });
      row.querySelector('.pm-tm-dup').addEventListener('click', function () {
        PM.tags.splice(i + 1, 0, { name: (t.name + ' 복사').slice(0, 20), from: t.from, to: t.to, color: PM_TAG_COLORS[(PM.tags.length) % PM_TAG_COLORS.length] });
        if (PM.activeTag > i) PM.activeTag++;
        state.focus = i + 1; changed();
      });
      row.querySelector('.pm-tm-del').addEventListener('click', function (e) {
        e.stopPropagation();
        PM.tags.splice(i, 1);
        if (PM.activeTag === i) PM.activeTag = -1; else if (PM.activeTag > i) PM.activeTag--;
        state.focus = Math.min(state.focus, PM.tags.length - 1);
        changed();
        showToast('구간 "' + t.name + '" 삭제');
      });
      list.appendChild(row);
    });
  }

  function focusTag(i, keepInputs) {
    state.focus = i;
    var t = PM.tags[i];
    if (t) { state.a = t.from; state.b = t.to; }
    renderStrip();
    if (!keepInputs) renderList();
    else list.querySelectorAll('.pm-tm-row').forEach(function (r, ri) { r.classList.toggle('focus', ri === i); });
    restartPreview();
  }

  function changed() {
    renderStrip(); renderList(); pmRefreshTagSelect(); restartPreview();
  }

  // 미리보기
  function previewSeq() {
    var r = range();
    var a = r ? r[0] : 0, b = r ? r[1] : frames.length - 1;
    var seq = [];
    for (var i = a; i <= b; i++) seq.push(i);
    if (PM.pingPong) for (var j = b - 1; j > a; j--) seq.push(j);
    return seq;
  }
  function restartPreview() {
    if (state.loop) clearTimeout(state.loop);
    var seq = previewSeq(), pos = 0;
    var total = seq.reduce(function (s, i) { return s + pmFrameDelay(i); }, 0);
    q('.pm-tm-pvinfo').textContent = seq.length + '장 재생 · 한 바퀴 ' + (total / 1000).toFixed(2) + '초' + (PM.pingPong ? ' · 핑퐁' : '');
    var draw = function (idx) {
      cctx.clearRect(0, 0, canvas.width, canvas.height);
      if (frames[idx]) pmCompositeFrame(frames[idx], cctx);
      strip.querySelectorAll('.pm-tm-cell').forEach(function (c) { c.classList.toggle('playing', +c.dataset.i === idx); });
    };
    var tick = function () {
      if (!document.body.contains(ov)) return;
      var idx = seq[pos % seq.length];
      draw(idx);
      if (!state.playing) return;
      pos++;
      state.loop = setTimeout(tick, pmFrameDelay(idx));
    };
    tick();
    q('.pm-tm-play').innerHTML = state.playing ? pmIcon('pause', 11) + ' 일시정지' : pmIcon('play', 11) + ' 재생';
  }

  // 프레임 줄 드래그 선택
  var cellAt = function (e) {
    var el = document.elementFromPoint(e.clientX, e.clientY);
    el = el && el.closest('.pm-tm-cell');
    return el && strip.contains(el) ? +el.dataset.i : -1;
  };
  strip.addEventListener('pointerdown', function (e) {
    var i = cellAt(e);
    if (i < 0) return;
    e.preventDefault();
    state.dragging = true; state.a = state.b = i;
    strip.setPointerCapture(e.pointerId);
    renderStrip();
  });
  strip.addEventListener('pointermove', function (e) {
    if (!state.dragging) return;
    var i = cellAt(e);
    if (i >= 0 && i !== state.b) { state.b = i; renderStrip(); }
  });
  strip.addEventListener('pointerup', function () { if (state.dragging) { state.dragging = false; restartPreview(); } });

  q('.pm-tm-new').addEventListener('click', function () {
    var r = range();
    if (!r) return;
    var n = 1;
    while (PM.tags.some(function (t) { return t.name === 'tag' + n; })) n++;
    PM.tags.push({ name: 'tag' + n, from: r[0], to: r[1], color: PM_TAG_COLORS[PM.tags.length % PM_TAG_COLORS.length] });
    state.focus = PM.tags.length - 1;
    if (PM.activeTag < 0) PM.activeTag = state.focus;
    changed();
    var inp = list.querySelectorAll('.pm-tm-name')[state.focus];
    if (inp) { inp.focus(); inp.select(); }
  });
  q('.pm-tm-apply').addEventListener('click', function () {
    var r = range(), t = PM.tags[state.focus];
    if (!r || !t) return;
    t.from = r[0]; t.to = r[1];
    changed();
    showToast('"' + t.name + '" 범위를 ' + (r[0] + 1) + '–' + (r[1] + 1) + '번으로 바꿨어요');
  });
  q('.pm-tm-play').addEventListener('click', function () { state.playing = !state.playing; restartPreview(); });
  q('.pm-tm-pp').addEventListener('change', function (e) {
    PM.pingPong = e.target.checked;
    var rb = document.getElementById('pmPingPong');
    if (rb) rb.checked = PM.pingPong;
    restartPreview();
  });
  q('.pm-tm-all').addEventListener('click', function () { PM.activeTag = -1; changed(); showToast('재생·GIF가 전체 프레임을 써요'); });

  var close = function () {
    if (state.loop) clearTimeout(state.loop);
    window.removeEventListener('keydown', onKey, true);
    ov.remove();
    pmTM = null;
    pmRefreshTagSelect();
  };
  var onKey = function (e) {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    e.stopImmediatePropagation();   // 창이 열려 있는 동안 에디터 단축키 막기 (입력은 그대로 됨)
  };
  window.addEventListener('keydown', onKey, true);
  q('.pm-tm-x').addEventListener('click', close);
  q('.pm-tm-done').addEventListener('click', close);
  ov.addEventListener('pointerdown', function (e) { if (e.target === ov) close(); });

  pmTM = { close: close, state: state, el: ov, refresh: function () { renderStrip(); renderList(); restartPreview(); } };
  renderStrip(); renderList(); restartPreview();
  var curCell = strip.querySelector('.pm-tm-cell.sel');
  if (curCell && curCell.scrollIntoView) curCell.scrollIntoView({ block: 'nearest', inline: 'center' });
}

/* ---------------------------------------------------------------------
   우클릭 관리 메뉴 (프레임 · 레이어) — 화면 밖으로 나가지 않게 배치
   --------------------------------------------------------------------- */
var pmCtxEl = null;
var pmCtxOpenedAt = 0;

function pmCloseContextMenu() {
  if (!pmCtxEl) return;
  pmCtxEl.remove();
  pmCtxEl = null;
  window.removeEventListener('keydown', pmCtxKey, true);
}

function pmCtxKey(e) {
  if (!pmCtxEl) return;
  var items = Array.prototype.slice.call(pmCtxEl.querySelectorAll('.pm-ctx-item:not(.disabled)'));
  var cur = items.indexOf(pmCtxEl.querySelector('.pm-ctx-item.hover'));
  if (e.key === 'Escape') { pmCloseContextMenu(); }
  else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    var n = e.key === 'ArrowDown' ? (cur + 1) % items.length : (cur - 1 + items.length) % items.length;
    items.forEach(function (it, i) { it.classList.toggle('hover', i === n); });
    if (items[n] && items[n].scrollIntoView) items[n].scrollIntoView({ block: 'nearest' });
  } else if (e.key === 'Enter' && cur >= 0) { items[cur].click(); }
  else return;
  e.preventDefault();
  e.stopImmediatePropagation();
}

// items: { icon, label, hint, action, disabled, danger, checked } 또는 '-' (구분선) 또는 { title }
function pmContextMenu(x, y, items) {
  pmCloseContextMenu();
  var el = document.createElement('div');
  el.className = 'pm-ctx';
  el.setAttribute('role', 'menu');
  items.forEach(function (it) {
    if (it === '-') { var sep = document.createElement('div'); sep.className = 'pm-ctx-sep'; el.appendChild(sep); return; }
    if (it.title) { var t = document.createElement('div'); t.className = 'pm-ctx-title'; t.innerHTML = it.title; el.appendChild(t); return; }
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'pm-ctx-item' + (it.disabled ? ' disabled' : '') + (it.danger ? ' danger' : '') + (it.checked ? ' checked' : '');
    b.setAttribute('role', 'menuitem');
    b.innerHTML = '<span class="pm-ctx-ic">' + (it.icon ? pmIcon(it.icon, 12) : '') + '</span>' +
      '<span class="pm-ctx-label">' + it.label + '</span>' +
      (it.checked !== undefined ? '<span class="pm-ctx-check">' + (it.checked ? '켬' : '끔') + '</span>' : '') +
      (it.hint ? '<span class="pm-ctx-hint">' + it.hint + '</span>' : '');
    if (it.disabled) b.disabled = true;
    b.addEventListener('pointerenter', function () {
      el.querySelectorAll('.pm-ctx-item').forEach(function (o) { o.classList.toggle('hover', o === b); });
    });
    b.addEventListener('click', function () {
      if (it.disabled) return;
      pmCloseContextMenu();
      try { it.action(); } catch (err) { console.error(err); }
    });
    el.appendChild(b);
  });
  el.style.left = '-9999px';
  el.style.top = '0px';
  document.body.appendChild(el);
  pmCtxEl = el;
  pmCtxOpenedAt = performance.now();

  // 화면 안에 들어오도록 위치 보정 (오른쪽/아래가 부족하면 왼쪽/위로 연다)
  var M = 8, vw = window.innerWidth, vh = window.innerHeight;
  el.style.maxHeight = (vh - M * 2) + 'px';
  var w = el.offsetWidth, h = el.offsetHeight;
  var left = x + 2, top = y + 2;
  if (left + w > vw - M) left = Math.max(M, x - w - 2);
  if (top + h > vh - M) top = (y - h - 2 >= M) ? y - h - 2 : Math.max(M, vh - M - h);
  el.style.left = Math.round(left) + 'px';
  el.style.top = Math.round(top) + 'px';
  el.style.transformOrigin = (left < x ? 'right' : 'left') + ' ' + (top < y ? 'bottom' : 'top');
  el.classList.add('open');

  window.addEventListener('keydown', pmCtxKey, true);
}

(function () {
  var closeIfOutside = function (e) { if (pmCtxEl && !pmCtxEl.contains(e.target) && performance.now() - pmCtxOpenedAt > 50) pmCloseContextMenu(); };
  document.addEventListener('pointerdown', closeIfOutside, true);
  window.addEventListener('resize', pmCloseContextMenu);
  window.addEventListener('blur', pmCloseContextMenu);
  document.addEventListener('scroll', function (e) { if (pmCtxEl && !pmCtxEl.contains(e.target)) pmCloseContextMenu(); }, true);
  document.addEventListener('wheel', function (e) { if (pmCtxEl && !pmCtxEl.contains(e.target)) pmCloseContextMenu(); }, { passive: true, capture: true });
})();

function pmMoveFrame(from, to) {
  if (to < 0 || to >= frames.length || from === to) return;
  var f = frames.splice(from, 1)[0];
  frames.splice(to, 0, f);
  renderFrameUI();
  activeFrameIndex = -1;
  frames.forEach(function (fr) { fr.layers.forEach(function (l) { l.canvas.style.display = 'none'; }); });
  selectFrame(to);
}

function pmDuplicateFrameAt(idx) {
  activeFrameIndex = idx;
  duplicateFrame();
  pmMoveFrame(frames.length - 1, idx + 1);
  showToast((idx + 1) + '번 프레임을 바로 뒤에 복제했어요');
}

function pmFrameMenu(frameObj, x, y) {
  var idx = frames.indexOf(frameObj);
  if (idx < 0) return;
  var linked = frameObj.layers.some(function (l) { return l.linkId; });
  var n = frames.length;
  pmContextMenu(x, y, [
    { title: '프레임 ' + (idx + 1) + (frameObj.duration ? ' <small>' + frameObj.duration + 'ms</small>' : '') },
    { icon: 'copy', label: '복제 (바로 뒤에)', action: function () { pmDuplicateFrameAt(idx); } },
    linked
      ? { icon: 'link', label: '링크 해제', action: function () { selectFrame(idx); pmUnlinkFrame(); pmUpdateAssistUI(); } }
      : { icon: 'link', label: '링크 복제', hint: '그림 공유', action: function () { selectFrame(idx); pmLinkDuplicate(); pmUpdateAssistUI(); } },
    { icon: 'plus', label: '빈 프레임 추가 (바로 뒤에)', action: function () { addFrame(); pmMoveFrame(frames.length - 1, idx + 1); } },
    '-',
    { icon: 'eye', label: frameObj.visible ? '숨기기' : '보이기', action: function () { toggleFrameVisibility(frameObj.id); } },
    { icon: 'timer', label: '프레임 길이…', hint: frameObj.duration ? frameObj.duration + 'ms' : '기본', action: function () { pmEditFrameDuration(frameObj); } },
    { icon: 'tag', label: '이 프레임으로 구간 관리…', action: function () {
        selectFrame(idx);
        pmOpenTagManager();
        if (pmTM) { pmTM.state.a = pmTM.state.b = idx; pmTM.state.focus = -1; pmTM.refresh(); }
      } },
    '-',
    { icon: 'prev', label: '왼쪽으로 이동', disabled: idx === 0, action: function () { pmMoveFrame(idx, idx - 1); } },
    { icon: 'next', label: '오른쪽으로 이동', disabled: idx === n - 1, action: function () { pmMoveFrame(idx, idx + 1); } },
    '-',
    { icon: 'trash', label: '삭제', danger: true, disabled: n <= 1, action: function () { deleteFrame(frameObj.id); } }
  ]);
}

function pmDuplicateLayerAt(idx) {
  var f = frames[activeFrameIndex];
  var src = f.layers[idx];
  if (!src) return;
  pmRecord(function () {
    var nl = createLayerForFrame(f);
    nl.name = src.name + ' (복사)';
    nl.visible = src.visible;
    pmApplyLayerMeta(nl, Object.assign(pmLayerMeta(src), { linkId: null }));
    nl.canvas.style.filter = src.canvas.style.filter;
    nl.ctx.drawImage(src.canvas, 0, 0);
    f.layers.splice(f.layers.indexOf(nl), 1);
    f.layers.splice(idx + 1, 0, nl);
    renderLayerUI();
    selectLayer(idx + 1);
    updateFramePreview(f);
  });
}

function pmMoveLayer(from, to) {
  var f = frames[activeFrameIndex];
  if (!f || to < 0 || to >= f.layers.length || from === to) return;
  var l = f.layers.splice(from, 1)[0];
  f.layers.splice(to, 0, l);
  renderLayerUI();
  selectLayer(to);
  updateFramePreview(f);
}

function pmLayerMenu(l, idx, x, y) {
  var f = frames[activeFrameIndex];
  if (!f) return;
  var n = f.layers.length;
  var blendName = (PM_BLENDS.find(function (b) { return b[0] === (l.blend || 'source-over'); }) || [0, '보통'])[1];
  pmContextMenu(x, y, [
    { title: String(l.name).replace(/&/g, '&amp;').replace(/</g, '&lt;') + ' <small>' + blendName + '</small>' },
    { icon: 'pencil', label: '이름 바꾸기…', hint: '더블클릭', action: function () { renameLayer(l); } },
    { icon: 'copy', label: '복제', action: function () { pmDuplicateLayerAt(idx); } },
    { icon: 'plus', label: '새 레이어', action: function () { addLayer(); } },
    '-',
    { icon: 'eye', label: l.visible ? '숨기기' : '보이기', action: function () { toggleLayerVisibility(l.id); } },
    { icon: 'lock', label: '알파 잠금', checked: !!l.alphaLock, hint: 'L', action: function () { pmToggleAlphaLock(l); } },
    { icon: 'gear', label: '레이어 설정…', hint: '블렌드 · 투명도', action: function () { openLayerEditModal(l); } },
    '-',
    { icon: 'up', label: '위로 올리기', disabled: idx >= n - 1, action: function () { pmMoveLayer(idx, idx + 1); } },
    { icon: 'down', label: '아래로 내리기', disabled: idx <= 0, action: function () { pmMoveLayer(idx, idx - 1); } },
    { icon: 'blend', label: '아래 레이어와 병합', disabled: idx <= 0, action: function () { pmMergeDown(l); } },
    l.linkId ? { icon: 'link', label: '이 레이어 링크 해제', action: function () { pmRecord(function () { l.linkId = null; pmCleanupLinks(); }); renderLayerUI(); updateFrameNumbers(); pmUpdateAssistUI(); } } : null,
    '-',
    { icon: 'trash', label: '삭제', danger: true, disabled: n <= 1, action: function () { deleteLayer(l.id); } }
  ].filter(Boolean));
}

/* ---------------------------------------------------------------------
   색 정리: 눈으로 거의 같은 색을 하나로 합치기 (전/후 비교 · 강도 조절)
   --------------------------------------------------------------------- */
function pmSrgbToLab(r, g, b) {
  var f = function (c) { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  var R = f(r), G = f(g), B = f(b);
  var X = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
  var Y = (R * 0.2126 + G * 0.7152 + B * 0.0722);
  var Z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  var h = function (t) { return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; };
  var fx = h(X), fy = h(Y), fz = h(Z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function pmCleanupTargets(scope) {
  if (activeFrameIndex < 0) return [];
  if (scope === 'layer') { var l = pmActiveLayer(); return l ? [l] : []; }
  if (scope === 'frame') return frames[activeFrameIndex].layers.slice();
  var out = [];
  frames.forEach(function (f) { f.layers.forEach(function (l) { out.push(l); }); });
  return out;
}

// 대상 레이어들의 색 목록(픽셀 수 포함)
function pmCollectColors(layers) {
  var counts = new Map();
  layers.forEach(function (l) {
    var d = l.ctx.getImageData(0, 0, gridWidth, gridHeight).data;
    for (var i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      var key = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
      counts.set(key, (counts.get(key) || 0) + 1);
    }
  });
  var list = [];
  counts.forEach(function (n, key) {
    var r = (key >> 16) & 255, g = (key >> 8) & 255, b = key & 255;
    list.push({ key: key, r: r, g: g, b: b, n: n, lab: pmSrgbToLab(r, g, b) });
  });
  list.sort(function (a, b) { return b.n - a.n; });
  return list;
}

// 많이 쓴 색부터 대표색으로 삼고, 강도(ΔE) 안에 드는 색을 그 대표에 합친다
function pmBuildMerge(colors, threshold, mode) {
  var reps = [], map = new Map();
  colors.forEach(function (c) {
    var best = null, bestD = Infinity;
    for (var i = 0; i < reps.length; i++) {
      var r = reps[i], dl = c.lab[0] - r.lab[0], da = c.lab[1] - r.lab[1], db = c.lab[2] - r.lab[2];
      var d = Math.sqrt(dl * dl + da * da + db * db);
      if (d < bestD) { bestD = d; best = r; }
    }
    if (best && bestD <= threshold) { best.members.push(c); }
    else reps.push({ lab: c.lab, base: c, members: [c] });
  });
  reps.forEach(function (rep) {
    var out = rep.base;
    if (mode === 'average' && rep.members.length > 1) {
      var tot = 0, R = 0, G = 0, B = 0;
      rep.members.forEach(function (m) { tot += m.n; R += m.r * m.n; G += m.g * m.n; B += m.b * m.n; });
      out = { r: Math.round(R / tot), g: Math.round(G / tot), b: Math.round(B / tot) };
    }
    rep.out = out;
    rep.members.forEach(function (m) { map.set(m.key, (out.r << 16) | (out.g << 8) | out.b); });
  });
  return { reps: reps, map: map };
}

function pmRemapImage(img, map) {
  var d = img.data, changed = 0;
  for (var i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    var key = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
    var to = map.get(key);
    if (to === undefined || to === key) continue;
    d[i] = (to >> 16) & 255; d[i + 1] = (to >> 8) & 255; d[i + 2] = to & 255;
    changed++;
  }
  return changed;
}

function pmOpenColorCleanup() {
  if (activeFrameIndex < 0) return;
  var hex = function (c) { return '#' + [c.r, c.g, c.b].map(function (v) { return v.toString(16).padStart(2, '0'); }).join(''); };
  var st = { scope: 'frames', threshold: 6, mode: 'most', view: 'split', split: 0.5, colors: null, merge: null };

  var ov = document.createElement('div');
  ov.className = 'pm-tm-overlay';
  ov.innerHTML =
    '<div class="pm-tm pm-cc" role="dialog" aria-label="색 정리">' +
      '<div class="pm-tm-head">' +
        '<span class="pm-tm-title">' + pmIcon('palette', 16) + ' 색 정리</span>' +
        '<span class="pm-tm-sub">눈으로 거의 같아 보이는 색을 하나로 합쳐 팔레트를 깔끔하게 만들어요</span>' +
        '<button class="pm-tm-x" title="닫기 (Esc)">' + pmIcon('close', 12) + '</button>' +
      '</div>' +
      '<div class="pm-cc-body">' +
        '<div class="pm-cc-left">' +
          '<div class="pm-cc-stage">' +
            '<canvas class="pm-cc-after"></canvas>' +
            '<div class="pm-cc-beforewrap"><canvas class="pm-cc-before"></canvas></div>' +
            '<div class="pm-cc-divider"><span>' + pmIcon('mirrorX', 12) + '</span></div>' +
            '<span class="pm-cc-tag pm-cc-tag-b">전</span><span class="pm-cc-tag pm-cc-tag-a">후</span>' +
          '</div>' +
          '<div class="pm-seg pm-cc-view">' +
            '<button data-v="before">전</button><button data-v="split" class="on">나란히 비교</button><button data-v="after">후</button>' +
          '</div>' +
        '</div>' +
        '<div class="pm-cc-right">' +
          '<div class="pm-cc-count"><b class="pm-cc-n0">0</b><span>색</span>' + pmIcon('next', 14) + '<b class="pm-cc-n1">0</b><span>색</span><small class="pm-cc-px"></small></div>' +
          '<div class="pm-cc-field">' +
            '<div class="pm-cc-label"><span>강도</span><b class="pm-cc-tv"></b></div>' +
            '<input type="range" class="pm-cc-th" min="0" max="40" step="0.5" value="6">' +
            '<div class="pm-cc-scale"><span>살짝 (거의 같은 색만)</span><span>강하게</span></div>' +
          '</div>' +
          '<div class="pm-cc-field">' +
            '<div class="pm-cc-label"><span>합칠 색</span></div>' +
            '<div class="pm-seg pm-cc-mode"><button data-v="most" class="on">가장 많이 쓴 색</button><button data-v="average">평균 색</button></div>' +
          '</div>' +
          '<div class="pm-cc-field">' +
            '<div class="pm-cc-label"><span>적용 범위</span></div>' +
            '<div class="pm-seg pm-cc-scope"><button data-v="layer">현재 레이어</button><button data-v="frame">현재 프레임</button><button data-v="frames" class="on">모든 프레임</button></div>' +
          '</div>' +
          '<div class="pm-cc-label pm-cc-groupshead"><span>합쳐지는 색</span><small class="pm-cc-gn"></small></div>' +
          '<div class="pm-cc-groups"></div>' +
        '</div>' +
      '</div>' +
      '<div class="pm-tm-foot">' +
        '<span class="pm-tm-tip">적용한 뒤에도 Ctrl+Z 한 번으로 되돌릴 수 있어요</span>' +
        '<button class="pm-tm-btn pm-cc-cancel">취소</button>' +
        '<button class="pm-tm-btn pm-tm-done pm-cc-apply">적용</button>' +
      '</div>' +
    '</div>';
  document.body.appendChild(ov);
  var q = function (s) { return ov.querySelector(s); };
  var cvB = q('.pm-cc-before'), cvA = q('.pm-cc-after');
  [cvB, cvA].forEach(function (c) { c.width = gridWidth; c.height = gridHeight; });
  var stage = q('.pm-cc-stage'), beforeWrap = q('.pm-cc-beforewrap'), divider = q('.pm-cc-divider');

  // 화면 비율에 맞춰 미리보기 크기
  var maxW = 380, maxH = 300, sc = Math.max(1, Math.floor(Math.min(maxW / gridWidth, maxH / gridHeight)));
  var pw = gridWidth * sc, ph = gridHeight * sc;
  if (pw > maxW || ph > maxH) { var k = Math.min(maxW / gridWidth, maxH / gridHeight); pw = gridWidth * k; ph = gridHeight * k; }
  stage.style.width = pw + 'px'; stage.style.height = ph + 'px';
  [cvB, cvA].forEach(function (c) { c.style.width = pw + 'px'; c.style.height = ph + 'px'; });

  // 전: 현재 프레임 합성 그대로
  var frameNow = frames[activeFrameIndex];
  var ctxB = cvB.getContext('2d');
  ctxB.clearRect(0, 0, gridWidth, gridHeight);
  pmCompositeFrame(frameNow, ctxB);

  function collect() {
    st.colors = pmCollectColors(pmCleanupTargets(st.scope));
    q('.pm-cc-n0').textContent = st.colors.length;
  }

  function renderAfter() {
    var ctxA = cvA.getContext('2d');
    ctxA.clearRect(0, 0, gridWidth, gridHeight);
    var targets = pmCleanupTargets(st.scope);
    frameNow.layers.forEach(function (l) {
      if (!l.visible) return;
      var tmp = pmMakeCanvas(gridWidth, gridHeight), tc = tmp.getContext('2d');
      var img = l.ctx.getImageData(0, 0, gridWidth, gridHeight);
      if (targets.indexOf(l) !== -1) pmRemapImage(img, st.merge.map);
      tc.putImageData(img, 0, 0);
      ctxA.save();
      ctxA.globalCompositeOperation = l.blend || 'source-over';
      var flt = l.canvas.style.filter;
      if (flt && flt !== 'none') ctxA.filter = flt;
      ctxA.drawImage(tmp, 0, 0);
      ctxA.restore();
    });
  }

  function renderGroups() {
    var groups = st.merge.reps.filter(function (r) { return r.members.length > 1; });
    var moved = 0;
    groups.forEach(function (g) { g.members.forEach(function (m) { if (m !== g.base || st.mode === 'average') moved += m.n; }); });
    q('.pm-cc-gn').textContent = groups.length ? groups.length + '묶음' : '';
    q('.pm-cc-px').textContent = groups.length ? '' : '바뀌는 색 없음';
    var box = q('.pm-cc-groups');
    if (!groups.length) {
      box.innerHTML = '<div class="pm-cc-empty">이 강도에서는 합쳐지는 색이 없어요.<br>강도를 올려 보세요.</div>';
      return;
    }
    box.innerHTML = groups.slice(0, 60).map(function (g) {
      var mem = g.members.slice(0, 10).map(function (m) {
        return '<i style="background:' + hex(m) + '" title="' + hex(m) + ' · ' + m.n + 'px"></i>';
      }).join('') + (g.members.length > 10 ? '<em>+' + (g.members.length - 10) + '</em>' : '');
      return '<div class="pm-cc-group"><span class="pm-cc-from">' + mem + '</span>' + pmIcon('next', 10) +
        '<i class="pm-cc-to" style="background:' + hex(g.out) + '" title="' + hex(g.out) + '"></i></div>';
    }).join('') + (groups.length > 60 ? '<div class="pm-cc-more">외 ' + (groups.length - 60) + '묶음</div>' : '');
  }

  function recompute() {
    st.merge = pmBuildMerge(st.colors, st.threshold, st.mode);
    q('.pm-cc-n1').textContent = st.merge.reps.length;
    q('.pm-cc-n1').classList.toggle('less', st.merge.reps.length < st.colors.length);
    q('.pm-cc-tv').textContent = st.threshold === 0 ? '끔' : 'ΔE ' + st.threshold;
    renderAfter();
    renderGroups();
    q('.pm-cc-apply').disabled = st.merge.reps.length === st.colors.length && st.mode !== 'average';
  }

  function setView(v) {
    st.view = v;
    ov.querySelectorAll('.pm-cc-view button').forEach(function (b) { b.classList.toggle('on', b.dataset.v === v); });
    var s = v === 'before' ? 1 : v === 'after' ? 0 : st.split;
    beforeWrap.style.width = (s * 100) + '%';
    divider.style.left = (s * 100) + '%';
    divider.style.display = v === 'split' ? '' : 'none';
    stage.classList.toggle('single', v !== 'split');
  }

  // 나란히 비교: 경계선을 끌어서 전/후 비율 조절 (캔버스 아무 곳이나 끌어도 됨)
  var dragging = false;
  var moveSplit = function (e) {
    var r = stage.getBoundingClientRect();
    st.split = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    setView('split');
  };
  stage.addEventListener('pointerdown', function (e) { dragging = true; stage.setPointerCapture(e.pointerId); moveSplit(e); });
  stage.addEventListener('pointermove', function (e) { if (dragging) moveSplit(e); });
  stage.addEventListener('pointerup', function () { dragging = false; });

  ov.querySelectorAll('.pm-cc-view button').forEach(function (b) { b.addEventListener('click', function () { setView(b.dataset.v); }); });
  var th = q('.pm-cc-th');
  th.addEventListener('input', function () { st.threshold = parseFloat(th.value) || 0; recompute(); });
  var segBind = function (sel, key, after) {
    ov.querySelectorAll(sel + ' button').forEach(function (b) {
      b.addEventListener('click', function () {
        st[key] = b.dataset.v;
        ov.querySelectorAll(sel + ' button').forEach(function (x) { x.classList.toggle('on', x === b); });
        after();
      });
    });
  };
  segBind('.pm-cc-mode', 'mode', recompute);
  segBind('.pm-cc-scope', 'scope', function () { collect(); recompute(); });

  var close = function () {
    window.removeEventListener('keydown', onKey, true);
    ov.remove();
  };
  var onKey = function (e) {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    e.stopImmediatePropagation();
  };
  window.addEventListener('keydown', onKey, true);
  q('.pm-tm-x').addEventListener('click', close);
  q('.pm-cc-cancel').addEventListener('click', close);
  ov.addEventListener('pointerdown', function (e) { if (e.target === ov) close(); });

  q('.pm-cc-apply').addEventListener('click', function () {
    var targets = pmCleanupTargets(st.scope), changed = 0;
    var before = st.colors.length, after = st.merge.reps.length;
    pmRecord(function () {
      targets.forEach(function (l) {
        var img = l.ctx.getImageData(0, 0, gridWidth, gridHeight);
        var n = pmRemapImage(img, st.merge.map);
        if (n) { l.ctx.putImageData(img, 0, 0); changed += n; }
      });
      frames.forEach(function (f) { updateFramePreview(f); });
    });
    close();
    updateActiveLayerPreview();
    updatePaletteDisplay();
    showToast('색 정리 완료: ' + before + '색 → ' + after + '색 (' + changed + '픽셀 변경)');
  });

  collect();
  recompute();
  setView('split');
}

/* ---------------------------------------------------------------------
   선명하게: 흐릿한 경계(중간색·반투명 픽셀)를 이웃 색으로 정리
   --------------------------------------------------------------------- */
// img를 직접 고친다. 반환: 바뀐 픽셀 수
var PM_SH_PAIRS = [[1, 0], [0, 1], [1, 1], [1, -1]];
function pmSharpenImage(img, opt) {
  var w = img.width, h = img.height, d = img.data, n = w * h, changed = new Uint8Array(n);
  var labCache = new Map();
  var lab = function (k) {
    var v = labCache.get(k);
    if (!v) { v = pmSrgbToLab((k >> 16) & 255, (k >> 8) & 255, k & 255); labCache.set(k, v); }
    return v;
  };
  // 1) 반투명 정리: 기준보다 옅으면 투명, 진하면 불투명
  if (opt.alpha > 0) {
    for (var i = 0; i < n; i++) {
      var a = d[i * 4 + 3];
      if (a === 0 || a === 255) continue;
      d[i * 4 + 3] = a >= opt.alpha ? 255 : 0;
      if (a < opt.alpha) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 0; }
      changed[i] = 1;
    }
  }
  // 2) 경계 정리: 주변에 같은 색이 거의 없는 "중간색" 픽셀을 가장 가까운 이웃 덩어리 색으로
  if (opt.edge > 0) {
    var passes = opt.passes || 1, lim2 = opt.edge * opt.edge, tolMix = opt.edge * 0.6;
    for (var pass = 0; pass < passes; pass++) {
      var keys = new Int32Array(n);
      for (var j = 0; j < n; j++) keys[j] = d[j * 4 + 3] ? ((d[j * 4] << 16) | (d[j * 4 + 1] << 8) | d[j * 4 + 2]) : -1;
      var out = keys.slice(), any = false;
      for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
        var idx = y * w + x, self = keys[idx];
        if (self < 0) continue;
        var cnt = {}, same = 0;
        for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          var xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          var k = keys[yy * w + xx];
          if (k === self) { same++; continue; }
          if (k < 0) continue;
          cnt[k] = (cnt[k] || 0) + 1;
        }
        var L = lab(self), best = -1;
        // (가) 양쪽 이웃 색의 "섞인 색"이면 가까운 쪽으로 (선 사이 경계의 중간색)
        var bestPerp = tolMix;
        for (var pi = 0; pi < 4; pi++) {
          var ox = PM_SH_PAIRS[pi][0], oy = PM_SH_PAIRS[pi][1];
          var x1 = x - ox, y1 = y - oy, x2 = x + ox, y2 = y + oy;
          if (x1 < 0 || y1 < 0 || x2 < 0 || y2 < 0 || x1 >= w || x2 >= w || y1 >= h || y2 >= h) continue;
          var ka = keys[y1 * w + x1], kb = keys[y2 * w + x2];
          if (ka < 0 || kb < 0 || ka === self || kb === self || ka === kb) continue;
          if ((cnt[ka] || 0) < 2 || (cnt[kb] || 0) < 2) continue;
          var A = lab(ka), B = lab(kb);
          var v0 = B[0] - A[0], v1 = B[1] - A[1], v2 = B[2] - A[2], vv = v0 * v0 + v1 * v1 + v2 * v2;
          if (!vv) continue;
          var tt = ((L[0] - A[0]) * v0 + (L[1] - A[1]) * v1 + (L[2] - A[2]) * v2) / vv;
          if (tt <= 0.06 || tt >= 0.94) continue;
          var q0 = L[0] - A[0] - tt * v0, q1 = L[1] - A[1] - tt * v1, q2 = L[2] - A[2] - tt * v2;
          var perp = Math.sqrt(q0 * q0 + q1 * q1 + q2 * q2);
          if (perp <= bestPerp) { bestPerp = perp; best = tt < 0.5 ? ka : kb; }
        }
        if (best >= 0) { out[idx] = best; any = true; continue; }
        if (same >= 2) continue; // 같은 색이 이어진 선·디더 무늬는 그대로
        // (나) 외톨이 중간색: 비슷한 이웃 덩어리 색으로
        var bestD = Infinity, bestC = 0;
        for (var key in cnt) {
          var c = cnt[key];
          if (c < 2) continue;
          var o = lab(+key), e0 = L[0] - o[0], e1 = L[1] - o[1], e2 = L[2] - o[2];
          var dd = e0 * e0 + e1 * e1 + e2 * e2;
          if (dd < bestD || (dd === bestD && c > bestC)) { bestD = dd; best = +key; bestC = c; }
        }
        if (best >= 0 && bestD <= lim2) { out[idx] = best; any = true; }
      }
      if (!any) break;
      for (var m = 0; m < n; m++) {
        if (out[m] === keys[m]) continue;
        d[m * 4] = (out[m] >> 16) & 255; d[m * 4 + 1] = (out[m] >> 8) & 255; d[m * 4 + 2] = out[m] & 255;
        changed[m] = 1;
      }
    }
  }
  var total = 0;
  for (var t = 0; t < n; t++) total += changed[t];
  img.pmChanged = changed;
  return total;
}

function pmCountSemi(layers) {
  var c = 0;
  layers.forEach(function (l) {
    var d = l.ctx.getImageData(0, 0, gridWidth, gridHeight).data;
    for (var i = 3; i < d.length; i += 4) if (d[i] && d[i] < 255) c++;
  });
  return c;
}

function pmOpenSharpen() {
  if (activeFrameIndex < 0) return;
  var st = { scope: 'frame', edge: 16, alpha: 0, passes: 2, view: 'split', split: 0.5, marks: false };
  var ov = document.createElement('div');
  ov.className = 'pm-tm-overlay';
  ov.innerHTML =
    '<div class="pm-tm pm-cc pm-sh" role="dialog" aria-label="선명하게">' +
      '<div class="pm-tm-head">' +
        '<span class="pm-tm-title">' + pmIcon('sharpen', 16) + ' 선명하게</span>' +
        '<span class="pm-tm-sub">흐릿한 중간색·반투명 픽셀을 정리해 경계를 또렷하게 만들어요</span>' +
        '<button class="pm-tm-x" title="닫기 (Esc)">' + pmIcon('close', 12) + '</button>' +
      '</div>' +
      '<div class="pm-cc-body">' +
        '<div class="pm-cc-left">' +
          '<div class="pm-cc-stage">' +
            '<canvas class="pm-cc-after"></canvas>' +
            '<canvas class="pm-sh-marks"></canvas>' +
            '<div class="pm-cc-beforewrap"><canvas class="pm-cc-before"></canvas></div>' +
            '<div class="pm-cc-divider"><span>' + pmIcon('mirrorX', 12) + '</span></div>' +
            '<span class="pm-cc-tag pm-cc-tag-b">전</span><span class="pm-cc-tag pm-cc-tag-a">후</span>' +
          '</div>' +
          '<div class="pm-sh-viewrow">' +
            '<div class="pm-seg pm-cc-view"><button data-v="before">전</button><button data-v="split" class="on">나란히</button><button data-v="after">후</button></div>' +
            '<button class="pm-sh-markbtn" title="바뀌는 픽셀을 분홍색으로 표시">' + pmIcon('eye', 11) + ' 바뀐 곳</button>' +
          '</div>' +
        '</div>' +
        '<div class="pm-cc-right">' +
          '<div class="pm-cc-count"><b class="pm-sh-n">0</b><span>픽셀 정리</span><small class="pm-sh-cols"></small></div>' +
          '<div class="pm-cc-field">' +
            '<div class="pm-cc-label"><span>경계 정리</span><b class="pm-sh-ev"></b></div>' +
            '<input type="range" class="pm-sh-edge" min="0" max="50" step="1" value="16">' +
            '<div class="pm-cc-scale"><span>살짝 (비슷한 중간색만)</span><span>강하게</span></div>' +
          '</div>' +
          '<div class="pm-cc-field">' +
            '<div class="pm-cc-label"><span>반투명 정리</span><b class="pm-sh-av"></b></div>' +
            '<input type="range" class="pm-sh-alpha" min="0" max="100" step="1" value="0">' +
            '<div class="pm-cc-scale"><span>끔</span><span>옅은 픽셀까지 남김 ← → 진한 것만 남김</span></div>' +
            '<small class="pm-sh-semi"></small>' +
          '</div>' +
          '<div class="pm-cc-field">' +
            '<div class="pm-cc-label"><span>반복</span></div>' +
            '<div class="pm-seg pm-sh-passes"><button data-v="1">1번</button><button data-v="2" class="on">2번</button><button data-v="3">3번</button></div>' +
          '</div>' +
          '<div class="pm-cc-field">' +
            '<div class="pm-cc-label"><span>적용 범위</span></div>' +
            '<div class="pm-seg pm-cc-scope"><button data-v="layer">현재 레이어</button><button data-v="frame" class="on">현재 프레임</button><button data-v="frames">모든 프레임</button></div>' +
          '</div>' +
          '<div class="pm-sh-tip">' + pmIcon('info', 11) + '<span>두 색 사이에 낀 섞인 색과 외톨이 중간색만 가까운 쪽 색으로 바꿔요. 외곽선·디더 무늬는 그대로예요. 1칸짜리 그라데이션이 뭉개지면 강도를 낮춰 보세요.</span></div>' +
        '</div>' +
      '</div>' +
      '<div class="pm-tm-foot">' +
        '<button class="pm-tm-btn pm-cc-cancel">취소</button>' +
        '<button class="pm-tm-btn pm-tm-done pm-cc-apply">적용</button>' +
      '</div>' +
    '</div>';
  document.body.appendChild(ov);
  var q = function (s) { return ov.querySelector(s); };
  var cvB = q('.pm-cc-before'), cvA = q('.pm-cc-after'), cvM = q('.pm-sh-marks');
  [cvB, cvA, cvM].forEach(function (c) { c.width = gridWidth; c.height = gridHeight; });
  var stage = q('.pm-cc-stage'), beforeWrap = q('.pm-cc-beforewrap'), divider = q('.pm-cc-divider');
  var maxW = 380, maxH = 300, sc = Math.max(1, Math.floor(Math.min(maxW / gridWidth, maxH / gridHeight)));
  var pw = gridWidth * sc, ph = gridHeight * sc;
  if (pw > maxW || ph > maxH) { var k = Math.min(maxW / gridWidth, maxH / gridHeight); pw = gridWidth * k; ph = gridHeight * k; }
  stage.style.width = pw + 'px'; stage.style.height = ph + 'px';
  [cvB, cvA, cvM].forEach(function (c) { c.style.width = pw + 'px'; c.style.height = ph + 'px'; });

  var frameNow = frames[activeFrameIndex];
  pmCompositeFrame(frameNow, cvB.getContext('2d'));

  var opts = function () { return { edge: st.edge, alpha: st.alpha ? Math.round(st.alpha * 2.55) : 0, passes: st.passes }; };

  function refreshSemi() {
    var c = pmCountSemi(pmCleanupTargets(st.scope));
    q('.pm-sh-semi').textContent = c ? '반투명 픽셀 ' + c + '개 있음' : '반투명 픽셀 없음';
    return c;
  }

  function recompute() {
    var targets = pmCleanupTargets(st.scope), o = opts(), total = 0;
    var ctxA = cvA.getContext('2d'), ctxM = cvM.getContext('2d');
    ctxA.clearRect(0, 0, gridWidth, gridHeight);
    var marks = ctxM.createImageData(gridWidth, gridHeight);
    targets.forEach(function (l) {
      var img = l.ctx.getImageData(0, 0, gridWidth, gridHeight);
      total += pmSharpenImage(img, o);
      if (frameNow.layers.indexOf(l) !== -1 && img.pmChanged) {
        for (var i = 0; i < img.pmChanged.length; i++) if (img.pmChanged[i]) {
          marks.data[i * 4] = 255; marks.data[i * 4 + 1] = 40; marks.data[i * 4 + 2] = 200; marks.data[i * 4 + 3] = 200;
        }
      }
      l._pmShPreview = img;
    });
    frameNow.layers.forEach(function (l) {
      if (!l.visible) return;
      var tmp = pmMakeCanvas(gridWidth, gridHeight);
      tmp.getContext('2d').putImageData(l._pmShPreview || l.ctx.getImageData(0, 0, gridWidth, gridHeight), 0, 0);
      ctxA.save();
      ctxA.globalCompositeOperation = l.blend || 'source-over';
      var flt = l.canvas.style.filter;
      if (flt && flt !== 'none') ctxA.filter = flt;
      ctxA.drawImage(tmp, 0, 0);
      ctxA.restore();
    });
    targets.forEach(function (l) { delete l._pmShPreview; });
    ctxM.putImageData(marks, 0, 0);
    cvM.style.display = st.marks ? '' : 'none';
    q('.pm-sh-n').textContent = total;
    q('.pm-sh-n').classList.toggle('less', total > 0);
    q('.pm-sh-ev').textContent = st.edge ? 'ΔE ' + st.edge : '끔';
    q('.pm-sh-av').textContent = st.alpha ? st.alpha + '%' : '끔';
    q('.pm-sh-cols').textContent = total ? '' : '바뀌는 픽셀 없음';
    q('.pm-cc-apply').disabled = total === 0;
  }

  function setView(v) {
    st.view = v;
    ov.querySelectorAll('.pm-cc-view button').forEach(function (b) { b.classList.toggle('on', b.dataset.v === v); });
    var s = v === 'before' ? 1 : v === 'after' ? 0 : st.split;
    beforeWrap.style.width = (s * 100) + '%';
    divider.style.left = (s * 100) + '%';
    divider.style.display = v === 'split' ? '' : 'none';
    stage.classList.toggle('single', v !== 'split');
  }
  var dragging = false;
  var moveSplit = function (e) {
    var r = stage.getBoundingClientRect();
    st.split = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    setView('split');
  };
  stage.addEventListener('pointerdown', function (e) { dragging = true; stage.setPointerCapture(e.pointerId); moveSplit(e); });
  stage.addEventListener('pointermove', function (e) { if (dragging) moveSplit(e); });
  stage.addEventListener('pointerup', function () { dragging = false; });
  ov.querySelectorAll('.pm-cc-view button').forEach(function (b) { b.addEventListener('click', function () { setView(b.dataset.v); }); });
  var markBtn = q('.pm-sh-markbtn');
  markBtn.addEventListener('click', function () { st.marks = !st.marks; markBtn.classList.toggle('on', st.marks); cvM.style.display = st.marks ? '' : 'none'; });

  var timer = null;
  var later = function () { clearTimeout(timer); timer = setTimeout(recompute, 30); };
  q('.pm-sh-edge').addEventListener('input', function (e) { st.edge = +e.target.value; later(); });
  q('.pm-sh-alpha').addEventListener('input', function (e) { st.alpha = +e.target.value; later(); });
  var segBind = function (sel, fn) {
    ov.querySelectorAll(sel + ' button').forEach(function (b) {
      b.addEventListener('click', function () {
        ov.querySelectorAll(sel + ' button').forEach(function (x) { x.classList.toggle('on', x === b); });
        fn(b.dataset.v);
      });
    });
  };
  segBind('.pm-sh-passes', function (v) { st.passes = +v; recompute(); });
  segBind('.pm-cc-scope', function (v) { st.scope = v; refreshSemi(); recompute(); });

  var close = function () { window.removeEventListener('keydown', onKey, true); clearTimeout(timer); ov.remove(); };
  var onKey = function (e) {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'Enter' && !q('.pm-cc-apply').disabled) { e.preventDefault(); q('.pm-cc-apply').click(); }
    e.stopImmediatePropagation();
  };
  window.addEventListener('keydown', onKey, true);
  q('.pm-tm-x').addEventListener('click', close);
  q('.pm-cc-cancel').addEventListener('click', close);
  ov.addEventListener('pointerdown', function (e) { if (e.target === ov) close(); });

  q('.pm-cc-apply').addEventListener('click', function () {
    var targets = pmCleanupTargets(st.scope), o = opts(), total = 0;
    pmRecord(function () {
      targets.forEach(function (l) {
        var img = l.ctx.getImageData(0, 0, gridWidth, gridHeight);
        var c = pmSharpenImage(img, o);
        if (c) { l.ctx.putImageData(img, 0, 0); total += c; }
      });
      frames.forEach(function (f) { updateFramePreview(f); });
    });
    close();
    updateActiveLayerPreview();
    updatePaletteDisplay();
    showToast('선명하게 완료: ' + total + '픽셀 정리');
  });

  // 반투명 픽셀이 있으면 반투명 정리를 기본으로 켠다
  if (refreshSemi()) { st.alpha = 50; q('.pm-sh-alpha').value = 50; }
  recompute();
  setView('split');
}

/* ---------------------------------------------------------------------
   타일 모드 미리보기
   --------------------------------------------------------------------- */
function pmRefreshTile() {
  if (!pmTileCanvas) return;
  if (!PM.tileMode) { pmTileCanvas.style.display = 'none'; return; }
  if (pmTileRaf) return;
  pmTileRaf = requestAnimationFrame(function () {
    pmTileRaf = null;
    if (!PM.tileMode || activeFrameIndex < 0) return;
    var w = gridWidth, h = gridHeight;
    pmTileCanvas.style.display = 'block';
    pmTileCanvas.width = w * 3;
    pmTileCanvas.height = h * 3;
    var t = pmMakeCanvas(w, h);
    pmCompositeFrame(frames[activeFrameIndex], t.getContext('2d'));
    var c = pmTileCanvas.getContext('2d');
    c.clearRect(0, 0, w * 3, h * 3);
    for (var i = 0; i < 3; i++) for (var j = 0; j < 3; j++) {
      if (i === 1 && j === 1) continue;
      c.drawImage(t, i * w, j * h);
    }
  });
}

function pmDrawGuides() {
  if (typeof gridCtx === 'undefined') return;
  pmUpdateCanvasSizeInfo();
  gridCtx.save();
  gridCtx.strokeStyle = 'rgba(233, 189, 12, 0.85)';
  gridCtx.lineWidth = Math.max(0.08, gridWidth / 400);
  if (PM.symX) {
    gridCtx.beginPath(); gridCtx.moveTo(gridWidth / 2, 0); gridCtx.lineTo(gridWidth / 2, gridHeight); gridCtx.stroke();
  }
  if (PM.symY) {
    gridCtx.beginPath(); gridCtx.moveTo(0, gridHeight / 2); gridCtx.lineTo(gridWidth, gridHeight / 2); gridCtx.stroke();
  }
  gridCtx.restore();
}

/* ---------------------------------------------------------------------
   그리기 보조 토글
   --------------------------------------------------------------------- */
function pmSetAssist(key, value) {
  PM[key] = value;
  if (key === 'symX' || key === 'symY') drawGrid();
  if (key === 'tileMode') pmRefreshTile();
  pmUpdateAssistUI();
  var names = { symX: '좌우 대칭', symY: '상하 대칭', pixelPerfect: '픽셀 퍼펙트', tileMode: '타일 모드' };
  showToast(names[key] + (value ? ' 켬' : ' 끔'));
  try { localStorage.setItem('pixelmeow_assist', JSON.stringify({ symX: PM.symX, symY: PM.symY, pixelPerfect: PM.pixelPerfect, hueShift: PM.hueShift })); } catch (e) {}
}

function pmUpdateAssistUI() {
  var set = function (id, on) { var b = document.getElementById(id); if (b) b.classList.toggle('on', !!on); };
  set('pmSymXBtn', PM.symX);
  set('pmSymYBtn', PM.symY);
  set('pmPixelPerfectBtn', PM.pixelPerfect);
  set('pmTileBtn', PM.tileMode);
  var l = pmActiveLayer();
  set('pmAlphaLockBtn', l && l.alphaLock);
  var lb = document.getElementById('pmLinkDupBtn');
  if (lb && typeof frames !== 'undefined' && activeFrameIndex >= 0 && frames[activeFrameIndex]) {
    var linked = frames[activeFrameIndex].layers.some(function (x) { return x.linkId; });
    lb.classList.toggle('on', linked);
    var lbl = lb.querySelector('b') || lb.querySelector('span');
    if (lbl) lbl.textContent = linked ? '링크 해제' : '링크 복제';
    var sub = lb.querySelector('small');
    if (sub) sub.textContent = linked ? '이 프레임을 따로 그릴 수 있게 풀기' : '그림을 공유하는 프레임 추가';
    lb.title = linked ? '현재 프레임의 레이어 링크를 풀어 따로 그릴 수 있게 해요' : '현재 프레임을 링크 복제: 한쪽을 고치면 다른 쪽도 같이 바뀜';
  }
}

/* ---------------------------------------------------------------------
   보조 색
   --------------------------------------------------------------------- */
function pmSetSecondary(hex) {
  PM.secondaryColor = hex;
  var p = document.getElementById('secondaryColorPicker');
  if (p && !pmIsClear(hex)) p.value = hex;
  pmUpdateColorUI();
}

// 주/보조 색 상자에 투명 상태(체크무늬)를 표시
function pmUpdateColorUI() {
  var a = document.getElementById('colorPicker'), b = document.getElementById('secondaryColorPicker');
  var wa = a && a.closest('.color-picker-wrapper'), wb = b && b.closest('.color-picker-wrapper');
  if (wa) { wa.classList.toggle('pm-is-clear', pmIsClear(currentColor)); wa.title = pmIsClear(currentColor) ? '주 색: 투명 (칠하면 지워져요)' : '주 색'; }
  if (wb) { wb.classList.toggle('pm-is-clear', pmIsClear(PM.secondaryColor)); }
  var hx = document.getElementById('pmHexLabel');
  if (hx) {
    var clear = pmIsClear(currentColor);
    hx.textContent = clear ? '투명' : String(currentColor).toUpperCase();
    hx.classList.toggle('clear', clear);
    hx.style.setProperty('--pm-hex', clear ? 'transparent' : currentColor);
  }
}

function pmSwapColors() {
  var t = currentColor;
  currentColor = PM.secondaryColor;
  pmSetSecondary(t);
  if (!pmIsClear(currentColor)) colorPicker.value = currentColor;
  generate10Shades(currentColor);
  pmRenderMyPalette();
}

/* ---------------------------------------------------------------------
   휴 시프트 램프
   --------------------------------------------------------------------- */
function pmRampColor(h, s, l) {
  // h:0~360, s/l: 0~100  → 어두운 쪽은 파랑/보라로, 밝은 쪽은 노랑으로 색조가 살짝 이동
  var hh = h, ss = s / 100, ll = l / 100;
  if (ss > 0.04) {
    if (ll < 0.55) hh = pmHueToward(h, 240, (0.55 - ll) / 0.55 * 24);
    else hh = pmHueToward(h, 60, (ll - 0.55) / 0.45 * 18);
    ss = Math.min(1, ss * (ll < 0.5 ? 1.12 : 0.92));
  }
  var c = pmHslToRgb(hh, ss, ll);
  return pmRgbToHex(c[0], c[1], c[2]);
}

function pmCurrentRamp() {
  return Array.prototype.map.call(document.querySelectorAll('#palette10Steps .palette-swatch'), function (s) { return s.title; });
}

/* ---------------------------------------------------------------------
   팔레트 (프리셋 / 내 팔레트)
   --------------------------------------------------------------------- */
var PM_PAL_KEY = 'pixelmeow_palettes';
var PM_PAL_ACTIVE_KEY = 'pixelmeow_palette_active';

function pmLoadPalettes() {
  var mine = [];
  try { mine = JSON.parse(localStorage.getItem(PM_PAL_KEY) || '[]'); } catch (e) { mine = []; }
  if (!Array.isArray(mine)) mine = [];
  return mine;
}

function pmSavePalettes(mine) {
  try { localStorage.setItem(PM_PAL_KEY, JSON.stringify(mine)); } catch (e) { showToast('팔레트를 저장하지 못했어요'); }
}

function pmAllPalettes() {
  var mine = pmLoadPalettes().map(function (p) { return { name: p.name, colors: p.colors, mine: true }; });
  return mine.concat(PM_PRESETS.map(function (p) { return { name: p.name, colors: p.colors.map(function (c) { return '#' + c; }), mine: false }; }));
}

function pmActivePaletteName() {
  var n = null;
  try { n = localStorage.getItem(PM_PAL_ACTIVE_KEY); } catch (e) {}
  var all = pmAllPalettes();
  if (!n || !all.some(function (p) { return p.name === n; })) n = all[0].name;
  return n;
}

function pmActivePalette() {
  var name = pmActivePaletteName();
  return pmAllPalettes().find(function (p) { return p.name === name; });
}

function pmCurrentPaletteColors() {
  var p = pmActivePalette();
  return p ? p.colors : [];
}

function pmSetActivePalette(name) {
  try { localStorage.setItem(PM_PAL_ACTIVE_KEY, name); } catch (e) {}
  pmRenderMyPalette();
}

function pmUniqueName(base) {
  var names = pmAllPalettes().map(function (p) { return p.name; });
  var n = base, i = 2;
  while (names.indexOf(n) !== -1) n = base + ' ' + (i++);
  return n;
}

// 프리셋을 편집하려 하면 자동으로 "내 팔레트" 복사본을 만든다
function pmEditablePalette() {
  var cur = pmActivePalette();
  var mine = pmLoadPalettes();
  if (cur && cur.mine) return { mine: mine, pal: mine.find(function (p) { return p.name === cur.name; }) };
  var copy = { name: pmUniqueName((cur ? cur.name : '팔레트') + ' (내 것)'), colors: cur ? cur.colors.slice() : [] };
  mine.unshift(copy);
  pmSavePalettes(mine);
  try { localStorage.setItem(PM_PAL_ACTIVE_KEY, copy.name); } catch (e) {}
  showToast('프리셋은 바꿀 수 없어서 "' + copy.name + '" 복사본을 만들었어요');
  return { mine: mine, pal: copy };
}

function pmPaletteAddColors(colors) {
  var ed = pmEditablePalette();
  var added = 0;
  colors.forEach(function (c) {
    c = c.toLowerCase();
    if (ed.pal.colors.map(function (x) { return x.toLowerCase(); }).indexOf(c) === -1) { ed.pal.colors.push(c); added++; }
  });
  pmSavePalettes(ed.mine);
  pmRenderMyPalette();
  return added;
}

function pmPaletteRemoveColor(hex) {
  var cur = pmActivePalette();
  if (!cur || !cur.mine) { showToast('프리셋 팔레트의 색은 지울 수 없어요'); return; }
  var mine = pmLoadPalettes();
  var p = mine.find(function (x) { return x.name === cur.name; });
  p.colors = p.colors.filter(function (c) { return c.toLowerCase() !== hex.toLowerCase(); });
  pmSavePalettes(mine);
  pmRenderMyPalette();
}

function pmRenderMyPalette() {
  var sel = document.getElementById('pmPaletteSelect');
  var grid = document.getElementById('pmPaletteGrid');
  if (!sel || !grid) return;
  var all = pmAllPalettes();
  var active = pmActivePaletteName();
  var mineOpts = all.filter(function (p) { return p.mine; });
  var presetOpts = all.filter(function (p) { return !p.mine; });
  var esc = function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); };
  sel.innerHTML =
    (mineOpts.length ? '<optgroup label="내 팔레트">' + mineOpts.map(function (p) { return '<option value="' + esc(p.name) + '">' + esc(p.name) + '</option>'; }).join('') + '</optgroup>' : '') +
    '<optgroup label="프리셋">' + presetOpts.map(function (p) { return '<option value="' + esc(p.name) + '">' + esc(p.name) + '</option>'; }).join('') + '</optgroup>';
  sel.value = active;
  var pal = all.find(function (p) { return p.name === active; });
  grid.innerHTML = '';
  (pal ? pal.colors : []).forEach(function (color) {
    var sw = document.createElement('div');
    sw.className = 'palette-color-swatch';
    sw.style.backgroundColor = color;
    sw.title = color + '\n클릭: 주 색 · 우클릭: 보조 색' + (pal.mine ? ' · Alt+클릭: 삭제' : '');
    if (color.toLowerCase() === String(currentColor).toLowerCase()) sw.classList.add('pm-current');
    sw.addEventListener('click', function (e) {
      if ((e.altKey || e.ctrlKey) && pal.mine) { pmPaletteRemoveColor(color); return; }
      currentColor = color;
      colorPicker.value = color;
      generate10Shades(color);
      pmRenderMyPalette();
    });
    sw.addEventListener('contextmenu', function (e) {
      e.preventDefault();
      pmSetSecondary(color);
      showToast('보조 색: ' + color);
    });
    grid.appendChild(sw);
  });
  var del = document.getElementById('pmPalDelete');
  if (del) del.disabled = !(pal && pal.mine);
}

function pmParsePalette(text) {
  var out = [];
  text.split(/\r?\n/).forEach(function (line) {
    var s = line.trim();
    if (!s || s.charAt(0) === ';' || s.indexOf('//') === 0) return;
    if (s.charAt(0) === '#' && !/^#[0-9a-f]{6}$/i.test(s)) return;   // .gpl 주석
    if (/^(GIMP|Name:|Columns:|JASC|0100$)/i.test(s)) return;
    var m;
    if ((m = s.match(/^#?([0-9a-f]{6})$/i))) out.push('#' + m[1].toLowerCase());
    else if ((m = s.match(/^([0-9a-f]{2})([0-9a-f]{6})$/i))) out.push('#' + m[2].toLowerCase());
    else if ((m = s.match(/^(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})(\s|$)/))) out.push(pmRgbToHex(+m[1], +m[2], +m[3]));
  });
  var seen = {};
  return out.filter(function (c) { if (seen[c]) return false; seen[c] = 1; return true; });
}

function pmImportPaletteFile(file) {
  var reader = new FileReader();
  reader.onload = function () {
    var colors = pmParsePalette(String(reader.result || ''));
    if (!colors.length) { showToast('팔레트 색을 찾지 못했어요 (.hex .gpl .txt .pal 지원)'); return; }
    var mine = pmLoadPalettes();
    var name = pmUniqueName(file.name.replace(/\.[^.]+$/, '') || '불러온 팔레트');
    mine.unshift({ name: name, colors: colors });
    pmSavePalettes(mine);
    pmSetActivePalette(name);
    showToast('"' + name + '" 팔레트 불러오기 (' + colors.length + '색)');
  };
  reader.readAsText(file);
}

function pmExportPalette() {
  var p = pmActivePalette();
  if (!p || !p.colors.length) { showToast('내보낼 색이 없어요'); return; }
  var blob = new Blob([p.colors.map(function (c) { return c.replace('#', ''); }).join('\n') + '\n'], { type: 'text/plain' });
  var a = document.createElement('a');
  a.download = p.name.replace(/[\\/:*?"<>|]/g, '_') + '.hex';
  a.href = URL.createObjectURL(blob);
  a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
}

function pmSetupPalettePanel() {
  var tabs = document.querySelectorAll('.pm-pal-tab');
  var used = document.getElementById('paletteGrid');
  var mine = document.getElementById('pmPaletteMine');
  tabs.forEach(function (t) {
    t.addEventListener('click', function () {
      tabs.forEach(function (x) { x.classList.toggle('active', x === t); });
      var showMine = t.dataset.tab === 'mine';
      used.style.display = showMine ? 'none' : 'grid';
      mine.style.display = showMine ? 'flex' : 'none';
      var usedRow = document.getElementById('pmUsedRow');
      if (usedRow) usedRow.style.display = showMine ? 'none' : 'flex';
      if (showMine) pmRenderMyPalette();
    });
  });
  var on = function (id, ev, fn) { var el = document.getElementById(id); if (el) el.addEventListener(ev, fn); };
  on('pmPaletteSelect', 'change', function (e) { pmSetActivePalette(e.target.value); });
  on('pmPalAddColor', 'click', function () {
    if (pmIsClear(currentColor)) { showToast('투명은 팔레트에 넣을 수 없어요'); return; }
    var n = pmPaletteAddColors([currentColor]);
    showToast(n ? '현재 색을 팔레트에 추가했어요' : '이미 팔레트에 있는 색이에요');
  });
  on('pmPalAddRamp', 'click', function () {
    var n = pmPaletteAddColors(pmCurrentRamp());
    showToast('램프 ' + n + '색을 팔레트에 추가했어요');
  });
  on('pmPalNew', 'click', function () {
    var name = prompt('새 팔레트 이름', pmUniqueName('내 팔레트'));
    if (name === null || !name.trim()) return;
    name = pmUniqueName(name.trim().slice(0, 30));
    var list = pmLoadPalettes();
    list.unshift({ name: name, colors: [] });
    pmSavePalettes(list);
    pmSetActivePalette(name);
  });
  var fromUsed = function () {
    var colors = Array.from(extractUsedColors()).map(function (c) { return c.toLowerCase(); });
    if (!colors.length) { showToast('아직 사용한 색이 없어요'); return; }
    var name = pmUniqueName((fileNameInput.value || '작품') + ' 팔레트');
    var list = pmLoadPalettes();
    list.unshift({ name: name, colors: colors });
    pmSavePalettes(list);
    pmSetActivePalette(name);
    document.querySelector('.pm-pal-tab[data-tab="mine"]').click();
    showToast('사용 중인 ' + colors.length + '색으로 "' + name + '"을 만들었어요');
  };
  on('pmPalFromUsed', 'click', fromUsed);
  on('pmPalFromUsed2', 'click', fromUsed);
  on('pmColorCleanupBtn', 'click', function () { pmOpenColorCleanup(); });
  on('pmSharpenBtn', 'click', function () { pmOpenSharpen(); });
  on('pmHexLabel', 'click', function () {
    if (pmIsClear(currentColor)) return;
    var t = String(currentColor).toUpperCase();
    try { navigator.clipboard.writeText(t).then(function () { showToast(t + ' 복사됨'); }, function () { showToast(t); }); } catch (e) { showToast(t); }
  });
  on('pmColorCleanupBtn2', 'click', function () { pmOpenColorCleanup(); });
  on('pmPalImport', 'click', function () { document.getElementById('pmPalFile').click(); });
  on('pmPalFile', 'change', function (e) {
    if (e.target.files && e.target.files[0]) pmImportPaletteFile(e.target.files[0]);
    e.target.value = '';
  });
  on('pmPalExport', 'click', pmExportPalette);
  on('pmPalDelete', 'click', async function () {
    var cur = pmActivePalette();
    if (!cur || !cur.mine) return;
    var ok = await showConfirmModal('"' + cur.name + '" 팔레트를 삭제할까요?');
    if (!ok) return;
    pmSavePalettes(pmLoadPalettes().filter(function (p) { return p.name !== cur.name; }));
    try { localStorage.removeItem(PM_PAL_ACTIVE_KEY); } catch (e) {}
    pmRenderMyPalette();
  });
  pmRenderMyPalette();
}

/* ---------------------------------------------------------------------
   참조 이미지
   --------------------------------------------------------------------- */
function pmPlaceRefImage() {
  if (!pmRefImg) return;
  var onTop = document.getElementById('pmRefOnTop');
  if (onTop && onTop.checked) canvasContainer.insertBefore(pmRefImg, previewCanvas);
  else canvasContainer.insertBefore(pmRefImg, pmLayerStack);
}

function pmSetupReference() {
  pmRefImg = document.createElement('img');
  pmRefImg.id = 'pmRefImage';
  pmRefImg.alt = '';
  pmRefImg.style.display = 'none';
  pmPlaceRefImage();
  var file = document.getElementById('pmRefFile');
  window.pmLoadRefFile = function (f) {
    var r = new FileReader();
    r.onload = function () {
      pmRefImg.src = r.result;
      pmRefImg.style.display = 'block';
      var th = document.getElementById('pmRefThumb');
      if (th) th.src = r.result;
      var dz = document.getElementById('pmRefLoadBtn');
      if (dz) dz.classList.add('has-image');
      showToast('참조 이미지를 띄웠어요 (저장/내보내기에는 포함되지 않아요)');
    };
    r.readAsDataURL(f);
  };
  var on = function (id, ev, fn) { var el = document.getElementById(id); if (el) el.addEventListener(ev, fn); };
  on('pmRefLoadBtn', 'click', function () { file.click(); });
  on('pmRefFile', 'change', function (e) {
    var f = e.target.files && e.target.files[0];
    if (!f) return;
    pmLoadRefFile(f);
    e.target.value = '';
  });
  on('pmRefClearBtn', 'click', function () {
    pmRefImg.removeAttribute('src');
    pmRefImg.style.display = 'none';
    var drop = document.getElementById('pmRefLoadBtn');
    if (drop) drop.classList.remove('has-image');
    var th = document.getElementById('pmRefThumb');
    if (th) th.removeAttribute('src');
  });
  var drop = document.getElementById('pmRefLoadBtn');
  if (drop) {
    ['dragenter', 'dragover'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); e.stopPropagation(); drop.classList.add('drag'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); e.stopPropagation(); drop.classList.remove('drag'); });
    });
    drop.addEventListener('drop', function (e) {
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f && /^image\//.test(f.type)) pmLoadRefFile(f);
    });
  }
  on('pmRefOpacity', 'input', function (e) {
    pmRefImg.style.opacity = e.target.value / 100;
    var v = document.getElementById('pmRefOpacityVal');
    if (v) v.textContent = e.target.value + '%';
  });
  on('pmRefOnTop', 'change', pmPlaceRefImage);
  pmRefImg.style.opacity = 0.5;
}

/* ---------------------------------------------------------------------
   도구 리본 확장
   --------------------------------------------------------------------- */
function pmDitherIcon(d) {
  // 4×4 바이어 패턴 미리보기
  var cells = '';
  for (var y = 0; y < 4; y++) for (var x = 0; x < 4; x++) {
    if (d >= 100 || pmBayer(x, y) < d / 100) cells += '<rect x="' + x + '" y="' + y + '" width="1" height="1"/>';
  }
  return '<svg viewBox="0 0 4 4" shape-rendering="crispEdges">' + cells + '</svg>';
}

function pmDitherSelectHTML() {
  var v = parseFloat(toolOptions.dither || 100);
  var opts = [[100, '패턴 없음 (꽉 채우기)'], [75, '75%'], [50, '50% 체크무늬'], [25, '25%'], [12.5, '12.5%']];
  return '<span class="pm-opt-sep"></span><span class="pm-opt-label" title="디더링 패턴으로 칠하기 (그라데이션·질감 표현)">패턴</span>' +
    '<div class="pm-seg pm-dither-seg" id="pmDitherSeg">' + opts.map(function (o) {
      return '<button class="' + (o[0] === v ? 'on' : '') + '" data-v="' + o[0] + '" title="' + o[1] + '">' + pmDitherIcon(o[0]) + '</button>';
    }).join('') + '</div>';
}

function pmBindDither() {
  var seg = document.getElementById('pmDitherSeg');
  if (!seg) return;
  seg.querySelectorAll('button').forEach(function (b) {
    b.addEventListener('click', function () {
      toolOptions.dither = parseFloat(b.dataset.v) || 100;
      seg.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
    });
  });
}

function pmExtendToolRibbon() {
  pmScheduleFit();
  var c = toolRibbonContent;
  if (currentTool === 'pencil') {
    c.insertAdjacentHTML('beforeend', pmDitherSelectHTML());
    pmBindDither();
    if (PM.brush) {
      c.insertAdjacentHTML('beforeend',
        '<span class="pm-chip" title="선택 영역으로 만든 브러시">브러시 ' + PM.brush.w + '×' + PM.brush.h + '</span>' +
        '<label style="display:flex;align-items:center;gap:3px;cursor:pointer;" title="브러시 모양에 현재 색을 입혀서 찍기"><input type="checkbox" id="pmBrushTint"' + (PM.brushTint ? ' checked' : '') + '>색 입히기</label>' +
        '<button class="pm-mini" id="pmBrushClear">기본 브러시</button>');
      document.getElementById('pmBrushTint').addEventListener('change', function (e) { PM.brushTint = e.target.checked; pmTintCache = null; });
      document.getElementById('pmBrushClear').addEventListener('click', function () { PM.brush = null; updateToolRibbon(); });
    }
  } else if (currentTool === 'line' || currentTool === 'shape') {
    c.insertAdjacentHTML('beforeend', pmDitherSelectHTML());
    pmBindDither();
  } else if (currentTool === 'bucket') {
    c.insertAdjacentHTML('beforeend',
      '<select id="pmBucketMode" title="연속: 이어진 영역만 / 전체: 같은 색을 모두 바꾸기(색 교체)">' +
        '<option value="0"' + (!PM.bucketGlobal ? ' selected' : '') + '>연속 영역</option>' +
        '<option value="1"' + (PM.bucketGlobal ? ' selected' : '') + '>같은 색 전체</option></select>' +
      '<select id="pmBucketScope" title="모든 프레임: 같은 위치의 레이어에 한 번에 적용">' +
        '<option value="layer"' + (PM.bucketScope === 'layer' ? ' selected' : '') + '>현재 프레임</option>' +
        '<option value="frames"' + (PM.bucketScope === 'frames' ? ' selected' : '') + '>모든 프레임</option></select>' +
      pmDitherSelectHTML());
    document.getElementById('pmBucketMode').addEventListener('change', function (e) { PM.bucketGlobal = e.target.value === '1'; });
    document.getElementById('pmBucketScope').addEventListener('change', function (e) { PM.bucketScope = e.target.value; });
    pmBindDither();
  } else if (currentTool === 'select') {
    toolRibbonTitle.innerText = '선택 옵션';
    var modes = [['rect', pmIcon('rectSel', 11) + ' 사각형'], ['lasso', pmIcon('lasso', 11) + ' 올가미'], ['wand', pmIcon('wand', 11) + ' 마법봉'], ['color', pmIcon('sameColor', 11) + ' 같은색']];
    c.innerHTML =
      modes.map(function (m) { return '<button class="pm-mini pm-sel-mode' + (PM.selMode === m[0] ? ' on' : '') + '" data-mode="' + m[0] + '" title="Shift+드래그/클릭: 더하기 · Alt: 빼기">' + m[1] + '</button>'; }).join('') +
      '<label class="drag-label" for="pmSelTol" style="margin-left:4px;" title="마법봉/같은 색 선택의 색 허용 범위">오차:</label>' +
      '<input type="number" id="pmSelTol" value="' + PM.selTolerance + '" min="0" max="255">' +
      '<button class="pm-mini" id="pmSelAll" title="Ctrl+A">전체</button>' +
      '<button class="pm-mini" id="pmSelInv" title="Ctrl+Shift+I">반전</button>' +
      (selectionRect ? '<button class="pm-mini" id="pmSelBrush" title="선택한 그림을 연필 브러시로 사용">' + pmIcon('flower', 11) + ' 브러시로</button>' +
        '<button class="pm-mini pm-danger" id="pmSelClear" title="Esc / Ctrl+D">취소</button>' : '');
    c.querySelectorAll('.pm-sel-mode').forEach(function (b) {
      b.addEventListener('click', function () { PM.selMode = b.dataset.mode; updateToolRibbon(); });
    });
    document.getElementById('pmSelTol').addEventListener('change', function (e) {
      PM.selTolerance = Math.max(0, Math.min(255, parseInt(e.target.value) || 0));
      e.target.value = PM.selTolerance;
    });
    document.getElementById('pmSelAll').addEventListener('click', pmSelectAll);
    document.getElementById('pmSelInv').addEventListener('click', pmInvertSelection);
    var sb = document.getElementById('pmSelBrush');
    if (sb) sb.addEventListener('click', pmSelectionToBrush);
    var sc = document.getElementById('pmSelClear');
    if (sc) sc.addEventListener('click', clearSelection);
  } else if (currentTool === 'gradient') {
    toolRibbonTitle.innerText = '그라데이션 옵션';
    c.innerHTML =
      '<label style="display:flex;align-items:center;gap:4px;cursor:pointer;"><input type="checkbox" id="pmGradDither"' + (PM.gradientDither ? ' checked' : '') + '>디더링</label>' +
      '<span class="pm-hint" title="선택 영역이 있으면 그 안에, 없으면 클릭한 곳과 같은 색 영역에 칠해요">주 색 → 보조 색으로 드래그</span>';
    document.getElementById('pmGradDither').addEventListener('change', function (e) { PM.gradientDither = e.target.checked; });
  } else if (currentTool === 'shade') {
    toolRibbonTitle.innerText = '쉐이딩 옵션';
    c.innerHTML =
      '<label class="drag-label" for="pmShadeSize">두께:</label><input type="number" id="pmShadeSize" value="' + toolOptions.pencilSize + '" min="1" max="10">' +
      '<select id="pmShadeSource" title="자동: 색조를 살짝 돌리며 밝기 조절 / 팔레트: 현재 팔레트 안의 다음 색으로">' +
        '<option value="auto"' + (PM.shadeSource === 'auto' ? ' selected' : '') + '>자동 램프</option>' +
        '<option value="palette"' + (PM.shadeSource === 'palette' ? ' selected' : '') + '>내 팔레트 기준</option></select>' +
      '<span class="pm-hint">드래그 어둡게 · Shift+드래그 밝게 (한 획에 한 단계)</span>';
    document.getElementById('pmShadeSize').addEventListener('change', function (e) {
      toolOptions.pencilSize = Math.max(1, Math.min(10, parseInt(e.target.value) || 1));
      e.target.value = toolOptions.pencilSize;
    });
    document.getElementById('pmShadeSource').addEventListener('change', function (e) { PM.shadeSource = e.target.value; });
  }
}

function pmAdjustBrushSize(delta) {
  var key = currentTool === 'eraser' ? 'eraserSize' : (currentTool === 'line' ? 'lineSize' : 'pencilSize');
  if (['pencil', 'eraser', 'line', 'shade'].indexOf(currentTool) === -1) return;
  toolOptions[key] = Math.max(1, Math.min(10, (toolOptions[key] || 1) + delta));
  updateToolRibbon();
  showToast('두께 ' + toolOptions[key] + 'px');
}


/* ---------------------------------------------------------------------
   상단 리본 화면 맞춤: 넘치는 그룹을 "⋯ 더보기"로 자동 이동
   --------------------------------------------------------------------- */
// 먼저 숨길(덜 자주 쓰는) 순서
// 그리기 보조는 단축키(M·P·T·L)로도 쓸 수 있어서 재생 버튼이 있는 애니메이션보다 먼저 옮긴다
var PM_FIT_ORDER = ['ribbonAssist', 'ribbonEditAlign', 'colorRibbonGroup'];
var pmFitMarkers = {};
var pmFitRaf = null;
var pmMoreBtn = null, pmMorePanel = null;

function pmSetupRibbonFit() {
  var header = document.getElementById('mainHeader');
  if (!header) return;
  PM_FIT_ORDER.forEach(function (id) {
    var el = document.getElementById(id);
    if (!el) return;
    var m = document.createComment('pm-slot:' + id);
    el.parentNode.insertBefore(m, el);
    pmFitMarkers[id] = m;
  });
  pmMoreBtn = document.createElement('button');
  pmMoreBtn.id = 'pmMoreBtn';
  pmMoreBtn.type = 'button';
  pmMoreBtn.title = '화면에 다 안 들어간 메뉴 보기';
  pmMoreBtn.innerHTML = '<b>⋯</b><span>더보기</span><i class="pm-more-count"></i>';
  header.appendChild(pmMoreBtn);
  pmMorePanel = document.createElement('div');
  pmMorePanel.id = 'pmMorePanel';
  header.appendChild(pmMorePanel);

  pmMoreBtn.addEventListener('click', function (e) { e.stopPropagation(); pmToggleMore(); });
  // 더보기 안의 버튼을 누르면 닫는다 (켜고 끄는 토글·입력칸은 그대로 열어 둠)
  pmMorePanel.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (b && !b.classList.contains('pm-toggle')) setTimeout(function () { pmToggleMore(false); }, 0);
  });
  document.addEventListener('pointerdown', function (e) {
    if (!pmMorePanel.classList.contains('open')) return;
    if (pmMorePanel.contains(e.target) || pmMoreBtn.contains(e.target)) return;
    // 색상 선택창 등 브라우저 기본 팝업을 쓰는 중에는 닫지 않는다
    pmToggleMore(false);
  });
  window.addEventListener('resize', pmScheduleFit);
  window.addEventListener('load', pmScheduleFit);
  document.querySelectorAll('[id^="toggleRibbon"]').forEach(function (cb) { cb.addEventListener('change', pmScheduleFit); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(pmScheduleFit);
  if (window.ResizeObserver) {
    var tg = document.getElementById('toolRibbonGroup');
    if (tg) new ResizeObserver(pmScheduleFit).observe(tg);
  }
}

function pmToggleMore(force) {
  if (!pmMorePanel) return;
  var open = typeof force === 'boolean' ? force : !pmMorePanel.classList.contains('open');
  pmMorePanel.classList.toggle('open', open);
  pmMoreBtn.classList.toggle('on', open);
  document.getElementById('mainHeader').classList.toggle('pm-more-open', open);
  if (open) {
    var hb = document.getElementById('mainHeader').getBoundingClientRect();
    var bb = pmMoreBtn.getBoundingClientRect();
    pmMorePanel.style.right = Math.max(8, hb.right - bb.right) + 'px';
  }
}

// 요소가 더보기 안에 있으면 펼쳐서 보이게 (사용법 '직접 해보기'용)
function pmRevealRibbon(el) {
  if (el && pmMorePanel && pmMorePanel.contains(el)) pmToggleMore(true);
  var ap = document.getElementById('pmAnimPanel');
  if (el && ap && ap.contains(el)) pmToggleAnimPanel(true);
}

/* ---------------------------------------------------------------------
   하단 프레임 바: 애니메이션 설정 창
   --------------------------------------------------------------------- */
function pmToggleAnimPanel(force) {
  var panel = document.getElementById('pmAnimPanel'), btn = document.getElementById('pmAnimSettingsBtn');
  if (!panel || !btn) return;
  var open = typeof force === 'boolean' ? force : !panel.classList.contains('open');
  if (open) {
    var r = btn.getBoundingClientRect();
    var bar = document.getElementById('bottomFramePanel').getBoundingClientRect();
    panel.style.left = Math.max(8, Math.min(window.innerWidth - 560, r.left)) + 'px';
    panel.style.bottom = (window.innerHeight - bar.top + 8) + 'px';
  }
  panel.classList.toggle('open', open);
  btn.classList.toggle('on', open);
}

function pmUpdateAnimSummary() {
  var el = document.getElementById('pmAnimSummary');
  if (!el) return;
  var fps = parseInt((document.getElementById('fpsInput') || {}).value) || 6;
  var t = PM.tags[PM.activeTag];
  el.textContent = fps + 'fps' + (t ? ' · ' + t.name : '');
  el.parentNode.classList.toggle('pp', !!PM.pingPong);
  el.parentNode.title = '애니메이션 설정 — ' + fps + ' FPS' + (t ? ', 구간 ' + t.name : ', 전체 프레임') + (PM.pingPong ? ', 핑퐁' : '') + '\n(FPS · 구간 · 핑퐁 · 어니언 스키닝 · 링크)';
}

function pmSetupAnimPanel() {
  var panel = document.getElementById('pmAnimPanel'), btn = document.getElementById('pmAnimSettingsBtn');
  if (!panel || !btn) return;
  document.body.appendChild(panel);   // 화면 위에 떠 있도록
  btn.addEventListener('click', function (e) { e.stopPropagation(); pmToggleAnimPanel(); });
  document.getElementById('pmAnimPanelClose').addEventListener('click', function () { pmToggleAnimPanel(false); });
  document.addEventListener('pointerdown', function (e) {
    if (!panel.classList.contains('open')) return;
    if (panel.contains(e.target) || btn.contains(e.target)) return;
    pmToggleAnimPanel(false);
  });
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && panel.classList.contains('open')) { pmToggleAnimPanel(false); }
  });
  window.addEventListener('resize', function () { if (panel.classList.contains('open')) pmToggleAnimPanel(true); });
  // 창 안의 큰 버튼(구간 관리·링크)을 누르면 닫는다
  panel.querySelectorAll('.pm-page-btn').forEach(function (b) { b.addEventListener('click', function () { pmToggleAnimPanel(false); }); });
  ['fpsInput', 'pmTagSelect', 'pmPingPong'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) { el.addEventListener('input', pmUpdateAnimSummary); el.addEventListener('change', pmUpdateAnimSummary); }
  });
  pmUpdateAnimSummary();
}

function pmScheduleFit() {
  if (pmFitRaf) return;
  pmFitRaf = requestAnimationFrame(function () { pmFitRaf = null; pmFitRibbon(); });
}

function pmFitRibbon() {
  var header = document.getElementById('mainHeader');
  if (!header || !pmMoreBtn || header.classList.contains('collapsed')) return;
  var wasOpen = pmMorePanel.classList.contains('open');
  // 1) 모두 제자리로
  PM_FIT_ORDER.forEach(function (id) {
    var el = document.getElementById(id), m = pmFitMarkers[id];
    if (el && m && el.parentNode !== header) m.parentNode.insertBefore(el, m.nextSibling);
  });
  pmMorePanel.classList.remove('open');
  header.classList.remove('pm-more-open');
  pmMoreBtn.style.display = 'none';

  var overflowing = function () {
    var limit = header.getBoundingClientRect().right - (parseFloat(getComputedStyle(header).paddingRight) || 0) + 1;
    var kids = header.children;
    for (var i = kids.length - 1; i >= 0; i--) {
      var k = kids[i];
      if (k === pmMorePanel || k.offsetParent === null) continue;
      if (k.getBoundingClientRect().right > limit) return true;
    }
    return false;
  };
  if (!overflowing()) { pmToggleMore(false); return; }

  // 2) 넘치면 더보기 버튼을 두고, 덜 쓰는 그룹부터 옮긴다
  pmMoreBtn.style.display = '';
  var moved = [];
  for (var i = 0; i < PM_FIT_ORDER.length && overflowing(); i++) {
    var el = document.getElementById(PM_FIT_ORDER[i]);
    if (!el || getComputedStyle(el).display === 'none') continue;
    pmMorePanel.appendChild(el);
    moved.push(el);
  }
  // 패널 안에서는 원래 리본 순서대로 보이게 정렬
  var nodes = Array.prototype.slice.call(header.childNodes);
  moved.sort(function (x, y) { return nodes.indexOf(pmFitMarkers[x.id]) - nodes.indexOf(pmFitMarkers[y.id]); });
  moved.forEach(function (el) { pmMorePanel.appendChild(el); });
  pmMoreBtn.querySelector('.pm-more-count').textContent = String(pmMorePanel.children.length);
  pmMoreBtn.classList.toggle('empty', pmMorePanel.children.length === 0);
  if (!pmMorePanel.children.length) pmMoreBtn.style.display = 'none';
  if (wasOpen && pmMorePanel.children.length) pmToggleMore(true);
}


/* ---------------------------------------------------------------------
   설정 패널: 테마 · 접기/펴기 · 캔버스 크기 프리셋
   --------------------------------------------------------------------- */
var PM_THEMES = { dark: '다크', gray: '그레이', purple: '퍼플', sky: '스카이블루', white: '화이트', aero: '프루티거 에어로' };

function pmApplyTheme(name, quiet) {
  if (!PM_THEMES[name]) name = 'dark';
  if (name === 'dark') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', name);
  try { localStorage.setItem('pixelmeow_theme', name); } catch (e) {}
  document.querySelectorAll('.pm-theme').forEach(function (b) { b.classList.toggle('on', b.dataset.theme === name); });
  if (typeof drawGrid === 'function') { try { drawGrid(); } catch (e) {} }
  if (!quiet) showToast('테마: ' + PM_THEMES[name]);
}

function pmSetupSettingsPanel() {
  var cur = 'dark';
  try { cur = localStorage.getItem('pixelmeow_theme') || 'dark'; } catch (e) {}
  document.querySelectorAll('.pm-theme').forEach(function (b) {
    b.addEventListener('click', function () { pmApplyTheme(b.dataset.theme); });
  });
  pmApplyTheme(cur, true);

  // 카드 접기/펴기 (상태 기억)
  var KEY = 'pixelmeow_settings_cards';
  var saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) {}
  document.querySelectorAll('.pm-settings .pm-card[data-card]').forEach(function (card) {
    var title = card.querySelector('.pm-card-title');
    if (!title || !card.querySelector('.pm-card-body')) return;
    var chev = document.createElement('span');
    chev.className = 'pm-card-chev';
    chev.innerHTML = pmIcon('down', 10);
    title.appendChild(chev);
    title.setAttribute('role', 'button');
    title.setAttribute('tabindex', '0');
    title.title = '눌러서 접기/펴기';
    // 설정 패널 카드는 기본으로 접혀 있고, 사용자가 펼치거나 접은 상태는 기억한다
    var id = card.dataset.card;
    var foldDefault = !!card.closest('#postPanel');
    var folded = Object.prototype.hasOwnProperty.call(saved, id) ? saved[id] : foldDefault;
    if (folded) card.classList.add('folded');
    var toggle = function () {
      card.classList.toggle('folded');
      saved[card.dataset.card] = card.classList.contains('folded');
      try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (e) {}
    };
    title.addEventListener('click', toggle);
    title.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
  });

  // 캔버스 크기 프리셋 + 현재 크기 표시
  document.querySelectorAll('.pm-size-presets button').forEach(function (b) {
    b.addEventListener('click', function () {
      var v = b.dataset.size;
      widthInput.value = v; heightInput.value = v;
      document.querySelectorAll('.pm-size-presets button').forEach(function (x) { x.classList.toggle('on', x === b); });
      var ap = document.getElementById('applySizeBtn');
      if (ap) { ap.classList.remove('pm-help-pulse'); void ap.offsetWidth; ap.classList.add('pm-help-pulse'); setTimeout(function () { ap.classList.remove('pm-help-pulse'); }, 1500); }
    });
  });
  pmUpdateCanvasSizeInfo();
}

function pmUpdateCanvasSizeInfo() {
  var el = document.getElementById('pmCanvasSizeInfo');
  if (el && typeof gridWidth !== 'undefined') el.textContent = '지금 ' + gridWidth + ' × ' + gridHeight;
}

/* ---------------------------------------------------------------------
   단축키 (canvas.js keydown 맨 앞에서 호출, 처리했으면 true)
   --------------------------------------------------------------------- */
function pmHandleKey(e) {
  var key = e.key.toLowerCase();
  var ctrl = e.ctrlKey || e.metaKey;
  if (ctrl && key === 'a') { e.preventDefault(); setTool('select'); pmSelectAll(); return true; }
  if (ctrl && key === 'd') { e.preventDefault(); clearSelection(); return true; }
  if (ctrl && e.shiftKey && key === 'i') { e.preventDefault(); pmInvertSelection(); return true; }
  if (ctrl || e.altKey) return false;
  if (key === 'x') { pmSwapColors(); return true; }
  if (e.key === '[') { pmAdjustBrushSize(-1); return true; }
  if (e.key === ']') { pmAdjustBrushSize(1); return true; }
  if (key === 'm') { if (e.shiftKey) pmSetAssist('symY', !PM.symY); else pmSetAssist('symX', !PM.symX); return true; }
  if (key === 'p') { pmSetAssist('pixelPerfect', !PM.pixelPerfect); return true; }
  if (key === 't') { pmSetAssist('tileMode', !PM.tileMode); return true; }
  if (key === 'l') { pmToggleAlphaLock(); return true; }
  return false;
}

/* ---------------------------------------------------------------------
   초기화 (canvas.js 에서 initEditor() 직전에 호출)
   --------------------------------------------------------------------- */
function pmInit() {
  pmFillIcons();
  toolOptions.dither = 100;
  try {
    var saved = JSON.parse(localStorage.getItem('pixelmeow_assist') || '{}');
    PM.symX = !!saved.symX;
    PM.symY = !!saved.symY;
    PM.pixelPerfect = !!saved.pixelPerfect;
    if (typeof saved.hueShift === 'boolean') PM.hueShift = saved.hueShift;
  } catch (e) {}

  // 레이어 캔버스 래퍼 (블렌드 모드가 배경 체크무늬와 섞이지 않도록 격리)
  pmLayerStack = document.createElement('div');
  pmLayerStack.id = 'pmLayerStack';
  canvasContainer.insertBefore(pmLayerStack, previewCanvas);

  // 타일 모드 미리보기
  pmTileCanvas = document.createElement('canvas');
  pmTileCanvas.id = 'pmTileCanvas';
  canvasContainer.insertBefore(pmTileCanvas, canvasContainer.firstChild);

  pmSetupReference();
  pmSetupPalettePanel();

  var on = function (id, ev, fn) { var el = document.getElementById(id); if (el) el.addEventListener(ev, fn); };
  on('pmSymXBtn', 'click', function () { pmSetAssist('symX', !PM.symX); });
  on('pmSymYBtn', 'click', function () { pmSetAssist('symY', !PM.symY); });
  on('pmPixelPerfectBtn', 'click', function () { pmSetAssist('pixelPerfect', !PM.pixelPerfect); });
  on('pmTileBtn', 'click', function () { pmSetAssist('tileMode', !PM.tileMode); });
  on('pmAlphaLockBtn', 'click', function () { pmToggleAlphaLock(); });
  on('pmOutlineBtn', 'click', function (e) { pmOutline(e.shiftKey); });
  on('pmTransformBtn', 'click', pmOpenTransform);
  on('pmGradientBtn', 'click', function () { setTool('gradient'); });
  on('pmShadeBtn', 'click', function () { setTool('shade'); });
  on('secondaryColorPicker', 'input', function (e) { PM.secondaryColor = e.target.value; });
  on('swapColorsBtn', 'click', pmSwapColors);
  on('pmHueShiftCheck', 'change', function (e) {
    PM.hueShift = e.target.checked;
    generate10Shades(currentColor);
    try { localStorage.setItem('pixelmeow_assist', JSON.stringify({ symX: PM.symX, symY: PM.symY, pixelPerfect: PM.pixelPerfect, hueShift: PM.hueShift })); } catch (err) {}
  });
  var hs = document.getElementById('pmHueShiftCheck');
  if (hs) hs.checked = PM.hueShift;
  on('pmRampToPalette', 'click', function () {
    var n = pmPaletteAddColors(pmCurrentRamp());
    showToast('램프 ' + n + '색을 내 팔레트에 추가했어요');
  });

  // 애니메이션 구간
  on('pmTagSelect', 'change', function (e) { PM.activeTag = parseInt(e.target.value, 10); });
  on('pmPingPong', 'change', function (e) { PM.pingPong = e.target.checked; });
  on('pmLinkDupBtn', 'click', function () {
    var f = frames[activeFrameIndex];
    if (f && f.layers.some(function (x) { return x.linkId; })) pmUnlinkFrame(); else pmLinkDuplicate();
    pmUpdateAssistUI();
  });
  on('pmTagManagerBtn', 'click', function () { pmOpenTagManager(); });
  pmRefreshTagSelect();

  // 레이어 설정 모달: 블렌드 모드 목록 + 병합
  var bs = document.getElementById('pmLayerBlendSelect');
  if (bs) bs.innerHTML = PM_BLENDS.map(function (b) { return '<option value="' + b[0] + '">' + b[1] + '</option>'; }).join('');
  on('pmMergeDownBtn', 'click', function () {
    if (typeof targetEditingLayer === 'undefined' || !targetEditingLayer) return;
    var l = targetEditingLayer;
    document.getElementById('layerEditModal').style.display = 'none';
    targetEditingLayer = null;
    pmMergeDown(l);
  });

  pmUpdateAssistUI();
  pmSetupRibbonFit();
  pmSetupAnimPanel();
  pmSetupSettingsPanel();
}
