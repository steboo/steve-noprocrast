/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

export const GROUP_SOCIAL = "social";
export const GROUP_NEWS = "news";
export const GROUP_GAMES = "games";
export const GROUP_CUSTOM = "custom";
export const BUILTIN_GROUPS = [GROUP_SOCIAL, GROUP_NEWS, GROUP_GAMES];

export function groupOf(entry) {
  return BUILTIN_GROUPS.includes(entry.group) ? entry.group : GROUP_CUSTOM;
}

// IDs are permanent: they key timers and blocking rules. New sites get new IDs.
const BUILTIN = {
  [GROUP_SOCIAL]: { enabled: false, sites: [
    [1, "reddit.com"],
    [2, "redd.it"],
    [3, "x.com"],
    [4, "twitter.com"],
    [5, "facebook.com"],
    [6, "instagram.com"],
    [7, "threads.com"],
    [8, "threads.net"],
    [9, "tiktok.com"],
    [10, "bsky.app"],
    [11, "tumblr.com"],
    [12, "pinterest.com"],
    [13, "9gag.com"],
    [14, "imgur.com"],
    [15, "youtube.com/shorts"],
    [16, "linkedin.com/feed"],
    [17, "youtube.com"],
    [18, "twitch.tv"],
    [19, "quora.com"],
    [20, "kick.com"],
  ] },
  [GROUP_NEWS]: { enabled: false, sites: [
    [21, "cnbc.com"],
    [22, "yahoo.com"],
    [23, "msn.com"],
    [24, "cnn.com"],
    [25, "foxnews.com"],
    [26, "nbcnews.com"],
    [27, "cbsnews.com"],
    [28, "abcnews.go.com"],
    [29, "nytimes.com"],
    [30, "washingtonpost.com"],
    [31, "wsj.com"],
    [32, "usatoday.com"],
    [33, "apnews.com"],
    [34, "reuters.com"],
    [35, "bloomberg.com"],
    [36, "bbc.com"],
    [37, "bbc.co.uk"],
    [38, "theguardian.com"],
    [39, "huffpost.com"],
    [40, "dailymail.co.uk"],
    [41, "news.google.com"],
    [42, "espn.com"],
    [43, "telegraph.co.uk"],
    [44, "independent.co.uk"],
    [45, "thesun.co.uk"],
    [46, "mirror.co.uk"],
    [47, "news.sky.com"],
    [48, "skysports.com"],
    [49, "cbc.ca"],
    [50, "theglobeandmail.com"],
    [51, "abc.net.au/news"],
    [52, "news.com.au"],
    [53, "nzherald.co.nz"],
    [54, "timesofindia.indiatimes.com"],
    [55, "ndtv.com"],
    [56, "hindustantimes.com"],
    [57, "cricbuzz.com"],
    [58, "espncricinfo.com"],
    [59, "aljazeera.com"],
    [60, "straitstimes.com"],
  ] },
  [GROUP_GAMES]: { enabled: false, sites: [
    [61, "chess.com"],
    [62, "lichess.org"],
    [63, "poki.com"],
    [64, "crazygames.com"],
    [65, "coolmathgames.com"],
    [66, "miniclip.com"],
    [67, "y8.com"],
    [68, "itch.io"],
    [69, "armorgames.com"],
    [70, "kongregate.com"],
    [71, "geoguessr.com"],
    [72, "slither.io"],
    [73, "agar.io"],
    [74, "krunker.io"],
  ] },
};

// Subdomains that are never blocked, keyed by an entry's domain (whole-site entries only).
export const NEVER_BLOCKED = {
  "yahoo.com": ["mail.yahoo.com", "login.yahoo.com"],
};

export const FIRST_CUSTOM_ID = 1000;

export function defaultEntries(now) {
  return Object.entries(BUILTIN).flatMap(([group, { enabled, sites }]) => sites.map(([id, pattern]) => ({
    id,
    pattern,
    enabled,
    group,
    builtin: true,
    mode: "shared",
    maxVisit: null,
    minAway: null,
    updatedAt: now,
  })));
}

const FRI = 5, SAT = 6, SUN = 0, MON = 1, THU = 4;

// Examples to switch on in Settings; they start off.
export function defaultExceptions(now) {
  return [
    {
      id: 1,
      domain: "reddit.com",
      path: "/r/cfb",
      enabled: false,
      season: { start: "09-01", end: "01-10" },
      windows: [
        { day: FRI, start: "17:00", end: "23:59" },
        { day: SAT, start: "00:00", end: "23:59" },
      ],
      updatedAt: now,
    },
    {
      id: 2,
      domain: "reddit.com",
      path: "/r/nfl",
      enabled: false,
      season: { start: "09-01", end: "02-15" },
      windows: [
        { day: SUN, start: "00:00", end: "23:59" },
        { day: MON, start: "19:00", end: "23:59" },
        { day: THU, start: "19:00", end: "23:59" },
      ],
      updatedAt: now,
    },
  ];
}
