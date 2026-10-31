/**
 * Política del catálogo oct-2026 para auditoría / transforms de la Wiki.
 *
 * Canon: [[Catalogo de Servicios TuBroki]] + [[Mapa de Nombres de Servicios]].
 * - No reescribir a ciegas PACK→nombres canónicos en planes tech, retirados ni el propio Catálogo.
 * - Sí auditar ofertas operativas/marketing con precios viejos ($279 / $429 / $589).
 */

/** Carpetas/títulos donde un bulk replace de ofertas está prohibido. */
export const SKIP_BULK_TRANSFORM = [
  /_retirados/i,
  /03-tecnologia/i,
  /documentacion/i,
  /arquitectura/i,
  /gap-analysis/i,
  /crm-demo/i,
  /migraci[oó]n/i,
  /\bfase[s]?\b/i,
  /\bops-/i,
  /gestion-/i,
  /\bseo-/i,
  /capas-tecnicas/i,
  /\bdatabase\b/i,
  /\bbackend\b/i,
  /\btests?\b/i,
  /despliegue/i,
  /docs-impact/i,
  /review-usuario/i,
  /integracion-/i,
  /agregar-/i,
  /\bordenes\b/i,
  /\bplans?\b/i,
  /experimento/i,
  /lean-canvas/i,
  /modelo-de-negocio/i,
  /journeys-abr/i,
  /02-base-de-datos/i,
  /flujo-publicacion-inmueble/i,
  /ops-catalogo-admin/i,
  /^Ideas\//i,
  /\bidea-/i,
  /reuniones\//i,
  /^Reunion-/i,
  // Nota: contexto compradores (journey/pricing/upsells) SÍ se audita:
  // Compra Segura debe aparecer solo como retirado/histórico.
];

/** Fuentes canónicas: PACK/$279 pueden aparecer en tablas de retirados/aliases. */
export const CANON_SOURCES = [
  /^Catalogo de Servicios TuBroki$/i,
  /^Mapa de Nombres de Servicios$/i,
  /^ARRIENDOS-CATALOGO/i,
  /^VENTA-CATALOGO/i,
  /^COMPRADORES-CATALOGO/i,
];

/** Contexto alrededor de un hit que lo hace intencional (no oferta vigente). */
export const INTENTIONAL_CTX =
  /retirad|reemplaz|unificad|aliases?|nunca precios|precios viejos|pasó de|histórico|historico|ex pack|legacy|no ofrecer|catálogo oct|catalogo oct|antes se llamaba|anti-patr[oó]n|no uses|no digas|corrigieron|→ reemplaz|→ unificad|_retirados|compra segura|precio entonces|qué usar hoy|cubierto por|dentro de todo para comprar|propuesta abril|solo referencia|mapa: propuesta|paquetes propuestos entonces/i;

export const OFFER_MARKERS =
  /\$279\.000|\$429\.000|\$589\.000|\bPACK\s*[123]\b|\bPack\s*[123]\b|Vende a tu Ritmo|La Combi Completa/gi;

/** Daño típico de un replace agresivo PACK→Publica gratis. */
export const MANGLED_PUBLICA_GRATIS = /Publica gratis\s*\/\s*[123]/gi;

export function pathOf(parentTitle, title) {
  return `${parentTitle || ''}/${title || ''}`;
}

export function isSkipBulkTransform(parentTitle, title) {
  const p = pathOf(parentTitle, title);
  return SKIP_BULK_TRANSFORM.some((re) => re.test(p) || re.test(title || ''));
}

export function isCanonSource(title) {
  return CANON_SOURCES.some((re) => re.test(title || ''));
}

/** True si el snippet (contexto local) justifica el marcador viejo. */
export function isIntentionalContext(snippet) {
  return INTENTIONAL_CTX.test(snippet || '');
}

/**
 * Restaura aliases PACK rotos por replace agresivo.
 * Seguro en cualquier página (incluido tech): no cambia precios de oferta.
 */
export function fixMangledPackAliases(content) {
  let out = content;
  out = out.replace(/ex Publica gratis\s*\/\s*2\s*\/\s*3/gi, 'ex PACK 1/2/3');
  out = out.replace(/Publica gratis\s*\/\s*2\s*\/\s*3/gi, 'PACK 1/2/3');
  out = out.replace(/Publica gratis\s*\/\s*2(?!\s*\/\s*3)/gi, 'PACK 1/2');
  out = out.replace(/Publica gratis\s*\/\s*1/gi, 'PACK 1');
  out = out.replace(/\| Publica gratis — Publicación \| \$279\.000 \|/g, '| PACK 1 — Publicación | $279.000 |');
  out = out.replace(/\| Publica gratis - Publicación \| \$279\.000 \|/g, '| PACK 1 — Publicación | $279.000 |');
  return out;
}

export const PREPUBLISH_CHECKLIST = [
  'Catálogo y Mapa de Nombres existen y tienen $499.000 / $629.000',
  'Cero mangling «Publica gratis/1|2|3» (debe decir PACK)',
  'Cero ofertas ops/mktg con $279 / $429 / $589 o PACK como precio vigente',
  'Páginas ops clave (Paso 1, WA Entrada, FAQs) con banner Catálogo oct-2026',
  'No correr replace bulk sobre planes tech / _retirados / Catálogo',
];
