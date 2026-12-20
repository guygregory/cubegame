# CubeGame

A browser rhythm arcade game for GAN Bluetooth smart cubes. Turn the indicated face as each tile crosses the glowing target. Play through the whole song, even after a miss.

## Playing

Open the site in a Web Bluetooth browser over HTTPS or on localhost. Chrome and Edge on supported desktops and Chrome on Android are the primary targets. Browser, OS and Bluetooth hardware support vary. On devices without Web Bluetooth, **Tracks → Preview** plays a watch-only excerpt.

1. Wake your cube, disconnect any other cube apps and select **Connect Cube**. Choose the cube in the Bluetooth picker. If the browser cannot read its Bluetooth MAC address, enter the address on the pairing prompt. The game does not store it.
2. Hold the white center up and green center facing you. Check that a right turn and its inverse register as `R` and `R′`, or skip the check. Keep that grip. A scrambled cube works.
3. Choose a track and difficulty. **Arrows** start on for Easy and off for Hard. **Preview** shows how the turns line up with the music. **Play** starts a four-beat count-in.
4. Turn a face a quarter turn clockwise as you look directly at that face. A prime (′) means counterclockwise. Match the center of the tile to the illuminated line near the bottom of the highway.

While connected, the title screen mirrors your cube’s stickers and turns. On cubes with a gyroscope it also follows your hand movements. Hold white up and green toward you when leaving the grip check and pressing **Play** or **Resume**. This sets the viewing angle without resetting your cube. To realign the view, hold this grip and open **Grip check** from the connected device menu.

| Face | R | U | F | L | D | B |
| --- | --- | --- | --- | --- | --- | --- |
| Position | Right | Up | Front | Left | Down | Back |
| Center | Red | White | Green | Orange | Yellow | Blue |
| Motion from the front | Right column ↑ | Top row ← | ↻ | Left column ↓ | Bottom row → | ↺ |

The small arrows show how the layer moves **from the player’s viewpoint**. For a back turn, picture the back layer through the green face. A prime reverses the arrow, so `R′` moves the right column down and `U′` moves the top row right. **How to play** shows all twelve cues.

Use **Arrows** on track selection or **Pause → Settings → Turn arrows** during a run. The browser remembers each difficulty separately. If local storage is unavailable, the settings last until you reload.

Easy uses R, U and F, typically every two to four beats. Hard uses all six faces with passages at one turn per beat. Each phrase includes its inverse. A perfect performance restores the cube to its initial state. If you miss, keep playing from wherever the cube is.

| Track | BPM | Easy turns | Hard turns |
| --- | ---: | ---: | ---: |
| Algorithm Shuffle | 135 | 122 | 212 |
| Algorithm Twist | 135 | 130 | 228 |
| Twist the Rhythm | 140 | 142 | 246 |

### Optional calibration

On **Grip check**, choose **Cube out of sync?**. Hold the white center up and green center toward you. Keep the cube still while it syncs.

- **Recenter & read cube** realigns the view and reads the pattern stored on the cube. This works even on a scrambled cube and clears any temporary correction.
- **My cube is solved** corrects the display for this connection only. Use this when all six physical faces are solved but the display looks scrambled. The cube’s memory stays unchanged.
- **Advanced · GAN reset** overwrites the sticker pattern on the physical cube. Other apps will see this change. Solve all six faces first, check the confirmation box and choose **Reset GAN cube**. Turning a face clears the confirmation. CubeGame requests the stored pattern again to check the result. If verification fails, reconnect and check the state in the GAN app.

### Timing and scoring

| Judgement | Easy | Hard | Points |
| --- | ---: | ---: | ---: |
| Perfect | ±100 ms | ±75 ms | 1,000 |
| Great | ±180 ms | ±140 ms | 750 |
| Good | ±280 ms | ±200 ms | 400 |
| Miss | Outside window | Outside window | 0 |

**Success** is the percentage of judged notes rated Perfect, Great or Good. Each counts as one hit. During play, the total includes only notes judged so far. At the end, it includes the whole track.

A wrong turn breaks the combo. You can still hit the note before its window closes. The multiplier becomes ×2 at 10, ×3 at 25 and ×4 at 50 consecutive hits. Letter grades use points earned as a percentage of possible points before multipliers. S starts at 95%, A at 90%, B at 80% and C at 70%. A full combo requires every note with no wrong turns.

- **Settings → Input delay** compensates for hardware timing. If on-beat turns register late, increase the value. For early turns, decrease it. Use speakers or wired headphones when checking timing.
- **Settings → Reduce motion** limits extra movement and particles. It defaults to the browser's motion preference.
- Use the pause button or Escape to pause. Switching tabs or losing the cube pauses the run automatically. Reconnect and select **Resume** for a new count-in. Reloading the page ends the run.

## Local development

Use Node.js 24 and npm. No backend, API keys or external asset server are required.

```sh
npm ci
npm run dev
```

Open the address Vite prints, normally `http://localhost:5173/`. A plain HTTP LAN address will generally block Web Bluetooth.

To simulate a cube **in development only**, open `http://localhost:5173/?sim` and select **Connect Cube**. Press R, U, F, L, D or B and hold Shift for a prime. Delete simulates a disconnect. The production build excludes this module.

### Checks

```sh
npm test
npx playwright install chromium
npm run test:browser
```

The unit suite checks all six charts, facelet permutations, arrow directions, timing windows, perspective, tile spacing, grading, multipliers and connection cleanup. The browser suite builds the production site and starts isolated servers on ports 4173 and 5175. It exercises real MP3 loading, the production Bluetooth gate, phone layouts, arrow settings, simulated play and recovery. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to an installed Chromium executable to use it instead of downloading Chromium.

For a manual release check, run `npm run build` and `npm run preview`. Open the local production URL in a supported browser and pair a physical cube. Check a scrambled start, R and R′, a complete Easy song, one-beat Hard passages, pause, reconnect and replay. Check the beginning, middle and end against the beat. Note your cube model, browser, audio output and any consistent early or late judgements.

### Authoring charts

The three MP3s are imported from `music/` by `src/audio/sound.ts`. Each entry in `src/charts/songs.ts` defines the tempo, first beat offset in milliseconds, end of the musical outro, preview beat and two lists of phrases.

Each phrase pairs a rhythm with a space-separated list of quarter turns. Use a plain apostrophe for inverse moves in source. For instance, `['slow', "R U R' U'"]` places four moves on beats 0, 4, 8 and 12 of the call. The compiler puts their reversed inverses on the same beats of the answer. Calls last 16 beats, or 8 beats for the short finale. Keep neighbouring timing windows separate and run the tests after editing.

The audio clock drives scoring and rendering. The highway moves at constant speed in world space. The rails, beat markers, tiles and target use one perspective projection in `src/rendering/plane.ts`. The tile center crosses the strike line at depth 1 on its scheduled beat. Labels stay upright for readability. Static lights and the track are painted once per layout.

The live cube uses Three.js rotations and a canvas renderer. The cube adapter uses the existing [gan-web-bluetooth](https://github.com/afedotov/gan-web-bluetooth) Gen2, Gen3 and Gen4 pairing path. Only the two arrow preferences persist across page loads.

## GitHub Pages

Play at [cubegame.guygregory.com](https://cubegame.guygregory.com/). Use HTTPS for Web Bluetooth.

1. In **Settings → Pages → Build and deployment**, choose **GitHub Actions** as the source.
2. Push the changes to `main`, or run **CubeGame Pages** from the Actions tab on `main`.
3. Check the build and deployment jobs. The workflow runs both test suites and publishes the static `dist/` artifact. The publish directory is ignored by Git.

Vite uses a relative base (`./`) so the same build loads assets from the custom domain root or a GitHub Pages project subdirectory.

The original GAN example's MIT notice remains in [LICENSE.txt](LICENSE.txt). The build generates `licenses.md` with dependency and font notices. The bundled music files are served as public assets when deployed.
