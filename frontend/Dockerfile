# —— 构建阶段 ——
FROM node:20-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
ARG NPM_REGISTRY=https://registry.npmmirror.com
RUN npm config set registry ${NPM_REGISTRY} && npm ci --no-audit --no-fund
COPY . .
# 生产环境 API 走同域 /api（由 nginx 反代到后端）
ENV VITE_API_BASE_URL=/api
RUN npm run build

# —— 运行阶段（静态文件 + nginx 反代）——
FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
