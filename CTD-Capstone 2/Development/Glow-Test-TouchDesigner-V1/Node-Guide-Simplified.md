# Node guide: simplified glow test (`GlowTest-working-copy.8.toe`)

Every node in the game chain, its settings, what goes in and out, and how it hands off to the next. Settings were read from the saved project file (Nov 30, 2026). Settings not listed are at TouchDesigner's defaults.

*AI use: this project, its simplification and this guide were made with help from Claude (Anthropic).*

The older `Node-Guide.md` describes the original, unsimplified version.

## Contents
1. [The big picture](#the-big-picture)
2. [Basics](#basics)
3. [1. Arduino input](#1-arduino-input)
4. [2. Levels](#2-levels)
5. [3. Rules and settings](#3-rules-and-settings)
6. [4. Hold timer](#4-hold-timer)
7. [5. World life](#5-world-life)
8. [6. Picture](#6-picture)
9. [7. LEDs to Arduino](#7-leds-to-arduino)
10. [Other nodes](#other-nodes)
11. [Worked example](#worked-example)
12. [Troubleshooting](#troubleshooting)

## The big picture

```
serial1 → g_split → g_serial_chop → g_pick ─┐
                                   g_idle ──┴→ g_buttons → g_rate → g_levels
                                                                        │
                        g_settings (lo, hi, hold) ───────────────→ g_inrange
                                                          ┌─────────────┼──────────────┐
                                                          │          g_both         g_count
                                                          │             │  └→ g_progress │
                                                          └───────→   g_ok   ←───────────┘
                                                                        └→ g_led_feedback → Arduino
g_levels + g_progress → g_target → g_life → g_shader → g_bloom → g_out
```

## Basics

| Term | Meaning |
|---|---|
| **DAT** | Holds text or tables |
| **CHOP** | Holds channels: named numbers that change over time |
| **TOP** | Holds pictures |
| **Wire** | Passes one node's output into the next (same family only) |
| **Reference** | A setting containing a formula such as `op('g_life')['life']`, which reads another node without a wire |
| **Time Slice** | The node processes values frame by frame as time passes |
| **Rename from / to** | Settings that rename a node's output channels |

## 1. Arduino input

### `serial1` (Serial DAT)
Reads text arriving over USB and can send text back.

| Setting | Value | Meaning |
|---|---|---|
| Port | `/dev/cu.usbmodem101` | Where the Arduino appears; can change between USB sockets |
| Baud Rate | `115200` | Must match `Serial.begin(115200)` |
| Maximum Lines | `1` | Keeps only the newest message |
| Callbacks DAT | `serial1_callbacks` | Optional Python hooks |

- **In:** bytes from the Arduino.
- **Out:** one row of text, such as `1,0,512,300` (button 1, button 2, knob A0, knob A1).
- **Next:** `g_split`.

### `g_split` (Convert DAT)
Turns text into a table.

| Setting | Value |
|---|---|
| How | Text to table (default) |
| Delimiters | `,` |
| Spacers | empty |

- **In:** `1,0,512,300`
- **Out:** four cells: `1` · `0` · `512` · `300`
- **Next:** `g_serial_chop`.

### `g_serial_chop` (DAT to CHOP)
Turns table cells into numbers.

| Setting | Value | Meaning |
|---|---|---|
| DAT | `g_split` | Which table to read (a reference, not a wire) |
| Output | Channel per Column | Each column becomes a channel |
| First Column | Values | The first column is data, not names |

- **Out:** `chan1`=1, `chan2`=0, `chan3`=512, `chan4`=300
- **Next:** `g_pick`.

### `g_pick` (Select CHOP)
Chooses channels and renames them.

| Setting | Value |
|---|---|
| Channel Names | `chan[1-2]` |
| Rename from | `chan1 chan2` |
| Rename to | `sun water` |

- **Out:** `sun`=1, `water`=0. The knob channels are dropped.
- **Next:** second input of `g_buttons`.

### `g_idle` (Constant CHOP)
Fallback values: `sun`=0, `water`=0.
- **Next:** first input of `g_buttons`.

### `g_buttons` (Replace CHOP)
Starts with its first input, then replaces channels with same-named ones from the second.

| Input | Node |
|---|---|
| 1 (base) | `g_idle` |
| 2 (replacement) | `g_pick` |

- **With Arduino data:** live button values.
- **Without:** zeros, so later nodes still have their channels.
- **Next:** `g_rate`.

## 2. Levels

### `g_rate` (Math CHOP)
Turns on/off into a speed.

| Setting | Value |
|---|---|
| Multiply | `0.62` |
| Post-Add | `-0.24` |

`output = input × 0.62 − 0.24`

| Button | Output |
|---|---|
| Held (1) | **+0.38 per second** |
| Released (0) | **−0.24 per second** |

- **Next:** `g_levels`.

### `g_levels` (Speed CHOP)
Adds a speed up over time.

| Setting | Value | Meaning |
|---|---|---|
| Limit Type | Clamp | Stops at the limits |
| Minimum / Maximum | 0 / 1 (defaults) | Empty and full |
| Time Slice | On | Updates frame by frame |

- **Out:** `sun` and `water` levels between 0 and 1.
- **Timing:** empty to 0.42 takes about 1.1 s of holding; empty to full about 2.6 s; full to empty about 4.2 s.
- **Next:** `g_inrange` (wire); also read by `g_target` and `g_shader` (references).

## 3. Rules and settings

### `g_settings` (Constant CHOP)
The adjustable game numbers, in one place.

| Channel | Value | Used by |
|---|---|---|
| `lo` | 0.42 | `g_inrange`, `glow_helpers`, `g_shader` |
| `hi` | 0.68 | same |
| `hold` | 6 | `g_progress`, `g_target`, `g_shader` |

### `g_inrange` (Logic CHOP)
Asks whether each level is inside the sweet spot.

| Setting | Value |
|---|---|
| Convert Input | Off When Outside Bounds |
| Bounds Min | `op('g_settings')['lo']` |
| Bounds Max | `op('g_settings')['hi']` |
| Rename from / to | `sun water` → `sun_ok water_ok` |

- **In:** levels, e.g. 0.55 and 0.20.
- **Out:** `sun_ok`=1, `water_ok`=0.
- **Next:** `g_both`, `g_count`, `g_ok`.

### `g_count` (Math CHOP)
Counts how many elements are balanced.

| Setting | Value |
|---|---|
| Combine Channels | Add |
| Rename to | `led` |

- **Out:** `led` = 0, 1 or 2.
- **Next:** `g_ok`.

### `g_both` (Math CHOP)
Checks whether both are balanced and turns that into a timer speed.

| Setting | Value |
|---|---|
| Combine Channels | Multiply |
| Multiply | `2.5` |
| Post-Add | `-1.5` |
| Rename to | `balrate` |

| `sun_ok` | `water_ok` | product | `balrate` |
|---|---|---|---|
| 0 | 0 | 0 | −1.5 |
| 1 | 0 | 0 | −1.5 |
| 0 | 1 | 0 | −1.5 |
| 1 | 1 | 1 | **+1** |

- **Next:** `g_progress` and `g_ok`.

### `g_ok` (Merge CHOP)
Gathers the results into one node so others can read them from one place.
- **Inputs:** `g_inrange`, `g_both`, `g_count`.
- **Out:** `sun_ok`, `water_ok`, `balrate`, `led`.
- **Read by:** `g_led_feedback` and `g_shader`.

## 4. Hold timer

### `g_progress` (Speed CHOP)
Counts seconds of balance.

| Setting | Value |
|---|---|
| Input | `g_both` |
| Limit Type | Clamp (minimum 0) |
| Maximum | `op('g_settings')['hold']` |
| Time Slice | On |

- **Out:** one channel, still named `balrate`, that now means **seconds held** (0 to 6).
- Fills in 6 s while balanced; drains fully in 4 s otherwise.
- **Read by:** `g_target` and `g_shader`.

## 5. World life

### `glow_helpers` (Text DAT)
```python
def close(v):
    """1 inside the sweet spot, fading to 0 the further outside it."""
    s = op('/project1/g_settings')
    lo, hi = s['lo'].eval(), s['hi'].eval()
    if lo <= v <= hi:
        return 1.0
    d = (lo - v) if v < lo else (v - hi)
    return max(0.0, 1.0 - d / 0.4)
```
`d` is how far outside the zone the level is. At 0.4 or more away, the result is 0.

Example: level 0.22 is 0.20 below `lo`, so `close` = 1 − 0.20/0.4 = **0.5**.

### `g_target` (Constant CHOP with formulas)

**`life`:**
```
mod('glow_helpers').close(op('g_levels')['sun'])
* mod('glow_helpers').close(op('g_levels')['water']) * 0.55
+ op('g_progress')['balrate'] / op('g_settings')['hold'] * 0.45
```
- Up to **0.55** from both levels being close. Multiplying means one player can't do it alone.
- Up to **0.45** from the hold timer.

**`reveal`:**
```
1 if op('g_progress')['balrate'] >= op('g_settings')['hold'] - 0.01 else 0
```
The 0.01 margin allows for tiny rounding differences.

- **Next:** `g_life`.

### `g_life` (Lag CHOP)
Smooths sudden changes.

| Setting | Value |
|---|---|
| Lag (up) | 0.7 s |
| Lag (down) | 0.7 s |
| Time Slice | On |

- **Out:** smoothed `life` and `reveal`.
- **Read by:** `g_shader`.

## 6. Picture

### `g_shader` (GLSL TOP)
Runs the drawing code and passes it numbers.

| Setting | Value |
|---|---|
| Pixel Shader | `g_shader_pixel` |
| Compute Shader | `g_shader_compute` (not the drawing code) |
| Resolution | Custom, 1280 × 720 |

**Uniforms** (numbers sent into the code):

| Name | x | y | z | w |
|---|---|---|---|---|
| `uA` | `op('g_life')['life']` | `op('g_levels')['sun']` | `op('g_levels')['water']` | `op('g_life')['reveal']` |
| `uB` | `absTime.seconds` | `op('g_progress')['balrate'] / op('g_settings')['hold']` | `op('g_ok')['sun_ok']` | `op('g_ok')['water_ok']` |
| `uC` | `op('g_settings')['lo']` | `op('g_settings')['hi']` | unused | unused |

### `g_shader_pixel` (Text DAT, GLSL)
Runs once for every pixel and decides its colour.

| Section | What it does | Driven by |
|---|---|---|
| Helpers (`hash`, `hsv`, `seg`, `box`) | Repeatable randomness, colour conversion, distance to a line, rectangles | |
| Sky | Blends grey-brown to night colours; orange tint for too much sun, blue for too much water | `life`, `sun`, `water`, `uC.y` |
| Plants | 40 stems, each with 3 glowing blossoms | `life` (growth), `sun` and `water` (colour), time (sway) |
| Fireflies | 160 dots drift up, then gather into a flapping butterfly | `life`, `reveal`, time |
| Meters | Two level bars with sweet-spot zones, plus the hold bar | `uB`, `uC` |
| Output | Sets the pixel colour | |

Things to try: the `40` (plants) and `160` (fireflies) in the two loops.

### `g_bloom` (Bloom TOP)
Blurs bright areas and adds them back as glow.

| Setting | Value | Effect |
|---|---|---|
| Bloom Threshold | 0.5 | Only brighter pixels glow |
| Bloom Intensity | 0.7 | Glow strength |

### `g_out` (Null TOP)
Passes the picture through unchanged: a clean end point for viewing or output.

## 7. LEDs to Arduino

### `g_led_feedback` (CHOP Execute DAT)

| Setting | Value |
|---|---|
| CHOP | `g_ok` |
| Channel | `led` |
| Trigger | Value change |

```python
def onValueChange(channel, sampleIndex, val, prev):
	if channel.name == 'led':
		op('/project1/serial1').send('O' if val < 0.5 else ('R' if val < 1.5 else 'G'))
	return
```

| `led` | Letter | Arduino |
|---|---|---|
| 0 | `O` | LEDs off |
| 1 | `R` | Red: half right |
| 2 | `G` | Green: success |

It sends only when the value changes.

## Other nodes

| Node | Role |
|---|---|
| `serial1_callbacks` | Default Serial DAT callback code; does nothing here |
| `g_shader_info` | Shows shader compile errors |
| `g_shader_compute` | Example compute code attached to the GLSL TOP |
| `simple_test` | The separate small circle test |
| `moviefilein1`, `noise1`, `chopto1`, `displace1`, `geo1`, `out1` | A separate experiment, not used by the game |
| `mcp_webserver_base` | Lets the AI assistant connect to the project |
| Annotation boxes | The section labels |

## Worked example

1. Both press. The Arduino sends `1,1,512,300`.
2. `g_split` → four cells; `g_serial_chop` → four channels; `g_pick` → `sun`=1, `water`=1.
3. `g_rate` → +0.38 each; `g_levels` begins climbing.
4. After about 1.1 s from empty, both pass 0.42: `g_inrange` → 1, 1.
5. `g_count` → `led`=2, so `G` is sent. `g_both` → `balrate`=+1.
6. Players press and release to stay between 0.42 and 0.68.
7. `g_progress` counts up; `life` rises; `g_life` smooths it.
8. At 6 s, `reveal`=1: fireflies gather into the butterfly.
9. If one level leaves the zone, the timer drains at 1.5 per second and the butterfly scatters.

## Troubleshooting

Check viewers in order; the first wrong one is the problem.

| Symptom | Check |
|---|---|
| No input | Cable, port, `serial1` Active, Serial Monitor closed |
| Text arrives but buttons stay 0 | `g_split` delimiter, `g_pick` names |
| Levels move but nothing counts | `g_inrange`, `g_settings` |
| Timer won't fill | `g_both` should show +1 |
| Dull picture | `g_target`, then `g_life` |
| Black or checkered picture | `g_shader_info` |
| LEDs silent | `g_led_feedback` and the Arduino code |
