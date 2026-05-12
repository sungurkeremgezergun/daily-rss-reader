// -*- coding: utf-8 -*-
document.addEventListener('DOMContentLoaded', () => {
  const rssUrlInput = document.getElementById('rssUrlInput');
  const addRssButton = document.getElementById('addRssButton');
  const rssFeedsList = document.getElementById('rssFeedsList');
  const feedContent = document.getElementById('feedContent');
  const refreshFeedsButton = document.getElementById('refreshFeedsButton');
  const loadingIndicator = document.getElementById('loadingIndicator');
  const errorIndicator = document.getElementById('errorIndicator');

  const showAddFeedButton = document.getElementById('showAddFeed');
  const showFeedsButton = document.getElementById('showFeeds');
  const addFeedSection = document.getElementById('addFeedSection');
  const feedContentSection = document.getElementById('feedContentSection');

  // Section navigation
  function showSection(sectionToShow) {
    addFeedSection.classList.remove('active');
    feedContentSection.classList.remove('active');
    sectionToShow.classList.add('active');
  }

  showAddFeedButton.addEventListener('click', () => {
    showSection(addFeedSection);
    loadRssFeeds();
  });

  showFeedsButton.addEventListener('click', () => {
    showSection(feedContentSection);
    displayLoading(true);
    chrome.runtime.sendMessage({ action: 'updateAndRequestFeedItems' }, (response) => {
      if (chrome.runtime.lastError) {
        console.error(chrome.runtime.lastError.message);
        displayError('Could not connect to background service.');
        displayLoading(false);
        return;
      }
      if (response && response.rawFeedTexts) {
        const parsedFeedItems = parseAllFeedTexts(response.rawFeedTexts);
        displayFeedItems(parsedFeedItems);
      } else {
        displayError('Failed to load articles.');
      }
      displayLoading(false);
    });
  });

  // Error indicator management
  function displayError(message) {
    errorIndicator.textContent = message;
    errorIndicator.style.display = 'block';
  }
  function hideError() {
    errorIndicator.textContent = '';
    errorIndicator.style.display = 'none';
  }

  // Loading indicator management
  function displayLoading(show) {
    loadingIndicator.style.display = show ? 'block' : 'none';
    feedContent.style.display = show ? 'none' : 'block';
    if (show) hideError();
  }

  // Load and display saved RSS feeds
  function loadRssFeeds() {
    chrome.storage.local.get(['rssFeeds'], (result) => {
      const rssFeeds = result.rssFeeds || [];
      rssFeedsList.innerHTML = '';

      if (rssFeeds.length === 0) {
        const empty = document.createElement('p');
        empty.textContent = 'No RSS feeds added yet.';
        rssFeedsList.appendChild(empty);
      } else {
        rssFeeds.forEach(feed => {
          const feedItemDiv = document.createElement('div');
          feedItemDiv.classList.add('rss-feed-item');

          const span = document.createElement('span');
          span.textContent = feed.name || feed.url;

          const btn = document.createElement('button');
          btn.textContent = 'Remove';
          btn.dataset.url = feed.url;

          feedItemDiv.appendChild(span);
          feedItemDiv.appendChild(btn);
          rssFeedsList.appendChild(feedItemDiv);
        });
      }
    });
  }

  // Parse all raw feed XML texts and return items grouped by date
  function parseAllFeedTexts(rawFeedTexts) {
    const allFeedItems = {};
    const now = new Date();
    const oneWeekAgo = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);

    for (const url in rawFeedTexts) {
      try {
        const parser = new DOMParser();
        const xmlDoc = parser.parseFromString(rawFeedTexts[url], 'text/xml');
        if (xmlDoc.querySelector('parsererror')) throw new Error('XML parse error.');

        const rootTag = xmlDoc.documentElement.tagName.toLowerCase();
        const isAtom = rootTag === 'feed';

        if (isAtom) {
          // Atom feed: entries use <entry>, <id>, <updated>, <title>, <content>/<summary>
          const entries = xmlDoc.querySelectorAll('entry');
          entries.forEach(entry => {
            const title = entry.querySelector('title')?.textContent || '';

            // Atom <link> is an element with href attribute, not text content
            const linkEl = entry.querySelector('link[rel="alternate"], link[href]');
            const rawLink = linkEl ? (linkEl.getAttribute('href') || linkEl.textContent || '') : (entry.querySelector('id')?.textContent || '');
            const link = rawLink.match(/^https?:\/\//i) ? rawLink : '#';

            const contentEl = entry.querySelector('content') || entry.querySelector('summary');
            let description = contentEl ? contentEl.textContent : '';
            description = sanitizeDescription(description);

            let pubDate = entry.querySelector('updated')?.textContent || entry.querySelector('published')?.textContent;
            let dateObj;
            if (pubDate) {
              dateObj = new Date(pubDate);
              if (isNaN(dateObj.getTime())) dateObj = new Date();
            } else {
              dateObj = new Date();
            }
            const date = dateObj.toISOString().split('T')[0];

            if (dateObj >= oneWeekAgo && dateObj <= now) {
              if (!allFeedItems[date]) allFeedItems[date] = [];
              if (!allFeedItems[date].some(existing => existing.link === link)) {
                allFeedItems[date].push({ title, link, description, pubDate: date });
              }
            }
          });
        } else {
          // RSS 2.0 feed: items use <item>, <link>, <pubDate>, <title>, <description>
          const itemElements = xmlDoc.querySelectorAll('item');
          itemElements.forEach(item => {
            const title = item.querySelector('title')?.textContent || '';
            const rawLink = item.querySelector('link')?.textContent || '';
            const link = rawLink.match(/^https?:\/\//i) ? rawLink : '#';

            let description = '';
            const descEl = item.querySelector('description');
            if (descEl) description = descEl.textContent;
            const contentEncoded = item.querySelector('content\\:encoded');
            if (contentEncoded && contentEncoded.textContent.length > description.length) {
              description = contentEncoded.textContent;
            }
            description = sanitizeDescription(description);

            let pubDate = item.querySelector('pubDate')?.textContent;
            let dateObj;
            if (pubDate) {
              dateObj = new Date(pubDate);
              if (isNaN(dateObj.getTime())) dateObj = new Date();
            } else {
              dateObj = new Date();
            }
            const date = dateObj.toISOString().split('T')[0];

            if (dateObj >= oneWeekAgo && dateObj <= now) {
              if (!allFeedItems[date]) allFeedItems[date] = [];
              if (!allFeedItems[date].some(existing => existing.link === link)) {
                allFeedItems[date].push({ title, link, description, pubDate: date });
              }
            }
          });
        }
      } catch (error) {
        console.error(`Error parsing feed: ${url}`, error);
        displayError(`Failed to parse feed: ${url}`);
      }
    }
    return allFeedItems;
  }

  // Strip all HTML from description using DOMParser — never trust regex-only stripping
  function sanitizeDescription(rawHtml) {
    const parser = new DOMParser();
    return parser.parseFromString(rawHtml || '', 'text/html').body.textContent || '';
  }

  // Render feed items grouped by date — safe DOM construction, no innerHTML with user content
  function displayFeedItems(feedItems) {
    feedContent.innerHTML = '';
    const sortedDates = Object.keys(feedItems).sort((a, b) => new Date(b) - new Date(a));

    if (sortedDates.length === 0) {
      const empty = document.createElement('p');
      empty.textContent = 'No articles found. Make sure you have added RSS feeds.';
      feedContent.appendChild(empty);
      return;
    }

    sortedDates.forEach(date => {
      const dayGroupDiv = document.createElement('div');
      dayGroupDiv.classList.add('day-group');

      const dateTitle = document.createElement('h2');
      dateTitle.textContent = formatDate(date);
      dayGroupDiv.appendChild(dateTitle);

      const ul = document.createElement('ul');
      feedItems[date].forEach(item => {
        const li = document.createElement('li');

        // CRITICAL XSS FIX: safe DOM construction — no innerHTML with feed data
        const anchor = document.createElement('a');
        const safeLink = (item.link || '').match(/^https?:\/\//i) ? item.link : '#';
        anchor.href = safeLink;
        anchor.target = '_blank';
        anchor.rel = 'noopener noreferrer';
        anchor.textContent = item.title || ''; // textContent strips HTML

        const p = document.createElement('p');
        // Description already sanitized by sanitizeDescription() in parseAllFeedTexts
        p.textContent = item.description || '';

        li.appendChild(anchor);
        li.appendChild(p);
        ul.appendChild(li);
      });

      dayGroupDiv.appendChild(ul);
      feedContent.appendChild(dayGroupDiv);
    });
  }

  // Date formatting — English locale, system default
  function formatDate(dateString) {
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);

    const date = new Date(dateString);

    if (date.toDateString() === today.toDateString()) {
      return 'Today';
    } else if (date.toDateString() === yesterday.toDateString()) {
      return 'Yesterday';
    } else {
      return new Intl.DateTimeFormat(undefined, {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      }).format(date);
    }
  }

  // Validate that a URL uses http or https scheme
  function isValidFeedUrl(url) {
    return /^https?:\/\//i.test(url);
  }

  // Add RSS feed button click handler
  addRssButton.addEventListener('click', () => {
    hideError();
    const url = rssUrlInput.value.trim();
    if (!url) return displayError('Please enter an RSS URL.');
    if (!isValidFeedUrl(url)) return displayError('Only http:// and https:// URLs are allowed.');

    displayLoading(true);
    chrome.runtime.sendMessage({ action: 'addRssFeed', url: url }, (response) => {
      if (chrome.runtime.lastError) {
        console.error(chrome.runtime.lastError.message);
        displayError('Could not connect to background service.');
        displayLoading(false);
        return;
      }
      if (response && response.success) {
        rssUrlInput.value = '';
        loadRssFeeds();
        chrome.runtime.sendMessage({ action: 'updateAndRequestFeedItems' }, (response2) => {
          if (chrome.runtime.lastError) {
            console.error(chrome.runtime.lastError.message);
            displayLoading(false);
            return;
          }
          if (response2 && response2.rawFeedTexts) {
            const parsedFeedItems = parseAllFeedTexts(response2.rawFeedTexts);
            displayFeedItems(parsedFeedItems);
          }
          displayLoading(false);
        });
      } else {
        displayError((response && response.error) || 'Failed to add RSS feed.');
        displayLoading(false);
      }
    });
  });

  // Remove RSS feed — event delegation on the list container
  rssFeedsList.addEventListener('click', (event) => {
    if (event.target.tagName === 'BUTTON') {
      const urlToDelete = event.target.dataset.url;
      chrome.runtime.sendMessage({ action: 'removeRssFeed', url: urlToDelete }, (response) => {
        if (chrome.runtime.lastError) {
          console.error(chrome.runtime.lastError.message);
          return;
        }
        if (response && response.success) {
          loadRssFeeds();
          displayLoading(true);
          chrome.runtime.sendMessage({ action: 'updateAndRequestFeedItems' }, (response2) => {
            if (chrome.runtime.lastError) {
              console.error(chrome.runtime.lastError.message);
              displayLoading(false);
              return;
            }
            if (response2 && response2.rawFeedTexts) {
              const parsedFeedItems = parseAllFeedTexts(response2.rawFeedTexts);
              displayFeedItems(parsedFeedItems);
            } else {
              displayError('Failed to load articles.');
            }
            displayLoading(false);
          });
        } else {
          alert('Error removing RSS feed: ' + ((response && response.error) || 'Unknown error'));
        }
      });
    }
  });

  // Refresh button click handler
  refreshFeedsButton.addEventListener('click', () => {
    hideError();
    displayLoading(true);
    chrome.runtime.sendMessage({ action: 'updateAndRequestFeedItems' }, (response) => {
      if (chrome.runtime.lastError) {
        console.error(chrome.runtime.lastError.message);
        displayError('Could not connect to background service.');
        displayLoading(false);
        return;
      }
      if (response && response.rawFeedTexts) {
        const parsedFeedItems = parseAllFeedTexts(response.rawFeedTexts);
        displayFeedItems(parsedFeedItems);
      } else {
        displayError('Failed to load articles.');
      }
      displayLoading(false);
    });
  });

  // Default: show Add Feed section on load
  showSection(addFeedSection);
  loadRssFeeds();
});
