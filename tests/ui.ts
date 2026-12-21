import { expect, type Page } from '@playwright/test';
import { student, recipient, totals, type Product } from './api';

type Selection = { product: Product; quantity: number }[];
const currency = (cents: number) => new Intl.NumberFormat('ru-RU', {
  style: 'currency', currency: 'RUB', minimumFractionDigits: 2,
}).format(cents / 100);

export class ShopUi {
  constructor(readonly page: Page) {}
  get username() { return this.page.getByLabel('ФИО', { exact: true }); }
  get group() { return this.page.getByLabel('Группа', { exact: true }); }
  private nav(name: string) { return this.page.getByRole('navigation', { name: 'Основная навигация' }).getByRole('link', { name, exact: true }); }
  async login() {
    await this.page.goto('/');
    await this.username.fill(student.username);
    await this.group.fill(student.group);
    await this.page.getByRole('button', { name: 'Войти в магазин', exact: true }).click();
    await expect(this.page.locator('.identity strong')).toHaveText(student.username);
    await expect(this.page.locator('.identity span')).toHaveText(student.group);
  }
  async logout() {
    await this.page.getByRole('button', { name: 'Выйти', exact: true }).click();
    await expect(this.username).toBeVisible();
    await expect(this.group).toBeVisible();
    await expect(this.page.getByRole('button', { name: 'Войти в магазин', exact: true })).toBeVisible();
  }
  async catalog() { await this.nav('Каталог').click(); await expect(this.page.getByRole('heading', { name: 'Каталог', exact: true })).toBeVisible(); }
  async cart() { await this.nav('Корзина').click(); await expect(this.page.getByRole('heading', { name: 'Корзина', exact: true })).toBeVisible(); }
  async history() { await this.nav('Мои заказы').click(); await expect(this.page.getByRole('heading', { name: 'Мои заказы', exact: true })).toBeVisible(); }
  cards() { return this.page.locator('.product-card'); }
  card(p: Product) { return this.page.getByTestId(`product-${p.id}`); }
  async category(id: string) {
    await this.page.getByRole('combobox', { name: 'Категория', exact: true }).selectOption(id);
    await expect(this.page.getByRole('combobox', { name: 'Категория', exact: true })).toHaveValue(id);
  }
  async assertCatalog(expected: Product[]) {
    const ids = expected.map(p => `product-${p.id}`).sort();
    await expect.poll(async () => (await this.cards().evaluateAll(els => els.map(el => el.getAttribute('data-testid')))).sort()).toEqual(ids);
    for (const p of expected) {
      const card = this.card(p);
      await expect(card).toBeVisible();
      await expect(card.getByRole('link', { name: p.name, exact: true })).toHaveAttribute('href', `/products/${p.id}`);
      await expect(card.locator('.product-bottom strong')).toHaveText(currency(p.price));
    }
  }
  async add(p: Product, quantity: number) {
    await this.catalog();
    await this.card(p).getByRole('link', { name: p.name, exact: true }).click();
    await expect(this.page.getByRole('heading', { name: p.name, exact: true })).toBeVisible();
    await this.page.getByRole('spinbutton', { name: 'Количество', exact: true }).fill(String(quantity));
    const response = this.page.waitForResponse(r => new URL(r.url()).pathname === '/api/v1/cart/items' && r.request().method() === 'POST');
    await this.page.getByRole('button', { name: 'Добавить в корзину', exact: true }).click();
    expect((await response).status()).toBe(200);
    await expect(this.page.locator('.message.notice')).toContainText(`${p.name} — добавлено в корзину`);
  }
  rows() { return this.page.locator('.cart-item'); }
  row(p: Product) { return this.page.getByTestId(`cart-item-${p.id}`); }
  private sum(label: string) {
    return this.page.locator('.totals > div').filter({ has: this.page.getByText(label, { exact: true }).and(this.page.locator('dt')) }).locator('dd');
  }
  async assertLines(lines: Selection, cart: boolean) {
    // Soft assertions позволяют проверить сохранённое состояние даже при найденном дефекте.
    const rows = cart ? this.rows() : this.page.locator('.order-item');
    await expect.soft(rows, 'Число позиций').toHaveCount(lines.length);
    for (const l of lines) {
      const row = cart ? this.row(l.product) : rows.filter({ has: this.page.getByText(l.product.name, { exact: true }) });
      await expect.soft(row, `Позиция ${l.product.name}`).toHaveCount(1);
      if (cart) {
        await expect.soft(row.getByRole('link', { name: l.product.name, exact: true })).toHaveAttribute('href', `/products/${l.product.id}`);
        await expect.soft(row.locator('.muted')).toHaveText(`${currency(l.product.price)} / шт.`);
        await expect.soft(row.getByRole('spinbutton')).toHaveValue(String(l.quantity));
        await expect.soft(row.locator(':scope > strong')).toHaveText(currency(l.product.price * l.quantity));
      } else {
        await expect.soft(row.locator('p'), `Количество и цена ${l.product.name}`).toHaveText(`${l.quantity} шт. × ${currency(l.product.price)}`);
        await expect.soft(row.locator(':scope > strong')).toHaveText(currency(l.product.price * l.quantity));
      }
    }
    const t = totals(lines);
    await expect.soft(this.sum('Товары')).toHaveText(currency(t.subtotal));
    await expect.soft(this.page.getByTestId('discount')).toHaveText(`−${currency(t.discount)}`);
    await expect.soft(this.sum('Доставка')).toHaveText(t.delivery === 0 ? 'Бесплатно' : currency(t.delivery));
    await expect.soft(this.page.getByTestId('cart-total')).toHaveText(currency(t.total));
  }
  async remove(p: Product) {
    await this.row(p).getByRole('button', { name: `Удалить: ${p.name}`, exact: true }).click();
    await expect.soft(this.row(p)).toHaveCount(0);
  }
  async rejectZero(p: Product) {
    const row = this.row(p);
    const input = row.getByRole('spinbutton');
    await input.fill('0');
    await expect(input).toHaveValue('0');
    const update = row.getByRole('button', { name: 'Обновить', exact: true });
    const invalid = await input.evaluate(el => !(el as HTMLInputElement).validity.valid);
    if (invalid) {
      // Проверяем нативный отказ, а не подменяем запрос.
      let sent = false;
      const listener = (r: import('@playwright/test').Request) => {
        if (r.method() === 'PATCH' && new URL(r.url()).pathname === `/api/v1/cart/items/${p.id}`) sent = true;
      };
      this.page.on('request', listener);
      try {
        await update.click();
        expect(await input.evaluate(el => (el as HTMLInputElement).validity.rangeUnderflow)).toBe(true);
        expect(sent).toBe(false);
      } finally { this.page.off('request', listener); }
      return 'Ограничение HTML-формы: min=1, rangeUnderflow=true, PATCH не отправлен';
    }
    const response = this.page.waitForResponse(r => new URL(r.url()).pathname === `/api/v1/cart/items/${p.id}` && r.request().method() === 'PATCH');
    await update.click();
    expect((await response).status(), 'Отказ сервера для quantity=0').toBe(400);
    await expect(this.page.getByRole('alert')).toBeVisible();
    return 'Сервер отклонил PATCH';
  }
  async checkout(): Promise<string> {
    await this.page.getByLabel('Имя получателя', { exact: true }).fill(recipient.recipient);
    await this.page.getByLabel('Адрес доставки', { exact: true }).fill(recipient.address);
    const response = this.page.waitForResponse(r => new URL(r.url()).pathname === '/api/v1/orders' && r.request().method() === 'POST');
    await this.page.getByRole('button', { name: 'Оформить заказ', exact: true }).click();
    const r = await response;
    expect(r.status()).toBe(201);
    const id: string = (await r.json()).id;
    expect(id).toBeTruthy();
    await expect(this.page).toHaveURL(new RegExp(`/orders/${id}$`));
    await expect(this.page.getByRole('heading', { name: `Заказ № ${id.slice(0,8)}`, exact: true })).toBeVisible();
    return id;
  }
  orderLink(id: string) { return this.page.locator(`a.order-row[href="/orders/${id}"]`); }
  async openOrder(id: string) {
    await this.history();
    await this.orderLink(id).click();
    await expect(this.page.getByRole('heading', { name: `Заказ № ${id.slice(0,8)}`, exact: true })).toBeVisible();
    await expect(this.page).toHaveURL(new RegExp(`/orders/${id}$`));
  }
  async assertHistoryTotal(id: string, amount: number) {
    await expect.soft(this.orderLink(id).locator('strong')).toHaveText(currency(amount));
  }
}
