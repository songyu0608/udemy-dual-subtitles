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
