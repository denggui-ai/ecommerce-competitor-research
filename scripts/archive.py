"""Local integrity checks and additive batch filing. No browser or network."""

from datetime import datetime
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import quote
from zipfile import ZipFile
import re
import shutil
import uuid
import fcntl
from data import read, write

DEFAULT = Path.home() / "电商工作流" / "电商竞品调研-competitor-research"


def verify(dest, archive, notes, m, ps, *, pdf=True):
    from openpyxl import load_workbook

    book = load_workbook(dest / "调研底表.xlsx", read_only=True)
    expected = {}
    pages = {}
    counts = dict(
        items=len(m["rows"]) if m else 0,
        products=len(ps),
        reviews=sum(len(p["reviews"]) for p in ps),
        usable=sum(p["usable"] for p in ps),
        variants=sum(len(p["sku"]) for p in ps),
        images=sum(len(p["assets"]) for p in ps),
    )
    if m:
        expected["搜索样本"] = counts["items"]
        if pdf:
            pages["市场调研"] = len(notes["market"])
    if ps:
        expected.update(
            竞品对照=len(ps),
            评价编码=counts["reviews"],
            规格核价=counts["variants"],
            图片索引=counts["images"],
        )
        if pdf:
            pages["深度竞品"] = len(notes["deep"]) + len(ps)
    excluded = sum(len(p["filtered"]) for p in ps)
    if excluded:
        expected["图片排除"] = excluded
    if notes.get("_intake"):
        source = read(dest / "来源核对.json")
        expected["来源核对"] = len(source["rows"])
        slots = sum(len(x["slots"]) for x in source.get("shopprism", []))
        if slots:
            expected["扩展图位"] = slots
        counts["extensionOptions"] = sum(len(p["extension"]) for p in ps)
        counts["extensionReferences"] = sum(
            r[12] is not None for p in ps for r in p["extension"]
        )
        counts["filteredImages"] = sum(len(p["filtered"]) for p in ps)
        counts["sourcesByProduct"] = {p["code"]: p["source"] for p in ps}
        if source.get("shopSku"):
            expected["扩展规格"] = len(source["shopSku"])
    if notes.get("_fields"):
        from fieldplan import sheets

        doc = notes["_fields"]
        if read(dest / "补采清单.json") != doc:
            raise ValueError("Incorrect field ledger")
        for name, _, _, values in sheets(doc):
            expected[name] = len(values)
        counts["coverage"] = {
            k: doc[k]
            for k in (
                "covered",
                "verified",
                "reported",
                "grades",
                "targets",
                "missingSlots",
                "protected",
                "next",
            )
        }
    for tab, n in expected.items():
        if book[tab].max_row != n + 1:
            raise ValueError("Sheet mismatch " + tab)
    if any(c.data_type == "f" for s in book for row in s for c in row):
        raise ValueError("Unexpected formula")
    book.close()
    for k, n in pages.items():
        from pypdf import PdfReader

        reader = PdfReader(dest / (k + ".pdf"))
        if len(reader.pages) != n or not all(
            page.extract_text().strip() for page in reader.pages
        ):
            raise ValueError("Unreadable PDF " + k)
    for p in ps:
        for asset in p["assets"]:
            if (
                sha256((dest / p["dir"] / asset["file"]).read_bytes()).hexdigest()
                != asset["sha256"]
            ):
                raise ValueError("Image mismatch")
    files = {
        dest.name + "/" + p.relative_to(dest).as_posix(): p
        for p in dest.rglob("*")
        if p.is_file()
    }
    if not archive:
        return dict(**counts, pages=pages, files=len(files))
    with ZipFile(archive) as z:
        if len(files) != len(z.namelist()) or any(
            z.read(k) != v.read_bytes() for k, v in files.items()
        ):
            raise ValueError("ZIP mismatch")
    return dict(
        **counts,
        pages=pages,
        files=len(files),
        sha256=sha256(archive.read_bytes()).hexdigest(),
    )


def component(name):
    if (
        not isinstance(name, str)
        or not re.fullmatch(r"[\w\u4e00-\u9fff][- \w\u4e00-\u9fff+.]{0,39}", name)
        or name[-1] in ". "
    ):
        raise ValueError("Use a short category/platform label, no directory characters")
    return name


def directory(p):
    if p.is_symlink():
        raise ValueError("Unexpected link " + p.name)
    p.mkdir(mode=0o700, exist_ok=True)
    return p


def capture(raw, target, notes):
    # Never recursively copy a browser workspace, attempts or unrelated files.
    target.mkdir(mode=0o700)
    shared = [
        "plan.json",
        "checkpoint.json",
        "events.jsonl",
        "activity.json",
        "cache.json",
    ]
    if notes.get("market") or notes.get("bands"):
        shared += ["cards.json"]
    ids = {p["id"] for p in notes.get("products", [])}
    if (raw / "plan.json").is_file():
        ids.update(p["id"] for p in read(raw / "plan.json")["items"])
    for pid in ids:
        if not re.fullmatch("[0-9]{5,25}", pid) or (raw / pid).is_symlink():
            raise ValueError("Invalid item")
        if not (raw / pid).is_dir():
            continue
        (target / pid).mkdir()
        shared.extend(
            pid + "/" + f
            for f in (
                "meta.json",
                "reviews.json",
                "skus.json",
                "sku-progress.json",
                "reviews-progress.json",
                "selection.json",
                "images-progress.json",
            )
        )
        patch = raw / pid / "assist.json"
        if patch.is_symlink():
            raise ValueError("Linked field receipt")
        if patch.is_file():
            shared.append(pid + "/assist.json")
            for img in read(patch).get("images", []):
                if not re.fullmatch(r"assist-[MD][1-9]\d{0,3}", img["file"]):
                    raise ValueError("Unexpected field image")
                shared.append(pid + "/" + img["file"])
        pending = raw / pid / "images-progress.json"
        if pending.is_file():
            if pending.is_symlink():
                raise ValueError("Linked image checkpoint")
            for row in read(pending)["rows"]:
                if not re.fullmatch("[md][1-9][0-9]*", row["file"]):
                    raise ValueError("Invalid saved image")
                shared.append(pid + "/" + row["file"])
        if (raw / pid / "meta.json").is_file():
            meta = read(raw / pid / "meta.json")
            for typ, tag in [("main", "m"), ("detail", "d")]:
                for i, a in enumerate(meta[typ], 1):
                    if a.get("file") == tag + str(i):
                        shared.append(pid + "/" + a["file"])
    for name in sorted(set(shared)):
        f = raw / name
        if f.is_symlink():
            raise ValueError("Linked input: " + name)
        if f.is_file():
            shutil.copyfile(f, target / name)


def index(path, heading, row):
    marker = "<!-- ecommerce-competitor-research:1.6 -->\n"
    if path.is_symlink():
        raise ValueError("Linked index")
    prev = (
        path.read_text(encoding="utf-8")
        if path.exists()
        else marker + "# " + heading + "\n\n"
    )
    if not prev.startswith(
        (
            marker,
            marker.replace("1.6", "1.5"),
            marker.replace("1.6", "1.4"),
            marker.replace("1.6", "1.3"),
            marker.replace("1.6", "1.2"),
            marker.replace("1.6", "1.1"),
        )
    ):
        raise ValueError("Existing manual index, preserve " + path.name)
    return prev + row + "\n\n"


def publish(build, raw, analysis, base, platform, category, partial, case_date=None):
    if raw.is_symlink() or analysis.is_symlink():
        raise ValueError("Use a private run and regular analysis file")
    base = base or DEFAULT
    if base.is_symlink():
        raise ValueError("Use a physical archive root")
    notes = read(analysis)
    market = notes.get("market") or notes.get("bands")
    if (raw / "cards.json").is_symlink():
        raise ValueError("Linked input")
    if not category and market:
        category = read(raw / "cards.json")["query"]
    if not category:
        raise ValueError("Provide --category for link-only research")
    stamp = datetime.now().astimezone()
    day = (
        datetime.strptime(case_date, "%Y-%m-%d").date().isoformat()
        if case_date
        else stamp.date().isoformat()
    )
    case = day + "_" + component(platform) + "_" + component(category)
    label = (
        "阶段"
        if partial
        else (
            "市场与深度"
            if market and notes.get("products")
            else "市场"
            if market
            else "深度"
        )
    )
    if notes.get("replay"):
        label = "离线回放-" + label
    batch = (
        stamp.strftime("%Y%m%d-%H%M%S" if day != stamp.date().isoformat() else "%H%M%S")
        + "-V1.6-"
        + label
        + "-"
        + uuid.uuid4().hex[:6]
    )
    base.mkdir(parents=True, exist_ok=True, mode=0o700)
    projects = directory(base / "02-调研项目")
    project = directory(projects / case)
    output = directory(project / "01-交付成果")
    evidence = directory(project / "02-复算材料")
    final = output / batch
    archive = output / (batch + ".zip")
    evidence_batch = evidence / batch
    with TemporaryDirectory(dir=project, prefix=".building-") as tmp:
        stage = Path(tmp)
        inputs = stage / "inputs"
        inputs.mkdir()
        write(inputs / "analysis.json", notes)
        if not re.fullmatch(r"[\w.-]{1,120}", raw.name) or raw.name in (".", ".."):
            raise ValueError("Expected a named run directory")
        copy = inputs / "采集" / raw.name
        copy.parent.mkdir()
        capture(raw, copy, notes)
        result = build(copy, inputs / "analysis.json", stage / batch, partial)
        if "coverage" in result:
            shutil.copyfile(stage / batch / "补采清单.json", inputs / "补采清单.json")
        if "sources" in result:
            shutil.copyfile(stage / batch / "来源核对.json", inputs / "来源核对.json")
        if (copy / "plan.json").is_file():
            from progress import status

            state = status(copy)
            write(inputs / "续采状态.json", state)
            result.update(
                planned=state["count"], complete=state["complete"], next=state["next"]
            )
        result.update(
            replay=bool(notes.get("replay")),
            folder=str(final),
            evidence=str(evidence_batch),
            batch=batch,
        )
        packed = "archive" in result
        if packed:
            result["archive"] = str(archive)
        write(
            inputs / "核验.json",
            {
                k: v
                for k, v in result.items()
                if k not in ("folder", "archive", "evidence")
            },
        )
        ref = "01-交付成果/" + batch
        row = f"- {batch}　[看板]({ref}/选款看板.html)　[证据]({ref}/打开调研.html)　[底表]({ref}/调研底表.xlsx)　[核验](02-复算材料/{batch}/核验.json)"
        if packed:
            row += f"　[ZIP]({ref}.zip)"
        if (inputs / "续采状态.json").exists():
            row += f"　[续采状态](02-复算材料/{batch}/续采状态.json)"
        if "coverage" in result:
            row += f"　[补采清单](02-复算材料/{batch}/补采清单.json)"
        other = f"- {case}　{batch}　[看板]({quote(case)}/{ref}/选款看板.html)　[全部批次]({quote(case)}/批次索引.md)"
        lock = projects / ".filing.lock"
        if lock.is_symlink():
            raise ValueError("Linked lock")
        with lock.open("a") as handle:
            fcntl.flock(handle, fcntl.LOCK_EX)
            moves = [(stage / batch, final), (inputs, evidence_batch)]
            if packed:
                moves.append((stage / archive.name, archive))
            if any(f.exists() or f.is_symlink() for _, f in moves):
                raise FileExistsError(batch)
            indexes = [
                (project / "批次索引.md", "批次索引", row),
                (projects / "成果索引.md", "电商调研成果", other),
            ]
            for f, title, line in indexes:
                (stage / f.name).write_text(index(f, title, line), encoding="utf-8")
            moved = []
            try:
                for source, target in moves:
                    source.rename(target)
                    moved.append((source, target))
                for f, _, _ in indexes:
                    if f.exists():
                        shutil.copyfile(f, stage / (f.name + ".prior"))
                    (stage / f.name).replace(f)
                    moved.append((stage / f.name, f))
            except BaseException:
                for src, dst in reversed(moved):
                    dst.rename(src)
                    prior = stage / (dst.name + ".prior")
                    if prior.exists():
                        prior.rename(dst)
                raise
    return result
