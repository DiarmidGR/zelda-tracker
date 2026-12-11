/* Pieces of Heart — account corner.
 *
 * Asks the backend who is signed in (GET /api/auth/me). The corner utility
 * ships labelled "Sign in" — the honest default for guests and for any
 * visitor the backend can't place. For a confirmed signed-in visitor it
 * flips to "Sign out" and becomes a real sign-out: it POSTs
 * /api/auth/logout, then lands on signin.html. Progress still lives in the
 * browser for now — this file only owns the session edge.
 */
(function () {
  "use strict";

  var signout = document.getElementById("sign-out");

  fetch("/api/auth/me")
    .then(function (res) {
      if (!res.ok) return null; // 401 guest — the default label already fits
      return res.json();
    })
    .then(function (data) {
      if (!data || !data.user) return; // guest or no backend — keep the door
      signout.textContent = "Sign out";
      signout.title = "Signed in as " + data.user.email;
      // Tell the tracker there is a session to reconcile with: app.js
      // listens for this event and pulls/pushes the player's collection.
      window.dispatchEvent(new CustomEvent("auth:signed-in", {
        detail: { user: data.user },
      }));
      signout.addEventListener("click", function (ev) {
        ev.preventDefault();
        fetch("/api/auth/logout", { method: "POST" }).finally(function () {
          window.location.assign("signin.html");
        });
      });
    })
    .catch(function () {
      /* Backend unreachable (static preview) — the guest default stands. */
    });
})();
