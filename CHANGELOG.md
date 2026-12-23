# Changelog

All notable changes to Vision. Versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.5.0] - 2026-12-23
### Added
- **Windows desktop app.** `desktop\windows\install.ps1` adds a Vision Start Menu shortcut that starts the server
  hidden and opens Vision in an Edge app window; `-Uninstall` removes it.
- **Windows Docker.** The server finds Docker Desktop's named pipe (`\\.\pipe\docker_engine`) on Windows, and
  `DOCKER_HOST=npipe://…` works too.

## [0.4.0] - 2026-12-23
### Added
- **Linux desktop app.** `make install-app` puts Vision in the app launcher: a systemd user service runs the
  server and the launcher opens it in its own app window. `make uninstall-app` removes it.

## [0.3.1] - 2026-12-23
### Changed
- **Bolder text.** The base font weight is 500 instead of 400, so body text no longer looks faint.

## [0.3.0] - 2026-12-19
### Changed
- **Ocean-blue palette.** The accent is now the shared scale `#0077b6 #0096c7 #00b4d8 #48cae4 #90e0ef #ade8f4
  #caf0f8`, like Vault Manager 2.5.0.
  Highlights, glows, the sidebar and the favicon follow it; status colours are unchanged.

## [0.2.0] - 2026-12-19

### Changed
- **Full width.** The views use the whole window, as in Docker Desktop and Red Skull: tables run edge to edge with
  a line above and below; headings, toolbars, tabs and the logs keep their inset.

## [0.1.0] - 2026-12-19

First release: a Docker Desktop–style console for the local Docker engine.

### Added
- **Containers**: grouped by compose project (collapsed by default, expand while searching), with start/stop for the whole project. Per container: start, stop, restart, pause and delete; clickable published ports.
- **Container detail**: live logs over SSE (follow, filter, timestamps, stderr highlighted), inspect JSON, live CPU, memory, network and block I/O stats with a CPU sparkline, and processes (`top`).
- **Images**: list with in-use marks, pull with live progress, Run dialog (name, ports, env; pulls the image first if it's missing), delete, prune dangling.
- **Volumes**: which containers use each one, delete, prune unused.
- **Networks**: subnets and member containers; delete is blocked for built-in networks and networks still in use.
- **Live refresh** from Docker's `/events` stream, so changes made with the `docker` CLI show up too.
- Engine card: Docker and API versions, CPUs, RAM, and container and image counts.
- Light theme from the palette `#b9d6f2` `#061a40` `#0353a4` `#006daa` `#003559`.
- Security: listens on 127.0.0.1 only, checks Host (blocks DNS rebinding) and Origin, writes need `X-Vision: 1`, and the Run dialog publishes ports on 127.0.0.1.
- Docker Engine API client over the unix socket with no SDK (`DOCKER_SOCKET` / `DOCKER_HOST=unix://…`, which also works with Podman).

[0.5.0]: https://github.com/Himanshu-Koshti-lab/vision/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/Himanshu-Koshti-lab/vision/compare/v0.3.1...v0.4.0
[0.3.1]: https://github.com/Himanshu-Koshti-lab/vision/compare/v0.3.0...v0.3.1
[0.3.0]: https://github.com/Himanshu-Koshti-lab/vision/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/Himanshu-Koshti-lab/vision/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/Himanshu-Koshti-lab/vision/releases/tag/v0.1.0
