-- 003_vr_digital_village.sql
-- 数字乡村 VR 漫游：村落配置、场景、景点、场景热点
-- 幂等：全部使用 CREATE TABLE IF NOT EXISTS，可重复执行；不删除、不修改既有村落/资源数据。
-- 坐标约定：
--   longitude / latitude            真实地图坐标（GCJ-02），未核实为 NULL
--   position_x / position_y / position_z  Three.js 三维世界坐标
--   yaw / pitch                     360° 全景球面视角（度）
-- 三类坐标不得互相代替。

CREATE TABLE IF NOT EXISTS scenic_spots (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '景点ID',
  village_id BIGINT NOT NULL COMMENT '关联村落ID',
  resource_id BIGINT NULL COMMENT '可选关联文旅资源ID',
  name VARCHAR(120) NOT NULL COMMENT '景点名称',
  category VARCHAR(40) DEFAULT 'architecture' COMMENT '分类：architecture/street/environment/village',
  description TEXT COMMENT '景点介绍',
  longitude DOUBLE NULL COMMENT '真实经度 GCJ-02，未核实为 NULL',
  latitude DOUBLE NULL COMMENT '真实纬度 GCJ-02，未核实为 NULL',
  coordinate_system VARCHAR(20) DEFAULT 'GCJ-02' COMMENT '坐标系统',
  accuracy_level VARCHAR(50) DEFAULT 'unverified' COMMENT '坐标精度：amap_poi/scenic_reference/unverified',
  amap_poi_id VARCHAR(80) DEFAULT '' COMMENT '高德地图POI ID',
  heritage_level VARCHAR(120) DEFAULT '' COMMENT '文物保护级别',
  source_url VARCHAR(500) DEFAULT '' COMMENT '资料来源链接',
  verification_status VARCHAR(30) DEFAULT 'pending' COMMENT '核验状态：verified/source_confirmed/pending',
  sort_order INT DEFAULT 0 COMMENT '展示排序',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  UNIQUE KEY uk_scenic_spot_village_name (village_id, name),
  KEY idx_scenic_spot_village (village_id),
  KEY idx_scenic_spot_resource (resource_id),
  KEY idx_scenic_spot_status (verification_status),
  CONSTRAINT fk_scenic_spot_village FOREIGN KEY (village_id) REFERENCES villages (id),
  CONSTRAINT fk_scenic_spot_resource FOREIGN KEY (resource_id) REFERENCES resources (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='VR景点与历史建筑表';

CREATE TABLE IF NOT EXISTS vr_scenes (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '场景ID',
  village_id BIGINT NOT NULL COMMENT '关联村落ID',
  scene_key VARCHAR(80) NOT NULL COMMENT '场景唯一键',
  title VARCHAR(120) NOT NULL COMMENT '场景名称',
  scene_type VARCHAR(20) DEFAULT 'ground' COMMENT '场景类型：aerial空中/ground地面',
  render_mode VARCHAR(30) DEFAULT 'procedural_3d' COMMENT '渲染模式：procedural_3d/panorama_360',
  category VARCHAR(30) DEFAULT 'architecture' COMMENT '底部分类：aerial/architecture/environment',
  description TEXT COMMENT '场景导览说明',
  panorama_url VARCHAR(500) DEFAULT '' COMMENT '360全景图地址（等距柱状投影）',
  thumbnail_url VARCHAR(500) DEFAULT '' COMMENT '场景缩略图地址',
  longitude DOUBLE NULL COMMENT '场景真实经度 GCJ-02',
  latitude DOUBLE NULL COMMENT '场景真实纬度 GCJ-02',
  coordinate_system VARCHAR(20) DEFAULT 'GCJ-02' COMMENT '坐标系统',
  initial_yaw DOUBLE DEFAULT 0 COMMENT '初始水平朝向（度）',
  initial_pitch DOUBLE DEFAULT 0 COMMENT '初始俯仰角（度）',
  sort_order INT DEFAULT 0 COMMENT '展示排序',
  is_demo TINYINT(1) DEFAULT 1 COMMENT '是否概念演示场景',
  status VARCHAR(20) DEFAULT 'active' COMMENT '状态：active/draft/archived',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  UNIQUE KEY uk_vr_scene_village_key (village_id, scene_key),
  KEY idx_vr_scene_village (village_id),
  KEY idx_vr_scene_status (status),
  CONSTRAINT fk_vr_scene_village FOREIGN KEY (village_id) REFERENCES villages (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='VR漫游场景表';

CREATE TABLE IF NOT EXISTS village_vr_configs (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '配置ID',
  village_id BIGINT NOT NULL COMMENT '关联村落ID',
  vr_enabled TINYINT(1) DEFAULT 0 COMMENT '是否开放VR云游',
  default_scene_id BIGINT NULL COMMENT '默认进入的VR场景ID',
  longitude DOUBLE NULL COMMENT '村落参考点经度 GCJ-02',
  latitude DOUBLE NULL COMMENT '村落参考点纬度 GCJ-02',
  coordinate_system VARCHAR(20) DEFAULT 'GCJ-02' COMMENT '坐标系统',
  coordinate_accuracy VARCHAR(50) DEFAULT 'unverified' COMMENT '坐标精度级别',
  coordinate_note VARCHAR(500) DEFAULT '' COMMENT '坐标来源与精度说明',
  description TEXT COMMENT 'VR 云游说明',
  cover_image VARCHAR(500) DEFAULT '' COMMENT 'VR 封面图地址',
  data_source_url VARCHAR(500) DEFAULT '' COMMENT '主要资料来源链接',
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  UNIQUE KEY uk_vr_config_village (village_id),
  KEY idx_vr_config_default_scene (default_scene_id),
  CONSTRAINT fk_vr_config_village FOREIGN KEY (village_id) REFERENCES villages (id),
  CONSTRAINT fk_vr_config_default_scene FOREIGN KEY (default_scene_id) REFERENCES vr_scenes (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='村落VR漫游总配置表';

CREATE TABLE IF NOT EXISTS vr_scene_hotspots (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '热点ID',
  scene_id BIGINT NOT NULL COMMENT '所属场景ID',
  hotspot_type VARCHAR(30) DEFAULT 'spot_info' COMMENT '热点类型：scene_nav场景导航/spot_info景点说明',
  label VARCHAR(120) NOT NULL COMMENT '热点显示名称',
  yaw DOUBLE NULL COMMENT '全景球面水平角（度）',
  pitch DOUBLE NULL COMMENT '全景球面俯仰角（度）',
  position_x DOUBLE NULL COMMENT 'Three.js世界坐标X',
  position_y DOUBLE NULL COMMENT 'Three.js世界坐标Y',
  position_z DOUBLE NULL COMMENT 'Three.js世界坐标Z',
  target_scene_id BIGINT NULL COMMENT '导航目标场景ID',
  scenic_spot_id BIGINT NULL COMMENT '关联景点ID',
  description TEXT COMMENT '热点说明',
  sort_order INT DEFAULT 0 COMMENT '展示排序',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  KEY idx_vr_hotspot_scene (scene_id),
  KEY idx_vr_hotspot_target (target_scene_id),
  KEY idx_vr_hotspot_spot (scenic_spot_id),
  CONSTRAINT fk_vr_hotspot_scene FOREIGN KEY (scene_id) REFERENCES vr_scenes (id) ON DELETE CASCADE,
  CONSTRAINT fk_vr_hotspot_target FOREIGN KEY (target_scene_id) REFERENCES vr_scenes (id),
  CONSTRAINT fk_vr_hotspot_spot FOREIGN KEY (scenic_spot_id) REFERENCES scenic_spots (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='VR场景热点表';
