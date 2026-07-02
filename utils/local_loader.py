import os
import json

EXTENSIONES = {
    '.gpkg': 'GeoPackage',
    '.shp': 'Shapefile',
    '.geojson': 'GeoJSON',
    '.json': 'GeoJSON',
    '.kml': 'KML',
    '.gpx': 'GPX',
    '.gdb': 'File Geodatabase',
}

def get_data_dir():
    base = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    data_dir = os.path.join(base, 'data')
    if not os.path.exists(data_dir):
        os.makedirs(data_dir, exist_ok=True)
    return data_dir

def scan_directory(path=None):
    if path is None:
        path = get_data_dir()

    items = []
    try:
        for entry in sorted(os.listdir(path), key=str.lower):
            full = os.path.join(path, entry)
            if entry.startswith('.'):
                continue
            if os.path.isdir(full):
                ext = os.path.splitext(entry)[1].lower()
                desc = EXTENSIONES.get(ext, 'Carpeta')
                children = scan_directory(full)
                items.append({
                    'nombre': entry,
                    'ruta': full,
                    'tipo': 'carpeta',
                    'descripcion': desc,
                    'children': children,
                })
            else:
                ext = os.path.splitext(entry)[1].lower()
                if ext in EXTENSIONES:
                    size = os.path.getsize(full)
                    items.append({
                        'nombre': entry,
                        'ruta': full,
                        'tipo': 'archivo',
                        'extension': ext,
                        'descripcion': EXTENSIONES[ext],
                        'tamano': size,
                    })
    except PermissionError:
        pass

    return items

def load_layer(filepath):
    ext = os.path.splitext(filepath)[1].lower()

    if ext in ('.geojson', '.json'):
        with open(filepath, encoding='utf-8') as f:
            data = json.load(f)
        return data

    import fiona
    from shapely.geometry import mapping
    import itertools

    try:
        layers = fiona.list_layers(filepath) if hasattr(fiona, 'list_layers') else [os.path.basename(filepath)]
    except:
        layers = [os.path.basename(filepath)]

    if ext == '.gdb':
        results = []
        for layer_name in layers:
            try:
                with fiona.open(filepath, layer=layer_name) as src:
                    features = list(src)
                    crs = str(src.crs) if src.crs else None
                    results.append({
                        'nombre_capa': layer_name,
                        'geojson': {
                            'type': 'FeatureCollection',
                            'features': features,
                        },
                        'crs': crs,
                        'conteo': len(features),
                    })
            except Exception as e:
                results.append({'nombre_capa': layer_name, 'error': str(e)})
        return results

    try:
        with fiona.open(filepath) as src:
            features = list(src)
            crs = str(src.crs) if src.crs else None
            geojson = {
                'type': 'FeatureCollection',
                'features': features,
                'crs': crs,
            }
            return [{
                'nombre_capa': os.path.basename(filepath),
                'geojson': geojson,
                'crs': crs,
                'conteo': len(features),
            }]
    except Exception as e:
        return [{'nombre_capa': os.path.basename(filepath), 'error': str(e)}]

def get_layer_names(filepath):
    ext = os.path.splitext(filepath)[1].lower()
    if ext == '.gdb':
        try:
            import fiona
            return fiona.list_layers(filepath)
        except:
            return []
    return [os.path.basename(filepath)]
