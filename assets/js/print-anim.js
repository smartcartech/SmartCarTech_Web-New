/* SmartCarTech — Hình động "máy in 3D đang in từng lớp": thẻ "Sản phẩm in 3D" ở trang chủ và đầu trang in-3d.html.
   - Lần lượt in 4 món của shop: cây thông Noel, ma cute, bảng tên (chữ "Bảo An"), bánh bao.
   - Trước khi in đã thấy bản xem trước màu xanh, mờ, của cả món (như phần mềm cắt lớp). Mỗi lớp nhựa đắp lên lớp trước, đầu phun
     chạy theo viền lớp đang in, vòng sáng đánh dấu độ cao đang in. In xong có vệt sáng lướt qua và vài đốm lấp lánh.
   - Góc khung ghi trạng thái, tên món (thứ tự), "LỚP 143/244 · 0.2 MM", độ cao Z và phần trăm. Chỉ để trang trí (aria-hidden).
   - Chỉ chạy khi khung đang hiện trên màn hình. Khách bật giảm chuyển động (prefers-reduced-motion) thì đứng yên một khung hình.
   - Bàn in, bản xem trước và các lớp đã in vẽ sẵn vào canvas phụ; mỗi khung hình chỉ vẽ lại mặt trên, lớp đang in, vòng sáng và
     đầu phun: nhẹ cho điện thoại.
   Dùng: <div class="print-anim" data-print-anim aria-hidden="true"></div>, core.js tự tải file này khi khung sắp hiện.
*/

const TAU = Math.PI * 2;
const FRONT = Math.PI / 2;   // góc hướng về người xem
const K = 0.42;              // độ dẹt khi nhìn từ trên xuống: vòng tròn thành hình bầu dục
const CZ = 0.94;             // chiều cao hiện trên màn hình
const DZ = 0.6;              // mỗi lớp vẽ = 3 lớp in thật 0.2 mm
const LAYER_MM = 0.2;
const PRINT_MS = 11500;      // thời gian in một món
const HOLD_MS = 2600;        // in xong: giữ nguyên, vệt sáng, lấp lánh
const FADE_MS = 600;         // rồi mờ dần, sang món tiếp
const SHOW_MS = 350;         // món mới hiện dần
const HOLO = '#18E5FE';      // màu bản xem trước và vòng sáng (màu nhấn của web)

/* ---------- Hình học (đơn vị mm; x sang phải, y hướng về người xem, z lên trên) ---------- */
/** Vòng kín quanh trục đứng, bán kính r(góc). */
function ring(r, n = 96) {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * TAU;
    const v = r(a);
    return [v * Math.cos(a), v * Math.sin(a)];
  });
}

/** Cung vành khuyên từ góc a1 tới a2: thành váy ma đang in dở. */
function arc(a1, a2, ro, ri) {
  const n = Math.max(4, Math.ceil(((a2 - a1) / TAU) * 96));
  const out = [];
  const inn = [];
  for (let i = 0; i <= n; i++) {
    const a = a1 + ((a2 - a1) * i) / n;
    out.push([ro * Math.cos(a), ro * Math.sin(a)]);
    inn.push([ri * Math.cos(a), ri * Math.sin(a)]);
  }
  return out.concat(inn.reverse());
}

/** Hình phẳng dựng đứng (ngôi sao, khoen) cắt ở độ cao z: các đoạn [x1, x2], theo luật chẵn lẻ. */
function spans(loops, z) {
  const xs = [];
  loops.forEach((loop) => loop.forEach(([x1, z1], i) => {
    const [x2, z2] = loop[(i + 1) % loop.length];
    if ((z1 <= z) !== (z2 <= z)) xs.push(x1 + ((z - z1) / (z2 - z1)) * (x2 - x1));
  }));
  xs.sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i + 1 < xs.length; i += 2) out.push([xs[i], xs[i + 1]]);
  return out;
}

/** Thanh mỏng dày t (theo chiều sâu) từ x1 tới x2. */
const bar = ([x1, x2], t) => [[x1, -t / 2], [x2, -t / 2], [x2, t / 2], [x1, t / 2]];

const circle = (xc, zc, r, n = 36) => Array.from({ length: n }, (_, i) => [xc + r * Math.cos((i / n) * TAU), zc + r * Math.sin((i / n) * TAU)]);

/** Hình chữ nhật bo góc nằm trên bàn in, dài w, sâu d, bo r. */
function roundRect(w, d, r, n = 8) {
  const pts = [];
  [[w / 2 - r, d / 2 - r, 0], [r - w / 2, d / 2 - r, FRONT], [r - w / 2, r - d / 2, Math.PI], [w / 2 - r, r - d / 2, 3 * FRONT]]
    .forEach(([x, y, a0]) => {
      for (let i = 0; i <= n; i++) {
        const a = a0 + (i / n) * FRONT;
        pts.push([x + r * Math.cos(a), y + r * Math.sin(a)]);
      }
    });
  return pts;
}

/** Ngôi sao 5 cánh dựng đứng, tâm (0, zc), cánh đầu hướng lên. */
const star = (zc, ro, ri) => Array.from({ length: 10 }, (_, i) => {
  const a = FRONT + (i * Math.PI) / 5;
  const r = i % 2 ? ri : ro;
  return [r * Math.cos(a), zc + r * Math.sin(a)];
});

/** Góc lệch nhỏ nhất giữa a và b. */
const turn = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

/* ---------- 4 món của shop ---------- */
// Cây thông: đế màu đồng, 4 tầng lá viền gợn, ngôi sao trên đỉnh, quả châu nhiều màu
const tier = (zb, h, R) => (z, a) => {
  const t = (z - zb) / h;
  if (t < 0 || t > 1) return 0;
  const lip = t < 0.16 ? 0.78 + 0.22 * Math.sin((t / 0.16) * (Math.PI / 2)) : 1;
  return R * (1 - 0.66 * t) * lip * (1 + 0.035 * Math.cos(8 * a + zb));
};
const TIERS = [tier(6, 15, 21), tier(15.5, 13, 17), tier(24, 11, 13), tier(32, 9.5, 9)];
const treeR = (z, a) => Math.max(...TIERS.map((f) => f(z, a)));
const STAR = [star(44, 4.9, 2.1)];

const TREE = {
  name: 'Cây thông Noel',
  height: 48.9,
  glow: '#34C46C',
  layer(z) {
    const parts = [];
    if (z < 7) parts.push({ pts: ring(() => (z < 1 ? 10.6 : 9.8)), color: '#C98A3C' });
    if (treeR(z, 0) > 0) parts.push({ pts: ring((a) => treeR(z, a)), color: '#34C46C' });
    spans(STAR, z).forEach((s) => parts.push({ pts: bar(s, 2.6), color: '#FFD34D' }));
    return parts;
  },
  surface: treeR,
  marks: [
    [60, 8.2, '#FF4D5E'], [100, 8.2, '#FFD34D'], [138, 8.4, '#3FA7FF'],
    [74, 17.6, '#FF7AC8'], [116, 17.6, '#FFFFFF'],
    [56, 26.1, '#3FA7FF'], [96, 26.1, '#FF4D5E'], [130, 26.1, '#FFD34D'],
    [82, 34.1, '#FF7AC8'], [118, 34.2, '#3FA7FF'],
  ].map(([deg, z, color]) => ({ kind: 'dot', a: (deg * Math.PI) / 180, z, size: 1.5, color })),
};

// Ma cute: váy lượn sóng (6 chân chạm bàn in trước), thân tròn, hai tay nhỏ, đầu tròn có khoen
const HEM = 6;
const ghostR = (z, a) => {
  let r = z < 30
    ? 16.5 * (1 - 0.05 * (z / 30)) + (z < 7 ? 1.4 * (1 - z / 7) : 0)
    : 15.7 * Math.sqrt(Math.max(0, 1 - ((z - 30) / 15) ** 2));
  if (z > 12 && z < 21) {
    const lift = Math.sin((Math.PI * (z - 12)) / 9);
    r += 3.4 * lift * (Math.exp(-(turn(a, 0.15) ** 2) / 0.07) + Math.exp(-(turn(a, Math.PI - 0.15) ** 2) / 0.07));
  }
  return z >= 30 ? Math.max(r, z < 45 ? 1.2 : 0) : r;
};
const LOOP = [circle(0, 46.6, 2.9), circle(0, 46.6, 1.5)];

const GHOST = {
  name: 'Ma cute',
  height: 49.5,
  glow: '#9FD8FF',
  layer(z) {
    const parts = [];
    const color = '#EEF2F6';
    if (z < HEM) {
      // Chỉ phần váy thấp hơn z đã có nhựa: 6 cung quanh 6 chân váy, rộng dần
      const w = Math.acos(1 - (2 * z) / HEM) / 6;
      for (let k = 0; k < 6; k++) {
        const tip = FRONT + (k * TAU) / 6;
        const ro = ghostR(z, tip);
        parts.push({ pts: arc(tip - w, tip + w, ro, ro - 3.2), color });
      }
    } else if (z < 9) {
      parts.push({ pts: ring((a) => ghostR(z, a)), hole: ring((a) => ghostR(z, a) - 3.2), color });
    } else if (z < 45) {
      parts.push({ pts: ring((a) => ghostR(z, a)), color });
    }
    spans(LOOP, z).forEach((s) => parts.push({ pts: bar(s, 2.2), color }));
    return parts;
  },
  surface: ghostR,
  marks: [
    { kind: 'oval', a: FRONT - 0.36, z: 29.5, size: 2.5, w: 1.7, color: '#1B1F24', shine: true },
    { kind: 'oval', a: FRONT + 0.36, z: 29.5, size: 2.5, w: 1.7, color: '#1B1F24', shine: true },
    { kind: 'oval', a: FRONT - 0.64, z: 26.2, size: 1.1, w: 2.2, color: '#FF7AA8', alpha: 0.6 },
    { kind: 'oval', a: FRONT + 0.64, z: 26.2, size: 1.1, w: 2.2, color: '#FF7AA8', alpha: 0.6 },
    { kind: 'smile', a: FRONT, z: 26.8, size: 1.3, w: 1.3, color: '#1B1F24' },
  ],
};

// Bánh bao: xửng hấp (nan tre), bánh màu hồng nhô lên, nếp gấp xoắn trên đỉnh
const bunR = (z, a) => {
  const t = (z - 5) / 20;
  if (t < 0 || t > 1) return 0;
  let r = 13.5 * Math.max(0, 1 - t ** 2.4) ** 0.62 * (t < 0.05 ? 0.92 + 1.6 * t : 1);
  if (t > 0.5) r *= 1 + 0.08 * ((t - 0.5) / 0.5) * Math.cos(12 * a + 4 * t);
  return Math.max(r, t > 0.86 ? 1.8 : 0);
};

const BUN = {
  name: 'Bánh bao clicker',
  height: 25,
  glow: '#FF9EC2',
  layer(z) {
    const parts = [];
    const slat = Math.floor(z / 2.2) % 2 ? '#D6AE76' : '#C49A60';
    if (z < 1.6) parts.push({ pts: ring(() => 15.8), color: slat });
    else if (z < 12) {
      const ro = z > 10.8 ? 16.4 : 15.8;
      parts.push({ pts: ring(() => ro), hole: ring(() => 13.9), color: slat });
    }
    if (bunR(z, 0) > 0) parts.push({ pts: ring((a) => bunR(z, a)), color: '#FF9EC2' });
    return parts;
  },
  surface: (z, a) => (z < 12 && !bunR(z, a) ? 16 : bunR(z, a)),
  marks: [
    { kind: 'oval', a: FRONT - 0.3, z: 16.4, size: 1.3, w: 1.15, color: '#1B1F24', shine: true },
    { kind: 'oval', a: FRONT + 0.3, z: 16.4, size: 1.3, w: 1.15, color: '#1B1F24', shine: true },
    { kind: 'oval', a: FRONT - 0.6, z: 14.3, size: 1, w: 1.9, color: '#FF5C8A', alpha: 0.5 },
    { kind: 'oval', a: FRONT + 0.6, z: 14.3, size: 1, w: 1.9, color: '#FF5C8A', alpha: 0.5 },
    { kind: 'smile', a: FRONT, z: 14.7, size: 1.1, w: 1.1, color: '#1B1F24' },
  ],
};

// Bảng tên mini để bàn: đế hồng, chữ trắng đứng trên đế, như mẫu shop hay in. Chữ lấy từ font của web: vẽ lên canvas
// tạm rồi đọc từng hàng điểm ảnh để biết ở độ cao z chữ chiếm những đoạn nào. Phần dưới chân chữ bị đế che: đổi chữ thì
// tránh dấu nặng (chữ "ạ" sẽ thành "a"), chữ ngắn thì bảng to hơn trong khung.
const PLATE_TEXT = 'Bảo An';
const PLATE_FONT = '600 96px "Be Vietnam Pro", "Segoe UI", system-ui, sans-serif';
const LETTER_MM = 17;        // chữ cao 17 mm
const BASE_MM = 3;           // đế dày 3 mm
const PLATE_TURN = -0.34;    // bảng đặt chéo trên bàn in: thấy rõ chữ và bề dày

function letterSlices() {
  const c = document.createElement('canvas');
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) return null;
  const px = 96;                 // cỡ chữ trong PLATE_FONT
  const pad = px * 0.3;
  const lw = px * 0.08;          // nét viền dày, tròn như chữ in nổi
  g.font = PLATE_FONT;
  const m = g.measureText(PLATE_TEXT);
  c.width = Math.ceil(m.width + pad * 2);
  c.height = Math.ceil(px * 1.8);
  const base = Math.round(px * 1.3);
  g.font = PLATE_FONT;           // đổi cỡ canvas thì phải đặt lại font
  g.lineJoin = 'round';
  g.lineWidth = lw;
  g.fillText(PLATE_TEXT, pad, base);
  g.strokeText(PLATE_TEXT, pad, base);
  // Khung chữ lấy từ số đo của font (cộng nửa nét viền): khỏi dò cả canvas, chỉ đọc các hàng có chữ
  const w = c.width;
  const top = Math.max(0, Math.floor(base - m.actualBoundingBoxAscent - lw / 2));
  const x0 = Math.max(0, Math.floor(pad - m.actualBoundingBoxLeft - lw / 2));
  const x1 = Math.min(w - 1, Math.ceil(pad + m.actualBoundingBoxRight + lw / 2));
  if (!(x1 > x0) || !(base - top > 4)) return null;   // trình duyệt cũ không có số đo: bỏ qua món này
  const data = g.getImageData(0, top, w, base - top).data;
  const ink = (x, y) => data[((y - top) * w + x) * 4 + 3] > 127;
  // Bề ngang từng chữ cái: cả chữ cái tô bóng một lượt, các hàng nhựa của nó không lệch bóng nhau
  const chars = [...PLATE_TEXT];
  const glyphs = chars.map((ch, i) => (ch === ' ' ? null : [
    pad + g.measureText(chars.slice(0, i).join('')).width - lw / 2,
    pad + g.measureText(chars.slice(0, i + 1).join('')).width + lw / 2,
  ])).filter(Boolean);
  const glyphAt = (x) => glyphs.find(([a, b]) => x >= a && x <= b)
    || glyphs.reduce((best, gl) => (Math.abs((gl[0] + gl[1]) / 2 - x) < Math.abs((best[0] + best[1]) / 2 - x) ? gl : best));
  const mm = LETTER_MM / (base - top);
  const mid = (x0 + x1 + 1) / 2;
  return {
    width: (x1 - x0 + 1) * mm,
    /** Các đoạn [x1, x2, đầu chữ cái, cuối chữ cái] (mm) có chữ ở độ cao z tính từ mặt đế. */
    at(z) {
      const y = Math.min(base - 1, Math.max(top, Math.round(base - 1 - z / mm)));
      const out = [];
      let start = -1;
      for (let x = x0; x <= x1 + 1; x++) {
        const on = x <= x1 && ink(x, y);
        if (on && start < 0) start = x;
        if (!on && start >= 0) {
          const [ga, gb] = glyphAt((start + x) / 2);
          out.push([(start - mid) * mm, (x - mid) * mm, (ga - mid) * mm, (gb - mid) * mm]);
          start = -1;
        }
      }
      return out;
    },
  };
}

const meanY = (pts) => pts.reduce((t, [, y]) => t + y, 0) / pts.length;

function makePlate() {
  const letters = letterSlices();
  if (!letters) return null;
  const cos = Math.cos(PLATE_TURN);
  const sin = Math.sin(PLATE_TURN);
  const rot = ([x, y]) => [x * cos - y * sin, x * sin + y * cos];
  const base = roundRect(letters.width + 8, 13, 3).map(rot);
  return {
    name: 'Bảng tên để bàn',
    height: BASE_MM + LETTER_MM,
    glow: '#FF8FB8',
    // Font của web chưa tải xong thì chữ vẽ bằng font máy: lần sau tới lượt món này thì dựng lại
    draft: Boolean(document.fonts && !document.fonts.check(PLATE_FONT, PLATE_TEXT)),
    layer(z) {
      if (z < BASE_MM) return [{ pts: base, color: '#FF8FB8' }];
      return letters.at(z - BASE_MM)
        .map(([x1, x2, g1, g2]) => ({
          pts: bar([x1, x2], 5).map(([x, y]) => rot([x, y - 1.5])),
          color: '#F7F8FA',
          shadeX: [rot([g1, -1.5])[0], rot([g2, -1.5])[0]],   // đổ bóng theo cả chữ cái
        }))
        .sort((p, q) => meanY(p.pts) - meanY(q.pts));   // nét chữ ở sau vẽ trước
    },
    surface: () => 0,
    marks: [],
  };
}

const SHAPES = [TREE, GHOST, { make: makePlate }, BUN];

/** Tính trước các lớp của một món (không phụ thuộc cỡ khung). */
function build(shape) {
  const n = Math.ceil(shape.height / DZ);
  const layers = Array.from({ length: n }, (_, i) => shape.layer((i + 0.5) * DZ).map((p) => {
    const xs = p.pts.map(([x]) => x);
    const [x0, x1] = p.shadeX || [Math.min(...xs), Math.max(...xs)]; // khoảng đổ bóng ngang
    return { ...p, x0, x1 };
  }));
  let xmax = 0;
  let ymax = 0;
  let top = 0;
  layers.forEach((parts, i) => parts.forEach((p) => p.pts.forEach(([x, y]) => {
    xmax = Math.max(xmax, Math.abs(x));
    ymax = Math.max(ymax, Math.abs(y));
    top = Math.max(top, (i + 1) * DZ * CZ - y * K);
  })));
  // Vòng sáng ôm phần còn phải in: bề ngang, bề sâu lớn nhất của các lớp từ lớp i trở lên (nhỏ dần khi in lên)
  const reach = layers.map((parts) => parts.reduce((acc, p) => p.pts.reduce(([a, b], [x, y]) => [Math.max(a, Math.abs(x)), Math.max(b, Math.abs(y))], acc), [0, 0]));
  for (let i = reach.length - 2; i >= 0; i--) reach[i] = [Math.max(reach[i][0], reach[i + 1][0]), Math.max(reach[i][1], reach[i + 1][1])];
  const marks = shape.marks.map((m) => ({ ...m, r: shape.surface(m.z, m.a) + 0.2 }));
  return { shape, layers, xmax, ymax, top, reach, marks, total: Math.round(shape.height / LAYER_MM) };
}

/* ---------- Màu ---------- */
const tints = new Map();
/** Sáng hơn (amt > 0) hoặc tối hơn (amt < 0) một màu #rrggbb. */
function shade(hex, amt) {
  const key = hex + amt;
  if (!tints.has(key)) {
    const n = parseInt(hex.slice(1), 16);
    const ch = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(amt >= 0 ? v + (255 - v) * amt : v * (1 + amt)));
    tints.set(key, `rgb(${ch.join(',')})`);
  }
  return tints.get(key);
}

/** Màu #rrggbb với độ trong a. */
function alpha(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Đốm lấp lánh sau khi in xong: vị trí theo khung món đồ (x theo bề ngang, y theo chiều cao), lúc bắt đầu (ms). */
const SPARKS = [[-0.62, 0.86, 0], [0.7, 0.62, 260], [0.16, 1.04, 520], [-0.22, 0.4, 780]];

/* ---------- Khung hình động ---------- */
export function initPrintAnim(el) {
  if (!el || el.dataset.animReady) return;
  el.dataset.animReady = '1';
  el.innerHTML = `
    <canvas class="print-anim__canvas"></canvas>
    <span class="print-anim__tag"><span class="print-anim__dot"></span><span data-pa-state>Đang in</span></span>
    <span class="print-anim__name" data-pa-name></span>
    <span class="print-anim__layer" data-pa-layer></span>
    <span class="print-anim__pct" data-pa-pct></span>
    <span class="print-anim__bar"><span data-pa-bar></span></span>`;
  const canvas = el.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  // Canvas phụ: stage = bàn in, ánh sáng, bản xem trước; obj = các lớp đã in; tmp = nháp (bản xem trước, vệt sáng)
  const [stage, obj, tmp] = [0, 0, 0].map(() => document.createElement('canvas'));
  const [sctx, octx, tctx] = [stage, obj, tmp].map((c) => c.getContext('2d'));
  if (!ctx || !sctx || !octx || !tctx) return;
  const hud = Object.fromEntries(['state', 'name', 'layer', 'pct', 'bar'].map((k) => [k, el.querySelector(`[data-pa-${k}]`)]));
  const tag = el.querySelector('.print-anim__tag');
  const shown = {};
  const setText = (k, v) => {
    if (shown[k] !== v) hud[k].textContent = shown[k] = v;
  };
  document.fonts?.load(PLATE_FONT, PLATE_TEXT).catch(() => {}); // để tới lượt bảng tên thì font đã sẵn

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const models = [];
  let index = 0;
  let model = null;
  let clock = 0;    // ms đã chạy của món đang in
  let baked = 0;    // số lớp đã vẽ vào canvas phụ
  let finished = false; // đã vẽ mặt trên cùng, mắt, quả châu vào canvas phụ
  let W = 0;
  let H = 0;
  let dpr = 1;
  let s = 1;
  let cx = 0;
  let baseY = 0;
  let u = 1;        // cỡ đầu phun theo khung
  let bed = { x: 0, y: 0 };
  let park = null;  // chỗ đầu phun dừng khi in xong
  let last = null;  // vị trí đầu phun lúc in lớp cuối
  let hudLine = 0;  // dưới hàng chữ trên cùng của khung
  let ringR = null; // cỡ vòng sáng (mm), đổi dần theo phần còn phải in
  let stepMs = 16;  // thời gian khung hình vừa rồi
  let raf = 0;
  let prev = 0;
  let visible = false;

  const P = (x, y, z) => [cx + s * x, baseY - s * z * CZ + s * y * K];

  function use(i, tries = 0) {
    index = i % SHAPES.length;
    if (models[index] === undefined || (models[index] && models[index].shape.draft)) {
      const shape = SHAPES[index].make ? SHAPES[index].make() : SHAPES[index];
      models[index] = shape ? build(shape) : false;   // false: trình duyệt không dựng được món này, bỏ qua luôn
    }
    if (!models[index]) {
      if (tries < SHAPES.length) use(index + 1, tries + 1);
      return;
    }
    model = models[index];
    clock = 0;
    baked = 0;
    finished = false;
    last = null;
    ringR = null;
    setText('name', `${model.shape.name} · ${index + 1}/${SHAPES.length}`);
    fit();
    rebuild();
  }

  /** Cỡ, vị trí món đồ trong khung: vừa khung, chừa chỗ cho chữ và đầu phun. */
  function fit() {
    if (!model || !W) return;
    const hudT = Math.max(12, H * 0.07);
    const hudB = Math.max(18, H * 0.12);
    const head = Math.max(14, H * 0.1);
    bed = { x: model.xmax * 1.22 + 3, y: model.ymax * 1.22 + 3 };
    const sW = (W * 0.92) / (2 * bed.x);
    const sH = (H - hudT - hudB - head) / (model.top + bed.y * K + 2.5 * CZ);
    s = Math.max(0.3, Math.min(sW, sH));
    cx = W / 2;
    baseY = H - hudB - (bed.y * K + 2.5 * CZ) * s;
    u = Math.min(1.25, Math.max(0.5, H / 320));
    // Hàng chữ trên cùng (đo trên trang): thanh trượt đầu phun không chạy qua chữ
    const box = el.getBoundingClientRect();
    const rows = [tag, hud.name].map((e) => e.getBoundingClientRect()).filter((r) => r.height);
    hudLine = (rows.length ? Math.max(...rows.map((r) => r.bottom - box.top)) : H * 0.07 + 13) + 2;
    // In xong, đầu phun lui về bên phải, phía trên món đồ, dưới hàng chữ trên cùng
    park = [cx + bed.x * s * 0.78, Math.max(baseY - (model.top + 4) * s, hudLine + 36 * u)];
  }

  function path(c, pts, z) {
    pts.forEach(([x, y], j) => {
      const [X, Y] = P(x, y, z);
      if (j) c.lineTo(X, Y);
      else c.moveTo(X, Y);
    });
    c.closePath();
  }

  function outline(c, part, z) {
    c.beginPath();
    path(c, part.pts, z);
    if (part.hole) path(c, part.hole, z);
  }

  /** Một phần của lớp: mặt bên (đổ bóng theo chiều ngang) hoặc mặt trên (sáng, phẳng). */
  function fillPart(c, part, z, top) {
    outline(c, part, z);
    if (top) {
      c.fillStyle = shade(part.color, 0.22);
    } else {
      const g = c.createLinearGradient(cx + s * part.x0, 0, cx + s * part.x1, 0);
      g.addColorStop(0, shade(part.color, -0.5));
      g.addColorStop(0.3, shade(part.color, 0.12));
      g.addColorStop(0.55, part.color);
      g.addColorStop(1, shade(part.color, -0.62));
      c.fillStyle = g;
    }
    c.fill('evenodd');
    c.lineWidth = Math.max(0.6, s * 0.09);
    c.strokeStyle = top ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.24)';
    c.stroke();
  }

  /** Ánh sáng theo màu món: quầng sáng phía sau và vũng sáng trên bàn in. */
  function drawGlow(c, pool) {
    const color = model.shape.glow || HOLO;
    c.save();
    if (pool) {
      c.translate(cx, baseY);
      c.scale(1, K * 1.25);
      const R = (model.xmax * 1.2 + 4) * s;
      const g = c.createRadialGradient(0, 0, 0, 0, 0, R);
      g.addColorStop(0, alpha(color, 0.3));
      g.addColorStop(1, alpha(color, 0));
      c.fillStyle = g;
      c.beginPath();
      c.arc(0, 0, R, 0, TAU);
      c.fill();
    } else {
      const y = baseY - model.top * s * 0.5;
      const R = Math.max(model.xmax * s, model.top * s * 0.62) * 1.3;
      const g = c.createRadialGradient(cx, y, 0, cx, y, R);
      g.addColorStop(0, alpha(color, 0.16));
      g.addColorStop(1, alpha(color, 0));
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
    }
    c.restore();
  }

  /** Bàn in: tấm thép tối có lưới, viền xanh. */
  function drawBed(c) {
    const x0 = cx - bed.x * s;
    const w = 2 * bed.x * s;
    const y0 = baseY - bed.y * s * K;
    const h = 2 * bed.y * s * K;
    const t = 2.5 * CZ * s;
    c.fillStyle = '#0B141B';
    c.fillRect(x0, y0 + h, w, t);
    const g = c.createLinearGradient(0, y0, 0, y0 + h);
    g.addColorStop(0, '#16222C');
    g.addColorStop(1, '#1D2C38');
    c.fillStyle = g;
    c.fillRect(x0, y0, w, h);
    c.strokeStyle = 'rgba(120, 150, 170, 0.14)';
    c.lineWidth = 1;
    c.beginPath();
    for (let x = -bed.x + 8; x < bed.x; x += 8) {
      c.moveTo(cx + x * s, y0);
      c.lineTo(cx + x * s, y0 + h);
    }
    for (let y = -bed.y + 8; y < bed.y; y += 8) {
      c.moveTo(x0, baseY + y * s * K);
      c.lineTo(x0 + w, baseY + y * s * K);
    }
    c.stroke();
    c.strokeStyle = 'rgba(24, 229, 254, 0.35)';
    c.strokeRect(x0 + 0.5, y0 + 0.5, w - 1, h - 1);
  }

  /** Bản xem trước của cả món (như phần mềm cắt lớp): khối xanh mờ, đường đồng mức, mắt và quả châu viền xanh. */
  function drawPreview() {
    const N = model.layers.length;
    const step = Math.max(2, Math.ceil(5 / (DZ * CZ * s))); // đường đồng mức cách nhau ít nhất 5 px
    tctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    tctx.globalCompositeOperation = 'source-over';
    tctx.clearRect(0, 0, W, H);
    tctx.lineWidth = 1;
    tctx.strokeStyle = '#A8F7FF';
    for (let i = 0; i < N; i++) {
      model.layers[i].forEach((p) => {
        outline(tctx, p, i * DZ);
        const g = tctx.createLinearGradient(cx + s * p.x0, 0, cx + s * p.x1, 0);
        g.addColorStop(0, '#06303C');
        g.addColorStop(0.32, '#1A8DA3');
        g.addColorStop(0.6, '#13748A');
        g.addColorStop(1, '#052631');
        tctx.fillStyle = g;
        tctx.fill('evenodd');
        if (i % step === 0) tctx.stroke();
      });
    }
    model.layers[N - 1].forEach((p) => {
      outline(tctx, p, N * DZ);
      tctx.fillStyle = '#2AAFC6';
      tctx.fill('evenodd');
      tctx.stroke();
    });
    drawMarks(tctx, Infinity, '#C8FBFF');
    sctx.globalAlpha = 0.34;
    sctx.drawImage(tmp, 0, 0, W, H);
    sctx.globalAlpha = 1;
  }

  /** Vẽ lại canvas phụ: bàn in, ánh sáng, bản xem trước; các lớp đã in. */
  function rebuild() {
    if (!W || !model) return;
    sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    sctx.clearRect(0, 0, W, H);
    drawGlow(sctx, false);
    drawBed(sctx);
    drawGlow(sctx, true);
    drawPreview();
    octx.setTransform(dpr, 0, 0, dpr, 0, 0);
    octx.clearRect(0, 0, W, H);
    for (let i = 0; i < baked; i++) model.layers[i].forEach((p) => fillPart(octx, p, i * DZ, false));
    if (finished) finishTop();
  }

  function bakeTo(n) {
    while (baked < n) {
      const i = baked++;
      model.layers[i].forEach((p) => fillPart(octx, p, i * DZ, false));
    }
  }

  /** In xong: vẽ luôn mặt trên cùng, mắt, quả châu vào canvas phụ (vệt sáng lấy canvas này làm khuôn). */
  function finishTop() {
    const N = model.layers.length;
    drawMarks(octx, Infinity);
    model.layers[N - 1].forEach((p) => fillPart(octx, p, N * DZ, true));
  }

  /** Mắt, má, miệng, quả châu: chỉ hiện phần đã in tới (mặt trên vẽ sau che phần cao hơn). tint: vẽ một màu (bản xem trước). */
  function drawMarks(c, zTop, tint) {
    model.marks.forEach((m) => {
      if (m.z - m.size >= zTop) return;
      const [X, Y] = P(m.r * Math.cos(m.a), m.r * Math.sin(m.a), m.z);
      const face = Math.max(0.35, Math.sin(m.a));
      c.save();
      if (!tint) c.globalAlpha *= m.alpha ?? 1;
      c.fillStyle = tint || m.color;
      c.strokeStyle = tint || m.color;
      c.beginPath();
      if (m.kind === 'smile') {
        c.lineWidth = Math.max(1, s * 0.45);
        c.lineCap = 'round';
        c.ellipse(X, Y - m.size * s * 0.5, m.w * s * face, m.size * s, 0, 0.15 * Math.PI, 0.85 * Math.PI);
        c.stroke();
      } else if (m.kind === 'dot') {
        c.arc(X, Y, m.size * s, 0, TAU);
        c.fill();
        if (!tint) {
          c.fillStyle = 'rgba(255,255,255,0.55)';
          c.beginPath();
          c.arc(X - m.size * s * 0.35, Y - m.size * s * 0.35, m.size * s * 0.32, 0, TAU);
          c.fill();
        }
      } else {
        c.ellipse(X, Y, m.w * s * face, m.size * s, 0, 0, TAU);
        c.fill();
        if (m.shine && !tint) {
          c.fillStyle = 'rgba(255,255,255,0.8)';
          c.beginPath();
          c.arc(X - m.w * s * face * 0.3, Y - m.size * s * 0.4, Math.max(0.6, m.w * s * 0.28), 0, TAU);
          c.fill();
        }
      }
      c.restore();
    });
  }

  /** Vòng sáng ở độ cao đang in, rộng hơn phần còn phải in một chút: nửa sau (và mặt phẳng mờ) vẽ trước món đồ, nửa trước vẽ sau. */
  function drawRing(z, front) {
    const [X, Y] = P(0, 0, z);
    const rx = (ringR[0] * 1.1 + 2.5) * s;
    const ry = (ringR[1] * 1.1 + 2.5) * s * K;
    ctx.save();
    ctx.lineWidth = Math.max(1, s * 0.2);
    if (front) {
      const g = ctx.createLinearGradient(X - rx, 0, X + rx, 0);
      g.addColorStop(0, alpha(HOLO, 0.08));
      g.addColorStop(0.5, 'rgba(160, 248, 255, 0.85)');
      g.addColorStop(1, alpha(HOLO, 0.08));
      ctx.strokeStyle = g;
      ctx.shadowColor = HOLO;
      ctx.shadowBlur = 6;
      ctx.beginPath();
      ctx.ellipse(X, Y, rx, ry, 0, 0, Math.PI);
      ctx.stroke();
    } else {
      ctx.fillStyle = alpha(HOLO, 0.06);
      ctx.beginPath();
      ctx.ellipse(X, Y, rx, ry, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = alpha(HOLO, 0.25);
      ctx.beginPath();
      ctx.ellipse(X, Y, rx, ry, 0, Math.PI, TAU);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Lớp đang in: vệt nhựa nóng chạy theo viền tới phần f (0–1). Trả vị trí đầu phun. */
  function drawWet(parts, z, f) {
    const loops = parts.flatMap((p) => (p.hole ? [[p.pts, p.color], [p.hole, p.color]] : [[p.pts, p.color]]))
      .map(([pts, color]) => {
        const xy = pts.map(([x, y]) => P(x, y, z));
        xy.push(xy[0]);
        let len = 0;
        for (let i = 1; i < xy.length; i++) len += Math.hypot(xy[i][0] - xy[i - 1][0], xy[i][1] - xy[i - 1][1]);
        return { xy, len, color };
      });
    let left = f * loops.reduce((t, l) => t + l.len, 0);
    let tip = null;
    ctx.save();
    ctx.lineWidth = Math.max(1.4, s * 0.5);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowBlur = 8;
    for (const l of loops) {
      if (left <= 0) break;
      ctx.strokeStyle = shade(l.color, 0.55);
      ctx.shadowColor = shade(l.color, 0.2);
      ctx.beginPath();
      ctx.moveTo(...l.xy[0]);
      tip = l.xy[0];
      for (let i = 1; i < l.xy.length && left > 0; i++) {
        const [ax, ay] = l.xy[i - 1];
        const [bx, by] = l.xy[i];
        const d = Math.hypot(bx - ax, by - ay);
        const k = d > left ? left / d : 1;
        tip = [ax + (bx - ax) * k, ay + (by - ay) * k];
        ctx.lineTo(...tip);
        left -= d;
      }
      ctx.stroke();
    }
    ctx.restore();
    return tip;
  }

  /** Đầu phun: tản nhiệt, khối gia nhiệt, béc đồng, đốm nóng; thanh trượt ngang phía trên, dài bằng bàn in. */
  function drawHead([X, Y], hot) {
    ctx.save();
    const x0 = cx - bed.x * s - 10 * u;
    const x1 = cx + bed.x * s + 10 * u;
    const y = Y - 27 * u;
    // Lên sát hàng chữ trên cùng thì thanh trượt mờ dần (đầu phun vẫn hiện)
    const railA = Math.min(1, Math.max(0, (y - hudLine) / (6 * u)));
    if (railA > 0) {
      const a0 = ctx.globalAlpha;
      ctx.globalAlpha = a0 * railA;
      ctx.strokeStyle = 'rgba(150, 172, 188, 0.3)';
      ctx.lineWidth = 2 * u;
      ctx.beginPath();
      ctx.moveTo(x0, y);
      ctx.lineTo(x1, y);
      ctx.stroke();
      ctx.fillStyle = 'rgba(150, 172, 188, 0.45)';
      ctx.fillRect(x0 - 3 * u, y - 4 * u, 4 * u, 8 * u);
      ctx.fillRect(x1 - 1 * u, y - 4 * u, 4 * u, 8 * u);
      ctx.globalAlpha = a0;
    }
    ctx.fillStyle = '#26333D';
    ctx.fillRect(X - 7 * u, Y - 35 * u, 14 * u, 16 * u);
    ctx.fillStyle = '#3A4A57';
    for (let k = 0; k < 4; k++) ctx.fillRect(X - 7 * u, Y - 33 * u + k * 3.8 * u, 14 * u, 1.5 * u);
    ctx.fillStyle = '#9DAAB6';
    ctx.fillRect(X - 8.5 * u, Y - 19 * u, 17 * u, 10 * u);
    ctx.fillStyle = 'rgba(24, 229, 254, 0.85)';
    ctx.fillRect(X - 8.5 * u, Y - 19 * u, 17 * u, 1.5 * u);
    ctx.fillStyle = '#E0B04A';
    ctx.beginPath();
    ctx.moveTo(X - 3.8 * u, Y - 9 * u);
    ctx.lineTo(X + 3.8 * u, Y - 9 * u);
    ctx.lineTo(X + 1.1 * u, Y - 1.2 * u);
    ctx.lineTo(X - 1.1 * u, Y - 1.2 * u);
    ctx.closePath();
    ctx.fill();
    if (hot) {
      const g = ctx.createRadialGradient(X, Y, 0, X, Y, 7 * u);
      g.addColorStop(0, 'rgba(255, 236, 200, 0.95)');
      g.addColorStop(0.4, 'rgba(255, 170, 90, 0.55)');
      g.addColorStop(1, 'rgba(255, 140, 60, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(X, Y, 7 * u, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  /** In xong: vệt sáng chéo lướt qua món đồ, chỉ trên phần nhựa (canvas các lớp đã in làm khuôn). */
  function drawShine(t) {
    const k = (t - 150) / 900;
    if (k <= 0 || k >= 1) return;
    const half = Math.max(18, model.xmax * s * 0.45);
    const from = cx - model.xmax * s - half;
    const x = from + (2 * model.xmax * s + 2 * half) * k;
    tctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    tctx.globalCompositeOperation = 'source-over';
    tctx.clearRect(0, 0, W, H);
    tctx.drawImage(obj, 0, 0, W, H);
    tctx.globalCompositeOperation = 'source-in';
    const g = tctx.createLinearGradient(x - half, 0, x + half, half * 0.9);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.5)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    tctx.fillStyle = g;
    tctx.fillRect(0, 0, W, H);
    tctx.globalCompositeOperation = 'source-over';
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(tmp, 0, 0, W, H);
    ctx.restore();
  }

  /** Vài đốm lấp lánh quanh món đồ sau vệt sáng. */
  function drawSparkles(t) {
    SPARKS.forEach(([fx, fy, delay]) => {
      const k = (t - 700 - delay) / 700;
      if (k <= 0 || k >= 1) return;
      const a = Math.sin(k * Math.PI);
      const X = cx + fx * model.xmax * s;
      const Y = baseY - fy * model.top * s;
      const r = (4 + 5 * a) * u;
      ctx.save();
      ctx.globalAlpha *= a;
      ctx.fillStyle = '#FFFFFF';
      ctx.shadowColor = HOLO;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(X, Y - r);
      ctx.quadraticCurveTo(X, Y, X + r, Y);
      ctx.quadraticCurveTo(X, Y, X, Y + r);
      ctx.quadraticCurveTo(X, Y, X - r, Y);
      ctx.quadraticCurveTo(X, Y, X, Y - r);
      ctx.fill();
      ctx.restore();
    });
  }

  /** Vẽ một khung hình theo `clock`. */
  function draw() {
    if (!W || !model) return;
    const N = model.layers.length;
    const slab = PRINT_MS / N;
    const printing = clock < PRINT_MS;
    const n = printing ? Math.floor(clock / slab) : N;
    const f = printing ? (clock % slab) / slab : 0;
    bakeTo(n);
    if (!printing && !finished) {
      finished = true;
      finishTop();
    }
    const after = clock - PRINT_MS;
    const fade = Math.min(1, clock / SHOW_MS) * (after > HOLD_MS ? Math.max(0, 1 - (after - HOLD_MS) / FADE_MS) : 1);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.globalAlpha = fade;
    ctx.drawImage(stage, 0, 0, W, H);
    const zTop = n * DZ;
    const zNow = (n + 1) * DZ;
    if (printing) {
      const [tx, ty] = model.reach[n];
      const k = ringR ? 1 - Math.exp(-stepMs / 160) : 1;
      ringR = ringR || [tx, ty];
      ringR = [ringR[0] + (tx - ringR[0]) * k, ringR[1] + (ty - ringR[1]) * k];
      drawRing(zNow, false);
    }
    ctx.drawImage(obj, 0, 0, W, H);
    let tip = null;
    if (printing) {
      drawMarks(ctx, zTop);
      if (n > 0) model.layers[n - 1].forEach((p) => fillPart(ctx, p, zTop, true));
      tip = drawWet(model.layers[n], zNow, f);
      if (tip) last = tip;
      drawRing(zNow, true);
    } else {
      drawShine(after);
    }
    if (printing) {
      if (tip || last) drawHead(tip || last, true);   // đúng lúc sang lớp mới: đầu phun ở chỗ cũ
    } else if (last) {
      // In xong: đầu phun lui lên góc trên
      const k = Math.min(1, after / 600);
      const e = 1 - (1 - k) ** 3;
      drawHead([last[0] + (park[0] - last[0]) * e, last[1] + (park[1] - last[1]) * e], false);
    }
    if (!printing) drawSparkles(after);
    ctx.globalAlpha = 1;

    const done = printing ? (n + f) / N : 1;
    const layerNo = Math.min(model.total, Math.max(1, Math.ceil(done * model.total)));
    setText('state', printing ? 'Đang in' : 'In xong');
    setText('layer', `Lớp ${String(layerNo).padStart(String(model.total).length, '0')}/${model.total} · ${LAYER_MM} mm`);
    setText('pct', `Z ${(layerNo * LAYER_MM).toFixed(1)} mm · ${Math.round(done * 100)}%`);
    el.classList.toggle('is-done', !printing);
    const scale = done.toFixed(3);
    if (shown.bar !== scale) {
      hud.bar.style.transform = `scaleX(${scale})`;
      shown.bar = scale;
    }
  }

  function tick(now) {
    raf = 0;
    const dt = prev ? Math.min(100, now - prev) : 16;
    prev = now;
    stepMs = dt;
    clock += dt;
    if (clock > PRINT_MS + HOLD_MS + FADE_MS) use(index + 1);
    draw();
    if (visible && !reduce.matches) raf = requestAnimationFrame(tick);
  }

  function start() {
    if (raf || reduce.matches || !visible) return;
    prev = 0;
    raf = requestAnimationFrame(tick);
  }

  function stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  /** Giảm chuyển động: đứng yên ở lúc cây thông in được khoảng 70% (phần chưa in là bản xem trước). */
  function still() {
    stop();
    use(0);   // dựng lại từ đầu: bỏ các lớp của lần in đang dở
    clock = 0.7 * PRINT_MS + (PRINT_MS / model.layers.length) * 0.4;
    draw();
  }

  function resize() {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    W = r.width;
    H = r.height;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    [canvas, stage, obj, tmp].forEach((c) => {
      c.width = Math.round(W * dpr);
      c.height = Math.round(H * dpr);
    });
    fit();
    rebuild();
    draw();
  }

  use(0);
  resize();
  if (reduce.matches) still();
  reduce.addEventListener?.('change', () => (reduce.matches ? still() : start()));
  if ('ResizeObserver' in window) new ResizeObserver(resize).observe(el);
  else window.addEventListener('resize', resize);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver((entries) => {
      visible = entries[entries.length - 1].isIntersecting;
      if (visible) start();
      else stop();
    }).observe(el);
  } else {
    visible = true;
    start();
  }
}
