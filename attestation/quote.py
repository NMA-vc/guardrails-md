"""TPM 2.0 quote profile. No device discovery or trust on first use."""
import hashlib
import json
import re
import secrets
from cryptography.hazmat.primitives import hashes,serialization
from cryptography.hazmat.primitives.asymmetric import padding,rsa

PCRS="sha256:0,2,4,7,16"
# TPML_PCR_SELECTION with a single three-byte SHA-256 bitmap.
SELECTION=bytes.fromhex("00000001000b03950001")
LAB="swtpm-lab"
DEVICE="tpm2-hardware"
HEX=re.compile("[0-9a-f]{64}")


def require(ok):
    if not ok:
        raise ValueError("Invalid TPM evidence")


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def encode(obj):
    return json.dumps(obj,sort_keys=True,separators=(",",":"),allow_nan=False).encode()


def ak_name(key):
    # TPMT_PUBLIC for an owner primary, SHA-256 name, restricted RSASSA-SHA256,
    # fixedTPM | fixedParent | sensitiveDataOrigin | userWithAuth | restricted | sign.
    template=bytes.fromhex("0001000b00050072000000100014000b0800000000000100")
    modulus=key.public_numbers().n.to_bytes(256,"big")
    return bytes.fromhex("000b"+sha(template+modulus))


def qualified_name(key):
    return "000b"+sha(bytes.fromhex("40000001")+ak_name(key))


def policy(g,approved):
    a=g["attestation"]
    fields={"mode","ak","qualified","pcrDigest","images","administrators"}
    if a["mode"]==DEVICE:
        fields.add("ekSha256")
        require(HEX.fullmatch(a["ekSha256"]))
    require(set(a)==fields)
    require(encode(a)==encode(approved) and a["mode"] in (LAB,DEVICE))
    require(a["images"]==g["runtime"]["images"] and HEX.fullmatch(a["pcrDigest"]))
    require(re.fullmatch("000b[0-9a-f]{64}",a["qualified"]))
    admins=a["administrators"]
    require(set(admins)=={"execution","verifier","custody"})
    require(all(HEX.fullmatch(v) for v in admins.values()) and len(set(admins.values()))==3)
    key=serialization.load_pem_public_key(a["ak"].encode())
    require(isinstance(key,rsa.RSAPublicKey) and key.key_size==2048 and key.public_numbers().e==65537)
    if a["mode"]==DEVICE:
        require(a["qualified"]==qualified_name(key))
    return key


def challenge(permit,nonce):
    require(HEX.fullmatch(nonce))
    # Covers the full proposed verdict, proof digest, signed status, grant, actor,
    # workflow position, previous checkpoint, authorization ID and expiry.
    body={k:v for k,v in permit.items() if k!="quote"}
    return sha(encode(["guardrails-quote-v13",nonce,body]))


def verify_quote(a,permit):
    proof=permit["quote"]
    require(set(proof)=={"nonce","message","signature","pcrs"})
    message=bytes.fromhex(proof["message"])
    sig=bytes.fromhex(proof["signature"])
    pcrs=bytes.fromhex(proof["pcrs"])
    require(len(message)==145 and len(sig)==256 and len(pcrs)==160)
    key=serialization.load_pem_public_key(a["ak"].encode())
    key.verify(sig,message,padding.PKCS1v15(),hashes.SHA256())
    # TPMS_ATTEST, magic + QUOTE + TPM2B_NAME + TPM2B_DATA + clockInfo
    # + firmwareVersion + TPMS_QUOTE_INFO. All integer fields are big-endian.
    require(message[:8]==bytes.fromhex("ff54434780180022"))
    require(message[8:42].hex()==a["qualified"] and message[42:44]==b"\x00\x20")
    require(message[44:76].hex()==challenge(permit,proof["nonce"]))
    require(message[92]==1 and message[101:111]==SELECTION and message[111:113]==b"\x00\x20")
    require(message[113:].hex()==sha(pcrs)==a["pcrDigest"])
    return proof["nonce"]


def attach(a,verdict,exchange):
    nonce=secrets.token_hex(32)
    proof=exchange("attester",op="quote",challenge=challenge(verdict,nonce))
    require(set(proof)=={"message","signature","pcrs"})
    verdict["quote"]=dict(proof,nonce=nonce)
    verify_quote(a,verdict)
    return verdict

def approval_input(g,role):
    grant={k:v for k,v in g.items() if k!="approvals"}
    return encode(["guardrails-admission-v13",role,sha(encode(grant))])


def approvals(g):
    from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
    admins=g["attestation"]["administrators"]
    require(set(admins)==set(g["approvals"]) and not set(admins.values()).intersection(g["domains"].values()))
    for role,raw in admins.items():
        Ed25519PublicKey.from_public_bytes(bytes.fromhex(raw)).verify(
            bytes.fromhex(g["approvals"][role]),approval_input(g,role))


def registration(g,registrar_pem):
    """Check independent inventory approval over the exact hardware candidate."""
    from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
    require(g["attestation"]["mode"]==DEVICE and registrar_pem)
    key=serialization.load_pem_public_key(registrar_pem)
    require(isinstance(key,Ed25519PublicKey))
    admins=g["attestation"]["administrators"]
    require(key.public_bytes_raw().hex() not in set(admins.values())|set(g["domains"].values()))
    proof=g["registration"]
    require(set(proof)=={"bytes","signature"})
    raw=proof["bytes"].encode()
    key.verify(bytes.fromhex(proof["signature"]),raw)
    record=json.loads(raw)
    require(encode(record)==raw)
    candidate={k:v for k,v in g.items() if k not in ("registration","approvals")}
    require(set(record)=={"format","candidate","sites","ekCertificate","manufacturerRoot","bootLog"})
    require(record["format"]=="guardrails-registration-v13" and record["candidate"]==sha(encode(candidate)))
    for field in ("ekCertificate","manufacturerRoot","bootLog"):
        require(HEX.fullmatch(record[field]))
    sites=record["sites"]
    fields={"host","account","owner","recovery","storage"}
    require(set(sites)==set(admins) and all(set(s)==fields for s in sites.values()))
    for field in fields:
        values=[site[field] for site in sites.values()]
        require(all(re.fullmatch("[a-z0-9][a-z0-9._-]{0,95}",v) for v in values))
        require(len(set(values))==len(values))
    # A recovery principal must not be another role's administrator.
    for role,site in sites.items():
        for other,peer in sites.items():
            if role!=other:
                require(site["recovery"]!=peer["owner"])
    return record
