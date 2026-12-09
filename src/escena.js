import * as THREE from "three";
import gsap from "gsap";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { crearCubos } from "./cubos.js";
import { crearFuegos } from "./fuegos.js";

const FOV = 40;
const TAN = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
const INCLINACION = { x: 0.09, y: -0.3 }; // la misma pose del diseño original

// Los tres orbes de luz del diseño original (verde, amarillo y cian).
const ORBES = [
  { color: "#86ff00", radio: 3.3, periodo: 10, inclinacion: 0.5, fase: 0 },
  { color: "#ffd600", radio: 3.8, periodo: -13, inclinacion: -0.35, fase: 2.1 },
  { color: "#00e2ff", radio: 2.9, periodo: 8, inclinacion: 1.1, fase: 4.2 },
];

/**
 * Monta la escena 3D sobre el canvas. Devuelve null si no hay WebGL.
 * @param reducir  true si el usuario pidió «reducir movimiento»: se dibuja en quieto.
 */
export function crearEscena(lienzo, { reducir = false } = {}) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: lienzo, antialias: true, powerPreference: "high-performance" });
  } catch {
    return null;
  }
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  let pixeles = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(pixeles);

  const escena = new THREE.Scene();
  escena.background = new THREE.Color("#06070b");
  const pmrem = new THREE.PMREMGenerator(renderer);
  escena.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  escena.environmentIntensity = 0.35;
  pmrem.dispose();

  const camara = new THREE.PerspectiveCamera(FOV, 1, 0.1, 200);
  const toma = { acercar: 1, mirarY: 0 }; // lo anima GSAP durante el festejo
  let distancia = 9;

  escena.add(new THREE.AmbientLight(0xffffff, 0.25));
  const sol = new THREE.DirectionalLight(0xffffff, 1.5);
  sol.position.set(3, 5, 6);
  escena.add(sol);

  // --- Cubos del año ---
  const cubos = crearCubos(renderer.capabilities.getMaxAnisotropy());
  cubos.grupo.rotation.set(INCLINACION.x, INCLINACION.y, 0);
  escena.add(cubos.grupo);

  // --- Orbes que orbitan e iluminan los cubos ---
  const esfera = new THREE.SphereGeometry(0.075, 16, 12);
  const orbes = ORBES.map((o) => {
    const tinte = new THREE.Color(o.color);
    const malla = new THREE.Mesh(
      esfera,
      new THREE.MeshBasicMaterial({ color: tinte.clone().multiplyScalar(3), toneMapped: false }),
    );
    malla.add(new THREE.PointLight(tinte, 14, 9, 2));
    escena.add(malla);
    return { ...o, malla };
  });
  function moverOrbes(t) {
    for (const o of orbes) {
      const a = o.fase + (t * Math.PI * 2) / o.periodo;
      const x = Math.cos(a) * o.radio;
      const z = Math.sin(a) * o.radio * 0.75;
      o.malla.position.set(x, Math.sin(a) * o.radio * Math.sin(o.inclinacion) * 0.55, z * Math.cos(o.inclinacion * 0.3));
    }
  }

  // --- Estrellas ---
  const N_ESTRELLAS = 1400;
  const cielo = new Float32Array(N_ESTRELLAS * 3);
  for (let i = 0; i < N_ESTRELLAS; i++) {
    const v = new THREE.Vector3().randomDirection().multiplyScalar(40 + Math.random() * 40);
    cielo.set([v.x, v.y, v.z], i * 3);
  }
  const estrellas = new THREE.Points(
    new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(cielo, 3)),
    new THREE.PointsMaterial({ color: 0xcfd8ff, size: 0.16, transparent: true, opacity: 0.75, depthWrite: false }),
  );
  escena.add(estrellas);

  // --- Fuegos artificiales (cada estallido ilumina los cubos) ---
  const destello = new THREE.PointLight(0xffffff, 0, 0, 2);
  escena.add(destello);
  const fuegos = crearFuegos({
    limites() {
      const alto = TAN * (distancia + 8);
      const ancho = alto * camara.aspect;
      return { x: ancho * 0.8, yBajo: alto * 0.15, yAlto: alto * 0.78, ySuelo: -alto * 1.05 };
    },
    alEstallar(x, y, z, color) {
      destello.color.copy(color);
      destello.position.set(x * 0.5, y * 0.6 + 1, 2.5);
      gsap.fromTo(destello, { intensity: 45 }, { intensity: 0, duration: 0.9, ease: "power2.out", overwrite: true });
    },
  });
  escena.add(fuegos.objeto);

  // --- Resplandor (bloom) ---
  const compositor = new EffectComposer(renderer);
  compositor.addPass(new RenderPass(escena, camara));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.7, 0.55, 0.9);
  compositor.addPass(bloom);
  compositor.addPass(new OutputPass());
  let conBloom = true;

  function ajustar() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setPixelRatio(pixeles);
    renderer.setSize(w, h);
    compositor.setPixelRatio(pixeles);
    compositor.setSize(w, h);
    camara.aspect = w / h;
    camara.updateProjectionMatrix();
    // La cámara se aleja lo necesario para que el año ocupe una parte fija del ancho.
    const ocupar = camara.aspect < 1 ? 0.8 : 0.5;
    distancia = Math.max(8.5, cubos.ancho / ocupar / (2 * TAN * camara.aspect));
    fuegos.escala((h * pixeles) / (2 * TAN));
    if (reducir) pintar();
  }

  function pintar() {
    camara.position.set(0, 0.2, distancia * toma.acercar);
    camara.lookAt(0, toma.mirarY, 0);
    if (conBloom) compositor.render();
    else renderer.render(escena, camara);
  }

  // Si el equipo no da la talla, se apaga el resplandor y se baja la resolución.
  let muestras = 0;
  let acumulado = 0;
  function medir(dt, t) {
    if (!conBloom || t < 1.5 || muestras < 0) return;
    acumulado += dt;
    if (++muestras < 90) return;
    if (acumulado / muestras > 1 / 28) {
      conBloom = false;
      pixeles = 1;
      fuegos.densidad(0.5);
      ajustar();
    }
    muestras = -1;
  }

  const reloj = new THREE.Clock();
  let t = 0;
  function cuadro() {
    const real = reloj.getDelta();
    const dt = Math.min(real, 0.05);
    t += dt;
    moverOrbes(t);
    estrellas.rotation.y += dt * 0.008;
    cubos.grupo.position.y = Math.sin(t * 0.8) * 0.06;
    fuegos.actualizar(dt, t);
    pintar();
    medir(real, t);
  }

  moverOrbes(0);
  ajustar();
  window.addEventListener("resize", ajustar);

  if (!reducir) {
    renderer.setAnimationLoop(cuadro);
    document.addEventListener("visibilitychange", () => {
      renderer.setAnimationLoop(document.hidden ? null : cuadro);
      reloj.getDelta();
    });

    // Los cubos siguen ligeramente al puntero.
    const girarY = gsap.quickTo(cubos.grupo.rotation, "y", { duration: 0.9, ease: "power2.out" });
    const girarX = gsap.quickTo(cubos.grupo.rotation, "x", { duration: 0.9, ease: "power2.out" });
    window.addEventListener("pointermove", (e) => {
      girarY(INCLINACION.y + (e.clientX / window.innerWidth - 0.5) * 0.35);
      girarX(INCLINACION.x + (e.clientY / window.innerHeight - 0.5) * 0.16);
    });
  }

  let bajarRitmo = null;

  return {
    /** Muestra un año sin animación. */
    mostrar(anio) {
      cubos.mostrar(anio);
      if (reducir) pintar();
    },

    /** Gira los cubos hasta `anio`; la promesa se cumple cuando el último llega. */
    async girarA(anio, opciones) {
      if (reducir) return this.mostrar(anio);
      const rapido = opciones?.rapido;
      if (!rapido) gsap.to(toma, { acercar: 0.9, duration: 2.6, ease: "power2.inOut", overwrite: true });
      await cubos.girarA(anio, opciones);
      if (!rapido) cubos.golpe();
    },

    /** Enciende o apaga los fuegos artificiales y abre la toma para verlos. */
    festejo(encendido) {
      if (reducir) return;
      if (encendido) {
        fuegos.salva(6, 0.7);
        fuegos.ritmo(2.2);
        // Tras el arranque, el ritmo baja para no cansar ni gastar batería.
        bajarRitmo?.kill();
        bajarRitmo = gsap.delayedCall(28, () => fuegos.ritmo(0.45));
        gsap.to(toma, { acercar: 1.12, mirarY: 0.9, duration: 2.2, ease: "power2.out", overwrite: true });
      } else {
        bajarRitmo?.kill();
        fuegos.ritmo(0);
        gsap.to(toma, { acercar: 1, mirarY: 0, duration: 1.2, ease: "power2.inOut", overwrite: true });
      }
    },

    /** Latido de los cubos en los últimos segundos de la cuenta. */
    tic() {
      if (reducir) return;
      gsap.fromTo(cubos.grupo.scale, { x: 1.06, y: 1.06, z: 1.06 }, { x: 1, y: 1, z: 1, duration: 0.5, ease: "power2.out" });
    },
  };
}
