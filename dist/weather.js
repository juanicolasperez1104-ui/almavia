(() => {
  let sequence = 0;
  const normalize = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  function element(tag, text) {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  }
  async function fetchJson(endpoint, parameters) {
    const url = new URL(endpoint);
    url.search = new URLSearchParams(parameters);
    const response = await fetch(url, {signal: AbortSignal.timeout(10000)});
    if (!response.ok) throw new Error('Fallo de consulta');
    return response.json();
  }
  window.renderTripWeather = async trip => {
    const token = ++sequence;
    const container = document.getElementById('trip-weather');
    if (!container) return;
    const status = element('p', 'Consultando el pronóstico…');
    const source = element('a', 'Fuente meteorológica · Open-Meteo');
    source.href = 'https://open-meteo.com/';
    source.target = '_blank';
    source.rel = 'noopener noreferrer';
    container.replaceChildren(element('h3', 'Clima durante el viaje'), status, source);
    if (Date.parse(trip.departure + 'T12:00:00Z') - Date.now() > 17 * 86400000) {
      status.textContent = 'Open-Meteo publica hasta 16 días de pronóstico. Vuelve a consultar cuando se acerque la salida.';
      return;
    }
    const [city, region] = String(trip.destination).split(',').map(p => p.trim());
    try {
      const places = await fetchJson('https://geocoding-api.open-meteo.com/v1/search', {name: city, count: 10, language: 'es'});
      if (sequence !== token) return;
      const candidates = (places.results || []).filter(p => /^PPL/.test(p.feature_code) &&
        (!region || [p.country, p.country_code, p.admin1].some(name => normalize(name) === normalize(region))));
      if (!candidates.length) {
        status.textContent = 'Escribe una ciudad como destino para consultar su clima. Puedes añadir el país después de una coma.';
        return;
      }
      const describe = p => [p.name, p.admin1, p.country].filter(Boolean).join(', ');
      const select = element('select', '');
      select.setAttribute('aria-label', 'Ciudad del pronóstico');
      let revision = 0;
      async function showForecast(place) {
        const request = ++revision;
        status.textContent = 'Consultando el pronóstico para ' + describe(place) + '…';
        try {
          const data = await fetchJson('https://api.open-meteo.com/v1/forecast', {
            latitude: place.latitude, longitude: place.longitude, timezone: 'auto', forecast_days: 16,
            daily: 'temperature_2m_min,temperature_2m_max,precipitation_probability_max'
          });
          if (sequence !== token || revision !== request) return;
          const daily = data.daily;
          const days = daily.time.map((date, i) => ({date, low: daily.temperature_2m_min[i], high: daily.temperature_2m_max[i], rain: daily.precipitation_probability_max[i]}))
            .filter(d => d.date >= trip.departure && d.date <= trip.returnDate && Number.isFinite(d.low) && Number.isFinite(d.high));
          if (!days.length) {
            status.textContent = 'El proveedor todavía no devuelve un pronóstico para esas fechas.';
            return;
          }
          const dateLabel = iso => new Date(iso + 'T12:00:00Z').toLocaleDateString('es-CO', {day:'numeric',month:'short',timeZone:'UTC'});
          status.textContent = describe(place) + ' · ' + dateLabel(days[0].date) + ' al ' + dateLabel(days[days.length-1].date)
            + '. Mínima prevista de ' + Math.round(Math.min(...days.map(d => d.low))) + ' °C y máxima de '
            + Math.round(Math.max(...days.map(d => d.high))) + ' °C.';
          const rain = days.map(d => d.rain).filter(Number.isFinite);
          if (rain.length) status.textContent += ' Probabilidad diaria de precipitación de hasta ' + Math.max(...rain) + ' %.';
          status.textContent += ' Consultado el ' + new Date().toLocaleDateString('es-CO') + '.';
        } catch {
          if (sequence === token && revision === request) status.textContent = 'El servicio meteorológico no pudo responder. Intenta consultar más tarde.';
        }
      }
      if (candidates.length > 1) {
        select.append(new Option('Elige la ciudad del pronóstico', ''));
        candidates.forEach((p,i) => select.append(new Option(describe(p), String(i))));
        select.addEventListener('change', () => {
          if (select.value !== '') showForecast(candidates[Number(select.value)]);
          else { revision++; status.textContent = 'Selecciona la ciudad que van a visitar.'; }
        });
        status.textContent = 'Hay varias ubicaciones posibles. Selecciona la ciudad que van a visitar.';
        container.insertBefore(select, source);
      } else await showForecast(candidates[0]);
    } catch {
      if (sequence === token) status.textContent = 'No se pudo consultar el clima en este momento.';
    }
  };
})();
