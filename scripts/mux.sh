#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 2 || $# -gt 3 ]]; then
  echo "Usage: bash scripts/mux.sh <screen.mp4> <voice.(wav|mp3|m4a)> [out.mp4]" >&2
  exit 2
fi

VIDEO="$1"
AUDIO="$2"
OUT="${3:-submission/final.mp4}"

if [[ ! -f "$VIDEO" ]]; then
  echo "Video file not found: $VIDEO" >&2
  exit 1
fi
if [[ ! -f "$AUDIO" ]]; then
  echo "Audio file not found: $AUDIO" >&2
  exit 1
fi

MAX_SEC=118

ffmpeg -y -i "$VIDEO" -i "$AUDIO" \
  -map 0:v:0 -map 1:a:0 \
  -c:v copy \
  -c:a aac -b:a 160k -ar 48000 \
  -af apad -shortest \
  "$OUT"

DUR=$(ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "$OUT")
echo "Output duration: ${DUR}s (limit: < ${MAX_SEC}s)"

node -e "
const d = Number(process.argv[1]);
const max = Number(process.argv[2]);
if (!Number.isFinite(d) || d <= 0) { console.error('Invalid duration'); process.exit(1); }
if (d >= max) { console.error('FAIL: final video must be shorter than ' + max + 's (got ' + d.toFixed(2) + 's)'); process.exit(1); }
console.log('OK: final video is within challenge time limit.');
" "$DUR" "$MAX_SEC"
