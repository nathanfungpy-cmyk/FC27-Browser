import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

/* -------------------------------------------------------------
   Pitch / physics constants (units = metres)
   ------------------------------------------------------------- */
const PITCH_LENGTH = 105;
const PITCH_WIDTH = 68;
const HALF_LENGTH = PITCH_LENGTH / 2;
const HALF_WIDTH = PITCH_WIDTH / 2;

const FIXED_DT = 1 / 60; // 60 Hz physics timestep
const BALL_RADIUS = 0.22;
const GOAL_WIDTH = 7.32;
const GOAL_HEIGHT = 2.44;
const PENALTY_BOX_WIDTH = 40.32; // penalty area width
const GOAL_AREA_WIDTH = 18.32;   // 6-yard box width
const GOAL_DEPTH = 1.2;
const WALL_HEIGHT = 1.2;
const WALL_THICKNESS = 0.7;

const CAMERA_HEIGHT = 13;
const CAMERA_SIDELINE_OFFSET = 18;
const CAMERA_LERP_SPEED = 3;
const GOAL_BANNER_MS = 2000;

/* Match clock: 03:00 counting down to 00:00 in real time */
const MATCH_DURATION = 180;

/* Shot power bar constants */
const SHOT_POWER_MAX = 100;
const SHOT_CHARGE_RATE = 100; // % per second
const SHOT_IMPULSE_MAX = 42; // max shot speed (m/s)
const SHOT_LOFT_MAX = 12; // max upward loft (m/s)
const SHOT_IMPULSE_MIN = 16; // minimum impulse so a quick tap still kicks the ball
const SHOOT_RANGE = 3.0; // widened so the player doesn't need to be pixel-perfect
const SHOT_LOCKOUT_S = 2.0; // possession lockout after a shot so the ball isn't snapped back

/* -------------------------------------------------------------
   Ground pass constants
   ------------------------------------------------------------- */
const PASS_KICK_RANGE = 2.0; // max distance from the ball to make a ground pass
const PASS_RANGE = 40;       // max pass distance (m)
const PASS_SPEED_MIN = 15;    // minimum pass speed (m/s) for short passes
const PASS_SPEED_MAX = 30;   // maximum pass speed (m/s) for long passes
const PASS_LOFT = 0.25;      // slight lift: ground pass that stays low on the grass
const PASS_RECAPTURE_COOLDOWN_S = 0.1; // near-zero cooldown so receiver can pick up immediately

/* -------------------------------------------------------------
   Player / input constants
   ------------------------------------------------------------- */
const PLAYER_RADIUS = 0.35;
const PLAYER_HEIGHT = 1.6;
const PLAYER_SPEED = 8;
const PLAYER_SPRINT_SPEED = 12;
const DRIBBLE_RANGE = 1.3;
const DRIBBLE_DISTANCE = 0.9;     // ball anchors 0.9m ahead of player
const PICKUP_COOLDOWN_S = 0.8;     // cooldown after tackle before re-pickup

/* -------------------------------------------------------------
   Throw-in constants
   ------------------------------------------------------------- */
const THROW_IN_Z = 33.2;           // just inside touchline (±34 m)
const THROW_IN_BANNER_MS = 1500;
const BALL_IN_PLAY_Z = 34;         // touchline boundary
const THROW_IN_X_CLAMP = 52.0;     // clamp throw-in x within goal lines

/* -------------------------------------------------------------
   Red AI constants (defenders + goalkeeper)
   ------------------------------------------------------------- */
const AI_DEFENDER_COUNT = 3;
const AI_DEFENDER_COLOR = 0xff0000;
const AI_SPEED = 5;
const TACKLE_RANGE = 1.2;
const TACKLE_COOLDOWN_S = 1.5;
const TACKLE_CLEAR_SPEED = 14;

const KEEPER_COLOR = 0xffa500; // orange jersey
const KEEPER_X = HALF_LENGTH - 1.0; // ~51.5 m, just in front of the red goal line
const KEEPER_Z_MIN = -3.3;
const KEEPER_Z_MAX = 3.3;
const KEEPER_SPEED = 6;
const KEEPER_BLOCK_RANGE = 2.0;
const KEEPER_CLEAR_SPEED = 16;

/* -------------------------------------------------------------
   Tackle / press action constants
   ------------------------------------------------------------- */
const TACKLE_LUNGE_SPEED = 26;      // forward dash speed during tackle
const TACKLE_LUNGE_TIME = 0.3;      // how long the lunge lasts
const PLAYER_TACKLE_COOLDOWN_S = 0.9; // cooldown between player tackles
const TACKLE_BALL_RANGE = 1.45;     // range to affect ball during tackle
const TACKLE_TOUCH_SPEED = 6;       // loose touch impulse on ball
const TACKLE_RECOVERY_S = 0.3;      // brief recovery window after lunge

/* -------------------------------------------------------------
   Blue AI teammate constants
   ------------------------------------------------------------- */
const BLUE_TEAMMATE_COUNT = 2;
const BLUE_TEAMMATE_COLOR = 0x2b6cb0;
const BLUE_TEAMMATE_SPEED = 5;
const BLUE_TEAMMATE_SEPARATION = 2.5; // min distance between teammates
const BLUE_TEAMMATE_SEPARATION_FORCE = 4;
const BLUE_TEAMMATE_PASS_RANGE = 12;  // pass toward player when within this range
const BLUE_TEAMMATE_DRIBBLE_SPEED_CAP = 8;
const BLUE_TEAMMATE_X_CLAMP = HALF_LENGTH; // clamp within pitch length (white line at ±52.5 m)
const BLUE_TEAMMATE_Z_CLAMP = HALF_WIDTH;  // clamp within pitch width (white line at ±34 m)

/* -------------------------------------------------------------
   Controlled player / manual switching constants
   ------------------------------------------------------------- */
const CONTROLLED_RING_RADIUS = 0.9;
const CONTROLLED_RING_COLOR = 0x00ffff; // bright cyan
const CONTROLLED_RING_Y = 0.04;
const SWITCH_DEBOUNCE_S = 0.25;
/* -------------------------------------------------------------
   Pitch line constants (y = 0.02, depthWrite: false)
   ------------------------------------------------------------- */
const PITCH_LINE_COLOR = 0xffffff;
const PITCH_LINE_Y = 0.02;

/* -------------------------------------------------------------
   Rapier physics world
   ------------------------------------------------------------- */
await RAPIER.init();
const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
world.timestep = FIXED_DT;

/* Static ground plane (top surface sits at y = 0) */
{
  const groundBody = world.createRigidBody(
    RAPIER.RigidBodyDesc.newStatic().setTranslation(0, -0.5, 0),
  );
  const groundCollider = world.createCollider(
    RAPIER.ColliderDesc.cuboid(HALF_LENGTH, 0.5, HALF_WIDTH),
    groundBody,
  );
  groundCollider.setFriction(0.85);
}

/* Invisible pitch boundary walls outside the playable pitch (x=±58, z=±40) */
function addWall(x: number, z: number, hx: number, hz: number): void {
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.newStatic().setTranslation(x, WALL_HEIGHT / 2, z),
  );
  world.createCollider(
    RAPIER.ColliderDesc.cuboid(hx, WALL_HEIGHT / 2, hz),
    body,
  );
}
// Outer boundary walls well outside the playable pitch
addWall(0, -40, HALF_LENGTH + 6, WALL_THICKNESS);   // far touchline
addWall(0, 40, HALF_LENGTH + 6, WALL_THICKNESS);    // near touchline
addWall(-58, 0, WALL_THICKNESS, HALF_WIDTH + 6);    // blue goal line
addWall(58, 0, WALL_THICKNESS, HALF_WIDTH + 6);     // red goal line

/* Ball: dynamic rigid body (visual mesh created after the scene) */
const ballBody = world.createRigidBody(
  RAPIER.RigidBodyDesc.newDynamic()
    .setTranslation(0, BALL_RADIUS, 0)
    .setLinearDamping(0.45)
    .setAngularDamping(0.45),
);
world.createCollider(
  RAPIER.ColliderDesc.ball(BALL_RADIUS)
    .setDensity(0.4)
    .setRestitution(0.65)
    .setFriction(0.85),
  ballBody,
);

/* Scratch vectors/matrix for projecting the shot power bar to screen space */
const shotBarWorld = new THREE.Vector3();
const shotBarScreen = new THREE.Vector3();
const shotBarView = new THREE.Matrix4();

/* Shot power state */
let shotPower = 0;
let isCharging = false;

let goalCooldown = 0;
let dribblingOwner: 'player' | number | null = null;
let playerPickupCooldown = 0;
let throwInCooldown = 0;
/* Active set-piece state: null during normal play, otherwise 'throw_in' | 'goal_kick' | 'corner_kick' */
let setPieceState: null | 'throw_in' | 'goal_kick' | 'corner_kick' = null;
/* Which team last touched the ball: determines goal kick vs corner kick on goal-line out-of-bounds */
let lastTouchTeam: 'blue' | 'red' | null = null;

/* Player physics body (dynamic, for tackle lunges) */
const playerBody = world.createRigidBody(
  RAPIER.RigidBodyDesc.newDynamic()
    .setTranslation(0, PLAYER_HEIGHT / 2, 0)
    .setLinearDamping(0.9)
    .setAngularDamping(0.9),
);
world.createCollider(
  RAPIER.ColliderDesc.capsule(PLAYER_RADIUS, PLAYER_HEIGHT).setDensity(1),
  playerBody,
);

/* Tackle state */
let tackleCooldown = 0;
let tackleLungeTime = 0;
let tackleRecoveryTime = 0;

/* Controlled player state */
type ControlledPlayerId = 'starter' | number | null;
let controlledPlayerId: ControlledPlayerId = 'starter';
let switchDebounce = 0;

/* Ground ring under the controlled player */
let controlledRing: THREE.Mesh;

/* -------------------------------------------------------------
   Match state (score + clock)
   ------------------------------------------------------------- */
let blueScore = 0;
let redScore = 0;
let matchTime = MATCH_DURATION;
type GameState = 'playing' | 'fulltime';
let gameState: GameState = 'playing';
let gameTime = 0;

/* -------------------------------------------------------------
   Player state
   ------------------------------------------------------------- */
const keys: Record<string, boolean> = {};
const playerPos = new THREE.Vector3(0, PLAYER_HEIGHT / 2, 0);
let playerYaw = 0;
let playerMesh: THREE.Mesh;
/* Declared here (lexically before resetBall), assigned after the scene exists */
let ballMesh: THREE.Mesh;

function resetBall(): void {
  ballBody.setTranslation({ x: 0, y: BALL_RADIUS, z: 0 }, true);
  ballBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
  ballBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
  dribblingOwner = null;
  ballMesh.position.set(0, BALL_RADIUS, 0);
}

function takeShot(power: number): void {
  const cp = getControlledPlayer();
  if (!cp) return;
  const tp = ballBody.translation();
  const dx = tp.x - cp.x;
  const dz = tp.z - cp.z;
  if (dx * dx + dz * dz > SHOOT_RANGE * SHOOT_RANGE) return;

  const pct = power / SHOT_POWER_MAX;
  /* Minimum impulse so a quick tap (power ≈ 0) still kicks the ball */
  const impulse = Math.max(SHOT_IMPULSE_MIN, pct * SHOT_IMPULSE_MAX);
  const loft = pct * SHOT_LOFT_MAX;

  /* Forward direction from the controlled player's facing */
  const fdir = new THREE.Vector3(Math.sin(cp.yaw), 0, -Math.cos(cp.yaw));

  /* Apply impulse: forward + upward loft. wakeUp = true via setLinvel second arg. */
  ballBody.setLinvel(
    new RAPIER.Vector3(fdir.x * impulse, loft, fdir.z * impulse),
    true,
  );
  dribblingOwner = null;
  /* Brief lockout so the kicked ball isn't immediately re-snapped by the dribbler */
  playerPickupCooldown = SHOT_LOCKOUT_S;
}

/* -------------------------------------------------------------
   Ground pass (F)
   ------------------------------------------------------------- */
function groundPass(): void {
  const cp = getControlledPlayer();
  if (!cp) return;
  const tp = ballBody.translation();
  const dx = tp.x - cp.x;
  const dz = tp.z - cp.z;
  const distToBall = Math.hypot(dx, dz);
  if (distToBall > PASS_KICK_RANGE) return;

  /* Facing direction of the controlled player */
  const fdir = new THREE.Vector3(Math.sin(cp.yaw), 0, -Math.cos(cp.yaw));

  /* Pick the best teammate: prefer those ahead of the passer, fall back to the
     closest valid teammate if none are directly in front. Never pass to self. */
  let bestIdx: number | null = null;
  let bestAim = -Infinity;
  let closestIdx: number | null = null;
  let closestDist = Infinity;
  for (let i = 0; i < blueTeammates.length; i++) {
    /* Never pass to yourself */
    if (controlledPlayerId !== 'starter' && controlledPlayerId === i) continue;
    const t = blueTeammates[i];
    const bp = t.body.translation();
    const tdx = bp.x - cp.x;
    const tdz = bp.z - cp.z;
    const td = Math.hypot(tdx, tdz);
    if (td < 0.5 || td > PASS_RANGE) continue;
    /* Track the closest valid teammate as a fallback */
    if (td < closestDist) {
      closestDist = td;
      closestIdx = i;
    }
    const aim = (tdx / td) * fdir.x + (tdz / td) * fdir.z; // dot with facing
    if (aim > bestAim) {
      bestAim = aim;
      bestIdx = i;
    }
  }

  /* Prefer a teammate in front; otherwise pass to the closest available teammate;
     if no teammate exists at all, pass along the passer's facing direction. */
  let targetIdx: number | null = null;
  if (bestIdx !== null && bestAim > 0.25) {
    targetIdx = bestIdx; // teammate generally in front
  } else if (closestIdx !== null) {
    targetIdx = closestIdx; // fallback: closest teammate
  }

  let dirX = fdir.x;
  let dirZ = fdir.z;
  let passDist = 0;
  if (targetIdx !== null) {
    const bp = blueTeammates[targetIdx].body.translation();
    /* Direction from the BALL toward the target teammate (or lead position) */
    const pdx = bp.x - tp.x;
    const pdz = bp.z - tp.z;
    passDist = Math.hypot(pdx, pdz);
    if (passDist > 0.01) {
      dirX = pdx / passDist;
      dirZ = pdz / passDist;
    }
  }

  /* Scale pass speed by distance: short passes are softer, long passes harder */
  const speed = THREE.MathUtils.clamp(
    passDist > 0.01 ? passDist : PASS_SPEED_MAX,
    PASS_SPEED_MIN,
    PASS_SPEED_MAX,
  );

  /* Rapier physics impulse: set ball velocity along the pass direction.
     wakeUp = true via setLinvel second arg. Zero lift keeps it on the grass. */
  ballBody.setLinvel(new RAPIER.Vector3(dirX * speed, PASS_LOFT, dirZ * speed), true);
  ballBody.setAngvel(new RAPIER.Vector3(0, 0, 0), true);
  lastTouchTeam = 'blue';
  dribblingOwner = null;
  /* Brief re-capture cooldown so the passer doesn't immediately re-trap their own pass */
  playerPickupCooldown = PASS_RECAPTURE_COOLDOWN_S;
  /* Stop any teammate dribble so the pass-receive logic can take over */
  for (const t of blueTeammates) t.dribbling = false;

  /* Switch active player to the receiving teammate and transfer possession.
     Possession transfers immediately so the receiver can dribble once the ball
     arrives; the ball keeps its pass velocity until it reaches the receiver. */
  if (targetIdx !== null) {
    controlledPlayerId = targetIdx;
    dribblingOwner = targetIdx;
    playerPickupCooldown = 0;
  }
}

/* -------------------------------------------------------------
   Shot power bar: player-anchored screen position
   ------------------------------------------------------------- */
/* Project the controlled player's world position to screen space and place
   the shot power bar beneath them, clamped safely inside the viewport. */
function positionShotPowerBar(): void {
  const cp = getControlledPlayer();
  if (!cp) {
    shotPowerBar.style.opacity = '0';
    return;
  }

  shotBarWorld.set(cp.x, PLAYER_HEIGHT + 0.6, cp.z);
  camera.updateMatrixWorld();
  shotBarView.copy(camera.matrixWorld).invert();
  const screen = shotBarScreen
    .copy(shotBarWorld)
    .applyMatrix4(shotBarView)
    .applyMatrix4(camera.projectionMatrix);

  /* Behind the camera: hide the bar */
  if (screen.z > 1 || screen.z < -1) {
    shotPowerBar.style.opacity = '0';
    return;
  }

  const barWidth = 300;
  const barHeight = 18;
  const x = (screen.x * 0.5 + 0.5) * window.innerWidth;
  const y = (1 - (screen.y * 0.5 + 0.5)) * window.innerHeight;

  /* Beneath the player on screen, clamped inside the viewport bounds */
  const barX = Math.max(0, Math.min(window.innerWidth - barWidth, x - barWidth / 2));
  const barY = Math.max(0, Math.min(window.innerHeight - barHeight, y + 30));

  shotPowerBar.style.opacity = '1';
  shotPowerBar.style.left = `${barX}px`;
  shotPowerBar.style.top = `${barY}px`;
  shotPowerBar.style.transform = 'none';
}

window.addEventListener('keydown', (e) => {
  keys[e.key.toLowerCase()] = true;

  /* Space: start charging a shot. Ignore auto-repeat so the charge isn't reset. */
  if (e.code === 'Space' && !e.repeat) {
    isCharging = true;
    shotPower = 0;
  }

  /* F: ground pass when in possession or kicking range, otherwise a press tackle. */
  if (e.code === 'KeyF' && !e.repeat && gameState === 'playing') {
    const cp = getControlledPlayer();
    const tp = ballBody.translation();
    const distToBall = cp ? Math.hypot(tp.x - cp.x, tp.z - cp.z) : Infinity;
    if (controlledHasPossession() || distToBall < PASS_KICK_RANGE) {
      groundPass();
    } else {
      triggerTackle();
    }
  }

  if (e.key === 'tab' && gameState === 'playing' && switchDebounce <= 0) {
    /* Switch only when the ball is loose or with the Red team. */
    if (!isCharging && dribblingOwner === null) {
      switchControlledPlayerToNearestBall();
    }
    switchDebounce = SWITCH_DEBOUNCE_S;
  }
});
window.addEventListener('keyup', (e) => {
  keys[e.key.toLowerCase()] = false;
  if (e.code === 'Space' && isCharging && gameState === 'playing') {
    isCharging = false;
    takeShot(shotPower);
    shotPower = 0;
    /* Releasing Space always resets power and hides the shooting bar */
    shotPowerBar.style.opacity = '0';
    shotPowerFill.style.width = '0%';
  }
});

function controlledHasPossession(): boolean {
  if (dribblingOwner === 'player') return controlledPlayerId === 'starter';
  if (typeof dribblingOwner === 'number') return dribblingOwner === controlledPlayerId;
  /* Fallback: if the controlled player is within dribble range of the loose ball,
     they have de facto possession and can pass/dribble instead of tackling. */
  const cp = getControlledPlayer();
  const tp = ballBody.translation();
  if (cp && playerPickupCooldown <= 0 && Math.hypot(tp.x - cp.x, tp.z - cp.z) < DRIBBLE_RANGE) {
    return true;
  }
  return false;
}

function triggerTackle(): void {
  if (tackleCooldown > 0) return;
  const cp = getControlledPlayer();
  if (!cp) return;
  const tp = ballBody.translation();
  const distToBall = Math.hypot(tp.x - cp.x, tp.z - cp.z);

  /* Only tackle when not in possession (press action to win the ball back) */
  if (controlledHasPossession()) return;

  tackleCooldown = PLAYER_TACKLE_COOLDOWN_S;

  /* Lunge direction: toward ball if close, otherwise facing direction */
  let lungeX = Math.sin(cp.yaw);
  let lungeZ = -Math.cos(cp.yaw);
  if (distToBall < TACKLE_BALL_RANGE * 1.5) {
    const dx = tp.x - cp.x;
    const dz = tp.z - cp.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.01) {
      lungeX = dx / d;
      lungeZ = dz / d;
    }
  }

  /* Only the starter (dynamic body) lunges; teammates win the ball by touch */
  if (controlledPlayerId === 'starter') {
    tackleLungeTime = TACKLE_LUNGE_TIME;
    tackleRecoveryTime = TACKLE_RECOVERY_S;
    playerBody.setLinvel(
      new RAPIER.Vector3(lungeX * TACKLE_LUNGE_SPEED, 0, lungeZ * TACKLE_LUNGE_SPEED),
      true,
    );
  }

  if (distToBall < TACKLE_BALL_RANGE) {
    dribblingOwner = null;
    const bvel = ballBody.linvel();
    const touchDirX = Math.sin(cp.yaw);
    const touchDirZ = -Math.cos(cp.yaw);
    ballBody.setLinvel(
      new RAPIER.Vector3(
        bvel.x + touchDirX * TACKLE_TOUCH_SPEED,
        bvel.y,
        bvel.z + touchDirZ * TACKLE_TOUCH_SPEED,
      ),
      true,
    );
    if (distToBall < 0.9) {
      dribblingOwner = controlledPlayerId === 'starter' ? 'player' : controlledPlayerId;
      lastTouchTeam = 'blue';
    }
  }
}

/* Right-click tackle */
window.addEventListener('mousedown', (e) => {
  if (e.button === 2 && gameState === 'playing') {
    e.preventDefault();
    triggerTackle();
  }
});
/* -------------------------------------------------------------
   Three.js scene
   ------------------------------------------------------------- */
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x6ea8d0);
scene.fog = new THREE.Fog(0x6ea8d0, 40, 220);

const camera = new THREE.PerspectiveCamera(
  55,
  window.innerWidth / window.innerHeight,
  0.1,
  500,
);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

/* Single directional sun light with a 1024x1024 shadow map */
const sunLight = new THREE.DirectionalLight(0xffffff, 2.2);
sunLight.position.set(50, 90, 35);
sunLight.castShadow = true;
sunLight.shadow.mapSize.width = 1024;
sunLight.shadow.mapSize.height = 1024;
sunLight.shadow.camera = new THREE.OrthographicCamera(-90, 90, 90, -90, 0.5, 300);
sunLight.shadow.camera.updateProjectionMatrix();
sunLight.shadow.bias = -0.0005;
sunLight.target.position.set(0, 0, 0);
scene.add(sunLight);
scene.add(sunLight.target);

/* -------------------------------------------------------------
   Procedural pitch texture: grass stripes + white markings
   ------------------------------------------------------------- */
function createPitchTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = Math.round((canvas.width * PITCH_WIDTH) / PITCH_LENGTH);
  const ctx = canvas.getContext('2d')!;
  const sx = canvas.width / PITCH_LENGTH; // pixels per metre along X
  const sy = canvas.height / PITCH_WIDTH; // pixels per metre along Z
  const wx = (x: number) => (x + HALF_LENGTH) * sx;
  const wz = (z: number) => (z + HALF_WIDTH) * sy;
  const lineW = 0.12 * sx; // 12 cm white lines

  ctx.fillStyle = '#4e7c5e';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  /* Alternating mow stripes running the length of the pitch */
  const stripeCount = 10;
  for (let i = 0; i < stripeCount; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#4e7c5e' : '#467050';
    const y = (i * PITCH_WIDTH) / stripeCount;
    const h = PITCH_WIDTH / stripeCount;
    ctx.fillRect(wx(-HALF_LENGTH), wz(y), PITCH_LENGTH * sx, h * sy);
  }

  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = '#ffffff';
  ctx.lineWidth = lineW;
  ctx.lineCap = 'round';

  const rect = (x: number, z: number, w: number, d: number): void => {
    ctx.strokeRect(wx(x), wz(z), w * sx, d * sy);
  };

  /* Outer border: touchlines + goal lines */
  ctx.strokeRect(
    wx(-HALF_LENGTH),
    wz(-HALF_WIDTH),
    PITCH_LENGTH * sx,
    PITCH_WIDTH * sy,
  );
  /* Halfway line: runs side-to-side connecting the two touchlines,
     perpendicular to the goal-to-goal (X) direction. Runs along Z at x=0. */
  {
    ctx.beginPath();
    ctx.moveTo(wx(0), wz(-HALF_WIDTH));
    ctx.lineTo(wx(0), wz(HALF_WIDTH));
    ctx.stroke();
  }
  /* Center circle + center spot */
  {
    const radius = 9.15;
    ctx.beginPath();
    ctx.arc(wx(0), wz(0), radius * sx, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(wx(0), wz(0), 0.3 * sx, 0, Math.PI * 2);
    ctx.fill();
  }
  /* Penalty boxes: 16.5m deep x 40.32m wide, at each goal line (X axis) */
  rect(-HALF_LENGTH, -PENALTY_BOX_WIDTH / 2, 16.5, PENALTY_BOX_WIDTH);
  rect(HALF_LENGTH - 16.5, -PENALTY_BOX_WIDTH / 2, 16.5, PENALTY_BOX_WIDTH);
  /* Goal areas: 5.5m deep x 18.32m wide */
  rect(-HALF_LENGTH, -GOAL_AREA_WIDTH / 2, 5.5, GOAL_AREA_WIDTH);
  rect(HALF_LENGTH - 5.5, -GOAL_AREA_WIDTH / 2, 5.5, GOAL_AREA_WIDTH);
  /* Penalty spots: 11m from each goal line */
  {
    const r = 0.25 * sx;
    for (const x of [-HALF_LENGTH + 11, HALF_LENGTH - 11]) {
      ctx.beginPath();
      ctx.arc(wx(x), wz(0), r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  /* Corner arcs (1 m radius) */
  {
    const r = 1 * sx;
    for (const x of [-HALF_LENGTH, HALF_LENGTH]) {
      for (const z of [-HALF_WIDTH, HALF_WIDTH]) {
        ctx.beginPath();
        ctx.arc(wx(x), wz(z), r, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  return texture;
}

/* Pitch mesh */
{
  const geometry = new THREE.PlaneGeometry(PITCH_LENGTH, PITCH_WIDTH);
  geometry.rotateX(-Math.PI / 2);
  const pitch = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ map: createPitchTexture(), roughness: 0.9 }),
  );
  pitch.receiveShadow = true;
  scene.add(pitch);
}

/* -------------------------------------------------------------
   Goal posts with nets
   ------------------------------------------------------------- */
function createNet(
  width: number,
  height: number,
  depth: number,
  color: number,
): THREE.LineSegments {
  const verts: number[] = [];
  const vSegs = 8;
  const hSegs = 6;

  for (let i = 0; i <= vSegs; i++) {
    const z = -width / 2 + (width / vSegs) * i;
    verts.push(depth, 0, z, depth, height, z);
  }
  for (let i = 0; i <= hSegs; i++) {
    const y = (height / hSegs) * i;
    verts.push(depth, y, -width / 2, depth, y, width / 2);
  }
  /* Depth connectors giving the net a 3D box shape */
  for (const z of [-width / 2, 0, width / 2]) {
    for (const y of [0, height / 2, height]) {
      verts.push(0, y, z, depth, y, z);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(new Float32Array(verts), 3),
  );
  return new THREE.LineSegments(
    geometry,
    new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.4 }),
  );
}

function createGoal(side: number, color: number): THREE.Group {
  /* side = +1 -> goal at +X, side = -1 -> goal at -X */
  const group = new THREE.Group();
  group.position.set(side * HALF_LENGTH, 0, 0);
  if (side === -1) {
    group.rotation.y = Math.PI;
  }

  const mat = new THREE.MeshStandardMaterial({ color });
  const post = (z: number): THREE.Mesh => {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(GOAL_DEPTH, GOAL_HEIGHT, 0.3),
      mat,
    );
    m.position.set(GOAL_DEPTH / 2, GOAL_HEIGHT / 2, z);
    m.castShadow = true;
    return m;
  };
  group.add(post(-GOAL_WIDTH / 2));
  group.add(post(GOAL_WIDTH / 2));

  const bar = new THREE.Mesh(
    new THREE.BoxGeometry(GOAL_DEPTH, 0.3, GOAL_WIDTH + 0.5),
    mat,
  );
  bar.position.set(GOAL_DEPTH / 2, GOAL_HEIGHT + 0.15, 0);
  bar.castShadow = true;
  group.add(bar);

  group.add(createNet(GOAL_WIDTH + 0.5, GOAL_HEIGHT + 0.15, GOAL_DEPTH, color));

  scene.add(group);
  return group;
}

createGoal(1, 0xff0000); /* opponent's goal (+X) -> red */
createGoal(-1, 0x0000ff); /* player's goal (-X) -> blue */

/* -------------------------------------------------------------
   Ball mesh
   ------------------------------------------------------------- */
ballMesh = new THREE.Mesh(
  new THREE.SphereGeometry(BALL_RADIUS, 32, 32),
  new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }),
);
ballMesh.castShadow = true;
scene.add(ballMesh);

/* -------------------------------------------------------------
   Player: capsule mesh
   ------------------------------------------------------------- */
const playerMat = new THREE.MeshStandardMaterial({ color: 0x2b6cb0 });
playerMesh = new THREE.Mesh(
  new THREE.CapsuleGeometry(PLAYER_RADIUS, PLAYER_HEIGHT, 6, 16),
  playerMat,
);
playerMesh.position.copy(playerPos);
playerMesh.castShadow = true;
scene.add(playerMesh);

/* -------------------------------------------------------------
   Ground ring under the controlled player (flat ring at y=0.04)
   ------------------------------------------------------------- */
const ringGeometry = new THREE.RingGeometry(
  CONTROLLED_RING_RADIUS * 0.85,
  CONTROLLED_RING_RADIUS,
  32,
);
const ringMaterial = new THREE.MeshBasicMaterial({
  color: CONTROLLED_RING_COLOR,
  depthWrite: false,
  transparent: true,
  opacity: 0.9,
});
controlledRing = new THREE.Mesh(ringGeometry, ringMaterial);
controlledRing.rotation.x = -Math.PI / 2;
controlledRing.visible = false;
scene.add(controlledRing);

/* -------------------------------------------------------------
   Pitch line meshes (y=0.02, depthWrite: false, crisp white lines)
   ------------------------------------------------------------- */
const lineMaterial = new THREE.LineBasicMaterial({
  color: PITCH_LINE_COLOR,
  depthWrite: false,
});
function addLineMesh(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
): void {
  const pts = [new THREE.Vector3(x1, PITCH_LINE_Y, z1), new THREE.Vector3(x2, PITCH_LINE_Y, z2)];
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const mesh = new THREE.Line(geo, lineMaterial);
  scene.add(mesh);
}
function addRectMesh(x: number, z: number, w: number, d: number): void {
  addLineMesh(x, z, x + w, z);
  addLineMesh(x + w, z, x + w, z + d);
  addLineMesh(x + w, z + d, x, z + d);
  addLineMesh(x, z + d, x, z);
}

/* Touchlines (z = ±34) */
addLineMesh(-HALF_LENGTH, -HALF_WIDTH, HALF_LENGTH, -HALF_WIDTH);
addLineMesh(-HALF_LENGTH, HALF_WIDTH, HALF_LENGTH, HALF_WIDTH);
/* Goal lines (x = ±52.5) */
addLineMesh(-HALF_LENGTH, -HALF_WIDTH, -HALF_LENGTH, HALF_WIDTH);
addLineMesh(HALF_LENGTH, -HALF_WIDTH, HALF_LENGTH, HALF_WIDTH);
/* Halfway line (x = 0) */
addLineMesh(0, -HALF_WIDTH, 0, HALF_WIDTH);
/* Center circle (radius 9.15) */
{
  const radius = 9.15;
  const segs = 64;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    pts.push(new THREE.Vector3(radius * Math.cos(a), PITCH_LINE_Y, radius * Math.sin(a)));
  }
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  scene.add(new THREE.Line(geo, lineMaterial));
  /* center spot */
  const spotGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, PITCH_LINE_Y, 0),
    new THREE.Vector3(0, PITCH_LINE_Y, 0.01),
  ]);
  scene.add(new THREE.Line(spotGeo, lineMaterial));
}
/* Penalty boxes: 16.5m deep x 40.32m wide */
addRectMesh(-HALF_LENGTH, -PENALTY_BOX_WIDTH / 2, 16.5, PENALTY_BOX_WIDTH);
addRectMesh(HALF_LENGTH - 16.5, -PENALTY_BOX_WIDTH / 2, 16.5, PENALTY_BOX_WIDTH);
/* 6-yard boxes: 5.5m deep x 18.32m wide */
addRectMesh(-HALF_LENGTH, -GOAL_AREA_WIDTH / 2, 5.5, GOAL_AREA_WIDTH);
addRectMesh(HALF_LENGTH - 5.5, -GOAL_AREA_WIDTH / 2, 5.5, GOAL_AREA_WIDTH);
/* Penalty spots (±41.5, 0) */
{
  const spotGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-HALF_LENGTH + 11, PITCH_LINE_Y, 0),
    new THREE.Vector3(-HALF_LENGTH + 11, PITCH_LINE_Y, 0.01),
  ]);
  scene.add(new THREE.Line(spotGeo, lineMaterial));
  const spotGeo2 = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(HALF_LENGTH - 11, PITCH_LINE_Y, 0),
    new THREE.Vector3(HALF_LENGTH - 11, PITCH_LINE_Y, 0.01),
  ]);
  scene.add(new THREE.Line(spotGeo2, lineMaterial));
}

/* -------------------------------------------------------------
   Red AI: defenders + goalkeeper (kinematic bodies)
   ------------------------------------------------------------- */
type AIDefender = {
  body: RAPIER.RigidBody;
  mesh: THREE.Mesh;
  homeX: number;
  homeZ: number;
  idx: number;
  tackleCooldown: number;
};
const defenders: AIDefender[] = [];

for (let i = 0; i < AI_DEFENDER_COUNT; i++) {
  const homeX = 18 + i * 8; // 18, 26, 34 m — inside the red half
  const homeZ = -14 + i * 14; // -14, 0, 14 m
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.newKinematicPositionBased().setTranslation(
      homeX,
      PLAYER_HEIGHT / 2,
      homeZ,
    ),
  );
  world.createCollider(
    RAPIER.ColliderDesc.capsule(0.3, PLAYER_HEIGHT).setDensity(1),
    body,
  );
  const mesh = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.3, PLAYER_HEIGHT, 6, 12),
    new THREE.MeshStandardMaterial({ color: AI_DEFENDER_COLOR }),
  );
  mesh.castShadow = true;
  mesh.position.set(homeX, PLAYER_HEIGHT / 2, homeZ);
  scene.add(mesh);
  defenders.push({ body, mesh, homeX, homeZ, idx: i, tackleCooldown: 0 });
}

const keeperBody = world.createRigidBody(
  RAPIER.RigidBodyDesc.newKinematicPositionBased().setTranslation(
    KEEPER_X,
    PLAYER_HEIGHT / 2,
    0,
  ),
);
world.createCollider(
  RAPIER.ColliderDesc.capsule(0.3, PLAYER_HEIGHT),
  keeperBody,
);
const keeperMesh = new THREE.Mesh(
  new THREE.CapsuleGeometry(0.3, PLAYER_HEIGHT, 6, 12),
  new THREE.MeshStandardMaterial({ color: KEEPER_COLOR }),
);
keeperMesh.castShadow = true;
keeperMesh.position.set(KEEPER_X, PLAYER_HEIGHT / 2, 0);
scene.add(keeperMesh);

const keeper = {
  body: keeperBody,
  mesh: keeperMesh,
  blockCooldown: 0,
  diveTime: 0,
  diveDir: 1,
};

/* -------------------------------------------------------------
   Blue AI teammates (dynamic tactical anchors)
   ------------------------------------------------------------- */
type BlueTeammate = {
  body: RAPIER.RigidBody;
  mesh: THREE.Mesh;
  homeX: number;
  homeZ: number;
  idx: number;
  dribbling: boolean;
  passCooldown: number;
};
const blueTeammates: BlueTeammate[] = [];

for (let i = 0; i < BLUE_TEAMMATE_COUNT; i++) {
  const homeX = -18 - i * 10; // -18, -28 m — in blue half
  const homeZ = i === 0 ? -16 : 16; // wide channels
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.newKinematicPositionBased().setTranslation(
      homeX,
      PLAYER_HEIGHT / 2,
      homeZ,
    ),
  );
  world.createCollider(
    RAPIER.ColliderDesc.capsule(0.3, PLAYER_HEIGHT).setDensity(1),
    body,
  );
  const mesh = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.3, PLAYER_HEIGHT, 6, 12),
    new THREE.MeshStandardMaterial({ color: BLUE_TEAMMATE_COLOR }),
  );
  mesh.castShadow = true;
  mesh.position.set(homeX, PLAYER_HEIGHT / 2, homeZ);
  scene.add(mesh);

  blueTeammates.push({
    body,
    mesh,
    homeX,
    homeZ,
    idx: i,
    dribbling: false,
    passCooldown: 0,
  });
}

function resetToKickoff(): void {
  resetBall();
  playerPos.set(-7, PLAYER_HEIGHT / 2, 0);
  playerYaw = 0;
  controlledPlayerId = 'starter';
  playerBody.setTranslation({ x: -7, y: PLAYER_HEIGHT / 2, z: 0 }, true);
  playerBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
  playerMesh.position.copy(playerPos);
  for (const d of defenders) {
    d.body.setTranslation(
      { x: d.homeX, y: PLAYER_HEIGHT / 2, z: d.homeZ },
      true,
    );
    d.tackleCooldown = 0;
    d.mesh.position.set(d.homeX, PLAYER_HEIGHT / 2, d.homeZ);
  }
  keeper.body.setTranslation({ x: KEEPER_X, y: PLAYER_HEIGHT / 2, z: 0 }, true);
  keeper.blockCooldown = 0;
  keeper.diveTime = 0;
  keeper.mesh.position.set(KEEPER_X, PLAYER_HEIGHT / 2, 0);
  for (const t of blueTeammates) {
    t.body.setTranslation(
      { x: t.homeX, y: PLAYER_HEIGHT / 2, z: t.homeZ },
      true,
    );
    t.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    t.dribbling = false;
    t.passCooldown = 0;
    t.mesh.position.set(t.homeX, PLAYER_HEIGHT / 2, t.homeZ);
    t.mesh.rotation.y = 0;
  }
}

/* -------------------------------------------------------------
   Controlled player helpers
   ------------------------------------------------------------- */
function getControlledPlayer(): { x: number; z: number; yaw: number } | null {
  if (controlledPlayerId === 'starter') {
    return { x: playerPos.x, z: playerPos.z, yaw: playerYaw };
  }
  if (controlledPlayerId === null) return null;
  const t = blueTeammates[controlledPlayerId];
  if (!t) return null;
  const bp = t.body.translation();
  return { x: bp.x, z: bp.z, yaw: t.mesh.rotation.y };
}

function switchControlledPlayerToNearestBall(): void {
  if (dribblingOwner === 'player') return; // don't switch away from ball-carrier
  const tp = ballBody.translation();
  let bestIdx: number | null = null;
  let bestDist = Infinity;
  // starter
  const d0 = Math.hypot(tp.x - playerPos.x, tp.z - playerPos.z);
  if (d0 < bestDist) { bestDist = d0; bestIdx = -1; } // -1 = starter sentinel
  // teammates
  for (let i = 0; i < blueTeammates.length; i++) {
    const bp = blueTeammates[i].body.translation();
    const d = Math.hypot(tp.x - bp.x, tp.z - bp.z);
    if (d < bestDist) { bestDist = d; bestIdx = i; }
  }
  controlledPlayerId = bestIdx === -1 ? 'starter' : bestIdx;
}

/* -------------------------------------------------------------
   Red AI: defenders + goalkeeper
   ------------------------------------------------------------- */
function updateAI(dt: number): void {
  const tp = ballBody.translation();
  const ballInRedHalf = tp.x > 0;
  for (const d of defenders) {
    d.tackleCooldown = Math.max(0, d.tackleCooldown - dt);
    const bp = d.body.translation();

    let targetX = d.homeX;
    let targetZ: number;
    if (ballInRedHalf) {
      /* Press the ball when it enters the red half, clamped to the defensive zone */
      /* Press the ball when it enters the red half, clamped to the pitch white lines */
      targetX = THREE.MathUtils.clamp(tp.x, -HALF_LENGTH, HALF_LENGTH);
      targetZ = THREE.MathUtils.clamp(tp.z, -HALF_WIDTH, HALF_WIDTH);
    } else {
      /* Patrol the defensive zone */
      targetZ = d.homeZ + Math.sin(gameTime * 0.75 + d.idx * 2) * 5;
    }

    const dx = targetX - bp.x;
    const dz = targetZ - bp.z;
    const dist = Math.hypot(dx, dz);
    const moveDist = AI_SPEED * FIXED_DT;
    if (dist > moveDist) {
      const scale = moveDist / dist;
      d.body.setNextKinematicTranslation(
        new RAPIER.Vector3(bp.x + dx * scale, bp.y, bp.z + dz * scale),
      );
      d.mesh.rotation.y = Math.atan2(dx, -dz);
    } else if (dist > 0.01) {
      d.body.setNextKinematicTranslation(
        new RAPIER.Vector3(targetX, bp.y, targetZ),
      );
      d.mesh.rotation.y = Math.atan2(dx, -dz);
    }

    /* Tackle: if within ~1.2 m of the ball, clear it toward the blue goal (-X) */
    const bdx = bp.x - tp.x;
    const bdz = bp.z - tp.z;
    if (
      setPieceState === null &&
      ballInRedHalf &&
      Math.hypot(bdx, bdz) < TACKLE_RANGE &&
      d.tackleCooldown <= 0
    ) {
      const vel = ballBody.linvel();
      ballBody.setLinvel(
        new RAPIER.Vector3(-TACKLE_CLEAR_SPEED, 3, vel.z * 0.5),
        true,
      );
      d.tackleCooldown = TACKLE_COOLDOWN_S;
      if (dribblingOwner === 'player') {
        dribblingOwner = null;
        playerPickupCooldown = PICKUP_COOLDOWN_S;
      } else if (typeof dribblingOwner === 'number') {
        dribblingOwner = null;
      }
      lastTouchTeam = 'red';
    }
    d.mesh.position.set(bp.x, PLAYER_HEIGHT / 2, bp.z);
  }
}

function updateGoalkeeper(dt: number): void {
  const tp = ballBody.translation();
  const bp = keeper.body.translation();
  keeper.blockCooldown = Math.max(0, keeper.blockCooldown - dt);
  if (keeper.diveTime > 0) {
    keeper.diveTime = Math.max(0, keeper.diveTime - dt);
  }

  /* Smoothly track the ball's Z along the goal mouth, clamped inside the posts */
  const targetZ = THREE.MathUtils.clamp(tp.z, KEEPER_Z_MIN, KEEPER_Z_MAX);
  const alpha = 1 - Math.exp(-KEEPER_SPEED * dt);
  const nextX = THREE.MathUtils.lerp(bp.x, KEEPER_X, alpha);
  const nextZ = THREE.MathUtils.lerp(bp.z, targetZ, alpha);
  /* Keep the goalkeeper inside the pitch white lines (±HALF_LENGTH, ±HALF_WIDTH) */
  const { x: kx, z: kz } = clampToPitch(nextX, nextZ);
  keeper.body.setNextKinematicTranslation(
    new RAPIER.Vector3(kx, bp.y, kz),
  );

  /* Block: if the ball comes within ~2.0 m, clear it away from the goal (-X) */
  const kdx = bp.x - tp.x;
  const kdz = bp.z - tp.z;
  if (
    setPieceState === null &&
    tp.x > 44 &&
    Math.hypot(kdx, kdz) < KEEPER_BLOCK_RANGE &&
    keeper.blockCooldown <= 0
  ) {
    const side = kdz > 0 ? 1 : -1;
    ballBody.setLinvel(
      new RAPIER.Vector3(-KEEPER_CLEAR_SPEED, 5, side * 3.5),
      true,
    );
    keeper.blockCooldown = 1.0;
    keeper.diveTime = 0.5;
    keeper.diveDir = side;
    if (dribblingOwner === 'player') {
      dribblingOwner = null;
      playerPickupCooldown = PICKUP_COOLDOWN_S;
    } else if (typeof dribblingOwner === 'number') {
      dribblingOwner = null;
    }
    lastTouchTeam = 'red';
  }

  /* Visual dive lean */
  const bp2 = keeper.body.translation();
  let mx = bp2.x;
  let my = PLAYER_HEIGHT / 2;
  let mz = bp2.z;
  if (keeper.diveTime > 0) {
    const arc = Math.sin((1 - keeper.diveTime / 0.5) * Math.PI);
    mx += keeper.diveDir * arc * 1.6;
    my -= arc * 0.5;
    keeper.mesh.rotation.z = keeper.diveDir * arc * 0.6;
  } else {
    keeper.mesh.rotation.z = 0;
  }
  keeper.mesh.position.set(mx, my, mz);
}
/* -------------------------------------------------------------
   Match HUD: FC 27 broadcast-style scoreboard (top-left)
   ------------------------------------------------------------- */
const hudStyle = document.createElement('style');
hudStyle.textContent = `
  #match-hud {
    position: fixed;
    top: 14px;
    left: 14px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    pointer-events: none;
    z-index: 1000;
    font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  }
  #match-hud .hud-bar {
    display: flex;
    align-items: center;
    gap: 10px;
    background: rgba(0, 0, 0, 0.55);
    padding: 7px 14px 7px 10px;
    border-radius: 10px;
    backdrop-filter: blur(6px);
    border: 1px solid rgba(255, 255, 255, 0.25);
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.35);
  }
  #match-hud .hud-team {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 13px;
    font-weight: 800;
    letter-spacing: 1.6px;
    color: rgba(255, 255, 255, 0.9);
    text-transform: uppercase;
    text-shadow: 0 1px 3px rgba(0, 0, 0, 0.6);
  }
  #match-hud .hud-badge {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    box-shadow: 0 0 6px currentColor;
  }
  #match-hud .hud-score {
    font-size: 26px;
    font-weight: 900;
    color: #ffffff;
    text-shadow: 0 2px 6px rgba(0, 0, 0, 0.7);
    min-width: 22px;
    text-align: center;
  }
  #match-hud .hud-sep {
    font-size: 20px;
    font-weight: 900;
    color: rgba(255, 255, 255, 0.45);
    margin: 0 4px;
  }
  #match-hud .hud-timer-pill {
    margin-left: 14px;
    padding: 4px 14px;
    background: #ffffff;
    color: #111;
    font-size: 20px;
    font-weight: 900;
    letter-spacing: 0.5px;
    border-radius: 20px;
    text-shadow: none;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.4);
    font-variant-numeric: tabular-nums;
  }
  #full-time {
    display: none;
    position: fixed;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    flex-direction: column;
    align-items: center;
    gap: 14px;
    background: rgba(0, 0, 0, 0.82);
    color: #ffffff;
    padding: 34px 52px;
    border-radius: 14px;
    border: 2px solid #ffd700;
    z-index: 1001;
    text-align: center;
    font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  }
  #full-time h2 {
    margin: 0;
    font-size: 42px;
    font-weight: 900;
    letter-spacing: 3px;
    text-transform: uppercase;
    text-shadow: 0 2px 8px rgba(0, 0, 0, 0.6);
  }
  #full-time #full-time-score {
    font-size: 26px;
    font-weight: 800;
    margin: 0;
    color: #ffd700;
  }
  #full-time button {
    margin-top: 6px;
    padding: 10px 26px;
    font-size: 17px;
    font-weight: 700;
    color: #111;
    background: #ffd700;
    border: none;
    border-radius: 8px;
    cursor: pointer;
    pointer-events: auto;
  }
  #full-time button:hover {
    background: #ecc41a;
  }
  #match-hud .hud-possession {
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 1.2px;
    color: #ffffff;
    text-transform: uppercase;
    text-shadow: 0 2px 6px rgba(0, 0, 0, 0.7);
    margin-top: 6px;
  }
  .hud-pos-dot {
    display: inline-block;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    margin-right: 6px;
    box-shadow: 0 0 8px currentColor;
  }
`;
document.head.appendChild(hudStyle);

const hud = document.createElement('div');
hud.id = 'match-hud';
hud.innerHTML = `
  <div class="hud-bar">
    <div class="hud-team">
      <span class="hud-badge" style="background:#00ffff;"></span>
      <span class="hud-code">BLU</span>
      <span class="hud-score" id="hud-blue-score">0</span>
    </div>
    <div class="hud-sep">&#8212;</div>
    <div class="hud-team">
      <span class="hud-score" id="hud-red-score">0</span>
      <span class="hud-code">RED</span>
      <span class="hud-badge" style="background:#ff0000;"></span>
    </div>
    <div class="hud-timer-pill" id="hud-timer">03:00</div>
  </div>
  <div class="hud-possession"><span class="hud-pos-dot" id="hud-pos-dot"></span><span id="hud-possession">BALL LOOSE</span></div>
`;
document.body.appendChild(hud);

const fullTime = document.createElement('div');
fullTime.id = 'full-time';
fullTime.innerHTML = `
  <h2>FULL TIME</h2>
  <p id="full-time-score">BLUE 0 &#8212; 0 RED</p>
  <button id="play-again">Play Again</button>
`;
document.body.appendChild(fullTime);

const hudBlueScore = document.getElementById('hud-blue-score')!;
const hudRedScore = document.getElementById('hud-red-score')!;
const hudTimer = document.getElementById('hud-timer')!;
const hudPossession = document.getElementById('hud-possession')!;
const hudPossessionDot = document.getElementById('hud-pos-dot')!;
const fullTimeScoreEl = document.getElementById('full-time-score')!;
const playAgainBtn = document.getElementById('play-again')!;
let lastTimerSecond = Math.floor(matchTime);

function updateScoreboard(): void {
  hudBlueScore.textContent = String(blueScore);
  hudRedScore.textContent = String(redScore);
  const m = Math.floor(Math.max(0, matchTime) / 60);
  const s = Math.floor(Math.max(0, matchTime) % 60);
  hudTimer.textContent = `${m}:${s.toString().padStart(2, '0')}`;
}

function updatePossessionHUD(): void {
  if (dribblingOwner === 'player' || typeof dribblingOwner === 'number') {
    hudPossessionDot.style.background = '#00ffff';
    hudPossessionDot.style.boxShadow = '0 0 8px #00ffff';
    hudPossession.textContent = 'BLUE IN POSSESSION';
    hudPossession.style.color = '#00ffff';
  } else {
    hudPossessionDot.style.background = '#ffffff';
    hudPossessionDot.style.boxShadow = '0 0 8px #ffffff';
    hudPossession.textContent = 'BALL LOOSE';
    hudPossession.style.color = '#ffffff';
  }
}

function showFullTime(): void {
  fullTimeScoreEl.textContent = `BLUE ${blueScore} — ${redScore} RED`;
  fullTime.style.display = 'flex';
}

playAgainBtn.addEventListener('click', () => {
  blueScore = 0;
  redScore = 0;
  matchTime = MATCH_DURATION;
  gameState = 'playing';
  fullTime.style.display = 'none';
  updateScoreboard();
  resetToKickoff();
});
/* -------------------------------------------------------------
   GOAL! banner overlay
   ------------------------------------------------------------- */
const goalBanner = document.createElement('div');
goalBanner.textContent = 'GOAL!';
goalBanner.style.position = 'fixed';
goalBanner.style.top = '50%';
goalBanner.style.left = '50%';
goalBanner.style.transform = 'translate(-50%, -50%)';
goalBanner.style.fontSize = '56px';
goalBanner.style.fontWeight = '900';
goalBanner.style.color = '#ffd700';
goalBanner.style.textShadow = '3px 3px 0 #000, 6px 6px 0 rgba(0,0,0,0.2)';
goalBanner.style.pointerEvents = 'none';
goalBanner.style.zIndex = '1000';
goalBanner.style.opacity = '0';
goalBanner.style.transition = 'opacity 0.25s ease';
document.body.appendChild(goalBanner);

/* Shot power bar overlay */
const shotPowerBar = document.createElement('div');
shotPowerBar.style.position = 'fixed';
shotPowerBar.style.width = '360px';
shotPowerBar.style.height = '10px';
shotPowerBar.style.background = 'rgba(0,0,0,0.35)';
shotPowerBar.style.border = '2px solid #fff';
shotPowerBar.style.borderRadius = '9px';
shotPowerBar.style.overflow = 'hidden';
shotPowerBar.style.pointerEvents = 'none';
shotPowerBar.style.zIndex = '1000';
/* Hidden by default: only appears while Space is held */
shotPowerBar.style.opacity = '0';
shotPowerBar.style.transition = 'opacity 0.2s ease';
document.body.appendChild(shotPowerBar);

const shotPowerFill = document.createElement('div');
shotPowerFill.style.width = '0%';
shotPowerFill.style.height = '100%';
shotPowerFill.style.background = '#ffd700';
shotPowerFill.style.transition = 'width 0.05s linear';
shotPowerBar.appendChild(shotPowerFill);

function showGoalBanner(): void {
  goalBanner.style.opacity = '1';
  goalCooldown = GOAL_BANNER_MS / 1000;
}

/* -------------------------------------------------------------
    Throw-in banner overlay
    ------------------------------------------------------------- */
const throwInBanner = document.createElement('div');
throwInBanner.textContent = 'THROW-IN';
throwInBanner.style.position = 'fixed';
throwInBanner.style.top = '50%';
throwInBanner.style.left = '50%';
throwInBanner.style.transform = 'translate(-50%, -50%)';
throwInBanner.style.fontSize = '40px';
throwInBanner.style.fontWeight = '900';
throwInBanner.style.color = '#ffd700';
throwInBanner.style.textShadow = '2px 2px 0 #000, 4px 4px 0 rgba(0,0,0,0.2)';
throwInBanner.style.pointerEvents = 'none';
throwInBanner.style.zIndex = '1000';
throwInBanner.style.opacity = '0';
throwInBanner.style.transition = 'opacity 0.25s ease';
document.body.appendChild(throwInBanner);

function showThrowInBanner(): void {
  throwInBanner.style.opacity = '1';
  throwInCooldown = THROW_IN_BANNER_MS / 1000;
}

/* -------------------------------------------------------------
   Angled sideline broadcast camera: lerps toward ball X/Z
   ------------------------------------------------------------- */
const cameraPosition = new THREE.Vector3(0, CAMERA_HEIGHT, CAMERA_SIDELINE_OFFSET);
camera.position.copy(cameraPosition);
camera.lookAt(0, 0.5, 0);

const camTarget = new THREE.Vector3();
const lookTarget = new THREE.Vector3();

function updateCamera(
  dt: number,
  playerX: number,
  playerZ: number,
  ballX: number,
  ballZ: number,
): void {
  /* Broadcast camera locked to the positive-Z touchline sideline.
     Never placed behind a goal looking down the X-axis. */

  /* Blend 70% player / 30% ball when the ball is within ~8 m */
  const distSq = (ballX - playerX) ** 2 + (ballZ - playerZ) ** 2;
  const blend = distSq < 8 * 8 ? 0.3 : 0;
  const targetX = THREE.MathUtils.lerp(playerX, ballX, blend);
  const targetZ = THREE.MathUtils.lerp(playerZ, ballZ, blend);

  camTarget.set(
    Math.max(-78, Math.min(78, targetX)),
    CAMERA_HEIGHT,
    targetZ + CAMERA_SIDELINE_OFFSET,
  );

  const alpha = 1 - Math.exp(-CAMERA_LERP_SPEED * dt);

  /* Smooth position lerp, never snaps or jitters */
  cameraPosition.x = THREE.MathUtils.lerp(cameraPosition.x, camTarget.x, alpha);
  cameraPosition.y = THREE.MathUtils.lerp(cameraPosition.y, camTarget.y, alpha);
  cameraPosition.z = THREE.MathUtils.lerp(cameraPosition.z, camTarget.z, alpha);
  camera.position.copy(cameraPosition);

  /* Smooth look-at target */
  lookTarget.x = THREE.MathUtils.lerp(lookTarget.x, targetX, alpha);
  lookTarget.y = 0.6;
  lookTarget.z = THREE.MathUtils.lerp(lookTarget.z, targetZ, alpha);
  camera.lookAt(lookTarget);
}

/* Clamp a world x/z position so it never leaves the pitch white lines:
   x in [-HALF_LENGTH, +HALF_LENGTH], z in [-HALF_WIDTH, +HALF_WIDTH].
   Positions may sit exactly on the line but never outside.
   The ball is intentionally NOT clamped: it may cross touchlines and goal
   lines to trigger throw-ins, goal kicks and corners. */
function clampToPitch(x: number, z: number): { x: number; z: number } {
  return {
    x: THREE.MathUtils.clamp(x, -HALF_LENGTH, HALF_LENGTH),
    z: THREE.MathUtils.clamp(z, -HALF_WIDTH, HALF_WIDTH),
  };
}

/* -------------------------------------------------------------
   Fixed-timestep main loop
   ------------------------------------------------------------- */
let lastTime = performance.now();
let accumulator = 0;

function animate(now: number): void {
  const dt = Math.min((now - lastTime) / 1000, 0.25);
  lastTime = now;
  accumulator += dt;

  /* -----------------------------------------------------------
     Player movement (per-frame, X/Z plane)
     ----------------------------------------------------------- */
  if (gameState === 'playing') {
    /* Movement target for the controlled Blue player (starter or a teammate) */
    const cp = getControlledPlayer();
    const isStarter = controlledPlayerId === 'starter';

    if (isStarter) {
      /* Sync playerBody with playerPos at start of frame */
      const pbp = playerBody.translation();
      playerPos.x = pbp.x;
      playerPos.z = pbp.z;
    }

    let moveX = 0;
    let moveZ = 0;
    if (keys.w || keys.arrowup) moveZ -= 1; // toward far touchline (-Z)
    if (keys.s || keys.arrowdown) moveZ += 1; // toward near touchline (+Z)
    if (keys.a || keys.arrowleft) moveX -= 1; // toward blue/left goal (-X)
    if (keys.d || keys.arrowright) moveX += 1; // toward red/right goal (+X)

    /* No controlled player this frame (e.g. AI takes a goal kick/corner):
       skip controlled movement so a null player cannot be dereferenced. */
    if (cp) {
      let cx = cp.x;
      let cz = cp.z;
      let cyaw = cp.yaw;

      const len = Math.sqrt(moveX * moveX + moveZ * moveZ);
      if (len > 0 && tackleLungeTime <= 0) {
        moveX /= len;
        moveZ /= len;
        const speed = keys.shift ? PLAYER_SPRINT_SPEED : PLAYER_SPEED;
        cx += moveX * speed * dt;
        cz += moveZ * speed * dt;
        cyaw = Math.atan2(moveX, -moveZ);
      }

      /* Clamp inside the pitch white lines: players may stand on the line,
         but never outside [-HALF_LENGTH, +HALF_LENGTH] x [-HALF_WIDTH, +HALF_WIDTH]. */
      ({ x: cx, z: cz } = clampToPitch(cx, cz));

      /* Apply back to the controlled player */
      if (isStarter) {
        playerPos.set(cx, PLAYER_HEIGHT / 2, cz);
        playerYaw = cyaw;
        playerBody.setTranslation({ x: cx, y: PLAYER_HEIGHT / 2, z: cz }, true);
        playerMesh.position.set(playerPos.x, PLAYER_HEIGHT / 2, playerPos.z);
        playerMesh.rotation.y = playerYaw;
      } else {
        const t = blueTeammates[controlledPlayerId as number];
        t.body.setNextKinematicTranslation(
          new RAPIER.Vector3(cx, PLAYER_HEIGHT / 2, cz),
        );
        t.mesh.position.set(cx, PLAYER_HEIGHT / 2, cz);
        t.mesh.rotation.y = cyaw;
      }
    }
  }

  while (accumulator >= FIXED_DT) {
    world.step();
    accumulator -= FIXED_DT;
    gameTime += FIXED_DT;

    const tp = ballBody.translation();

    /* Possession / sticky dribbling + rolling resistance, applied each fixed 60 Hz step */
    const vel = ballBody.linvel();

    /* Pickup: the controlled Blue player approaches the loose ball.
       Suppressed during set pieces so the AI kick isn't immediately re-trapped. */
    const cp = getControlledPlayer();
    if (
      setPieceState === null &&
      dribblingOwner === null &&
      playerPickupCooldown <= 0 &&
      cp &&
      Math.hypot(tp.x - cp.x, tp.z - cp.z) < DRIBBLE_RANGE
    ) {
      dribblingOwner = controlledPlayerId === 'starter' ? 'player' : controlledPlayerId;
      lastTouchTeam = 'blue';
    }

    if (dribblingOwner === 'player') {
      /* Anchor the ball ~0.75m ahead of the player's facing direction */
      const fdir = new THREE.Vector3(Math.sin(playerYaw), 0, -Math.cos(playerYaw));
      const targetX = playerPos.x + fdir.x * DRIBBLE_DISTANCE;
      const targetZ = playerPos.z + fdir.z * DRIBBLE_DISTANCE;

      /* Move ball with player: set position directly */
      ballBody.setTranslation({ x: targetX, y: BALL_RADIUS, z: targetZ }, true);
      ballBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
      ballBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
    } else if (typeof dribblingOwner === 'number') {
      /* Anchor the ball ahead of the dribbling teammate's facing once it's close.
         Until then, let the pass velocity carry the ball to the receiver. */
      const t = blueTeammates[dribblingOwner];
      const bp = t.body.translation();
      const distToBall = Math.hypot(tp.x - bp.x, tp.z - bp.z);

      if (distToBall < DRIBBLE_DISTANCE * 4) {
        const fdir = new THREE.Vector3(
          Math.sin(t.mesh.rotation.y),
          0,
          -Math.cos(t.mesh.rotation.y),
        );
        ballBody.setTranslation(
          {
            x: bp.x + fdir.x * DRIBBLE_DISTANCE,
            y: BALL_RADIUS,
            z: bp.z + fdir.z * DRIBBLE_DISTANCE,
          },
          true,
        );
        ballBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
        ballBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
      }
      /* Otherwise the ball continues with its pass velocity toward the receiver */
    } else {
      /* Loose ball: rolling resistance only (no curl/spin) */
      ballBody.resetForces(true);

      /* Rolling resistance: slow the ball on the grass */
      const rollingResistance = 0.15;
      ballBody.addForce(
        new RAPIER.Vector3(
          -vel.x * rollingResistance,
          0,
          -vel.z * rollingResistance,
        ),
        true,
      );
    }

    /* Red AI: defenders + goalkeeper */
    if (gameState === 'playing') {
      updateAI(FIXED_DT);
      updateGoalkeeper(FIXED_DT);
    }

    /* -----------------------------------------------------------
       Player tackle / press lunge (fixed 60 Hz step)
       ----------------------------------------------------------- */
    if (gameState === 'playing') {
      tackleCooldown = Math.max(0, tackleCooldown - FIXED_DT);
      tackleLungeTime = Math.max(0, tackleLungeTime - FIXED_DT);
      tackleRecoveryTime = Math.max(0, tackleRecoveryTime - FIXED_DT);

      if (controlledPlayerId === 'starter') {
        if (tackleLungeTime > 0) {
          const lbp = playerBody.translation();
          playerPos.x = lbp.x;
          playerPos.z = lbp.z;

          const tp = ballBody.translation();
          const distToBall = Math.hypot(tp.x - playerPos.x, tp.z - playerPos.z);
          if (
            distToBall < TACKLE_BALL_RANGE &&
            dribblingOwner !== 'player'
          ) {
            dribblingOwner = null;
            const bvel = ballBody.linvel();
            const touchDirX = Math.sin(playerYaw);
            const touchDirZ = -Math.cos(playerYaw);
            ballBody.setLinvel(
              new RAPIER.Vector3(
                bvel.x + touchDirX * TACKLE_TOUCH_SPEED,
                bvel.y,
                bvel.z + touchDirZ * TACKLE_TOUCH_SPEED,
              ),
              true,
            );
            if (distToBall < 0.9) {
              dribblingOwner = 'player';
            }
          }
        } else if (tackleRecoveryTime > 0) {
          playerBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
        }
      }

      /* Keep the starter pinned at its last controlled position, inside the pitch white lines */
      playerPos.x = THREE.MathUtils.clamp(playerPos.x, -HALF_LENGTH, HALF_LENGTH);
      playerPos.z = THREE.MathUtils.clamp(playerPos.z, -HALF_WIDTH, HALF_WIDTH);
      playerBody.setTranslation({ x: playerPos.x, y: PLAYER_HEIGHT / 2, z: playerPos.z }, true);
    }

    /* -----------------------------------------------------------
       Blue AI teammates (fixed 60 Hz step)
       ----------------------------------------------------------- */
    if (gameState === 'playing') {
      const tp = ballBody.translation();

      for (const t of blueTeammates) {
        t.passCooldown = Math.max(0, t.passCooldown - FIXED_DT);
        const bp = t.body.translation();

        /* User-controlled Blue teammate: skip AI, the player drives them */
        if (controlledPlayerId !== null && controlledPlayerId !== 'starter' && t.idx === controlledPlayerId) {
          continue;
        }

        /* Tactical anchor based on ball position */
        let targetX = bp.x;
        let targetZ = bp.z;
        if (t.idx === 0) {
          /* Midfielder/winger: ahead in attacking channel (+X from ball) */
          targetX = THREE.MathUtils.clamp(tp.x + 12, -BLUE_TEAMMATE_X_CLAMP, BLUE_TEAMMATE_X_CLAMP);
          targetZ = THREE.MathUtils.clamp(tp.z - 8, -BLUE_TEAMMATE_Z_CLAMP, BLUE_TEAMMATE_Z_CLAMP);
        } else {
          /* Deeper support player */
          targetX = THREE.MathUtils.clamp(tp.x - 6, -BLUE_TEAMMATE_X_CLAMP, BLUE_TEAMMATE_X_CLAMP);
          targetZ = THREE.MathUtils.clamp(tp.z + 8, -BLUE_TEAMMATE_Z_CLAMP, BLUE_TEAMMATE_Z_CLAMP);
        }

        /* Separation from other blue teammates */
        let sepX = 0;
        let sepZ = 0;
        for (const other of blueTeammates) {
          if (other === t) continue;
          const obp = other.body.translation();
          const dx = bp.x - obp.x;
          const dz = bp.z - obp.z;
          const d = Math.hypot(dx, dz);
          if (d > 0 && d < BLUE_TEAMMATE_SEPARATION) {
            const push = (BLUE_TEAMMATE_SEPARATION - d) / BLUE_TEAMMATE_SEPARATION;
            sepX += (dx / d) * push * BLUE_TEAMMATE_SEPARATION_FORCE;
            sepZ += (dz / d) * push * BLUE_TEAMMATE_SEPARATION_FORCE;
          }
        }

        /* Ball handling: dribble or pass */
        const distToBall = Math.hypot(tp.x - bp.x, tp.z - bp.z);
        const playerDist = Math.hypot(tp.x - playerPos.x, tp.z - playerPos.z);

        if (
          !t.dribbling &&
          dribblingOwner === null &&
          distToBall < DRIBBLE_RANGE
        ) {
          /* The controlled player has first claim on a loose ball */
          const cp = getControlledPlayer();
          const cpDist = cp ? Math.hypot(tp.x - cp.x, tp.z - cp.z) : Infinity;
          if (cpDist < DRIBBLE_RANGE) continue;
          t.dribbling = true;
          dribblingOwner = t.idx;
          controlledPlayerId = t.idx; // lock control to the ball-carrier
          lastTouchTeam = 'blue';
        }

        if (t.dribbling && dribblingOwner === null) {
          /* Advance toward Red goal (+X) */
          targetX = THREE.MathUtils.clamp(bp.x + BLUE_TEAMMATE_SPEED * FIXED_DT, -BLUE_TEAMMATE_X_CLAMP, BLUE_TEAMMATE_X_CLAMP);
          /* If pressured or close to player, pass */
          const redNear = defenders.some(d => {
            const dbp = d.body.translation();
            return Math.hypot(dbp.x - bp.x, dbp.z - bp.z) < 6;
          });
          if (redNear || playerDist < BLUE_TEAMMATE_PASS_RANGE) {
            const passDirX = playerPos.x - bp.x;
            const passDirZ = playerPos.z - bp.z;
            const pdist = Math.hypot(passDirX, passDirZ);
            if (pdist > 0.01) {
              ballBody.setLinvel(
                new RAPIER.Vector3(
                  (passDirX / pdist) * BLUE_TEAMMATE_DRIBBLE_SPEED_CAP,
                  2,
                  (passDirZ / pdist) * BLUE_TEAMMATE_DRIBBLE_SPEED_CAP,
                ),
                true,
              );
              dribblingOwner = null;
              t.dribbling = false;
              t.passCooldown = 1.0;
            }
          }
        }

        /* Move teammate toward target, clamped to the pitch white lines */
        const dx = targetX + sepX - bp.x;
        const dz = targetZ + sepZ - bp.z;
        const dist = Math.hypot(dx, dz);
        const moveDist = BLUE_TEAMMATE_SPEED * FIXED_DT;
        let nx = bp.x;
        let nz = bp.z;
        if (dist > moveDist) {
          const scale = moveDist / dist;
          nx = bp.x + dx * scale;
          nz = bp.z + dz * scale;
        } else if (dist > 0.01) {
          nx = targetX + sepX;
          nz = targetZ + sepZ;
        }
        ({ x: nx, z: nz } = clampToPitch(nx, nz));
        if (dist > 0.01) {
          t.body.setNextKinematicTranslation(
            new RAPIER.Vector3(nx, bp.y, nz),
          );
          t.mesh.rotation.y = Math.atan2(dx, -dz);
        }

        /* Visual update */
        const nbp = t.body.translation();
        t.mesh.position.set(nbp.x, PLAYER_HEIGHT / 2, nbp.z);
      }
    }

    /* Goal line (x axis) between the posts (z axis) under the crossbar (y axis). */
    const crossedGoalLine = Math.abs(tp.x) >= HALF_LENGTH;
    const betweenPosts = Math.abs(tp.z) <= GOAL_WIDTH / 2;
    const underCrossbar = tp.y <= GOAL_HEIGHT + BALL_RADIUS;

    if (gameState === 'playing' && goalCooldown <= 0) {
      if (crossedGoalLine && betweenPosts && underCrossbar) {
        if (tp.x >= HALF_LENGTH) {
          blueScore++; // ball crossed into the red (+X) goal -> BLUE (player) scores
        } else {
          redScore++; // ball crossed into the blue (-X) goal -> RED (AI) scores
        }
        updateScoreboard();
        showGoalBanner();
        goalCooldown = GOAL_BANNER_MS / 1000;
        resetToKickoff();
      } else if (Math.abs(tp.x) > HALF_LENGTH && throwInCooldown <= 0) {
        /* Ball went past a goal line outside the 7.32 m goal mouth.
           Goal kick: attacking team last touched. Corner kick: defending team last touched. */
        const signX = tp.x >= 0 ? 1 : -1; // +1 = Red goal line (+X), -1 = Blue goal line (-X)
        const overRedGoal = signX === 1;

        const blueAttacking = lastTouchTeam === 'blue' && overRedGoal; // Blue attacked, put it over Red goal
        const redAttacking = lastTouchTeam === 'red' && !overRedGoal;  // Red attacked, put it over Blue goal

        if (blueAttacking || redAttacking) {
          /* ---------------- GOAL KICK ---------------- */
          const placeX = signX * 47.5;
          const placeZ = THREE.MathUtils.clamp(Math.sign(tp.z) * 5.5 || 0, -GOAL_AREA_WIDTH / 2, GOAL_AREA_WIDTH / 2);
          ballBody.setTranslation({ x: placeX, y: BALL_RADIUS, z: placeZ }, true);
          ballBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
          ballBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
          throwInBanner.textContent = 'GOAL KICK';
          showThrowInBanner();
          throwInCooldown = THROW_IN_BANNER_MS / 1000;

          if (!overRedGoal) {
            /* Blue defends: Blue player takes the goal kick (signX is -1 here) */
            dribblingOwner = 'player';
            controlledPlayerId = 'starter';
            playerPickupCooldown = 0;
            playerPos.set(signX * 49.5, PLAYER_HEIGHT / 2, placeZ);
            playerYaw = Math.PI / 2;
            playerBody.setTranslation({ x: playerPos.x, y: PLAYER_HEIGHT / 2, z: playerPos.z }, true);
            playerMesh.position.set(playerPos.x, PLAYER_HEIGHT / 2, playerPos.z);
            playerMesh.rotation.y = playerYaw;
          } else {
            /* Red defends: Red AI takes the goal kick */
            dribblingOwner = null;
            controlledPlayerId = null;
            setPieceState = 'goal_kick';
            /* Clear the ball away from the Red goal (+X) toward the field (-X) */
            ballBody.setLinvel(new RAPIER.Vector3(-KEEPER_CLEAR_SPEED, 3, 0), true);
          }
        } else {
          /* ---------------- CORNER KICK ---------------- */
          const placeZ = Math.sign(tp.z) * 33.5 || 33.5;
          const placeX = signX * 52.0;
          ballBody.setTranslation({ x: placeX, y: BALL_RADIUS, z: placeZ }, true);
          ballBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
          ballBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
          throwInBanner.textContent = 'CORNER KICK';
          showThrowInBanner();
          throwInCooldown = THROW_IN_BANNER_MS / 1000;

          if (overRedGoal && lastTouchTeam === 'red') {
            /* Red put it over their own goal -> CORNER for Blue (attacking) */
            dribblingOwner = 'player';
            controlledPlayerId = 'starter';
            playerPickupCooldown = 0;
            /* Position Blue player near the corner, facing into the pitch (signX is 1 here) */
            const cornerX = signX * 50.0;
            const cornerZ = placeZ - signX * 3;
            playerPos.set(cornerX, PLAYER_HEIGHT / 2, cornerZ);
            playerYaw = -Math.PI / 2;
            playerBody.setTranslation({ x: playerPos.x, y: PLAYER_HEIGHT / 2, z: playerPos.z }, true);
            playerMesh.position.set(playerPos.x, PLAYER_HEIGHT / 2, playerPos.z);
            playerMesh.rotation.y = playerYaw;
          } else {
            /* Blue put it over their own goal -> CORNER for Red (AI takes it) */
            dribblingOwner = null;
            controlledPlayerId = null;
            setPieceState = 'corner_kick';
            /* Red AI corner kick: kick the ball into play from the corner */
            const cornerKickDirX = -signX; // away from goal line, into the field
            const cornerKickDirZ = -Math.sign(tp.z) * 0.5; // slightly toward center
            ballBody.setLinvel(
              new RAPIER.Vector3(cornerKickDirX * 14, 4, cornerKickDirZ * 8),
              true,
            );
          }
        }
      } else if (Math.abs(tp.z) > BALL_IN_PLAY_Z && Math.abs(tp.x) <= HALF_LENGTH && throwInCooldown <= 0) {
        /* Throw-in: ball crossed touchline (not a goal) */
        const signZ = tp.z > 0 ? 1 : -1;
        const placeZ = signZ * THROW_IN_Z;
        const playerBehindZ = signZ * (THROW_IN_Z - 2);
        const placeX = THREE.MathUtils.clamp(tp.x, -THROW_IN_X_CLAMP, THROW_IN_X_CLAMP);
        ballBody.setTranslation({ x: placeX, y: BALL_RADIUS, z: placeZ }, true);
        ballBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
        ballBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
        setPieceState = 'throw_in';
        /* Throw-in goes to the team that did NOT touch the ball last */
        const blueGetsThrowIn = lastTouchTeam !== 'red';
        if (blueGetsThrowIn) {
            dribblingOwner = 'player';
            controlledPlayerId = 'starter';
            playerPickupCooldown = 0;
            playerPos.set(placeX, PLAYER_HEIGHT / 2, playerBehindZ);
            playerYaw = signZ > 0 ? 0 : Math.PI;
            playerMesh.position.set(playerPos.x, PLAYER_HEIGHT / 2, playerPos.z);
            playerMesh.rotation.y = playerYaw;
        } else {
            /* Red AI throw-in: throw the ball back into play */
            dribblingOwner = null;
            controlledPlayerId = null;
            playerPickupCooldown = 0;
            const throwDirZ = -signZ; // away from touchline, into the field
            ballBody.setLinvel(new RAPIER.Vector3(0, 2, throwDirZ * 10), true);
        }
        throwInBanner.textContent = 'THROW-IN';
        showThrowInBanner();
        throwInCooldown = THROW_IN_BANNER_MS / 1000;
      }
    }

    /* Match clock: real-time countdown, pauses only at full time */
    if (gameState === 'playing') {
      matchTime -= FIXED_DT;
      if (matchTime <= 0) {
        matchTime = 0;
        gameState = 'fulltime';
        updateScoreboard();
        showFullTime();
      }
    }
  }

  /* Sync ball visual with physics */
  const btp = ballBody.translation();
  ballMesh.position.set(btp.x, btp.y, btp.z);

  /* Camera follows the controlled Blue player; falls back to the ball when no player is controlled */
  const cp = getControlledPlayer();
  if (cp) {
    updateCamera(dt, cp.x, cp.z, btp.x, btp.z);
  } else {
    updateCamera(dt, btp.x, btp.z, btp.x, btp.z);
  }

  /* Ground ring under the active Blue player (y = 0.04, depthWrite: false) */
  if (cp) {
    controlledRing.position.set(cp.x, CONTROLLED_RING_Y, cp.z);
    controlledRing.visible = true;
  } else {
    controlledRing.visible = false;
  }

  /* Broadcast HUD: possession indicator */
  updatePossessionHUD();

  /* Fade out the GOAL! banner once its cooldown elapses */
  if (goalCooldown > 0) {
    goalCooldown -= dt;
    if (goalCooldown <= 0) {
      goalBanner.style.opacity = '0';
    }
  }

  /* Fade out the THROW-IN banner once its cooldown elapses */
  if (throwInCooldown > 0) {
    throwInCooldown -= dt;
    if (throwInCooldown <= 0) {
      throwInBanner.style.opacity = '0';
      if (setPieceState !== null) {
        setPieceState = null;
        /* Restore player control after the set piece ends */
        switchControlledPlayerToNearestBall();
      }
    }
  }

  /* Decay switch debounce */
  switchDebounce = Math.max(0, switchDebounce - dt);

  /* Decay player pickup cooldown after a tackle */
  if (playerPickupCooldown > 0) {
    playerPickupCooldown -= dt;
  }

  /* Update shot power bar UI: hidden by default, visible only while Space is held,
     and anchored beneath the controlled player on screen. */
  if (isCharging) {
    shotPower = Math.min(SHOT_POWER_MAX, shotPower + SHOT_CHARGE_RATE * dt);
    shotPowerBar.style.opacity = '1';
    shotPowerFill.style.width = `${(shotPower / SHOT_POWER_MAX) * 100}%`;
    positionShotPowerBar();
  } else {
    shotPower = 0;
    shotPowerBar.style.opacity = '0';
    shotPowerFill.style.width = '0%';
  }

  /* Throttle timer text updates to once per second */
  const timerSecond = Math.floor(matchTime);
  if (gameState === 'playing' && timerSecond !== lastTimerSecond) {
    lastTimerSecond = timerSecond;
    updateScoreboard();
  }

  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

window.addEventListener('resize', () => {
  const width = window.innerWidth;
  const height = window.innerHeight;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
});

animate(performance.now());









