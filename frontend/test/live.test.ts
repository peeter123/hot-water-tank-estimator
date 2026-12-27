import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { mockTank } from '../dev/mock-tank';
import { RETRY_MS, SLOW_RETRY_MS, TankSubscription } from '../src/lib/subscription';
import { configured, hassWith, MockConnection, query, settle, textOf } from './connection';

const CONFIG = { type: 'custom:hot-water-tank-card', device_id: 'tank-a' };
const reason = '.reason';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
});

async function open(connection = new MockConnection(), config: Record<string, unknown> = CONFIG) {
  const card = await configured(config, hassWith(connection));
  return { card, connection };
}

async function withValues() {
  const { card, connection } = await open();
  await connection.last.accept();
  connection.last.send(mockTank());
  await settle(card);
  return { card, connection };
}

describe('the subscription', () => {
  test('asks for the tank of the device, without the renewal of the connection', async () => {
    const { connection } = await open();
    expect(connection.calls).toHaveLength(1);
    expect(connection.last.message).toEqual({ type: 'hot_water_tank_estimator/subscribe_tank', device_id: 'tank-a' });
    expect(connection.last.options).toEqual({ resubscribe: false });
  });

  test('Water drawn: 127 L shows without a page reload', async () => {
    const { card, connection } = await withValues();
    expect(textOf(card, '.hot-water b')).toBe('128 L');
    connection.last.send({ ...mockTank(), tank_litres: 127 });
    await settle(card);
    expect(textOf(card, '.hot-water b')).toBe('127 L');
  });

  test('Two tanks: each card shows the values of its own tank', async () => {
    const connection = new MockConnection();
    const { card: first } = await open(connection);
    const { card: second } = await open(connection, { ...CONFIG, device_id: 'tank-b' });
    expect(connection.calls.map((call) => call.message.device_id)).toEqual(['tank-a', 'tank-b']);
    connection.calls[0]?.send(mockTank({ f: 0.4 }));
    connection.calls[1]?.send(mockTank({ f: 0 }));
    await settle(first);
    await settle(second);
    expect(textOf(first, '.hot-water b')).toBe('128 L');
    expect(textOf(second, '.hot-water b')).toBe('242 L');
  });

  test('a new hass with the same connection opens no second subscription and draws nothing', async () => {
    const { card, connection } = await withValues();
    const render = vi.spyOn(card as unknown as { render: () => unknown }, 'render');
    card.hass = { ...card.hass };
    await settle(card);
    expect(connection.calls).toHaveLength(1);
    expect(render).not.toHaveBeenCalled();
  });

  test('a changed device closes the old subscription and ignores its messages', async () => {
    const { card, connection } = await withValues();
    const old = connection.last;
    card.setConfig({ ...CONFIG, device_id: 'tank-b' });
    await settle(card);
    expect(old.unsubscribed).toBe(1);
    expect(connection.last.message.device_id).toBe('tank-b');
    expect(query(card, '.row')).toBeNull();
    old.send(mockTank());
    await settle(card);
    expect(query(card, '.row')).toBeNull();
  });

  test('a changed device while the subscribe call is pending: it is closed when it answers', async () => {
    const { card, connection } = await open();
    const old = connection.last;
    card.setConfig({ ...CONFIG, device_id: 'tank-b' });
    await settle(card);
    old.send(mockTank());
    await old.accept();
    await settle(card);
    expect(old.unsubscribed).toBe(1);
    expect(query(card, '.row')).toBeNull();
    expect(connection.calls).toHaveLength(2);
  });

  test('a late refusal of the old device does not show on the new tank', async () => {
    const { card, connection } = await open();
    const old = connection.last;
    card.setConfig({ ...CONFIG, device_id: 'tank-b' });
    await settle(card);
    await old.refuse('not_found');
    await settle(card);
    expect(textOf(card, reason)).toBe('');
    vi.advanceTimersByTime(SLOW_RETRY_MS);
    expect(connection.calls).toHaveLength(2);
  });

  test('a new connection object: the subscription moves to it', async () => {
    const { card, connection } = await withValues();
    const next = new MockConnection();
    card.hass = hassWith(next);
    await settle(card);
    expect(connection.last.unsubscribed).toBe(1);
    expect(connection.listening).toBe(0);
    expect(next.calls.map((call) => call.message.device_id)).toEqual(['tank-a']);
  });

  test('follow: the same device on another connection subscribes there', async () => {
    const [first, second] = [new MockConnection(), new MockConnection()];
    const subscription = new TankSubscription(() => undefined);
    subscription.follow(first, 'tank-a');
    await first.last.accept();
    subscription.follow(second, 'tank-a');
    expect(first.last.unsubscribed).toBe(1);
    expect(second.calls).toHaveLength(1);
    subscription.close();
  });

  test('a socket that drops cancels the retry', async () => {
    const { connection } = await open();
    await connection.last.refuse('unknown_command');
    connection.emit('disconnected');
    // Open again without "ready", so that only a timer that was left could subscribe.
    connection.connected = true;
    vi.advanceTimersByTime(SLOW_RETRY_MS);
    expect(connection.calls).toHaveLength(1);
  });

  test('a change of another option keeps the subscription', async () => {
    const { card, connection } = await withValues();
    card.setConfig({ ...CONFIG, pipes: 'bent' });
    await settle(card);
    expect(connection.calls).toHaveLength(1);
    expect(connection.last.unsubscribed).toBe(0);
    expect(query(card, '.row.minutes')).not.toBeNull();
  });

  test('a card that leaves the page closes its subscription, and opens one when it comes back', async () => {
    const { card, connection } = await withValues();
    card.remove();
    expect(connection.last.unsubscribed).toBe(1);
    expect(connection.listening).toBe(0);
    document.body.append(card);
    await settle(card);
    expect(connection.calls).toHaveLength(2);
  });

  test('a card that leaves the page stops trying', async () => {
    const { card, connection } = await open();
    await connection.last.refuse('unknown_command');
    card.remove();
    vi.advanceTimersByTime(RETRY_MS * 3);
    expect(connection.calls).toHaveLength(1);
  });

  test('an unsubscribe that fails is not an error of the card', async () => {
    const { card, connection } = await open();
    const stop = vi.fn(() => Promise.reject(new Error('gone')));
    vi.spyOn(connection, 'subscribeMessage').mockResolvedValue(stop);
    card.setConfig({ ...CONFIG, device_id: 'tank-b' });
    await settle(card);
    card.remove();
    await settle();
    // Vitest fails the run on an unhandled rejection.
    expect(stop).toHaveBeenCalledOnce();
  });

  test('after unknown_command it subscribes again every 5 s and shows the tank as not loaded meanwhile', async () => {
    const { card, connection } = await open();
    await connection.last.refuse('unknown_command');
    await settle(card);
    expect(RETRY_MS).toBe(5000);
    expect(textOf(card, reason)).toBe('The tank is not loaded');
    vi.advanceTimersByTime(RETRY_MS - 1);
    expect(connection.calls).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(connection.calls).toHaveLength(2);
    await connection.last.refuse('unknown_command');
    vi.advanceTimersByTime(RETRY_MS);
    expect(connection.calls).toHaveLength(3);
    await connection.last.accept();
    connection.last.send(mockTank());
    await settle(card);
    expect(textOf(card, '.hot-water b')).toBe('128 L');
    vi.advanceTimersByTime(SLOW_RETRY_MS);
    expect(connection.calls).toHaveLength(3);
  });
});

describe('States without data', () => {
  test('each state has its own text and no layers', async () => {
    const texts: (string | null)[] = [];
    for (const status of ['waiting', 'not_loaded', 'not_found', 'unauthorized'] as const) {
      const { card, connection } = await open();
      connection.last.send({ status });
      await settle(card);
      texts.push(textOf(card, reason));
      expect(query(card, '.water')).toBeNull();
      expect(query(card, 'svg')).not.toBeNull();
    }
    expect(texts).toEqual([
      'Waiting for the first readings of the tank',
      'The tank is not loaded',
      'The tank was not found',
      'No access to this tank',
    ]);
  });

  test('before the first answer: an empty tank without a text', async () => {
    const { card } = await open();
    expect(textOf(card, reason)).toBe('');
    expect(query(card, '.water')).toBeNull();
  });

  test('Entry reloads: not loaded for as long as that lasts, then the values again', async () => {
    const { card, connection } = await withValues();
    connection.last.send({ status: 'not_loaded' });
    await settle(card);
    expect(textOf(card, reason)).toBe('The tank is not loaded');
    expect(query(card, '.row')).toBeNull();
    connection.last.send(mockTank());
    await settle(card);
    expect(textOf(card, '.hot-water b')).toBe('128 L');
    expect(connection.calls).toHaveLength(1);
  });

  test('Home Assistant restarts: the values again once the entry is loaded', async () => {
    const { card, connection } = await withValues();
    const old = connection.last;
    connection.emit('disconnected');
    connection.emit('ready');
    expect(connection.calls).toHaveLength(2);
    await connection.last.refuse('unknown_command');
    await settle(card);
    expect(textOf(card, reason)).toBe('The tank is not loaded');
    vi.advanceTimersByTime(RETRY_MS);
    await connection.last.accept();
    connection.last.send({ status: 'not_loaded' });
    connection.last.send(mockTank());
    await settle(card);
    expect(textOf(card, '.hot-water b')).toBe('128 L');
    // The server dropped the old subscription, and its ID may be another's after the reconnect.
    expect(old.unsubscribed).toBe(0);
  });

  test('a subscribe call that the closed socket left open does not reach the card later', async () => {
    const { card, connection } = await open();
    const old = connection.last;
    connection.emit('disconnected');
    connection.emit('ready');
    old.send(mockTank());
    await old.accept();
    await settle(card);
    expect(old.unsubscribed).toBe(0);
    expect(query(card, '.row')).toBeNull();
  });

  test('a card added while the connection is closed subscribes when it returns', async () => {
    const connection = new MockConnection();
    connection.connected = false;
    await open(connection);
    expect(connection.calls).toHaveLength(0);
    connection.emit('ready');
    expect(connection.calls).toHaveLength(1);
  });

  test('Device removed: the card says that the tank was not found, and asks again only each minute', async () => {
    const { card, connection } = await open();
    await connection.last.refuse('not_found');
    await settle(card);
    expect(textOf(card, reason)).toBe('The tank was not found');
    vi.advanceTimersByTime(SLOW_RETRY_MS - 1);
    expect(connection.calls).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(connection.calls).toHaveLength(2);
    await connection.last.accept();
    connection.last.send(mockTank());
    await settle(card);
    expect(textOf(card, '.hot-water b')).toBe('128 L');
  });

  test('User without permission: no access, without values, and recovery when the permission comes', async () => {
    const { card, connection } = await open();
    await connection.last.refuse('unauthorized');
    await settle(card);
    expect(textOf(card, reason)).toBe('No access to this tank');
    expect(query(card, '.water, .row')).toBeNull();
    vi.advanceTimersByTime(SLOW_RETRY_MS);
    await connection.last.accept();
    connection.last.send(mockTank());
    await settle(card);
    expect(query(card, '.row.minutes')).not.toBeNull();
  });
});

describe('Read-only', () => {
  const { entities } = mockTank();
  const FIGURES = ['.row.minutes', '.row.shower-water', '.row.hot-water', '.label.sensor'];

  let listening = new AbortController();

  afterEach(() => {
    listening.abort();
    listening = new AbortController();
  });

  async function tapped(config: Record<string, unknown> = CONFIG, data = mockTank()) {
    const connection = new MockConnection();
    const actions = [vi.fn(), vi.fn(), vi.fn()];
    const [callService, sendMessagePromise, callWS] = actions;
    const hass = { ...hassWith(Object.assign(connection, { sendMessagePromise })), callService, callWS };
    // Inside a shadow root, as on a dashboard: the event has to leave it to reach the page.
    const host = document.body.appendChild(document.createElement('div'));
    const card = await configured(config, hass, host.attachShadow({ mode: 'open' }));
    await connection.last.accept();
    connection.last.send(data);
    await settle(card);
    const opened: string[] = [];
    document.body.addEventListener(
      'hass-more-info',
      (event) => {
        opened.push((event as CustomEvent<{ entityId: string }>).detail.entityId);
      },
      { signal: listening.signal },
    );
    return { card, opened, actions, connection };
  }

  test('Tap on the shower minutes: the details of the shower time entity open', async () => {
    const { card, opened } = await tapped();
    query(card, '.row.minutes')?.click();
    expect(opened).toEqual([entities.shower_minutes]);
  });

  test('a tap on each figure and on the sensor marker opens its entity', async () => {
    const { card, opened } = await tapped();
    for (const selector of ['.row.shower-water', '.row.hot-water', '.label.sensor', '.marker-target'])
      query(card, selector)?.click();
    expect(opened).toEqual([entities.shower_litres, entities.tank_litres, entities.tank_sensor, entities.tank_sensor]);
  });

  test('each of them is a button with its texts as its name', async () => {
    const { card } = await tapped();
    for (const selector of FIGURES) expect(query(card, selector)?.tagName).toBe('BUTTON');
    expect(textOf(card, '.row.minutes')).toBe('31 min 25–37 min Shower Left');
    expect(textOf(card, '.label.sensor')).toBe('54.0 °C Sensor');
  });

  test('Entity disabled: the card still shows the figure, and tapping it does nothing', async () => {
    const data = {
      ...mockTank(),
      entities: { tank_litres: null, shower_litres: null, shower_minutes: null, tank_sensor: null },
    };
    const { card, opened } = await tapped(CONFIG, data);
    expect(textOf(card, '.row.minutes')).toContain('31 min');
    for (const selector of FIGURES) {
      expect(query(card, selector)?.tagName).toBe('DIV');
      query(card, selector)?.click();
    }
    expect(query(card, '.marker-target')).toBeNull();
    expect(opened).toEqual([]);
  });

  test('the card never calls an action', async () => {
    for (const layout of ['full', 'compact']) {
      const { card, actions, connection } = await tapped({ ...CONFIG, layout });
      for (const element of card.shadowRoot?.querySelectorAll<HTMLElement>('*') ?? [])
        element.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      for (const action of actions) expect(action).not.toHaveBeenCalled();
      expect(connection.calls.map((call) => call.message.type)).toEqual(['hot_water_tank_estimator/subscribe_tank']);
      card.remove();
    }
  });
});
