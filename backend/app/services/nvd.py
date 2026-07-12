"""NVD (National Vulnerability Database) and MITRE CWE clients.

NVD:  https://services.nvd.nist.gov/rest/json/cves/2.0  (free; key raises limits)
CWE:  resolved via the NVD CVE record + a static human-readable link to MITRE.
"""
from __future__ import annotations

import httpx
from tenacity import retry, stop_after_attempt, wait_exponential

from app.config import settings

NVD_CVE = "https://services.nvd.nist.gov/rest/json/cves/2.0"

# Common Weakness Enumeration names for the weaknesses we most often surface.
# These are the real MITRE names; the canonical source is https://cwe.mitre.org.
CWE_NAMES = {
    "CWE-20": "Improper Input Validation",
    "CWE-22": "Path Traversal",
    "CWE-59": "Improper Link Resolution Before File Access (Link Following)",
    "CWE-74": "Injection",
    "CWE-77": "Command Injection",
    "CWE-78": "OS Command Injection",
    "CWE-79": "Improper Neutralization of Input During Web Page Generation (XSS)",
    "CWE-88": "Argument Injection",
    "CWE-89": "SQL Injection",
    "CWE-91": "XML Injection",
    "CWE-93": "CRLF Injection",
    "CWE-94": "Code Injection",
    "CWE-113": "HTTP Response Splitting",
    "CWE-116": "Improper Encoding or Escaping of Output",
    "CWE-125": "Out-of-bounds Read",
    "CWE-129": "Improper Validation of Array Index",
    "CWE-172": "Encoding Error",
    "CWE-179": "Incorrect Behavior Order: Early Validation",
    "CWE-183": "Permissive List of Allowed Inputs",
    "CWE-190": "Integer Overflow or Wraparound",
    "CWE-200": "Exposure of Sensitive Information",
    "CWE-201": "Insertion of Sensitive Information Into Sent Data",
    "CWE-203": "Observable Discrepancy",
    "CWE-209": "Generation of Error Message Containing Sensitive Information",
    "CWE-250": "Execution with Unnecessary Privileges",
    "CWE-269": "Improper Privilege Management",
    "CWE-276": "Incorrect Default Permissions",
    "CWE-284": "Improper Access Control",
    "CWE-285": "Improper Authorization",
    "CWE-287": "Improper Authentication",
    "CWE-290": "Authentication Bypass by Spoofing",
    "CWE-295": "Improper Certificate Validation",
    "CWE-306": "Missing Authentication for Critical Function",
    "CWE-311": "Missing Encryption of Sensitive Data",
    "CWE-312": "Cleartext Storage of Sensitive Information",
    "CWE-319": "Cleartext Transmission of Sensitive Information",
    "CWE-326": "Inadequate Encryption Strength",
    "CWE-327": "Use of a Broken or Risky Cryptographic Algorithm",
    "CWE-330": "Use of Insufficiently Random Values",
    "CWE-345": "Insufficient Verification of Data Authenticity",
    "CWE-346": "Origin Validation Error",
    "CWE-352": "Cross-Site Request Forgery (CSRF)",
    "CWE-362": "Race Condition",
    "CWE-367": "Time-of-check Time-of-use (TOCTOU) Race Condition",
    "CWE-377": "Insecure Temporary File",
    "CWE-378": "Creation of Temporary File With Insecure Permissions",
    "CWE-400": "Uncontrolled Resource Consumption",
    "CWE-401": "Missing Release of Memory (Memory Leak)",
    "CWE-407": "Inefficient Algorithmic Complexity",
    "CWE-409": "Improper Handling of Highly Compressed Data (Data Amplification)",
    "CWE-415": "Double Free",
    "CWE-416": "Use After Free",
    "CWE-425": "Direct Request (Forced Browsing)",
    "CWE-426": "Untrusted Search Path",
    "CWE-427": "Uncontrolled Search Path Element",
    "CWE-434": "Unrestricted Upload of File with Dangerous Type",
    "CWE-436": "Interpretation Conflict",
    "CWE-444": "HTTP Request/Response Smuggling",
    "CWE-459": "Incomplete Cleanup",
    "CWE-471": "Modification of Assumed-Immutable Data (MAID)",
    "CWE-476": "NULL Pointer Dereference",
    "CWE-494": "Download of Code Without Integrity Check",
    "CWE-502": "Deserialization of Untrusted Data",
    "CWE-521": "Weak Password Requirements",
    "CWE-522": "Insufficiently Protected Credentials",
    "CWE-532": "Insertion of Sensitive Information into Log File",
    "CWE-601": "URL Redirection to Untrusted Site (Open Redirect)",
    "CWE-611": "Improper Restriction of XML External Entity Reference",
    "CWE-613": "Insufficient Session Expiration",
    "CWE-639": "Authorization Bypass Through User-Controlled Key (IDOR)",
    "CWE-640": "Weak Password Recovery Mechanism",
    "CWE-641": "Improper Restriction of Names for Files and Other Resources",
    "CWE-643": "XPath Injection",
    "CWE-662": "Improper Synchronization",
    "CWE-668": "Exposure of Resource to Wrong Sphere",
    "CWE-670": "Always-Incorrect Control Flow Implementation",
    "CWE-674": "Uncontrolled Recursion",
    "CWE-681": "Incorrect Conversion between Numeric Types",
    "CWE-693": "Protection Mechanism Failure",
    "CWE-697": "Incorrect Comparison",
    "CWE-703": "Improper Check or Handling of Exceptional Conditions",
    "CWE-706": "Use of Incorrectly-Resolved Name or Reference",
    "CWE-732": "Incorrect Permission Assignment for Critical Resource",
    "CWE-754": "Improper Check for Unusual or Exceptional Conditions",
    "CWE-770": "Allocation of Resources Without Limits or Throttling",
    "CWE-772": "Missing Release of Resource after Effective Lifetime",
    "CWE-776": "XML Entity Expansion (Billion Laughs)",
    "CWE-787": "Out-of-bounds Write",
    "CWE-789": "Memory Allocation with Excessive Size Value",
    "CWE-798": "Use of Hard-coded Credentials",
    "CWE-824": "Access of Uninitialized Pointer",
    "CWE-835": "Loop with Unreachable Exit Condition (Infinite Loop)",
    "CWE-843": "Access of Resource Using Incompatible Type (Type Confusion)",
    "CWE-862": "Missing Authorization",
    "CWE-863": "Incorrect Authorization",
    "CWE-908": "Use of Uninitialized Resource",
    "CWE-909": "Missing Initialization of Resource",
    "CWE-915": "Improperly Controlled Modification of Dynamically-Determined Object Attributes",
    "CWE-916": "Use of Password Hash With Insufficient Computational Effort",
    "CWE-918": "Server-Side Request Forgery (SSRF)",
    "CWE-920": "Improper Restriction of Power Consumption",
    "CWE-1004": "Sensitive Cookie Without 'HttpOnly' Flag",
    "CWE-1021": "Improper Restriction of Rendered UI Layers (Clickjacking)",
    "CWE-1188": "Insecure Default Initialization of Resource",
    "CWE-1275": "Sensitive Cookie with Improper SameSite Attribute",
    "CWE-1321": "Prototype Pollution (Object Prototype Modification)",
    "CWE-1333": "Inefficient Regular Expression Complexity (ReDoS)",
}


def _nvd_headers() -> dict[str, str]:
    h = {"User-Agent": "sentinel-security-memory"}
    if settings.nvd_api_key:
        h["apiKey"] = settings.nvd_api_key
    return h


@retry(stop=stop_after_attempt(3), wait=wait_exponential(multiplier=1, min=6, max=30))
def fetch_cve(cve_id: str, client: httpx.Client | None = None) -> dict | None:
    """Enrich a CVE with NVD's CVSS score and weakness references."""
    if not cve_id.startswith("CVE-"):
        return None
    own = client is None
    client = client or httpx.Client(timeout=30, headers=_nvd_headers())
    try:
        resp = client.get(NVD_CVE, params={"cveId": cve_id})
        if resp.status_code == 404:
            return None
        resp.raise_for_status()
        items = resp.json().get("vulnerabilities", [])
        if not items:
            return None
        cve = items[0]["cve"]
        metrics = cve.get("metrics", {})
        score = None
        severity = None
        for key in ("cvssMetricV31", "cvssMetricV30", "cvssMetricV2"):
            if metrics.get(key):
                data = metrics[key][0]["cvssData"]
                score = data.get("baseScore")
                severity = data.get("baseSeverity") or metrics[key][0].get("baseSeverity")
                break
        cwe_ids = []
        for weakness in cve.get("weaknesses", []) or []:
            for desc in weakness.get("description", []) or []:
                val = desc.get("value", "")
                if val.startswith("CWE-"):
                    cwe_ids.append(val)
        return {
            "cvss_score": score,
            "severity": (severity or "").upper() or None,
            "cwe_ids": sorted(set(cwe_ids)),
        }
    finally:
        if own:
            client.close()


def cwe_info(cwe_id: str) -> dict:
    number = cwe_id.replace("CWE-", "")
    return {
        "cwe_id": cwe_id,
        "name": CWE_NAMES.get(cwe_id, f"Weakness {cwe_id}"),
        "url": f"https://cwe.mitre.org/data/definitions/{number}.html",
    }
