/**
 * Doc module — database migrations.
 *
 * Self-contained idempotent DDL against the shared host connection, mirroring
 * the nav/blog modules. Every statement is guarded with `IF NOT EXISTS` /
 * `ADD COLUMN IF NOT EXISTS`, so it can run on every boot as an upgrade path.
 *
 * The `pool` comes from the host project (imported via a path into the host's
 * server/ directory) — the module reuses the host connection, it never opens
 * its own.
 */
import { pool } from '~~/server/sdk'

const DDL = `
CREATE TABLE IF NOT EXISTS doc_categories (
  id          serial PRIMARY KEY,
  name        varchar(120)  NOT NULL,
  slug        varchar(160)  NOT NULL UNIQUE,
  description text,
  icon        varchar(64),
  sort_order  integer       NOT NULL DEFAULT 0,
  is_active   boolean       NOT NULL DEFAULT true,
  created_at  timestamptz   NOT NULL DEFAULT now(),
  updated_at  timestamptz   NOT NULL DEFAULT now(),
  deleted_at  timestamptz
);
CREATE INDEX IF NOT EXISTS doc_categories_slug_idx   ON doc_categories (slug);
CREATE INDEX IF NOT EXISTS doc_categories_active_idx ON doc_categories (is_active);

CREATE TABLE IF NOT EXISTS doc_docs (
  id           serial PRIMARY KEY,
  title        varchar(255) NOT NULL,
  slug         varchar(255) NOT NULL UNIQUE,
  excerpt      text,
  icon         varchar(64),
  category_id  integer      REFERENCES doc_categories(id) ON DELETE SET NULL,
  sort_order   integer      NOT NULL DEFAULT 0,
  is_active    boolean      NOT NULL DEFAULT true,
  status       varchar(32)  NOT NULL DEFAULT 'draft',
  published_at timestamptz,
  created_at   timestamptz  NOT NULL DEFAULT now(),
  updated_at   timestamptz  NOT NULL DEFAULT now(),
  deleted_at   timestamptz
);
CREATE INDEX IF NOT EXISTS doc_docs_slug_idx     ON doc_docs (slug);
CREATE INDEX IF NOT EXISTS doc_docs_category_idx ON doc_docs (category_id);
CREATE INDEX IF NOT EXISTS doc_docs_status_idx   ON doc_docs (status);

CREATE TABLE IF NOT EXISTS doc_sections (
  id         serial PRIMARY KEY,
  doc_id     integer      NOT NULL REFERENCES doc_docs(id) ON DELETE CASCADE,
  parent_id  integer      REFERENCES doc_sections(id) ON DELETE SET NULL,
  title      varchar(255) NOT NULL,
  content    jsonb,
  sort_order integer      NOT NULL DEFAULT 0,
  is_active  boolean      NOT NULL DEFAULT true,
  is_public  boolean      NOT NULL DEFAULT true,
  created_at timestamptz  NOT NULL DEFAULT now(),
  updated_at timestamptz  NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX IF NOT EXISTS doc_sections_doc_idx      ON doc_sections (doc_id);
-- Upgrade path: nested section outline (parent section id).
ALTER TABLE doc_sections ADD COLUMN IF NOT EXISTS parent_id integer REFERENCES doc_sections(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS doc_sections_parent_idx   ON doc_sections (parent_id);

-- Upgrade path: version history snapshot column (jsonb array, newest first).
ALTER TABLE doc_sections ADD COLUMN IF NOT EXISTS versions jsonb NOT NULL DEFAULT '[]';

-- Upgrade path: per-section public/anonymous readability switch.
ALTER TABLE doc_sections ADD COLUMN IF NOT EXISTS is_public boolean NOT NULL DEFAULT true;

-- Upgrade path: read-only reference to another section (title/content resolve from source).
ALTER TABLE doc_sections ADD COLUMN IF NOT EXISTS ref_section_id integer REFERENCES doc_sections(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS doc_sections_ref_idx ON doc_sections (ref_section_id);

-- Upgrade path: per-section metadata (e.g. teacher narration personalization).
ALTER TABLE doc_sections ADD COLUMN IF NOT EXISTS meta jsonb NOT NULL DEFAULT '{}';

-- Reader TOC completion: blocks the signed-in reader has hovered / read.
CREATE TABLE IF NOT EXISTS doc_reader_seen (
  user_id    integer     NOT NULL,
  doc_id     integer     NOT NULL,
  section_id integer     NOT NULL,
  block_key  varchar(64) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, doc_id, section_id, block_key)
);
CREATE INDEX IF NOT EXISTS doc_reader_seen_section_idx
  ON doc_reader_seen (user_id, doc_id, section_id);

-- Reusable content blocks: a section body may hold igcseBlock nodes that
-- reference these rows by id. The block content is stored once and can be
-- embedded in any number of sections/documents.
CREATE TABLE IF NOT EXISTS doc_blocks (
  id                serial PRIMARY KEY,
  title             varchar(255) NOT NULL DEFAULT '',
  content           jsonb        NOT NULL DEFAULT '{"type":"doc","content":[]}'::jsonb,
  source_doc_id     integer,
  source_section_id integer,
  created_at        timestamptz  NOT NULL DEFAULT now(),
  updated_at        timestamptz  NOT NULL DEFAULT now(),
  deleted_at        timestamptz
);
CREATE INDEX IF NOT EXISTS doc_blocks_source_doc_idx ON doc_blocks (source_doc_id);
CREATE INDEX IF NOT EXISTS doc_blocks_source_section_idx ON doc_blocks (source_section_id);

-- Reader error reports for content blocks. One report per block per reporter
-- key (logged-in user id, or an anonymous IP+UA fingerprint).
CREATE TABLE IF NOT EXISTS doc_block_reports (
  id           serial PRIMARY KEY,
  block_id     integer      NOT NULL REFERENCES doc_blocks(id) ON DELETE CASCADE,
  user_id      integer,
  reporter_key varchar(160) NOT NULL,
  created_at   timestamptz  NOT NULL DEFAULT now(),
  UNIQUE (block_id, reporter_key)
);
CREATE INDEX IF NOT EXISTS doc_block_reports_block_idx ON doc_block_reports (block_id);
`

/**
 * Apply the doc schema (idempotent). Safe to call on every server boot.
 */
export async function runDocMigrations(): Promise<void> {
  await pool.query(DDL)
}