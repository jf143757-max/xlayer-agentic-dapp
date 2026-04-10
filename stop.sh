#!/bin/bash

set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
PID_FILE="$ROOT/.pids"
BACKEND_PORT=3001
FRONTEND_PORT=3000

is_pid_running() {
  local pid="$1"
  kill -0 "$pid" 2>/dev/null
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

stop_pid() {
  local pid="$1"
  [ -z "$pid" ] && return
  if ! is_pid_running "$pid"; then
    return
  fi

  kill_pid "$pid" TERM
  wait_for_exit "$pid"
  if is_pid_running "$pid"; then
    kill_pid "$pid" KILL
  fi
}

free_port() {
  local port="$1"
  local pids

  pids=$(lsof -tiTCP:"$port" -sTCP:LISTEN 2>/dev/null || true)
  [ -z "$pids" ] && return

  for pid in $pids; do
    stop_pid "$pid"
  done
}

if [ -f "$PID_FILE" ]; then
  while IFS= read -r pid; do
    stop_pid "$pid"
  done < "$PID_FILE"
fi

free_port "$BACKEND_PORT"
free_port "$FRONTEND_PORT"

rm -f "$PID_FILE"
echo "✅ 已关闭"
