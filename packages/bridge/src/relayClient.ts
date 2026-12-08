import { EventEmitter } from 'node:events';
import WebSocket from 'ws';
import {
  RELAY_PROTOCOL_VERSION,
  type BridgeToRelay,
  type PlayerInfo,
  type RelayToBridge,
  type Shot,
} from '@cloudlinks/shot-format';

export interface RelayClientEvents {
  connected: [];
  paired: [code: string];
  disconnected: [reason: string];
  ack: [shotId: string, viewers: number];
  player: [player: PlayerInfo];
  relayError: [message: string];
}

export interface RelayClientOptions {
  /** Full WebSocket URL of the relay's bridge endpoint, e.g. wss://example.com/ws/bridge */
  url: string;
  bridgeVersion: string;
  resumeCode?: string;
  /** Shots older than this are dropped from the offline queue instead of sent late. */
  maxQueueAgeMs?: number;
  maxQueueLength?: number;
  minReconnectMs?: number;
  maxReconnectMs?: number;
}

interface Queued {
  shot: Shot;
  queuedAt: number;
}

/**
 * Keeps a WebSocket open to the CloudLinks relay, reconnecting with backoff.
 * Shots taken while offline are queued briefly and sent on reconnect.
 */
export class RelayClient extends EventEmitter<RelayClientEvents> {
  private ws: WebSocket | undefined;
  private queue: Queued[] = [];
  private reconnectTimer: NodeJS.Timeout | undefined;
  private attempt = 0;
  private stopped = false;
  private welcomed = false;
  private code: string | undefined;
  private readonly opts: Required<Omit<RelayClientOptions, 'resumeCode'>>;

  constructor(options: RelayClientOptions) {
    super();
    this.code = options.resumeCode;
    this.opts = {
      maxQueueAgeMs: 30_000,
      maxQueueLength: 20,
      minReconnectMs: 500,
      maxReconnectMs: 15_000,
      ...options,
    };
  }

  get pairingCode(): string | undefined {
    return this.code;
  }

  get isPaired(): boolean {
    return this.welcomed;
  }

  start(): void {
    this.stopped = false;
    this.connect();
  }

  stop(): Promise<void> {
    this.stopped = true;
    clearTimeout(this.reconnectTimer);
    const ws = this.ws;
    if (!ws || ws.readyState === WebSocket.CLOSED) return Promise.resolve();
    return new Promise((resolve) => {
      ws.once('close', () => resolve());
      ws.close(1000, 'bridge stopping');
    });
  }

  sendShot(shot: Shot): void {
    if (this.welcomed && this.ws?.readyState === WebSocket.OPEN) {
      this.send({ type: 'bridge.shot', shot });
      return;
    }
    this.queue.push({ shot, queuedAt: Date.now() });
    if (this.queue.length > this.opts.maxQueueLength) this.queue.shift();
  }

  sendMonitorStatus(status: { connected: boolean; ready?: boolean; ballDetected?: boolean }): void {
    if (this.welcomed) this.send({ type: 'bridge.monitor', ...status });
  }

  private connect(): void {
    this.welcomed = false;
    const ws = new WebSocket(this.opts.url, { handshakeTimeout: 10_000 });
    this.ws = ws;

    ws.on('open', () => {
      this.emit('connected');
      this.send({
        type: 'bridge.hello',
        protocol: RELAY_PROTOCOL_VERSION,
        bridgeVersion: this.opts.bridgeVersion,
        ...(this.code && { resumeCode: this.code }),
      });
    });

    ws.on('message', (data) => {
      let msg: RelayToBridge;
      try {
        msg = JSON.parse(data.toString()) as RelayToBridge;
      } catch {
        return;
      }
      this.onMessage(msg);
    });

    ws.on('error', () => {
      // 'close' always follows and handles reconnection.
    });

    ws.on('close', (code, reason) => {
      if (this.ws !== ws) return;
      this.welcomed = false;
      this.emit('disconnected', reason.toString() || `code ${code}`);
      if (!this.stopped) this.scheduleReconnect();
    });
  }

  private onMessage(msg: RelayToBridge): void {
    switch (msg.type) {
      case 'bridge.welcome':
        this.code = msg.code;
        this.welcomed = true;
        this.attempt = 0;
        this.emit('paired', msg.code);
        this.flushQueue();
        break;
      case 'bridge.ack':
        this.emit('ack', msg.shotId, msg.viewers);
        break;
      case 'player':
        this.emit('player', msg.player);
        break;
      case 'error':
        this.emit('relayError', msg.message);
        break;
    }
  }

  private flushQueue(): void {
    const cutoff = Date.now() - this.opts.maxQueueAgeMs;
    const pending = this.queue.filter((q) => q.queuedAt >= cutoff);
    this.queue = [];
    for (const q of pending) this.send({ type: 'bridge.shot', shot: q.shot });
  }

  private scheduleReconnect(): void {
    const base = Math.min(this.opts.maxReconnectMs, this.opts.minReconnectMs * 2 ** this.attempt);
    const delay = base / 2 + Math.random() * (base / 2);
    this.attempt++;
    this.reconnectTimer = setTimeout(() => this.connect(), delay);
  }

  private send(msg: BridgeToRelay): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }
}
