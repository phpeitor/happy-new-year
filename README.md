# Happy New Year 🥂🍾
[![forthebadge](http://forthebadge.com/images/badges/built-with-love.svg)](https://www.linkedin.com/in/drphp/)

Cuenta regresiva y saludo de Año Nuevo en 3D, hecho con **Three.js** y **GSAP**.

- Cuatro cubos 3D muestran el año; al llegar la medianoche giran y el último cambia de dígito.
- Cuenta regresiva (días, horas, minutos y segundos) a la medianoche de **Perú (UTC-5)**, sin importar la zona horaria del equipo.
- Al llegar a cero el festejo empieza solo: fuegos artificiales de partículas con resplandor, que además iluminan los cubos.
- Piso espejo que refleja cubos y fuegos, cielo nocturno con estrellas y confeti al llegar el año.
- **Sonido opcional** (botón arriba a la derecha): pitidos de la cuenta, campanas, silbidos y estallidos, sintetizados con Web Audio, sin archivos.
- **Saludo personalizado**: el botón «Compartir» arma un enlace con `?para=`, `?de=` y `?msg=` y lo envía por WhatsApp.
- **Toca el cielo** (o haz clic) para lanzar un cohete a ese punto, también durante la cuenta.
- **Pantalla completa** para proyectarlo el 31: la pantalla no se apaga y, durante el festejo, los botones se esconden solos.
- Atajos: `Espacio` (adelanto / repetir), `M` (sonido), `F` (pantalla completa). La cuenta también se ve en el título de la pestaña.
- En diciembre muestra la cuenta; de enero en adelante, el año ya llegó y el festejo se reproduce al abrir.
- Se adapta a celular, respeta «reducir movimiento» y, si el equipo es lento, apaga el resplandor por su cuenta.

## 🚀 Quick Start

```bash
git clone https://github.com/phpeitor/happy-new-year.git
cd happy-new-year
npm install
npm run dev      # desarrollo, en http://localhost:3020
npm run build    # genera dist/, lista para publicar como carpeta estática
```

## 🎵 Música de fondo (opcional)

Si existe `public/musica/aires-de-navidad.mp3`, suena en bucle cuando la persona activa el sonido, y el botón late para invitar a encenderlo. El archivo **no está en el repo** (`.gitignore`): es una grabación con derechos de autor y cada quien copia la suya. Sin el archivo, la página funciona igual con los efectos sintetizados.

## 🧪 Probar sin esperar al 31

| Enlace | Qué hace |
|---|---|
| `?demo=10` | La medianoche llega en 10 segundos |
| `?anio=2030` | Fuerza el año que se celebra (sirve para ver el cambio de década) |
| `?para=Ana&de=Luis` | Muestra la dedicatoria «Para Ana, de Luis» |
| `?msg=Un abrazo` | Mensaje que aparece bajo el título cuando llega el año |

## 📁 Estructura

| Archivo | Contenido |
|---|---|
| `src/main.js` | Estados de la página, cuenta regresiva, botones y diálogo de compartir |
| `src/tiempo.js` | Cálculo del año y de la medianoche de Perú |
| `src/escena.js` | Escena Three.js: cámara, luces, cielo, piso espejo, orbes y resplandor |
| `src/cubos.js` | Cubos del año y su giro con GSAP |
| `src/confeti.js` | Confeti (una malla instanciada) |
| `src/sonido.js` | Sonido sintetizado con Web Audio |
| `src/fuegos.js` | Fuegos artificiales (un solo `Points` con partículas reutilizadas) |

[![Video](https://img.youtube.com/vi/ZF8EM4pk9QM/0.jpg)](https://www.youtube.com/watch?v=ZF8EM4pk9QM)  
[Ver demo de la versión anterior](https://www.youtube.com/watch?v=ZF8EM4pk9QM)
