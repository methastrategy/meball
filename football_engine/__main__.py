"""Command-line entry point for the meBall 2.0 local research workspace."""

from __future__ import annotations

import argparse
import json
import sys
from typing import Optional, Sequence

from football_engine.research.admission import generate_synthetic_dataset, ingest_source_directory
from football_engine.research.backtest import run_walk_forward_backtest
from football_engine.research.contracts import IssuanceMode
from football_engine.research.football_data_uk import fetch_and_prepare_fd_uk
from football_engine.research.forecast import ModelId, PointInTimeForecaster
from football_engine.research.publisher import publish_live_priors, publish_release, restore_release
from football_engine.research.store import ResearchStore
from football_engine.research.sweep import run_parameter_sweep


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m football_engine",
        description="meBall 2.0 local-first football quant research CLI",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_seed = sub.add_parser("seed-synthetic", help="Generate deterministic synthetic dataset (2023/24-2024/25)")
    p_seed.add_argument("--out", default="data/raw/synthetic", help="Output directory for synthetic CSVs")

    p_fduk = sub.add_parser("fetch-fd-uk", help="Download public historical CSVs from football-data.co.uk (2019/20-2024/25)")
    p_fduk.add_argument("--out", default="data/raw/football_data_uk", help="Output directory for CSVs")

    p_ingest = sub.add_parser("ingest", help="Admit and ingest source directory into Parquet/DuckDB store")
    p_ingest.add_argument("--source", required=True, help="Source directory containing manifest.json & CSVs")
    p_ingest.add_argument("--dataset-version", required=True, help="Target dataset version name")
    p_ingest.add_argument("--research-root", default="data/research", help="Research store root directory")

    p_fc = sub.add_parser("forecast", help="Run point-in-time forecast engine over admitted dataset")
    p_fc.add_argument("--dataset-version", required=True, help="Dataset version")
    p_fc.add_argument(
        "--mode",
        choices=["issued", "historical_replay"],
        default="historical_replay",
        help="Issuance mode",
    )
    p_fc.add_argument("--model-id", choices=["D03", "S02", "D02", "E02", "B00"], default="D03")
    p_fc.add_argument("--research-root", default="data/research")

    p_bt = sub.add_parser("backtest", help="Run leak-free Same-Day Group Split walk-forward backtest")
    p_bt.add_argument("--dataset-version", required=True)
    p_bt.add_argument("--experiment-id", required=True)
    p_bt.add_argument(
        "--mode",
        choices=["issued", "historical_replay"],
        default="historical_replay",
    )
    p_bt.add_argument("--models", default="D03,S02,D02,E02,B00", help="Comma-separated model IDs")
    p_bt.add_argument("--research-root", default="data/research")

    p_pub = sub.add_parser("publish", help="Build, hash-verify, and atomically publish immutable JSON release")
    p_pub.add_argument("--dataset-version", required=True)
    p_pub.add_argument("--experiment-id", default=None)
    p_pub.add_argument("--release-id", default=None)
    p_pub.add_argument("--mode", choices=["issued", "historical_replay"], default="historical_replay")
    p_pub.add_argument("--research-root", default="data/research")
    p_pub.add_argument("--releases-root", default="apps/web/data/releases")
    p_pub.add_argument("--live-priors-only", action="store_true", help="Publish a compact live model training release")

    p_res = sub.add_parser("restore", help="Verify and restore active.json pointer to an earlier release")
    p_res.add_argument("--release-id", required=True)
    p_res.add_argument("--releases-root", default="apps/web/data/releases")

    p_sw = sub.add_parser("sweep", help="Run out-of-sample S02 blend-weight & +EV gate sweep")
    p_sw.add_argument("--dataset-version", required=True)
    p_sw.add_argument("--experiment-id", default="exp-fd-uk-v2")
    p_sw.add_argument("--research-root", default="data/research")
    p_sw.add_argument("--out-json", default="data/experiments/sweep_report.json")
    p_sw.add_argument("--out-md", default="docs/EXPERIMENT_REPORT.md")

    return parser


def _norm_mode(mode_arg: str) -> IssuanceMode:
    return "ISSUED" if mode_arg.lower() == "issued" else "HISTORICAL_REPLAY"


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    if args.command == "seed-synthetic":
        res = generate_synthetic_dataset(args.out)
        print(json.dumps(res, indent=2))
        return 0

    if args.command == "fetch-fd-uk":
        res = fetch_and_prepare_fd_uk(args.out)
        print(json.dumps(res, indent=2))
        return 0

    if args.command == "ingest":
        manifest = ingest_source_directory(
            source_dir=args.source,
            dataset_version=args.dataset_version,
            research_root=args.research_root,
        )
        print(manifest.model_dump_json(indent=2))
        return 0

    if args.command == "forecast":
        store = ResearchStore(dataset_version=args.dataset_version, research_root=args.research_root)
        fc_engine = PointInTimeForecaster(store)
        forecasts = fc_engine.forecast_all(mode=_norm_mode(args.mode), model_id=args.model_id)
        avail = sum(1 for f in forecasts if f.disposition == "AVAILABLE")
        abst = sum(1 for f in forecasts if f.disposition == "ABSTAIN")
        print(json.dumps({"total": len(forecasts), "available": avail, "abstained": abst}, indent=2))
        return 0

    if args.command == "backtest":
        store = ResearchStore(dataset_version=args.dataset_version, research_root=args.research_root)
        selected_models = [m.strip() for m in args.models.split(",") if m.strip()]
        summary, _ = run_walk_forward_backtest(
            store=store,
            experiment_id=args.experiment_id,
            mode=_norm_mode(args.mode),
            models=selected_models,  # type: ignore[arg-type]
        )
        print(summary.model_dump_json(indent=2))
        return 0

    if args.command == "publish":
        if args.live_priors_only:
            if not args.release_id or args.experiment_id or args.mode != "historical_replay":
                parser.error("--live-priors-only requires --release-id and historical replay without an experiment")
            manifest = publish_live_priors(
                args.dataset_version, args.release_id, args.research_root, args.releases_root,
            )
            print(manifest.model_dump_json(indent=2))
            return 0
        manifest = publish_release(
            dataset_version=args.dataset_version,
            experiment_id=args.experiment_id,
            release_id=args.release_id,
            mode=_norm_mode(args.mode),
            research_root=args.research_root,
            releases_root=args.releases_root,
        )
        print(manifest.model_dump_json(indent=2))
        return 0

    if args.command == "restore":
        manifest = restore_release(release_id=args.release_id, releases_root=args.releases_root)
        print(manifest.model_dump_json(indent=2))
        return 0

    if args.command == "sweep":
        store = ResearchStore(dataset_version=args.dataset_version, research_root=args.research_root)
        report = run_parameter_sweep(
            store=store,
            experiment_id=args.experiment_id,
            out_json=args.out_json,
            out_md=args.out_md,
        )
        print(json.dumps({
            "n_oos_evaluated": report["n_oos_evaluated"],
            "recommended_w_model": report["recommended_w_model"],
            "out_json": args.out_json,
            "out_md": args.out_md,
        }, indent=2))
        return 0

    parser.print_help()
    return 1


if __name__ == "__main__":
    sys.exit(main())
