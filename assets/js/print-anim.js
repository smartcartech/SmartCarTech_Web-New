/* SmartCarTech — Hình động "máy in 3D đang in từng lớp": thẻ "Sản phẩm in 3D" ở trang chủ và đầu trang in-3d.html.
   - Lần lượt in 3 món của shop: cây thông Noel, ma cute, bánh bao. Mỗi lớp nhựa đắp lên lớp trước, đầu phun chạy theo viền
     lớp đang in; góc khung ghi tên món, "LỚP 143/244 · 0.2 MM" và phần trăm. Chỉ để trang trí (aria-hidden).
   - Chỉ chạy khi khung đang hiện trên màn hình. Khách bật giảm chuyển động (prefers-reduced-motion) thì đứng yên một khung hình.
   - Lớp đã in vẽ sẵn vào một canvas phụ; mỗi khung hình chỉ vẽ lại mặt trên, lớp đang in và đầu phun: nhẹ cho điện thoại.
   Dùng: <div class="print-anim" data-print-anim aria-hidden="true"></div>, core.js tự tải file này khi khung sắp hiện.
*/

const TAU = Math.PI * 2;
const FRONT = Math.PI / 2;   // góc hướng về người xem
const K = 0.42;              // độ dẹt khi nhìn từ trên xuống: vòng tròn thành hình bầu dục
const CZ = 0.94;             // chiều cao hiện trên màn hình
const DZ = 0.6;              // mỗi lớp vẽ = 3 lớp in thật 0.2 mm
const LAYER_MM = 0.2;
const PRINT_MS = 11500;      // thời gian in một món
const HOLD_MS = 2200;        // in xong: giữ nguyên
const FADE_MS = 600;         // rồi mờ dần, sang món tiếp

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

/** Ngôi sao 5 cánh dựng đứng, tâm (0, zc), cánh đầu hướng lên. */
const star = (zc, ro, ri) => Array.from({ length: 10 }, (_, i) => {
  const a = FRONT + (i * Math.PI) / 5;
  const r = i % 2 ? ri : ro;
  return [r * Math.cos(a), zc + r * Math.sin(a)];
});

/** Góc lệch nhỏ nhất giữa a và b. */
const turn = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

/* ---------- 3 món của shop ---------- */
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

const SHAPES = [TREE, GHOST, BUN];

/** Tính trước các lớp của một món (không phụ thuộc cỡ khung). */
function build(shape) {
  const n = Math.ceil(shape.height / DZ);
  const layers = Array.from({ length: n }, (_, i) => shape.layer((i + 0.5) * DZ).map((p) => {
    const xs = p.pts.map(([x]) => x);
    return { ...p, x0: Math.min(...xs), x1: Math.max(...xs) };
  }));
  let rmax = 0;
  let top = 0;
  layers.forEach((parts, i) => parts.forEach((p) => p.pts.forEach(([x, y]) => {
    rmax = Math.max(rmax, Math.hypot(x, y));
    top = Math.max(top, (i + 1) * DZ * CZ - y * K);
  })));
  const marks = shape.marks.map((m) => ({ ...m, r: shape.surface(m.z, m.a) + 0.2 }));
  return { shape, layers, rmax, top, marks, total: Math.round(shape.height / LAYER_MM) };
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
  const cache = document.createElement('canvas');
  const cctx = cache.getContext('2d');
  if (!ctx || !cctx) return;
  const hud = Object.fromEntries(['state', 'name', 'layer', 'pct', 'bar'].map((k) => [k, el.querySelector(`[data-pa-${k}]`)]));
  const shown = {};
  const setText = (k, v) => {
    if (shown[k] !== v) hud[k].textContent = shown[k] = v;
  };

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const models = [];
  let index = 0;
  let model = null;
  let clock = 0;    // ms đã chạy của món đang in
  let baked = 0;    // số lớp đã vẽ vào canvas phụ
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
  let raf = 0;
  let prev = 0;
  let visible = false;

  const P = (x, y, z) => [cx + s * x, baseY - s * z * CZ + s * y * K];
  const slabMs = () => PRINT_MS / model.layers.length;

  function use(i) {
    index = i % SHAPES.length;
    models[index] ||= build(SHAPES[index]);
    model = models[index];
    clock = 0;
    baked = 0;
    last = null;
    setText('name', model.shape.name);
    fit();
    rebuild();
  }

  /** Cỡ, vị trí món đồ trong khung: vừa khung, chừa chỗ cho chữ và đầu phun. */
  function fit() {
    if (!model || !W) return;
    const hudT = Math.max(14, H * 0.1);
    const hudB = Math.max(18, H * 0.12);
    const head = Math.max(14, H * 0.1);
    bed = { x: model.rmax * 1.38, y: model.rmax * 1.05 };
    const sW = (W * 0.9) / (2 * bed.x);
    const sH = (H - hudT - hudB - head) / (model.top + bed.y * K + 2.5 * CZ);
    s = Math.max(0.3, Math.min(sW, sH));
    cx = W / 2;
    baseY = H - hudB - (bed.y * K + 2.5 * CZ) * s;
    u = Math.min(1.25, Math.max(0.5, H / 320));
    // In xong, đầu phun lui về bên phải, phía trên món đồ, không đè lên chữ ở góc khung
    park = [cx + bed.x * s * 0.78, Math.max(baseY - (model.top + 4) * s, H * 0.14 + 36 * u)];
  }

  function path(c, pts, z) {
    pts.forEach(([x, y], j) => {
      const [X, Y] = P(x, y, z);
      if (j) c.lineTo(X, Y);
      else c.moveTo(X, Y);
    });
    c.closePath();
  }

  /** Một phần của lớp: mặt bên (đổ bóng theo chiều ngang) hoặc mặt trên (sáng, phẳng). */
  function fillPart(c, part, z, top) {
    c.beginPath();
    path(c, part.pts, z);
    if (part.hole) path(c, part.hole, z);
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

  /** Vẽ lại canvas phụ: bàn in và các lớp đã in. */
  function rebuild() {
    if (!W || !model) return;
    cctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cctx.clearRect(0, 0, W, H);
    drawBed(cctx);
    for (let i = 0; i < baked; i++) model.layers[i].forEach((p) => fillPart(cctx, p, i * DZ, false));
  }

  function bakeTo(n) {
    while (baked < n) {
      const i = baked++;
      model.layers[i].forEach((p) => fillPart(cctx, p, i * DZ, false));
    }
  }

  /** Mắt, má, miệng, quả châu: chỉ hiện phần đã in tới (mặt trên vẽ sau che phần cao hơn). */
  function drawMarks(zTop) {
    model.marks.forEach((m) => {
      if (m.z - m.size >= zTop) return;
      const [X, Y] = P(m.r * Math.cos(m.a), m.r * Math.sin(m.a), m.z);
      const face = Math.max(0.35, Math.sin(m.a));
      ctx.save();
      ctx.globalAlpha *= m.alpha ?? 1;
      ctx.fillStyle = m.color;
      ctx.strokeStyle = m.color;
      ctx.beginPath();
      if (m.kind === 'smile') {
        ctx.lineWidth = Math.max(1, s * 0.45);
        ctx.lineCap = 'round';
        ctx.ellipse(X, Y - m.size * s * 0.5, m.w * s * face, m.size * s, 0, 0.15 * Math.PI, 0.85 * Math.PI);
        ctx.stroke();
      } else if (m.kind === 'dot') {
        ctx.arc(X, Y, m.size * s, 0, TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.beginPath();
        ctx.arc(X - m.size * s * 0.35, Y - m.size * s * 0.35, m.size * s * 0.32, 0, TAU);
        ctx.fill();
      } else {
        ctx.ellipse(X, Y, m.w * s * face, m.size * s, 0, 0, TAU);
        ctx.fill();
        if (m.shine) {
          ctx.fillStyle = 'rgba(255,255,255,0.8)';
          ctx.beginPath();
          ctx.arc(X - m.w * s * face * 0.3, Y - m.size * s * 0.4, Math.max(0.6, m.w * s * 0.28), 0, TAU);
          ctx.fill();
        }
      }
      ctx.restore();
    });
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
    ctx.strokeStyle = 'rgba(150, 172, 188, 0.3)';
    ctx.lineWidth = 2 * u;
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x1, y);
    ctx.stroke();
    ctx.fillStyle = 'rgba(150, 172, 188, 0.45)';
    ctx.fillRect(x0 - 3 * u, y - 4 * u, 4 * u, 8 * u);
    ctx.fillRect(x1 - 1 * u, y - 4 * u, 4 * u, 8 * u);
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

  /** Vẽ một khung hình theo `clock`. */
  function draw() {
    if (!W || !model) return;
    const N = model.layers.length;
    const printMs = N * slabMs();
    const printing = clock < printMs;
    const n = printing ? Math.floor(clock / slabMs()) : N;
    const f = printing ? (clock % slabMs()) / slabMs() : 0;
    bakeTo(n);
    const fade = clock > printMs + HOLD_MS ? Math.max(0, 1 - (clock - printMs - HOLD_MS) / FADE_MS) : 1;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.globalAlpha = fade;
    ctx.drawImage(cache, 0, 0, W, H);
    const zTop = n * DZ;
    drawMarks(zTop);
    if (n > 0) model.layers[n - 1].forEach((p) => fillPart(ctx, p, zTop, true));
    let tip = null;
    if (printing) {
      tip = drawWet(model.layers[n], (n + 1) * DZ, f);
      if (tip) last = tip;
    }
    if (printing && tip) drawHead(tip, true);
    else if (last) {
      // In xong: đầu phun lui lên góc trên
      const k = Math.min(1, (clock - printMs) / 600);
      const e = 1 - (1 - k) ** 3;
      drawHead([last[0] + (park[0] - last[0]) * e, last[1] + (park[1] - last[1]) * e], false);
    }
    ctx.globalAlpha = 1;

    const done = printing ? (n + f) / N : 1;
    const layerNo = Math.min(model.total, Math.max(1, Math.ceil(done * model.total)));
    setText('state', printing ? 'Đang in' : 'In xong');
    setText('layer', `Lớp ${layerNo}/${model.total} · ${LAYER_MM} mm`);
    setText('pct', `${Math.round(done * 100)}%`);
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
    clock += dt;
    if (clock > model.layers.length * slabMs() + HOLD_MS + FADE_MS) use(index + 1);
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

  /** Giảm chuyển động: đứng yên ở lúc cây thông in được khoảng 70%. */
  function still() {
    stop();
    if (index !== 0 || !model) use(0);
    clock = 0.7 * model.layers.length * slabMs() + slabMs() * 0.4;
    draw();
  }

  function resize() {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    W = r.width;
    H = r.height;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = cache.width = Math.round(W * dpr);
    canvas.height = cache.height = Math.round(H * dpr);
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
