(() => {
  "use strict";

  const base = "https://es.wikivoyage.org";
  const plain = value => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
  const pageUrl = title => base + "/wiki/" + encodeURIComponent(title.replaceAll(" ", "_"));

  async function wiki(params, signal) {
    const url = new URL(base + "/w/api.php");
    url.search = new URLSearchParams({ format: "json", formatversion: "2", origin: "*", ...params });
    const response = await fetch(url, { signal, credentials: "omit", referrerPolicy: "no-referrer" });
    if (!response.ok) throw new Error("Fuente no disponible.");
    return response.json();
  }

  async function locateGuide(destination, signal) {
    const find = page => wiki({ action: "parse", page, redirects: "1", prop: "sections|revid" }, signal);
    const direct = (await find(destination)).parse;
    if (direct) return direct;
    const search = await wiki({ action: "opensearch", search: destination, limit: "8", namespace: "0" }, signal);
    // Only accept a spelling or accent variant automatically, never a different place.
    const title = search[1]?.find(value => plain(value) === plain(destination));
    return title ? (await find(title)).parse : null;
  }

  function parseAttractions(markup) {
    const template = document.createElement("template");
    template.innerHTML = markup;
    const doc = template.content;
    for (const node of doc.querySelectorAll(".mw-editsection,.reference,.geo,.listing-coordinates,.noprint,.metadata,table,figure,style,script,sup")) node.remove();
    const seen = new Set();
    const add = text => {
      const value = text.replace(/\s+/g, " ").replace(/^\d+\s+/, "").trim();
      if (value.length >= 3 && value.length <= 95 && !/^[\d\s.,]+$/.test(value)) seen.add(value);
    };
    for (const item of doc.querySelectorAll(".listing-name,.vcard .fn,.listing .fn")) add(item.textContent);
    if (seen.size < 3) {
      for (const item of doc.querySelectorAll("li")) {
        const start = item.textContent.trim();
        const name = item.querySelector("strong,b,a");
        if (name && start.startsWith(name.textContent.trim())) add(name.textContent);
      }
    }
    return [...seen].slice(0, 6);
  }

  async function destinationGuide(trip) {
    const destination = String(trip.destination || "").trim();
    if (!destination) throw new Error("Escribe el destino que quieres investigar.");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 16000);
    try {
      const guide = await locateGuide(destination, controller.signal);
      if (!guide) return {
        text: "No encontramos una guía con ese nombre exacto. Prueba con el nombre de la ciudad o el país en español. También puedes continuar con la investigación completa.",
        sources: []
      };
      const url = pageUrl(guide.title);
      const sources = [{ title: "Wikiviajes · " + guide.title, url }];
      const date = new Intl.DateTimeFormat("es-CO", { dateStyle: "long", timeStyle: "short" }).format(new Date());
      const lines = ["Guía de " + guide.title, "Consultada el " + date + " (hora local)."];
      const sections = guide.sections || [];
      const matches = [
        { re: /^(ver|que ver|visitar|lugares de interes|atracciones|sitios de interes)$/, title: "Visitas" },
        { re: /^(otros destinos|ciudades|principales ciudades)$/, title: "Destinos para el recorrido" }
      ];
      const selected = matches.map(group => ({ ...group, section: sections.find(s => group.re.test(plain(s.line))) })).filter(s => s.section);
      const entries = await Promise.all(selected.map(async ({title,section}) => {
        const sectionUrl = url + "#" + encodeURIComponent(section.anchor);
        const data = await wiki({ action: "parse", oldid: guide.revid, section: section.index, prop: "text", disableeditsection: "1" }, controller.signal).catch(() => null);
        const names = data?.parse?.text ? parseAttractions(data.parse.text) : [];
        return { title, sectionUrl, names, heading: section.line };
      }));
      for (const entry of entries) {
        sources.push({ title: guide.title + " · " + entry.heading, url: entry.sectionUrl });
        if (entry.names.length) lines.push(entry.title + "\n" + entry.names.map(n => "• " + n).join("\n"));
      }
      if (!entries.some(e => e.names.length)) lines.push("Abre la guía enlazada para explorar el destino. No se pudieron identificar lugares concretos de forma automática.");
      lines.push("Estos lugares provienen de la guía colaborativa Wikiviajes. Consulta horarios, entradas y disponibilidad con cada operador para las fechas de tu viaje.");
      return { text: lines.join("\n\n"), sources };
    } finally {
      clearTimeout(timer);
    }
  }

  window.researchTrip = async function researchTrip(trip) {
    const guide = await destinationGuide(trip).catch(() => ({
      text: "No se pudo consultar Wikiviajes en este momento. Puedes reintentar la búsqueda o abrir la investigación completa en ChatGPT.",
      sources: []
    }));
    guide.text = guide.text + "\n\nVuelos y hoteles pendientes de cotizar. Continúa la investigación en ChatGPT o revisa los proveedores para tus fechas.";
    return guide;
  };
})();
