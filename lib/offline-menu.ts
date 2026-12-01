import { catalogTheme, type Catalog } from './contracts';

/*
 * "QR sin internet": the published menu travels inside the QR itself.
 *
 *  - hybrid: an HTTPS link whose #fragment carries the compressed menu. The
 *    fragment is never sent to any server, no database lookup happens, and
 *    the tiny viewer (/o/) is cached by a service worker after the first
 *    visit, so later scans open with zero connectivity.
 *  - text:   the menu as plain UTF-8 text with emoji. Any camera shows it
 *    without data, Wi-Fi, router or local server.
 *
 * QR codes hold at most ~2.9 KB, so photos never fit. Dishes get emoji
 * pictograms (chosen from their names) and the restaurant's own colors.
 */

export const OFFLINE_QR_MAX_BYTES = 2200; // version ≤ 36 at level L: scannable at 9 cm
export const OFFLINE_FORMAT = 1;

// Keyword → emoji. Shared by the server (text QR) and the offline viewer.
// Order matters: the first match wins. Patterns run on lowercase ASCII text
// and must start at a word boundary ("res" matches "res", never "fresa").
export const EMOJI_RULES: ReadonlyArray<readonly [string, string]> = [
  ['pizza', '🍕'], ['hamburg|burger', '🍔'], ['hot ?dog|perro caliente|salchipapa', '🌭'],
  ['taco|burrito|quesadilla|nacho', '🌮'], ['sushi|maki|roll', '🍣'], ['ramen|sopa|caldo|locro|consome|crema de|sancocho', '🍜'],
  ['encebollado|ceviche|camaron|marisc|pescado|encocado|corvina|tilapia|langost|concha|cangrejo|pulpo|calamar', '🦐'],
  ['pollo|alitas|alas|nugget|broaster|pechuga', '🍗'], ['cerdo|chancho|hornado|fritada|costilla|tocino|chuleta', '🥓'],
  ['carne|lomo|res|churrasco|asado|parrill|steak|bife|seco', '🥩'], ['huevo|tortilla|omelet', '🍳'],
  ['arroz|chaulafan|paella|risotto|menestra', '🍚'], ['pasta|espagueti|spaghetti|tallarin|lasagna|lasana|fetuccin|raviol', '🍝'],
  ['ensalada|vegetal|vegan|vegetarian', '🥗'], ['sanduche|sandwich|sanduch|sub|club', '🥪'], ['empanada|bolon|humita|tamal|quimbolito|tigrillo', '🫓'],
  ['papa|fries|frita|llapingacho', '🍟'], ['pan|tostada|croissant|desayuno', '🥐'], ['queso', '🧀'],
  ['cafe|capuchino|cappuccino|espresso|latte|moca|mocca', '☕'], ['te\\b|aromatica|infusion|chai', '🍵'],
  ['cerveza|beer|chela', '🍺'], ['vino|wine|sangria', '🍷'], ['coctel|cocktail|mojito|margarita|pina colada|michelada|trago', '🍹'],
  ['batido|milkshake|smoothie|malteada|yogur', '🥤'], ['jugo|zumo|limonada|naranjada|juice', '🧃'],
  ['agua|soda|cola|gaseosa|refresco|bebida', '🥤'],
  ['helado|ice cream|sundae', '🍨'], ['pastel|torta|cake|tres leches|cheesecake|postre|brownie|dulce', '🍰'],
  ['galleta|cookie', '🍪'], ['chocolate', '🍫'], ['fruta|frutilla|fresa|banana|platano|mango', '🍓'],
];
export const DEFAULT_DISH_EMOJI = '🍽️';

export function plain(text: string) {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}
export function emojiFor(...texts: string[]) {
  for (const text of texts) {
    const value = plain(text);
    for (const [pattern, emoji] of EMOJI_RULES) if (new RegExp(`\\b(?:${pattern})`).test(value)) return emoji;
  }
  return DEFAULT_DISH_EMOJI;
}

type Options = { descriptions: boolean };
export type OfflineResult = { payload: string; bytes: number; included: number; total: number; descriptions: boolean };

const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;
const bytesOf = (text: string) => new TextEncoder().encode(text).length;
const cut = (text: string, max: number) => {
  const value = text.replace(/\s+/g, ' ').trim();
  return value.length > max ? value.slice(0, max - 1).trimEnd() + '…' : value;
};

function sections(catalog: Catalog) {
  return catalog.categories
    .map((category) => ({ category, dishes: catalog.dishes.filter((dish) => dish.categoryId === category.id && dish.available) }))
    .filter((section) => section.dishes.length);
}

/** Keep the first `limit` dishes, spread round-robin so every category keeps its best items. */
function limited(catalog: Catalog, limit: number) {
  const all = sections(catalog);
  const keep = new Set<string>();
  for (let round = 0; keep.size < limit; round++) {
    let added = false;
    for (const section of all) {
      const dish = section.dishes[round];
      if (dish && keep.size < limit) { keep.add(dish.id); added = true; }
    }
    if (!added) break;
  }
  return all.map((section) => ({ ...section, dishes: section.dishes.filter((dish) => keep.has(dish.id)) })).filter((section) => section.dishes.length);
}

/** Fit the menu into the QR: full → no descriptions → fewer dishes. */
async function fit(catalog: Catalog, options: Options, encode: (catalog: Catalog, list: ReturnType<typeof limited>, descriptions: boolean) => Promise<string> | string): Promise<OfflineResult | null> {
  const total = sections(catalog).reduce((sum, section) => sum + section.dishes.length, 0);
  if (!total) return null;
  for (const descriptions of options.descriptions ? [true, false] : [false]) {
    let low = 1, high = total, best: OfflineResult | null = null;
    while (low <= high) {
      const middle = Math.floor((low + high) / 2);
      const payload = await encode(catalog, limited(catalog, middle), descriptions);
      const bytes = bytesOf(payload);
      if (bytes <= OFFLINE_QR_MAX_BYTES) { best = { payload, bytes, included: middle, total, descriptions }; low = middle + 1; }
      else high = middle - 1;
    }
    // Prefer descriptions only when they do not cost any dish.
    if (best && (best.included === total || !descriptions)) return best;
  }
  return null;
}

// ---------- text QR ----------
function textMenu(catalog: Catalog, list: ReturnType<typeof limited>, descriptions: boolean) {
  const lines = [`🍽️ ${catalog.name.toUpperCase()}`];
  if (catalog.tagline.trim()) lines.push(cut(catalog.tagline, 80));
  for (const { category, dishes } of list) {
    lines.push('', `${emojiFor(category.name, ...dishes.map((dish) => dish.name))} ${category.name.toUpperCase()}`);
    for (const dish of dishes) {
      lines.push(`${emojiFor(dish.name, category.name)} ${dish.name} · ${money(dish.priceCents)}`);
      if (descriptions && dish.description.trim()) lines.push(`   ${cut(dish.description, 70)}`);
    }
  }
  const contact = catalog.contact;
  if (contact?.whatsapp || contact?.phone || contact?.address) lines.push('');
  if (contact?.whatsapp) lines.push(`💬 WhatsApp ${contact.whatsapp}`);
  else if (contact?.phone) lines.push(`📞 ${contact.phone}`);
  if (contact?.address) lines.push(`📍 ${cut(contact.address, 80)}`);
  lines.push('', 'Precios en USD · Carta sin internet');
  return lines.join('\n');
}
export function offlineTextMenu(catalog: Catalog, options: Options) {
  return fit(catalog, options, textMenu);
}

// ---------- hybrid QR (link + data in #fragment) ----------
function base64url(bytes: Uint8Array) {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function deflate(text: string) {
  const stream = new Blob([new TextEncoder().encode(text)]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
/** Compact positional JSON. The viewer in lib/offline-viewer.ts reads the same layout. */
export function compactMenu(catalog: Catalog, list: ReturnType<typeof limited>, descriptions: boolean) {
  const theme = catalogTheme(catalog);
  const hex = (value: string) => value.slice(1).toLowerCase();
  const contact = catalog.contact;
  return JSON.stringify([
    OFFLINE_FORMAT,
    catalog.name,
    cut(catalog.tagline, 90),
    [theme.background, theme.surface, theme.text, theme.accent, theme.action].map(hex).join(''),
    [contact?.whatsapp || '', contact?.phone || '', cut(contact?.address || '', 90)],
    list.map(({ category, dishes }) => [category.name, dishes.map((dish) => (descriptions && dish.description.trim() ? [dish.name, dish.priceCents, cut(dish.description, 80)] : [dish.name, dish.priceCents]))]),
  ]);
}
export function offlineHybridMenu(catalog: Catalog, origin: string, options: Options) {
  const prefix = `${origin.replace(/\/$/, '')}/o/#1`;
  return fit(catalog, options, async (value, list, descriptions) => prefix + base64url(await deflate(compactMenu(value, list, descriptions))));
}
