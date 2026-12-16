# Release checklist

Pushes and pull requests run native preview builds and fixture tests with read-only repository permissions. Only manual runs retain preview installers, for five days. Never distribute them as signed releases.

1. Review the source, dependencies, notices and installer contents. Bump package.json, commit, tag the reviewed commit vX.Y.Z and push the tag. Check both native jobs.
2. Use clean checkouts of the tag on Linux x64 and Apple Silicon. Install the prerequisites in README.md. On the Mac set WARBLER_IDENTITY to the complete Developer ID Application identity and configure a local notarytool keychain profile named warbler-notary. Keep credentials off CI.
3. Run `bash release/candidate.sh` on each host. The Mac must pass signing, notarization, stapling and Gatekeeper assessment. Check permissions and a fresh install on a second Mac. Check install, launch and rollback on Linux. Keep the last known good package.
4. Transfer both sets of files from .local/warbler-beta to the same directory on a trusted checkout. Compare digests against the original machines. Run `bash release/draft.sh` to validate both manifests, the GitHub tag and checksums, then create a private draft. Review notes, supported architectures and limitations before manual publication. Verify downloaded hashes again after publication.
5. For rollback, withdraw the bad release, direct users to the previous verified version and issue a new patch tag. Never replace assets under a published tag. Preserve local meeting files.

## Linux preview while Mac signing is pending

For a Linux-only release, use the read-only tag workflow’s linux-candidate artifact from Ubuntu 24.04. Wait for both native checks, match the run SHA to the tag, and download the artifact into .local/warbler-beta. Check its digest, extract in a fresh folder and run the packaged speech and panel tests on a second system. Run `bash release/draft.sh linux`. Mark the draft as a prerelease, include the Linux prerequisites and installation steps, and check the downloaded hash after publishing. Use a new version for the first signed Mac release.
