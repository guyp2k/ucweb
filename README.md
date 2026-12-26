# ucweb

A web remote for [Unfolded Circle](https://www.unfoldedcircle.com/) Remote 3 and Remote Two. Open it on a phone
or in a desktop browser to start and stop activities, use your activity pages and the remote's own pages, switch
lights and set thermostats, drive the D-pad, volume and transport buttons, play from your music library, browse
every entity and integration, and watch every remote's status live.

![ucweb on a desktop: the menu with the remote's pages, the status bar, activities and the Now Playing page](docs/screenshots/desktop.webp)

![The launcher with nothing running: a page of activities as large cards over its background](docs/screenshots/desktop-launcher.webp)

<p align="center">
  <img src="docs/screenshots/phone-now.webp" width="240" alt="Activity page with a media widget and its controls">
  <img src="docs/screenshots/phone-player.webp" width="240" alt="Full player with seek, transport, volume and source">
  <img src="docs/screenshots/phone-library.webp" width="240" alt="Library browser showing playlists">
</p>

The screenshots use made-up remotes, activities and music.

## Features

- **Menu**: the remote's own pages (the ones on its home screen, in the same order), then Entities and
  Integrations. On a wide screen the menu stays open beside the page and folds to icons only; on a phone or tablet the
  menu button opens it.
- **Activities**: every activity on each remote, with its live state (on, off, working, error). Tap to start,
  tap again to control, one tap to turn off.
- **Remote pages**: each page from the remote's home screen, such as Music, Lights, Thermostats or Cameras, with every
  entity on it as a live tile: switch lights and set their brightness, flip switches, set a thermostat's target and
  mode, open, stop and position blinds, press buttons, run macros (each says whether it would actually run), read sensors, pick an option, play and pause
  players (tap one for the full player), and start activities. Groups show as a titled block. Each tile offers only
  what that entity reports it supports.
- **Devices**: a remote device with its own pages or button mapping (an AV receiver, an IR device) opens in the
  Control panel like an activity, with its pages and the control pad sending that device's own commands.
- **Entities**: every entity on the remote in one searchable list, filtered by type, with the same live tiles.
- **Integrations**: every integration set up on the remote with its version, developer and live connection state,
  plus the installed drivers that have no device set up. Read only; setup data and tokens never leave the server.
- **Control pad**: D-pad and OK, back, home, menu, volume, mute, channel, play/pause, previous, next, stop and
  record. Each button sends exactly what the activity's own button mapping sends; buttons the activity does not
  use are dimmed, and buttons it does not have are hidden. Hold volume, channel or an arrow to repeat. A button
  with a long press in its mapping (marked with a small dot) sends that when held for half a second, and its normal
  press when let go sooner. On a
  desktop the keyboard works too: arrows, Enter, Backspace, + and -, M and Space. On a phone that can vibrate,
  every press gives a short buzz.
- **Activity pages**: the pages you built for each activity in the web configurator, laid out on the same grid.
  Swipe, use the arrows or dots, or press `[` and `]` to slide between them; the home button beside the page name (or
  `0`) slides back to the first page. A Pages | Controls switch (or `T` on a
  keyboard) flips between the pages and the control pad, and each browser remembers which one you use. The keyboard
  shortcuts for the pad work in both views. Buttons send exactly the command the
  page stores. Media widgets show artwork, title, artist and live progress, and sensor and select widgets show their
  current value, all updated live. Icons you uploaded to the remote are shown as they are there; the
  others are ucweb's own, picked from what the button does (the input it selects, the app it opens, the command it
  sends). The last page you looked at is remembered for each activity.
- **Page backgrounds** (remote firmware 2.14): the background image of the open page, or its activity's default, fills the
  whole window, with the scale, position and dimming chosen on the remote. Panels and buttons turn to glass over it, and
  ucweb dims the image further where the text would be hard to read. With nothing running, each page of the menu gets the
  image that carries its name in the set your activities use (next to `bg-watch.png`, a page called Music gets
  `bg-music.png`), or else the one its activities use most. A page with
  only media players and no image of its own gets the music image. While an activity runs, the background follows what
  you used last: a click in the menu shows that page's image, a swipe in the control panel shows the activity's.
- **Sharper backgrounds** (optional): the remote keeps pictures the size of its own screen, which look soft on a
  large one. Put a bigger copy with the same file name in the `backgrounds` folder inside ucweb's config folder
  (`/config/backgrounds`) and ucweb shows that instead. A copy named with `.wide` before the extension
  (`bg-watch.wide.png`) is shown when the window is wider than it is tall. The remote's picture is used for anything the
  folder does not have, so nothing changes until you add files. Files are read as they are asked for, so new ones show
  within an hour, or at once after a reload with the cache cleared.
- **Launcher**: with nothing running, a page of activities is a grid of large cards, or compact ones if you prefer, one
  tap to start.
- **Side by side on a wide screen**: a page with a full-width player shows the player on the left and its buttons on the
  right. Other pages keep the arrangement of the remote.
- **Toggle and color wheel widgets** (remote firmware 2.15): a toggle shows whether a light, switch, player,
  thermostat or remote device is on, or a player's mute or shuffle, and flips it. A color wheel shows a light's color
  and sets the one you pick, leaving its brightness alone. If the remote does not confirm a change within a few
  seconds, the widget goes back to what the remote last reported.
- **Media widgets** carry their own controls like the remote app: previous, play and pause, next, shuffle, repeat and
  a source picker, each shown only when the player supports it. A widget set to hide its controls on the remote
  (firmware 2.15) hides shuffle, repeat, library and source here too.
- **Radio covers** (optional): with [Rabbit Hole](https://github.com/guyp2k/RabbitHole-Fork) on your network, a radio song
  played by Roon shows its own album cover instead of the station's logo.
- **Library**: the library button on a media widget (or in the full player) browses the player's own library, such as
  Spotify playlists or Roon's Library, Radio and TIDAL, with artwork and paging. Tap a folder to open it, tap play to
  play it, and use the menu for Play next or Add to queue when the player offers them. ucweb only plays items the
  player just listed.
- **Player**: tap a media widget's artwork for the full player: large artwork, title, artist and album, a seek bar, play and
  pause, previous, next, stop, shuffle, repeat, volume and source. It offers only the controls that player reports it
  supports, and the server checks every command against that list before sending it.
- **Live status**: connection, battery level and charging, power supply, power mode (awake, idle, low power,
  asleep) and the device's model and firmware, updated as they change. When the battery cannot be read right now,
  or the remote is offline, the last reading is shown dimmed with its age ("Last read 4 min ago") instead of n/a.
- **Several remotes**: switch between them at the top of the page.
- **PIN sign-in**: one PIN for the whole app, kept as a scrypt hash. A browser stays signed in for 30 days.
- **Themes**: Mindshovel Colorful, Mindshovel Colorful Light, Mindshovel Dark, Mindshovel Light, Mindshovel Blue,
  Mindshovel Dark Orange, Obsidian & Copper, Graphite & Brass and Miyara (the default), the same set as
  [brookwoodav.com](https://brookwoodav.com). Each browser keeps its own choice.

ucweb only controls. It never changes a remote's configuration: use the remote's web configurator for that.
Select widgets on activity pages show their current option but can't change it (select tiles on the remote's
pages can), and numpad items are not drawn: no page on the remotes this was built against uses either. Outside
a color wheel widget, lights offer on, off and brightness, not color or color temperature.

## How it works

A small Node server holds one API key per remote, keeps a live WebSocket connection to each remote's Core API,
and serves the web app. The browser talks only to ucweb, never to the remotes, so the keys never leave the
server. The server sends only these kinds of command: start or stop an activity, press a button that the activity
or remote device maps, press an item on one of their pages, drive a media player (only the controls it reports),
control a light, switch, thermostat, cover, button, macro, select or remote device within what it reports it
supports, and reboot or power off the remote. It looks the command up itself, so a browser can only name a button,
a page item or one of those actions, never send an arbitrary command to your devices. Integration listings carry
only names, versions and states: setup data, such as a Home Assistant token, is dropped on the server. Album art is fetched by the server from the address
the player reports, without the API key, and only image types are passed on. If you set a Rabbit Hole address, the server
also reads Rabbit Hole's status when a radio song starts, and fetches the cover from the address Rabbit Hole gives.

## Install

You need:

- One or more Unfolded Circle remotes on your network, and each one's **web-configurator PIN**: the PIN you use to
  sign in to the remote's web configurator.
- A machine that runs Docker on the same network as the remotes: Unraid, a NAS, a Raspberry Pi, any Linux box.

Give each remote a fixed IP address in your router first, so ucweb can always find it.

### 1. Run the container

Start ucweb with your remotes' addresses and a folder for its settings and keys as `/config`:

```sh
docker run -d --name ucweb --init --restart unless-stopped \
  -p 8080:8080 \
  -v /path/to/ucweb:/config \
  -e UC_REMOTES=192.168.1.20,192.168.1.21 \
  ghcr.io/guyp2k/ucweb:latest
```

Or with Compose:

```yaml
services:
  ucweb:
    image: ghcr.io/guyp2k/ucweb:latest
    init: true
    restart: unless-stopped
    ports:
      - "8080:8080"
    volumes:
      - /path/to/ucweb:/config
    environment:
      UC_REMOTES: 192.168.1.20,192.168.1.21
```

Until step 2 is done, the log says `No API key for ...` for each remote. That is expected.

#### On Unraid, step by step

1. Install the template. In a terminal on the server (the `>_` button at the top of the web UI):

   ```sh
   wget -O /boot/config/plugins/dockerMan/templates-user/my-ucweb.xml \
     https://raw.githubusercontent.com/guyp2k/ucweb/main/unraid/ucweb.xml
   ```

2. Open **Docker**, then **Add Container**, and pick **ucweb** under *User templates*.
3. Fill in **Remotes** with your remotes' IP addresses, comma separated. Leave **Config** at
   `/mnt/user/appdata/ucweb`.
4. Choose the network. **Bridge** serves ucweb on the server's IP at the **Web UI port** (8080). A custom network
   such as `br0` gives ucweb its own IP address, served on port 8080. Either works; the custom network keeps port
   8080 free on the server.
5. Optional, under *Show more settings*: the **Default theme** for browsers that have not picked one, and the **Rabbit
   Hole address** for [radio covers](#radio-covers). PUID 99 and PGID 100 are Unraid's defaults; keep them.
6. **Apply**.

### 2. Create an API key on each remote

```sh
docker exec -it ucweb npm run create-key
```

```text
Web-configurator PIN for Living Room (192.168.1.20):
Created the ucweb key for Living Room and stored it in /config/keys/Remote3-a1b2c3.key.
The key in /config/keys/Remote3-a1b2c3.key works on Living Room (192.168.1.20).
Web-configurator PIN for Bedroom (192.168.1.21):
...
ucweb picks the keys up on its own within 30 seconds; no restart needed.
```

It goes through every remote in `UC_REMOTES`, asks for that remote's web-configurator PIN (it is not saved),
creates an API key named `ucweb` and saves it as `/config/keys/<remote hostname>.key`. Remotes whose key already
works are skipped. ucweb connects to each remote on its own as soon as its key is there: the log shows
`connected to <remote name>`. On Unraid you can also click the ucweb icon on the Docker page, choose **Console**,
and run `npm run create-key`.

- `npm run create-key -- 192.168.1.20` does one remote.
- `npm run create-key -- --check` tests the stored keys without changing anything.
- `npm run create-key -- --replace` revokes the old `ucweb` key and issues a new one, for example after a remote
  was reset.

The key has admin scope on that remote: treat the files like passwords.

### 3. Set the PIN

ucweb asks for its own PIN before anyone can use it. Set it once:

```sh
docker exec -it ucweb npm run set-pin
```

On Unraid you can also click the ucweb icon on the Docker page, choose **Console**, and run `npm run set-pin`.

Then open `http://<server>:8080/` (or the container's own IP on a custom network) and sign in:

<p align="center"><img src="docs/screenshots/login.webp" width="560" alt="PIN sign-in page"></p>

Run `set-pin` again any time to change the PIN; that signs every browser out. Add the page to your phone's home
screen and it opens full screen like an app.

## Using ucweb

**Menu.** The menu lists the remote's pages in the order the remote shows them, with the number of items on each,
then **Entities** and **Integrations**. Each browser remembers the last screen per remote. On a desktop the menu
stays open on the left, and the button at its top folds it to icons; on a phone, tap the menu button at the top left
and it slides in.

<p align="center">
  <img src="docs/screenshots/phone-menu.webp" width="200" alt="Menu with the remote's pages, Entities and Integrations">
  <img src="docs/screenshots/phone-lights.webp" width="200" alt="Lights page with light, switch, blinds and macro tiles">
  <img src="docs/screenshots/phone-climate.webp" width="200" alt="Climate page with a thermostat and sensors">
</p>

**Remote pages.** A light shows a switch and, if it dims, a brightness slider. A thermostat shows the current
temperature, steps the target with minus and plus (sent once you stop tapping) and picks its mode from the modes it
supports. Blinds open, stop, close and move to a position. A player tile shows what is playing with its controls;
tap it for the full player. A remote device with its own pages shows **Open controls**: tap it to drive that device
in the Control panel, and the close button there hands the panel back to the running activity.

A macro tile shows the remote's own pre-flight check under its name: **Ready** with its step count, **Has no steps**,
**Runs nothing** when every step points at something deleted, or **Won't run** with the reason, such as an
integration that is not connected. Five steps blocked by one cause show as one reason. The check reads only, so
**Run** always stays available. It is redone a minute after it was read and whenever an integration changes.

![The Lights page on a desktop with the menu and the Control panel](docs/screenshots/desktop-lights.webp)

**Activities.** Every activity on the selected remote, with its live state. Tap one that is off to start it, tap a
running one to control it, and use **Turn off** to stop it. Switch remotes with the tabs at the top; each tab shows
that remote's battery.

**Pages and controls.** A running activity shows its pages, laid out on the grid you built in the web configurator,
or the control pad. The **Pages | Controls** switch flips between them (`T` on a keyboard). Swipe, use the arrows
or dots, or press `[` and `]` to change page; the house button beside the page name (or `0`) goes back to the first
page. ucweb remembers the last page per activity.

<p align="center">
  <img src="docs/screenshots/phone-sources.webp" width="200" alt="Sources page with input and output icons">
  <img src="docs/screenshots/phone-status.webp" width="200" alt="Sensor tiles and buttons">
  <img src="docs/screenshots/phone-apps.webp" width="200" alt="Apps page">
  <img src="docs/screenshots/phone-controls.webp" width="200" alt="Control pad with D-pad, volume, channel and transport">
</p>

**Icons.** Activities, entities, integrations and page buttons show the icon images uploaded to the remote. Logos keep
their colors; a one-color drawing, such as a white HDMI plug, takes the theme's text color so it stays visible on light
themes. An activity,
entity or integration without an image, or with one the remote no longer has, gets a colored tile with a white drawing
for its kind: player, remote, sensor, switch and so on. On page buttons ucweb draws its own in the current theme, from
what the button does: the input it selects (HDMI, USB, optical, RCA, XLR, Bluetooth...) or the command it sends (home,
back, menu, settings). An app without an image appears by name. Six built-in
integrations come without an image, so ucweb brings its own for them: Android TV, Apple TV, Bang & Olufsen, Global
Caché, Philips Hue and Roku.

**Media.** A media widget shows artwork, title, artist and live progress, with previous, play and pause, next,
shuffle, repeat, the library and the source picker underneath, each only when that player supports it. Tap the
artwork for the full player, with seek and volume. The library button browses the player's own library (playlists,
albums, radio) and plays or queues what you pick. The source button picks the player's input or output; for Spotify
that is the list of Spotify Connect devices.

<a id="radio-covers"></a>
**Radio covers.** Radio stations usually send only their logo. If you run
[Rabbit Hole](https://github.com/guyp2k/RabbitHole-Fork), set `UCWEB_RABBIT_HOLE_URL` to its address and a radio song shows
the album cover Rabbit Hole found for it. The station's logo shows first and the cover follows a few seconds later; if
Rabbit Hole does not know the song or does not answer, the logo stays.

- It works for radio played by Roon. Stations played by Lyrion keep their logo.
- ucweb asks once per song, with at most two retries, and only while a browser has ucweb open.
- Each question makes Rabbit Hole do what its own page does: look the song up, and add it to its listening history.

**Cameras.** A player that only shows pictures (video, no play, skip or volume, like the CCTV integration's
Security Cameras) is drawn as a camera: the whole frame at its own shape instead of square album art, no
**Playing** badge, and how old the picture is ("Updated 12 s ago") once a new one has arrived, counting up every
second. The camera buttons on the page switch cameras as before.

<p align="center">
  <img src="docs/screenshots/phone-sources-chooser.webp" width="240" alt="Source chooser">
</p>

**Keyboard** (desktop):

| Key | Does |
|---|---|
| Arrows, Enter | D-pad and OK (hold a key for half a second for a button's long press) |
| Backspace or Escape | Back |
| Home | Home |
| `+` `-` | Volume up and down |
| `M` | Mute |
| Space | Play or pause |
| Page Up, Page Down | Channel up and down |
| `[` `]` | Previous and next page |
| `0` | First page |
| `T` | Switch between pages and controls |

**Entities and integrations.** Entities lists everything on the remote; type in the search box or pick a type to
narrow it, and use the tiles as on any page. Integrations shows each one's state (connected, connecting,
disconnected, error) as it changes.

<p align="center">
  <img src="docs/screenshots/phone-entities.webp" width="240" alt="Entities with search, type filters and live tiles">
  <img src="docs/screenshots/phone-integrations.webp" width="240" alt="Integrations with version, developer and state">
</p>

**Remote buttons.** Under the status line, or at the bottom while something is running: open the remote's own web configurator, reboot the remote, or power
it off. Reboot and power off ask you to tap twice.

**On your phone's home screen.** On an iPhone, open ucweb in Safari, tap Share, then **Add to Home Screen**: it
opens full screen with its own icon. On Android, use Chrome's menu, **Add to Home screen** (or **Install app**).
Served over plain `http://` (the usual LAN setup), Android adds a shortcut rather than a full app install.

If ucweb is served over HTTPS (for example behind a reverse proxy with a certificate), it also installs as a full
app on Android and opens even when the server can't be reached: the page loads from the phone and says it is
trying to reach ucweb until it can. Browsers only allow this offline start on HTTPS. Commands, states and
everything else from the remotes are never saved on the phone; ucweb needs the server for those.

**Card size.** The card size menu at the top right (the icon with two stacked bars) picks how big the launcher
cards are while nothing is running: **Compact**, the same short cards ucweb shows while an activity runs, so the most
fit on screen (on a phone, one per row, like the player cards); **Standard**, smaller launcher cards, four or more to
a row on a wide screen; or **Expanded**, the big launcher cards, three to a row. Each browser keeps its own choice.

**Sidebar.** On a wide screen the button at the top of the sidebar folds it to **icons only**, and brings the names
back. While it is folded, pointing at an icon shows the page's name and how many items it has. Each browser keeps its
own choice. Narrow screens and phones keep the slide-out menu with names.

![Compact cards beside the folded sidebar, with the name of the page under the pointer](docs/screenshots/desktop-compact.webp)

**Themes.** Pick one from the palette menu at the top right. Each browser keeps its own choice.
The nine themes match [brookwoodav.com](https://brookwoodav.com), in the same order:

<p align="center">
  <img src="docs/screenshots/theme-original.webp" width="220" alt="Mindshovel Colorful theme">
  <img src="docs/screenshots/theme-colorful-light.webp" width="220" alt="Mindshovel Colorful Light theme">
  <img src="docs/screenshots/theme-roon.webp" width="220" alt="Mindshovel Dark theme">
</p>
<p align="center">
  <img src="docs/screenshots/theme-roon-light.webp" width="220" alt="Mindshovel Light theme">
  <img src="docs/screenshots/theme-pats-blue.webp" width="220" alt="Mindshovel Blue theme">
  <img src="docs/screenshots/theme-dark-orange.webp" width="220" alt="Mindshovel Dark Orange theme">
</p>
<p align="center">
  <img src="docs/screenshots/theme-copper.webp" width="220" alt="Obsidian and Copper theme">
  <img src="docs/screenshots/theme-graphite-brass.webp" width="220" alt="Graphite and Brass theme">
  <img src="docs/screenshots/theme-miyara.webp" width="220" alt="Miyara theme">
</p>

**Vibration.** On a phone whose browser can vibrate (Chrome and most Android browsers; iPhones cannot), every
button press gives a 10 ms buzz; held buttons buzz once, not on every repeat. **Vibrate on press** in the menu
turns it off for that browser. Browsers that cannot vibrate, and computers without a touch screen, do not show it.

## Updating

Pull the new image and recreate the container (`docker compose pull && docker compose up -d`, or on Unraid
**Check for Updates**, then **Apply update**). Open browsers notice the new version and reload themselves. Your
keys, PIN and sign-ins are kept in `/config`.

## Troubleshooting

| What you see | What to do |
|---|---|
| A remote shows **Offline** with "No API key for ... expected /config/keys/....key" | Run `docker exec -it ucweb npm run create-key`. A key copied in by hand must be named after the remote's hostname, exactly as the message shows. |
| "The API key was rejected" | The key was deleted on the remote or the remote was reset. Run `docker exec -it ucweb npm run create-key -- --replace`. |
| "... did not answer" | Check the IP in `UC_REMOTES` and that the server can reach the remote (same network or a firewall rule between VLANs). A remote that is asleep off its dock drops off Wi-Fi; ucweb reconnects on its own when it wakes. |
| The status bar says **Low power** | Normal. A docked remote dozes with its screen off but stays connected and controllable. |
| Battery says **Not readable**, or shows a dimmed level with **Last read ... ago** | Some firmware answers battery requests with an error while docked in low power. ucweb shows the last level it read (until the container restarts), asks again every minute and goes back to the live level as soon as an answer comes. In testing, shortening the remote's sleep timeout from 10 to 5 minutes made it go away. |
| "No PIN is set yet" | Run `docker exec -it ucweb npm run set-pin`, then reload the page. |
| Sign-in is refused even with the right PIN | Too many wrong PINs: a browser waits 30 seconds after five misses, doubling up to 15 minutes, and 30 misses in 15 minutes lock sign-in for everyone until the window passes. |
| A pad button is dimmed | That button is not mapped in the activity. Map it in the web configurator under the activity's button mapping. |
| A widget says **Player not available** or **Unavailable** | The page points at a device the remote no longer has, or its integration is offline. Fix the page or the integration in the web configurator. |
| A library list says it has items but shows none | The player listed the folder but sent no items. Spotify does this for some playlists; ucweb says so instead of loading forever. |
| A radio song keeps the station's logo | Rabbit Hole has no cover for that song, or `UCWEB_RABBIT_HOLE_URL` is not set. If Rabbit Hole cannot be reached, the container's log says so. |
| The page looks out of date after an update | Reload once. ucweb reloads by itself on new versions, but a page left open across a restart may need a nudge. |

## Settings

| Variable | Default | Meaning |
|---|---|---|
| `UC_REMOTES` | (required) | Remote addresses, comma separated. A port is allowed (`192.168.1.20:8080`). |
| `UCWEB_CONFIG_DIR` | `/config` | Holds `keys/`, `pin.hash` and `session.secret`. |
| `UC_KEYS_DIR` | `$UCWEB_CONFIG_DIR/keys` | Where the `<hostname>.key` files are. |
| `PORT` | `8080` | Port the web app listens on. |
| `UCWEB_THEME` | `miyara` | Theme for browsers that have not picked one: `miyara`, `original`, `colorful-light`, `roon`, `roon-light`, `pats-blue`, `dark-orange`, `copper` or `graphite-brass`. The menu shows them by name: `original` is Mindshovel Colorful, `roon` Mindshovel Dark, `roon-light` Mindshovel Light and `pats-blue` Mindshovel Blue. |
| `UCWEB_RABBIT_HOLE_URL` | (off) | Address of [Rabbit Hole](https://github.com/guyp2k/RabbitHole-Fork), for example `http://192.168.1.30:3777`. With it, a radio song played by Roon shows its album cover instead of the station's logo, when Rabbit Hole knows the song. ucweb asks when the song changes and a browser is open. |
| `PUID` / `PGID` | `1000` | Owner of the config folder. The container fixes the folder's ownership at start and then drops root. Unraid uses 99 and 100. |

## Security

- Keep ucweb on your LAN. Never forward its port to the internet: the API keys it holds have admin scope on
  your remotes.
- Wrong PINs are throttled: after five misses a browser's address waits 30 seconds, doubling up to 15 minutes,
  and 30 misses in 15 minutes from anywhere lock sign-in for everyone until the window passes.
- The session cookie is `HttpOnly` and `SameSite=Strict`, commands must come from the app's own page, and every
  response carries a strict Content Security Policy.

## Development

```sh
npm install
npm test        # node:test, against a fake remote that speaks the Core API's REST and WebSocket
npm run lint
UC_REMOTES=192.168.1.20 UCWEB_CONFIG_DIR=./dev npm start
```

Node 22 or later. The browser code is plain ES modules with no build step. The home screen icons in
`public/icons` are made from `public/favicon.svg` by `scripts/build-icons.sh` (needs ImageMagick); run it again
after changing the logo.

### Against the Unfolded Circle core simulator

`npm run test:sim` runs ucweb against the real Core API in
[unfoldedcircle/core-simulator](https://github.com/unfoldedcircle/core-simulator): it creates an API key and two
activities, then starts, presses, renames and deletes through ucweb and checks the live events. CI runs it on every
push before the image is built.

```sh
docker run -d --name core-simulator -p 8080:8080 unfoldedcircle/core-simulator:0.88.2-bt
UC_SIM=127.0.0.1:8080 npm run test:sim
```

The last test sends REBOOT, which stops the simulator; start it again for the next run. `UC_SIM_USER` and
`UC_SIM_PASSWORD` default to the simulator's `web-configurator` / `1234`. The simulator is licensed for development
use only and is never part of the ucweb image.

## Credits

- The Remote's API is documented in [unfoldedcircle/core-api](https://github.com/unfoldedcircle/core-api).
- The Mindshovel Colorful, Mindshovel Dark, Mindshovel Light, Mindshovel Dark Orange, Obsidian & Copper,
  Graphite & Brass and Miyara themes follow the themes of [Rabbit Hole Fork](https://github.com/guyp2k/RabbitHole-Fork).
  Graphite & Brass follows [Rouen](https://github.com/meltface-80/Rouen).
- Fonts are under the SIL Open Font License; each theme's `fonts/LICENSE.txt` lists them.
- Most page icons follow the geometry of [Lucide](https://lucide.dev) (ISC License); the connector icons are drawn
  for ucweb. See `public/icons.LICENSE.txt`.

ucweb is an independent project and is not affiliated with or endorsed by Unfolded Circle.

## License

MIT
