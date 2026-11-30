/* Instructions, Credits and Your Data windows (opened from the Start menu). */
(function (C) {
  C.info = {
    buildHelp: function (body) {
      var p = C.config.scoring, first = p.graceSec + p.stepSec;
      body.classList.add('doc');
      body.innerHTML =
        '<h2><img src="images/retrobar/help.png" width="16" height="16" alt=""> How to play Credible</h2>' +
        '<ol><li><b>Investigate</b> the article in the Internet Browser. Follow links or search the web.</li>' +
        '<li><b>Answer</b> in the Control Panel: pick a category and a credibility rating. The right category solves it; if several categories fit, any one counts.</li>' +
        '<li>You get <b>' + C.game.max + ' guesses</b>. Afterwards, the Task Manager shows your score, the reasoning and sources.</li></ol>' +
        '<h3>Score (up to 1000)</h3><ul><li>You start with <b>' + p.start + '</b>.</li>' +
        '<li>Clue pages you open while investigating add up to <b>' + p.cluePool + '</b>.</li>' +
        '<li>Solving on try 1, 2 or 3 adds <b>' + p.tries.join(', ') + '</b>. Running out of tries costs ' + -p.outOfTries + '.</li>' +
        '<li>Your final rating: exact adds <b>' + p.rating[0] + '</b>, 1 off adds ' + p.rating[1] + ', and 2, 3 or 4 off cost ' + p.rating.slice(2).map(function (n) { return -n; }).join(', ') + '.</li>' +
        '<li>Hurry: from <b>' + C.game.fmtTime(first * 1000) + '</b> you lose ' + p.stepPenalty + ' every ' + p.stepSec + ' seconds.</li></ul>' +
        '<ul><li>Blank page? Open it in a new tab with <b>↗</b>.</li>' +
        '<li>To play another day, click the taskbar clock.</li></ul>';    },
    buildPrivacy: function (body) {
      body.classList.add('doc');
      body.innerHTML =
        '<h2>Your data</h2>' +
        '<p class="note">A not-for-profit student research project studying which kinds of information disorder are harder to identify, and giving people practice.</p>' +
        '<h3>What we record, anonymously</h3><ul>' +
        '<li>Your guesses, ratings, result, score and time played</li>' +
        '<li>Number of visits, with the first and latest date and time</li>' +
        '<li>Number of pages, clue pages and searches used</li>' +
        '<li>A random ID saved in this browser, to link your puzzles</li></ul>' +
        '<h3>What we don’t record</h3><p>Your name, email, account, location, device details, search words or page addresses.</p>' +
        '<p class="small">Article sites and search engines have their own privacy practices. They, and the services that store our results, receive ordinary connection details such as your IP address; we don’t add these to the research data.</p>' +
        '<p><label><input type="checkbox" data-track> <b>Share my anonymous results</b></label></p>' +
        '<p class="small">You can play either way. Turning this off stops further sending; results already sent are kept.</p>';
      var box = body.querySelector('[data-track]');
      box.checked = C.stats.enabled();
      box.addEventListener('change', function () { C.stats.setEnabled(box.checked); });
    },
    buildCredits: function (body) {
      body.classList.add('doc');
      body.innerHTML =
        '<h2>Credits</h2>' +
        '<h3>Articles</h3><p>Real web pages from their publishers. Categories, ratings and reasoning are the course authors’ analysis.</p>' +
        '<h3>Music</h3><p>“dream OS” by <b>alyzea</b> (<a href="https://www.youtube.com/watch?v=pr6t6AJ6lho" target="_blank" rel="noopener noreferrer">original</a>). All rights remain with the artist.</p>' +
        '<h3>Visuals</h3><p><code>help.png</code> from <b>RetroBar</b>, Apache License 2.0, © Sam Johnson and community contributors (see <code>licenses/</code>). Wallpaper and taskbar art were supplied with the project. Windows XP is a Microsoft trademark; this unofficial educational homage is not affiliated with Microsoft.</p>' +
        '<h3>Categories</h3><p>Wardle &amp; Derakhshan’s seven types of information disorder, plus “No information disorder identified.”</p>' +
        '<p class="small">EIS 103 course project, demo version.</p>';
    }
  };
})(window.Credible);
