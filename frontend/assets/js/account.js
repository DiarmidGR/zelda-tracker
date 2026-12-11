/* Pieces of Heart — account corner.
 *
 * Asks the backend who is signed in (GET /api/auth/me). For a signed-in
 * visitor the header's corner utility becomes a real sign-out: it POSTs
 * /api/auth/logout, then lands on signin.html. Guests keep the quiet walk
 * to the sign-in door, and a static preview with no backend reachable
 * leaves everything untouched. Progress still lives in the browser for
 * now — this file only owns the session edge.
 */
(function () {
  "use strict";

  var signout = document.getElementById("sign-out");

  fetch("/api/auth/me")
    .then(function (res) {
      if (!res.ok) return null;
      return res.json();
    })
    .then(function (data) {
      if (!data || !data.user) return; // guest or no backend — keep the link
      signout.title = "Signed in as " + data.user.email;
      signout.addEventListener("click", function (ev) {
        ev.preventDefault();
        fetch("/api/auth/logout", { method: "POST" }).finally(function () {
          window.location.assign("signin.html");
        });
      });
    })
    .catch(function () {
      /* Backend unreachable — the link stays a walk to signin.html. */
    });
})();
