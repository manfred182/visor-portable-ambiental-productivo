import os
from dotenv import load_dotenv

load_dotenv()

UPLOAD_FOLDER = os.path.join(os.path.dirname(__file__), 'uploads')
SECRET_KEY = os.getenv('SECRET_KEY', 'visor-portable-secret')
