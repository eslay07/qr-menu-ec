import assert from 'node:assert/strict';
import test from 'node:test';
import { inflateRawSync } from 'node:zlib';
import { Script } from 'node:vm';
import { Catalog, demoCatalog, normalizeSettings } from '../lib/contracts';
import { OFFLINE_QR_MAX_BYTES, emojiFor, offlineHybridMenu, offlineTextMenu } from '../lib/offline-menu';
import { offlineServiceWorker, offlineViewerHtml, offlineViewerResponse, offlineViewerScript } from '../lib/offline-viewer';

const fragment = (url: string) => {
  const value = url.split('#1')[1].replace(/-/g, '+').replace(/_/g, '/');
  return JSON.parse(new TextDecoder().decode(inflateRawSync(Buffer.from(value, 'base64'))));
};

function bigCatalog(count: number): Catalog {
  return Catalog.parse({
    ...demoCatalog,
    name: 'Restaurante Grande',
    categories: [{ id: 'a', name: 'Platos fuertes' }, { id: 'b', name: 'Bebidas' }, { id: 'c', name: 'Postres' }],
    dishes: Array.from({ length: count }, (_, index) => ({
      id: `d${index}`, name: `Plato especial número ${index}`, description: 'Preparado al momento con ingredientes frescos de temporada y salsa de la casa.',
      categoryId: ['a', 'b', 'c'][index % 3], priceCents: 450 + index, available: true, image: '', modifierGroups: [],
    })),
    promotions: [],
  });
}

void test('emoji pictograms come from dish names without false partial matches', () => {
  assert.equal(emojiFor('Pizza margarita'), '🍕');
  assert.equal(emojiFor('Batido de fresa'), '🥤');
  assert.equal(emojiFor('Seco de res'), '🥩');
  assert.equal(emojiFor('Café pasado'), '☕');
  assert.equal(emojiFor('Ceviche de camarón'), '🦐');
  assert.equal(emojiFor('Filete especial'), '🍽️');
});

void test('hybrid QR carries the whole published menu in the URL fragment', async () => {
  const result = await offlineHybridMenu(demoCatalog, 'https://mesa.example', { descriptions: true });
  assert.ok(result);
  assert.ok(result.payload.startsWith('https://mesa.example/o/#1'));
  assert.ok(result.bytes <= OFFLINE_QR_MAX_BYTES);
  const data = fragment(result.payload);
  assert.equal(data[0], 1);
  assert.equal(data[1], demoCatalog.name);
  assert.match(data[3], /^[0-9a-f]{30}$/);
  const dishes = data[5].flatMap((category: [string, unknown[]]) => category[1]);
  assert.equal(dishes.length, demoCatalog.dishes.filter((dish) => dish.available).length);
});

void test('large menus are trimmed fairly to fit a scannable QR', async () => {
  const catalog = bigCatalog(150);
  const hybrid = await offlineHybridMenu(catalog, 'https://x.test', { descriptions: true });
  assert.ok(hybrid && hybrid.bytes <= OFFLINE_QR_MAX_BYTES, 'compression keeps the hybrid QR within budget');
  const trimmed = await offlineTextMenu(catalog, { descriptions: true });
  assert.ok(trimmed);
  assert.ok(trimmed.bytes <= OFFLINE_QR_MAX_BYTES, `${trimmed.bytes} bytes`);
  assert.ok(trimmed.included < trimmed.total && trimmed.included > 10);
  assert.equal(trimmed.descriptions, false, 'descriptions are dropped before dishes');
  const text = await offlineTextMenu(catalog, { descriptions: true });
  for (const category of ['PLATOS FUERTES', 'BEBIDAS', 'POSTRES']) assert.match(text!.payload, new RegExp(category));
});

void test('unavailable dishes are hidden and empty menus produce no code', async () => {
  const empty = Catalog.parse({ ...demoCatalog, dishes: demoCatalog.dishes.map((dish) => ({ ...dish, available: false })), promotions: [] });
  assert.equal(await offlineTextMenu(empty, { descriptions: true }), null);
  assert.equal(await offlineHybridMenu(empty, 'https://x.test', { descriptions: true }), null);
});

void test('settings keep backwards compatibility and reject unknown modes', () => {
  assert.equal(normalizeSettings({ webUrl: '', ordersEnabled: false }).offlineQr, 'off');
  assert.equal(normalizeSettings({ offlineQr: 'hybrid' }).offlineQr, 'hybrid');
  assert.equal(normalizeSettings({ offlineQr: 'router' }).offlineQr, 'off');
});

void test('viewer is static, CSP-safe and cacheable offline', async () => {
  assert.doesNotThrow(() => new Script(offlineViewerScript));
  assert.doesNotThrow(() => new Script(offlineServiceWorker));
  assert.doesNotMatch(offlineViewerHtml, /<script>(?!<)/, 'no inline script');
  assert.doesNotMatch(offlineViewerScript, /innerHTML|eval\(/);
  const page = offlineViewerResponse('/o/')!;
  assert.equal(page.status, 200);
  assert.match(page.headers.get('Content-Type')!, /text\/html/);
  assert.equal(offlineViewerResponse('/o')!.status, 308);
  assert.equal(offlineViewerResponse('/o/sw.js')!.headers.get('Cache-Control'), 'no-cache');
  assert.equal(offlineViewerResponse('/o/other'), null);
});
