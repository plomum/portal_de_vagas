-- Superseded: translations live in jobs.board_config.__translations.
-- The Cloudflare build does not run migrations, so a new column broke
-- every jobs query in production. This migration is intentionally a no-op.
SELECT 1;
