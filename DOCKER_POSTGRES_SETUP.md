# Docker PostgreSQL Setup

## Overview

This project uses PostgreSQL 18 running in Docker to avoid Windows IPC (shared memory) issues with embedded postgres. Your database files are mounted from `~/.paperclip/instances/default/db/`.

## Starting the Development Environment

**Order matters:**

1. **Start the Docker postgres container first** (if not already running):
   ```bash
   docker start paperclip-db
   ```

2. **Then start the Paperclip dev server:**
   ```bash
   PORT=3100 pnpm dev
   ```

## Stopping the Development Environment

**Reverse order:**

1. **Stop the Paperclip dev server first** (Ctrl+C in the terminal)

2. **Then gracefully stop the Docker container:**
   ```bash
   docker stop paperclip-db
   ```

**Important:** Always use `docker stop` (graceful shutdown), not `docker kill` or force-quit. This gives PostgreSQL time to cleanly shut down.

## Checking Status

```bash
# Check if container is running
docker ps | grep paperclip-db

# View container logs
docker logs paperclip-db

# Check if server is responding
curl http://localhost:3100/api/health
```

## If Something Goes Wrong

### Container won't start

```bash
# Restart the container
docker restart paperclip-db

# Check logs for errors
docker logs paperclip-db

# If it's still broken, remove and recreate:
docker rm -f paperclip-db
MSYS_NO_PATHCONV=1 docker run --name paperclip-db \
  -v C:/Users/Jen_a/.paperclip/instances/default/db:/var/lib/postgresql/data \
  -e PGDATA=/var/lib/postgresql/data \
  -p 54399:5432 \
  -u postgres \
  -d --entrypoint postgres postgres:18 \
  -D /var/lib/postgresql/data \
  -c listen_addresses='*'
```

### Server won't connect to database

- Verify container is running: `docker ps`
- Check database is accepting connections: `docker logs paperclip-db` (look for "database system is ready to accept connections")
- Verify config points to correct port: check `~/.paperclip/instances/default/config.json` for `"connectionString": "postgres://paperclip:paperclip@127.0.0.1:54399/paperclip"`

## Why Docker?

Windows' embedded postgres has fragile IPC (inter-process communication) shared memory cleanup. If a process crashes or doesn't shut down gracefully, the shared memory block can become stuck, preventing new postgres instances from starting.

Docker runs postgres inside a Linux container, which uses POSIX shared memory instead of Windows IPC — much more stable and cleaner recovery.

## Your Data

- **Location:** `~/.paperclip/instances/default/db/` (203MB)
- **Backup:** `~/.paperclip/instances/default/data/backups/` (automatic hourly backups)
- **Status:** All your agents, companies, and projects are preserved in this data directory

## Port Information

- **Docker postgres:** Port 54399 (on host)
- **Paperclip server:** Port 3100
- **Database name:** `paperclip`
- **Database user:** `paperclip`
- **Database password:** `paperclip`
