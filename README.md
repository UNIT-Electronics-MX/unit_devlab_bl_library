# DevLab_BL Library

Connect your ESP32 to the DevLab_BL app and control it with a simple interface. This library provides an easy way to set up Bluetooth Low Energy (BLE) communication between your ESP32 and the DevLab_BL mobile app, allowing you to send commands and receive data seamlessly.

## Qué sketch cargar en Kubi

Carga [**kubiAdvanceAcc**](examples/kubiAdvanceAcc/kubiAdvanceAcc.ino) en tu Pulsar ESP32-H2 o ESP32-C6 para usar el [controlador web de Kubi](https://unit-electronics-mx.github.io/unit_devlab_bl_library/). En Arduino IDE aparece en **Archivo → Ejemplos → DevLab_BL → kubiAdvanceAcc**.

Incluye emociones, mensajes, clima, Pomodoro y reloj en la OLED SSD1306. El BMI270 habilita **Auto IMU**. Si falta el DS3231, el reloj interno del ESP32 recibe la hora del navegador por Bluetooth.

Para jugar, carga el sketch actualizado una vez, conecta Kubi a la web y abre **Juegos**. El [motor de juegos](src/KubiGames.h) forma parte de la biblioteca `DevLab_BL` y Arduino lo compila desde `src/`.

Usa **Cargar** para abrir un juego en la OLED. El acelerómetro BMI270 de Kubi se activa automáticamente al jugar. No hace falta activar **Auto IMU**. Mantén a Kubi quieto al cargar o reiniciar y espera a que la web muestre **Acelerómetro de Kubi activo**.

- **Ruta de luz**. Pulsa **Iniciar** para avanzar a la derecha. Inclina a Kubi unos 20° hacia donde quieras girar y mantén la dirección un instante. También puedes usar las flechas.
- **Vuelo de Kubi**. Inclina a Kubi unos 25° para subir o pulsa **Elevar**. Vuelve al centro antes de cada impulso.
- **Salto lunar**. Pulsa **Iniciar** y espera a que aparezca **SALTA** en la pantalla. Inclina a Kubi unos 12° o pulsa **Saltar**. Vuelve al centro para preparar el próximo salto.
- **Oráculo de Kubi**. Piensa en una pregunta de sí o no, por ejemplo «¿Hoy será mi día de suerte?». Pulsa **Consultar** o sacude suavemente a Kubi. El juego elige una respuesta al azar. Puedes repetir con otra pregunta.

Si aparece **Acelerómetro sin lectura**, envía `imu` desde el monitor serie a 115200 baudios con salto de línea para comprobar el BMI270. También puedes jugar con los botones del navegador. En computadora, usa las flechas para Ruta de luz y Espacio o ↑ para los demás juegos.

| Carpeta | Ejemplo | Función |
| --- | --- | --- |
| Tests | [basicConnect](examples/Tests/basicConnect) | Comprueba la conexión BLE con eco de comandos y mensajes periódicos. |
| Tests | [BasicRead](examples/Tests/BasicRead) | Recibe los comandos `hello`, `status` y `time` y envía una respuesta. |
| Tests | [basicEyes](examples/Tests/basicEyes) | Dibuja expresiones en la OLED sin iniciar Bluetooth. |
| Demos | [basicTX](examples/Demos/basicTX) | Muestra expresiones y texto recibido por Bluetooth. |
| Demos | [Spaceship](examples/Demos/Spaceship) | Controla un juego de nave en la OLED con el BMI270 de la Pulsar C6. |
| Variants | [kubiAdvance](examples/Variants/kubiAdvance) | Conserva la versión anterior con reloj DS3231 y sin Auto IMU. |
| Variants | [KubiC6WiFiBMI](examples/Variants/KubiC6WiFiBMI) | Sirve su propia página por Wi-Fi desde una Pulsar C6. Usa U8g2 y una OLED SH1106. |

## Kubi web controller

The React source lives in `app/`. GitHub Pages publishes the generated `docs/` directory from `main`. To update the published files, use Node.js 26 and run the following commands from the repository root. Commit the changes in `app/` and `docs/` together.

```sh
npm --prefix app ci
npm --prefix app run build:docs
```

The controller links to the original interface at `clasica.html`.

## Publicar una versión

1. Actualiza el mismo número de versión en `library.properties`, `app/package.json` y `app/package-lock.json`.
2. Ejecuta `npm --prefix app ci`, `npm --prefix app run build` y `npm --prefix app run test:update`. La prueba abre dos versiones en Chrome y comprueba el aviso, la activación sin conexión y la continuidad de otra pestaña que sigue abierta. Si Chrome está en otra ruta, indica su ejecutable con `CHROME_PATH`.
3. Ejecuta `npm --prefix app run build:docs`. Integra el código de `app/` y los archivos generados de `docs/` juntos en `main`.
4. Confirma en [Actions](https://github.com/UNIT-Electronics-MX/unit_devlab_bl_library/actions) que la verificación y el despliegue de Pages terminaron correctamente.
5. Crea un tag anotado sobre el commit publicado en `main` y súbelo a GitHub. Por ejemplo, para la versión `1.2.1`:

   ```sh
   git fetch origin main
   git tag -a v1.2.1 FETCH_HEAD -m "Release 1.2.1"
   git push origin v1.2.1
   ```

GitHub Pages publica desde `main/docs`. Arduino Library Manager recoge las versiones etiquetadas de la librería.

## Eyes-only display

`DevLabEyes` can draw Kubi's eyes on an Adafruit SSD1306 display without starting BLE. Its default mode still draws the complete face. Call `setEyesOnly(true)` to hide the mouth, sleep symbols, and other non-eye details while keeping the selected eye expression:

```cpp
#include <Wire.h>
#include <Adafruit_SSD1306.h>
#include <DevLabEyes.h>

Adafruit_SSD1306 oled(128, 64, &Wire, -1);
DevLabEyes eyes(oled);

void setup() {
  Wire.begin();
  if (!oled.begin(SSD1306_SWITCHCAPVCC, 0x3C)) return;
  eyes.setEyesOnly(true);
  eyes.setEmotion(DevLabEyes::HAPPY);
  eyes.draw();
}

void loop() {}
```

Use `setEyesOnly(false)` to restore complete faces. The codec library's Pomodoro player uses the eyes-only mode; it does not call `DevLabBL.begin()`.

