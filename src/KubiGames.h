#pragma once

#include <stdint.h>

class Adafruit_GFX;

class KubiGames {
public:
  enum class Kind : uint8_t { None, Flight, Trail, Moon, Oracle };
  enum class Phase : uint8_t { Ready, Play, Over, Won, Answer };
  enum class Input : uint8_t { Act, Up, Down, Left, Right };

  void load(Kind game, uint32_t seed);
  void exit();
  bool input(Input action, uint32_t now);
  void resetMotion();
  bool motionReady() const;
  // Samples from the BMI270 in g, relative to the pose at game start.
  bool inputMotion(float x, float y, float z, uint32_t now);
  bool tick(uint32_t now);
  void draw(Adafruit_GFX& screen, bool motionAvailable = false) const;

  Kind kind() const { return kind_; }
  Phase phase() const { return phase_; }
  uint16_t value() const { return kind_ == Kind::Oracle ? answer_ : score_; }
  const char* id() const;
  const char* phaseId() const;

private:
  struct Cell {
    int8_t x;
    int8_t y;
    bool operator==(Cell other) const { return x == other.x && y == other.y; }
  };

  struct Acceleration {
    float x, y, z;
    float distanceTo(Acceleration other) const;
    void blend(Acceleration sample, float weight);
  };

  static constexpr uint8_t CenterSamples = 10;
  static constexpr int TrailColumns = 24;
  static constexpr int TrailRows = 10;
  static constexpr uint16_t TrailCapacity = TrailColumns * TrailRows;

  Kind kind_ = Kind::None;
  Phase phase_ = Phase::Ready;
  uint32_t random_ = 0;
  uint32_t lastTick_ = 0;
  uint16_t score_ = 0;
  uint8_t answer_ = 0;
  int16_t height_ = 0;
  int16_t velocity_ = 0;
  int16_t obstacleX_ = 0;
  int16_t obstacleY_ = 0;
  bool obstaclePassed_ = false;
  bool jumpQueued_ = false;
  Cell trail_[TrailCapacity]{};
  uint16_t trailLength_ = 0;
  Cell direction_{1, 0};
  Cell nextDirection_{1, 0};
  Cell lantern_{};
  Acceleration tiltCenter_{};
  Acceleration tiltFiltered_{};
  uint8_t centerSamples_ = 0;
  uint8_t quietSamples_ = 0;
  Input lastTilt_ = Input::Act;
  Input pendingTilt_ = Input::Act;

  uint8_t settleSamples() const;
  bool inputTilt(Acceleration sample, uint32_t now);
  uint16_t randomBelow(uint16_t limit);
  void addPoint();
  int obstacleSpeed() const { return score_ >= 6 ? 3 : 2; }
  void advanceObstacle();
  void stepFlight();
  void stepMoon();
  void stepTrail();
  bool trailContains(Cell cell, uint16_t length) const;
  void placeLantern();
  void drawFlight(Adafruit_GFX& screen) const;
  void drawMoon(Adafruit_GFX& screen) const;
  void drawTrail(Adafruit_GFX& screen) const;
  void drawOracle(Adafruit_GFX& screen, bool motionAvailable) const;
};
