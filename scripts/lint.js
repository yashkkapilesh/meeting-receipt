#!/usr/bin/env node
// Zero-dependency lint: syntax check every JS file plus a few project rules.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const skip = new Set(['node_modules', '.git', 'examples']);
/** @type {string[]} */
const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (skip.has(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (p.endsWith('.js')) files.push(p);
  }
})(root);

const problems = [];
const browserSafe = (rel) => rel.startsWith('src/') && !rel.startsWith('src/node/') || rel.startsWith('web/');
for (const f of files) {
  const rel = relative(root, f).split('\\').join('/');
  try {
    execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' });
  } catch (e) {
    problems.push(`${rel}: syntax error\n${/** @type {any} */ (e).stderr}`);
  }
  const src = readFileSync(f, 'utf8');
  src.split('\n').forEach((line, i) => {
    if (/[ \t]+$/.test(line)) problems.push(`${rel}:${i + 1}: trailing whitespace`);
    if (/\t/.test(line)) problems.push(`${rel}:${i + 1}: tab character`);
    if (/\bconsole\.log\(/.test(line) && !rel.startsWith('scripts/')) problems.push(`${rel}:${i + 1}: console.log (use the io helpers)`);
    if (/\beval\(|new Function\(/.test(line) && !rel.startsWith('test/') && !rel.startsWith('scripts/lint')) problems.push(`${rel}:${i + 1}: dynamic code evaluation`);
  });
  if (browserSafe(rel)) {
    if (/from ['"]node:/.test(src)) problems.push(`${rel}: browser-safe module imports a node: builtin`);
    if (/\binnerHTML\b|\bouterHTML\b|insertAdjacentHTML|document\.write/.test(src)) problems.push(`${rel}: HTML-string DOM sink`);
  }
}

if (problems.length) {
  process.stderr.write(`${problems.join('\n')}\n\nlint: ${problems.length} problem(s)\n`);
  process.exit(1);
}
process.stdout.write(`lint: ${files.length} files OK\n`);
