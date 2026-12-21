import { expect, type APIRequestContext } from '@playwright/test';

export const student = { username: process.env.STUDENT_NAME ?? '', group: process.env.STUDENT_GROUP ?? '' };
export const recipient = { recipient: 'Тестовый Получатель', address: 'Москва, учебный адрес, д. 1' };
export type Product = { id: string; name: string; price: number; stock: number; category_id: string };
export type Line = { product_id: string; quantity: number; price: number; line_total: number };
export type Totals = { subtotal: number; discount: number; delivery: number; total: number };
export type Order = Totals & { id: string; items: Line[] };
export const lampName = 'Настольная лампа';
export const bagName = 'Рюкзак';

// Поля API сверены с фактическими ответами из trace.
export class ShopApi {
  private token = '';
  constructor(private request: APIRequestContext) {}
  private get headers() { return { Authorization: `Bearer ${this.token}` }; }
  async loginAndReset() {
    expect(student.username, 'Переменная STUDENT_NAME задана').toBeTruthy();
    expect(student.group, 'Переменная STUDENT_GROUP задана').toBeTruthy();
    const login = await this.request.post('/api/v1/auth/login', { data: student });
    expect(login.status(), 'Вход API для подготовки').toBe(200);
    const data = await login.json();
    this.token = data.access_token;
    expect(this.token, 'Токен входа').toBeTruthy();
    const reset = await this.request.post('/api/v1/workspace/reset', { headers: this.headers, data: { confirm: true } });
    expect(reset.status(), 'Восстановление рабочего пространства').toBe(204);
    expect((await this.cart()).items).toEqual([]);
    expect(await this.orders()).toEqual([]);
  }
  private async read(path: string) {
    const response = await this.request.get(`/api/v1${path}`, { headers: this.headers });
    expect(response.status(), `GET ${path}`).toBe(200);
    return response.json();
  }
  async products(): Promise<Product[]> {
    const result = await this.read('/products');
    const list = Array.isArray(result) ? result : result.items ?? result.products;
    expect(Array.isArray(list), 'Список товаров').toBe(true);
    return list;
  }
  async cart(): Promise<Order> { return this.read('/cart'); }
  async orders(): Promise<Order[]> {
    const result = await this.read('/orders');
    const list = Array.isArray(result) ? result : result.items ?? result.orders;
    expect(Array.isArray(list), 'Список заказов').toBe(true);
    return list;
  }
  async order(id: string): Promise<Order> { return this.read(`/orders/${encodeURIComponent(id)}`); }
  async add(product: Product, quantity: number) {
    const r = await this.request.post('/api/v1/cart/items', { headers: this.headers, data: { product_id: product.id, quantity } });
    expect(r.status(), 'Добавление для подготовки').toBe(200);
  }
  async createOrder(): Promise<string> {
    const r = await this.request.post('/api/v1/orders', { headers: this.headers, data: recipient });
    expect(r.status(), 'Создание заказа для подготовки').toBe(201);
    const id = (await r.json()).id;
    expect(id, 'ID заказа из ответа').toBeTruthy();
    return id;
  }
}

export function totals(lines: { product: Product; quantity: number }[]): Totals {
  const subtotal = lines.reduce((sum, l) => sum + l.product.price * l.quantity, 0);
  const discount = 0; // вариант 21: без промокода
  const delivery = subtotal >= 300000 ? 0 : 30000;
  return { subtotal, discount, delivery, total: subtotal + delivery };
}
export function assertState(actual: Order, lines: { product: Product; quantity: number }[], soft = false) {
  const check = soft ? expect.soft : expect;
  const expected = totals(lines);
  check(actual).toMatchObject(expected);
  check(actual.items.map(l => ({ product_id: l.product_id, quantity: l.quantity,
    price: l.price, line_total: l.line_total })).sort((a,b) => a.product_id.localeCompare(b.product_id)))
    .toEqual(lines.map(l => ({ product_id: l.product.id, quantity: l.quantity,
      price: l.product.price, line_total: l.product.price * l.quantity })).sort((a,b) => a.product_id.localeCompare(b.product_id)));
}
