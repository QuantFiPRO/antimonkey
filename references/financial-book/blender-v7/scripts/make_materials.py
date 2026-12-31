"""Generate the original leather/paper PBR maps into the separate V7 texture folder."""
from pathlib import Path

source_path = Path(__file__).resolve().parents[2] / "blender-v2/scripts/make_materials.py"
exec(compile(source_path.read_text(encoding="utf-8"), str(source_path), "exec"),
     {"__file__": __file__, "__name__": "__main__"})
