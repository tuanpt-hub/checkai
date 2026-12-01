begin;
alter table public.health_checks add column if not exists verify_sent_at timestamptz;
create index if not exists hc_email_created_idx on public.health_checks(email,created_at desc);
-- Serialize registrations per email and domain. A pending request is reused;
-- the token is rotated and only its hash is stored.
create or replace function public.hc_register(p_lead jsonb,p_domain text,p_hash text,p_days integer)
returns jsonb language plpgsql security definer set search_path=public as $$
declare h public.health_checks%rowtype; lid uuid;
begin
 perform pg_advisory_xact_lock(hashtextextended('hc-email:'||(p_lead->>'email'),0));
 perform pg_advisory_xact_lock(hashtextextended('hc-domain:'||p_domain,0));
 if exists(select 1 from public.health_checks where domain=p_domain and status='done' and created_at>=now()-make_interval(days=>p_days)) then
   return jsonb_build_object('code','recent_check');
 end if;
 select * into h from public.health_checks where email=p_lead->>'email' and domain=p_domain and status='pending' and verify_expires_at>now() order by created_at desc limit 1 for update;
 if found then
   if h.verify_sent_at>now()-interval '60 seconds' then return jsonb_build_object('code','resend_wait'); end if;
   update public.health_checks set verify_hash=p_hash,verify_expires_at=now()+interval '24 hours',verify_sent_at=now() where id=h.id;
   return jsonb_build_object('code','ok','id',h.id,'reused',true);
 end if;
 if exists(select 1 from public.health_checks where email=p_lead->>'email' and domain=p_domain and status='running' and verify_expires_at>now()) then
   return jsonb_build_object('code','already_running');
 end if;
 if (select count(*) from public.health_checks where email=p_lead->>'email' and created_at>=now()-interval '24 hours')>=3 then
   return jsonb_build_object('code','too_many_requests');
 end if;
 insert into public.leads(source,name,company,brand,website,email,phone,consent_at,consent_text,utm,referrer,ai_referrer,ip_hash)
 values('health_check',p_lead->>'name',p_lead->>'company',p_lead->>'brand',p_lead->>'website',p_lead->>'email',p_lead->>'phone',now(),p_lead->>'consent_text',coalesce(p_lead->'utm','{}'::jsonb),p_lead->>'referrer',p_lead->>'ai_referrer',p_lead->>'ip_hash') returning id into lid;
 insert into public.health_checks(lead_id,brand,website,domain,email,status,verify_hash,verify_expires_at,verify_sent_at,ip_hash)
 values(lid,p_lead->>'brand',p_lead->>'website',p_domain,p_lead->>'email','pending',p_hash,now()+interval '24 hours',now(),p_lead->>'ip_hash') returning * into h;
 return jsonb_build_object('code','ok','id',h.id,'reused',false);
end $$;
create or replace function public.hc_admit(p_id uuid,p_verify_hash text,p_session_hash text,p_day date,p_cap integer,p_days integer,p_engines text[],p_calls integer)
returns jsonb language plpgsql security definer set search_path=public as $$
declare h public.health_checks%rowtype;
begin
 -- Global admission lock prevents cross-domain daily quota races.
 perform pg_advisory_xact_lock(hashtextextended('hc-admission',0));
 select * into h from public.health_checks where id=p_id and verify_hash=p_verify_hash for update;
 if not found or h.status<>'pending' or h.verify_expires_at<=now() then return jsonb_build_object('code','conflict'); end if;
 if (select count(*) from public.health_checks where verified_day=p_day)>=p_cap then return jsonb_build_object('code','daily_cap'); end if;
 if exists(select 1 from public.health_checks x where x.id<>h.id and x.domain=h.domain and ((x.status='done' and x.created_at>=now()-make_interval(days=>p_days)) or (x.status='running' and x.verify_expires_at>now()))) then return jsonb_build_object('code','recent_check'); end if;
 update public.health_checks set status='running',verified_at=now(),verified_day=p_day,engines=p_engines,calls_limit=p_calls,session_hash=p_session_hash,session_expires_at=now()+interval '2 hours' where id=h.id;
 return jsonb_build_object('code','ok');
end $$;
revoke all on function public.hc_register(jsonb,text,text,integer) from public,anon,authenticated;
revoke all on function public.hc_admit(uuid,text,text,date,integer,integer,text[],integer) from public,anon,authenticated;
grant execute on function public.hc_register(jsonb,text,text,integer) to service_role;
grant execute on function public.hc_admit(uuid,text,text,date,integer,integer,text[],integer) to service_role;
commit;
