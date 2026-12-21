"""Convert a retrained Mental_Health_Model.pkl into the compact file the app reads.

    python backend/scripts/convert_model.py Mental_Health_Model.pkl out.bin

Needs the scikit-learn version the model was trained with. Afterwards: upload the .bin to the
private "models" storage bucket, and update MODEL_FILE, MODEL_VERSION and the scaling
constants in frontend/src/lib/model.ts (the script prints them). Only unpickle files you produced.
"""
import hashlib
import json
import struct
import sys

import joblib
import numpy as np

src, out = sys.argv[1], sys.argv[2]
model = joblib.load(src)
forest = model.steps[-1][1]
total = sum(e.tree_.node_count for e in forest.estimators_)
value = np.empty(total, np.float64)
right = np.empty(total, np.int32)
feature = np.empty(total, np.int8)
starts = [0]
pos = 0
for est in forest.estimators_:
    t = est.tree_
    n = t.node_count
    leaf = t.children_left == -1
    inner = np.nonzero(~leaf)[0]
    assert (t.children_left[inner] == inner + 1).all(), "left child must be the next node"
    value[pos:pos + n] = np.where(leaf, t.value[:, 0, 0], t.threshold)
    right[pos:pos + n] = np.where(leaf, -1, t.children_right)
    feature[pos:pos + n] = np.where(leaf, -1, t.feature)
    pos += n
    starts.append(pos)

with open(out, "wb") as f:
    f.write(struct.pack("<4sIII", b"RFM1", len(forest.estimators_), total, 0))
    f.write(value.tobytes())
    f.write(np.array(starts, np.int32).tobytes())
    f.write(right.tobytes())
    f.write(feature.tobytes())

constants = {}
for name, pipe, cols in model.named_steps["preprocessor"].transformers_:
    for _, step in pipe.steps:
        if hasattr(step, "mean_"):
            constants[name] = {"columns": cols, "mean": list(map(float, step.mean_)), "scale": list(map(float, step.scale_))}
        if hasattr(step, "categories_"):
            constants[name] = {"columns": cols, "categories": [list(map(str, c)) for c in step.categories_]}
with open(src, "rb") as f:
    version = "rf-" + hashlib.sha256(f.read()).hexdigest()[:10]
print(json.dumps({"model_version": version, "trees": len(forest.estimators_), "nodes": total, **constants}, indent=1))
