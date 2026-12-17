-- WEB-05C. Chỉ API sau xác thực được gọi RPC. Owner do người vận hành gắn ngoài migration.
create schema fintrace_private;
revoke all on schema fintrace_private from public, anon, authenticated;
grant usage on schema fintrace_private to service_role;
create view fintrace_private.directory as
    select id,email,created_at,last_sign_in_at from auth.users where deleted_at is null;
grant select on fintrace_private.directory to service_role;

create table public.ai_settings (
    singleton boolean primary key default true check(singleton),
    owner_id uuid unique references auth.users on delete restrict,
    config jsonb not null
);
insert into public.ai_settings (config) values ('{
    "version":1,"enabled":false,"qa":true,"ocr":true,"public_paused":false,
    "qa_limit":5,"ocr_limit":30,"document_limit":3,"pdf_mb":20,
    "public_daily":0.20,"public_monthly":2,"owner_daily":0.30,"owner_monthly":3,
    "total_daily":0.50,"total_monthly":5
}');
create table public.ai_grants (
    owner_id uuid primary key references auth.users on delete cascade,
    status text not null check(status in ('approved','suspended','revoked')),
    rights jsonb not null,
    expires_at timestamptz,
    updated_at timestamptz not null default now()
);
create table public.ai_requests (
    id uuid primary key default gen_random_uuid(),
    owner_id uuid not null references auth.users on delete cascade,
    status text not null default 'pending' check(status in ('pending','approved','rejected')),
    message text not null check(length(message)<=400),
    created_at timestamptz not null default now()
);
create unique index ai_pending on public.ai_requests(owner_id) where status='pending';
create index ai_latest on public.ai_requests(owner_id,created_at desc);
create table public.ai_invites (
    id uuid primary key default gen_random_uuid(),
    digest text unique not null check(digest ~ '^[a-f0-9]{64}$'),
    rights jsonb not null,
    created_at timestamptz not null default now(),
    expires_at timestamptz not null,
    used_at timestamptz,
    used_by uuid references auth.users on delete set null,
    revoked_at timestamptz
);
create table public.ai_audit (
    id uuid primary key default gen_random_uuid(),
    actor uuid references auth.users on delete set null,
    target uuid references auth.users on delete set null,
    action text not null,
    changes jsonb not null,
    created_at timestamptz not null default now()
);
alter table public.feedback add column handled boolean not null default false;

do $$
declare t text;
begin
    foreach t in array array['ai_settings','ai_grants','ai_requests','ai_invites','ai_audit']
    loop
        execute format('alter table public.%I enable row level security',t);
        execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
        execute format('grant select,insert,update on public.%I to service_role',t);
    end loop;
end $$;
revoke insert,update on public.ai_settings from service_role;
grant update(config) on public.ai_settings to service_role;
revoke update on public.ai_audit from service_role;

create function public.fintrace_access(p_owner uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
    with current_access as (
        select coalesce(s.owner_id=p_owner,false) as admin, s.config c, g.status,
            g.expires_at, g.updated_at, r.status requested, r.created_at,
            case when s.owner_id=p_owner then s.config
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
create function fintrace_private.totals()
returns jsonb language sql stable security invoker set search_path='' set timezone='UTC' as $$
    with costs as (
        select u.owner_id=s.owner_id as own,
            case when created_at>=date_trunc('day',now()) then cost_usd else 0 end d,
            case when created_at>=date_trunc('month',now()) then cost_usd else 0 end m,
            reserved_usd h
        from public.usage u cross join public.ai_settings s
        where created_at>=date_trunc('month',now()) or reserved_usd>0
    )
    select jsonb_build_object('today_usd',coalesce(sum(d),0),'month_usd',coalesce(sum(m),0),
        'reserved_usd',coalesce(sum(h),0),
        'owner_day_usd',coalesce(sum(d) filter(where own),0),
        'owner_month_usd',coalesce(sum(m) filter(where own),0),
        'owner_reserved_usd',coalesce(sum(h) filter(where own),0),
        'public_day_usd',coalesce(sum(d) filter(where not own),0),
        'public_month_usd',coalesce(sum(m) filter(where not own),0),
        'public_reserved_usd',coalesce(sum(h) filter(where not own),0)) from costs
$$;

create function fintrace_private.check_ai(p_owner uuid,p_kind text,p_extra integer,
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
    if p_extra>0 and (report->>(p_kind||'_busy'))::boolean then return 'busy'; end if;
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

-- Giữ chữ ký WEB-05B. Chỉ tin hạn mức cá nhân trong DB.
create or replace function public.fintrace_reserve(
    p_owner uuid, p_request text, p_kind text, p_units integer, p_amount numeric,
    p_qa_limit integer, p_ocr_limit integer, p_budget numeric
) returns text language plpgsql security invoker set search_path='' as $$
declare decision text;
begin
    perform pg_advisory_xact_lock(55904205);
    if p_kind not in ('qa','ocr') or p_amount<=0 or p_units<1 or (p_kind='qa' and p_units<>1)
        then return 'denied'; end if;
    if exists(select from public.usage where owner_id=p_owner and request_id=p_request)
        then return 'duplicate'; end if;
    decision := fintrace_private.check_ai(p_owner,p_kind,p_units,p_amount,p_budget);
    if decision='ok' then
        insert into public.usage(owner_id,request_id,kind,units,reserved_usd)
            values(p_owner,p_request,p_kind,p_units,p_amount);
    end if;
    return decision;
end $$;

create function public.fintrace_authorize(p_owner uuid,p_kind text,p_request text,p_budget numeric)
returns text language plpgsql security invoker set search_path='' set timezone='UTC' as $$
begin
    perform pg_advisory_xact_lock(55904205);
    if not exists(select from public.usage where owner_id=p_owner and request_id=p_request
        and kind=p_kind and status='reserved' and reserved_usd>0
        and created_at>=date_trunc('day',now()))
        then return 'denied'; end if;
    return fintrace_private.check_ai(p_owner,p_kind,0,0,p_budget);
end $$;

create function public.fintrace_manage(p_owner uuid,p_action text,p_payload jsonb)
returns text language plpgsql security invoker set search_path='' as $$
declare
    admin_id uuid;
    recipient uuid := (p_payload->>'owner_id')::uuid;
    rights jsonb := p_payload - array['owner_id','request_id','digest','validity_days'];
    invitation uuid;
    duration int;
    details jsonb := p_payload - array['digest','message'];
begin
    perform pg_advisory_xact_lock(55904205);
    select owner_id into admin_id from public.ai_settings;
    if admin_id is null or p_owner is null or
        ((admin_id=p_owner) = (p_action in ('request','redeem'))) then return 'denied'; end if;
    if recipient=admin_id and p_action<>'feedback' then return 'denied'; end if;
    if p_action in ('request','redeem') and exists(select from public.ai_grants
        where owner_id=p_owner and (status='suspended' or (status='approved'
            and (expires_at is null or expires_at>now())))) then return 'denied'; end if;

    if p_action='request' then
        if exists(select from public.ai_requests where owner_id=p_owner
            and (status='pending' or created_at>now()-interval '5 minutes'))
            then return 'duplicate'; end if;
        insert into public.ai_requests(owner_id,message) values(p_owner,p_payload->>'message');
        return 'ok';
    elsif p_action='invite' then
        insert into public.ai_invites(digest,rights,expires_at)
            values(p_payload->>'digest',rights,now()+make_interval(days=>(p_payload->>'validity_days')::int))
            returning id into invitation;
        details := details || jsonb_build_object('id',invitation);
    elsif p_action='cancel-invite' then
        update public.ai_invites set revoked_at=now()
        where id=(p_payload->>'id')::uuid and used_at is null and revoked_at is null;
        if not found then return 'missing'; end if;
    elsif p_action in ('grant','redeem') then
        if p_action='redeem' then
            recipient := p_owner;
            update public.ai_invites i set used_at=now(),used_by=recipient
                where digest=p_payload->>'digest' and used_at is null and revoked_at is null
                    and expires_at>now() returning i.rights,i.id into rights,invitation;
            if not found then return 'invalid'; end if;
            details := jsonb_build_object('id',invitation);
        end if;
        update public.ai_requests set status='approved' where owner_id=recipient and status='pending'
            and (p_payload->>'request_id' is null or id=(p_payload->>'request_id')::uuid);
        if not found and p_payload->>'request_id' is not null then return 'missing'; end if;
        duration := (rights->>'days')::int;
        insert into public.ai_grants(owner_id,status,rights,expires_at)
            values(recipient,'approved',rights,case when duration>0 then now()+make_interval(days=>duration) end)
            on conflict(owner_id) do update set status='approved',rights=excluded.rights,
                expires_at=excluded.expires_at,updated_at=now();
    elsif p_action='reject' then
        update public.ai_requests set status='rejected'
            where id=(p_payload->>'request_id')::uuid and status='pending' returning owner_id into recipient;
        if not found then return 'missing'; end if;
    elsif p_action in ('revoke','suspend') then
        update public.ai_requests set status='rejected' where owner_id=recipient and status='pending';
        insert into public.ai_grants(owner_id,status,rights)
            values(recipient,case when p_action='revoke' then 'revoked' else 'suspended' end,'{}')
            on conflict(owner_id) do update set status=excluded.status,updated_at=now();
    elsif p_action='settings' then
        update public.ai_settings set config=p_payload || jsonb_build_object('version',(config->>'version')::bigint+1)
            where config->>'version'=p_payload->>'version';
        if not found then return 'stale'; end if;
    elsif p_action='stop' then
        update public.ai_settings set config=config || jsonb_build_object(
            'enabled',false,'version',(config->>'version')::bigint+1);
    elsif p_action='feedback' then
        update public.feedback set handled=(p_payload->>'handled')::boolean
            where owner_id=recipient and message_id=(p_payload->>'message_id')::uuid;
        if not found then return 'missing'; end if;
    else return 'denied';
    end if;
    insert into public.ai_audit(actor,target,action,changes) values(p_owner,recipient,p_action,details);
    return 'ok';
end $$;

-- Chỉ danh bạ tối thiểu và số liệu. Không truy vấn payload, đường dẫn PDF hoặc nội dung chat.
create function public.fintrace_dashboard(p_owner uuid)
returns jsonb language plpgsql stable security invoker set search_path='' set timezone='UTC' as $$
begin
    if not exists(select from public.ai_settings where owner_id=p_owner) then return null; end if;
    return jsonb_build_object(
        'settings',(select config from public.ai_settings),
        'totals',fintrace_private.totals(),
        'users',coalesce((select jsonb_agg(to_jsonb(m) order by m.created_at desc) from (
            select d.id,d.email,d.created_at,coalesce(nullif(p.display_name,''),d.email) as name,
                p.avatar_url,greatest(d.last_sign_in_at,p.updated_at,u.last_use) last_seen,
                public.fintrace_access(d.id) as access,
                (select count(*) from public.documents where owner_id=d.id) documents,
                u.qa_used,u.ocr_used,u.cost_usd
            from fintrace_private.directory d left join public.profiles p on p.owner_id=d.id
            cross join lateral (
                select max(updated_at) last_use,coalesce(sum(cost_usd),0) cost_usd,
                    coalesce(sum(units) filter(where kind='qa' and created_at>=current_date),0) qa_used,
                    coalesce(sum(units) filter(where kind='ocr' and created_at>=date_trunc('month',now())),0) ocr_used
                from public.usage where owner_id=d.id
            ) u
        ) m),'[]'),
        'requests',coalesce((select jsonb_agg(r order by created_at desc) from public.ai_requests r),'[]'),
        'invites',coalesce((select jsonb_agg((to_jsonb(i)-'digest'-'rights')||i.rights order by created_at desc)
            from public.ai_invites i),'[]'),
        'feedback',coalesce((select jsonb_agg(f order by created_at desc) from public.feedback f),'[]'),
        'usage',coalesce((select jsonb_agg(u) from (
            select owner_id,kind,units,cost_usd,reserved_usd,status,created_at from public.usage
            order by (status='unknown') desc,created_at desc limit 200
        ) u),'[]'),
        'days',(select jsonb_agg(stats order by date) from (
            select day::date as date,coalesce(sum(units) filter(where kind='qa'),0) qa,
                coalesce(sum(units) filter(where kind='ocr'),0) ocr,coalesce(sum(cost_usd),0) cost_usd
            from generate_series(current_date-29,current_date,interval '1 day') day
            left join public.usage on created_at>=day and created_at<day+interval '1 day' group by day
        ) stats)
    );
end $$;

revoke all on function public.fintrace_access(uuid), public.fintrace_manage(uuid,text,jsonb),
    public.fintrace_dashboard(uuid), public.fintrace_authorize(uuid,text,text,numeric),
    fintrace_private.totals(), fintrace_private.check_ai(uuid,text,integer,numeric,numeric)
    from public,anon,authenticated;
grant execute on function public.fintrace_access(uuid), public.fintrace_manage(uuid,text,jsonb),
    public.fintrace_dashboard(uuid), public.fintrace_authorize(uuid,text,text,numeric),
    fintrace_private.totals(), fintrace_private.check_ai(uuid,text,integer,numeric,numeric)
    to service_role;
notify pgrst,'reload schema';
