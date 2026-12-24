import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { validateSite } from '../validate-site.mjs';
import { projectRoot } from './helpers/gas-test-helpers.mjs';

const VALID_INDEX_HTML = `<!doctype html>
<html lang="ja">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link rel="icon" type="image/svg+xml" href="./icon.svg" />
    <title>Smart Closet</title>
  </head>
  <body>
    <main>
      <h1>Smart Closet</h1>
      <a href="./privacy.html">Privacy</a>
      <a href="https://github.com/tahosook/smart-closet" target="_blank" rel="noopener noreferrer">GitHub</a>
    </main>
  </body>
</html>
`;

const VALID_PRIVACY_HTML = `<!doctype html>
<html lang="ja">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link rel="icon" type="image/svg+xml" href="./icon.svg" />
    <title>Privacy Policy</title>
  </head>
  <body>
    <main>
      <h1>Privacy Policy</h1>
      <a href="./">Home</a>
    </main>
  </body>
</html>
`;

const VALID_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" /></svg>\n`;

function createTempSite(overrides = {}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-site-test-'));
  const files = {
    'index.html': VALID_INDEX_HTML,
    'privacy.html': VALID_PRIVACY_HTML,
    'icon.svg': VALID_ICON_SVG,
    ...overrides,
  };
  for (const [relPath, content] of Object.entries(files)) {
    if (content === null) continue;
    const fullPath = path.join(tmpDir, relPath);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, content, 'utf-8');
  }
  return tmpDir;
}

describe('Public site static validator (scripts/validate-site.mjs)', () => {
  test('real site/ directory passes validation with zero errors', () => {
    const result = validateSite(path.join(projectRoot, 'site'));
    assert.equal(result.errors.length, 0, `Expected 0 errors, got: ${JSON.stringify(result.errors)}`);
    assert.ok(result.filesChecked >= 3);
  });

  test('valid fixture passes', () => {
    const dir = createTempSite();
    try {
      const result = validateSite(dir);
      assert.deepEqual(result.errors, []);
      assert.equal(result.filesChecked, 3);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('fails on missing required file and forbidden extension', () => {
    const dir = createTempSite({
      'privacy.html': null,
      'photo.jpg': 'fake',
      'data.json': '{}',
      '.env': 'SECRET=1',
    });
    try {
      const { errors } = validateSite(dir);
      assert.ok(errors.some((e) => e.includes('Missing required file: site/privacy.html')));
      assert.ok(errors.some((e) => e.includes('photo.jpg')));
      assert.ok(errors.some((e) => e.includes('data.json')));
      assert.ok(errors.some((e) => e.includes('.env')));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('fails on missing HTML structure, empty title/h1, and missing privacy link in index', () => {
    const brokenIndex = `<html><head><title>   </title></head><body><h1></h1><main><a href="./">Home</a></body></html>`;
    const dir = createTempSite({ 'index.html': brokenIndex });
    try {
      const { errors } = validateSite(dir);
      assert.ok(errors.some((e) => e.includes('<!doctype html>')));
      assert.ok(errors.some((e) => e.includes('<html lang="...">')));
      assert.ok(errors.some((e) => e.includes('<meta charset="UTF-8">')));
      assert.ok(errors.some((e) => e.includes('<meta name="viewport">')));
      assert.ok(errors.some((e) => e.includes('<title>')));
      assert.ok(errors.some((e) => e.includes('<h1>')));
      assert.ok(errors.some((e) => e.includes('<main> mismatch')));
      assert.ok(errors.some((e) => e.includes('[OAuth Guard]')));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('fails on broken relative links, path escape, root-relative, protocol-relative, http://, file:///', () => {
    const badLinksIndex = VALID_INDEX_HTML.replace(
      '<a href="./privacy.html">Privacy</a>',
      [
        '<a href="./privacy.html">Privacy</a>',
        '<a href="./missing.html">Missing</a>',
        '<a href="../package.json">Escape</a>',
        '<a href="/privacy.html">RootRel</a>',
        '<a href="//example.com/a">ProtoRel</a>',
        '<a href="http://example.com">Http</a>',
        '<a href="file:///etc/passwd">Local</a>',
      ].join('\n')
    );
    const dir = createTempSite({ 'index.html': badLinksIndex });
    try {
      const { errors } = validateSite(dir);
      assert.ok(errors.some((e) => e.includes('./missing.html')));
      assert.ok(errors.some((e) => e.includes('../package.json') && e.includes('escapes')));
      assert.ok(errors.some((e) => e.includes('/privacy.html') && e.includes('root-relative')));
      assert.ok(errors.some((e) => e.includes('//example.com/a') && e.includes('protocol-relative')));
      assert.ok(errors.some((e) => e.includes('http://example.com') && e.includes('plaintext HTTP')));
      assert.ok(errors.some((e) => e.includes('file:///etc/passwd') && e.includes('local absolute')));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('fails on target=_blank without rel noopener noreferrer', () => {
    const unsafeBlank = VALID_INDEX_HTML.replace(
      'rel="noopener noreferrer"',
      'rel="noopener"'
    );
    const dir = createTempSite({ 'index.html': unsafeBlank });
    try {
      const { errors } = validateSite(dir);
      assert.ok(errors.some((e) => e.includes('missing rel="noopener noreferrer"')));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('fails on script tag, javascript: URI, inline event handlers, and invalid SVG', () => {
    const unsafeIndex = VALID_INDEX_HTML.replace(
      '<h1>Smart Closet</h1>',
      '<h1 onclick="alert(1)">Smart Closet</h1><script>alert(1)</script><a href="javascript:void(0)">x</a>'
    );
    const badSvg = '<svg viewBox="0 0 10 10"><rect onload="alert(1)" width="10" height="10" />';
    const dir = createTempSite({ 'index.html': unsafeIndex, 'icon.svg': badSvg });
    try {
      const { errors } = validateSite(dir);
      assert.ok(errors.some((e) => e.includes('onclick') && e.includes('index.html')));
      assert.ok(errors.some((e) => e.includes('<script>') && e.includes('index.html')));
      assert.ok(errors.some((e) => e.includes('javascript:') && e.includes('index.html')));
      assert.ok(errors.some((e) => e.includes('Missing xmlns')));
      assert.ok(errors.some((e) => e.includes('Missing </svg>')));
      assert.ok(errors.some((e) => e.includes('onload') && e.includes('icon.svg')));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('fails on leaked secrets and email addresses including inside SVG', () => {
    const fakeGasUrl = 'https://script.google.com/macros/s/' + 'A'.repeat(24) + '/exec';
    const fakeToken = 'sc_' + '0123456789abcdef'.repeat(2);
    const fakeOauth = 'GOCSPX-' + 'B'.repeat(24);
    const dir = createTempSite({
      'privacy.html': VALID_PRIVACY_HTML.replace('Privacy Policy</h1>', `Privacy Policy</h1><p>owner@example.com ${fakeGasUrl}</p>`),
      'icon.svg': VALID_ICON_SVG.replace('</svg>', `<!-- ${fakeToken} ${fakeOauth} --></svg>`),
    });
    try {
      const { errors } = validateSite(dir);
      assert.ok(errors.some((e) => e.includes('[Privacy Guard]') && e.includes('email')));
      assert.ok(errors.some((e) => e.includes('[Secret Guard]') && e.includes('GAS URL')));
      assert.ok(errors.some((e) => e.includes('[Secret Guard]') && e.includes('secret token')));
      assert.ok(errors.some((e) => e.includes('[Secret Guard]') && e.includes('OAuth Client Secret')));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
