-- WEB-06D. Không cấp AI khi chạy migration. Chế độ Owner dùng enabled và public_paused.
select pg_advisory_xact_lock(55904205);
update public.ai_settings set config = jsonb_build_object(
    'owner_qa_limit',30,'owner_ocr_limit',300,'owner_document_limit',20,'owner_pdf_mb',20
) || config || jsonb_build_object('version',(config->>'version')::bigint + 1)
where singleton;

-- Các bản ghi WEB-05B/C không có khóa trang và vẫn tính theo số đơn vị đã ghi.
alter table public.usage add column ocr_page text;
drop index public.usage_active_kind;
create unique index usage_active_qa on public.usage(owner_id)
    where kind='qa' and status='reserved';
create unique index usage_ocr_page_once on public.usage(owner_id,ocr_page)
    where ocr_page is not null and status in ('reserved','completed','unknown');

create or replace function public.fintrace_access(p_owner uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
    with current_access as (
        select coalesce(s.owner_id=p_owner,false) as admin, s.config c, g.status,
            g.expires_at, g.updated_at, r.status requested, r.created_at,
            case when s.owner_id=p_owner then jsonb_build_object(
                    'qa_limit',coalesce((s.config->>'owner_qa_limit')::int,30),
                    'ocr_limit',coalesce((s.config->>'owner_ocr_limit')::int,300),
                    'document_limit',coalesce((s.config->>'owner_document_limit')::int,20),
                    'pdf_mb',coalesce((s.config->>'owner_pdf_mb')::int,20))
                 when g.status='approved' and (g.expires_at is null or g.expires_at>now())
                 then g.rights else '{}'::jsonb end rights
        from public.ai_settings s left join public.ai_grants g on g.owner_id=p_owner
        left join lateral (select status,created_at from public.ai_requests
            where owner_id=p_owner order by created_at desc limit 1) r on true
    )
    select jsonb_build_object(
        'admin',admin, 'request_status',requested,
        'status',case when admin then 'approved' when status='suspended' then status
            when requested='pending' then 'pending'
            when requested='rejected' and (updated_at is null or created_at>updated_at) then 'rejected'
            when status='approved' and expires_at<=now() then 'expired'
            else coalesce(status,'user') end,
        'expires_at',expires_at,
        'qa',admin or coalesce((rights->>'qa')::boolean,false),
        'ocr',admin or coalesce((rights->>'ocr')::boolean,false),
        'qa_enabled',(c->>'enabled')::boolean and (c->>'qa')::boolean
             and (admin or (not (c->>'public_paused')::boolean and (rights->>'qa')::boolean is true)),
        'ocr_enabled',(c->>'enabled')::boolean and (c->>'ocr')::boolean
             and (admin or (not (c->>'public_paused')::boolean and (rights->>'ocr')::boolean is true)),
        'qa_limit',coalesce((rights->>'qa_limit')::int,0),
        'ocr_limit',coalesce((rights->>'ocr_limit')::int,0),
        'document_limit',coalesce((rights->>'document_limit')::int,0),
        'pdf_mb',coalesce((rights->>'pdf_mb')::int,0)
    ) from current_access
$$;

-- Giữ cả khoản chưa rõ phí của kỳ trước. Mốc kế toán là lúc bắt đầu tác vụ (UTC).
create or replace function fintrace_private.totals()
returns jsonb language sql stable security invoker set search_path='' set timezone='UTC' as $$
    with costs as (
        select u.owner_id=s.owner_id as own,
            case when created_at>=date_trunc('day',now()) then cost_usd else 0 end d,
            case when created_at>=date_trunc('month',now()) then cost_usd else 0 end m,
            reserved_usd h, status
        from public.usage u cross join public.ai_settings s
        where created_at>=date_trunc('month',now()) or reserved_usd>0
    )
    select jsonb_build_object('today_usd',coalesce(sum(d),0),'month_usd',coalesce(sum(m),0),
        'reserved_usd',coalesce(sum(h),0),
        'held_usd',coalesce(sum(h) filter(where status='reserved'),0),
        'unknown_usd',coalesce(sum(h) filter(where status='unknown'),0),
        'owner_day_usd',coalesce(sum(d) filter(where own),0),
        'owner_month_usd',coalesce(sum(m) filter(where own),0),
        'owner_reserved_usd',coalesce(sum(h) filter(where own),0),
        'public_day_usd',coalesce(sum(d) filter(where not own),0),
        'public_month_usd',coalesce(sum(m) filter(where not own),0),
        'public_reserved_usd',coalesce(sum(h) filter(where not own),0)) from costs
$$;

create or replace function fintrace_private.check_ai(p_owner uuid,p_kind text,p_extra integer,
    p_amount numeric,p_budget numeric)
returns text language plpgsql stable security invoker set search_path='' as $$
declare
    a jsonb := public.fintrace_access(p_owner);
    c jsonb := (select config from public.ai_settings where owner_id is not null);
    pool text := case when (a->>'admin')::boolean then 'owner_' else 'public_' end;
    report jsonb := public.fintrace_usage(p_owner);
    t jsonb := fintrace_private.totals();
    pending numeric := (t->>'reserved_usd')::numeric + p_amount;
    part numeric := (t->>(pool||'reserved_usd'))::numeric + p_amount;
begin
    if c is null or (a->>(p_kind||'_enabled'))::boolean is not true then return 'denied'; end if;
    if p_kind='qa' and p_extra>0 and (report->>'qa_busy')::boolean then return 'busy'; end if;
    if (report->>(p_kind||'_used'))::bigint+p_extra > (a->>(p_kind||'_limit'))::int
        or (a->>(p_kind||'_limit'))::int<=0 then return 'quota'; end if;
    if (p_budget>0
        and pending+(t->>'today_usd')::numeric <= (c->>'total_daily')::numeric
        and pending+(t->>'month_usd')::numeric <= (c->>'total_monthly')::numeric
        and pending+(t->>'month_usd')::numeric <= p_budget
        and part+(t->>(pool||'day_usd'))::numeric <= (c->>(pool||'daily'))::numeric
        and part+(t->>(pool||'month_usd'))::numeric <= (c->>(pool||'monthly'))::numeric
    ) is not true then return 'budget'; end if;
    return 'ok';
end $$;



-- WEB-05C dùng một yêu cầu cho cả tài liệu. Giữ đường cũ độc quyền khi rollback.
-- WEB-06D dùng một yêu cầu cho mỗi lần gửi, tối đa bốn trang của cùng tài liệu.
create or replace function public.fintrace_reserve(
    p_owner uuid, p_request text, p_kind text, p_units integer, p_amount numeric,
    p_qa_limit integer, p_ocr_limit integer, p_budget numeric
) returns text language plpgsql security invoker set search_path='' set timezone='UTC' as $$
declare
    decision text;
    page_key text;
    page_units integer := p_units;
    active integer;
    conflicts boolean;
begin
    perform pg_advisory_xact_lock(55904205);
    if p_kind not in ('qa','ocr') or p_amount<=0 or p_units<1 or (p_kind='qa' and p_units<>1)
        then return 'denied'; end if;
    if exists(select from public.usage where owner_id=p_owner and request_id=p_request)
        then return 'duplicate'; end if;
    if p_kind='ocr' then
        if p_request ~ '^ocr:[0-9a-f-]{36}:[1-9][0-9]*:[0-9a-f-]{36}$' then
            if p_units<>1 then return 'denied'; end if;
            page_key := split_part(p_request,':',2)||':'||split_part(p_request,':',3);
            if exists(select from public.usage where owner_id=p_owner
                and ocr_page=page_key and status='unknown') then return 'unknown'; end if;
            if exists(select from public.usage where owner_id=p_owner
                and ocr_page=page_key and status in ('reserved','completed'))
                then return 'duplicate'; end if;
            -- Lần thử lại đã rõ chi phí giữ tiền riêng nhưng không tính trang lần hai.
            if exists(select from public.usage where owner_id=p_owner and ocr_page=page_key
                and units>0 and created_at>=date_trunc('month',now())) then page_units := 0; end if;
        end if;
        select count(*),bool_or(ocr_page is null or page_key is null or
            split_part(ocr_page,':',1)<>split_part(page_key,':',1))
        into active,conflicts from public.usage
        where owner_id=p_owner and kind='ocr' and status='reserved';
        if active>=4 or conflicts then return 'busy'; end if;
    end if;
    decision := fintrace_private.check_ai(p_owner,p_kind,page_units,p_amount,p_budget);
    if decision='ok' then
        insert into public.usage(owner_id,request_id,kind,units,reserved_usd,ocr_page)
            values(p_owner,p_request,p_kind,page_units,p_amount,page_key);
    end if;
    return decision;
end $$;

-- Chỉ quyết toán yêu cầu đang giữ. Gửi lại settlement không gỡ khoản chưa rõ phí.
create or replace function public.fintrace_settle(
    p_owner uuid, p_request text, p_cost numeric, p_status text,
    p_tokens bigint, p_units integer
) returns boolean language plpgsql security invoker set search_path='' as $$
begin
    if p_status not in ('completed','unknown','failed','cancelled') then
        raise exception 'invalid settlement';
    end if;
    perform pg_advisory_xact_lock(55904205);
    update public.usage set
        updated_at=now(), status=p_status, tokens=p_tokens,
        units=least(p_units,units),
        reserved_usd=case when p_status='unknown'
            then greatest(0,reserved_usd-p_cost) else 0 end,
        cost_usd=p_cost
    where owner_id=p_owner and request_id=p_request and status='reserved';
    return found;
end $$;

-- CREATE OR REPLACE giữ ACL service_role của các RPC cũ.
notify pgrst,'reload schema';
