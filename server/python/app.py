from flask import Flask, send_from_directory
from api import api
from upload_image import upload
import os

app = Flask(__name__)
app.register_blueprint(api)
app.register_blueprint(upload)

@app.route('/uploads/images/<path:path>')
def uploaded_file(path):
    return send_from_directory(os.getenv('LIBREPAD_UPLOAD_DIR', 'uploads/images'), path)

if __name__ == '__main__':
    app.run(host='0.0.0.0', port=int(os.getenv('PORT', '8080')))
