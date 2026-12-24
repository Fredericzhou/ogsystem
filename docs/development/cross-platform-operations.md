# Cross Platform Operations

This is the active operational note for the supported single host deployment.
It records the low impact portability rules that keep the existing CLI and Team
Site behavior stable across Windows, macOS, and Linux.

## Scope

- Node.js 20 or later is the runtime baseline.
- The default Team Site listener remains loopback only.
- OGS does not provide a cross host distributed runtime.
- Desktop packaging and ARM release artifacts are separate release work and are
  not implied by the CLI support matrix.

## Network access

Use the local listener for a single operator:

```sh
pnpm team-site:restart
pnpm team-site:status
```

LAN mode is intended for a trusted private network. Restrict the selected port
with the host firewall or a trusted HTTPS reverse proxy. Do not expose the
Team Site port directly to the public Internet. The application does not add a
second account system for this mode.

The Windows Tailnet launcher keeps Team Site on `127.0.0.1` and publishes it
through Tailscale Serve. The expected remote entry is HTTPS and access is
controlled by the Tailnet policy:

```powershell
pnpm start:team-site:tailnet
```

## Child process launching

Runtime adapters preserve argument boundaries. On Windows, `.cmd` and `.bat`
launchers may use the command shell. An unresolved command name may also use
the shell so Windows can resolve a PATH-provided launcher shim; once a native
executable such as `.exe` is resolved, OGS uses a direct spawn. Provider
adapters must pass arguments as an array and must not construct an interpolated
shell command line.

## Managed local service

`pnpm team-site:start` uses the existing portable detached process path on
Windows and Linux, and launchd on macOS. Portable service state is written by
atomic replacement and includes the executable marker used to avoid stopping a
reused PID. A failed process may still require an operator to inspect the log
directory before restarting:

```text
~/.ogsystem/team-site/logs/
```

## Repository text files

`.gitattributes` and `.editorconfig` define LF as the repository default, with
CRLF retained for Windows command and PowerShell scripts. Runtime Git commands
continue to set `core.autocrlf=false` explicitly for generated workspaces.

## Verification boundary

CI covers Ubuntu, macOS, and Windows for the Node/CLI test matrix. Package
install smoke currently covers Ubuntu and Windows. This validates the supported
single host CLI path; it does not certify desktop installers, ARM artifacts, or
cross host execution.
