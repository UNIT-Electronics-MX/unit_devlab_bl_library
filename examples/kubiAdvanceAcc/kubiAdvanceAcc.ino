// Main Kubi sketch for the Web Bluetooth controller.
// Runs on Pulsar ESP32-H2 or ESP32-C6 with an SSD1306 OLED.
// The BMI270 enables Auto IMU and motion controls for games. The DS3231 is optional.
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <DevLabEyes.h>
#include <DevLab_BL.h>
#include <KubiGames.h>
#include <RTClib.h>
#include <SparkFun_BMI270_Arduino_Library.h>
#include <atomic>
#include <esp_sleep.h>
#include <freertos/FreeRTOS.h>
#include <freertos/queue.h>
#include <math.h>
#include <new>
#include <sys/time.h>

static const int WIDTH = 128;
static const int HEIGHT = 64;
static const int OLED_RESET = -1;
static const uint8_t OLED_ADDR = 0x3C;

// Auto-detect I2C pins based on chip type
#if defined(CONFIG_IDF_TARGET_ESP32C6) || defined(ARDUINO_ESP32C6_DEV)
  static const int I2C_SDA_PIN = 6;
  static const int I2C_SCL_PIN = 7;
  #define CHIP_NAME "ESP32-C6"
#elif defined(CONFIG_IDF_TARGET_ESP32H2) || defined(ARDUINO_ESP32H2_DEV)
  static const int I2C_SDA_PIN = 12;
  static const int I2C_SCL_PIN = 22;
  #define CHIP_NAME "ESP32-H2"
#else
  // Default pins for other ESP32 variants
  static const int I2C_SDA_PIN = 21;
  static const int I2C_SCL_PIN = 22;
  #define CHIP_NAME "ESP32"
#endif

static const uint8_t IMU_ADDR_PRIMARY = BMI2_I2C_PRIM_ADDR; // 0x68
static const uint8_t IMU_ADDR_SECONDARY = BMI2_I2C_SEC_ADDR; // 0x69
const unsigned long IMU_READ_MS = 20;
const unsigned long IMU_SLEEP_READ_MS = 250;
const unsigned long DISPLAY_SLEEP_MS = 5UL * 60UL * 1000UL;
const uint64_t LIGHT_SLEEP_US = 250000ULL;
const float IMU_WAKE_DELTA_G = 0.04;
const float IMU_WAKE_GYRO_DPS = 20.0;

// OLED
Adafruit_SSD1306 oled(WIDTH, HEIGHT, &Wire, OLED_RESET);
DevLabEyes eyes(oled);
RTC_DS3231 rtc;
BMI270 imu;
KubiGames games;
bool gameNeedsDraw = false;

struct BleInput {
  String* text;
  bool message;
};
constexpr size_t BLE_INPUT_CAPACITY = 12;
StaticQueue_t bleQueueState;
uint8_t bleQueueStorage[BLE_INPUT_CAPACITY * sizeof(BleInput)];
QueueHandle_t bleInputQueue = nullptr;

bool rtcAvailable = false;
std::atomic<bool> clockSynced{false};
unsigned long lastRtcSyncRequest = 0;
const unsigned long RTC_SYNC_REQUEST_MS = 5000;

bool imuAvailable = false;
uint8_t imuAddress = 0;
float accelX = 0.0;
float accelY = 0.0;
float accelZ = 0.0;
float gyroX = 0.0;
float gyroY = 0.0;
float gyroZ = 0.0;
unsigned long lastImuRead = 0;
bool imuSampleReady = false;
int8_t lastImuError = BMI2_OK;
bool imuMotionDetected = false;
float lastAccelX = 0.0;
float lastAccelY = 0.0;
float lastAccelZ = 0.0;
bool motionAutoEnabled = false;
unsigned long lastMotionEmotionUpdate = 0;
const unsigned long MOTION_EMOTION_MS = 350;

bool displaySleeping = false;
unsigned long lastDisplayActivity = 0;

String currentEmotion = "happy";
String currentMarch = "stop";
int marchStep = 0;
const unsigned long MARCH_MS = 220;

enum DisplayMode {
  DISPLAY_EYES,
  DISPLAY_MESSAGE,
  DISPLAY_WEATHER,
  DISPLAY_POMODORO,
  DISPLAY_DATETIME,
  DISPLAY_IMU,
  DISPLAY_GAME
};

DisplayMode activeDisplay = DISPLAY_EYES;
unsigned long displayStartTime = 0;
unsigned long displayDuration = 0;
String weatherPayload = "";
String pomodoroPayload = "";

// Pomodoro timer runs on the ESP32; the web page only sends controls.
bool pomodoroRunning = false;
bool pomodoroSessionActive = false;
bool pomodoroWorkMode = true;
unsigned long pomodoroWorkSeconds = 25UL * 60UL;
unsigned long pomodoroBreakSeconds = 5UL * 60UL;
unsigned long pomodoroRemainingSeconds = 25UL * 60UL;
unsigned long lastPomodoroTick = 0;
unsigned long lastPomodoroNotify = 0;
unsigned long nextPomodoroDisplay = 0;
const unsigned long POMODORO_DISPLAY_MS = 5000;
const unsigned long POMODORO_REMINDER_MS = 30000;
const unsigned long POMODORO_NOTIFY_MS = 1000;

// Message display
String receivedMessage = "";
bool showingMessage = false;
unsigned long messageStartTime = 0;
unsigned long messageDisplayTime = 5000;  // Dynamic display time
int messageScrollOffset = 0;
unsigned long lastScrollTime = 0;
const unsigned long SCROLL_DELAY = 4000;  // Wait 4s before scrolling
const unsigned long SCROLL_SPEED = 800;   // Scroll every 800ms (slower for reading)


void showEmotion() {
  eyes.draw();
}

void wakeDisplay() {
  if (!displaySleeping) {
    return;
  }

  oled.ssd1306_command(SSD1306_DISPLAYON);
  displaySleeping = false;
  Serial.println("OLED awake");
}

void registerDisplayActivity() {
  lastDisplayActivity = millis();
  wakeDisplay();
}

bool canSleepCurrentDisplay() {
  return activeDisplay == DISPLAY_EYES ||
         activeDisplay == DISPLAY_MESSAGE ||
         activeDisplay == DISPLAY_WEATHER;
}

void sleepDisplayIfInactive() {
  if (displaySleeping || !canSleepCurrentDisplay() || millis() - lastDisplayActivity < DISPLAY_SLEEP_MS) {
    return;
  }

  oled.ssd1306_command(SSD1306_DISPLAYOFF);
  displaySleeping = true;
  Serial.println("OLED sleeping, waiting for IMU movement or command");
}

void handleDisplaySleep() {
  if (imuMotionDetected) {
    imuMotionDetected = false;
    registerDisplayActivity();
  }

  sleepDisplayIfInactive();
}

void enterIdleLowPower() {
  esp_sleep_enable_timer_wakeup(LIGHT_SLEEP_US);
  esp_light_sleep_start();
}

void notifyMotionAutoState() {
  DevLabBL.send(String("motion:auto:") + (motionAutoEnabled ? "on" : "off"));
}

const char* setMotionAuto(bool enabled) {
  if (enabled && !imuSampleReady) {
    return imuAddress != 0 ? "imu_read_failed" : "imu_unavailable";
  }

  motionAutoEnabled = enabled;

  if (motionAutoEnabled) {
    showingMessage = false;
    activeDisplay = DISPLAY_EYES;
    lastMotionEmotionUpdate = millis() - MOTION_EMOTION_MS;
    Serial.println("Motion auto mode: on");
  } else {
    Serial.println("Motion auto mode: off");
  }

  notifyMotionAutoState();
  return enabled ? "motion_auto_on" : "motion_auto_off";
}

String twoDigits(int value) {
  if (value < 10) {
    return "0" + String(value);
  }
  return String(value);
}

String dayNameEs(uint8_t dayOfTheWeek) {
  static const char* names[] = {
    "domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"
  };
  if (dayOfTheWeek > 6) {
    return "";
  }
  return String(names[dayOfTheWeek]);
}

DateTime clockNow() {
  if (rtcAvailable) {
    return rtc.now();
  }

  struct timeval now;
  gettimeofday(&now, nullptr);
  return DateTime(static_cast<uint32_t>(now.tv_sec));
}

int parseClockField(const String& data, int start, int end) {
  if (end <= start || end - start > 4) {
    return -1;
  }
  for (int i = start; i < end; ++i) {
    if (data[i] < '0' || data[i] > '9') {
      return -1;
    }
  }
  return data.substring(start, end).toInt();
}

bool parseDateTimePayload(const String& data, DateTime& outDateTime) {
  int idx1 = data.indexOf('|');
  int idx2 = data.indexOf('|', idx1 + 1);
  int idx3 = data.indexOf('|', idx2 + 1);
  int idx4 = data.indexOf('|', idx3 + 1);
  int idx5 = data.indexOf('|', idx4 + 1);

  if (idx1 == -1 || idx2 == -1 || idx3 == -1 || idx4 == -1 || idx5 == -1 ||
      data.indexOf('|', idx5 + 1) != -1) {
    return false;
  }

  int hours = parseClockField(data, 0, idx1);
  int minutes = parseClockField(data, idx1 + 1, idx2);
  int day = parseClockField(data, idx2 + 1, idx3);
  int month = parseClockField(data, idx3 + 1, idx4);
  int year = parseClockField(data, idx4 + 1, idx5);

  if (year < 2024 || year > 2099 || month < 1 || month > 12 || day < 1 || day > 31 ||
      hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return false;
  }

  outDateTime = DateTime(year, month, day, hours, minutes, 0);
  return outDateTime.isValid();
}

bool adjustClock(const DateTime& syncedTime) {
  if (rtcAvailable) {
    rtc.adjust(syncedTime);
  } else {
    // The sender provides local wall time. Encode and decode it with DateTime
    // so the internal clock keeps the same calendar values without a TZ offset.
    const struct timeval now = {static_cast<time_t>(syncedTime.unixtime()), 0};
    if (settimeofday(&now, nullptr) != 0) {
      return false;
    }
  }

  clockSynced = true;
  Serial.print(rtcAvailable ? "DS3231 synchronized: " : "ESP32 clock synchronized: ");
  Serial.print(syncedTime.year());
  Serial.print("-");
  Serial.print(twoDigits(syncedTime.month()));
  Serial.print("-");
  Serial.print(twoDigits(syncedTime.day()));
  Serial.print(" ");
  Serial.print(twoDigits(syncedTime.hour()));
  Serial.print(":");
  Serial.println(twoDigits(syncedTime.minute()));
  return true;
}

void requestRtcSyncIfNeeded() {
  if (clockSynced || !DevLabBL.isConnected()) {
    return;
  }

  unsigned long now = millis();
  if (now - lastRtcSyncRequest >= RTC_SYNC_REQUEST_MS) {
    lastRtcSyncRequest = now;
    DevLabBL.send("rtc:sync_needed");
  }
}

uint8_t detectImuAddress() {
  const uint8_t addresses[] = {IMU_ADDR_SECONDARY, IMU_ADDR_PRIMARY};
  for (uint8_t address : addresses) {
    Wire.beginTransmission(address);
    Wire.write(BMI2_CHIP_ID_ADDR);
    if (Wire.endTransmission(false) == 0 &&
        Wire.requestFrom(address, size_t{1}) == 1 && Wire.read() == BMI270_CHIP_ID) {
      return address;
    }
  }
  return 0;
}

void printImuData() {
  Serial.print("Acceleration in g's\t");
  Serial.print("X: ");
  Serial.print(accelX, 3);
  Serial.print("\tY: ");
  Serial.print(accelY, 3);
  Serial.print("\tZ: ");
  Serial.print(accelZ, 3);
  Serial.print("\tRotation in deg/sec\t");
  Serial.print("X: ");
  Serial.print(gyroX, 3);
  Serial.print("\tY: ");
  Serial.print(gyroY, 3);
  Serial.print("\tZ: ");
  Serial.println(gyroZ, 3);
}

bool updateImuData() {
  unsigned long readInterval = displaySleeping ? IMU_SLEEP_READ_MS : IMU_READ_MS;
  if (!imuAvailable || millis() - lastImuRead < readInterval) {
    return false;
  }

  lastImuRead = millis();
  const int8_t status = imu.getSensorData();
  if (status != BMI2_OK) {
    if (status != lastImuError) {
      Serial.printf("BMI270 read failed (%d)\n", status);
    }
    lastImuError = status;
    imuSampleReady = false;
    return false;
  }
  lastImuError = BMI2_OK;

  float nextAccelX = imu.data.accelX;
  float nextAccelY = imu.data.accelY;
  float nextAccelZ = imu.data.accelZ;
  float nextGyroX = imu.data.gyroX;
  float nextGyroY = imu.data.gyroY;
  float nextGyroZ = imu.data.gyroZ;

  if (imuSampleReady) {
    float accelDelta = sqrt(((nextAccelX - lastAccelX) * (nextAccelX - lastAccelX)) +
                            ((nextAccelY - lastAccelY) * (nextAccelY - lastAccelY)) +
                            ((nextAccelZ - lastAccelZ) * (nextAccelZ - lastAccelZ)));
    if (accelDelta > IMU_WAKE_DELTA_G ||
        fabs(nextGyroX) > IMU_WAKE_GYRO_DPS ||
        fabs(nextGyroY) > IMU_WAKE_GYRO_DPS ||
        fabs(nextGyroZ) > IMU_WAKE_GYRO_DPS) {
      imuMotionDetected = true;
    }
  } else {
    imuSampleReady = true;
  }

  lastAccelX = nextAccelX;
  lastAccelY = nextAccelY;
  lastAccelZ = nextAccelZ;

  accelX = nextAccelX;
  accelY = nextAccelY;
  accelZ = nextAccelZ;
  gyroX = nextGyroX;
  gyroY = nextGyroY;
  gyroZ = nextGyroZ;
  return true;
}

DevLabEyes::Emotion emotionFromMotion() {
  float absGyroX = fabs(gyroX);
  float absGyroY = fabs(gyroY);
  float absGyroZ = fabs(gyroZ);
  float accelMagnitude = sqrt((accelX * accelX) + (accelY * accelY) + (accelZ * accelZ));
  float motionDelta = fabs(accelMagnitude - 1.0);

  // Strong shake makes Kubi sick.
  if (motionDelta > 0.95 || absGyroX > 380.0 || absGyroY > 380.0 || absGyroZ > 380.0) {
    return DevLabEyes::VOMIT;
  }

  // Moderate movement/shake makes Kubi surprised.
  if (motionDelta > 0.45 || absGyroX > 200.0 || absGyroY > 200.0 || absGyroZ > 200.0) {
    return DevLabEyes::SURPRISED;
  }

  // In this board position, X ~= +1g means Kubi is upside down/head-down.
  if (accelX > 0.75) {
    return DevLabEyes::VOMIT;
  }
  if (accelX < -0.75) {
    return DevLabEyes::WINK;
  }
  if (accelY > 0.45) {
    return DevLabEyes::WINK;
  }
  if (accelY < -0.45) {
    return DevLabEyes::ANGRY;
  }
  if (accelZ < -0.45) {
    return DevLabEyes::SLEEPY;
  }
  if (accelZ > 0.45) {
    return DevLabEyes::HAPPY;
  }

  return DevLabEyes::HAPPY;
}

void updateMotionAuto() {
  if (!motionAutoEnabled || !imuSampleReady || activeDisplay == DISPLAY_IMU || activeDisplay == DISPLAY_GAME ||
      millis() - lastMotionEmotionUpdate < MOTION_EMOTION_MS) {
    return;
  }

  DevLabEyes::Emotion nextEmotion = emotionFromMotion();
  if (nextEmotion != eyes.getEmotion()) {
    lastMotionEmotionUpdate = millis();
    eyes.setEmotion(nextEmotion);
    currentEmotion = DevLabEyes::emotionName(nextEmotion);
    if (activeDisplay != DISPLAY_POMODORO && activeDisplay != DISPLAY_DATETIME) {
      activeDisplay = DISPLAY_EYES;
    }
    Serial.print("Motion emotion: ");
    Serial.println(currentEmotion);
    DevLabBL.send("motion:emotion:" + currentEmotion);
  }
}

void showImu() {
  oled.clearDisplay();

  oled.fillRect(0, 0, WIDTH, 14, SSD1306_WHITE);
  oled.setTextColor(SSD1306_BLACK);
  oled.setTextSize(1);
  oled.setCursor(4, 3);
  oled.print("BMI270");

  oled.setTextColor(SSD1306_WHITE);
  oled.setTextSize(1);

  if (!imuSampleReady) {
    oled.setCursor(4, 26);
    oled.print(imuAddress != 0 ? "IMU sin lectura" : "IMU no detectado");
    oled.display();
    return;
  }

  oled.setCursor(4, 18);
  oled.print("ACC g");
  oled.setCursor(4, 28);
  oled.print("X:");
  oled.print(accelX, 2);
  oled.print(" Y:");
  oled.print(accelY, 2);
  oled.setCursor(4, 38);
  oled.print("Z:");
  oled.print(accelZ, 2);

  oled.setCursor(4, 50);
  oled.print("GYR Z:");
  oled.print(gyroZ, 1);
  oled.print(" d/s");

  oled.display();
}

void showMessage(const String& message) {
  oled.clearDisplay();
  
  // Draw message frame/header with icon
  oled.drawRect(0, 0, WIDTH, HEIGHT, SSD1306_WHITE);
  oled.fillRect(0, 0, WIDTH, 12, SSD1306_WHITE);
  
  // Draw speaker/message icon
  oled.fillTriangle(3, 3, 3, 9, 8, 6, SSD1306_BLACK);
  oled.drawRect(7, 4, 3, 4, SSD1306_BLACK);
  
  // Header text
  oled.setTextColor(SSD1306_BLACK);
  oled.setTextSize(1);
  oled.setCursor(14, 2);
  oled.print("MENSAJE");
  
  // Draw separator line
  oled.drawLine(0, 12, WIDTH, 12, SSD1306_WHITE);
  
  // Content area
  oled.setTextColor(SSD1306_WHITE);
  oled.setTextSize(1);
  
  const int MAX_CHARS_PER_LINE = 19;  // Characters that fit (with padding)
  const int LINE_HEIGHT = 10;          // More spacing between lines
  const int START_Y = 16;              // Start below header and separator
  const int MAX_LINES = 5;             // Maximum lines that fit
  
  // Build array of lines
  String lines[20];  // Support up to 20 lines
  int totalLines = 0;
  String currentWord = "";
  String currentLine = "";
  
  for (unsigned int i = 0; i <= message.length(); i++) {
    char c = (i < message.length()) ? message.charAt(i) : ' ';  // Add space at end to flush last word
    
    // Check for word boundaries and line breaks
    if (c == ' ' || c == '\n' || c == ',' || c == '.' || c == '!' || c == '?' || i == message.length()) {
      // Add punctuation to word
      if ((c == ',' || c == '.' || c == '!' || c == '?') && currentWord.length() > 0) {
        currentWord += c;
      }
      
      // Try to add word to current line
      if (currentWord.length() > 0) {
        String testLine = currentLine;
        if (testLine.length() > 0) testLine += " ";
        testLine += currentWord;
        
        // Check if word fits on current line
        if (testLine.length() <= MAX_CHARS_PER_LINE && c != '\n') {
          currentLine = testLine;
        } else {
          // Save current line
          if (currentLine.length() > 0 && totalLines < 20) {
            lines[totalLines++] = currentLine;
          }
          
          // Start new line with current word
          currentLine = currentWord;
          if (c == '\n') {
            // Force line break
            if (totalLines < 20) {
              lines[totalLines++] = currentLine;
            }
            currentLine = "";
          }
        }
        currentWord = "";
      }
    } else {
      // Build current word
      currentWord += c;
    }
  }
  
  // Save last line
  if (currentLine.length() > 0 && totalLines < 20) {
    lines[totalLines++] = currentLine;
  }
  
  // Display lines with scroll offset
  int startLine = messageScrollOffset;
  int displayedLines = 0;
  
  for (int i = startLine; i < totalLines && displayedLines < MAX_LINES; i++) {
    int y = START_Y + (displayedLines * LINE_HEIGHT);
    oled.setCursor(4, y);  // Left padding
    
    // Add quote mark on first line for emphasis
    if (i == 0 && startLine == 0) {
      oled.print("> ");
      oled.print(lines[i]);
    } else {
      oled.print("  ");
      oled.print(lines[i]);
    }
    displayedLines++;
  }
  
  // Show scroll indicator if there are more lines
  if (totalLines > MAX_LINES) {
    // Down arrow indicator
    if (startLine + MAX_LINES < totalLines) {
      oled.fillTriangle(WIDTH - 7, HEIGHT - 8, WIDTH - 4, HEIGHT - 4, WIDTH - 10, HEIGHT - 4, SSD1306_WHITE);
    }
    // Up arrow indicator  
    if (startLine > 0) {
      oled.fillTriangle(WIDTH - 7, 14, WIDTH - 4, 18, WIDTH - 10, 18, SSD1306_WHITE);
    }
    // Page indicator in header
    int currentPage = (startLine / MAX_LINES) + 1;
    int totalPages = (totalLines + MAX_LINES - 1) / MAX_LINES;
    oled.setCursor(WIDTH - 28, 2);
    oled.setTextColor(SSD1306_BLACK);
    oled.print(String(currentPage) + "/" + String(totalPages));
  }
  
  oled.display();
}

void showWeather(const String& data) {
  // Parse: temp|desc|location|humidity
  int idx1 = data.indexOf('|');
  int idx2 = data.indexOf('|', idx1 + 1);
  int idx3 = data.indexOf('|', idx2 + 1);
  
  if (idx1 == -1 || idx2 == -1 || idx3 == -1) return;
  
  String temp = data.substring(0, idx1);
  String desc = data.substring(idx1 + 1, idx2);
  String location = data.substring(idx2 + 1, idx3);
  String humidity = data.substring(idx3 + 1);
  
  oled.clearDisplay();
  
  // Header with weather icon
  oled.fillRect(0, 0, WIDTH, 14, SSD1306_WHITE);
  oled.setTextColor(SSD1306_BLACK);
  oled.setTextSize(1);
  oled.setCursor(4, 3);
  oled.print("CLIMA");
  
  // Weather icon (sun)
  oled.fillCircle(WIDTH - 10, 7, 4, SSD1306_BLACK);
  
  oled.setTextColor(SSD1306_WHITE);
  
  // Temperature (large)
  oled.setTextSize(3);
  oled.setCursor(4, 18);
  oled.print(temp);
  oled.setTextSize(1);
  oled.setCursor(oled.getCursorX() + 2, 20);
  oled.print("C");
  
  // Description
  oled.setTextSize(1);
  oled.setCursor(4, 42);
  if (desc.length() > 19) {
    oled.print(desc.substring(0, 18) + ".");
  } else {
    oled.print(desc);
  }
  
  // Location and humidity
  oled.setCursor(4, 53);
  oled.print(location.substring(0, 10));
  oled.setCursor(WIDTH - 40, 53);
  oled.print(humidity);
  oled.print("%");
  
  oled.display();
}

String buildPomodoroPayload() {
  unsigned long minutes = pomodoroRemainingSeconds / 60UL;
  unsigned long seconds = pomodoroRemainingSeconds % 60UL;
  String mode = pomodoroWorkMode ? "Trabajo" : "Descanso";
  String status = pomodoroRunning ? "Activo" : "Pausado";
  return String(minutes) + "|" + String(seconds) + "|" + mode + "|" + status;
}

void sendPomodoroStatus() {
  String mode = pomodoroWorkMode ? "work" : "break";
  String status = pomodoroRunning ? "running" : "paused";
  DevLabBL.send("pomodoro:" + String(pomodoroRemainingSeconds) + "|" + mode + "|" + status);
}

void showPomodoro(const String& data) {
  // Parse: minutes|seconds|mode|status
  int idx1 = data.indexOf('|');
  int idx2 = data.indexOf('|', idx1 + 1);
  int idx3 = data.indexOf('|', idx2 + 1);
  
  if (idx1 == -1 || idx2 == -1 || idx3 == -1) return;
  
  String minutes = data.substring(0, idx1);
  String seconds = data.substring(idx1 + 1, idx2);
  String mode = data.substring(idx2 + 1, idx3);
  String status = data.substring(idx3 + 1);
  
  oled.clearDisplay();
  
  // Header
  oled.fillRect(0, 0, WIDTH, 14, SSD1306_WHITE);
  oled.setTextColor(SSD1306_BLACK);
  oled.setTextSize(1);
  oled.setCursor(4, 3);
  oled.print("POMODORO");
  
  // Tomato icon (simple circle)
  oled.fillCircle(WIDTH - 10, 7, 4, SSD1306_BLACK);
  
  oled.setTextColor(SSD1306_WHITE);
  
  // Timer (large)
  oled.setTextSize(3);
  String timeStr = minutes;
  if (minutes.length() == 1) timeStr = "0" + minutes;
  timeStr += ":";
  if (seconds.length() == 1) timeStr += "0";
  timeStr += seconds;
  
  int timeWidth = timeStr.length() * 18; // Approximate width
  int timeX = (WIDTH - timeWidth) / 2;
  oled.setCursor(timeX, 20);
  oled.print(timeStr);
  
  // Mode and status
  oled.setTextSize(1);
  oled.setCursor(4, 46);
  oled.print("Modo: ");
  oled.print(mode);
  
  oled.setCursor(4, 56);
  oled.print(status);
  
  oled.display();
}

void showPomodoroNow() {
  nextPomodoroDisplay = millis() + POMODORO_REMINDER_MS;
  if (activeDisplay == DISPLAY_GAME) return;

  pomodoroPayload = buildPomodoroPayload();
  activeDisplay = DISPLAY_POMODORO;
  displayStartTime = millis();
  displayDuration = POMODORO_DISPLAY_MS;
  showingMessage = false;
  showPomodoro(pomodoroPayload);
}

void showClock() {
  if (!clockSynced) {
    return;
  }

  DateTime now = clockNow();

  oled.clearDisplay();

  // Header
  oled.fillRect(0, 0, WIDTH, 14, SSD1306_WHITE);
  oled.setTextColor(SSD1306_BLACK);
  oled.setTextSize(1);
  oled.setCursor(4, 3);
  oled.print(rtcAvailable ? "RTC" : "RELOJ");

  // Clock icon
  oled.drawCircle(WIDTH - 10, 7, 4, SSD1306_BLACK);
  oled.drawLine(WIDTH - 10, 7, WIDTH - 10, 4, SSD1306_BLACK);
  oled.drawLine(WIDTH - 10, 7, WIDTH - 8, 7, SSD1306_BLACK);

  oled.setTextColor(SSD1306_WHITE);

  // Time with seconds so it is visibly running.
  oled.setTextSize(2);
  String timeStr = twoDigits(now.hour()) + ":" + twoDigits(now.minute()) + ":" + twoDigits(now.second());
  int timeWidth = timeStr.length() * 12;
  int timeX = (WIDTH - timeWidth) / 2;
  oled.setCursor(timeX, 20);
  oled.print(timeStr);

  oled.setTextSize(1);
  String dateStr = twoDigits(now.day()) + "/" + twoDigits(now.month()) + "/" + String(now.year());
  int dateWidth = dateStr.length() * 6;
  oled.setCursor((WIDTH - dateWidth) / 2, 44);
  oled.print(dateStr);

  String dayName = dayNameEs(now.dayOfTheWeek());
  if (dayName.length() > 0) {
    dayName[0] = toupper(dayName[0]);
  }
  int dayWidth = dayName.length() * 6;
  oled.setCursor((WIDTH - dayWidth) / 2, 54);
  oled.print(dayName);

  oled.display();
}

bool hasSeparatorCount(const String& data, char separator, int expectedCount) {
  int count = 0;
  for (unsigned int i = 0; i < data.length(); i++) {
    if (data.charAt(i) == separator) {
      count++;
    }
  }
  return count >= expectedCount;
}

unsigned long parsePositiveMinutes(const String& value, unsigned long fallbackMinutes) {
  long minutes = value.toInt();
  if (minutes <= 0) {
    return fallbackMinutes * 60UL;
  }
  return (unsigned long)minutes * 60UL;
}

String handlePomodoroControl(const String& dataIn) {
  String data = dataIn;
  data.trim();
  String lowerData = data;
  lowerData.toLowerCase();

  int idx1 = data.indexOf('|');
  String action = (idx1 == -1) ? data : data.substring(0, idx1);
  String lowerAction = action;
  lowerAction.toLowerCase();

  if (lowerAction == "start") {
    int idx2 = data.indexOf('|', idx1 + 1);
    if (idx1 != -1 && idx2 != -1) {
      String workMinutes = data.substring(idx1 + 1, idx2);
      String breakMinutes = data.substring(idx2 + 1);
      pomodoroWorkSeconds = parsePositiveMinutes(workMinutes, 25);
      pomodoroBreakSeconds = parsePositiveMinutes(breakMinutes, 5);
    }
    if (!pomodoroSessionActive || pomodoroRemainingSeconds == 0) {
      pomodoroWorkMode = true;
      pomodoroRemainingSeconds = pomodoroWorkMode ? pomodoroWorkSeconds : pomodoroBreakSeconds;
    }
    pomodoroRunning = true;
    pomodoroSessionActive = true;
    lastPomodoroTick = millis();
    lastPomodoroNotify = millis();
    showPomodoroNow();
    sendPomodoroStatus();
    return "pomodoro_started";
  }

  if (lowerAction == "pause") {
    pomodoroRunning = false;
    showPomodoroNow();
    sendPomodoroStatus();
    return "pomodoro_paused";
  }

  if (lowerAction == "reset") {
    int idx2 = data.indexOf('|', idx1 + 1);
    if (idx1 != -1 && idx2 != -1) {
      String workMinutes = data.substring(idx1 + 1, idx2);
      String breakMinutes = data.substring(idx2 + 1);
      pomodoroWorkSeconds = parsePositiveMinutes(workMinutes, 25);
      pomodoroBreakSeconds = parsePositiveMinutes(breakMinutes, 5);
    }
    pomodoroRunning = false;
    pomodoroSessionActive = false;
    pomodoroWorkMode = true;
    pomodoroRemainingSeconds = pomodoroWorkSeconds;
    showPomodoroNow();
    sendPomodoroStatus();
    return "pomodoro_reset";
  }

  if (lowerAction == "status") {
    sendPomodoroStatus();
    return "pomodoro_status";
  }

  return "invalid_pomodoro";
}

void updatePomodoroTimer() {
  if (!pomodoroRunning) {
    return;
  }

  unsigned long now = millis();
  while (now - lastPomodoroTick >= 1000UL) {
    lastPomodoroTick += 1000UL;
    if (pomodoroRemainingSeconds > 0) {
      pomodoroRemainingSeconds--;
    }
    if (pomodoroRemainingSeconds == 0) {
      pomodoroWorkMode = !pomodoroWorkMode;
      pomodoroRemainingSeconds = pomodoroWorkMode ? pomodoroWorkSeconds : pomodoroBreakSeconds;
      lastPomodoroTick = now;
      eyes.setEmotion(pomodoroWorkMode ? DevLabEyes::HAPPY : DevLabEyes::SLEEPY);
      showPomodoroNow();
      sendPomodoroStatus();
      break;
    }
  }

  if (now - lastPomodoroNotify >= POMODORO_NOTIFY_MS) {
    lastPomodoroNotify = now;
    sendPomodoroStatus();
  }

  if (activeDisplay == DISPLAY_EYES && now >= nextPomodoroDisplay) {
    showPomodoroNow();
  }
}

void notifyGame(const char* status) {
  Serial.println(status);
  DevLabBL.send(status);
}

void notifyGameImu() {
  if (!imuSampleReady) notifyGame("game:imu:off");
  else if (games.kind() != KubiGames::Kind::None && !games.motionReady()) notifyGame("game:imu:center");
  else notifyGame("game:imu:on");
}

void notifyGameState() {
  if (games.kind() == KubiGames::Kind::None) {
    notifyGame("game:idle");
    return;
  }
  // Fit in the standard 20-byte BLE characteristic payload.
  char status[21];
  snprintf(status, sizeof(status), "game:%s:%s:%u", games.id(), games.phaseId(), games.value());
  notifyGame(status);
}

void exitGame() {
  games.exit();
  if (activeDisplay == DISPLAY_GAME) activeDisplay = DISPLAY_EYES;
  notifyGameState();
}

void handleGameCommand(const String& cmd) {
  if (cmd == "game:status") {
    notifyGameState();
    notifyGameImu();
    return;
  }
  if (cmd == "game:exit") {
    exitGame();
    return;
  }

  using Kind = KubiGames::Kind;
  Kind selected = Kind::None;
  if (cmd == "game:load:flight") selected = Kind::Flight;
  else if (cmd == "game:load:trail") selected = Kind::Trail;
  else if (cmd == "game:load:moon") selected = Kind::Moon;
  else if (cmd == "game:load:oracle") selected = Kind::Oracle;
  else if (cmd == "game:reset") selected = games.kind();

  if (selected != Kind::None) {
    games.load(selected, micros());
    activeDisplay = DISPLAY_GAME;
    showingMessage = false;
    gameNeedsDraw = true;
    notifyGameState();
    notifyGameImu();
    return;
  }

  if (activeDisplay != DISPLAY_GAME) {
    notifyGame("game:idle");
    return;
  }

  using Input = KubiGames::Input;
  Input action;
  if (cmd == "game:act") action = Input::Act;
  else if (cmd == "game:up") action = Input::Up;
  else if (cmd == "game:down") action = Input::Down;
  else if (cmd == "game:left") action = Input::Left;
  else if (cmd == "game:right") action = Input::Right;
  else {
    notifyGame("game:invalid");
    return;
  }

  const auto phase = games.phase();
  if (games.input(action, millis())) {
    gameNeedsDraw = true;
    if (games.phase() != phase || games.phase() == KubiGames::Phase::Answer) notifyGameState();
  }
}

String applyCommand(const String& cmdIn) {
  registerDisplayActivity();

  String cmd = cmdIn;
  cmd.trim();
  String lowerCmd = cmd;
  lowerCmd.toLowerCase();

  if (lowerCmd.startsWith("game:")) {
    handleGameCommand(lowerCmd);
    return "";
  }
  
  // Check for special commands with data (weather, pomodoro, datetime)
  if (lowerCmd.startsWith("weather:")) {
    String data = cmd.substring(8);
    if (!hasSeparatorCount(data, '|', 3)) {
      return "invalid_weather";
    }
    weatherPayload = data;
    activeDisplay = DISPLAY_WEATHER;
    displayStartTime = millis();
    displayDuration = 8000;
    showingMessage = false;
    showWeather(weatherPayload);
    return "weather_displayed";
  }
  if (lowerCmd.startsWith("pomodoro:")) {
    String data = cmd.substring(9);
    String lowerData = data;
    lowerData.trim();
    lowerData.toLowerCase();
    if (lowerData.startsWith("start") || lowerData.startsWith("pause") ||
        lowerData.startsWith("reset") || lowerData.startsWith("status")) {
      return handlePomodoroControl(data);
    }
    if (!hasSeparatorCount(data, '|', 3)) {
      return "invalid_pomodoro";
    }
    pomodoroPayload = data;
    activeDisplay = DISPLAY_POMODORO;
    displayStartTime = millis();
    displayDuration = 6000;
    showingMessage = false;
    showPomodoro(pomodoroPayload);
    return "pomodoro_displayed";
  }
  if (lowerCmd.startsWith("datetime:")) {
    const bool wasSynced = clockSynced;
    const bool keepHardwareTime = rtcAvailable && wasSynced;
    if (!keepHardwareTime) {
      DateTime syncedTime;
      if (!parseDateTimePayload(cmd.substring(9), syncedTime)) {
        return "invalid_datetime";
      }
      if (!adjustClock(syncedTime)) {
        return "rtc_sync_failed";
      }
    }
    // The initial Bluetooth sync can arrive just after enabling Auto IMU.
    if (activeDisplay != DISPLAY_GAME && (wasSynced || !motionAutoEnabled)) {
      activeDisplay = DISPLAY_DATETIME;
      showingMessage = false;
      showClock();
    }
    DevLabBL.send("rtc:ok");
    return keepHardwareTime ? "rtc_already_synced" : "rtc_synced";
  }
  if (lowerCmd == "rtc:status") {
    if (!clockSynced) {
      DevLabBL.send("rtc:sync_needed");
      return "rtc_sync_needed";
    }
    DevLabBL.send("rtc:ok");
    return "rtc_ok";
  }
  if (lowerCmd == "accel" || lowerCmd == "imu") {
    activeDisplay = DISPLAY_IMU;
    displayStartTime = millis();
    displayDuration = 6000;
    showingMessage = false;
    showImu();
    if (!imuSampleReady) {
      Serial.println(imuAddress != 0 ? "BMI270 has no valid sample" : "BMI270 not available");
      return imuAddress != 0 ? "imu_read_failed" : "imu_unavailable";
    }
    printImuData();
    return "imu_displayed";
  }
  if (cmd == "motion:auto:on" || cmd == "auto:motion:on") {
    return setMotionAuto(true);
  }
  if (cmd == "motion:auto:off" || cmd == "auto:motion:off") {
    return setMotionAuto(false);
  }
  if (cmd == "motion:auto:toggle" || cmd == "auto:motion") {
    return setMotionAuto(!motionAutoEnabled);
  }
  if (cmd == "motion:auto:status") {
    notifyMotionAutoState();
    return motionAutoEnabled ? "motion_auto_on" : "motion_auto_off";
  }
  
  cmd = lowerCmd;

  DevLabEyes::Emotion emotion;
  if (DevLabEyes::parseEmotion(cmd, emotion)) {
    if (motionAutoEnabled) {
      setMotionAuto(false);
    }
    eyes.setEmotion(emotion);
    currentEmotion = DevLabEyes::emotionName(emotion);
    showingMessage = false;
    activeDisplay = DISPLAY_EYES;
    showEmotion();
    return currentEmotion;
  }
  if (cmd == "standup" || cmd == "stand") {
    // neutralPose();
    return "standup";
  }
  if (cmd == "sit") {
    // sitDown();
    return "sit";
  }
  if (cmd == "sleep") {
    // sleep();
    return "sleep";
  }
  if (cmd == "wave") {
    // wave();
    return "wave";
  }
  if (cmd == "walk") {
    currentMarch = "walk";
    marchStep = 0;
    return "walk";
  }
  if (cmd == "stop") {
    // neutralPose();
    return "stop";
  }

  return "unknown:" + cmd;
}

// Process incoming input on the same task that updates the OLED and games.
void queueBleInput(const String& text, bool message) {
  BleInput input{new (std::nothrow) String(text), message};
  if (!input.text || xQueueSend(bleInputQueue, &input, 0) != pdTRUE) {
    delete input.text;
    DevLabBL.send(text.startsWith("game:") ? "game:busy" : "error:busy");
  }
}

void onBLECommand(const String& cmd) {
  queueBleInput(cmd, false);
}

void onBLEMessage(const String& msg) {
  queueBleInput(msg, true);
}

void applyBleMessage(const String& msg) {
  registerDisplayActivity();

  receivedMessage = msg;
  showingMessage = true;
  activeDisplay = DISPLAY_MESSAGE;
  messageStartTime = millis();
  messageScrollOffset = 0;
  lastScrollTime = millis();
  
  // Calculate display time based on message length (2 seconds per 20 chars, min 8s, max 60s)
  messageDisplayTime = max(8000UL, min(60000UL, (msg.length() / 10) * 1000UL + 5000UL));
  
  showMessage(msg);
  
  // Send acknowledgment
  DevLabBL.sendMessage("Message received");
}

void readBleInputs() {
  BleInput input;
  for (int i = 0; i < 4 && xQueueReceive(bleInputQueue, &input, 0) == pdTRUE; ++i) {
    if (DevLabBL.isConnected()) {
      if (input.message) {
        applyBleMessage(*input.text);
      } else {
        const String result = applyCommand(*input.text);
        if (result.length() > 0) DevLabBL.send("ok:" + result);
      }
    }
    delete input.text;
  }
}

void setupRobot() {
  Wire.begin(I2C_SDA_PIN, I2C_SCL_PIN, 100000);

  Serial.print("Detected chip: ");
  Serial.println(CHIP_NAME);
  Serial.print("I2C pins - SDA: ");
  Serial.print(I2C_SDA_PIN);
  Serial.print(", SCL: ");
  Serial.println(I2C_SCL_PIN);

  imuAddress = detectImuAddress();
  if (imuAddress != 0) {
    const int8_t status = imu.beginI2C(imuAddress, Wire);
    imuAvailable = status == BMI2_OK;
    if (imuAvailable) {
      Serial.printf("BMI270 detected at 0x%02X\n", imuAddress);
    } else {
      Serial.printf("BMI270 at 0x%02X failed to initialize (%d)\n", imuAddress, status);
    }
  } else {
    Serial.println("BMI270 not detected at 0x69 or 0x68");
  }

  // DS3231::begin() checks for an ACK. At 0x68 a BMI270 can answer instead.
  const bool imuAtRtcAddress = imuAddress == IMU_ADDR_PRIMARY;
  rtcAvailable = !imuAtRtcAddress && rtc.begin();
  if (rtcAvailable) {
    clockSynced = !rtc.lostPower();
    Serial.print("DS3231 RTC: ");
    if (clockSynced) {
      Serial.print("OK ");
      DateTime now = rtc.now();
      Serial.print(now.year());
      Serial.print("-");
      Serial.print(twoDigits(now.month()));
      Serial.print("-");
      Serial.print(twoDigits(now.day()));
      Serial.print(" ");
      Serial.print(twoDigits(now.hour()));
      Serial.print(":");
      Serial.println(twoDigits(now.minute()));
    } else {
      Serial.println("needs Bluetooth sync");
    }
  } else {
    clockSynced = false;
    Serial.println(imuAtRtcAddress ? "BMI270 uses RTC address 0x68; ESP32 clock needs Bluetooth sync"
                                   : "DS3231 not found; ESP32 clock needs Bluetooth sync");
  }

  // Initialize OLED
  if (!oled.begin(SSD1306_SWITCHCAPVCC, OLED_ADDR)) {
    Serial.println("Error initializing OLED");
    while (true) delay(1000);
  }

  oled.clearDisplay();
  oled.setTextSize(1);
  oled.setTextColor(SSD1306_WHITE);
  oled.setCursor(0, 10);
  oled.print("Chip: ");
  oled.print(CHIP_NAME);
  oled.setCursor(0, 30);
  oled.print("Starting...");
  oled.display();
  delay(1500);
  

}

void setup() {
  Serial.begin(115200);
  delay(600);

  setupRobot();
  updateImuData();

  // Initialize BLE with DevLab_BL library
  bleInputQueue = xQueueCreateStatic(BLE_INPUT_CAPACITY, sizeof(BleInput), bleQueueStorage, &bleQueueState);
  DevLabBL.setCommandCallback(onBLECommand);
  DevLabBL.setMessageCallback(onBLEMessage);
  DevLabBL.begin();

  // Show BLE device name on OLED
  oled.clearDisplay();
  oled.setTextSize(1);
  oled.setTextColor(SSD1306_WHITE);
  oled.setCursor(0, 10);
  oled.print("BLE Device:");
  oled.setCursor(0, 30);
  oled.setTextSize(2);
  oled.print(DevLabBL.getName());
  oled.display();
  const unsigned long nameShownAt = millis();
  while (!DevLabBL.isConnected() && millis() - nameShownAt < 3000) delay(25);
  
  // Clear and show ready message
  oled.clearDisplay();
  oled.setTextSize(1);
  oled.setCursor(0, 20);
  oled.print("Ready!");
  oled.display();

  Serial.println("----------------------------");
  Serial.print("kubiAdvanceAcc - ");
  Serial.println(CHIP_NAME);
  Serial.println("Connect from the Kubi Web Bluetooth controller");
  Serial.println("Commands: happy sleepy surprised wink angry standup sit sleep wave walk stop");
  Serial.println("Sensor test: send 'imu' to read the BMI270");
  Serial.println("Messages: Send 'msg:your text here' to display on OLED");
  Serial.println("----------------------------");
  registerDisplayActivity();
}

void loop() {
  static String serialBuffer = "";
  while (Serial.available()) {
    char c = (char)Serial.read();

    if (c == '\r') {
      continue;
    }

    if (c == '\n') {
      serialBuffer.trim();
      if (serialBuffer.length() > 0) {
        String result = applyCommand(serialBuffer);
        if (result.length() > 0) {
          Serial.println("SERIAL CMD => " + result);
          DevLabBL.send("serial:" + result);
        }
      }
      serialBuffer = "";
      continue;
    }

    serialBuffer += c;
  }

  readBleInputs();
  static bool hadBluetooth = false;
  const bool hasBluetooth = DevLabBL.isConnected();
  if (games.kind() != KubiGames::Kind::None &&
      (activeDisplay != DISPLAY_GAME || (hadBluetooth && !hasBluetooth))) {
    exitGame();
  }
  hadBluetooth = hasBluetooth;

  updatePomodoroTimer();
  requestRtcSyncIfNeeded();
  const bool imuWasReady = imuSampleReady;
  const bool newImuSample = updateImuData();
  handleDisplaySleep();
  updateMotionAuto();

  if (displaySleeping) {
    enterIdleLowPower();
    return;
  }

  if (activeDisplay == DISPLAY_GAME) {
    const auto phase = games.phase();
    const auto value = games.value();
    const uint32_t now = millis();
    const bool wasCentered = games.motionReady();
    if (imuWasReady && !imuSampleReady) games.resetMotion();
    const bool motionInput = newImuSample && games.inputMotion(accelX, accelY, accelZ, now);
    const bool advanced = games.tick(now);
    const bool imuChanged = imuWasReady != imuSampleReady || wasCentered != games.motionReady();
    if (imuChanged) notifyGameImu();
    if (phase != games.phase() || value != games.value()) notifyGameState();
    if (motionInput || advanced || gameNeedsDraw || imuChanged) {
      games.draw(oled, imuSampleReady);
      oled.display();
      gameNeedsDraw = false;
    }
    return;
  }

  // Check if message display time has expired
  if (showingMessage && (millis() - messageStartTime > messageDisplayTime)) {
    showingMessage = false;
    messageScrollOffset = 0;
    activeDisplay = DISPLAY_EYES;
  }

  // Check if temporary data screen has expired
  if ((activeDisplay == DISPLAY_WEATHER ||
       (activeDisplay == DISPLAY_POMODORO && !pomodoroRunning) ||
       activeDisplay == DISPLAY_IMU) &&
      (millis() - displayStartTime > displayDuration)) {
    activeDisplay = DISPLAY_EYES;
  }
  
  // Auto-scroll long messages
  if (showingMessage && millis() - lastScrollTime > SCROLL_SPEED) {
    if (millis() - messageStartTime > SCROLL_DELAY) {
      // Calculate total lines for current message (more accurate)
      int totalLines = 0;
      String tempWord = "";
      String tempLine = "";
      for (unsigned int i = 0; i <= receivedMessage.length(); i++) {
        char c = (i < receivedMessage.length()) ? receivedMessage.charAt(i) : ' ';
        if (c == ' ' || c == '\n' || c == ',' || c == '.' || c == '!' || c == '?' || i == receivedMessage.length()) {
          if ((c == ',' || c == '.' || c == '!' || c == '?') && tempWord.length() > 0) tempWord += c;
          if (tempWord.length() > 0) {
            String test = tempLine;
            if (test.length() > 0) test += " ";
            test += tempWord;
            if (test.length() > 19 || c == '\n') {
              if (tempLine.length() > 0) totalLines++;
              tempLine = tempWord;
              if (c == '\n') { totalLines++; tempLine = ""; }
            } else {
              tempLine = test;
            }
            tempWord = "";
          }
        } else {
          tempWord += c;
        }
      }
      if (tempLine.length() > 0) totalLines++;
      
      // Scroll one line at a time
      if (totalLines > 5) {
        messageScrollOffset++;
        if (messageScrollOffset > totalLines - 5) {
          messageScrollOffset = totalLines - 5;  // Stay at end, don't loop
        }
      }
    }
    lastScrollTime = millis();
  }

  // Update display
  static unsigned long lastDraw = 0;
  if (millis() - lastDraw > 80) {
    switch (activeDisplay) {
      case DISPLAY_MESSAGE:
        showMessage(receivedMessage);
        break;
      case DISPLAY_WEATHER:
        showWeather(weatherPayload);
        break;
      case DISPLAY_POMODORO:
        pomodoroPayload = buildPomodoroPayload();
        showPomodoro(pomodoroPayload);
        break;
      case DISPLAY_DATETIME:
        showClock();
        break;
      case DISPLAY_IMU:
        showImu();
        break;
      case DISPLAY_EYES:
      default:
        showEmotion();
        break;
    }
    lastDraw = millis();
  }
}
