# Security

Steve's noprocrast follows least privilege: it asks only for the permissions it needs, and it doesn't send your data anywhere.

## Permissions

| Permission | Why |
|---|---|
| `declarativeNetRequest` | Blocks sites. While a site is blocked, a rule redirects its top-level page loads to the extension's blocked page. Exceptions are higher-priority allow rules. Firefox evaluates the rules; the extension never sees the requests. Firefox describes this permission as "Block content on any page". |
| `storage` | Saves settings, timer start times, and Focus now in `storage.local`. Uses `storage.sync` only if you turn on Firefox Sync in Settings. |
| `alarms` | Wakes the background script when a timer, Focus now, or an exception window changes, plus once a minute as a safety net. |
| Host permissions for default-on sites | Lets the extension see the address of tabs on those sites, so it can count a visit, catch in-app navigation (for example r/cfb → r/all), and move already-open tabs to the blocked page when a block starts. Also required for redirect rules. |
| Optional host permissions | Default-off sites, and any site you add. Firefox asks for each one when you turn it on, for that domain only. Turning a site off, or removing it, gives the permission back. |

`*://*/*` appears in `optional_host_permissions` only so the extension can ask for sites you add yourself. Firefox never grants it as a whole; each request names one domain, and Firefox shows that domain in the prompt.

Host permissions work per domain, not per path. Blocking `youtube.com/shorts` means the extension can see addresses on all of `youtube.com`, and `linkedin.com/feed` means all of `linkedin.com`. It reads tab addresses only; it can't read or change page content.

### Not requested

`tabs`, `webNavigation`, `webRequest`, `history`, `<all_urls>`, `scripting`, `cookies`, `downloads`, `nativeMessaging`, and content scripts. Tab addresses come from host permissions alone: Firefox shows an extension a tab's URL when it has `tabs` *or* a host permission matching that URL.

## Network

The extension's code makes no network requests: no `fetch`, XHR, WebSocket, analytics, remote config, remote code, fonts, or CDNs. Every file it uses is in the package.

The manifest declares `data_collection_permissions: none`, so the install prompt says the extension doesn't collect data.

If you turn on Firefox Sync in Settings, Firefox (not the extension) syncs your settings through your Mozilla account. Timers and Focus now are never synced.

## Updates

The manifest has no `update_url`, so the extension never points Firefox at a third-party update server. Copies installed from addons.mozilla.org update through addons.mozilla.org. Copies installed from a signed file only change when you install a newer file. To review each update before it installs, turn off automatic updates for the add-on in `about:addons`.

## The blocked page

`blocked/blocked.html` is listed in `web_accessible_resources` with `matches: ["*://*/*"]`. Firefox requires a redirect target to be web-accessible to both the blocked site and the page that started the navigation (for example, a search result you clicked). Listing only the blocked sites would break redirects from links on other sites.

The page shows only the site name, the reason, and the time it comes back. A web page would need your install's random extension UUID to load it, and it couldn't read it if it did.

## Dependencies

No runtime dependencies. The package contains only `src/`: plain JavaScript modules, HTML, CSS, and one SVG.

Development uses one dependency, `web-ext`, pinned to an exact version in `package-lock.json`. It builds, lints, runs, and signs; none of it ships. Tests use Node's built-in `node:test`.

## Auditing a build

```bash
npm run build
unzip -l dist/*.zip
```

The file list should match `src/`. Code review starts at `src/background/main.js`, which wires every event the extension listens to.

Other things worth checking:
- The background script accepts messages only from its own pages (`sender.id` check), and only `focus-*` messages.
- Pages build their DOM with `document.createElement` and text nodes. `innerHTML` is only read (to skip redrawing unchanged content), never assigned. No `eval` or inline scripts; the default Manifest V3 content security policy applies.
- Imported settings files are validated field by field, and unknown fields are dropped.

## Reporting a problem

Open an issue on the GitHub repository.
