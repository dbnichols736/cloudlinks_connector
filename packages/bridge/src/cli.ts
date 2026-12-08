#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { OPEN_CONNECT_DEFAULT_PORT } from '@cloudlinks/shot-format';
import { Bridge, BRIDGE_VERSION } from './bridge.js';
import { defaultConfigPath, loadConfig, saveConfig, toBridgeUrl } from './config.js';
import { describeShot } from './format.js';

const HELP = `CloudLinks bridge ${BRIDGE_VERSION}

Receives shots from launch monitor software that speaks GSPro Open Connect v1
and forwards them to the CloudLinks relay server.

Usage: cloudlinks-bridge [options]

  --relay <url>    Relay server, e.g. https://cloudlinks.example.com or ws://localhost:8080
                   (saved for next time; omit to only print shots locally)
  --port <n>       Open Connect port to listen on (default ${OPEN_CONNECT_DEFAULT_PORT})
  --host <addr>    Address to listen on (default 127.0.0.1; 0.0.0.0 for monitors on another PC)
  --new-code       Ask the relay for a new pairing code instead of reusing the last one
  --config <file>  Settings file (default ${defaultConfigPath()})
  -h, --help       Show this help
`;

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      relay: { type: 'string' },
      port: { type: 'string' },
      host: { type: 'string' },
      'new-code': { type: 'boolean', default: false },
      config: { type: 'string' },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  if (values.help) {
    process.stdout.write(HELP);
    return;
  }

  const configFile = values.config ?? defaultConfigPath();
  const config = await loadConfig(configFile);
  const relayInput = values.relay ?? config.relayUrl;
  const relayUrl = relayInput ? toBridgeUrl(relayInput) : undefined;
  const port = values.port ? Number(values.port) : OPEN_CONNECT_DEFAULT_PORT;
  if (!Number.isInteger(port) || port <= 0 || port > 65535) throw new Error(`Invalid port: ${values.port}`);

  const resumeCode = values['new-code'] ? undefined : config.pairingCode;
  const bridge = new Bridge({
    port,
    ...(values.host && { host: values.host }),
    ...(relayUrl && { relayUrl }),
    ...(resumeCode && { resumeCode }),
  });

  const log = (msg: string): void => console.log(`${new Date().toLocaleTimeString()}  ${msg}`);

  bridge.on('listening', (a) => log(`Listening for Open Connect shots on ${a.address}:${a.port}`));
  bridge.on('monitor', (s) => {
    if (!s.connected) log('Launch monitor disconnected');
    else log(`Launch monitor ${s.deviceId ?? 'connected'}${s.ready === undefined ? '' : s.ready ? ' · ready' : ' · not ready'}`);
  });
  bridge.on('shot', (shot) => log(`Shot ${describeShot(shot)}`));
  bridge.on('invalid', (errors) => log(`Ignored a message: ${errors.join('; ')}`));
  bridge.on('relayConnected', () => log(`Connected to relay ${relayUrl}`));
  bridge.on('relayDisconnected', (r) => log(`Relay disconnected (${r}); retrying`));
  bridge.on('relayError', (m) => log(`Relay error: ${m}`));
  bridge.on('delivered', (_id, viewers) =>
    log(viewers > 0 ? `  delivered to ${viewers} screen${viewers === 1 ? '' : 's'}` : '  no screen paired yet'),
  );
  bridge.on('player', (p) => log(`Player ${p.handed}, club ${p.club}`));
  bridge.on('paired', (code) => {
    log(`Pairing code: ${code}  (enter it in the game to see your shots)`);
    void saveConfig({ ...config, ...(relayInput && { relayUrl: relayInput }), pairingCode: code }, configFile).catch(
      (err: Error) => log(`Could not save settings: ${err.message}`),
    );
  });

  try {
    await bridge.start();
  } catch (err) {
    const e = err as NodeJS.ErrnoException;
    if (e.code === 'EADDRINUSE') {
      console.error(
        `Port ${port} is already in use. Close GSPro or any other app using it, or run with --port <n> ` +
          `and point your launch monitor software at that port.`,
      );
      process.exitCode = 1;
      return;
    }
    throw err;
  }
  if (!relayUrl) log('No relay set; shots are only printed here. Use --relay <url> to send them to the game.');

  const shutdown = (): void => {
    log('Stopping');
    void bridge.stop().then(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err: Error) => {
  console.error(err.message);
  process.exitCode = 1;
});
