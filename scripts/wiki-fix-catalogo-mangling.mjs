/**
 * Corrige mangling PACK→«Publica gratis/N» en la Wiki.
 * Seguro en tech/retirados/canon: solo restaura aliases, no cambia precios de oferta.
 *
 *   npm run fix:wiki-catalogo-mangling
 *   node scripts/wiki-fix-catalogo-mangling.mjs --dry-run
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { fixMangledPackAliases, pathOf } from './lib/wiki-catalogo-policy.mjs';

const RAIZ = path.resolve(import.meta.dirname, '..');
const DRY = process.argv.includes('--dry-run');

function cargarEnv() {
  const f = path.join(RAIZ, '.env.local');
  if (!fs.existsSync(f)) return;
  for (const linea of fs.readFileSync(f, 'utf8').split('\n')) {
    const m = linea.match(/^([A-Z0-9_]+)=(.*)$/);
    if (!m) continue;
    let v = m[2].trim();
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1);
    }
    if (!process.env[m[1]]) process.env[m[1]] = v;
  }
}

cargarEnv();
process.env.DATABASE_URL = process.env.DIRECT_URL || process.env.DATABASE_URL;

const { getPrisma, cerrarPrisma, q } = await import(
  pathToFileURL(path.join(RAIZ, 'shared/prisma.js')).href
);
const { guardarVersion } = await import(
  pathToFileURL(path.join(RAIZ, 'apps/wiki/server/repositorio.js')).href
);
const sql = q(getPrisma());

const rows = await sql`
  select p.id, p.title, p.current_version_id, coalesce(parent.title, '') as parent_title, v.content
  from wiki.pages p
  join wiki.page_versions v on v.id = p.current_version_id
  left join wiki.pages parent on parent.id = p.parent_id
  where p.deleted_at is null and p.kind = 'page'
    and (
      v.content ~* 'Publica gratis\\s*/\\s*[123]'
      or v.content ~* 'ex Publica gratis'
      or v.content ~ 'Publica gratis — Publicación \\| \\$279'
      or v.content ~ 'Publica gratis - Publicación \\| \\$279'
    )`;

let updated = 0;
let skipped = 0;
const results = [];

for (const row of rows) {
  const next = fixMangledPackAliases(row.content);
  const p = pathOf(row.parent_title, row.title);
  if (next === row.content) {
    skipped++;
    results.push({ path: p, status: 'no_change' });
    continue;
  }
  if (DRY) {
    updated++;
    results.push({ path: p, status: 'would_update' });
    continue;
  }
  const res = await guardarVersion({
    pageId: row.id,
    baseVersionId: row.current_version_id,
    content: next,
    message: 'Fix: restaurar aliases PACK (mangling Publica gratis/N)',
    author: 'wiki-fix-catalogo-mangling',
    source: 'system',
  });
  if (res?.ok === false) {
    results.push({ path: p, status: res.code });
  } else {
    updated++;
    results.push({ path: p, status: 'updated' });
  }
}

await cerrarPrisma();

console.log(DRY ? 'Dry-run mangling fix' : 'Mangling fix');
console.log(JSON.stringify({ scanned: rows.length, updated, skipped, results }, null, 2));
process.exit(0);
