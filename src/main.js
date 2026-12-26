import "@fontsource/oswald/latin-500.css";
import "@fontsource/oswald/latin-600.css";
import "./style.css";
import gsap from "gsap";
import { SplitText } from "gsap/SplitText";
import { calcularMeta, partes } from "./tiempo.js";
import { crearEscena } from "./escena.js";
import { sonido } from "./sonido.js";

gsap.registerPlugin(SplitText);

const $ = (id) => document.getElementById(id);
const cuenta = $("cuenta");
const titulo = $("titulo");
const dedicatoria = $("dedicatoria");
const accion = $("accion");
const respaldo = $("respaldo");
const anuncio = $("anuncio");
const cajas = Object.fromEntries(
  [...document.querySelectorAll("[data-parte]")].map((el) => [el.dataset.parte, el]),
);

const reducir = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const params = new URLSearchParams(location.search);
const { anio, meta } = calcularMeta(Date.now(), params);

let llegado = Date.now() >= meta;
let festejando = false;
let ocupado = false; // hay un giro en curso
let escena = null;
let entrada = Promise.resolve(); // se cumple cuando los cubos terminan de caer
let enFinal = false; // últimos 10 segundos con el número gigante en el cielo
let porReloj = false; // el festejo lo arrancó el reloj (no el botón «Ver adelanto»)
let programado = false;
// Lo que tarda el último cubo en llegar al año nuevo (ver girarA en cubos.js: 0,75 s de espera + 2,9 s de giro).
// El giro arranca ese tiempo antes de la medianoche, para que el año caiga en su sitio justo en el cero.
const GIRO_MS = 3650;

titulo.textContent = `Happy New Year ${anio}`;
$("rotulo").textContent = `Faltan para el ${anio}`;
document.title = `Happy New Year ${anio}`;

// ---------- Saludo personalizado (?para=…&de=…) ----------
const texto = (clave, largo) => (params.get(clave) || "").replace(/\s+/g, " ").trim().slice(0, largo);
const para = texto("para", 40);
const de = texto("de", 40);
const mensaje = $("mensaje");
mensaje.textContent = texto("msg", 90);
if (para || de) {
  dedicatoria.textContent = para && de ? `Para ${para}, de ${de}` : para ? `Para ${para}` : `De parte de ${de}`;
  dedicatoria.hidden = false;
  document.title = `${dedicatoria.textContent} · Happy New Year ${anio}`;
}

// ---------- Año (3D, o texto si no hay WebGL) ----------
function mostrarAnio(valor) {
  if (escena) escena.mostrar(valor);
  else respaldo.textContent = valor;
}
async function girarAnio(valor, opciones) {
  if (escena) await escena.girarA(valor, opciones);
  else respaldo.textContent = valor;
}

// ---------- Estados ----------
function rotularBoton() {
  accion.textContent = llegado || porReloj ? "Repetir" : festejando ? "Volver a la cuenta" : "Ver adelanto";
}

function verCuenta(visible) {
  const mostrar = visible && !llegado && !enFinal;
  gsap.to(cuenta, { autoAlpha: mostrar ? 1 : 0, y: mostrar ? 0 : -24, duration: reducir ? 0 : 0.5, ease: "power2.out" });
}

/** Avisa a la escena cuánto ocupan la cuenta y el pie, para que centre los cubos en lo que queda. */
const pie = document.querySelector(".pie");
function encuadrar() {
  if (!escena) return;
  const cuentaVisible = !llegado && !festejando && !enFinal;
  const arriba = cuentaVisible ? zoom.getBoundingClientRect().bottom : 0;
  const abajo = window.innerHeight - pie.getBoundingClientRect().top;
  escena.encuadre(arriba, abajo);
}
window.addEventListener("resize", () => {
  medirZoom();
  encuadrar();
});

/** Zoom de los últimos 10 segundos: el mayor que entra en el ancho de la pantalla. */
const zoom = document.querySelector(".cuenta__zoom");
function medirZoom() {
  const cabe = (window.innerWidth - 24) / zoom.offsetWidth;
  cuenta.style.setProperty("--zoom-final", Math.min(1.45, cabe).toFixed(3));
}

function encender(si) {
  titulo.classList.toggle("encendido", si);
  dedicatoria.classList.toggle("encendido", si);
  // El mensaje del saludo aparece recién cuando llega el año.
  mensaje.hidden = !(si && mensaje.textContent);
  if (si && !reducir && !mensaje.hidden) {
    gsap.fromTo(mensaje, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.8, delay: 0.7, ease: "power2.out" });
  }
  letras(si);
  encuadrar();
}

/** Al llegar el año, el título entra letra por letra, volteando como los cubos. */
let partido = null;
function letras(si) {
  partido?.revert(); // corta la animación anterior y deja el título como texto simple
  partido = null;
  if (!si || reducir) return;
  // aria "auto": el lector de pantalla sigue leyendo el título entero, no letra por letra.
  const actual = (partido = SplitText.create(titulo, { type: "chars", charsClass: "letra", aria: "auto" }));
  gsap.from(actual.chars, {
    opacity: 0,
    y: 22,
    rotationX: -90,
    transformPerspective: 400,
    duration: 0.6,
    ease: "back.out(1.8)",
    stagger: 0.035,
    onComplete() {
      if (partido !== actual) return;
      actual.revert();
      partido = null;
    },
  });
}

async function celebrar() {
  if (ocupado) return;
  ocupado = festejando = true;
  rotularBoton();
  verCuenta(false);
  encuadrar();
  await entrada;
  await girarAnio(anio);
  encender(true);
  sonido.golpe();
  sonido.campanada();
  escena?.festejo(true);
  actividad(); // arranca el conteo para esconder los botones
  ocupado = false;
}

async function reiniciar() {
  if (ocupado) return;
  ocupado = true;
  festejando = false;
  escena?.festejo(false);
  encender(false);
  rotularBoton();
  verCuenta(true);
  await girarAnio(anio - 1, { rapido: true });
  ocupado = false;
}

accion.addEventListener("click", async () => {
  if (ocupado) return;
  if (festejando) {
    await reiniciar();
    if (llegado) celebrar();
  } else {
    celebrar();
  }
});

// ---------- Sonido ----------
const botonSonido = $("sonido");
const cancion = $("cancion");
const hayMusica = sonido.hayMusica;
botonSonido.hidden = !sonido.disponible;

function rotularSonido(activo) {
  const rotulo = activo ? "Silenciar (M)" : hayMusica ? "Activar música y sonido (M)" : "Activar sonido (M)";
  botonSonido.setAttribute("aria-pressed", String(activo));
  botonSonido.setAttribute("aria-label", rotulo);
  botonSonido.title = rotulo;
  cancion.hidden = !(activo && hayMusica);
}

async function alternarSonido() {
  const activo = await sonido.alternar();
  botonSonido.classList.remove("llamar");
  rotularSonido(activo);
  return activo;
}
botonSonido.addEventListener("click", async () => {
  if ((await alternarSonido()) && !hayMusica) sonido.tic();
});

// ---------- Bienvenida: entrar con o sin sonido ----------
const portada = $("bienvenida");
let cerrarPortada = () => {}; // entra sin sonido, si la bienvenida sigue abierta
/**
 * Muestra la invitación a entrar con sonido y se cumple cuando la persona elige.
 * No se muestra dentro de un iframe (ahí nadie la atendería), ni si falta poco
 * para la medianoche. Si nadie elige en 12 segundos, entra sola y sin sonido.
 */
function bienvenida() {
  const enMarco = window.self !== window.top;
  const falta = meta - Date.now();
  if (!sonido.disponible || enMarco || (falta > 0 && falta < 20000)) return Promise.resolve();

  $("bienvenidaTitulo").textContent =
    para && de ? `${para}, ${de} te envía un saludo` : de ? `${de} te envía un saludo` : para ? `${para}, tienes un saludo` : llegado ? `¡Feliz ${anio}!` : `Cuenta regresiva al ${anio}`;
  portada.hidden = false;
  $("entrarSonido").focus({ preventScroll: true });

  return new Promise((listo) => {
    const barra = gsap.fromTo($("bienvenidaBarra"), { scaleX: 1 }, { scaleX: 0, duration: 12, ease: "none", onComplete: () => entrar(false) });
    if (!reducir) {
      gsap.from(".bienvenida__caja", { opacity: 0, duration: 0.6, ease: "power2.out" });
      gsap.from(".bienvenida__caja > *", { y: 16, duration: 0.6, stagger: 0.08, ease: "power3.out", clearProps: "transform" });
    }
    let hecho = false;
    async function entrar(conSonido) {
      if (hecho) return;
      hecho = true;
      barra.kill();
      if (conSonido && !sonido.activo) await alternarSonido();
      gsap.to(portada, {
        autoAlpha: 0,
        duration: reducir ? 0 : 0.35,
        ease: "power2.in",
        onComplete() {
          portada.hidden = true;
        },
      });
      listo();
    }
    cerrarPortada = () => entrar(false);
    $("entrarSonido").addEventListener("click", () => entrar(true));
    $("entrarMudo").addEventListener("click", () => entrar(false));
    portada.addEventListener("keydown", (e) => e.key === "Escape" && entrar(false));
  });
}

// Si hay canción, el botón late para invitar a encenderla.
if (hayMusica && sonido.disponible) {
  rotularSonido(false);
  botonSonido.classList.add("llamar");
}

// Incrustada en un iframe, la página puede quedar oculta al cambiar de pestaña en el sitio
// que la contiene: ahí se calla y, al volver, sigue donde estaba.
// Dos avisos, por si uno no llega: el propio navegador (IntersectionObserver) y un mensaje
// del sitio contenedor: postMessage({ tipo: "hny:visible", visible: true | false }).
let oculta = false;
function alOcultar(ahora) {
  if (ahora === oculta) return;
  oculta = ahora;
  sonido.enPausa(oculta);
}
if ("IntersectionObserver" in window) {
  new IntersectionObserver(([entrada]) => alOcultar(!entrada.isIntersecting)).observe(document.documentElement);
}
window.addEventListener("message", (e) => {
  if (e.source !== window.parent || e.data?.tipo !== "hny:visible") return;
  alOcultar(!e.data.visible);
});

// ---------- Pantalla completa (para proyectar la cuenta el 31) ----------
const botonPantalla = $("pantalla");
let pantallaDespierta = null;
botonPantalla.hidden = !document.fullscreenEnabled;
botonPantalla.addEventListener("click", () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(() => {});
});
document.addEventListener("fullscreenchange", async () => {
  const completa = Boolean(document.fullscreenElement);
  const rotulo = completa ? "Salir de pantalla completa (F)" : "Pantalla completa (F)";
  botonPantalla.setAttribute("aria-pressed", String(completa));
  botonPantalla.setAttribute("aria-label", rotulo);
  botonPantalla.title = rotulo;
  // En pantalla completa se evita que el equipo apague la pantalla.
  try {
    if (completa) pantallaDespierta = await navigator.wakeLock?.request("screen");
    else await pantallaDespierta?.release();
  } catch {
    /* el navegador no lo permite: no pasa nada */
  }
});

// ---------- Tocar el cielo lanza un cohete ----------
const pista = $("pista");
function quitarPista() {
  if (pista.hidden) return;
  gsap.to(pista, {
    opacity: 0,
    duration: 0.5,
    onComplete() {
      pista.hidden = true;
      encuadrar();
    },
  });
}
const lienzo = $("escena");
lienzo.addEventListener("click", (e) => {
  if (!escena || !portada.hidden) return;
  // Tocar un cubo lo hace saltar; tocar el cielo lanza un cohete.
  if (escena.tocarCubo(e.clientX, e.clientY)) {
    sonido.tic();
  } else if (escena.lanzarEn(e.clientX, e.clientY)) {
    marcarToque(e.clientX, e.clientY);
    quitarPista();
  }
});

// Con ratón, el cursor avisa que los cubos se pueden tocar.
lienzo.addEventListener("pointermove", (e) => {
  if (e.pointerType !== "mouse" || !escena) return;
  lienzo.classList.toggle("sobre-cubo", escena.hayCubo(e.clientX, e.clientY));
});

/** Aro que confirma al instante dónde se tocó, mientras el cohete sube hasta ahí. */
function marcarToque(x, y) {
  const aro = document.createElement("span");
  aro.className = "toque";
  aro.style.left = `${x}px`;
  aro.style.top = `${y}px`;
  document.body.append(aro);
  gsap.fromTo(
    aro,
    { scale: 0.2, opacity: 0.9 },
    { scale: 1, opacity: 0, duration: 0.65, ease: "power2.out", onComplete: () => aro.remove() },
  );
}

// ---------- Teclado ----------
document.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || dialogo.open || !portada.hidden) return;
  if (e.target.closest?.("input")) return;
  const tecla = e.key.toLowerCase();
  if (tecla === "m" && !botonSonido.hidden) botonSonido.click();
  else if (tecla === "f" && !botonPantalla.hidden) botonPantalla.click();
  else if ((tecla === " " || tecla === "enter") && !e.target.closest?.("button, a")) {
    e.preventDefault();
    accion.click();
  }
});

// ---------- Reposo: durante el festejo los botones se esconden si no hay actividad ----------
let aReposo = 0;
function actividad() {
  document.body.classList.remove("reposo");
  clearTimeout(aReposo);
  aReposo = setTimeout(() => {
    if (festejando && !dialogo.open && !document.activeElement?.matches(":focus-visible")) {
      document.body.classList.add("reposo");
    }
  }, 4500);
}
["pointermove", "pointerdown", "keydown", "focusin"].forEach((tipo) => window.addEventListener(tipo, actividad));

// ---------- Compartir ----------
const dialogo = $("dialogo");
const campoPara = $("campoPara");
const campoDe = $("campoDe");
const campoMensaje = $("campoMensaje");
const campoEnlace = $("campoEnlace");
const masOpciones = $("masOpciones");
const cuentaMensaje = $("cuentaMensaje");
let textoSaludo = "";
const botonCopiar = $("copiar");

function armarEnlace() {
  const destino = new URL(location.pathname, location.origin);
  const p = campoPara.value.trim();
  const d = campoDe.value.trim();
  if (p) destino.searchParams.set("para", p);
  const m = campoMensaje.value.trim();
  if (d) destino.searchParams.set("de", d);
  if (m) destino.searchParams.set("msg", m);
  campoEnlace.value = destino.href;
  // Vista previa y contador del mensaje.
  $("previaPara").textContent = p && d ? `Para ${p}, de ${d}` : p ? `Para ${p}` : d ? `De parte de ${d}` : "";
  $("previaTitulo").textContent = `Happy New Year ${anio}`;
  $("previaMsg").textContent = m;
  const tope = campoMensaje.maxLength;
  cuentaMensaje.textContent = `${campoMensaje.value.length}/${tope}`;
  cuentaMensaje.classList.toggle("al-tope", campoMensaje.value.length >= tope);
  textoSaludo = `${p ? `${p}, ` : ""}¡Feliz Año Nuevo ${anio}! 🥂`;
  $("porWhatsapp").href = `https://wa.me/?text=${encodeURIComponent(`${textoSaludo} ${destino.href}`)}`;
}

$("compartir").addEventListener("click", () => {
  armarEnlace();
  rotularCopiar(false);
  if (dialogo.showModal) dialogo.showModal();
  else dialogo.setAttribute("open", "");
  if (reducir) return;
  // En celular sube desde abajo; en escritorio aparece creciendo desde el centro.
  const hoja = window.matchMedia("(max-width: 560px)").matches;
  gsap.fromTo(
    dialogo,
    hoja ? { y: 60, opacity: 0 } : { y: 14, scale: 0.95, opacity: 0 },
    { y: 0, scale: 1, opacity: 1, duration: 0.35, ease: "power3.out", clearProps: "transform,opacity" },
  );
  gsap.from(dialogo.querySelectorAll(".campo, .previa, .dialogo__botones"), {
    y: 10,
    opacity: 0,
    duration: 0.3,
    delay: 0.08,
    stagger: 0.04,
    ease: "power2.out",
    clearProps: "transform,opacity",
  });
});

let volverCopiar = null;
function rotularCopiar(copiado) {
  volverCopiar?.kill();
  botonCopiar.textContent = copiado ? "¡Copiado!" : "Copiar enlace";
  botonCopiar.classList.toggle("hecho", copiado);
}
campoPara.addEventListener("input", armarEnlace);
campoDe.addEventListener("input", armarEnlace);
campoMensaje.addEventListener("input", armarEnlace);

// En celular: la hoja de compartir del sistema (Messenger, correo, etc.).
masOpciones.hidden = !navigator.share;
masOpciones.addEventListener("click", () => {
  navigator.share({ title: `Happy New Year ${anio}`, text: textoSaludo, url: campoEnlace.value }).catch(() => {});
});
dialogo.addEventListener("click", (e) => e.target === dialogo && dialogo.close());

botonCopiar.addEventListener("click", async () => {
  let copiado = false;
  try {
    await navigator.clipboard.writeText(campoEnlace.value);
    copiado = true;
  } catch {
    // Dentro de un iframe el portapapeles puede estar bloqueado: se usa el método clásico.
    campoEnlace.select();
    try {
      copiado = document.execCommand("copy");
    } catch {
      copiado = false;
    }
  }
  if (copiado) {
    rotularCopiar(true);
    anuncio.textContent = "Enlace copiado";
    volverCopiar = gsap.delayedCall(2.5, rotularCopiar, [false]);
  } else {
    botonCopiar.textContent = "Copia el enlace de arriba";
  }
});

// ---------- Cuenta regresiva ----------
const visto = { d: -1, h: -1, m: -1, s: -1 };

function pintarCuenta() {
  const resto = meta - Date.now();
  if (resto <= 0) return llegar();

  const p = partes(resto);
  // La bienvenida no puede tapar la cuenta final.
  if (resto < 14000) cerrarPortada();
  // Las unidades que ya se agotaron (00 días, luego 00 horas…) se atenúan.
  let agotada = true;
  for (const clave of ["d", "h", "m"]) {
    agotada = agotada && p[clave] === 0;
    cajas[clave].parentElement.classList.toggle("agotada", agotada);
  }
  for (const clave of ["d", "h", "m", "s"]) {
    if (p[clave] === visto[clave]) continue;
    const primera = visto[clave] === -1;
    visto[clave] = p[clave];
    cajas[clave].textContent = String(p[clave]).padStart(2, "0");
    if (clave === "s") {
      // La cuenta también se ve en la pestaña del navegador.
      const dos = (n) => String(n).padStart(2, "0");
      document.title = `${p.d ? `${p.d}d ` : ""}${dos(p.h)}:${dos(p.m)}:${dos(p.s)} · Happy New Year ${anio}`;
    }
    if (!reducir && !primera) {
      // Cada ficha voltea al cambiar, como los cubos del año.
      gsap.fromTo(
        cajas[clave],
        { rotationX: -90, transformPerspective: 260 },
        { rotationX: 0, duration: 0.45, ease: "back.out(1.6)" },
      );
    }
    // Últimos 10 segundos.
    if (clave === "s" && p.total <= 10 && (!festejando || porReloj)) {
      if (escena && !reducir) {
        // Con 3D: las fichas se retiran y el número pasa, gigante, al cielo.
        if (!enFinal) {
          enFinal = true;
          verCuenta(false);
          encuadrar();
        }
        escena.numero(p.total);
      } else if (!cuenta.classList.contains("final")) {
        // Sin 3D (o con «reducir movimiento»): la cuenta crece en su sitio.
        medirZoom();
        cuenta.classList.add("final");
        setTimeout(encuadrar, 650); // cuando termina de crecer
      }
      if (!primera) {
        // Late cada vez más fuerte; 3, 2, 1 con pitido; y el último segundo, la música calla.
        sonido.latido(p.total);
        if (p.total <= 3) sonido.tic(p.total === 1);
        if (p.total === 1) sonido.silencio();
      }
    }
  }

  // El giro de los cubos arranca antes del cero, para terminar justo a medianoche.
  if (!programado && escena && !reducir && resto <= GIRO_MS + 800) {
    programado = true;
    setTimeout(() => {
      if (festejando || ocupado || llegado) return;
      porReloj = true;
      celebrar();
    }, Math.max(0, resto - GIRO_MS));
  }
}

function llegar() {
  if (llegado) return;
  llegado = true;
  clearInterval(reloj);
  anuncio.textContent = `¡Feliz Año Nuevo ${anio}!`;
  document.title = `¡Feliz Año Nuevo ${anio}! 🥂`;
  // El navegador solo deja vibrar si la persona ya tocó la página.
  if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.([120, 60, 120, 60, 240]);
  verCuenta(false);
  if (festejando) rotularBoton();
  else celebrar();
}

let reloj = 0;

// ---------- Arranque ----------
async function iniciar() {
  // Los dígitos de los cubos se dibujan con Oswald: hay que esperar a la fuente.
  try {
    await document.fonts.load('600 172px "Oswald"', "0123456789");
  } catch {
    /* se dibuja con la fuente de respaldo */
  }

  escena = crearEscena($("escena"), {
    reducir,
    alEstallar: (lado) => sonido.estallido(lado),
    alLanzar: (lado) => sonido.lanzamiento(lado),
  });
  if (!escena) {
    document.body.classList.add("sin-webgl");
    respaldo.hidden = false;
  }

  mostrarAnio(anio - 1);
  rotularBoton();
  document.body.classList.add("listo");
  // Primero la bienvenida (si toca); al entrar, caen los cubos y sube la interfaz.
  entrada = bienvenida().then(() => {
    if (!reducir) {
      // La interfaz entra por partes: las fichas de la cuenta y el pie suben a su sitio, en cascada.
      gsap.from(".caja", { y: 18, duration: 0.7, delay: 0.15, stagger: 0.07, ease: "back.out(1.7)", clearProps: "transform" });
      gsap.from(".pie > *", { y: 22, duration: 0.7, delay: 0.35, stagger: 0.08, ease: "power3.out", clearProps: "transform" });
    }
    return escena?.entrada();
  });

  if (escena && !reducir) {
    const tocar = window.matchMedia("(pointer: coarse)").matches ? "Toca" : "Haz clic en";
    pista.textContent = `${tocar} el cielo para lanzar fuegos artificiales`;
    pista.hidden = false;
    gsap.from(pista, { opacity: 0, duration: 0.8, delay: 2.5 });
    gsap.delayedCall(14, quitarPista);
  }
  encuadrar();

  if (llegado) {
    gsap.set(cuenta, { autoAlpha: 0 });
    gsap.delayedCall(0.3, celebrar);
  } else {
    pintarCuenta();
    reloj = setInterval(pintarCuenta, 200);
  }
}

iniciar();
