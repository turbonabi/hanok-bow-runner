/* Hanok Bow Runner - Shared constants and configuration */
(function (root) {
  'use strict';

  const HanokGame = (root.HanokGame = root.HanokGame || {});

  HanokGame.CONFIG = {
    // Logical world height; width adapts dynamically to viewport aspect ratio.
    WORLD_HEIGHT: 720,
    MIN_VIEW_WIDTH: 960,
    MAX_VIEW_WIDTH: 1680,

    // Scroll & movement
    BASE_RUN_SPEED: 255,
    MAX_RUN_SPEED: 430,
    SPEED_RAMP_PER_SEC: 4.5,
    GRAVITY: 1450,
    FALL_TERMINAL_VEL: 980,

    // Character dimensions (capsule-ish reference)
    CHAR_HEIGHT: 68,
    CHAR_WIDTH: 26,
    FOOT_RADIUS: 10,

    // Jump & Dash
    BASE_JUMP_VY: -540,
    DASH_MIN_COST: 28,
    DASH_MAX_CHARGE_USE: 48,
    DASH_SPEED_BOOST: 340,
    DASH_JUMP_VY: -610,
    DASH_DURATION: 0.34,
    DASH_FILL_RATE: 32, // per second while running on a platform

    // Slow motion & Bow
    SLOW_MO_SCALE: 0.28,
    SLOW_MO_FILL_RATE: 44, // per second while airborne
    SLOW_MO_DRAIN_RATE: 36, // per second while aiming in slow-mo
    SLOW_MO_MIN_ACTIVATE: 8,
    ARROW_MIN_SPEED: 760,
    ARROW_MAX_SPEED: 1480,
    ARROW_GRAVITY: 420,
    BOW_DRAW_TIME: 0.55, // fallback draw time for non-drag aiming
    BOW_MAX_PULL_PX: 160, // drag distance for full bow pulling strength

    // Gesture thresholds (screen pixels)
    PLATFORM_DRAG_THRESHOLD: 18,
    BOW_DRAG_THRESHOLD: 18,

    // Platform drawing (ink brush)
    FIXED_PLATFORM_LENGTH: 150,
    MIN_SEG_LENGTH: 14,
    MAX_SEG_LENGTH: 34,
    PLATFORM_THICKNESS: 10,
    MAX_PLATFORM_POINTS: 420,
    INK_MAX: 100,
    INK_COST_PER_PX: 0.07,
    INK_COST_RAMP_PER_10S: 0.001,
    INK_REGEN_RATE: 0,
    INK_HIT_BASE: 10,
    INK_HIT_COMBO_BONUS: 5,
    INK_HIT_MAX_PER_TARGET: 50,

    // Slope mechanics (in radians / dy/dx)
    SLIDE_SLOPE_DOWN: 0.42, // downward slope triggers slide acceleration
    CLIMB_SLOPE_UP: -0.58,  // steep upward slope switches to climbing posture
    MAX_CLIMB_SLOPE: -2.2,  // nearly vertical wall still climbable!
    STEP_DOWN_TOLERANCE: 28,
    STEP_UP_TOLERANCE: 26,

    // Ledge reach / grab
    LEDGE_REACH_X: 46,
    LEDGE_REACH_Y_TOP: 58,
    LEDGE_REACH_Y_BOTTOM: 18,
    LEDGE_MANTLE_TIME: 0.26,

    // Roof spawning
    START_ROOF_START_X: -60,
    START_ROOF_END_X: 540,
    START_ROOF_Y: 430,
    NEXT_ROOF_MIN_GAP: 520,
    NEXT_ROOF_MAX_GAP: 940,

    // Targets
    TARGET_SPAWN_MIN: 2.0,
    TARGET_SPAWN_MAX: 3.8,

    // Multi-stage configurations
    STAGES: {
      1: {
        name: 'Rooftop Archery',
        baseSpeed: 215,
        maxSpeed: 245,
        speedRamp: 2.0,
        roofMinWidth: 380,
        roofMaxWidth: 560,
        roofMinGap: 100,
        roofMaxGap: 185,
        roofYVariance: 60,
        targetSpawnMin: 1.25,
        targetSpawnMax: 2.1,
        stationaryTargets: true,
        obstacleMin: 4.0,
        obstacleMax: 6.2,
        barricadeChance: 1.0, // Stage 1: destructible wooden barricades only (shootable with bow)
        wallChance: 0.0,      // Indestructible structural walls reserved for Stage 2+
        flyingChance: 0.0,
        advanceHits: 6
      },
      2: {
        name: 'Sky Bridges',
        baseSpeed: 225,
        maxSpeed: 270,
        speedRamp: 2.4,
        roofMinWidth: 250,
        roofMaxWidth: 400,
        roofMinGap: 480,
        roofMaxGap: 840,
        roofYVariance: 120,
        targetSpawnMin: 1.65,
        targetSpawnMax: 2.8,
        stationaryTargets: true,
        obstacleMin: 5.5,
        obstacleMax: 8.5,
        barricadeChance: 0.0,
        wallChance: 0.55,
        flyingChance: 0.25,
        advanceHits: null
      }
    },

    // Obstacles
    OBSTACLE_GRACE_SEC: 3.4,
    OBSTACLE_SPAWN_MIN: 2.2,
    OBSTACLE_SPAWN_MAX: 4.1,
    FLYING_SPEED: 145,
    PROJECTILE_SPEED: 430,
    PROJECTILE_TELEGRAPH_SEC: 0.72,
    WALL_WIDTH: 58,
    WALL_MIN_TOP_Y: 250,
    WALL_MAX_TOP_Y: 460,

    // Lookahead auto-jump & auto-dash planning
    AUTO_JUMP_EDGE_LOOKAHEAD: 46,
    AUTO_NORMAL_MAX_DX: 250,
    AUTO_NORMAL_MAX_UP: 135,
    AUTO_DASH_MAX_DX: 470,
    AUTO_DASH_MAX_UP: 225,
    AUTO_MAX_DOWN: 240,

    // Character motion states
    STATES: {
      RUN: 'run',
      STOP: 'stop',
      AIR: 'air',
      DASH: 'dash',
      SLIDE: 'slide',
      CLIMB: 'climb',
      REACH: 'reach',
      FALL: 'fall'
    }
  };

  HanokGame.clamp = function clamp(val, min, max) {
    return val < min ? min : val > max ? max : val;
  };

  HanokGame.lerp = function lerp(a, b, t) {
    return a + (b - a) * t;
  };

  HanokGame.dist = function dist(x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    return Math.sqrt(dx * dx + dy * dy);
  };
})(window);
