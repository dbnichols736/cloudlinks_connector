#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { OPEN_CONNECT_DEFAULT_PORT } from '@cloudlinks/shot-format';
import { CLUBS, SKILLS, findClub, type ClubProfile, type SkillLevel } from './clubs.js';
import { createRng, generateShot, heartbeatMessage, type ShotShape } from './generate.js';
import { OpenConnectClient } from './openConnectClient.js';

const SHAPES: ShotShape[] = ['straight', 'draw', 'fade', 'hook', 'slice', 'random'];

const HELP = `CloudLinks shot simulator

Pretends to be a launch monitor: connects to an Open Connect server (the
CloudLinks bridge, port ${OPEN_CONNECT_DEFAULT_PORT}) and sends realistic shots.

Usage: cloudlinks-sim [options]

  --club <code>     Club to hit: ${CLUBS.map((c) => c.code).join(', ')}
                    "bag" cycles through the bag, "game" uses the club the game selects (default 7I)
  --count <n>       Number of shots, 0 for no limit (default 1)
  --interval <s>    Seconds between shots (default 5)
  --shape <shape>   ${SHAPES.join(', ')} (default random)
  --skill <level>   ${Object.keys(SKILLS).join(', ')} (default scratch)
  --putt <mph>      Ball speed for putts (default 7)
  --seed <n>        Random seed, for repeatable shots
  --host <addr>     Bridge address (default 127.0.0.1)
  --port <n>        Bridge port (default ${OPEN_CONNECT_DEFAULT_PORT})
  -h, --help        Show this help
`;

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      club: { type: 'string', default: '7I' },
      count: { type: 'string', default: '1' },
      interval: { type: 'string', default: '5' },
      shape: { type: 'string', default: 'random' },
      skill: { type: 'string', default: 'scratch' },
      putt: { type: 'string', default: '7' },
      seed: { type: 'string' },
      host: { type: 'string', default: '127.0.0.1' },
      port: { type: 'string', default: String(OPEN_CONNECT_DEFAULT_PORT) },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  if (values.help) {
    process.stdout.write(HELP);
    return;
  }

  const clubArg = values.club.toLowerCase();
  const fixedClub = clubArg === 'bag' || clubArg === 'game' ? undefined : findClub(values.club);
  if (clubArg !== 'bag' && clubArg !== 'game' && !fixedClub) throw new Error(`Unknown club: ${values.club}`);
  if (!SHAPES.includes(values.shape as ShotShape)) throw new Error(`Unknown shape: ${values.shape}`);
  if (!(values.skill in SKILLS)) throw new Error(`Unknown skill level: ${values.skill}`);
  const count = Number(values.count);
  const intervalMs = Number(values.interval) * 1000;
  const seed = values.seed ? Number(values.seed) : Math.floor(Math.random() * 2 ** 31);
  const rng = createRng(seed);

  const client = new OpenConnectClient(values.host, Number(values.port));
  try {
    await client.connect();
  } catch (err) {
    throw new Error(
      `Could not connect to ${values.host}:${values.port} (${(err as Error).message}). Is the bridge running?`,
    );
  }
  console.log(`Connected to ${values.host}:${values.port} · seed ${seed}`);

  let gameClub: ClubProfile = findClub('7I')!;
  let handed: 'RH' | 'LH' = 'RH';
  client.on('response', (r) => {
    if (r.Code === 201 && r.Player) {
      handed = r.Player.Handed;
      gameClub = findClub(r.Player.Club) ?? gameClub;
      console.log(`Game selected ${r.Player.Handed} ${r.Player.Club}`);
    }
  });
  client.on('close', () => {
    console.log('Bridge closed the connection');
    process.exit(1);
  });

  let shotNumber = 0;
  const heartbeat = setInterval(() => {
    void client.send(heartbeatMessage(shotNumber)).catch(() => {});
  }, 10_000);

  for (let i = 0; count === 0 || i < count; i++) {
    if (i > 0) await sleep(intervalMs);
    const club =
      fixedClub ?? (clubArg === 'bag' ? CLUBS.filter((c) => c.code !== 'PT')[i % (CLUBS.length - 1)]! : gameClub);
    shotNumber++;
    const msg = generateShot({
      club,
      shotNumber,
      skill: values.skill as SkillLevel,
      shape: values.shape as ShotShape,
      handed,
      puttSpeedMph: Number(values.putt),
      rng,
    });
    const b = msg.BallData!;
    const res = await client.send(msg);
    console.log(
      `#${shotNumber} ${club.name.padEnd(14)} ball ${b.Speed} mph · launch ${b.VLA}° · HLA ${b.HLA}° · ` +
        `spin ${b.TotalSpin} rpm · axis ${b.SpinAxis}°  -> ${res.Code} ${res.Message}`,
    );
  }

  clearInterval(heartbeat);
  client.removeAllListeners('close');
  client.close();
}

main().catch((err: Error) => {
  console.error(err.message);
  process.exitCode = 1;
});
