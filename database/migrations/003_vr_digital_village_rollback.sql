-- 003_vr_digital_village_rollback.sql
-- 回滚 VR 漫游表结构。仅删除本次新增的 4 张表，不触碰 villages / resources 等既有业务表。
-- 注意：会删除这些表中的 VR 场景、景点与热点数据，请先备份。

DROP TABLE IF EXISTS vr_scene_hotspots;
DROP TABLE IF EXISTS village_vr_configs;
DROP TABLE IF EXISTS vr_scenes;
DROP TABLE IF EXISTS scenic_spots;
