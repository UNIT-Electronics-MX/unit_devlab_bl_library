#include "KubiGames.h"
#include <Adafruit_GFX.h>
#include <math.h>

namespace {
constexpr int Width = 128;
constexpr int Height = 64;
constexpr int HeaderHeight = 11;
constexpr int PlayerX = 22;
constexpr int Ground = 54;
constexpr int Scale = 4;
constexpr int GateWidth = 9;
constexpr int GapRadius = 14;
constexpr int RockWidth = 8;
constexpr float StillMovement = 0.14f;
constexpr int JumpSpeed = 21;
constexpr float JumpMovement = 0.20f;
constexpr float FlightMovement = 0.42f;
constexpr float ShakeMovement = 0.30f;
constexpr float TiltThreshold = 0.34f;
constexpr float TiltRelease = 0.12f;
constexpr float TiltAxisMargin = 0.09f;
constexpr float CenterTolerance = 0.07f;

const char* const OracleAnswers[] = {
  "Si",
  "No",
  "Tal vez",
  "Todo apunta a si",
  "Parece que no",
  "Pregunta mas tarde",
};
constexpr uint8_t AnswerCount = sizeof(OracleAnswers) / sizeof(*OracleAnswers);

void centered(Adafruit_GFX& screen, const char* text, int y) {
  int16_t x1, y1;
  uint16_t w, h;
  screen.getTextBounds(text, 0, y, &x1, &y1, &w, &h);
  screen.setCursor((Width - w) / 2, y);
  screen.print(text);
}
} // namespace

const char* KubiGames::id() const {
  switch (kind_) {
    case Kind::Flight: return "flight";
    case Kind::Trail: return "trail";
    case Kind::Moon: return "moon";
    case Kind::Oracle: return "oracle";
    default: return "";
  }
}

const char* KubiGames::phaseId() const {
  switch (phase_) {
    case Phase::Play: return "play";
    case Phase::Over: return "over";
    case Phase::Won: return "won";
    case Phase::Answer: return "answer";
    default: return "ready";
  }
}

void KubiGames::load(Kind game, uint32_t seed) {
  kind_ = game;
  phase_ = Phase::Ready;
  random_ = seed;
  score_ = 0;
  answer_ = 0;
  velocity_ = 0;
  height_ = game == Kind::Flight ? 35 * Scale : 0;
  obstacleX_ = 112;
  obstacleY_ = game == Kind::Flight ? 35 : 9;
  obstaclePassed_ = false;
  jumpQueued_ = false;
  resetMotion();
  if (game == Kind::Trail) {
    trailLength_ = 3;
    trail_[0] = {7, 4};
    trail_[1] = {6, 4};
    trail_[2] = {5, 4};
    direction_ = nextDirection_ = {1, 0};
    lantern_ = {12, 4};
  }
}

void KubiGames::exit() {
  kind_ = Kind::None;
}

bool KubiGames::input(Input action, uint32_t now) {
  if (kind_ == Kind::None || phase_ == Phase::Over || phase_ == Phase::Won) return false;

  if (kind_ == Kind::Oracle) {
    if (action != Input::Act) return false;
    answer_ = phase_ == Phase::Answer
      ? (answer_ + 1 + randomBelow(AnswerCount - 1)) % AnswerCount
      : randomBelow(AnswerCount);
    phase_ = Phase::Answer;
    return true;
  }

  if (kind_ == Kind::Trail) {
    Cell turn;
    switch (action) {
      case Input::Up: turn = {0, -1}; break;
      case Input::Down: turn = {0, 1}; break;
      case Input::Left: turn = {-1, 0}; break;
      case Input::Right: turn = {1, 0}; break;
      default: return false;
    }
    if (!(nextDirection_ == direction_) || (turn.x == -direction_.x && turn.y == -direction_.y)) return false;
    nextDirection_ = turn;
  } else {
    if (action != Input::Act) return false;
    if (kind_ == Kind::Moon && height_ > 0) {
      // Keep a press just before landing, without allowing a midair jump.
      if (velocity_ >= 0 || height_ > 10 * Scale || jumpQueued_) return false;
      jumpQueued_ = true;
      return true;
    }
    velocity_ = kind_ == Kind::Flight ? -10 : JumpSpeed;
  }

  if (phase_ == Phase::Ready) {
    lastTick_ = now;
    phase_ = Phase::Play;
  }
  return true;
}

void KubiGames::Acceleration::blend(Acceleration sample, float weight) {
  x += (sample.x - x) * weight;
  y += (sample.y - y) * weight;
  z += (sample.z - z) * weight;
}

float KubiGames::Acceleration::distanceTo(Acceleration other) const {
  const float dx = x - other.x, dy = y - other.y, dz = z - other.z;
  return sqrtf(dx * dx + dy * dy + dz * dz);
}

void KubiGames::resetMotion() {
  centerSamples_ = quietSamples_ = 0;
  lastTilt_ = pendingTilt_ = Input::Act;
}

uint8_t KubiGames::settleSamples() const {
  if (kind_ == Kind::Trail) return CenterSamples;
  if (kind_ == Kind::Oracle) return 8;
  return kind_ == Kind::Flight ? 4 : 3;
}

bool KubiGames::motionReady() const {
  return kind_ != Kind::None && centerSamples_ >= settleSamples();
}

bool KubiGames::inputMotion(float x, float y, float z, uint32_t now) {
  if (kind_ == Kind::None || phase_ == Phase::Over || phase_ == Phase::Won) return false;
  if (!isfinite(x) || !isfinite(y) || !isfinite(z)) return false;

  const Acceleration sample{x, y, z};
  const float movement = fabsf(sqrtf(x * x + y * y + z * z) - 1.0f);
  if (!motionReady()) {
    if (movement > StillMovement) {
      centerSamples_ = 0;
      return false;
    }
    if (!centerSamples_ || sample.distanceTo(tiltCenter_) > CenterTolerance) {
      tiltCenter_ = sample;
      centerSamples_ = 1;
      return false;
    }
    ++centerSamples_;
    tiltCenter_.blend(sample, 1.0f / centerSamples_);
    if (!motionReady()) return false;
    tiltFiltered_ = tiltCenter_;
    quietSamples_ = settleSamples();
    return kind_ == Kind::Trail;  // Refresh the direction prompt.
  }

  if (kind_ == Kind::Trail) {
    if (movement > StillMovement) {
      pendingTilt_ = Input::Act;
      return false;
    }
    return inputTilt(sample, now);
  }

  // A tilt changes the gravity vector even when its length stays at 1 g.
  // For the Oracle, track slow rotations and react only to sudden changes.
  const bool oracle = kind_ == Kind::Oracle;
  const float displacement = sample.distanceTo(oracle ? tiltFiltered_ : tiltCenter_);
  if (oracle && movement < StillMovement) tiltFiltered_.blend(sample, 0.35f);
  const float release = kind_ == Kind::Flight ? 0.19f : StillMovement;
  if (displacement < release && movement < StillMovement) {
    if (quietSamples_ < settleSamples()) ++quietSamples_;
    return false;
  }
  if (quietSamples_ < settleSamples()) {
    quietSamples_ = 0;
    return false;
  }
  const float threshold = oracle ? ShakeMovement : kind_ == Kind::Flight ? FlightMovement : JumpMovement;
  if (displacement < threshold) return false;

  quietSamples_ = 0;
  return input(Input::Act, now);
}

bool KubiGames::inputTilt(Acceleration sample, uint32_t now) {
  tiltFiltered_.blend(sample, 0.35f);
  // Match the horizontal axis in the Spaceship demo. Pitch is relative to
  // the centered X/Z orientation so it also works with Kubi held upright.
  // If gravity lies along Y, use the X/Z plane instead: changes on Y
  // alone cannot distinguish the two directions near that position.
  const bool sideways = fabsf(tiltCenter_.y) > 0.8f;
  const float horizontal = sideways ? tiltCenter_.x - tiltFiltered_.x
                                    : tiltCenter_.y - tiltFiltered_.y;
  const float vertical = sideways
    ? tiltCenter_.y * tiltFiltered_.z - tiltCenter_.z * tiltFiltered_.y
    : tiltCenter_.z * tiltFiltered_.x - tiltCenter_.x * tiltFiltered_.z;
  const float absHorizontal = fabsf(horizontal);
  const float absVertical = fabsf(vertical);
  if (absHorizontal < TiltRelease && absVertical < TiltRelease) lastTilt_ = Input::Act;

  Input turn;
  if (absHorizontal >= TiltThreshold && absHorizontal > absVertical + TiltAxisMargin) {
    turn = horizontal > 0 ? Input::Right : Input::Left;
  } else if (absVertical >= TiltThreshold && absVertical > absHorizontal + TiltAxisMargin) {
    turn = vertical > 0 ? Input::Up : Input::Down;
  } else {
    pendingTilt_ = Input::Act;
    return false;
  }

  // A single noisy reading must not change direction.
  if (turn != pendingTilt_) {
    pendingTilt_ = turn;
    return false;
  }
  if (turn == lastTilt_ || !input(turn, now)) return false;
  lastTilt_ = turn;
  return true;
}

bool KubiGames::tick(uint32_t now) {
  if (phase_ != Phase::Play) return false;
  const uint32_t interval = kind_ == Kind::Trail ? (score_ < 12 ? 230 - 8 * score_ : 134)
                            : kind_ == Kind::Flight ? 55 : 42;
  if (now - lastTick_ < interval) return false;
  lastTick_ = now;

  switch (kind_) {
    case Kind::Flight: stepFlight(); break;
    case Kind::Moon: stepMoon(); break;
    case Kind::Trail: stepTrail(); break;
    default: return false;
  }
  return true;
}

uint16_t KubiGames::randomBelow(uint16_t limit) {
  random_ = random_ * 1664525u + 1013904223u;
  return (random_ >> 16) % limit;
}

void KubiGames::addPoint() {
  if (score_ < 999) ++score_;
}

void KubiGames::advanceObstacle() {
  const int width = kind_ == Kind::Flight ? GateWidth : RockWidth;
  obstacleX_ -= obstacleSpeed();
  if (!obstaclePassed_ && obstacleX_ + width <= PlayerX - 5) {
    obstaclePassed_ = true;
    addPoint();
  }
  if (obstacleX_ + width < 0) {
    obstacleX_ = Width + randomBelow(22);
    obstacleY_ = kind_ == Kind::Flight ? 28 + randomBelow(21) : 7 + randomBelow(8);
    obstaclePassed_ = false;
  }
}

void KubiGames::stepFlight() {
  if (velocity_ < 12) velocity_ += 2;
  height_ += velocity_;
  advanceObstacle();
  const int y = height_ / Scale;
  const bool atGate = obstacleX_ < PlayerX + 6 && obstacleX_ + GateWidth > PlayerX - 5;
  if (y - 3 < HeaderHeight || y + 3 >= Height ||
      (atGate && (y - 3 < obstacleY_ - GapRadius || y + 3 >= obstacleY_ + GapRadius))) {
    phase_ = Phase::Over;
  }
}

void KubiGames::stepMoon() {
  if (height_ > 0 || velocity_ > 0) {
    height_ += velocity_;
    velocity_ -= 2;
    if (height_ <= 0) {
      height_ = 0;
      velocity_ = jumpQueued_ ? JumpSpeed : 0;
      jumpQueued_ = false;
    }
  }
  advanceObstacle();
  if (obstacleX_ < PlayerX + 6 && obstacleX_ + RockWidth > PlayerX - 5 &&
      height_ / Scale < obstacleY_) {
    phase_ = Phase::Over;
  }
}

bool KubiGames::trailContains(Cell cell, uint16_t length) const {
  for (uint16_t i = 0; i < length; ++i) {
    if (trail_[i] == cell) return true;
  }
  return false;
}

void KubiGames::placeLantern() {
  const uint16_t first = randomBelow(TrailCapacity);
  for (uint16_t i = 0; i < TrailCapacity; ++i) {
    const uint16_t index = (first + i) % TrailCapacity;
    const Cell candidate{static_cast<int8_t>(index % TrailColumns), static_cast<int8_t>(index / TrailColumns)};
    if (!trailContains(candidate, trailLength_)) {
      lantern_ = candidate;
      return;
    }
  }
}

void KubiGames::stepTrail() {
  direction_ = nextDirection_;
  const Cell head{
    static_cast<int8_t>(trail_[0].x + direction_.x),
    static_cast<int8_t>(trail_[0].y + direction_.y),
  };
  const bool grows = head == lantern_;
  if (head.x < 0 || head.x >= TrailColumns || head.y < 0 || head.y >= TrailRows ||
      trailContains(head, grows ? trailLength_ : trailLength_ - 1)) {
    phase_ = Phase::Over;
    return;
  }
  if (grows) {
    ++trailLength_;
    addPoint();
  }
  for (uint16_t i = trailLength_ - 1; i > 0; --i) {
    trail_[i] = trail_[i - 1];
  }
  trail_[0] = head;
  if (grows) {
    if (trailLength_ == TrailCapacity) phase_ = Phase::Won;
    else placeLantern();
  }
}

void KubiGames::draw(Adafruit_GFX& screen, bool motionAvailable) const {
  screen.fillScreen(0);
  screen.setTextColor(1);
  screen.setTextSize(1);
  screen.setTextWrap(false);
  screen.setCursor(3, 1);
  switch (kind_) {
    case Kind::Flight: screen.print("VUELO DE KUBI"); break;
    case Kind::Trail: screen.print("RUTA DE LUZ"); break;
    case Kind::Moon: screen.print("SALTO LUNAR"); break;
    case Kind::Oracle: screen.print("ORACULO"); break;
    default: return;
  }
  if (kind_ != Kind::Oracle) {
    screen.setCursor(104, 1);
    screen.print(score_);
  }
  screen.drawFastHLine(0, HeaderHeight - 1, Width, 1);

  if (kind_ == Kind::Oracle) {
    drawOracle(screen, motionAvailable);
  } else if (phase_ == Phase::Over || phase_ == Phase::Won) {
    centered(screen, phase_ == Phase::Won ? "Faros completos" : "Fin de la partida", 28);
    centered(screen, "Reinicia en la web", 43);
  } else {
    switch (kind_) {
      case Kind::Flight: drawFlight(screen); break;
      case Kind::Trail: drawTrail(screen); break;
      case Kind::Moon: drawMoon(screen); break;
      default: break;
    }
    if (phase_ == Phase::Ready) {
      screen.fillRect(16, 13, 96, 9, 0);
      const char* prompt = kind_ == Kind::Trail ? "Flechas" : "Pulsa accion";
      if (motionAvailable) {
        prompt = motionReady() ? "Inclina a Kubi" : "Mantenlo quieto";
      }
      centered(screen, prompt, 14);
    }
  }
  screen.setTextWrap(true);
}

void KubiGames::drawFlight(Adafruit_GFX& screen) const {
  const int y = height_ / Scale;
  const int x = obstacleX_;
  const int top = obstacleY_ - GapRadius;
  const int bottom = obstacleY_ + GapRadius;
  screen.drawRect(x, HeaderHeight, GateWidth, top - HeaderHeight, 1);
  screen.drawRect(x, bottom, GateWidth, Height - bottom, 1);
  screen.drawFastHLine(x - 2, top - 1, GateWidth + 4, 1);
  screen.drawFastHLine(x - 2, bottom, GateWidth + 4, 1);
  screen.drawTriangle(PlayerX - 5, y - 3, PlayerX + 5, y, PlayerX - 5, y + 3, 1);
  screen.drawFastHLine(PlayerX - 3, y, 6, 1);
}

void KubiGames::drawMoon(Adafruit_GFX& screen) const {
  const int bottom = Ground - height_ / Scale;
  // Cue the jump before the leading edge reaches the vehicle. At either
  // speed the vehicle clears the tallest rock on frames 3 through 19.
  const int distance = obstacleX_ - (PlayerX + 5);
  if (phase_ == Phase::Play && height_ == 0 &&
      distance > 2 * obstacleSpeed() && distance <= 11 * obstacleSpeed()) {
    centered(screen, "SALTA", 16);
  }
  screen.drawFastHLine(0, Ground + 1, Width, 1);
  screen.drawPixel(85, 20, 1);
  screen.drawPixel(103, 32, 1);
  screen.drawRoundRect(PlayerX - 5, bottom - 8, 11, 7, 2, 1);
  screen.drawPixel(PlayerX - 3, bottom, 1);
  screen.drawPixel(PlayerX + 3, bottom, 1);
  screen.fillTriangle(obstacleX_, Ground, obstacleX_ + 3, Ground - obstacleY_ + 1,
                      obstacleX_ + RockWidth - 1, Ground, 1);
}

void KubiGames::drawTrail(Adafruit_GFX& screen) const {
  const auto xPixel = [](int x) { return 4 + x * 5; };
  const auto yPixel = [](int y) { return 13 + y * 5; };
  for (uint16_t i = 0; i < trailLength_; ++i) {
    if (i == 0) screen.drawRect(xPixel(trail_[i].x), yPixel(trail_[i].y), 5, 5, 1);
    else screen.fillRect(xPixel(trail_[i].x) + 1, yPixel(trail_[i].y) + 1, 3, 3, 1);
  }
  screen.drawFastHLine(xPixel(lantern_.x), yPixel(lantern_.y) + 2, 5, 1);
  screen.drawFastVLine(xPixel(lantern_.x) + 2, yPixel(lantern_.y), 5, 1);
}

void KubiGames::drawOracle(Adafruit_GFX& screen, bool motionAvailable) const {
  if (phase_ == Phase::Answer) {
    centered(screen, OracleAnswers[answer_], 23);
    centered(screen, "Otra pregunta?", 45);
    return;
  }
  centered(screen, "Piensa una pregunta", 16);
  centered(screen, "de si o no", 28);
  centered(screen, !motionAvailable ? "Pulsa Consultar"
    : motionReady() ? "Sacude a Kubi" : "Mantenlo quieto", 46);
}
