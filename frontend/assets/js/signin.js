/* Hyrule Heart Tracker — sign-in page.
 *
 * Wires the sign-in form and the register dialog to the backend auth API
 * (POST /api/auth/login, POST /api/auth/register). Success lands on the
 * tracker; a failure shows the server's message in the .form-error line
 * under the fields. Styling lives in the "Sign in" and "Register modal"
 * sections of style.css.
 */
(function () {
  "use strict";

  var modal = document.getElementById("register-modal");
  var openBtn = document.getElementById("register-open");
  var closeBtn = document.getElementById("register-close");

  openBtn.addEventListener("click", function () {
    modal.showModal();
    /* Land the caret in the first field — the dialog is a form, not a
     * notice, so the visitor should be able to start typing at once. */
    document.getElementById("register-email").focus();
  });

  closeBtn.addEventListener("click", function () {
    modal.close();
  });

  // Close when clicking the backdrop (the dialog element itself), the same
  // way the tracker's lightbox does.
  modal.addEventListener("click", function (ev) {
    if (ev.target === modal) modal.close();
  });

  // Already signed in? The tracker is the room, not the door.
  fetch("/api/auth/me")
    .then(function (res) {
      if (res.ok) window.location.replace("index.html");
    })
    .catch(function () {
      /* Backend unreachable (static preview) — stay put. */
    });

  function showError(el, message) {
    el.textContent = message;
    el.hidden = false;
  }

  function clearError(el) {
    el.textContent = "";
    el.hidden = true;
  }

  // POST JSON to the auth API. Resolves with the parsed body, or rejects
  // with the server's error message ready to show.
  function postJson(url, body) {
    return fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
      .then(function (res) {
        return res.json().then(function (data) {
          if (!res.ok) throw new Error(data.error || "Something went wrong.");
          return data;
        });
      })
      .catch(function (err) {
        // fetch itself throws a TypeError when the network call fails.
        if (err instanceof TypeError) {
          throw new Error("Cannot reach the server — is the backend running?");
        }
        throw err;
      });
  }

  var signInForm = document.getElementById("signin-form");
  var signInError = document.getElementById("signin-error");
  signInForm.addEventListener("submit", function (ev) {
    ev.preventDefault();
    clearError(signInError);
    postJson("/api/auth/login", {
      email: document.getElementById("signin-email").value,
      password: document.getElementById("signin-password").value,
    })
      .then(function () {
        window.location.assign("index.html");
      })
      .catch(function (err) {
        showError(signInError, err.message);
      });
  });

  var registerForm = document.getElementById("register-form");
  var registerError = document.getElementById("register-error");
  registerForm.addEventListener("submit", function (ev) {
    ev.preventDefault();
    clearError(registerError);
    var password = document.getElementById("register-password").value;
    var confirm = document.getElementById("register-password-confirm").value;
    if (password !== confirm) {
      showError(registerError, "Passwords do not match.");
      return;
    }
    postJson("/api/auth/register", {
      email: document.getElementById("register-email").value,
      password: password,
    })
      .then(function () {
        window.location.assign("index.html");
      })
      .catch(function (err) {
        showError(registerError, err.message);
      });
  });
})();
