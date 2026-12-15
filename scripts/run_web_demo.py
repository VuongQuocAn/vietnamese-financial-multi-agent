"""Launch the local web API using this checkout's source and the portable CLI."""

import argparse
import importlib.util
import os
import sys
from pathlib import Path


def main():
    root = Path(__file__).resolve().parents[1]
    name = "vietnamese_financial_multi_agent"
    spec = importlib.util.spec_from_file_location(
        name, root / "src/__init__.py", submodule_search_locations=[str(root / "src")]
    )
    package = importlib.util.module_from_spec(spec)
    sys.modules[name] = package
    spec.loader.exec_module(package)
    from dotenv import load_dotenv

    load_dotenv(root / ".env", interpolate=False)
    import uvicorn
    from vietnamese_financial_multi_agent.web_demo import create_app

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--assets", type=Path)
    parser.add_argument("--storage", type=Path, default=root / "artifacts/web-demo")
    parser.add_argument("--budget", default="0.05")
    args = parser.parse_args()
    app = create_app(root, args.storage, args.assets, args.budget)
    uvicorn.run(
        app, host=args.host, port=args.port, access_log=os.getenv("FINTRACE_MODE") != "cloud"
    )


if __name__ == "__main__":
    main()
