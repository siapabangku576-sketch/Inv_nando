// Build clean public static bundle into ./dist for Cloudflare Workers Assets
// Ensures .env, server.mjs, tests/, and supabase/ SQL files are NEVER published.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');

fs.rmSync(distDir, { recursive: true, force: true });
fs.mkdirSync(distDir, { recursive: true });

function copySafe(srcRel, destRel = srcRel) {
  const src = path.join(rootDir, srcRel);
  const dest = path.join(distDir, destRel);
  if (!fs.existsSync(src)) return;
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      if (entry.startsWith('.')) continue;
      copySafe(path.join(srcRel, entry), path.join(destRel, entry));
    }
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

copySafe('index.html');
copySafe('assets');
copySafe('src');
// NOTE: supabase/*.sql is intentionally NOT copied to ./dist so database schemas are never publicly exposed!

console.log('Cloudflare static bundle ready at ./dist (index.html, assets/, src/)');
