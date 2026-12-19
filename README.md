# Vision

A small Docker Desktop–style console for the local Docker engine: Node/Express on the
Docker Engine API (unix socket, no SDK) plus a React/Vite UI.

## Features

- **Containers**: grouped by compose project, with start/stop for the whole project. Per container: start, stop, restart, pause and delete, and clickable published ports.
- **Container detail**: live logs (follow, filter, timestamps, stderr in red), inspect JSON, live CPU, memory, network and block I/O stats, and processes (`top`).
- **Images**: list with "in use" marks, pull with live progress, run (name, ports, env), delete, prune dangling.
- **Volumes**: shows which containers use each one, delete, prune unused.
- **Networks**: subnets and member containers. Delete is blocked for built-in networks and networks still in use.
- **Live updates**: Docker's `/events` stream refreshes lists as soon as anything changes, from Vision or from the CLI.

## Run

```sh
make install
make start          # http://localhost:8100 (builds the UI, one process)
make dev            # server :8100 + Vite :5179 with hot reload
make test
```

Needs Node ≥ 22 and read/write access to `/var/run/docker.sock` (be in the `docker` group).

| Env | Default | |
| --- | --- | --- |
| `PORT` | `8100` | |
| `DOCKER_SOCKET` / `DOCKER_HOST=unix://…` | `/var/run/docker.sock` | e.g. a Podman socket |
| `VISION_BIND` | `127.0.0.1` | |
| `VISION_ALLOWED_HOSTS` | | extra `host:port` values for the Host check |

## Security

Access to the Docker socket is root on this machine, so the API is locked to the local browser:

- it listens on 127.0.0.1 only;
- the `Host` header must be localhost, which blocks DNS rebinding;
- cross-site `Origin` headers are refused;
- every state-changing request needs `X-Vision: 1`, so other sites can't send forged POST or DELETE requests;
- ports published from the Run dialog bind to 127.0.0.1, not to all interfaces.

## Layout

```
server/src/docker.js   Engine API client: socket HTTP, log demux, NDJSON, stats math
server/src/routes.js   /api routes (containers, images, volumes, networks, events, logs via SSE)
server/src/guard.js    local-only guard
frontend/src/views/    Containers, ContainerDetail, Images, Volumes, Networks
```
