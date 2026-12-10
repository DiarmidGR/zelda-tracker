/* Hyrule Heart Tracker — sign-in page modal.
 *
 * Opens and closes the register dialog that sits behind the "Register new
 * user" trigger under the Sign in button. There is no auth backend yet, so
 * the dialog is UI only: the form is inert and Create account does nothing
 * until accounts exist. Styling lives in the "Register modal" section of
 * style.css.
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

  // No backend yet: the form submits nowhere, so pressing Create account
  // simply does nothing.
  modal.querySelector("form").addEventListener("submit", function (ev) {
    ev.preventDefault();
  });
})();