# Reporting a security issue

Email jamie@rightfast.studio with the version, operating system and steps
using invented meeting text. Please keep reports private until a fix is ready.
Leave out meeting files, account details, credentials and personal information.

## Boundaries

The sandboxed panel loads bundled files. The main process handles capture,
storage and optional requests. The default question suggestions use local
rules. See [data flows](docs/guide.md) before enabling research or T3 Code.
Meeting records are plain Markdown. Other programs with access to your user
account, backups and synced folders may be able to read them. Turn saving
off before a call to skip local records. This also disables crash recovery.

The main process verifies a signed release manifest before accepting a newer version. Omarchy verifies the archive length and SHA-256 before unpacking. On macOS, the native updater receives the signed manifest's URL, digest and size over a temporary loopback endpoint and checks the application signing identity. See the update preferences in the guide.
