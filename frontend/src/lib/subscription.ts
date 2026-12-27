// The card's subscription to one tank. The connection's own renewal after a reconnect is off (`resubscribe: false`):
// it tries once, does not tell the card when that fails, and leaves the rejection unhandled. So the subscription
// listens to the connection and subscribes again itself.
import { DOMAIN, type CardMessage, type ConnectionLike } from '../types';

/** The wait before a new attempt, for example while the integration is not set up after a restart. */
export const RETRY_MS = 5_000;
/** The wait after an answer that only a change in Home Assistant can alter: an unknown device, or no access. */
export const SLOW_RETRY_MS = 60_000;

const errorCode = (error: unknown): unknown =>
  typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;

export class TankSubscription {
  private connection: ConnectionLike | undefined;
  private deviceId: string | undefined;
  /** Counts the attempts: an answer or a message of an older one is dropped. */
  private attempt = 0;
  /** Counts the sockets: an unsubscribe function of an older one would hit another subscription's ID. */
  private socket = 0;
  private stop: (() => unknown) | undefined;
  private retry: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly onMessage: (message: CardMessage) => void) {}

  /** Subscribes to the tank unless it is already followed; without a connection or a device it only closes. */
  follow(connection: ConnectionLike | undefined, deviceId: string | undefined): void {
    if (connection === this.connection && deviceId === this.deviceId) return;
    this.close();
    if (!connection || deviceId === undefined) return;
    this.connection = connection;
    this.deviceId = deviceId;
    connection.addEventListener('ready', this.open);
    connection.addEventListener('disconnected', this.lost);
    this.open();
  }

  close(): void {
    this.connection?.removeEventListener('ready', this.open);
    this.connection?.removeEventListener('disconnected', this.lost);
    this.end();
    this.connection = undefined;
    this.deviceId = undefined;
  }

  private end(): void {
    this.attempt++;
    clearTimeout(this.retry);
    if (this.stop) release(this.stop);
    this.stop = undefined;
  }

  /** The socket closed: the server has dropped the subscription, so there is nothing to unsubscribe. */
  private readonly lost = (): void => {
    this.socket++;
    this.stop = undefined;
    this.end();
  };

  private readonly open = (): void => {
    this.end();
    const { connection, deviceId, attempt, socket } = this;
    // While the socket is closed, its return fires "ready".
    if (!connection || deviceId === undefined || connection.connected === false) return;
    connection
      .subscribeMessage(
        (message) => {
          if (attempt === this.attempt) this.onMessage(message);
        },
        { type: `${DOMAIN}/subscribe_tank`, device_id: deviceId },
        { resubscribe: false },
      )
      .then(
        (stop) => {
          if (attempt === this.attempt) this.stop = stop;
          else if (socket === this.socket) release(stop);
        },
        (error: unknown) => {
          if (attempt === this.attempt) this.refused(errorCode(error));
        },
      );
  };

  private refused(code: unknown): void {
    const lasting = code === 'not_found' || code === 'unauthorized';
    this.onMessage({ status: lasting ? code : 'not_loaded' });
    this.retry = setTimeout(this.open, lasting ? SLOW_RETRY_MS : RETRY_MS);
  }
}

/** Ends a subscription. A failure means that it is gone already, so it is not an error of the card. */
function release(stop: () => unknown): void {
  void new Promise((resolve) => {
    resolve(stop());
  }).catch(() => undefined);
}
