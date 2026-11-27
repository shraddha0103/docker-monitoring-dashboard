FROM python:3.12-slim

WORKDIR /app

COPY index.html .
COPY style.css .
COPY script.js .

EXPOSE 8000

CMD ["python", "-u", "-c", "from http.server import HTTPServer, SimpleHTTPRequestHandler; print('Monitoring Dashboard started on port 8000', flush=True); HTTPServer(('0.0.0.0', 8000), SimpleHTTPRequestHandler).serve_forever()"]
