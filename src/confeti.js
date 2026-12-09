import * as THREE from "three";

// Confeti: papelitos que caen girando delante de los cubos al llegar el año.
// Una sola malla instanciada; se oculta sola cuando todos tocan el piso.
const CANTIDAD = 380;
const COLORES = ["#86ff00", "#ffd600", "#00e2ff", "#ff4fd8", "#ff7a1a", "#ffffff", "#32ed4e"].map(
  (c) => new THREE.Color(c).multiplyScalar(0.8),
);

const azar = (a, b) => a + Math.random() * (b - a);

export function crearConfeti(piso) {
  const malla = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.1, 0.055),
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }),
    CANTIDAD,
  );
  malla.frustumCulled = false;
  malla.visible = false;

  const papeles = Array.from({ length: CANTIDAD }, () => ({
    x: 0, y: 0, z: 0, caida: 0, vaiven: 0, fase: 0, giroX: 0, giroY: 0, vivo: false,
  }));
  const ficha = new THREE.Object3D();
  let cantidad = CANTIDAD;

  return {
    objeto: malla,

    cantidad(fraccion) {
      cantidad = Math.round(CANTIDAD * fraccion);
    },

    lanzar() {
      papeles.forEach((p, i) => {
        p.vivo = i < cantidad;
        p.x = azar(-6, 6);
        p.y = azar(4.5, 11);
        p.z = azar(-2.5, 3);
        p.caida = azar(1.1, 2.1);
        p.vaiven = azar(0.3, 0.9);
        p.fase = azar(0, Math.PI * 2);
        p.giroX = azar(2, 7);
        p.giroY = azar(1, 5);
        malla.setColorAt(i, COLORES[i % COLORES.length]);
      });
      malla.instanceColor.needsUpdate = true;
      malla.visible = true;
    },

    detener() {
      malla.visible = false;
    },

    actualizar(dt, t) {
      if (!malla.visible) return;
      let quedan = 0;
      papeles.forEach((p, i) => {
        if (p.vivo) {
          p.y -= p.caida * dt;
          p.x += Math.sin(t * 1.7 + p.fase) * p.vaiven * dt;
          if (p.y < piso) p.vivo = false;
          else quedan++;
        }
        ficha.position.set(p.x, p.y, p.z);
        ficha.rotation.set(t * p.giroX + p.fase, t * p.giroY, p.fase);
        ficha.scale.setScalar(p.vivo ? 1 : 0);
        ficha.updateMatrix();
        malla.setMatrixAt(i, ficha.matrix);
      });
      malla.instanceMatrix.needsUpdate = true;
      if (quedan === 0) malla.visible = false;
    },
  };
}
