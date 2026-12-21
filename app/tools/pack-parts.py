#!/usr/bin/env python3
"""LinkSeg 7 classi (linkseg_7c.onnx, huggingface.co/elicwhite/linkseg-7c-onnx) -> grafo.json + pesi.bin per src/parts-worker.js.
onnxruntime semplifica il grafo (costanti già calcolate), poi ogni nodo diventa [operazione, ingressi, uscite, attributi].
Pesi in float16, il resto (interi, scalari) dentro al json. Uso: python3 -I pack-parts.py file.onnx cartella"""
import json, os, sys
import numpy as np, onnx, onnxruntime as ort
from onnx import numpy_helper as nh, helper
src, out = sys.argv[1:3]; tmp = os.path.join(out, 'basic.onnx')
o = ort.SessionOptions(); o.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_BASIC; o.optimized_model_filepath = tmp; ort.InferenceSession(src, o)
g = onnx.load(tmp).graph; ids = {'': -1}; idx = lambda n: ids.setdefault(n, len(ids) - 1)
nodes, cons, raw, off = [], {}, [], 0
def const(name, a):
    global off
    v = {'s': list(a.shape)}
    if a.dtype == np.float32 and a.size > 8: v['o'] = off; raw.append(a.astype('<f2').tobytes()); off += a.size
    else: v['d'] = [float(x) for x in a.ravel()]; v['i'] = int(a.dtype != np.float32)
    cons[idx(name)] = v
inp = idx(g.input[0].name)
for i in g.initializer: const(i.name, nh.to_array(i))
def val(v): return v.decode() if isinstance(v, bytes) else v
KEEP = {'dilations', 'perm', 'axis', 'axes', 'keepdims', 'epsilon', 'alpha', 'equation', 'kernel_shape', 'pads', 'transB'}
for n in g.node: nodes.append([n.op_type, [idx(x) for x in n.input], [idx(x) for x in n.output], {a.name: val(helper.get_attribute_value(a)) for a in n.attribute if a.name in KEEP}])
# "cut": fin lì ogni beat è indipendente dagli altri, quindi si calcola a gruppi e la memoria resta bassa
cut = next(i for i, n in enumerate(g.node) if n.op_type == 'Gemm')
json.dump({'nodes': nodes, 'cons': cons, 'inp': inp, 'cut': cut, 'out': [idx(x.name) for x in g.output][:2]}, open(os.path.join(out, 'grafo.json'), 'w'), separators=(',', ':'))
open(os.path.join(out, 'pesi.bin'), 'wb').write(b''.join(raw)); os.remove(tmp); print(len(nodes), 'nodi,', off, 'pesi')
