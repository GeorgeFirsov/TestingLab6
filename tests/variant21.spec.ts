import { test, expect } from '@playwright/test';
import { ShopApi, assertState, lampName, bagName, type Product, type Order } from './api';
import { ShopUi } from './ui';

let api: ShopApi, ui: ShopUi, products: Product[], lamp: Product, bag: Product;

test.beforeEach(async ({ request, page }, testInfo) => {
  // Многошаговые сценарии: несколько независимых assertions могут ожидать
  // по 5 секунд каждый при дефекте. Увеличен общий лимит, но не retries.
  if (/^T0[3-6]/.test(testInfo.title)) test.setTimeout(90_000);
  api = new ShopApi(request);
  ui = new ShopUi(page);
  await api.loginAndReset(); // каждый тест независимо, данные ЛР4 должны быть сохранены заранее
  if (!testInfo.title.startsWith('T01')) {
    products = await api.products();
    lamp = products.find(p => p.name === lampName)!;
    bag = products.find(p => p.name === bagName)!;
    expect(lamp).toBeDefined(); expect(bag).toBeDefined();
    expect(lamp.price).toBe(100000); expect(bag.price).toBe(200000);
    expect(lamp.stock).toBeGreaterThanOrEqual(2); expect(bag.stock).toBeGreaterThanOrEqual(1);
  }
});
// Состояние после теста не сбрасываем: сначала сохраняется диагностика Playwright.
// Следующий beforeEach самостоятельно восстанавливает исходные данные.

test('T01 — TC-01 — вход, ФИО и группа, выход', async () => {
  await ui.login();
  await ui.logout();
});

test('T02 — TC-02 — лампа и рюкзак в разных категориях, равенство цен', async () => {
  const electronics = products.filter(p => p.category_id === 'electronics');
  const accessories = products.filter(p => p.category_id === 'accessories');
  expect(electronics.map(p => p.id)).toContain(lamp.id);
  expect(accessories.map(p => p.id)).toContain(bag.id);
  await ui.login(); await ui.catalog();
  await ui.category('electronics'); await ui.assertCatalog(electronics);
  await ui.category('accessories'); await ui.assertCatalog(accessories);
  expect(2 * lamp.price).toBe(bag.price + 1);
});

test('T03 — TC-03 — удаление рюкзака меняет доставку', async () => {
  await ui.login();
  await ui.add(bag, 1); await ui.cart();
  await ui.assertLines([{ product: bag, quantity: 1 }], true);
  await ui.add(lamp, 2); await ui.cart();
  await ui.assertLines([{ product: bag, quantity: 1 }, { product: lamp, quantity: 2 }], true);
  await ui.remove(bag);
  const expected = [{ product: lamp, quantity: 2 }];
  await ui.assertLines(expected, true);
  await ui.page.reload(); await expect(ui.page.getByRole('heading', { name: 'Корзина', exact: true })).toBeVisible(); await ui.assertLines(expected, true);
  assertState(await api.cart(), expected, true);
});

test('T04 — TC-04 — нулевое количество отклоняется без изменения корзины', async ({}, testInfo) => {
  await api.add(lamp, 2);
  const expected = [{ product: lamp, quantity: 2 }];
  assertState(await api.cart(), expected);
  await ui.login(); await ui.cart(); await ui.assertLines(expected, true);
  const outcome = await ui.rejectZero(lamp);
  await testInfo.attach('Тип отказа', { body: outcome, contentType: 'text/plain' });
  await ui.page.reload(); await expect(ui.page.getByRole('heading', { name: 'Корзина', exact: true })).toBeVisible(); await ui.assertLines(expected, true);
  assertState(await api.cart(), expected);
  expect(await api.orders()).toEqual([]);
});

test('T05 — TC-05 — сквозная покупка двух ламп без промокода', async () => {
  await ui.login(); await ui.add(lamp, 2); await ui.cart();
  const expected = [{ product: lamp, quantity: 2 }];
  await ui.assertLines(expected, true);
  const id = await ui.checkout();
  await ui.assertLines(expected, false);
  await ui.cart();
  await expect.soft(ui.page.getByText('В корзине пока пусто', { exact: true })).toBeVisible();
  await expect.soft(ui.rows()).toHaveCount(0);
  expect((await api.cart()).items).toEqual([]);
  assertState(await api.order(id), expected);
});

test('T06 — TC-06 — два разных заказа с одинаковой суммой находятся по ID', async ({}, testInfo) => {
  const first = [{ product: lamp, quantity: 2 }];
  const second = [{ product: bag, quantity: 1 }];
  let firstId = '';
  let secondId = '';
  let before: Order | undefined;

  await test.step('Первый заказ: две лампы, ожидаемый итог 230000 копеек', async () => {
    await api.add(lamp, 2);
    assertState(await api.cart(), first);
    firstId = await api.createOrder(); // отдельное создание покупки из T05
    before = await api.order(firstId);
    await testInfo.attach('Первый заказ до второй покупки', { body: JSON.stringify(before, null, 2), contentType: 'application/json' });
    assertState(before, first, true);
    console.log('[T06] Первый заказ: p02 × 2; ожидаемый итог 230000 копеек.');
  });

  await test.step('Второй заказ: один рюкзак, ожидаемый итог 230000 копеек', async () => {
    await ui.login();
    await ui.add(bag, 1);
    await ui.cart();
    await ui.assertLines(second, true);
    secondId = await ui.checkout();
    expect.soft(secondId, 'Разные покупки должны иметь разные ID').not.toBe(firstId);
    console.log('[T06] Второй заказ: p03 × 1; ожидаемый итог 230000 копеек.');
  });

  if (!before) throw new Error('Первый заказ не был прочитан до второй покупки');
  const firstSnapshot = before;

  await test.step('Сравнить суммы, составы и идентификаторы двух заказов', async () => {
    // Даже при коллизии ID проверяем доступную историю и сохранённые данные.
    const orders = await api.orders();
    await testInfo.attach('История после второй покупки', { body: JSON.stringify(orders, null, 2), contentType: 'application/json' });
    expect.soft(orders).toHaveLength(2);
    expect.soft(orders.map(o => o.id).sort()).toEqual([firstId, secondId].sort());
    expect.soft(new Set(orders.map(o => o.id)).size, 'Уникальные ID заказов в истории').toBe(2);
    await ui.history();
    await expect.soft(ui.page.locator('a.order-row')).toHaveCount(2);
    for (const id of new Set([firstId, secondId])) {
      await expect.soft(ui.orderLink(id), `Одна строка истории для ID ${id}`).toHaveCount(1);
      if (await ui.orderLink(id).count() === 1) await ui.assertHistoryTotal(id, 230000);
    }
    if (firstId !== secondId) {
      if (await ui.orderLink(firstId).count() === 1) {
        await ui.openOrder(firstId);
        await ui.assertLines(first, false);
      }
      await ui.history();
      if (await ui.orderLink(secondId).count() === 1) {
        await ui.openOrder(secondId);
        await ui.assertLines(second, false);
      }
    } else {
      await testInfo.attach('Блокирующий шаг', { body: 'Одинаковый ID: невозможно независимо найти обе покупки по идентификаторам. Проверяем доступный заказ и сохранённое состояние через API.', contentType: 'text/plain' });
      if (await ui.orderLink(secondId).count() === 1) {
        await ui.openOrder(secondId);
        await ui.assertLines(second, false);
      }
    }
    const after = await api.order(firstId);
    await testInfo.attach('Чтение первого ID после второй покупки', { body: JSON.stringify(after, null, 2), contentType: 'application/json' });
    expect.soft(after, 'Первый заказ не должен изменяться').toEqual(firstSnapshot);
    assertState(after, first, true);
    const secondActual = await api.order(secondId);
    assertState(secondActual, second, true);
    console.log(`[T06] Проверка идентификаторов: firstId===secondId: ${firstId === secondId}; суммы ожидаемых заказов: 230000 и 230000 копеек; составы: p02 × 2 / p03 × 1.`);
  });
});
