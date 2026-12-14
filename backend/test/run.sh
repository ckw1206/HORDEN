#!/bin/sh
# Applies the migrations to a scratch database on a Postgres you already run, then the SQL tests.
# Usage: PGHOST=... PGPORT=... PGUSER=postgres backend/test/run.sh
set -eu
cd "$(dirname "$0")"
DB=horden_lb_test
psql -v ON_ERROR_STOP=1 -q -d postgres -c "drop database if exists $DB" -c "create database $DB"
for f in supabase-stub.sql ../migrations/0001_cloud_saves.sql ../migrations/0002_leaderboards.sql ../migrations/0003_lobbies.sql ../migrations/0004_friends.sql ../migrations/0005_lobby_invites.sql ../migrations/0006_lobby_chat.sql ../migrations/0007_leaderboard_autojoin.sql ../migrations/0008_run_history.sql ../migrations/0011_friend_chat.sql leaderboards.test.sql lobbies.test.sql friends.test.sql invites.test.sql chat.test.sql friend-chat.test.sql saves.test.sql; do
  psql -v ON_ERROR_STOP=1 -q -At -o /dev/null -d "$DB" -f "$f"
done
psql -q -d postgres -c "drop database $DB"
