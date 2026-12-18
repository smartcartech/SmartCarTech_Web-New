/* SmartCarTech — Trang In 3D (in-3d.html): tổng quan các sản phẩm in 3D
   - Lưới thẻ sản phẩm như trang danh sách trên sàn (products.json → print3d.products). Bấm vào thẻ mở trang chi tiết
     san-pham-in-3d.html?sp=<id> (assets/js/print3d-product.js) để xem ảnh, video, chọn mẫu, màu và đặt hàng.
   - Ô tìm trên lưới: gõ tới đâu lọc thẻ tới đó, có dấu hay không dấu đều được.
   - Hình động máy in 3D ở đầu trang: assets/js/print-anim.js (core.js tự tải).
   - In theo file: form báo giá; file, ảnh trên máy khách gửi qua Zalo kèm mã yêu cầu.
   - Cách đặt in, hỏi đáp.
   Đơn, yêu cầu lưu vào trang tính "In 3D" (google-apps-script.gs, type "in-3d"); giỏ hàng bộ xe không dùng ở đây.
*/
import {
  boot, $, esc, icon, setMeta, setJsonLd, renderAccordion, SITE_URL,
  sendToShop, renderSendResult, fieldError, normalizePhone, PHONE_RE, orderCode,
} from './core.js';
import { printProducts, productCard, productUrl } from './print3d-shop.js';

// Link cũ in-3d.html#bang-ten, #gia-do: phần thiết kế bảng tên, giá đỡ nay ở trang chi tiết của sản phẩm đó
const MOVED = { 'bang-ten': 'nameplate', 'gia-do': 'stand' };

/* ---------- Ô tìm sản phẩm ---------- */
const TONES = /[\u0300\u0301\u0303\u0309\u0323]/g; // dấu huyền, sắc, ngã, hỏi, nặng
/**
 * Một từ, ba cách so: `bare` bỏ hết dấu ("đèn" → "den"); `letters` còn â ê ô ơ ư ă đ, bỏ dấu thanh; `tone` dấu thanh.
 * Tách dấu thanh riêng để "khoá" và "khóa" (đặt dấu khác chỗ) vẫn là một từ.
 */
function wordInfo(w) {
  const d = w.normalize('NFD');
  return {
    tone: (d.match(TONES) || [''])[0],
    letters: d.replace(TONES, '').normalize('NFC'),
    bare: d.replace(/\p{M}/gu, '').replace(/đ/g, 'd'),
  };
}
const wordsOf = (s) => [...new Set(String(s ?? '').toLocaleLowerCase('vi').normalize('NFC').split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean))].map(wordInfo);

/**
 * Từ khoá t có khớp từ w: gõ không dấu thì so không dấu ("moc khoa" ra "móc khóa"); gõ có dấu thì so cả dấu ("đèn" không
 * ra màu "đen"). `whole`: trùng nguyên từ; không thì chỉ cần w bắt đầu bằng t ("cli" → clicker).
 */
function fits(t, w, whole) {
  const same = (a, b) => (whole ? a === b : a.startsWith(b));
  return same(w.bare, t.bare) && (!t.tone || t.tone === w.tone) && (t.letters === t.bare || same(w.letters, t.letters));
}

/** Các từ để tìm một sản phẩm: tên, mô tả ngắn, nhãn, giới thiệu, thông số, các lựa chọn (màu, mẫu…), tiêu đề Google. */
function searchWords(p) {
  const opts = (p.options || []).flatMap((g) => [g?.name, ...(g?.values || []).map((v) => v?.name)]);
  const specs = (p.specs || []).map((x) => x?.value);
  return wordsOf([p.name, p.summary, p.badge, p.intro, p.seo?.title, p.seo?.description, ...opts, ...specs].join(' '));
}

/**
 * Thẻ nào khớp từ khoá: phải có đủ mọi từ đã gõ. Từ đã gõ trùng nguyên một từ của sản phẩm nào đó thì chỉ lấy các sản
 * phẩm có nguyên từ đó: gõ "ma" ra ma cute, không ra mọi sản phẩm có chữ "màu".
 */
function matchCards(query, items) {
  const tokens = wordsOf(query);
  const whole = tokens.map((t) => items.some((it) => it.words.some((w) => fits(t, w, true))));
  return items.map((it) => tokens.every((t, i) => it.words.some((w) => fits(t, w, true) || (!whole[i] && fits(t, w, false)))));
}

/** Gõ tới đâu lọc tới đó; không khớp thẻ nào thì gợi ý gửi yêu cầu in theo file. Địa chỉ trang không đổi. */
function initSearch(items) {
  const form = $('[data-shop-search]');
  if (!form) return;
  const input = $('input', form);
  const clear = $('[data-search-clear]', form);
  const status = $('[data-search-status]');
  const empty = $('[data-search-empty]');

  function apply() {
    const q = input.value.trim().replace(/\s+/g, ' ');
    const hits = matchCards(q, items);
    items.forEach((it, i) => { it.li.hidden = !hits[i]; });
    const n = hits.filter(Boolean).length;
    clear.hidden = !input.value;
    empty.hidden = !q || n > 0;
    $('[data-search-term]', empty).textContent = q;
    status.textContent = !q ? '' : n ? `${n} kết quả cho “${q}”` : `Không có sản phẩm nào khớp “${q}”`;
    status.classList.toggle('sr-only', !q || !n); // không khớp: khung gợi ý bên dưới đã ghi rõ
  }
  function reset() {
    input.value = '';
    apply();
    input.focus();
  }

  input.addEventListener('input', apply);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && input.value) {
      e.preventDefault();
      e.stopPropagation();
      reset();
    }
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    apply();
    input.blur(); // điện thoại: gõ xong bấm Tìm thì ẩn bàn phím để xem kết quả
  });
  clear.addEventListener('click', reset);
  $('[data-search-reset]', empty).addEventListener('click', reset);
  if (input.value) apply(); // trình duyệt giữ lại chữ đã gõ khi quay lại trang
}

/* ---------- Lưới sản phẩm ---------- */
function initProducts(p3, list) {
  const cards = list.map((p) => productCard(p));
  // Thẻ cuối: in theo file của khách, tới form báo giá bên dưới
  const custom = p3.custom;
  if (custom?.name) {
    cards.push(productCard({ name: custom.name, summary: custom.summary }, { href: '#in-theo-file', cta: 'Gửi yêu cầu báo giá', photo: custom.photo }));
  }
  $('[data-print-products]').innerHTML = cards.join('');
  $('#san-pham').hidden = !cards.length;
  const lis = [...$('[data-print-products]').children];
  const items = list.map((p, i) => ({ li: lis[i], words: searchWords(p) }));
  if (custom?.name) {
    const words = [custom.name, custom.summary, ...(custom.materials || []), 'in theo yêu cầu, file 3D, ảnh mẫu, báo giá'];
    items.push({ li: lis[list.length], words: wordsOf(words.join(' ')) });
  }
  initSearch(items);
  setJsonLd('ld-print-list', {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    itemListElement: list.map((p, i) => ({ '@type': 'ListItem', position: i + 1, name: p.name, url: `${SITE_URL}/${productUrl(p.id)}` })),
  });
}

/* ---------- In theo file: form báo giá ---------- */
/** "drive.google.com/…" → "https://drive.google.com/…" (khách hay dán link thiếu https://). */
function fixLink(value) {
  const s = String(value || '').trim();
  return s && !/^[a-z][a-z\d+.-]*:/i.test(s) && /^[^\s/]+\.[^\s/]+/.test(s) ? `https://${s}` : s;
}

function initQuote(data) {
  const custom = data.print3d.custom || {};
  const form = $('[data-quote-form]');
  const result = $('[data-quote-result]');
  $('[data-quote-specs]').innerHTML = (custom.specs || []).map((s) => `
    <div><dt>${esc(s.label)}</dt><dd>${esc(s.value)}</dd></div>`).join('');
  $('[data-quote-materials]', form).insertAdjacentHTML('beforeend',
    (custom.materials || []).map((m) => `<option>${esc(m)}</option>`).join(''));

  const { name, phone, message, link, qty, material, color, rights } = form.elements;
  const checks = {
    name: () => fieldError(name, name.value.trim() ? '' : 'Vui lòng nhập họ và tên.'),
    phone: () => fieldError(phone, PHONE_RE.test(normalizePhone(phone.value)) ? '' : 'Số điện thoại chưa đúng (VD: 0912 345 678).'),
    message: () => fieldError(message, message.value.trim() ? '' : 'Vui lòng mô tả món bạn cần in.'),
    link: () => {
      link.value = fixLink(link.value);
      const ok = !link.value || /^https?:\/\/[^\s/]+\.\S+$/i.test(link.value);
      return fieldError(link, ok ? '' : 'Link chưa đúng (VD: https://drive.google.com/…).');
    },
    qty: () => {
      const n = Number(qty.value);
      const ok = !qty.validity.badInput && (qty.value === '' || (Number.isInteger(n) && n >= 1 && n <= 1000));
      return fieldError(qty, ok ? '' : 'Số lượng từ 1 đến 1000.');
    },
    rights: () => fieldError(rights, rights.checked ? '' : 'Vui lòng xác nhận bạn được phép dùng file, mẫu này để in.'),
  };
  ['name', 'phone', 'message', 'link', 'qty'].forEach((key) => {
    form.elements[key].addEventListener('blur', () => form.elements[key].value && checks[key]());
  });
  rights.addEventListener('change', checks.rights);

  let code = '';
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const valid = Object.values(checks).map((check) => check());
    if (valid.includes(false)) {
      form.querySelector('[aria-invalid="true"]')?.focus();
      return;
    }
    if (!code) code = orderCode('IN');
    const req = {
      name: name.value.trim(),
      phone: normalizePhone(phone.value),
      message: message.value.trim(),
      link: link.value.trim(),
      qty: qty.value ? Number(qty.value) : '',
      material: material.value,
      color: color.value.trim(),
    };

    const saved = await sendToShop({
      site: data.site,
      payload: { type: 'in-3d', kind: 'theo-file', code, ...req, rights: true, created_at: new Date().toISOString() },
      message: [
        `YÊU CẦU IN 3D – SMARTCARTECH – #${code}`,
        `Họ tên: ${req.name}`,
        `SĐT/Zalo: ${req.phone}`,
        `Cần in: ${req.message}`,
        req.link ? `File: ${req.link}` : '',
        req.qty ? `Số lượng: ${req.qty}` : '',
        `Vật liệu: ${req.material || 'shop tư vấn'}`,
        req.color ? `Màu: ${req.color}` : '',
      ].filter(Boolean).join('\n'),
      button: $('[data-submit]', form),
      busyLabel: 'Đang gửi…',
      errorEl: $('[data-send-error]', form),
    });
    if (!saved) return;

    form.hidden = true;
    result.hidden = false;
    renderSendResult(result, {
      site: data.site,
      title: 'Đã gửi yêu cầu báo giá',
      code,
      text: `Shop sẽ gọi hoặc nhắn Zalo tới số ${req.phone} để báo giá.`,
      details: [
        ['Cần in', req.message],
        ['File', req.link],
        ['Số lượng', req.qty ? String(req.qty) : ''],
        ['Vật liệu', req.material || 'Shop tư vấn'],
        ['Màu', req.color],
      ],
      zaloHint: `Có file hoặc ảnh mẫu trên máy? Gửi kèm mã #${code}:`,
      resetLabel: 'Gửi yêu cầu khác',
      onReset: () => {
        code = '';
        form.reset();
        result.hidden = true;
        form.hidden = false;
        name.focus();
      },
    });
    result.focus();
  });
}

/* ---------- Các bước đặt in ---------- */
function initSteps(p3) {
  const steps = p3.steps || [];
  $('#cach-dat').hidden = !steps.length;
  $('[data-print-steps]').innerHTML = steps.map((s, i) => `
    <li class="step">
      <div class="step__head">
        <span class="step__num" aria-hidden="true">${String(i + 1).padStart(2, '0')}</span>
        <span class="icon-ring">${icon(esc(s.icon || 'check'))}</span>
      </div>
      <h3 class="step__title"><span class="sr-only">Bước ${i + 1}: </span>${esc(s.title)}</h3>
      <p class="step__text">${esc(s.text)}</p>
    </li>`).join('');
}

boot((data) => {
  const p3 = data.print3d;
  if (!p3) {
    $('#san-pham').hidden = true;
    return;
  }
  const list = printProducts(p3);
  // Link cũ: mở trang chi tiết của bảng tên, giá đỡ (cả khi đang ở trang này mà mở link cũ: chỉ đổi #)
  const goMoved = () => {
    const moved = list.find((p) => p.maker && p.maker === MOVED[location.hash.slice(1)]);
    if (moved) location.replace(`${productUrl(moved.id)}#thiet-ke`);
    return Boolean(moved);
  };
  if (goMoved()) return;
  window.addEventListener('hashchange', goMoved);
  if (p3.seo) setMeta(p3.seo);
  initProducts(p3, list);
  initQuote(data);
  initSteps(p3);
  const faq = p3.faq || [];
  $('#hoi-dap').hidden = !faq.length;
  if (faq.length) renderAccordion($('[data-faq]'), faq);
});
