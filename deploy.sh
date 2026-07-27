#!/usr/bin/env bash
#
# 把 dist/index.html 部署到服务器上的 /sg-furniture。
#
# 服务器上 nginx 跑在 Docker 容器里（market 项目），前面是个 React SPA，
# 配的是 try_files $uri $uri/ /index.html。静态页按既有的 /wolf 套路挂载：
#   宿主机 $REMOTE_DIR  →  容器 /usr/share/nginx/html/sg-furniture
#
# 这个脚本不重启也不重建容器，所以同机器上的 market 站点不会中断：
# 先把文件放到宿主机挂载源（容器重建后仍在），再 docker cp 进运行中的容器
# （立即生效）。两份内容相同，先后由哪份提供服务都一样。
#
# 用法：
#   ./deploy.sh              构建 + 跑测试 + 部署 + 校验
#   ./deploy.sh --skip-tests 跳过测试
#   ./deploy.sh --check      只校验线上现状，不做任何改动
#
set -euo pipefail

HOST="${DEPLOY_HOST:-root@example.com}"
REMOTE_DIR="${DEPLOY_REMOTE_DIR:-/root/market/deploy/static/sg-furniture}"
CONTAINER="${DEPLOY_CONTAINER:-market-web-1}"
CONTAINER_DIR="/usr/share/nginx/html/sg-furniture"
URL="${DEPLOY_URL:-http://example.com/sg-furniture/}"
COMPOSE="${DEPLOY_COMPOSE:-/root/market/deploy/docker-compose.yml}"

SSH_OPTS=(-o BatchMode=yes -o ConnectTimeout=15)
LOCAL_FILE="dist/index.html"

skip_tests=0
check_only=0
for arg in "$@"; do
  case "$arg" in
    --skip-tests) skip_tests=1 ;;
    --check) check_only=1 ;;
    # 打印开头那段以 # 起始的说明，遇到第一行非注释就停
    -h|--help) sed -n '2,${/^#/!q;s/^# \{0,1\}//p;}' "$0"; exit 0 ;;
    *) echo "未知参数：$arg（可用 --skip-tests / --check / --help）" >&2; exit 2 ;;
  esac
done

cd "$(dirname "$0")"
say() { printf '\n\033[1m== %s\033[0m\n' "$1"; }
fail() { printf '\033[31m✗ %s\033[0m\n' "$1" >&2; exit 1; }

# 线上内容的 md5，取不到就返回空
remote_md5() {
  curl -sSL --max-time 30 "$URL" 2>/dev/null | md5sum | cut -d' ' -f1
}

if [ "$check_only" = 1 ]; then
  say "校验线上现状"
  code=$(curl -sSL -o /dev/null -w '%{http_code}' --max-time 30 "$URL") || fail "访问不了 $URL"
  echo "  $URL -> HTTP $code"
  if [ -f "$LOCAL_FILE" ]; then
    if [ "$(md5sum "$LOCAL_FILE" | cut -d' ' -f1)" = "$(remote_md5)" ]; then
      echo "  线上内容与本地 $LOCAL_FILE 一致"
    else
      echo "  线上内容与本地 $LOCAL_FILE 不一致（本地有未部署的改动？）"
    fi
  fi
  exit 0
fi

if [ "$skip_tests" = 0 ]; then
  say "跑测试"
  npm test >/dev/null 2>&1 || fail "测试没过，先修好再部署（单独跑 npm test 看详情）"
  echo "  全部通过"
fi

say "构建"
npm run build 2>&1 | tail -1
[ -f "$LOCAL_FILE" ] || fail "构建后找不到 $LOCAL_FILE"
local_md5=$(md5sum "$LOCAL_FILE" | cut -d' ' -f1)
echo "  $LOCAL_FILE  $(wc -c < "$LOCAL_FILE") bytes  md5=$local_md5"

say "检查服务器"
ssh "${SSH_OPTS[@]}" "$HOST" "
  set -e
  docker inspect -f '{{.State.Running}}' '$CONTAINER' | grep -qx true || { echo '容器 $CONTAINER 没在跑' >&2; exit 1; }
  mkdir -p '$REMOTE_DIR'
  grep -q 'static/sg-furniture:$CONTAINER_DIR' '$COMPOSE' \
    || echo \"  ⚠ $COMPOSE 里没有挂载行，容器重建后页面会丢。请加上：
      - ./static/sg-furniture:$CONTAINER_DIR:ro\"
" || fail "服务器检查没过"
echo "  容器在跑，挂载已配置"

say "上传"
scp "${SSH_OPTS[@]}" "$LOCAL_FILE" "$HOST:$REMOTE_DIR/index.html"
remote_host_md5=$(ssh "${SSH_OPTS[@]}" "$HOST" "chmod 644 '$REMOTE_DIR/index.html'; md5sum '$REMOTE_DIR/index.html' | cut -d' ' -f1")
[ "$remote_host_md5" = "$local_md5" ] || fail "上传后 md5 对不上（本地 $local_md5 / 远端 $remote_host_md5）"
echo "  宿主机 md5 一致"

say "放进运行中的容器（不重启）"
ssh "${SSH_OPTS[@]}" "$HOST" "
  set -e
  docker exec '$CONTAINER' mkdir -p '$CONTAINER_DIR'
  docker cp '$REMOTE_DIR/index.html' '$CONTAINER:$CONTAINER_DIR/index.html'
"
echo "  已生效"

say "校验"
code=$(curl -sSL -o /dev/null -w '%{http_code}' --max-time 30 "$URL")
[ "$code" = 200 ] || fail "$URL 返回 $code"
deployed_md5=$(remote_md5)
[ "$deployed_md5" = "$local_md5" ] || fail "线上内容与本地不一致（本地 $local_md5 / 线上 $deployed_md5）"
echo "  $URL -> 200，内容与本地字节级一致"

# 同一个 nginx 还服务着 market 站点，确认没被殃及
for path in / /wolf/; do
  c=$(ssh "${SSH_OPTS[@]}" "$HOST" "curl -sS -o /dev/null -w '%{http_code}' http://127.0.0.1$path")
  [ "$c" = 200 ] || fail "同机器的 $path 返回 $c，可能被这次部署影响了"
done
echo "  同机器的 / 和 /wolf/ 仍然正常"

printf '\n\033[32m部署完成：%s\033[0m\n' "$URL"
