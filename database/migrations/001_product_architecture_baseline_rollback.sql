-- Rollback for 001_product_architecture_baseline.sql.
-- Use only after confirming dependent application code has been reverted.

DROP TABLE IF EXISTS favorites;
DROP TABLE IF EXISTS map_exports;
DROP TABLE IF EXISTS itinerary_versions;
DROP TABLE IF EXISTS resource_sources;

ALTER TABLE villages
  DROP COLUMN development_stage,
  DROP COLUMN cover_image_url;
