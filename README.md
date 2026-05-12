# Daily RSS Reader

Daily RSS Reader with persistent feed management — a Chrome extension (Manifest v3) that groups articles by day and keeps a 7-day rolling archive.

## Features

- Subscribe to multiple RSS 2.0 and Atom feeds
- Articles grouped by publish date (Today, Yesterday, and earlier dates)
- 7-day rolling archive — older articles are automatically excluded
- Background refresh every 30 minutes via Chrome alarms
- Persistent feed list and cached articles survive browser restarts
- Atom and RSS 2.0 support (auto-detected from feed root element)

## Installation

This extension is not yet published to the Chrome Web Store. To load it locally:

1. Clone or download this repository.
2. Open Chrome and navigate to `chrome://extensions`.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the `daily-rss-reader` directory.
5. The extension icon will appear in your toolbar.

## Permissions

| Permission | Purpose |
|---|---|
| `storage` | Persists your feed list and cached article XML across sessions |
| `alarms` | Schedules background refresh every 30 minutes |
| `host_permissions` (http/https) | Fetches RSS/Atom feed URLs you subscribe to |

## Usage

1. Click the extension icon to open the popup.
2. In the **Add Feed** tab, paste an RSS or Atom feed URL and click **Add**.
3. Switch to the **News** tab to read articles grouped by day.
4. Use the **Refresh** button to fetch the latest articles immediately.
5. To remove a feed, go to **Add Feed** and click **Remove** next to the feed.

## Privacy

No data leaves your browser except outbound fetch requests to the RSS/Atom feed URLs you explicitly subscribe to. No analytics, no tracking, no external services.

## License

MIT License — see [LICENSE](LICENSE).
