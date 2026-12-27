# Offline caption tests

Use Node.js 24 with npm. From the repository root, install the locked
development dependencies and Playwright's Chromium headless shell.

```sh
npm ci --ignore-scripts
npx playwright install --only-shell chromium
npm test
```

On a fresh Linux runner, add `--with-deps` to the browser install command
to install the required system libraries. If Chromium is already installed,
skip the browser download and run the suite with its absolute path instead.

```sh
CHROMIUM_PATH=/usr/bin/chromium npm test
```

Package and browser installation require network access. The tests run in
offline browser contexts with synthetic HTML, a video element without a
source, and a fake Translator. They inject the content scripts in manifest
order and exercise the caption button, fullscreen transitions and translation
lifecycle. They do not install the extension or use a real translation model.

To run only the paused seek cases, use the same Chromium setup and run
`node --test --test-name-pattern="paused seek" tests/translation.test.cjs`.
The fixture changes `currentTime` on the paused video, dispatches synthetic
seek events and replaces the caption node. The tests control the polling
clock and resolve pending translations in a chosen order. No media is loaded.
