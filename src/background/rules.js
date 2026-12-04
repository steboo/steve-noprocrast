export const GROUP_SOCIAL = "social";
export const GROUP_NEWS = "news";
export const GROUP_CUSTOM = "custom";

const ON = true;
const OFF = false;

const BUILTIN = [
  ["reddit.com", ON, GROUP_SOCIAL],
  ["redd.it", ON, GROUP_SOCIAL],
  ["x.com", ON, GROUP_SOCIAL],
  ["twitter.com", ON, GROUP_SOCIAL],
  ["facebook.com", ON, GROUP_SOCIAL],
  ["instagram.com", ON, GROUP_SOCIAL],
  ["threads.com", ON, GROUP_SOCIAL],
  ["threads.net", ON, GROUP_SOCIAL],
  ["tiktok.com", ON, GROUP_SOCIAL],
  ["bsky.app", ON, GROUP_SOCIAL],
  ["tumblr.com", ON, GROUP_SOCIAL],
  ["pinterest.com", ON, GROUP_SOCIAL],
  ["9gag.com", ON, GROUP_SOCIAL],
  ["imgur.com", ON, GROUP_SOCIAL],
  ["youtube.com/shorts", ON, GROUP_SOCIAL],
  ["linkedin.com/feed", ON, GROUP_SOCIAL],
  ["youtube.com", OFF, GROUP_SOCIAL],
  ["twitch.tv", OFF, GROUP_SOCIAL],
  ["quora.com", OFF, GROUP_SOCIAL],
  ["cnbc.com", OFF, GROUP_NEWS],
  ["yahoo.com", OFF, GROUP_NEWS],
  ["msn.com", OFF, GROUP_NEWS],
  ["cnn.com", OFF, GROUP_NEWS],
  ["foxnews.com", OFF, GROUP_NEWS],
  ["nbcnews.com", OFF, GROUP_NEWS],
  ["cbsnews.com", OFF, GROUP_NEWS],
  ["abcnews.go.com", OFF, GROUP_NEWS],
  ["nytimes.com", OFF, GROUP_NEWS],
  ["washingtonpost.com", OFF, GROUP_NEWS],
  ["wsj.com", OFF, GROUP_NEWS],
  ["usatoday.com", OFF, GROUP_NEWS],
  ["apnews.com", OFF, GROUP_NEWS],
  ["reuters.com", OFF, GROUP_NEWS],
  ["bloomberg.com", OFF, GROUP_NEWS],
  ["bbc.com", OFF, GROUP_NEWS],
  ["bbc.co.uk", OFF, GROUP_NEWS],
  ["theguardian.com", OFF, GROUP_NEWS],
  ["huffpost.com", OFF, GROUP_NEWS],
  ["dailymail.co.uk", OFF, GROUP_NEWS],
  ["news.google.com", OFF, GROUP_NEWS],
  ["espn.com", OFF, GROUP_NEWS],
];

// Subdomains that are never blocked, keyed by an entry's domain (whole-site entries only).
export const NEVER_BLOCKED = {
  "yahoo.com": ["mail.yahoo.com", "login.yahoo.com"],
};

export const FIRST_CUSTOM_ID = 1000;

export function defaultEntries(now) {
  return BUILTIN.map(([pattern, enabled, group], i) => ({
    id: i + 1,
    pattern,
    enabled,
    group,
    builtin: true,
    mode: "shared",
    maxVisit: null,
    minAway: null,
    updatedAt: now,
  }));
}

const FRI = 5, SAT = 6, SUN = 0, MON = 1, THU = 4;

export function defaultExceptions(now) {
  return [
    {
      id: 1,
      domain: "reddit.com",
      path: "/r/cfb",
      enabled: true,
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
      enabled: true,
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
