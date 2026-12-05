# Manual test checklist

Unit tests cover the timing and matching logic (`npm test`). This list covers what only a real browser can show. Run it before signing a release.

**Short timers make this faster.** In Settings, set the shared timer to Visit time 1 min, Block for 2 min, and restore 10 / 120 afterward. For exception tests, add a temporary exception for the current day and time (for example `reddit.com/r/cfb`, today, an hour around now) instead of waiting for a Saturday.

## macOS (Firefox desktop)

Load with `npm run start:mac`, or install the signed `.xpi`.

### Install and permissions
- [ ] The install prompt asks for no site access, says the extension "doesn't require data collection", and has no "Block content on any page" line.
- [ ] After install, every group on the welcome page is off and nothing is blocked. Turning on Social media there shows one Firefox prompt; after **Allow**, blocking works. Leave Social media on for the checks below. Check on desktop and Android.
- [ ] The extension appears in the Extensions (puzzle piece) menu, and opening it there shows the popup.
- [ ] The welcome page opens once after a first install. Changing the timer or a group switch there shows up in Settings. **Done** closes the tab; **Open Settings** opens Settings.
- [ ] Installing a newer version over the old one doesn't open the welcome page.
- [ ] With Social media on, Settings shows no "Needs permission" rows.
- [ ] With every site off, the popup says "No sites are configured." and has no Focus Now buttons. **Choose sites** opens Settings.
- [ ] Turning on `cnn.com` shows a Firefox prompt naming only cnn.com. **Allow** turns it on; **Don't allow** leaves it off.
- [ ] Turning `cnn.com` back off removes it from `about:addons` → Permissions.
- [ ] The **All** switch on News and sports shows one Firefox prompt for every site in the group, then turns them all on. Turning it off turns them all off and removes their permissions.
- [ ] Turning any one Social media site off flips Social media's **All** switch off; turning it back on flips it on.
- [ ] Adding `hckrnews.com` prompts for that domain only and lists it under "Your sites". Typing `https://www.Example.com/Foo/` adds `example.com/foo`.

### Timers
- [ ] **Visit time becomes a block.** Visit reddit.com. No badge; the popup says "Nothing is blocked." and "Shared timer · 10 min left, then a 2 hr block", counting down while it's open. When the visit time ends, reddit.com shows the blocked page. With the default settings, the toolbar button never shows a badge.
- [ ] **Open tabs move when a block starts.** Before the visit time ends, open x.com and reddit.com in two more tabs. When it ends, every tab switches to the blocked page without being touched.
- [ ] **No flash of content.** While blocked, type reddit.com in the address bar: the blocked page appears with no reddit content first.
- [ ] **Links from other sites.** While blocked, click a reddit link from a search results page: the blocked page appears (not an error page).
- [ ] **In-app navigation.** With youtube.com on and youtube.com/shorts on its own timer, let only shorts be blocked. On youtube.com, click into a Short: the tab switches to the blocked page.
- [ ] Visits during the visit time don't extend it: with a 1-minute visit time, visit reddit.com, then x.com 30 seconds later. Both are blocked 1 minute after the first visit.
- [ ] When the block ends, the blocked page changes to "reddit.com is available again", and the next visit starts a new visit time.
- [ ] A site on its own timer is blocked on its own schedule and doesn't start or block the shared timer.
- [ ] Turn on "Show time left on the toolbar button". During a block, the badge counts down each minute. When the block ends, the badge clears on time (within a few seconds), with nothing else open.
- [ ] Turn it back off: the badge disappears right away.
- [ ] With the badge option off, or with nothing blocked, `about:debugging` → This Firefox → Steve's Noprocrast → Inspect shows no "tick" alarm (run `await browser.alarms.getAll()` in the console).

### Restart
- [ ] **Restart mid-block.** While blocked, quit Firefox completely and reopen it. Blocked sites are still blocked with the same end time, and (if the badge option is on) the badge comes back within a minute.
- [ ] Restart during visit time: the block still starts on time.
- [ ] Restart after the block should have ended: everything is open.

### Exceptions
- [ ] On a fresh install, r/cfb and r/nfl are listed in Settings but switched off. Turn r/cfb on for the checks below.
- [ ] **r/cfb allowed while reddit is blocked.** While the exception is open (a Saturday in season, or the temporary exception), with reddit blocked: reddit.com/r/cfb loads on www., old., and new. reddit.
- [ ] r/cfbmemes stays blocked.
- [ ] **r/cfb → r/all is caught.** From r/cfb, click through to r/all (or the reddit logo): the tab switches to the blocked page.
- [ ] With reddit not blocked, browsing r/cfb while the exception is open doesn't start the shared visit time: after the visit time has passed, x.com still opens.
- [ ] Settings shows "Open now" while it's open and "Next: …" otherwise.

### Focus Now
- [ ] Focus Now 30 min blocks every enabled site; with the badge option on, the badge is blue.
- [ ] While the r/cfb exception is open, Focus Now still lets r/cfb through and blocks the rest of reddit.
- [ ] **End early:** "End early" asks for the phrase. "Procrastinate" stays off until the phrase matches. After 5 seconds Focus ends, even if the popup was closed during the wait.
- [ ] "Keep focusing" during the wait cancels it.
- [ ] With the phrase-and-wait setting off, "End early" ends Focus at once.
- [ ] With "Allow ending Focus Now early" off, the popup has no "End early" link, and the phrase-and-wait setting is hidden.
- [ ] "+30 min" adds to the current end time.

### Yahoo
- [ ] Turn on yahoo.com and start Focus Now. www.yahoo.com and sports.yahoo.com are blocked; mail.yahoo.com and login.yahoo.com load normally.

### Private windows
- [ ] With "Run in Private Windows" allowed, a blocked site is blocked in a private window too.
- [ ] With no timer running, visit reddit.com in a private window and wait out the visit time: reddit.com is blocked in the private window but still opens in a regular window.
- [ ] Close every private window, open a new one: reddit.com opens again (the private-only timer is gone).
- [ ] Start a timer in a regular window first, then visit reddit.com in a private window: the private window follows the same timer and is blocked at the same moment.

### Clock
- [ ] Change the system clock back an hour during a block. Time left never goes above the configured block length.

## Android (Firefox for Android)

Load with `npm run start:android`, or install the signed `.xpi` from file (see README).

- [ ] **First check: the blocked page loads.** Turn on Social media, start Focus Now and open reddit.com. If you see an error page instead of the blocked page, redirects to the extension page aren't working on this Firefox version. Note it before continuing.
- [ ] The welcome page opens after install, with Android menu paths and every group off. Turning on Social media shows one Firefox prompt.
- [ ] Settings shows no "Needs permission" rows, or "Give permission" fixes them.
- [ ] Visit time becomes a block, as on desktop.
- [ ] Open tabs move to the blocked page when a block starts. Background tabs Firefox has unloaded may only switch when you open them; that's expected.
- [ ] r/cfb → r/all in the reddit mobile site is caught.
- [ ] r/cfb is allowed on a Saturday (or temporary exception) while reddit is blocked.
- [ ] Force-stop Firefox mid-block (Android Settings → Apps → Firefox → Force stop), reopen: still blocked.
- [ ] Leave the phone idle past the end of a block; on wake, the site is open again within a minute of using Firefox.
- [ ] Focus Now and ending it early work from the menu's extension entry.

## Windows (Firefox desktop)

- [ ] Install the signed `.xpi` from `about:addons`.
- [ ] Visit time becomes a block; open tabs move to the blocked page.
- [ ] Restart Firefox mid-block: still blocked.
- [ ] r/cfb allowed while reddit is blocked; r/cfb → r/all is caught.
- [ ] Times show in the system's 12- or 24-hour format, including the exception summaries in Settings.

## Across devices

- [ ] **Export on Mac → import on Android.** On the Mac, change a few things (shared timer to 15 / 90, youtube.com/shorts on its own timer, a custom site, a new exception), then Settings → Export settings. Copy the file to the phone. On Android, Settings → Import settings… → pick the file → Replace. Every change shows up. If the custom site needs permission, the message says so and "Give permission" works.
- [ ] Importing a file that isn't an export shows "That file isn't a settings export from Steve's Noprocrast."
