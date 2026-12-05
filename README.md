# Steve's Noprocrast

A small Firefox extension for procrastinators. Your first visit to a site on your list starts a timer, 10 minutes by default. When it runs out, the extension blocks every site on the list for a set time, 2 hours by default, then lets you back in. Both times are configurable.

It's built to break muscle memory, not to stop a determined person.

Runs on Firefox 140 or later on macOS and Windows, and Firefox 142 or later on Android.

## How it works

- **Welcome page.** Opens once after you install, with the timer and the site groups.
- **Sites.** Each entry is a domain (covers all subdomains) or a domain plus a path, like `youtube.com/shorts`. Sites come in groups: Social media (feeds that change every visit) is on by default; News and sports and Games are off. Each group has an **All** switch. To add your own, type it into **Add site** in Settings; Firefox asks for permission for that one site.
- **Shared timer.** Your first visit to any site on the shared timer starts your visit time (10 minutes by default). It runs on the clock, not on time spent on the site. When it ends, every site on the shared timer is blocked (2 hours by default). The next visit after the block starts a new visit time.
- **Own timer.** Any site can have its own visit time and block length instead, separate from the shared timer.
- **Focus Now.** Blocks every enabled site for 30 minutes to 4 hours, or a custom time. By default you can end it early by typing a phrase and waiting 5 seconds. Settings can turn off ending early, or the phrase and wait.
- **Game-day exceptions.** Let specific pages through at set times, even while the rest of the site is blocked. Two come set up but switched off: r/cfb on fall Friday nights and Saturdays, and r/nfl on Sundays, Monday nights, and Thursday nights. Open exceptions also apply during Focus Now. Times use the device's clock.
- **Blocked page.** A blocked site shows a quiet page with when it comes back. Tabs already open on a site are switched to this page when the block starts.
- **Private windows.** Blocks and Focus Now apply in private windows too, if you allow the extension there. A visit in a private window uses a timer that's already running; otherwise it starts a separate timer that only affects private windows, is never saved to disk, and is forgotten once you close your last private window.

Nothing leaves your browser. The extension makes no network requests. See [SECURITY.md](SECURITY.md).

## Development

Requires Node.js 22.12 or newer and Firefox.

```bash
npm ci
```

| Command | What it does |
|---|---|
| `npm test` | Unit tests (Node's built-in test runner) |
| `npm run lint` | `web-ext lint`, warnings count as errors |
| `npm run build` | Unsigned package in `dist/` |
| `npm run start:mac` | Opens Firefox with the extension loaded temporarily |
| `npm run start:android` | Same, on a phone over USB (see below) |
| `npm run sign` | Signs a build with your AMO API keys (see below) |

The extension itself is `src/`. Nothing outside `src/` goes into the package.

### Running on Android during development

1. On the phone, turn on Developer options and USB debugging, then in Firefox open Settings → Remote debugging via USB and turn it on.
2. Connect the phone, then find its ID:
   ```bash
   adb devices
   ```
3. Run, replacing the ID:
   ```bash
   ADB_DEVICE=R5CT1234567 npm run start:android
   ```

## Signing

Firefox only installs extensions signed by Mozilla. `npm run sign` submits the build to addons.mozilla.org (AMO) as an unlisted add-on: Mozilla signs it and hands back an `.xpi` to install yourself. To publish it on AMO instead, run `npx web-ext sign --source-dir src --channel listed --artifacts-dir dist`; listed add-ons are reviewed before they appear.

1. Sign in at [addons.mozilla.org](https://addons.mozilla.org) with your Mozilla account. Turn on two-step authentication for that account; whoever controls it can sign new versions.
2. Open [API credentials](https://addons.mozilla.org/developers/addon/api/key/) and generate a key. You get a JWT issuer (the key) and a JWT secret.
3. Keep them out of the repo. Put them in your shell for the session:
   ```bash
   export WEB_EXT_API_KEY="user:12345:67"
   export WEB_EXT_API_SECRET="your-secret"
   ```
4. Sign:
   ```bash
   npm test && npm run lint && npm run sign
   ```
   The signed `.xpi` lands in `dist/`. The first upload creates the add-on under your account. Signing usually takes a few minutes.

## Installing

### macOS and Windows

1. In Firefox, open `about:addons`.
2. Click the gear icon, then **Install Add-on From File…**, and pick the signed `.xpi` from `dist/`.
3. Click **Add**.

### Android

1. Copy the signed `.xpi` to the phone (for example, to Downloads).
2. In Firefox, open Settings → About Firefox and tap the Firefox logo five times. This unlocks hidden settings.
3. Go back to Settings and tap **Install extension from file**. Pick the `.xpi`, then tap **Add**.
4. Open the extension's settings. If any site says it needs permission, tap **Give permission**. Firefox for Android may not grant site access at install time.

### Allowing it in private windows

Firefox doesn't run extensions in private windows unless you allow it.

- **Desktop:** `about:addons` → Steve's Noprocrast → **Run in Private Windows** → Allow.
- **Android:** Settings → Extensions → Steve's Noprocrast → turn on **Run in private browsing** (some versions call it **Allow in private browsing**).

## Releasing an update

1. Make the change, then bump `version` in both `src/manifest.json` and `package.json`.
2. Run `npm test && npm run lint && npm run sign`.
3. Install the new `.xpi` the same way as the first time, on each device. Firefox replaces the old version in place and keeps your settings and timers.

Copies installed from a signed file don't update on their own, because the extension has no update server. Copies installed from AMO, if you publish there, update automatically.

## Moving settings between devices

- **Export and Import** (Settings → Backup and sync) work everywhere, including Android.
- **Firefox Sync** is an option for desktop only; Firefox for Android doesn't sync extension settings yet ([bug 1625257](https://bugzilla.mozilla.org/show_bug.cgi?id=1625257)).

## License

[MPL-2.0](LICENSE)
