import { mkdir, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { RELAY_BRIDGE_PATH } from '@cloudlinks/shot-format';

export interface BridgeConfig {
  relayUrl?: string;
  /** Last pairing code, reused so the browser stays paired across restarts. */
  pairingCode?: string;
}

/** %APPDATA%\CloudLinks on Windows, ~/.config/cloudlinks elsewhere. */
export function defaultConfigPath(): string {
  const base =
    process.platform === 'win32'
      ? path.join(process.env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Roaming'), 'CloudLinks')
      : path.join(process.env.XDG_CONFIG_HOME ?? path.join(os.homedir(), '.config'), 'cloudlinks');
  return path.join(base, 'bridge.json');
}

export async function loadConfig(file = defaultConfigPath()): Promise<BridgeConfig> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as BridgeConfig;
  } catch {
    return {};
  }
}

export async function saveConfig(config: BridgeConfig, file = defaultConfigPath()): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(config, null, 2) + '\n', 'utf8');
}

/** Accepts http(s)/ws(s) URLs, with or without the bridge path. */
export function toBridgeUrl(input: string): string {
  const url = new URL(input.includes('://') ? input : `https://${input}`);
  if (url.protocol === 'http:') url.protocol = 'ws:';
  if (url.protocol === 'https:') url.protocol = 'wss:';
  if (url.pathname === '/' || url.pathname === '') url.pathname = RELAY_BRIDGE_PATH;
  return url.toString();
}
