/* Global namespace + configuration. The question itself comes from a spreadsheet (see data/questions.csv). */
window.Credible = {
  config: {
    // Which day to load. null = today's date; otherwise 'YYYY-MM-DD'. A ?date=YYYY-MM-DD URL parameter overrides this.
    puzzleDate: null,
    // Questions with no Date column are used one per day, in row order, starting on this date, then repeating.
    startDate: '2026-11-17',
    maxGuesses: 3,          // adjustable starting rule

    // Points. A perfect game is start + tries[0] + rating[0] + cluePool = 1000; the total never goes below 0.
    scoring: {
      start: 500,
      tries: [200, 120, 50],                 // solved on the 1st, 2nd, 3rd try
      outOfTries: -200,
      rating: [100, 0, -50, -100, -200],     // final credibility rating that is 0, 1, 2, 3, 4 points off
      cluePool: 200,                         // split evenly across the question's clue pages
      graceSec: 60, stepSec: 10, stepPenalty: 15   // -15 for every full 10 s after 60 s, so the first one is at 1:10
    },

    // Web app URL from the Google Sheet's script (sheets/Code.gs > Deploy > Web app). It both serves the day's question
    // and receives finished games to update the averages. Leave empty to play from the local file below.
    sheetUrl: 'https://script.google.com/macros/s/AKfycbz3mAp9XpHooLlS-G9Dtz47gl-I4JK2EW7qImbWqUKD5KRMExOJIppNq5hdV9CYofHq/exec',
    // CSV copy of the same table. Used when sheetUrl is empty or unreachable. Needs http(s), not file://.
    localFile: 'data/questions.csv',

    // Page proxies. Most news sites refuse to be shown in an iframe; a proxy lets them load and records links the player clicks
    // inside them. If no proxy is reachable the browser falls back to loading pages directly (sites that block framing stay blank).
    // Sites loaded without the proxy, e.g. ones whose bot check only works in an ordinary browser visit. Clicks inside
    // them are not recorded, and a site that forbids embedding will stay blank.
    directSites: ['vtforeignpolicy.com'],
    localProxyUrl: 'http://localhost:8787',   // used only when the game is opened from localhost (node proxy/server.js)
    proxyUrl: 'https://credible.swaggysimon24.workers.dev'   // hosted proxy for GitHub Pages etc.: your Cloudflare Worker, e.g. 'https://credible.YOURNAME.workers.dev'
  }
};
