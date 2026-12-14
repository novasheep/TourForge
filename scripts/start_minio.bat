@echo off
REM 启动本机 MinIO（数据目录 data\minio，API 9000 / 控制台 9001）
cd /d "%~dp0"
set MINIO_ROOT_USER=minioadmin
set MINIO_ROOT_PASSWORD=minioadmin
tools\minio\minio.exe server data\minio --address ":9000" --console-address ":9001" > data\minio-server.log 2>&1
