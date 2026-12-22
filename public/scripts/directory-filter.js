// "Find a name" on directory pages. The field is hidden until this runs; every row is a link without it.
(function () {
  "use strict";
  const root = document.querySelector("[data-directory]");
  const box = root && root.querySelector("[data-directory-find]");
  if (!box) return;
  const input = box.querySelector("input");
  const status = box.querySelector("[role=status]");
  const fold = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const rows = [...root.querySelectorAll(".dir-row")].map((el) => ({ el, text: fold(el.textContent || "") }));
  const groups = [...root.querySelectorAll(".dir-letter, details")];
  const wasOpen = new Map(groups.map((g) => [g, g.open]));

  function apply() {
    const words = fold(input.value).split(/\s+/).filter(Boolean);
    let shown = 0;
    for (const row of rows) {
      const match = words.every((w) => row.text.includes(w));
      row.el.hidden = !match;
      if (match) shown++;
    }
    for (const g of groups) {
      g.hidden = !g.querySelector(".dir-row:not([hidden])");
      if (g.tagName === "DETAILS") g.open = words.length ? true : wasOpen.get(g);
    }
    root.classList.toggle("is-filtered", words.length > 0);
    status.textContent = !words.length ? "" : shown === 0 ? "No name matches. Try a shorter spelling." : shown === 1 ? "1 match" : `${shown} matches`;
  }

  box.hidden = false;
  input.addEventListener("input", apply);
  if (input.value) apply();
})();
