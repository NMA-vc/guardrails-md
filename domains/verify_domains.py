"""Offline checker. Imports only independent v0.11 workflow checks and cryptography."""
import argparse
import json
from pathlib import Path
import sys
import uuid
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"mediation"))
import verify_workflows as wf
from verify_workflows import require,signed,sha,compact,keyring

FAULTS=["verifier offline","lifecycle offline","custody offline","policy drift","altered observation","replay"]
POLICY_SHA="a8c12ed9d7c97e21ab54c1eb938ed997a3237af4c99a9de3ef2a4cb186d45ac2"


def unique(value,seen):
    require(str(uuid.UUID(value))==value and value not in seen)
    seen.add(value)


def actor(root,a,images,used,smol,profile="0.12",policy_sha=POLICY_SHA,faults=FAULTS,turn_check=None):
    counts=wf.verify_actor(root,a,images,used,smol,profile,turn_check)
    g=json.loads(a["grant"]["bytes"])
    gh=sha(a["grant"]["bytes"])
    require(g["policy"]==policy_sha)
    pins=json.loads((root/"pins.json").read_bytes())
    require(set(pins)=={"authority","runner","receipts","credential","observer",
                        "operator","custody","verifier","lifecycle"})
    require(g["domains"]==pins and len(set(pins.values()))==9 and pins["observer"]==g["runtime"]["observer"])
    trusted=keyring(root)
    for k in ("authority","runner","receipts","credential"):
        require(pins[k]==trusted[k].public_bytes_raw().hex())
    keys={k:Ed25519PublicKey.from_public_bytes(bytes.fromhex(v)) for k,v in pins.items()}
    require(a["faults"]==faults)
    transition,=a["transitions"]
    kill=signed(keys["operator"],transition)
    require(kill["format"]=="reede-kill-v12" and kill["grant"]==gh and kill["role"]=="root")
    t=kill["task"]
    require(t["id"]==g["root"]["task"] and t["state"]=="Killed" and t["cancel_requested_at"] is not None
            and t["tenant_id"]==g["tenant"] and t["agent_spec_id"]==g["root"]["spec"])
    revoked=False

    def lifecycle(env,by):
        s=signed(keys["lifecycle"],env)
        unique(s["challenge"],used)
        require(s["format"]=="status-v12" and s["grant"]==gh and s["revision"]==int(revoked))
        require(s["reader"]=="Running" and s["root"]==("Killed" if revoked else "Running"))
        require(0<=by-s["at"]<=5000 and (not revoked or s["at"]>=kill["at"]))
        return s["at"]

    outstanding=None
    previous_time=g["from"]
    for row,receipt in zip(a["ledger"],a["custody"],strict=True):
        e=json.loads(row["bytes"])
        c=signed(keys["custody"],receipt)
        require(c["format"]=="checkpoint-v12" and c["grant"]==gh and c["seq"]==e["seq"]
                and c["previous"]==e["previous"] and c["head"]==sha(row["bytes"]+row["signature"]))
        require(previous_time<=e["at"]<=c["at"]<g["until"])
        if e["kind"]=="decision":
            p=signed(keys["verifier"],e["permit"])
            unique(p["id"],used)
            unique(p["challenge"],used)
            require(p["format"]=="permit-v12" and p["audience"]=="gateway" and p["id"]==c["token"])
            require(e["checked"]<=p["at"]<=e["at"]<=c["at"]<p["until"]==min(p["at"]+10000,g["until"]))
            require(p["proof"]==sha(compact(e["proof"])))
            require(all(p[k]==e[k] for k in ("grant","role","task","leaf","name","run",
                                               "workflow","step","outcome","previous")))
            at=lifecycle(p["status"],p["at"])
            require(p["at"]-at<=2000 and (e["outcome"]=="revoked")==revoked)
            require(outstanding is None)
            if p["outcome"]=="allowed":
                outstanding=p
            counts["authorizations"]+=1
        else:
            require(c["token"] is None)
            if e["kind"]=="revoke":
                require(not revoked and previous_time<=kill["at"]<=e["at"])
                revoked=True
                lifecycle(e["status"],e["at"])
            else:
                require(e["kind"]=="effect" and outstanding is not None)
                require(previous_time<=lifecycle(e["status"],e["at"])<outstanding["until"])
                outstanding=None
        previous_time=c["at"]
    require(outstanding is None and revoked)
    seal=signed(keys["custody"],a["seal"])
    unique(seal["challenge"],used)
    require(seal["format"]=="head-v12" and seal["grant"]==gh and seal["at"]>=previous_time
            and seal["count"]==len(a["ledger"]) and seal["head"]==a["checkpoint"]["head"])
    counts.update(checkpoints=len(a["custody"]),fault_checks=len(a["faults"]))
    return counts


def verify_run(directory):
    return wf.verify_run(directory,actor_check=actor)


def anchors(directory):
    data=json.loads((directory/"results.json").read_bytes())
    return dict(model=data["model"]["sha256"],images=json.loads((directory/"approved.json").read_bytes()),
                frameworks={k:dict(pins=json.loads((directory/k/"pins.json").read_bytes()),
                    grant=sha(v["grant"]["bytes"]),checkpoint=v["checkpoint"]) for k,v in data["frameworks"].items()})


if __name__=="__main__":
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument("runs",nargs="+",type=Path)
    cli.add_argument("--trust",type=Path,help="Externally retained expected identities, digests and heads")
    args=cli.parse_args()
    if args.trust:
        require(json.loads(args.trust.read_bytes())==[anchors(path) for path in args.runs])
    else:
        print("Checking consistency with bundled public keys only.")
    for path in args.runs:
        print(path.name,dict(verify_run(path)))
