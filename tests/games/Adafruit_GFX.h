#pragma once
#include <stdint.h>
#include <cstring>

// Only the drawing API is stubbed for the host-side motion tests.
class Adafruit_GFX {
public:
  bool jumpCue = false;
  void fillScreen(int) { jumpCue = false; }
  void setTextColor(int) {}
  void setTextSize(int) {}
  void setTextWrap(bool) {}
  void setCursor(int, int) {}
  void print(const char* text) { if (!std::strcmp(text, "SALTA")) jumpCue = true; }
  void print(int) {}
  void drawFastHLine(int, int, int, int) {}
  void drawFastVLine(int, int, int, int) {}
  void drawRect(int, int, int, int, int) {}
  void fillRect(int, int, int, int, int) {}
  void drawTriangle(int, int, int, int, int, int, int) {}
  void fillTriangle(int, int, int, int, int, int, int) {}
  void drawRoundRect(int, int, int, int, int, int) {}
  void drawPixel(int, int, int) {}
  void getTextBounds(const char*, int, int, int16_t*, int16_t*, uint16_t* w, uint16_t* h) {
    *w = *h = 0;
  }
};
