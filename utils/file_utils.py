import os
import json
from werkzeug.utils import secure_filename

ALLOWED_EXTENSIONS = {'geojson', 'json', 'gpkg', 'zip', 'kml', 'gpx'}

def allowed_file(filename):
    return '.' in filename and filename.rsplit('.', 1)[1].lower() in ALLOWED_EXTENSIONS

def convert_to_geojson(filepath, filename):
    import fiona
    ext = filename.rsplit('.', 1)[1].lower()
    try:
        with fiona.open(filepath) as src:
            crs = src.crs
            features = []
            for feature in src:
                features.append(feature)
            geojson = {
                'type': 'FeatureCollection',
                'features': features,
                'crs': crs
            }
            return geojson
    except Exception as e:
        return {'error': str(e)}
