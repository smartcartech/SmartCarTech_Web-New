/* SmartCarTech — Sản phẩm In 3D dùng chung cho trang tổng quan (in-3d.html) và trang chi tiết (san-pham-in-3d.html):
   danh sách sản phẩm, thẻ sản phẩm, giá.
   Dữ liệu: products.json → print3d.products, theo đúng thứ tự trong file. Sản phẩm có `maker` ("nameplate", "stand") là
   bảng tên, giá đỡ khách tự thiết kế: tên, mô tả ngắn, ảnh, giá lấy từ print3d.nameplate, print3d.stand.
*/
import { esc, icon, fmtPrice } from './core.js';

export const FOCUS_RE = /^\d{1,3}% \d{1,3}%$/;
export const HEX_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
export const MAX_QTY = 99;

/** Trang chi tiết của một sản phẩm. */
export const productUrl = (id) => `san-pham-in-3d.html?sp=${encodeURIComponent(id)}`;

/** Điểm giữ lại khi ảnh bị cắt cho vừa khung (object-position), VD "50% 70%". */
export const focusOf = (m) => (m && FOCUS_RE.test(m.focus || '') ? m.focus : '50% 50%');

/** Ảnh bìa: ảnh đầu tiên không phải video. */
export const coverOf = (media) => (media || []).find((m) => m && m.src && !m.video) || null;

// Bảng tên, giá đỡ: phần lấy từ cấu hình của phần thiết kế
const MAKERS = {
  nameplate: (cfg) => ({ name: cfg.name, summary: cfg.summary, media: cfg.media, prices: (cfg.layouts || []).map((l) => l.price) }),
  stand: (cfg) => ({ name: cfg.name, summary: cfg.summary, media: cfg.media, prices: [cfg.price] }),
};

/**
 * Sản phẩm đang bán: như trong products.json, thêm `prices` (mọi mức giá có thể có, VD giá lẻ và giá combo). Sản phẩm
 * thiếu tên hay thiếu phần cấu hình (bảng tên, giá đỡ) thì bỏ qua.
 */
export function printProducts(p3) {
  return (p3?.products || []).map((p) => {
    if (!p || !p.id) return null;
    if (p.maker) {
      const cfg = p3[p.maker];
      return MAKERS[p.maker] && cfg ? { ...p, ...MAKERS[p.maker](cfg) } : null;
    }
    const own = (p.options || []).flatMap((g) => (g?.values || []).map((v) => v?.price));
    return { ...p, prices: [p.price, ...own] };
  }).filter((p) => p && p.name);
}

const known = (prices) => (prices || []).map(Number).filter((n) => Number.isFinite(n) && n > 0);

/** Giá trên thẻ sản phẩm: "25.000 ₫"; nhiều mức giá thì "Từ 25.000 ₫"; chưa có giá thì "". */
export function priceFrom(prices) {
  const list = known(prices);
  if (!list.length) return '';
  return `${new Set(list).size > 1 ? 'Từ ' : ''}${fmtPrice(Math.min(...list))}`;
}

/** Giá ở trang chi tiết khi chưa chọn đủ: "25.000 ₫ – 125.000 ₫" như trên sàn; một mức giá thì chỉ số đó. */
export function priceRange(prices) {
  const list = known(prices);
  if (!list.length) return '';
  const lo = Math.min(...list);
  const hi = Math.max(...list);
  return lo === hi ? fmtPrice(lo) : `${fmtPrice(lo)} – ${fmtPrice(hi)}`;
}

/** Ảnh nhỏ cho thẻ, lưới: srcset 324w/640w khi có đủ bản thu nhỏ. */
export function cardImg(m, sizes) {
  if (!m) return '';
  const srcset = m.thumb && m.src_small ? ` srcset="${esc(m.thumb)} 324w, ${esc(m.src_small)} 640w" sizes="${sizes}"` : '';
  return `<img src="${esc(m.src_small || m.src)}"${srcset} alt="" width="${Number(m.width) || 640}" height="${Number(m.height) || 640}"
    loading="lazy" decoding="async" style="object-position: ${focusOf(m)}">`;
}

const CARD_SIZES = '(min-width: 768px) 31vw, 46vw';

/**
 * Thẻ một sản phẩm trong lưới (như trang danh sách trên sàn): ảnh vuông, nhãn, tên, mô tả ngắn, giá. `href`, `cta`, `photo`:
 * dùng cho thẻ không phải sản phẩm (VD In theo file). `level`: thẻ tiêu đề trong thẻ (h2, h3).
 */
export function productCard(p, { href = productUrl(p.id), cta = p.maker ? 'Thiết kế' : 'Xem chi tiết', photo = coverOf(p.media), level = 'h3' } = {}) {
  const price = p.prices ? priceFrom(p.prices) : '';
  const video = (p.media || []).some((m) => m && m.video);
  return `
    <li class="shop-card">
      <a class="shop-card__link" href="${esc(href)}">
        <span class="shop-card__media">
          ${cardImg(photo, CARD_SIZES)}
          ${p.badge ? `<span class="badge print-badge shop-card__badge">${esc(p.badge)}</span>` : ''}
          ${video ? `<span class="shop-card__video" title="Có video">${icon('play')}<span class="sr-only">Có video</span></span>` : ''}
        </span>
        <span class="shop-card__body">
          <${level} class="shop-card__title">${esc(p.name)}</${level}>
          ${p.summary ? `<span class="shop-card__text">${esc(p.summary)}</span>` : ''}
          <span class="shop-card__foot">
            ${price ? `<span class="price shop-card__price">${esc(price)}</span>` : ''}
            <span class="shop-card__cta">${esc(cta)} ${icon('chevron-right')}</span>
          </span>
        </span>
      </a>
    </li>`;
}
