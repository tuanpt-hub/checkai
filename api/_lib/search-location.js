import { resolveMarket } from './market.js';

/**
 * Vị trí tìm kiếm web theo khu vực kiểm tra (mặc định Việt Nam).
 * Trả về null khi khu vực không ứng với đúng một quốc gia (Đông Nam Á, toàn cầu…): khi đó không gửi vị trí.
 * Country support differs between search providers; don't copy OpenAI's VN default to Claude.
 */
export function searchLocation(engine, market) {
  const m = resolveMarket(market);
  if (!m.country) return null;
  const location = { type: 'approximate' };
  if (m.country === 'VN') {
    const city = m.cityDefault ? (process.env.SEARCH_CITY || 'Hanoi') : m.city;
    const region = m.cityDefault ? (process.env.SEARCH_REGION || 'Hanoi') : m.city;
    if (city) location.city = city;
    if (region) location.region = region;
    location.timezone = process.env.SEARCH_TIMEZONE || 'Asia/Ho_Chi_Minh';
    const country = engine === 'claude' ? process.env.ANTHROPIC_SEARCH_COUNTRY : (process.env.SEARCH_COUNTRY || 'VN');
    if (country?.trim()) location.country = country.trim().toUpperCase();
    return location;
  }
  location.city = m.city; location.region = m.city; location.timezone = m.timezone;
  // Claude: chỉ gửi mã quốc gia khi được cấu hình riêng (độ hỗ trợ quốc gia của search provider khác nhau)
  if (engine !== 'claude') location.country = m.country;
  return location;
}
