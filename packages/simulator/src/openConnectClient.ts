import { EventEmitter } from 'node:events';
import net from 'node:net';
import {
  JsonObjectSplitter,
  OPEN_CONNECT_DEFAULT_PORT,
  type OpenConnectMessage,
  type OpenConnectResponse,
} from '@cloudlinks/shot-format';

export interface OpenConnectClientEvents {
  response: [response: OpenConnectResponse];
  close: [];
}

/**
 * Acts like a launch monitor connector: connects to an Open Connect server
 * (the CloudLinks bridge, or GSPro itself) and sends shot messages.
 */
export class OpenConnectClient extends EventEmitter<OpenConnectClientEvents> {
  private socket: net.Socket | undefined;
  private readonly splitter = new JsonObjectSplitter();
  private waiters: Array<(r: OpenConnectResponse) => void> = [];

  constructor(
    private readonly host = '127.0.0.1',
    private readonly port = OPEN_CONNECT_DEFAULT_PORT,
  ) {
    super();
  }

  connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      const socket = net.createConnection({ host: this.host, port: this.port });
      socket.setEncoding('utf8');
      socket.setNoDelay(true);
      socket.once('connect', () => {
        socket.off('error', reject);
        socket.on('error', () => {});
        resolve();
      });
      socket.once('error', reject);
      socket.on('data', (chunk: string) => {
        for (const text of this.splitter.push(chunk)) {
          let res: OpenConnectResponse;
          try {
            res = JSON.parse(text) as OpenConnectResponse;
          } catch {
            continue;
          }
          this.emit('response', res);
          // 201 player updates are unsolicited; only 200/5xx answer a sent message.
          if (res.Code !== 201) this.waiters.shift()?.(res);
        }
      });
      socket.on('close', () => this.emit('close'));
      this.socket = socket;
    });
  }

  /** Sends a message and resolves with the server's reply (or rejects after a timeout). */
  send(message: OpenConnectMessage, timeoutMs = 5000): Promise<OpenConnectResponse> {
    const socket = this.socket;
    if (!socket || socket.destroyed) return Promise.reject(new Error('Not connected'));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter((w) => w !== waiter);
        reject(new Error('No reply from the Open Connect server'));
      }, timeoutMs);
      const waiter = (r: OpenConnectResponse): void => {
        clearTimeout(timer);
        resolve(r);
      };
      this.waiters.push(waiter);
      socket.write(JSON.stringify(message));
    });
  }

  close(): void {
    this.socket?.end();
    this.socket = undefined;
  }
}
