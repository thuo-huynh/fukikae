-- The Feedback board (docs/web-spec.md, web/CONTEXT.md).
-- Everyone reads through row level security. Nobody writes to a table: every change goes through
-- one of the functions below, which hold all the rules. They refuse with a short code as the
-- message (lib/board.ts turns it into words).

create extension if not exists unaccent with schema extensions;
create extension if not exists pg_trgm with schema extensions;

create table public.members (
  id uuid primary key references auth.users on delete cascade,
  name text not null check (char_length(name) between 2 and 30),
  -- Set by hand in the database; no function gives it.
  is_owner boolean not null default false,
  blocked_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.posts (
  id bigint generated always as identity primary key,
  -- Null when the author deleted the Post or their account.
  author uuid references public.members on delete set null,
  kind text not null check (kind in ('request', 'bug')),
  title text not null check (char_length(title) <= 120),
  body text not null check (char_length(body) <= 5000),
  app_version text check (char_length(app_version) <= 20),
  status text not null default 'review' check (status in ('review', 'planned', 'doing', 'done', 'declined')),
  status_note text check (char_length(status_note) <= 1000),
  duplicate_of bigint references public.posts on delete set null check (duplicate_of <> id),
  votes integer not null default 0,
  comments integer not null default 0,
  answered boolean not null default false,
  hidden_at timestamptz,
  -- Deleted by its author after others had commented: the Comments stay, the text is gone.
  removed_at timestamptz,
  edited_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.posts (author, created_at);
create index on public.posts (duplicate_of);

create table public.votes (
  post bigint references public.posts on delete cascade,
  member uuid references public.members on delete cascade,
  primary key (post, member)
);
create index on public.votes (member);

create table public.comments (
  id bigint generated always as identity primary key,
  post bigint not null references public.posts on delete cascade,
  author uuid references public.members on delete set null,
  body text not null check (char_length(body) between 1 and 3000),
  hidden_at timestamptz,
  edited_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.comments (post, id);
create index on public.comments (author, created_at);

-- Every Post and Comment written, kept when they are deleted, so that deleting does not reset the day's limit.
create table public.written (
  member uuid not null references public.members on delete cascade,
  what text not null check (what in ('post', 'comment')),
  at timestamptz not null default now()
);
create index on public.written (member, what, at);

-- ---------- counts ----------

create function public.recount() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  p bigint := case when tg_op = 'DELETE' then old.post else new.post end;
begin
  if tg_table_name = 'votes' then
    update public.posts set votes = (select count(*) from public.votes v where v.post = p) where id = p;
  else
    update public.posts set
      comments = (select count(*) from public.comments c where c.post = p and c.hidden_at is null),
      answered = exists (select 1 from public.comments c join public.members m on m.id = c.author where c.post = p and c.hidden_at is null and m.is_owner)
    where id = p;
  end if;
  return null;
end $$;
create trigger recount after insert or delete on public.votes for each row execute function public.recount();
create trigger recount after insert or delete or update of hidden_at on public.comments for each row execute function public.recount();

-- ---------- who may read what ----------

create function public.is_owner() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members where id = (select auth.uid()) and is_owner)
$$;

alter table public.members enable row level security;
alter table public.posts enable row level security;
alter table public.votes enable row level security;
alter table public.comments enable row level security;
alter table public.written enable row level security;

revoke all on public.members, public.posts, public.votes, public.comments, public.written from anon, authenticated;
-- Who is blocked is not for others to see; me() tells a Member about themselves.
grant select (id, name, is_owner) on public.members to anon, authenticated;
grant select on public.posts, public.comments to anon, authenticated;
grant select on public.votes to anon, authenticated;

create policy "names are public" on public.members for select to anon, authenticated using (true);
create policy "hidden Posts are for their author and the Owner" on public.posts for select to anon, authenticated
  using (hidden_at is null or author = (select auth.uid()) or (select public.is_owner()));
create policy "Comments follow their Post; hidden ones are for their author and the Owner" on public.comments for select to anon, authenticated
  using (exists (select 1 from public.posts p where p.id = post) and (hidden_at is null or author = (select auth.uid()) or (select public.is_owner())));
create policy "own Votes" on public.votes for select to authenticated using (member = (select auth.uid()));

-- ---------- helpers, not callable from outside ----------

/* The signed-in Member, locked so that two requests at once cannot both slip under a limit. */
create function public.writer() returns public.members language plpgsql security definer set search_path = '' as $$
declare
  m public.members;
begin
  if auth.uid() is null then raise exception 'signed_out'; end if;
  select * into m from public.members where id = auth.uid() for update;
  if not found then raise exception 'no_name'; end if;
  if m.blocked_at is not null then raise exception 'blocked'; end if;
  return m;
end $$;

create function public.need_owner() returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_owner() then raise exception 'not_owner'; end if;
end $$;

create function public.count_writing(m public.members, p_what text, most integer) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not m.is_owner and (select count(*) from public.written w where w.member = m.id and w.what = p_what and w.at > now() - interval '1 day') >= most then
    raise exception 'too_many';
  end if;
  insert into public.written (member, what) values (m.id, p_what);
end $$;

create function public.checked(value text, fewest integer, most integer, code text) returns text language plpgsql immutable set search_path = '' as $$
begin
  value := btrim(coalesce(value, ''), E' \t\r\n');
  if char_length(value) < fewest or char_length(value) > most then raise exception '%', code; end if;
  return value;
end $$;

create function public.plain(value text) returns text language sql stable set search_path = '' as $$
  select lower(extensions.unaccent('extensions.unaccent', value))
$$;

-- ---------- Members ----------

create function public.me() returns table (id uuid, name text, is_owner boolean, blocked boolean) language sql stable security definer set search_path = '' as $$
  select m.id, m.name, m.is_owner, m.blocked_at is not null from public.members m where m.id = auth.uid()
$$;

create function public.set_name(p_name text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'signed_out'; end if;
  p_name := public.checked(regexp_replace(p_name, '\s+', ' ', 'g'), 2, 30, 'bad_name');
  -- Nobody may pass for the Owner.
  if exists (select 1 from public.members m where m.is_owner and m.id <> auth.uid() and public.plain(m.name) = public.plain(p_name)) then raise exception 'name_taken'; end if;
  insert into public.members as m (id, name) values (auth.uid(), p_name)
  on conflict (id) do update set name = excluded.name where m.blocked_at is null;
end $$;

create function public.delete_account() returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'signed_out'; end if;
  delete from auth.users where id = auth.uid();
end $$;

-- ---------- Posts ----------

create function public.create_post(p_kind text, p_title text, p_body text, p_app_version text default null) returns bigint language plpgsql security definer set search_path = '' as $$
declare
  m public.members := public.writer();
  new_id bigint;
begin
  if p_kind is null or p_kind not in ('request', 'bug') then raise exception 'bad_kind'; end if;
  p_title := public.checked(p_title, 5, 120, 'bad_title');
  p_body := public.checked(p_body, 0, 5000, 'bad_body');
  p_app_version := nullif(public.checked(p_app_version, 0, 20, 'bad_version'), '');
  perform public.count_writing(m, 'post', 5);
  insert into public.posts (author, kind, title, body, app_version) values (m.id, p_kind, p_title, p_body, p_app_version) returning id into new_id;
  insert into public.votes values (new_id, m.id);
  return new_id;
end $$;

create function public.edit_post(p_id bigint, p_title text, p_body text) returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.members := public.writer();
begin
  update public.posts set title = public.checked(p_title, 5, 120, 'bad_title'), body = public.checked(p_body, 0, 5000, 'bad_body'), edited_at = now()
  where id = p_id and author = m.id;
  if not found then raise exception 'not_found'; end if;
end $$;

/* True when the Post is gone, false when it stays without its text because others commented. */
create function public.delete_post(p_id bigint) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.posts where id = p_id and author = auth.uid() for update;
  if not found then raise exception 'not_found'; end if;
  if exists (select 1 from public.comments c where c.post = p_id and c.author is distinct from auth.uid()) then
    update public.posts set author = null, title = 'Bài đã xoá', body = '', app_version = null, removed_at = now() where id = p_id;
    return false;
  end if;
  delete from public.posts where id = p_id;
  return true;
end $$;

create function public.set_vote(p_id bigint, p_on boolean) returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.members := public.writer();
begin
  if not exists (select 1 from public.posts where id = p_id and hidden_at is null and removed_at is null and duplicate_of is null) then raise exception 'not_found'; end if;
  if p_on then
    insert into public.votes values (p_id, m.id) on conflict do nothing;
  else
    delete from public.votes where post = p_id and member = m.id;
  end if;
end $$;

-- ---------- Comments ----------

create function public.add_comment(p_post bigint, p_body text) returns bigint language plpgsql security definer set search_path = '' as $$
declare
  m public.members := public.writer();
  new_id bigint;
begin
  if not exists (select 1 from public.posts where id = p_post and (hidden_at is null or m.is_owner)) then raise exception 'not_found'; end if;
  p_body := public.checked(p_body, 1, 3000, 'bad_comment');
  perform public.count_writing(m, 'comment', 30);
  insert into public.comments (post, author, body) values (p_post, m.id, p_body) returning id into new_id;
  return new_id;
end $$;

create function public.edit_comment(p_id bigint, p_body text) returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.members := public.writer();
begin
  update public.comments set body = public.checked(p_body, 1, 3000, 'bad_comment'), edited_at = now() where id = p_id and author = m.id;
  if not found then raise exception 'not_found'; end if;
end $$;

create function public.delete_comment(p_id bigint) returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.comments where id = p_id and author = auth.uid();
  if not found then raise exception 'not_found'; end if;
end $$;

-- ---------- the Owner ----------

create function public.set_status(p_id bigint, p_status text, p_note text default null) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.need_owner();
  p_note := nullif(public.checked(p_note, 0, 1000, 'bad_note'), '');
  if p_status is null or p_status not in ('review', 'planned', 'doing', 'done', 'declined') then raise exception 'bad_status'; end if;
  if p_status = 'declined' and p_note is null then raise exception 'needs_reason'; end if;
  update public.posts set status = p_status, status_note = p_note where id = p_id;
  if not found then raise exception 'not_found'; end if;
end $$;

/* Points a Post at an earlier one and gives that one its Votes; null takes the mark away, the Votes stay where they went. */
create function public.set_duplicate(p_id bigint, p_original bigint) returns void language plpgsql security definer set search_path = '' as $$
declare
  original bigint;
begin
  perform public.need_owner();
  if p_original is null then
    update public.posts set duplicate_of = null where id = p_id;
    return;
  end if;
  select coalesce(duplicate_of, id) into original from public.posts where id = p_original;
  if original is null or original = p_id then raise exception 'bad_original'; end if;
  -- Whatever pointed at this Post now points at the original, so there is never a chain.
  update public.posts set duplicate_of = original where id = p_id or duplicate_of = p_id;
  if not found then raise exception 'not_found'; end if;
  insert into public.votes (post, member) select original, v.member from public.votes v where v.post = p_id on conflict do nothing;
end $$;

create function public.hide_post(p_id bigint, p_on boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.need_owner();
  update public.posts set hidden_at = case when p_on then now() end where id = p_id;
end $$;

create function public.hide_comment(p_id bigint, p_on boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.need_owner();
  update public.comments set hidden_at = case when p_on then now() end where id = p_id;
end $$;

create function public.block_member(p_id uuid, p_on boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.need_owner();
  update public.members set blocked_at = case when p_on then now() end where id = p_id and not is_owner;
end $$;

create function public.blocked_members() returns table (id uuid, name text) language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.need_owner();
  return query select m.id, m.name from public.members m where m.blocked_at is not null order by m.blocked_at desc;
end $$;

-- ---------- finding Posts (as the reader: row level security applies) ----------

/* One page of 30, and one more row when there is a next page. Without a Status or a search, only open Posts. */
create function public.list_posts(p_search text default '', p_kind text default null, p_status text default null, p_top boolean default false, p_unanswered boolean default false, p_page integer default 0)
returns table (id bigint, kind text, title text, status text, votes integer, comments integer, answered boolean, hidden boolean, author text, voted boolean, created_at timestamptz)
language sql stable set search_path = '' as $$
  select p.id, p.kind, p.title, p.status, p.votes, p.comments, p.answered, p.hidden_at is not null, m.name,
    exists (select 1 from public.votes v where v.post = p.id and v.member = (select auth.uid())), p.created_at
  from public.posts p left join public.members m on m.id = p.author
  where p.removed_at is null and p.duplicate_of is null
    and (p_kind is null or p.kind = p_kind)
    and case when p_status is not null then p.status = p_status
             when btrim(coalesce(p_search, '')) <> '' or p_unanswered then true
             else p.status in ('review', 'planned', 'doing') end
    and (not p_unanswered or not p.answered)
    and (btrim(coalesce(p_search, '')) = '' or strpos(public.plain(p.title || ' ' || p.body), public.plain(btrim(p_search))) > 0)
  order by case when p_top then p.votes end desc nulls last, p.id desc
  limit 31 offset 30 * greatest(coalesce(p_page, 0), 0)
$$;

/* A Post with everything its page shows, or null when there is none for this reader. */
create function public.read_post(p_id bigint) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id, 'kind', p.kind, 'title', p.title, 'body', p.body, 'app_version', p.app_version, 'status', p.status, 'status_note', p.status_note,
    'votes', p.votes, 'hidden', p.hidden_at is not null, 'removed', p.removed_at is not null, 'edited', p.edited_at is not null, 'created_at', p.created_at,
    'author', (select jsonb_build_object('id', m.id, 'name', m.name, 'is_owner', m.is_owner) from public.members m where m.id = p.author),
    'voted', exists (select 1 from public.votes v where v.post = p.id and v.member = (select auth.uid())),
    'original', (select jsonb_build_object('id', o.id, 'title', o.title) from public.posts o where o.id = p.duplicate_of),
    'comments', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'body', c.body, 'hidden', c.hidden_at is not null, 'edited', c.edited_at is not null, 'created_at', c.created_at,
        'author', (select jsonb_build_object('id', m.id, 'name', m.name, 'is_owner', m.is_owner) from public.members m where m.id = c.author)) order by c.id)
      from public.comments c where c.post = p.id), '[]'))
  from public.posts p where p.id = p_id
$$;

create function public.similar_posts(p_title text) returns table (id bigint, title text, status text, votes integer) language sql stable set search_path = '' as $$
  select p.id, p.title, p.status, p.votes
  from public.posts p, lateral (select extensions.word_similarity(public.plain(p_title), public.plain(p.title)) as score) s
  where p.removed_at is null and p.duplicate_of is null and p.hidden_at is null and char_length(btrim(p_title)) >= 5 and s.score >= 0.45
  order by s.score desc, p.votes desc limit 4
$$;

-- ---------- who may call what ----------

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.is_owner(), public.plain(text), public.me(), public.list_posts(text, text, text, boolean, boolean, integer), public.read_post(bigint), public.similar_posts(text) to anon, authenticated;
grant execute on function
  public.set_name(text), public.delete_account(),
  public.create_post(text, text, text, text), public.edit_post(bigint, text, text), public.delete_post(bigint), public.set_vote(bigint, boolean),
  public.add_comment(bigint, text), public.edit_comment(bigint, text), public.delete_comment(bigint),
  public.set_status(bigint, text, text), public.set_duplicate(bigint, bigint), public.hide_post(bigint, boolean), public.hide_comment(bigint, boolean),
  public.block_member(uuid, boolean), public.blocked_members()
to authenticated;
