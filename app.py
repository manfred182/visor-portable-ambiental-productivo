from flask import Flask, request, jsonify, send_file, render_template, Response
from flask_cors import CORS
from config import UPLOAD_FOLDER, SECRET_KEY
from utils.qgis_parser import QGISParser
from utils.file_utils import allowed_file, convert_to_geojson
from utils.local_loader import scan_directory, load_layer, get_data_dir
import os
import json
import tempfile
import ssl
import urllib.request
import urllib.parse
from xml.etree import ElementTree as ET
from werkzeug.utils import secure_filename

app = Flask(__name__)
app.secret_key = SECRET_KEY
app.config['UPLOAD_FOLDER'] = UPLOAD_FOLDER
app.config['MAX_CONTENT_LENGTH'] = 500 * 1024 * 1024
CORS(app)

os.makedirs(UPLOAD_FOLDER, exist_ok=True)

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/health', methods=['GET'])
def health():
    return jsonify({'status': 'ok', 'app': 'Visor Portable Geoespacial'})

@app.route('/api/local/scan', methods=['GET'])
def local_scan():
    path = request.args.get('path', None)
    try:
        estructura = scan_directory(path)
        data_dir = get_data_dir()
        return jsonify({'success': True, 'directorio': data_dir, 'contenido': estructura})
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500

@app.route('/api/local/load', methods=['POST'])
def local_load():
    data = request.json
    filepath = data.get('ruta', '')
    if not filepath or not os.path.exists(filepath):
        return jsonify({'error': 'Archivo no encontrado'}), 400

    try:
        capas = load_layer(filepath)
        return jsonify({'success': True, 'archivo': os.path.basename(filepath), 'capas': capas})
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/qgis/upload', methods=['POST'])
def qgis_upload():
    if 'file' not in request.files:
        return jsonify({'error': 'No se envió ningún archivo'}), 400
    file = request.files['file']
    if file.filename == '':
        return jsonify({'error': 'Nombre de archivo vacío'}), 400
    if not (file.filename.endswith('.qgs') or file.filename.endswith('.qgz')):
        return jsonify({'error': 'Formato no soportado. Use .qgs o .qgz'}), 400

    filename = secure_filename(file.filename)
    filepath = os.path.join(app.config['UPLOAD_FOLDER'], filename)
    file.save(filepath)

    try:
        parser = QGISParser(filepath)
        project_info = parser.get_project_info()
        return jsonify({'success': True, 'project': project_info})
    except Exception as e:
        return jsonify({'error': f'Error al parsear proyecto QGIS: {str(e)}'}), 500

@app.route('/api/upload/geojson', methods=['POST'])
def upload_geojson():
    if 'file' not in request.files:
        return jsonify({'error': 'No se envió ningún archivo'}), 400
    file = request.files['file']
    if file.filename == '':
        return jsonify({'error': 'Nombre de archivo vacío'}), 400

    ext = file.filename.rsplit('.', 1)[1].lower() if '.' in file.filename else ''
    if ext in ['geojson', 'json']:
        try:
            data = json.load(file)
            return jsonify({'success': True, 'geojson': data, 'filename': file.filename})
        except Exception as e:
            return jsonify({'error': f'Error al leer GeoJSON: {str(e)}'}), 500
    elif ext in ['gpkg', 'zip', 'kml', 'gpx']:
        filename = secure_filename(file.filename)
        filepath = os.path.join(app.config['UPLOAD_FOLDER'], filename)
        file.save(filepath)
        try:
            data = convert_to_geojson(filepath, filename)
            return jsonify({'success': True, 'geojson': data, 'filename': file.filename})
        except Exception as e:
            return jsonify({'error': f'Error al convertir: {str(e)}'}), 500
    else:
        return jsonify({'error': f'Formato no soportado: .{ext}'}), 400

@app.route('/api/wms/capabilities', methods=['POST'])
def wms_capabilities():
    data = request.json
    url = data.get('url', '').strip()
    if not url:
        return jsonify({'error': 'URL requerida'}), 400

    if 'REQUEST=GetCapabilities' not in url and 'request=GetCapabilities' not in url:
        sep = '&' if '?' in url else '?'
        url += f'{sep}SERVICE=WMS&REQUEST=GetCapabilities'

    try:
        ctx = ssl.create_default_context()
        ctx.check_hostname = False
        ctx.verify_mode = ssl.CERT_NONE
        req = urllib.request.Request(url, headers={'User-Agent': 'Visor-Portable/1.0'})
        with urllib.request.urlopen(req, timeout=30, context=ctx) as resp:
            content = resp.read()

        root = ET.fromstring(content)

        def tag_local(tag):
            ns = '{http://www.opengis.net/wms}'
            el = root.find(f'.//{ns}{tag}')
            if el is not None:
                return f'{ns}{tag}'
            el = root.find(f'.//{tag}')
            if el is not None:
                return tag
            return tag

        ns_get = lambda ns: ns

        service_title = ''
        for t in ['{http://www.opengis.net/wms}Service', 'Service']:
            svc = root.find(t)
            if svc is not None:
                for tt in ['{http://www.opengis.net/wms}Title', 'Title']:
                    el = svc.find(tt)
                    if el is not None and el.text:
                        service_title = el.text
                        break
                break

        def collect_layers(element, depth=0):
            results = []
            ns_opts = ['{http://www.opengis.net/wms}', '']
            children = []
            for n in ns_opts:
                children = element.findall(f'{n}Layer')
                if children:
                    break

            for child in children:
                name = None
                title = None
                for n in ns_opts:
                    ne = child.find(f'{n}Name')
                    if ne is not None:
                        name = ne.text
                        break
                for n in ns_opts:
                    te = child.find(f'{n}Title')
                    if te is not None:
                        title = te.text
                        break

                sub_layers = []
                for n in ns_opts:
                    sub_layers = child.findall(f'{n}Layer')
                    if sub_layers:
                        break

                if sub_layers:
                    results.extend(collect_layers(child, depth + 1))
                elif name:
                    results.append({
                        'name': name,
                        'title': title or name,
                    })

            return results

        layers = []
        cap = None
        for n in ['{http://www.opengis.net/wms}Capability', 'Capability']:
            cap = root.find(n)
            if cap is not None:
                break

        if cap is not None:
            for n in ['{http://www.opengis.net/wms}Layer', 'Layer']:
                main_layer = cap.find(n)
                if main_layer is not None:
                    layers = collect_layers(main_layer)
                    break

        return jsonify({
            'success': True,
            'service_title': service_title or url,
            'layers': layers,
        })

    except ET.ParseError as e:
        return jsonify({'error': f'Error al parsear XML WMS: {str(e)}'}), 500
    except Exception as e:
        return jsonify({'error': f'Error al conectar: {str(e)}'}), 500

@app.route('/api/wms/tile', methods=['GET'])
def wms_tile_proxy():
    real_url = request.args.get('real_url', '')
    if not real_url:
        return jsonify({'error': 'URL requerida'}), 400

    try:
        ctx = ssl.create_default_context()
        ctx.check_hostname = False
        ctx.verify_mode = ssl.CERT_NONE

        # Forward all WMS-related query params to the real WMS server
        wms_params = []
        for key, val in request.args.items():
            if key != 'real_url':
                wms_params.append(f'{key}={val}')

        sep = '&' if '?' in real_url else '?'
        full_url = real_url + sep + '&'.join(wms_params)

        req = urllib.request.Request(full_url, headers={
            'User-Agent': 'Visor-Portable/1.0',
        })
        with urllib.request.urlopen(req, timeout=30, context=ctx) as resp:
            content = resp.read()
            ct = resp.headers.get('Content-Type', 'image/png')

        # CORS headers so Leaflet can use tiles
        resp_headers = {'Access-Control-Allow-Origin': '*'}
        return Response(content, mimetype=ct, headers=resp_headers)
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/export/map', methods=['POST'])
def export_map():
    data = request.json
    html_content = data.get('html', '')
    fmt = data.get('format', 'html')

    with tempfile.NamedTemporaryFile(mode='w', suffix=f'.{fmt}', delete=False) as f:
        f.write(html_content)
        temp_path = f.name

    return send_file(temp_path, as_attachment=True, download_name=f'mapa_exportado.{fmt}')

def run_server(host='0.0.0.0', port=5000, debug=False):
    print("=" * 60)
    print("  Visor Portable Geoespacial")
    print(f"  Servidor corriendo en: http://localhost:{port}")
    print("  Datos locales: carpeta 'data/' junto al visor")
    print("=" * 60)
    app.run(host=host, port=port, debug=debug)

if __name__ == '__main__':
    import os
    port = int(os.environ.get('VISOR_PORT', 5000))
    run_server(host='0.0.0.0', port=port, debug=False)
