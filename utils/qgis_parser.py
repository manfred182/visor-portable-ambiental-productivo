from lxml import etree
import zipfile
import io
import os

class QGISParser:
    def __init__(self, filepath):
        self.filepath = filepath
        self.tree = None
        self.root = None

    def parse(self):
        if self.filepath.endswith('.qgz'):
            return self._parse_qgz()
        elif self.filepath.endswith('.qgs'):
            return self._parse_qgs()
        else:
            raise ValueError("Formato no soportado. Use .qgs o .qgz")

    def _parse_qgs(self):
        self.tree = etree.parse(self.filepath)
        self.root = self.tree.getroot()
        return self._extract_layers()

    def _parse_qgz(self):
        with zipfile.ZipFile(self.filepath, 'r') as zf:
            qgs_files = [f for f in zf.namelist() if f.endswith('.qgs')]
            if not qgs_files:
                raise ValueError("No se encontró archivo .qgs dentro del .qgz")
            with zf.open(qgs_files[0]) as f:
                content = f.read()
            self.tree = etree.parse(io.BytesIO(content))
            self.root = self.tree.getroot()
            return self._extract_layers()

    def _extract_layers(self):
        layers = []
        ns = self.root.nsmap if hasattr(self.root, 'nsmap') else {}
        for layer in self.root.iter('{http://www.qgis.org/project}maplayer'):
            layer_info = self._parse_layer(layer)
            if layer_info:
                layers.append(layer_info)
        return layers

    def _parse_layer(self, layer_elem):
        try:
            layer_id = layer_elem.findtext('id', '')
            name = layer_elem.findtext('layername', '')

            provider = layer_elem.find('provider')
            provider_key = provider.findtext('key', '') if provider is not None else ''

            datasource = layer_elem.find('datasource')
            datasource_text = datasource.text if datasource is not None else ''

            layer_type = layer_elem.findtext('type', 'vector')
            geometry_type = ''
            if layer_type == 'vector':
                geom_attrib = layer_elem.find('.//geometry')
                if geom_attrib is not None:
                    geometry_type = geom_attrib.findtext('type', '')

            srs = layer_elem.find('.//srs/spatialrefsys')
            if srs is not None:
                srid = srs.findtext('authid', '')
                proj = srs.findtext('proj4', '')
            else:
                srid = ''
                proj = ''

            styles = self._parse_styles(layer_elem)

            return {
                'id': layer_id,
                'name': name,
                'provider': provider_key,
                'datasource': datasource_text,
                'type': layer_type,
                'geometry_type': geometry_type,
                'srid': srid,
                'proj4': proj,
                'styles': styles,
                'source_parsed': self._parse_datasource(provider_key, datasource_text)
            }
        except Exception as e:
            return {'name': 'Error parsing layer', 'error': str(e)}

    def _parse_styles(self, layer_elem):
        styles = []
        for renderer in layer_elem.iter('renderer-v2'):
            renderer_type = renderer.get('type', '')
            symbols = []
            for symbol in renderer.iter('symbol'):
                symbol_name = symbol.get('name', '')
                symbol_type = symbol.get('type', '')
                layers_sym = []
                for sym_layer in symbol.iter('layer'):
                    layer_class = sym_layer.get('class', '')
                    sym_props = {}
                    for prop in sym_layer.iter('prop'):
                        k = prop.get('k', '')
                        v = prop.get('v', '')
                        if k and v:
                            sym_props[k] = v
                    layers_sym.append({'class': layer_class, 'props': sym_props})
                symbols.append({'name': symbol_name, 'type': symbol_type, 'layers': layers_sym})
            styles.append({'type': renderer_type, 'symbols': symbols})
        return styles

    def _parse_datasource(self, provider, datasource):
        if provider == 'postgres':
            return self._parse_postgres_datasource(datasource)
        elif provider == 'ogr':
            return self._parse_file_datasource(datasource)
        return {'type': provider, 'raw': datasource}

    def _parse_postgres_datasource(self, ds):
        info = {'type': 'postgres'}
        parts = ds.split()
        for part in parts:
            if '=' in part:
                key, value = part.split('=', 1)
                info[key] = value.strip("'\"")
        return info

    def _parse_file_datasource(self, ds):
        info = {'type': 'file'}
        if ds:
            path = ds.strip()
            if os.path.exists(path):
                info['path'] = path
                info['filename'] = os.path.basename(path)
            else:
                info['path'] = path
                info['error'] = 'Archivo no encontrado en la ruta original'
        return info

    def get_project_info(self):
        if self.root is None:
            self.parse()

        title = self.root.findtext('title', '')
        project_crs = self.root.find('.//projectcrs')
        crs = project_crs.text if project_crs is not None else ''

        return {
            'title': title,
            'crs': crs,
            'layers': self._extract_layers()
        }
