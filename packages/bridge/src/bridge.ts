import { EventEmitter } from 'node:events';
import type net from 'node:net';
import type { PlayerInfo, Shot } from '@cloudlinks/shot-format';
import { OpenConnectServer, type MonitorStatus, type OpenConnectServerOptions } from './openConnectServer.js';
import { RelayClient } from './relayClient.js';

export const BRIDGE_VERSION = '0.1.0';

export interface BridgeOptions extends OpenConnectServerOptions {
  /** Relay bridge endpoint. Without it the bridge only logs shots locally. */
  relayUrl?: string;
  resumeCode?: string;
}

export interface BridgeEvents {
  listening: [address: net.AddressInfo];
  shot: [shot: Shot];
  monitor: [status: MonitorStatus];
  invalid: [errors: string[]];
  relayConnected: [];
  relayDisconnected: [reason: string];
  paired: [code: string];
  delivered: [shotId: string, viewers: number];
  player: [player: PlayerInfo];
  relayError: [message: string];
}

/** Wires the local Open Connect server to the cloud relay. */
export class Bridge extends EventEmitter<BridgeEvents> {
  readonly openConnect: OpenConnectServer;
  readonly relay: RelayClient | undefined;

  constructor(options: BridgeOptions = {}) {
    super();
    this.openConnect = new OpenConnectServer(options);
    if (options.relayUrl) {
      this.relay = new RelayClient({
        url: options.relayUrl,
        bridgeVersion: BRIDGE_VERSION,
        ...(options.resumeCode && { resumeCode: options.resumeCode }),
      });
    }

    this.openConnect.on('listening', (a) => this.emit('listening', a));
    this.openConnect.on('invalid', (errors) => this.emit('invalid', errors));
    this.openConnect.on('shot', (shot) => {
      this.emit('shot', shot);
      this.relay?.sendShot(shot);
    });
    this.openConnect.on('status', (status) => {
      this.emit('monitor', status);
      this.relay?.sendMonitorStatus(status);
    });

    if (this.relay) {
      const relay = this.relay;
      relay.on('connected', () => this.emit('relayConnected'));
      relay.on('disconnected', (r) => this.emit('relayDisconnected', r));
      relay.on('paired', (code) => {
        this.emit('paired', code);
        relay.sendMonitorStatus(this.openConnect.monitorStatus);
      });
      relay.on('ack', (id, viewers) => this.emit('delivered', id, viewers));
      relay.on('relayError', (m) => this.emit('relayError', m));
      relay.on('player', (player) => {
        this.emit('player', player);
        this.openConnect.sendPlayer(player);
      });
    }
  }

  async start(): Promise<net.AddressInfo> {
    const addr = await this.openConnect.listen();
    this.relay?.start();
    return addr;
  }

  async stop(): Promise<void> {
    await Promise.all([this.openConnect.close(), this.relay?.stop()]);
  }
}
