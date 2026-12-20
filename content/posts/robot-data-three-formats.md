+++
title = '同样是 LeRobot 格式，为什么两个机器人数据集不能直接一起训练？'
date = 2026-11-01T13:30:00+08:00
draft = false
tags = ['embodied-intelligence', 'data-quality', 'lerobot']
description = '用 LIBERO 和 ALOHA 的实际样本，检查数据存储、分发版本和训练动作定义，再做一次带掩码的批处理。'
+++

把 LIBERO 的 7 维动作补成 14 维，就能和 ALOHA 一起训练吗？

**可以拼成一个数组，但直接逐列计算误差会把不同的命令混在一起。** 看看它们的第一个数。LIBERO 的 `0.01607` 控制机械臂末端平移，ALOHA 的 `−0.01381` 对应左臂腰部关节。两个数字都很小，控制的部位却不同。

[切换数据集，逐项对照](#experiment) · [用 Python 拼出第一个批次](#先让它们进入同一个批次)

我会先决定模型要共享哪一部分。如果只共享视觉特征，可以让两套控制器各自保留输出层。如果想共用动作输出，还得把两份记录换算到同一个控制接口。

## 把两条真实动作放在一起

我取了两个公开数据集训练集里 `index = 0` 的记录。以下都是 v3.0，动作数值四舍五入到小数点后五位。

| 要核对的字段 | LIBERO | ALOHA Sim Transfer Cube Human |
|---|---|---|
| `observation.state` | 8 维 | 14 维 |
| `action` | 7 维 | 14 维 |
| `action[0]` | 末端平移的第一个控制分量 | `left_waist` |
| `action[6]` | 夹爪命令 | `left_gripper` |
| `action[7:14]` | 无 | 右臂六个关节和右夹爪 |
| 数据帧率 | 10 Hz | 50 Hz |

```text
LIBERO  [ 0.01607,  0,        0,        0,        0,        0,       -1]
ALOHA   [-0.01381, -0.92959,  1.17963, -0.00307, -0.32981, -0.00153, 0.16368,
          0.01074, -0.92959,  1.20264, -0.00153, -0.31907,  0.01534, 0.18998]
```

LIBERO 的 [info.json](https://huggingface.co/datasets/lerobot/libero/blob/main/meta/info.json) 只给整组动作起了一个名字 `actions`。[环境接口](https://huggingface.co/docs/lerobot/en/libero#policy-inputs-and-outputs) 才说明前六维是末端增量，末维控制夹爪。这里的 0.01607 是控制输入，不能直接读成移动了 16.07 mm。ALOHA 的 [info.json](https://huggingface.co/datasets/lerobot/aloha_sim_transfer_cube_human/blob/main/meta/info.json) 逐项列出了电机名，仍需另查控制代码才能解释单位和量程。

原始样本可在 [LIBERO](https://datasets-server.huggingface.co/first-rows?dataset=lerobot%2Flibero&config=default&split=train) 和 [ALOHA](https://datasets-server.huggingface.co/first-rows?dataset=lerobot%2Faloha_sim_transfer_cube_human&config=default&split=train) 的返回结果中查找 `rows[0].row.action`。下面还加入了 [PushT 的字段](https://huggingface.co/datasets/lerobot/pusht/blob/main/meta/info.json) 和[首行样本](https://datasets-server.huggingface.co/first-rows?dataset=lerobot%2Fpusht&config=default&split=train)。试着把右侧换成 PushT，看看相同的帧率能消除哪些差别。

{{< lab "formats" "对照两份数据的字段" "把 B 换成 PushT。两边都是 10 Hz，动作能逐列比较吗？" >}}

## 我把数据接入分成三步

**查存储。** 给定一条示教，先找到它在表格和视频中的位置。LeRobot v3 可以把多条示教写进共享的 Parquet 表格分片和 MP4 视频分片。按文件名一一配对，可能把不同示教拼到一起。

| v3 路径 | 用来回答什么问题 |
|---|---|
| `meta/info.json` | 有哪些字段、什么形状、帧率是多少、按什么路径找文件？ |
| `meta/episodes/` | 每条示教有多少帧，在共享文件中的哪一段？ |
| `meta/stats.json` | 各字段的全局统计量是多少？ |
| `meta/tasks.parquet` | 任务编号对应哪句话？ |

这些路径对应 [LeRobotDataset v3 的目录约定](https://huggingface.co/docs/lerobot/lerobot-dataset-v3)。读取旧版数据时，先看 `codebase_version` 再选加载方式。

**查分发版本。** 同一个仓库的主分支会更新。记录仓库名、提交号、下载的分片清单和使用的加载器版本。抽一条示教，核对表格帧数、视频时间范围和任务编号。上面的公开链接指向当前主分支，复现实验时应固定所用版本。

**查训练输入。** 同样取未来 10 步，按连续等间隔采样、从下一步算起，LIBERO 覆盖 1 秒，ALOHA 只覆盖 0.2 秒。模型要预测固定时长，就要决定如何重采样。关节目标可以按轨迹假设插值，夹爪开关要保留切换事件，旋转增量还要按参考系依次合成。

## 先让它们进入同一个批次

假设只想共享视觉编码器，两个控制器各用一个输出层。可以保留两套原始动作，给批次附上数据来源，再用布尔数组标记哪些位置有真实标签。把上表对应的两个动作分别记作 `libero` 和 `aloha`。

```python
import numpy as np

def pack(libero, aloha):
    samples = [("libero", libero, 7), ("aloha", aloha, 14)]
    target = np.zeros((2, 14), dtype=np.float32)
    valid = np.zeros_like(target, dtype=bool)
    for i, (source, values, size) in enumerate(samples):
        if np.shape(values) != (size,) or not np.isfinite(values).all():
            raise ValueError(source)
        target[i, :size] = values
        valid[i, :size] = True
    return [s[0] for s in samples], target, valid

# 从数据集取原始精度的值，避免用表格中舍入后的数字训练。
def first_action(repo):
    import json
    from urllib.request import urlopen
    url = ("https://datasets-server.huggingface.co/first-rows"
           f"?dataset=lerobot%2F{repo}&config=default&split=train")
    with urlopen(url, timeout=30) as response:
        row = json.load(response)["rows"][0]["row"]
    assert row["index"] == 0
    return row["action"]

sources, target, valid = pack(first_action("libero"),
                              first_action("aloha_sim_transfer_cube_human"))
print(target.shape, valid.sum(axis=1))  # (2, 14) [ 7 14]
```

读输出时，`(2, 14)` 表示两条样本各占 14 个位置。`[7, 14]` 表示第一条只有 7 个真实标签，第二条有 14 个。

第一行的有效标记是 `11111110000000`，第二行是 `11111111111111`。LIBERO 第 2 个数恰好为零，仍然参与训练。补出来的零不参与统计和损失计算。

例如模型把第一行前 7 维全预测对了，后 7 维却全输出 1。把补出来的零当成标签，14 维上的均方误差是 `7 / 14 = 0.5`。只计算有效位置，误差为 **0**。这就是掩码的作用。

训练时按来源选择输出层，分别归一化。先对每条样本的有效维度取平均，再对样本取平均，避免 14 维样本仅因维度多就获得双倍权重。

这个例子只处理动作。图像视角、状态向量和语言指令仍要分别核对。如果希望两种机器人共用末端动作输出层，还需要 ALOHA 的机械臂模型、基座和工具坐标系、关节目标与实测状态的时间关系。用正向运动学把关节目标算成末端目标，再与当前末端姿态比较，才能讨论它和 LIBERO 的增量能否对应。双臂动作还得保留左右之分。

{{< check "两份数据的动作都是 7 维，能省掉哪一步？" >}}
可以省掉把动作补到相同长度这一步。还要逐维核对含义。例如一份的前三维表示目标位置，另一份表示位移增量。即使都用米表示，也要先知道当前的位置和坐标系，才能相互换算。
{{< /check >}}

### 如果要共用一个动作空间

OpenWAM 的做法是先规定每一段数字的用途。下图里，左臂和右臂各占 34 维，每侧再分成末端位置与旋转 9 维、夹爪 1 维和灵巧手 24 维，另留 12 维。合计 80 维。图中的分配能告诉你左夹爪应该写在哪里。要把 ALOHA 的关节目标写进末端那 9 维，仍要完成上面的运动学计算。

[![OpenWAM 的 80 维动作空间。左右臂各 34 维，另预留 12 维。](/images/openwam-action-space.png)](/images/openwam-action-space.png)

[查看原图](/images/openwam-action-space.png)

图源为 [OpenWAM 论文中的 Action Space 子图](https://arxiv.org/abs/2609.07398)。本文的批处理示例使用分开的输出层，未复现论文训练流程。

## 开训前，先回放一次抓放

选一段能看清夹爪开合的轨迹，拿同一时刻的原始动作、转换后的标签和还原后的命令逐项比对。检查左手有没有变成右手、闭合有没有变成张开、动作是否跨过示教边界。无法还原的转换，先列出丢失的信息，再决定能否用于当前任务。

如果夹爪总是提前闭合，先查[图像与动作的时间关系](/posts/robot-data-timestamp-sync/)。如果转动方向不对，核对[旋转增量的参考系](/posts/robot-rotation-representations/#动作字段里先写清目标还是增量)。遇到整段静止时，先确认机器人是否在[等待工序完成](/posts/robot-wait-ten-seconds/)。
