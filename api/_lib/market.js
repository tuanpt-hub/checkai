/**
 * Phạm vi khu vực kiểm tra (thị trường) cho các lượt hỏi AI.
 * - Không có khu vực: mặc định Việt Nam.
 * - Có khu vực: câu lệnh hệ thống yêu cầu AI chỉ xét trong khu vực đó (áp dụng cho mọi AI),
 *   và vị trí tìm kiếm web được đặt theo khu vực với các AI có tham số vị trí (ChatGPT, Claude).
 * Khu vực gồm nhiều quốc gia hoặc không nhận ra (Đông Nam Á, toàn cầu…): không gửi vị trí, chỉ giữ câu lệnh phạm vi.
 */
export const DEFAULT_MARKET = 'Việt Nam';

const norm = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[đĐ]/g, 'd')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// Thành phố Việt Nam hay gặp → vị trí tìm kiếm chi tiết hơn
const VN_CITIES = [
  [/\b(tp ?hcm|tphcm|hcmc|ho chi minh|sai gon|saigon)\b/, 'Ho Chi Minh City'],
  [/\b(ha noi|hanoi)\b/, 'Hanoi'],
  [/\b(da nang|danang)\b/, 'Da Nang'],
  [/\b(hai phong|haiphong)\b/, 'Hai Phong'],
  [/\b(can tho|cantho)\b/, 'Can Tho'],
];
// Mẫu nhận diện quốc gia (trên chuỗi đã bỏ dấu). Tránh từ dễ trùng nghĩa: "mỹ phẩm", "pháp lý", "lào động"…
const COUNTRIES = [
  ['VN', /\b(viet nam|vietnam|vn)\b/, 'Hanoi', 'Asia/Ho_Chi_Minh'],
  ['SG', /\b(singapore|xin ga po|singapo)\b/, 'Singapore', 'Asia/Singapore'],
  ['TH', /\b(thai lan|thailand)\b/, 'Bangkok', 'Asia/Bangkok'],
  ['MY', /\b(malaysia|ma lai xi a|malaixia)\b/, 'Kuala Lumpur', 'Asia/Kuala_Lumpur'],
  ['ID', /\b(indonesia|in do ne xi a|indonexia)\b/, 'Jakarta', 'Asia/Jakarta'],
  ['PH', /\b(philippines|philippin|phi lip pin|philipin)\b/, 'Manila', 'Asia/Manila'],
  ['KH', /\b(campuchia|cambodia|cam pu chia)\b/, 'Phnom Penh', 'Asia/Phnom_Penh'],
  ['LA', /\b(laos|nuoc lao|cong hoa dan chu nhan dan lao)\b|^lao$/, 'Vientiane', 'Asia/Vientiane'],
  ['MM', /\b(myanmar|mi an ma)\b/, 'Yangon', 'Asia/Yangon'],
  ['JP', /\b(nhat ban|japan)\b/, 'Tokyo', 'Asia/Tokyo'],
  ['KR', /\b(han quoc|korea|south korea)\b/, 'Seoul', 'Asia/Seoul'],
  ['CN', /\b(trung quoc|china)\b/, 'Shanghai', 'Asia/Shanghai'],
  ['TW', /\b(dai loan|taiwan)\b/, 'Taipei', 'Asia/Taipei'],
  ['HK', /\b(hong kong|hongkong)\b/, 'Hong Kong', 'Asia/Hong_Kong'],
  ['IN', /\b(an do|india)\b/, 'New Delhi', 'Asia/Kolkata'],
  ['AU', /\b(australia|nuoc uc)\b|^uc$/, 'Sydney', 'Australia/Sydney'],
  ['US', /\b(hoa ky|usa|united states|nuoc my)\b|\bmy\b(?! (pham|thuat|nghe|tho|hoc|vi|le|duc|quan|man))/, 'New York', 'America/New_York'],
  ['GB', /\b(vuong quoc anh|nuoc anh|united kingdom|uk|england|britain)\b/, 'London', 'Europe/London'],
  ['FR', /\b(france|nuoc phap)\b|\bphap\b(?! (ly|luat|che|nhan|quy|dinh|lenh|dien|mon|su))/, 'Paris', 'Europe/Paris'],
  ['DE', /\b(germany|nuoc duc|cong hoa lien bang duc)\b|^duc$/, 'Berlin', 'Europe/Berlin'],
  ['CA', /\b(canada)\b/, 'Toronto', 'America/Toronto'],
  ['AE', /\b(uae|dubai|tieu vuong quoc a rap|united arab emirates)\b/, 'Dubai', 'Asia/Dubai'],
];
// Khu vực nhiều nước hoặc toàn cầu: không có một vị trí tìm kiếm duy nhất
const MULTI = /\b(dong nam a|asean|chau a|asia|toan cau|global|quoc te|the gioi|chau au|europe|bac my|nam my|chau phi|trung dong|chau uc|apac|emea|worldwide|international)\b/;

/** Làm sạch nhãn khu vực: một dòng, tối đa 120 ký tự; trống thì Việt Nam. */
export function marketLabel(raw) {
  const t = String(raw || '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
  return t || DEFAULT_MARKET;
}

/**
 * Phân tích khu vực → { label, country|null, city|null, cityDefault?, timezone|null }.
 * country chỉ có khi khu vực ứng với đúng một quốc gia; cityDefault: Việt Nam mà khách không nêu thành phố.
 */
export function resolveMarket(raw) {
  const label = marketLabel(raw), n = norm(label);
  const cities = VN_CITIES.filter(([re]) => re.test(n)).map(([, c]) => c);
  const found = COUNTRIES.filter(([, re]) => re.test(n));
  if (cities.length && !found.some(([c]) => c === 'VN')) found.push(COUNTRIES[0]);
  if (MULTI.test(n) || found.length !== 1) return { label, country: null, city: null, timezone: null };
  const [country, , city, timezone] = found[0];
  // Việt Nam: thành phố khách nêu (đúng một) > mặc định cấu hình (SEARCH_CITY); nêu nhiều thành phố thì bỏ thành phố
  if (country === 'VN') return { label, country, city: cities.length === 1 ? cities[0] : null, cityDefault: !cities.length, timezone };
  return { label, country, city, timezone };
}

/** Câu lệnh phạm vi gắn vào câu lệnh hệ thống của mọi AI (kể cả AI không nhận tham số vị trí). */
export function scopeInstruction(raw) {
  const label = marketLabel(raw);
  return `Phạm vi kiểm tra: ${label}. Chỉ xét trong phạm vi ${label}: tìm kiếm, nêu tên và so sánh các tổ chức, doanh nghiệp, nguồn thông tin thuộc phạm vi này; không đưa đơn vị ngoài phạm vi ${label} vào danh sách gợi ý hay so sánh.`;
}

export function withScope(system, raw) {
  return [system, scopeInstruction(raw)].filter(Boolean).join('\n');
}
