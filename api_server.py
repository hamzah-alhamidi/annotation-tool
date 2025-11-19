from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Optional
import yaml
import json
import os
from datetime import datetime
import logging

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = FastAPI(title="Annotation Tool API", version="1.0.0")

# Enable CORS for frontend communication
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # In production, specify allowed origins
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Pydantic models for request/response


class AnnotationInput(BaseModel):
    name: str
    type: str
    lang: str
    position: List[List[float]]


class ExportData(BaseModel):
    templateName: str
    documentLanguage: str
    numberOfPages: int
    inputs: List[AnnotationInput]


class ExportResponse(BaseModel):
    success: bool
    message: str
    filename: str

# Load configuration


def load_config():
    """Load configuration from config.yaml"""
    try:
        with open('config.yaml', 'r') as file:
            config = yaml.safe_load(file)
            return config
    except FileNotFoundError:
        logger.error("config.yaml not found")
        raise HTTPException(
            status_code=500, detail="Configuration file not found")
    except yaml.YAMLError as e:
        logger.error(f"Error parsing config.yaml: {e}")
        raise HTTPException(
            status_code=500, detail="Invalid configuration file")


def ensure_output_directory():
    """Ensure the output directory exists"""
    config = load_config()
    output_dir = config.get('output_dir', './templates')

    # Convert relative path to absolute path
    if not os.path.isabs(output_dir):
        output_dir = os.path.abspath(output_dir)

    # Create directory if it doesn't exist
    os.makedirs(output_dir, exist_ok=True)

    return output_dir


@app.get("/")
async def root():
    """Health check endpoint"""
    return {"message": "Annotation Tool API is running"}


@app.get("/config")
async def get_config():
    """Get current configuration"""
    config = load_config()
    output_dir = ensure_output_directory()
    return {
        "output_directory": output_dir,
        "config": config
    }


@app.post("/export", response_model=ExportResponse)
async def export_json(data: ExportData):
    """
    Export annotation data to JSON file in the configured output directory
    """
    try:
        # Ensure output directory exists
        output_dir = ensure_output_directory()

        # Generate filename with timestamp
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        template_name_safe = "".join(
            c for c in data.templateName if c.isalnum() or c in (' ', '-', '_')).rstrip()
        template_name_safe = template_name_safe.replace(' ', '_')
        filename = f"{template_name_safe}_{timestamp}.json"
        filepath = os.path.join(output_dir, filename)

        # Convert data to dictionary for JSON serialization
        export_data = {
            "templateName": data.templateName,
            "documentLanguage": data.documentLanguage,
            "numberOfPages": data.numberOfPages,
            "inputs": [
                {
                    "name": input_item.name,
                    "type": input_item.type,
                    "lang": input_item.lang,
                    "position": input_item.position
                }
                for input_item in data.inputs
            ],
            "exportedAt": datetime.now().isoformat(),
        }

        # Save JSON file
        with open(filepath, 'w', encoding='utf-8') as f:
            json.dump(export_data, f, indent=2, ensure_ascii=False)

        logger.info(f"Successfully exported annotation data to {filepath}")

        return ExportResponse(
            success=True,
            message=f"Annotation data successfully saved to {filename}",
            filename=filename
        )

    except Exception as e:
        logger.error(f"Error exporting data: {str(e)}")
        raise HTTPException(
            status_code=500, detail=f"Failed to export data: {str(e)}")


@app.get("/files")
async def list_exported_files():
    """List all exported JSON files in the output directory"""
    try:
        output_dir = ensure_output_directory()

        files = []
        for filename in os.listdir(output_dir):
            if filename.endswith('.json'):
                filepath = os.path.join(output_dir, filename)
                stat = os.stat(filepath)
                files.append({
                    "filename": filename,
                    "size": stat.st_size,
                    "created": datetime.fromtimestamp(stat.st_ctime).isoformat(),
                    "modified": datetime.fromtimestamp(stat.st_mtime).isoformat()
                })

        # Sort by modification time (newest first)
        files.sort(key=lambda x: x['modified'], reverse=True)

        return {
            "output_directory": output_dir,
            "files": files
        }

    except Exception as e:
        logger.error(f"Error listing files: {str(e)}")
        raise HTTPException(
            status_code=500, detail=f"Failed to list files: {str(e)}")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8001)
