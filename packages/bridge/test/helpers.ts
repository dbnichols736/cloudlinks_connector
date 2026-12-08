import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { WebSocketServer, type WebSocket } from 'ws';
import type { BridgeToRelay, RelayToBridge } from '@cloudlinks/shot-format';

/** A minimal stand-in for the CloudLinks relay's bridge endpoint. */
export class FakeRelay {
  readonly wss: WebSocketServer;
  readonly received: BridgeToRelay[] = [];
  readonly sockets: WebSocket[] = [];
  code = 'K7M2QX';

  constructor() {
    this.wss = new WebSocketServer({ port: 0, host: '127.0.0.1' });
    this.wss.on('connection', (ws) => {
      this.sockets.push(ws);
      ws.on('message', (data) => {
        const msg = JSON.parse(data.toString()) as BridgeToRelay;
        this.received.push(msg);
        if (msg.type === 'bridge.hello') this.send(ws, { type: 'bridge.welcome', code: msg.resumeCode ?? this.code });
        if (msg.type === 'bridge.shot') this.send(ws, { type: 'bridge.ack', shotId: msg.shot.id, viewers: 1 });
      });
    });
  }

  async ready(): Promise<string> {
    if (!this.wss.address()) await once(this.wss, 'listening');
    return `ws://127.0.0.1:${(this.wss.address() as AddressInfo).port}/ws/bridge`;
  }

  send(ws: WebSocket, msg: RelayToBridge): void {
    ws.send(JSON.stringify(msg));
  }

  broadcast(msg: RelayToBridge): void {
    for (const ws of this.sockets) this.send(ws, msg);
  }

  /** Drops every bridge connection, as a relay restart would. */
  dropAll(): void {
    for (const ws of this.sockets.splice(0)) ws.terminate();
  }

  close(): Promise<void> {
    for (const ws of this.sockets) ws.terminate();
    return new Promise((r) => this.wss.close(() => r()));
  }
}

export async function waitFor<T>(fn: () => T | undefined, timeoutMs = 3000): Promise<T> {
  const start = Date.now();
  for (;;) {
    const v = fn();
    if (v !== undefined && v !== false) return v;
    if (Date.now() - start > timeoutMs) throw new Error('waitFor timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
}
