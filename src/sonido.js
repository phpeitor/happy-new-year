// Sonido sintetizado con Web Audio: no se descarga ningún archivo.
// Empieza apagado; el navegador solo deja sonar después de un clic del usuario.
import gsap from "gsap";

// Música de fondo: un mp3 opcional en public/musica/. Si el archivo no está al compilar,
// la página funciona igual, solo con los efectos sintetizados (ver vite.config.js).
/* global __HAY_MUSICA__ */
const RUTA_MUSICA = "musica/ano-nuevo.mp3";
const VOLUMEN_MUSICA = 0.55;
let musica = null;

let ctx = null;
let salida = null;
let ruido = null;
let activo = false;
let ultimoEstallido = 0;

function preparar() {
  if (ctx) return;
  const Clase = window.AudioContext || window.webkitAudioContext;
  if (!Clase) return;
  ctx = new Clase();

  // Un compresor evita que varios estallidos juntos saturen.
  const compresor = ctx.createDynamicsCompressor();
  salida = ctx.createGain();
  salida.gain.value = 0.9;
  salida.connect(compresor).connect(ctx.destination);

  ruido = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const datos = ruido.getChannelData(0);
  for (let i = 0; i < datos.length; i++) datos[i] = Math.random() * 2 - 1;
}

function conPaneo(nodo, lado) {
  if (!ctx.createStereoPanner) return nodo.connect(salida);
  const paneo = ctx.createStereoPanner();
  paneo.pan.value = Math.max(-1, Math.min(1, lado));
  nodo.connect(paneo).connect(salida);
}

function nota(frecuencia, { inicio = 0, duracion = 0.2, volumen = 0.2, tipo = "sine" } = {}) {
  const t = ctx.currentTime + inicio;
  const osc = ctx.createOscillator();
  const gan = ctx.createGain();
  osc.type = tipo;
  osc.frequency.value = frecuencia;
  gan.gain.setValueAtTime(0.0001, t);
  gan.gain.exponentialRampToValueAtTime(volumen, t + 0.01);
  gan.gain.exponentialRampToValueAtTime(0.0001, t + duracion);
  osc.connect(gan).connect(salida);
  osc.start(t);
  osc.stop(t + duracion + 0.05);
}

/** Golpe grave: un tono que cae de `desde` a `hasta` Hz. */
function bombo(desde, hasta, { inicio = 0, duracion = 0.3, volumen = 0.5 } = {}) {
  const t = ctx.currentTime + inicio;
  const osc = ctx.createOscillator();
  const gan = ctx.createGain();
  osc.frequency.setValueAtTime(desde, t);
  osc.frequency.exponentialRampToValueAtTime(hasta, t + duracion);
  gan.gain.setValueAtTime(0.0001, t);
  gan.gain.exponentialRampToValueAtTime(volumen, t + 0.012);
  gan.gain.exponentialRampToValueAtTime(0.0001, t + duracion);
  osc.connect(gan).connect(salida);
  osc.start(t);
  osc.stop(t + duracion + 0.05);
}

/** Ráfaga de ruido filtrado que se apaga (estruendo o platillo, según el filtro). */
function rafaga(tipo, desde, hasta, { duracion = 1, volumen = 0.4 } = {}) {
  const t = ctx.currentTime;
  const fuente = ctx.createBufferSource();
  fuente.buffer = ruido;
  fuente.loop = true;
  const filtro = ctx.createBiquadFilter();
  filtro.type = tipo;
  filtro.frequency.setValueAtTime(desde, t);
  filtro.frequency.exponentialRampToValueAtTime(hasta, t + duracion);
  const gan = ctx.createGain();
  gan.gain.setValueAtTime(volumen, t);
  gan.gain.exponentialRampToValueAtTime(0.0001, t + duracion);
  fuente.connect(filtro).connect(gan).connect(salida);
  fuente.start(t, Math.random());
  fuente.stop(t + duracion + 0.05);
}

export const sonido = {
  get activo() {
    return activo;
  },
  get disponible() {
    return Boolean(window.AudioContext || window.webkitAudioContext);
  },

  /** true si la página se compiló con la canción. */
  get hayMusica() {
    return __HAY_MUSICA__;
  },

  /** Enciende o apaga efectos y música. Debe llamarse desde un clic. */
  async alternar() {
    preparar();
    if (!ctx) return false;
    activo = !activo;
    if (activo) await ctx.resume();
    else await ctx.suspend();
    // El mp3 no se descarga hasta que alguien enciende el sonido por primera vez.
    if (__HAY_MUSICA__ && !musica) {
      musica = new Audio(RUTA_MUSICA);
      musica.loop = true;
      musica.volume = 0;
    }
    if (musica) {
      gsap.killTweensOf(musica);
      if (activo) {
        musica.play().catch(() => {});
        gsap.to(musica, { volume: VOLUMEN_MUSICA, duration: 1.5, ease: "power1.out" });
      } else {
        // Se corta en el acto: un apagado gradual depende de que la pestaña siga visible.
        musica.pause();
        musica.volume = 0;
      }
    }
    return activo;
  },

  /** Pausa o reanuda todo sin cambiar la preferencia (p. ej. si la página queda oculta en un iframe). */
  enPausa(si) {
    if (!ctx || !activo) return;
    if (si) {
      ctx.suspend();
      musica?.pause();
    } else {
      ctx.resume();
      musica?.play().catch(() => {});
    }
  },

  /** Pitido de la cuenta en los últimos segundos. */
  tic(ultimo = false) {
    if (!activo) return;
    nota(ultimo ? 1320 : 880, { duracion: ultimo ? 0.35 : 0.12, volumen: 0.16, tipo: "triangle" });
  },

  /**
   * Latido de la cuenta final («lub-dub»), más fuerte con cada segundo.
   * Desde el 5 late a doble ritmo, como un corazón que se acelera.
   */
  latido(faltan) {
    if (!activo) return;
    const volumen = 0.3 + 0.045 * (10 - faltan);
    const doble = faltan <= 5;
    for (const inicio of doble ? [0, 0.5] : [0]) {
      bombo(78, 42, { inicio, duracion: 0.22, volumen });
      bombo(62, 38, { inicio: inicio + 0.15, duracion: 0.26, volumen: volumen * 0.7 });
    }
  },

  /** El último segundo: la música baja casi a cero para que el golpe de medianoche se sienta. */
  silencio() {
    if (!activo || !musica) return;
    gsap.to(musica, { volume: 0.04, duration: 0.3, ease: "power1.in", overwrite: true });
  },

  /** Golpe de medianoche: bombo profundo, estruendo y platillo; la música vuelve. */
  golpe() {
    if (!activo) return;
    bombo(150, 28, { duracion: 1.6, volumen: 0.95 });
    rafaga("lowpass", 3200, 120, { duracion: 1.8, volumen: 0.55 });
    rafaga("highpass", 5000, 9000, { duracion: 2.8, volumen: 0.16 });
    if (musica) gsap.to(musica, { volume: VOLUMEN_MUSICA, duration: 0.8, ease: "power1.out", overwrite: true });
  },

  /** Acorde de campanas al llegar el año. */
  campanada() {
    if (!activo) return;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      nota(f, { inicio: i * 0.09, duracion: 3.2, volumen: 0.16 });
      nota(f * 2.01, { inicio: i * 0.09, duracion: 1.6, volumen: 0.05 });
    });
  },

  /** Silbido suave del cohete al subir. `lado` va de -1 (izquierda) a 1 (derecha). */
  lanzamiento(lado = 0) {
    if (!activo) return;
    const t = ctx.currentTime;
    const fuente = ctx.createBufferSource();
    fuente.buffer = ruido;
    const filtro = ctx.createBiquadFilter();
    filtro.type = "bandpass";
    filtro.Q.value = 9;
    filtro.frequency.setValueAtTime(500, t);
    filtro.frequency.exponentialRampToValueAtTime(2400, t + 0.9);
    const gan = ctx.createGain();
    gan.gain.setValueAtTime(0.0001, t);
    gan.gain.exponentialRampToValueAtTime(0.1, t + 0.25);
    gan.gain.exponentialRampToValueAtTime(0.0001, t + 0.95);
    fuente.connect(filtro).connect(gan);
    conPaneo(gan, lado);
    fuente.start(t, Math.random());
    fuente.stop(t + 1);
  },

  /** Estallido: golpe grave más ruido que se apaga. */
  estallido(lado = 0) {
    if (!activo) return;
    const t = ctx.currentTime;
    if (t - ultimoEstallido < 0.06) return; // varios a la vez suenan como uno
    ultimoEstallido = t;
    const volumen = 0.35 + Math.random() * 0.3;

    const fuente = ctx.createBufferSource();
    fuente.buffer = ruido;
    const filtro = ctx.createBiquadFilter();
    filtro.type = "lowpass";
    filtro.frequency.setValueAtTime(1600 + Math.random() * 900, t);
    filtro.frequency.exponentialRampToValueAtTime(90, t + 0.9);
    const gan = ctx.createGain();
    gan.gain.setValueAtTime(volumen, t);
    gan.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
    fuente.connect(filtro).connect(gan);
    conPaneo(gan, lado);
    fuente.start(t, Math.random());
    fuente.stop(t + 1.2);

    const golpe = ctx.createOscillator();
    const ganGolpe = ctx.createGain();
    golpe.frequency.setValueAtTime(95, t);
    golpe.frequency.exponentialRampToValueAtTime(38, t + 0.35);
    ganGolpe.gain.setValueAtTime(volumen, t);
    ganGolpe.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    golpe.connect(ganGolpe).connect(salida);
    golpe.start(t);
    golpe.stop(t + 0.5);
  },
};
