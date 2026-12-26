import * as THREE from "three";

// Fuegos artificiales: un solo THREE.Points con un fondo fijo de partículas
// que se reutilizan en anillo (sin crear ni destruir objetos en cada cuadro).
const MAX = 12000;
const MUERTA = 0;
const CHISPA = 1;
const COHETE = 2;
const ESTELA = 3;

const ARRASTRE = 1.5;
const GRAVEDAD = 1.1;

const PALETA = ["#86ff00", "#ffd600", "#00e2ff", "#ff4fd8", "#ff7a1a", "#ffffff", "#ff3b3b", "#9d7bff"].map(
  (c) => new THREE.Color(c),
);
const BLANCO = new THREE.Color("#ffffff");
const CALIDO = new THREE.Color("#ffc27a");
const DORADO = new THREE.Color("#ffb347");

const VERTICE = /* glsl */ `
  attribute vec3 aColor;
  attribute float aAlfa;
  attribute float aTam;
  uniform float uEscala;
  varying vec3 vColor;
  varying float vAlfa;
  void main() {
    vColor = aColor;
    vAlfa = aAlfa;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aTam * uEscala / -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAGMENTO = /* glsl */ `
  varying vec3 vColor;
  varying float vAlfa;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.05, d) * vAlfa;
    if (a < 0.003) discard;
    gl_FragColor = vec4(vColor * 1.7, a);
  }
`;

const azar = (a, b) => a + Math.random() * (b - a);

/**
 * @param limites     función que devuelve { x, yBajo, yAlto, ySuelo } con la zona visible.
 * @param alEstallar  aviso (x, y, z, color) en cada estallido (luz y sonido).
 * @param alLanzar    aviso (x) cuando sale un cohete (sonido).
 */
export function crearFuegos({ limites, alEstallar, alLanzar }) {
  const pos = new Float32Array(MAX * 3);
  const vel = new Float32Array(MAX * 3);
  const color = new Float32Array(MAX * 3);
  const alfa = new Float32Array(MAX);
  const tam = new Float32Array(MAX);
  const vida = new Float32Array(MAX);
  const vidaMax = new Float32Array(MAX);
  const peso = new Float32Array(MAX); // cuánto le afecta la gravedad
  const tipo = new Uint8Array(MAX);
  const carga = new Uint8Array(MAX); // color del estallido que lleva cada cohete
  const crepita = new Uint8Array(MAX); // al apagarse suelta un chispazo blanco

  const geometria = new THREE.BufferGeometry();
  const aPos = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
  const aColor = new THREE.BufferAttribute(color, 3).setUsage(THREE.DynamicDrawUsage);
  const aAlfa = new THREE.BufferAttribute(alfa, 1).setUsage(THREE.DynamicDrawUsage);
  const aTam = new THREE.BufferAttribute(tam, 1).setUsage(THREE.DynamicDrawUsage);
  geometria.setAttribute("position", aPos);
  geometria.setAttribute("aColor", aColor);
  geometria.setAttribute("aAlfa", aAlfa);
  geometria.setAttribute("aTam", aTam);

  const material = new THREE.ShaderMaterial({
    vertexShader: VERTICE,
    fragmentShader: FRAGMENTO,
    uniforms: { uEscala: { value: 1 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const puntos = new THREE.Points(geometria, material);
  puntos.frustumCulled = false;

  let cursor = 0;
  let ritmo = 0; // cohetes por segundo
  let espera = 0;
  let densidad = 1;
  let vivas = 0;
  let pendientes = []; // temporizadores de las salvas

  function nueva(clase, x, y, z, vx, vy, vz, c, duracion, medida) {
    const i = cursor;
    cursor = (cursor + 1) % MAX;
    const k = i * 3;
    pos[k] = x; pos[k + 1] = y; pos[k + 2] = z;
    vel[k] = vx; vel[k + 1] = vy; vel[k + 2] = vz;
    color[k] = c.r; color[k + 1] = c.g; color[k + 2] = c.b;
    vida[i] = vidaMax[i] = duracion;
    tam[i] = medida;
    alfa[i] = 1;
    peso[i] = 1;
    crepita[i] = 0;
    tipo[i] = clase;
    vivas++; // el recuento exacto se rehace en cada actualización
    return i;
  }

  function estallar(x, y, z, indice) {
    let c = PALETA[indice];
    const forma = Math.random();
    const anillo = forma < 0.18;
    const doble = !anillo && forma < 0.45;
    const sauce = !anillo && !doble && forma < 0.62; // lluvia dorada que cae lento
    const chispea = !sauce && Math.random() < 0.3;
    if (sauce) c = DORADO;
    const c2 = PALETA[(indice + 1 + Math.floor(Math.random() * (PALETA.length - 1))) % PALETA.length];
    const fuerza = sauce ? azar(2.6, 3.4) : azar(3.3, 4.8);
    const n = Math.round(300 * densidad);

    // Plano al azar para los estallidos en anillo.
    const inclX = azar(-1, 1), inclZ = azar(-1, 1);

    for (let p = 0; p < n; p++) {
      const u = Math.random() * 2 - 1;
      const fi = Math.random() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      let dx = r * Math.cos(fi), dy = u, dz = r * Math.sin(fi);
      if (anillo) {
        dx = Math.cos(fi);
        dz = Math.sin(fi);
        dy = dx * inclX + dz * inclZ;
        const largo = Math.hypot(dx, dy, dz);
        dx /= largo; dy /= largo; dz /= largo;
      }
      const interior = doble && p % 2 === 0;
      const v = fuerza * (interior ? 0.55 : 1) * azar(sauce ? 0.5 : 0.9, 1.08);
      const i = nueva(
        CHISPA, x, y, z, dx * v, dy * v, dz * v,
        interior ? c2 : c,
        sauce ? azar(2.6, 3.8) : azar(1.5, 2.5),
        azar(0.08, 0.13),
      );
      if (sauce) peso[i] = 1.9;
      if (chispea && p % 2 === 1) crepita[i] = 1;
    }
    // Destello central.
    nueva(ESTELA, x, y, z, 0, 0, 0, BLANCO, 0.22, 2.4);
    alEstallar?.(x, y, z, c);
  }

  /** Sin destino, el cohete sube a un punto al azar de la zona visible. */
  function lanzar(destino) {
    const zona = limites();
    const x = destino?.x ?? azar(-zona.x, zona.x);
    const yFin = destino?.y ?? azar(zona.yBajo, zona.yAlto);
    const z = destino?.z ?? azar(-11, -5);
    const duracion = destino ? azar(0.55, 0.75) : azar(0.85, 1.2);
    const i = nueva(COHETE, x + azar(-0.6, 0.6), zona.ySuelo, z, 0, 0, 0, CALIDO, duracion, 0.2);
    const k = i * 3;
    vel[k] = (x - pos[k]) / duracion;
    vel[k + 1] = (yFin - zona.ySuelo) / duracion;
    carga[i] = Math.floor(Math.random() * PALETA.length);
    alLanzar?.(x / zona.x);
  }

  return {
    objeto: puntos,

    /** Lanza un cohete que estalla en el punto indicado. */
    lanzarA(x, y, z) {
      lanzar({ x, y, z });
    },

    /** Ejecuta `accion` dentro de `seg` segundos; se cancela si los fuegos se apagan. */
    despues(seg, accion) {
      pendientes.push(setTimeout(accion, seg * 1000));
    },

    /**
     * Escribe un texto corto (el año) con chispas doradas en el cielo.
     * Se dibuja en un lienzo oculto y cada punto pintado se vuelve una chispa;
     * aparece de izquierda a derecha, como si alguien lo escribiera.
     */
    escribir(texto, { ancho, y, z }) {
      const lienzo = document.createElement("canvas");
      lienzo.width = 360;
      lienzo.height = 130;
      const ctx = lienzo.getContext("2d", { willReadFrequently: true });
      ctx.fillStyle = "#fff";
      ctx.font = '600 110px "Oswald", sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(texto), 180, 70);
      const datos = ctx.getImageData(0, 0, 360, 130).data;
      const paso = densidad < 1 ? 4 : 3;
      const puntos = [];
      let minX = 360, maxX = 0;
      for (let py = 0; py < 130; py += paso) {
        for (let px = 0; px < 360; px += paso) {
          if (datos[(py * 360 + px) * 4 + 3] < 128) continue;
          puntos.push(px, py);
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
        }
      }
      if (!puntos.length) return;
      const escala = ancho / (maxX - minX);
      const centro = (minX + maxX) / 2;
      const TRAMOS = 10;
      for (let tramo = 0; tramo < TRAMOS; tramo++) {
        const desde = minX + ((maxX - minX + 1) * tramo) / TRAMOS;
        const hasta = minX + ((maxX - minX + 1) * (tramo + 1)) / TRAMOS;
        pendientes.push(
          setTimeout(() => {
            for (let k = 0; k < puntos.length; k += 2) {
              const px = puntos[k];
              if (px < desde || px >= hasta) continue;
              const i = nueva(
                CHISPA,
                (px - centro) * escala + azar(-0.03, 0.03), y + (70 - puntos[k + 1]) * escala + azar(-0.03, 0.03), z,
                azar(-0.1, 0.1), azar(-0.05, 0.22), azar(-0.1, 0.1),
                Math.random() < 0.25 ? BLANCO : DORADO,
                azar(2.8, 4),
                azar(0.1, 0.14),
              );
              peso[i] = 0.14; // casi no cae: el año queda suspendido y se deshace despacio
              if (k % 6 === 0) crepita[i] = 1;
            }
          }, tramo * 65),
        );
      }
      alEstallar?.(0, y, z, DORADO);
    },

    /** Lanza `n` cohetes repartidos en `ventana` segundos. */
    salva(n, ventana = 0.5) {
      for (let i = 0; i < n; i++) pendientes.push(setTimeout(() => lanzar(), Math.random() * ventana * 1000));
    },
    ritmo(porSegundo) {
      ritmo = porSegundo;
      espera = 0;
      if (porSegundo <= 0) {
        pendientes.forEach(clearTimeout);
        pendientes = [];
      }
    },
    densidad(valor) {
      densidad = valor;
    },
    escala(valor) {
      material.uniforms.uEscala.value = valor;
    },

    actualizar(dt, t) {
      if (ritmo > 0) {
        espera -= dt;
        if (espera <= 0) {
          lanzar();
          espera = azar(0.5, 1.5) / ritmo;
        }
      }
      if (ritmo <= 0 && vivas === 0) return;

      const freno = Math.exp(-ARRASTRE * dt);
      vivas = 0;
      for (let i = 0; i < MAX; i++) {
        const clase = tipo[i];
        if (clase === MUERTA) continue;
        const k = i * 3;
        vida[i] -= dt;
        if (vida[i] <= 0) {
          tipo[i] = MUERTA;
          alfa[i] = 0;
          if (clase === COHETE) estallar(pos[k], pos[k + 1], pos[k + 2], carga[i]);
          else if (crepita[i]) nueva(ESTELA, pos[k], pos[k + 1], pos[k + 2], 0, 0, 0, BLANCO, 0.12, 0.3);
          continue;
        }
        vivas++;
        if (clase === COHETE) {
          // La estela se reparte a lo largo del tramo recorrido, para que no se vea
          // punteada cuando el equipo dibuja pocos cuadros por segundo.
          const tramos = Math.min(6, Math.ceil(dt / 0.012));
          for (let j = 0; j < tramos; j++) {
            const atras = (dt * j) / tramos;
            nueva(
              ESTELA,
              pos[k] - vel[k] * atras, pos[k + 1] - vel[k + 1] * atras, pos[k + 2],
              azar(-0.2, 0.2), azar(-0.6, 0), azar(-0.2, 0.2),
              CALIDO, 0.45, 0.09,
            );
          }
        } else {
          vel[k] *= freno;
          vel[k + 1] = vel[k + 1] * freno - GRAVEDAD * peso[i] * dt;
          vel[k + 2] *= freno;
        }
        pos[k] += vel[k] * dt;
        pos[k + 1] += vel[k + 1] * dt;
        pos[k + 2] += vel[k + 2] * dt;

        const resto = vida[i] / vidaMax[i];
        let a = clase === COHETE ? 1 : Math.pow(resto, 0.7);
        if (clase === CHISPA && resto < 0.45) a *= 0.55 + 0.45 * Math.sin(t * 38 + i);
        alfa[i] = a;
      }
      aPos.needsUpdate = aColor.needsUpdate = aAlfa.needsUpdate = aTam.needsUpdate = true;
    },
  };
}
