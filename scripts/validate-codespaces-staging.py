"""Explicit synthetic A/B acceptance checks against the private loopback gateway.

No passwords, session cookies, provider responses or tokens are logged/saved.
The gateway represents the HTTPS ingress; cookie flags remain checked, while
this operator-only HTTP client carries cookies over its local loopback hop.
Not a substitute for browser OAuth or an external HTTPS/browser audit.
"""
import argparse
import http.client
from http.cookies import SimpleCookie
import io
import json
import os
from pathlib import Path
import sys
import uuid
import zipfile
from xml.sax.saxutils import escape

if os.environ.get("CODESPACES") != "true" or not os.environ.get("CODESPACE_NAME"):
    sys.exit("Only the explicitly configured synthetic Codespace is allowed.")
runtime = Path.home() / ".local/share/progress-staging/runtime"
settings = (runtime / "api.env").read_text()
if "Deployment__SyntheticDataOnly=true\n" not in settings or "Deployment__EnvironmentName=staging\n" not in settings:
    sys.exit("Synthetic staging guard failed.")
del settings
host = os.environ["CODESPACE_NAME"] + "-8080.app.github.dev"
origin = "https://" + host
report_path = runtime.parent / "acceptance.json"
checks = []


def check(name, passed):
    """Record and print one pass or fail result."""
    checks.append({"name": name, "passed": bool(passed)})
    print("CHECK", "PASS" if passed else "FAIL", name, flush=True)


class Session:
    def __init__(self, label):
        """Start an empty session for synthetic user A or B."""
        self.label = label
        self.cookies = {}
        self.csrf = None
        self.cookie_flags = []

    def request(self, method, path, data=None, content_type=None, csrf=True):
        """Send a gateway request with session cookies and return status, parsed body and raw bytes."""
        headers = {"Host": host, "Origin": origin}
        if self.cookies:
            headers["Cookie"] = "; ".join(k + "=" + v for k, v in self.cookies.items())
        if csrf and self.csrf:
            headers["X-CSRF-TOKEN"] = self.csrf
        if data is not None and not isinstance(data, bytes):
            data = json.dumps(data).encode()
            content_type = "application/json"
        if content_type:
            headers["Content-Type"] = content_type
        connection = http.client.HTTPConnection("127.0.0.1", 8080, timeout=90)
        connection.request(method, path, data, headers)
        response = connection.getresponse()
        raw = response.read()
        for name, value in response.getheaders():
            if name.lower() == "set-cookie":
                jar = SimpleCookie()
                jar.load(value)
                for key, cookie in jar.items():
                    self.cookies[key] = cookie.value
                    self.cookie_flags.append(bool(cookie["secure"]) and bool(cookie["httponly"]))
        status = response.status
        connection.close()
        try:
            body = json.loads(raw)
        except (ValueError, UnicodeDecodeError):
            body = None
        return status, body, raw

    def token(self):
        """Fetch and store the CSRF token."""
        status, body, _ = self.request("GET", "/api/v1/auth/csrf")
        if status != 200 or not body.get("token"):
            raise RuntimeError("CSRF bootstrap failed")
        self.csrf = body["token"]

    def login(self):
        """Log in as the synthetic user and check cookie protection."""
        self.token()
        status, _, _ = self.request("POST", "/api/v1/auth/login", {
            "email": "progress-test-" + self.label.lower() + "@example.test",
            "password": os.environ["PROGRESS_TEST_" + self.label + "_PASSWORD"]})
        check(self.label + " authenticated login", status == 200)
        if status != 200:
            raise RuntimeError("Synthetic login failed")
        self.token()  # Antiforgery tokens are bound to the authenticated identity.
        check(self.label + " Secure HttpOnly cookies", all(self.cookie_flags))


def pdf(text):
    """Build a minimal one-page PDF containing the text."""
    stream = ("BT /F1 12 Tf 40 750 Td (" + text + ") Tj ET").encode()
    objects = [b"<< /Type /Catalog /Pages 2 0 R >>",
               b"<< /Type /Pages /Count 1 /Kids [3 0 R] >>",
               b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
               b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
               b"<< /Length " + str(len(stream)).encode() + b" >>\nstream\n" + stream + b"\nendstream"]
    output = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for index, obj in enumerate(objects, 1):
        offsets.append(len(output))
        output.extend(str(index).encode() + b" 0 obj\n" + obj + b"\nendobj\n")
    start = len(output)
    output.extend(b"xref\n0 6\n0000000000 65535 f \n")
    for offset in offsets[1:]:
        output.extend(f"{offset:010d} 00000 n \n".encode())
    output.extend(f"trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n{start}\n%%EOF\n".encode())
    return bytes(output)


def docx(text, unsafe=False):
    """Build a minimal DOCX, optionally with an embedded object that must be rejected."""
    output = io.BytesIO()
    with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as archive:
        def add(name, text):
            """Add one entry to the DOCX archive."""
            archive.writestr(zipfile.ZipInfo(name), text)
        add("[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
        add("word/document.xml", '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>' + escape(text) + '</w:t></w:r></w:p></w:body></w:document>')
        if unsafe:
            add("word/embeddings/synthetic.bin", "disposable synthetic test")
    return output.getvalue()


def upload(session, filename, content, mime):
    """Upload a file as a resume in the given session."""
    boundary = "progress" + uuid.uuid4().hex
    data = (f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="{filename}"\r\nContent-Type: {mime}\r\n\r\n'.encode()
            + content + f"\r\n--{boundary}--\r\n".encode())
    return session.request("POST", "/api/v1/resumes/", data, "multipart/form-data; boundary=" + boundary)


def prepare(sessions, resources):
    """Create synthetic jobs and resumes and check isolation and input rejection."""
    for label, session in sessions.items():
        other = sessions["B" if label == "A" else "A"]
        status, profile, _ = session.request("GET", "/api/v1/profile")
        check(label + " own synthetic profile", status == 200 and profile["firstName"] == "Synthetic " + label)
        safe_profile = {key: profile.get(key) for key in ["firstName", "lastName", "headline", "location", "workAuthorization", "educationSummary"]}
        status, body, _ = session.request("PUT", "/api/v1/profile", safe_profile, csrf=False)
        check(label + " CSRF enforced", status == 400 and body.get("code") == "CSRF_INVALID")
        status, _, _ = session.request("PUT", "/api/v1/profile", dict(safe_profile, userId="foreign-synthetic-user"))
        check(label + " profile mass assignment rejected", status == 400)
        item = resources.setdefault(label, {"resumes": []})
        if "job" not in item:
            description = "Synthetic staging position. Required: Python, SQL and unit testing. Build Python backend services, write SQL queries and maintain automated unit tests. No professional experience is required."
            status, created, _ = session.request("POST", "/api/v1/jobs/", {"company": "Synthetic Test Company " + label, "title": "Synthetic CSE role " + label, "description": description, "sourceUrl": None, "descriptionVersion": None})
            check(label + " job accepted", status == 202)
            if status != 202:
                raise RuntimeError("Synthetic job creation failed")
            item["job"] = created["job"]["id"]
            item["jobAnalysis"] = created["analysisJobId"]
        status, _, _ = other.request("GET", "/api/v1/jobs/" + item["job"])
        check(label + " job denied to other user", status == 404)
        status, _, _ = other.request("GET", "/api/v1/analysis-jobs/" + item["jobAnalysis"])
        check(label + " job analysis denied to other user", status == 404)
        text = "Synthetic CSE graduate " + label + ". Project: Test Tracker. Built Python services and SQL queries. Wrote unit tests. Education: Bachelor of Computer Science. Skills: Python, SQL."
        for kind, content, mime in [("pdf", pdf(text), "application/pdf"), ("docx", docx(text), "application/vnd.openxmlformats-officedocument.wordprocessingml.document")]:
            record = next((r for r in item["resumes"] if r["kind"] == kind), None)
            if record is None:
                status, created, _ = upload(session, "synthetic-" + label + "." + kind, content, mime)
                check(label + " valid " + kind + " uploaded", status == 202)
                if status != 202:
                    print("UPLOAD_ERROR_CODE", label, kind, (created or {}).get("code"), flush=True)
                    continue
                record = dict(created, kind=kind)
                item["resumes"].append(record)
            status, _, downloaded = session.request("GET", "/api/v1/resumes/" + record["id"] + "/download")
            check(label + " " + kind + " storage round trip", status == 200 and downloaded == content)
            for suffix in ["", "/download", "/extraction"]:
                status, _, _ = other.request("GET", "/api/v1/resumes/" + record["id"] + suffix)
                check(label + " " + kind + suffix + " denied to other user", status == 404)
            status, _, _ = other.request("GET", "/api/v1/analysis-jobs/" + record["analysisJobId"])
            check(label + " " + kind + " analysis isolated", status == 404)
        for filename, content, mime in [("invalid.pdf", b"not a PDF", "application/pdf"), ("invalid.docx", b"not a DOCX", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"), ("empty.pdf", b"", "application/pdf"), ("unsafe.docx", docx(text, unsafe=True), "application/vnd.openxmlformats-officedocument.wordprocessingml.document")]:
            status, _, _ = upload(session, filename, content, mime)
            check(label + " rejects " + filename, status == 400)
        for path in ["/api/v1/github/status", "/api/v1/github/repositories", "/api/v1/profile/history/evaluations", "/api/v1/profile/history/matches"]:
            status, body, _ = session.request("GET", path)
            if path.endswith("/github/repositories") and status == 409 and body.get("code") == "GITHUB_NOT_CONNECTED":
                print("PENDING", label, "real GitHub OAuth and repository isolation", flush=True)
                continue
            check(label + " authenticated " + path, status == 200)


def review(sessions, resources):
    """Check completed analyses, confirm results and verify match and history isolation."""
    for label, session in sessions.items():
        other = sessions["B" if label == "A" else "A"]
        item = resources[label]
        analyses = [item["jobAnalysis"]] + [r["analysisJobId"] for r in item["resumes"]]
        completed = True
        for analysis_id in analyses:
            status, body, _ = session.request("GET", "/api/v1/analysis-jobs/" + analysis_id)
            passed = status == 200 and body["state"] in ["Completed", "PartiallyCompleted"]
            check(label + " analysis completed", passed)
            print("ANALYSIS_STATE", label, body.get("state"), body.get("errorCode"), flush=True)
            completed = completed and passed
        if not completed:
            continue
        for record in item["resumes"]:
            path = "/api/v1/resumes/" + record["id"]
            status, result, _ = session.request("GET", path + "/extraction")
            check(label + " " + record["kind"] + " grounded extraction", status == 200 and bool(result["machine"]["source"]["blocks"]))
            if not result.get("confirmedAt"):
                status, _, _ = session.request("POST", path + "/confirm", {"revision": result["revision"]})
                check(label + " " + record["kind"] + " confirmation", status == 204)
        job_path = "/api/v1/jobs/" + item["job"]
        status, result, _ = session.request("GET", job_path + "/requirements")
        check(label + " job requirements extracted", status == 200 and bool(result["draft"]["requirements"]))
        if not result.get("confirmedAt"):
            status, _, _ = session.request("POST", job_path + "/confirm", {"revision": result["revision"]})
            check(label + " requirements confirmed", status == 204)
        status, match, _ = session.request("POST", job_path + "/matches/")
        check(label + " deterministic match created", status == 201)
        if status == 201:
            item["match"] = match["id"]
            status, _, _ = other.request("GET", job_path + "/matches/" + item["match"])
            check(label + " match denied to other user", status == 404)
        status, history, _ = session.request("GET", "/api/v1/profile/history/evaluations")
        own = {r["id"] for r in history.get("items", [])}
        foreign = resources[other.label]
        foreign_ids = {foreign["jobAnalysis"]} | {r["analysisJobId"] for r in foreign["resumes"]}
        check(label + " positive evaluation history isolated", status == 200 and set(analyses).issubset(own) and not own.intersection(foreign_ids))
        status, history, _ = session.request("GET", "/api/v1/profile/history/matches")
        check(label + " positive match history isolated", status == 200 and any(r["id"] == item.get("match") for r in history["items"]))
        # Earlier rounds may have left matches for other own jobs: each must be readable here and denied to the other user.
        history_jobs = {r["jobId"] for r in history["items"]} if status == 200 else set()
        check(label + " match history holds only own jobs", bool(history_jobs) and all(
            session.request("GET", "/api/v1/jobs/" + job)[0] == 200 and other.request("GET", "/api/v1/jobs/" + job)[0] == 404 for job in history_jobs))


def main():
    """Run the selected phase, save the report and return the exit code."""
    parser = argparse.ArgumentParser()
    parser.add_argument("phase", choices=["prepare", "review"])
    phase = parser.parse_args().phase
    previous = json.loads(report_path.read_text()) if report_path.exists() else {"resources": {}, "phases": {}}
    sessions = {label: Session(label) for label in ["A", "B"]}
    for session in sessions.values():
        session.login()
    try:
        (prepare if phase == "prepare" else review)(sessions, previous["resources"])
    finally:
        previous["phases"][phase] = checks
        report_path.write_text(json.dumps(previous, indent=2))
        report_path.chmod(0o600)
    print("SUMMARY", phase, sum(c["passed"] for c in checks), "/", len(checks), flush=True)
    return 0 if all(c["passed"] for c in checks) else 1


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as error:
        print("CHECK_ABORTED", type(error).__name__, "No credentials or response bodies printed.", flush=True)
        sys.exit(2)
