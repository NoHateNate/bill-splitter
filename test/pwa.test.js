import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { describe, it } from 'node:test';

const root = new URL('../', import.meta.url);

function read(path) {
  return readFileSync(new URL(path, root), 'utf8');
}

function pngSize(path) {
  const buf = readFileSync(new URL(path, root));
  assert.equal(buf.toString('ascii', 1, 4), 'PNG');
  assert.equal(buf.toString('ascii', 12, 16), 'IHDR');
  return {
    bytes: buf.length,
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

describe('web app manifest', () => {
  const manifest = JSON.parse(read('manifest.webmanifest'));

  it('uses a relative scope so project Pages can install it', () => {
    assert.equal(manifest.name, 'Bill splitter');
    assert.equal(manifest.short_name, 'Bill splitter');
    assert.equal(manifest.start_url, './');
    assert.equal(manifest.scope, './');
    assert.equal(manifest.display, 'standalone');
    assert.equal(manifest.background_color, '#f4f6fb');
    assert.equal(manifest.theme_color, '#f4f6fb');
  });

  it('points at the generated PNG icons', () => {
    assert.deepEqual(
      manifest.icons.map((icon) => [icon.src, icon.sizes, icon.purpose]),
      [
        ['icons/icon-192.png', '192x192', 'any'],
        ['icons/icon-512.png', '512x512', 'any'],
        ['icons/icon-maskable-512.png', '512x512', 'maskable'],
      ],
    );
    for (const [path, width, height] of [
      ['icons/icon-192.png', 192, 192],
      ['icons/icon-512.png', 512, 512],
      ['icons/icon-maskable-512.png', 512, 512],
      ['apple-touch-icon.png', 180, 180],
    ]) {
      const image = pngSize(path);
      assert.equal(image.width, width, path);
      assert.equal(image.height, height, path);
    }
  });
});

describe('service worker', () => {
  const source = read('sw.js');
  const app = read('app.js');
  const html = read('index.html');

  it('precaches the app shell under a versioned cache and deletes older ones', () => {
    assert.match(source, /const CACHE = 'bill-splitter-v4'/);
    assert.match(source, /cache\.addAll\(SHELL\)/);
    assert.match(source, /caches\.delete\(key\)/);
    assert.match(app, /serviceWorker\.register\('\.\/sw\.js'/);
    assert.match(html, /rel="manifest" href="manifest\.webmanifest"/);
    assert.match(html, /rel="apple-touch-icon"/);

    const shell = [...source.matchAll(/'\.\/[^']*'/g)].map((match) => match[0].slice(1, -1));
    assert.ok(shell.includes('./'));
    assert.ok(shell.includes('./index.html'));
    assert.ok(shell.includes('./app.js'));
    assert.ok(shell.includes('./split.js'));
    assert.ok(shell.includes('./theme.css'));
    assert.ok(shell.includes('./theme.js'));
    assert.ok(shell.includes('./logo.svg'));
    assert.ok(shell.includes('./fonts/inter-latin.woff2'));
    assert.equal(shell.includes('./sw.js'), false);
    assert.match(html, /href="theme\.css"/);
    assert.match(html, /src="theme\.js"/);
    for (const path of shell) {
      if (path === './') continue;
      statSync(new URL(path.slice(2), root));
    }
  });
});

describe('social preview', () => {
  it('is a 1280 by 640 PNG under 1 MB', () => {
    const image = pngSize('docs/social-preview.png');
    assert.equal(image.width, 1280);
    assert.equal(image.height, 640);
    assert.ok(image.bytes < 1_000_000);
  });
});
