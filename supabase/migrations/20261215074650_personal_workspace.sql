-- WEB-05B: chủ sở hữu luôn lấy từ phiên đã xác minh. API chịu trách nhiệm ghi.
create table public.profiles (
    owner_id uuid primary key references auth.users(id) on delete cascade,
    display_name text not null default '',
    avatar_url text,
    preferences jsonb not null default '{}',
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table public.conversations (
    owner_id uuid references auth.users(id) on delete cascade,
    id uuid,
    title text not null,
    payload jsonb not null default '{}',
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    primary key (owner_id, id)
);

-- Một bản ghi cho một lượt hỏi và đáp, gồm các bằng chứng phát lại đã lọc.
create table public.messages (
    owner_id uuid,
    id uuid,
    conversation_id uuid not null,
    payload jsonb not null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    primary key (owner_id, id),
    foreign key (owner_id, conversation_id)
        references public.conversations(owner_id, id) on delete cascade
);
create index messages_by_conversation on public.messages(owner_id, conversation_id, created_at);

-- Chỉ định vị tài nguyên trong thư mục của tài liệu, không lưu URL có chữ ký.
create table public.documents (
    owner_id uuid references auth.users(id) on delete cascade,
    id uuid,
    display_name text not null,
    storage_path text not null,
    snapshot_path text,
    payload jsonb not null default '{}',
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    primary key (owner_id, id),
    check (storage_path = id::text || '/original.pdf'),
    check (snapshot_path is null or (
        split_part(snapshot_path, '/', 1) = id::text and
        snapshot_path ~ '^[a-zA-Z0-9_-]+(/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*)+$' and
        snapshot_path <> storage_path
    ))
);

create table public.feedback (
    owner_id uuid,
    message_id uuid,
    rating text not null check (rating in ('positive', 'negative')),
    category text,
    comment text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    primary key (owner_id, message_id),
    foreign key (owner_id, message_id)
        references public.messages(owner_id, id) on delete cascade
);

create table public.usage (
    owner_id uuid references auth.users(id) on delete cascade,
    request_id text check (length(request_id) between 1 and 240),
    kind text not null check (kind in ('qa', 'ocr')),
    units integer not null check (units >= 0),
    reserved_usd numeric not null check (reserved_usd >= 0),
    cost_usd numeric not null default 0 check (cost_usd >= 0),
    tokens bigint not null default 0 check (tokens >= 0),
    status text not null default 'reserved'
        check (status in ('reserved', 'completed', 'cancelled', 'failed', 'unknown')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    primary key (owner_id, request_id)
);
create index usage_by_month on public.usage(created_at);
create unique index usage_active_kind on public.usage(owner_id, kind) where status = 'reserved';

-- Chặn ghi trực tiếp cả khi mặc định của Data API thay đổi sau này.
do $$
declare
    t text;
begin
    foreach t in array array['profiles','conversations','messages','documents','feedback','usage']
    loop
        execute format('alter table public.%I enable row level security', t);
        execute format('revoke all on public.%I from public, anon, authenticated', t);
        execute format('grant select on public.%I to authenticated', t);
        execute format('grant select,insert,update,delete on public.%I to service_role', t);
        execute format(
            'create policy read_own on public.%I for select to authenticated
                using (owner_id = (select auth.uid()))', t);
    end loop;
end $$;

-- Không tiết lộ file cũ sau khi đã xóa metadata hoặc thay snapshot.
create policy fintrace_read_own on storage.objects for select to authenticated
using (
    bucket_id = 'fintrace-documents'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
    and exists (
        select 1 from public.documents d
         where d.owner_id = (select auth.uid())
           and name in (d.owner_id::text || '/' || d.storage_path,
                        d.owner_id::text || '/' || d.snapshot_path)
    )
);

-- Báo cáo nội bộ. Backend chỉ gửi bộ đếm của tài khoản xuống trình duyệt.
create function public.fintrace_usage(p_owner uuid)
returns jsonb language sql stable security invoker
set search_path = '' set timezone = 'UTC' as $$
    select jsonb_build_object(
        'qa_used', coalesce(sum(units) filter (where owner_id=p_owner and kind='qa'
            and created_at >= date_trunc('day', now())), 0),
        'ocr_used', coalesce(sum(units) filter (where owner_id=p_owner and kind='ocr'
            and created_at >= date_trunc('month', now())), 0),
        'qa_busy', coalesce(bool_or(owner_id=p_owner and kind='qa' and status='reserved'), false),
        'ocr_busy', coalesce(bool_or(owner_id=p_owner and kind='ocr' and status='reserved'), false),
        'spent_usd', coalesce(sum(cost_usd) filter (
            where created_at >= date_trunc('month', now())), 0)::text,
        'reserved_usd', coalesce(sum(reserved_usd),0)::text,
        'qa_reset_at', date_trunc('day',now()) + interval '1 day',
        'ocr_reset_at', date_trunc('month',now()) + interval '1 month'
    )
    from public.usage
    where created_at >= date_trunc('month',now()) or status='reserved'
$$;

-- Kiểm hạn mức và giữ chỗ trong cùng giao dịch cho toàn bộ trang demo.
create function public.fintrace_reserve(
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

-- Khi không rõ phí, giữ chỗ phần còn lại và mở khóa tác vụ cho tài khoản.
create function public.fintrace_settle(
    p_owner uuid, p_request text, p_cost numeric, p_status text,
    p_tokens bigint, p_units integer
) returns boolean language plpgsql security invoker set search_path = '' as $$
begin
    if p_status not in ('completed','unknown','failed','cancelled') then
        raise exception 'invalid settlement';
    end if;
    perform pg_advisory_xact_lock(55904205);
    update public.usage set
        updated_at=now(), status=p_status, tokens=p_tokens,
        units=coalesce(p_units, units),
        reserved_usd=case when p_status='unknown'
            then greatest(0, reserved_usd + cost_usd - p_cost) else 0 end,
        cost_usd=p_cost
    where owner_id=p_owner and request_id=p_request and status in ('reserved','unknown');
    return found;
end $$;

revoke all on function public.fintrace_usage(uuid),
    public.fintrace_reserve(uuid,text,text,integer,numeric,integer,integer,numeric),
    public.fintrace_settle(uuid,text,numeric,text,bigint,integer)
    from public, anon, authenticated;
grant execute on function public.fintrace_usage(uuid),
    public.fintrace_reserve(uuid,text,text,integer,numeric,integer,integer,numeric),
    public.fintrace_settle(uuid,text,numeric,text,bigint,integer)
    to service_role;
