"""Command-line entry point for the local research workspace."""

import argparse


def main() -> None:
    parser = argparse.ArgumentParser(
        prog="python -m football_engine",
        description="meBall local research workspace",
        epilog="Data ingestion and research commands will be available in later work packages.",
    )
    parser.parse_args()
    parser.print_help()


if __name__ == "__main__":
    main()
