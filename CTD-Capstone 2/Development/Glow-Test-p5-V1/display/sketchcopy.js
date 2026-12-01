// COMMENTED STUDY COPY of sketch.js. The code is unchanged; only comments were added.
// The page still runs sketch.js. Comments written with help from Claude (Anthropic).

// MetamorphUs glow test V1: p5.js display.
// Two elements (Sunlight, Water). Keep both in their sweet spot together and the barren
// patch blooms and glows; hold the balance and the petals form a butterfly.
//
// Keys:  C = connect Arduino   M = switch buttons / knobs   H = hide or show the overlay
//        + / - = more or fewer glowing particles (to test how smoothly it runs)   R = restart
// No Arduino? Buttons mode: hold A (Sunlight) and L (Water). Knobs mode: move the mouse.

// ▸ An object holding all the game's adjustable numbers in one place
const SETTINGS = {
  // ▸ The healthy range: a level counts as balanced from 0.42 to 0.68
  band: [0.42, 0.68],   // sweet spot for both elements (0 = empty, 1 = full)
  // ▸ How much a level goes up each second while its button is held
  riseRate: 0.38,       // buttons mode: how fast a level rises per second while held
  // ▸ How much a level goes down each second when the button is released
  fallRate: 0.24,       // buttons mode: how fast it drains when released
  // ▸ Seconds both must stay balanced before the butterfly appears
  holdSeconds: 6,       // balanced time needed for the butterfly
  // ▸ Hold progress is lost 1.5 times faster than it is gained
  drainRate: 1.5,       // how fast hold progress drains when balance breaks
  // ▸ Seconds the butterfly stays before the game restarts
  revealSeconds: 9,     // how long the butterfly flies
// ▸ End of the settings object
};

// ▸ True if the web address contains ?demo, which makes the page play itself
const DEMO = new URLSearchParams(location.search).has('demo');  // self-playing, for screenshots
// ▸ Control style: 'buttons' (hold to fill) or 'knobs' (set the level directly)
let mode = 'buttons';
// ▸ Where input comes from: starts as keyboard, becomes 'arduino' after connecting
let source = 'keyboard';
// ▸ Status message about the Arduino connection, shown on screen
let serialMsg = '';
// ▸ Whether the on-screen meters and text are visible
let showHud = true;
// ▸ Latest raw values from the Arduino: two buttons and two knobs
let raw = { b1: 0, b2: 0, a0: 0, a1: 0 };
// ▸ Sun level, water level, how alive the world is, and seconds of balance so far
let sun = 0, water = 0, life = 0, progress = 0;
// ▸ Game phase, when the butterfly started, and the last letter sent to the LEDs
let state = 'playing', revealStart = 0, lastLed = '';
// ▸ How many floating glowing dots to draw
let particleCount = 700;
// ▸ Empty containers for the dots, the plants, and saved glow images
let particles = [], plants = [], sprites = {};
// ▸ Connection for sending to the Arduino, smoothed frame rate, previous frame's time
let writer = null, fps = 60, lastNow = 0;

// ▸ setup() is run once by p5 when the page loads
function setup() {
  // ▸ Make a drawing surface that fills the browser window
  createCanvas(windowWidth, windowHeight);
  // ▸ Draw one pixel per screen pixel, which keeps it fast on high-resolution screens
  pixelDensity(1);
  // ▸ Use the Helvetica font for on-screen text
  textFont('Helvetica');
  // ▸ Create the plants and particles
  buildWorld();
  // ▸ For screenshots: ?demo=reveal starts directly on the butterfly
  if (new URLSearchParams(location.search).get('demo') === 'reveal') { state = 'reveal'; life = 1; sun = water = 0.55; }
// ▸ End of setup
}
// ▸ When the window is resized, resize the canvas and rebuild the world to fit
function windowResized() { resizeCanvas(windowWidth, windowHeight); buildWorld(); }

// ▸ Creates the layout of the world
function buildWorld() {
  // ▸ Fix the random sequence so the plants look the same every time
  randomSeed(7);
  // ▸ Start with an empty list of plants
  plants = [];
  // ▸ Repeat 46 times, once per plant
  for (let i = 0; i < 46; i++) {
    // ▸ Add a plant: x position, height, lean, sway timing, colour offset, number of blossoms
    plants.push({ x: random(0.04, 0.96) * width, h: random(0.12, 0.42) * height, lean: random(-40, 40), phase: random(TWO_PI), hue: random(-25, 25), buds: floor(random(2, 5)) });
  // ▸ End of the plant loop
  }
  // ▸ Sort shortest to tallest, so taller plants are drawn in front
  plants.sort((a, b) => a.h - b.h);
  // ▸ Create the floating dots
  setParticles(particleCount);
// ▸ End of buildWorld
}
// ▸ Sets how many dots exist and gives each its butterfly position
function setParticles(n) {
  // ▸ Keep the number between 100 and 6000
  particleCount = constrain(n, 100, 6000);
  // ▸ Add dots until there are enough: position, speed (vx and vy are unused), timing, colour, size
  while (particles.length < particleCount) particles.push({ x: random(width), y: random(height * 0.3, height), vx: 0, vy: 0, ph: random(TWO_PI), hue: random(360), s: random(0.5, 1.4) });
  // ▸ Cut off extra dots if the number was lowered
  particles.length = particleCount;
  // Butterfly-shaped targets for the reveal.
  // ▸ Butterfly size, based on the smaller side of the window
  const sc = min(width, height) * 0.115;
  // ▸ Go through every dot
  for (const p of particles) {
    // ▸ Pick a random angle along the butterfly curve (two full turns)
    const th = random(TWO_PI * 2);
    // ▸ Butterfly curve formula: distance from the centre at that angle; sqrt(random()) fills the inside
    const r = (exp(sin(th)) - 2 * cos(4 * th) + pow(sin((2 * th - PI) / 24), 5)) * sqrt(random());
    // ▸ Convert angle and distance into this dot's x and y target
    p.tx = sin(th) * r * sc; p.ty = -cos(th) * r * sc;
  // ▸ End of the dot loop
  }
// ▸ End of setParticles
}

// A soft glowing dot, pre-drawn once per colour so thousands can be stamped quickly.
// ▸ Returns a soft glowing dot image of a given colour
function glow(hue, sat, lum) {
  // ▸ Build a label for this colour, rounding the hue so similar colours share one image
  const key = round(hue / 10) + '_' + sat + '_' + lum;
  // ▸ Only draw the image if it hasn't been made yet
  if (!sprites[key]) {
    // ▸ Make a small hidden 64 by 64 canvas
    const g = document.createElement('canvas'); g.width = g.height = 64;
    // ▸ Get its drawing tool and create a circular gradient from centre to edge
    const c = g.getContext('2d'), gr = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    // ▸ Round the hue and wrap it into the 0 to 359 range
    const h = ((round(hue / 10) * 10) % 360 + 360) % 360;
    // ▸ Centre of the dot: bright and fully solid
    gr.addColorStop(0, `hsla(${h},${sat}%,${min(98, lum + 30)}%,1)`);
    // ▸ A quarter of the way out: the main colour, about half transparent
    gr.addColorStop(0.25, `hsla(${h},${sat}%,${lum}%,0.55)`);
    // ▸ Outer edge: fully transparent, giving the soft look
    gr.addColorStop(1, `hsla(${h},${sat}%,${lum}%,0)`);
    // ▸ Paint the gradient onto the small canvas
    c.fillStyle = gr; c.fillRect(0, 0, 64, 64);
    // ▸ Save the image for reuse
    sprites[key] = g;
  // ▸ End of the if
  }
  // ▸ Hand back the saved image
  return sprites[key];
// ▸ End of glow
}
// ▸ Draws one glowing dot on screen at a position, size, colour and opacity
function stamp(x, y, size, hue, alpha, sat = 90, lum = 60) {
  // ▸ Shortcut to the browser's drawing tool
  const ctx = drawingContext;
  // ▸ Set the transparency, kept between 0 and 1
  ctx.globalAlpha = constrain(alpha, 0, 1);
  // ▸ Draw the glow image centred on x, y at the chosen size
  ctx.drawImage(glow(hue, sat, lum), x - size / 2, y - size / 2, size, size);
// ▸ End of stamp
}

// ▸ Scores how close a level is to the sweet spot, from 0 to 1
function closeness(v) {
  // ▸ Take the low and high edges from the settings
  const [lo, hi] = SETTINGS.band;
  // ▸ Inside the sweet spot scores a full 1
  if (v >= lo && v <= hi) return 1;
  // ▸ Outside it, the score fades to 0 as the level gets 0.4 away
  return max(0, 1 - (v < lo ? lo - v : v - hi) / 0.4);
// ▸ End of closeness
}
// ▸ Short function: true if a level is inside the sweet spot
const inBand = v => v >= SETTINGS.band[0] && v <= SETTINGS.band[1];

// ▸ Updates the sun and water levels; dt is seconds since the last frame
function readInputs(dt, now) {
  // ▸ Demo mode ignores real input
  if (DEMO) {  // scripted: rise into balance, wobble, then hold
    // ▸ Sun rises with time, with a temporary overshoot between seconds 6 and 8
    sun = constrain(now * 0.11, 0, 0.55) + (now > 6 && now < 8 ? 0.25 * sin((now - 6) * PI / 2) : 0);
    // ▸ Water starts rising 1.5 seconds later
    water = constrain((now - 1.5) * 0.1, 0, 0.55);
    // ▸ Stop here in demo mode
    return;
  // ▸ End of demo block
  }
  // ▸ Start with the Arduino's button values
  let h1 = raw.b1, h2 = raw.b2;
  // ▸ With no Arduino, use the A key (code 65) and L key (code 76) instead
  if (source === 'keyboard') { h1 = keyIsDown(65) ? 1 : 0; h2 = keyIsDown(76) ? 1 : 0; }
  // ▸ Buttons mode: levels fill and drain over time
  if (mode === 'buttons') {
    // ▸ Sun rises if held, otherwise falls; multiplied by dt and kept between 0 and 1
    sun = constrain(sun + (h1 ? SETTINGS.riseRate : -SETTINGS.fallRate) * dt, 0, 1);
    // ▸ The same for water
    water = constrain(water + (h2 ? SETTINGS.riseRate : -SETTINGS.fallRate) * dt, 0, 1);
  // ▸ Knobs mode with an Arduino
  } else if (source === 'arduino') {
    // ▸ Convert knob readings (0 to 1023) into 0 to 1, easing toward them to reduce jitter
    sun = lerp(sun, raw.a0 / 1023, 0.2); water = lerp(water, raw.a1 / 1023, 0.2);
  // ▸ Knobs mode without an Arduino
  } else {
    // ▸ Mouse left-right sets sun; mouse up-down sets water
    sun = constrain(mouseX / width, 0, 1); water = constrain(1 - mouseY / height, 0, 1);
  // ▸ End of the mode choice
  }
// ▸ End of readInputs
}

// ▸ draw() is run by p5 over and over, about 60 times a second
function draw() {
  // ▸ Current time in seconds, and time since the last frame (capped so lag can't cause big jumps)
  const now = millis() / 1000, dt = DEMO ? min(2, now - lastNow) : min(0.1, deltaTime / 1000);
  // ▸ Remember this time for the next frame
  lastNow = now;
  // ▸ Smooth the frame rate so the displayed number is readable
  fps = lerp(fps, frameRate(), 0.05);
  // ▸ Update the levels from the controls
  readInputs(dt, now);

  // ▸ Check each element, and whether both are balanced
  const sunOk = inBand(sun), waterOk = inBand(water), balanced = sunOk && waterOk;
  // ▸ While the game is being played
  if (state === 'playing') {
    // ▸ Add time to the hold if balanced, otherwise drain it without going below 0
    progress = balanced ? progress + dt : max(0, progress - SETTINGS.drainRate * dt);
    // ▸ When held long enough, switch to the butterfly and note the start time
    if (progress >= SETTINGS.holdSeconds) { state = 'reveal'; revealStart = now; }
  // ▸ If the butterfly has been shown long enough, restart
  } else if (now - revealStart > SETTINGS.revealSeconds) { restart(); }

  // ▸ The goal for 'alive': 1 during the butterfly, else closeness (55%) plus hold progress (45%)
  const target = state === 'reveal' ? 1 : closeness(sun) * closeness(water) * 0.55 + (progress / SETTINGS.holdSeconds) * 0.45;
  // ▸ Ease 'life' toward that goal, at the same speed on any computer
  life = lerp(life, target, 1 - exp(-dt * 2.4));  // time-based, so it looks the same at any frame rate
  // ▸ Choose the LED letter: G both balanced, R one balanced, O none
  sendLed(state === 'reveal' || balanced ? 'G' : (sunOk || waterOk) ? 'R' : 'O');

  // ▸ Draw the background first
  drawSky();
  // ▸ Draw the plants over it
  drawPlants(now);
  // ▸ Draw the dots or butterfly over the plants
  drawParticles(now, dt);
  // ▸ Reset transparency and blending to normal
  drawingContext.globalAlpha = 1; drawingContext.globalCompositeOperation = 'source-over';
  // ▸ Draw meters and text on top unless hidden
  if (showHud) drawHud(sunOk, waterOk);
// ▸ End of draw
}

// ▸ Draws the sky and the ground
function drawSky() {
  // ▸ Make a colour gradient from the top of the screen to the bottom
  const ctx = drawingContext, g = ctx.createLinearGradient(0, 0, 0, height);
  // ▸ How far sun (warm) and water (wet) are above the sweet spot, as 0 to 1
  const warm = constrain((sun - SETTINGS.band[1]) * 3, 0, 1), wet = constrain((water - SETTINGS.band[1]) * 3, 0, 1);
  // Barren: flat grey-brown. Alive: deep night indigo. Too much sun scorches, too much water floods.
  // ▸ Top colour: blend grey-brown to night blue by life, then add orange for too much sun
  const top = lerpColor(lerpColor(color(46, 44, 42), color(10, 12, 46), life), color(120, 50, 10), warm * 0.6);
  // ▸ Bottom colour: blend brown to deep teal, then add blue for too much water
  const bot = lerpColor(lerpColor(color(70, 64, 56), color(14, 44, 52), life), color(20, 60, 140), wet * 0.6);
  // ▸ Apply the top and bottom colours to the gradient
  g.addColorStop(0, top.toString()); g.addColorStop(1, bot.toString());
  // ▸ Use normal, fully solid drawing
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
  // ▸ Fill the whole screen with the gradient
  ctx.fillStyle = g; ctx.fillRect(0, 0, width, height);
  // Ground
  // ▸ No outline; choose a ground colour that changes with life
  noStroke(); fill(lerpColor(color(52, 46, 40), color(8, 26, 24), life));
  // ▸ Draw the ground across the bottom tenth of the screen
  rect(0, height * 0.9, width, height * 0.1);
// ▸ End of drawSky
}

// ▸ Draws every plant
function drawPlants(now) {
  // ▸ Shortcut to the browser's drawing tool
  const ctx = drawingContext;
  // ▸ Go through the plants one by one
  for (const p of plants) {
    // ▸ Plant size grows with life, never smaller than 0.12
    const grow = constrain(life * 1.25 - 0.05, 0.12, 1);   // barren: short dead stalks
    // ▸ Gentle side-to-side movement, stronger when the world is alive
    const sway = sin(now * 0.8 + p.phase) * 14 * life;
    // ▸ Where the stem starts and where its tip ends
    const baseY = height * 0.9, tipX = p.x + p.lean * grow + sway, tipY = baseY - p.h * grow;
    // ▸ Plant colour: sun pushes it warmer, water pushes it bluer
    const hue = 140 + p.hue - sun * 60 + water * 50;          // more sun = warmer, more water = bluer
    // ▸ Draw the stem normally and solid
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    // ▸ No fill; the stem gets thicker as life rises
    noFill(); strokeWeight(2 + 2 * life);
    // ▸ Stem colour: blend from dead brown to its living colour
    stroke(lerpColor(color(88, 80, 70), color(`hsl(${round(((hue % 360) + 360) % 360)},70%,45%)`), life));
    // ▸ Draw the stem as a smooth curve from base to tip
    bezier(p.x, baseY, p.x, baseY - p.h * grow * 0.5, tipX, tipY + p.h * grow * 0.3, tipX, tipY);
    // ▸ Blossoms only appear once there is some life
    if (life > 0.18) {
      // ▸ Add overlapping light together, which creates the glow
      ctx.globalCompositeOperation = 'lighter';
      // ▸ Blossom opacity, plus a slow pulsing size
      const a = (life - 0.18) * 1.2, pulse = 1 + 0.12 * sin(now * 2 + p.phase);
      // ▸ Repeat for each blossom on this plant
      for (let b = 0; b < p.buds; b++) {
        // ▸ Place each blossom a little further down the stem
        const t = 1 - b * 0.16, bx = lerp(p.x, tipX, t * t), by = lerp(baseY, tipY, t);
        // ▸ Give each blossom a slightly different colour
        const bh = hue + 170 + b * 25 - sun * 40 + water * 40;
        // ▸ Draw the glowing blossom
        stamp(bx + sin(p.phase + b) * 10, by, (70 + p.h * 0.18) * life * pulse * (1 - b * 0.15), bh, a);
      // ▸ End of the blossom loop
      }
    // ▸ End of the life check
    }
  // ▸ End of the plant loop
  }
  // ▸ Turn outlines off again
  noStroke();
// ▸ End of drawPlants
}

// ▸ Moves and draws the dots: fireflies, or the butterfly
function drawParticles(now, dt) {
  // ▸ Use light-adding blending for glow
  const ctx = drawingContext; ctx.globalCompositeOperation = 'lighter';
  // ▸ Is the butterfly showing, and for how many seconds
  const reveal = state === 'reveal', rt = now - revealStart;
  // ▸ Butterfly centre, which drifts around during the reveal
  const cx = width / 2 + (reveal ? sin(rt * 0.7) * width * 0.16 : 0), cy = height * 0.3 + (reveal ? cos(rt * 1.1) * height * 0.07 : 0);
  // ▸ Wing flap: a value that shrinks and widens the butterfly repeatedly
  const flap = 0.45 + 0.55 * abs(cos(rt * 3));
  // ▸ Go through every dot
  for (const p of particles) {
    // ▸ Butterfly phase
    if (reveal) {
      // ▸ How strongly to pull the dot toward its target; builds up at the start
      const k = constrain(rt * 0.6, 0, 1) * (1 - exp(-dt * 5.5));
      // ▸ Move the dot toward its place on the butterfly, with the flap applied
      p.x = lerp(p.x, cx + p.tx * flap, k); p.y = lerp(p.y, cy + p.ty, k);
      // ▸ Draw it with a slowly cycling rainbow colour
      stamp(p.x, p.y, 14 * p.s, p.hue + now * 40, 0.7);
    // ▸ Otherwise it behaves like a firefly
    } else {
      // ▸ Wander sideways using a wave plus smooth random noise
      p.x += sin(now * 0.6 + p.ph) * 22 * dt + (noise(p.ph, now * 0.1) - 0.5) * 30 * dt;
      // ▸ Float upward, faster when the world is alive
      p.y -= (6 + 26 * life) * p.s * dt;
      // ▸ If it floats too high, send it back to the ground at a random spot
      if (p.y < height * 0.15) { p.y = height * 0.9; p.x = random(width); }
      // ▸ If it leaves one side, bring it in from the other
      if (p.x < 0) p.x += width; if (p.x > width) p.x -= width;
      // ▸ Twinkle value that rises and falls
      const tw = 0.5 + 0.5 * sin(now * 3 + p.ph);
      // ▸ Draw the firefly; it is invisible when life is 0
      stamp(p.x, p.y, (10 + 14 * life) * p.s, 60 - sun * 40 + water * 150 + p.hue * 0.15, life * (0.25 + 0.6 * tw));
    // ▸ End of the firefly case
    }
  // ▸ End of the dot loop
  }
// ▸ End of drawParticles
}

// ▸ Draws the on-screen meters and text
function drawHud(sunOk, waterOk) {
  // ▸ Left position and width of the meters
  const x = 28, w = 260;
  // ▸ Sunlight meter, with a key hint when using the keyboard
  meter(x, height - 96, w, 'Sunlight' + (source === 'keyboard' && mode === 'buttons' ? '  (hold A)' : ''), sun, sunOk, color(255, 200, 70));
  // ▸ Water meter, with a key hint when using the keyboard
  meter(x, height - 48, w, 'Water' + (source === 'keyboard' && mode === 'buttons' ? '  (hold L)' : ''), water, waterOk, color(90, 170, 255));
  // Hold progress
  // ▸ Only show hold progress while playing
  if (state === 'playing') {
    // ▸ Faint background bar for the hold timer
    fill(255, 40); rect(x + w + 30, height - 62, w, 10, 5);
    // ▸ Green bar showing how much of the hold is complete
    fill(140, 230, 190); rect(x + w + 30, height - 62, w * progress / SETTINGS.holdSeconds, 10, 5);
    // ▸ Settings for the message text
    fill(255, 220); textSize(14); textAlign(LEFT);
    // ▸ Message: both balanced, one balanced, or neither
    text(sunOk && waterOk ? 'Balanced: hold it together…' : (sunOk || waterOk) ? 'Half right: one element is in its sweet spot' : 'Bring both elements into the bright zone', x + w + 30, height - 72);
  // ▸ End of the playing check
  }
  // ▸ Smaller, slightly faded text for the info lines
  fill(255, 190); textSize(13); textAlign(LEFT);
  // ▸ Start a list of info lines
  const lines = [
    // ▸ Title line
    'MetamorphUs glow test V1 (p5.js)',
    // ▸ Input source and control mode
    `Input: ${source === 'arduino' ? 'Arduino' : DEMO ? 'demo' : 'keyboard / mouse'} · mode: ${mode}`,
    // ▸ Frame rate, number of dots, and canvas size
    `${fps.toFixed(0)} frames per second · ${particleCount} glowing particles · ${width} × ${height}`,
    // ▸ List of keyboard controls
    'C connect · M buttons/knobs · +/- particles · H hide · R restart',
  // ▸ End of the list
  ];
  // ▸ Add the Arduino status message if there is one
  if (serialMsg) lines.push(serialMsg);
  // ▸ Write each line below the previous one
  lines.forEach((l, i) => text(l, 28, 32 + i * 19));
// ▸ End of drawHud
}
// ▸ Draws one level meter
function meter(x, y, w, label, v, ok, col) {
  // ▸ Write the label above the bar
  noStroke(); fill(255, 220); textSize(14); textAlign(LEFT); text(label, x, y - 8);
  // ▸ Faint background bar
  fill(255, 35); rect(x, y, w, 12, 6);
  // ▸ Highlight the sweet-spot zone
  fill(255, 90); rect(x + w * SETTINGS.band[0], y - 2, w * (SETTINGS.band[1] - SETTINGS.band[0]), 16, 4);
  // ▸ Fill to the current level; coloured if balanced, grey if not
  fill(ok ? col : color(200, 200, 200)); rect(x, y, w * v, 12, 6);
// ▸ End of meter
}

// ▸ Resets the game to the start
function restart() { state = 'playing'; progress = 0; sun = 0; water = 0; }

// ▸ Run by p5 whenever a key is pressed
function keyPressed() {
  // ▸ Make the key lowercase so capitals also work
  const k = key.toLowerCase();
  // ▸ C connects the Arduino
  if (k === 'c') connectSerial();
  // ▸ M switches between buttons and knobs mode
  if (k === 'm') mode = mode === 'buttons' ? 'knobs' : 'buttons';
  // ▸ H hides or shows the overlay
  if (k === 'h') showHud = !showHud;
  // ▸ R restarts
  if (k === 'r') restart();
  // ▸ Plus or equals: 1.5 times more dots
  if (key === '+' || key === '=') setParticles(round(particleCount * 1.5));
  // ▸ Minus: fewer dots
  if (key === '-') setParticles(round(particleCount / 1.5));
// ▸ End of keyPressed
}

// ---- Web Serial (Chrome or Edge; open the page from http://localhost) ----
// ▸ Connects to the Arduino; 'async' lets it wait without freezing the animation
async function connectSerial() {
  // ▸ Stop with a message if the browser doesn't support USB serial
  if (!('serial' in navigator)) { serialMsg = 'Web Serial not available: use Chrome and open http://localhost:8000'; return; }
  // ▸ Try the following, and catch any errors
  try {
    // ▸ Ask the user to pick the Arduino's port
    const port = await navigator.serial.requestPort();
    // ▸ Open it at the same speed the Arduino uses
    await port.open({ baudRate: 115200 });
    // ▸ Prepare to send letters to the Arduino
    writer = port.writable.getWriter();
    // ▸ Switch input to Arduino, show a message, and force the next LED letter to send
    source = 'arduino'; serialMsg = 'Arduino connected'; lastLed = '';
    // ▸ Set up a reader that turns incoming bytes into text
    const reader = port.readable.pipeThrough(new TextDecoderStream()).getReader();
    // ▸ Holds text until a complete line has arrived
    let buf = '';
    // ▸ Keep reading for as long as the connection is open
    while (true) {
      // ▸ Wait for the next chunk of text
      const { value, done } = await reader.read();
      // ▸ Stop if the connection has closed
      if (done) break;
      // ▸ Add the new text to the holding area
      buf += value;
      // ▸ Will hold the position of the next line break
      let i;
      // ▸ Process every complete line available
      while ((i = buf.indexOf('\n')) >= 0) {
        // ▸ Take one line, split it at commas, and turn the parts into numbers
        const parts = buf.slice(0, i).trim().split(',').map(Number);
        // ▸ Remove that line from the holding area
        buf = buf.slice(i + 1);
        // ▸ Accept it only if it has exactly four valid numbers, and store them
        if (parts.length === 4 && parts.every(n => !isNaN(n))) raw = { b1: parts[0], b2: parts[1], a0: parts[2], a1: parts[3] };
      // ▸ End of the line loop
      }
    // ▸ End of the reading loop
    }
  // ▸ If anything went wrong
  } catch (err) {
    // ▸ Show the error and go back to keyboard control
    serialMsg = 'Serial: ' + err.message; source = 'keyboard'; writer = null;
  // ▸ End of error handling
  }
// ▸ End of connectSerial
}
// ▸ Sends one LED letter to the Arduino
function sendLed(c) {
  // ▸ Do nothing if not connected or the letter hasn't changed
  if (!writer || c === lastLed) return;
  // ▸ Remember what was sent
  lastLed = c;
  // ▸ Convert the letter to bytes and send it, ignoring send errors
  writer.write(new TextEncoder().encode(c)).catch(() => {});
// ▸ End of sendLed
}
