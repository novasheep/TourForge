-- 乡见·共生 2.0 product architecture baseline.
-- Target: MySQL 8. Run after backing up the current platform database.

ALTER TABLE villages
  ADD COLUMN cover_image_url VARCHAR(500) DEFAULT '',
  ADD COLUMN development_stage VARCHAR(30) DEFAULT 'pilot';

CREATE TABLE IF NOT EXISTS resource_sources (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  resource_id BIGINT NOT NULL,
  source_type VARCHAR(40) DEFAULT 'official',
  title VARCHAR(160) DEFAULT '',
  url VARCHAR(500) DEFAULT '',
  reliability_level VARCHAR(30) DEFAULT 'unverified',
  review_status VARCHAR(30) DEFAULT 'pending',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_resource_source_resource (resource_id),
  INDEX idx_resource_source_review (review_status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS itinerary_versions (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  itinerary_id BIGINT NOT NULL,
  version_no INT DEFAULT 1,
  reason VARCHAR(255) DEFAULT '',
  snapshot_json JSON,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_itinerary_version_itinerary (itinerary_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS map_exports (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  itinerary_id BIGINT NOT NULL,
  version_id BIGINT NULL,
  provider VARCHAR(40) DEFAULT 'amap',
  export_type VARCHAR(40) DEFAULT 'app_link',
  status VARCHAR(30) DEFAULT 'pending',
  url VARCHAR(500) DEFAULT '',
  request_json JSON,
  response_json JSON,
  error_message TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_map_export_itinerary (itinerary_id),
  INDEX idx_map_export_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS favorites (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  guest_id VARCHAR(64) NOT NULL,
  target_type VARCHAR(40) NOT NULL,
  target_id BIGINT NOT NULL,
  note VARCHAR(255) DEFAULT '',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_favorite_guest (guest_id),
  INDEX idx_favorite_target (target_type, target_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
