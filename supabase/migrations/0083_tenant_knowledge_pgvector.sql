-- Migration 0083: Phase 2 Tenant Knowledge Base (pgvector) for WhatsApp Reply Agent
-- Stores uploaded company handbooks/FAQs chunked & embedded per account_id.

create extension if not exists vector;

create table if not exists public.tenant_knowledge_docs (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  filename text not null,
  mime_type text not null default 'text/plain',
  chunk_count int not null default 0,
  char_count int not null default 0,
  status text not null default 'ready' check (status in ('processing', 'ready', 'failed')),
  created_at timestamptz not null default now()
);

create index if not exists tenant_knowledge_docs_account_idx
  on public.tenant_knowledge_docs (account_id, created_at desc);

alter table public.tenant_knowledge_docs enable row level security;

create policy tenant_knowledge_docs_isolation on public.tenant_knowledge_docs
  for all
  using (account_id = auth.uid())
  with check (account_id = auth.uid());

grant select, insert, update, delete on table public.tenant_knowledge_docs to authenticated;
grant all on table public.tenant_knowledge_docs to service_role;

create table if not exists public.tenant_knowledge_chunks (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  doc_id uuid not null references public.tenant_knowledge_docs(id) on delete cascade,
  chunk_index int not null,
  content text not null,
  embedding vector(1536) not null,
  created_at timestamptz not null default now()
);

create index if not exists tenant_knowledge_chunks_account_doc_idx
  on public.tenant_knowledge_chunks (account_id, doc_id, chunk_index);

create index if not exists tenant_knowledge_chunks_embedding_idx
  on public.tenant_knowledge_chunks
  using hnsw (embedding vector_cosine_ops);

alter table public.tenant_knowledge_chunks enable row level security;

create policy tenant_knowledge_chunks_isolation on public.tenant_knowledge_chunks
  for all
  using (account_id = auth.uid())
  with check (account_id = auth.uid());

grant select, insert, update, delete on table public.tenant_knowledge_chunks to authenticated;
grant all on table public.tenant_knowledge_chunks to service_role;

-- Tenant-isolated vector similarity search RPC
create or replace function public.match_tenant_knowledge_chunks(
  p_account_id uuid,
  p_query_embedding vector(1536),
  p_match_count int default 4,
  p_similarity_threshold float default 0.3
)
returns table (
  id uuid,
  doc_id uuid,
  content text,
  similarity float
)
language sql
stable
security definer
set search_path = public
as $$
  select
    c.id,
    c.doc_id,
    c.content,
    1 - (c.embedding <=> p_query_embedding) as similarity
  from public.tenant_knowledge_chunks c
  where c.account_id = p_account_id
    and 1 - (c.embedding <=> p_query_embedding) >= p_similarity_threshold
  order by c.embedding <=> p_query_embedding
  limit greatest(1, least(p_match_count, 10));
$$;

grant execute on function public.match_tenant_knowledge_chunks(uuid, vector, int, float) to authenticated;
grant execute on function public.match_tenant_knowledge_chunks(uuid, vector, int, float) to service_role;
