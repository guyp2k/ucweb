# Changelog

The `latest` image is rebuilt on every change, so these are already in it.

## Unreleased

### 2026-12-26

- A Standard card size between Compact and Expanded (the old Large).

### 2026-12-21

- Radio songs played by Roon can show their album cover, from Rabbit Hole (`UCWEB_RABBIT_HOLE_URL`, off by default).
- The sidebar folds to icons only on a wide screen.

### 2026-12-20

- Toggle and color wheel widgets, and media widgets that hide their controls (remote firmware 2.15).
- Page backgrounds fill the window, with glass panels over them. The background follows the menu and the activity.
- A launcher of large cards while nothing is running, and a card size menu: Large or Compact.
- Wide pages show the player and its buttons side by side.
- Icons uploaded to the remote are shown on activities, entities and integrations. Everything else gets a colored tile.

### November 2026

- Artwork loads from addresses with a login, and is shown whole at any shape.
- Pages that only have a title image get a name and an icon, and more of the remote's built-in icons are drawn.

### October 2026

- Activity pages with live media, sensor and select widgets, a full player, a library browser and a source chooser.
- The remote's own pages, devices, entities and integrations behind a menu.
- Long press, vibration on phones, macro checks, camera players and the last known battery level.
- Reboot and power off, a link to the web configurator, and install on the home screen.
- API keys are created from inside the container with `npm run create-key`.
- The nine themes now match brookwoodav.com by name and order.

## 0.1.0 (2026-10-12)

First release.

- Activities for every configured remote with live state; start, control and turn off.
- Control pad that follows each activity's button mapping, with hold-to-repeat and keyboard shortcuts.
- Live connection, battery, power supply, power mode and device status.
- PIN sign-in with throttling, 30-day sessions and sign-out.
- Nine themes: Miyara, Original, Obsidian & Copper, Roon Dark, Roon Light, Dark Orange, Graphite & Brass,
  Brookwood and Brookwood Light.
- Docker image, Unraid template and an API key script.
