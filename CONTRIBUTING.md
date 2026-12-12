# Contributing

Repository: `git@github.com:kevinweber/pi-prevent-sleep`.

Before submitting a change, run:

```bash
npm install
npm run ci
npm pack --dry-run
```

`npm run ci` runs syntax checks, strict typechecks and unit tests against the development Pi version pinned in `package.json`. The tests do not verify physical caffeinate process delivery or real macOS sleep behavior. Inspect the package payload before publication.

Keep each change focused. Add unit tests in `src/index.test.mjs` for new behavior. Use mocked `pi.exec` calls and a synthetic process environment; do not spawn real caffeinate processes or modify system sleep settings during automated checks.
