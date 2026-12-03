import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import {
  buildBuilding,
  buildBuildingFromData,
  setFloorVisibility,
  setViewLevel,
  setRoomTicketState,
  rebuildRoomGeometry,
  createConnectorMesh,
  createBuildingFootprint,
  applyHologramStyle,
  createHoloGrid,
  setHoloGridVisible,
} from "./building.js";
import { highlightRoom, updateHighlight, clearHighlight } from "./highlight.js";
import { raiseRoom, applyRaisedStyle, getRaisedId, updateRaised } from "./raise.js";
import { setFocus, clearFocus, getFocusId, updateFocus } from "./focus.js";
import {
  createCamera,
  flyToFloor,
  flyToBuilding,
  flyToArea,
  flyToCenital,
  setControlsMode,
  setLoginMode as setCameraLoginMode,
  updateLoginCamera,
} from "./camera.js";
import {
  addLabels,
  updateLabelVisibility,
  updateRoomLabel,
  ensureRoomLabel,
  removeRoomLabel,
  setLabelTheme,
  setLabelsEnabled,
  setLabelsOnly,
} from "./labels.js";
import { ALL_ROOMS, FLOOR_LABELS } from "./rooms.js";
import { FurnitureManager, loadMuebles } from "./furniture.js";
import { createComposer, resizeComposer } from "./postprocessing.js";
import { initEditor3D, setEditTool, isEditorTapBlocked } from "./editor3d.js";

// Sin configurar: en dev la API corre aparte en :5101; en el build se usa el
// mismo dominio (nginx hace proxy de /api/ y el 5101 no está abierto en la red).
const API_BASE =
  import.meta.env.VITE_API_URL ||
  (import.meta.env.DEV ? `http://${window.location.hostname}:5101` : window.location.origin);

// Color fallback por piso cuando la API no trae colorHex
const FLOOR_COLORS = {
  0: 0xe65100,
  1: 0x1565c0,
  2: 0x2e7d32,
  3: 0x4a148c,
};

/** Convierte "#rrggbb" a número entero 0xrrggbb para Three.js */
const hexStrToInt = (hex) => {
  if (!hex) return null;
  return parseInt(hex.replace("#", ""), 16);
};

// Token JWT recibido desde el frontend React vía postMessage
let _jwtToken = null;

// ════════════════════════════════════════════════════════════
// RENDERER
// ════════════════════════════════════════════════════════════
const renderer = new THREE.WebGLRenderer({ antialias: true });
// Máx. 1.5×: a 2× (pantallas HiDPI) se dibujaban 78 % más píxeles, cada uno con
// varias capas de vidrio transparente; con antialias la diferencia casi no se nota.
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.getElementById("canvas-container").appendChild(renderer.domElement);

// ════════════════════════════════════════════════════════════
// ESCENA — fondo neutro institucional claro (blanco hueso #f5f4f2)
// Sin gradiente ni cielo — se funde con la UI clara de SIAST.
// ════════════════════════════════════════════════════════════
const scene = new THREE.Scene();

scene.background = new THREE.Color(0xf5f4f2);
// Niebla muy suave del mismo tono para que los bordes no se corten abruptamente.
scene.fog = new THREE.Fog(0xf5f4f2, 100, 250);

// ── Tema activo (se sincroniza con el toggle de la UI) ──────────────────────
let _currentTheme = "light";

// Environment map procedural (RoomEnvironment) para reflejos PBR realistas
// en vidrio y metal sin coste de assets externos.
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
pmrem.dispose(); // la textura del environment persiste; el generador no se necesita más

// ── Iluminación de calidad ──────────────────────────────────────────────────
// Cielo/suelo: rellena sombras con luz fría arriba, cálida desde la losa.
const hemi = new THREE.HemisphereLight(0xdcecff, 0xb8a98f, 0.55);
scene.add(hemi);

// Luz principal (sol): sin sombras.
const dirLight = new THREE.DirectionalLight(0xfff4e6, 2.1);
// Luces giradas 180° junto con la cámara (que ahora mira desde el fondo):
// así el edificio conserva el mismo modelado de luz que antes.
dirLight.position.set(-38, 64, -44);
dirLight.castShadow = false;
scene.add(dirLight);

// Luz de relleno fría opuesta, baja intensidad, sin sombras (modela el ambiente).
const fillLight = new THREE.DirectionalLight(0xbcd4ff, 0.45);
fillLight.position.set(44, 30, 36);
scene.add(fillLight);

// Ambiente base muy tenue para que ninguna cara quede totalmente negra.
const ambient = new THREE.AmbientLight(0xffffff, 0.25);
scene.add(ambient);

// ════════════════════════════════════════════════════════════
// EDIFICIO — construido inmediatamente desde rooms.js
// Se actualiza desde la API en segundo plano
// ════════════════════════════════════════════════════════════

const liveRoomMap = {};

// Construir desde rooms.js de inmediato (sin esperar la API)
let { floorGroups, roomMeshes } = buildBuilding();

for (const room of ALL_ROOMS) {
  liveRoomMap[room.id] = { ...room };
}

for (const group of floorGroups.values()) {
  scene.add(group);
}

// El conector no se muestra como mesh estático — sus áreas se definen
// en el editor 2D y aparecen como cualquier otra área en el visor 3D.

// Huella del edificio en el suelo
const footprint = createBuildingFootprint();
scene.add(footprint);

// ── Muebles/cubículos dentro de las áreas (LOD) ──────────────────────────────
const furniture = new FurnitureManager(scene);

/**
 * Carga los muebles de las áreas dadas desde la API y (re)construye sus meshes.
 * Degradación elegante: si la API falla, el visor sigue funcionando sin muebles.
 * @param {Array} rooms - lista de rooms con { id } presentes en liveRoomMap
 */
const refreshMuebles = async (rooms) => {
  try {
    const mueblesByArea = await loadMuebles(rooms, API_BASE, _jwtToken);
    const total = Object.values(mueblesByArea).reduce((n, arr) => n + arr.length, 0);
    if (total === 0) {
      furniture.clear();
      return;
    }
    furniture.build(mueblesByArea, liveRoomMap);
    console.info(`[SIAST3D] ${total} muebles cargados en ${rooms.length} áreas`);
  } catch (err) {
    console.warn("[SIAST3D] No se pudieron cargar muebles:", err.message);
  }
};

// ── Actualización asíncrona desde la API (sin bloquear el render) ────────────
const apiAreaToRoom = (area) => ({
  id: area.id,
  label: area.label,
  floor: area.floor ?? 0,
  x1: area.gridX1,
  y1: area.gridY1,
  x2: area.gridX2,
  y2: area.gridY2,
  // Polígono (área con esquinas movidas o vértices agregados); null = rectángulo
  vertices: Array.isArray(area.vertices) && area.vertices.length >= 3 ? area.vertices : null,
  // Usar colorHex de la API si está disponible; fallback a color por piso
  color: hexStrToInt(area.colorHex) ?? FLOOR_COLORS[area.floor ?? 0] ?? 0x78909c,
});

// ── Señal de disponibilidad hacia el parent (React) ──────────────────────────
// liveRoomMap arranca poblado con ALL_ROOMS (rooms.js) de forma síncrona, pero
// áreas creadas solo en DB (editor de áreas) no existen ahí — llegan recién
// cuando la carga async de /api/catalogos/areas termina. Si React manda un
// comando de zoom (FLY_TO_AREA/HIGHLIGHT_ROOM) antes de ese punto, showArea
// puede fallar silenciosamente para esas áreas. VIEWER_READY se emite una sola
// vez, al resolver (éxito o error) esa carga inicial, para que React sepa que
// ya es seguro mandar comandos de zoom.
let _viewerReadySent = false;
const _notifyViewerReady = () => {
  if (_viewerReadySent) return;
  _viewerReadySent = true;
  parent?.postMessage({ type: "VIEWER_READY" }, "*");
};

/** Quita de la escena un área que ya no existe en la API (desactivada o sin mapear). */
const removeRoom = (areaId) => {
  const mesh = roomMeshes.get(areaId);
  if (mesh) {
    mesh.parent?.remove(mesh);
    mesh.geometry?.dispose();
    if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose());
    else mesh.material?.dispose();
    roomMeshes.delete(areaId);
  }
  removeRoomLabel(scene, areaId);
  delete liveRoomMap[areaId];
};

/**
 * Sincroniza la escena con /api/catalogos/areas: crea las áreas nuevas,
 * reconstruye las que cambiaron y quita las que ya no vienen. Corre al
 * arrancar y cada vez que React manda RELOAD_AREAS (alta/baja/guardado en
 * el editor de áreas), para no depender de recargar el iframe.
 */
const syncAreasFromApi = () =>
  // no-store: siempre lo último guardado, nunca una copia vieja del navegador.
  fetch(`${API_BASE}/api/catalogos/areas`, { cache: "no-store" })
    .then((r) => r.json())
    .then((json) => {
      // Respuesta de error (sin data): no tocar la escena
      if (!Array.isArray(json.data)) return;
      const areas = json.data.filter(
        (a) =>
          a.activo !== false &&
          a.gridX1 != null &&
          a.gridY1 != null &&
          a.gridX2 != null &&
          a.gridY2 != null,
      );

      console.info(`[SIAST3D] Actualizando ${areas.length} áreas desde API`);

      const idsApi = new Set(areas.map((a) => a.id));
      for (const id of Object.keys(liveRoomMap)) {
        if (!idsApi.has(id)) removeRoom(id);
      }

      for (const area of areas) {
        const room = apiAreaToRoom(area);
        // Actualizar label en el mapa
        if (liveRoomMap[room.id]) {
          liveRoomMap[room.id].label = room.label;
        }
        // Si la geometría, el piso o el color difieren de lo que hay en escena,
        // reconstruir el mesh
        const existing = liveRoomMap[room.id];
        const coordsChanged =
          !existing ||
          existing.x1 !== room.x1 ||
          existing.y1 !== room.y1 ||
          existing.x2 !== room.x2 ||
          existing.y2 !== room.y2 ||
          JSON.stringify(existing.vertices ?? null) !== JSON.stringify(room.vertices) ||
          existing.floor !== room.floor ||
          existing.color !== room.color;

        if (coordsChanged) {
          rebuildRoomGeometry({
            areaId: room.id,
            gridX1: room.x1,
            gridY1: room.y1,
            gridX2: room.x2,
            gridY2: room.y2,
            vertices: room.vertices,
            floor: room.floor,
            color: room.color, // color desde la API
            roomMeshes,
            floorGroups,
            roomMap: liveRoomMap,
          });
          liveRoomMap[room.id] = { ...room };
        }
        // Crear o actualizar la etiqueta flotante del cuarto
        const mesh = roomMeshes.get(room.id);
        if (mesh) {
          // Un área recién creada nace con su id como label (rebuildRoomGeometry)
          mesh.userData.label = room.label;
          ensureRoomLabel(scene, room.id, room.label, mesh);
        } else updateRoomLabel(room.id, room.label);
      }

      // Cargar muebles de las áreas ya posicionadas (coords reales en liveRoomMap)
      refreshMuebles(areas.map((a) => ({ id: a.id })));
    })
    .catch((err) => console.warn("[SIAST3D] No se pudo cargar áreas desde API:", err.message))
    .finally(() => _notifyViewerReady());

syncAreasFromApi();

// Lista de rooms actualmente en memoria para labels e info panel
const allRoomsLive = () => Object.values(liveRoomMap);

// ════════════════════════════════════════════════════════════
// CÁMARA
// ════════════════════════════════════════════════════════════
const { camera, controls } = createCamera(renderer);

// ════════════════════════════════════════════════════════════
// POST-PROCESADO (bloom holográfico)
// El composer se crea aquí porque necesita renderer, scene y camera listos.
// Solo se usa cuando _currentTheme === 'dark'; en claro se dibuja directo.
// ════════════════════════════════════════════════════════════
const composer = createComposer(renderer, scene, camera);

// ════════════════════════════════════════════════════════════
// LABELS
// ════════════════════════════════════════════════════════════
addLabels(scene, roomMeshes, allRoomsLive());

// ════════════════════════════════════════════════════════════
// ESTADO
// ════════════════════════════════════════════════════════════
let activeFloor = -1; // -1 = todos
let viewLevel = "building"; // 'building' | 'floor' | 'area'
let focusedAreaId = null; // roomId del área enfocada (nivel 'area')
let embedMode = false;
let loginMode = false;
const ticketPins = new Map(); // roomId → ticketData
let camMode = "orbita"; // 'orbita' | 'cenital' (botón del editor de áreas)

// Movimientos de cámara que respetan el modo: en cenital siempre desde arriba.
const flyFloor = (n) =>
  camMode === "cenital" ? flyToCenital(camera, controls, n) : flyToFloor(camera, controls, n);
const flyBuilding = () =>
  camMode === "cenital" ? flyToCenital(camera, controls, -1) : flyToBuilding(camera, controls);
const flyArea = (room) =>
  camMode === "cenital"
    ? flyToCenital(camera, controls, room.floor ?? 0, room)
    : flyToArea(camera, controls, room);

/**
 * Despacha el CustomEvent "siast:viewchange" en window para que la UI
 * (tab bar, badge de nivel) se sincronice con el estado real de la escena.
 * Se llama siempre que cambia viewLevel, sin importar el origen del cambio.
 *
 * @param {'building'|'floor'|'area'} level
 * @param {number}  floor      - piso activo (-1 si nivel building)
 * @param {string} [areaLabel] - label del área (solo si level='area')
 */
const _dispatchViewChange = (level, floor, areaLabel) => {
  window.dispatchEvent(
    new CustomEvent("siast:viewchange", {
      detail: { level, floor, areaLabel },
    }),
  );
};

// ════════════════════════════════════════════════════════════
// RAYCASTING (click en cuartos)
// ════════════════════════════════════════════════════════════
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
// ¿Se ve este objeto? (él y todos sus padres visibles)
const seVe = (obj) => {
  for (let o = obj; o; o = o.parent) if (!o.visible) return false;
  return true;
};

/** Piso (0..3) al que pertenece un objeto de la escena, o null. */
const pisoDe = (obj) => {
  for (let o = obj; o; o = o.parent) {
    for (const [floor, group] of floorGroups) if (group === o) return floor;
  }
  return null;
};

/**
 * Área bajo el rayo actual (o null).
 * · Piso / área: solo áreas visibles. three.js no descarta objetos ocultos al
 *   hacer raycast, y con la cámara arriba un clic en el piso 2 chocaba primero
 *   con un área oculta del piso 4.
 * · Edificio: las áreas están ocultas (solo se ven losas y muros). Se ve qué
 *   piso tocó el rayo primero y se toma el área de ese piso bajo el rayo.
 */
const pickRoom = () => {
  const visibles = [...roomMeshes.values()].filter(seVe);
  if (visibles.length) {
    const hit = raycaster.intersectObjects(visibles, false)[0];
    if (hit) return hit.object;
  }
  if (viewLevel !== "building") return null;
  const grupos = [...floorGroups.values()].filter((g) => g.visible);
  const primero = raycaster.intersectObjects(grupos, true).find((h) => seVe(h.object));
  const floor = primero ? pisoDe(primero.object) : null;
  if (floor == null) return null;
  const delPiso = [...roomMeshes.values()].filter((m) => m.userData.floor === floor);
  return raycaster.intersectObjects(delPiso, false)[0]?.object ?? null;
};

const onPointerClick = (e) => {
  if (embedMode) return;
  // Dibujar / borrar (o un vértice en edición) usan el toque para sí mismos
  if (isEditorTapBlocked()) return;
  pointer.x = (e.clientX / innerWidth) * 2 - 1;
  pointer.y = -(e.clientY / innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);

  // Prioridad: muebles visibles (LOD) por estar en primer plano al hacer zoom
  const muebleHits = raycaster.intersectObjects(furniture.visibleMeshes());
  if (muebleHits.length) {
    const m = muebleHits[0].object;
    const { muebleId, areaId, label, tipo } = m.userData;
    parent?.postMessage(
      { type: "MUEBLE_CLICKED", payload: { muebleId, areaId, label, tipo } },
      "*",
    );
    return;
  }

  // Con un área levantada (solicitudes) o con cambios sin guardar (Mapa de
  // Áreas) solo esa cuenta: las demás quedan de contexto y no reaccionan.
  const raisedId = getRaisedId() ?? editFocusId;
  if (raisedId) {
    invalidate();
    return;
  }

  const mesh = pickRoom();
  if (!mesh) {
    hideInfoPanel();
    return;
  }

  const { roomId, label, floor, x1, y1, x2, y2 } = mesh.userData;
  highlightRoom(roomMeshes, roomId);
  showInfoPanel({ roomId, label, floor, x1, y1, x2, y2 });

  // Entrar al nivel área al hacer click en un área. En el editor de áreas no:
  // seleccionar solo resalta, la cámara se queda donde el usuario la dejó.
  if (!EDITOR_MODE) window.SIAST3D.showArea(roomId);

  // Notificar al parent (postMessage)
  parent?.postMessage({ type: "ROOM_CLICKED", payload: { floor, roomId, label } }, "*");
};

// Toque / clic propio (mouse, dedo y lápiz). El evento "click" del navegador
// no siempre llega en táctil cuando OrbitControls maneja el dedo, así que se
// detecta el toque con pointerdown → pointerup: poco movimiento y poco tiempo.
// Arrastrar (rotar la cámara, mover un área) no cuenta como toque.
const TAP_MAX_PX = 8;
const TAP_MAX_MS = 600;
const _taps = new Map(); // pointerId → { x, y, t }
renderer.domElement.addEventListener("pointerdown", (e) => {
  if (e.button !== 0) return;
  // Un segundo dedo = gesto de cámara (zoom / desplazar): no es toque
  if (_taps.size > 0) {
    _taps.clear();
    return;
  }
  _taps.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now() });
});
renderer.domElement.addEventListener("pointerup", (e) => {
  const tap = _taps.get(e.pointerId);
  _taps.delete(e.pointerId);
  if (!tap) return;
  const lejos = Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > TAP_MAX_PX;
  if (lejos || performance.now() - tap.t > TAP_MAX_MS) return;
  const { clientX, clientY } = e;
  // Después de que el editor procese su propio pointerup (menú de vértice, etc.)
  setTimeout(() => onPointerClick({ clientX, clientY }), 0);
});
renderer.domElement.addEventListener("pointercancel", (e) => _taps.delete(e.pointerId));

// ════════════════════════════════════════════════════════════
// PANEL DE INFO
// ════════════════════════════════════════════════════════════
const panel = document.getElementById("info-panel");

// En /admin/areas el visor se embebe con ?editor=1: el EditPanel de React ya
// muestra nombre/piso/ID/cuadrícula, así que el info-panel del visor sobra y
// quedaba como "tarjeta fantasma" detrás del EditPanel (con datos undefined).
const EDITOR_MODE = new URLSearchParams(window.location.search).has("editor");

const showInfoPanel = ({ roomId, label, floor, x1, y1, x2, y2 }) => {
  if (EDITOR_MODE) return; // suprimido en el editor de áreas
  document.getElementById("panel-area-name").textContent = label ?? "—";
  document.getElementById("panel-floor").textContent = FLOOR_LABELS[floor] ?? floor ?? "—";
  document.getElementById("panel-id").textContent = roomId ?? "—";
  document.getElementById("panel-grid").textContent =
    x1 != null && y1 != null && x2 != null && y2 != null ? `(${x1},${y1}) → (${x2},${y2})` : "—";

  const ticketsEl = document.getElementById("panel-tickets");
  const pin = ticketPins.get(roomId);
  if (pin) {
    ticketsEl.textContent = `🎫 ${pin.count ?? 1} ticket(s) activo(s)`;
    ticketsEl.classList.add("visible");
  } else {
    ticketsEl.classList.remove("visible");
  }

  panel.classList.add("visible");
};

const hideInfoPanel = () => {
  panel.classList.remove("visible");
  clearHighlight(roomMeshes);
};

// Los handlers de click de la tab bar viven en index.html (script inline DOMContentLoaded).
// La sincronización del tab activo se hace vía el CustomEvent "siast:viewchange"
// que _dispatchViewChange() despacha desde showBuilding / showFloor / showArea.

// ════════════════════════════════════════════════════════════
// BARRA DEL ÁREA ENFOCADA — nombre completo arriba del visor (solicitudes)
// ════════════════════════════════════════════════════════════
const PISO_NOMBRE = { 0: "Planta baja", 1: "Piso 2", 2: "Piso 3", 3: "Piso 4" };
let _barraEl = null;

const mostrarBarraArea = (label, floor) => {
  if (!_barraEl) {
    _barraEl = document.createElement("div");
    Object.assign(_barraEl.style, {
      position: "absolute",
      top: "12px",
      left: "50%",
      transform: "translateX(-50%)",
      maxWidth: "calc(100% - 32px)",
      zIndex: "20",
      pointerEvents: "none",
      display: "flex",
      alignItems: "center",
      gap: "10px",
      padding: "8px 16px 8px 12px",
      background: "rgba(255,255,255,0.96)",
      borderLeft: "4px solid #9d2449",
      borderRadius: "10px",
      boxShadow: "0 4px 16px rgba(60,20,35,0.18)",
      fontFamily: '"Segoe UI", system-ui, sans-serif',
      color: "#3a1422",
      transition: "opacity 0.3s ease",
    });
    document.body.appendChild(_barraEl);
  }
  _barraEl.innerHTML = "";
  const piso = document.createElement("span");
  piso.textContent = PISO_NOMBRE[floor] ?? "";
  Object.assign(piso.style, {
    fontSize: "11px",
    fontWeight: "800",
    letterSpacing: "0.6px",
    textTransform: "uppercase",
    color: "#fff",
    background: "#9d2449",
    borderRadius: "6px",
    padding: "2px 8px",
    whiteSpace: "nowrap",
  });
  const nombre = document.createElement("span");
  nombre.textContent = label ?? "";
  Object.assign(nombre.style, { fontSize: "15px", fontWeight: "700", lineHeight: "1.25" });
  _barraEl.append(piso, nombre);
  _barraEl.style.opacity = "1";
};

/** Vuelve a aplicar el nivel de vista actual (restaura opacidades). */
const reaplicarVista = () => {
  setViewLevel(floorGroups, roomMeshes, viewLevel, {
    activeFloor,
    focusedAreaId: viewLevel === "area" ? focusedAreaId : null,
  });
  applyRaisedStyle();
};

// Área en edición en el Mapa de Áreas (las demás quedan bloqueadas y en gris)
let editFocusId = null;

// ════════════════════════════════════════════════════════════
// API PÚBLICA — window.SIAST3D
// ════════════════════════════════════════════════════════════
window.SIAST3D = {
  /** Botón "Órbita 3D / Cenital" del editor de áreas. */
  setCameraMode(mode) {
    camMode = mode === "cenital" ? "cenital" : "orbita";
    setControlsMode(controls, camMode);
    const room = viewLevel === "area" ? liveRoomMap[focusedAreaId] : null;
    if (room) flyArea(room);
    else if (activeFloor === -1) flyBuilding();
    else flyFloor(activeFloor);
    invalidate();
  },

  /**
   * Levanta el área con animación para señalar "aquí es" (solicitudes).
   * Se queda arriba hasta que se levante otra.
   */
  raiseArea(areaId) {
    const mesh = roomMeshes.get(areaId);
    if (!mesh) return;
    // Sin el pulso fuerte del resaltado: el área levantada tiene su propio
    // cambio de tono (claro ↔ oscuro) y flotación, ver raise.js
    clearHighlight(roomMeshes);
    raiseRoom(mesh, (m) => ensureRoomLabel(scene, areaId, m.userData.label, m));
    // A la vez que sube, el resto del piso pasa a un mismo gris tenue y solo
    // queda la etiqueta de esta área; su nombre completo va arriba del visor
    setFocus(roomMeshes, areaId, { duration: 900 });
    setLabelsOnly(areaId);
    mostrarBarraArea(mesh.userData.label, mesh.userData.floor);
    invalidate();
  },

  /**
   * Mapa de Áreas: área en edición. Las demás se ponen en gris, sin etiqueta
   * y no se pueden seleccionar ni mover hasta cerrar la edición.
   * @param {string|null} areaId  null = sin área en edición
   */
  setEditFocus(areaId) {
    editFocusId = areaId && roomMeshes.has(areaId) ? areaId : null;
    if (editFocusId) {
      setFocus(roomMeshes, editFocusId);
    } else if (clearFocus()) {
      reaplicarVista();
    }
    setLabelsOnly(editFocusId);
    invalidate();
  },

  /** Botón "Mostrar/Ocultar etiquetas" del editor de áreas. */
  setLabelsVisible(visible) {
    setLabelsEnabled(visible);
    invalidate();
  },

  highlightRoom(floorId, roomId) {
    highlightRoom(roomMeshes, roomId);
    // Sin info-panel: al enfocar desde React (detalle de solicitud) la barra del
    // área enfocada ya muestra nombre y piso; el panel salía como tarjeta duplicada.
    if (floorId !== undefined && floorId !== -1) {
      this.goToFloor(typeof floorId === "string" ? parseInt(floorId, 10) : floorId);
    }
  },

  goToFloor(floorNumber) {
    // Delegamos a showFloor / showBuilding para mantener viewLevel consistente
    if (floorNumber === -1) {
      this.showBuilding();
    } else {
      this.showFloor(floorNumber);
    }
  },

  /**
   * Nivel 'building': solo losas visibles, muebles ocultos, cámara alejada.
   */
  showBuilding({ fly = true } = {}) {
    viewLevel = "building";
    activeFloor = -1;
    focusedAreaId = null;
    setViewLevel(floorGroups, roomMeshes, "building", { activeFloor: -1, focusedAreaId: null });
    applyRaisedStyle();
    updateLabelVisibility(camera, floorGroups, -1);
    if (fly) flyBuilding();
    // Notificar a la UI (tab bar + badge) del cambio de nivel
    _dispatchViewChange("building", -1);
  },

  /**
   * Nivel 'floor': contornos de áreas del piso, muebles ocultos.
   * @param {number} n  piso (0=PB..3)
   */
  showFloor(n, { fly = true } = {}) {
    viewLevel = "floor";
    activeFloor = n;
    focusedAreaId = null;
    setViewLevel(floorGroups, roomMeshes, "floor", { activeFloor: n, focusedAreaId: null });
    applyRaisedStyle();
    updateLabelVisibility(camera, floorGroups, n);
    if (fly) flyFloor(n);
    // Notificar a la UI (tab bar + badge) del cambio de nivel
    _dispatchViewChange("floor", n);
  },

  /**
   * Nivel 'area': área enfocada con vidrio normal, resto del piso muy atenuado.
   * Los muebles se activan por LOD cuando la cámara se acerca.
   * @param {string} areaId
   */
  showArea(areaId) {
    const room = liveRoomMap[areaId];
    if (!room) {
      console.warn(`[SIAST3D] showArea: área "${areaId}" no encontrada en liveRoomMap`);
      return;
    }
    viewLevel = "area";
    focusedAreaId = areaId;
    activeFloor = room.floor ?? 0;
    setViewLevel(floorGroups, roomMeshes, "area", {
      activeFloor,
      focusedAreaId: areaId,
    });
    applyRaisedStyle();
    updateLabelVisibility(camera, floorGroups, activeFloor);
    flyArea(room);
    // Notificar a la UI (tab bar + badge) del cambio de nivel, incluyendo el label del área
    _dispatchViewChange("area", activeFloor, room.label);

    // Reintento de muebles: si no hay ninguno cargado (probable falta de JWT al arrancar),
    // intentar carga silenciosa usando el token actual (puede ser null — el servidor decide).
    if (furniture.entries.size === 0) {
      refreshMuebles(
        Object.values(liveRoomMap)
          .filter((r) => r.x1 != null)
          .map((r) => ({ id: r.id })),
      );
    }
  },

  setEmbedMode(enabled) {
    embedMode = enabled;
    controls.enabled = !enabled;
  },

  setLoginMode(enabled) {
    loginMode = enabled;
    setCameraLoginMode(enabled);
    controls.enabled = !enabled;
    document.getElementById("login-overlay").classList.toggle("visible", enabled);
    // Ocultar badge de nivel en modo login (floor-controls y theme-toggle ya no existen)
    const el = document.getElementById("level-badge");
    if (el) el.style.display = enabled ? "none" : "";
  },

  /**
   * Cambia el tema visual de la escena Three.js (fondo, niebla, luces).
   * La UI overlay ya usa variables CSS — este método solo actualiza la escena.
   *
   * @param {'light'|'dark'} theme
   */
  setTheme(theme) {
    // El visor usa tema claro por defecto para integrarse con la UI de SIAST.
    // SET_THEME vía postMessage aún funciona pero el default inicial es siempre "light".
    _currentTheme = theme;
    setLabelTheme(theme);

    if (theme === "dark") {
      // Fondo oscuro: noche
      scene.background = new THREE.Color(0x070b14);
      scene.fog.color.setHex(0x0a0f1a);
      dirLight.intensity = 1.6;
      hemi.intensity = 0.35;
      ambient.intensity = 0.18;
    } else {
      // Fondo neutro institucional (blanco hueso) — mismo que la escena inicial
      scene.background = new THREE.Color(0xf5f4f2);
      scene.fog.color.setHex(0xf5f4f2);
      dirLight.intensity = 2.1;
      hemi.intensity = 0.55;
      ambient.intensity = 0.25;
    }
    // shadowMap permanece deshabilitado en todos los temas

    // Reconfigurar materiales y aristas para el look holográfico (oscuro) o limpio (claro)
    applyHologramStyle(scene, theme === "dark");
  },

  showTicketPin(roomId, ticketData) {
    ticketPins.set(roomId, ticketData);
    const mesh = roomMeshes.get(roomId);
    setRoomTicketState(
      mesh,
      ticketData.estado === "ASIGNADO" || ticketData.estado === "EN_PROGRESO"
        ? "asignado"
        : "activo",
    );
  },

  hideTicketPin(roomId) {
    ticketPins.delete(roomId);
    const mesh = roomMeshes.get(roomId);
    if (mesh) {
      mesh.material.color.setHex(mesh.userData.baseColor);
    }
  },

  /**
   * Actualiza el label de un cuarto en tiempo real.
   * Modifica liveRoomMap en memoria y re-dibuja el sprite de texto.
   *
   * @param {string} areaId   - id del cuarto
   * @param {string} newLabel - nuevo texto a mostrar
   */
  updateAreaLabel(areaId, newLabel) {
    if (!areaId || !newLabel) return;

    // Actualizar el mapa vivo en memoria
    if (liveRoomMap[areaId]) {
      liveRoomMap[areaId].label = newLabel;
    }

    // Actualizar la malla del cuarto (userData) para que el panel de click sea consistente
    const mesh = roomMeshes.get(areaId);
    if (mesh) {
      mesh.userData.label = newLabel;
    }

    // Re-dibujar el sprite flotante
    updateRoomLabel(areaId, newLabel);
  },

  /**
   * Destruye el mesh de un área y lo reconstruye con nuevas coordenadas de cuadrícula.
   * Actualiza liveRoomMap en memoria.
   *
   * @param {string} areaId
   * @param {number} gridX1
   * @param {number} gridY1
   * @param {number} gridX2
   * @param {number} gridY2
   * @param {number} floor
   * @param {number[][]|null} [vertices] - polígono (3+ vértices); null/omitido = rectángulo
   */
  updateAreaGeometry(areaId, gridX1, gridY1, gridX2, gridY2, floor, vertices = null) {
    if (!areaId || gridX1 == null || gridY1 == null || gridX2 == null || gridY2 == null) return;

    const resolvedFloor = floor ?? liveRoomMap[areaId]?.floor ?? 0;

    rebuildRoomGeometry({
      areaId,
      gridX1,
      gridY1,
      gridX2,
      gridY2,
      vertices: Array.isArray(vertices) && vertices.length >= 3 ? vertices : null,
      floor: resolvedFloor,
      roomMeshes,
      floorGroups,
      roomMap: liveRoomMap,
    });

    console.info(
      `[SIAST3D] Geometría de "${areaId}" actualizada: (${gridX1},${gridY1})→(${gridX2},${gridY2}) piso ${resolvedFloor}`,
    );

    // Reposicionar los muebles del área editada para que sigan alineados
    refreshMuebles(Object.keys(liveRoomMap).map((id) => ({ id })));
  },

  /**
   * Resalta un mueble específico: cambia al piso del área, coloca el pin de
   * ticket sobre el mueble y hace zoom suave hacia él.
   * @param {number} muebleId
   * @param {string} [areaId] - opcional; si se omite se infiere del registro del mueble
   */
  highlightMueble(muebleId, areaId) {
    const entry = furniture.getEntry(muebleId);
    if (!entry) {
      console.warn(`[SIAST3D] Mueble ${muebleId} no encontrado`);
      return;
    }
    const resolvedAreaId = areaId ?? entry.areaId;
    const room = liveRoomMap[resolvedAreaId];
    const floor = room?.floor ?? 0;

    // Asegurar que el piso del mueble esté visible
    if (activeFloor !== -1 && activeFloor !== floor) {
      this.goToFloor(floor);
    } else if (floor >= 0) {
      flyFloor(floor);
    }

    // Colocar pin sobre el mueble (se muestra cuando el LOD lo hace visible)
    furniture.showPin(muebleId);

    // Resaltar también el área padre para contexto
    highlightRoom(roomMeshes, resolvedAreaId);
  },

  /** Oculta el pin de ticket de muebles. */
  hideMueblePin() {
    furniture.hidePin();
  },

  async showEmployee(rfc) {
    try {
      const headers = _jwtToken ? { Authorization: `Bearer ${_jwtToken}` } : {};
      const res = await fetch(`${API_BASE}/api/employee/location?rfc=${rfc}`, { headers });
      if (!res.ok) return;
      const data = await res.json();
      this.highlightRoom(data.floor, data.areaId);
      flyFloor(data.floor);
    } catch (e) {
      console.warn("SIAST3D.showEmployee error:", e);
    }
  },
};

// ════════════════════════════════════════════════════════════
// EDITOR 3D DE ÁREAS — solo con ?editor=1
// Herramientas move/draw/resize/delete vía mensaje SET_EDIT_TOOL.
// Toda la lógica (validación de huella, snap, handles, drags) vive
// en editor3d.js; aquí solo se inyectan las referencias de la escena.
// ════════════════════════════════════════════════════════════
if (EDITOR_MODE) {
  initEditor3D({
    renderer,
    camera,
    controls,
    scene,
    roomMeshes,
    liveRoomMap,
    getActiveFloor: () => activeFloor,
    // Con un área en edición, las demás no se pueden mover ni redimensionar
    canPick: (areaId) => !editFocusId || areaId === editFocusId,
    // Aplica la geometría final tras un move/resize válido: reconstruye el
    // mesh (rebuildRoomGeometry + muebles) y reancla el label flotante.
    applyGeometry: (areaId, rect, floor, vertices = null) => {
      window.SIAST3D.updateAreaGeometry(
        areaId,
        rect.x1,
        rect.y1,
        rect.x2,
        rect.y2,
        floor,
        vertices,
      );
      const mesh = roomMeshes.get(areaId);
      if (mesh) ensureRoomLabel(scene, areaId, mesh.userData.label, mesh);
    },
  });
}

// ════════════════════════════════════════════════════════════
// postMessage listener (integración con frontend React)
// ════════════════════════════════════════════════════════════
// Orígenes aceptados: el propio (build bajo /visor3d/) o cualquier puerto del
// mismo host (dev: React en <host>:5173 embebe el visor de <host>:5174, sea
// localhost, siast.local o la IP de la máquina en la red).
const isAllowedOrigin = (origin) => {
  if (origin === window.location.origin) return true;
  try {
    return new URL(origin).hostname === window.location.hostname;
  } catch {
    return false;
  }
};

window.addEventListener("message", (e) => {
  if (!isAllowedOrigin(e.origin)) return;
  const { type, payload } = e.data ?? {};
  if (!type) return;

  switch (type) {
    case "SET_TOKEN":
      _jwtToken = payload.token ?? null;
      // El fetch inicial de muebles corre sin token (401 silencioso); al recibir
      // el JWT se reintenta para que los muebles aparezcan sin esperar otra edición.
      if (_jwtToken) refreshMuebles(allRoomsLive().filter((r) => r.x1 != null));
      break;
    case "HIGHLIGHT_ROOM":
      window.SIAST3D.highlightRoom(payload.floor, payload.roomId);
      // raise: el área sube y se queda levantada (detalle de solicitud: vista del piso)
      if (payload?.raise) window.SIAST3D.raiseArea(payload.roomId);
      break;
    case "SHOW_EMPLOYEE": {
      // payload: { rfc?, nombre, area (roomId), floor }
      // El panel del visor solo tiene campos de ÁREA (nombre/piso/ID/cuadrícula);
      // no hay un campo dedicado al nombre del empleado, así que se antepone al
      // label del área. Todo con fallback explícito — nunca "undefined".
      const room = liveRoomMap[payload?.area];
      const areaLabel = room?.label ?? payload?.area ?? "Área desconocida";
      const empleadoNombre = payload?.nombre ?? "";
      const floor = payload?.floor ?? room?.floor ?? 0;

      window.SIAST3D.highlightRoom(floor, payload?.area);
      flyFloor(floor);
      showInfoPanel({
        roomId: payload?.area,
        label: empleadoNombre ? `${empleadoNombre} — ${areaLabel}` : areaLabel,
        floor,
        x1: room?.x1,
        y1: room?.y1,
        x2: room?.x2,
        y2: room?.y2,
      });
      break;
    }
    case "SET_LOGIN_MODE":
      window.SIAST3D.setLoginMode(payload.enabled);
      break;
    case "GO_TO_FLOOR":
      // keepCamera: si el visor ya está en ese piso, no reencuadrar (conserva
      // la vista que el usuario dejó, p. ej. al activar "Dibujar área").
      // En otro piso: cambia lo que se ve, pero sin mover la cámara.
      if (payload?.keepCamera) {
        if (activeFloor === payload.floor) break;
        if (payload.floor === -1) window.SIAST3D.showBuilding({ fly: false });
        else window.SIAST3D.showFloor(payload.floor, { fly: false });
        break;
      }
      window.SIAST3D.goToFloor(payload.floor);
      break;
    case "SET_THEME":
      // Permite que React cambie el tema del visor explícitamente.
      // El default es siempre "light"; SET_THEME sobrescribe eso.
      if (payload?.theme === "light" || payload?.theme === "dark") {
        window.SIAST3D.setTheme(payload.theme);
      }
      break;
    case "SHOW_TICKET_PIN":
      window.SIAST3D.showTicketPin(payload.roomId, payload.ticketData);
      break;
    case "HIDE_TICKET_PIN":
      window.SIAST3D.hideTicketPin(payload.roomId);
      break;
    case "HIGHLIGHT_MUEBLE": {
      // Soporta { type, payload: { muebleId, areaId } } y { type, muebleId, areaId }
      const p = payload ?? e.data;
      window.SIAST3D.highlightMueble(p.muebleId, p.areaId);
      break;
    }
    case "HIDE_MUEBLE_PIN":
      window.SIAST3D.hideMueblePin();
      break;
    case "SET_EDIT_TOOL":
      // Herramientas de edición de áreas — solo activas con ?editor=1.
      // Payload: { tool: 'select'|'move'|'draw'|'resize'|'delete' }
      if (EDITOR_MODE && payload?.tool) {
        setEditTool(payload.tool);
      }
      break;
    case "SET_CAMERA_MODE":
      // Payload: { mode: 'orbita' | 'cenital' }
      window.SIAST3D.setCameraMode(payload?.mode);
      break;
    case "SET_EDIT_FOCUS":
      // Payload: { areaId: string | null } — área abierta en el panel de edición
      window.SIAST3D.setEditFocus(payload?.areaId ?? null);
      break;
    case "SET_LABELS_VISIBLE":
      // Payload: { visible: boolean }
      window.SIAST3D.setLabelsVisible(payload?.visible !== false);
      break;
    case "RELOAD_AREAS":
      // El editor de áreas creó/guardó/desactivó áreas: releer de la API.
      syncAreasFromApi();
      break;
    case "FLY_TO_AREA":
      // Transición de cámara suave desde cualquier nivel hasta el área indicada.
      // Payload: { areaId: string }
      // Equivale a llamar window.SIAST3D.showArea(areaId) que ya incluye flyToArea.
      if (payload?.areaId && payload.raise) {
        // Nueva solicitud: el piso completo del área (referencia de cómo está
        // distribuido el edificio; las demás áreas no se pueden seleccionar)
        // y el área sube.
        const room = liveRoomMap[payload.areaId];
        if (room) {
          window.SIAST3D.showFloor(room.floor ?? 0);
          window.SIAST3D.raiseArea(payload.areaId);
        }
      } else if (payload?.areaId) {
        window.SIAST3D.showArea(payload.areaId);
      }
      break;
  }
});

// Listener separado para eventos del módulo de Áreas del Edificio.
// Formatos:
//   { type: 'siast:updateAreaLabel',    areaId, label }
//   { type: 'siast:updateAreaGeometry', areaId, gridX1, gridY1, gridX2, gridY2, floor }
window.addEventListener("message", (event) => {
  if (!isAllowedOrigin(event.origin)) return;
  const msg = event.data ?? {};

  if (msg.type === "siast:updateAreaLabel" && msg.areaId && msg.label) {
    window.SIAST3D?.updateAreaLabel(msg.areaId, msg.label);
    return;
  }

  if (msg.type === "siast:updateAreaGeometry" && msg.areaId) {
    window.SIAST3D?.updateAreaGeometry(
      msg.areaId,
      msg.gridX1,
      msg.gridY1,
      msg.gridX2,
      msg.gridY2,
      msg.floor,
      msg.vertices,
    );
    return;
  }
});

// ════════════════════════════════════════════════════════════
// ANIMACIÓN DE ENTRADA — pisos aparecen de abajo hacia arriba
// ════════════════════════════════════════════════════════════
const animateEntry = () => {
  const bar = document.getElementById("loader-bar");
  const loader = document.getElementById("loader");

  // Ocultar todos los pisos inicialmente
  for (const group of floorGroups.values()) {
    group.visible = false;
  }

  const floors = [0, 1, 2, 3];
  let shown = 0;

  const showNextFloor = () => {
    if (shown >= floors.length) {
      setTimeout(() => {
        loader.classList.add("hidden");
        setTimeout(() => {
          loader.style.display = "none";
        }, 700);
      }, 300);
      return;
    }
    const floor = floors[shown];
    const group = floorGroups.get(floor);
    // Si ya se pidió un piso o un área (p. ej. solicitudes), no volver a
    // mostrar los otros pisos: solo se anima el que está a la vista.
    const enVista = viewLevel === "building" || floor === activeFloor;
    if (group && enVista) {
      group.visible = true;
      // Animar desde abajo
      const targetY = 0;
      group.position.y = -8;
      const t0 = performance.now();
      const rise = (now) => {
        const t = Math.min((now - t0) / 500, 1);
        const ease = 1 - Math.pow(1 - t, 2);
        group.position.y = -8 + 8 * ease;
        if (t < 1) requestAnimationFrame(rise);
      };
      requestAnimationFrame(rise);
    }
    shown++;
    bar.style.width = `${(shown / floors.length) * 100}%`;
    setTimeout(showNextFloor, 480);
  };

  showNextFloor();
};

// ════════════════════════════════════════════════════════════
// LOOP DE RENDER
// ════════════════════════════════════════════════════════════
const clock = new THREE.Clock();
let _rafId = null;

// ── Render bajo demanda ─────────────────────────────────────────────────────
// Antes se dibujaba la escena completa 60 veces por segundo aunque nada se
// moviera; con muchas áreas (vidrio transparente + etiquetas) eso pesaba.
// Ahora solo se dibuja cuando algo cambia: cámara, interacción, mensajes del
// editor, fundidos de etiquetas o el pulso del área seleccionada. En reposo
// queda un latido de ~4 fps para cambios que no avisan (cargas de la API).
const IDLE_FRAME_MS = 250;
const FRAMES_AFTER_INVALIDATE = 30; // ~0.5 s a 60 fps tras cada evento
let _framesPendientes = 240; // primeros ~4 s siempre: animación de entrada de pisos
let _lastDrawT = 0;
const _lastCamPos = new THREE.Vector3();
const _lastCamQuat = new THREE.Quaternion();

/** Pide redibujar los próximos frames (llamar tras cualquier cambio de escena). */
const invalidate = () => {
  _framesPendientes = Math.max(_framesPendientes, FRAMES_AFTER_INVALIDATE);
};

for (const ev of ["pointerdown", "pointermove", "pointerup", "wheel", "keydown", "message"]) {
  window.addEventListener(ev, invalidate, { passive: true });
}
controls.addEventListener("change", invalidate);

const render = () => {
  _rafId = requestAnimationFrame(render);
  const delta = clock.getDelta();

  controls.update();
  const pulsando = updateHighlight(delta);
  const elevada = updateRaised(); // área levantada: sube, flota y cambia de tono
  const enfocando = updateFocus(); // resto del piso pasando a gris
  updateLoginCamera(camera, controls, delta);

  const camaraMovida =
    !camera.position.equals(_lastCamPos) || !camera.quaternion.equals(_lastCamQuat);
  const now = performance.now();
  const debeDibujar =
    camaraMovida ||
    pulsando ||
    elevada ||
    enfocando ||
    loginMode ||
    _framesPendientes > 0 ||
    now - _lastDrawT >= IDLE_FRAME_MS;
  if (!debeDibujar) return;

  if (_framesPendientes > 0) _framesPendientes--;
  _lastDrawT = now;
  _lastCamPos.copy(camera.position);
  _lastCamQuat.copy(camera.quaternion);

  // Etiquetas en fundido → seguir dibujando hasta que terminen
  if (updateLabelVisibility(camera, floorGroups, activeFloor)) invalidate();
  // Los muebles solo aplican LOD en nivel 'area'; en building/floor fuerza invisible.
  furniture.updateVisibility(camera, activeFloor, viewLevel === "area");

  // En tema oscuro: composer con bloom holográfico (UnrealBloomPass + OutputPass).
  // En tema claro: render directo — sin postprocesado, materiales sólidos normales.
  // IMPORTANTE: nunca llamar ambos en el mismo frame para evitar doble render.
  if (_currentTheme === "dark") {
    composer.render();
  } else {
    renderer.render(scene, camera);
  }
};

// Pausar render cuando la pestaña/iframe no está visible
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    if (_rafId !== null) {
      cancelAnimationFrame(_rafId);
      _rafId = null;
    }
  } else {
    if (_rafId === null) {
      clock.getDelta(); // descartar delta acumulado durante la pausa
      render();
    }
  }
});

// ════════════════════════════════════════════════════════════
// RESIZE
// ════════════════════════════════════════════════════════════
window.addEventListener("resize", () => {
  invalidate();
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  // Actualizar resolución del EffectComposer (bloom resolution debe coincidir con el viewport)
  resizeComposer(innerWidth, innerHeight);
});

// ════════════════════════════════════════════════════════════
// INICIO
// ════════════════════════════════════════════════════════════
animateEntry();
render();

// Forzar siempre tema claro al arrancar — el visor se integra con
// la UI institucional clara de SIAST. El modo oscuro/holograma queda
// disponible vía setTheme("dark") / SET_THEME pero no es el default.
window.SIAST3D.setTheme("light");

// Despachar el viewLevel inicial para que la tab bar arranque con "Edificio" activo
_dispatchViewChange("building", -1);
