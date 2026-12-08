BWSC 3D Racing Simulator
A solar car driving simulator and energy-management analysis tool for the Bridgestone World Solar Challenge (Darwin → Adelaide, 2025 route, 3,027 km).
 * Website: https://kentarokiyono.github.io/energy-management/
 * Architecture: Zero-build static site (HTML + JavaScript, Three.js) that runs entirely in the browser, including offline support via Service Worker.
Features
| Mode | Description |
|---|---|
| Practice | Beginner tutorials, full race (3,027 km), qualifying & scrutineering (Hidden Valley), sudden-weather practice scenarios, and route previews. Playable as Driver or Energy Management crew. |
| Strategy | Calculates completion rates and recommended pacing profiles using 21 years of historical weather data. |
| Review | Imports and analyzes driving logs along with driver performance metrics. |
| Team View | Monitors live telemetry from separate devices via QR code. |
| Event | Public exhibition mode featuring a 10-minute challenge and daily leaderboards. |
Supports Japanese / English language switching, steering wheel controllers, and VR.
Getting Started
Open the application via a local HTTP server rather than opening index.html directly in your browser.
 * Windows: Double-click start.bat
 * Mac: Double-click start.command
 * Other: Run python3 -m http.server 8000 and open http://localhost:8000/
To build the standalone desktop application (Electron), see desktop/ (npm run build, or build-windows.bat on Windows).
Project Structure
| Path | Contents |
|---|---|
| index.html, js/, css/, assets/ | Core web application |
| js/trend-worker.js | Driving, solar generation, and power consumption physics (shared by both the simulator and analysis tools) |
| js/data/ | Route, elevation, weather, and building datasets (generated via tools/) |
| js/render/ | 3D rendering engine |
| analysis/ | Command-line analysis scripts → analysis/README.md |
| tools/ | Python scripts for regenerating datasets |
| tests/ | Automated test suites |
| desktop/ | Desktop application build configuration |
Private Vehicle Data
Actual vehicle specifications, 3D geometries, and driving logs are kept private. Place them in the following locations, which are excluded from Git (.gitignore):
 * js/data/vehicle-private.js — Vehicle specifications (loaded directly by the simulator)
 * private/ — Outer geometry, pyranometer logs, driving logs, and calibration files (imported via analysis/import_private.py)
If these files are absent, the simulator falls back to public baseline parameters (js/data/vehicle-public.js).
Testing
npm install
npm test                 # Full end-to-end simulator suite (~30 min)
npm run test:model       # Physics and calculation tests only
npm run test:analysis    # Analysis pipeline tests only (~30 sec)

Requirements: Node.js 22 and Playwright (installed via npm install). Running analysis and data generation scripts requires Python 3 and numpy.
GitHub Actions (.github/workflows/test.yml) runs automatically on every push and pull_request.
Data Sources & Licenses
| Dataset | Source & License |
|---|---|
| Road geometry, towns, road attributes, Hidden Valley centerline | © OpenStreetMap contributors (ODbL) |
| Building footprints | Microsoft Global ML Building Footprints (ODbL) |
| Elevation | Copernicus DEM GLO-30 (© DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018, provided under COPERNICUS by the European Union and ESA) |
| Land cover | ESA WorldCover 10m 2021 v200 (© ESA WorldCover project / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium, CC BY 4.0) |
| Solar irradiance (2015–present) | Himawari-8/9 (JMA/JAXA), Open-Meteo Satellite Radiation API |
| Weather & irradiance (reanalysis) | ERA5 / ERA5-Land (Copernicus Climate Change Service), Open-Meteo Historical Weather API (CC BY 4.0) |
| Weather (regional reanalysis, optional) | Bureau of Meteorology BARRA2 / BARRA-C2 (CC BY 4.0) |
| Aerosols | AERONET (NASA) — thanks to the PIs and staff at each observation site |
| Coastlines | Natural Earth (public domain) |
| Sky luminance | Hosek-Wilkie sky model (BSD 3-Clause) |
Detailed provenance for each dataset is documented in the headers of js/data/ files and their generator scripts in tools/.
Third-Party Libraries
Three.js, Chart.js, PeerJS, Tailwind CSS, Lucide, Tabler Icons, and fonts (BIZ UDPGothic, Chakra Petch). License texts are located in assets/licenses/.
Disclaimer
 * This is not an official Bridgestone World Solar Challenge tool. All event names and logos belong to their respective trademark owners.
 * Simulation and analysis outputs are reference estimates only. Actual driving and race strategy decisions remain the sole responsibility of the team.
