CREATE DATABASE IF NOT EXISTS xiangjian CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE xiangjian;

CREATE TABLE IF NOT EXISTS villages (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '村落ID',
  name VARCHAR(100) NOT NULL COMMENT '村落名称',
  province VARCHAR(50) DEFAULT '' COMMENT '省份',
  city VARCHAR(50) DEFAULT '' COMMENT '城市',
  district VARCHAR(50) DEFAULT '' COMMENT '区县',
  town VARCHAR(50) DEFAULT '' COMMENT '乡镇街道',
  description TEXT COMMENT '村落简介',
  center_lng DOUBLE DEFAULT 0 COMMENT '中心点经度',
  center_lat DOUBLE DEFAULT 0 COMMENT '中心点纬度',
  cover_image_url VARCHAR(500) DEFAULT '' COMMENT '封面图片地址',
  images JSON COMMENT '图库图片URL数组',
  development_stage VARCHAR(30) DEFAULT 'pilot' COMMENT '建设阶段：pilot试点/deep_pilot深度试点/verified已核验',
  village_type VARCHAR(20) DEFAULT 'village' COMMENT '类型：village村落/scenic景区',
  sort_order INT NOT NULL DEFAULT 0 COMMENT '展示排序序号，越小越靠前',
  verification_level VARCHAR(30) DEFAULT 'seed' COMMENT '资料核验等级',
  source_url VARCHAR(500) DEFAULT '' COMMENT '村落资料来源链接',
  amap_poi_id VARCHAR(80) DEFAULT '' COMMENT '高德地图POI ID',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  INDEX idx_village_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='乡村目的地基础信息表';

CREATE TABLE IF NOT EXISTS resources (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '资源ID',
  village_id BIGINT NOT NULL COMMENT '所属村落ID',
  merchant_id BIGINT NULL COMMENT '所属经营主体ID，空表示平台或公共资源',
  name VARCHAR(120) NOT NULL COMMENT '资源名称',
  resource_type VARCHAR(40) NOT NULL COMMENT '资源类型：workshop/culture/nature/cafe/homestay等',
  address VARCHAR(255) DEFAULT '' COMMENT '资源地址',
  description TEXT COMMENT '资源介绍',
  cover_image_url VARCHAR(500) DEFAULT '' COMMENT '资源封面图片地址',
  images JSON COMMENT '图库图片URL数组（详情轮播）',
  longitude DOUBLE DEFAULT 0 COMMENT '经度',
  latitude DOUBLE DEFAULT 0 COMMENT '纬度',
  amap_poi_id VARCHAR(80) DEFAULT '' COMMENT '高德地图POI ID',
  open_time VARCHAR(120) DEFAULT '' COMMENT '开放时间说明',
  open_time_json JSON COMMENT '结构化开放时间JSON',
  duration_minutes INT DEFAULT 45 COMMENT '建议游玩时长分钟',
  estimated_cost DOUBLE DEFAULT 0 COMMENT '单人预估费用',
  culture_score DOUBLE DEFAULT 0 COMMENT '文化价值评分',
  local_benefit_score DOUBLE DEFAULT 0 COMMENT '本地带动评分',
  popularity_score DOUBLE DEFAULT 0 COMMENT '热度评分（高德评分0-5）',
  hub_name VARCHAR(120) DEFAULT '' COMMENT '最近交通枢纽名称',
  hub_type VARCHAR(20) DEFAULT '' COMMENT '枢纽类型：火车站/高铁站/地铁站',
  hub_distance_meters INT DEFAULT 0 COMMENT '到最近枢纽的距离（米）',
  tags JSON COMMENT '资源标签JSON数组',
  verification_status VARCHAR(30) DEFAULT 'pending' COMMENT '核验状态：pending/source_confirmed/pending_operation/rejected',
  is_active BOOLEAN DEFAULT TRUE COMMENT '是否启用',
  source_url VARCHAR(500) DEFAULT '' COMMENT '主要来源链接',
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  INDEX idx_resources_village (village_id),
  INDEX idx_resources_merchant (merchant_id),
  INDEX idx_resources_type (resource_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='文旅资源与体验点表';

CREATE TABLE IF NOT EXISTS resource_sources (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '来源ID',
  resource_id BIGINT NOT NULL COMMENT '关联资源ID',
  source_type VARCHAR(40) DEFAULT 'official' COMMENT '来源类型：official官方/media媒体/merchant商户/manual人工',
  title VARCHAR(160) DEFAULT '' COMMENT '来源标题',
  url VARCHAR(500) DEFAULT '' COMMENT '来源链接',
  reliability_level VARCHAR(30) DEFAULT 'unverified' COMMENT '可靠等级：official/authorized/public/unverified',
  review_status VARCHAR(30) DEFAULT 'pending' COMMENT '审核状态',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  INDEX idx_resource_source_resource (resource_id),
  INDEX idx_resource_source_review (review_status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='资源来源与核验依据表';

CREATE TABLE IF NOT EXISTS culture_documents (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '文化资料ID',
  village_id BIGINT NOT NULL COMMENT '所属村落ID',
  title VARCHAR(160) NOT NULL COMMENT '资料标题',
  content MEDIUMTEXT NOT NULL COMMENT '资料正文',
  images JSON COMMENT '资料图片JSON数组，包含MinIO URL、图片说明与来源',
  source_url VARCHAR(500) DEFAULT '' COMMENT '来源链接',
  review_status VARCHAR(30) DEFAULT 'reviewed' COMMENT '审核状态：pending/reviewed/rejected',
  tags JSON COMMENT '文化标签JSON数组',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  INDEX idx_culture_village (village_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='文化知识与讲解资料表';

CREATE TABLE IF NOT EXISTS activity_availability (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '开放状态ID',
  resource_id BIGINT NOT NULL COMMENT '资源ID',
  status VARCHAR(30) DEFAULT 'requires_confirmation' COMMENT '开放状态：open/requires_confirmation/full/paused/closed',
  capacity INT DEFAULT 0 COMMENT '总容量，0表示不限制或未设置',
  remaining INT DEFAULT 0 COMMENT '剩余容量',
  note VARCHAR(255) DEFAULT '' COMMENT '开放状态说明',
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  INDEX idx_availability_resource (resource_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='活动开放状态与容量表';

CREATE TABLE IF NOT EXISTS activity_slots (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '活动场次ID',
  resource_id BIGINT NOT NULL COMMENT '资源ID',
  slot_date VARCHAR(20) DEFAULT '' COMMENT '场次日期YYYY-MM-DD',
  start_time VARCHAR(20) DEFAULT '' COMMENT '开始时间HH:mm',
  end_time VARCHAR(20) DEFAULT '' COMMENT '结束时间HH:mm',
  capacity INT DEFAULT 0 COMMENT '场次容量',
  remaining INT DEFAULT 0 COMMENT '剩余容量',
  status VARCHAR(30) DEFAULT 'open' COMMENT '状态：open/full/paused/closed',
  note VARCHAR(255) DEFAULT '' COMMENT '备注',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  INDEX idx_activity_slot_resource (resource_id),
  INDEX idx_activity_slot_date (slot_date),
  INDEX idx_activity_slot_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='活动日期与场次容量表';

CREATE TABLE IF NOT EXISTS chat_sessions (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '会话ID',
  user_id BIGINT NULL COMMENT '用户ID',
  guest_id VARCHAR(64) NULL COMMENT '匿名游客ID',
  village_id BIGINT NULL COMMENT '关联村落ID',
  title VARCHAR(200) COMMENT '会话标题',
  context_summary TEXT COMMENT '上下文摘要',
  state_json JSON COMMENT '会话状态JSON',
  share_token VARCHAR(64) NULL COMMENT '公开分享令牌（非空即可被任何人只读查看）',
  shared_at DATETIME NULL COMMENT '最近一次分享时间',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  deleted_at DATETIME NULL COMMENT '删除时间',
  INDEX idx_session_user (user_id),
  INDEX idx_session_village (village_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='AI导游与行程助手会话表';

CREATE TABLE IF NOT EXISTS chat_messages (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '消息ID',
  session_id BIGINT NOT NULL COMMENT '会话ID',
  role ENUM('user','assistant','tool') NOT NULL COMMENT '消息角色',
  content MEDIUMTEXT COMMENT '消息内容',
  reasoning MEDIUMTEXT COMMENT '推理模型的思考内容（与正文分离存储）',
  input_type ENUM('text','voice','image','system') DEFAULT 'text' COMMENT '输入类型',
  model_name VARCHAR(100) DEFAULT '' COMMENT '模型名称',
  source_refs JSON COMMENT '引用来源JSON',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  INDEX idx_message_session_time (session_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='AI会话消息表';

CREATE TABLE IF NOT EXISTS agent_tool_calls (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '工具调用ID',
  session_id BIGINT NOT NULL COMMENT '会话ID',
  tool_name VARCHAR(80) NOT NULL COMMENT '工具名称',
  arguments_json JSON COMMENT '工具入参JSON',
  result_json JSON COMMENT '工具结果JSON',
  status VARCHAR(30) DEFAULT 'success' COMMENT '调用状态',
  elapsed_ms INT DEFAULT 0 COMMENT '耗时毫秒',
  error_message TEXT COMMENT '错误信息',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  INDEX idx_tool_session (session_id),
  INDEX idx_tool_name (tool_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='智能体工具调用日志表';

CREATE TABLE IF NOT EXISTS itineraries (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '行程ID',
  session_id BIGINT NULL COMMENT '来源会话ID',
  village_id BIGINT NOT NULL COMMENT '目的地村落ID',
  title VARCHAR(160) NOT NULL COMMENT '行程标题',
  status VARCHAR(30) DEFAULT 'draft' COMMENT '行程状态',
  request_json JSON COMMENT '用户规划请求JSON',
  score_json JSON COMMENT '规划评分与约束结果JSON',
  map_url VARCHAR(500) DEFAULT '' COMMENT '高德专属地图或站内地图链接',
  guide_text TEXT COMMENT '大模型生成的文字版旅行攻略正文',
  weather_json JSON COMMENT '出行期间天气与建议（仅在用户指明日期时）',
  pinned BOOLEAN DEFAULT FALSE COMMENT '是否置顶到个人中心',
  total_cost DOUBLE DEFAULT 0 COMMENT '总费用',
  total_minutes INT DEFAULT 0 COMMENT '总时长分钟',
  deleted_at DATETIME NULL COMMENT '软删除时间（进入回收站，90 天后自动清除）',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  INDEX idx_itinerary_session (session_id),
  INDEX idx_itinerary_village (village_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='用户智能行程主表';

CREATE TABLE IF NOT EXISTS itinerary_items (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '行程明细ID',
  itinerary_id BIGINT NOT NULL COMMENT '行程ID',
  resource_id BIGINT NULL COMMENT '关联资源ID',
  day INT DEFAULT 1 COMMENT '第几天',
  order_no INT DEFAULT 1 COMMENT '当天顺序',
  place_name VARCHAR(160) NOT NULL COMMENT '地点名称',
  arrival_time VARCHAR(20) DEFAULT '' COMMENT '到达时间',
  duration_minutes INT DEFAULT 45 COMMENT '停留时长分钟',
  estimated_cost DOUBLE DEFAULT 0 COMMENT '预计费用',
  longitude DOUBLE DEFAULT 0 COMMENT '经度',
  latitude DOUBLE DEFAULT 0 COMMENT '纬度',
  reservation_status VARCHAR(40) DEFAULT 'not_required' COMMENT '预约状态',
  verification_status VARCHAR(40) DEFAULT 'pending' COMMENT '点位核验状态',
  reason TEXT COMMENT '推荐原因',
  meta_json JSON COMMENT '扩展信息JSON',
  INDEX idx_itinerary_items (itinerary_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='用户智能行程明细表';

CREATE TABLE IF NOT EXISTS itinerary_versions (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '行程版本ID',
  itinerary_id BIGINT NOT NULL COMMENT '行程ID',
  version_no INT DEFAULT 1 COMMENT '版本号',
  reason VARCHAR(255) DEFAULT '' COMMENT '版本变更原因',
  snapshot_json JSON COMMENT '行程快照JSON',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  INDEX idx_itinerary_version_itinerary (itinerary_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='行程版本与重规划记录表';

CREATE TABLE IF NOT EXISTS map_exports (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '地图导出ID',
  itinerary_id BIGINT NOT NULL COMMENT '行程ID',
  version_id BIGINT NULL COMMENT '行程版本ID',
  provider VARCHAR(40) DEFAULT 'amap' COMMENT '地图服务商',
  export_type VARCHAR(40) DEFAULT 'app_link' COMMENT '导出类型：app_link/js_preview等',
  status VARCHAR(30) DEFAULT 'pending' COMMENT '导出状态',
  url VARCHAR(500) DEFAULT '' COMMENT '地图链接',
  request_json JSON COMMENT '请求JSON',
  response_json JSON COMMENT '响应JSON',
  error_message TEXT COMMENT '错误信息',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  INDEX idx_map_export_itinerary (itinerary_id),
  INDEX idx_map_export_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='地图导出与高德专属地图记录表';

CREATE TABLE IF NOT EXISTS route_plans (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '路线缓存ID',
  scope_type VARCHAR(30) NOT NULL DEFAULT '' COMMENT '作用域类型：itinerary/village',
  scope_id BIGINT NOT NULL DEFAULT 0 COMMENT '作用域ID（行程ID或村落ID）',
  day INT DEFAULT 0 COMMENT '行程内的天（0 表示不区分）',
  mode VARCHAR(20) DEFAULT 'driving' COMMENT '交通方式：driving/walking/transit',
  provider VARCHAR(30) DEFAULT 'amap' COMMENT '路线服务商',
  fingerprint VARCHAR(64) DEFAULT '' COMMENT '点位+方式指纹，变化即失效',
  status VARCHAR(30) DEFAULT 'ok' COMMENT '缓存状态：ok/partial_failed/failed',
  legs_json JSON COMMENT '相邻路段数组JSON',
  total_distance_meters INT DEFAULT 0 COMMENT '总距离（米）',
  total_duration_seconds INT DEFAULT 0 COMMENT '总耗时（秒）',
  error_message TEXT COMMENT '错误信息',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '刷新时间',
  INDEX idx_route_scope (scope_type, scope_id, day, mode)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='路线规划结果缓存表';

CREATE TABLE IF NOT EXISTS amap_cache (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '缓存ID',
  `key` VARCHAR(160) NOT NULL COMMENT '操作+参数的哈希',
  value JSON COMMENT '缓存的结果',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '写入时间',
  UNIQUE KEY uk_amap_cache_key (`key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='高德 Web 服务结果缓存表';

CREATE TABLE IF NOT EXISTS algorithm_experiments (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '算法实验ID',
  name VARCHAR(160) DEFAULT '' COMMENT '实验名称',
  scenario_key VARCHAR(80) DEFAULT 'custom' COMMENT '场景标识',
  dataset_version VARCHAR(80) DEFAULT 'live_mysql' COMMENT '数据集版本',
  random_seed INT DEFAULT 42 COMMENT '随机种子',
  config_json JSON COMMENT '实验配置JSON',
  status VARCHAR(30) DEFAULT 'completed' COMMENT '实验状态',
  created_by BIGINT NULL COMMENT '创建人用户ID',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  INDEX idx_algorithm_experiment_scenario (scenario_key),
  INDEX idx_algorithm_experiment_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='算法研究实验主表';

CREATE TABLE IF NOT EXISTS algorithm_runs (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '算法运行ID',
  experiment_id BIGINT NOT NULL COMMENT '实验ID',
  algorithm_key VARCHAR(80) NOT NULL COMMENT '算法标识',
  algorithm_name VARCHAR(120) DEFAULT '' COMMENT '算法名称',
  algorithm_version VARCHAR(60) DEFAULT 'p0' COMMENT '算法版本',
  status VARCHAR(30) DEFAULT 'completed' COMMENT '运行状态',
  metrics_json JSON COMMENT '指标JSON',
  constraint_report_json JSON COMMENT '约束报告JSON',
  route_summary_json JSON COMMENT '路线汇总JSON',
  trace_json JSON COMMENT '真实过程日志JSON',
  result_json JSON COMMENT '结果快照JSON',
  runtime_ms DOUBLE DEFAULT 0 COMMENT '运行耗时毫秒',
  error_message TEXT COMMENT '错误信息',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  INDEX idx_algorithm_run_experiment (experiment_id),
  INDEX idx_algorithm_run_key (algorithm_key),
  INDEX idx_algorithm_run_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='算法实验运行记录表';

CREATE TABLE IF NOT EXISTS algorithm_run_items (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '算法运行点位ID',
  run_id BIGINT NOT NULL COMMENT '运行ID',
  resource_id BIGINT NULL COMMENT '资源ID',
  day INT DEFAULT 1 COMMENT '第几天',
  order_no INT DEFAULT 1 COMMENT '顺序',
  place_name VARCHAR(160) DEFAULT '' COMMENT '点位名称',
  longitude DOUBLE DEFAULT 0 COMMENT '经度',
  latitude DOUBLE DEFAULT 0 COMMENT '纬度',
  duration_minutes INT DEFAULT 45 COMMENT '停留分钟',
  estimated_cost DOUBLE DEFAULT 0 COMMENT '预计费用',
  score DOUBLE DEFAULT 0 COMMENT '算法评分',
  reason TEXT COMMENT '推荐原因',
  meta_json JSON COMMENT '扩展信息JSON',
  INDEX idx_algorithm_item_run (run_id),
  INDEX idx_algorithm_item_resource (resource_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='算法实验点位结果表';

CREATE TABLE IF NOT EXISTS merchants (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '商户ID',
  village_id BIGINT NOT NULL COMMENT '所属村落ID',
  name VARCHAR(120) NOT NULL COMMENT '商户名称',
  contact_name VARCHAR(80) DEFAULT '' COMMENT '联系人姓名',
  contact_phone VARCHAR(40) DEFAULT '' COMMENT '联系电话',
  merchant_type VARCHAR(40) DEFAULT 'local_operator' COMMENT '商户类型',
  description TEXT COMMENT '商户介绍',
  status VARCHAR(30) DEFAULT 'active' COMMENT '商户状态',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  INDEX idx_merchant_village (village_id),
  INDEX idx_merchant_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='村落经营主体表';

CREATE TABLE IF NOT EXISTS user_accounts (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '用户ID',
  username VARCHAR(80) NOT NULL UNIQUE COMMENT '登录账号',
  password_hash VARCHAR(255) NOT NULL COMMENT '密码哈希',
  role VARCHAR(30) NOT NULL COMMENT '主角色缓存：user/merchant/admin',
  name VARCHAR(80) DEFAULT '' COMMENT '用户姓名或昵称',
  avatar_url VARCHAR(500) DEFAULT '' COMMENT '头像URL',
  status VARCHAR(30) DEFAULT 'active' COMMENT '账号状态：active/disabled',
  location_enabled TINYINT(1) DEFAULT 0 COMMENT '位置授权开关（默认关）',
  session_memory_enabled TINYINT(1) DEFAULT 1 COMMENT '会话记忆开关（默认开）',
  long_memory_enabled TINYINT(1) DEFAULT 0 COMMENT '长期记忆开关（默认关）',
  user_profile_json JSON COMMENT '长期记忆用户画像JSON',
  profile_updated_at DATETIME NULL COMMENT '画像最近更新时间',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  INDEX idx_user_username (username),
  INDEX idx_user_role (role)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='平台用户账号表';

CREATE TABLE IF NOT EXISTS roles (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '角色ID',
  code VARCHAR(40) NOT NULL UNIQUE COMMENT '角色编码：user/merchant/admin',
  name VARCHAR(80) NOT NULL COMMENT '角色名称',
  description VARCHAR(255) DEFAULT '' COMMENT '角色说明',
  status VARCHAR(30) DEFAULT 'active' COMMENT '角色状态',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  INDEX idx_role_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='RBAC角色表';

CREATE TABLE IF NOT EXISTS user_roles (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '用户角色关系ID',
  user_id BIGINT NOT NULL COMMENT '用户ID',
  role_id BIGINT NOT NULL COMMENT '角色ID',
  status VARCHAR(30) DEFAULT 'active' COMMENT '关系状态',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  UNIQUE KEY uk_user_role (user_id, role_id),
  INDEX idx_user_role_user (user_id),
  INDEX idx_user_role_role (role_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='RBAC用户角色关系表';

CREATE TABLE IF NOT EXISTS permissions (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '权限ID',
  code VARCHAR(120) NOT NULL UNIQUE COMMENT '权限编码',
  name VARCHAR(120) NOT NULL COMMENT '权限名称',
  module VARCHAR(60) DEFAULT '' COMMENT '所属模块',
  description VARCHAR(255) DEFAULT '' COMMENT '权限说明',
  status VARCHAR(30) DEFAULT 'active' COMMENT '权限状态',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  INDEX idx_permission_code (code),
  INDEX idx_permission_module (module)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='RBAC权限点表';

CREATE TABLE IF NOT EXISTS role_permissions (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '角色权限关系ID',
  role_id BIGINT NOT NULL COMMENT '角色ID',
  permission_id BIGINT NOT NULL COMMENT '权限ID',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  UNIQUE KEY uk_role_permission (role_id, permission_id),
  INDEX idx_role_permission_role (role_id),
  INDEX idx_role_permission_permission (permission_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='RBAC角色权限关系表';

CREATE TABLE IF NOT EXISTS merchant_members (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '商户成员ID',
  merchant_id BIGINT NOT NULL COMMENT '商户ID',
  user_id BIGINT NOT NULL COMMENT '用户ID',
  role VARCHAR(30) DEFAULT 'owner' COMMENT '商户内角色',
  status VARCHAR(30) DEFAULT 'active' COMMENT '绑定状态',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  INDEX idx_member_merchant (merchant_id),
  INDEX idx_member_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='商户成员绑定表';

CREATE TABLE IF NOT EXISTS resource_merchants (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '资源商户关联ID',
  resource_id BIGINT NOT NULL COMMENT '文旅资源ID',
  merchant_id BIGINT NOT NULL COMMENT '经营商户ID',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  INDEX idx_rm_resource (resource_id),
  INDEX idx_rm_merchant (merchant_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='文旅资源与经营商户多对多关联表';

CREATE TABLE IF NOT EXISTS system_settings (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '设置项ID',
  `key` VARCHAR(80) NOT NULL COMMENT '配置键',
  value TEXT COMMENT '配置值',
  label VARCHAR(120) DEFAULT '' COMMENT '中文标签',
  `group` VARCHAR(40) DEFAULT 'general' COMMENT '分组',
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  UNIQUE KEY uk_setting_key (`key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='系统设置表';

CREATE TABLE IF NOT EXISTS operation_audit_logs (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '审计日志ID',
  actor_user_id BIGINT NULL COMMENT '操作者用户ID',
  actor_role VARCHAR(30) DEFAULT '' COMMENT '操作者角色',
  action VARCHAR(80) NOT NULL COMMENT '操作动作',
  target_type VARCHAR(60) NOT NULL COMMENT '操作对象类型',
  target_id BIGINT NULL COMMENT '操作对象ID',
  detail_json JSON COMMENT '操作详情JSON',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  INDEX idx_audit_actor (actor_user_id),
  INDEX idx_audit_action (action),
  INDEX idx_audit_target (target_type, target_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='后台操作审计日志表';

CREATE TABLE IF NOT EXISTS favorites (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '收藏ID',
  guest_id VARCHAR(64) NOT NULL COMMENT '用户归属键：user:{id}',
  target_type VARCHAR(40) NOT NULL COMMENT '收藏对象类型：village/resource/itinerary/culture',
  target_id BIGINT NOT NULL COMMENT '收藏对象ID',
  note VARCHAR(255) DEFAULT '' COMMENT '收藏备注',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  INDEX idx_favorite_guest (guest_id),
  INDEX idx_favorite_target (target_type, target_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='游客收藏表';

CREATE TABLE IF NOT EXISTS inquiries (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '咨询ID',
  village_id BIGINT NOT NULL COMMENT '村落ID',
  resource_id BIGINT NULL COMMENT '咨询资源ID',
  merchant_id BIGINT NULL COMMENT '接收商户ID',
  itinerary_id BIGINT NULL COMMENT '关联行程ID',
  session_id BIGINT NULL COMMENT '关联会话ID',
  guest_id VARCHAR(64) DEFAULT '' COMMENT '匿名游客ID',
  visitor_name VARCHAR(80) DEFAULT '' COMMENT '游客姓名',
  contact VARCHAR(120) DEFAULT '' COMMENT '联系方式',
  preferred_time VARCHAR(120) DEFAULT '' COMMENT '期望体验时间',
  people_count INT DEFAULT 1 COMMENT '出行人数',
  message TEXT COMMENT '咨询内容',
  status VARCHAR(30) DEFAULT 'submitted' COMMENT '咨询状态：submitted/contacted/confirmed/closed',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  INDEX idx_inquiry_village (village_id),
  INDEX idx_inquiry_resource (resource_id),
  INDEX idx_inquiry_merchant (merchant_id),
  INDEX idx_inquiry_guest (guest_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='游客体验咨询表';

CREATE TABLE IF NOT EXISTS menus (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '菜单ID',
  parent_id BIGINT NULL COMMENT '父菜单ID',
  name VARCHAR(80) DEFAULT '' COMMENT '菜单名称',
  menu_type VARCHAR(20) DEFAULT 'page' COMMENT '类型：dir/page/button',
  icon VARCHAR(60) DEFAULT '' COMMENT '图标',
  path VARCHAR(160) DEFAULT '' COMMENT '路由路径',
  permission_code VARCHAR(120) DEFAULT '' COMMENT '权限码',
  order_no INT DEFAULT 0 COMMENT '排序',
  visible TINYINT(1) DEFAULT 1 COMMENT '是否可见',
  status VARCHAR(20) DEFAULT 'active' COMMENT '状态',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  INDEX idx_menu_parent (parent_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='后台菜单表';

CREATE TABLE IF NOT EXISTS role_menus (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '主键',
  role_id BIGINT NOT NULL COMMENT '角色ID',
  menu_id BIGINT NOT NULL COMMENT '菜单ID',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  INDEX idx_role_menu_role (role_id),
  INDEX idx_role_menu_menu (menu_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='角色-菜单关联表';

CREATE TABLE IF NOT EXISTS community_posts (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '攻略帖子ID',
  user_id BIGINT NULL COMMENT '作者用户ID',
  knowledge_consent TINYINT(1) NOT NULL DEFAULT 0 COMMENT '作者单独授权知识参考',
  author_name VARCHAR(80) DEFAULT '' COMMENT '作者显示名',
  title VARCHAR(160) DEFAULT '' COMMENT '标题',
  excerpt TEXT COMMENT '摘要',
  content LONGTEXT COMMENT '正文(Markdown)',
  cover_image_url VARCHAR(500) DEFAULT '' COMMENT '封面图URL',
  destination VARCHAR(120) DEFAULT '' COMMENT '目的地',
  days INT DEFAULT 1 COMMENT '天数',
  itinerary_id BIGINT NULL COMMENT '关联行程ID',
  status VARCHAR(20) DEFAULT 'draft' COMMENT '状态：draft/published/withdrawn',
  like_count INT DEFAULT 0 COMMENT '点赞数',
  collect_count INT DEFAULT 0 COMMENT '收藏数',
  comment_count INT DEFAULT 0 COMMENT '评论数',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  published_at DATETIME NULL COMMENT '发布时间',
  INDEX idx_post_user (user_id),
  INDEX idx_post_status (status),
  INDEX idx_post_itinerary (itinerary_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='旅行攻略社区帖子表';

CREATE TABLE IF NOT EXISTS community_likes (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '主键',
  post_id BIGINT NOT NULL COMMENT '帖子ID',
  user_id BIGINT NOT NULL COMMENT '点赞用户ID',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '点赞时间',
  INDEX idx_like_post (post_id),
  INDEX idx_like_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='社区帖子点赞表';

CREATE TABLE IF NOT EXISTS community_comments (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '评论ID',
  post_id BIGINT NOT NULL COMMENT '帖子ID',
  user_id BIGINT NULL COMMENT '评论用户ID',
  author_name VARCHAR(80) DEFAULT '' COMMENT '评论者显示名',
  content TEXT COMMENT '评论内容',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '评论时间',
  INDEX idx_comment_post (post_id),
  INDEX idx_comment_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='社区帖子评论表';

-- ============================================================
-- 数字乡村 VR 漫游（迁移 003_vr_digital_village.sql）
-- 坐标三分离：longitude/latitude 真实 GCJ-02；position_x/y/z Three.js 世界坐标；
-- yaw/pitch 全景球面视角。未核实地图坐标必须为 NULL。
-- ============================================================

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
  INDEX idx_scenic_spot_village (village_id),
  INDEX idx_scenic_spot_resource (resource_id),
  INDEX idx_scenic_spot_status (verification_status)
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
  INDEX idx_vr_scene_village (village_id),
  INDEX idx_vr_scene_status (status)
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
  INDEX idx_vr_config_default_scene (default_scene_id)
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
  INDEX idx_vr_hotspot_scene (scene_id),
  INDEX idx_vr_hotspot_target (target_scene_id),
  INDEX idx_vr_hotspot_spot (scenic_spot_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='VR场景热点表';
