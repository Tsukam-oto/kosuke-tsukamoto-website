// Public HTML routes. The analytics test checks this list against the site files.
const pages = new Set([
  "/",
  "/chi-no-toshokan/",
  "/chi-no-toshokan/music-library/",
  "/chi-no-toshokan/myth-series/",
  "/chi-no-toshokan/research-dossiers/",
  "/chi-no-toshokan/research/",
  "/chi-no-toshokan/specials/",
  "/contact/",
  "/lyric-clips/",
  "/lyric-constellation/",
  "/lyric-strata/",
  "/lyrics/",
  "/mimi-history/",
  "/music-education/",
  "/profile/",
  "/releases/2026-12-18-records/",
  "/releases/",
  "/releases/2026-11-22/",
  "/releases/artwork-project/",
  "/school-song/",
  "/special-thanks/",
  "/special-thanks/eastgate/",
  "/special-thanks/ucnuc/",
  "/tools/chord-review/",
  "/voice-box/",
  "/voices/",
  "/works/",
  "/works/all-around-you/",
  "/works/aoiro-no-shi/",
  "/works/clarinet-piano-fukei/",
  "/works/clarinet-piano-ongi/",
  "/works/fanfare-sora/",
  "/works/futashika/",
  "/works/hana-to-konetsu/",
  "/works/hibi/",
  "/works/kono-fuukei-ni-yosete/",
  "/works/kotoba-wo-tebanashite/",
  "/works/moshi-kotoba-ga/",
  "/works/ongaku-no-fuukei/",
  "/works/ongaku-no-fuukei/anata-to/",
  "/works/ongaku-no-fuukei/asa-ni-nattara/",
  "/works/ongaku-no-fuukei/deai/",
  "/works/ongaku-no-fuukei/harewataru-sora/",
  "/works/ongaku-no-fuukei/haru-ni-afurete/",
  "/works/ongaku-no-fuukei/korekara/",
  "/works/ongaku-no-fuukei/natsu-wo-suikonde/",
  "/works/ongaku-no-fuukei/negai/",
  "/works/ongaku-no-fuukei/tadanaka/",
  "/works/umi-ni-made-anata-wa-hon-wo-tsurete-kite/",
  "/works/undokai-fanfare-4-asa/",
  "/works/undokai-fanfare/",
  "/yohaku/",
]);

export function pageviewPath(pathname) {
  const path = pathname.replace(/\/(?:index\.html|index)$/, "/").replace(/\.html$/, "").replace(/\/?$/, "/");
  return pages.has(path) ? path : null;
}

export function analyticsOrigin(env) {
  return env.ANALYTICS_ORIGIN || "https://kosuke-tsukamoto-website.pages.dev";
}
