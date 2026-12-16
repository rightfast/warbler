# Warbler

Use Bun 1.4.5 and Node 24+. Read docs/guide.md and SECURITY.md first.
Run bun run check and bun run test. For capture changes run bun run package
on the target system with a graphical session. Use synthetic inputs and isolated
profiles. Never record a live call or contact an agent in tests.
Keep renderer privileges restricted to the preload bridge. Keep the default
question path offline. The browser demo must never request audio or credentials.
Never commit models, user records, signing material, generated installers or logs.
Only a maintainer may approve a release. See docs/release.md.
