# Public launch hardening (OCI host)

A checklist for opening the game at `https://horden.kylelabs.site` to everyone. The host is the OCI
VM that runs `compose.yml`. Each step is marked:

- **Repo:** done by the files in this folder and `compose.yml`.
- **Owner:** done by hand on the server, in the OCI console or in Cloudflare. Nothing in the repo
  does these, and no session touches the live host (`AGENTS.md` §7).

Work through the sections in order. The SSH steps (§3) can lock you out if done out of order, so
keep a working session open until a new one connects.

| File                       | What it is                                                                        |
| -------------------------- | --------------------------------------------------------------------------------- |
| `nginx/horden.conf`        | HTTPS, security headers and a per-player rate limit, run by the compose `proxy`   |
| `cloudflare-firewall.sh`   | Allows tcp 443 only from Cloudflare's address ranges in iptables                  |
| `ssh/10-horden.conf`       | SSH by key only, no root login                                                    |
| `fail2ban/horden.conf`     | Longer and longer bans for repeated SSH failures                                  |

## 1. Cloudflare in front of the site (Owner)

Cloudflare's free plan hides the site behind its network, absorbs floods and caches the static files.

1. Add `kylelabs.site` to Cloudflare (or use it there already). Make `horden` an **A record** to the
   VM's public IP with the orange cloud on (Proxied).
2. SSL/TLS > Overview: **Full (strict)**. Edge Certificates: **Always Use HTTPS** on, **Minimum TLS
   Version** 1.2.
3. SSL/TLS > Origin Server > **Create Certificate** for `horden.kylelabs.site`. On the server, save
   it and its key as `/etc/horden/tls/origin.pem` and `/etc/horden/tls/origin-key.pem` (owner
   root, key mode `600`). Cloudflare shows the key only once.
4. Security > Bots: **Bot Fight Mode** on.

The co-op relay cannot go through Cloudflare's proxy (§7), and its DNS name points at the same VM,
so the VM's address stays findable. What Cloudflare still gives: every web request passes its
filters, and the firewall (§2) refuses web traffic that does not.

## 2. Firewall: OCI security list and iptables (Owner, script in repo)

OCI checks traffic twice: the subnet's **security list** (or a network security group) in the
console, then the VM's own **iptables** (OCI's Ubuntu images reject everything but SSH by
default). Open a port in both, or it stays closed.

| Port                                   | Source                                                               | For                              |
| -------------------------------------- | -------------------------------------------------------------------- | -------------------------------- |
| 443 tcp                                | Each range on [cloudflare.com/ips](https://www.cloudflare.com/ips/)  | The site, through Cloudflare     |
| 22 tcp                                 | Your own IP as `/32`, or none with Tailscale or OCI Bastion (§3)     | SSH                              |
| 3478 udp+tcp, 5349 tcp, 49160–49400 udp | Your testers' ranges until launch, then `0.0.0.0/0`                  | Co-op relay (§7)                 |

Everything else stays closed: remove any rule that opens 80, 4173, 5173 or the old allow list once
Cloudflare serves the site.

1. Security list (Networking > Virtual cloud networks > the subnet > Security lists): one stateful
   ingress rule per Cloudflare IPv4 range for tcp 443, plus the rows above.
2. iptables: `sudo deploy/cloudflare-firewall.sh` (Repo). It fetches Cloudflare's current lists,
   refuses anything that is not an address range, puts them in its own `HORDEN_CF` chain for tcp
   443 and saves the rules over reboots. Check that no older rule still opens the port:
   `sudo iptables -L INPUT -n --line-numbers` (delete one with `sudo iptables -D INPUT <number>`,
   then `sudo netfilter-persistent save`).
3. Rerun it weekly, as Cloudflare's list changes now and then:
   `echo '0 4 * * 1 root /home/ubuntu/horden/deploy/cloudflare-firewall.sh' | sudo tee /etc/cron.d/horden-cf`
   (use the path of your checkout).
4. Relay ports in iptables:

   ```sh
   sudo iptables -I INPUT -p udp --dport 3478 -j ACCEPT
   sudo iptables -I INPUT -p tcp --dport 3478 -j ACCEPT
   sudo iptables -I INPUT -p tcp --dport 5349 -j ACCEPT
   sudo iptables -I INPUT -p udp --dport 49160:49400 -j ACCEPT
   sudo netfilter-persistent save
   ```

## 3. SSH (Owner, config in repo)

1. Pick one way in, best first:
   - **Tailscale** on the VM and your machine: SSH to the VM's Tailscale address, then remove port 22
     from the security list and iptables. It needs no open port.
   - **OCI Bastion** (Identity & Security > Bastion): short-lived sessions, port 22 closed to the
     internet.
   - Port 22 open to your own IP only (`/32`), updated when your address changes.
2. Keys only, no root: `sudo cp deploy/ssh/10-horden.conf /etc/ssh/sshd_config.d/`, then
   `sudo sshd -t && sudo systemctl reload ssh`.
3. With the old session still open, connect from a new terminal. Close the old one only when the
   new one works.

## 4. Automatic updates and fail2ban (Owner, config in repo)

1. Security updates every day:

   ```sh
   sudo apt install -y unattended-upgrades
   printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' | sudo tee /etc/apt/apt.conf.d/20auto-upgrades
   ```

   Kernel updates need a reboot: check `/var/run/reboot-required` now and then.
2. fail2ban: `sudo apt install -y fail2ban && sudo cp deploy/fail2ban/horden.conf /etc/fail2ban/jail.d/ && sudo systemctl restart fail2ban`.
   Check with `sudo fail2ban-client status sshd`. With SSH reachable only over Tailscale or Bastion it
   rarely fires, and that is fine.

A web jail is left out on purpose: behind Cloudflare every request arrives from a Cloudflare
address, so banning in iptables would hit Cloudflare, not the player. The nginx rate limit (§5)
and Cloudflare's own filters cover the site.

## 5. HTTPS proxy, headers and rate limits (Repo, then Owner)

**Repo:** `nginx/horden.conf`, run by the `proxy` service in `compose.yml` (profile `proxy`, so a
plain `docker compose up -d` does not start it). It:

- serves `horden.kylelabs.site` on 443 with the origin certificate from §1 and refuses the TLS
  handshake for any other name or the bare IP, so a scan sees no page;
- sets the headers of `docs/design/19-client-security.md` §9: Content-Security-Policy, HSTS,
  `nosniff`, `X-Frame-Options: DENY`, Referrer-Policy, Cross-Origin-Resource-Policy and a
  Permissions-Policy that turns off camera, microphone and location;
- limits each player (by Cloudflare's `CF-Connecting-IP`) to 30 requests a second with a burst of
  300, and 40 requests at once, answering `429` beyond that;
- forwards to `vite preview` on `127.0.0.1:4173`, which stays unreachable from outside.

**Owner:**

1. Stop whatever serves port 443 today (for example Nginx Proxy Manager).
2. In `.env`: `HORDEN_ALLOWED_HOSTS=horden.kylelabs.site`, and keep `HORDEN_HOST=127.0.0.1`.
3. `docker compose --profile proxy up -d`
4. Check the headers: `curl -sI https://horden.kylelabs.site | grep -iE 'content-security|strict-transport'`.
5. Open the game with the browser console showing. Play a run, sign in with Google, open a co-op
   lobby. A console line starting "Refused to" names something the policy blocks: send it to the
   repo, as the policy has not yet been checked in a browser against the live build.

The policy names the Supabase project from `backend/README.md`. A new Supabase project needs its
two origins changed in `connect-src`.

## 6. Containers (Repo)

Docker writes its own iptables rules for a `ports:` mapping ahead of the INPUT rules and ufw, so a
published port is open to the internet whatever the firewall says. Nothing here publishes one:

- `horden` and `proxy` use host networking and listen where the firewall can see them; `horden`
  listens on `127.0.0.1` only.
- The leaderboard verifier (`backend/verifier/docker-compose.yml`) opens no port at all; it only
  calls out to Supabase.

A new service must follow suit: host networking, or `ports: ["127.0.0.1:<port>:<port>"]`.

## 7. Co-op relay

The relay is a TURN server that players reach directly, so Cloudflare cannot proxy it. Once
`horden.kylelabs.site` is proxied (§1), the relay needs its own name, `relay.kylelabs.site`: an A
record to the VM's public IP that stays grey-cloud (DNS only). The Cloudflare origin certificate is
trusted only by Cloudflare, so the relay's TLS port needs a public certificate for that name, for
example from certbot's Cloudflare DNS plugin (port 80 is closed to everything but Cloudflare). Put
the name in `TURN_URLS`; Nginx Proxy Manager holds the certificate (`backend/README.md`, "Co-op
relay"). Before opening its ports to `0.0.0.0/0`, check in the relay's config that:

- relaying to private and local addresses is denied, including the VCN's own range (often
  `10.0.0.0/16`) and `169.254.0.0/16`, where OCI's instance metadata service answers;
- credentials are short-lived and given only to signed-in lobby members, with a per-user quota and
  a bandwidth cap;
- the shared secret lives only on the server and in Supabase's secrets, never in the client;
- the container follows §6 and runs as a non-root user.

## 8. Monitoring and spending (Owner)

1. Observability & Management > Notifications: a topic with your email.
2. Monitoring > Alarm definitions, all sending to that topic:
   - `CpuUtilization` above 80% for 15 minutes;
   - `NetworksBytesOut` above what a normal day sends (OCI includes 10 TB of outbound data a month;
     past it, traffic is billed);
   - `MemoryUtilization` above 90%.
3. Billing & Cost Management > Budgets: a monthly budget on the compartment with an alert at 50% and
   100% of what you expect to spend (1 USD if you stay on Always Free).

Free disk is not among OCI's default VM metrics. Old images are what fills it: run
`docker image prune -af` after an update.

## Not covered here

- Authenticated Origin Pulls (nginx accepting only Cloudflare's client certificate) would close 443
  even if the firewall list went stale. An optional extra.
- Cross-origin isolation (COOP and COEP) stays off, as `19-client-security.md` §9 says.
- Supabase's own settings (row-level security, auth rate limits) live in `backend/`.
