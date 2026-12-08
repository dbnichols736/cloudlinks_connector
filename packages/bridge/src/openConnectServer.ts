import { EventEmitter } from 'node:events';
import net from 'node:net';
import { randomUUID } from 'node:crypto';
import {
  JsonObjectSplitter,
  OPEN_CONNECT_DEFAULT_PORT,
  isShotMessage,
  openConnectResponses,
  openConnectToShot,
  parseOpenConnectMessage,
  type OpenConnectMessage,
  type OpenConnectResponse,
  type PlayerInfo,
  type Shot,
} from '@cloudlinks/shot-format';

export interface MonitorStatus {
  connected: boolean;
  ready?: boolean;
  ballDetected?: boolean;
  deviceId?: string;
}

export interface OpenConnectServerEvents {
  listening: [address: net.AddressInfo];
  shot: [shot: Shot, message: OpenConnectMessage];
  status: [status: MonitorStatus];
  invalid: [errors: string[], raw: string];
  error: [error: Error];
}

export interface OpenConnectServerOptions {
  port?: number;
  /** 127.0.0.1 by default. Use 0.0.0.0 when the monitor software runs on another PC. */
  host?: string;
  /** Overrides shot ids, for tests. */
  newShotId?: () => string;
}

/**
 * A GSPro Open Connect v1 server: launch monitor connectors connect to it over
 * TCP and send shots, exactly as they would to GSPro.
 */
export class OpenConnectServer extends EventEmitter<OpenConnectServerEvents> {
  private readonly server: net.Server;
  private readonly sockets = new Set<net.Socket>();
  private readonly port: number;
  private readonly host: string;
  private readonly newShotId: () => string;
  private status: MonitorStatus = { connected: false };
  private lastPlayer: PlayerInfo | undefined;

  constructor(options: OpenConnectServerOptions = {}) {
    super();
    this.port = options.port ?? OPEN_CONNECT_DEFAULT_PORT;
    this.host = options.host ?? '127.0.0.1';
    this.newShotId = options.newShotId ?? randomUUID;
    this.server = net.createServer((socket) => this.onConnection(socket));
    this.server.on('error', (err) => this.emit('error', err));
  }

  get monitorStatus(): MonitorStatus {
    return { ...this.status };
  }

  listen(): Promise<net.AddressInfo> {
    return new Promise((resolve, reject) => {
      const onError = (err: Error): void => reject(err);
      this.server.once('error', onError);
      this.server.listen(this.port, this.host, () => {
        this.server.off('error', onError);
        const addr = this.server.address() as net.AddressInfo;
        this.emit('listening', addr);
        resolve(addr);
      });
    });
  }

  close(): Promise<void> {
    for (const s of this.sockets) s.destroy();
    return new Promise((resolve) => this.server.close(() => resolve()));
  }

  /**
   * Tells connected monitors the player's handedness and club (Open Connect
   * code 201). Monitors use it to switch between full swing and putting.
   * Also sent to monitors that connect later.
   */
  sendPlayer(player: PlayerInfo): void {
    this.lastPlayer = player;
    for (const s of this.sockets) this.write(s, openConnectResponses.player(player.handed, player.club));
  }

  private onConnection(socket: net.Socket): void {
    this.sockets.add(socket);
    socket.setEncoding('utf8');
    socket.setNoDelay(true);
    const splitter = new JsonObjectSplitter();
    this.setStatus({ ...this.status, connected: true });
    if (this.lastPlayer) this.write(socket, openConnectResponses.player(this.lastPlayer.handed, this.lastPlayer.club));

    socket.on('data', (chunk: string) => {
      let objects: string[];
      try {
        objects = splitter.push(chunk);
      } catch (err) {
        this.emit('invalid', [(err as Error).message], '');
        this.write(socket, openConnectResponses.error('Message too large'));
        return;
      }
      for (const text of objects) this.onMessage(socket, text);
    });
    socket.on('error', () => {
      // A connector dropping its socket is normal; 'close' follows.
    });
    socket.on('close', () => {
      this.sockets.delete(socket);
      if (this.sockets.size === 0) this.setStatus({ connected: false });
    });
  }

  private onMessage(socket: net.Socket, text: string): void {
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      this.emit('invalid', ['not valid JSON'], text);
      this.write(socket, openConnectResponses.error('Invalid JSON'));
      return;
    }
    const parsed = parseOpenConnectMessage(json);
    if (!parsed.ok) {
      this.emit('invalid', parsed.errors, text);
      this.write(socket, openConnectResponses.error(parsed.errors.join('; ')));
      return;
    }
    const msg = parsed.value;
    const opts = msg.ShotDataOptions;
    this.setStatus({
      connected: true,
      deviceId: msg.DeviceID,
      ...(opts.LaunchMonitorIsReady !== undefined && { ready: opts.LaunchMonitorIsReady }),
      ...(opts.LaunchMonitorBallDetected !== undefined && { ballDetected: opts.LaunchMonitorBallDetected }),
    });

    if (!isShotMessage(msg)) {
      this.write(socket, openConnectResponses.ok());
      return;
    }
    const shot = openConnectToShot(msg, { id: this.newShotId() });
    this.emit('shot', shot, msg);
    this.write(socket, openConnectResponses.shotReceived());
  }

  private setStatus(next: MonitorStatus): void {
    const prev = this.status;
    this.status = next;
    if (
      prev.connected !== next.connected ||
      prev.ready !== next.ready ||
      prev.ballDetected !== next.ballDetected ||
      prev.deviceId !== next.deviceId
    ) {
      this.emit('status', { ...next });
    }
  }

  private write(socket: net.Socket, response: OpenConnectResponse): void {
    if (!socket.destroyed) socket.write(JSON.stringify(response));
  }
}
