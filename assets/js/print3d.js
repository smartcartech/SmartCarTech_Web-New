/* SmartCarTech — Trang In 3D (in-3d.html): tổng quan các sản phẩm in 3D
   - Lưới thẻ sản phẩm như trang danh sách trên sàn (products.json → print3d.products). Bấm vào thẻ mở trang chi tiết
     san-pham-in-3d.html?sp=<id> (assets/js/print3d-product.js) để xem ảnh, video, chọn mẫu, màu và đặt hàng.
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
