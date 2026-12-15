// g++ -std=c++11 -Isrc -Itests/games src/KubiGames.cpp tests/games/motion.cpp -o /tmp/kubi-motion && /tmp/kubi-motion
#include "KubiGames.h"
#include <Adafruit_GFX.h>
#include <cassert>
#include <cmath>
#include <initializer_list>

using Kind = KubiGames::Kind;
using Phase = KubiGames::Phase;
using Input = KubiGames::Input;

int main() {
  KubiGames game;
  uint32_t now = 0;
  auto samples = [&](int count, float x, float y, float z) {
    int events = 0;
    for (int i = 0; i < count; ++i) {
      now += 20;
      if (game.inputMotion(x, y, z, now)) ++events;
    }
    return events;
  };

  for (const auto kind : {Kind::Flight, Kind::Moon}) {
    game.load(kind, 42);
    assert(samples(12, 0, 0, 1.5f) == 0 && !game.motionReady());
    assert(samples(10, 0, 0, 1) == 0 && game.motionReady());
    assert(samples(10, 0.05f, 0, 1) == 0);
    if (kind == Kind::Flight) {
      assert(samples(8, 0.32f, 0, 0.948f) == 0);
    }
    // Constant magnitude of 1 g. Holding the tilt must only trigger once.
    assert(samples(15, 0.6f, 0, 0.8f) == 1 && game.phase() == Phase::Play);
    assert(samples(4, 0, 0, 1) == 0);
    if (kind == Kind::Moon) {
      assert(game.tick(now));
      assert(samples(1, 0, 0.6f, 0.8f) == 0);  // Still airborne.
      for (int i = 0; i < 22; ++i) assert(game.tick(now += 42));
      assert(samples(4, 0, 0, 1) == 0);
    }
    assert(samples(1, 0, 0.6f, 0.8f) == 1);
    game.resetMotion();
    assert(!game.motionReady());
    assert(samples(8, -1, 0, 0) == 0 && game.motionReady());
  }

  // A small tilt works for Moon even when it is below Flight's threshold.
  game.load(Kind::Moon, 42);
  samples(5, 0, 0, 1);
  assert(samples(1, 0.22f, 0, 0.975f) == 1);
  for (int i = 0; i < 20; ++i) assert(game.tick(now += 42));
  assert(game.input(Input::Act, now));   // Pressed just before landing.
  assert(!game.input(Input::Act, now));  // Only one jump is buffered.
  for (int i = 0; i < 3; ++i) assert(game.tick(now += 42));
  assert(!game.input(Input::Act, now));  // The buffered jump is airborne.

  // Jump on the OLED cue and several frames later, through both speeds.
  Adafruit_GFX screen;
  for (int delay = 0; delay <= 6; ++delay) {
    game.load(Kind::Moon, 42);
    assert(game.input(Input::Act, now));
    int cueFrames = 0;
    for (int frame = 0; frame < 1100 && game.value() < 16; ++frame) {
      game.draw(screen, true);
      if (!screen.jumpCue) cueFrames = 0;
      else if (cueFrames++ == delay) assert(game.input(Input::Act, now));
      assert(game.tick(now += 42));
      assert(game.phase() == Phase::Play);
    }
    assert(game.value() == 16);
  }

  game.load(Kind::Trail, 42);
  samples(10, 0, 1, 0);
  assert(game.motionReady() && game.phase() == Phase::Ready);
  assert(samples(10, -0.28f, 0.96f, 0) == 0);
  assert(samples(1, -0.6f, 0.8f, 0) == 0);
  assert(samples(8, 0, 1, 0) == 0);
  assert(samples(8, -0.6f, 0.8f, 0) == 1);
  assert(game.tick(now += 230));
  assert(samples(8, 0, 0.8f, 0.6f) == 1);
  assert(game.tick(now += 230));
  assert(samples(8, 0, 0.8f, -0.6f) == 0);  // Cannot reverse into the trail.

  game.load(Kind::Oracle, 42);
  samples(10, 0, 0, 1);
  for (int i = 1; i <= 40; ++i) {
    float angle = i * (1.5707963f / 40);
    assert(samples(1, sinf(angle), 0, cosf(angle)) == 0);
  }
  assert(samples(8, 1, 0, 0) == 0);
  assert(samples(1, 1, 0.5f, 0) == 1 && game.phase() == Phase::Answer);
  assert(samples(3, 1, -0.5f, 0) == 0);
  game.exit();
  assert(!game.motionReady() && samples(10, 0, 0, 1) == 0);

  game.load(Kind::Flight, 42);
  assert(game.input(Input::Act, now));  // Buttons work before calibration.
}
