import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDesignMotionBlueprint,
  deriveImageQueriesFromPrompt,
  filterAndNormalizeOpenverseResults,
  gatherProjectMediaImages,
  isSafeMediaUrl,
  normalizeOtexDesignOptions,
} from "../server/otexMedia.ts";

test("deriveImageQueriesFromPrompt maps Darija, Arabic, French, and English domains to crisp stock queries", () => {
  const doctorDarija = deriveImageQueriesFromPrompt("9ad lia web dyal douctour");
  assert.ok(doctorDarija.some((q) => /doctor|clinic|medical/i.test(q)));

  const cafeArabic = deriveImageQueriesFromPrompt("صاوب ليا موقع مقهى");
  assert.ok(cafeArabic.some((q) => /coffee|cafe|restaurant/i.test(q)));

  const gymFr = deriveImageQueriesFromPrompt("site web pour fitness gym");
  assert.ok(gymFr.some((q) => /gym|fitness|workout/i.test(q)));

  const fallback = deriveImageQueriesFromPrompt("qwerty");
  assert.ok(fallback.length >= 1);
});

test("filterAndNormalizeOpenverseResults removes SVGs, PDFs, low-res images, bad titles, and ranks StockSnap first", () => {
  const cleaned = filterAndNormalizeOpenverseResults(
    [
      {
        id: "bad-pdf",
        title: "Medical report",
        url: "https://example.com/report.pdf",
        width: 1200,
        height: 800,
        source: "wikimedia",
        filetype: "pdf",
      },
      {
        id: "bad-svg",
        title: "Clinic icon",
        url: "https://example.com/icon.svg",
        width: 1200,
        height: 1200,
        source: "wikimedia",
        filetype: "svg",
      },
      {
        id: "low-res",
        title: "Small doctor photo",
        url: "https://example.com/small.jpg",
        width: 320,
        height: 200,
        source: "stocksnap",
        filetype: "jpg",
      },
      {
        id: "bad-http",
        title: "Insecure photo",
        url: "http://example.com/photo.jpg",
        width: 1600,
        height: 1000,
        source: "stocksnap",
        filetype: "jpg",
      },
      {
        id: "good-wm",
        title: "Modern Hospital Atrium",
        url: "https://upload.wikimedia.org/hospital.jpg",
        width: 1600,
        height: 1067,
        source: "wikimedia",
        filetype: "jpg",
      },
      {
        id: "good-snap",
        title: "Doctor Patient Consultation",
        url: "https://cdn.stocksnap.io/img-thumbs/960w/EDI8LWKSBB.jpg",
        width: 4000,
        height: 2667,
        source: "stocksnap",
        filetype: "jpg",
      },
    ],
    "doctor clinic",
    6
  );

  assert.equal(cleaned.length, 2);
  assert.equal(cleaned[0].source, "stocksnap");
  assert.equal(cleaned[0].orientation, "landscape");
  assert.equal(isSafeMediaUrl("https://cdn.stocksnap.io/a.jpg"), true);
  assert.equal(isSafeMediaUrl("javascript:alert(1)"), false);
  assert.equal(isSafeMediaUrl("http://insecure.example/a.jpg"), false);
});

test("gatherProjectMediaImages interleaves and deduplicates results across queries", async () => {
  const images = await gatherProjectMediaImages({
    prompt: "creat web site doctour",
    queries: ["doctor clinic", "hospital interior"],
    maxTotal: 3,
    searchFn: async (q) =>
      q === "doctor clinic"
        ? [
            {
              id: "1",
              url: "https://cdn.stocksnap.io/1.jpg",
              thumbnail_url: "https://cdn.stocksnap.io/1.jpg",
              alt: "Doctor 1",
              width: 1600,
              height: 1000,
              source: "stocksnap",
              query: q,
              orientation: "landscape",
            },
            {
              id: "2",
              url: "https://cdn.stocksnap.io/dup.jpg",
              thumbnail_url: "https://cdn.stocksnap.io/dup.jpg",
              alt: "Dup",
              width: 1600,
              height: 1000,
              source: "stocksnap",
              query: q,
              orientation: "landscape",
            },
          ]
        : [
            {
              id: "3",
              url: "https://cdn.stocksnap.io/dup.jpg",
              thumbnail_url: "https://cdn.stocksnap.io/dup.jpg",
              alt: "Dup",
              width: 1600,
              height: 1000,
              source: "stocksnap",
              query: q,
              orientation: "landscape",
            },
            {
              id: "4",
              url: "https://cdn.stocksnap.io/2.jpg",
              thumbnail_url: "https://cdn.stocksnap.io/2.jpg",
              alt: "Interior",
              width: 1600,
              height: 1000,
              source: "stocksnap",
              query: q,
              orientation: "landscape",
            },
          ],
  });

  assert.equal(images.length, 3);
  assert.deepEqual(
    images.map((i) => i.url),
    [
      "https://cdn.stocksnap.io/1.jpg",
      "https://cdn.stocksnap.io/dup.jpg",
      "https://cdn.stocksnap.io/2.jpg",
    ]
  );
});

test("buildDesignMotionBlueprint reflects chosen style, motion, accent, fonts, features, and verified URLs", () => {
  const opts = normalizeOtexDesignOptions({
    style: "luxury-dark",
    motion: "cinematic",
    accent: "emerald",
    fonts: "editorial-serif",
    include_images: true,
    dark_mode_toggle: true,
    multilingual: true,
    interactive_forms: true,
    filters_search: true,
    charts_metrics: true,
  });

  const blueprint = buildDesignMotionBlueprint(opts, [
    {
      id: "hero-1",
      url: "https://cdn.stocksnap.io/img-thumbs/960w/HERO.jpg",
      thumbnail_url: "https://cdn.stocksnap.io/img-thumbs/960w/HERO.jpg",
      alt: "Modern Clinic",
      width: 1920,
      height: 1280,
      source: "stocksnap",
      query: "modern clinic",
      orientation: "landscape",
    },
  ]);

  assert.match(blueprint, /Luxury Dark/i);
  assert.match(blueprint, /CINEMATIC/i);
  assert.match(blueprint, /Emerald/i);
  assert.match(blueprint, /Playfair Display/i);
  assert.match(blueprint, /Dark \/ Light Theme Toggle/i);
  assert.match(blueprint, /EN \/ FR \/ AR/i);
  assert.match(blueprint, /Live Filters & Search/i);
  assert.match(blueprint, /Animated Data Visuals/i);
  assert.match(blueprint, /https:\/\/cdn\.stocksnap\.io\/img-thumbs\/960w\/HERO\.jpg/);
});
