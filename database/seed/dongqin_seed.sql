USE xiangjian;

INSERT INTO villages (id, name, province, city, district, town, description, center_lng, center_lat, verification_level)
VALUES (1, '东勤村', '上海市', '上海市', '松江区', '叶榭镇', '乡见·共生 2.0 首个深度试点村落。', 121.312, 30.958, 'seed_public')
ON DUPLICATE KEY UPDATE name = VALUES(name);

