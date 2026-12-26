-- Chat between a patient and their pharmacist. Everything here is new.

create table reflow_private.chat_messages (
  -- The sender's app chooses the id, so sending again adds nothing.
  id uuid primary key,
  patient_id uuid not null references public.patients (id) on delete cascade,
  pharmacist_id uuid not null references public.app_users (id) on delete cascade,
  from_patient boolean not null,
  body text not null check (char_length(body) between 1 and 2000),
  sent_at timestamptz not null,
  -- One time for each message of a conversation, so a page can continue from a time alone.
  unique (patient_id, pharmacist_id, sent_at)
);
create index chat_messages_pharmacist on reflow_private.chat_messages (pharmacist_id, sent_at);

create table reflow_private.chat_reads (
  patient_id uuid not null references public.patients (id) on delete cascade,
  pharmacist_id uuid not null references public.app_users (id) on delete cascade,
  reader_id uuid not null references public.app_users (id) on delete cascade,
  read_at timestamptz not null,
  primary key (patient_id, pharmacist_id, reader_id)
);
create index chat_reads_pharmacist on reflow_private.chat_reads (pharmacist_id);
create index chat_reads_reader on reflow_private.chat_reads (reader_id);

alter table reflow_private.chat_messages enable row level security;
alter table reflow_private.chat_reads enable row level security;
revoke all on reflow_private.chat_messages, reflow_private.chat_reads from public, anon, authenticated, service_role;

-- Every chat function asks this who may open what. A patient keeps reading what they wrote to an earlier pharmacist.
-- A pharmacist sees a conversation only while they are the patient's pharmacist.
create function reflow_private.chat_pairs(only_other uuid)
returns table (other uuid, patient_id uuid, pharmacist_id uuid, can_send boolean)
language sql stable security definer set search_path = ''
as $$
  select patient.id, patient.id, viewer.id, true
  from public.app_users as viewer
  join public.patients as patient on patient.pharmacy_id = viewer.pharmacy_id
  where viewer.id = (select auth.uid()) and viewer.role = 'pharmacist'
    and (chat_pairs.only_other is null or patient.id = chat_pairs.only_other)
    and reflow_private.patient_pharmacist(patient.id) = viewer.id
  union all
  select partner.id, patient.id, partner.id, coalesce(partner.id = reflow_private.patient_pharmacist(patient.id), false)
  from public.patients as patient
  cross join lateral (
    select reflow_private.patient_pharmacist(patient.id) as id
    union
    select message.pharmacist_id from reflow_private.chat_messages as message where message.patient_id = patient.id
  ) as partner
  where patient.id = (select auth.uid()) and partner.id is not null
    and (chat_pairs.only_other is null or partner.id = chat_pairs.only_other);
$$;

create function public.chat_list() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('other', pair.other, 'name', account.display_name,
    'demo', reflow_private.is_demo_account((select auth.uid())), 'canSend', pair.can_send,
    'unread', (select count(*) from reflow_private.chat_messages as message
      where message.patient_id = pair.patient_id and message.pharmacist_id = pair.pharmacist_id
        and message.from_patient <> (pair.patient_id = (select auth.uid()))
        and message.sent_at > coalesce((select mark.read_at from reflow_private.chat_reads as mark
          where mark.patient_id = pair.patient_id and mark.pharmacist_id = pair.pharmacist_id
            and mark.reader_id = (select auth.uid())), '-infinity')),
    'lastAt', last.sent_at, 'lastText', last.body,
    'lastMine', coalesce(last.from_patient = (pair.patient_id = (select auth.uid())), false))
    order by last.sent_at desc nulls last, account.display_name, pair.other), '[]'::jsonb)
  from reflow_private.chat_pairs(null) as pair
  join public.app_users as account on account.id = pair.other
  left join lateral (
    select message.sent_at, message.body, message.from_patient from reflow_private.chat_messages as message
    where message.patient_id = pair.patient_id and message.pharmacist_id = pair.pharmacist_id
    order by message.sent_at desc, message.id desc limit 1
  ) as last on true;
$$;

create function public.chat_messages(other uuid, before timestamptz default null) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'messages', coalesce((
      select jsonb_agg(jsonb_build_object('id', page.id, 'mine', page.from_patient = (pair.patient_id = (select auth.uid())),
        'text', page.body, 'sentAt', page.sent_at,
        'read', page.sent_at <= coalesce((select mark.read_at from reflow_private.chat_reads as mark
          where mark.patient_id = pair.patient_id and mark.pharmacist_id = pair.pharmacist_id
            and mark.reader_id = case when page.from_patient then pair.pharmacist_id else pair.patient_id end), '-infinity'))
        order by page.sent_at, page.id)
      from (
        select message.* from reflow_private.chat_messages as message
        where message.patient_id = pair.patient_id and message.pharmacist_id = pair.pharmacist_id
          and (chat_messages.before is null or message.sent_at < chat_messages.before)
        order by message.sent_at desc, message.id desc limit 50
      ) as page), '[]'::jsonb),
    'more', exists (
      select from reflow_private.chat_messages as message
      where message.patient_id = pair.patient_id and message.pharmacist_id = pair.pharmacist_id
        and (chat_messages.before is null or message.sent_at < chat_messages.before)
      order by message.sent_at desc, message.id desc offset 50))
  from reflow_private.chat_pairs(chat_messages.other) as pair
  where chat_messages.other is not null;
$$;

create function public.chat_send(other uuid, message_id uuid, message text) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  sender uuid := (select auth.uid());
  written text := btrim(chat_send.message, E' \t\r\n');
  pair record;
begin
  -- One send of a person at a time, so a retry and the limit see every message before them.
  perform pg_advisory_xact_lock(hashtextextended('chat:' || sender::text, 0));
  if exists (select from reflow_private.chat_messages as sent where sent.id = chat_send.message_id
    and case when sent.from_patient then sent.patient_id else sent.pharmacist_id end = sender
    and case when sent.from_patient then sent.pharmacist_id else sent.patient_id end = chat_send.other)
  then return 'sent'; end if;

  select * into pair from reflow_private.chat_pairs(chat_send.other) as allowed where allowed.can_send;
  if chat_send.other is null or pair.other is null then return 'closed'; end if;
  if chat_send.message_id is null or written is null or char_length(written) not between 1 and 2000
    or exists (select from reflow_private.chat_messages as taken where taken.id = chat_send.message_id)
  then return 'invalid'; end if;
  if (select count(*) from reflow_private.chat_messages as recent
    where case when recent.from_patient then recent.patient_id else recent.pharmacist_id end = sender
      and (recent.patient_id = sender or recent.pharmacist_id = sender)
      and recent.sent_at > clock_timestamp() - interval '10 minutes') >= 30
  then return 'too-many'; end if;

  -- Both people write to one conversation, so its times are given out one after the other.
  if pair.patient_id <> sender then
    perform pg_advisory_xact_lock(hashtextextended('chat:' || pair.patient_id::text, 0));
  end if;
  insert into reflow_private.chat_messages (id, patient_id, pharmacist_id, from_patient, body, sent_at)
  select chat_send.message_id, pair.patient_id, pair.pharmacist_id, pair.patient_id = sender, written,
    -- Whole milliseconds, because JavaScript and Android drop the rest of a time that they send back.
    greatest(date_trunc('milliseconds', clock_timestamp()), max(earlier.sent_at) + interval '1 millisecond')
  from reflow_private.chat_messages as earlier
  where earlier.patient_id = pair.patient_id and earlier.pharmacist_id = pair.pharmacist_id;
  perform reflow_private.notify_chat(chat_send.other);
  return 'sent';
end;
$$;

-- Up to the newest message the person has on screen, because another can have arrived since. Without it, everything counts as read.
create function public.chat_read(other uuid, seen timestamptz default null) returns void
language sql security definer set search_path = ''
as $$
  insert into reflow_private.chat_reads as mark (patient_id, pharmacist_id, reader_id, read_at)
  select pair.patient_id, pair.pharmacist_id, (select auth.uid()), least(chat_read.seen, greatest(clock_timestamp(), (
    select max(message.sent_at) from reflow_private.chat_messages as message
    where message.patient_id = pair.patient_id and message.pharmacist_id = pair.pharmacist_id)))
  from reflow_private.chat_pairs(chat_read.other) as pair
  where chat_read.other is not null
  on conflict (patient_id, pharmacist_id, reader_id) do update set read_at = greatest(mark.read_at, excluded.read_at);
$$;

-- The app's notices, now with the number of unread messages.
create or replace function public.my_notices() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select reflow_private.notices_of((select auth.uid()), now()) || jsonb_build_object('unreadChats',
    (select coalesce(sum((chat ->> 'unread')::integer), 0) from jsonb_array_elements(public.chat_list()) as chat));
$$;

revoke execute on function reflow_private.chat_pairs(uuid), public.chat_list(), public.chat_messages(uuid, timestamptz),
  public.chat_send(uuid, uuid, text), public.chat_read(uuid, timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.chat_list(), public.chat_messages(uuid, timestamptz), public.chat_send(uuid, uuid, text),
  public.chat_read(uuid, timestamptz) to authenticated;
