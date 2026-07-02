const API = {
    async post(path, data) {
        const r = await fetch(path, {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify(data)
        });
        return r.json();
    },
    async get(path) {
        const r = await fetch(path);
        return r.json();
    },
    async upload(path, formData) {
        const r = await fetch(path, {
            method: 'POST',
            body: formData
        });
        return r.json();
    }
};

let map, drawnItems, drawControl;
let layerGroup = {};
let activeTab = 'local';
let queryMode = null;
let measureControl = null;

init();

function init() {
    initMap();
    initTabs();
    initEventListeners();
    updateLayerList();
}

function initMap() {
    map = L.map('map', {
        center: [-15.0, -60.0],
        zoom: 4,
        fullscreenControl: true,
        zoomControl: true
    });

    initBasemapDefs();
    setBasemap('osm');

    drawnItems = new L.FeatureGroup();
    map.addLayer(drawnItems);

    drawControl = new L.Control.Draw({
        edit: { featureGroup: drawnItems },
        draw: {
            polygon: true, polyline: true, rectangle: true,
            circle: true, marker: true, circlemarker: false
        }
    });
    map.addControl(drawControl);

    map.on('mousemove', (e) => {
        document.getElementById('coord-mouse').textContent =
            `Lat: ${e.latlng.lat.toFixed(6)}, Lon: ${e.latlng.lng.toFixed(6)}`;
    });

    map.on('zoomend', () => {
        document.getElementById('coord-zoom').textContent = `Zoom: ${map.getZoom()}`;
        const equatorLength = 40075016.686;
        const metersPerPixel = equatorLength / Math.pow(2, map.getZoom() + 8);
        const scale = Math.round(metersPerPixel * 256);
        document.getElementById('coord-scale').textContent =
            scale > 1000 ? `Escala: 1:${Math.round(scale / 1000)}k` : `Escala: 1:${scale}`;
    });

    map.on('draw:created', (e) => {
        drawnItems.addLayer(e.layer);
    });

    map.on('click', (e) => {
        if (queryMode === 'identify') {
            identifyAtPoint(e.latlng);
        }
    });
}

function initBasemapDefs() {
    window._basemapDefs = {
        osm:       { name: 'OpenStreetMap',        url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',                          maxZoom: 19, attr: 'OpenStreetMap' },
        satellite: { name: 'Satélite (Esri)',       url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', maxZoom: 19, attr: 'Esri' },
        topo:      { name: 'Topográfico (OpenTopoMap)', url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',                         maxZoom: 17, attr: 'OpenTopoMap' },
        dark:      { name: 'Oscuro (CARTO)',        url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',              maxZoom: 19, attr: 'CARTO' },
        streets:   { name: 'Calles (OSM.de)',       url: 'https://{s}.tile.openstreetmap.de/{z}/{x}/{y}.png',                           maxZoom: 19, attr: 'OSM DE' },
        hot:       { name: 'Humanitario (HOT)',     url: 'https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png',                      maxZoom: 19, attr: 'HOT OSM' },
        esri_streets: { name: 'Calles (Esri)',      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', maxZoom: 19, attr: 'Esri' },
        esri_topo: { name: 'Topográfico (Esri)',    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}', maxZoom: 19, attr: 'Esri' },
        positron:  { name: 'Claro (CARTO Positron)', url: 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',            maxZoom: 19, attr: 'CARTO' },
        cyclosm:   { name: 'Ciclismo (CyclOSM)',    url: 'https://{s}.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png',          maxZoom: 19, attr: 'CyclOSM' },
        hydda:     { name: 'Hydda Full',            url: 'https://{s}.tile.openstreetmap.se/hydda/full/{z}/{x}/{y}.png',               maxZoom: 18, attr: 'OSM SE' },
        wikimedia: { name: 'Wikimedia',             url: 'https://maps.wikimedia.org/osm-intl/{z}/{x}/{y}.png',                        maxZoom: 19, attr: 'Wikimedia' },
    };

    window._basemapLayers = {};
    for (const [key, def] of Object.entries(window._basemapDefs)) {
        window._basemapLayers[key] = L.tileLayer(def.url, {
            maxZoom: def.maxZoom,
            attribution: `&copy; <a href="#">${def.attr}</a>`
        });
    }
}

function setBasemap(type) {
    const layer = window._basemapLayers && window._basemapLayers[type];
    if (!layer) return;
    if (window._basemapLayer) {
        map.removeLayer(window._basemapLayer);
    }
    map.addLayer(layer);
    window._basemapLayer = layer;
}

function initTabs() {
    document.querySelectorAll('.nav-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
            document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
            btn.classList.add('active');
            const tab = document.getElementById(`tab-${btn.dataset.tab}`);
            if (tab) tab.classList.add('active');
            activeTab = btn.dataset.tab;
        });
    });
}

function initEventListeners() {
    document.getElementById('btn-scan').addEventListener('click', scanLocalData);
    document.getElementById('qgis-upload').addEventListener('click', uploadQGIS);
    document.getElementById('btn-identify').addEventListener('click', toggleIdentify);
    document.getElementById('btn-measure').addEventListener('click', toggleMeasure);
    document.getElementById('btn-filter').addEventListener('click', showFilterDialog);
    document.getElementById('close-popup').addEventListener('click', () => {
        document.getElementById('feature-popup').style.display = 'none';
    });
    document.getElementById('basemap-select').addEventListener('change', (e) => {
        setBasemap(e.target.value);
    });
    document.getElementById('btn-export-png').addEventListener('click', exportPNG);
    document.getElementById('btn-export-pdf').addEventListener('click', exportPDF);
    document.getElementById('btn-export-geojson').addEventListener('click', exportGeoJSON);
    document.getElementById('btn-reset-map').addEventListener('click', () => {
        map.setView([-15.0, -60.0], 4);
    });
    document.getElementById('btn-wms-connect').addEventListener('click', wmsConnect);
    document.getElementById('btn-wms-add').addEventListener('click', wmsAddLayers);
    document.getElementById('wms-preset').addEventListener('change', wmsPresetChanged);

    // Floating layer panel toggle
    const panelHeader = document.getElementById('layer-panel-toggle');
    if (panelHeader) {
        panelHeader.addEventListener('click', () => {
            const body = document.getElementById('layer-panel-body');
            const icon = panelHeader.querySelector('.toggle-icon');
            if (body.style.display === 'none') {
                body.style.display = 'block';
                icon.className = 'fas fa-chevron-up toggle-icon';
                panelHeader.classList.remove('collapsed');
            } else {
                body.style.display = 'none';
                icon.className = 'fas fa-chevron-down toggle-icon';
                panelHeader.classList.add('collapsed');
            }
        });
    }

    // Floating settings panel toggle
    const settingsHeader = document.getElementById('settings-panel-toggle');
    if (settingsHeader) {
        settingsHeader.addEventListener('click', () => {
            const body = document.getElementById('settings-panel-body');
            const icon = settingsHeader.querySelector('.toggle-icon');
            if (body.style.display === 'none') {
                body.style.display = 'block';
                icon.className = 'fas fa-chevron-up toggle-icon';
                settingsHeader.classList.remove('collapsed');
            } else {
                body.style.display = 'none';
                icon.className = 'fas fa-chevron-down toggle-icon';
                settingsHeader.classList.add('collapsed');
            }
        });
    }

    // Floating export button
    const exportBtn = document.getElementById('export-btn-float');
    const exportMenu = document.getElementById('export-popup-menu');
    if (exportBtn && exportMenu) {
        exportBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            exportMenu.style.display = exportMenu.style.display === 'block' ? 'none' : 'block';
        });
        document.addEventListener('click', () => {
            exportMenu.style.display = 'none';
        });
        exportMenu.addEventListener('click', (e) => {
            e.stopPropagation();
        });
    }
    // Floating query button
    const queryBtn = document.getElementById('query-btn-float');
    const queryMenu = document.getElementById('query-popup-menu');
    if (queryBtn && queryMenu) {
        queryBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            queryMenu.style.display = queryMenu.style.display === 'block' ? 'none' : 'block';
        });
        document.addEventListener('click', () => {
            queryMenu.style.display = 'none';
        });
        queryMenu.addEventListener('click', (e) => {
            e.stopPropagation();
        });
    }
    // Export menu options
    document.getElementById('btn-export-png-float')?.addEventListener('click', exportPNG);
    document.getElementById('btn-export-pdf-float')?.addEventListener('click', exportPDF);
    document.getElementById('btn-export-geojson-float')?.addEventListener('click', exportGeoJSON);
}

const WMS_PRESETS = {
    sgc_geologico: {
        url: 'https://srvags.sgc.gov.co/arcgis/services/Atlas_Geologico_Colombiano/Atlas_Geologico_Colombia/MapServer/WMSServer?SERVICE=WMS&REQUEST=GetCapabilities',
        name: 'SGC - Atlas Geológico de Colombia'
    },
    sgc_geoquimico: {
        url: 'https://srvags.sgc.gov.co/arcgis/services/Atlas_Geoquimico_V2016/Atlas_Geoquimico_de_Colombia_V2016/MapServer/WMSServer?SERVICE=WMS&REQUEST=GetCapabilities',
        name: 'SGC - Atlas Geoquímico V2016'
    },
    sgc_amenaza_mm: {
        url: 'https://srvags.sgc.gov.co/arcgis/services/Mapa_Nacional_Amenaza_Mov_Masa_100K/Mapa_Nacional_Amenaza_Movimientos_Masa_100K/MapServer/WMSServer?SERVICE=WMS&REQUEST=GetCapabilities',
        name: 'SGC - Amenaza Mov. Masa 100K'
    },
    sgc_carbonifero: {
        url: 'https://srvags.sgc.gov.co/arcgis/services/Mapa_Potencial_Carbonifero_Colombia/Mapa_Potencial_Carbonifero_Colombia/MapServer/WMSServer?SERVICE=WMS&REQUEST=GetCapabilities',
        name: 'SGC - Potencial Carbonífero'
    },
    sgc_gnss: {
        url: 'https://srvags.sgc.gov.co/arcgis/services/Estaciones_GNSS/Estaciones_GNSS_SGC_2014/MapServer/WMSServer?SERVICE=WMS&REQUEST=GetCapabilities',
        name: 'SGC - Estaciones GNSS 2014'
    },
    sgc_pexas: {
        url: 'https://srvags.sgc.gov.co/arcgis/services/PEXAS/PEXAS_Cartografia_Geologica_Disponible/MapServer/WMSServer?SERVICE=WMS&REQUEST=GetCapabilities',
        name: 'SGC - Cartografía Geol. Disponible'
    },
    usgs_topo: {
        url: 'https://basemap.nationalmap.gov/arcgis/services/USGSTopo/MapServer/WMSServer?SERVICE=WMS&REQUEST=GetCapabilities',
        name: 'USGS - Topographic National Map'
    },
    nasa_gibs: {
        url: 'https://gibs.earthdata.nasa.gov/wms/epsg3857/best/wms.cgi?SERVICE=WMS&REQUEST=GetCapabilities',
        name: 'NASA GIBS - Satélite MODIS/VIIRS'
    },
};

let wmsBaseUrl = '';
let wmsFetchedLayers = [];

function wmsPresetChanged() {
    const key = document.getElementById('wms-preset').value;
    const urlInput = document.getElementById('wms-url');
    if (key && WMS_PRESETS[key]) {
        urlInput.value = WMS_PRESETS[key].url;
    }
}

async function wmsConnect() {
    let url = document.getElementById('wms-url').value.trim();
    if (!url) {
        showStatus(document.getElementById('wms-status'), 'error', 'Ingresa una URL WMS');
        return;
    }

    const statusEl = document.getElementById('wms-status');
    const layersDiv = document.getElementById('wms-layers');

    showLoading(true);
    try {
        const result = await API.post('/api/wms/capabilities', { url });
        if (result.success) {
            wmsBaseUrl = url;
            wmsFetchedLayers = result.layers || [];
            showStatus(statusEl, 'success',
                `"${result.service_title}" — ${result.layers.length} capas disponibles`);
            renderWMSLayers(layersDiv, result.layers);
            document.getElementById('wms-actions').style.display = 'block';
        } else {
            showStatus(statusEl, 'error', result.error);
        }
    } catch (e) {
        showStatus(statusEl, 'error', e.message);
    }
    showLoading(false);
}

function renderWMSLayers(container, layers) {
    container.innerHTML = '';
    if (!layers || layers.length === 0) {
        container.innerHTML = '<p class="help-text">No se encontraron capas con nombre en este servicio.</p>';
        return;
    }

    const table = document.createElement('div');
    table.className = 'table-list';

    // Select all / deselect all
    const toolbar = document.createElement('div');
    toolbar.style.cssText = 'display:flex;gap:6px;margin-bottom:6px;align-items:center';
    toolbar.innerHTML = `
        <label style="font-size:12px;display:flex;align-items:center;gap:4px">
            <input type="checkbox" id="wms-select-all" checked> Seleccionar todas
        </label>
    `;
    container.appendChild(toolbar);

    layers.forEach((layer, idx) => {
        const div = document.createElement('div');
        div.className = 'table-item';
        div.style.paddingLeft = '12px';
        div.style.borderLeftColor = '#9b59b6';

        div.innerHTML = `
            <div class="table-name" style="display:flex;align-items:center;gap:6px">
                <input type="checkbox" class="wms-layer-cb" data-idx="${idx}" checked>
                <i class="fas fa-globe" style="color:#9b59b6"></i>
                ${layer.title}
            </div>
            <div class="table-geom">Capa: ${layer.name}</div>
        `;
        table.appendChild(div);
    });

    container.appendChild(table);

    document.getElementById('wms-select-all').addEventListener('change', (e) => {
        document.querySelectorAll('.wms-layer-cb').forEach(cb => {
            cb.checked = e.target.checked;
        });
    });
}

async function wmsAddLayers() {
    const cbs = document.querySelectorAll('.wms-layer-cb:checked');
    if (cbs.length === 0) {
        showStatus(document.getElementById('wms-status'), 'error', 'Selecciona al menos una capa');
        return;
    }

    if (!wmsBaseUrl) {
        showStatus(document.getElementById('wms-status'), 'error', 'No hay servicio conectado');
        return;
    }

    let baseUrl = wmsBaseUrl
        .replace(/REQUEST=GetCapabilities/gi, '')
        .replace(/request=GetCapabilities/gi, '')
        .replace(/[?&]+$/, '')
        .replace(/[?&]SERVICE=WMS/gi, '')
        .replace(/[?&]service=WMS/gi, '')
        .replace(/[?&]VERSION=[0-9.]+/gi, '')
        .replace(/[?&]version=[0-9.]+/gi, '');

    if (!baseUrl.includes('?')) {
        baseUrl += '?';
    } else if (!baseUrl.endsWith('?') && !baseUrl.endsWith('&')) {
        baseUrl += '&';
    }

    let added = 0;
    cbs.forEach(cb => {
        const idx = parseInt(cb.dataset.idx);
        const layerDef = wmsFetchedLayers[idx];
        if (!layerDef || !layerDef.name) return;

        const title = layerDef.title || layerDef.name;
        const layerId = `wms_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

        // Use proxy for tiles — avoids SSL/CORS issues with institutional servers
        // L.tileLayer.wms handles bbox-epsg-3857 template automatically
        const wmsLayer = L.tileLayer.wms('/api/wms/tile', {
            layers: layerDef.name,
            format: 'image/png',
            transparent: true,
            version: '1.3.0',
            styles: '',
            real_url: baseUrl,
            attribution: 'WMS'
        });

        layerGroup[layerId] = wmsLayer;
        wmsLayer._visorName = title;
        wmsLayer._visorSource = 'wms';
        wmsLayer._visorWmsUrl = baseUrl;
        wmsLayer._visorWmsLayers = layerDef.name;
        map.addLayer(wmsLayer);
        added++;
    });

    updateLayerList();
    showStatus(document.getElementById('wms-status'), 'success',
        `${added} capa(s) WMS agregada(s) al mapa`);

    document.getElementById('wms-actions').style.display = 'none';
    document.getElementById('wms-layers').innerHTML = '<p class="help-text">Capas agregadas al mapa. Ve a la pestaña Capas para gestionarlas.</p>';
}

async function scanLocalData() {
    const status = document.getElementById('local-status');
    const tree = document.getElementById('local-tree');

    showLoading(true);
    try {
        const result = await API.get('/api/local/scan');
        if (result.success) {
            showStatus(status, 'success', `Escaneado: ${result.directorio}`);
            renderTree(tree, result.contenido, 0);
        } else {
            showStatus(status, 'error', result.error);
        }
    } catch (e) {
        showStatus(status, 'error', `Error: ${e.message}`);
    }
    showLoading(false);
}

function renderTree(container, items, depth) {
    container.innerHTML = '';
    if (!items || items.length === 0) {
        container.innerHTML = `<p class="help-text" style="padding:${depth*12}px 0 0 0">
            <i class="fas fa-info-circle"></i> No se encontraron archivos GIS en la carpeta data/.
            Coloca tus GeoPackage, Shapefile o GeoJSON allí.</p>`;
        return;
    }

    items.forEach(item => {
        const div = document.createElement('div');
        div.className = 'table-item';
        div.style.paddingLeft = `${12 + depth * 16}px`;
        div.style.borderLeftColor = item.tipo === 'carpeta' ? '#f39c12' : '#3498db';

        if (item.tipo === 'carpeta') {
            const hasFiles = item.children && item.children.length > 0;
            div.innerHTML = `
                <div class="table-name">
                    <i class="fas fa-folder ${hasFiles ? 'text-warning' : 'text-muted'}"></i>
                    ${item.nombre}
                </div>
                <div class="table-geom">${item.children ? item.children.length : 0} elementos</div>
            `;
            if (hasFiles) {
                div.addEventListener('click', () => {
                    const childContainer = document.getElementById(`child-${item.nombre.replace(/\s+/g, '_')}`);
                    if (childContainer) {
                        childContainer.style.display = childContainer.style.display === 'none' ? 'block' : 'none';
                    }
                });
            } else {
                div.style.cursor = 'default';
                div.style.opacity = '0.6';
            }
            container.appendChild(div);

            if (item.children && item.children.length > 0) {
                const childWrapper = document.createElement('div');
                childWrapper.id = `child-${item.nombre.replace(/\s+/g, '_')}`;
                childWrapper.style.display = 'none';
                const childList = document.createElement('div');
                renderTreeSimple(childList, item.children, depth + 1);
                childWrapper.appendChild(childList);
                container.appendChild(childWrapper);
            }
        } else {
            const iconMap = {
                '.gpkg': 'fa-database',
                '.shp': 'fa-draw-polygon',
                '.geojson': 'fa-code',
                '.json': 'fa-code',
                '.kml': 'fa-map-marker-alt',
                '.gpx': 'fa-route',
                '.gdb': 'fa-folder-open',
            };
            const icon = iconMap[item.extension] || 'fa-file';
            const size = formatSize(item.tamano);

            div.innerHTML = `
                <div class="table-name">
                    <i class="fas ${icon}" style="color:#3498db"></i>
                    ${item.nombre}
                    <span class="table-geom" style="float:right">${size}</span>
                </div>
                <div class="table-geom">${item.descripcion}</div>
            `;
            div.addEventListener('click', () => loadLocalLayer(item));
            container.appendChild(div);
        }
    });
}

function renderTreeSimple(container, items, depth) {
    items.forEach(item => {
        const div = document.createElement('div');
        div.className = 'table-item';
        div.style.paddingLeft = `${12 + depth * 16}px`;
        div.style.borderLeftColor = '#27ae60';

        if (item.tipo === 'carpeta') {
            div.innerHTML = `
                <div class="table-name"><i class="fas fa-folder"></i> ${item.nombre}</div>
                <div class="table-geom">${item.children ? item.children.length : 0} elementos</div>
            `;
            div.addEventListener('click', () => {
                const next = div.nextElementSibling;
                if (next) next.style.display = next.style.display === 'none' ? 'block' : 'none';
            });
            container.appendChild(div);

            if (item.children && item.children.length > 0) {
                const wrapper = document.createElement('div');
                wrapper.style.display = 'none';
                renderTreeSimple(wrapper, item.children, depth + 1);
                container.appendChild(wrapper);
            }
        } else {
            const iconMap = {
                '.gpkg': 'fa-database', '.shp': 'fa-draw-polygon',
                '.geojson': 'fa-code', '.json': 'fa-code',
                '.kml': 'fa-map-marker-alt', '.gpx': 'fa-route',
            };
            div.innerHTML = `
                <div class="table-name">
                    <i class="fas ${iconMap[item.extension] || 'fa-file'}" style="color:#27ae60"></i>
                    ${item.nombre}
                </div>
                <div class="table-geom">${item.descripcion}</div>
            `;
            div.addEventListener('click', () => loadLocalLayer(item));
            container.appendChild(div);
        }
    });
}

async function loadLocalLayer(item) {
    showLoading(true);
    try {
        const result = await API.post('/api/local/load', { ruta: item.ruta });
        if (result.success) {
            let loadedCount = 0;
            result.capas.forEach((capa, idx) => {
                if (capa.geojson && capa.geojson.features && capa.geojson.features.length > 0) {
                    const layerId = `local_${Date.now()}_${idx}`;
                    addGeoJSONLayer(layerId, capa.geojson, capa.nombre_capa || result.archivo, 'local');

                    if (idx === 0) {
                        const tempLayer = L.geoJSON(capa.geojson);
                        if (tempLayer.getBounds().isValid()) {
                            map.fitBounds(tempLayer.getBounds(), { padding: [20, 20] });
                        }
                    }
                    loadedCount += capa.geojson.features.length;
                }
            });
            showStatus(document.getElementById('local-status'), 'success',
                `"${result.archivo}" cargado (${loadedCount} features en ${result.capas.length} capa(s))`);
        } else {
            showStatus(document.getElementById('local-status'), 'error', result.error);
        }
    } catch (e) {
        showStatus(document.getElementById('local-status'), 'error', e.message);
    }
    showLoading(false);
}

async function uploadQGIS() {
    const fileInput = document.getElementById('qgis-file');
    const status = document.getElementById('qgis-status');
    const layersDiv = document.getElementById('qgis-layers');

    if (!fileInput.files.length) {
        showStatus(status, 'error', 'Selecciona un archivo .qgs o .qgz');
        return;
    }

    const formData = new FormData();
    formData.append('file', fileInput.files[0]);

    showLoading(true);
    try {
        const result = await API.upload('/api/qgis/upload', formData);
        if (result.success) {
            showStatus(status, 'success', `Proyecto "${result.project.title || 'Sin título'}" cargado (${result.project.layers.length} capas)`);
            renderQGISLayers(layersDiv, result.project.layers);
        } else {
            showStatus(status, 'error', result.error);
        }
    } catch (e) {
        showStatus(status, 'error', e.message);
    }
    showLoading(false);
}

function renderQGISLayers(container, layers) {
    container.innerHTML = '';
    layers.forEach(layer => {
        const div = document.createElement('div');
        div.className = 'table-item';
        const geomType = layer.geometry_type || layer.type;
        div.innerHTML = `
            <div class="table-name"><i class="fas fa-draw-polygon"></i> ${layer.name}</div>
            <div class="table-geom">Tipo: ${geomType} | Fuente: ${layer.provider} | CRS: ${layer.srid || 'N/A'}</div>
        `;
        if (layer.source_parsed && layer.source_parsed.type === 'postgres') {
            div.addEventListener('click', () => {
                showStatus(document.getElementById('qgis-status'), 'info',
                    `Capa "${layer.name}" apunta a PostgreSQL.`);
            });
        } else if (layer.source_parsed && layer.source_parsed.type === 'file') {
            div.addEventListener('click', () => {
                showStatus(document.getElementById('qgis-status'), 'info',
                    `Capa "${layer.name}" apunta a archivo local: ${layer.source_parsed.path}`);
            });
        } else {
            div.style.cursor = 'default';
            div.style.opacity = '0.7';
        }
        container.appendChild(div);
    });
}

function addGeoJSONLayer(id, geojson, name, source) {
    if (layerGroup[id]) {
        map.removeLayer(layerGroup[id]);
    }

    const randomColor = `#${Math.floor(Math.random()*16777215).toString(16).padStart(6, '0')}`;

    const layer = L.geoJSON(geojson, {
        style: {
            color: randomColor,
            weight: 2,
            opacity: 0.8,
            fillColor: randomColor,
            fillOpacity: 0.2
        },
        pointToLayer: (feature, latlng) => {
            return L.circleMarker(latlng, {
                radius: 6,
                fillColor: randomColor,
                color: '#ffffff',
                weight: 1,
                opacity: 1,
                fillOpacity: 0.8
            });
        },
        onEachFeature: (feature, layer) => {
            layer.on('click', () => {
                showFeaturePopup(feature);
            });
        }
    });

    layerGroup[id] = layer;
    map.addLayer(layer);
    updateLayerList();
}

function updateLayerList() {
    const container = document.getElementById('layer-list');
    const ids = Object.keys(layerGroup);

    const countEl = document.getElementById('layer-count');
    if (countEl) countEl.textContent = ids.length;

    if (ids.length === 0) {
        container.innerHTML = '<p class="help-text">No hay capas cargadas.</p>';
        return;
    }

    container.innerHTML = '';
    ids.forEach(id => {
        const layer = layerGroup[id];
        const div = document.createElement('div');
        div.className = 'layer-entry';

        let name = id.replace(/^(local_|file_|wms_)/, '').replace(/_\d+[a-z0-9]*$/, '').replace(/_/g, '.');
        if (layer._visorName) name = layer._visorName;
        const source = layer._visorSource || 'local';
        const iconMap = { local: 'fa-database', file: 'fa-file', wms: 'fa-globe' };
        const colorMap = { local: '#3498db', file: '#27ae60', wms: '#9b59b6' };
        const visible = layer._map ? true : false;

        div.innerHTML = `
            <span class="layer-color" style="background:${colorMap[source] || '#3498db'}"></span>
            <button class="layer-vis-btn" onclick="toggleLayerVis('${id}')" title="${visible ? 'Ocultar' : 'Mostrar'}">
                <i class="fas fa-eye${visible ? '' : '-slash'}" style="color:${visible ? '#333' : '#ccc'}"></i>
            </button>
            <span class="layer-name">
                <i class="fas ${iconMap[source] || 'fa-layer-group'}" style="color:${colorMap[source] || '#3498db'};width:14px"></i>
                ${name}
            </span>
            <span class="layer-actions">
                <button title="Zoom a capa" onclick="zoomToLayer('${id}')"><i class="fas fa-expand"></i></button>
                <button title="Eliminar capa" onclick="removeLayer('${id}')"><i class="fas fa-trash"></i></button>
            </span>
        `;
        container.appendChild(div);
    });
}

function toggleLayerVis(id) {
    const layer = layerGroup[id];
    if (!layer) return;
    if (layer._map) {
        map.removeLayer(layer);
    } else {
        map.addLayer(layer);
    }
    updateLayerList();
}

function removeLayer(id) {
    if (layerGroup[id]) {
        map.removeLayer(layerGroup[id]);
        delete layerGroup[id];
        updateLayerList();
    }
}

function zoomToLayer(id) {
    const layer = layerGroup[id];
    if (!layer) return;
    if (layer.getBounds) {
        try {
            const bounds = layer.getBounds();
            if (bounds.isValid()) {
                map.fitBounds(bounds, { padding: [20, 20] });
                return;
            }
        } catch (e) {}
    }
    // For WMS layers without bounds, try getting them from the layer group
    if (layer._wmsLayer && layer.getLatLng) {
        map.setView(layer.getLatLng(), 10);
    }
}

function toggleIdentify() {
    queryMode = queryMode === 'identify' ? null : 'identify';
    document.getElementById('btn-identify').classList.toggle('active', queryMode === 'identify');
    map.getContainer().style.cursor = queryMode === 'identify' ? 'crosshair' : '';
    if (queryMode !== 'identify') {
        document.getElementById('feature-popup').style.display = 'none';
    }
}

function identifyAtPoint(latlng) {
    const results = [];
    Object.keys(layerGroup).forEach(id => {
        const layer = layerGroup[id];
        layer.eachLayer(leafletLayer => {
            if (leafletLayer instanceof L.Polygon || leafletLayer instanceof L.Polyline ||
                leafletLayer instanceof L.Circle || leafletLayer instanceof L.CircleMarker ||
                leafletLayer instanceof L.Marker) {

                if (leafletLayer.getLatLng && leafletLayer.getLatLng) {
                    const ll = leafletLayer.getLatLng();
                    const dist = ll.distanceTo(latlng);
                    if (dist < 20) results.push({ id, feature: leafletLayer.feature, dist });
                } else if (leafletLayer.getBounds && leafletLayer.getBounds().contains(latlng)) {
                    results.push({ id, feature: leafletLayer.feature, dist: 0 });
                }
            }
        });
    });

    results.sort((a, b) => a.dist - b.dist);

    if (results.length > 0) {
        showFeaturePopup(results[0].feature);
    }
}

function showFeaturePopup(feature) {
    const popup = document.getElementById('feature-popup');
    const content = document.getElementById('popup-content');
    popup.style.display = 'flex';

    if (!feature || !feature.properties) {
        content.innerHTML = '<p>Sin propiedades disponibles.</p>';
        return;
    }

    let html = '<table>';
    const props = feature.properties;
    Object.keys(props).forEach(key => {
        if (typeof props[key] !== 'object') {
            html += `<tr><td>${key}</td><td>${props[key]}</td></tr>`;
        }
    });
    html += '</table>';
    content.innerHTML = html;
}

function toggleMeasure() {
    if (measureControl) {
        map.removeControl(measureControl);
        measureControl = null;
        document.getElementById('btn-measure').classList.remove('active');
        return;
    }

    measureControl = L.control.measure({
        position: 'topright',
        primaryLengthUnit: 'meters',
        secondaryLengthUnit: 'kilometers',
        primaryAreaUnit: 'sqmeters',
        secondaryAreaUnit: 'hectares'
    });
    map.addControl(measureControl);
    document.getElementById('btn-measure').classList.add('active');
}

function showFilterDialog() {
    const ids = Object.keys(layerGroup);
    if (ids.length === 0) {
        showStatus(null, 'info', 'No hay capas cargadas para filtrar.');
        return;
    }

    const modal = document.createElement('div');
    modal.id = 'filter-modal';
    modal.innerHTML = `
        <div class="modal-content">
            <h3 style="margin-bottom:12px"><i class="fas fa-filter"></i> Filtrar por atributos</h3>
            <div class="form-group">
                <label>Capa</label>
                <select id="filter-layer">
                    ${ids.map(id => `<option value="${id}">${id}</option>`).join('')}
                </select>
            </div>
            <div class="filter-row">
                <select id="filter-field"><option>Selecciona capa primero</option></select>
                <select id="filter-operator">
                    <option value="=">=</option>
                    <option value="!=">!=</option>
                    <option value=">">&gt;</option>
                    <option value="<">&lt;</option>
                    <option value=">=">&gt;=</option>
                    <option value="<=">&lt;=</option>
                    <option value="ILIKE">Contiene</option>
                </select>
                <input type="text" id="filter-value" placeholder="Valor">
            </div>
            <button id="btn-apply-filter" class="btn-primary">Aplicar Filtro</button>
            <button id="btn-clear-filter" class="btn-secondary" style="margin-top:6px">Limpiar Filtro</button>
            <button id="btn-close-filter" class="btn-secondary" style="margin-top:6px">Cancelar</button>
        </div>
    `;
    document.body.appendChild(modal);

    document.getElementById('filter-layer').addEventListener('change', (e) => {
        const layerId = e.target.value;
        const layer = layerGroup[layerId];
        if (layer) {
            const fields = new Set();
            layer.eachLayer(ll => {
                if (ll.feature && ll.feature.properties) {
                    Object.keys(ll.feature.properties).forEach(k => fields.add(k));
                }
            });
            const select = document.getElementById('filter-field');
            select.innerHTML = Array.from(fields).map(f => `<option value="${f}">${f}</option>`).join('');
        }
    });

    document.getElementById('filter-layer').dispatchEvent(new Event('change'));

    document.getElementById('btn-apply-filter').addEventListener('click', () => {
        const layerId = document.getElementById('filter-layer').value;
        const field = document.getElementById('filter-field').value;
        const operator = document.getElementById('filter-operator').value;
        const value = document.getElementById('filter-value').value;

        const layer = layerGroup[layerId];
        if (!layer) return;

        layer.eachLayer(ll => {
            if (ll.feature && ll.feature.properties) {
                const propVal = ll.feature.properties[field];
                let match = false;
                if (operator === 'ILIKE') {
                    match = String(propVal).toLowerCase().includes(value.toLowerCase());
                } else {
                    try {
                        eval(`match = ${JSON.stringify(propVal)} ${operator} ${JSON.stringify(value)}`);
                    } catch {
                        match = false;
                    }
                }
                ll.setStyle({ opacity: match ? 1 : 0.1, fillOpacity: match ? 0.2 : 0 });
                if (ll.setRadius) ll.setRadius(match ? 6 : 0);
            }
        });
        document.body.removeChild(modal);
    });

    document.getElementById('btn-clear-filter').addEventListener('click', () => {
        const layerId = document.getElementById('filter-layer').value;
        const layer = layerGroup[layerId];
        if (layer) {
            layer.eachLayer(ll => {
                ll.setStyle({ opacity: 1, fillOpacity: 0.2 });
                if (ll.setRadius) ll.setRadius(6);
            });
        }
    });

    document.getElementById('btn-close-filter').addEventListener('click', () => {
        document.body.removeChild(modal);
    });
}

async function exportPNG() {
    showLoading(true);
    try {
        const leafletContainer = document.querySelector('.leaflet-control-container');
        if (leafletContainer) leafletContainer.style.display = 'none';

        const coordsBar = document.getElementById('map-coords');
        if (coordsBar) coordsBar.style.display = 'none';

        await new Promise(r => setTimeout(r, 300));

        const canvas = await html2canvas(document.getElementById('map'), {
            useCORS: true, allowTaint: true, backgroundColor: '#ffffff'
        });

        if (leafletContainer) leafletContainer.style.display = '';
        if (coordsBar) coordsBar.style.display = '';

        const link = document.createElement('a');
        link.download = 'mapa_visor.png';
        link.href = canvas.toDataURL('image/png');
        link.click();
    } catch (e) {
        console.error('Error al exportar PNG:', e);
    }
    showLoading(false);
}

async function exportPDF() {
    showLoading(true);
    try {
        const leafletContainer = document.querySelector('.leaflet-control-container');
        if (leafletContainer) leafletContainer.style.display = 'none';

        const coordsBar = document.getElementById('map-coords');
        if (coordsBar) coordsBar.style.display = 'none';

        await new Promise(r => setTimeout(r, 300));

        const canvas = await html2canvas(document.getElementById('map'), {
            useCORS: true, allowTaint: true, backgroundColor: '#ffffff'
        });

        if (leafletContainer) leafletContainer.style.display = '';
        if (coordsBar) coordsBar.style.display = '';

        const imgData = canvas.toDataURL('image/png');
        const { jsPDF } = window.jspdf;
        const pdf = new jsPDF('l', 'mm', 'a4');
        const pdfWidth = pdf.internal.pageSize.getWidth();
        const pdfHeight = pdf.internal.pageSize.getHeight();
        const imgWidth = canvas.width;
        const imgHeight = canvas.height;
        const ratio = Math.min(pdfWidth / imgWidth, pdfHeight / imgHeight);
        const imgX = (pdfWidth - imgWidth * ratio) / 2;
        const imgY = (pdfHeight - imgHeight * ratio) / 2;

        pdf.addImage(imgData, 'PNG', imgX, imgY, imgWidth * ratio, imgHeight * ratio);
        pdf.save('mapa_visor.pdf');
    } catch (e) {
        console.error('Error al exportar PDF:', e);
    }
    showLoading(false);
}

function exportGeoJSON() {
    const ids = Object.keys(layerGroup);
    if (ids.length === 0) {
        alert('No hay capas para exportar');
        return;
    }

    const geoJSONExport = { type: 'FeatureCollection', features: [] };
    ids.forEach(id => {
        const layer = layerGroup[id];
        layer.eachLayer(ll => {
            if (ll.feature) geoJSONExport.features.push(ll.feature);
        });
    });

    const blob = new Blob([JSON.stringify(geoJSONExport, null, 2)], { type: 'application/json' });
    const link = document.createElement('a');
    link.download = 'capas_exportadas.geojson';
    link.href = URL.createObjectURL(blob);
    link.click();
    URL.revokeObjectURL(link.href);
}

function showStatus(el, type, message) {
    if (!el) {
        const sidebar = document.querySelector('.sidebar-content');
        if (sidebar) {
            const existing = sidebar.querySelector('.status-box.global');
            if (existing) existing.remove();
            const div = document.createElement('div');
            div.className = `status-box ${type} global`;
            div.textContent = message;
            sidebar.prepend(div);
            setTimeout(() => div.remove(), 4000);
        }
        return;
    }
    el.className = `status-box ${type}`;
    el.textContent = message;
    el.style.display = 'block';
    setTimeout(() => { el.style.display = 'none'; }, 6000);
}

function showLoading(show) {
    document.getElementById('loading-overlay').style.display = show ? 'flex' : 'none';
}

function formatSize(bytes) {
    if (!bytes) return '';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / 1048576).toFixed(1) + ' MB';
}
