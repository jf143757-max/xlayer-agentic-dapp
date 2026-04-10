#!/bin/bash

set -euo pipefail

NODE_BIN="/Users/allisonw/.workbuddy/binaries/node/versions/22.12.0/bin"
export PATH="$NODE_BIN:$PATH"

ROOT="$(cd "$(dirname "$0")" && pwd)"
PID_FILE="$ROOT/.pids"
BACKEND_PORT=3001
FRONTEND_PORT=3000
HEALTH_URL="http://127.0.0.1:${BACKEND_PORT}/health"

is_pid_running() {
  local pid="$1"
  kill -0 "$pid" 2>/dev/null
}

cleanup_pid_file() {
  if [ ! -f "$PID_FILE" ]; then
    return
  fi

  local active_pids=()
  while IFS= read -r pid; do
    [ -z "$pid" ] && continue
    if is_pid_running "$pid"; then
      active_pids+=("$pid")
    fi
  done < "$PID_FILE"

  if [ "${#active_pids[@]}" -eq 0 ]; then
    rm -f "$PID_FILE"
    return
  fi

  : > "$PID_FILE"
  for pid in "${active_pids[@]}"; do
    echo "$pid" >> "$PID_FILE"
  done
}

kill_pid() {
  local pid="$1"
  local signal="${2:-TERM}"
  kill "-$signal" "$pid" 2>/dev/null || true
}

wait_for_exit() {
  local pid="$1"
  local attempts="${2:-20}"
  local sleep_seconds="${3:-0.2}"

  while is_pid_running "$pid" && [ "$attempts" -gt 0 ]; do
    sleep "$sleep_seconds"
    attempts=$((attempts - 1))
  done
}

free_port() {
  local port="$1"
  local pids

  pids=$(lsof -tiTCP:"$port" -sTCP:LISTEN 2>/dev/null || true)
  [ -z "$pids" ] && return

  echo "清理占用端口 $port 的残留进程..."
  for pid in $pids; do
    kill_pid "$pid" TERM
    wait_for_exit "$pid"
    if is_pid_running "$pid"; then
      kill_pid "$pid" KILL
    fi
  done
}

wait_for_http_health() {
  local url="$1"
  local attempts="${2:-30}"
  local sleep_seconds="${3:-1}"

  while [ "$attempts" -gt 0 ]; do
    if curl -fsS "$url" >/dev/null 2>&1; then
      return 0
    fi
    sleep "$sleep_seconds"
    attempts=$((attempts - 1))
  done

  return 1
}

start() {
  cleanup_pid_file

  if [ -f "$PID_FILE" ]; then
    echo "项目已在运行，请先执行 ./stop.sh"
    exit 1
  fi

  free_port "$BACKEND_PORT"
  free_port "$FRONTEND_PORT"

  echo "启动后端..."
  cd "$ROOT/backend"
  npm run dev > "$ROOT/logs/backend.log" 2>&1 &
  backend_pid=$!

  echo "启动前端..."
  cd "$ROOT/frontend"
  npm start > "$ROOT/logs/frontend.log" 2>&1 &
  frontend_pid=$!

  {
    echo "$backend_pid"
    echo "$frontend_pid"
  } > "$PID_FILE"

  sleep 1

  if ! is_pid_running "$backend_pid"; then
    echo "后端启动失败，请检查 logs/backend.log"
    rm -f "$PID_FILE"
    exit 1
  fi

  if ! is_pid_running "$frontend_pid"; then
    echo "前端启动失败，请检查 logs/frontend.log"
    kill_pid "$backend_pid" TERM
    rm -f "$PID_FILE"
    exit 1
  fi

  echo "检查后端健康状态..."
  if ! wait_for_http_health "$HEALTH_URL"; then
    echo "后端未在预期时间内就绪，请检查 logs/backend.log"
    kill_pid "$backend_pid" TERM
    kill_pid "$frontend_pid" TERM
    rm -f "$PID_FILE"
    exit 1
  fi

  echo ""
  echo "✅ 启动成功"
  echo "   前端: http://localhost:$FRONTEND_PORT"
  echo "   后端: http://localhost:$BACKEND_PORT"
  echo "   日志: logs/backend.log | logs/frontend.log"
  echo "   关闭: ./stop.sh"
}

mkdir -p "$ROOT/logs"
start
