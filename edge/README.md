# SANGAM Edge CV Service (`/edge`)

Local CPU-first FastAPI + OpenCV + YOLOv8n + ByteTrack + Farneback optical flow service.
**Never deployed to Vercel.** Posts events to SANGAM cloud/hub via `EDGE_API_URL` using `EDGE_DEVICE_KEY` and SharedEventContract (`schema_version: 1`).

## Setup & Run (Plain Python)
```bash
cd edge
python -m venv .venv
# Windows: .venv\Scripts\activate
# Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app:app --host 0.0.0.0 --port 8090
```

## Run via Docker
```bash
cd edge
docker build -t sangam-edge .
docker run -p 8090:8090 -e EDGE_API_URL=http://host.docker.internal:8787/api/edge/ingest -e EDGE_DEVICE_KEY=sangam-edge-dev-key-2027 sangam-edge
```

## Process a Sample or User-Supplied Video
```bash
curl -X POST http://localhost:8090/crowd/process-video \
  -H "Content-Type: application/json" \
  -d '{"video_source":"sample_ghat.mp4","zone_id":"zone-pushkar","ghat_id":"Pushkar Ghat"}'
```

## Run Real Hardware Benchmark (Measured Only)
```bash
python benchmark.py --model yolov8n.pt --imgsz 640 --iterations 20 --post
```
Note: If `ultralytics` or model weights are unavailable, the service explicitly returns `"model unavailable"` and never fabricates counts or metrics. Accuracy is marked `"not evaluated"` unless evaluated on a labelled dataset.
