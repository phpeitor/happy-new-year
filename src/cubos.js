import * as THREE from "three";
import gsap from "gsap";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const CUARTO = Math.PI / 2;
const LADO = 1;
const SEPARACION = 0.08;

/** Una textura por dígito (0-9), dibujada con la fuente Oswald. */
function texturasDeDigitos(anisotropia) {
  return Array.from({ length: 10 }, (_, d) => {
    const lienzo = document.createElement("canvas");
    lienzo.width = lienzo.height = 256;
    const ctx = lienzo.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.font = '600 172px "Oswald", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(d), 128, 140);
    const tex = new THREE.CanvasTexture(lienzo);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = anisotropia;
    return tex;
  });
}

/**
 * Un cubo con un dígito en cada una de sus 4 caras que giran sobre el eje X.
 * La cara k queda al frente cuando el cubo ha girado k cuartos de vuelta.
 */
class Cubo {
  constructor(geometria, material, texturas) {
    this.texturas = texturas;
    this.cuarto = 0;
    this.digito = 0;
    // `raiz` lleva la posición y el salto; `grupo`, dentro, solo el giro que cambia el dígito.
    // Así el salto puede girar sobre el eje vertical sin torcer el giro de los dígitos.
    this.raiz = new THREE.Group();
    this.grupo = new THREE.Group();
    this.raiz.add(this.grupo);
    this.cuerpo = new THREE.Mesh(geometria, material);
    this.grupo.add(this.cuerpo);

    const plano = new THREE.PlaneGeometry(LADO * 0.9, LADO * 0.9);
    const h = LADO / 2 + 0.004;
    this.caras = [0, 1, 2, 3].map((k) => {
      const cara = new THREE.Mesh(
        plano,
        new THREE.MeshBasicMaterial({ color: 0xe4e4e4, transparent: true, depthWrite: false, toneMapped: false }),
      );
      cara.rotation.x = -k * CUARTO;
      cara.position.set(0, Math.sin(k * CUARTO) * h, Math.cos(k * CUARTO) * h);
      this.grupo.add(cara);
      return cara;
    });
  }

  /** Reparte los dígitos: `frente` en la cara indicada y los siguientes en las demás. */
  _pintar(caraFrente, frente) {
    for (let j = 0; j < 4; j++) {
      const cara = this.caras[(((caraFrente + j) % 4) + 4) % 4];
      cara.material.map = this.texturas[(frente + j) % 10];
    }
  }

  /** Muestra un dígito sin animación. */
  poner(digito) {
    gsap.killTweensOf(this.grupo.rotation);
    this.cuarto = 0;
    this.digito = digito;
    this.grupo.rotation.x = 0;
    this._pintar(0, digito);
  }

  /** Gira hasta mostrar `digito`; si cambia, da un cuarto de vuelta extra. */
  girarA(digito, { duracion, retraso, ease }) {
    const cambia = digito !== this.digito;
    const destino = this.cuarto + 4 + (cambia ? 1 : 0);
    if (cambia) this.caras[destino % 4].material.map = this.texturas[digito];
    this.cuarto = destino;
    this.digito = digito;
    return gsap.to(this.grupo.rotation, {
      x: destino * CUARTO,
      duration: duracion,
      delay: retraso,
      ease,
      overwrite: true,
    });
  }

  /** Salto con una vuelta completa, al tocar el cubo. */
  saltar() {
    if (this.saltando) return;
    this.saltando = true;
    const { position, rotation, scale } = this.raiz;
    gsap
      .timeline({ onComplete: () => ((this.saltando = false), (rotation.y = 0)) })
      // Se agacha, salta girando y rebota al caer: aplastar y estirar le da peso.
      .to(scale, { x: 1.08, y: 0.86, z: 1.08, duration: 0.09, ease: "power2.out" })
      .to(scale, { x: 0.95, y: 1.1, z: 0.95, duration: 0.14, ease: "power2.out" })
      .to(position, { y: 0.95, duration: 0.3, ease: "power2.out" }, "<")
      .to(rotation, { y: Math.PI * 2, duration: 0.74, ease: "power2.inOut" }, "<")
      .to(position, { y: 0, duration: 0.5, ease: "bounce.out" }, ">-0.44")
      .to(scale, { x: 1, y: 1, z: 1, duration: 0.5, ease: "elastic.out(1, 0.5)" }, "<0.14");
  }
}

/** Los cuatro cubos del año: tres grises y el último verde. */
export function crearCubos(anisotropia) {
  const texturas = texturasDeDigitos(anisotropia);
  const geometria = new RoundedBoxGeometry(LADO, LADO, LADO, 5, 0.075);
  const gris = new THREE.MeshStandardMaterial({ color: 0x4b4b50, metalness: 0.55, roughness: 0.32 });
  const verde = new THREE.MeshStandardMaterial({
    color: 0x23c23f,
    metalness: 0.3,
    roughness: 0.3,
    emissive: 0x11a728,
    emissiveIntensity: 0.35,
  });

  const grupo = new THREE.Group();
  const paso = LADO + SEPARACION;
  const cubos = [0, 1, 2, 3].map((i) => {
    const cubo = new Cubo(geometria, i === 3 ? verde : gris, texturas);
    cubo.raiz.position.x = (i - 1.5) * paso;
    cubo.cuerpo.userData.indice = i;
    grupo.add(cubo.raiz);
    return cubo;
  });

  const digitos = (anio) => String(anio).padStart(4, "0").slice(-4).split("").map(Number);

  return {
    grupo,
    ancho: paso * 4 - SEPARACION,
    /** Las mallas de los cubos, para saber cuál se tocó. */
    cuerpos: cubos.map((c) => c.cuerpo),

    /** El cubo `i` salta y da una vuelta. */
    saltar(i) {
      cubos[i]?.saltar();
    },

    mostrar(anio) {
      digitos(anio).forEach((d, i) => cubos[i].poner(d));
    },

    /** Entrada: cada cubo cae desde arriba, girando, y rebota. La promesa se cumple al terminar. */
    entrada() {
      return new Promise((listo) => {
        cubos.forEach((c, i) => {
          const retraso = 0.2 + i * 0.13;
          gsap.from(c.grupo.rotation, { x: -Math.PI * 2, duration: 1.15, delay: retraso, ease: "power2.out" });
          gsap.from(c.grupo.position, {
            y: 7,
            duration: 1.15,
            delay: retraso,
            ease: "bounce.out",
            onComplete: i === 3 ? listo : undefined,
          });
        });
      });
    },

    /** Gira los cubos en cascada hasta `anio`. Devuelve una promesa que se cumple al llegar. */
    girarA(anio, { rapido = false } = {}) {
      const duracion = rapido ? 1.1 : 2.4;
      const escalon = rapido ? 0.08 : 0.25;
      return new Promise((listo) => {
        digitos(anio).forEach((d, i) => {
          const ultimo = i === 3;
          const giro = cubos[i].girarA(d, {
            duracion: ultimo && !rapido ? duracion + 0.5 : duracion,
            retraso: i * escalon,
            ease: ultimo && !rapido ? "back.out(1.15)" : "power3.inOut",
          });
          if (ultimo) giro.eventCallback("onComplete", listo);
        });
      });
    },

    /** Pequeño salto del cubo verde al llegar el año. */
    golpe() {
      const c = cubos[3];
      gsap.fromTo(c.grupo.scale, { x: 1.22, y: 1.22, z: 1.22 }, { x: 1, y: 1, z: 1, duration: 0.9, ease: "elastic.out(1, 0.45)" });
      gsap.fromTo(verde, { emissiveIntensity: 0.5 }, { emissiveIntensity: 0.35, duration: 0.8, ease: "power2.out" });
    },
  };
}
