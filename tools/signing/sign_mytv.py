#!/usr/bin/env python3
import base64
import hashlib
import os
import subprocess
import zipfile
from pathlib import Path
import lxml.etree as LET

ROOT = Path(__file__).resolve().parents[2]
SIGNING = Path(__file__).resolve().parent
STAGE = Path("/tmp/mytv-wgt")
OUT = Path("/tmp/MyTV.wgt")
FILES = ["config.xml", "icon.png", "otv-icon.png", "index.html", "src/app.js", "src/cms.js", "src/initial-data.js", "src/styles.css", "src/legacy-compat.js", "src/styles-tizen-legacy.css"]

def b64(data):
    return base64.b64encode(data).decode()

def wrap(value):
    return "\n".join(value[i:i + 64] for i in range(0, len(value), 64))

def password(name):
    value = (SIGNING / name).read_text(encoding="utf-8")
    if value.endswith("\n"):
        value = value[:-1]
    if not value:
        raise SystemExit("missing password in " + name)
    return value

def prop_block(signature_id, role):
    return (
        '<Object xmlns="http://www.w3.org/2000/09/xmldsig#" Id="prop">'
        '<SignatureProperties xmlns:dsp="http://www.w3.org/2009/xmldsig-properties">'
        '<SignatureProperty Id="profile" Target="#' + signature_id + '"><dsp:Profile URI="http://www.w3.org/ns/widgets-digsig#profile"></dsp:Profile></SignatureProperty>'
        '<SignatureProperty Id="role" Target="#' + signature_id + '"><dsp:Role URI="http://www.w3.org/ns/widgets-digsig#role-' + role + '"></dsp:Role></SignatureProperty>'
        '<SignatureProperty Id="identifier" Target="#' + signature_id + '"><dsp:Identifier></dsp:Identifier></SignatureProperty>'
        "</SignatureProperties></Object>"
    )

def reference(uri, payload):
    digest = b64(hashlib.sha512(payload).digest())
    return '<Reference URI="' + uri + '"><DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha512"></DigestMethod><DigestValue>' + digest + '</DigestValue></Reference>'

def signed_info(references, prop):
    prop_ref = reference("#prop", prop.encode()).replace(
        '<Reference URI="#prop">',
        '<Reference URI="#prop"><Transforms><Transform Algorithm="http://www.w3.org/2006/12/xml-c14n11"></Transform></Transforms>',
        1,
    )
    info = (
        '<SignedInfo xmlns="http://www.w3.org/2000/09/xmldsig#">'
        '<CanonicalizationMethod Algorithm="http://www.w3.org/2001/10/xml-exc-c14n#"></CanonicalizationMethod>'
        '<SignatureMethod Algorithm="http://www.w3.org/2001/04/xmldsig-more#rsa-sha512"></SignatureMethod>'
        + "".join(references) + prop_ref + "</SignedInfo>"
    )
    canonical = LET.tostring(LET.fromstring(info.encode()), method="c14n", exclusive=True, with_comments=False)
    if canonical != info.encode():
        raise SystemExit("SignedInfo is not an exclusive-c14n fixed point")
    if LET.tostring(LET.fromstring(prop.encode()), method="c14n", exclusive=False, with_comments=False) != prop.encode():
        raise SystemExit("property block is not a c14n fixed point")
    return info

def cert_xml(paths):
    blocks = ["<X509Certificate>\n" + wrap(b64(Path(path).read_bytes())) + "\n</X509Certificate>" for path in paths]
    return "<KeyInfo><X509Data>" + "".join(blocks) + "</X509Data></KeyInfo>"

def signature_xml(signature_id, info, signature_value, certs, prop):
    return (
        '<Signature xmlns="http://www.w3.org/2000/09/xmldsig#" Id="' + signature_id + '">\n'
        + info + "\n<SignatureValue>\n" + wrap(b64(signature_value)) + "\n</SignatureValue>\n"
        + certs + "\n" + prop + "\n</Signature>\n"
    )

def sign(info, key_path):
    return subprocess.run(["openssl", "dgst", "-sha512", "-sign", str(key_path)], input=info.encode(), check=True, capture_output=True).stdout

def verify(xml_bytes, public_key):
    root = LET.fromstring(xml_bytes)
    info = root.find("{http://www.w3.org/2000/09/xmldsig#}SignedInfo")
    canonical = LET.tostring(info, method="c14n", exclusive=True, with_comments=False)
    value = "".join(root.find("{http://www.w3.org/2000/09/xmldsig#}SignatureValue").text.split())
    sig_file = STAGE / "check.sig"
    data_file = STAGE / "check.bin"
    sig_file.write_bytes(base64.b64decode(value))
    data_file.write_bytes(canonical)
    subprocess.run(["openssl", "dgst", "-sha512", "-verify", str(public_key), "-signature", str(sig_file), str(data_file)], check=True, capture_output=True)

def main():
    STAGE.mkdir(exist_ok=True)
    os.environ["MYTV_AUTHOR_PW"] = password("author.pwd")
    os.environ["MYTV_DIST_PW"] = password("distributor.pwd")
    payloads = [(name, (ROOT / name).read_bytes()) for name in FILES]
    splash = ROOT / "assets/heart-bg.jpg"
    omit_private_splash = os.environ.get("MYTV_OMIT_PRIVATE_SPLASH") == "1"
    if splash.is_file() and not omit_private_splash:
        payloads.append(("assets/heart-bg.jpg", splash.read_bytes()))
    author_key = STAGE / "author.pem"
    dist_key = STAGE / "distributor.pem"
    subprocess.run(["openssl", "pkcs12", "-in", str(SIGNING / "author.p12"), "-nocerts", "-nodes", "-passin", "env:MYTV_AUTHOR_PW", "-out", str(author_key)], check=True, capture_output=True)
    subprocess.run(["openssl", "pkcs12", "-in", str(SIGNING / "distributor.p12"), "-nocerts", "-nodes", "-passin", "env:MYTV_DIST_PW", "-out", str(dist_key)], check=True, capture_output=True)
    author_prop = prop_block("AuthorSignature", "author")
    author_info = signed_info([reference(name, data) for name, data in payloads], author_prop)
    author_xml = signature_xml("AuthorSignature", author_info, sign(author_info, author_key), cert_xml([SIGNING / "author-0.der", SIGNING / "author-1.der"]), author_prop).encode()
    author_pub = STAGE / "author.pub"
    dist_pub = STAGE / "distributor.pub"
    subprocess.run(["openssl", "pkey", "-in", str(author_key), "-pubout", "-out", str(author_pub)], check=True)
    subprocess.run(["openssl", "pkey", "-in", str(dist_key), "-pubout", "-out", str(dist_pub)], check=True)
    verify(author_xml, author_pub)
    dist_prop = prop_block("DistributorSignature", "distributor")
    dist_info = signed_info([reference("author-signature.xml", author_xml)] + [reference(name, data) for name, data in payloads], dist_prop)
    dist_xml = signature_xml("DistributorSignature", dist_info, sign(dist_info, dist_key), cert_xml([SIGNING / "dist-0.der", SIGNING / "dist-1.der"]), dist_prop).encode()
    verify(dist_xml, dist_pub)
    if OUT.exists():
        OUT.unlink()
    with zipfile.ZipFile(OUT, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for name, data in payloads:
            archive.writestr(name, data)
        archive.writestr("author-signature.xml", author_xml)
        archive.writestr("signature1.xml", dist_xml)
    for name in ("author.pem", "distributor.pem", "author.pub", "distributor.pub", "check.sig", "check.bin"):
        path = STAGE / name
        if path.exists():
            path.unlink()
    os.environ.pop("MYTV_AUTHOR_PW", None)
    os.environ.pop("MYTV_DIST_PW", None)
    print("wrote", OUT.stat().st_size)

if __name__ == "__main__":
    main()
