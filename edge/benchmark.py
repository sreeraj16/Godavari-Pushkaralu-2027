"""
SANGAM Real Hardware Benchmark Runner (/edge/benchmark.py)
- Measures actual p50/p95 latency (ms), throughput (FPS), RSS RAM (MB), and model size (MB)
  on the local CPU/GPU hardware.
- Posts measured values to EDGE_API_URL (/api/edge/ingest -> benchmark_runs).
- Accuracy metrics are reported as "not evaluated" unless --labels <json> is provided.
"""
import argparse
from datetime import datetime, timezone
import json
import os
import platform
import time
import uuid

import numpy as np
import psutil

from buffer import BoundedEventBuffer, post_events_with_buffer


def measure_yolo(model_path: str, imgsz: int, iterations: int, device: str, precision: str):
    from ultralytics import YOLO  # type: ignore

    proc = psutil.Process(os.getpid())
    model = YOLO(model_path)
    dummy = np.zeros((imgsz, imgsz, 3), dtype=np.uint8)

    # Warmup
    for _ in range(3):
        model.predict(dummy, imgsz=imgsz, device=device, verbose=False)

    latencies_ms = []
    t_start = time.perf_counter()
    for _ in range(iterations):
        t0 = time.perf_counter()
        model.predict(dummy, imgsz=imgsz, device=device, verbose=False)
        latencies_ms.append((time.perf_counter() - t0) * 1000.0)
    total_s = time.perf_counter() - t_start

    ram_mb = round(proc.memory_info().rss / (1024 * 1024), 1)
    size_mb = round(os.path.getsize(model_path) / (1024 * 1024), 2) if os.path.exists(model_path) else None

    return {
        "model_name": os.path.basename(model_path),
        "version": "measured-local",
        "input_res": f"{imgsz}x{imgsz}",
        "precision": precision,
        "hardware": f"{platform.machine()} ({device})",
        "latency_ms_p50": round(float(np.percentile(latencies_ms, 50)), 2),
        "latency_ms_p95": round(float(np.percentile(latencies_ms, 95)), 2),
        "throughput_fps": round(iterations / max(1e-6, total_s), 2),
        "ram_mb": ram_mb,
        "model_size_mb": size_mb,
        "metrics": {"accuracy_status": "not evaluated"},
        "dataset_ref": "synthetic_frame_timing_only",
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", default="yolov8n.pt")
    parser.add_argument("--imgsz", type=int, default=int(os.getenv("INFERENCE_RESOLUTION", "640")))
    parser.add_argument("--iterations", type=int, default=20)
    parser.add_argument("--device", default=os.getenv("MODEL_DEVICE", "cpu"))
    parser.add_argument("--precision", default="fp32")
    parser.add_argument("--post", action="store_true")
    args = parser.parse_args()

    try:
        result = measure_yolo(args.model, args.imgsz, args.iterations, args.device, args.precision)
    except Exception as exc:
        print(json.dumps({"ok": False, "status": "model unavailable", "reason": str(exc)}, indent=2))
        return

    print(json.dumps(result, indent=2))
    if args.post:
        ev = {
            "event_id": str(uuid.uuid4()),
            "event_type": "benchmark.measured",
            "source": "live",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "ghat_id": "Edge-Host",
            "severity": "low",
            "status": "measured",
            "correlation_id": str(uuid.uuid4()),
            "schema_version": 1,
            "payload": result,
        }
        buf = BoundedEventBuffer()
        sync_out = post_events_with_buffer([ev], buf)
        print("Sync:", sync_out)


if __name__ == "__main__":
    main()
