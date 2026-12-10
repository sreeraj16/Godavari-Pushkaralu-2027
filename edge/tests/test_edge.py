import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from buffer import BoundedEventBuffer
from traffic_worker import classify_congestion
from worker import evaluate_crowd_risk, point_in_polygon


def test_point_in_polygon():
    poly = [(0.0, 0.0), (100.0, 0.0), (100.0, 100.0), (0.0, 100.0)]
    assert point_in_polygon(50.0, 50.0, poly) is True
    assert point_in_polygon(150.0, 50.0, poly) is False


def test_crowd_risk_calibrated_vs_uncalibrated():
    cal = evaluate_crowd_risk(2500, 3000, area_sqm=1800.0)
    assert cal["density_unit"] == "per_sqm"
    assert cal["uncalibrated"] is False
    assert cal["risk_level"] in ("high", "critical")

    uncal = evaluate_crowd_risk(2000, 2800, area_sqm=None)
    assert uncal["density_unit"] == "relative"
    assert uncal["uncalibrated"] is True


def test_bounded_buffer_drops_oldest_non_critical_first():
    with tempfile.TemporaryDirectory() as tmp:
        db_file = os.path.join(tmp, "buf.sqlite3")
        buf = BoundedEventBuffer(db_path=db_file, max_items=2)
        buf.enqueue({"event_id": "ev-low-1", "severity": "low"})
        buf.enqueue({"event_id": "ev-crit-1", "severity": "critical"})
        buf.enqueue({"event_id": "ev-med-2", "severity": "medium"})
        pending = [e["event_id"] for e in buf.list_pending(10)]
        assert "ev-crit-1" in pending
        assert "ev-low-1" not in pending


def test_traffic_congestion_rules():
    assert classify_congestion(10) == "low"
    assert classify_congestion(30) == "moderate"
    assert classify_congestion(60) == "high"
    assert classify_congestion(90) == "gridlock"
