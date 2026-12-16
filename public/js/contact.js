// Crab Lab · contact page: tabs + sending the forms.

(() => {
  const tabs = document.querySelectorAll(".contact-tabs .tab");
  const forms = document.querySelectorAll(".contact-form");
  const MAX_CV = 5 * 1024 * 1024;

  function show(name) {
    if (!document.getElementById(`form-${name}`)) name = "general";
    tabs.forEach((t) => t.setAttribute("aria-selected", t.dataset.tab === name));
    forms.forEach((f) => (f.hidden = f.dataset.form !== name));
  }
  tabs.forEach((t) =>
    t.addEventListener("click", () => {
      show(t.dataset.tab);
      history.replaceState(null, "", `#${t.dataset.tab}`);
    })
  );
  show(location.hash.slice(1));
  window.addEventListener("hashchange", () => show(location.hash.slice(1)));

  // When the page opened (a simple spam check on the server)
  forms.forEach((f) => (f.elements.started.value = Date.now()));

  // Show the chosen CV's name
  const cv = document.querySelector('input[name="cv"]');
  cv?.addEventListener("change", () => {
    const label = cv.closest(".file-drop").querySelector("b");
    const file = cv.files[0];
    label.textContent = file ? file.name : "Upload your CV";
    cv.closest(".file-drop").classList.toggle("has-file", !!file);
  });

  forms.forEach((form) =>
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const status = form.querySelector(".form-status");
      const button = form.querySelector('button[type="submit"]');
      status.className = "form-status";
      status.textContent = "";

      if (!form.checkValidity()) {
        const bad = form.querySelector(":invalid");
        status.classList.add("error");
        status.textContent =
          bad?.type === "file" ? "Please attach your CV." :
          bad?.type === "email" ? "Please enter a valid email address." :
          bad?.type === "radio" ? "Please tell us if you have the right to work in the UK." :
          "Please fill in the highlighted fields.";
        form.classList.add("tried");
        bad?.focus();
        return;
      }
      const file = form.querySelector('input[type="file"]')?.files[0];
      if (file && file.size > MAX_CV) {
        status.classList.add("error");
        status.textContent = "That file is too big. Please upload a CV under 5 MB.";
        return;
      }

      const label = button.textContent;
      button.disabled = true;
      button.textContent = "Sending…";
      try {
        const res = await fetch("/api/contact", { method: "POST", body: new FormData(form) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Something went wrong.");
        form.reset();
        form.elements.started.value = Date.now();
        if (cv && form.contains(cv)) cv.dispatchEvent(new Event("change"));
        form.classList.remove("tried");
        status.classList.add("ok");
        status.textContent =
          form.dataset.form === "careers"
            ? "Thanks! Your application is in. We'll be in touch if it's a match. 🦀"
            : "Thanks! Your message is on its way. We'll get back to you soon. 🦀";
      } catch (err) {
        status.classList.add("error");
        status.innerHTML = `${err.message} You can also email us at <a href="mailto:mel@crablabldn.com">mel@crablabldn.com</a>.`;
      } finally {
        button.disabled = false;
        button.textContent = label;
      }
    })
  );
})();
