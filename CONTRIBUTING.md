# Build and release

Node 24+ and Python 3.9+. No user-side npm installation. The unmodified ical.js 2.2.1 dist/ical.js module and MPL-2.0 license are bundled in third_party/. The sole development dependency is a DOM simulator for tests.

    npm install --ignore-scripts
    npm run build
    npm test
    npm run bundle

Edit src/view.mjs, not generated ui/*.js or ui/*.mjs. The Web native entry and Desktop classic entry mount the same view, using the native navigation API. The standalone page is for management. The Node backend is the only network client. Tests use synthetic events, a local HTTP listener and simulated Google responses. Never commit credentials, state, calendar screenshots or real conversation links.

Use a clean Host data directory and a separate port for integration tests. Import the extension ZIP; check activation, snapshot, disable, re-enable and uninstall. For interactive checks use Preview first. With a consenting test account, verify real OAuth, event edits, expiry, thread navigation, disconnect and uninstall. Never publish test accounts or logs.

## Marketplace path / 市场流程

1. Confirm publication rights and the license. Publish this source in a public GitHub repository. Keep manifest.json and built entries at repository root. Use a fresh version for every changed ZIP.
2. Tag v1.0.0 and publish a stable GitHub Release with exactly one extension ZIP from dist/. Do not upload the source archive as an additional release asset. No image assets are declared.
3. Submit the public repository URL through the [official issue form](https://github.com/BytePioneer-AI/codexhost-extensions-registry/issues/new?template=submit-extension.yml). Alternatively use the registry's source PR route; do not file both.
4. The registry checks the package and opens a PR. A Node backend requires maintainer review. Wait for the merged entry, catalog.v2.json synchronization and an install from the marketplace on a clean Host before announcing availability.

Reviewer notes: desktop + web + page + backend. User-triggered loopback setup only, no shell commands or background chat actions. Google private iCal feed or Google OAuth and read-only Calendar events. No remote code or transcript access. See PRIVACY.md for data boundaries.

[Registry rules](https://github.com/BytePioneer-AI/codexhost-extensions-registry#readme)
