// /places/map: pins over OpenStreetMap tiles. Every place here is also in the /places list.
(function () {
  "use strict";

  const dataEl = document.getElementById("atlas-data");
  const mapEl = document.getElementById("atlas-map");
  const panel = document.getElementById("atlas-panel");
  if (!dataEl || !mapEl || !panel || typeof L === "undefined") return;

  const points = JSON.parse(dataEl.textContent || "[]");
  if (!points.length) return;

  document.querySelector(".atlas-frame").hidden = false;
  const map = L.map(mapEl, { center: [40, -85], zoom: 4, scrollWheelZoom: false });
  map.attributionControl.setPrefix(false);
  L.tileLayer(mapEl.dataset.tileUrl, {
    maxZoom: Number(mapEl.dataset.tileMaxZoom || 19),
    attribution: mapEl.dataset.tileAttribution,
  }).addTo(map);

  // The wheel scrolls the page until the reader clicks into the map.
  map.on("click", () => map.scrollWheelZoom.enable());
  map.on("mouseout", () => map.scrollWheelZoom.disable());

  // Close enough to tell the places of a region apart, far enough to see which state it is.
  const FIT_ZOOM = 6;
  const LABEL_ZOOM = 11;
  const CLUSTER_PX = 30;
  const buttons = [...document.querySelectorAll(".atlas-chips [data-group]")];
  let group = buttons.find((b) => b.getAttribute("aria-pressed") === "true")?.dataset.group || "all";
  const status = document.querySelector(".atlas-status");
  const report = () => (status.textContent = buttons.find((b) => b.dataset.group === group).dataset.status);
  let active = null;
  let clusters = [];

  const onChoose = (layer, fn) => {
    layer.on("click", fn);
    layer.on("keypress", (ev) => {
      if (ev.originalEvent.key === "Enter") fn();
    });
  };

  const markers = points.map((p) => {
    const marker = L.marker([p.lat, p.lng], {
      icon: L.divIcon({
        className: "atlas-pin",
        html: `<span class="atlas-pin__dot" data-group="${escape(p.group)}"></span><span class="atlas-pin__label">${escape(p.name)}</span>`,
        iconSize: [32, 32],
      }),
      riseOnHover: true,
    });
    marker.point = p;
    onChoose(marker, () => choose(marker));
    return marker;
  });

  const visible = () => markers.filter((m) => group === "all" || m.point.group === group);

  // Pins closer than a fingertip collapse into one count; choosing it zooms in on them.
  function draw() {
    for (const layer of [...markers, ...clusters]) map.removeLayer(layer);
    clusters = [];
    mapEl.classList.toggle("shows-labels", map.getZoom() >= LABEL_ZOOM);
    const groups = [];
    for (const m of visible().sort((a, b) => b.point.count - a.point.count)) {
      const at = map.latLngToLayerPoint(m.getLatLng());
      const reach = map.getZoom() < map.getMaxZoom() ? CLUSTER_PX : 2;
      const near = groups.find((g) => g.at.distanceTo(at) < reach);
      if (near) near.members.push(m);
      else groups.push({ at, members: [m] });
    }
    for (const { members } of groups) {
      if (members.length === 1) {
        members[0].addTo(map);
        continue;
      }
      const size = members.length >= 10 ? 48 : 44;
      const cluster = L.marker(members[0].getLatLng(), {
        icon: L.divIcon({
          className: "atlas-cluster",
          html: `${members.length}<span class="visually-hidden"> places close together</span>`,
          iconSize: [size, size],
        }),
      });
      onChoose(cluster, () => {
        const bounds = L.latLngBounds(members.map((m) => m.getLatLng()));
        // Places that share one point never come apart, so the panel lists them.
        if (bounds.getNorthEast().distanceTo(bounds.getSouthWest()) < 30) return list(members);
        const zoom = Math.max(map.getZoom() + 1, Math.min(map.getBoundsZoom(bounds.pad(0.3)), 16));
        map.setView(bounds.getCenter(), Math.min(zoom, map.getMaxZoom()));
      });
      cluster.addTo(map);
      clusters.push(cluster);
    }
    mark();
  }

  function mark() {
    for (const m of markers) m.getElement()?.classList.toggle("is-active", m === active);
  }

  function list(members) {
    active = null;
    mark();
    panel.innerHTML =
      `<h2>${members.length} places here</h2><ul>` +
      members.map(({ point: p }) => `<li><a href="/places/${encodeURIComponent(p.slug)}">${escape(p.name)}</a><span>${escape(p.role || p.kind)}</span></li>`).join("") +
      "</ul>";
    panel.scrollIntoView({ block: "nearest" });
  }

  function choose(marker) {
    active = marker;
    mark();
    const p = marker.point;
    panel.innerHTML =
      `<p class="atlas-panel__kind">${escape(p.kind)}</p><h2>${escape(p.name)}</h2>` +
      (p.role ? `<p>${escape(p.role)}</p>` : "") +
      (p.town ? `<p class="atlas-panel__near">The pin marks the town. The exact spot is not on record.</p>` : "") +
      (p.episodes.length
        ? `<ul>${p.episodes.map((e) => `<li><a href="/episodes/${encodeURIComponent(e.id)}">${escape(e.title)}</a><span>${escape(e.meta)}</span></li>`).join("")}</ul>`
        : "<p>No episode linked yet.</p>") +
      `<p><a href="/places/${encodeURIComponent(p.slug)}">${p.count > p.episodes.length ? `All ${p.count} episodes and more` : `More about ${escape(p.name)}`}</a></p>`;
    panel.scrollIntoView({ block: "nearest" });
  }

  function fit() {
    map.fitBounds(L.latLngBounds(visible().map((m) => m.getLatLng())), { padding: [24, 24], maxZoom: FIT_ZOOM, animate: false });
  }

  for (const b of buttons) {
    b.addEventListener("click", () => {
      group = b.dataset.group;
      for (const x of buttons) x.setAttribute("aria-pressed", String(x === b));
      const url = new URL(location.href);
      if (group === "all") url.searchParams.delete("kind");
      else url.searchParams.set("kind", group);
      history.replaceState(null, "", url);
      fit();
      draw();
      report();
    });
  }
  document.querySelector(".atlas-chips").hidden = false;
  status.hidden = false;
  report();

  fit();
  draw();
  map.on("zoomend", draw);

  function escape(s) {
    return String(s ?? "").replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
  }
})();
