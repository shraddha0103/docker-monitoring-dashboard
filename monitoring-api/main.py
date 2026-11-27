from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from pathlib import Path
import docker
import json
import logging
import re

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s"
)

logger = logging.getLogger("monitoring-api")

app = FastAPI(title="Dynamic Docker Monitoring API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:8000",
        "http://127.0.0.1:8000"
    ],
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"]
)

client = docker.from_env()

CONFIG_FILE = Path("/app/containers.json")

class ContainerRegistration(BaseModel):
    name: str
    display_name: str


@app.post("/containers")
def register_container(request: ContainerRegistration):
    name = request.name.strip()
    display_name = request.display_name.strip()

    # Validate input
    if not name or not display_name:
        raise HTTPException(
            status_code=400,
            detail="Container name and display name are required"
        )

    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]*", name):
        raise HTTPException(
            status_code=400,
            detail="Invalid Docker container name"
        )

    if len(display_name) > 60:
        raise HTTPException(
            status_code=400,
            detail="Display name must be 60 characters or fewer"
        )

    try:
        # Confirm that the container already exists in Docker
        container = client.containers.get(name)
        container.reload()

    except docker.errors.NotFound:
        raise HTTPException(
            status_code=404,
            detail=f"Docker container '{name}' does not exist"
        )

    except Exception:
        logger.exception("Docker validation failed for %s", name)
        raise HTTPException(
            status_code=503,
            detail="Unable to validate container with Docker"
        )

    try:
        # Read the complete configuration, including disabled entries
        with CONFIG_FILE.open("r", encoding="utf-8") as file:
            config = json.load(file)

        containers = config.get("containers", [])

        if not isinstance(containers, list):
            raise ValueError("'containers' must be a list")

        # Prevent duplicate registrations
        if any(
            isinstance(item, dict) and item.get("name") == name
            for item in containers
        ):
            raise HTTPException(
                status_code=409,
                detail=f"Container '{name}' is already registered"
            )

        # Register the new container
        containers.append({
            "name": name,
            "display_name": display_name,
            "enabled": True
        })

        config["containers"] = containers

        # Save updated configuration
        with CONFIG_FILE.open("w", encoding="utf-8") as file:
            json.dump(config, file, indent=2)
            file.write("\n")

        logger.info(
            "Container registered | Name: %s | Display name: %s",
            name,
            display_name
        )

        return {
            "message": "Container registered successfully",
            "container": {
                "name": name,
                "display_name": display_name,
                "status": container.status
            }
        }

    except HTTPException:
        raise

    except (OSError, json.JSONDecodeError, ValueError):
        logger.exception("Failed to update container configuration")
        raise HTTPException(
            status_code=500,
            detail="Could not update container configuration"
        )

def load_container_config():
    """Load enabled containers from the external JSON configuration."""

    try:
        with CONFIG_FILE.open("r", encoding="utf-8") as file:
            config = json.load(file)

        containers = config.get("containers")

        if not isinstance(containers, list):
            raise ValueError("'containers' must be a list")

        validated = []
        seen_names = set()

        for item in containers:
            if not isinstance(item, dict):
                raise ValueError("Each container entry must be an object")

            name = item.get("name")
            display_name = item.get("display_name", name)
            enabled = item.get("enabled", True)

            if not isinstance(name, str) or not name.strip():
                raise ValueError("Every container needs a valid name")

            if not isinstance(display_name, str) or not display_name.strip():
                raise ValueError(f"Invalid display name for {name}")

            if not isinstance(enabled, bool):
                raise ValueError(f"Invalid enabled value for {name}")

            name = name.strip()

            if name in seen_names:
                raise ValueError(f"Duplicate container name: {name}")

            seen_names.add(name)

            if enabled:
                validated.append({
                    "name": name,
                    "display_name": display_name.strip()
                })

        return validated

    except FileNotFoundError:
        logger.exception("Container configuration file not found")
        raise HTTPException(
            status_code=500,
            detail="Container configuration file is missing"
        )

    except (json.JSONDecodeError, ValueError) as error:
        logger.error("Invalid container configuration: %s", error)
        raise HTTPException(
            status_code=500,
            detail=f"Invalid container configuration: {error}"
        )


@app.get("/")
def root():
    return {
        "service": "monitoring-api",
        "status": "running",
        "mode": "configuration-driven"
    }


@app.get("/health")
def health():
    try:
        client.ping()

        logger.info("Docker connection health check successful")

        return {
            "status": "healthy",
            "docker": "connected"
        }

    except Exception:
        logger.exception("Docker health check failed")

        raise HTTPException(
            status_code=503,
            detail="Docker is unavailable"
        )


@app.get("/containers")
def list_containers():
    configured_containers = load_container_config()
    result = []

    for item in configured_containers:
        name = item["name"]

        try:
            container = client.containers.get(name)
            container.reload()

            result.append({
                "service": name,
                "container": name,
                "display_name": item["display_name"],
                "status": container.status
            })

        except docker.errors.NotFound:
            result.append({
                "service": name,
                "container": name,
                "display_name": item["display_name"],
                "status": "not_created"
            })

        except Exception:
            logger.exception(
                "Failed to inspect container %s",
                name
            )

            result.append({
                "service": name,
                "container": name,
                "display_name": item["display_name"],
                "status": "error"
            })

    return {
        "total": len(result),
        "containers": result
    }


@app.get("/logs/{container_name}")
def get_logs(
    container_name: str,
    tail: int = Query(default=100, ge=1, le=1000)
):
    configured_containers = load_container_config()

    allowed_names = {
        item["name"]: item
        for item in configured_containers
    }

    if container_name not in allowed_names:
        raise HTTPException(
            status_code=404,
            detail="Container is not registered for monitoring"
        )

    try:
        container = client.containers.get(container_name)

        logs = container.logs(
            tail=tail,
            timestamps=True
        ).decode(
            "utf-8",
            errors="replace"
        )

        logger.info(
            "Logs retrieved | Container: %s",
            container_name
        )

        return {
            "service": container_name,
            "container": container_name,
            "display_name": allowed_names[container_name]["display_name"],
            "logs": logs.splitlines()
        }

    except docker.errors.NotFound:
        raise HTTPException(
            status_code=404,
            detail="Container not found in Docker"
        )

    except Exception:
        logger.exception(
            "Failed to retrieve logs for %s",
            container_name
        )

        raise HTTPException(
            status_code=500,
            detail="Could not retrieve logs"
        )
