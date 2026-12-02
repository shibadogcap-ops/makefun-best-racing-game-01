# VELVET APEX

An original top-down 2D canvas racing game: three laps of the Apex Circuit against four AI
rivals, drifting, tyre stacks, kerbs, and a proper 3-2-1-GO start.

## How to play

- Arrows or WASD: drive (up = throttle, down = brake/reverse, left/right = steer)
- Space: handbrake drift (smoke and skid marks show the slide)
- Esc or P: pause — R: restart the race — Enter: confirm menus
- Mouse works too: click buttons and cars on the select screen

The race counts a lap only after you clear all eight checkpoints around the circuit, so
cutting corners will not work. Early braking pays off in the corners; the field rubber-bands
to keep the pack close.

## Run it

```
node serve.ts          # then open http://localhost:8080
```

Static files only — no build step, no network requests at runtime.

## Build

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` copies `game/` and `screenshots/` to the output directory and writes
`dossier.json` for the make.fun judge.

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/shibadogcap-ops/makefun-best-racing-game-01/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/shibadogcap-ops/makefun-best-racing-game-01/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
