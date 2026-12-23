/* eslint-disable @typescript-eslint/no-unused-vars -- written by scripts/update-sw-version.js */
// These constants are automatically generated. Do not edit directly.
// Generated on: 2026-10-25T16:20:42.512Z
const CACHE_NAME = `texlyre-v0.13.4`;
const BASE_PATH = '/';
const FONTS_CACHE_NAME = 'fonts-cache-v1';
const AIRGAP_ALLOWED_DOMAINS = [
	"feuillet.slashbin.net",
	"typst.org"
];
const AIRGAP_ALLOWED_PROTOCOLS = [
	"https:",
	"http:",
	"wss:",
	"ws:"
];
// *** End automatic generation ***
/* eslint-enable @typescript-eslint/no-unused-vars */

// Replaced by the build (scripts/offlineBuild.ts): the build's id, and the
// files Feuillet needs offline, as [address, bytes].
const BUILD_ID = 'dev';
const PRECACHE = [];

// This browser keeps Feuillet's files only once the person installed it
// for offline work (Settings, Connectivity, Offline Mode, or « Prepare
// offline compiling » in the compile menu). Until then this worker keeps
// nothing and lets requests through. Installed, it keeps:
// - APP_CACHE: this build's files, whose names carry a hash of their
//   content, so that serving them from here never serves an older version;
//   index.html is always asked of the server first, while online. The
//   previous build's stays, for the tabs still open on it;
// - FILES_CACHE: the site's other files it loads (fonts, the tools of
//   /core/, the templates of the gallery), asked of the server first too,
//   without BusyTeX's .data packages, which BusyTeX keeps itself;
// - META_CACHE: that it is installed.
// Uninstalling removes them all.
const APP_PREFIX = 'feuillet-app-';
const APP_CACHE = APP_PREFIX + BUILD_ID;
const FILES_CACHE = 'feuillet-files';
const META_CACHE = 'feuillet-offline';
const LEGACY_PREFIX = 'texlyre-v';

let airgapExternalRequests = false;
let forceOfflineMode = false;

function networkFetch(request, init) {
  if (forceOfflineMode) {
    return Promise.reject(new TypeError('Force offline mode'));
  }

  return fetch(request, init);
}

const APP_SHELL_URL = new URL(BASE_PATH + 'index.html', self.location.origin).href;
const GUIDE_PATH = BASE_PATH + 'guide/';
const INSTALLED_URL = new URL(BASE_PATH + '__feuillet/offline-installed', self.location.origin).href;

// A file of the build: /assets/name-<8 characters of hash>.ext
const HASHED_ASSET = new RegExp(
  '^' + BASE_PATH.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&') + 'assets/[^/]+-[A-Za-z0-9_-]{8}\\.[a-z0-9]+$'
);

const CACHE_MAX_AGE = {
  [FONTS_CACHE_NAME]: 60 * 60 * 24 * 365 * 1000,
};

// Whether Feuillet is installed: known once read, then kept up to date.
let installedKnown;
let installedRead;

function isInstalled() {
  if (installedKnown !== undefined) return Promise.resolve(installedKnown);
  if (!installedRead) {
    installedRead = caches
      .open(META_CACHE)
      .then((cache) => cache.match(INSTALLED_URL))
      .then((response) => {
        installedKnown = Boolean(response);
        return installedKnown;
      })
      .catch(() => false)
      .finally(() => {
        installedRead = undefined;
      });
  }
  return installedRead;
}

const SHARE_TARGET_DB = 'texlyre-share-target';
const SHARE_TARGET_STORE = 'pending-shares';

function openShareDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(SHARE_TARGET_DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(SHARE_TARGET_STORE)) {
        req.result.createObjectStore(SHARE_TARGET_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function handleShareTarget(request) {
  const formData = await request.formData();
  const fileEntries = formData.getAll('files');

  const pendingFiles = await Promise.all(
    fileEntries
      .filter((entry) => entry instanceof File)
      .map(async (file) => ({
        name: file.name,
        type: file.type,
        buffer: await file.arrayBuffer(),
      }))
  );

  if (pendingFiles.length > 0) {
    const share = {
      id: crypto.randomUUID(),
      files: pendingFiles,
      receivedAt: Date.now(),
    };

    const db = await openShareDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(SHARE_TARGET_STORE, 'readwrite');
      const req = tx.objectStore(SHARE_TARGET_STORE).put(share);
      req.onsuccess = resolve;
      req.onerror = () => reject(req.error);
    });
  }

  return Response.redirect(BASE_PATH, 303);
}

function isAllowedAirgapProtocol(protocol) {
  return AIRGAP_ALLOWED_PROTOCOLS.includes(protocol);
}

function isAllowedAirgapHost(hostname) {
  return AIRGAP_ALLOWED_DOMAINS.some((domain) => {
    return hostname === domain || hostname.endsWith(`.${domain}`);
  });
}

function isBlockedByAirgap(request) {
  const url = new URL(request.url);

  if (!isAllowedAirgapProtocol(url.protocol)) {
    return false;
  }

  if (url.origin === self.location.origin || url.hostname === self.location.hostname) {
    return false;
  }

  if (isAllowedAirgapHost(url.hostname)) {
    return false;
  }

  return true;
}

function blockedByAirgapResponse(request) {
  if (
    request.destination === 'image' ||
    request.destination === 'video' ||
    request.destination === 'audio'
  ) {
    return new Response('', {
      status: 204,
      statusText: 'Blocked by air-gap mode',
    });
  }

  return new Response('Blocked by air-gap mode.', {
    status: 451,
    statusText: 'Blocked by air-gap mode',
    headers: {
      'Content-Type': 'text/plain',
    },
  });
}

/** A file of an earlier build with the same address, hence content. */
async function fromOtherBuild(url) {
  const names = await caches.keys();
  for (const name of names) {
    if (!name.startsWith(APP_PREFIX) || name === APP_CACHE) continue;
    const cached = await (await caches.open(name)).match(url);
    if (cached) return cached;
  }
  return undefined;
}

/**
 * Puts this build's files in APP_CACHE: those of an earlier build whose
 * address did not change are copied, the others downloaded. Throws when
 * some could not be downloaded, or are not on the server (a publication
 * under way, or a newer one), after trying them all.
 */
async function precache(report) {
  const cache = await caches.open(APP_CACHE);
  const total = PRECACHE.reduce((sum, [, bytes]) => sum + bytes, 0);
  const queue = PRECACHE.slice();
  let done = 0;
  let failed = 0;

  async function next() {
    while (queue.length > 0) {
      const [path, bytes] = queue.shift();
      const url = new URL(path, self.location.origin).href;
      try {
        if (!(await cache.match(url))) {
          const earlier = HASHED_ASSET.test(path) ? await fromOtherBuild(url) : undefined;
          if (earlier) {
            await cache.put(url, earlier);
          } else {
            const response = await networkFetch(url, { cache: 'no-cache' });
            if (response.ok) await cache.put(url, response);
            else failed += 1;
          }
        }
      } catch {
        failed += 1;
      }
      done += bytes;
      if (report) report(done, total);
    }
  }

  await Promise.all([next(), next(), next(), next()]);
  if (failed > 0) {
    throw new Error(`${failed} files could not be downloaded`);
  }
}

async function uninstall() {
  installedKnown = false;
  const names = await caches.keys();
  await Promise.all(
    names
      .filter((name) =>
        name.startsWith(APP_PREFIX) ||
        name.startsWith(LEGACY_PREFIX) ||
        name === FILES_CACHE ||
        name === META_CACHE ||
        name === FONTS_CACHE_NAME
      )
      .map((name) => caches.delete(name))
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      // Installed: this build's files first, or this worker waits for the
      // next try, and the installed version keeps serving offline.
      if (await isInstalled()) await precache();
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // Read again: the person may have installed Feuillet, with the
      // earlier worker, since this one looked.
      installedKnown = undefined;
      const installed = await isInstalled();
      const names = await caches.keys();
      const earlierBuilds = names.filter(
        (name) => name.startsWith(APP_PREFIX) && name !== APP_CACHE
      );
      // Caches are listed in the order they were made.
      const previous = installed ? earlierBuilds[earlierBuilds.length - 1] : undefined;
      const kept = new Set(
        installed ? [APP_CACHE, previous, FILES_CACHE, META_CACHE, FONTS_CACHE_NAME] : []
      );
      await Promise.all(
        names.filter((name) => !kept.has(name)).map((name) => caches.delete(name))
      );
      await self.clients.claim();
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of clients) {
        client.postMessage({ type: 'FEUILLET_BUILD', build: BUILD_ID });
      }
    })()
  );
});

async function getCachedWithExpiry(cacheName, request, maxAge) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);

  if (!cached) {
    return null;
  }

  const cachedTime = cached.headers.get('sw-cached-time');
  if (cachedTime) {
    const age = Date.now() - parseInt(cachedTime, 10);
    if (!forceOfflineMode && navigator.onLine && age > maxAge) {
      return null;
    }
  }

  return cached;
}

async function cacheWithExpiry(cacheName, request, response) {
  const cache = await caches.open(cacheName);
  const headers = new Headers(response.headers);
  headers.set('sw-cached-time', Date.now().toString());

  const modifiedResponse = new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: headers
  });

  await cache.put(request, modifiedResponse);
}

/** Where a request's file is kept, or null when it is not. */
function cacheFor(request, url) {
  if (url.origin === self.location.origin) {
    const path = url.pathname;
    if (!path.startsWith(BASE_PATH)) return null;
    const relative = path.slice(BASE_PATH.length);
    if (HASHED_ASSET.test(path)) return APP_CACHE;
    // BusyTeX keeps its packages itself (IndexedDB).
    if (relative.startsWith('core/') && relative.endsWith('.data')) return null;
    if (/^(assets|core|badges|templates)\//.test(relative)) return FILES_CACHE;
    // The site's own files at its root (manifest.json, icons…), not the
    // servers' addresses (collab/, texlive/, .well-known/, docs).
    if (/^[^/]+\.[a-z0-9]+$/i.test(relative) && relative !== 'sw.js') {
      return FILES_CACHE;
    }
    return null;
  }

  if (
    isAllowedAirgapProtocol(url.protocol) &&
    isAllowedAirgapHost(url.hostname) &&
    // TeX Live packages BusyTeX fetches go to the project's cache.
    !/^texlive[0-9]*\./.test(url.hostname)
  ) {
    return FILES_CACHE;
  }
  return null;
}

/** What is kept at an address: this build's file before an earlier one's,
 * whose cache, made first, would come first. */
async function kept(address) {
  return (
    (await caches.match(address, { cacheName: APP_CACHE })) || (await caches.match(address))
  );
}

async function fromCaches(request) {
  return (await kept(request)) || (await kept(request.url));
}

// A page asked for while offline: a page of the guide, which installing
// keeps (scripts/guideBuild.ts), or else the app.
async function offlinePage(request) {
  const url = new URL(request.url);
  if (url.origin === self.location.origin && url.pathname.startsWith(GUIDE_PATH)) {
    const page = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
    const cached = await kept(new URL(page, url.origin).href);
    if (cached) return cached;
  }
  return kept(APP_SHELL_URL);
}

async function keep(cacheName, request, response) {
  try {
    const cache = await caches.open(cacheName);
    await cache.put(request, response);
  } catch (error) {
    console.warn('[ServiceWorker] Could not keep', request.url, error);
  }
}

async function respond(event, cacheName) {
  const request = event.request;

  // Not installed, the forced offline mode included: the server, as
  // without this worker (the app itself behaves as offline).
  if (!(await isInstalled())) {
    return fetch(request);
  }

  if (forceOfflineMode) {
    const cached = request.mode === 'navigate'
      ? await offlinePage(request)
      : await fromCaches(request);
    if (cached) return cached;
    throw new Error('Resource not available offline');
  }

  // A build's file never changes: from here when it is here.
  if (cacheName === APP_CACHE) {
    const cached = await kept(request.url);
    if (cached) return cached;
  }

  try {
    const response = await networkFetch(request);
    // index.html stays as this build installed it: a newer one, already
    // published, comes with the next worker, with its files.
    if (cacheName && request.mode !== 'navigate' && response.status === 200 && response.type !== 'opaque') {
      event.waitUntil(keep(cacheName, request, response.clone()));
    }
    return response;
  } catch (error) {
    if (request.mode === 'navigate') {
      const page = await offlinePage(request);
      if (page) return page;
    }
    const cached = await fromCaches(request);
    if (cached) return cached;
    throw error;
  }
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  if (airgapExternalRequests && isBlockedByAirgap(event.request)) {
    event.respondWith(
      (async () => {
        const cachedResponse = await fromCaches(event.request);
        if (cachedResponse) return cachedResponse;
        return blockedByAirgapResponse(event.request);
      })()
    );
    return;
  }

  if (event.request.method === 'POST' && url.searchParams.has('share-target')) {
    event.respondWith(handleShareTarget(event.request));
    return;
  }

  if (event.request.method !== 'GET') {
    return;
  }

  // Not installed: nothing is kept, the browser asks the server itself.
  if (installedKnown === false) {
    return;
  }

  if (url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com') {
    event.respondWith(
      (async () => {
        if (!(await isInstalled())) return fetch(event.request);
        const cached = await getCachedWithExpiry(
          FONTS_CACHE_NAME,
          event.request,
          CACHE_MAX_AGE[FONTS_CACHE_NAME]
        );
        if (cached) return cached;
        try {
          const response = await networkFetch(event.request);
          if (response.ok) {
            await cacheWithExpiry(FONTS_CACHE_NAME, event.request, response.clone());
          }
          return response;
        } catch (error) {
          const fallbackCached = await caches.match(event.request);
          if (fallbackCached) return fallbackCached;
          throw error;
        }
      })()
    );
    return;
  }

  const cacheName = cacheFor(event.request, url);
  if (!cacheName && event.request.mode !== 'navigate') {
    return;
  }

  event.respondWith(respond(event, cacheName));
});

function reply(event, message) {
  const port = event.ports && event.ports[0];
  if (port) port.postMessage(message);
}

/** Keeps the given files of the site (BusyTeX's), for an installed Feuillet. */
async function keepFiles(urls, report) {
  const cache = await caches.open(FILES_CACHE);
  let failed = 0;
  let done = 0;
  for (const address of urls) {
    const url = new URL(address, self.location.origin).href;
    try {
      const response = await networkFetch(url, { cache: 'no-cache' });
      if (response.ok) await cache.put(url, response);
      else failed += 1;
    } catch {
      failed += 1;
    }
    done += 1;
    if (report) report(done, urls.length);
  }
  if (failed > 0) throw new Error(`${failed} files could not be downloaded`);
}

async function hasFiles(urls) {
  const cache = await caches.open(FILES_CACHE);
  for (const address of urls) {
    const url = new URL(address, self.location.origin).href;
    if (!(await cache.match(url))) return false;
  }
  return true;
}

async function forgetFiles(prefix) {
  const cache = await caches.open(FILES_CACHE);
  const start = new URL(prefix, self.location.origin).href;
  const requests = await cache.keys();
  await Promise.all(
    requests
      .filter((request) => request.url.startsWith(start))
      .map((request) => cache.delete(request))
  );
}

self.addEventListener('message', (event) => {
  const data = event.data || {};

  if (data.type === 'SET_FORCE_OFFLINE_MODE') {
    forceOfflineMode = data.enabled === true;
    return;
  }

  if (data.type === 'SET_AIRGAP_EXTERNAL_REQUESTS') {
    airgapExternalRequests = data.enabled === true;
    return;
  }

  const progress = (done, total) => reply(event, { progress: { done, total } });
  const work = {
    FEUILLET_OFFLINE_STATUS: async () => ({
      build: BUILD_ID,
      installed: await isInstalled(),
      bytes: PRECACHE.reduce((sum, [, bytes]) => sum + bytes, 0),
    }),
    FEUILLET_OFFLINE_INSTALL: async () => {
      // Installed once every file is here. Cut before, it is not, and the
      // next try downloads only the files that lack.
      await precache(progress);
      const meta = await caches.open(META_CACHE);
      await meta.put(
        INSTALLED_URL,
        new Response(JSON.stringify({ since: Date.now() }), {
          headers: { 'Content-Type': 'application/json' },
        })
      );
      installedKnown = true;
      return { installed: true };
    },
    FEUILLET_OFFLINE_UNINSTALL: async () => {
      await uninstall();
      return { installed: false };
    },
    FEUILLET_KEEP_FILES: async () => {
      if (!(await isInstalled())) throw new Error('Feuillet is not installed');
      await keepFiles(data.urls || [], progress);
      return { kept: true };
    },
    FEUILLET_HAS_FILES: async () => ({ kept: await hasFiles(data.urls || []) }),
    FEUILLET_FORGET_FILES: async () => {
      await forgetFiles(data.prefix);
      return { forgotten: true };
    },
  }[data.type];

  if (!work) return;
  event.waitUntil(
    work().then(
      (result) => reply(event, { done: true, result }),
      (error) => reply(event, { done: true, error: String((error && error.message) || error) })
    )
  );
});
