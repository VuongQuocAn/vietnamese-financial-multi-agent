-- Data API yêu cầu điều kiện UPDATE. Metadata Google chỉ dành cho hiển thị.
create or replace view fintrace_private.directory as
    select id,email,created_at,last_sign_in_at,
        left(raw_user_meta_data->>'full_name',120) as display_name,
        case when raw_user_meta_data->>'avatar_url' ~ '^https://lh[0-9]+[.]googleusercontent[.]com/'
            then left(raw_user_meta_data->>'avatar_url',2048) end as avatar
    from auth.users where deleted_at is null;

create or replace function public.fintrace_manage(p_owner uuid,p_action text,p_payload jsonb)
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
            'enabled',false,'version',(config->>'version')::bigint+1)
            where singleton and owner_id=p_owner;
        if not found then return 'denied'; end if;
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
create or replace function public.fintrace_dashboard(p_owner uuid)
returns jsonb language plpgsql stable security invoker set search_path='' set timezone='UTC' as $$
begin
    if not exists(select from public.ai_settings where owner_id=p_owner) then return null; end if;
    return jsonb_build_object(
        'settings',(select config from public.ai_settings),
        'totals',fintrace_private.totals(),
        'users',coalesce((select jsonb_agg(to_jsonb(m) order by m.created_at desc) from (
            select d.id,d.email,d.created_at,coalesce(nullif(p.display_name,''),nullif(d.display_name,''),d.email) as name,
                coalesce(p.avatar_url,d.avatar) as avatar_url,greatest(d.last_sign_in_at,p.updated_at,u.last_use) last_seen,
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


notify pgrst,'reload schema';
