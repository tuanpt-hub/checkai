# checkai.netspace.vn – AI Brand Readiness Audit (bản nội bộ)

Công cụ audit 6 lớp của NetSpace, chạy trên **Vercel**, **bắt buộc đăng nhập**, tự động hỏi **Claude, ChatGPT, Gemini** và dùng Claude chấm điểm câu trả lời. Dữ liệu audit lưu trên **Supabase**.

```
Trình duyệt ──(cookie HttpOnly)──► Vercel (api/*.js) ──► Anthropic / OpenAI / Google
                                        │
                                        └──► Supabase (đăng nhập, bảng audits, bảng usage)
```

Key Gateway, khóa API và khóa bí mật Supabase **chỉ nằm ở biến môi trường của Vercel**, không bao giờ xuống trình duyệt. Gọi AI qua **Vercel AI Gateway** bằng một key `AI_GATEWAY_API_KEY`. Dùng Node.js 22 trở lên. Chạy `npm ci` để cài AI SDK và các định nghĩa công cụ tìm kiếm web.

---

## 1. Thiết lập Supabase (≈10 phút)

1. Tạo project tại supabase.com (hoặc dùng project có sẵn).
2. **SQL Editor** → dán toàn bộ `supabase/schema.sql` → Run. Tạo bảng `audits`, `usage` và hàm đếm hạn mức. Cả hai bảng bật RLS và không có policy: chỉ máy chủ Vercel truy cập được.
3. **Authentication → Sign In / Providers → Email**: **tắt “Allow new users to sign up”**. Đây là chốt chặn quan trọng nhất: người ngoài không thể tự tạo tài khoản.
4. **Authentication → Users → Add user (hoặc Invite)**: tạo tài khoản cho từng người trong đội (email `@netspace.vn`, đặt mật khẩu mạnh, chọn *Auto Confirm*).
5. **Project Settings → API Keys**, lấy 3 giá trị: `Project URL`, **Publishable key** (`sb_publishable_...`) và **Secret key** (`sb_secret_...`). Dự án cũ chỉ có khóa kiểu cũ thì dùng `anon` và `service_role`; mã hỗ trợ cả hai.

## 2. Cấu hình Vercel AI Gateway

Tạo key tại Vercel → AI Gateway → API Keys, rồi thêm biến **`AI_GATEWAY_API_KEY`** vào môi trường Production của project và Redeploy. Chỉ cần key Gateway; không cần ba key nhà cung cấp riêng. Tài khoản Gateway cần có credit và quyền truy cập model.

Khi biến này có giá trị, toàn bộ câu hỏi, chấm điểm, phân tích và viết báo cáo đều đi qua Gateway. Nếu đồng thời còn key cũ, ứng dụng vẫn ưu tiên Gateway; lỗi Gateway không tự chuyển sang key cũ.

| Biến tùy chọn | Mặc định |
|---|---|
| `AI_GATEWAY_CLAUDE_MODEL` | `anthropic/claude-sonnet-5.5` |
| `AI_GATEWAY_JUDGE_MODEL` | `anthropic/claude-sonnet-5.5` |
| `AI_GATEWAY_OPENAI_MODEL` | `openai/gpt-6-astra` |
| `AI_GATEWAY_GEMINI_MODEL` | `google/gemini-3.6-flash` |

Tên model phải có tiền tố hãng và khớp danh sách AI Gateway. Các biến `ANTHROPIC_*_MODEL`, `OPENAI_MODEL`, `GEMINI_MODEL` cũ chỉ áp dụng khi không có key Gateway. Tìm kiếm web vẫn dùng native tools của Anthropic, OpenAI và Google; không thay bằng một công cụ tìm kiếm chung.

Nếu không cấu hình `AI_GATEWAY_API_KEY`, ứng dụng tiếp tục hỗ trợ ba key riêng `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY` như trước. Đặt hạn mức chi tiêu ở Gateway hoặc nhà cung cấp đang sử dụng.

Tài liệu: [Gateway web search](https://vercel.com/docs/ai-gateway/models-and-providers/web-search), [AI SDK Gateway](https://ai-sdk.dev/providers/ai-sdk-providers/ai-gateway).

## 3. Triển khai lên Vercel

1. Đưa thư mục này lên một repo GitHub riêng tư rồi **Add New → Project → Import** trên Vercel. Framework preset: **Other** (đã cấu hình sẵn trong `vercel.json`: thư mục xuất bản `public`, hàm AI chạy tối đa 120 giây). Hoặc dùng CLI: `npx vercel --prod`.
2. **Settings → Environment Variables** (Production), nhập các biến dưới đây. Có thể sao từ `.env.example`.

| Biến | Giá trị |
|---|---|
| `SUPABASE_URL` | Project URL |
| `SUPABASE_PUBLISHABLE_KEY` | khóa công khai |
| `SUPABASE_SECRET_KEY` | khóa bí mật (đánh dấu **Sensitive**) |
| `ALLOWED_EMAIL_DOMAINS` | `netspace.vn` |
| `ALLOWED_EMAILS` | (tuỳ chọn) email lẻ ngoài domain, cách nhau dấu phẩy |
| `AI_GATEWAY_API_KEY` | Key Vercel AI Gateway (đánh dấu **Sensitive**); kích hoạt cả ba AI |
| `DAILY_CALL_LIMIT` | mặc định 1500 lượt gọi AI/người/ngày (giờ Việt Nam) |
| `PROBE_MAX_TOKENS_CLAUDE` / `_OPENAI` / `_GEMINI` | (tuỳ chọn) trần token đầu ra mỗi lượt hỏi; mặc định 1500 / 4000 / 4096. OpenAI và Gemini tính cả token suy luận vào mức này nên cần rộng hơn Claude. Câu trả lời vẫn bị cắt sẽ được đánh dấu ⚠ trong bảng kết quả |

   Biến chọn model (mặc định đã đặt theo tài liệu hãng tại 13/11/2026, đổi được mà không cần sửa mã): `ANTHROPIC_PROBE_MODEL`, `ANTHROPIC_JUDGE_MODEL`, `OPENAI_MODEL`, `OPENAI_REASONING_EFFORT`, `GEMINI_MODEL`.
3. **Redeploy** sau khi đổi biến môi trường.
4. Lưu ý gói: Vercel quy định gói **Hobby** dành cho dự án cá nhân, phi thương mại. Công cụ dùng nội bộ doanh nghiệp nên dùng gói **Pro**; xem điều khoản hiện hành của Vercel.

## 4. Gắn tên miền checkai.netspace.vn

1. Vercel → project → **Settings → Domains → Add** → nhập `checkai.netspace.vn`.
2. Vercel hiển thị bản ghi DNS cần tạo. Với tên miền con thường là **CNAME**: tên `checkai`, giá trị là đích Vercel cung cấp. Tạo bản ghi đó ở nơi quản lý DNS của `netspace.vn`.
3. Chờ trạng thái **Valid Configuration**; Vercel tự cấp HTTPS. Mở `https://checkai.netspace.vn` → màn hình đăng nhập.

## 5. Kiểm tra lần đầu (bắt buộc làm)

Mã được kiểm thử với máy chủ giả lập, **chưa gọi thử API thật** của ba hãng. Sau khi triển khai:

1. Đăng nhập → **Nạp audit mẫu NetSpace**.
2. Bước **Hỏi AI**: chạy **Nhóm B** (6 câu × 3 AI = 18 lượt). Thông báo lỗi (nếu có) hiện ngay dưới các nút, ví dụ:
   - `khóa API không hợp lệ` → sai biến `*_API_KEY`.
   - `không tìm thấy model` → đổi `OPENAI_MODEL` / `GEMINI_MODEL` / `ANTHROPIC_*_MODEL` theo danh sách model hiện hành của hãng.
   - `yêu cầu bị từ chối` kèm “web search” → chưa bật Web search ở Claude Console, hoặc model không hỗ trợ công cụ tìm kiếm.
3. Mở một ô kết quả: phải thấy câu trả lời, truy vấn tìm kiếm và danh sách nguồn.

## 6. Cách dùng hằng ngày

- **Một audit = một thương hiệu.** Mọi người trong đội đều thấy và sửa được mọi audit. Nếu hai người sửa cùng lúc, người lưu sau nhận cảnh báo xung đột và chọn *Tải bản mới* hoặc *Ghi đè*.
- **Hỏi AI**: chọn AI, bật/tắt tìm kiếm web, số lần lặp (1–3). Khi lặp, mã kết quả là mã xuất hiện nhiều nhất; hòa thì lấy mã thấp hơn. Nút ghi rõ số lượt sẽ gọi.
- Perplexity và Copilot vẫn làm tay: dán câu trả lời ở ô **Dán câu trả lời từ AI khác**.
- **Xuất báo cáo** (.md) và **dữ liệu audit** (.json) ở bước *Kết quả*. Nút **Nhập** nạp lại file .json.

### Chọn model và dự toán trước khi chạy

Ở bước **Hỏi AI**, chọn riêng model Claude, OpenAI, Gemini và Claude dùng để chấm/viết nội dung. Lựa chọn được lưu theo audit; model mặc định vẫn lấy từ biến môi trường. Chỉ Gateway hỗ trợ đổi model trong giao diện; chế độ key trực tiếp giữ cấu hình máy chủ. Máy chủ kiểm tra model theo danh sách của từng hãng trước khi cộng hạn mức hoặc gọi AI.

Bảng dự toán và nút chạy hiển thị khoảng chi phí USD cho từng nhóm hoặc toàn bộ câu hỏi, cập nhật theo model, AI được chọn, số lần lặp và tìm kiếm web. Dự toán gồm hỏi + chấm Claude theo nhóm/lô tối đa 8 câu, dùng giá tham khảo trong `api/_lib/model-options.js` (ngày kiểm tra hiển thị trên giao diện). Đây không phải giá trực tiếp hay trần chi tiêu: số token, suy luận, truy vấn tìm kiếm, retry, cache và phụ phí thực tế có thể làm chi phí nằm ngoài khoảng. Model tùy chỉnh chưa có giá sẽ hiện “Chưa đủ giá để ước tính”, không tính bằng 0.

Kết quả lưu tên model thực tế và model giám khảo nếu chấm thành công; đổi lựa chọn chỉ áp dụng cho các yêu cầu tiếp theo. Cần cập nhật bảng giá khi nhà cung cấp thay đổi giá. Ước tính áp dụng cho lần bấm Hỏi AI; các thao tác viết/phân tích riêng không nằm trong dự toán này.

## 7. Bảo mật

- Mọi API (`/api/*`) đòi cookie phiên hợp lệ; chưa đăng nhập thì **không gọi được AI** (đã kiểm thử).
- Cookie `HttpOnly; Secure; SameSite=Strict`; yêu cầu ghi phải có header riêng và đúng Origin (chống CSRF).
- **Allowlist đóng mặc định**: nếu `ALLOWED_EMAIL_DOMAINS` và `ALLOWED_EMAILS` đều trống thì không ai vào được. Người có tài khoản Supabase nhưng ngoài allowlist vẫn bị từ chối.
- Hạn mức theo người/ngày ở máy chủ; lỗi cơ sở dữ liệu thì **từ chối** (bảo vệ chi phí).
- Tiêu đề bảo mật và CSP chặn tải mã từ nguồn ngoài; trang đặt `noindex`.
- **Khi có người nghỉ việc**: xóa người đó ở Supabase → Authentication → Users. Máy chủ kiểm tra lại tài khoản với Supabase ở mỗi yêu cầu nên quyền truy cập mất trong vòng vài phút; nếu email nằm trong `ALLOWED_EMAILS` thì xóa luôn ở đó.
- Dữ liệu thương hiệu trong prompt được gửi tới Anthropic, OpenAI và Google. Không nhập dữ liệu cá nhân của khách hàng vào hồ sơ audit.

## 8. Chi phí

Số lượt gọi cho một audit đầy đủ, 3 AI, lặp 1 lần: **123 lượt hỏi + khoảng 16–20 lượt chấm**. Lặp 2 lần thì gần gấp đôi. Có tìm kiếm web thì mỗi lượt tính thêm phí tìm kiếm theo bảng giá từng hãng (tài liệu Claude ghi 10 USD/1.000 lượt tìm kiếm tại thời điểm viết). Xem bảng giá hiện hành trước khi chạy hàng loạt.

## 9. Giới hạn của phép đo

- API không trả lời y như ứng dụng ChatGPT/Gemini/Claude (không có cá nhân hóa, bộ nhớ). Gemini trả nguồn dưới dạng liên kết chuyển hướng của Google, tên hiển thị là tên miền.
- **Phạm vi khu vực kiểm tra** (`api/_lib/market.js`): AI Health Check luôn kiểm tra trong phạm vi Việt Nam. Audit dùng ô **Thị trường** của hồ sơ; để trống thì mặc định Việt Nam. Khu vực được áp dụng hai lớp: (1) câu lệnh hệ thống của mọi AI được gắn "Phạm vi kiểm tra: … Chỉ xét trong phạm vi …" — đây là cách duy nhất khoanh vùng Gemini, Grok, DeepSeek vì API tìm kiếm của chúng không có tham số vị trí; (2) vị trí tìm kiếm web theo khu vực cho ChatGPT và Claude. Khu vực nhiều nước hoặc toàn cầu (Đông Nam Á, Quốc tế…) không gửi vị trí, chỉ giữ câu lệnh phạm vi. Khu vực đã áp dụng được ghi vào kết quả từng câu và vào báo cáo.
- Vị trí tìm kiếm mặc định cho Việt Nam là Hà Nội (`SEARCH_CITY`, `SEARCH_REGION`, `SEARCH_TIMEZONE`); khách nêu một thành phố (TP.HCM, Đà Nẵng…) thì dùng thành phố đó. ChatGPT nhận thêm mã quốc gia (`SEARCH_COUNTRY=VN` hoặc mã của khu vực khác). Claude không kế thừa mã quốc gia: chỉ gửi city/region/timezone; nếu cần country cho Việt Nam thì đặt riêng `ANTHROPIC_SEARCH_COUNTRY` với mã được search provider hỗ trợ. Gemini không có tham số tương đương.
- Câu trả lời thay đổi theo thời điểm: dùng tỷ lệ qua nhiều lượt, không dựa vào một câu trả lời.
- Giám khảo chấm điểm là Claude, nên có thể thiên vị với câu trả lời của chính Claude. Xem lại các ô quan trọng bằng mắt trước khi gửi báo cáo cho khách.
- Prompt hỏi mặc định chỉ yêu cầu “trả lời tiếng Việt, ngắn gọn” để gần với người dùng thật; đổi bằng biến `PROBE_SYSTEM`.

## Đợt A: brand.ai.vn, AI Health Check tự phục vụ, khách tiềm năng

Một Vercel project phục vụ hai tên miền:

| Tên miền | Nội dung |
|---|---|
| `brand.ai.vn` | Landing (`public/site/home.html`), `/kiem-tra` (Health Check tự phục vụ), `/r/<mã>` (báo cáo khách nhận), robots/sitemap/llms.txt riêng |
| `app.brand.ai.vn` (và mọi tên miền khác, kể cả `checkai.netspace.vn`) | Công cụ audit nội bộ (`public/app.html`) |

Vercel luôn ưu tiên tệp có thật trước rewrite, vì vậy công cụ nằm ở `public/app.html` (không còn `public/app.html`) và `public/app-robots.txt` (không còn `public/robots.txt`); "/" được định tuyến theo tên miền trong `vercel.json`.

**Luồng Health Check:** khách điền thương hiệu, website, email, đồng ý xử lý dữ liệu, qua Cloudflare Turnstile → email xác minh (Resend) → bấm link → trình duyệt chạy: quét website + 6 câu nhóm B trên từng AI (model tiết kiệm) → AI chấm → báo cáo `brand.ai.vn/r/<mã>` gửi về email khách → báo sales qua Telegram + email. Câu hỏi do máy chủ tạo, không nhận văn bản tự do; mỗi phiên có trần lượt gọi AI (hàm SQL `hc_take_call`), mỗi tên miền 1 lần/30 ngày, toàn hệ thống `HC_DAILY_LIMIT` lượt/ngày (mặc định 50).

**Kiểm tra bổ sung không tốn token** (`api/_lib/hc-signals.js`, chạy ngay sau bước quét website, tối đa 25 giây, lỗi từng mục không làm hỏng lượt kiểm tra):
- *Kỹ thuật website:* thẻ trang và lập chỉ mục (noindex, title, mô tả, canonical, ngôn ngữ, thẻ chia sẻ); độ mới nội dung (1.5); thông tin liên hệ và định danh thống nhất giữa nội dung trang và dữ liệu có cấu trúc (2.6); kênh chính thức còn mở được (403/429 của mạng xã hội không tính là hỏng); tốc độ trang di động qua Google PageSpeed (khi có `PAGESPEED_API_KEY`).
- *Nhận diện ngoài website:* Wikidata/Wikipedia và số thực thể trùng tên (2.5, dùng chung với công cụ Audit); Google Knowledge Graph (khi có `GOOGLE_KG_API_KEY`); tuổi tên miền qua RDAP (đuôi chưa hỗ trợ RDAP thì ẩn mục).
- *Nguồn AI đang dùng:* tổng hợp từ nguồn mà các AI đã dẫn trong câu trả lời: tỷ lệ theo nhóm (website chính thức, báo chí, cơ quan nhà nước, Wikipedia, danh bạ, mạng xã hội) và các tên miền dùng nhiều nhất.
- Phát hiện noindex, liên hệ lệch nhau hoặc đường dẫn kênh hỏng được ưu tiên vào "việc nên làm trước". Mục không có dữ liệu (thiếu khóa API, tra cứu lỗi) được ẩn, không chấm 0. Lỗi tra cứu được ghi log `[hc-signals]` trên Vercel kèm lý do Google trả về (không ghi khóa).

**Khách tiềm năng:** tab mới trong công cụ (`/api/leads`): danh sách, nguồn truy cập (UTM, đến từ ChatGPT/Perplexity…), tóm tắt Health Check, đổi trạng thái, ghi chú, "Tạo audit" điền sẵn thương hiệu và website. Link `app.brand.ai.vn/?lead=<id>` trong thông báo mở thẳng lead.

Biến môi trường mới:

| Biến | Bắt buộc | Ghi chú |
|---|---|---|
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | Có | Cloudflare Turnstile cho brand.ai.vn. Thiếu secret: production từ chối biểu mẫu |
| `BREVO_API_KEY` (hoặc `RESEND_API_KEY`), `MAIL_FROM` | Có | Email qua Brevo (`api.brevo.com/v3/smtp/email`) hoặc Resend; khóa Brevo `xkeysib-…` được tự nhận kể cả khi đặt nhầm vào `RESEND_API_KEY`. `MAIL_FROM` ví dụ `brand.ai.vn <no-reply@brand.ai.vn>`; địa chỉ gửi phải được xác minh ở nhà cung cấp |
| `SALES_EMAILS` | Có | Danh sách email sales, cách nhau bởi dấu phẩy |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | Có | Bot tạo qua @BotFather; chat id của nhóm sales |
| `SITE_URL`, `APP_URL` | Không | Mặc định `https://brand.ai.vn`, `https://app.brand.ai.vn` |
| `MAIL_REPLY_TO` | Không | Email nhận trả lời |
| `HC_DAILY_LIMIT` | Không | Mặc định 50 |
| `HC_ENGINES` | Không | Mặc định `claude,openai,gemini,deepseek` (Health Check miễn phí bỏ Grok vì chiếm khoảng 45% chi phí mỗi lượt; Audit vẫn dùng đủ 5 AI). Đặt `claude,openai,gemini,grok,deepseek` để bật lại |
| `HC_MODEL_<ENGINE>`, `HC_JUDGE_MODEL` | Không | Model cho Health Check; mặc định là model tiết kiệm |
| `HC_DOMAIN_COOLDOWN_DAYS` | Không | Mặc định 30 |
| `HC_REPORT_DAYS` | Không | Hạn dùng đường dẫn báo cáo, mặc định 30 ngày |
| `ADMIN_EMAILS` | Nên có | Quản trị viên dự phòng, cách nhau bởi dấu phẩy: luôn có quyền quản trị, không bị khóa/xóa từ giao diện. Các quản trị viên khác được cấp trong tab Người dùng |

SQL: chạy `supabase/migrations/003_leads_health_checks.sql` một lần. Kiểm thử: `node test/hc.mjs` (trong `npm test`) và `python3 test/ui-site.py` (cần `npm run dev:fake`; landing chạy thử ở `/site/home.html`).

## Landing brand.ai.vn (thiết kế hologram)

- `public/site/home.html` (nội dung, thẻ meta, dữ liệu có cấu trúc Organization/Service/FAQPage), `home.css`, `home.js` (hologram, nhãn AI quanh quả cầu, hiệu ứng, điều hướng); biểu mẫu tư vấn dùng `BAI.leadForm` trong `site.js` (Turnstile, gửi `/api/hc?op=lead`).
- Ảnh: `public/site/assets/hero-sphere.webp`, `globe.webp` (ảnh render tạo bằng Canva); logo các nền tảng AI: `public/site/assets/ai/*.png` (logo chính thức do NetSpace cung cấp, đã tách nền, đổi trắng cho ChatGPT, Grok, Perplexity).
- Liên kết: nút Health Check → `/kiem-tra`; "Nhận báo giá" → biểu mẫu, chọn sẵn gói; "Xem báo cáo (Audit) mẫu" → `/bao-cao-audit-mau` (tab mới).
- **Báo cáo Audit mẫu:** `public/site/bao-cao-audit-mau.html` + `bao-cao-audit-mau.css` (Tailwind 3.4.17 biên dịch sẵn theo cấu hình riêng của báo cáo, thay CDN bị CSP chặn). Chặn lập chỉ mục bằng thẻ `<meta name="robots" content="noindex, nofollow">` và header `X-Robots-Tag` cho `/bao-cao-audit-mau` và `/site/bao-cao-audit-mau*`.
- Tên gói: AI Health Check (Gói khám cơ bản), AI Brand Audit (Gói chuyên sâu), Transformation (Gói chữa bệnh), AI Brand Care (Chăm sóc hàng tháng – trước đây là Intelligence).
- **Trang `/kiem-tra` và trang kết quả `/r/<mã>`** dùng chung `site.css`: phông Plus Jakarta Sans, lớp giao diện hologram ở cuối tệp (`@media screen`, nên bản in/PDF giữ nguyên nền trắng). Nền trang có màu gốc tối + dải chuyển màu chạy theo trang (không ghim `fixed`, vì iOS Safari không hỗ trợ và trang dài sẽ lộ nền trắng).
- **Trang kết quả:** vòng điểm hiển thị chỉ số có mức đạt thấp nhất so với mục tiêu riêng (AI nhận ra đúng 75%, Mô tả đúng 3,5/4, Trích dẫn website 50%), kèm nhãn "Cần ưu tiên" khi chưa đạt; 3 thẻ chỉ số xếp từ kém nhất; khối đặt lịch có nút "Xem báo cáo Audit mẫu".
- **Giao diện sáng/tối (cả 3 trang công khai):** nút mặt trời/mặt trăng trên header (`[data-theme-toggle]`, kiểu `.ds-theme-toggle` trong `design-system.css`). Mặc định theo cài đặt máy (`prefers-color-scheme`); khi khách bấm nút, lựa chọn được lưu ở `localStorage` khóa `bai-theme` (`light`/`dark`) và áp dụng cho cả landing, `/kiem-tra`, `/r/<mã>`. Một đoạn script nhỏ trong `<head>` đặt `<html data-theme>` trước khi vẽ trang nên không chớp màu; `site.js` lo nút bấm, đổi `meta theme-color`, theo dõi khi máy đổi chế độ (chỉ khi khách chưa chọn) và phát sự kiện `bai:theme`. Màu bản sáng nằm ở các khối `[data-theme=light]` cuối `home.css` và `site.css` (trong `@media screen`, nên bản in/PDF vẫn nền trắng). Header, footer (và bảng so sánh ở landing) giữ nền tối ở cả hai giao diện, nên luôn dùng logo trắng `.logo-w`; `logo-dark.webp` chỉ còn dùng cho bản in báo cáo. Turnstile tự đổi theme theo trang.
- **Phiên bản CSS/JS:** các trang công khai gọi CSS/JS kèm `?v=<hash nội dung>` để khách thấy bản mới ngay sau deploy (trình duyệt có thể giữ bản cũ tới 1 ngày). Sửa CSS/JS xong chạy `npm run assets:version`; `test/asset-version.mjs` trong `npm test` báo lỗi nếu quên.
- Kiểm thử: `python3 test/ui-landing.py`, `python3 test/ui-site.py`, `python3 test/ui-theme.py` (sáng/tối, lưu lựa chọn, độ tương phản, header điện thoại, bản in).

## Hồ sơ thương hiệu: AI đọc website / tệp hồ sơ và gợi ý (không bắt buộc)

Vùng **Nguồn để AI gợi ý** ở đầu trang Hồ sơ: ô Website chính thức (trường `profile.website`) và ô tải tệp hồ sơ (PDF, Word .docx, PowerPoint .pptx, TXT/MD, tối đa 40MB). Nút **AI đọc và gợi ý** chạy nền (`gen:profile`).

- **Tệp đọc ngay trên trình duyệt, không tải lên máy chủ:** PDF bằng pdf.js 6.5.438 (`public/vendor/pdfjs/`, Apache-2.0, chỉ tải khi chọn PDF); docx/pptx giải nén bằng `DecompressionStream`; TXT đọc trực tiếp. Chỉ phần chữ (tối đa 60.000 ký tự) được gửi cho AI. Tệp gần như không có chữ (bản scan) bị báo và không gửi.
- **Website:** `/api/scan?op=read` đọc trang chủ + tối đa 4 trang quan trọng cùng tên miền (giới thiệu, dịch vụ/sản phẩm, đội ngũ/lãnh đạo, liên hệ), lấy chữ (`htmlText`) và giá trị dữ liệu tổ chức JSON-LD (`orgFacts`). Dùng `safeFetch` (chặn mạng nội bộ trên Vercel).
- **AI chỉ gợi ý, không ghi đè:** câu lệnh cấm suy đoán, ghi nguồn từng trường (website / tệp / cả hai). Kết quả nằm ở `audit.profileSuggest`; người dùng **Dùng / Thay bằng gợi ý / Bỏ qua** từng trường, hoặc **Điền các ô đang trống**.
- **Kiểm thử:** `node test/profile-read.mjs` (trong `npm test`), `python3 test/ui-profile-ai.py` (tệp Word, PowerPoint, PDF có chữ và bản scan, TXT; website giả).

## Việc AI chạy nền (đóng tab vẫn chạy)

**Giai đoạn 1: Hỏi AI.** Bấm chạy là giao việc cho máy chủ (`/api/probe?op=create`), có thể đóng tab ngay. Kết quả nằm ở bảng `ai_job_items`; khi có người mở audit, công cụ tự gộp vào audit (`op=results`, chỉ một người nhận được) – không ghi thẳng vào audit nên không xung đột với người đang sửa.

- **Bộ chạy** (`api/_lib/jobs.js`): nhận việc bằng khóa (`job_claim`, `for update skip locked`), chạy song song `JOB_CONCURRENCY` (4), mỗi đợt `JOB_BUDGET_MS` (240 giây, hàm `probe.js` tối đa 300 giây), hết đợt thì nhả khóa và tự gọi đợt sau (`op=tick` với khóa `JOBS_SECRET`). Hỏi xong tự tạo các lô chấm (8 câu/lô, mẫu chấm dùng chung `public/probe-core.js`).
- **Lô chấm:** tối đa 6.000 token đầu ra (`JUDGE_MAX_TOKENS`). Lô vẫn bị cắt (`output_limit`) thì tự chia đôi tới khi chấm được; AI chấm bỏ sót câu trong kết quả thì tự chấm lại riêng câu bị sót (một lần). Câu cũ chưa được chấm có nút **Chấm bù** ở trang Hỏi AI (`gen:rejudge`, tối đa 4 câu mỗi lượt, không hỏi lại AI).
- **Lỗi:** lỗi tạm thời được thử lại; lỗi nghiêm trọng (sai khóa, hết tiền, sai model) hoặc 3 lỗi liên tiếp thì dừng gửi tới AI đó, bỏ qua các câu còn lại của nó; vượt hạn mức hôm nay thì dừng việc. Bấm **Dừng** là không gửi thêm câu nào (kiểm tra trước từng lượt). Lượt kẹt do máy chủ tắt giữa chừng (quá 150 giây) được xếp lại.
- **Đánh thức:** Supabase `pg_cron` mỗi phút gọi `op=tick` (SQL 008, khóa đọc từ Vault `jobs_secret`) – chỉ gọi khi có việc chờ. Người đang mở app cũng đánh thức được (nhịp tim quá 90 giây).
- **Giao diện:** ô tiến độ (đã hỏi / đang chấm), nút Dừng, dấu ⟳ trên mục Hỏi AI; theo dõi việc của mọi audit đã mở, xong việc nào thì gộp vào đúng audit đó. Mỗi audit chỉ một việc Hỏi AI chạy cùng lúc.
- **Biến môi trường:** `JOBS_SECRET` (bắt buộc, ≥16 ký tự, giống khóa trong Vault); tùy chọn `JOB_BUDGET_MS`, `JOB_CONCURRENCY`.
- **SQL:** `007_ai_jobs.sql` (bảng, `job_claim`), `008_ai_jobs_cron.sql` (pg_net + pg_cron). Phải chạy 007 TRƯỚC khi deploy code này.
**Giai đoạn 2: tác vụ soạn/chấm.** Chấm tự động 6 lớp (`gen:score`), AI Trust Blueprint (`gen:bp`), Kế hoạch cải thiện (`gen:plan`), Phân tích nội dung (`gen:content`), Phân tích nguồn (`gen:sources`) chạy nền cùng hàng đợi: trình duyệt dựng câu lệnh và giao việc (`runGen`), máy chủ gọi AI (`judgeOrWrite`, có model dự phòng), trình duyệt nhận kết quả và xử lý bằng đúng logic cũ (`GEN_APPLY`). Mỗi tính năng một loại việc nên chạy song song được; mỗi audit chỉ một việc cùng tính năng. Phần chấm theo quy tắc dữ liệu của Chấm 6 lớp vẫn chạy ngay trên trình duyệt. Khi trạng thái việc đổi, trang đang mở tự vẽ lại; đang gõ dở trong ô nhập thì hoãn tới khi rời ô.

**Giai đoạn 3: tác vụ nhanh.** Gợi ý chủ đề và tình huống (`gen:lists`), Gợi ý đối thủ (`gen:comp`), Cách hỏi khác (`gen:svar`), Chấm câu trả lời dán vào (`gen:paste`; trường hợp không cần AI vẫn ghi nhận ngay), Soạn văn bản – Tóm tắt, Bộ mô tả chuẩn, Hỏi–đáp (`gen:text-summary|boiler|faq`, văn bản thường) cũng chạy nền. Trình duyệt không còn gọi AI trực tiếp (đã bỏ `askJSON`); mọi lời gọi AI đi qua hàng đợi.

- **Kiểm thử:** `node test/jobs.mjs` (trong `npm test`), `python3 test/ui-jobs.py` (đóng tab giữa chừng với Hỏi AI và Blueprint, mở lại thấy kết quả; đang gõ khi việc xong không mất chữ; các tác vụ nhanh chạy nền).

## Hiệu năng, giới hạn tần suất, khách tiềm năng nâng cao

- **Vùng chạy hàm:** `vercel.json` đặt `"regions": ["bom1"]` (Mumbai), cạnh Supabase `ap-south-1`, để mỗi truy vấn cơ sở dữ liệu không phải đi về Hồng Kông. Nếu sau này chuyển Supabase sang Singapore, đổi thành `sin1`.
- **Cache tệp tĩnh:** ảnh 1 ngày, CSS/JS 5 phút (kèm `stale-while-revalidate`). Logo hiển thị dùng WebP; giữ PNG cho ảnh chia sẻ và dữ liệu có cấu trúc.
- **Giới hạn tần suất:** lớp bộ nhớ cho mọi thao tác; thêm lớp đếm chung trong Supabase (`rl_hit`, bảng `rate_limits`, SQL 006) cho biểu mẫu tư vấn, đăng ký/xác minh Health Check, đặt/đổi mật khẩu, gửi hồ sơ, AI gợi ý hồ sơ. Supabase lỗi hoặc chưa chạy SQL 006 thì tự dùng lớp bộ nhớ.
- **Khách tiềm năng:** giao người phụ trách (cột `assigned_to`, SQL 006), lọc "Của tôi / Chưa giao / từng người", xuất CSV (UTF-8 có BOM cho Excel, tự tải hết các trang), phân trang 200 với "Tải thêm", đếm tổng trên toàn bộ khách. Chưa chạy SQL 006 thì đếm vẫn đúng, chỉ phần giao người phụ trách báo cần chạy SQL.
- **Cỡ chữ:** tối thiểu 11–12px theo vai trò (đo trên mọi trang: từ 1.179 xuống 28 đoạn dưới 11px, chỉ còn nhãn trang trí viết hoa 10px).

## Quản lý người dùng (app.brand.ai.vn)

Tab **Người dùng** (mục QUẢN TRỊ, chỉ quản trị viên): thêm, sửa tên, đổi vai trò **Quản trị viên / Nhân viên**, khóa/mở khóa, đặt lại mật khẩu, xóa tài khoản. Tài khoản nằm ở Supabase Auth; vai trò, khóa, cờ "phải đổi mật khẩu" ở bảng `staff` (`supabase/migrations/005_staff.sql`).

- **Ai được vào:** người có trong `staff` và chưa bị khóa (kể cả email ngoài `ALLOWED_EMAIL_DOMAINS`), hoặc thuộc allowlist theo biến môi trường như trước. Khóa tài khoản chặn cả phiên đang mở (bộ đệm quyền 30 giây, xóa ngay khi quản trị viên thay đổi) và cấm làm mới phiên ở Supabase.
- **Thêm người dùng:** *gửi email mời* (đường dẫn một lần từ Supabase `generate_link`, gửi qua Brevo; người dùng tự đặt mật khẩu) hoặc *đặt mật khẩu tạm* (lần đầu đăng nhập bắt đổi). Nếu email mời không gửi được, giao diện hiện đường dẫn để gửi qua kênh riêng.
- **Mật khẩu:** từ 10 ký tự, có chữ và số. Mọi người tự đổi mật khẩu bằng nút chìa khóa ở góc tài khoản (cần mật khẩu hiện tại).
- **Luật bảo vệ:** không tự hạ quyền, tự khóa, tự xóa; email trong `ADMIN_EMAILS` là *quản trị dự phòng*, luôn có quyền, không khóa/xóa được từ giao diện; luôn còn ít nhất một quản trị viên. Xóa tài khoản không xóa audit hay khách tiềm năng (dữ liệu chung).
- **Cấu hình Supabase bắt buộc:** Authentication → URL Configuration: *Site URL* = `https://app.brand.ai.vn`, *Redirect URLs* thêm `https://app.brand.ai.vn/**`. Thiếu bước này, link mời/đặt lại sẽ chuyển về sai địa chỉ.
- Chưa chạy SQL 005: app tự quay về allowlist theo tên miền/`ADMIN_EMAILS` (không khóa cả nhóm); tab Người dùng báo lỗi cho tới khi có bảng.

Kiểm thử: `node test/users.mjs`, `node test/access-cache.mjs` (trong `npm test`), `python3 test/ui-users.py` (cần `npm run dev:fake`).

### Đợt B: báo cáo chia sẻ

- **Hạn dùng 30 ngày** (`HC_REPORT_DAYS`): hết hạn hoặc bị thu hồi thì `/r/<mã>` hiện thông báo kèm nút đặt lịch, không hiện dữ liệu. Tab Khách tiềm năng có "Gia hạn 30 ngày", "Thu hồi đường dẫn" (bấm 2 lần), "Mở lại".
- **Lượt xem**: mỗi lần khách mở được ghi vào `report_views` (thiết bị, IP đã băm); cùng người mở lại trong 30 phút không tính (hàm SQL `hc_report_view`). Lượt xem đầu tiên báo Telegram cho sales. Link từ công cụ thêm `?nv=1` nên sales xem không bị tính. Trình đọc link của Zalo/Facebook không chạy JavaScript nên không bị tính.
- **Tải PDF**: nút trên trang báo cáo dùng chức năng in của trình duyệt với bố cục in riêng (nền trắng, A4, không cắt thẻ, giữ màu thanh điểm); chạy được trên điện thoại.
- **Ảnh xem trước khi chia sẻ**: `brand.ai.vn/r/<mã>` được rewrite tới `/api/hc?op=page` để trả sẵn thẻ `og:*`; ảnh PNG 1200×630 do `/api/hc?op=og` dựng bằng `@resvg/resvg-js` + font Nunito (`@expo-google-fonts/nunito`, ghim phiên bản). Ảnh chỉ hiện tên thương hiệu và tỷ lệ AI nhận ra; báo cáo hết hạn thì dùng ảnh chung. Không thêm hàm máy chủ (vẫn 10/12).
- SQL: `supabase/migrations/004_report_views.sql`.

## Grok và DeepSeek (qua AI Gateway)

Bước "Hỏi AI" chạy tự động trên 5 AI: Claude, ChatGPT, Gemini, **Grok** và **DeepSeek**. Grok và DeepSeek chỉ chạy qua AI Gateway (cần `AI_GATEWAY_API_KEY`); không có Gateway thì hai AI này hiện "cần AI Gateway" và bị tắt.

- **Grok**: model mặc định `spacexai/grok-4.20-non-reasoning` (tùy chọn `spacexai/grok-4.7`), tìm kiếm web gốc của SpaceXAI (`xai.tools.webSearch`, khoảng $5/1.000 lượt).
- **DeepSeek**: model mặc định `deepseek/deepseek-v4.1-flash` (tùy chọn Flash Fast), tìm kiếm bằng DeepSeek Search của AI Gateway (`gateway.tools.deepseekSearch`, $0,75/1.000 lượt có kết quả). Nguồn lấy từ kết quả tìm kiếm; nguồn được coi là trích dẫn khi câu trả lời nhắc tới tên miền đó.
- Biến môi trường tùy chọn: `AI_GATEWAY_GROK_MODEL`, `AI_GATEWAY_DEEPSEEK_MODEL`, `DEEPSEEK_SEARCH_COUNT` (mặc định 8), `PROBE_MAX_TOKENS_GROK` (3000), `PROBE_MAX_TOKENS_DEEPSEEK` (4000).
- AI chấm điểm vẫn dùng Claude, OpenAI, Gemini. Giá trong `api/_lib/model-options.js` kiểm tra ngày 22/11/2026; đối chiếu lại trên trang model của AI Gateway trước khi báo giá cho khách.
- Gói `@ai-sdk/xai` được ghim đúng bản `5.0.45`, dùng chung `@ai-sdk/provider-utils` với các gói AI SDK khác.

## AI Trust Blueprint – 5 trụ cột (đợt 1)

Bước 6 "Công cụ cải thiện" trả lời câu hỏi: **cần thay đổi gì ở Brand, Content, PR, Data và Technology để thương hiệu thành lựa chọn đáng tin cậy trong môi trường AI**. Bản đồ và trạng thái đích do đội chuyên gia NetSpace duyệt ngày 18/11/2026; dữ liệu nằm ở `public/pillars.js` (khớp sheet "5 trụ cột" của Workbook và mục 3 sổ tay vận hành).

- **Điểm và mức 5 trụ cột** (tức thì, không tốn AI): điểm = trung bình tiêu chí đòn bẩy đã chấm, quy về thang 100; chỉ xếp mức (Rời rạc · Chuẩn hóa · Kiểm chứng · Dẫn dắt) khi đã chấm từ 2/3 tiêu chí. Mức đích mặc định 80, chỉnh được theo ngành kèm lý do (đưa vào báo cáo). Tự cảnh báo thứ tự ưu tiên khi Data/Technology hoặc Brand dưới 60.
- **6 chỉ số kết quả**: 1.6, 3.5, 5.6, 6.2, 6.3 và share of voice, đo trực tiếp từ dữ liệu Hỏi AI; xét đạt theo tỷ lệ đo được, cảnh báo khi cận dưới khoảng tin cậy 95% thấp hơn mức đích.
- **Chẩn đoán "từ → sang"** ở 4 tầng (tài sản, quy trình, con người và quy chế, hệ thống): AI soạn mỗi trụ cột chưa đạt đích 1 lượt gọi; đề xuất không gắn mã tiêu chí của chính trụ cột hoặc thiếu căn cứ bị loại.
- **Kế hoạch hành động** gắn nhãn trụ cột, xem theo thời gian hoặc theo trụ cột.
- **Xuất "AI Trust Blueprint" (.md)** và mục tương ứng trong báo cáo audit.

Kiểm thử: `node test/pillars.mjs` (trong `npm test`) và `python3 test/ui-blueprint.py` (cần `npm run dev:fake`).

## Số hàm máy chủ (gói Vercel Hobby)

Gói **Hobby** của Vercel cho tối đa **12 hàm máy chủ** mỗi lần deploy; vượt mức thì deploy bị từ chối (`exceeded_serverless_functions_per_deployment`). Các thao tác được gộp còn **8 hàm**, chọn thao tác bằng `?op=`:

| Hàm | Thao tác |
|---|---|
| `api/me.js` | `?op=me` (mặc định), `?op=login`, `?op=logout` |
| `api/scan.js` | `?op=scan` (mặc định), `?op=entity`, `?op=claim` |
| `api/intake.js` | form công khai (mặc định), `?op=ai` |
| `api/intake-links.js` | `?op=links` (mặc định), `?op=subs` |
| `api/probe.js`, `api/claude.js`, `api/audits/index.js`, `api/audits/[id].js` | như cũ |

Mã xử lý từng thao tác nằm ở `api/_lib/op-*.js` (thư mục bắt đầu bằng `_` không bị Vercel tính là hàm). Đường dẫn cũ (`/api/login`, `/api/logout`, `/api/entity`, `/api/verify-claim`, `/api/intake-ai`, `/api/intake-submissions`) vẫn chạy nhờ `rewrites` trong `vercel.json`. `npm test` có bước `test/vercel-config.mjs` chặn trước việc vượt 12 hàm hoặc cấu hình `functions` trỏ tới tệp không tồn tại.

## Quy trình audit 6 bước

1. **Hồ sơ thương hiệu** – dữ kiện chuẩn do thương hiệu cung cấp, chủ đề, tình huống mua hàng và **đối thủ cạnh tranh** (nhập tay, nhờ AI gợi ý theo ngành, hoặc duyệt thương hiệu AI đã nêu sau bước Hỏi AI). Có thể **gửi link riêng cho thương hiệu tự nhập** (xem dưới).
2. **Dữ kiện** – nút "Chạy toàn bộ dữ kiện": quét website → tra Wikidata → kiểm chứng claim.
3. **Hỏi AI** – chạy thư viện prompt trên Claude, ChatGPT, Gemini; share of voice, nguồn trích dẫn, độ tin cậy giám khảo.
4. **Chấm 6 lớp** – "Chấm tự động 6 lớp" hoặc "Chấm lại lớp này": tiêu chí có dữ liệu máy được chấm theo quy tắc (miễn phí); tiêu chí còn lại do AI chấm từ toàn bộ dữ kiện (mỗi lớp 1 lượt gọi), gắn nhãn **AI · cần duyệt**; nếu thiếu dữ kiện AI để trống và ghi cần thu thập gì. **Điểm chuyên viên chấm tay không bao giờ bị ghi đè.** Chuyên viên bấm "Duyệt điểm này" hoặc "Duyệt tất cả".
5. **Kết quả** – nhắc khi còn điểm AI chưa duyệt.
6. **Công cụ cải thiện** – AI soạn **kế hoạch hành động 90 ngày** từ điểm và dữ kiện của audit (mỗi việc có căn cứ, các bước, người phụ trách, cách đo lại); kèm JSON-LD, bộ mô tả chuẩn, hỏi–đáp, robots.txt. Kế hoạch được đưa vào báo cáo xuất ra.

### Link cho thương hiệu tự nhập

**Cần chạy một lần** `supabase/migrations/002_intake.sql` trong Supabase → SQL Editor (tạo bảng `intake_links`, `intake_submissions`).

- Ở bước Hồ sơ → "Thương hiệu tự nhập" → chọn hiệu lực (7/14/30 ngày) → **Tạo link mới**. Link chỉ hiện **một lần**; gửi qua kênh riêng.
- Thương hiệu mở `https://checkai.netspace.vn/intake#t=…` (không cần đăng nhập), chỉ thấy và sửa phần hồ sơ và đối thủ, **không thấy điểm hay dữ liệu audit khác**. Có nút nhờ AI gợi ý chủ đề, tình huống, đối thủ (giới hạn lượt theo link).
- Thông tin gửi lên vào **hàng chờ**; NetSpace xem từng mục (hiện tại ↔ đề xuất), bỏ chọn mục không dùng, bấm **Áp dụng mục đã chọn** hoặc **Từ chối**. Hồ sơ audit không đổi trước khi duyệt.
- Bảo mật: token 256 bit, máy chủ chỉ lưu **mã băm**; token nằm sau dấu `#` nên không đi vào nhật ký máy chủ và bị xóa khỏi thanh địa chỉ ngay khi mở; có thời hạn, **thu hồi được**; giới hạn số lần gửi và lượt AI mỗi link; chi phí AI tính vào hạn mức của người tạo link.

| Biến (tuỳ chọn) | Mặc định | Ý nghĩa |
|---|---|---|
| `INTAKE_AI_LIMIT` | 6 | Số lượt gợi ý bằng AI tối đa mỗi link |
| `INTAKE_SUBMISSION_LIMIT` | 30 | Số lần gửi tối đa mỗi link |

Kiểm thử trên trình duyệt cho quy trình này: `npm run dev:fake` rồi `python3 test/ui-workflow.py`.

## Nâng cấp đo lường (giai đoạn 1 và 2)

**Hỏi AI**
- **Cách hỏi khác:** mỗi câu nhóm C có thêm 2 cách diễn đạt cố định; nhóm S có 2 cách hỏi cho mỗi tình huống do AI soạn và chuyên viên sửa (mục "Cách hỏi khác"). Tắt bằng ô "Hỏi thêm 2 cách diễn đạt".
- **Share of voice:** giám khảo trích mọi thương hiệu được nêu trong câu trả lời nhóm C, T, S kèm vị trí và sắc thái. AI gợi ý đối thủ, chuyên viên bấm Duyệt hoặc Bỏ qua, thêm biến thể tên để gộp đúng.
- **Nguồn AI hay trích dẫn:** tổng hợp tên miền theo AI; cột "khoảng trống" đếm câu trả lời có đối thủ nhưng thiếu thương hiệu.
- **Khoảng tin cậy 95% (Wilson)** cho mọi tỷ lệ.
- **Giám khảo khác hãng** với AI được chấm (bật mặc định) để giảm thiên vị.
- **Chuyên viên chấm lại** từng câu; app tính tỷ lệ trùng khớp và Cohen's kappa giữa AI và người. Điểm của chuyên viên thay thế điểm của AI khi tính.

**Tab Dữ kiện**
- **Quét website** (`/api/scan`): robots.txt theo 13 bot AI (RFC 9309), truy cập thử bằng user-agent của bot để phát hiện tường lửa chặn, sitemap, llms.txt, HTML gốc, schema, thông tin pháp lý, giá, đường dẫn hành động. Gợi ý điểm 1.1, 1.2, 1.5, 2.2, 2.4, 2.6, 3.3, 6.4, 6.6.
- **Wikidata** (`/api/entity`): thực thể nào trỏ đúng website, bao nhiêu thực thể trùng tên. Gợi ý 2.5 khi chưa có dữ liệu từ AI.
- **Kiểm chứng claim** (`/api/verify-claim`): AI tìm kiếm web cho từng claim; chỉ giữ nguồn có trong kết quả tìm kiếm thật; website thương hiệu không bao giờ là nguồn độc lập. Gợi ý 4.1.

**Quy mô một audit đầy đủ** (3 AI, lặp 1 lần): 91 câu hỏi × 3 = 273 lượt hỏi + khoảng 39 lượt chấm + khoảng 10 lượt cho cách hỏi khác, quét, Wikidata và claim. Bảng "Ước tính trước khi chạy" đã tính các con số này.

**Biến môi trường mới (tuỳ chọn)**
| Biến | Ý nghĩa |
|---|---|
| `WIKIDATA_API` | Mặc định `https://www.wikidata.org/w/api.php` |
| `SCAN_ALLOW_PRIVATE` | Chỉ để chạy thử cục bộ với website giả; **luôn bị bỏ qua trên Vercel** |
| `PAGESPEED_API_KEY` | Tuỳ chọn. Khóa Google PageSpeed Insights (miễn phí) để Health Check chấm tốc độ trang di động |
| `GOOGLE_KG_API_KEY` | Tuỳ chọn. Khóa Google Knowledge Graph Search API (miễn phí) để Health Check kiểm tra thực thể trên Google |
| `RDAP_API` | Tuỳ chọn, chỉ để chạy thử. Mặc định tra máy chủ RDAP của đúng đuôi tên miền theo danh bạ IANA (`RDAP_BOOTSTRAP`) |
| `HC_PAGESPEED_TIMEOUT_MS` | Mặc định 60000. PageSpeed chạy song song với bước quét website ngay từ đầu |
| `HC_SIGNALS` | Đặt `0` để tắt các kiểm tra bổ sung; `HC_SIGNALS_BUDGET_MS` (mặc định 25000), `HC_LINK_TIMEOUT_MS` (mặc định 6000) |

**Giới hạn cần biết**
- Quét chỉ đọc trang chủ, trang giới thiệu, robots.txt, sitemap và llms.txt; chưa quét trang sản phẩm.
- Thử truy cập bằng user-agent không thay được bot thật (một số tường lửa xác minh theo IP).
- Share of voice dựa trên tên thương hiệu do AI trích; cần khai báo biến thể tên của đối thủ để gộp đúng.
- Kiểm chứng claim vẫn dựa vào AI để phân loại nguồn; xem lại các claim quan trọng bằng mắt.
- Kiểm thử trên trình duyệt: `npm run dev:fake` rồi `python3 test/ui-upgrade.py` và `python3 test/ui-regression.py`.

## 10. Chạy thử trên máy

```bash
npm ci
npm run dev:fake   # giao diện với dữ liệu giả lập, không cần khóa. http://localhost:3100
                   # đăng nhập: staff@netspace.vn / Mat-khau-1
npm test           # kiểm tra API giả lập + cấu hình, công cụ và HTTP transport của Gateway
python3 test/ui-regression.py   # kiểm thử giao diện trên trình duyệt thật (cần `npm run dev:fake` đang chạy, pip install playwright)
cp .env.example .env   # điền khóa thật, rồi:
npm run dev        # http://localhost:3000, dùng Supabase và AI thật
```

## 11. Cấu trúc

```
public/app.html        giao diện (một file)
api/login.js logout.js me.js        đăng nhập, đăng xuất, thông tin phiên và cấu hình
api/probe.js             hỏi 1 câu tới 1 AI (claude | openai | gemini)
api/claude.js            Claude chấm điểm và viết nội dung
api/audits/              lưu, đọc, xóa audit (có kiểm tra phiên bản)
api/_lib/                xác thực, Supabase, nhà cung cấp AI, hạn mức
api/_lib/gateway.js      AI SDK, một key Gateway, native web search
supabase/schema.sql      bảng và hàm
seed/netspace-pilot.json audit mẫu NetSpace
test/                    máy chủ giả lập và kiểm thử
```

## Chẩn đoán lỗi HTTP 502 khi Hỏi AI

Mỗi AI chạy câu hỏi đầu tiên trong danh sách trước khi mở các lượt gọi song song. Nếu câu này lỗi, dừng riêng AI đó; câu hỏi kiểm tra được dùng luôn làm kết quả nên không tạo thêm lượt trả phí. Các AI còn lại tiếp tục. Nếu sau đó xuất hiện nhiều lỗi liên tiếp, dừng các câu chưa gửi của AI đang lỗi.

Nếu phản hồi API không theo cấu trúc JSON của ứng dụng (HTML/text, hoặc JSON khác định dạng), giao diện hiện HTTP status và mã `x-vercel-id` nếu có, thay vì chỉ `http_502`. Dùng mã này đối chiếu Vercel Logs. Không hiển thị HTML hoặc toàn bộ nội dung phản hồi bên ngoài.

Để phân biệt lỗi công cụ tìm kiếm với lỗi model/runtime: chạy cùng câu hỏi và cùng model Claude với web tắt rồi bật. Nếu chỉ web bật thất bại, kiểm tra quyền native web search, provider được Gateway chọn và nội dung lỗi upstream; nếu cả hai thất bại, kiểm tra model/key/quyền và lỗi thực thi hàm. Không tự bỏ tìm kiếm web hoặc đổi model để giả lập một phép đo thành công. CSV chỉ có HTTP status không đủ xác định nguyên nhân upstream.

### Claude qua Gateway và GPT-6 Luna

Claude (hỏi, chấm và viết) dùng Anthropic Messages API tại `https://ai-gateway.vercel.sh/v1/messages` với `AI_GATEWAY_API_KEY`; không cần key Anthropic riêng. Giữ nguyên native web search, citations và nối lượt `pause_turn`, giới hạn chung 100 giây. Các phản hồi lỗi HTTP được chuyển qua bộ chẩn đoán Gateway hiện có. OpenAI và Gemini tiếp tục dùng AI SDK Gateway.

Không tự gán `country=VN` cho Claude web search: Anthropic có thể trả HTTP 400 nếu search provider không hỗ trợ mã quốc gia. Vẫn giữ Hanoi/Asia/Ho_Chi_Minh, không đổi sang quốc gia khác. `ANTHROPIC_SEARCH_COUNTRY` là cấu hình riêng tùy chọn. Việc này xử lý rủi ro trong cấu hình gửi đi, chưa chứng minh nguyên nhân của 502 Production khi chưa có phản hồi thực tế. Tài liệu: https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool và https://vercel.com/docs/ai-gateway/sdks-and-apis/anthropic-messages-api/advanced.

GPT-6 Luna (`openai/gpt-6-luna`) có trong bộ chọn OpenAI; dự toán dùng giá tham khảo $0.10/1M token vào, $0.50/1M token ra và $10/1.000 lượt tìm kiếm ở ngưỡng context thông thường, đối chiếu catalog Gateway ngày 13/11/2026. Model mặc định của máy chủ không thay đổi.
