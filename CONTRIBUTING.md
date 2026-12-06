# Contributing

This is a static page: HTML, CSS, and JavaScript, with no dependencies and no build step.

## Run it locally

From the repository root:

```bash
python3 -m http.server 8080
```

Open http://localhost:8080/

Use a local server. Opening `index.html` as a file can block the page script, and the service worker only installs on localhost or HTTPS.

## Tests

```bash
node --test
```

Nothing to install. Run the tests before opening a pull request.

## Pull requests

- Keep the change focused. Say what it does and how you checked it.
- Leave the app dependency-free. Do not add a framework, a bundler, or a package install.
- Put calculation changes in `split.js` and cover them in `test/`.
- The site is published from `main`. If you change a file listed in `sw.js`, bump the `CACHE` name so the next visit drops the old cache.
