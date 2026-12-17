import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const TS_EXTENSIONS = ['.ts', '.tsx', '.mts', '.mjs', '.js'];

function resolveRelativeCandidate(parentURL, specifier) {
  if (!parentURL?.startsWith('file://')) return null;
  const parentDir = path.dirname(fileURLToPath(parentURL));
  const cleanSpecifier = specifier.split('?')[0];
  const basePath = path.resolve(parentDir, cleanSpecifier);

  const candidates = [basePath];
  if (cleanSpecifier.endsWith('.js')) {
    const stem = basePath.slice(0, -3);
    candidates.push(`${stem}.ts`, `${stem}.tsx`, `${stem}.mts`);
  } else if (!path.extname(cleanSpecifier)) {
    for (const ext of TS_EXTENSIONS) {
      candidates.push(`${basePath}${ext}`);
    }
    for (const ext of TS_EXTENSIONS) {
      candidates.push(path.join(basePath, `index${ext}`));
    }
  }

  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return pathToFileURL(candidate).href;
    }
  }
  return null;
}

export function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith('./') || specifier.startsWith('../')) {
    const resolvedUrl = resolveRelativeCandidate(context.parentURL, specifier);
    if (resolvedUrl) {
      return { url: resolvedUrl, shortCircuit: true };
    }
  }
  return nextResolve(specifier, context);
}
