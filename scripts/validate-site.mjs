import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');
const defaultSiteDir = path.join(projectRoot, 'site');

export const REQUIRED_SITE_FILES = ['index.html', 'privacy.html', 'icon.svg'];
export const ALLOWED_SITE_EXTENSIONS = new Set(['.html', '.svg', '.css', '.txt', '.xml']);

const STRUCTURAL_TAGS = ['html', 'head', 'body', 'main'];

const realGasUrlRegex = /https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,}\/exec/;
const realSecretTokenRegex = /sc_[0-9a-f]{32}/;
const realGoogleOAuthClientSecretRegex = /GOCSPX-[A-Za-z0-9_-]{20,}/;
const emailRegex = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;

function collectFilesRecursively(dir) {
  const results = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFilesRecursively(fullPath));
    } else if (entry.isFile()) {
      results.push(fullPath);
    }
  }
  return results.sort();
}

function stripCommentsAndStyleContent(source) {
  return source
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '<style></style>');
}

function parseTagAttributes(attrString) {
  const attrs = {};
  const attrRegex = /([A-Za-z_:][A-Za-z0-9_.:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match;
  while ((match = attrRegex.exec(attrString)) !== null) {
    const name = match[1].toLowerCase();
    const value = match[2] ?? match[3] ?? match[4] ?? '';
    attrs[name] = value;
  }
  return attrs;
}

function extractTags(markup) {
  const tags = [];
  const tagRegex = /<(\/?)([A-Za-z][A-Za-z0-9:-]*)\b((?:"[^"]*"|'[^']*'|[^'">])*)>/g;
  let match;
  while ((match = tagRegex.exec(markup)) !== null) {
    tags.push({
      isClosing: match[1] === '/',
      name: match[2].toLowerCase(),
      attrs: match[1] === '/' ? {} : parseTagAttributes(match[3]),
      raw: match[0],
    });
  }
  return tags;
}

function stripTags(html) {
  return html.replace(/<[^>]*>/g, '').trim();
}

function isInsideDir(targetPath, baseDir) {
  const rel = path.relative(baseDir, targetPath);
  return rel !== '' ? !rel.startsWith('..') && !path.isAbsolute(rel) : true;
}

function validateRelativeSiteRef(rawRef, htmlFilePath, siteDir, relFile, errors) {
  const cleanRef = rawRef.split('#')[0].split('?')[0].trim();
  const baseDir = path.dirname(htmlFilePath);
  let resolved = path.resolve(baseDir, cleanRef || '.');

  if (!isInsideDir(resolved, siteDir)) {
    errors.push(`[Link Guard] Relative reference "${rawRef}" in ${relFile} escapes site/ directory.`);
    return null;
  }

  if (cleanRef === '' || cleanRef.endsWith('/') || (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory())) {
    resolved = path.join(resolved, 'index.html');
  }

  if (!isInsideDir(resolved, siteDir)) {
    errors.push(`[Link Guard] Resolved reference "${rawRef}" in ${relFile} escapes site/ directory.`);
    return null;
  }

  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    errors.push(`[Link Guard] Broken relative reference "${rawRef}" in ${relFile} (expected file: ${path.relative(siteDir, resolved)}).`);
    return null;
  }

  return path.relative(siteDir, resolved).split(path.sep).join('/');
}

function validateHtmlFile(filePath, content, siteDir, relFile, errors) {
  const cleanMarkup = stripCommentsAndStyleContent(content);
  const tags = extractTags(cleanMarkup);

  // 1. Doctype and required head/body landmarks
  if (!/^\uFEFF?\s*<!doctype\s+html>/i.test(content)) {
    errors.push(`[HTML Guard] Missing <!doctype html> declaration in ${relFile}.`);
  }

  const htmlTag = tags.find((t) => !t.isClosing && t.name === 'html');
  if (!htmlTag || !htmlTag.attrs.lang?.trim()) {
    errors.push(`[HTML Guard] Missing <html lang="..."> attribute in ${relFile}.`);
  }

  const hasUtf8Charset = tags.some(
    (t) => !t.isClosing && t.name === 'meta' && (t.attrs.charset || '').toLowerCase() === 'utf-8'
  );
  if (!hasUtf8Charset) {
    errors.push(`[HTML Guard] Missing <meta charset="UTF-8"> in ${relFile}.`);
  }

  const hasViewport = tags.some(
    (t) => !t.isClosing && t.name === 'meta' && (t.attrs.name || '').toLowerCase() === 'viewport'
  );
  if (!hasViewport) {
    errors.push(`[HTML Guard] Missing <meta name="viewport"> in ${relFile}.`);
  }

  const titleMatch = cleanMarkup.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  if (!titleMatch || stripTags(titleMatch[1]).length === 0) {
    errors.push(`[HTML Guard] Missing or empty <title> in ${relFile}.`);
  }

  const h1Match = cleanMarkup.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
  if (!h1Match || stripTags(h1Match[1]).length === 0) {
    errors.push(`[HTML Guard] Missing or empty <h1> in ${relFile}.`);
  }

  for (const tagName of STRUCTURAL_TAGS) {
    const openCount = tags.filter((t) => !t.isClosing && t.name === tagName).length;
    const closeCount = tags.filter((t) => t.isClosing && t.name === tagName).length;
    if (openCount !== 1 || closeCount !== 1) {
      errors.push(`[HTML Guard] Structural tag <${tagName}> mismatch in ${relFile} (open: ${openCount}, close: ${closeCount}; expected 1 each).`);
    }
  }

  // 2. Links, assets, and target=_blank safety
  let linksToPrivacyPolicy = false;

  for (const tag of tags) {
    if (tag.isClosing) continue;

    // Inline event handlers
    for (const attrName of Object.keys(tag.attrs)) {
      if (/^on[a-z]+$/.test(attrName)) {
        errors.push(`[Security Guard] Forbidden inline event handler "${attrName}" on <${tag.name}> in ${relFile}.`);
      }
    }

    // Check target="_blank" rel attributes on anchors
    if (tag.name === 'a' && (tag.attrs.target || '').toLowerCase() === '_blank') {
      const relTokens = new Set((tag.attrs.rel || '').toLowerCase().split(/\s+/).filter(Boolean));
      if (!relTokens.has('noopener') || !relTokens.has('noreferrer')) {
        errors.push(`[Security Guard] Anchor with target="_blank" missing rel="noopener noreferrer" in ${relFile}: ${tag.raw}`);
      }
    }

    // Validate href / src
    for (const attrName of ['href', 'src']) {
      if (!(attrName in tag.attrs)) continue;
      const rawRef = tag.attrs[attrName].trim();

      if (rawRef === '') {
        errors.push(`[Link Guard] Empty ${attrName} attribute on <${tag.name}> in ${relFile}.`);
        continue;
      }

      const lower = rawRef.toLowerCase();
      if (lower.startsWith('file:///')) {
        errors.push(`[Link Guard] Forbidden local absolute path "${rawRef}" in ${relFile}.`);
        continue;
      }
      if (lower.startsWith('http://')) {
        errors.push(`[Link Guard] Forbidden plaintext HTTP URL "${rawRef}" in ${relFile}. Use https:// instead.`);
        continue;
      }
      if (lower.startsWith('javascript:')) {
        errors.push(`[Security Guard] Forbidden javascript: URI "${rawRef}" in ${relFile}.`);
        continue;
      }
      if (rawRef.startsWith('//')) {
        errors.push(`[Link Guard] Forbidden protocol-relative URL "${rawRef}" in ${relFile}.`);
        continue;
      }
      if (rawRef.startsWith('/')) {
        errors.push(`[Link Guard] Forbidden root-relative path "${rawRef}" in ${relFile}. Use relative paths for GitHub Pages subpath hosting.`);
        continue;
      }
      if (lower.startsWith('https://') || lower.startsWith('mailto:') || rawRef.startsWith('#')) {
        continue;
      }

      const resolvedRel = validateRelativeSiteRef(rawRef, filePath, siteDir, relFile, errors);
      if (tag.name === 'a' && attrName === 'href' && resolvedRel === 'privacy.html') {
        linksToPrivacyPolicy = true;
      }
    }
  }

  if (relFile === 'index.html' && !linksToPrivacyPolicy) {
    errors.push('[OAuth Guard] site/index.html must contain a relative link to ./privacy.html.');
  }

  // 3. Raw script & javascript: URI scan
  if (/<script\b/i.test(content)) {
    errors.push(`[Security Guard] Forbidden <script> tag found in ${relFile}.`);
  }
  if (/javascript:/i.test(content)) {
    errors.push(`[Security Guard] Forbidden javascript: scheme found in ${relFile}.`);
  }
}

function validateSvgFile(content, relFile, errors) {
  if (!/<svg\b/i.test(content)) {
    errors.push(`[SVG Guard] Missing <svg> opening tag in ${relFile}.`);
  }
  if (!/xmlns\s*=\s*["']http:\/\/www\.w3\.org\/2000\/svg["']/i.test(content)) {
    errors.push(`[SVG Guard] Missing xmlns="http://www.w3.org/2000/svg" in ${relFile}.`);
  }
  if (!/<\/svg\s*>/i.test(content)) {
    errors.push(`[SVG Guard] Missing </svg> closing tag in ${relFile}.`);
  }
  if (/<script\b/i.test(content)) {
    errors.push(`[Security Guard] Forbidden <script> tag found in ${relFile}.`);
  }
  if (/javascript:/i.test(content)) {
    errors.push(`[Security Guard] Forbidden javascript: scheme found in ${relFile}.`);
  }

  const tags = extractTags(content.replace(/<!--[\s\S]*?-->/g, ''));
  for (const tag of tags) {
    if (tag.isClosing) continue;
    for (const attrName of Object.keys(tag.attrs)) {
      if (/^on[a-z]+$/.test(attrName)) {
        errors.push(`[Security Guard] Forbidden inline event handler "${attrName}" on <${tag.name}> in ${relFile}.`);
      }
    }
  }
}

function validateSecretsAndPrivacy(content, relFile, errors) {
  if (realGasUrlRegex.test(content)) {
    errors.push(`[Secret Guard] Forbidden hardcoded real GAS URL found in ${relFile}.`);
  }
  if (realSecretTokenRegex.test(content)) {
    errors.push(`[Secret Guard] Forbidden real secret token (sc_...) found in ${relFile}.`);
  }
  if (realGoogleOAuthClientSecretRegex.test(content)) {
    errors.push(`[Secret Guard] Forbidden Google OAuth Client Secret (GOCSPX-...) found in ${relFile}.`);
  }
  if (emailRegex.test(content)) {
    errors.push(`[Privacy Guard] Forbidden email address found in ${relFile}. Use GitHub Issues for public contact.`);
  }
}

export function validateSite(siteDir = defaultSiteDir) {
  const errors = [];

  if (!fs.existsSync(siteDir) || !fs.statSync(siteDir).isDirectory()) {
    errors.push(`[Site Guard] Public site directory not found: ${siteDir}`);
    return { errors, filesChecked: 0 };
  }

  // 1. Required files exist and are non-empty
  for (const requiredFile of REQUIRED_SITE_FILES) {
    const fullPath = path.join(siteDir, requiredFile);
    if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) {
      errors.push(`[Site Guard] Missing required file: site/${requiredFile}`);
    } else if (fs.readFileSync(fullPath, 'utf-8').trim().length === 0) {
      errors.push(`[Site Guard] Required file is empty: site/${requiredFile}`);
    }
  }

  // 2. Recursively scan all files under site/
  const files = collectFilesRecursively(siteDir);
  for (const filePath of files) {
    const relFile = path.relative(siteDir, filePath).split(path.sep).join('/');
    const ext = path.extname(filePath).toLowerCase();

    if (!ALLOWED_SITE_EXTENSIONS.has(ext)) {
      errors.push(`[Site Guard] Forbidden file extension in site/${relFile} (allowed: ${Array.from(ALLOWED_SITE_EXTENSIONS).join(', ')}).`);
      continue;
    }

    const content = fs.readFileSync(filePath, 'utf-8');
    validateSecretsAndPrivacy(content, relFile, errors);

    if (ext === '.html') {
      validateHtmlFile(filePath, content, siteDir, relFile, errors);
    } else if (ext === '.svg') {
      validateSvgFile(content, relFile, errors);
    }
  }

  return { errors, filesChecked: files.length };
}

export function runSiteValidation() {
  console.log('🔍 Validating public site (site/)...');
  const { errors, filesChecked } = validateSite(defaultSiteDir);

  if (errors.length > 0) {
    console.error(`❌ Public site validation failed with ${errors.length} error(s):`);
    for (const error of errors) {
      console.error('  ' + error);
    }
    process.exit(1);
  }

  console.log(`✅ Public site is valid! Verified ${filesChecked} file(s) in site/.`);
}

const isDirectExecution = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectExecution) {
  runSiteValidation();
}
