import "@fontsource/oswald/latin-500.css";
import "@fontsource/oswald/latin-600.css";
import "./style.css";
import gsap from "gsap";
import { calcularMeta, partes } from "./tiempo.js";
import { crearEscena } from "./escena.js";
import { sonido } from "./sonido.js";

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

titulo.textContent = `Happy New Year ${anio}`;
$("rotulo").textContent = `Faltan para el ${anio}`;
document.title = `Happy New Year ${anio}`;

// ---------- Saludo personalizado (?para=…&de=…) ----------
const nombre = (clave) => (params.get(clave) || "").replace(/\s+/g, " ").trim().slice(0, 40);
const para = nombre("para");
const de = nombre("de");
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
  accion.textContent = llegado ? "Repetir" : festejando ? "Volver a la cuenta" : "Ver adelanto";
}

function verCuenta(visible) {
  const mostrar = visible && !llegado;
  gsap.to(cuenta, { autoAlpha: mostrar ? 1 : 0, y: mostrar ? 0 : -24, duration: reducir ? 0 : 0.5, ease: "power2.out" });
}

function encender(si) {
  titulo.classList.toggle("encendido", si);
  dedicatoria.classList.toggle("encendido", si);
}

async function celebrar() {
  if (ocupado) return;
  ocupado = festejando = true;
  rotularBoton();
  verCuenta(false);
  await entrada;
  await girarAnio(anio);
  encender(true);
  sonido.campanada();
  escena?.festejo(true);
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
botonSonido.hidden = !sonido.disponible;
botonSonido.addEventListener("click", async () => {
  const activo = await sonido.alternar();
  const rotulo = activo ? "Silenciar" : "Activar sonido";
  botonSonido.setAttribute("aria-pressed", String(activo));
  botonSonido.setAttribute("aria-label", rotulo);
  botonSonido.title = rotulo;
  if (activo) sonido.tic();
});

// ---------- Compartir ----------
const dialogo = $("dialogo");
const campoPara = $("campoPara");
const campoDe = $("campoDe");
const campoEnlace = $("campoEnlace");
const botonCopiar = $("copiar");

function armarEnlace() {
  const destino = new URL(location.pathname, location.origin);
  const p = campoPara.value.trim();
  const d = campoDe.value.trim();
  if (p) destino.searchParams.set("para", p);
  if (d) destino.searchParams.set("de", d);
  campoEnlace.value = destino.href;
  const texto = `${p ? `${p}, ` : ""}¡Feliz Año Nuevo ${anio}! 🥂 ${destino.href}`;
  $("porWhatsapp").href = `https://wa.me/?text=${encodeURIComponent(texto)}`;
}

$("compartir").addEventListener("click", () => {
  campoDe.value = campoDe.value || "";
  armarEnlace();
  botonCopiar.textContent = "Copiar enlace";
  if (dialogo.showModal) dialogo.showModal();
  else dialogo.setAttribute("open", "");
});
campoPara.addEventListener("input", armarEnlace);
campoDe.addEventListener("input", armarEnlace);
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
  botonCopiar.textContent = copiado ? "¡Copiado!" : "Copia el enlace de arriba";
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
    // Últimos 10 segundos: la cuenta crece, los cubos laten y suena el pitido.
    if (clave === "s" && p.total <= 10) {
      cuenta.classList.add("final");
      if (!festejando) {
        escena?.tic();
        if (!primera) sonido.tic(p.total === 1);
      }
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
  if (escena) entrada = escena.entrada();
  document.body.classList.add("listo");

  if (llegado) {
    gsap.set(cuenta, { autoAlpha: 0 });
    gsap.delayedCall(0.3, celebrar);
  } else {
    pintarCuenta();
    reloj = setInterval(pintarCuenta, 200);
  }
}

iniciar();
