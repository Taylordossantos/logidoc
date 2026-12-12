CREATE TABLE documents (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  file_name    text        NOT NULL,
  mime_type    text        NOT NULL,
  file_size    integer     NOT NULL,
  file_data    bytea       NOT NULL,
  doc_type     text        CHECK (doc_type IN ('danfe', 'cte', 'desconhecido')),
  status       text        NOT NULL DEFAULT 'processando'
               CHECK (status IN ('processando', 'extraido', 'revisar', 'revisado', 'erro')),
  data         jsonb,
  issues       jsonb       NOT NULL DEFAULT '[]'::jsonb,
  error        text,
  reviewed_at  timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX documents_created_at_idx ON documents (created_at DESC);
CREATE INDEX documents_status_idx ON documents (status);

-- Registro de cada chamada ao modelo de IA (observabilidade: custo, latência, falhas)
CREATE TABLE extractions (
  id             bigserial   PRIMARY KEY,
  document_id    uuid        NOT NULL REFERENCES documents (id) ON DELETE CASCADE,
  provider       text        NOT NULL,
  model          text        NOT NULL,
  latency_ms     integer     NOT NULL,
  input_tokens   integer,
  output_tokens  integer,
  success        boolean     NOT NULL,
  raw_output     jsonb,
  error          text,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX extractions_document_idx ON extractions (document_id);
