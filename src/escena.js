import * as THREE from "three";
import gsap from "gsap";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { Reflector } from "three/addons/objects/Reflector.js";
import { crearCubos } from "./cubos.js";
import { crearFuegos } from "./fuegos.js";
import { crearConfeti } from "./confeti.js";

const FOV = 40;
const TAN = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
const INCLINACION = { x: 0.09, y: -0.3 }; // la misma pose del diseño original
const PISO = -0.66;
const ALTURA_CAMARA = 1.35;
const HORIZONTE = new THREE.Color(0.011, 0.017, 0.05); // color lineal del cielo en el horizonte

// Piso pulido. No es un espejo perfecto:
// - refleja más a lo lejos y casi nada cerca de la cámara (efecto Fresnel);
// - el reflejo se difumina al alejarse del objeto, como en un piso real;
// - los orbes dejan charcos de luz de su color;
// - los cubos proyectan una sombra de contacto suave.
// A lo lejos se funde con el cielo para que no se note dónde termina.
const ESPEJO = {
  name: "PisoPulido",
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    uHorizonte: { value: HORIZONTE },
    uLuzPos: { value: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] },
    uLuzColor: { value: [new THREE.Color(), new THREE.Color(), new THREE.Color()] },
    uCubosInv: { value: new THREE.Matrix4() },
    uSombra: { value: 1 },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec3 vMundo;
    void main() {
      vUv = textureMatrix * vec4(position, 1.0);
      vMundo = (modelMatrix * vec4(position, 1.0)).xyz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    uniform vec3 uHorizonte;
    uniform vec3 uLuzPos[3];
    uniform vec3 uLuzColor[3];
    uniform mat4 uCubosInv;
    uniform float uSombra;
    varying vec4 vUv;
    varying vec3 vMundo;

    vec3 muestra(vec2 d, float nivel) {
      return texture2DProj(tDiffuse, vec4(vUv.xy + d * vUv.w, vUv.zw), nivel).rgb;
    }

    void main() {
      // Rugosidad: cuanto más cerca de la cámara, más lejos está lo reflejado y más se difumina.
      // Se lee una versión más pequeña (y por tanto más suave) de la imagen reflejada,
      // y se promedian cuatro lecturas vecinas para que no se noten los bloques.
      float rugoso = smoothstep(0.2, 4.5, vMundo.z);
      float nivel = mix(0.8, 3.6, rugoso);
      float r = mix(0.001, 0.005, rugoso);
      vec3 reflejo = muestra(vec2(0.0), nivel) * 0.36;
      reflejo += (muestra(vec2(r, r), nivel) + muestra(vec2(-r, r), nivel) + muestra(vec2(r, -r), nivel) + muestra(vec2(-r, -r), nivel)) * 0.16;

      // Fresnel: mirando el piso de frente casi no refleja; rasante, refleja mucho.
      vec3 aLaCamara = normalize(cameraPosition - vMundo);
      float fresnel = 0.05 + 0.95 * pow(1.0 - aLaCamara.y, 3.0);

      // Charcos de luz de los orbes.
      vec3 luz = vec3(0.0);
      for (int i = 0; i < 3; i++) {
        vec3 d = uLuzPos[i] - vMundo;
        float d2 = dot(d, d);
        luz += uLuzColor[i] * (d.y / sqrt(d2)) / (1.0 + d2 * 0.9);
      }

      // Sombra de contacto: caja suave bajo la fila de cubos.
      vec3 local = (uCubosInv * vec4(vMundo, 1.0)).xyz;
      float borde = length(max(abs(local.xz) - vec2(2.1, 0.46), 0.0));
      float sombra = (1.0 - smoothstep(0.0, 0.75, borde)) * uSombra;

      vec3 c = reflejo * color * fresnel * (1.0 - 0.5 * sombra) + luz * 0.11 * (1.0 - 0.9 * sombra);
      float lejos = smoothstep(18.0, 110.0, length(vMundo.xz));
      gl_FragColor = vec4(mix(c, uHorizonte, lejos), 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

// Los tres orbes de luz del diseño original (verde, amarillo y cian).
const ORBES = [
  { color: "#86ff00", radio: 3.3, periodo: 10, inclinacion: 0.5, fase: 0 },
  { color: "#ffd600", radio: 3.8, periodo: -13, inclinacion: -0.35, fase: 2.1 },
  { color: "#00e2ff", radio: 2.9, periodo: 8, inclinacion: 1.1, fase: 4.2 },
];

/**
 * Monta la escena 3D sobre el canvas. Devuelve null si no hay WebGL.
 * @param reducir     true si el usuario pidió «reducir movimiento»: se dibuja en quieto.
 * @param alEstallar  aviso (lado) en cada estallido, con lado entre -1 y 1.
 * @param alLanzar    aviso (lado) cuando sale un cohete.
 */
export function crearEscena(lienzo, { reducir = false, alEstallar, alLanzar } = {}) {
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
  escena.background = new THREE.Color("#05060c");
  const pmrem = new THREE.PMREMGenerator(renderer);
  escena.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  escena.environmentIntensity = 0.35;
  pmrem.dispose();

  const camara = new THREE.PerspectiveCamera(FOV, 1, 0.1, 300);
  const toma = { acercar: 1, mirarY: 0, subir: 0 }; // lo anima GSAP durante el festejo
  let distancia = 9;

  escena.add(new THREE.AmbientLight(0xffffff, 0.25));
  const sol = new THREE.DirectionalLight(0xffffff, 1.5);
  sol.position.set(3, 5, 6);
  escena.add(sol);

  // --- Cielo: degradado azul noche que aclara hacia el horizonte ---
  const cielo = new THREE.Mesh(
    new THREE.SphereGeometry(150, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { uHorizonte: { value: HORIZONTE } },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uHorizonte;
        varying vec3 vDir;
        void main() {
          float h = abs(normalize(vDir).y);
          vec3 cenit = vec3(0.002, 0.003, 0.008);
          gl_FragColor = vec4(mix(uHorizonte, cenit, smoothstep(0.0, 0.32, h)), 1.0);
        }`,
    }),
  );
  escena.add(cielo);

  // --- Estrellas ---
  const N_ESTRELLAS = 1600;
  const puntosCielo = new Float32Array(N_ESTRELLAS * 3);
  for (let i = 0; i < N_ESTRELLAS; i++) {
    const v = new THREE.Vector3().randomDirection();
    v.y = Math.abs(v.y); // solo sobre el horizonte; el piso las refleja
    v.multiplyScalar(60 + Math.random() * 50);
    puntosCielo.set([v.x, v.y, v.z], i * 3);
  }
  const estrellas = new THREE.Points(
    new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(puntosCielo, 3)),
    new THREE.PointsMaterial({ color: 0xcfd8ff, size: 0.22, transparent: true, opacity: 0.8, depthWrite: false }),
  );
  escena.add(estrellas);

  // --- Piso espejo: refleja los cubos, los orbes y los fuegos ---
  const piso = new Reflector(new THREE.CircleGeometry(148, 64), {
    textureWidth: 1024,
    textureHeight: 1024,
    color: 0xcfd2d8,
    clipBias: 0.003,
    shader: ESPEJO,
  });
  // Versiones reducidas de la imagen reflejada: con ellas el piso difumina el reflejo.
  piso.getRenderTarget().texture.generateMipmaps = true;
  piso.getRenderTarget().texture.minFilter = THREE.LinearMipmapLinearFilter;
  piso.rotation.x = -Math.PI / 2;
  piso.position.y = PISO;
  escena.add(piso);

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
    malla.add(new THREE.PointLight(tinte, 8, 9, 2));
    escena.add(malla);
    return { ...o, malla };
  });
  const uPiso = piso.material.uniforms;
  orbes.forEach((o, i) => uPiso.uLuzColor.value[i].set(o.color));
  function moverOrbes(t) {
    // El piso necesita saber dónde están los cubos (sombra) y los orbes (charcos de luz).
    cubos.grupo.updateMatrixWorld();
    uPiso.uCubosInv.value.copy(cubos.grupo.matrixWorld).invert();
    orbes.forEach((o, i) => uPiso.uLuzPos.value[i].copy(o.malla.position));
    for (const o of orbes) {
      const a = o.fase + (t * Math.PI * 2) / o.periodo;
      const y = 0.25 + Math.sin(a) * o.radio * Math.sin(o.inclinacion) * 0.5;
      o.malla.position.set(
        Math.cos(a) * o.radio,
        Math.max(y, PISO + 0.2),
        Math.sin(a) * o.radio * 0.75 * Math.cos(o.inclinacion * 0.3),
      );
    }
  }

  // --- Fuegos artificiales (cada estallido ilumina los cubos) ---
  const destello = new THREE.PointLight(0xffffff, 0, 0, 2);
  escena.add(destello);
  const fuegos = crearFuegos({
    limites() {
      const alto = TAN * (distancia + 8);
      const ancho = alto * camara.aspect;
      return { x: ancho * 0.8, yBajo: alto * 0.3, yAlto: alto * 0.95, ySuelo: PISO };
    },
    alEstallar(x, y, z, color) {
      destello.color.copy(color);
      destello.position.set(x * 0.5, y * 0.6 + 1, 2.5);
      gsap.fromTo(destello, { intensity: 24 }, { intensity: 0, duration: 0.9, ease: "power2.out", overwrite: true });
      alEstallar?.(x / (TAN * (distancia + 8) * camara.aspect));
    },
    alLanzar,
  });
  escena.add(fuegos.objeto);

  // --- Confeti ---
  const confeti = crearConfeti(PISO);
  escena.add(confeti.objeto);

  // --- Resplandor (bloom) ---
  const compositor = new EffectComposer(renderer);
  compositor.addPass(new RenderPass(escena, camara));
  compositor.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.7, 0.55, 0.9));
  compositor.addPass(new OutputPass());
  let conBloom = true;

  function ajustar() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    // Dentro de un iframe en una pestaña oculta el tamaño es 0: no hay nada que ajustar.
    if (!w || !h) return;
    renderer.setPixelRatio(pixeles);
    renderer.setSize(w, h);
    compositor.setPixelRatio(pixeles);
    compositor.setSize(w, h);
    const mitad = (lado) => Math.min(1024, Math.round((lado * pixeles) / 2));
    piso.getRenderTarget().setSize(mitad(w), mitad(h));
    camara.aspect = w / h;
    camara.updateProjectionMatrix();
    // La cámara se aleja lo necesario para que el año ocupe una parte fija del ancho.
    const ocupar = camara.aspect < 1 ? 0.8 : 0.5;
    // En pantallas bajas (p. ej. dentro de un iframe) la cámara se aleja un poco más,
    // para que el reflejo de los cubos no llegue al título.
    const bajo = camara.aspect >= 1 && h < 700 ? 1.2 : 1;
    distancia = Math.max(8.5, cubos.ancho / ocupar / (2 * TAN * camara.aspect)) * bajo;
    fuegos.escala((h * pixeles) / (2 * TAN));
    if (reducir) pintar();
  }

  function pintar() {
    camara.position.set(0, ALTURA_CAMARA, distancia * toma.acercar);
    camara.lookAt(0, -0.3 + toma.mirarY, 0);
    // «subir» desplaza la imagen (en píxeles) para centrar los cubos en el espacio
    // que dejan libre la cuenta y el pie de la página.
    camara.setViewOffset(window.innerWidth, window.innerHeight, 0, toma.subir, window.innerWidth, window.innerHeight);
    if (conBloom) compositor.render();
    else renderer.render(escena, camara);
  }

  // Si el equipo no da la talla, se apagan el resplandor y el espejo y se baja la resolución.
  let muestras = 0;
  let acumulado = 0;
  function medir(dt, t) {
    if (muestras < 0 || t < 2.5) return;
    acumulado += dt;
    if (++muestras < 90) return;
    if (acumulado / muestras > 1 / 28) {
      conBloom = false;
      pixeles = 1;
      piso.visible = false;
      fuegos.densidad(0.5);
      confeti.cantidad(0.5);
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
    confeti.actualizar(dt, t);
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
  const rayo = new THREE.Raycaster();
  const puntero = new THREE.Vector2();
  const PLANO_FUEGOS = -7; // profundidad a la que estallan los cohetes lanzados a mano

  return {
    /** Muestra un año sin animación. */
    mostrar(anio) {
      cubos.mostrar(anio);
      if (reducir) pintar();
    },

    /** Los cubos caen y rebotan al abrir la página. */
    entrada() {
      if (reducir) return Promise.resolve();
      gsap.from(toma, { acercar: 1.35, duration: 2.2, ease: "power3.out" });
      // La sombra aparece cuando los cubos tocan el piso.
      gsap.fromTo(uPiso.uSombra, { value: 0 }, { value: 1, duration: 0.9, delay: 0.9, ease: "power2.out" });
      return cubos.entrada();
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
      bajarRitmo?.kill();
      if (encendido) {
        fuegos.salva(7, 0.8);
        fuegos.ritmo(2.2);
        confeti.lanzar();
        // Tras el arranque, el ritmo baja para no cansar ni gastar batería.
        bajarRitmo = gsap.delayedCall(28, () => fuegos.ritmo(0.45));
        gsap.to(toma, { acercar: 1.12, mirarY: 0.55, duration: 2.2, ease: "power2.out", overwrite: true });
      } else {
        fuegos.ritmo(0);
        confeti.detener();
        gsap.to(toma, { acercar: 1, mirarY: 0, duration: 1.2, ease: "power2.inOut", overwrite: true });
      }
    },

    /** Centra los cubos entre lo que ocupa la interfaz arriba y abajo (en píxeles). */
    encuadre(arriba, abajo) {
      const subir = Math.round((abajo - arriba) / 2);
      if (reducir) {
        toma.subir = subir;
        pintar();
      } else {
        gsap.to(toma, { subir, duration: 0.9, ease: "power2.out" });
      }
    },

    /** Lanza un cohete hacia el punto del cielo que se tocó. Devuelve false si se tocó el piso. */
    lanzarEn(clienteX, clienteY) {
      if (reducir) return false;
      puntero.set((clienteX / window.innerWidth) * 2 - 1, -(clienteY / window.innerHeight) * 2 + 1);
      rayo.setFromCamera(puntero, camara);
      const { origin, direction } = rayo.ray;
      if (direction.z >= 0) return false;
      const paso = (PLANO_FUEGOS - origin.z) / direction.z;
      const y = origin.y + direction.y * paso;
      if (y < PISO + 1) return false;
      fuegos.lanzarA(origin.x + direction.x * paso, y, PLANO_FUEGOS);
      return true;
    },

    /** Latido de los cubos en los últimos segundos de la cuenta. */
    tic() {
      if (reducir) return;
      gsap.fromTo(cubos.grupo.scale, { x: 1.06, y: 1.06, z: 1.06 }, { x: 1, y: 1, z: 1, duration: 0.5, ease: "power2.out" });
    },
  };
}
