import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { MonitorStatus, OpenConnectServer as Server } from '@cloudlinks/bridge';
import { OpenConnectServer } from '@cloudlinks/bridge';
import { OpenConnectClient } from '@cloudlinks/simulator';
import type { OpenConnectMessage, Shot } from '@cloudlinks/shot-format';
import { waitFor } from './helpers.js';

const fixture = (name: string): OpenConnectMessage =>
  JSON.parse(readFileSync(new URL(`../../../fixtures/open-connect/${name}`, import.meta.url), 'utf8'));

describe('OpenConnectServer', () => {
  let server: Server;
  let client: OpenConnectClient;
  let shots: Shot[];
  let statuses: MonitorStatus[];

  beforeEach(async () => {
    let n = 0;
    server = new OpenConnectServer({ port: 0, newShotId: () => `shot-${++n}` });
    shots = [];
    statuses = [];
    server.on('shot', (s) => shots.push(s));
    server.on('status', (s) => statuses.push(s));
    const addr = await server.listen();
    client = new OpenConnectClient('127.0.0.1', addr.port);
    await client.connect();
  });

  afterEach(async () => {
    client.close();
    await server.close();
  });

  it('replies 200 to a shot and emits it in the CloudLinks format', async () => {
    const res = await client.send(fixture('spec-example-driver.json'));
    expect(res).toEqual({ Code: 200, Message: 'Shot received successfully' });
    expect(shots).toHaveLength(1);
    expect(shots[0]).toMatchObject({ id: 'shot-1', source: { deviceId: 'GSPro LM 1.1', shotNumber: 13 } });
  });

  it('replies to heartbeats without emitting a shot, and tracks readiness', async () => {
    const res = await client.send(fixture('heartbeat.json'));
    expect(res.Code).toBe(200);
    expect(shots).toHaveLength(0);
    expect(statuses.at(-1)).toEqual({ connected: true, deviceId: 'GSPro LM 1.1', ready: true, ballDetected: false });
  });

  it('answers invalid messages with a 5xx and keeps the connection open', async () => {
    const bad = await client.send({ DeviceID: 'x' } as unknown as OpenConnectMessage);
    expect(bad.Code).toBe(501);
    expect(bad.Message).toContain('ShotNumber is required');
    const good = await client.send(fixture('spec-example-driver.json'));
    expect(good.Code).toBe(200);
  });

  it('sends player info (201) to connected and newly connected monitors', async () => {
    const seen: unknown[] = [];
    client.on('response', (r) => seen.push(r));
    server.sendPlayer({ handed: 'LH', club: 'PT' });
    await waitFor(() => seen.length > 0);
    expect(seen[0]).toEqual({ Code: 201, Message: 'GSPro Player Information', Player: { Handed: 'LH', Club: 'PT' } });

    const addr = (server as unknown as { server: { address(): { port: number } } }).server.address();
    const late = new OpenConnectClient('127.0.0.1', addr.port);
    const lateSeen: unknown[] = [];
    late.on('response', (r) => lateSeen.push(r));
    await late.connect();
    await waitFor(() => lateSeen.length > 0);
    expect(lateSeen[0]).toMatchObject({ Code: 201, Player: { Club: 'PT' } });
    late.close();
  });

  it('reports the monitor as disconnected when the last connector leaves', async () => {
    client.close();
    await waitFor(() => statuses.at(-1)?.connected === false);
  });
});
