// La medianoche es la de Perú (UTC-5, sin horario de verano), sin importar
// el reloj ni la zona horaria del equipo que abre la página.
const DESFASE_LIMA_MS = 5 * 3600 * 1000;

/**
 * Decide qué año se celebra y cuándo llega.
 * - En diciembre: el año siguiente, con cuenta regresiva.
 * - El resto del año: el año en curso, que ya llegó.
 * Parámetros de prueba: ?demo=10 (llega en 10 s) y ?anio=2030 (fuerza el año).
 */
export function calcularMeta(ahoraMs, params = new URLSearchParams()) {
  const lima = new Date(ahoraMs - DESFASE_LIMA_MS);
  const anioLima = lima.getUTCFullYear();
  const esDiciembre = lima.getUTCMonth() === 11;

  let anio = esDiciembre ? anioLima + 1 : anioLima;
  const forzado = parseInt(params.get("anio"), 10);
  if (forzado >= 1000 && forzado <= 9999) anio = forzado;

  let meta = Date.UTC(anio, 0, 1) + DESFASE_LIMA_MS;
  const demo = parseFloat(params.get("demo"));
  if (demo > 0) meta = ahoraMs + demo * 1000;

  return { anio, meta };
}

/** Milisegundos restantes → días, horas, minutos y segundos. */
export function partes(restoMs) {
  const total = Math.max(0, Math.ceil(restoMs / 1000));
  return {
    d: Math.floor(total / 86400),
    h: Math.floor((total % 86400) / 3600),
    m: Math.floor((total % 3600) / 60),
    s: total % 60,
    total,
  };
}
