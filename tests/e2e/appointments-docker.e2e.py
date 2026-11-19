"""Real HTTP regression against the dedicated phase 6 Docker stack only."""
import http.cookiejar
import copy
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid

BASE_URL = "http://localhost:5186"
CONTAINER = "vicartech-phase6-test-clients-service-1"
ARTIFACT_DIRECTORY = Path(os.environ.get("VICARTECH_PHASE6_ARTIFACTS", "/tmp/vicartech-phase6-validation"))
ARTIFACT_DIRECTORY.mkdir(mode=0o700, parents=True, exist_ok=True)


def fixture(action, body=None):
    result = subprocess.run(
        ["docker", "exec", "-i", CONTAINER, "vicartech-entrypoint", "php", "tests/phase6-fixture.php", action],
        input=json.dumps(body) if body else "", text=True, capture_output=True, check=True,
    )
    return result.stdout


class Session:
    def __init__(self):
        self.cookies = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.cookies))

    def request(self, path, expected_status, method="GET", body=None, csrf=True, accept="application/json"):
        headers = {"Accept": accept, "Origin": BASE_URL, "Referer": BASE_URL + "/appointments", "X-Requested-With": "XMLHttpRequest"}
        if csrf:
            headers["X-XSRF-TOKEN"] = next((urllib.parse.unquote(cookie.value) for cookie in self.cookies if cookie.name == "XSRF-TOKEN"), "")
        if body is not None:
            headers["Content-Type"] = "application/json"
        request = urllib.request.Request(BASE_URL + path, method=method, headers=headers, data=json.dumps(body).encode() if body is not None else None)
        try:
            response = self.opener.open(request, timeout=30)
        except urllib.error.HTTPError as error:
            response = error
        content = response.read()
        allowed_statuses = expected_status if isinstance(expected_status, tuple) else (expected_status,)
        assert response.status in allowed_statuses, f"{method} {path}: expected {expected_status}, received {response.status}"
        if response.headers.get("Content-Type", "").startswith("application/json"):
            return json.loads(content)
        return None

    def login(self, account):
        self.request("/sanctum/csrf-cookie", 204)
        self.request("/login", 204, "POST", {"email": account["email"], "password": account["password"]})
        self.request("/api/user", 200)


def persist_private_json(filename, value):
    path = ARTIFACT_DIRECTORY / filename
    descriptor = os.open(path, os.O_CREAT | os.O_TRUNC | os.O_WRONLY, 0o600)
    with os.fdopen(descriptor, "w") as output:
        json.dump(value, output, indent=2)


def client_input(name):
    return {"firstName": "PhaseSix", "lastName": name, "phone": "", "email": "", "vehicles": [
        {"make": "Mazda", "model": "3", "year": 2026, "vin": "", "licensePlate": ""},
        {"make": "Honda", "model": "Civic", "year": 2026, "vin": "", "licensePlate": ""},
    ]}


def resume():
    for attempt in range(30):
        try:
            with urllib.request.urlopen(BASE_URL + "/api/health", timeout=5) as response:
                if response.status == 200:
                    break
        except (urllib.error.URLError, TimeoutError):
            time.sleep(1)
    else:
        raise RuntimeError("The isolated Gateway and ClientsService did not become ready")
    credentials = json.loads((ARTIFACT_DIRECTORY / "credentials.json").read_text())
    expected = json.loads((ARTIFACT_DIRECTORY / "expected.json").read_text())
    session = Session()
    session.login(credentials["accounts"][0])
    session.request("/api/v1/appointments/" + expected["appointmentId"], 200)
    assert "MariaDB verified" in fixture("verify", expected)
    session.request("/logout", 204, "POST", {})
    print("PASS: login and relational persistence after controlled Docker restart.")


def run():
    credentials = json.loads(fixture("prepare"))
    assert credentials["database"] == "vicartech_test_phase6"
    persist_private_json("credentials.json", credentials)
    owner, other = credentials["accounts"]
    session = Session()
    session.request("/appointments", 200, accept="text/html")
    session.request("/api/v1/appointments", 401)
    session.request("/sanctum/csrf-cookie", 204)
    session.request("/login", 419, "POST", {"email": owner["email"], "password": owner["password"]}, csrf=False)
    refused = session.request("/login", 422, "POST", {"email": owner["email"], "password": str(uuid.uuid4())})
    assert refused["errors"]["email"] == ["INVALID_CREDENTIALS"]
    session.login(owner)
    cookie = next(cookie for cookie in session.cookies if cookie.name == "vicartech-phase6-session")
    assert any(key.lower() == "httponly" for key in cookie._rest)
    client = session.request("/api/v1/clients", 201, "POST", client_input(str(uuid.uuid4())))['data']
    mazda = next(vehicle for vehicle in client["vehicles"] if vehicle["make"] == "Mazda")
    session.request("/api/v1/vehicles/" + mazda["id"], 200, "PATCH", {"year": 2025})
    refreshed = session.request("/api/v1/clients/" + client["id"], 200)["data"]
    assert sorted(vehicle["year"] for vehicle in refreshed["vehicles"]) == [2025, 2026]
    foreign_session = Session()
    foreign_session.login(other)
    foreign_client = foreign_session.request("/api/v1/clients", 201, "POST", client_input("Other"))["data"]
    foreign_session.request("/api/v1/clients/" + client["id"], 403)
    foreign_session.request("/api/v1/vehicles/" + mazda["id"], 403)
    payload = {"clientId": client["id"], "vehicleId": mazda["id"], "date": "2027-01-12", "startTime": "09:00", "endTime": "10:00",
               "serviceId": "ENGINE_OIL_CHANGE", "serviceType": "Oil change", "description": "PhaseSix persistence", "notes": "", "address": "", "status": "scheduled"}
    appointment = session.request("/api/v1/appointments", 201, "POST", payload)["data"]
    identifier = appointment["id"]
    session.request("/api/v1/appointments/" + identifier, 200, "PUT", {**payload, "version": 1, "notes": "Updated through HTTP"})
    session.request("/api/v1/appointments/" + identifier, 409, "PUT", {**payload, "version": 1})
    session.request("/api/v1/appointments", 422, "POST", {**payload, "vehicleId": foreign_client["vehicles"][0]["id"]})
    session.request("/api/v1/appointments", 422, "POST", {**payload, "endTime": "08:00"})
    session.request("/api/v1/appointments", 422, "POST", {**payload, "startTime": "09:30"})
    foreign_session.request("/api/v1/appointments/" + identifier, 403)
    foreign_session.request("/api/v1/appointments/" + identifier, 403, "PUT", {**payload, "version": 2})
    foreign_session.request("/api/v1/appointments/" + identifier, 403, "DELETE", {"version": 2})
    assert foreign_session.request("/api/v1/appointments", 200)["meta"]["total"] == 0
    session.request("/api/v1/appointments/" + identifier + "/cancel", 200, "POST", {"version": 2})
    replacement = session.request("/api/v1/appointments", 201, "POST", payload)["data"]
    session.request("/api/v1/appointments/" + replacement["id"], 204, "DELETE", {"version": 1})
    session.request("/api/v1/appointments/" + replacement["id"], 404)
    imported = {**payload, "id": str(uuid.uuid4()), "createdAt": "2024-01-01T12:00:00.123Z", "updatedAt": "2024-01-02T12:00:00.456Z", "oldProperty": {"original": "  unchanged  "}}
    report = session.request("/api/v1/appointments/import", 200, "POST", {"appointments": [imported]})["data"]
    assert report["createdAppointments"] == 1
    assert session.request("/api/v1/appointments/import", 200, "POST", {"appointments": [imported]})["data"]["skippedAppointments"] == 1
    restored = session.request("/api/v1/appointments/" + imported["id"], 200)["data"]
    assert restored["data"]["legacyProperties"]["oldProperty"]["original"] == "  unchanged  "
    assert restored["createdAt"] == "2024-01-01T12:00:00.123000Z"
    filters = urllib.parse.urlencode({"search": "PhaseSix", "date": "2027-01-12", "status": "cancelled", "clientId": client["id"], "vehicleId": mazda["id"]})
    assert session.request("/api/v1/appointments?" + filters, 200)["meta"]["total"] == 1
    session.request("/api/v1/clients/" + client["id"], 422, "DELETE")
    disposable = session.request("/api/v1/clients", 201, "POST", client_input("Archive test"))["data"]
    session.request("/api/v1/vehicles/" + disposable["vehicles"][1]["id"], 204, "DELETE")
    session.request("/api/v1/vehicles/" + disposable["vehicles"][0]["id"], 422, "DELETE")
    session.request("/api/v1/clients/" + disposable["id"], 204, "DELETE")
    session.request("/api/v1/clients/" + disposable["id"], 404)
    session.request("/api/v1/vehicles/" + disposable["vehicles"][0]["id"], 404)
    def simultaneous_booking():
        concurrent_session = Session()
        for existing_cookie in session.cookies:
            concurrent_session.cookies.set_cookie(copy.copy(existing_cookie))
        return concurrent_session.request("/api/v1/appointments", (201, 422), "POST", {**payload, "date": "2027-01-15", "startTime": "15:00", "endTime": "16:00"})

    with ThreadPoolExecutor(max_workers=2) as requests:
        concurrent_results = list(requests.map(lambda _: simultaneous_booking(), range(2)))
    assert sum("data" in result for result in concurrent_results) == 1
    assert sum(result.get("errors", {}).get("startTime") == ["APPOINTMENT_CONFLICT"] for result in concurrent_results) == 1
    expected = {"appointmentId": identifier, "clientId": client["id"]}
    persist_private_json("expected.json", expected)
    assert "MariaDB verified" in fixture("verify", expected)
    session.request("/logout", 204, "POST", {})
    session.request("/api/user", 401)
    session.login(owner)
    session.request("/api/v1/appointments/" + identifier, 200)
    session.request("/api/v1/clients/" + client["id"], 200)
    session.request("/logout", 204, "POST", {})
    foreign_session.request("/logout", 204, "POST", {})
    print("PASS: Sanctum/CSRF, client/vehicle CRUD, last vehicle, appointment CRUD, filters, isolation, version conflicts, idempotent import, concurrent bookings, SQL persistence and reconnect.")


if __name__ == "__main__":
    resume() if "--resume" in sys.argv else run()
