"""A small load test of the public pages: python scripts/load_test.py [address] [people] [requests per person].

Keep it small against the live server (the default is 10 people); the free plan is shared and other visitors use it too.
"""
import sys
import time
from concurrent.futures import ThreadPoolExecutor

import requests

PATHS = ["/hotspots", "/stats", "/leaderboard?scope=institutions", "/meta"]


def visit(base: str, count: int) -> list[tuple[float, int]]:
    """One person opening the public lists over one connection: (milliseconds, status) per request."""
    results = []
    with requests.Session() as session:
        for i in range(count):
            start = time.perf_counter()
            status = session.get(base + PATHS[i % len(PATHS)], timeout=30).status_code
            results.append(((time.perf_counter() - start) * 1000, status))
    return results


def main() -> None:
    """Run everyone at once and print the usual time, the slow end and the errors."""
    base = (sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8000").rstrip("/")
    people, count = (int(sys.argv[i]) if len(sys.argv) > i else default for i, default in ((2, 10), (3, 20)))
    start = time.perf_counter()
    with ThreadPoolExecutor(people) as pool:
        results = [r for person in pool.map(lambda _: visit(base, count), range(people)) for r in person]
    took = time.perf_counter() - start
    times = sorted(ms for ms, _ in results)
    print(f"{len(results)} requests, {people} at a time, {len(results) / took:.0f} per second")
    print(f"p50 {times[len(times) // 2]:.0f} ms, p95 {times[int(len(times) * 0.95)]:.0f} ms, slowest {times[-1]:.0f} ms")
    print(f"errors: {sum(status >= 400 for _, status in results)}")


if __name__ == "__main__":
    main()
