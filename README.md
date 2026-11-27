# Docker Monitoring Dashboard

A Docker-based monitoring dashboard for viewing container status and retrieving container logs.

## Architecture

The application consists of four Docker services:

- **Nginx:** Entry point and reverse proxy.
- **Website:** Monitoring dashboard frontend.
- **Monitoring API:** FastAPI backend for container status and logs.
- **Docker Proxy:** Restricted access to the Docker API.

## Requirements

- Docker Desktop
- Docker Compose
- Windows, Linux, or macOS

## Run locally

Clone the repository and open its directory.

Start the application:

```bash
docker compose up -d --build
```

Open the dashboard:

http://localhost:8000

Check running services:

```bash
docker compose ps
```

Stop the application:

```bash
docker compose down
```

## API endpoints

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/monitoring/health` | Check API and Docker connectivity |
| `GET` | `/api/monitoring/containers` | Retrieve registered container status |
| `GET` | `/api/monitoring/logs/{container_name}?tail=200` | Retrieve container logs |
| `POST` | `/api/monitoring/containers` | Register an existing Docker container |

Example registration request:

```json
{
  "name": "monitor-website",
  "display_name": "Dashboard Website"
}
```

The container must already exist and be accessible through the Docker proxy.

## Container configuration

Registered containers are maintained in:

`monitoring-api/containers.json`

Each entry contains a Docker container name, display name, and enabled status.

## Current limitations and security

- The dashboard currently monitors a local Docker environment.
- The log success/error filters use heuristic text matching.
- Authentication has not yet been implemented.
- Do not expose this dashboard publicly until authentication and appropriate access restrictions are added.

## Project structure

```text
.
├── docker-compose.yml
├── nginx/
│   └── default.conf
├── monitoring-api/
│   ├── Dockerfile
│   ├── main.py
│   └── containers.json
└── website/
    ├── Dockerfile
    ├── index.html
    ├── script.js
    └── style.css
```
