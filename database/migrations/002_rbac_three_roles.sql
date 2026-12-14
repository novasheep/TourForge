-- 乡见·共生 2.0 RBAC 三角色权限迁移。
-- Target: MySQL 8. Run after backing up the current platform database.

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

INSERT INTO roles (code, name, description, status)
VALUES
  ('user', '普通用户', '平台注册用户，拥有游客端能力', 'active'),
  ('merchant', '经营者', '经管理员授权后管理商户数据', 'active'),
  ('admin', '系统管理员', '系统后台完整管理职责', 'active')
ON DUPLICATE KEY UPDATE
  name = VALUES(name),
  description = VALUES(description),
  status = VALUES(status);

UPDATE user_accounts
SET role = CASE
  WHEN role IN ('admin', 'platform_admin', 'super_admin') THEN 'admin'
  WHEN role IN ('merchant', 'merchant_owner', 'merchant_staff') THEN 'merchant'
  ELSE 'user'
END;

INSERT IGNORE INTO user_roles (user_id, role_id, status)
SELECT u.id, r.id, 'active'
FROM user_accounts u
JOIN roles r ON r.code = 'user';

INSERT IGNORE INTO user_roles (user_id, role_id, status)
SELECT u.id, r.id, 'active'
FROM user_accounts u
JOIN roles r ON r.code = u.role
WHERE u.role IN ('merchant', 'admin');
