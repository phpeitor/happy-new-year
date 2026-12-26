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
const HORIZONTE_BASE = HORIZONTE.clone(); // el cielo se oscurece en la cuenta final y vuelve a este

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
    uSombra: { value: 0 }, // sube a 1 cuando los cubos tocan el piso
    uOnda: { value: 0 }, // radio de la onda de luz que recorre el piso
    uOndaFuerza: { value: 0 },
    uOndaColor: { value: new THREE.Color("#32ed4e") },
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
    uniform float uOnda;
    uniform float uOndaFuerza;
    uniform vec3 uOndaColor;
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

      // Onda de luz: un anillo que se abre desde los cubos (latido final y medianoche).
      float aOnda = (length(local.xz * vec2(0.55, 1.0)) - uOnda) / (0.1 + uOnda * 0.06);
      c += uOndaColor * exp(-aOnda * aOnda) * uOndaFuerza;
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
  const toma = { acercar: 1, mirarY: 0, subir: 0, temblor: 0 };
  // Ánimo de la escena en la cuenta final: `tension` sube de 0 a 1 en los últimos 10 segundos
  // (cielo más oscuro, orbes más cerca y más rápidos); `apagon` deja todo a oscuras el último segundo.
  const animo = { tension: 0, apagon: 0 };
  let anioVisto = 0; // lo anima GSAP durante el festejo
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

  // --- Estrellas: cada una titila a su ritmo ---
  const N_ESTRELLAS = 1600;
  const puntosCielo = new Float32Array(N_ESTRELLAS * 3);
  const semillas = new Float32Array(N_ESTRELLAS);
  for (let i = 0; i < N_ESTRELLAS; i++) {
    const v = new THREE.Vector3().randomDirection();
    v.y = Math.abs(v.y); // solo sobre el horizonte; el piso las refleja
    v.multiplyScalar(60 + Math.random() * 50);
    puntosCielo.set([v.x, v.y, v.z], i * 3);
    semillas[i] = Math.random();
  }
  const uEstrellas = { uTiempo: { value: 0 }, uEscala: { value: 1 }, uBrillo: { value: 1 } };
  const estrellas = new THREE.Points(
    new THREE.BufferGeometry()
      .setAttribute("position", new THREE.BufferAttribute(puntosCielo, 3))
      .setAttribute("aSemilla", new THREE.BufferAttribute(semillas, 1)),
    new THREE.ShaderMaterial({
      uniforms: uEstrellas,
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute float aSemilla;
        uniform float uTiempo;
        uniform float uEscala;
        varying float vBrillo;
        void main() {
          // Unas pocas estrellas son grandes y brillantes; la mayoría, pequeñas.
          float grande = pow(aSemilla, 6.0);
          float titila = 0.72 + 0.28 * sin(uTiempo * (0.6 + aSemilla * 2.4) + aSemilla * 80.0);
          vBrillo = (0.45 + 0.55 * grande) * titila;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = max(1.2, (0.16 + 0.34 * grande) * uEscala / -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uBrillo;
        varying float vBrillo;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.1, d) * vBrillo * uBrillo;
          gl_FragColor = vec4(vec3(0.81, 0.85, 1.0) * 1.25, a);
        }`,
    }),
  );
  estrellas.frustumCulled = false;
  escena.add(estrellas);

  // --- Estrella fugaz: cruza el cielo cada tanto mientras se espera ---
  const fugaz = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShaderMaterial({
      uniforms: { uAlfa: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uAlfa;
        varying vec2 vUv;
        void main() {
          // Cabeza brillante a la derecha (u = 1) y cola que se apaga hacia atrás.
          float cola = pow(vUv.x, 2.5);
          float ancho = 1.0 - smoothstep(0.0, 0.5, abs(vUv.y - 0.5));
          gl_FragColor = vec4(vec3(0.85, 0.92, 1.0) * 2.2, cola * ancho * uAlfa);
        }`,
    }),
  );
  fugaz.scale.set(7, 0.09, 1);
  fugaz.visible = false;
  fugaz.frustumCulled = false;
  escena.add(fugaz);
  let proximaFugaz = null;
  function lanzarFugaz() {
    // Cruza en diagonal, de arriba hacia el horizonte, por un lado u otro del cielo.
    const lado = Math.random() < 0.5 ? -1 : 1;
    const alto = TAN * (distancia + 45);
    const x0 = lado * alto * camara.aspect * (0.15 + Math.random() * 0.75);
    const y0 = 6 + Math.random() * 5;
    // Baja hacia el centro del cielo, más horizontal que vertical.
    const angulo = -Math.PI / 2 - lado * (0.9 + Math.random() * 0.35);
    const largo = 8 + Math.random() * 5;
    fugaz.position.set(x0, y0, -45);
    fugaz.rotation.z = angulo;
    fugaz.visible = true;
    gsap
      .timeline({ onComplete: () => (fugaz.visible = false) })
      .to(fugaz.position, { x: x0 + Math.cos(angulo) * largo, y: y0 + Math.sin(angulo) * largo, duration: 0.85, ease: "power1.in" })
      .fromTo(fugaz.material.uniforms.uAlfa, { value: 0 }, { value: 1, duration: 0.2, ease: "power1.out" }, 0)
      .to(fugaz.material.uniforms.uAlfa, { value: 0, duration: 0.4, ease: "power1.in" }, 0.45);
    programarFugaz();
  }
  function programarFugaz(primera = false) {
    proximaFugaz?.kill();
    proximaFugaz = gsap.delayedCall(primera ? 5 : 7 + Math.random() * 9, lanzarFugaz);
  }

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
  // En el reflejo las estrellas van muy tenues: difuminadas se verían como manchas en el piso.
  const reflejar = piso.onBeforeRender;
  piso.onBeforeRender = function (...args) {
    const brillo = uEstrellas.uBrillo.value;
    uEstrellas.uBrillo.value = brillo * 0.22;
    reflejar.apply(this, args);
    uEstrellas.uBrillo.value = brillo;
  };

  // --- Cubos del año ---
  const cubos = crearCubos(renderer.capabilities.getMaxAnisotropy());
  cubos.grupo.rotation.set(INCLINACION.x, INCLINACION.y, 0);
  cubos.grupo.visible = reducir; // aparecen al caer, en entrada()
  escena.add(cubos.grupo);

  // --- Número gigante de la cuenta final (10 → 1), en el cielo detrás de los cubos ---
  const lienzoNumero = document.createElement("canvas");
  lienzoNumero.width = lienzoNumero.height = 512;
  const texNumero = new THREE.CanvasTexture(lienzoNumero);
  texNumero.colorSpace = THREE.SRGBColorSpace;
  const COLOR_NUMERO = new THREE.Color("#c8ff7c").multiplyScalar(1.25);
  const COLOR_NUMERO_FIN = new THREE.Color("#ffd36b").multiplyScalar(1.35); // 3, 2, 1 en dorado
  const numero = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({
      map: texNumero,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }),
  );
  numero.visible = false;
  escena.add(numero);
  let tamNumero = 3;
  function dibujarNumero(n) {
    const ctx = lienzoNumero.getContext("2d");
    ctx.clearRect(0, 0, 512, 512);
    ctx.fillStyle = "#fff";
    ctx.font = '600 400px "Oswald", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(n), 256, 276);
    texNumero.needsUpdate = true;
  }

  // --- Orbes que orbitan e iluminan los cubos ---
  const esfera = new THREE.SphereGeometry(0.075, 16, 12);
  const orbes = ORBES.map((o) => {
    const tinte = new THREE.Color(o.color);
    const malla = new THREE.Mesh(
      esfera,
      new THREE.MeshBasicMaterial({ color: tinte.clone().multiplyScalar(3), toneMapped: false }),
    );
    const luz = new THREE.PointLight(tinte, 8, 9, 2);
    malla.add(luz);
    escena.add(malla);
    return { ...o, malla, luz };
  });
  const uPiso = piso.material.uniforms;
  orbes.forEach((o, i) => uPiso.uLuzColor.value[i].set(o.color));
  function moverOrbes(t) {
    // El piso necesita saber dónde están los cubos (sombra) y los orbes (charcos de luz).
    cubos.grupo.updateMatrixWorld();
    uPiso.uCubosInv.value.copy(cubos.grupo.matrixWorld).invert();
    orbes.forEach((o, i) => uPiso.uLuzPos.value[i].copy(o.malla.position));
    const cerca = 1 - 0.4 * animo.tension; // en la cuenta final los orbes se cierran sobre los cubos
    const encendido = 1 - animo.apagon;
    for (const o of orbes) {
      const a = o.fase + (t * Math.PI * 2) / o.periodo;
      const radio = o.radio * cerca;
      const y = 0.25 + Math.sin(a) * radio * Math.sin(o.inclinacion) * 0.5;
      o.malla.position.set(
        Math.cos(a) * radio,
        Math.max(y, PISO + 0.2),
        Math.sin(a) * radio * 0.75 * Math.cos(o.inclinacion * 0.3),
      );
      o.luz.intensity = 8 * encendido;
      o.malla.scale.setScalar(Math.max(0.001, encendido));
    }
    orbes.forEach((o, i) => uPiso.uLuzColor.value[i].set(o.color).multiplyScalar(encendido));
  }

  // --- Fuegos artificiales (cada estallido ilumina los cubos) ---
  const destello = new THREE.PointLight(0xffffff, 0, 0, 2);
  escena.add(destello);
  function zonaFuegos() {
    const alto = TAN * (distancia + 8);
    const ancho = alto * camara.aspect;
    return { x: ancho * 0.8, yBajo: alto * 0.3, yAlto: alto * 0.95, ySuelo: PISO };
  }
  const fuegos = crearFuegos({
    limites: zonaFuegos,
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
    // El número de la cuenta final se ajusta al ancho visible (en celular es más angosto).
    tamNumero = Math.min(3.1, TAN * (distancia + 5) * camara.aspect * 1.25);
    numero.position.set(0, 0.9 + tamNumero * 0.32, -5);
    fuegos.escala((h * pixeles) / (2 * TAN));
    uEstrellas.uEscala.value = (h * pixeles) / (2 * TAN);
    if (reducir) pintar();
  }

  function pintar() {
    // Vaivén lento de la cámara: da profundidad aunque nadie mueva el puntero (p. ej. en celular).
    const vaiven = reducir ? 0 : Math.sin(t * 0.17) * 0.4;
    camara.position.set(vaiven, ALTURA_CAMARA + toma.temblor, distancia * toma.acercar);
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
  let tOrbes = 0;
  function cuadro() {
    const real = reloj.getDelta();
    const dt = Math.min(real, 0.05);
    t += dt;
    // En la cuenta final los orbes giran cada vez más rápido.
    tOrbes += dt * (1 + animo.tension * 2.4);
    moverOrbes(tOrbes);
    const luzGeneral = (1 - 0.45 * animo.tension) * (1 - 0.88 * animo.apagon);
    sol.intensity = 1.5 * luzGeneral;
    escena.environmentIntensity = 0.35 * luzGeneral;
    HORIZONTE.copy(HORIZONTE_BASE).multiplyScalar((1 - 0.7 * animo.tension) * (1 - 0.9 * animo.apagon));
    uEstrellas.uBrillo.value = 1 - 0.8 * animo.apagon;
    estrellas.rotation.y += dt * 0.008;
    uEstrellas.uTiempo.value = t;
    cubos.grupo.position.y = Math.sin(t * 0.8) * 0.06;
    fuegos.actualizar(dt, t);
    confeti.actualizar(dt, t);
    pintar();
    medir(real, t);
  }

  if (reducir) uPiso.uSombra.value = 1;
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
    programarFugaz(true);
  }

  /** Onda de luz sobre el piso, desde los cubos. `fuerte`: la de medianoche. */
  function onda(fuerte) {
    gsap.fromTo(uPiso.uOnda, { value: 0.6 }, { value: fuerte ? 26 : 7, duration: fuerte ? 2.4 : 0.95, ease: "power2.out", overwrite: true });
    gsap.fromTo(uPiso.uOndaFuerza, { value: fuerte ? 1.6 : 0.55 }, { value: 0, duration: fuerte ? 2.4 : 0.95, ease: "power1.out", overwrite: true });
  }

  /**
   * Guion de la medianoche: en vez de cohetes al azar, una salva ordenada.
   * Abanico de los lados al centro → dos grandes a los costados → corona arriba →
   * el año escrito con chispas → y recién ahí, fuegos libres.
   */
  function guion() {
    // Los puntos se dan en pantalla (nx de -1 a 1; sy = fracción del alto, desde arriba)
    // y se llevan al cielo, para que la salva quede bien encuadrada en cualquier pantalla.
    const Z = -8;
    const cielo = (nx, sy) => {
      puntero.set(nx, 1 - 2 * sy);
      rayo.setFromCamera(puntero, camara);
      const { origin, direction } = rayo.ray;
      const paso = (Z - origin.z) / direction.z;
      return { x: origin.x + direction.x * paso, y: Math.max(PISO + 2, origin.y + direction.y * paso) };
    };
    const en = (nx, sy) => {
      const p = cielo(nx, sy);
      fuegos.lanzarA(p.x, p.y, Z);
    };
    // Destello blanco del instante cero.
    destello.color.set(0xffffff);
    destello.position.set(0, 3, 3);
    gsap.fromTo(destello, { intensity: 70 }, { intensity: 0, duration: 1.3, ease: "power2.out", overwrite: true });

    [[-0.8, 0.3], [0.8, 0.3]].forEach(([x, y]) => en(x, y));
    fuegos.despues(0.2, () => [[-0.45, 0.22], [0.45, 0.22]].forEach(([x, y]) => en(x, y)));
    fuegos.despues(0.4, () => en(0, 0.14));
    fuegos.despues(1.3, () => [[-0.6, 0.16], [0.6, 0.16]].forEach(([x, y]) => en(x, y)));
    fuegos.despues(2.0, () => [[-0.28, 0.25], [0, 0.11], [0.28, 0.25]].forEach(([x, y]) => en(x, y)));
    fuegos.despues(3.6, () => {
      // El año, centrado arriba: ancho según la pantalla (en celular ocupa casi todo el ancho).
      const medio = camara.aspect < 1 ? 0.8 : 0.4;
      const centro = cielo(0, 0.21);
      const ancho = Math.min(cielo(medio, 0.21).x - cielo(-medio, 0.21).x, 9);
      fuegos.escribir(anioVisto, { ancho, y: centro.y, z: Z });
    });
    fuegos.despues(7, () => fuegos.ritmo(2.2)); // cuando el año ya se deshizo
  }

  /** Índice del cubo bajo el punto de la pantalla, o -1. */
  function cuboEn(clienteX, clienteY) {
    puntero.set((clienteX / window.innerWidth) * 2 - 1, -(clienteY / window.innerHeight) * 2 + 1);
    rayo.setFromCamera(puntero, camara);
    const toque = rayo.intersectObjects(cubos.cuerpos, false)[0];
    return toque ? toque.object.userData.indice : -1;
  }
  let cubosListos = reducir;

  let bajarRitmo = null;
  const rayo = new THREE.Raycaster();
  const puntero = new THREE.Vector2();
  const PLANO_FUEGOS = -7; // profundidad a la que estallan los cohetes lanzados a mano

  return {
    /** Muestra un año sin animación. */
    mostrar(anio) {
      anioVisto = anio;
      cubos.mostrar(anio);
      if (reducir) pintar();
    },

    /** Los cubos caen y rebotan al abrir la página. */
    entrada() {
      if (reducir) return Promise.resolve();
      cubos.grupo.visible = true;
      gsap.from(toma, { acercar: 1.35, duration: 2.2, ease: "power3.out" });
      // La sombra aparece cuando los cubos tocan el piso.
      gsap.fromTo(uPiso.uSombra, { value: 0 }, { value: 1, duration: 0.9, delay: 0.9, ease: "power2.out" });
      return cubos.entrada().then(() => {
        cubosListos = true;
      });
    },

    /** Gira los cubos hasta `anio`; la promesa se cumple cuando el último llega. */
    async girarA(anio, opciones) {
      if (reducir) return this.mostrar(anio);
      const rapido = opciones?.rapido;
      anioVisto = anio;
      if (!rapido) gsap.to(toma, { acercar: 0.9, duration: 2.6, ease: "power2.inOut", overwrite: true });
      await cubos.girarA(anio, opciones);
      if (!rapido) {
        cubos.golpe();
        // El año cae en su sitio: onda de luz en el piso y un leve temblor de la cámara.
        onda(true);
        gsap.fromTo(toma, { temblor: 0.07 }, { temblor: 0, duration: 0.7, ease: "elastic.out(1.2, 0.25)" });
      }
    },

    /** Enciende o apaga los fuegos artificiales y abre la toma para verlos. */
    festejo(encendido) {
      if (reducir) return;
      bajarRitmo?.kill();
      if (encendido) {
        proximaFugaz?.kill();
        // Fin de la cuenta final: vuelve la luz de golpe y se va el número.
        gsap.to(animo, { tension: 0, apagon: 0, duration: 0.3, ease: "power2.out", overwrite: true });
        gsap.to(numero.material, { opacity: 0, duration: 0.25, overwrite: true, onComplete: () => (numero.visible = false) });
        guion();
        confeti.lanzar();
        // Tras el arranque, el ritmo baja para no cansar ni gastar batería.
        bajarRitmo = gsap.delayedCall(35, () => fuegos.ritmo(0.45));
        gsap.to(toma, { acercar: 1.12, mirarY: 0.55, duration: 2.2, ease: "power2.out", overwrite: true });
      } else {
        fuegos.ritmo(0);
        confeti.detener();
        gsap.to(animo, { tension: 0, apagon: 0, duration: 0.6, overwrite: true });
        programarFugaz();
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

    /** true si en ese punto de la pantalla hay un cubo (para cambiar el cursor). */
    hayCubo(clienteX, clienteY) {
      return cubosListos && !reducir && cuboEn(clienteX, clienteY) >= 0;
    },

    /** Si se tocó un cubo, salta y da una vuelta. Devuelve true si había cubo. */
    tocarCubo(clienteX, clienteY) {
      if (reducir || !cubosListos) return false;
      const i = cuboEn(clienteX, clienteY);
      if (i < 0) return false;
      cubos.saltar(i);
      return true;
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

    /**
     * Cuenta final: muestra el número `n` (10 → 1) gigante en el cielo, con un latido
     * de los cubos y una onda en el piso. La tensión sube con cada número y,
     * en el último segundo, la escena queda a oscuras: solo brillan el número y el cubo verde.
     */
    numero(n) {
      if (reducir) return;
      dibujarNumero(n);
      const fin = n <= 3;
      const tam = tamNumero * (fin ? 1.06 : 1);
      // La cámara levanta la vista para dejarle cielo al número.
      if (!numero.visible) gsap.to(toma, { mirarY: 0.9, acercar: 1.06, duration: 1.4, ease: "power2.inOut" });
      numero.visible = true;
      numero.material.color.copy(fin ? COLOR_NUMERO_FIN : COLOR_NUMERO);
      gsap.fromTo(numero.scale, { x: tam * 1.25, y: tam * 1.25 }, { x: tam, y: tam, duration: 0.55, ease: "back.out(2.2)", overwrite: true });
      gsap.fromTo(numero.material, { opacity: 1 }, { opacity: 0.22, duration: 0.95, ease: "power2.in", overwrite: true });
      gsap.fromTo(cubos.grupo.scale, { x: 1.06, y: 1.06, z: 1.06 }, { x: 1, y: 1, z: 1, duration: 0.5, ease: "power2.out" });
      onda(false);
      gsap.to(animo, { tension: Math.min(1, (11 - n) / 10), duration: 0.9, ease: "power1.out" });
      if (n === 1) gsap.to(animo, { apagon: 1, duration: 0.4, delay: 0.2, ease: "power2.in" });
    },
  };
}
