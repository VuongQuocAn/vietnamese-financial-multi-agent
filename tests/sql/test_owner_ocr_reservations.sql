-- Supabase SQL editor. Chạy cả tệp trong phiên không có công việc thật đang ghi.
-- Dùng duy nhất danh tính ngẫu nhiên cho mọi usage, luôn rollback.
begin;
set local plpgsql.check_asserts = on;
set local timezone = 'UTC';
do $$
declare
    actor uuid := gen_random_uuid();
    admin_id uuid;
    doc text := 'ocr:'||gen_random_uuid()::text||':';
    requests text[] := '{}';
    retry text;
    initial jsonb;
    budget numeric;
    rights jsonb := '{"qa":false,"ocr":true,"qa_limit":0,"ocr_limit":4,"pdf_mb":20,"document_limit":1,"days":1}';
begin
    perform pg_advisory_xact_lock(55904205);
    select owner_id into admin_id from public.ai_settings;
    assert admin_id is not null, 'owner required';
    assert not exists(select from public.usage where status='reserved'), 'drain before test';
    initial := fintrace_private.totals();
    budget := (initial->>'month_usd')::numeric + (initial->>'reserved_usd')::numeric + 0.056;
    insert into auth.users(id) values(actor);
    update public.ai_settings set config = config ||
        '{"enabled":true,"public_paused":true,"qa":true,"ocr":true,"owner_ocr_limit":300,
          "public_daily":1000,"public_monthly":1000,"total_daily":1000,"total_monthly":1000}'::jsonb
        where singleton;
    assert (public.fintrace_access(admin_id)->>'ocr_limit')::int=300;
    assert public.fintrace_dashboard(actor) is null;
    assert public.fintrace_manage(actor,'stop','{}')='denied';
    assert public.fintrace_reserve(actor,'a','ocr',1,0.014,0,0,budget)='denied';
    assert public.fintrace_manage(admin_id,'grant',rights||jsonb_build_object('owner_id',actor))='ok';
    assert public.fintrace_reserve(actor,'b','ocr',1,0.014,0,0,budget)='denied';
    update public.ai_settings set config=config||'{"public_paused":false}'::jsonb where singleton;
    assert public.fintrace_reserve(actor,'c','qa',1,0.014,0,0,budget)='denied';
    for n in 1..4 loop
        requests[n] := doc||n||':'||gen_random_uuid();
        assert public.fintrace_reserve(actor,requests[n],'ocr',1,0.014,0,0,budget)='ok';
        assert public.fintrace_authorize(actor,'ocr',requests[n],budget)='ok';
    end loop;
    assert (fintrace_private.totals()->>'held_usd')::numeric=0.056;
    assert public.fintrace_reserve(actor,doc||'5:'||gen_random_uuid(),'ocr',1,0.014,0,0,budget)='busy';
    assert public.fintrace_reserve(actor,doc||'1:'||gen_random_uuid(),'ocr',1,0.014,0,0,budget)='duplicate';
    assert public.fintrace_settle(actor,requests[1],0.002,'completed',123,1);
    assert public.fintrace_reserve(actor,doc||'1:'||gen_random_uuid(),'ocr',1,0.014,0,0,budget)='duplicate';
    assert public.fintrace_reserve(actor,doc||'5:'||gen_random_uuid(),'ocr',1,0.014,0,0,budget)='quota';
    assert public.fintrace_settle(actor,requests[2],0.001,'failed',12,1);
    retry := doc||'2:'||gen_random_uuid();
    assert public.fintrace_reserve(actor,retry,'ocr',1,0.014,0,0,budget)='ok';
    assert public.fintrace_settle(actor,retry,0.002,'completed',121,1);
    assert (public.fintrace_usage(actor)->>'ocr_used')::int=4;
    assert public.fintrace_settle(actor,requests[3],0,'unknown',0,1);
    assert not public.fintrace_settle(actor,requests[3],0,'cancelled',0,0);
    assert public.fintrace_reserve(actor,doc||'3:'||gen_random_uuid(),'ocr',1,0.014,0,0,budget)='unknown';
    update public.usage set created_at=date_trunc('month',now())-interval '1 second'
        where owner_id=actor and request_id in (requests[3],requests[4]);
    assert public.fintrace_authorize(actor,'ocr',requests[4],budget)='denied';
    assert (fintrace_private.totals()->>'unknown_usd')::numeric=(initial->>'unknown_usd')::numeric+0.014;
    assert public.fintrace_settle(actor,requests[4],0,'cancelled',0,0);
    assert public.fintrace_reserve(actor,doc||'5:'||gen_random_uuid(),'ocr',1,0.014,0,0,budget-0.024)='budget';
    retry := doc||'5:'||gen_random_uuid();
    assert public.fintrace_reserve(actor,retry,'ocr',1,0.014,0,0,budget)='ok';
    assert public.fintrace_manage(admin_id,'revoke',jsonb_build_object('owner_id',actor))='ok';
    assert public.fintrace_authorize(actor,'ocr',retry,budget)='denied';
    assert public.fintrace_manage(admin_id,'grant',rights||jsonb_build_object('owner_id',actor))='ok';
    assert public.fintrace_authorize(actor,'ocr',retry,budget)='ok';
    assert public.fintrace_manage(admin_id,'stop','{}')='ok';
    assert public.fintrace_authorize(actor,'ocr',retry,budget)='denied';
    assert (public.fintrace_access(admin_id)->>'qa_enabled')::boolean is false;
end $$;
rollback;
