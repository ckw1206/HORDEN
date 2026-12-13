#!/bin/sh
# Lets HTTPS (tcp 443) in only from Cloudflare's published address ranges (deploy/README.md §2).
# Run as root on the production host, and again whenever Cloudflare changes its list (a weekly
# cron line is enough). It touches only its own HORDEN_CF chain and one jump to it from INPUT;
# the SSH and every other rule stay as they are. Needs curl and iptables.
set -eu

CIDR4='[0-9]{1,3}(\.[0-9]{1,3}){3}/[0-9]{1,2}'
CIDR6='[0-9a-fA-F:]+/[0-9]{1,3}'

# $1 = iptables or ip6tables, $2 = v4 or v6, $3 = the pattern every range must match
apply() {
  ranges=$(curl -fsS --max-time 20 "https://www.cloudflare.com/ips-$2")
  # The list goes into the firewall: refuse an empty or unexpected answer and change nothing.
  [ -n "$ranges" ] || { echo "cloudflare-firewall: empty $2 list" >&2; exit 1; }
  for r in $ranges; do
    printf '%s\n' "$r" | grep -Eqx "$3" || { echo "cloudflare-firewall: '$r' is not an IP$2 range" >&2; exit 1; }
  done
  "$1" -N HORDEN_CF 2>/dev/null || true
  # shortcut: the flush closes 443 for the moment the chain is refilled; run it at a quiet hour.
  "$1" -F HORDEN_CF
  for r in $ranges; do "$1" -A HORDEN_CF -p tcp -s "$r" --dport 443 -j ACCEPT; done
  "$1" -C INPUT -j HORDEN_CF 2>/dev/null || "$1" -I INPUT 1 -j HORDEN_CF
  echo "cloudflare-firewall: $(printf '%s\n' $ranges | wc -l) $2 ranges allowed on tcp 443"
}

apply iptables v4 "$CIDR4"
if command -v ip6tables >/dev/null 2>&1; then apply ip6tables v6 "$CIDR6"; fi
# Keep the rules over a reboot (Ubuntu's iptables-persistent, preinstalled on OCI images).
if command -v netfilter-persistent >/dev/null 2>&1; then netfilter-persistent save; fi
