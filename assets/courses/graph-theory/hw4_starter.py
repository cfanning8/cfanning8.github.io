import matplotlib.pyplot as plt
import numpy as np
import scipy.sparse as sp
import torch
import torch.nn.functional as F
from sklearn.metrics import roc_auc_score
from torch_geometric.datasets import Planetoid
from torch_geometric.transforms import RandomLinkSplit

data = Planetoid("data", "Cora")[0]
train, val, test = RandomLinkSplit(is_undirected=True,
                                   add_negative_train_samples=False)(data)
n = data.num_nodes
u, v = train.edge_index.numpy()
A = sp.csr_array((np.ones(len(u)), (u, v)), shape=(n, n))


def propagation_matrix(A):
    # Your code from Problem 9
    return P


def common_neighbors(A, pairs):
    # Your code here
    return scores


class Encoder(torch.nn.Module):
    def __init__(self, d=64):
        super().__init__()
        self.X = torch.nn.Parameter(torch.randn(n, d))
        self.lin1 = torch.nn.Linear(d, d)
        self.lin2 = torch.nn.Linear(d, d)

    def forward(self, P):
        # Your code here
        return Z


def to_torch(P):
    P = sp.coo_array(P)
    return torch.sparse_coo_tensor(np.vstack([P.row, P.col]), P.data, P.shape,
                                   dtype=torch.float32)


def score(Z, pairs):
    return (Z[pairs[0]] * Z[pairs[1]]).sum(dim=1)


def auc(Z, split):
    return roc_auc_score(split.edge_label, score(Z, split.edge_label_index).detach())


def train_model(P, epochs=200):
    model = Encoder()
    optimizer = torch.optim.Adam(model.parameters(), lr=0.01)
    pos = train.edge_label_index
    labels = torch.cat([torch.ones(pos.shape[1]), torch.zeros(pos.shape[1])])
    val_auc = []
    for _ in range(epochs):
        neg = torch.randint(0, n, pos.shape)
        Z = model(P)
        val_auc.append(auc(Z, val))
        loss = F.binary_cross_entropy_with_logits(
            torch.cat([score(Z, pos), score(Z, neg)]), labels)
        optimizer.zero_grad()
        loss.backward()
        optimizer.step()
    return model, val_auc
