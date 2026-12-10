# 听证主持端双入口发布 · 一键启动
# 构建镜像并启动后：
#   官方站       http://127.0.0.1:8080
#   社区自托管页 http://127.0.0.1:8081
#   主持端(内部) http://127.0.0.1:8082   测试账号 host / Hearing-2026!
FROM node:22-slim

WORKDIR /app
# 运行期不需要下载 Chromium（验证工具在容器外运行）。
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1

# 使用 npmmirror 源安装依赖（与隔离开发环境一致）；
# 需要 devDependencies（vite）以支持镜像内构建与运行期“改发”重建。
COPY package.json package-lock.json ./
RUN npm config set registry https://registry.npmmirror.com \
    && npm ci --no-audit --no-fund --include=dev

# 拷贝工程源码并构建首次发行（R1 / 1.0.0）。
COPY . .
RUN node tools/build-release.mjs --issue R1 --release 1.0.0

EXPOSE 8080 8081 8082
# 启动三个入口；主持端“改发”会在容器内触发重建并发布新发行。
CMD ["node", "server/index.mjs"]
