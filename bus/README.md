# PittsburghDrive: City Bus mode

Drive a 40 ft low-floor transit bus (in the style of a Gillig Low Floor) from the
driver's seat, through a small city with narrow streets and cars parked on both sides.

This mode lives in its own folder, `bus/`, next to the original Horizon Drive game
(`index.html` in the main folder). The original game is unchanged.

## What's in it

- **The bus**: 40 ft long, 102 in wide, real wheelbase and turning circle. Inside: a
  nearly flat bus steering wheel that turns when you steer (1¾ turns each way), a
  speedometer, a D / N / R gear panel, turn-signal lights, a farebox, a switch
  console, seats and grab poles. Outside: a left mirror and a right mirror that
  really work. You can see the side of the bus and the traffic behind in them.
- **Driving**: the rear wheels follow the front ones like a real long bus, so
  you need to swing wide on turns. Engine power, automatic gearbox with idle
  creep, air brakes, a parking brake, and a front door. While the door is open,
  the bus won't move. Parked cars and buildings are solid. Hitting a curb
  bumps the bus and counts as a curb strike.
- **The city**: a 6 × 5 grid of streets.
  - Narrow two-way streets (10.4 m curb to curb) with a parking lane on each
    side, one travel lane each way and a double yellow center line.
  - One wide avenue (Forbes Ave) with two lanes each way, traffic lights at every
    intersection and bus stops.
  - One one-way street (Ross St) with ONE WAY signs.
  - Raised curbs with rounded corners, sidewalks, crosswalks, stop bars,
    all-way stop signs, street lights, trees, fire hydrants with no-parking
    space around them, and about 500 parked cars.

Everything is drawn in code. There are no image or model files to download.

## Files

```
pittsburghdrive/
├── index.html              ← original Horizon Drive game (unchanged)
└── bus/                    ← NEW: city bus mode
    ├── index.html          ← the page you open; has the HUD and the control list
    ├── README.md           ← this file
    ├── js/
    │   ├── main.js         ← starts everything: renderer, cameras, game loop, HUD
    │   ├── city.js         ← builds the streets, curbs, markings, signs, buildings, parked cars
    │   ├── bus.js          ← the bus: outside, cockpit, steering wheel, gauges, mirrors
    │   ├── physics.js      ← how the bus drives: engine, brakes, steering, collisions, curbs
    │   ├── controls.js     ← keyboard and mouse
    │   ├── sound.js        ← engine hum, horn and turn-signal clicks
    │   └── textures.js     ← asphalt, concrete, windows, signs (drawn on a canvas)
    └── vendor/             ← Three.js 0.187 (the 3D library), copied in so no internet is needed
        ├── three.module.js
        ├── three.core.js
        ├── addons/BufferGeometryUtils.js
        └── THREE-LICENSE
```

## How to run it on your computer

You can't just double-click `bus/index.html`. Browsers block a page opened
from a file from loading its other script files. You need a tiny local web
server. Pick **one** of these:

### Option 1: Python (Mac, Linux and most Windows PCs)

1. Open a terminal (Mac: **Terminal** app; Windows: **Command Prompt** or **PowerShell**).
2. Go to the folder where you cloned the repo, for example:
   ```
   cd Documents/pittsburghdrive
   ```
3. Start the server:
   ```
   python3 -m http.server 8000
   ```
   On Windows, if that doesn't work, try `py -m http.server 8000` or `python -m http.server 8000`.
   If none of them work, install Python from https://www.python.org/downloads/ (on Windows,
   tick "Add Python to PATH" in the installer) and try again.
4. Open **http://localhost:8000/bus/** in Chrome or Edge.
5. When you're done, go back to the terminal and press **Ctrl + C** to stop the server.

### Option 2: Node.js

If you have Node.js installed, run this in the repo folder instead of step 3:
```
npx http-server -p 8000
```
Then open **http://localhost:8000/bus/**.

### Option 3: VS Code

Install the **Live Server** extension, open the repo folder in VS Code,
right-click `bus/index.html` and choose **Open with Live Server**.

### On GitHub Pages

If GitHub Pages is turned on for the repo, the bus mode is at
`https://<your-username>.github.io/pittsburghdrive/bus/`.

## Controls

| Key / mouse | Action |
| --- | --- |
| W / ↑ | Gas |
| S / ↓ | Brake |
| A, D / ←, → | Turn the steering wheel |
| 1 or F | Drive (D) |
| 2 or N | Neutral (N) |
| 3 or R | Reverse (R). Stop first. |
| Space | Parking brake on/off. **It's on when you start.** |
| O | Open / close the front door. The bus won't move while it's open. |
| Z / X / B | Left signal / right signal / hazards |
| H | Horn |
| Right mouse button + drag | Look around |
| Left click | Turn on **mouse driving** (Esc turns it off) |
| Q / E (hold) | Glance at the left / right mirror |
| Mouse wheel / V | Zoom / reset the view |
| C | Switch between cockpit and outside camera |
| Backspace | Go back to the first bus stop |
| M | Sound on / off |
| Tab | Show / hide the controls |

### Mouse driving

Left-click in the game to turn mouse driving on. The mouse pointer disappears and:

- **Move the mouse left / right** to turn the steering wheel. The wheel stays where
  you leave it, like holding a real wheel. A dot at the bottom of the screen shows
  the wheel's position.
- **Move the mouse up** for gas, **down** for brake. It works like a lever: it stays
  where you leave it. Move back to the middle (white line on the bar) to coast.
- **Hold the right mouse button** to look around without steering.
- Press **Esc** to leave mouse driving. The gas is released automatically.

You can still use the keyboard while mouse driving.

## Tips for driving a 40 ft bus

- The parking brake is on at the start. Press **Space** to release it.
  The bus creeps forward slowly with no gas, like a real automatic bus.
- You start pulled in at a bus stop. Turn on your left signal (**Z**),
  check the left mirror (**Q**), then pull out.
- On turns, drive forward past the corner before you turn the wheel. Otherwise
  the rear wheels cut across the curb. On narrow streets you'll have to use
  part of the other lane for right turns, like real bus drivers do.

## Changing things

- **City layout**: at the top of `bus/js/city.js` are the lists `NS_STREETS`
  and `EW_STREETS`. Each street has a position (`c`, in metres) and a type
  (`two`, `avenue` or `oneway`). Change or add entries and reload the page.
  Street widths are in `STREET_TYPES` in the same file.
- **How the bus drives**: the numbers at the top of `bus/js/physics.js` (power,
  braking, steering lock and so on).
- **Destination sign text**: search for `DRIVER TRAINING` in `bus/js/bus.js`.
- **Low-end computers**: open `http://localhost:8000/bus/?q=low` for a lighter version without shadows.
