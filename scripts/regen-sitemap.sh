#!/bin/bash
set -euo pipefail

SITE_ROOT="${SITE_ROOT:-/var/www/sonnalab.com}"

cd "$SITE_ROOT"
# Production React (NODE_ENV): the development build printed a "useLayoutEffect
# does nothing on the server" warning with its whole component stack for every
# page -- ~470 000 lines per run, ~1 GB of /var/log/sonnalab-sitemap.log a day
# (2026-10-10). Only the summary lines are kept, like the other hourly
# prerenders on this VPS; pipefail still reports a failed run.
NODE_ENV=production node scripts/prerender-blog.mjs 2>&1 | tail -3
node scripts/generate-sitemap.mjs > build/sitemap.xml

# 2026-12-10 : la map des 301 n'etait installee pour nginx qu'au deploiement.
# Une page recreee a son ancien slug (URL mortes, scripts/dead-urls.tsv) restait
# donc masquee par sa 301 provisoire jusqu'au deploiement suivant. Installee et
# rechargee ici des qu'elle change ; nginx -t en echec = ancienne map remise.
MAP_SRC="build/blog-redirects.map"
MAP_DST="/etc/nginx/snippets/sonnalab-blog-redirects.map"
if [ -s "$MAP_SRC" ] && [ -w "$(dirname "$MAP_DST")" ] && ! cmp -s "$MAP_SRC" "$MAP_DST"; then
  cp -p "$MAP_DST" "$MAP_DST.prev" 2>/dev/null || true
  install -m 644 "$MAP_SRC" "$MAP_DST.new" && mv "$MAP_DST.new" "$MAP_DST"
  if nginx -t >/dev/null 2>&1; then
    nginx -s reload
    echo "[$(date -u '+%Y-%m-%d %H:%M:%S')] redirect map changed -> nginx reloaded" >> /var/log/sonnalab-sitemap.log
  else
    [ -f "$MAP_DST.prev" ] && mv "$MAP_DST.prev" "$MAP_DST"
    echo "[$(date -u '+%Y-%m-%d %H:%M:%S')] redirect map changed but nginx -t FAILED, previous map kept" >> /var/log/sonnalab-sitemap.log
  fi
fi
echo "[$(date -u '+%Y-%m-%d %H:%M:%S')] sitemap + prerender regenerated" >> /var/log/sonnalab-sitemap.log
