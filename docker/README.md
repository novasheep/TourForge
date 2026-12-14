# 一键式全栈部署（docker/）

一条命令拉起**整**套系统：业务数据库 + 后端 + 前端 + MinIO + **本地 Dify**。

```bash
cd docker
docker compose up -d
```

---

## 包含的组件与端口

| 组件 | 说明 | 宿主端口 |
|---|---|---|
| **mysql** | 业务库（首次自动导入 `database/schema.sql`） | 3306 |
| **backend** | FastAPI 后端 | 8000 |
| **frontend** | React 前端（nginx 托管 + 反代 `/api`） | 5174 |
| **minio** | 对象存储（API / 控制台） | 9000 / 9001 |
| **Dify 全套** | nginx / api / worker / db_postgres / redis / weaviate / sandbox / plugin_daemon / ssrf_proxy 等 | 80 |

访问入口：

- 前端：<http://localhost:5174>
- 后端 API 文档：<http://localhost:8000/docs>
- MinIO 控制台：<http://localhost:9001>（minioadmin / minioadmin）
- **Dify 控制台：<http://localhost>**

---

## 前置要求（重要）

1. **Docker Engine + Docker Compose `v2.20.6` 或更高**（本文件用了 `include:` 组合 Dify 官方编排，低版本不支持）。
   ```bash
   docker compose version   # 需 ≥ v2.20.6
   ```
2. **仓库根目录已有 `.env`**（后端密钥来源）：
   ```bash
   cp ../.env.example ../.env    # 然后填入 DEEPSEEK / 高德 / 讯飞 等密钥
   ```
3. **Dify 配置存在**：`dify/docker/.env`。若缺失，先复制模板：
   ```bash
   cp ../dify/docker/.env.example ../dify/docker/.env
   ```
   默认 Dify 的 nginx 暴露 80 端口；如 80 被占用，改 `dify/docker/.env` 的 `EXPOSE_NGINX_PORT`。

---

## 首次启动流程

```bash
cd docker
docker compose up -d
```

- `mysql` 首次启动会执行 `database/schema.sql` 建表；后端启动时再补建缺失表并**播种子数据**（角色/权限/菜单/村落/资源/系统设置），所以空库也能直接跑。
- `frontend` 会在构建阶段 `npm run build`，产物交给容器内 nginx。

然后配置 **Dify 的模型与工作流**（一次性，在容器里跑官方脚本即可用同一套库）：

```bash
# 1) 初始化 Dify：安装 DeepSeek 插件、导入发布工作流、生成 API Key
#    （脚本会登录 http://localhost 并写回根 .env 的 DIFY_*）
#    在“宿主机”上、用后端同一套 Python 依赖运行：
cd ..                       # 回到仓库根
python database/tools/dify_setup.py
# 2) 同步村落知识库（可选）
python database/tools/knowledge_md.py --write
python database/tools/dify_knowledge_sync.py
# 3) dify_setup.py 写入了新的 DIFY_* Key → 重启后端容器使配置生效
docker compose -f docker/docker-compose.yml restart backend
```

> 若不想在宿主机装 Python，也可在 backend 容器内执行：
> `docker compose -f docker/docker-compose.yml exec backend python -m ... `（脚本位于仓库 `database/tools/`，需挂载进容器；最省事仍是宿主机运行）。

---

## 配置说明（本文件做了什么）

- 用 `include: ../dify/docker/docker-compose.yaml` **组合 Dify 官方编排**，与其服务键（`api/web/nginx/db_postgres/...`）不冲突；`docker compose down` 会一起停掉。
- `backend` 从仓库根 `.env` 读密钥，`environment` **覆盖容器内网络地址**：
  - `DATABASE_URL` → `mysql:3306`（服务名）
  - `MINIO_ENDPOINT` → `minio:9000`
  - `DIFY_BASE_URL` → `http://host.docker.internal`（后端经宿主访问 Dify nginx，跨平台更稳；Linux 已加 `host-gateway`）
- `frontend` 容器内 nginx 把 `/api`、`/uploads` 反代到 `backend:8000`（见 `frontend-react/nginx.conf`），SSE 已关闭缓冲。

---

## 换端口 / 换密码

| 想改 | 改哪里 |
|---|---|
| 前端 5174 | 本文件 `frontend.ports: "5174:80"` 左侧 |
| 后端 8000 | 本文件 `backend.ports: "8000:8000"` 左侧（容器内保持 8000） |
| Dify 80 | `dify/docker/.env` 的 `EXPOSE_NGINX_PORT` |
| MySQL / MinIO 端口 | 本文件对应 `ports:` 左侧 |
| 数据库账号密码 | 本文件 `mysql.environment` 与 `backend.environment.DATABASE_URL`（两处要一致） |

> 前端改用非 5174 端口后，若你是通过浏览器访问前端容器 nginx，其内部反代已指向 `backend:8000`，**无需再改前端配置**（生产走容器内网络，不走 Vite 代理）。

---

## 常用命令

```bash
cd docker
docker compose up -d                 # 启动/更新
docker compose ps                    # 查看状态
docker compose logs -f backend       # 跟踪后端日志
docker compose restart backend       # 改了 .env 后重启后端（读新配置）
docker compose down                  # 停止（保留数据卷）
docker compose down -v               # 停止并清空数据（含数据库/MinIO，慎用）
```

---

## 与根目录 `docker-compose.yml` 的区别

- **根目录 `docker-compose.yml`**：只部署**应用本体**（mysql + backend + frontend + minio），**不含 Dify**（AI 能力需你另行指向外部/已有 Dify）。
- **本目录 `docker/docker-compose.yml`**：**全栈一键**，额外用 `include` 拉起本地 Dify。

按需选用其一即可，不要同时启动（会争用 3306/9000 等端口）。

---

## 故障排查

- **`include` 报错 / 不支持**：升级 Compose 到 `v2.20.6+`。
- **端口冲突**：80 常被占用（Dify），3306/9000 可能与宿主已有的 MySQL/MinIO 冲突——改对应 `ports:` 左侧。
- **后端连不上 Dify**：确认 Dify 的 `nginx` 已起（`http://localhost` 可开），且 `DIFY_BASE_URL=http://host.docker.internal`；`.env` 里 `DIFY_*` Key 是 `dify_setup.py` 生成的最新值，改后要 `restart backend`。
- **对话无流式/卡住**：检查前端 nginx `/api` 反代是否 `proxy_buffering off`（已内置）。
- **上传图片 404**：确认 `minio` 已起并建桶（后端启动自动建桶）；或检查 `MINIO_*` 配置。
- **数据库结构不对**：删卷重来 `docker compose down -v && docker compose up -d`（会清空数据）。

详见 [`../docs/DEPLOYMENT.md`](../docs/DEPLOYMENT.md)。
