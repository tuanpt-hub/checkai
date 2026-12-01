import { route, ok, allowMethods, readJson, HttpError } from './util.js';
import { requireUser } from './auth.js';
import { rest, rpc } from './supabase.js';
import { siteUrl } from './notify.js';
import { activeStaff } from './op-users.js';

const PAGE = 200;

export const STATUSES = ['new', 'contacted', 'health_check', 'audit', 'transformation', 'intelligence', 'lost'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** GET /api/leads – khách tiềm năng mới nhất, kèm tóm tắt Health Check (nếu có). */
export const list = route(async (req, res) => {
  allowMethods(req, ['GET']);
  await requireUser(req, res);
  const st=String(req.query?.status||''), before=String(req.query?.before||''), beforeId=String(req.query?.beforeId||'');
  const timeOK=/^\d{4}-\d{2}-\d{2}T[\d:.]+(?:Z|[+-]\d{2}:?\d{2})$/.test(before)&&Number.isFinite(Date.parse(before));
  if ((before&&!timeOK)||(beforeId&&(!timeOK||!UUID.test(beforeId)))) throw new HttpError(400,'bad_cursor','Con trỏ phân trang không hợp lệ.');
  const cursor=beforeId ? '&or='+encodeURIComponent('(created_at.lt.'+before+',and(created_at.eq.'+before+',id.lt.'+beforeId+'))') : before ? '&created_at=lt.'+encodeURIComponent(before) : '';
  const filter=(STATUSES.includes(st)?'&status=eq.'+st:'')+cursor;
  const [r, grouped]=await Promise.all([rest('GET','leads?select=*&order=created_at.desc,id.desc&limit='+ (PAGE+1)+filter),rpc('lead_counts',{})]);
  if(r.status!==200||!Array.isArray(r.json))throw new HttpError(502,'db_error','Không đọc được danh sách khách tiềm năng.');
  const hasMore=r.json.length>PAGE, leads=r.json.slice(0,PAGE).map(({ip_hash,...x})=>x);
  let counts={total:0,byStatus:{},byOwner:{},unassigned:0};
  if(grouped.status===200&&grouped.json&&typeof grouped.json.total==='number')counts=grouped.json;
  else if(grouped.json?.code==='PGRST202'||grouped.status===404){
    // Compatibility during rollout: retrieve every page, not just the first 1000 rows.
    let owner=true;
    for(let offset=0;;offset+=500){
      let result=await rest('GET','leads?select='+(owner?'id,status,assigned_to':'id,status')+'&order=id.asc&limit=500&offset='+offset);
      if(owner&&result.status===400&&result.json?.code==='42703'){owner=false;result=await rest('GET','leads?select=id,status&order=id.asc&limit=500&offset='+offset);}
      if(result.status!==200||!Array.isArray(result.json))throw new HttpError(502,'db_error','Không đọc được thống kê khách tiềm năng.');
      for(const x of result.json){counts.total++;counts.byStatus[x.status]=(counts.byStatus[x.status]||0)+1;if(x.assigned_to)counts.byOwner[x.assigned_to]=(counts.byOwner[x.assigned_to]||0)+1;else counts.unassigned++;}
      if(result.json.length<500)break;
    }
  }else throw new HttpError(502,'db_error','Không đọc được thống kê khách tiềm năng.');
  const ids = leads.map((l) => l.id).filter((id) => UUID.test(id));
  let hcs = [];
  if (ids.length) {
    const h = await rest('GET', `health_checks?lead_id=in.(${ids.join(',')})&select=id,lead_id,status,created_at,finished_at,domain,report,report_token,report_expires_at,report_revoked,view_count,first_viewed_at,last_viewed_at&order=created_at.desc`);
    if (h.status === 200 && Array.isArray(h.json)) hcs = h.json;
  }
  for (const l of leads) {
    const hc = hcs.find((x) => x.lead_id === l.id);
    l.hc = hc ? { status: hc.status, created_at: hc.created_at, finished_at: hc.finished_at, domain: hc.domain,
      reportUrl: hc.report_token ? `${siteUrl()}/r/${hc.report_token}` : null,
      summary: hc.report ? hc.report.summary : null, recognition: hc.report ? hc.report.recognition : null,
      accuracy: hc.report ? hc.report.accuracy : null, actions: hc.report ? hc.report.actions : [],
      expiresAt: hc.report_expires_at, revoked: !!hc.report_revoked, views: hc.view_count || 0, firstViewedAt: hc.first_viewed_at, lastViewedAt: hc.last_viewed_at } : null;
  }
  ok(res, { leads, statuses: STATUSES, hasMore, counts });
});

/** POST /api/leads?op=update – đổi trạng thái, ghi chú nội bộ, gắn audit đã tạo từ lead. */
export const update = route(async (req, res) => {
  allowMethods(req, ['POST']);
  const user = await requireUser(req, res);
  const b = await readJson(req, 10_000);
  if (!UUID.test(String(b.id || ''))) throw new HttpError(400, 'bad_id', 'Mã khách tiềm năng không hợp lệ.');
  const patch = { updated_at: new Date().toISOString(), updated_by: user.email };
  if (b.status !== undefined) { if (!STATUSES.includes(b.status)) throw new HttpError(400, 'bad_status', 'Trạng thái không hợp lệ.'); patch.status = b.status; }
  if (b.staff_note !== undefined) patch.staff_note = String(b.staff_note || '').slice(0, 4000);
  if (b.assigned_to !== undefined) {
    const to = String(b.assigned_to || '').toLowerCase();
    if (to && !(await activeStaff()).some((x) => x.email === to)) throw new HttpError(400, 'bad_owner', 'Người phụ trách phải là tài khoản đang hoạt động trong công cụ.');
    patch.assigned_to = to || null;
  }
  if (b.audit_id !== undefined) { const a = String(b.audit_id || ''); if (a && !/^[A-Za-z0-9_-]{3,64}$/.test(a)) throw new HttpError(400, 'bad_audit', 'Mã audit không hợp lệ.'); patch.audit_id = a || null; }
  const r = await rest('PATCH', `leads?id=eq.${b.id}`, { body: patch, prefer: 'return=representation' });
  if (r.status === 400 && patch.assigned_to !== undefined && /assigned_to/.test(String(r.text || JSON.stringify(r.json || '')))) throw new HttpError(503, 'needs_migration', 'Chưa bật được tính năng giao người phụ trách: cần chạy SQL 006 trên Supabase.');
  if (r.status === 400 && patch.assigned_to !== undefined && /assigned_to/.test(String(r.text || JSON.stringify(r.json || '')))) throw new HttpError(503, 'needs_migration', 'Chưa bật được tính năng giao người phụ trách: cần chạy SQL 006 trên Supabase.');
  if (r.status >= 300 || !Array.isArray(r.json) || !r.json[0]) throw new HttpError(404, 'not_found', 'Không tìm thấy khách tiềm năng.');
  const { ip_hash, ...lead } = r.json[0];
  ok(res, { lead });
});

/** POST /api/leads?op=report – gia hạn thêm 30 ngày, thu hồi, hoặc mở lại đường dẫn báo cáo của lead. */
export const reportLink = route(async (req, res) => {
  allowMethods(req, ['POST']);
  await requireUser(req, res);
  const b = await readJson(req, 2_000);
  if (!UUID.test(String(b.id || ''))) throw new HttpError(400, 'bad_id', 'Mã khách tiềm năng không hợp lệ.');
  if (!['extend', 'revoke', 'restore'].includes(b.action)) throw new HttpError(400, 'bad_action', 'Thao tác không hợp lệ.');
  const r = await rest('GET', `health_checks?lead_id=eq.${b.id}&status=eq.done&select=id,report_expires_at,finished_at&order=created_at.desc&limit=1`);
  const hc = r.status === 200 && Array.isArray(r.json) ? r.json[0] : null;
  if (!hc) throw new HttpError(404, 'not_found', 'Lead này chưa có báo cáo Health Check.');
  const days = Number(process.env.HC_REPORT_DAYS) || 30, cur = Date.parse(hc.report_expires_at || hc.finished_at || 0) || Date.now();
  const patch = b.action === 'revoke' ? { report_revoked: true }
    : b.action === 'restore' ? { report_revoked: false }
    : { report_revoked: false, report_expires_at: new Date(Math.max(cur, Date.now()) + days * 86400_000).toISOString() };
  const u = await rest('PATCH', `health_checks?id=eq.${hc.id}`, { body: patch, prefer: 'return=representation' });
  if (u.status >= 300 || !Array.isArray(u.json) || !u.json[0]) throw new HttpError(502, 'db_error', 'Chưa lưu được.');
  ok(res, { expiresAt: u.json[0].report_expires_at, revoked: !!u.json[0].report_revoked });
});

/** POST /api/leads?op=remove – xóa vĩnh viễn một khách tiềm năng cùng các lượt Health Check, câu trả lời, lượt xem báo cáo (chỉ quản trị viên). */
export const remove = route(async (req, res) => {
  allowMethods(req, ['POST']);
  const user = await requireUser(req, res);
  if (!user.isAdmin) throw new HttpError(403, 'not_admin', 'Chỉ quản trị viên mới được xóa khách tiềm năng.');
  const b = await readJson(req, 2_000);
  if (!UUID.test(String(b.id || ''))) throw new HttpError(400, 'bad_id', 'Mã khách tiềm năng không hợp lệ.');
  // Câu trả lời và lượt xem báo cáo tự xóa theo (on delete cascade) khi xóa lượt Health Check.
  const h = await rest('DELETE', `health_checks?lead_id=eq.${b.id}`, { prefer: 'return=representation' });
  if (h.status >= 300) throw new HttpError(502, 'db_error', 'Chưa xóa được dữ liệu Health Check.');
  const r = await rest('DELETE', `leads?id=eq.${b.id}`, { prefer: 'return=representation' });
  if (r.status >= 300) throw new HttpError(502, 'db_error', 'Chưa xóa được khách tiềm năng.');
  if (!Array.isArray(r.json) || !r.json.length) throw new HttpError(404, 'not_found', 'Không tìm thấy khách tiềm năng.');
  console.log('[leads] removed', b.id, 'by', user.email, 'health_checks:', Array.isArray(h.json) ? h.json.length : 0);
  ok(res, { deleted: true, healthChecks: Array.isArray(h.json) ? h.json.length : 0 });
});

/** GET /api/leads?op=staff – nhân viên có thể giao khách (mọi người dùng đã đăng nhập). */
export const staff = route(async (req, res) => {
  allowMethods(req, ['GET']);
  await requireUser(req, res);
  ok(res, { staff: await activeStaff() });
});
