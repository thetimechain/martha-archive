import { Hono } from "hono";
import { isSlug } from "../lib/params.js";
import { siteHost } from "../lib/seo.js";

// The phone app. public/m/app.js draws every view; this page only starts it.
// It repeats pages the site already has, so search engines are asked to index those instead.

export const mobileRoute = new Hono();

const DESCRIPTION = "An index of Martha Stewart's television episodes. Search by guest, ingredient, holiday, or place.";

const SHELL = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>Martha Episodes</title>
  <meta name="description" content="${DESCRIPTION}">
  <meta name="robots" content="noindex, follow">
  <meta name="color-scheme" content="light">
  <meta name="theme-color" content="#F5F0E4">
  <meta name="apple-mobile-web-app-status-bar-style" content="default">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-title" content="Martha Episodes">
  <meta name="mobile-web-app-capable" content="yes">
  <link rel="manifest" href="/static/m/manifest.json">
  <link rel="apple-touch-icon" sizes="180x180" href="/static/icons/icon-180.png">
  <link rel="icon" href="/static/favicon.svg" type="image/svg+xml">
  <meta property="og:type" content="website">
  <meta property="og:title" content="Martha Episodes">
  <meta property="og:description" content="${DESCRIPTION}">
  <meta property="og:url" content="${siteHost()}/m/">
  <meta property="og:image" content="${siteHost()}/static/icons/og-wordmark.png">
  <link rel="preload" href="/api/episodes/compact" as="fetch" crossorigin>
  <link rel="stylesheet" href="/static/m/style.css">
</head>
<body>
  <div id="app"></div>
  <noscript><p style="padding: 24px">This app needs JavaScript. <a href="/episodes" style="text-decoration: underline">The archive</a> works without it.</p></noscript>
  <script src="/static/m/app.js"></script>
</body>
</html>`;

// The addresses route() in app.js draws. Any other path under /m/ is a 404.
mobileRoute.on("GET", ["/m/", "/m/guests", "/m/random", "/m/about", "/m/episode/:slug", "/m/show/:slug", "/m/show/:slug/:season{s[0-9]{1,3}}"], (c) =>
  isSlug(c.req.param("slug") ?? "app") ? c.html(SHELL) : c.notFound(),
);
mobileRoute.get("/m", (c) => c.redirect(`/m/${new URL(c.req.url).search}`, 301));
