# Happy New Year 🥂🍾

[![Three.js](https://img.shields.io/badge/three.js-r181-000000?style=for-the-badge&logo=threedotjs&logoColor=white)](https://threejs.org/)
[![GSAP](https://img.shields.io/badge/GSAP-3.13-0AE448?style=for-the-badge&logo=greensock&logoColor=white)](https://gsap.com/)
[![Vite](https://img.shields.io/badge/Vite-7-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vite.dev/)
[![Web Audio](https://img.shields.io/badge/Web%20Audio-API-FF6F00?style=for-the-badge)](https://developer.mozilla.org/es/docs/Web/API/Web_Audio_API)
[![Último commit](https://img.shields.io/github/last-commit/phpeitor/happy-new-year?style=for-the-badge&label=%C3%BAltimo%20commit)](https://github.com/phpeitor/happy-new-year/commits/main)

Cuenta regresiva y saludo de Año Nuevo en 3D, en tiempo real, con **Three.js** y **GSAP**.
Sin framework y sin servidor: se compila a una carpeta estática.

## Contenido

- [Qué hace](#qué-hace)
- [Inicio rápido](#-inicio-rápido)
- [Parámetros del enlace](#-parámetros-del-enlace)
- [Arquitectura](#-arquitectura)
- [Estados de la página](#-estados-de-la-página)
- [La medianoche, paso a paso](#-la-medianoche-paso-a-paso)
- [Qué pasa en cada cuadro](#-qué-pasa-en-cada-cuadro)
- [Decisiones de diseño](#-decisiones-de-diseño)
- [Rendimiento y accesibilidad](#-rendimiento-y-accesibilidad)
- [Música de fondo (opcional)](#-música-de-fondo-opcional)
- [Estado de las pruebas](#-estado-de-las-pruebas)

## Qué hace

- **Cubos del año.** Cuatro cubos 3D muestran el año. A medianoche giran en cascada y cambian los dígitos que correspondan (también en un cambio de década).
- **Cuenta regresiva** a la medianoche de **Perú (UTC-5)**, sin importar la zona horaria del equipo. En los últimos 10 segundos la cuenta crece y los cubos laten.
- **Cuenta final con guion.** En los últimos 10 segundos el número pasa, gigante, al cielo; la escena se oscurece, los orbes se cierran y giran más rápido, y el último segundo queda todo a oscuras. Los cubos empiezan a girar antes del cero para que el año caiga en su sitio justo a medianoche.
- **Festejo automático** al llegar a cero: destello, una salva ordenada (abanico, costados, corona), el **año escrito con chispas** en el cielo, confeti y campanas.
- **Bienvenida con sonido.** Al abrir, invita a «Entrar con sonido» (el navegador solo deja sonar tras un toque). Si nadie elige en 12 segundos entra sola, sin sonido. No aparece dentro de un `iframe`.
- **Sonido de la cuenta:** latido grave que se acelera desde el 5, un segundo de silencio antes del cero y un golpe profundo a medianoche.
- **Piso pulido** que refleja la escena, con sombra de contacto y la luz de los orbes.
- **Toca el cielo** (o haz clic) para lanzar un cohete a ese punto.
- **Toca un cubo** y salta dando una vuelta. Con ratón, el cursor avisa que se puede tocar.
- **Cielo vivo.** Las estrellas titilan, cada tanto cruza una estrella fugaz y la cámara se mece despacio.
- **Onda de luz** en el piso con cada latido de los últimos 10 segundos, y una grande cuando el año cae en su sitio.
- **Saludo personalizado.** El botón «Compartir» arma un enlace con destinatario, remitente y mensaje, y lo envía por WhatsApp.
- **Sonido opcional**, sintetizado con Web Audio (sin archivos), más una canción de fondo si se instala.
- **Pantalla completa** para proyectarlo: la pantalla no se apaga y los botones se esconden solos.

De enero a noviembre el año ya llegó: la página abre directo en el festejo.

## 🚀 Inicio rápido

```bash
git clone https://github.com/phpeitor/happy-new-year.git
cd happy-new-year
npm install
npm run dev      # desarrollo, en http://localhost:3020
npm run build    # genera dist/, lista para publicar como carpeta estática
```

Requiere Node 20.19 o superior (o 22.12 en adelante). `dist/` usa rutas relativas, así que funciona en cualquier subcarpeta o dentro de un `iframe`.

| Tecla | Acción |
|---|---|
| `Espacio` | Ver adelanto / volver a la cuenta / repetir |
| `M` | Sonido |
| `F` | Pantalla completa |

## 🔗 Parámetros del enlace

| Parámetro | Ejemplo | Efecto |
|---|---|---|
| `demo` | `?demo=10` | La medianoche llega en 10 segundos (para probar) |
| `anio` | `?anio=2030` | Fuerza el año que se celebra (sirve para ver el cambio de década) |
| `para` | `?para=Ana` | Destinatario del saludo (máximo 40 caracteres) |
| `de` | `?de=Luis` | Remitente del saludo (máximo 40 caracteres) |
| `msg` | `?msg=Un abrazo` | Mensaje que aparece bajo el título al llegar el año (máximo 90) |

Los textos del enlace se escriben como texto plano, nunca como HTML.

## 🧱 Arquitectura

Un módulo por responsabilidad. `main.js` es el único que toca el DOM; `escena.js` es el único que conoce Three.js. Se comunican por una interfaz pequeña (`mostrar`, `girarA`, `numero`, `festejo`, `lanzarEn`, `tocarCubo`, `encuadre`).

```mermaid
flowchart TD
    HTML["index.html<br/>cuenta, título, botones, diálogo"] --> MAIN

    subgraph APP["Aplicación · src/"]
        MAIN["main.js<br/>estados, cuenta, teclado, compartir"]
        TIEMPO["tiempo.js<br/>año y medianoche de Perú"]
        ESCENA["escena.js<br/>cámara, luces, cielo, piso, resplandor"]
        CUBOS["cubos.js<br/>cubos del año y su giro"]
        FUEGOS["fuegos.js<br/>partículas reutilizadas"]
        CONFETI["confeti.js<br/>malla instanciada"]
        SONIDO["sonido.js<br/>efectos sintetizados y música"]
    end

    MAIN --> TIEMPO
    MAIN --> ESCENA
    MAIN --> SONIDO
    ESCENA --> CUBOS
    ESCENA --> FUEGOS
    ESCENA --> CONFETI
    FUEGOS -. "avisa cada lanzamiento y estallido" .-> SONIDO

    subgraph LIBS["Bibliotecas y APIs del navegador"]
        THREE["Three.js"]
        GSAP["GSAP"]
        AUDIO["Web Audio API"]
    end

    ESCENA --> THREE
    CUBOS --> THREE
    FUEGOS --> THREE
    CONFETI --> THREE
    MAIN --> GSAP
    ESCENA --> GSAP
    CUBOS --> GSAP
    SONIDO --> AUDIO
```

| Archivo | Responsabilidad |
|---|---|
| `src/main.js` | Estados de la página, cuenta regresiva, teclado, reposo y diálogo de compartir |
| `src/tiempo.js` | Qué año se celebra y cuándo es la medianoche de Perú |
| `src/escena.js` | Escena Three.js: cámara, luces, cielo, piso pulido, orbes, resplandor y bucle de dibujo |
| `src/cubos.js` | Cubos del año y su giro con GSAP |
| `src/fuegos.js` | Fuegos artificiales: un solo `Points` con 12 000 partículas reutilizadas |
| `src/confeti.js` | Confeti: una `InstancedMesh` |
| `src/sonido.js` | Efectos sintetizados con Web Audio y música de fondo opcional |
| `src/style.css` | Interfaz: cuenta en fichas, botones, diálogo y pantalla de carga |

## 🔁 Estados de la página

```mermaid
stateDiagram-v2
    state "Últimos 10 segundos" as UltimosDiez
    [*] --> Cargando
    Cargando --> Entrada: fuente y escena listas
    Entrada --> Cuenta: el año aún no llega
    Entrada --> Festejo: el año ya llegó

    Cuenta --> Adelanto: clic en Ver adelanto
    Adelanto --> Cuenta: clic en Volver a la cuenta
    Cuenta --> UltimosDiez: faltan 10 segundos
    UltimosDiez --> Festejo: llega la medianoche
    Adelanto --> Festejo: llega la medianoche

    Festejo --> Reposo: 4,5 s sin actividad
    Reposo --> Festejo: mouse, toque o tecla
    Festejo --> Festejo: clic en Repetir

    note right of UltimosDiez
        La cuenta crece, los cubos laten
        y suena un pitido por segundo
    end note
    note right of Reposo
        Se esconden los botones y el cursor
    end note
```

## 🎆 La medianoche, paso a paso

```mermaid
sequenceDiagram
    autonumber
    participant R as Reloj (cada 200 ms)
    participant M as main.js
    participant E as escena.js
    participant C as cubos.js
    participant F as fuegos.js
    participant S as sonido.js

    R->>M: el tiempo restante llegó a cero
    M->>M: oculta la cuenta y recalcula el encuadre
    M->>E: girarA(año nuevo)
    E->>C: giro en cascada con GSAP
    Note over C: solo dan el cuarto de vuelta extra<br/>los cubos cuyo dígito cambia
    C-->>E: el último cubo llegó
    E-->>M: promesa cumplida
    M->>S: campanada()
    M->>E: festejo(encendido)
    E->>F: salva inicial y ritmo alto
    loop cada cohete
        F-->>E: estallido: destello de luz sobre los cubos
        F-->>S: estallido(lado): sonido con paneo
    end
    Note over E,F: a los 28 s el ritmo baja,<br/>para no cansar ni gastar batería
```

## 🖼️ Qué pasa en cada cuadro

```mermaid
flowchart LR
    A["requestAnimationFrame"] --> B["Mover orbes<br/>y pasar su posición al piso"]
    B --> C["Actualizar partículas<br/>de fuegos y confeti"]
    C --> D{"¿Calidad alta?"}
    D -- "sí" --> E["Reflector:<br/>dibuja la escena invertida"]
    E --> F["RenderPass"]
    F --> G["UnrealBloomPass<br/>(resplandor)"]
    G --> H["OutputPass<br/>(tono y color)"]
    D -- "no" --> I["Dibujo directo,<br/>sin piso ni resplandor"]
    H --> J["Pantalla"]
    I --> J
```

La calidad se decide sola: se miden 90 cuadros tras el arranque y, si el promedio baja de 28 por segundo, se apagan el resplandor y el piso, la resolución baja a 1× y los fuegos y el confeti usan la mitad de partículas.

## 🧭 Decisiones de diseño

| Decisión | Por qué |
|---|---|
| Medianoche fija en UTC-5 | Todos ven el cambio de año en el mismo instante, aunque el equipo tenga configurada otra zona horaria |
| Cuenta en HTML y escena en WebGL | El texto queda nítido, accesible para lectores de pantalla y funciona aunque no haya WebGL |
| Un solo `Points` para todos los fuegos | Una sola llamada de dibujo. Las partículas se reutilizan en anillo: no se crea ni destruye nada por cuadro |
| Dígitos en planos aparte del cubo | La orientación de cada cara es determinista; no depende de las coordenadas de textura de la geometría redondeada |
| Piso con *shader* propio sobre `Reflector` | Un espejo perfecto se ve falso. Se añade efecto Fresnel, difuminado por *mipmaps*, luz de los orbes y sombra de contacto |
| `setViewOffset` para el encuadre | Centra los cubos en el espacio que dejan la cuenta y el pie sin mover la cámara ni deformar la perspectiva |
| Sonido sintetizado | Cero archivos que descargar, y el navegador solo deja sonar tras un clic, así que empieza apagado |
| Música detectada al compilar | La página no pregunta por el mp3 al abrirse: sin archivo no hay pedido ni error 404 |
| Sin framework | La interfaz son una cuenta, un título y un diálogo; no justifica la dependencia |

## ⚡ Rendimiento y accesibilidad

- El bucle de dibujo se detiene cuando la pestaña no está visible.
- Incrustada en un `iframe`, se calla sola cuando queda oculta (lo detecta con `IntersectionObserver`; el sitio contenedor también puede avisar con `postMessage({ tipo: "hny:visible", visible: false })`).
- La resolución se limita a 2× aunque la pantalla tenga más densidad.
- El mp3 de la música solo se descarga cuando alguien enciende el sonido.
- Con **«reducir movimiento»** activado no hay animación continua: los cubos cambian de año sin girar y no hay fuegos.
- **Sin WebGL**, el año se muestra como texto y la cuenta sigue funcionando.
- Los botones miden 44 px, tienen foco visible y nombre para lectores de pantalla; la llegada del año se anuncia en una región `aria-live`.

## 🎵 Música de fondo (opcional)

Si existe `public/musica/ano-nuevo.mp3` **al compilar**, suena en bucle cuando la persona activa el sonido, y el botón late para invitar a encenderla.

El archivo **no está en el repo** (`.gitignore`): es una grabación con derechos de autor y cada instalación copia la suya. Sin el archivo, la página funciona igual, solo con los efectos sintetizados.

## 🧪 Estado de las pruebas

No hay pruebas automáticas en el repo. Cada cambio se verificó a mano con Chromium sin pantalla (Playwright), a 1366×768 y 390×844, revisando capturas y la consola:

| Probado | Sin probar |
|---|---|
| Cuenta, adelanto, llegada y repetir | Celular físico |
| Cambio de década (`?anio=2030`) | Safari y Firefox |
| Saludo, diálogo de compartir y enlace generado | Fluidez real (el navegador de prueba dibuja por software) |
| Toque en el cielo, teclado y reposo | Cómo se oye el sonido (el navegador de prueba no tiene salida de audio) |
| «Reducir movimiento» y modo de calidad baja | Pantalla completa y vibración |

---

[![Video](https://img.youtube.com/vi/ZF8EM4pk9QM/0.jpg)](https://www.youtube.com/watch?v=ZF8EM4pk9QM)  
[![Ver demo de la primera versión (CSS 3D) en YouTube](https://img.shields.io/badge/YouTube-Ver%20demo%20de%20la%20primera%20versi%C3%B3n%20%28CSS%203D%29-FF0000?style=for-the-badge&logo=youtube&logoColor=white)](https://www.youtube.com/watch?v=ZF8EM4pk9QM)
