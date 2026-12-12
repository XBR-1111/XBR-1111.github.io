+++
title = '为什么开始写'
date = 2026-10-24T17:30:00+08:00
draft = false
description = '我想把机器人采集和训练中那些容易被一句话带过的细节写清楚。'
+++

写采集笔记时，我想弄明白这样一个问题。头戴相机和两只手上的相机都是 30 FPS，时间也校过了，为什么同一次抓取，一张图里夹爪还张着，另一张里已经合上了？

如果笔记里只留一句「把时间戳对齐」，下次打开它，我还是不知道该查哪个时间。相机开始曝光的时刻、电脑收到画面的时刻、模型决定抬手的时刻，可能相差好几帧。

这就是我想公开写这些笔记的原因。把问题讲给另一个人听，我得把用过的字段、算过的数字和没验证的猜想分开。读者换一台相机、换一个动作频率，也能判断哪些结论还成立。

## 从你手头的问题开始

| 你正在检查什么 | 可以直接试的实验 |
|---|---|
| 采集效率 | [把每轮恢复时间改成 4 秒](/posts/robot-data-collection-reset/#experiment) |
| 相机画面 | [换快门](/posts/robot-video-flicker/#experiment) · [换决策时刻](/posts/robot-data-timestamp-sync/#experiment) |
| 空间位置 | [移动相机](/posts/aruco-pnp-camera-world-pose/#experiment) · [转动夹爪](/posts/robot-rotation-representations/#experiment) |
| 训练样本 | [对照动作字段](/posts/robot-data-three-formats/#experiment) · [移动预测窗口](/posts/robot-wait-ten-seconds/#experiment) |

## 按任务读下去

**刚准备采第一批示教。** 先看[每条都要回到 Home Pose 吗？](/posts/robot-data-collection-reset/)，分清机器人复位和数据分段。遇到画面明暗交替，再判断[哪些片段值得重采](/posts/robot-video-flicker/)。

**拍到了抓取，却说不准发生在何时、何地。** 从[三台相机配帧](/posts/robot-data-timestamp-sync/)开始，把传输耗时改成零。接着用[桌上的一张标记](/posts/aruco-pnp-camera-world-pose/)算相机位置，再看[夹爪转了 2°，标签怎么会跳 358°](/posts/robot-rotation-representations/)。

**正把示教送进训练。** 拿 [LIBERO 和 ALOHA 的第一条动作](/posts/robot-data-three-formats/)对照，看看第一个数字分别控制什么。清洗静止片段之前，想想[机器人压住零件的十秒钟该不该删](/posts/robot-wait-ten-seconds/)。

这里也会保留量化投资和认知科学的笔记。无论写哪个话题，我希望过一段时间再读，自己还能沿着记录把结果算出来。
