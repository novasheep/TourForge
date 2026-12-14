-- Rollback for 002_rbac_three_roles.sql.
-- Use only after confirming application code no longer depends on RBAC tables.

DROP TABLE IF EXISTS role_permissions;
DROP TABLE IF EXISTS permissions;
DROP TABLE IF EXISTS user_roles;
DROP TABLE IF EXISTS roles;
