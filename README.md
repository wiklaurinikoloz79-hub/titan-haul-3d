# TITAN HAUL: OPEN ROAD — 3D Truck & Trailer Simulator

A full-featured, playable open-world 3D Truck & Trailer Simulator built with **Three.js (WebGL2)**, procedural PBR textures, articulated tractor-trailer physics, and Web Audio synthesis — optimized for both **Android smartphones** and **Desktop browsers**.

## How to Launch

From this project directory, start the local HTTP server:

```bash
python3 server.py
```

Then open **http://127.0.0.1:8080/** in Chrome, WebView, or any modern browser.

## Features Implemented

- **16 km² Seamless Open World (`src/world/`)**:
  - 5 distinct hubs: **Port Aurelia (Harbor City)**, **Oakridge Village**, **Frostpeak Summit Station**, **Redwood Logging Camp**, and **Granite Bay Quarry**.
  - **Central Lake Steel Truss Bridge** over animated water, **Granite Ridge Mountain Tunnel**, dirt logging trails, mud flats, puddles, and **5 discoverable Hidden Locations**.
  - **Dynamic Day/Night Cycle & Weather**: Clear sun, dense fog, rain, thunderstorms (with lightning & thunder), and snowfall with dynamic wet road reflections and snow accumulation.
  - **Living AI World**: AI cars and semi-trucks obeying lane offsets and working 3-color traffic lights, plus animated pedestrians in towns and highway signage/streetlights.

- **6 Detailed Trucks & 6 Trailers (`src/vehicles/`)**:
  - Trucks: *Titan V8 Longnose*, *EuroHaul R580 Aero*, *TimberKing 6x6 Extreme*, *TerraDump 8x4 Tipper*, *CargoMaster 4x2 Box*, *TankerMax Heavy 6x4*.
  - Trailers: *53ft Dry Van*, *Heavy Steel Flatbed*, *Forestry Log Bunk*, *40ft Intermodal Chassis*, *CryoFuel Tanker*, *Lowboy Heavy Equipment* (with visible 3D logs, steel beams, lumber, concrete, vehicles, and excavator loads).
  - **Articulated 5th-Wheel Physics**: Trailer swing/jackknife kinematics, attach/detach with retractable landing gear, 12-speed transmission, cargo mass physics, terrain slope gravity, surface grip (asphalt/wet/gravel/mud/snow), fuel consumption, collision damage, and mud accumulation.
  - **Interactive 3D Cockpit**: Animated multi-turn steering wheel, live dashboard speedometer/tachometer/fuel/telltales + in-dash GPS screen, working windshield wipers, and live rendered side wing mirrors.

- **Company, Jobs & Customization (`src/gameplay/`, `src/ui/`)**:
  - Cargo Contracts with glowing 3D loading/unloading bays, precision reversing/parking bonus, and Free Drive mode.
  - Interactive Fuel Stations, Repair Garages, and Truck Wash bays.
  - Company Empire: Buy multiple trucks/trailers, buy garages for fast travel & driver capacity, hire AI drivers for passive income, customize paint colors, custom 3D license plates, and install engine/tire/fuel upgrades.
  - **4 Cameras**: First-Person Cockpit, Third-Person Chase, Hood/Bumper, and Free Drone.
  - **Mobile & Desktop Controls**: On-screen rotatable Steering Wheel, Left/Right Touch Buttons, Tilt/Gyroscope Steering, Touch Pedals, and Full Keyboard + Mouse orbit.
  - **Graphics Presets**: `LOW`, `MEDIUM`, `HIGH`, `ULTRA` + adjustable Render Distance and live FPS counter.

## Controls

| Action | Desktop Key | Mobile / Touch |
| :--- | :--- | :--- |
| Steer | `A` / `D` or `←` / `→` | Steering Wheel / Buttons / Tilt |
| Throttle / Brake & Reverse | `W` / `S` or `↑` / `↓` | Right-side `GAS` / `BRAKE` Pedals |
| Parking Brake | `Space` | `🅿` Switch |
| Couple / Uncouple Trailer | `T` | `🔗` Switch |
| Headlights / High Beams | `L` / `K` | `💡` / `🔆` Switches |
| Indicators / Hazards | `Q` / `E` / `X` | `◀` / `▶` / `⚠` Switches |
| Windshield Wipers | `P` | `🌧` Switch |
| Air Horn | `H` | `📣` Button |
| Cycle Camera | `C` | `📷` Button |
| World Map / Jobs / Company | `M` / `J` / `G` | Top HUD / Minimap |
| Station Action | `Enter` | Contextual Popup Button |

## Building an Android APK

An Android Studio / Gradle WebView wrapper project is included in `android/`:

- **Locally (with Android SDK + Gradle + JDK 17):**
  ```bash
  bash android/build_apk.sh
  ```
  This copies `index.html`, `styles.css`, and `src/` into `android/app/src/main/assets/www/` and compiles `android/app/build/outputs/apk/debug/app-debug.apk`.
- **Android Studio:** Open the `android/` folder and select **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
- **GitHub Actions:** Push to `main`/`master` or trigger the workflow in `.github/workflows/build-apk.yml` to download the compiled `titan-haul-3d-debug-apk` artifact.

