import { route, ok, allowMethods, readJson, HttpError, envInt } from './util.js';
import { rest, rpc } from './supabase.js';
import { requireUser } from './auth.js';
import { planProbes, drainStages, probeBatchSize, canFinalize, hcSearchOptions, retryDelay, usageNumbers, summarizeUsage, monitorAlerts, summarizeMonitorSample } from './hc-reliability.js';
import { MODEL_OPTIONS, PRICING_DATE } from './model-options.js';
import { summarizeBudgetEvidence,summarizeGenerationCoverage } from './hc-cost-evidence.js';
import { limitIp } from './intake.js';
import { verifyTurnstile } from './turnstile.js';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { waitUntil } from '@vercel/functions';
import { email, mailBody, notifySales, siteUrl, appUrl, customerRows } from './notify.js';
import { ogPng } from './og.js';
import { ask, PROBE_SYSTEM, MODELS } from './providers.js';
import { DEFAULT_MARKET } from './market.js';
import { judgeOrWrite } from './judge.js';
import { strictBudgetMode, budgetRequired, budgetError, reserveBudgetedAttempt } from './hc-budget.js';
import { softCanaryMode,softCanaryMatches,assertSoftCanarySpend } from './hc-soft-canary.js';
const admissionPaused=()=>process.env.HC_ADMISSION_PAUSED==='1'||strictBudgetMode()||softCanaryMode();
async function chargeHcAttempt(hc,lease,request){
 if(budgetRequired(hc))return reserveBudgetedAttempt(hc,lease,request);
 // Re-read usage for every new attempt (including fallback). In-flight calls
 // may finish above the threshold; do not claim that this is a hard cap.
 if(softCanaryMode()){
  await assertSoftCanarySpend(hc,lease,request);
  await assertWorkerLease(hc.id,lease);
 }
 return takeCall(hc.id,request.stage);
}
import { normalizeTarget } from './safe-fetch.js';
import { runScan } from './op-scan.js';
import { collectSignals, startPageSpeed } from './hc-signals.js';
import { QUESTIONS, QIDS, ENGINE_LABEL, hcEngines, hcModel, hcJudgeModel, dailyCap, cooldownDays, CONSENT_TEXT, CONSENT_FORM,
  hashT, newT, ipHash, vnDay, cleanLeadForm, cleanHcForm, domainOf, attribution, hcFromSession, takeCall, judgePrompt, buildReport, publicReport, hcResultMail } from './hc.js';

const REPORT_DAYS = () => envInt('HC_REPORT_DAYS', 30);
const PROBE_TOKENS = { claude: 1500, openai: 4000, gemini: 4096, grok: 3000, deepseek: 4000 };
const devMode = () => process.env.VERCEL !== '1';
const rows = (r) => (r.status === 200 && Array.isArray(r.json) ? r.json : null);
const must = (r, msg) => { const x = rows(r); if (!x) throw new HttpError(502, 'db_error', msg || 'Lỗi cơ sở dữ liệu. Thử lại sau ít phút.'); return x; };
const insert1 = async (table, body) => {
  const r = await rest('POST', table, { body, prefer: 'return=representation' });
  if (r.status >= 300 || !Array.isArray(r.json) || !r.json[0]) throw new HttpError(502, 'db_error', 'Chưa lưu được. Thử lại sau ít phút.');
  return r.json[0];
};
/** Yêu cầu ghi công khai phải đến từ chính trang này (chặn trang khác gửi thay khách). */
const sameOrigin = (req) => {
  const o = req.headers.origin; if (!o) return;
  let h = ''; try { h = new URL(o).host; } catch { /* bỏ qua */ }
  if (h !== (req.headers['x-forwarded-host'] || req.headers.host)) throw new HttpError(403, 'forbidden', 'Yêu cầu bị từ chối.');
};
const usedToday = async () => must(await rest('GET', `health_checks?verified_day=eq.${vnDay()}&select=id`)).length;

// Admission-only readiness gate. Reads metadata from the required tables, never
// dispatches work. This is not a scheduler, mail delivery, or provider health probe.
async function backgroundStorageReady(){
  if(process.env.HC_BACKGROUND_ENABLED!=='1')return true;
  if(!process.env.JOBS_SECRET)return false;
  try{
    const checks=await Promise.all([
      rest('GET','hc_background_jobs?select=hc_id&limit=1'),
      rest('GET','hc_mail_outbox?select=hc_id&limit=1'),
      rest('GET','hc_usage_events?select=id&limit=1')
    ]);
    return checks.every(r=>rows(r)!==null);
  }catch{return false;}
}
async function requireBackgroundStorage(){
  if(!await backgroundStorageReady())throw new HttpError(503,'queue_unavailable','Máy chủ xử lý nền chưa sẵn sàng. Vui lòng thử lại sau.');
}


/** GET /api/hc?op=config – khóa site Turnstile (công khai), AI sẽ hỏi, còn lượt hôm nay không. */
export const config = route(async (req, res) => {
  allowMethods(req, ['GET']);
  const engines = hcEngines();
  let admission=admissionPaused()?'paused':engines.length?'open':'unavailable';
  try{if(admission==='open'){
    if(!await backgroundStorageReady())admission='unavailable';
    else if((await usedToday())>=dailyCap())admission='daily_cap';
  }}catch{admission='unavailable';}
  ok(res, { turnstileSiteKey: process.env.TURNSTILE_SITE_KEY || null, engines: engines.map((e) => ({ id: e, label: ENGINE_LABEL[e] })), questions: QIDS.length, open:admission==='open',admission });
});

/** POST /api/hc?op=lead – biểu mẫu đặt lịch tư vấn trên landing. */
export const lead = route(async (req, res) => {
  allowMethods(req, ['POST']);
  sameOrigin(req);
  await limitIp(req, 'lead', 5, 10 * 60_000, { shared: true });
  const b = await readJson(req, 20_000);
  await verifyTurnstile(req, b.turnstile);
  const f = cleanLeadForm(b), at = attribution(b);
  const row = await insert1('leads', { source: 'form', ...f, brand: f.company || null, consent_at: new Date().toISOString(), consent_text: CONSENT_FORM, ...at, ip_hash: ipHash(req) });
  await notifySales(`🆕 Lead mới từ brand.ai.vn: ${f.company || f.name}`, [
    ...customerRows(f), '',
    { icon: '📦', label: 'Gói quan tâm', value: f.package }, { icon: '📝', label: 'Ghi chú', value: f.note },
    { icon: '📍', label: 'Nguồn', value: at.ai_referrer || at.utm.utm_source },
  ], [{ text: '🗂 Mở trong công cụ', url: `${appUrl()}/?lead=${row.id}` }, f.website && { text: '🌐 Website', url: f.website }]);
  ok(res, { ok: true });
});

/** POST /api/hc?op=start – đăng ký Health Check; gửi email xác minh. */
export const start = route(async (req, res) => {
  allowMethods(req, ['POST']);
  sameOrigin(req);
  if(admissionPaused())throw new HttpError(503,'admission_paused','Tạm dừng tiếp nhận lượt kiểm tra mới. Vui lòng quay lại sau.');
  await limitIp(req, 'hc-start', 5, 10 * 60_000, { shared: true });
  const b = await readJson(req, 20_000);
  await verifyTurnstile(req, b.turnstile);
  const f = cleanHcForm(b), domain = domainOf(f.website), at = attribution(b);
  if (!hcEngines().length) throw new HttpError(503, 'not_configured', 'Dịch vụ kiểm tra chưa sẵn sàng.');
  await requireBackgroundStorage();
  const token = newT(), hash = hashT(token);
  const registered = await rpc('hc_register',{p_lead:{...f,name:f.name||null,company:f.company||null,phone:f.phone||null,consent_text:CONSENT_TEXT,...at,ip_hash:ipHash(req)},p_domain:domain,p_hash:hash,p_days:cooldownDays()});
  if(registered.status>=300||!registered.json?.code)throw new HttpError(502,'db_error','Chưa lưu được đăng ký. Vui lòng thử lại.');
  const registration=registered.json;
  if(registration.code==='recent_check')throw new HttpError(409,'recent_check',`Tên miền ${domain} đã được kiểm tra trong ${cooldownDays()} ngày qua. Vui lòng liên hệ NetSpace.`);
  if(registration.code==='resend_wait')throw new HttpError(429,'resend_wait','Vui lòng đợi 60 giây trước khi gửi lại email.');
  if(registration.code==='already_running')throw new HttpError(409,'already_running','Lượt kiểm tra đang chạy. Vui lòng mở lại đường dẫn trong email.');
  if(registration.code==='too_many_requests')throw new HttpError(429,'too_many_requests','Email này đã đăng ký nhiều lần trong 24 giờ.');
  if(registration.code!=='ok')throw new HttpError(502,'db_error','Chưa lưu được đăng ký.');
  const link = `${siteUrl()}/kiem-tra#v=${token}`;
  const body = mailBody(`Xác nhận để chạy AI Health Check cho ${f.brand}`, [
    `Chào ${f.name || 'anh/chị'},`, `Bấm nút dưới đây để bắt đầu kiểm tra ${f.brand} (${domain}) trên ${hcEngines().map((e) => ENGINE_LABEL[e]).join(', ')}. ${process.env.HC_BACKGROUND_ENABLED==='1'?'Hệ thống xử lý trên máy chủ và gửi kết quả qua email. Bạn có thể đóng trang.':'Quá trình mất khoảng 2–3 phút; hãy giữ trang mở đến khi xong.'}`,
    'Đường dẫn có hiệu lực trong 24 giờ. Nếu anh/chị không đăng ký, hãy bỏ qua email này.' ], { href: link, label: 'Bắt đầu kiểm tra' });
  const sent = await email({ to: f.email, subject: `Xác nhận AI Health Check cho ${f.brand}`, ...body });
  if(!sent.sent) await rest('PATCH',`health_checks?id=eq.${registration.id}&verify_hash=eq.${hash}&status=eq.pending`,{body:{verify_sent_at:null}});
  ok(res, { ok: true, emailSent: sent.sent, ...(devMode() && !sent.sent ? { devVerifyUrl: link } : {}) });
});

/** POST /api/hc?op=verify – mở phiên từ đường dẫn trong email. */
export const verify = route(async (req, res) => {
  allowMethods(req, ['POST']);
  sameOrigin(req);
  await limitIp(req, 'hc-verify', 20, 10 * 60_000, { shared: true });
  const b = await readJson(req, 2_000), token = String(b.token || '');
  if (!/^[A-Za-z0-9_-]{30,100}$/.test(token)) throw new HttpError(400, 'bad_link', 'Đường dẫn không hợp lệ.');
  const hc = must(await rest('GET', `health_checks?verify_hash=eq.${hashT(token)}&select=*`))[0];
  if (!hc) throw new HttpError(404, 'bad_link', 'Đường dẫn không hợp lệ hoặc đã được dùng.');
  if (hc.status === 'done') { if (!isLive(hc)) throw new HttpError(410, 'report_expired', 'Báo cáo đã hết hạn hoặc bị thu hồi.'); return ok(res, { done: true, reportUrl: `/r/${hc.report_token}`, brand: hc.brand }); }
  if (hc.status === 'failed') throw new HttpError(410, 'hc_failed', 'Lượt kiểm tra này không hoàn tất. Hãy đăng ký lại.');
  if (Date.parse(hc.verify_expires_at) < Date.now()) throw new HttpError(410, 'link_expired', 'Đường dẫn đã quá 24 giờ. Hãy đăng ký lại.');
  const engines = hc.status === 'running' && hc.engines && hc.engines.length ? hc.engines : hcEngines();
  if (!engines.length) throw new HttpError(503, 'not_configured', 'Hệ thống tạm chưa sẵn sàng. Thử lại sau.');
  const background = process.env.HC_BACKGROUND_ENABLED === '1';
  if(background&&!process.env.JOBS_SECRET)throw new HttpError(503,'queue_unavailable','Máy chủ xử lý nền chưa sẵn sàng.');
  const session=newT(), sessionHash=hashT(session);
  if(hc.status==='pending'){
    if(admissionPaused())throw new HttpError(503,'admission_paused','Tạm dừng tiếp nhận lượt kiểm tra mới. Vui lòng quay lại sau.');
    await requireBackgroundStorage();
    const admitted=await rpc(background?'hc_admit_background':'hc_admit',{p_id:hc.id,p_verify_hash:hashT(token),p_session_hash:sessionHash,p_day:vnDay(),p_cap:dailyCap(),p_days:cooldownDays(),p_engines:engines,p_calls:engines.length*(QIDS.length+3)});
    if(admitted.status>=300||!admitted.json?.code)throw new HttpError(502,'db_error','Chưa mở được phiên kiểm tra.');
    if(admitted.json.code==='daily_cap')throw new HttpError(429,'daily_cap','Hôm nay đã hết lượt kiểm tra miễn phí. Vui lòng mở lại đường dẫn vào ngày mai nếu còn hạn.');
    if(admitted.json.code==='recent_check')throw new HttpError(409,'recent_check','Tên miền đã có lượt kiểm tra gần đây hoặc đang chạy.');
    if(admitted.json.code!=='ok')throw new HttpError(409,'conflict','Phiên đang được mở ở nơi khác. Tải lại trang.');
  }else if(!background){
    const up=await rest('PATCH',`health_checks?id=eq.${hc.id}&status=eq.running&verify_hash=eq.${hashT(token)}`,{body:{session_hash:sessionHash,session_expires_at:new Date(Date.now()+2*3600_000).toISOString()},prefer:'return=representation'});
    if(!rows(up)||!up.json.length)throw new HttpError(409,'conflict','Phiên đang được mở ở nơi khác. Tải lại trang.');
  }
  if(background){
    // Pending admissions already enqueue atomically. Repair missing jobs from older deployments on resume.
    if(hc.status==='running'){
    const enq=await rest('POST','hc_background_jobs?on_conflict=hc_id',{body:{hc_id:hc.id},prefer:'resolution=ignore-duplicates,return=minimal'});
    if(enq.status>=300)throw new HttpError(503,'queue_unavailable','Chưa đưa được kiểm tra vào hàng đợi. Vui lòng thử lại.');
    }
    kickHealthCheck();
  }
  ok(res, { session: background ? null : session, background, brand: hc.brand, website: hc.website, engines: engines.map((e) => ({ id: e, label: ENGINE_LABEL[e] })), qids: QIDS });
});

/** POST /api/hc?op=scan – quét kỹ thuật website (không tốn lượt AI). */
export const scan = route(async (req, res) => {
  allowMethods(req, ['POST']);
  sameOrigin(req);
  const hc = await hcFromSession(req);
  if(process.env.HC_BACKGROUND_ENABLED==='1')throw new HttpError(409,'background_enabled','Kiểm tra đang chạy trên máy chủ. Mở lại email để theo dõi.');
  ok(res, await scanCore(hc));
});
async function scanCore(hc,lease=null) {
  if (hc.scan && !hc.scan.error) return { ok: true, cached: true };
  let result;
  // Đo tốc độ (Google PageSpeed, 20–40 giây) chạy song song với bước quét website ngay từ đầu
  let speed = null; try { speed = startPageSpeed(normalizeTarget(hc.website).href); } catch { speed = null; }
  try { result = await runScan(normalizeTarget(hc.website)); } catch (e) { result = { error: String((e && e.message) || 'Không quét được website.').slice(0, 300) }; }
  // Tín hiệu bổ sung không tốn token (kênh chính thức, Wikidata, tuổi tên miền, PageSpeed, Knowledge Graph); lỗi không làm hỏng lượt quét
  if (!result.error) { try { result.signals = await collectSignals(hc, result, { speed }); } catch { result.signals = null; } }
  if(lease){await fencedWrite('hc_save_scan',{p_id:hc.id,p_lease:lease,p_scan:result});return {ok:!result.error};}
  const saved = await rest('PATCH', `health_checks?id=eq.${hc.id}`, { body: { scan: result } });
  if (saved.status >= 300) throw new HttpError(502, 'db_error', 'Chưa lưu được kết quả quét.');
  return { ok: !result.error };
}

/** POST /api/hc?op=probe – hỏi MỘT câu cố định tới MỘT AI. Câu hỏi do máy chủ tạo, không nhận văn bản tự do từ trình duyệt. */
export const probe = route(async (req, res) => {
  allowMethods(req, ['POST']);
  sameOrigin(req);
  await limitIp(req, 'hc-probe', 80, 10 * 60_000);
  const hc = await hcFromSession(req);
  if(process.env.HC_BACKGROUND_ENABLED==='1')throw new HttpError(409,'background_enabled','Kiểm tra đang chạy trên máy chủ. Mở lại email để theo dõi.');
  ok(res, await probeCore(hc, await readJson(req, 2_000)));
});
async function probeCore(hc, b, lease = null, workerDeadline = Infinity) {
  const qid=String(b.qid||''), engine=String(b.engine||'');
  if (!QIDS.includes(qid) || !(hc.engines || []).includes(engine)) throw new HttpError(400, 'bad_probe', 'Câu hỏi hoặc AI không hợp lệ.');
  const prev = must(await rest('GET', `health_check_answers?hc_id=eq.${hc.id}&qid=eq.${qid}&engine=eq.${engine}&select=id,error`))[0];
  if (prev && !prev.error) return { qid, engine, ok: true, cached: true };
  if (prev && b.retry !== true) return { qid, engine, ok: false, cached: true };
  // Preserve enough calls for one judge attempt per engine.
  if (prev && hc.calls_used >= hc.calls_limit - hc.engines.length) return { qid, engine, ok: false, cached: true, retryExhausted: true };
  if(lease) await assertWorkerLease(hc.id,lease);
  // Health Check luôn kiểm tra trong phạm vi Việt Nam (câu lệnh phạm vi + vị trí tìm kiếm).
  const options={prompt: QUESTIONS[qid].replace('{brand}', hc.brand), system: PROBE_SYSTEM, web:true, market: DEFAULT_MARKET,
    maxTokens:envInt(`PROBE_MAX_TOKENS_${engine.toUpperCase()}`,PROBE_TOKENS[engine]),model:hcModel(engine),deadline:Math.min(Date.now()+100_000,workerDeadline),
    ...(lease?{retries:0,maxRetries:0,...hcSearchOptions(engine)}:{})};
  await chargeHcAttempt(hc,lease,{stage:'probe',engine,...options});
  let row, usageEvent;
  try {
    const r = await ask(engine, options);
    if(lease) usageEvent={id:crypto.randomUUID(),hc_id:hc.id,stage:'probe',engine,model:r.model||hcModel(engine),...usageRecord(r)};
    const text = String(r.text || '').trim().slice(0, 6000);
    row = text ? { text, sources: (r.sources || []).slice(0, 15), model: r.model || null, error: null } : { error: 'empty_response' };
  } catch (e) { row = { error: String((e && e.code) || 'error').slice(0, 60) }; }
  if(lease){
    const saved=await rpc('hc_save_probe',{p_id:hc.id,p_lease:lease,p_engine:engine,p_qid:qid,p_result:row});
    if(saved.status>=300)throw new HttpError(502,'db_error','Chưa lưu được câu trả lời AI.');
    if(saved.json!==true)throw new HttpError(409,'lease_lost','Worker lease expired');
    if(usageEvent)await saveUsage(usageEvent);
    return {qid,engine,ok:!row.error};
  }
  const saved = prev ? await rest('PATCH', `health_check_answers?id=eq.${prev.id}&error=not.is.null`, { body: row }) : await rest('POST', 'health_check_answers?on_conflict=hc_id,qid,engine', { body: { hc_id: hc.id, qid, engine, ...row }, prefer: 'resolution=ignore-duplicates,return=minimal' });
  if (saved.status >= 300) throw new HttpError(502, 'db_error', 'Chưa lưu được câu trả lời AI.');
  return { qid, engine, ok: !row.error };
}

/** POST /api/hc?op=finish – chấm, lập báo cáo, gửi email cho khách và báo sales. */
export const finish = route(async (req, res) => {
  allowMethods(req, ['POST']);
  sameOrigin(req);
  const hc = await hcFromSession(req);
  if(process.env.HC_BACKGROUND_ENABLED==='1')throw new HttpError(409,'background_enabled','Kiểm tra đang chạy trên máy chủ. Mở lại email để theo dõi.');
  ok(res, await finishCore(hc));
});
async function finishCore(hc,lease=null) {
  const answers = must(await rest('GET', `health_check_answers?hc_id=eq.${hc.id}&select=qid,engine,text,sources,error`));
  if (!answers.some((a) => a.text && !a.error)) throw new HttpError(409, 'no_answers', 'Chưa có câu trả lời nào từ AI. Thử chạy lại.');
  const expected = (hc.engines || []).length * QIDS.length;
  if (answers.filter(a => a.text && !a.error).length < Math.ceil(expected / 2)) throw new HttpError(409, 'insufficient_answers', 'Chưa đủ dữ liệu AI để lập báo cáo.');
  const judged = {}, judgeDeadline = Date.now() + 85_000;
  const judgeEngine = async (e) => {
    const list = answers.filter((a) => a.engine === e && a.text && !a.error).sort((x, y) => x.qid.localeCompare(y.qid));
    if (!list.length || Date.now() >= judgeDeadline) return;
    try {
      const prompt = judgePrompt(hc, e, list), inputHash = hashT(prompt);
      const cache = must(await rest('GET', `health_check_judgments?hc_id=eq.${hc.id}&engine=eq.${e}&input_hash=eq.${inputHash}&select=result`))[0];
      if (cache) { judged[e] = cache.result; return; }
      const r = await judgeOrWrite({ email: 'health-check', model: hcJudgeModel() || MODELS().judge, prompt, json: true, maxTokens: 1500, deadline: judgeDeadline, validate: x => Array.isArray(x) && x.length === list.length && new Set(x.map(v => v?.id)).size === list.length && x.every(v => v && list.some(a => a.qid === v.id) && typeof v.knows === 'boolean' && Number.isFinite(v.accuracy) && v.accuracy >= 0 && v.accuracy <= 4) },
        { bump: async (_email,_n,candidate,options) => { if(lease)await assertWorkerLease(hc.id,lease);await chargeHcAttempt(hc,lease,{stage:'judge',engine:candidate.engine,...options}); return {}; }, onUsage:async(result,candidate)=>{if(lease)await saveUsage({id:crypto.randomUUID(),hc_id:hc.id,stage:'judge',engine:candidate.engine,model:result.model||candidate.id,...usageRecord(result)});} });
      const result = Object.fromEntries(r.json.map(x => [x.id,x]));
      if(lease){await fencedWrite('hc_save_judgment',{p_id:hc.id,p_lease:lease,p_engine:e,p_hash:inputHash,p_result:result});judged[e]=result;return;}
      const saved = await rest('POST','health_check_judgments?on_conflict=hc_id,engine,input_hash',{body:{hc_id:hc.id,engine:e,input_hash:inputHash,result},prefer:'resolution=ignore-duplicates,return=minimal'});
      if(saved.status>=300)throw new HttpError(502,'db_error','Chưa lưu được kết quả chấm điểm.');
      judged[e] = result;
    } catch (err) { if(budgetError(err))throw err; judged[e] = {}; }
  };
  const queue = [...(hc.engines || [])];
  // Let every in-flight judge settle before releasing the worker lease.
  const judgeResults=await Promise.allSettled(Array.from({length: Math.min(3, queue.length)},async()=>{while(queue.length)await judgeEngine(queue.shift());}));
  const judgeFailure=judgeResults.find(x=>x.status==='rejected');
  if(judgeFailure)throw judgeFailure.reason;
  const report = buildReport(hc, answers, judged), token = newT();
  if (report.coverage.judged < Math.ceil(expected / 2)) throw new HttpError(409, 'insufficient_judgments', 'Chưa đủ dữ liệu được chấm điểm. Vui lòng chạy tiếp hoặc liên hệ tư vấn.');
  if(lease)await assertWorkerLease(hc.id,lease);
  if(lease)await fencedWrite('hc_complete_report',{p_id:hc.id,p_lease:lease,p_report:report,p_token:token,p_expires:new Date(Date.now()+REPORT_DAYS()*86400_000).toISOString()});
  else {
  const up = await rest('PATCH', `health_checks?id=eq.${hc.id}&status=eq.running`, { body: { status: 'done', report, report_token: token, finished_at: new Date().toISOString(), report_expires_at: new Date(Date.now() + REPORT_DAYS() * 86400_000).toISOString(), session_hash: null }, prefer: 'return=representation' });
  if (!rows(up) || !up.json.length) throw new HttpError(409, 'conflict', 'Báo cáo đã được lập ở một phiên khác.');
  }
  const url = `${siteUrl()}/r/${token}`;
  if (hc.lead_id) await rest('PATCH', `leads?id=eq.${hc.lead_id}&status=eq.new`, { body: { status: 'health_check', updated_at: new Date().toISOString() } });
  const mail = hcResultMail(hc, report, url, REPORT_DAYS());
  await Promise.all([
    ...(lease?[]:[email({ to: hc.email, ...mail })]),
    notifySales(`✅ AI Health Check xong: ${hc.brand}`, [
      ...customerRows(await customerOf(hc)), '',
      { icon: '📊', label: 'Kết quả', value: report.summary }, { icon: '👉', label: 'Việc nên làm đầu tiên', value: report.actions[0] },
    ], hcButtons(hc, url)),
  ]);
  return { reportUrl: `/r/${token}` };
}

/* ---------- tin báo sales ---------- */
/** Thông tin khách cho tin Telegram: lấy từ lead (tên, chức danh, công ty, điện thoại); thiếu thì dùng dữ liệu của lượt kiểm tra. */
async function customerOf(hc) {
  let l = {};
  if (hc.lead_id) { try { const r = await rest('GET', `leads?id=eq.${encodeURIComponent(hc.lead_id)}&select=name,title,company,phone,email,website`); if (r.status < 300 && Array.isArray(r.json) && r.json[0]) l = r.json[0]; } catch {} }
  return { name: l.name, title: l.title, company: l.company || hc.brand, phone: l.phone, email: l.email || hc.email, website: hc.website || l.website };
}
/** Nút: xem báo cáo (nv=1 để người nội bộ đã đăng nhập không bị tính là lượt xem của khách), mở trong công cụ, website. */
const hcButtons = (hc, reportUrl) => [
  reportUrl && { text: '📄 Xem báo cáo', url: reportUrl + '?nv=1' },
  { text: '🗂 Mở trong công cụ', url: hc.lead_id ? `${appUrl()}/?lead=${hc.lead_id}` : appUrl() },
  hc.website && { text: '🌐 Website', url: hc.website },
];

/* ---------- báo cáo công khai ---------- */
const TOKEN_RE = /^[A-Za-z0-9_-]{30,100}$/;
const expiresOf = (hc) => hc.report_expires_at || (hc.finished_at ? new Date(Date.parse(hc.finished_at) + REPORT_DAYS() * 86400_000).toISOString() : null);
const isLive = (hc) => hc && hc.status === 'done' && hc.report && !hc.report_revoked && (!expiresOf(hc) || Date.parse(expiresOf(hc)) > Date.now());
async function hcByReport(t) {
  if (!TOKEN_RE.test(t)) return null;
  return must(await rest('GET', `health_checks?report_token=eq.${t}&status=eq.done&select=id,lead_id,brand,website,email,status,report,report_revoked,report_expires_at,finished_at`))[0] || null;
}
const device = (ua) => (/ipad|tablet/i.test(ua) ? 'máy tính bảng' : /mobi|iphone|android/i.test(ua) ? 'điện thoại' : 'máy tính');

/** GET /api/hc?op=report&t=… – dữ liệu báo cáo (không lộ email khách); ghi lượt xem, báo sales lần xem đầu. nv=1: người nội bộ xem, không tính. */
export const report = route(async (req, res) => {
  allowMethods(req, ['GET']);
  await limitIp(req, 'hc-report', 60, 10 * 60_000);
  const hc = await hcByReport(String((req.query && req.query.t) || ''));
  if (!hc) throw new HttpError(404, 'not_found', 'Không tìm thấy báo cáo.');
  if (!isLive(hc)) throw new HttpError(410, 'report_expired', hc.report_revoked ? 'Báo cáo này đã được thu hồi.' : 'Đường dẫn báo cáo đã hết hạn.');
  let internal = false;
  if (String(req.query.nv || '') === '1') { try { const { requireUser } = await import('./auth.js'); await requireUser(req, res); internal = true; } catch {} }
  if (!internal) {
    try {
      const v = await rpc('hc_report_view', { p_token: req.query.t, p_device: device(String(req.headers['user-agent'] || '')), p_ip: ipHash(req) });
      const row = v.status < 300 && Array.isArray(v.json) ? v.json[0] : null;
      if (row && row.o_counted && Number(row.o_views) === 1) {
        await notifySales(`👀 Khách vừa mở báo cáo lần đầu: ${hc.brand}`, [
          ...customerRows(await customerOf(hc)), '',
          { icon: '📊', label: 'Kết quả', value: hc.report.summary }, { icon: '📱', label: 'Thiết bị', value: device(String(req.headers['user-agent'] || '')) },
        ], hcButtons(hc, `${siteUrl()}/r/${req.query.t}`), { telegramOnly: true });
      }
    } catch (e) { console.error('[report_view]', e && e.message); }
  }
  ok(res, { ...publicReport(hc), expiresAt: expiresOf(hc) });
});

/* Trang báo cáo kèm thẻ xem trước (Zalo, Facebook không chạy JavaScript khi đọc đường dẫn). Không tính lượt xem. */
let pageTpl = null;
const pageHtml = () => (pageTpl ??= fs.readFileSync(new URL('../../public/site/report.html', import.meta.url), 'utf8'));
/** Tên các AI đã trả lời trong báo cáo (để mô tả và ảnh chia sẻ không ghi sai số nền tảng). */
const shareEngines = (rep) => {
  const list = ((rep && rep.engines) || []).filter((e) => e && e.answered).map((e) => e.label).filter(Boolean);
  return list.length ? list : hcEngines().map((e) => ENGINE_LABEL[e]);
};
const escH = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** GET /api/hc?op=page&t=… (brand.ai.vn/r/<mã>) */
export const page = route(async (req, res) => {
  allowMethods(req, ['GET']);
  const t = String((req.query && req.query.t) || '');
  let hc = null; try { hc = await hcByReport(t); } catch { /* trang vẫn hiển thị và tự báo lỗi */ }
  const live = isLive(hc), url = `${siteUrl()}/r/${TOKEN_RE.test(t) ? t : ''}`;
  const title = live ? `Kết quả AI Health Check: ${hc.brand}` : 'Kết quả AI Health Check – brand.ai.vn';
  // Mô tả khi chia sẻ: chỉ số chính và đúng các AI đã trả lời trong báo cáo này
  const rep = live ? hc.report || {} : {}, rate = rep.recognition && rep.recognition.rate, ais = shareEngines(rep);
  const desc = !live ? 'AI Health Check miễn phí của brand.ai.vn: xem AI đang nói gì về thương hiệu của bạn.'
    : rate != null && Number.isFinite(rate) ? `AI nhận ra đúng ${hc.brand} trong ${Math.round(rate * 100)}% câu trả lời trên ${ais.length} nền tảng AI (${ais.join(', ')}). Xem chi tiết từng AI và việc nên làm trong báo cáo của brand.ai.vn.`
    : `AI đang nói gì về ${hc.brand} trên ${ais.join(', ')}. Báo cáo AI Health Check của brand.ai.vn.`;
  // Báo cáo hết hạn/không hợp lệ: dùng ảnh chung của AI Health Check
  const img = live ? `${siteUrl()}/api/hc?op=og&t=${t}` : `${siteUrl()}/site/assets/og-kiem-tra.jpg`;
  const meta = `<title>${escH(title)}</title>
<meta name="description" content="${escH(desc)}">
<meta property="og:type" content="website"><meta property="og:locale" content="vi_VN"><meta property="og:site_name" content="brand.ai.vn"><meta property="og:url" content="${escH(url)}">
<meta property="og:title" content="${escH(title)}"><meta property="og:description" content="${escH(desc)}">
<meta property="og:image" content="${escH(img)}"><meta property="og:image:type" content="${live ? 'image/png' : 'image/jpeg'}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="${escH(title)}">
<meta name="twitter:card" content="summary_large_image">`;
  const html = pageHtml().replace(/<title>[\s\S]*?<\/title>/, meta);
  res.statusCode = 200; res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.end(html);
});

/** GET /api/hc?op=og[&t=…] – ảnh xem trước PNG 1200×630 (chỉ tên thương hiệu và tỷ lệ AI nhận ra). */
export const og = route(async (req, res) => {
  allowMethods(req, ['GET']);
  await limitIp(req, 'hc-og', 120, 10 * 60_000);
  const t = String((req.query && req.query.t) || '');
  let hc = null; if (t) { try { hc = await hcByReport(t); } catch { /* ảnh chung */ } }
  const live = isLive(hc), r = live ? hc.report.recognition || {} : {};
  const png = await ogPng(live ? { brand: hc.brand, rate: r.rate, engines: shareEngines(hc.report) } : {});
  res.statusCode = 200; res.setHeader('Content-Type', 'image/png'); res.setHeader('Cache-Control', live ? 'public, max-age=600, s-maxage=3600' : 'public, max-age=86400');
  res.end(png);
});

/* Public progress only: the email verification token remains the read capability. */
export const progress = route(async(req,res)=>{
  allowMethods(req,['POST']);sameOrigin(req);await limitIp(req,'hc-progress',240,10*60_000);
  const b=await readJson(req,2000), token=String(b.token||'');
  if(!TOKEN_RE.test(token))throw new HttpError(401,'bad_link','Đường dẫn không hợp lệ.');
  const hc=must(await rest('GET','health_checks?verify_hash=eq.'+hashT(token)+'&select=*'))[0];
  if(!hc||Date.parse(hc.verify_expires_at)<=Date.now())throw new HttpError(410,'link_expired','Đường dẫn đã hết hạn.');
  if(hc.status==='done'){
    if(!isLive(hc))throw new HttpError(410,'report_expired','Báo cáo đã hết hạn hoặc bị thu hồi.');
    return ok(res,{done:true,reportUrl:'/r/'+hc.report_token});
  }
  const job=must(await rest('GET','hc_background_jobs?hc_id=eq.'+hc.id+'&select=status,error_code'))[0];
  if(!job)throw new HttpError(409,'queue_unavailable','Chưa có tác vụ kiểm tra.');
  const answers=must(await rest('GET','health_check_answers?hc_id=eq.'+hc.id+'&select=engine,qid,error'));
  ok(res,{status:job.status,failed:job.status==='failed',scanDone:!!hc.scan,scanOk:!!hc.scan&&!hc.scan.error,answers:answers.map(a=>({engine:a.engine,qid:a.qid,ok:!a.error})),error:job.status==='failed'?'Kiểm tra chưa hoàn tất. Vui lòng liên hệ NetSpace.':null});
});
let hcWorker=null;
function kickHealthCheck(){
  if(hcWorker||process.env.HC_BACKGROUND_ENABLED!=='1'||!process.env.JOBS_SECRET)return;
  hcWorker=(async()=>{
    const fast=process.env.HC_WORKER_DRAIN==='1',deadline=Date.now()+95000;
    try{
      if(fast)await drainStages(runHealthCheckWorker,{deadline});
      else await runHealthCheckWorker();
    }finally{
      // Keep time for mail retries; cron will wake a deferred outbox.
      if(!fast||deadline-Date.now()>=25000)await runMailWorker();
    }
  })().catch(e=>console.error('[hc-worker]',e instanceof HttpError?e.code:'worker_error')).finally(()=>{hcWorker=null;});
  try{waitUntil(hcWorker);}catch{}
}
export const tick = route(async(req,res)=>{
  allowMethods(req,['POST']);
  const actual=String(req.headers['x-jobs-secret']||''),expected=process.env.JOBS_SECRET||'';
  if(!expected||!crypto.timingSafeEqual(Buffer.from(hashT(actual)),Buffer.from(hashT(expected))))throw new HttpError(403,'forbidden','Yêu cầu bị từ chối.');
  kickHealthCheck();ok(res,{ok:true});
});
async function assertWorkerLease(id,lease){
 const jobs=must(await rest('GET','hc_background_jobs?hc_id=eq.'+id+'&lease_id=eq.'+lease+'&status=eq.running&select=lock_until'));
 if(!jobs.length||Date.parse(jobs[0].lock_until)<=Date.now())throw new HttpError(409,'lease_lost','Worker lease expired');
}
async function runHealthCheckWorker({deadline=Infinity}={}){
  const lease=crypto.randomUUID(), claim=await rpc('hc_background_claim',{p_lease:lease});
  if(claim.status!==200||!Array.isArray(claim.json))throw new HttpError(503,'queue_unavailable','Queue unavailable');
  const job=claim.json[0];if(!job)return;
  const patch=async(body)=>{const r=await rest('PATCH','hc_background_jobs?hc_id=eq.'+job.hc_id+'&lease_id=eq.'+lease,{body,prefer:'return=representation'});if(!rows(r)||!r.json.length)throw new Error('lease_lost');};
  try{
    const hc=must(await rest('GET','health_checks?id=eq.'+job.hc_id+'&select=*'))[0];
    if(!hc||hc.status!=='running'){await patch({status:hc?.status==='done'?'done':'failed',lock_until:null,lease_id:null});return;}
    // Do not dispatch unrelated jobs while an explicit one-job canary is armed.
    if(softCanaryMode()&&!softCanaryMatches(hc.id)){
      await patch({status:'queued',lock_until:null,lease_id:null,next_run:new Date(Date.now()+60000).toISOString()});return false;
    }
    if(Date.parse(hc.session_expires_at)<=Date.now())throw new HttpError(410,'session_expired','Expired job');
    // Drain cheap stages while retaining the full judgment window and a persistence reserve.
    const defer=async()=>{await patch({status:'queued',lock_until:null,lease_id:null});return false;};
    if(deadline-Date.now()<55000)return await defer();
    if(!hc.scan){await assertWorkerLease(hc.id,lease);await scanCore(hc,lease);}
    else{
      const answers=must(await rest('GET','health_check_answers?hc_id=eq.'+hc.id+'&select=engine,qid,error'));
      const tasks=planProbes(hc,QIDS,answers,probeBatchSize(process.env.HC_WORKER_BATCH_SIZE),{balanced:process.env.HC_WORKER_BALANCED_PROBES==='1'});
      if(tasks.length)await Promise.allSettled(tasks.map(t=>probeCore(hc,t,lease,deadline-5000))).then(rs=>{
        const bad=rs.find(r=>r.status==='rejected');
        if(bad)throw bad.reason;
      });
      else{if(!canFinalize(deadline))return await defer();await assertWorkerLease(hc.id,lease);await finishCore(hc,lease);await patch({status:'done',lock_until:null,lease_id:null,failures:0,error_code:null});return;}
    }
    await patch({status:'queued',lock_until:null,lease_id:null,failures:0,error_code:null,next_run:new Date().toISOString()});
    return true;
  }catch(e){
    if(e.code==='lease_lost'||e.message==='lease_lost')return;
    const n=Number(job.failures||0)+1, terminal=n>=3||budgetError(e)||['hc_limit','session_expired','insufficient_answers'].includes(e.code);
    await patch({status:terminal?'failed':'queued',error_code:e instanceof HttpError?String(e.code).slice(0,60):'worker_error',failures:n,lock_until:null,lease_id:null,next_run:new Date(Date.now()+retryDelay(n)).toISOString()});
  }
}

/** Read-only operational snapshot; never expose report tokens or customer data. */
export const monitor = route(async(req,res)=>{
  allowMethods(req,['GET']);
  const user=await requireUser(req,res);
  if(!user.isAdmin)throw new HttpError(403,'forbidden','Chỉ quản trị viên được xem trạng thái hệ thống.');
  const jobs=must(await rest('GET','hc_background_jobs?select=hc_id,status,failures,error_code,created_at,next_run,lock_until&order=created_at.desc&limit=100'));
  const ids=jobs.map(j=>j.hc_id).filter(id=>/^[0-9a-f-]{36}$/i.test(id));
  const checks=ids.length?must(await rest('GET','health_checks?id=in.('+ids.join(',')+')&select=id,calls_used,calls_limit,finished_at')):[];
  const byId=new Map(checks.map(h=>[h.id,h]));
  // Optional schema: an old deployment remains readable until migrations are approved.
  const budgetRows=new Map(),ledger=new Map();
  let budgetAvailable=false;
  if(ids.length){
   try{
    const br=await rest('GET','health_checks?id=in.('+ids.join(',')+')&select=id,budget_limit_microusd,budget_reserved_microusd');
    if(rows(br)&&br.json.every(h=>Object.hasOwn(h,'budget_limit_microusd')&&Object.hasOwn(h,'budget_reserved_microusd'))){
     for(const h of br.json)budgetRows.set(h.id,h);
     budgetAvailable=true;
     const guarded=br.json.filter(h=>h.budget_limit_microusd!==null).map(h=>h.id);
     if(guarded.length)for(let offset=0;offset<10000;offset+=500){
      const lr=await rest('GET','hc_budget_reservations?hc_id=in.('+guarded.join(',')+')&select=hc_id,attempt_id,upper_microusd&order=attempt_id.asc&limit=500&offset='+offset);
      if(!rows(lr)){budgetAvailable=false;break;}
      for(const entry of lr.json){if(!ledger.has(entry.hc_id))ledger.set(entry.hc_id,[]);ledger.get(entry.hc_id).push(entry);}
      if(lr.json.length<500)break;
      if(offset===9500)budgetAvailable=false;
     }
    }
   }catch{budgetAvailable=false;}
  }
  const usage=new Map(), mail=new Map();
  let usageAvailable=true,mailAvailable=true,traceAvailable=process.env.HC_GATEWAY_TRACE_ENABLED==='1';
  if(ids.length){
    const mr=await rest('GET','hc_mail_outbox?hc_id=in.('+ids.join(',')+')&select=hc_id,status,attempts');
    if(rows(mr))for(const m of mr.json)mail.set(m.hc_id,m);else mailAvailable=false;
    for(let offset=0;offset<10000;offset+=500){
      const path='hc_usage_events?hc_id=in.('+ids.join(',')+')&select=id,hc_id,engine,model,input_tokens,output_tokens,searches';
      const page='&order=id.asc&limit=500&offset='+offset;
      let ur=await rest('GET',path+(traceAvailable?',gateway_generation_ids':'')+page);
      if(traceAvailable&&!rows(ur)){traceAvailable=false;ur=await rest('GET',path+page);}
      if(!rows(ur)){usageAvailable=false;break;}
      for(const u of ur.json){if(!usage.has(u.hc_id))usage.set(u.hc_id,[]);usage.get(u.hc_id).push(u);}
      if(ur.json.length<500)break;
      if(offset===9500)usageAvailable=false;
    }
  }
  const snapshot=jobs.map(j=>({id:j.hc_id,status:j.status,failures:j.failures,errorCode:j.error_code,createdAt:j.created_at,nextRun:j.next_run,lockUntil:j.lock_until,callsUsed:byId.get(j.hc_id)?.calls_used??null,callsLimit:byId.get(j.hc_id)?.calls_limit??null,finishedAt:byId.get(j.hc_id)?.finished_at??null,usage:usageAvailable?summarizeUsage(usage.get(j.hc_id)||[],MODEL_OPTIONS):null,mail:mailAvailable?(mail.get(j.hc_id)||null):null,budget:budgetAvailable?summarizeBudgetEvidence(budgetRows.get(j.hc_id),ledger.get(j.hc_id)||[]):{state:'unavailable'},generationCoverage:usageAvailable&&traceAvailable?summarizeGenerationCoverage(usage.get(j.hc_id)||[]):null}));
  ok(res,{scope:'latest_100',pricingDate:PRICING_DATE,usageAvailable,mailAvailable,budgetAvailable,traceAvailable,jobs:snapshot,sample:summarizeMonitorSample(snapshot),health:monitorAlerts(snapshot,Date.now(),{usageAvailable,mailAvailable})});
});

function usageRecord(result){
 const u=usageNumbers(result);
 return {input_tokens:u.inputTokens,output_tokens:u.outputTokens,searches:u.searches,
  ...(process.env.HC_GATEWAY_TRACE_ENABLED==='1'?{gateway_generation_ids:Array.isArray(result.gatewayGenerationIds)?result.gatewayGenerationIds:[]}:{})};
}
async function saveUsage(event){
 try{
  const r=await rest('POST','hc_usage_events?on_conflict=id',{body:event,prefer:'resolution=ignore-duplicates,return=minimal'});
  if(r.status>=300)console.warn('[hc-usage] persistence_failed');
 }catch{console.warn('[hc-usage] persistence_failed');}
}
async function runMailWorker(){
 const lease=crypto.randomUUID(), claim=await rpc('hc_claim_mail',{p_lease:lease});
 if(claim.status!==200||!Array.isArray(claim.json))throw new HttpError(503,'mail_queue_unavailable','Mail queue unavailable');
 const job=claim.json[0];if(!job)return;
 const patch=async(body)=>{const r=await rest('PATCH','hc_mail_outbox?hc_id=eq.'+job.hc_id+'&lease_id=eq.'+lease,{body:{...body,lease_id:null,lock_until:null},prefer:'return=representation'});if(!rows(r)||!r.json.length)throw new HttpError(409,'lease_lost','Mail lease expired');};
 const hc=must(await rest('GET','health_checks?id=eq.'+job.hc_id+'&select=*'))[0];
 if(!hc||hc.status!=='done'||!isLive(hc)){await patch({status:'failed'});return;}
 const report=hc.report,url=siteUrl()+'/r/'+hc.report_token;
 const mail=hcResultMail(hc,report,url,null);
 if(Date.parse(job.lock_until)<=Date.now())throw new HttpError(409,'lease_lost','Mail lease expired');
 const result=await email({to:hc.email,...mail});
 await patch(result.sent?{status:'sent',sent_at:new Date().toISOString()}:{status:job.attempts>=5?'failed':'queued',next_run:new Date(Date.now()+retryDelay(job.attempts)).toISOString()});
}

async function fencedWrite(name,args){const r=await rpc(name,args);if(r.status>=300)throw new HttpError(502,'db_error','Không lưu được kết quả.');if(r.json!==true)throw new HttpError(409,'lease_lost','Worker lease expired');}
