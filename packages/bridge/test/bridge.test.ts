import { afterEach, describe, expect, it } from 'vitest';
import { Bridge, toBridgeUrl } from '@cloudlinks/bridge';
import { OpenConnectClient, createRng, findClub, generateShot } from '@cloudlinks/simulator';
import { validateShot, type BridgeShot } from '@cloudlinks/shot-format';
import { FakeRelay, waitFor } from './helpers.js';

describe('Bridge end to end (simulator -> bridge -> relay)', () => {
  const cleanup: Array<() => Promise<void> | void> = [];
  afterEach(async () => {
    for (const fn of cleanup.splice(0).reverse()) await fn();
  });

  async function setup(resumeCode?: string) {
    const relay = new FakeRelay();
    cleanup.push(() => relay.close());
    const bridge = new Bridge({ port: 0, relayUrl: await relay.ready(), ...(resumeCode && { resumeCode }) });
    cleanup.push(() => bridge.stop());
    const codes: string[] = [];
    bridge.on('paired', (c) => codes.push(c));
    const addr = await bridge.start();
    const sim = new OpenConnectClient('127.0.0.1', addr.port);
    await sim.connect();
    cleanup.push(() => sim.close());
    return { relay, bridge, sim, codes };
  }

  it('pairs with the relay and forwards simulated shots as valid v1 shots', async () => {
    const { relay, bridge, sim, codes } = await setup();
    await waitFor(() => codes.length > 0);
    expect(codes[0]).toBe('K7M2QX');

    const delivered: string[] = [];
    bridge.on('delivered', (id) => delivered.push(id));
    const rng = createRng(1);
    for (let i = 1; i <= 3; i++) {
      await sim.send(generateShot({ club: findClub('DR')!, shotNumber: i, rng }));
    }
    const shots = await waitFor(() => {
      const s = relay.received.filter((m): m is BridgeShot => m.type === 'bridge.shot');
      return s.length === 3 ? s : undefined;
    });
    for (const m of shots) expect(validateShot(m.shot)).toEqual({ ok: true, value: m.shot });
    expect(shots.map((m) => m.shot.source.shotNumber)).toEqual([1, 2, 3]);
    await waitFor(() => delivered.length === 3);
  });

  it('asks the relay to reuse the saved pairing code', async () => {
    const { relay, codes } = await setup('ABCDEF');
    await waitFor(() => codes.length > 0);
    expect(relay.received[0]).toMatchObject({ type: 'bridge.hello', protocol: 1, resumeCode: 'ABCDEF' });
    expect(codes[0]).toBe('ABCDEF');
  });

  it('passes the game\'s club choice to the launch monitor', async () => {
    const { relay, sim, codes } = await setup();
    await waitFor(() => codes.length > 0);
    const seen: unknown[] = [];
    sim.on('response', (r) => seen.push(r));
    relay.broadcast({ type: 'player', player: { handed: 'RH', club: 'PT' } });
    await waitFor(() => seen.length > 0);
    expect(seen[0]).toMatchObject({ Code: 201, Player: { Handed: 'RH', Club: 'PT' } });
  });

  it('queues shots while the relay is down and sends them after reconnecting', async () => {
    const { relay, sim, codes } = await setup();
    await waitFor(() => codes.length > 0);
    relay.dropAll();
    const rng = createRng(2);
    await sim.send(generateShot({ club: findClub('7I')!, shotNumber: 1, rng }));
    await waitFor(() => codes.length > 1, 5000);
    await waitFor(() => relay.received.some((m) => m.type === 'bridge.shot'));
    // Monitor status is re-sent after re-pairing so the game knows a monitor is attached.
    expect(relay.received.some((m) => m.type === 'bridge.monitor' && m.connected)).toBe(true);
  });
});

describe('toBridgeUrl', () => {
  it('turns site addresses into the bridge WebSocket endpoint', () => {
    expect(toBridgeUrl('https://play.example.com')).toBe('wss://play.example.com/ws/bridge');
    expect(toBridgeUrl('http://localhost:8080')).toBe('ws://localhost:8080/ws/bridge');
    expect(toBridgeUrl('play.example.com')).toBe('wss://play.example.com/ws/bridge');
    expect(toBridgeUrl('ws://10.0.0.5:8080/custom')).toBe('ws://10.0.0.5:8080/custom');
  });
});
