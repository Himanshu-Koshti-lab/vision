# Vision

> *"I am Vision. I see through walls, through time … and through `/var/run/docker.sock`."*

The Mind Stone, pointed at your Docker engine. **Vision** is a Docker Desktop–style console
that sees every container, image, volume and network on your machine. It runs on Node/Express
straight against the Docker Engine API (unix socket, no SDK) with a React/Vite UI.
It's one small process, light on memory, and closer to a synthezoid than to an Iron Man suit.

**Watch the video** (63 seconds, with sound):

https://github.com/user-attachments/assets/87510a7d-f62d-4ab0-93bc-56d7e9c65cb5

![Containers](docs/screenshots/containers.png)

## Features

- **Containers**: grouped by compose project, with start/stop for the whole project. Per container: start, stop, restart, pause and delete, and clickable published ports.
- **Container detail**: live logs (follow, filter, timestamps, stderr in red), inspect JSON, live CPU, memory, network and block I/O stats, and processes (`top`).
- **Images**: list with "in use" marks, pull with live progress, run (name, ports, env), delete, prune dangling.
- **Volumes**: shows which containers use each one, delete, prune unused.
- **Networks**: subnets and member containers. Delete is blocked for built-in networks and networks still in use.
- **Live updates**: Docker's `/events` stream refreshes lists as soon as anything changes, from Vision or from the CLI.

## Screenshots

| | |
| --- | --- |
| ![Compose project expanded](docs/screenshots/compose-expanded.png) **Compose projects**: collapsed by default; one click shows the services | ![Live logs](docs/screenshots/logs.png) **Live logs**: follow, filter, timestamps |
| ![Stats](docs/screenshots/stats.png) **Stats**: CPU, memory, network and block I/O, live | ![Images](docs/screenshots/images.png) **Images**: pull, run, prune, in-use marks |
| ![Run dialog](docs/screenshots/run-dialog.png) **Run**: name, ports (on 127.0.0.1), env | ![Volumes](docs/screenshots/volumes.png) **Volumes**: which containers use each one |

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
| `DOCKER_SOCKET` / `DOCKER_HOST=unix://…` or `npipe://…` | `/var/run/docker.sock` (Windows: `\\.\pipe\docker_engine`) | e.g. a Podman socket |
| `VISION_BIND` | `127.0.0.1` | |
| `VISION_ALLOWED_HOSTS` | | extra `host:port` values for the Host check |

## Desktop app

### Linux

```sh
make install-app      # Vision in the app launcher
make uninstall-app
```

`make install-app` builds the UI and installs, for your user only (no root):

- a systemd user service, `vision.service`, that runs the server from this checkout on 127.0.0.1:8100;
- `~/.local/bin/vision-launch`, which starts the service if it isn't running, waits for it, and opens Vision in
  its own app window (an Omarchy web app, else Chrome or Chromium `--app`, else the default browser);
- the app-menu entry `~/.local/share/applications/vision.desktop` and the Vision icon.

The service keeps running after the window closes (`systemctl --user stop vision` stops it; logs:
`journalctl --user -u vision`). It runs this checkout, so after a `git pull` run `make install-app` again.
Stop it before `make start` or `make dev`: they need port 8100 too.

### Windows

Needs Node ≥ 22 and Docker Desktop (Vision talks to its `\\.\pipe\docker_engine` pipe). In PowerShell, from the checkout:

```powershell
powershell -ExecutionPolicy Bypass -File desktop\windows\install.ps1            # add -Desktop for a desktop shortcut too
powershell -ExecutionPolicy Bypass -File desktop\windows\install.ps1 -Uninstall
```

It builds the UI, copies the launcher and icon to `%LOCALAPPDATA%\Vision` and adds a **Vision** Start Menu shortcut
(no admin). The shortcut starts the server hidden from this checkout if it isn't running, waits for it, and opens
Vision in an Edge app window (else Chrome, else the default browser). Server logs: `%LOCALAPPDATA%\Vision\vision*.log`.
The server keeps running after the window closes; uninstall stops it. After a `git pull`, run the installer again.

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
