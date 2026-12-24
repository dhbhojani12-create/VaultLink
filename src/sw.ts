/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core';
import { precacheAndRoute } from 'workbox-precaching';
import { registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { saveSharedPayload, type StoredSharedFile } from './lib/shareInbox';

const swSelf = self as unknown as ServiceWorkerGlobalScope;

declare global {
  interface WindowOrWorkerGlobalScope {
    __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
  }
}

swSelf.skipWaiting();
clientsClaim();

precacheAndRoute(self.__WB_MANIFEST);

// Cache Google Fonts for crisp offline rendering
registerRoute(
  ({ url }) => url.origin === 'https://fonts.googleapis.com',
  new CacheFirst({
    cacheName: 'google-fonts-cache',
    plugins: [
      new ExpirationPlugin({ maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  })
);

registerRoute(
  ({ url }) => url.origin === 'https://fonts.gstatic.com',
  new CacheFirst({
    cacheName: 'gstatic-fonts-cache',
    plugins: [
      new ExpirationPlugin({ maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  })
);

// Handle Android Web Share Target POST multipart/form-data submissions
swSelf.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'POST') return;

  const url = new URL(request.url);
  if (!url.pathname.endsWith('/share-target')) return;

  event.respondWith(
    (async () => {
      try {
        const formData = await request.formData();
        const title = String(formData.get('title') ?? '').trim();
        const text = String(formData.get('text') ?? '').trim();
        const sharedUrl = String(formData.get('url') ?? '').trim();

        const rawFiles = formData.getAll('files');
        const files: StoredSharedFile[] = [];
        for (const entry of rawFiles) {
          if (entry instanceof File && entry.size > 0) {
            files.push({
              name: entry.name || 'shared-file',
              type: entry.type || 'application/octet-stream',
              size: entry.size,
              blob: entry,
            });
          }
        }

        if (files.length > 0 || title || text || sharedUrl) {
          await saveSharedPayload({
            id: crypto.randomUUID(),
            title,
            text,
            url: sharedUrl,
            files,
            createdAt: new Date().toISOString(),
          });
        }

        // Redirect back to the app root (works for both / and /VaultLink/ subpaths)
        const basePath = url.pathname.replace(/share-target$/, '');
        return Response.redirect(`${url.origin}${basePath}?shared=1`, 303);
      } catch (err) {
        console.error('Share target handling failed:', err);
        const basePath = url.pathname.replace(/share-target$/, '');
        return Response.redirect(`${url.origin}${basePath}?shared=error`, 303);
      }
    })()
  );
});
