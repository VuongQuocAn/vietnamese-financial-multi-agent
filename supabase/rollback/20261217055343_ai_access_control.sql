-- Dừng backend trước. Sao lưu các bảng ai_* và feedback.handled nếu cần.
-- Chỉ hoàn tác WEB-05C. Giữ nguyên lịch sử usage, PDF, hồ sơ và hội thoại.
drop function public.fintrace_dashboard(uuid), public.fintrace_manage(uuid,text,jsonb),
    public.fintrace_authorize(uuid,text,text,numeric);
create or replace function public.fintrace_reserve(
    p_owner uuid, p_request text, p_kind text, p_units integer, p_amount numeric,
    p_qa_limit integer, p_ocr_limit integer, p_budget numeric
) returns text language plpgsql security invoker set search_path = '' as $$
declare
    report jsonb;
begin
    if p_kind not in ('qa','ocr') or p_amount < 0 or p_units < 1
       or (p_kind = 'qa' and p_units <> 1) then
        raise exception 'invalid reservation';
    end if;
    perform pg_advisory_xact_lock(55904205);
    if exists (select 1 from public.usage where owner_id=p_owner and request_id=p_request)
        then return 'duplicate'; end if;
    report := public.fintrace_usage(p_owner);
    if (report ->> (p_kind || '_busy'))::boolean then return 'busy'; end if;
    if (report ->> (p_kind || '_used'))::bigint + p_units >
        (case when p_kind = 'qa' then p_qa_limit else p_ocr_limit end)
        then return 'quota'; end if;
    if p_budget <= 0 or (report->>'spent_usd')::numeric +
        (report->>'reserved_usd')::numeric + p_amount > p_budget
        then return 'budget'; end if;
    insert into public.usage(owner_id,request_id,kind,units,reserved_usd)
        values(p_owner,p_request,p_kind,p_units,p_amount);
    return 'ok';
end $$;


drop function fintrace_private.check_ai(uuid,text,integer,numeric,numeric),
    fintrace_private.totals(), public.fintrace_access(uuid);
drop view fintrace_private.directory;
drop schema fintrace_private;
drop table public.ai_audit,public.ai_invites,public.ai_requests,public.ai_grants,public.ai_settings;
alter table public.feedback drop column handled;
notify pgrst,'reload schema';
