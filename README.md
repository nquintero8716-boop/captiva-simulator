# Captiva driving simulator

A first-person driving simulator of a 2011 Chevrolet Captiva that runs in the browser, on phones and computers. The priority is real car physics and a smooth frame rate.

## Drive

- **Touch:** hold the steering wheel with one or both thumbs and turn it. Pedals: higher means harder. Brake and gas are at the bottom left, the shifter at the right, and the turn signals on top of the steering wheel.
- **Keyboard:** W S gas and brake, A D steer, Q E shifter, I start the engine, Space handbrake, V outside view, L lights, H horn. The full list is in Settings.
- **Gamepads and steering wheels** work too.

Settings: automatic or manual with clutch, Colombian or US signs and units, day, sunset, night, rain, steering weight, driver aids, graphics quality, VSync and car color.

**Traffic.** Other cars drive around the map by themselves. They stop at red lights and stop signs, give way, signal, keep to the speed limit and follow you at your pace.

**Crash penalty.** Touch anything (a car, a person, a cone, a pole, a wall) and you go to a training yard. Reverse into the marked space, inside the lines, straight, and shift to P (or pull the handbrake in the manual). Then you go back to the road, just before the place where you crashed.

**High-end look.** An option for strong PCs, off by default: PBR surfaces, planar reflections on the road, bloom, volumetric light and color grading. All its textures are generated in the browser.

## Run it on a computer

It is plain HTML, CSS and JavaScript with no build step. The files must come from a web server, not from a double click:

```
python3 -m http.server 8000
```

Then open `http://localhost:8000`.

## How the physics works

No game physics engine. Everything runs 1000 times a second in `js/car.js`:

- a body that moves and turns freely, on four wheels with springs, dampers, anti-roll bars and bump stops
- Magic Formula tires with load sensitivity, camber, relaxation length, self-aligning torque and wet grip
- engine torque curve, torque converter with lock-up, 6-speed automatic or a manual with a friction clutch, open differential
- ABS, traction and stability control, hill-start assist, brake heat, power steering with real weight at the wheel

`node tests/physics.mjs` compares the car with published figures (0-100 km/h, braking, turning circle, cornering grip and more). `node tests/route.mjs` drives the whole map by itself and checks for collisions. `node tests/around.mjs` checks the distances shown around the small car on the screen, and `node tests/steer.mjs` how quickly the steering wheel turns. `node tests/ragdoll.mjs` checks people who get hit. `node tests/traffic.mjs` watches the traffic for minutes at a time (red lights, stop signs, speed, collisions) while you obey, crawl, brake, block the road or break every rule. `node tests/exam.mjs` checks the parking test.

## Files

| File | What it does |
| --- | --- |
| `js/car.js` | Physics |
| `js/map.js` | Roads, ground and where everything stands |
| `js/captiva.js` | Outside of the car |
| `js/cockpit.js` | Inside of the car |
| `js/world.js`, `js/life.js` | City, sky, weather, people, parked cars |
| `js/roads.js`, `js/traffic.js`, `js/fleet.js` | Lanes, the drivers of the other cars, and drawing them |
| `js/exam.js` | Rules of the reverse-parking test |
| `js/ultra.js`, `js/pbr.js` | The optional high-end look; loaded only when it is switched on |
| `js/around.js` | Small see-through car on the screen: wheel direction and close objects |
| `js/ragdoll.js` | People knocked over by the car |
| `js/signs.js` | Traffic signs of both countries |
| `js/controls.js`, `js/audio.js`, `js/main.js` | Controls, sound, main loop |

## Credits

- Tire shape coefficients: [Project Chrono](https://projectchrono.org), Copyright (c) 2014 projectchrono.org, BSD-3-Clause, scaled here to an all-season SUV tire. License text in `LICENSE.chrono`.
- 3D drawing: [three.js](https://threejs.org), MIT.
- Font: Overpass, SIL Open Font License.

The car model was made for this project. Chevrolet and Captiva are trademarks of General Motors. This is an independent fan project, not affiliated with or endorsed by General Motors.
