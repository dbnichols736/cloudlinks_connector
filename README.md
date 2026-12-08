# CloudLinks connector

Open source bridge between golf launch monitors and the CloudLinks browser golf simulator.

Launch monitor software that speaks **GSPro Open Connect v1** connects to the bridge on
`127.0.0.1:921` exactly as it would to GSPro. The bridge converts each shot into the
CloudLinks shot format and forwards it over a secure WebSocket to the CloudLinks relay
server, which pushes it to the player's browser.

```
launch monitor app --(Open Connect, TCP 921)--> bridge --(WebSocket)--> relay server --> browser
```

## Packages

| Package | What it is |
| --- | --- |
| [`@cloudlinks/shot-format`](packages/shot-format) | The versioned shot record (`cloudlinks.shot/1`), Open Connect v1 types and conversion, and the bridge/relay/browser WebSocket protocol |
| [`@cloudlinks/bridge`](packages/bridge) | The bridge: Open Connect server plus relay client, with a command-line interface |
| [`@cloudlinks/simulator`](packages/simulator) | A shot simulator that pretends to be a launch monitor, for testing without hardware |

## Try it on Windows

Needs [Node.js 22 or newer](https://nodejs.org/).

```powershell
git clone https://github.com/dbnichols736/cloudlinks_connector.git
cd cloudlinks_connector
npm install

# Terminal 1: start the bridge (prints shots locally)
npm run bridge

# Terminal 2: hit five 7-irons, one every 3 seconds
npm run sim -- --club 7I --count 5 --interval 3
```

To send shots to a relay server, start the bridge with its address. The address and the
pairing code are saved in `%APPDATA%\CloudLinks\bridge.json`, so next time `npm run bridge`
is enough:

```powershell
npm run bridge -- --relay http://<server>:8080
```

The bridge prints a six-character pairing code; enter it on the relay's test page to watch
shots arrive.

If port 921 is busy (for example GSPro is running), close the other app or use `--port`.
Windows may ask to allow Node.js through the firewall; local-only use (the default
`127.0.0.1`) doesn't need it.

### Simulator options

```
npm run sim -- --help
  --club <code>     DR, W3, W5, H4, I4-I9, PW, GW, SW, LW, PT; "bag" cycles clubs,
                    "game" uses the club the game selects
  --count <n>       Number of shots, 0 for no limit
  --interval <s>    Seconds between shots
  --shape <shape>   straight, draw, fade, hook, slice, random
  --skill <level>   tour, scratch, average, beginner
  --seed <n>        Repeatable shots
```

Simulated numbers are realistic test inputs, not reference data for tuning ball flight.

## Shot format

All values are SI units (m/s, metres, degrees, rpm). Positive directions are to the right,
seen from behind the ball. See [`shot.ts`](packages/shot-format/src/shot.ts).

```json
{
  "schema": "cloudlinks.shot/1",
  "id": "5f1c…",
  "capturedAt": "2026-12-08T00:00:00.000Z",
  "source": { "kind": "open-connect", "deviceId": "GSPro LM 1.1", "shotNumber": 13 },
  "ball": {
    "speedMps": 65.938, "launchAngleDeg": 14.3, "launchDirectionDeg": 2.3,
    "totalSpinRpm": 3250, "spinAxisDeg": -13.2, "backSpinRpm": 3164.2, "sideSpinRpm": -742.1,
    "monitorCarryM": 234.54
  }
}
```

## Development

```bash
npm install
npm run typecheck   # TypeScript project build
npm test            # Vitest: unit tests plus simulator -> bridge -> relay tests over real sockets
npm run build       # Compile to packages/*/dist
```

CI runs typecheck and tests on Ubuntu and Windows for every pull request.

Recorded Open Connect messages live in [`fixtures/open-connect`](fixtures/open-connect). Add a
recording from each real launch monitor as it is tested.

## License

MIT. GSPro and Open Connect are names of their respective owner; this project is not
affiliated with or endorsed by GSPro.
