import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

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

export function load(url, context, nextLoad) {
  const cleanUrl = url.split('?')[0];
  if (
    url.startsWith('file://') &&
    !url.includes('/node_modules/') &&
    /\.(ts|tsx|mts)$/.test(cleanUrl)
  ) {
    const filePath = fileURLToPath(cleanUrl);
    const source = fs.readFileSync(filePath, 'utf-8');
    const { outputText } = ts.transpileModule(source, {
      fileName: filePath,
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
    });
    return { format: 'module', shortCircuit: true, source: outputText };
  }
  return nextLoad(url, context);
}
