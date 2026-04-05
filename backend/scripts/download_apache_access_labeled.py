"""Download EgilKarlsen/ApacheAccessLabeled to backend/data (uses HF mirror if set)."""
import csv
import os
import sys

# 国内可设: set HF_ENDPOINT=https://hf-mirror.com
_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_out = os.path.join(_root, "data", "ApacheAccessLabeled")
os.makedirs(_out, exist_ok=True)


def main():
    try:
        from datasets import load_dataset
    except ImportError:
        print("请先安装: pip install datasets huggingface_hub", file=sys.stderr)
        sys.exit(1)

    print("HF_ENDPOINT =", os.environ.get("HF_ENDPOINT", "(default huggingface.co)"))
    ds = load_dataset("EgilKarlsen/ApacheAccessLabeled")
    for split, table in ds.items():
        df = table.to_pandas()
        path = os.path.join(_out, f"{split}.csv")
        df.to_csv(path, index=False, encoding="utf-8", quoting=csv.QUOTE_NONNUMERIC)
        print("Wrote", path, "rows=", len(table))
        try:
            pq = os.path.join(_out, f"{split}.parquet")
            df.to_parquet(pq, index=False)
            print("Wrote", pq)
        except Exception as e:
            print("(skip parquet, need pyarrow) ", e)
    print("Done:", _out)


if __name__ == "__main__":
    main()
