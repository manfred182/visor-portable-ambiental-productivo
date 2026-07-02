import sys, os, subprocess, time, socket, signal

LOG = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'visor.log')

def log(m):
    try:
        with open(LOG, 'a') as f:
            f.write(f'{time.strftime("%H:%M:%S")} {m}\n')
    except:
        pass

def error_dialog(msg):
    """Muestra un mensaje de error con osascript (macOS) o consola."""
    log(f'ERROR: {msg}')
    if sys.platform == 'darwin':
        subprocess.Popen(['osascript', '-e',
            f'tell application "System Events" to display dialog "{msg}" buttons "OK" default button 1'])
    print(msg)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
PID_FILE = os.path.join(BASE_DIR, '.visor_pid')

os.chdir(BASE_DIR)
sys.path.insert(0, BASE_DIR)

def fix_path():
    import glob
    v = f'{sys.version_info.major}.{sys.version_info.minor}'
    for p in glob.glob(os.path.expanduser(f'~/.local/lib/python{v}/site-packages')):
        if p not in sys.path: sys.path.insert(0, p)
    for p in glob.glob(os.path.expanduser(f'~/Library/Python/{v}/lib/python/site-packages')):
        if p not in sys.path: sys.path.insert(0, p)

fix_path()

for pkg, imp in [('flask', 'flask'), ('flask-cors', 'flask_cors'), ('lxml', 'lxml'), ('python-dotenv', 'dotenv')]:
    try:
        __import__(imp)
    except ImportError:
        log(f'Instalando {pkg}...')
        subprocess.check_call([sys.executable, '-m', 'pip', 'install', '--user', pkg],
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        fix_path()
        __import__(imp)

def kill_prev():
    if os.path.exists(PID_FILE):
        with open(PID_FILE) as f:
            try:
                pid = int(f.read().strip())
                os.kill(pid, signal.SIGTERM)
                time.sleep(1)
            except:
                pass
        os.remove(PID_FILE)

def port_libre(inicio=5000):
    for p in range(inicio, inicio + 100):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(('127.0.0.1', p))
                return p
            except:
                continue
    return inicio

def esperar_servidor(host, port, timeout=20):
    fin = time.time() + timeout
    while time.time() < fin:
        try:
            with socket.create_connection((host, port), timeout=1):
                return True
        except:
            time.sleep(0.5)
    return False

def abrir_url(url):
    """Abre URL en el navegador del sistema."""
    if sys.platform == 'darwin':
        subprocess.Popen(['open', url])
    elif sys.platform == 'win32':
        subprocess.Popen(['start', url], shell=True)
    else:
        subprocess.Popen(['xdg-open', url])

def main():
    log('=== INICIO ===')
    kill_prev()
    port = port_libre()
    log(f'Puerto: {port}')

    env = os.environ.copy()
    env['VISOR_PORT'] = str(port)
    env['PYTHONUNBUFFERED'] = '1'

    proc = subprocess.Popen(
        [sys.executable, os.path.join(BASE_DIR, 'app.py')],
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        stdin=subprocess.DEVNULL,
    )
    log(f'Servidor PID: {proc.pid}')
    with open(PID_FILE, 'w') as f:
        f.write(str(proc.pid))

    if esperar_servidor('127.0.0.1', port):
        log('Servidor listo')
        abrir_url(f'http://localhost:{port}')
        # Mostrar notificación en macOS
        if sys.platform == 'darwin':
            subprocess.Popen(['osascript', '-e',
                f'display notification "Visor iniciado en http://localhost:{port}" with title "Geovisor Portable"'])
    else:
        error_dialog('El servidor no arrancó. Revisa visor.log para más detalles.')

if __name__ == '__main__':
    try:
        main()
    except Exception as e:
        error_dialog(f'Error al iniciar: {e}')
