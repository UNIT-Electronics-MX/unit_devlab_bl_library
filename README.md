# DevLab_BL Library

Connect your ESP32 to the DevLab_BL app and control it with a simple interface. This library provides an easy way to set up Bluetooth Low Energy (BLE) communication between your ESP32 and the DevLab_BL mobile app, allowing you to send commands and receive data seamlessly.

## Qué sketch cargar en Kubi

Carga [**kubiAdvanceAcc**](examples/kubiAdvanceAcc/kubiAdvanceAcc.ino) en tu Pulsar ESP32-H2 o ESP32-C6 para usar el [controlador web de Kubi](https://unit-electronics-mx.github.io/unit_devlab_bl_library/). La [guía de Kubi](https://unit-electronics-mx.github.io/unit_kubi_getting_started_web/#kubi/armado/10) explica el armado. En Arduino IDE aparece en **Archivo → Ejemplos → DevLab_BL → kubiAdvanceAcc**.

Incluye emociones, mensajes, clima, Pomodoro y reloj en la OLED SSD1306. El BMI270 habilita **Auto IMU**. Si falta el DS3231, el reloj interno del ESP32 recibe la hora del navegador por Bluetooth.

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

The controller checks Web Bluetooth when it opens and tells the user what to change. It needs HTTPS and Chrome or Edge on Windows, macOS, ChromeOS or Android. On Linux, enable `chrome://flags/#enable-web-bluetooth`. Brave also needs `brave://flags/#brave-web-bluetooth-api` on every system. Browsers on iPhone and iPad, Firefox and Safari have no Web Bluetooth.

The controller links to the original interface at `clasica.html`.

## Publicar una versión

1. Actualiza el mismo número de versión en `library.properties`, `app/package.json` y `app/package-lock.json`.
2. Ejecuta `npm --prefix app ci` y `npm --prefix app run build:docs`. Integra el código de `app/` y los archivos generados de `docs/` juntos en `main`.
3. Confirma en [Actions](https://github.com/UNIT-Electronics-MX/unit_devlab_bl_library/actions) que la verificación y el despliegue de Pages terminaron correctamente.
4. Crea un tag anotado sobre el commit publicado en `main` y súbelo a GitHub. Por ejemplo, para la versión `1.2.0`:

   ```sh
   git fetch origin main
   git tag -a v1.2.0 FETCH_HEAD -m "Release 1.2.0"
   git push origin v1.2.0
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

