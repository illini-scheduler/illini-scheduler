// The old address's redirect (#334, D92). Until 2026-11-29 the site was https://kamransingri.github.io/illini-scheduler/
// and GitHub doesn't redirect Pages after a move. The owner's own site, kamransingri/kamransingri.github.io, is the same
// origin: this script sits inline at the top of its 404.html, which GitHub Pages serves for every old path. It sends the
// visitor to the same path, query and fragment on the new address and, until 2027-06-01, adds what the student saved on
// the old address to the fragment, which browsers never send to a server. web/lib/oldsite.ts reads it there and asks.
// Change it here first, then copy it there. web/tests/unit/oldsite.test.ts runs it.
(function () {
  var BASE = "/illini-scheduler";
  var path = location.pathname;
  if (path !== BASE && path.indexOf(BASE + "/") !== 0) return;
  var to = "https://illini-scheduler.github.io" + (path === BASE ? BASE + "/" : path) + location.search;
  var hash = location.hash;
  // Every key on the privacy page but seat alerts, whose push subscription can't move, and the watch list, which the
  // site dropped with seat tracking (#409; web/lib/oldsite.ts)
  var KEYS = [
    "illini-scheduler:cart:v1",
    "illini-scheduler:prefs:v1",
    "illini-scheduler:plans:v1",
    "illini-scheduler:about-you:v1",
    "illini-scheduler:home:v1",
    "illini-score-weights",
    "illini-scheduler:mycourses:v1",
  ];
  var saved = {};
  var n = 0;
  if (Date.now() < Date.UTC(2027, 5, 1)) {
    try {
      for (var i = 0; i < KEYS.length; i++) {
        var v = localStorage.getItem(KEYS[i]);
        if (v) {
          saved[KEYS[i]] = v;
          n++;
        }
      }
    } catch (e) {
      n = 0; // storage blocked: just redirect
    }
  }
  if (n) {
    var bytes = new TextEncoder().encode(JSON.stringify({ v: 1, h: hash, k: saved }));
    var bin = "";
    for (var j = 0; j < bytes.length; j++) bin += String.fromCharCode(bytes[j]);
    hash = "#old-site=" + btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  location.replace(to + hash);
})();
