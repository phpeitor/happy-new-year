import "@fontsource/oswald/latin-500.css";
import "@fontsource/oswald/latin-600.css";
import "./style.css";
import gsap from "gsap";
import { calcularMeta, partes } from "./tiempo.js";
import { crearEscena } from "./escena.js";

const $ = (id) => document.getElementById(id);
const cuenta = $("cuenta");
const titulo = $("titulo");
const accion = $("accion");
const respaldo = $("respaldo");
const anuncio = $("anuncio");
const cajas = Object.fromEntries(
  [...document.querySelectorAll("[data-parte]")].map((el) => [el.dataset.parte, el]),
);

const reducir = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const { anio, meta } = calcularMeta(Date.now(), new URLSearchParams(location.search));

let llegado = Date.now() >= meta;
let festejando = false;
let ocupado = false; // hay un giro en curso
let escena = null;

titulo.textContent = `Happy New Year ${anio}`;
$("rotulo").textContent = `Faltan para el ${anio}`;
document.title = `Happy New Year ${anio}`;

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
  accion.textContent = llegado ? "Repetir" : festejando ? "Volver a la cuenta" : "Ver adelanto";
}

function verCuenta(visible) {
  const mostrar = visible && !llegado;
  gsap.to(cuenta, { autoAlpha: mostrar ? 1 : 0, y: mostrar ? 0 : -24, duration: reducir ? 0 : 0.5, ease: "power2.out" });
}

async function celebrar() {
  if (ocupado) return;
  ocupado = festejando = true;
  rotularBoton();
  verCuenta(false);
  await girarAnio(anio);
  titulo.classList.add("encendido");
  escena?.festejo(true);
  ocupado = false;
}

async function reiniciar() {
  if (ocupado) return;
  ocupado = true;
  festejando = false;
  escena?.festejo(false);
  titulo.classList.remove("encendido");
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

// ---------- Cuenta regresiva ----------
const visto = { d: -1, h: -1, m: -1, s: -1 };

function pintarCuenta() {
  const resto = meta - Date.now();
  if (resto <= 0) return llegar();

  const p = partes(resto);
  for (const clave of ["d", "h", "m", "s"]) {
    if (p[clave] === visto[clave]) continue;
    const primera = visto[clave] === -1;
    visto[clave] = p[clave];
    cajas[clave].textContent = String(p[clave]).padStart(2, "0");
    if (!reducir && !primera) {
      gsap.fromTo(cajas[clave], { yPercent: -35, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.35, ease: "power2.out" });
    }
    // Últimos 10 segundos: la cuenta crece y los cubos laten.
    if (clave === "s" && p.total <= 10) {
      cuenta.classList.add("final");
      if (!festejando) escena?.tic();
    }
  }
}

function llegar() {
  if (llegado) return;
  llegado = true;
  clearInterval(reloj);
  anuncio.textContent = `¡Feliz Año Nuevo ${anio}!`;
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

  escena = crearEscena($("escena"), { reducir });
  if (!escena) {
    document.body.classList.add("sin-webgl");
    respaldo.hidden = false;
  }

  mostrarAnio(anio - 1);
  rotularBoton();
  document.body.classList.add("listo");

  if (llegado) {
    gsap.set(cuenta, { autoAlpha: 0 });
    gsap.delayedCall(0.9, celebrar);
  } else {
    pintarCuenta();
    reloj = setInterval(pintarCuenta, 200);
  }
}

iniciar();
