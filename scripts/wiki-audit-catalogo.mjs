/**
 * Auditoría / checklist pre-publish del catálogo en la Wiki (Supabase).
 *
 *   npm run audit:wiki-catalogo
 *   node scripts/wiki-audit-catalogo.mjs
 *   node scripts/wiki-audit-catalogo.mjs --json
 *
 * Exit 0 = OK. Exit 1 = fallos duros (oferta vieja o mangling).
 * Usa DIRECT_URL de .env.local. No escribe en la DB.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  PREPUBLISH_CHECKLIST,
  OFFER_MARKERS,
  MANGLED_PUBLICA_GRATIS,
  isSkipBulkTransform,
  isCanonSource,
  isIntentionalContext,
  pathOf,
} from './lib/wiki-catalogo-policy.mjs';

const RAIZ = path.resolve(import.meta.dirname, '..');
const JSON_OUT = process.argv.includes('--json');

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
const sql = q(getPrisma());

const OPS_SPOT = [
  'Paso 1 - Llamada Inicial',
  'WhatsApp Entrada',
  'FAQs Comerciales',
  'Guia asesoria inicial',
];

function collectMarkers(content, re) {
  const out = [];
  const r = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
  let m;
  while ((m = r.exec(content))) {
    out.push({
      hit: m[0],
      snip: content.slice(Math.max(0, m.index - 120), m.index + m[0].length + 80).replace(/\s+/g, ' '),
    });
  }
  return out;
}

const report = {
  checklist: PREPUBLISH_CHECKLIST,
  canon: {},
  mangled: [],
  hardOffers: [],
  softSkipped: 0,
  opsSpot: {},
  ok: true,
};

try {
  for (const title of [
    'Catalogo de Servicios TuBroki',
    'Mapa de Nombres de Servicios',
  ]) {
    const [row] = await sql`
      select v.content from wiki.pages p
      join wiki.page_versions v on v.id = p.current_version_id
      where p.deleted_at is null and p.title = ${title}
      limit 1`;
    report.canon[title] = row
      ? {
          exists: true,
          has499: /\$499\.000/.test(row.content),
          has629: /\$629\.000/.test(row.content),
        }
      : { exists: false, has499: false, has629: false };
    if (!row || !report.canon[title].has499 || !report.canon[title].has629) {
      report.ok = false;
    }
  }

  // Solo páginas con marcadores — evita traer ~1k contenidos.
  const pages = await sql`
    select p.title, coalesce(parent.title, '') as parent_title, v.content
    from wiki.pages p
    join wiki.page_versions v on v.id = p.current_version_id
    left join wiki.pages parent on parent.id = p.parent_id
    where p.deleted_at is null and p.kind = 'page'
      and (
        v.content ~ '\\$279\\.000'
        or v.content ~ '\\$429\\.000'
        or v.content ~ '\\$589\\.000'
        or v.content ~* '\\yPACK\\s*[123]\\y'
        or v.content ~* 'Vende a tu Ritmo|La Combi Completa'
        or v.content ~* 'Publica gratis\\s*/\\s*[123]'
        or v.content ~* 'ex Publica gratis'
      )`;

  for (const page of pages) {
    const p = pathOf(page.parent_title, page.title);

    for (const hit of collectMarkers(page.content, MANGLED_PUBLICA_GRATIS)) {
      report.mangled.push({ path: p, ...hit });
      report.ok = false;
    }

    // Canon, tech, Ideas, reuniones, experimentos: solo mangling es fallo duro.
    if (isCanonSource(page.title) || isSkipBulkTransform(page.parent_title, page.title)) {
      continue;
    }

    for (const hit of collectMarkers(page.content, OFFER_MARKERS)) {
      if (isIntentionalContext(hit.snip)) {
        report.softSkipped++;
        continue;
      }
      report.hardOffers.push({ path: p, ...hit });
      report.ok = false;
      break;
    }
  }

  for (const title of OPS_SPOT) {
    const [row] = await sql`
      select v.content from wiki.pages p
      join wiki.page_versions v on v.id = p.current_version_id
      where p.deleted_at is null and p.title = ${title}
      limit 1`;
    report.opsSpot[title] = row
      ? {
          exists: true,
          banner: /Catálogo oct-2026|Catalogo oct-2026/i.test(row.content),
          has499: /\$499\.000/.test(row.content),
          has279: /\$279\.000/.test(row.content),
          has589: /\$589\.000/.test(row.content),
        }
      : { exists: false };
    if (
      !row ||
      !report.opsSpot[title].banner ||
      !report.opsSpot[title].has499 ||
      report.opsSpot[title].has279 ||
      report.opsSpot[title].has589
    ) {
      report.ok = false;
    }
  }
} finally {
  await cerrarPrisma();
}

if (JSON_OUT) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log('Wiki catálogo — checklist pre-publish\n');
  for (const item of PREPUBLISH_CHECKLIST) console.log(`  [ ] ${item}`);
  console.log('\n— Resultados —\n');

  for (const [title, c] of Object.entries(report.canon)) {
    const mark = c.exists && c.has499 && c.has629 ? 'OK' : 'FALLA';
    console.log(`  ${mark}  Canon ${title} (exists=${c.exists} $499=${c.has499} $629=${c.has629})`);
  }

  console.log(
    `  ${report.mangled.length ? 'FALLA' : 'OK'}  Mangling Publica gratis/N: ${report.mangled.length}`,
  );
  for (const m of report.mangled.slice(0, 15)) {
    console.log(`         - ${m.path}: …${m.snip.slice(0, 100)}…`);
  }

  console.log(
    `  ${report.hardOffers.length ? 'FALLA' : 'OK'}  Ofertas ops/mktg con precio viejo: ${report.hardOffers.length} (soft/intencional: ${report.softSkipped})`,
  );
  for (const m of report.hardOffers.slice(0, 20)) {
    console.log(`         - ${m.path} [${m.hit}]: …${m.snip.slice(0, 100)}…`);
  }

  for (const [title, s] of Object.entries(report.opsSpot)) {
    const mark =
      s.exists && s.banner && s.has499 && !s.has279 && !s.has589 ? 'OK' : 'FALLA';
    console.log(
      `  ${mark}  Ops «${title}» banner=${s.banner} $499=${s.has499} $279=${s.has279}`,
    );
  }

  console.log(
    `\n${report.ok ? 'PASS — listo para publish de copy de catálogo.' : 'FAIL — corregir antes de publicar.'}`,
  );
  console.log('Fix mangling: npm run fix:wiki-catalogo-mangling');
}

process.exit(report.ok ? 0 : 1);
