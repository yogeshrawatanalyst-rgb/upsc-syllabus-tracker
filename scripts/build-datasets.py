#!/usr/bin/env python3
"""
Builds and audits the core UPSC syllabus JSON and Mains extra papers.
- Fixes the 23 duplicate IDs (INTERN-001..023 collision between IR and Internal Security).
- Applies cross-verified P / M / P+M tag corrections aligned with official UPSC CSE syllabus & PYQ overlap.
- Records a complete audit trail in src/data/tag_audit_report.json.
"""
import json
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC_JSON = Path("/home/antigravity/upload/c35c9551-e6f8-479c-9883-f40159115f6f/upsc_syllabus_2026_27_master.json")
OUT_DIR = ROOT / "src" / "data"
OUT_DIR.mkdir(parents=True, exist_ok=True)

# Cross-verified P / M / P+M tag adjustments keyed by (original_id, subject)
# Rationale grounded in official UPSC CSE Prelims/Mains syllabus & PYQ patterns.
TAG_CORRECTIONS = {
    ("POLITY-028", "Polity"): ("P+M", "Separation of Powers and Judicial Review are frequently tested in both Prelims and Mains GS-II."),
    ("POLITY-036", "Polity"): ("P+M", "7th Schedule Union/State/Concurrent Lists and Governor appointment provisions are core Prelims Polity + Mains GS-II."),
    ("POLITY-046", "Polity"): ("P+M", "MP/MLA qualifications, disqualifications, sessions, and composition appear in Prelims and Mains GS-II."),
    ("POLITY-053", "Polity"): ("P+M", "Judicial Review, PIL, Collegium System, and NJAC are tested in both Prelims and Mains GS-II."),
    ("POLITY-065", "Polity"): ("P+M", "State Legislature composition (Vidhan Parishad creation/abolition) and powers appear in Prelims and Mains GS-II."),
    ("POLITY-070", "Polity"): ("P+M", "Tenth Schedule (Anti-Defection), Political Parties, and Election Laws (RPA) are core Prelims + Mains GS-II."),
    ("POLITY-076", "Polity"): ("P+M", "Article 262 Inter-State Water Disputes and Press Freedom jurisprudence appear in both Prelims and Mains."),
    ("POLITY-077", "Polity"): ("P+M", "106th Amendment (Women's Reservation Act) and Socialist/Secular (42nd Amendment) appear in both Prelims and Mains."),
    ("GEOGRA-021", "Geography"): ("P+M", "Earth's interior through seismic waves (P/S waves, shadow zones) is a classic Prelims Physical Geography topic."),
    ("ENVIRO-024", "Environment & Ecology"): ("P+M", "EIA notification, EPA 1986 statutory backing, and process are tested in both Prelims and Mains GS-III."),
    ("ENVIRO-016", "Environment & Ecology"): ("P+M", "Sustainable Development principles and SDGs appear regularly in Prelims as well as Mains."),
    ("ECONOM-053", "Economy"): ("P+M", "Agricultural subsidies, Green Revolution, and MSP/CACP mechanisms are heavily tested in both Prelims and Mains."),
    ("SCIENC-018", "Science & Tech"): ("P+M", "Biosafety protocols (Cartagena/Nagoya), biopiracy, and biotech IPR/patents appear in Prelims as well as Mains."),
    ("GOVERN-041", "Governance & Social Justice"): ("P+M", "Minority welfare schemes (Nai Roshni, USTAAD, Nai Manzil) are relevant to Mains GS-II Social Justice as well as Prelims."),
    ("HISTOR-534", "History"): ("P+M", "Indian Temple Architecture (Nagara, Dravida, Vesara) is a high-frequency Prelims Art & Culture + Mains GS-I topic."),
    ("HISTOR-536", "History"): ("P+M", "Indo-Islamic architecture features and monuments are tested in both Prelims and Mains GS-I."),
    ("HISTOR-549", "History"): ("P+M", "Inscriptions and coins (epigraphy/numismatics) are staple Prelims Ancient History + Mains Art & Culture topics."),
    ("HISTOR-555", "History"): ("P+M", "Upanishads and Vedic philosophical schools appear frequently in both Prelims and Mains GS-I."),
    ("HISTOR-277", "History"): ("P+M", "Civil Rebellions under British rule (causes, impact, leaders) appear in both Prelims and Mains GS-I."),
    ("HISTOR-275", "History"): ("P+M", "Mountbatten Plan / Partition provisions appear in both Prelims timelines and Mains GS-I analysis."),
    ("HISTOR-259", "History"): ("P+M", "Swaraj Party ideology, council entry debate, and impact appear in both Prelims and Mains GS-I."),
}

# Re-prefix duplicate subject codes so every ID is globally unique across D1 and client state.
SUBJECT_PREFIX_OVERRIDE = {
    "International Relations": "IR",
    "Internal Security": "IS",
}

def main():
    raw = json.loads(SRC_JSON.read_text(encoding="utf-8"))
    items_out = []
    audit_changes = []
    id_fixes = []
    seen_ids = set()

    for idx, item in enumerate(raw["items"]):
        orig_id = item["id"].strip()
        subject = item["subject"].strip()
        new_id = orig_id

        if subject in SUBJECT_PREFIX_OVERRIDE:
            suffix = orig_id.split("-", 1)[1] if "-" in orig_id else f"{idx+1:03d}"
            new_id = f"{SUBJECT_PREFIX_OVERRIDE[subject]}-{suffix}"
            id_fixes.append({
                "original_id": orig_id,
                "new_id": new_id,
                "subject": subject,
                "topic": item["topic"][:80],
            })

        # Safety guarantee against any unexpected collision
        if new_id in seen_ids:
            counter = 2
            while f"{new_id}-{counter}" in seen_ids:
                counter += 1
            new_id = f"{new_id}-{counter}"
        seen_ids.add(new_id)

        orig_exam = item["exam"].strip()
        verified_exam = orig_exam
        reason = None
        corr_key = (orig_id, subject)
        if corr_key in TAG_CORRECTIONS:
            target_exam, why = TAG_CORRECTIONS[corr_key]
            if target_exam != orig_exam:
                verified_exam = target_exam
                reason = why
                audit_changes.append({
                    "id": new_id,
                    "original_id": orig_id,
                    "subject": subject,
                    "section": item["section"].strip(),
                    "main_topic": item["main_topic"].strip(),
                    "topic": item["topic"].strip(),
                    "old_exam": orig_exam,
                    "new_exam": verified_exam,
                    "reason": why,
                })

        items_out.append({
            "id": new_id,
            "original_id": orig_id if orig_id != new_id else None,
            "category": "core",
            "subject": subject,
            "section": item["section"].strip(),
            "main_topic": item["main_topic"].strip(),
            "sub_topic": item.get("sub_topic", "").strip(),
            "topic": item["topic"].strip(),
            "page": item.get("page"),
            "exam": verified_exam,
            "book_exam": orig_exam,
            "sort_order": idx + 1,
        })

    # Recompute subject stats
    by_subject = {}
    for it in items_out:
        s = by_subject.setdefault(it["subject"], {"subject": it["subject"], "total": 0, "P": 0, "M": 0, "P+M": 0})
        s["total"] += 1
        s[it["exam"]] += 1

    # Preserve original subject order
    subj_order = [s["subject"] for s in raw["subjects"]]
    subjects_summary = [by_subject[name] for name in subj_order if name in by_subject]

    clean_source = raw["source"].replace("GS SCORE - An Institute for Civil Services (iasscore.in), ", "").replace("GS SCORE - An Institute for Civil Services (iasscore.in)", "").strip()
    core_bundle = {
        "title": raw["title"],
        "source": clean_source,
        "pages_covered": raw["pages_covered"],
        "schema_version": "2.0",
        "total_items": len(items_out),
        "tag_counts": dict(Counter(i["exam"] for i in items_out)),
        "subjects": subjects_summary,
        "items": items_out,
    }

    audit_report = {
        "total_reviewed": len(items_out),
        "duplicate_ids_fixed": len(id_fixes),
        "tag_changes_count": len(audit_changes),
        "original_tag_counts": dict(Counter(i["exam"] for i in raw["items"])),
        "verified_tag_counts": dict(Counter(i["exam"] for i in items_out)),
        "tag_changes": audit_changes,
        "duplicate_id_fixes_sample": id_fixes,
    }

    (OUT_DIR / "core_syllabus.json").write_text(json.dumps(core_bundle, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    (OUT_DIR / "tag_audit_report.json").write_text(json.dumps(audit_report, ensure_ascii=False, indent=2), encoding="utf-8")

    # Mains Extra Papers (Essay + Qualifying Languages) so literally "everything from Mains" is tracked.
    mains_extra = [
        # Essay Paper (Paper I — 250 Marks)
        ("ESSAY-001", "Essay Paper", "Section A — Philosophical & Abstract", "Epistemology & Values", "Truth, ethics, wisdom, happiness, morality, and human dignity essays"),
        ("ESSAY-002", "Essay Paper", "Section A — Philosophical & Abstract", "Individual & Society", "Self-awareness, character, leadership, resilience, and compassion essays"),
        ("ESSAY-003", "Essay Paper", "Section A — Philosophical & Abstract", "Progress & Purpose", "Means vs ends, innovation, failure & learning, and philosophical quotes"),
        ("ESSAY-004", "Essay Paper", "Section B — GS & Contemporary", "Polity & Governance", "Democracy, federalism, judicial reforms, transparency, and citizenship"),
        ("ESSAY-005", "Essay Paper", "Section B — GS & Contemporary", "Economy & Development", "Inclusive growth, inequality, jobs, MSMEs, manufacturing, and globalization"),
        ("ESSAY-006", "Essay Paper", "Section B — GS & Contemporary", "Social Issues", "Education, health, gender equality, youth, ageing, and social justice"),
        ("ESSAY-007", "Essay Paper", "Section B — GS & Contemporary", "Environment & Climate", "Sustainable development, climate justice, energy transition, and biodiversity"),
        ("ESSAY-008", "Essay Paper", "Section B — GS & Contemporary", "Science, Tech & AI", "AI ethics, digital divide, biotechnology, space, and cybersecurity"),
        ("ESSAY-009", "Essay Paper", "Section B — GS & Contemporary", "International Relations & Security", "Multilateralism, neighborhood policy, global south, and strategic autonomy"),
        ("ESSAY-010", "Essay Paper", "Practice & Strategy", "Essay Structure & Examples", "Anecdote bank, quotes bank, multi-dimensional frameworks (PESTLE/SPEECH)"),
        ("ESSAY-011", "Essay Paper", "Practice & Strategy", "Full-Length Timed Essays", "Practice at least 8–10 full timed essays (2 essays in 3 hours)"),
        # Qualifying Paper A — Indian Language (300 Marks, Qualifying)
        ("LANG-A-001", "Qualifying Language (Paper A)", "Indian Language (8th Schedule)", "Comprehension", "Comprehension of given passages in selected 8th Schedule language"),
        ("LANG-A-002", "Qualifying Language (Paper A)", "Indian Language (8th Schedule)", "Précis Writing", "Accurate condensation / précis writing practice"),
        ("LANG-A-003", "Qualifying Language (Paper A)", "Indian Language (8th Schedule)", "Usage & Vocabulary", "Grammar, idioms, synonyms/antonyms, sentence correction"),
        ("LANG-A-004", "Qualifying Language (Paper A)", "Indian Language (8th Schedule)", "Short Essay", "Short essay (~600 words) on contemporary/social themes"),
        ("LANG-A-005", "Qualifying Language (Paper A)", "Indian Language (8th Schedule)", "Translation", "Translation from English to Indian language and vice versa"),
        # Qualifying Paper B — English (300 Marks, Qualifying)
        ("LANG-B-001", "Qualifying English (Paper B)", "Compulsory English", "Comprehension", "Comprehension of given prose passages"),
        ("LANG-B-002", "Qualifying English (Paper B)", "Compulsory English", "Précis Writing", "Concise summary & précis writing with word-limit control"),
        ("LANG-B-003", "Qualifying English (Paper B)", "Compulsory English", "Usage & Vocabulary", "Prepositions, tenses, voice, narration, idioms, and sentence rewriting"),
        ("LANG-B-004", "Qualifying English (Paper B)", "Compulsory English", "Short Essay", "Short structured essay (~600 words) practice"),
    ]
    mains_extra_items = [
        {
            "id": mid,
            "original_id": None,
            "category": "mains_extra",
            "subject": subj,
            "section": sec,
            "main_topic": main_t,
            "sub_topic": "",
            "topic": topic,
            "page": None,
            "exam": "M",
            "book_exam": "M",
            "sort_order": 2000 + i + 1,
        }
        for i, (mid, subj, sec, main_t, topic) in enumerate(mains_extra)
    ]
    (OUT_DIR / "mains_extra.json").write_text(json.dumps({
        "total_items": len(mains_extra_items),
        "items": mains_extra_items,
    }, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    # Sanity check uniqueness
    all_ids = [i["id"] for i in items_out] + [i["id"] for i in mains_extra_items]
    assert len(all_ids) == len(set(all_ids)), "Duplicate IDs still exist!"
    print(f"OK: core={len(items_out)}, mains_extra={len(mains_extra_items)}")
    print(f"Duplicate IDs fixed: {len(id_fixes)}")
    print(f"Tag corrections made: {len(audit_changes)}")
    print(f"Original counts: {audit_report['original_tag_counts']}")
    print(f"Verified counts: {audit_report['verified_tag_counts']}")

if __name__ == "__main__":
    main()
