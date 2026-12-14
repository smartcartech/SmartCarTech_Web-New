/* SmartCarTech — Trang chi tiết sản phẩm In 3D (san-pham-in-3d.html?sp=<id>), như trang sản phẩm trên sàn:
   - Khung ảnh vuông: ảnh, video (phát ngay trong khung, có tiếng), bấm ảnh để phóng to. Bấm một lựa chọn có ảnh
     (màu, mẫu…) thì khung hiện ảnh đó.
   - Lựa chọn: products.json → print3d.products[].options, mỗi nhóm chọn 1. Lựa chọn có `skip` (VD Combo 6 em) thì ẩn
     các nhóm đó; có `price` thì thay giá sản phẩm. Chưa chọn đủ thì giá hiện khoảng giá. Lựa chọn đang chọn ghi vào
     link (?sp=…&mau=…) để gửi cho người khác.
   - Đặt hàng: chọn đủ rồi bấm Đặt hàng → khung đặt hàng (tóm tắt, tên, SĐT, địa chỉ, nơi nhận để tính phí ship) → script
     lưu vào trang tính "In 3D" (google-apps-script.gs, type "in-3d", kind "san-pham"); script kiểm tra lại lựa chọn, giá,
     phí ship theo products.json.
   - Bảng tên, giá đỡ (sản phẩm có `maker`): khách tự thiết kế ngay bên dưới và đặt hàng ở đó (print3d-makers.js).
*/
import {
  boot, $, $$, esc, icon, fmtPrice, params, setLink, setMeta, setJsonLd, SITE_URL, openLightbox, trapFocus, toast,
  sendToShop, renderSendResult, fieldError, normalizePhone, PHONE_RE, orderCode,
} from './core.js';
import {
  printProducts, productCard, priceRange, focusOf, coverOf, HEX_RE, MAX_QTY,
  shipZones, shipPicker, shipSummary, shipLine, shipPayload, shipLines, shipDetails,
} from './print3d-shop.js';
import { initMaker } from './print3d-makers.js';

const upper = (s) => s.toLocaleUpperCase('vi');
const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- Không có sản phẩm này: gợi ý các sản phẩm đang bán ---------- */
function notFound(list) {
  const box = $('[data-not-found]');
  box.hidden = false;
  $('[data-missing-list]', box).innerHTML = list.map((x) => productCard(x)).join('');
  $('[data-crumb-name]').textContent = 'Không tìm thấy';
  document.title = 'Không tìm thấy sản phẩm | SmartCarTech';
  const robots = document.createElement('meta');
  robots.name = 'robots';
  robots.content = 'noindex';
  document.head.appendChild(robots);
}

/* ---------- Tên, nhãn, link sàn, SEO ---------- */
function renderHead(data, p) {
  $('[data-crumb-name]').textContent = p.name;
  $('[data-name]').textContent = p.name;
  const summary = $('[data-summary]');
  summary.textContent = p.summary || '';
  summary.hidden = !p.summary;
  const badge = $('[data-badge]');
  badge.textContent = p.badge || '';
  badge.hidden = !p.badge;
  const shopee = $('[data-shopee]');
  shopee.hidden = !p.shopee;
  if (p.shopee) setLink(shopee, p.shopee);
  // Phí ship theo nơi nhận, như dòng "Vận chuyển" trên sàn
  const zones = shipZones(data.print3d);
  $('[data-perk-ship]').hidden = !zones.length;
  $('[data-perk-ship-text]').textContent = zones.length ? `Phí ship: ${shipSummary(zones)}` : '';

  const path = `san-pham-in-3d.html?sp=${encodeURIComponent(p.id)}`;
  setMeta({ title: p.seo?.title || `${p.name} | SmartCarTech`, description: p.seo?.description || p.summary || '', path });
  $('meta[property="og:url"]')?.setAttribute('content', `${SITE_URL}/${path}`);
  const prices = (p.prices || []).map(Number).filter((n) => Number.isFinite(n) && n > 0);
  const offer = !prices.length ? null : new Set(prices).size === 1
    ? { '@type': 'Offer', priceCurrency: 'VND', price: prices[0], availability: 'https://schema.org/InStock', url: `${SITE_URL}/${path}` }
    : {
      '@type': 'AggregateOffer', priceCurrency: 'VND', lowPrice: Math.min(...prices), highPrice: Math.max(...prices),
      offerCount: new Set(prices).size, availability: 'https://schema.org/InStock',
    };
  setJsonLd('ld-product', {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: p.name,
    description: p.seo?.description || p.summary || p.intro || '',
    image: (p.media || []).filter((m) => m && m.src && !m.video).slice(0, 6).map((m) => new URL(m.src, location.href).href),
    brand: { '@type': 'Brand', name: data.site.brand },
    ...(offer ? { offers: offer } : {}),
  });
}

/* ---------- Khung ảnh, video ---------- */
/** Trả { show(ảnh) }: hiện ảnh của một lựa chọn (VD màu vừa bấm) ở khung lớn. */
function initGallery(p) {
  const media = (p.media || []).filter((m) => m && (m.src || (m.video && m.poster)));
  const main = $('[data-main]');
  const img = $('[data-main-img]');
  const zoom = $('[data-zoom]');
  const layer = $('[data-video-layer]');
  const caption = $('[data-media-caption]');
  const thumbs = $('[data-thumbs]');
  let view = 0;
  let extra = null; // ảnh của lựa chọn vừa bấm: có chú thích riêng (VD "ảnh màu hồng")

  thumbs.innerHTML = media.map((m, i) => `
    <button type="button" class="thumb thumb--square" data-view="${i}" aria-pressed="false"
            aria-label="${m.video ? 'Video' : 'Ảnh'} ${i + 1}/${media.length}: ${esc(m.alt || p.name)}">
      <img src="${esc(m.video ? m.poster : m.thumb || m.src_small || m.src)}" alt="" width="80" height="80" loading="lazy" decoding="async"
           style="object-position: ${focusOf(m)}">
      ${m.video ? `<span class="thumb__play">${icon('play', 'icon--md')}</span>` : ''}
      ${m.video && m.duration ? `<span class="thumb__duration" aria-hidden="true">${esc(m.duration)}</span>` : ''}
    </button>`).join('');
  thumbs.hidden = media.length < 2;

  const current = () => extra || media[view] || null;
  const inList = (m) => (m ? media.findIndex((x) => x.src && x.src === m.src) : -1);

  function stop() {
    const player = $('video', main);
    if (player) {
      player.pause();
      player.removeAttribute('src');
      player.load();
      player.remove();
    }
    main.classList.remove('is-playing');
    img.hidden = false;
  }

  function render() {
    stop();
    const m = current();
    const video = Boolean(m?.video);
    main.classList.toggle('is-video', video);
    layer.hidden = !video;
    zoom.hidden = !m || video;
    if (m) {
      if (!video && m.src_small) img.srcset = `${m.src_small} 640w, ${m.src} ${Number(m.width) || 1080}w`;
      else img.removeAttribute('srcset');
      img.src = video ? m.poster : m.src;
      img.alt = video ? `Ảnh bìa video: ${m.alt || p.name}` : m.alt || p.name;
      zoom.setAttribute('aria-label', `Phóng to ảnh: ${m.alt || p.name}`);
      if (video) {
        $('[data-video-duration]', layer).textContent = m.duration ? ` · ${m.duration}` : '';
        $('[data-play]', layer).setAttribute('aria-label', `Phát video: ${m.alt || p.name}`);
      }
    }
    caption.textContent = m ? m.caption || m.alt || '' : '';
    const on = extra ? inList(extra) : view;
    $$('[data-view]', thumbs).forEach((t) => t.setAttribute('aria-pressed', String(Number(t.dataset.view) === on)));
  }

  function play() {
    const m = current();
    if (!m?.video) return;
    stop();
    const player = document.createElement('video');
    player.className = 'video-frame';
    player.src = m.video;
    if (m.poster) player.poster = m.poster;
    player.controls = true;
    player.playsInline = true;
    player.preload = 'auto';
    player.setAttribute('aria-label', m.alt || `Video ${p.name}`);
    player.addEventListener('error', () => {
      if (!player.isConnected) return;
      render();
      toast('Không tải được video. Vui lòng thử lại sau.');
    }, { once: true });
    layer.hidden = true;
    img.hidden = true;
    main.classList.add('is-playing');
    main.appendChild(player);
    player.play().catch(() => { /* Trình duyệt chặn tự phát: vẫn bấm nút phát được */ });
    player.focus();
  }

  thumbs.addEventListener('click', (e) => {
    const t = e.target.closest('[data-view]');
    if (!t) return;
    view = Number(t.dataset.view);
    extra = null;
    render();
    if (media[view]?.video) play(); // bấm vào video là xem luôn
  });
  $('[data-play]', layer).addEventListener('click', play);
  zoom.addEventListener('click', () => {
    const items = media.map((m) => (m.video
      ? { video: m.video, poster: m.poster, alt: m.alt, caption: m.alt }
      : { src: m.src, alt: m.alt, caption: m.alt }));
    let start = view;
    if (extra) {
      start = inList(extra);
      if (start < 0) {
        items.unshift({ src: extra.src, alt: extra.alt, caption: extra.caption || extra.alt });
        start = 0;
      }
    }
    openLightbox(items, start, zoom);
  });

  render();
  return {
    show(image) {
      extra = image;
      render();
    },
  };
}

/* ---------- Lựa chọn, giá, số lượng, đặt hàng (sản phẩm in sẵn) ---------- */
function initBuy(data, p, gallery) {
  const q = params();
  const groups = (p.options || []).filter((g) => g && g.id && g.name && (g.values || []).length);
  const state = { values: {}, qty: 1 };
  // Lựa chọn trong link (?mau=hong), nhóm chỉ có một lựa chọn thì chọn sẵn
  groups.forEach((g) => {
    const want = q.get(g.id);
    if (want && g.values.some((v) => v.id === want)) state.values[g.id] = want;
    else if (g.values.length === 1) state.values[g.id] = g.values[0].id;
  });
  const valueOf = (g) => g.values.find((v) => v.id === state.values[g.id]) || null;
  // Nhóm bị bỏ qua: lựa chọn đang chọn có `skip` (VD Combo 6 em: không chọn màu)
  const skipped = () => new Set(groups.flatMap((g) => valueOf(g)?.skip || []));
  const active = () => {
    const skip = skipped();
    return groups.filter((g) => !skip.has(g.id));
  };
  const missing = () => active().filter((g) => !valueOf(g));
  const picks = () => active().map((g) => ({ g, v: valueOf(g) })).filter(({ v }) => v);
  const own = () => picks().map(({ v }) => v).find((v) => Number(v.price) > 0) || null;
  const unitPrice = () => Number(own()?.price || p.price) || 0;
  // Nhóm có lựa chọn giá riêng mà chưa chọn: chưa biết giá đúng
  const priceGroups = () => active().filter((g) => !valueOf(g) && g.values.some((v) => Number(v.price) > 0));

  const box = $('[data-options]');
  const buyBox = $('[data-buy-box]');
  const chip = (g, v) => {
    const dot = HEX_RE.test(v.hex || '') ? `<span class="opt-chip__dot" style="background: ${v.hex}" aria-hidden="true"></span>` : '';
    const pic = !dot && v.image?.thumb
      ? `<img class="opt-chip__img" src="${esc(v.image.thumb)}" alt="" width="40" height="40" loading="lazy" decoding="async" style="object-position: ${focusOf(v.image)}">`
      : '';
    return `
      <button type="button" class="opt-chip${dot || pic ? '' : ' opt-chip--text'}" data-group="${esc(g.id)}" data-value="${esc(v.id)}" aria-pressed="false">
        ${dot}${pic}<span class="opt-chip__name">${esc(v.name)}</span>${Number(v.price) > 0 ? `<span class="opt-chip__price">${fmtPrice(v.price)}</span>` : ''}
      </button>`;
  };
  box.innerHTML = groups.map((g) => `
    <div class="opt-group" role="group" aria-labelledby="og-${esc(g.id)}" aria-describedby="og-${esc(g.id)}-err" data-opt-group="${esc(g.id)}">
      <p class="opt-group__head"><span class="opt-group__label" id="og-${esc(g.id)}">${esc(g.name)}</span><span class="opt-group__value" data-group-value></span></p>
      <div class="opt-chips">${g.values.map((v) => chip(g, v)).join('')}</div>
      <p class="opt-group__hint" data-group-hint hidden></p>
      <p class="opt-group__error" id="og-${esc(g.id)}-err" data-group-error></p>
    </div>`).join('');
  box.hidden = !groups.length;
  const groupEl = (g) => $$('[data-opt-group]', box).find((el) => el.dataset.optGroup === g.id);

  function render() {
    const skip = skipped();
    groups.forEach((g) => {
      const el = groupEl(g);
      const v = valueOf(g);
      el.hidden = skip.has(g.id);
      $('[data-group-value]', el).textContent = v ? v.name : '';
      const hint = $('[data-group-hint]', el);
      hint.textContent = v?.hint || '';
      hint.hidden = !v?.hint;
      if (v) $('[data-group-error]', el).textContent = '';
      $$('[data-value]', el).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.value === state.values[g.id])));
    });
    const unknown = priceGroups();
    const unit = unitPrice();
    $('[data-price]').textContent = unknown.length ? priceRange(p.prices) || fmtPrice(0) : fmtPrice(unit);
    $('[data-price-note]').textContent = unknown.length
      ? `Giá theo ${unknown.map((g) => g.name.toLowerCase()).join(', ')} bạn chọn`
      : state.qty > 1 && unit ? `${state.qty} sản phẩm: ${fmtPrice(unit * state.qty)}` : '';
    $('[data-sticky-price]').textContent = unknown.length ? priceRange(p.prices) : fmtPrice(unit * state.qty);
    $('[data-qty-val]', buyBox).textContent = state.qty;
    $('[data-qty="-1"]', buyBox).disabled = state.qty <= 1;
    $('[data-qty="1"]', buyBox).disabled = state.qty >= MAX_QTY;
  }

  /** Link của trang ghi lựa chọn đang chọn: tải lại, gửi link cho người khác vẫn đúng lựa chọn. */
  function syncUrl() {
    const url = new URL(location.href);
    const skip = skipped();
    groups.forEach((g) => {
      if (state.values[g.id] && !skip.has(g.id) && g.values.length > 1 && g.id !== 'sp') url.searchParams.set(g.id, state.values[g.id]);
      else url.searchParams.delete(g.id);
    });
    history.replaceState(null, '', url);
  }

  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-value]');
    const g = b && groups.find((x) => x.id === b.dataset.group);
    if (!g) return;
    state.values[g.id] = b.dataset.value;
    const v = valueOf(g);
    if (v?.image?.src) gallery.show(v.image);
    render();
    syncUrl();
  });
  buyBox.addEventListener('click', (e) => {
    const b = e.target.closest('[data-qty]');
    if (!b) return;
    state.qty = Math.min(MAX_QTY, Math.max(1, state.qty + Number(b.dataset.qty)));
    render();
  });

  const order = initOrder(data, p, {
    picks,
    unitPrice,
    qty: () => state.qty,
    image: () => picks().map(({ v }) => v.image).find((m) => m?.src) || coverOf(p.media),
  });
  // Đặt hàng: chưa chọn đủ thì báo ngay ở nhóm còn thiếu, như trên sàn
  $$('[data-order-open]').forEach((b) => b.addEventListener('click', () => {
    const miss = missing();
    if (!miss.length) {
      order.open(b);
      return;
    }
    miss.forEach((g) => { $('[data-group-error]', groupEl(g)).textContent = `Vui lòng chọn ${g.name.toLowerCase()}.`; });
    const first = groupEl(miss[0]);
    first.scrollIntoView({ block: 'center', behavior: reduceMotion() ? 'auto' : 'smooth' });
    $('[data-value]', first).focus({ preventScroll: true });
  }));

  // Lựa chọn có sẵn trong link: hiện ảnh của lựa chọn đầu tiên có ảnh
  const first = groups.map(valueOf).find((v) => v?.image?.src);
  if (first) gallery.show(first.image);
  render();
  initSticky();
}

/* ---------- Khung đặt hàng ---------- */
/** cart: { picks(), unitPrice(), qty(), image() } của sản phẩm đang chọn. Trả { open(nút vừa bấm) }. */
function initOrder(data, p, cart) {
  const drawer = $('[data-order-drawer]');
  const overlay = $('[data-order-overlay]');
  const form = $('[data-order-form]', drawer);
  const result = $('[data-order-result]', drawer);
  const { name, phone, address, note } = form.elements;
  let code = ''; // giữ mã cũ khi khách phải bấm gửi lại, để shop nhận ra dòng gửi trùng
  let opener = null;
  // Nơi nhận: phí ship cộng vào tổng đơn (null khi products.json chưa có phí ship)
  const ship = shipPicker($('[data-ship]', form), shipZones(data.print3d), 'o', () => fillTotals());

  const checks = {
    name: () => fieldError(name, name.value.trim() ? '' : 'Vui lòng nhập họ và tên.'),
    phone: () => fieldError(phone, PHONE_RE.test(normalizePhone(phone.value)) ? '' : 'Số điện thoại chưa đúng (VD: 0912 345 678).'),
    address: () => fieldError(address, address.value.trim().length >= 10 ? '' : 'Vui lòng nhập địa chỉ đầy đủ (số nhà, đường, phường/xã, tỉnh/thành).'),
  };
  [name, phone, address].forEach((el) => el.addEventListener('blur', () => el.value && checks[el.name]()));

  /** Tiền của đơn: tiền hàng, phí ship theo nơi nhận (0 khi chưa chọn), tổng. Chưa có giá thì tổng là "Liên hệ". */
  function money() {
    const price = cart.unitPrice();
    const qty = cart.qty();
    const zone = ship?.zone() || null;
    const goods = price * qty;
    return { price, qty, zone, goods, total: price ? goods + (zone?.fee || 0) : 0 };
  }

  function fillTotals() {
    const m = money();
    $('[data-order-price]', form).textContent = fmtPrice(m.price);
    $('[data-order-qty]', form).textContent = String(m.qty);
    $('[data-order-subtotal]', form).textContent = fmtPrice(m.goods);
    $('[data-subtotal-row]', form).hidden = !ship;
    $('[data-ship-row]', form).hidden = !ship;
    if (ship) $('[data-ship-fee]', form).textContent = shipLine(m.zone);
    $('[data-order-total]', form).textContent = fmtPrice(m.total);
  }

  function fill() {
    const picks = cart.picks();
    const img = cart.image();
    // Gợi ý của lựa chọn (VD combo: ghi 6 em đã chọn vào ô ghi chú; mẫu không có móc khóa)
    const hints = picks.map(({ v }) => v.hint).filter(Boolean);
    $('[data-order-item]', form).innerHTML = `
      ${img ? `<img class="order-item__img" src="${esc(img.thumb || img.src_small || img.src)}" alt="" width="72" height="72" style="object-position: ${focusOf(img)}">` : ''}
      <div class="order-item__text">
        <p class="order-item__name">${esc(p.name)}</p>
        ${picks.length ? `<p class="order-item__opts">${picks.map(({ g, v }) => `${esc(g.name)}: ${esc(v.name)}`).join(' · ')}</p>` : ''}
        ${hints.map((h) => `<p class="order-item__hint">${icon('info')}<span>${esc(h)}</span></p>`).join('')}
      </div>`;
    fillTotals();
  }

  function open(from) {
    opener = from || document.activeElement;
    if (!result.hidden) {
      // Đơn trước đã gửi xong: đơn mới, mã mới; giữ người nhận để đặt tiếp cho nhanh
      code = '';
      note.value = '';
      result.hidden = true;
      form.hidden = false;
    }
    fill();
    overlay.hidden = false;
    requestAnimationFrame(() => {
      overlay.classList.add('is-open');
      drawer.classList.add('is-open');
      $('[data-order-close]', drawer).focus();
    });
    document.documentElement.style.overflow = 'hidden';
  }

  function close() {
    overlay.classList.remove('is-open');
    drawer.classList.remove('is-open');
    setTimeout(() => { overlay.hidden = true; }, 250);
    document.documentElement.style.overflow = '';
    opener?.focus?.();
  }
  overlay.addEventListener('click', close);
  $('[data-order-close]', drawer).addEventListener('click', close);
  drawer.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close();
    else trapFocus(drawer, e);
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const ok = [checks.name(), checks.phone(), checks.address(), ship ? ship.check() : true];
    if (ok.includes(false)) {
      form.querySelector('[aria-invalid="true"]')?.focus();
      return;
    }
    if (!code) code = orderCode('IN');
    const picks = cart.picks();
    const { price, qty, zone, goods, total } = money();
    const order = {
      name: name.value.trim(),
      phone: normalizePhone(phone.value),
      address: address.value.trim(),
      note: note.value.trim(),
    };

    const saved = await sendToShop({
      site: data.site,
      payload: {
        type: 'in-3d',
        kind: 'san-pham',
        code,
        ...order,
        // Script kiểm tra lựa chọn, tính lại giá theo các id trong products.json; tên (và giá riêng của lựa chọn) gửi kèm
        // để vẫn lưu được khi script chưa đọc được products.json
        product: {
          id: p.id,
          name: p.name,
          options: picks.map(({ g, v }) => ({
            group_id: g.id, group: g.name, value_id: v.id, value: v.name, ...(Number(v.price) > 0 ? { price: Number(v.price) } : {}),
          })),
        },
        qty,
        price,
        total: goods, // tiền hàng; phí ship gửi riêng, script cộng vào Tiền thu người nhận
        ...shipPayload(zone),
        created_at: new Date().toISOString(),
      },
      message: [
        `ĐƠN ${upper(p.name)} – SMARTCARTECH – #${code}`,
        ...picks.map(({ g, v }) => `${g.name}: ${v.name}`),
        `Số lượng: ${qty}${price ? ` × ${fmtPrice(price)} = ${fmtPrice(goods)}` : ''}`,
        ...shipLines(zone, price ? total : 0),
        '----------------',
        `Người nhận: ${order.name}`,
        `SĐT: ${order.phone}`,
        `Địa chỉ: ${order.address.replace(/\s*\n\s*/g, ', ')}`,
        order.note ? `Ghi chú: ${order.note}` : '',
      ].filter(Boolean).join('\n'),
      button: $('[data-submit]', form),
      busyLabel: 'Đang gửi đơn…',
      errorEl: $('[data-send-error]', form),
    });
    if (!saved) return;

    form.hidden = true;
    result.hidden = false;
    renderSendResult(result, {
      site: data.site,
      title: 'Đã gửi đơn',
      code,
      text: `Shop sẽ gọi hoặc nhắn Zalo tới số ${order.phone} để xác nhận đơn trước khi giao.`,
      details: [
        ['Sản phẩm', p.name],
        ...picks.map(({ g, v }) => [g.name, v.name]),
        ['Số lượng', String(qty)],
        [zone ? 'Tiền hàng' : 'Tạm tính', fmtPrice(goods)],
        ...shipDetails(zone, price ? total : 0),
        ['Người nhận', order.name],
        ['Địa chỉ', order.address],
        ['Ghi chú', order.note],
      ],
      zaloHint: 'Cần sửa đơn?',
      resetLabel: 'Đặt thêm',
      onReset: close,
    });
    result.focus();
  });

  return { open };
}

/* ---------- Điện thoại: thanh Đặt hàng ở cuối màn hình khi nút Đặt hàng ở trên đã cuộn khỏi màn hình ---------- */
function initSticky() {
  const sticky = $('[data-sticky]');
  const mq = window.matchMedia('(max-width: 767.98px)');
  let buyBoxVisible = true;
  const update = () => {
    const show = mq.matches && !buyBoxVisible;
    sticky.classList.toggle('is-visible', show);
    sticky.inert = !show;
    document.documentElement.style.setProperty('--sticky-h', show ? `${sticky.offsetHeight}px` : '0px');
  };
  new IntersectionObserver(([entry]) => {
    buyBoxVisible = entry.isIntersecting;
    update();
  }).observe($('[data-buy-box]'));
  mq.addEventListener('change', update);
}

/* ---------- Bảng tên, giá đỡ: thiết kế ngay bên dưới ---------- */
function initMakerProduct(data, p) {
  $('[data-order-row]').hidden = true;
  ['[data-sticky]', '[data-order-drawer]', '[data-order-overlay]'].forEach((sel) => $(sel)?.remove());
  const ready = initMaker(data, p.maker);
  $('[data-design-link]').hidden = !ready;
  $('[data-perk-confirm]').textContent = 'Shop gửi ảnh xem trước qua Zalo để bạn duyệt rồi mới in';
  $('[data-price]').textContent = priceRange(p.prices) || fmtPrice(0);
  // Bảng tên: giá theo kiểu bảng
  const layouts = p.maker === 'nameplate' ? (data.print3d.nameplate?.layouts || []).filter((l) => Number(l.price) > 0) : [];
  $('[data-price-note]').textContent = layouts.length > 1 ? layouts.map((l) => `${l.name}: ${fmtPrice(l.price)}`).join(' · ') : '';
}

/* ---------- Mô tả, thông số ---------- */
function renderDesc(p) {
  const intro = $('[data-intro]');
  intro.textContent = p.intro || '';
  intro.hidden = !p.intro;
  const details = (p.details || []).filter((d) => d && d.title && (d.items || []).length);
  $('[data-details]').innerHTML = details.map((d) => `
    <div class="print-desc__group">
      <h3 class="print-desc__h3">${esc(d.title)}</h3>
      <ul class="print-desc__list">${d.items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
    </div>`).join('');
  const specs = (p.specs || []).filter((s) => s && s.label && s.value);
  $('[data-specs]').innerHTML = specs.map((s) => `<div><dt>${esc(s.label)}</dt><dd>${esc(s.value)}</dd></div>`).join('');
  $('[data-specs-card]').hidden = !specs.length;
  $('[data-desc]').hidden = !p.intro && !details.length && !specs.length;
}

/* ---------- Sản phẩm khác: các sản phẩm đứng sau trong danh sách, tối đa 6 ---------- */
function renderMore(list, p) {
  const i = list.indexOf(p);
  const others = [...list.slice(i + 1), ...list.slice(0, i)].slice(0, 6);
  $('[data-more-list]').innerHTML = others.map((x) => productCard(x)).join('');
  $('[data-more]').hidden = !others.length;
}

boot((data) => {
  const list = printProducts(data.print3d);
  const p = list.find((x) => x.id === params().get('sp'));
  if (!p) {
    notFound(list);
    return;
  }
  $('[data-product]').hidden = false;
  renderHead(data, p);
  const gallery = initGallery(p);
  if (p.maker) {
    initMakerProduct(data, p);
  } else {
    $$('[data-maker]').forEach((s) => s.remove()); // phần thiết kế chỉ dành cho bảng tên, giá đỡ
    initBuy(data, p, gallery);
  }
  renderDesc(p);
  renderMore(list, p);
});
