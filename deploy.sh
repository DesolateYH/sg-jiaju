#!/usr/bin/env bash
#
# 把 dist/index.html 部署到一台已配好的服务器上。
#
# 目标服务器的地址、路径等不写在代码里，从 .env.deploy 读（该文件不纳管，
# 见 .env.deploy.example）。也可以直接用环境变量覆盖。
#
# 预期的服务器形态：nginx 跑在 Docker 容器里，站点根目录下按子目录挂载
# 独立静态页，即宿主机的 $DEPLOY_REMOTE_DIR 挂到容器的 $DEPLOY_CONTAINER_DIR。
#
# 这个脚本不重启也不重建容器，所以同一个 nginx 上的其他站点不会中断：
# 先把文件放到宿主机挂载源（容器重建后仍在），再 docker cp 进运行中的容器
# （立即生效）。两份内容相同，先后由哪份提供服务都一样。
#
# 用法：
#   ./deploy.sh              构建 + 跑测试 + 部署 + 校验
#   ./deploy.sh --skip-tests 跳过测试
#   ./deploy.sh --check      只校验线上现状，不做任何改动
#
set -euo pipefail

cd "$(dirname "$0")"

say() { printf '\n\033[1m== %s\033[0m\n' "$1"; }
fail() { printf '\033[31m✗ %s\033[0m\n' "$1" >&2; exit 1; }

# 配置：环境变量优先，其次 .env.deploy
if [ -f .env.deploy ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env.deploy
  set +a
fi

missing=()
for v in DEPLOY_HOST DEPLOY_REMOTE_DIR DEPLOY_CONTAINER DEPLOY_CONTAINER_DIR DEPLOY_URL; do
  [ -n "${!v:-}" ] || missing+=("$v")
done
if [ ${#missing[@]} -gt 0 ]; then
  fail "缺少配置：${missing[*]}
  复制一份模板填好即可：cp .env.deploy.example .env.deploy
  （.env.deploy 已在 .gitignore 里，不会被提交）"
fi
# 可选：容器重建后挂载是否还在，靠它检查。留空就跳过这项检查。
DEPLOY_COMPOSE="${DEPLOY_COMPOSE:-}"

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
    *) echo "未知参数：${arg}（可用 --skip-tests / --check / --help）" >&2; exit 2 ;;
  esac
done

# 线上内容的 md5，取不到就返回空
remote_md5() {
  curl -sSL --max-time 30 "$DEPLOY_URL" 2>/dev/null | md5sum | cut -d' ' -f1
}

if [ "$check_only" = 1 ]; then
  say "校验线上现状"
  code=$(curl -sSL -o /dev/null -w '%{http_code}' --max-time 30 "$DEPLOY_URL") || fail "访问不了 $DEPLOY_URL"
  echo "  $DEPLOY_URL -> HTTP $code"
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
ssh "${SSH_OPTS[@]}" "$DEPLOY_HOST" "
  set -e
  docker inspect -f '{{.State.Running}}' '$DEPLOY_CONTAINER' | grep -qx true \
    || { echo '容器 $DEPLOY_CONTAINER 没在跑' >&2; exit 1; }
  mkdir -p '$DEPLOY_REMOTE_DIR'
  if [ -n '$DEPLOY_COMPOSE' ]; then
    grep -q ':$DEPLOY_CONTAINER_DIR' '$DEPLOY_COMPOSE' \
      || echo \"  ⚠ $DEPLOY_COMPOSE 里没有挂载行，容器重建后页面会丢。请加上：
      - $DEPLOY_REMOTE_DIR:$DEPLOY_CONTAINER_DIR:ro\"
  fi
" || fail "服务器检查没过"
echo "  容器在跑"

say "上传"
scp "${SSH_OPTS[@]}" "$LOCAL_FILE" "$DEPLOY_HOST:$DEPLOY_REMOTE_DIR/index.html"
remote_host_md5=$(ssh "${SSH_OPTS[@]}" "$DEPLOY_HOST" \
  "chmod 644 '$DEPLOY_REMOTE_DIR/index.html'; md5sum '$DEPLOY_REMOTE_DIR/index.html' | cut -d' ' -f1")
[ "$remote_host_md5" = "$local_md5" ] || fail "上传后 md5 对不上（本地 $local_md5 / 远端 ${remote_host_md5}）"
echo "  宿主机 md5 一致"

say "放进运行中的容器（不重启）"
ssh "${SSH_OPTS[@]}" "$DEPLOY_HOST" "
  set -e
  docker exec '$DEPLOY_CONTAINER' mkdir -p '$DEPLOY_CONTAINER_DIR'
  docker cp '$DEPLOY_REMOTE_DIR/index.html' '$DEPLOY_CONTAINER:$DEPLOY_CONTAINER_DIR/index.html'
"
echo "  已生效"

say "校验"
code=$(curl -sSL -o /dev/null -w '%{http_code}' --max-time 30 "$DEPLOY_URL")
[ "$code" = 200 ] || fail "$DEPLOY_URL 返回 $code"
deployed_md5=$(remote_md5)
[ "$deployed_md5" = "$local_md5" ] || fail "线上内容与本地不一致（本地 $local_md5 / 线上 ${deployed_md5}）"
echo "  $DEPLOY_URL -> 200，内容与本地字节级一致"

# 同一个 nginx 可能还服务着别的站点，确认没被殃及
if [ -n "${DEPLOY_SIBLING_PATHS:-}" ]; then
  for path in $DEPLOY_SIBLING_PATHS; do
    c=$(ssh "${SSH_OPTS[@]}" "$DEPLOY_HOST" "curl -sS -o /dev/null -w '%{http_code}' http://127.0.0.1$path")
    [ "$c" = 200 ] || fail "同机器的 $path 返回 ${c}，可能被这次部署影响了"
  done
  echo "  同机器的其他站点（${DEPLOY_SIBLING_PATHS}）仍然正常"
fi

printf '\n\033[32m部署完成：%s\033[0m\n' "$DEPLOY_URL"
