/**
 * Messages exchanged over WebSocket between the bridge, the CloudLinks relay
 * server and the browser game. Each WebSocket message is one JSON object.
 *
 * Flow:
 *   bridge  -> relay  : bridge.hello            (relay answers bridge.welcome with a pairing code)
 *   bridge  -> relay  : bridge.shot             (relay answers bridge.ack and forwards to viewers)
 *   viewer  -> relay  : viewer.hello {code}     (relay answers viewer.welcome or error)
 *   relay   -> viewer : shot, bridge.status
 *   viewer  -> relay  : viewer.player           (forwarded to the bridge as player info)
 */
import type { Shot } from './shot.js';
import type { Handedness } from './openConnect.js';

export const RELAY_PROTOCOL_VERSION = 1;
export const RELAY_BRIDGE_PATH = '/ws/bridge';
export const RELAY_VIEWER_PATH = '/ws/viewer';
/** Messages above this size are rejected by the relay. */
export const RELAY_MAX_MESSAGE_BYTES = 16 * 1024;

export interface PlayerInfo {
  handed: Handedness;
  /** Club code as Open Connect uses it, such as DR, 7I or PT. */
  club: string;
}

// Bridge -> relay
export interface BridgeHello {
  type: 'bridge.hello';
  protocol: number;
  bridgeVersion: string;
  /** Pairing code from an earlier session; the relay reuses it when free. */
  resumeCode?: string;
}
export interface BridgeShot {
  type: 'bridge.shot';
  shot: Shot;
}
export interface BridgeMonitorStatus {
  type: 'bridge.monitor';
  connected: boolean;
  ready?: boolean;
  ballDetected?: boolean;
}
export type BridgeToRelay = BridgeHello | BridgeShot | BridgeMonitorStatus;

// Relay -> bridge
export interface BridgeWelcome {
  type: 'bridge.welcome';
  code: string;
}
export interface BridgeAck {
  type: 'bridge.ack';
  shotId: string;
  /** Number of viewers the shot was delivered to. */
  viewers: number;
}
export interface RelayPlayer {
  type: 'player';
  player: PlayerInfo;
}
export interface RelayError {
  type: 'error';
  message: string;
}
export type RelayToBridge = BridgeWelcome | BridgeAck | RelayPlayer | RelayError;

// Viewer (browser) -> relay
export interface ViewerHello {
  type: 'viewer.hello';
  protocol: number;
  code: string;
}
export interface ViewerPlayer {
  type: 'viewer.player';
  player: PlayerInfo;
}
export type ViewerToRelay = ViewerHello | ViewerPlayer;

// Relay -> viewer
export interface ViewerWelcome {
  type: 'viewer.welcome';
  code: string;
  bridgeConnected: boolean;
}
export interface RelayShot {
  type: 'shot';
  shot: Shot;
  /** Relay receive time in ms since epoch, for latency measurement. */
  relayedAt: number;
}
export interface RelayBridgeStatus {
  type: 'bridge.status';
  connected: boolean;
  monitorConnected?: boolean;
  ready?: boolean;
  ballDetected?: boolean;
}
export type RelayToViewer = ViewerWelcome | RelayShot | RelayBridgeStatus | RelayError;

/** Pairing codes avoid look-alike characters (0/O, 1/I/L). */
export const PAIRING_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const PAIRING_CODE_LENGTH = 6;

export function isPairingCode(v: unknown): v is string {
  if (typeof v !== 'string' || v.length !== PAIRING_CODE_LENGTH) return false;
  for (const ch of v) if (!PAIRING_CODE_ALPHABET.includes(ch)) return false;
  return true;
}

export function normalizePairingCode(v: string): string {
  return v.trim().toUpperCase().replace(/[\s-]/g, '');
}
