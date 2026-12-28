"""机器人训练数据怎么选？合成示例，Python 3.8+，仅标准库。"""
from collections import Counter
from random import Random
from math import sqrt

def windows():
    bad, recovery = {4, 5}, {6, 7, 8}
    chunks = [set(range(j, j + 4)) for j in range(9)]
    whole = [c if not c & bad else set() for c in chunks]
    masked = [c - bad for c in chunks]
    for start, (raw, keep, mask) in enumerate(zip(chunks, whole, masked)):
        print(start, sorted(raw), "整块筛后", sorted(keep), "掩码后", sorted(mask))
    counts = [sum(len(c & recovery) for c in seq) for seq in (chunks, whole, masked)]
    assert counts == [12, 6, 12] and sum(not c for c in whole) == 5
    print("原始 / 整块 / 掩码 的纠偏监督次数", counts)

def sample():
    sizes = [6500, 2500, 700, 300]
    names = ["演示", "常规", "自主恢复", "人工纠偏"]
    draws = 10_000
    for label, weights in [("全库均匀", sizes), ("四组均衡", [1]*4),
                           ("平方根配比", list(map(sqrt, sizes))),
                           ("优先纠偏", [35, 15, 30, 20])]:
        rng = Random(2026)
        groups = rng.choices(range(4), weights=weights, k=draws)
        counts = Counter(groups)
        seen = {(g, rng.randrange(sizes[g])) for g in groups}
        print(label, "组名 期望抽数 模拟抽数 期望不同编号数 模拟不同编号数")
        for k, n in enumerate(sizes):
            p = weights[k] / sum(weights)
            coverage = n * (1 - (1-p/n)**draws)
            print(names[k], round(draws*p, 1), counts[k], round(coverage, 1),
                  sum(g == k for g, _ in seen))

if __name__ == "__main__":
    windows()
    sample()
