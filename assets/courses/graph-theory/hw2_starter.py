"""Graph Theory (MATH 8020), Homework 2, Problem 10.

Complete the three functions marked "Your code here", then run
    python hw2_starter.py
Requirements: networkx, numpy, scipy.

The script looks for as20000102.txt.gz (or as20000102.txt) in its own folder.
If the file is not there, it downloads the AS-733 archive from SNAP and
extracts that file.
"""

import gzip
import os
from itertools import combinations

import networkx as nx
import numpy as np
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components

SEED = 0
GREEDY_TRIALS = 64
EVAL_TRIALS = 200
N_CANDIDATES = 3000
N_SELECT = 100


def edge(u, v):
    return (min(u, v), max(u, v))


SNAP_URL = "https://snap.stanford.edu/data/as-733.tar.gz"


def find_data():
    """Return the path of as20000102.txt(.gz) next to this script. If it is missing,
    download the AS-733 archive from SNAP and extract this one file."""
    here = os.path.dirname(os.path.abspath(__file__))
    for name in ("as20000102.txt.gz", "as20000102.txt"):
        path = os.path.join(here, name)
        if os.path.exists(path):
            return path
    import tarfile
    import urllib.request
    archive = os.path.join(here, "as-733.tar.gz")
    if not os.path.exists(archive):
        print(f"downloading {SNAP_URL} ...", flush=True)
        urllib.request.urlretrieve(SNAP_URL, archive)
    with tarfile.open(archive, "r:gz") as tar:
        member = next(m for m in tar.getmembers() if os.path.basename(m.name).startswith("as20000102"))
        data = tar.extractfile(member).read()
    path = os.path.join(here, os.path.basename(member.name))
    with open(path, "wb") as f:
        f.write(data)
    return path


def load_graph(path=None):
    path = path or find_data()
    opener = gzip.open if path.endswith(".gz") else open
    G = nx.Graph()
    with opener(path, "rt") as f:
        for line in f:
            if line.startswith("#") or not line.strip():
                continue
            u, v = map(int, line.split()[:2])
            if u != v:
                G.add_edge(u, v)
    return nx.convert_node_labels_to_integers(G, ordering="sorted")


def rank_vertices(scores):
    """Sum of the three centralities, each divided by its maximum; ascending ranking."""
    names = list(scores)
    vertices = list(scores[names[0]])
    score = {v: sum(scores[c][v] / max(scores[c].values()) for c in names) for v in vertices}
    ranking = sorted(vertices, key=lambda v: (score[v], v))
    return score, ranking


class Failures:
    """Largest-component sizes after vertex deletions, for a fixed set of trials.
    Each vertex fails with probability p, and the vertices in `attacked` always fail."""

    def __init__(self, G, trials, p, rng, attacked=()):
        self.n = G.number_of_nodes()
        self.alive = rng.random((trials, self.n)) >= p
        if len(attacked):
            self.alive[:, list(attacked)] = False
        self.base = list(G.edges())

    def components(self, extra, t):
        edges = np.array(self.base + list(extra))
        keep = self.alive[t][edges[:, 0]] & self.alive[t][edges[:, 1]]
        e = edges[keep]
        A = csr_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(self.n, self.n))
        _, labels = connected_components(A, directed=False)
        labels = np.where(self.alive[t], labels, -1)
        sizes = np.bincount(labels[labels >= 0])
        return labels, sizes

    def largest(self, extra):
        return np.array([self.components(extra, t)[1].max() for t in range(len(self.alive))])


def greedy_design(G, candidates, k, failures):
    """Add k candidate edges one at a time. Each step adds the edge with the largest
    estimated improvement in the mean largest-component size, given the edges already added."""
    cand = np.array(candidates)
    chosen = []
    available = np.ones(len(cand), dtype=bool)
    for _ in range(k):
        gain = np.zeros(len(cand))
        for t in range(len(failures.alive)):
            labels, sizes = failures.components(chosen, t)
            L = sizes.max()
            lu, lv = labels[cand[:, 0]], labels[cand[:, 1]]
            ok = (lu >= 0) & (lv >= 0) & (lu != lv)
            merged = np.where(ok, sizes[np.maximum(lu, 0)] + sizes[np.maximum(lv, 0)], 0)
            gain += np.maximum(merged, L) - L
        gain[~available] = -1
        i = int(np.argmax(gain))
        available[i] = False
        chosen.append(tuple(cand[i]))
    return chosen



# ---------------------------------------------------------------------------
# Complete these functions.
# ---------------------------------------------------------------------------
def centrality_scores(G):
    # Your code here
    return scores


def hub_candidates(G, ranking, count, rng):
    # Your code here
    return sorted(pool)


def bridge_candidates(G, communities, ranking, attacked, count, rng):
    # Your code here
    return sorted(pool)


# ---------------------------------------------------------------------------
# Experiment
# ---------------------------------------------------------------------------
def random_edges(G, count, rng):
    n, pool = G.number_of_nodes(), set()
    while len(pool) < count:
        u, v = map(int, rng.integers(n, size=2))
        if u != v and not G.has_edge(u, v):
            pool.add(edge(u, v))
    return sorted(pool)


def main():
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    G = load_graph()
    n = G.number_of_nodes()
    scores = centrality_scores(G)
    score, ranking = rank_vertices(scores)
    communities = nx.community.louvain_communities(G, seed=SEED)
    print(f"vertices {n}, edges {G.number_of_edges()}, communities {len(communities)}, "
          f"modularity {nx.community.modularity(G, communities):.4f}")

    by_degree = sorted(G, key=lambda v: (-G.degree(v), v))
    attacked = by_degree[:int(0.01 * n)]          # the 1% of vertices of highest degree
    models = {"random": dict(p=0.2, attacked=()),
              "attack": dict(p=0.1, attacked=attacked)}

    rng = np.random.default_rng(SEED)
    candidates = {"leaf-to-hub": hub_candidates(G, ranking, N_CANDIDATES, rng),
                  "bridges": bridge_candidates(G, communities, ranking, set(attacked), N_CANDIDATES, rng)}

    designs = {}
    for model, m in models.items():
        failures = Failures(G, GREEDY_TRIALS, m["p"], np.random.default_rng(SEED + 1), m["attacked"])
        for name, cands in candidates.items():
            designs[f"{name}, designed for {model}"] = greedy_design(G, cands, N_SELECT, failures)
    designs["random edges"] = random_edges(G, N_SELECT, np.random.default_rng(SEED + 2))

    for model, m in models.items():
        trials = Failures(G, EVAL_TRIALS, m["p"], np.random.default_rng(SEED + 3), m["attacked"])
        base = trials.largest([])
        print(f"\nevaluated under {model}: original mean largest component {base.mean():.2f}")
        for name, added in designs.items():
            d = trials.largest(added) - base
            print(f"  {name:<32} improvement {d.mean():8.2f}   SE {d.std(ddof=1) / np.sqrt(len(d)):.2f}")


if __name__ == "__main__":
    main()
