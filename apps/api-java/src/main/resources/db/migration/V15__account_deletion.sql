-- Account deletion (ADMIN action): accounts are tombstoned, never physically
-- removed, so threads and posts keep their history. A deleted member cannot
-- log in, is invisible in every listing and their profile returns 404.
ALTER TABLE users ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP;
