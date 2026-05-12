// -*- coding: utf-8 -*-
const FEED_FETCH_INTERVAL_MINUTES = 30;
const STORAGE_SIZE_LIMIT_BYTES = 5 * 1024 * 1024; // 5 MB

// Retrieve saved RSS feeds from storage
async function getRssFeeds() {
  return new Promise((resolve) => {
    chrome.storage.local.get('rssFeeds', (result) => {
      resolve(result.rssFeeds || []);
    });
  });
}

// Retrieve raw XML feed texts from storage
async function getRawFeedTexts() {
  return new Promise((resolve) => {
    chrome.storage.local.get('rawFeedTexts', (result) => {
      resolve(result.rawFeedTexts || {});
    });
  });
}

// Save raw XML feed texts to storage with a size guard (drop oldest entries if > 5MB)
async function saveRawFeedTexts(rawFeedTexts) {
  return new Promise((resolve) => {
    const serialized = JSON.stringify(rawFeedTexts);
    if (serialized.length > STORAGE_SIZE_LIMIT_BYTES) {
      // Drop oldest entries until under the limit
      const keys = Object.keys(rawFeedTexts);
      while (JSON.stringify(rawFeedTexts).length > STORAGE_SIZE_LIMIT_BYTES && keys.length > 0) {
        const oldest = keys.shift();
        delete rawFeedTexts[oldest];
      }
    }
    chrome.storage.local.set({ rawFeedTexts: rawFeedTexts }, () => {
      resolve();
    });
  });
}

// Fetch a single RSS/Atom feed and return its raw XML text
async function fetchRssText(url) {
  try {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`HTTP error: ${response.status}`);
    }
    return await response.text();
  } catch (error) {
    console.error(`Error fetching feed: ${url}`, error);
    return null;
  }
}

// Fetch all saved RSS feeds and update stored raw XML texts
async function updateAllRssFeeds() {
  const rssFeeds = await getRssFeeds();
  const allFeedRawTexts = await getRawFeedTexts();

  for (const feed of rssFeeds) {
    const rawText = await fetchRssText(feed.url);
    if (rawText) {
      allFeedRawTexts[feed.url] = rawText;
    }
  }
  await saveRawFeedTexts(allFeedRawTexts);
}

// Normalize URL: force https, strip trailing slash, lowercase
function normalizeUrl(url) {
  try {
    const u = new URL(url);
    u.protocol = 'https:';
    u.pathname = u.pathname.replace(/\/$/, '');
    return u.toString().toLowerCase();
  } catch {
    return url.trim().toLowerCase();
  }
}

// On install / update
chrome.runtime.onInstalled.addListener(() => {
  updateAllRssFeeds();
  chrome.alarms.create('fetchRssFeeds', {
    periodInMinutes: FEED_FETCH_INTERVAL_MINUTES
  });
});

// On alarm trigger
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'fetchRssFeeds') {
    updateAllRssFeeds();
  }
});

// On browser startup
chrome.runtime.onStartup.addListener(() => {
  updateAllRssFeeds();
});

// Message handler — only accept messages from this extension's own context
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) return false;

  if (request.action === 'addRssFeed') {
    getRssFeeds().then(rssFeeds => {
      const normalizedUrl = normalizeUrl(request.url);
      const newFeed = { url: normalizedUrl, name: request.name || normalizedUrl };
      if (!rssFeeds.some(feed => normalizeUrl(feed.url) === normalizedUrl)) {
        rssFeeds.push(newFeed);
        chrome.storage.local.set({ rssFeeds: rssFeeds }, () => {
          updateAllRssFeeds().then(() => {
            sendResponse({ success: true });
          });
        });
      } else {
        sendResponse({ success: false, error: 'This RSS feed is already added.' });
      }
    }).catch(error => {
      sendResponse({ success: false, error: error.message });
    });
    return true;

  } else if (request.action === 'removeRssFeed') {
    getRssFeeds().then(rssFeeds => {
      const updatedFeeds = rssFeeds.filter(feed => feed.url !== request.url);
      chrome.storage.local.set({ rssFeeds: updatedFeeds }, () => {
        getRawFeedTexts().then(rawFeedTexts => {
          delete rawFeedTexts[request.url];
          saveRawFeedTexts(rawFeedTexts).then(() => {
            sendResponse({ success: true });
          });
        });
      });
    }).catch(error => {
      sendResponse({ success: false, error: error.message });
    });
    return true;

  } else if (request.action === 'requestFeedItems') {
    getRawFeedTexts().then(rawFeedTexts => {
      sendResponse({ rawFeedTexts: rawFeedTexts });
    });
    return true;

  } else if (request.action === 'updateAndRequestFeedItems') {
    updateAllRssFeeds().then(() => {
      getRawFeedTexts().then(rawFeedTexts => {
        sendResponse({ rawFeedTexts: rawFeedTexts });
      });
    });
    return true;
  }
});
