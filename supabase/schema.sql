-- Support Agent schema (Supabase / Postgres + pgvector)
-- Run in the Supabase SQL editor, or save as a migration.

create extension if not exists vector;

-- 1. Knowledge base -----------------------------------------------------------

create table documents (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  source_url text,
  created_at timestamptz not null default now()
);

create table chunks (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references documents(id) on delete cascade,
  content text not null,
  position int not null,
  embedding vector(1024) not null, -- matches voyage-3.5-lite; change if you switch models
  created_at timestamptz not null default now()
);

create index chunks_embedding_idx
  on chunks using hnsw (embedding vector_cosine_ops);

-- Similarity search used by the answer pipeline
create or replace function match_chunks(
  query_embedding vector(1024),
  match_count int default 5,
  min_similarity float default 0.3
)
returns table (
  id uuid,
  document_id uuid,
  content text,
  similarity float
)
language sql stable as $$
  select c.id, c.document_id, c.content,
         1 - (c.embedding <=> query_embedding) as similarity
  from chunks c
  where 1 - (c.embedding <=> query_embedding) >= min_similarity
  order by c.embedding <=> query_embedding
  limit match_count;
$$;

-- 2. Conversations ------------------------------------------------------------

create type conversation_status as enum ('bot', 'escalated', 'resolved');
create type message_role as enum ('user', 'assistant', 'agent');

create table conversations (
  id uuid primary key default gen_random_uuid(),
  status conversation_status not null default 'bot',
  customer_label text, -- e.g. anonymous visitor id or email
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references conversations(id) on delete cascade,
  role message_role not null,
  content text not null,
  -- For assistant messages: structured output from the model
  confidence numeric(3,2),
  sources jsonb, -- [{chunk_id, document_id, title, similarity}]
  -- Cost and latency tracking (shown in the dashboard)
  input_tokens int,
  output_tokens int,
  latency_ms int,
  created_at timestamptz not null default now()
);

create index messages_conversation_idx on messages (conversation_id, created_at);

-- 3. Escalation tickets -------------------------------------------------------

create type escalation_reason as enum (
  'low_confidence',
  'no_sources',
  'user_requested',
  'negative_sentiment',
  'policy_sensitive'
);

create table tickets (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null unique references conversations(id) on delete cascade,
  reason escalation_reason not null,
  summary text not null,           -- auto-generated for the human agent
  customer_intent text,
  bot_attempts text,               -- what the bot already tried
  suggested_reply text,            -- draft the human can edit and send
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

-- 4. Evals --------------------------------------------------------------------

create table eval_cases (
  id uuid primary key default gen_random_uuid(),
  question text not null,
  expected_answer text,            -- null when the docs can't answer
  should_escalate boolean not null default false,
  tags text[] default '{}'
);

create table eval_runs (
  id uuid primary key default gen_random_uuid(),
  label text not null,             -- e.g. "baseline", "reranker added"
  accuracy numeric(4,3),
  correct_escalation_rate numeric(4,3),
  hallucination_rate numeric(4,3),
  avg_cost_usd numeric(8,5),
  avg_latency_ms int,
  created_at timestamptz not null default now()
);

-- 5. Realtime for the agent inbox --------------------------------------------

alter publication supabase_realtime add table tickets, messages, conversations;

-- Keep updated_at fresh
create or replace function touch_conversation() returns trigger
language plpgsql as $$
begin
  update conversations set updated_at = now() where id = new.conversation_id;
  return new;
end;
$$;

create trigger messages_touch_conversation
  after insert on messages
  for each row execute function touch_conversation();

-- 6. Row level security -------------------------------------------------------
-- Writes go through server routes using the service-role key.
-- Lock the tables down for anonymous clients; open up read access for
-- authenticated agents only once you add auth.

alter table documents enable row level security;
alter table chunks enable row level security;
alter table conversations enable row level security;
alter table messages enable row level security;
alter table tickets enable row level security;
alter table eval_cases enable row level security;
alter table eval_runs enable row level security;

create policy "agents read conversations" on conversations
  for select to authenticated using (true);
create policy "agents read messages" on messages
  for select to authenticated using (true);
create policy "agents read tickets" on tickets
  for select to authenticated using (true);

-- 7. Permissions --------------------------------------------------------------
-- Newer Supabase projects do not give service_role access to tables created in
-- the SQL editor, so grant it explicitly. The server routes and scripts use this role.

grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Logged-in agents can read the inbox tables (used if you add Supabase Auth later)
grant usage on schema public to authenticated;
grant select on conversations, messages, tickets to authenticated;

-- Make future tables work the same way
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
