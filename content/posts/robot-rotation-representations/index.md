+++
title = '机器人动作里的旋转怎么表示？'
date = 2026-11-30T00:00:00+08:00
draft = false
tags = ['embodied-intelligence', 'robotics', 'rotation']
description = '用同一个夹爪姿态比较欧拉角、旋转矩阵、轴角与旋转向量、四元数和 6D，并说明如何读取数据和选择动作标签。'
+++

夹爪只转了 \(2^\circ\)，欧拉角标签却从 \(+179^\circ\) 跳到 \(-179^\circ\)。如果直接比较两个数字，差值是 \(358^\circ\)。

**预测绝对姿态，可以优先考虑 6D 或旋转矩阵。预测每一步的小幅转动，可以用旋转向量。** Schuck 等建议把单步转角限制在 \(\pi/2\) 弧度以下，也就是严格小于 \(90^\circ\)。若用欧拉角或单位四元数写绝对姿态标签，要分别处理角度折返和四元数符号切换。 [Zhou 等，第 4 节](https://arxiv.org/html/1812.07035#S4) · [Schuck 等，第 3.4 节](https://arxiv.org/html/2510.11103v3#S3.SS4)

下文用同一个夹爪姿态说明五种表示如何互转，再用 LIBERO 和手腕轨迹说明怎样读取旋转字段、核对四元数分量顺序，以及怎样生成绝对姿态或旋转增量标签。

- **第一次学旋转**，从[示例姿态](#示例姿态与坐标约定)开始。动一下夹爪，再看[矩阵的每一列](#旋转矩阵9d每列记录一根轴)怎样跟着变。
- **在读数据集**，先看 [LIBERO 的一帧](#libero-数据中的姿态和旋转增量)，再查[四元数顺序](#拿到四元数怎么判断分量顺序)和[视频叠轴](#用视频叠轴核对顺序)。
- **在选训练标签**，先确认[动作是目标还是增量](#动作字段里先写清目标还是增量)，再比较[训练表示](#旋转表示的训练对照)与[误差](#分量误差与姿态角误差)。

## 名词解释

| 名词或记号 | 含义 |
|---|---|
| 末端执行器（EEF） | 机械臂末端用来与物体交互的工具，例如夹爪。Open-HumanWAM 用手腕位姿作为人类数据中的 EEF 位姿。[Open-HumanWAM，第 2.3 节](https://arxiv.org/html/2611.06817v2#S2.SS3) |
| 姿态、位姿 | 本文用「姿态」表示朝向，用「位姿」表示位置加朝向。一份位姿用 \((\mathbf p,R)\) 表示时，\(\mathbf p\) 是位置，\(R\) 是朝向。[Modern Robotics，刚体运动](https://modernrobotics.northwestern.edu/nu-gm-book-resource/3-3-1-homogeneous-transformation-matrices/) |
| 参考坐标系、EEF 局部坐标系 | 参考坐标系决定用哪组坐标报告位姿，常见的是世界系、机器人基座系或第 \(t\) 帧相机系。EEF 局部坐标系跟着手腕或工具运动，它的原点和三根轴由数据或控制器定义。[Open-HumanWAM，第 2.3 节](https://arxiv.org/html/2611.06817v2#S2.SS3) |
| 三维特殊正交群 \(\mathrm{SO}(3)\) | 所有满足 \(R^{\mathsf T}R=I\)、\(\det R=+1\) 的 \(3\times3\) 实矩阵。前一式要求三列彼此垂直且各为单位长度，后一式保证右手性。\(I\) 是单位矩阵，\(R^{\mathsf T}\) 是转置。[Modern Robotics，旋转矩阵](https://modernrobotics.northwestern.edu/nu-gm-book-resource/3-2-1-rotation-matrices-part-1-of-2/) |
| 旋转矩阵（9D） | 如果 \(R_{AB}\) 把向量从坐标系 \(B\) 换算到 \(A\)，则 \(\mathbf v_A=R_{AB}\mathbf v_B\)。矩阵的三列依次是 \(B\) 的三根轴在 \(A\) 中的坐标。写成 \(R_{ij}\) 时，数字下标表示第 \(i\) 行、第 \(j\) 列，从 1 开始。例如 \(R_{31}\) 是第一列第三个元素。 |
| 欧拉角 | 用三个转角记录按指定轴顺序进行的转动。本文用滚转 \(\phi\)、俯仰 \(\theta\)、偏航 \(\psi\)，依次绕固定基座 X、Y、Z 轴转动，因此 \(R=R_z(\psi)R_y(\theta)R_x(\phi)\)。[SciPy，内禀与外禀旋转](https://docs.scipy.org/doc/scipy/reference/generated/scipy.spatial.transform.Rotation.from_euler.html) |
| 轴角、旋转向量 | 轴角是单位轴 \(\mathbf u\) 和转角 \(\alpha\) 这对数值。旋转向量把它们合成 \(\mathbf r=\alpha\mathbf u\)，其中 \(\alpha\) 用弧度。[Modern Robotics，旋转的指数坐标](https://modernrobotics.northwestern.edu/nu-gm-book-resource/3-2-3-exponential-coordinates-of-rotation-part-1-of-2/) |
| 单位四元数 | 按 \(wxyz\) 排列写作 \(q=(\cos(\alpha/2),\,\sin(\alpha/2)\mathbf u)\)。四个分量的平方和为 1。\(q\) 和 \(-q\) 对应同一个旋转，这叫双覆盖。[Solà，四元数与三维旋转](https://arxiv.org/abs/1711.02508) |
| 6D 表示 | 按本文的列约定，依次存旋转矩阵的前两列 \(\mathbf r_1,\mathbf r_2\)，共六个数。对于有效矩阵，第三列是 \(\mathbf r_1\times\mathbf r_2\)。[Zhou 等，6D 表示](https://arxiv.org/html/1812.07035#S4.SS2) |
| 指数映射、对数映射 | 本文写作 \(R=\operatorname{Exp}(\mathbf r)\) 和 \(\mathbf r=\operatorname{Log}(R)\)。前者将旋转向量转成矩阵，后者从矩阵求旋转向量。取最短转角时，半圈恰好有正反轴两种选择。[Modern Robotics，旋转的指数映射](https://modernrobotics.northwestern.edu/nu-gm-book-resource/3-2-3-exponential-coordinates-of-rotation-part-2-of-2/) |
| 万向锁 | 在本文的欧拉角约定下，俯仰到 \(\pm90^\circ\) 时，滚转与偏航的作用落在同一条轴线上，无法由姿态分别求出两个角。[Schuck 等，第 2.3 节](https://arxiv.org/html/2510.11103v3#S2.SS3) |
| 绝对姿态、旋转增量 | 绝对姿态给出 EEF 相对指定参考系的朝向。旋转增量描述从当前朝向到目标朝向的转动。增量可以写在当前 EEF 坐标系或固定基座系，执行时分别右乘或左乘。 [动作字段里的目标和增量](#动作字段里先写清目标还是增量) |
| 姿态角误差 | 从预测姿态到目标姿态的最短转角，范围为 \([0,\pi]\) 弧度。用预测矩阵与目标矩阵的相对旋转计算。[分量误差与姿态角误差](#分量误差与姿态角误差) |
| 双参数反正切 \(\operatorname{atan2}(y,x)\) | 从平面 \(+X\) 方向逆时针量到向量 \((x,y)\) 的有符号角度。参数顺序是 \(y\) 在前、\(x\) 在后。[附录中的分段公式](#atan2-的分段公式) |

## 示例姿态与坐标约定

以下各节用同一个夹爪姿态比较这些表示。开始时夹爪与基座三轴对齐，随后依次绕固定的基座 X、Y、Z 轴转 \(23^\circ\)、\(-31^\circ\)、\(47^\circ\)。判断正向时，把右手拇指指向旋转轴的正端，四指弯曲的方向就是正转方向。图中小写 x、y、z 是随夹爪转动的局部轴，大写 X、Y、Z 是固定的基座轴。全文采用列向量，\(R\mathbf v_{\mathrm{tool}}=\mathbf v_{\mathrm{base}}\) 表示把同一个向量的坐标从夹爪系换算到基座系。

图和例子用度数，带 \({}^\circ\) 标记。机器人软件通常按弧度传角度，例如 ROS 的单位规范指定弧度，SciPy 的 `Rotation.from_euler` 也默认用弧度，传度数时要设置 `degrees=True`。数据字段的单位以写入接口为准。本文代入三角函数前，把度数乘以 \(\pi/180\) 换成弧度。 [ROS REP 103](https://github.com/ros-infrastructure/rep/blob/master/rep-0103.rst#units) · [SciPy 欧拉角接口](https://docs.scipy.org/doc/scipy/reference/generated/scipy.spatial.transform.Rotation.from_euler.html)

{{< lab "rotation" "转动夹爪，比较同一姿态的五种写法" >}}

点 **179°** 和 **181°**，留意 Z 角折返时夹爪实际转了多少。再比较两组万向锁预设，虽然 X 和 Z 的输入都相差 30°，最终矩阵却相同。恢复示例后，把追加转动从基座 X 换成夹爪 x，观察夹爪指尖。

图中滑块给出追加转动前的固定轴欧拉角。矩阵把夹爪坐标换到基座系。四元数选标量非负的一支，旋转向量取不超过 π 的转角，两种写法在半圈附近都可能换号。切换观察方向只改变投影。

## 数据集的全局坐标系与 EEF 局部坐标系

读到一个手腕四元数时，先问它把**哪一个局部坐标系**转到**哪一个参考坐标系**。设 \(R_{GE}\) 把 EEF 局部系 \(E\) 映到参考系 \(G\)。把 EEF 的 \(+X\) 方向写成局部坐标 \((1,0,0)^{\mathsf T}\)，左乘 \(R_{GE}\)，就得到同一方向在参考系中的坐标。这个结果也是[旋转矩阵](#旋转矩阵9d每列记录一根轴)的第一列。若数据存的是反方向 \(R_{EG}\)，要先转置。分量顺序只决定四个数字怎么读。矩阵把哪个坐标系变换到哪个坐标系，要查字段定义。

- **全局或外部参考系 \(G\)。** 核对原点在哪、三根正轴各指向哪里，以及坐标系是否随时间变化。固定世界系、机器人基座系和头戴相机系都可用来报告位姿。相机跟着头转时，静止手腕在相机系里的坐标也会变化。
- **EEF 局部系 \(E\)。** 核对原点是手腕中心、工具中心点还是其他位置，再确认各正轴在工具或手上的方向。以手腕为例，沿手指的一根轴只能定出一个方向。还需要另一根轴才能确定手掌绕第一根轴转了多少。左右手的局部轴约定也要分别核对。

## 欧拉角：按约定顺序转三次

欧拉角用三个数记录三次转动。这里用 \(\phi\) 表示滚转（roll），\(\theta\) 表示俯仰（pitch），\(\psi\) 表示偏航（yaw）。按列向量约定，旋转矩阵写成

\[
R=R_z(\psi)R_y(\theta)R_x(\phi).
\]

从右往左作用，依次绕**起始时的基座 X、Y、Z 轴**转动。这套基座轴从头到尾固定，后两步仍绕原来的 Y、Z 轴。图中小写的 x、y、z 是夹爪自身的轴，会随夹爪一起转。本例按滚转、俯仰、偏航排列是 \((23^\circ,-31^\circ,47^\circ)\)。

[![欧拉角的固定轴旋转顺序。从三轴对齐开始，绕基座 X 转 23°，绕基座 Y 转 −31°，再绕基座 Z 转 47°。](euler.svg)](euler.svg)

比如绕 X 转完时，夹爪的 x 轴还沿着基座 +X，y、z 轴已经转开。接下来绕的是基座 Y 轴。换一个乘法顺序，相同的三个数字通常会得到另一个姿态。读数据时，要同时知道轴顺序、固定轴还是随夹爪转动的轴，以及角度单位。

### 万向锁：滚转与偏航失去独立性

**万向锁**（gimbal lock）得名于机械万向架。平台装在三个依次相连的转环上，本来有三个方向可调。中间的环转到 \(90^\circ\) 时，内外两个环的轴线重合，只能沿同一条轴线调整。阿波罗飞船的惯性导航平台采用过这种结构，飞行时需要避开会使万向架锁住的姿态。 [NASA 阿波罗 11 号飞行记录及万向架说明](https://history.nasa.gov/wp-content/uploads/static/history/alsj/a11/a11.postland.html)

用欧拉角表示机械臂末端执行器的姿态时，也会遇到万向锁。图中两组都绕基座 Y 转 \(90^\circ\) 后，末端执行器的 x 轴都指向基座 \(-Z\)。下方那组第一步多做的 \(30^\circ\) 滚转，此时相当于绕基座 \(+Z\) 转了 \(-30^\circ\)。最后再绕基座 \(+Z\) 正转 \(30^\circ\)，正好抵消，终点就和上方那组一样。

[![从基座 +X、+Z 一侧斜看两条万向锁路径。下方第一步绕 X 正转 30°，在图上看是逆时针。最后一步绕基座 Z 正转 30°，夹爪 x 轴仍指向基座 −Z，夹爪 y、z 轴转到与上方相同的方向。](euler-gimbal-lock.svg)](euler-gimbal-lock.svg)

最后一步的转轴是图中灰色的**基座 Z**。红色的夹爪 x 轴此时与它在同一条线上、指向相反，所以方向保持原样。绿色的**夹爪 z** 指向别处，会跟着转动。

因此 \((0^\circ,90^\circ,0^\circ)\) 和 \((30^\circ,90^\circ,30^\circ)\) 给出同一个姿态。俯仰固定为 \(+90^\circ\) 时，姿态只由 \(\psi-\phi\) 决定，滚转和偏航同时加同一个量，姿态保持不变。俯仰固定为 \(-90^\circ\) 时，姿态只由 \(\psi+\phi\) 决定，给滚转加多少、就从偏航减多少，姿态也保持不变。 [Schuck 等，ICLR 2026，第 2 节](https://arxiv.org/html/2510.11103v3#S2)

### 一个姿态可以有几组欧拉角？

旋转一整圈会回到原来的姿态。所以滚转、俯仰、偏航中的任何一个角加上 \(360^\circ\)，最终姿态都一样。不妨先把三个角都折回 \([-180^\circ,180^\circ)\)。这样每个角只取一圈，两个等价的端点只保留 \(-180^\circ\)。

对本文的固定轴 X–Y–Z 顺序，若姿态处于非万向锁位置，三个角都折回 \([-180^\circ,180^\circ)\) 后仍恰好有两组解。俯仰角为 \(\pm90^\circ\) 时发生万向锁，同一个姿态有无穷多组欧拉角。

对于有两组解的姿态，给定其中一组，把滚转和偏航各加 \(180^\circ\)，把俯仰换成 \(180^\circ-\theta\)，再把三个角折回刚才的范围，就得到另一组。

把本例的 \((23^\circ,-31^\circ,47^\circ)\) 代入，得到 \((203^\circ,211^\circ,227^\circ)\)。这三个角都超过 \(180^\circ\)，各减去 \(360^\circ\) 后，得到 \((-157^\circ,-149^\circ,-133^\circ)\)。下图画出了两组角度分别怎么转，以及最后为什么会得到同一个姿态。

[![两组欧拉角从相同姿态出发，依次绕固定的基座 X、Y、Z 轴转动。前两步的夹爪姿态不同，第三步转完后三根夹爪轴重合。](euler-equivalent.svg)](euler-equivalent.svg)

通常把滚转和偏航限定在 \([-180^\circ,180^\circ)\)，再把俯仰范围缩到 \([-90^\circ,90^\circ]\)。这样，普通姿态的两组解中只有一组落在范围内。本例保留俯仰为 \(-31^\circ\) 的那组。两个端点仍有万向锁。 [SciPy 的欧拉角取值约定](https://docs.scipy.org/doc/scipy/reference/generated/scipy.spatial.transform.Rotation.as_euler.html) · [Schuck 等，第 2.3 节](https://arxiv.org/html/2510.11103v3#S2.SS3)

## 旋转矩阵（9D）：每列记录一根轴

矩阵直接记录夹爪的三根轴在基座坐标系里指向哪儿。第一列是夹爪 x 轴，第二列是 y 轴，第三列是 z 轴。本例的矩阵由前面约定的三个旋转矩阵相乘得到。

[![旋转矩阵按列读取。第一列约为 (0.5846, 0.6269, 0.5150)，对应夹爪 x 轴在基座 X、Y、Z 方向上的分量。](matrix.svg)](matrix.svg)

\[
R\approx
\begin{bmatrix}
0.5846 & -0.8105 & -0.0376\\
0.6269 &  0.4806 & -0.6132\\
0.5150 &  0.3349 &  0.7890
\end{bmatrix}.
\]

一个方向在夹爪坐标里是 \((1,0,0)^{\mathsf T}\)，用矩阵左乘就取出第一列 \((0.5846,0.6269,0.5150)^{\mathsf T}\)。这根轴在基座 X、Y、Z 方向上都有正分量。

### 旋转矩阵是正交矩阵

旋转保持向量的长度和夹角。记矩阵三列为 \(\mathbf r_1,\mathbf r_2,\mathbf r_3\)，每列长度为 1，任意两列的点积为 0。这就是矩阵的**正交性**。

\[
R^{\mathsf T}R=I.
\]

\[
R^{-1}=R^{\mathsf T}.
\]

此外，旋转后的三根轴仍组成右手坐标系，所以

\[
\det R=+1.
\]

\[
\mathbf r_3=\mathbf r_1\times\mathbf r_2.
\]

镜像也能保持长度和夹角，但行列式为 \(-1\)。\(\det R=+1\) 排除了镜像。转置等于逆矩阵，坐标转换可以用同一份矩阵来回算。\(R\) 把夹爪坐标变换到基座坐标，\(R^{\mathsf T}\) 把基座坐标变回夹爪坐标。同一姿态对应唯一的旋转矩阵，里面的 9 个数只有 3 个自由度。 [Schuck 等，第 2.1 节](https://arxiv.org/html/2510.11103v3#S2.SS1)

如果网络直接输出 9 个数，把它们排成 \(3\times3\) 矩阵 \(M\)，再做奇异值分解 \(M=U\Sigma V^{\mathsf T}\)，其中奇异值按从大到小排列。下式给出一个使 \(\sum_{i,j}(M_{ij}-R_{ij})^2\) 最小的有效旋转。 \(\operatorname{diag}\) 用括号里的三个数构造对角矩阵，最后一个对角元素负责保证 \(\det R=+1\)。 [Schuck 等，第 2.4 节](https://arxiv.org/html/2510.11103v3#S2.SS4)

\[
R=U\,\operatorname{diag}\bigl(1,1,\det(UV^{\mathsf T})\bigr)V^{\mathsf T}.
\]

## 轴角与旋转向量

旋转矩阵记录了夹爪转完后的三根轴。同一个旋转也可以用一根轴和一个转角表示。轴角（axis–angle）分开记录单位轴 \(\mathbf u\) 和转角 \(\alpha\)。本例的轴是 \(\mathbf u\approx(0.5243,-0.3056,0.7948)^{\mathsf T}\)，绕它正转 **64.72°**。轴在基座 X、Z 方向有正分量，Y 分量为负。单位轴的方向占两个自由度，加上转角一共三个。

这里**取最短转角**，把范围定在 \([0,\pi]\)，也就是 \(0^\circ\) 到 \(180^\circ\)。当 \(0<\alpha<\pi\) 时，单位轴的方向和转角都唯一。转角恰好为 \(\pi\) 时，轴线唯一，但沿 \(\mathbf u\) 或 \(-\mathbf u\) 转半圈都一样。转角为零时，绕任何轴转零度都保持原姿态。 [Modern Robotics，轴角与旋转矩阵](https://modernrobotics.northwestern.edu/nu-gm-book-resource/3-2-3-exponential-coordinates-of-rotation-part-2-of-2/)

[![从旋转轴方向看，夹爪的 x 轴投影从起点转了 64.72°。图右给出了单位旋转轴和三维旋转向量。](axis-angle.svg)](axis-angle.svg)

图上的轴和角度是从前面的欧拉角换算来的。先把绕基座 X、Y、Z 的三次转动写成矩阵，按前面的约定相乘。

\[
R=R_z(47^\circ)R_y(-31^\circ)R_x(23^\circ).
\]

这是同一个姿态的矩阵写法。有了这个 \(R\)，就可以用[矩阵求轴角公式](#轴角旋转向量和旋转矩阵)算出图上的 \(\mathbf u\) 和 \(\alpha\)。算出的轴也能直接核对，沿轴的方向转动前后保持原样，因此 \(R\mathbf u=\mathbf u\)。

**旋转向量**（rotation vector）只存轴和角度的乘积 \(\mathbf r=\alpha\mathbf u\)。把转角换成弧度，约为 \(1.13\) 弧度。用未舍入的角度乘单位轴，就得到 \(\mathbf r\approx(0.5922,-0.3452,0.8978)^{\mathsf T}\)。方向是旋转轴，长度是转角。

沿同一根轴每多转一整圈，姿态就回到原处，所以 \(\alpha\mathbf u\) 和 \((\alpha+2\pi)\mathbf u\) 解码后相同。从矩阵反求旋转向量时，对数映射 \(\operatorname{Log}(R)\) 通常取最短转角。穿过 \(180^\circ\) 时，选出的轴方向可能从正轴切到负轴。 [Modern Robotics，旋转的指数坐标](https://modernrobotics.northwestern.edu/nu-gm-book-resource/3-2-3-exponential-coordinates-of-rotation-part-1-of-2/) · [Schuck 等，第 2.1、2.3 节](https://arxiv.org/html/2510.11103v3#S2)

### 旋转向量怎么算成旋转矩阵？

这个运算叫**指数映射**，记作 \(R=\operatorname{Exp}(\mathbf r)\)。拿到旋转向量后，先取长度 \(\alpha=\lVert\mathbf r\rVert\)，再用 \(\mathbf u=\mathbf r/\alpha\) 取出单位轴。若 \(\mathbf r=\mathbf 0\)，表示不转，直接得到单位矩阵 \(I\)。

先用点积 \(\mathbf u^{\mathsf T}\mathbf v\) 求 \(\mathbf v\) 在单位轴 \(\mathbf u\) 上的投影长度，带正负号。

\[
\mathbf v_\parallel=(\mathbf u^{\mathsf T}\mathbf v)\mathbf u,
\qquad
\mathbf v_\perp=\mathbf v-\mathbf v_\parallel.
\]

沿轴的分量 \(\mathbf v_\parallel\) 保持原样。垂直分量在平面内转动，可以用两个互相垂直的向量展开。第一个是 \(\mathbf v_\perp\)，第二个是把它绕 \(\mathbf u\) 正转 \(90^\circ\) 后得到的 \(\mathbf u\times\mathbf v_\perp\)。因为 \(\mathbf u\) 是单位向量，且与 \(\mathbf v_\perp\) 垂直，两个向量等长。

[![Rodrigues 公式的几何分解。左图把向量拆成沿轴与垂直于轴的分量。右图从旋转轴正端看垂直平面，转后的垂直分量在原方向和叉积方向上的投影分别按余弦和正弦缩放。](rodrigues-components.svg)](rodrigues-components.svg)

因为 \(\mathbf u\times\mathbf v_\parallel=\mathbf 0\)，叉积可以直接用整个 \(\mathbf v\) 来算。右图的两个投影，加上保留的沿轴分量，就得到转后的向量。

\[
R\mathbf v=\mathbf v_\parallel+\cos\alpha\,\mathbf v_\perp
   +\sin\alpha\,(\mathbf u\times\mathbf v).
\]

要把这个算式写成矩阵形式，就把「固定 \(\mathbf u\) 与输入 \(\mathbf v\) 做叉积」记成 \(K\mathbf v\)。先展开叉积的三个分量。

\[
\mathbf u\times\mathbf v=
\begin{bmatrix}
u_y v_z-u_z v_y\\
u_z v_x-u_x v_z\\
u_x v_y-u_y v_x
\end{bmatrix}.
\]

矩阵 \(K\) 的每一行，就是对应分量里 \(v_x,v_y,v_z\) 的系数。比如第一项是 \(0v_x-u_zv_y+u_yv_z\)，所以第一行是 \((0,-u_z,u_y)\)。同样读出后两行，得到

\[
K=[\mathbf u]_\times=
\begin{bmatrix}
0&-u_z&u_y\\
u_z&0&-u_x\\
-u_y&u_x&0
\end{bmatrix}.
\]

乘一次 \(K\)，垂直分量转 \(90^\circ\)。乘两次 \(K\)，它转了 \(180^\circ\)，所以 \(K^2\mathbf v=-\mathbf v_\perp\)。把原来的向量加上两项修正，即 \(\sin\alpha\,K\mathbf v\) 和 \((1-\cos\alpha)K^2\mathbf v\)，就是 **Rodrigues 公式**。 [Modern Robotics，旋转的指数映射](https://modernrobotics.northwestern.edu/nu-gm-book-resource/3-2-3-exponential-coordinates-of-rotation-part-2-of-2/)

\[
R=I+\sin\alpha\,K+(1-\cos\alpha)K^2.
\]

代入本例未舍入的旋转向量，算得 \(\alpha\approx 1.13\) 弧度和前面那根单位轴。用算出的 \(R\) 乘起始的 X 轴 \(\mathbf e_x=(1,0,0)^{\mathsf T}\)，就得到转完后夹爪 x 轴的方向。

\[
R\mathbf e_x\approx(0.5846,\,0.6269,\,0.5150)^{\mathsf T}.
\]

对起始的 Y、Z 轴做同样的计算，就得到矩阵的第二、第三列。三列合起来，和把欧拉角对应的三次转动矩阵相乘得到的 \(R\) 一样。

### LIBERO 数据中的姿态和旋转增量

公开仿真示教数据集 `lerobot/libero` 用三维旋转向量记录末端姿态。`observation.state` 的 8 个数依次是末端位置（3 个）、旋转向量（3 个）、夹爪关节位置（2 个）。光看维度，欧拉角和旋转向量都是三个数。字段文档把这三项标为轴角，LIBERO 示教重生成代码则调用 `quat2axisangle`，把仿真器的末端四元数转换成 \(\alpha\mathbf u\)。因此，这三项合起来表示绕一根轴转一次。 [LeRobot 的 LIBERO 字段说明](https://huggingface.co/docs/lerobot/en/libero#policy-inputs-and-outputs) · [示教重生成代码](https://github.com/openvla/openvla/blob/main/experiments/robot/libero/regenerate_libero_dataset.py#L145-L153)

下面是训练集第 0 段示教的第 20 帧，数值保留 4 位小数。 [该帧的公开数据](https://datasets-server.huggingface.co/rows?dataset=lerobot%2Flibero&config=default&split=train&offset=20&length=1)

```text
observation.state = [-0.0574, -0.0877,  0.6555,  3.1881, 0.0100, -0.0948,  0.0395, -0.0396]
action            = [ 0.0000, -0.5277, -0.1795,  0.0289, 0.0000,  0.0268, -1.0000]
```

`observation.state[3:6]` 取出第 4 到第 6 个元素，约为 \((3.1881,0.0100,-0.0948)^{\mathsf T}\)。用数据中的未舍入分量计算，向量的欧氏长度约为 **3.1895 弧度（182.74°）**。用向量除以这个长度，得到单位轴 \((0.9996,0.0031,-0.0297)^{\mathsf T}\)。绕反向轴转 \(360^\circ-182.74^\circ=177.26^\circ\) 也会到同一姿态。这一帧保存的是超过 \(180^\circ\) 的编码。

相对控制模式下，`action[3:6]` 给出的是**相对于执行指令时末端当前姿态的旋转增量**。以 LIBERO 默认加载的 robosuite 1.4.0 `OSC_POSE` 为例，控制器先把每个旋转分量裁剪到 \([-1,1]\)，再线性映射到 \([-0.5,0.5]\)。这帧的旋转命令缩放后约为 \(\Delta\mathbf r=(0.01446,0,0.01339)^{\mathsf T}\) 弧度，长度约为 \(0.01971\) 弧度，也就是 \(1.13^\circ\)。 [LIBERO 环境的控制器配置](https://github.com/Lifelong-Robot-Learning/LIBERO/blob/master/libero/libero/envs/env_wrapper.py#L12-L55) · [robosuite 版本](https://github.com/Lifelong-Robot-Learning/LIBERO/blob/master/requirements.txt#L10) · [OSC_POSE 缩放范围](https://github.com/ARISE-Initiative/robosuite/blob/v1.4.0/robosuite/controllers/config/osc_pose.json#L1-L14)

LIBERO 的这套控制器在仿真的固定世界坐标系中表达增量。控制器把非零增量转成矩阵 \(\Delta R=\operatorname{Exp}(\Delta\mathbf r)\)，再左乘当前姿态 \(R_{\mathrm{cur}}\)。

\[
R_{\mathrm{goal}}=\Delta R\,R_{\mathrm{cur}}.
\]

如果手上有当前姿态和命令目标，也可以倒过来，先用矩阵乘法求出相对旋转，再用对数映射取旋转向量。

\[
\Delta\mathbf r=\operatorname{Log}\!\left(R_{\mathrm{goal}}R_{\mathrm{cur}}^{\mathsf T}\right).
\]

`action` 记录控制命令。若把公式中的目标矩阵换成下一帧观测矩阵，求得的是两帧之间实际发生的净旋转。控制器可能尚未达到命令目标，所以两者可能不同。相对旋转的运算是矩阵相乘，两个绝对旋转向量逐分量相减一般给不出同样的结果。 [OSC_POSE 读取当前姿态并更新目标](https://github.com/ARISE-Initiative/robosuite/blob/v1.4.0/robosuite/controllers/osc.py#L203-L232) · [增量矩阵的乘法顺序](https://github.com/ARISE-Initiative/robosuite/blob/v1.4.0/robosuite/utils/control_utils.py#L133-L158)

## 单位四元数

轴角分开记录单位轴 \(\mathbf u\) 和转角 \(\alpha\)。单位四元数把同一个旋转写成 \(q=(w,\mathbf b)\)，其中 \(w\) 是标量，\(\mathbf b=(x,y,z)^{\mathsf T}\) 是向量。「单位」指 \(w^2+x^2+y^2+z^2=1\)。把转角减半后，用半角的余弦作 \(w\)，用半角的正弦乘单位轴得到 \(\mathbf b\)。

\[
q=\left(\cos\frac{\alpha}{2},\
  \mathbf u\sin\frac{\alpha}{2}\right).
\]

本文按 \((w,x,y,z)\) 排列。也有接口把标量 \(w\) 放在末尾。

### 半角的来源

四元数对向量施加旋转时，要做一次左乘和一次右乘。推导半角会用到标量部分为零的四元数。

设 \(\mathbf a=(a_x,a_y,a_z)^{\mathsf T}\)、\(\mathbf b=(b_x,b_y,b_z)^{\mathsf T}\) 是两个三维向量。给每个向量加上一个标量 \(0\)，就得到四元数 \((0,\mathbf a)\) 和 \((0,\mathbf b)\)。例如 \((0,\mathbf a)=a_x\mathbf i+a_y\mathbf j+a_z\mathbf k\)，其中 \(\mathbf i,\mathbf j,\mathbf k\) 是四元数的三个虚基。

按分配律展开时，\(\mathbf i^2=\mathbf j^2=\mathbf k^2=-1\)，所以相同基相乘的三项加起来是标量 \(-a_xb_x-a_yb_y-a_zb_z\)。再看向量的 \(x\) 分量。因为 \(\mathbf j\mathbf k=\mathbf i\) 而 \(\mathbf k\mathbf j=-\mathbf i\)，系数就是 \(a_yb_z-a_zb_y\)。对 \(y\) 和 \(z\) 分量也做同样的计算，按「标量、\(x\)、\(y\)、\(z\)」排成一列。

\[
(0,\mathbf a)(0,\mathbf b)=
\begin{bmatrix}
-a_xb_x-a_yb_y-a_zb_z\\
a_yb_z-a_zb_y\\
a_zb_x-a_xb_z\\
a_xb_y-a_yb_x
\end{bmatrix}.
\]

第一项是点积取负，后三项恰好是叉积的三个分量，合起来可写成下面的形式。 [Solà，四元数的乘法](https://arxiv.org/html/1711.02508)

\[
(0,\mathbf a)(0,\mathbf b)
=(-\mathbf a\cdot\mathbf b,\ \mathbf a\times\mathbf b).
\]

把单位旋转轴 \(\mathbf u\) 写成 \(U=(0,\mathbf u)\)。它自己乘自己时，负点积是 \(-1\)，叉积是零，因此 \(U^2=-1\)，和复数里的虚数单位一样。有了这条性质，就可以沿这根轴构造 \(q_\beta=\cos\beta+U\sin\beta\)。余弦放在标量项，正弦乘轴向量，四个分量的平方和正好为 1。

把待转向量写成 \(V=(0,\mathbf v)\)，转后的向量是 \(q_\beta Vq_\beta^{-1}\) 的向量部分，其中 \(q_\beta^{-1}=\cos\beta-U\sin\beta\)。若 \(\mathbf v\) 平行于轴，\(V\) 与 \(U\) 可交换，因而 \(q_\beta Vq_\beta^{-1}=V\)。接下来只看 \(\mathbf v\) 垂直于轴的情况。此时点积为零，叉积换序会变号，所以 \(UV=-VU\)，进而 \(Vq_\beta^{-1}=q_\beta V\)。

\[
\begin{aligned}
q_\beta Vq_\beta^{-1}
&=q_\beta^2 V\\
&=\cos(2\beta)\,V+\sin(2\beta)\,UV.
\end{aligned}
\]

这里 \(UV=(0,\mathbf u\times\mathbf v)\)，也就是在垂直于轴的平面内先转 90° 得到的方向。式子把原方向和这个垂直方向按余弦、正弦组合起来，因此实际转角是 \(2\beta\)。要让向量转过 \(\alpha\)，就取 \(\beta=\alpha/2\)。 [Solà，四元数与三维旋转](https://arxiv.org/abs/1711.02508)

[![四元数半角示意图。转角约 64.72°，半角约 32.36°。单位圆的两个投影给出余弦和正弦，正弦用来缩放单位轴。](quaternion.svg)](quaternion.svg)

本例的半角约为 32.36°，余弦约为 0.8447，正弦约为 0.5352。把单位轴乘以 0.5352，就得到后三项。

\[
q\approx(0.8447,\,0.2806,\,-0.1635,\,0.4254).
\]

如果转角增加 \(360^\circ\)，夹爪回到同一姿态，半角却增加了 \(180^\circ\)，所以正弦和余弦都反号。每个旋转都恰好对应两个单位四元数 \(q\) 和 \(-q\)，称为**双覆盖**。若把 \(q\) 当预测值、\(-q\) 当目标，姿态角误差为 \(0^\circ\)，四个分量的均方误差却是 \(\lVert q-(-q)\rVert^2/4=1\)。 [Zhou 等，CVPR 2019，第 4 节](https://arxiv.org/html/1812.07035) · [Schuck 等，第 3 节](https://arxiv.org/html/2510.11103v3#S3)

### 拿到四元数，怎么判断分量顺序？

**只凭四个数，判断不出哪一项是 \(w\)。** 换任意两个分量，四个数的平方和还是一样，所以单位长度只能检查数值是否符合单位四元数的约束。比如 \((1,0,0,0)\) 按 `wxyz` 读是原地不转，按 `xyzw` 读却是绕 X 轴转 \(180^\circ\)。

1. **先看写出数据的接口。** 对照字段名和实际写入数组的代码。SciPy 的 `Rotation.from_quat` 默认读 `xyzw`，可以显式设置 `scalar_first=True` 来读 `wxyz`。ROS 2 的四元数消息按 `xyzw`，而 Eigen 的四标量构造函数收 `wxyz`，底层系数向量却按 `xyzw` 排列。 [SciPy](https://docs.scipy.org/doc/scipy/reference/generated/scipy.spatial.transform.Rotation.from_quat.html) · [ROS 2](https://docs.ros.org/en/rolling/Tutorials/Intermediate/Tf2/Quaternion-Fundamentals.html) · [Eigen 3.4](https://libeigen.gitlab.io/eigen/docs-3.4/classEigen_1_1Quaternion.html)
2. **用已知姿态定位分量。** 如果能拿到一条已知为单位旋转的记录，绝对值接近 1 的那一项就是 \(w\)。绝对姿态数据要确认夹爪和参考坐标系的三根轴对齐。相对动作数据要确认指令是零旋转增量。随便找一帧静止的夹爪，只能说明它当时没动，绝对姿态仍可能有任意朝向。
3. **从单位姿态分别做单轴正转。** 在坐标系约定已经明确的仿真或测试数据中，每次都从单位姿态开始，分别绕 \(+X,+Y,+Z\) 转 \(60^\circ\)。取 \(w\ge 0\) 的写法，令 \(c=\cos30^\circ=\sqrt{3}/2\)、\(s=\sin30^\circ=1/2\)。看哪一项随单轴转动从 0 变成 \(s\)，就能确认 \(x,y,z\) 各在哪一位。原始记录也可能把四项一起取负，比较时把两种符号视为相同姿态。

| 已知旋转 | `wxyz` 应读到 | `xyzw` 应读到 |
|---|---|---|
| 单位旋转 | \((1,0,0,0)\) | \((0,0,0,1)\) |
| 绕 \(+X\) 转 \(60^\circ\) | \((c,s,0,0)\) | \((s,0,0,c)\) |
| 绕 \(+Y\) 转 \(60^\circ\) | \((c,0,s,0)\) | \((0,s,0,c)\) |
| 绕 \(+Z\) 转 \(60^\circ\) | \((c,0,0,s)\) | \((0,0,s,c)\) |

如果只能查现成数据，可以从同一时刻的关节角做正向运动学，得到末端的参考姿态，再把不同顺序解码出来的结果逐帧与参考姿态比较。这里要先对齐参考坐标系和变换方向。例如绕 \(+X\) 正转 \(60^\circ\) 会把初始的 \(+Y\) 朝 \(+Z\) 转过去。若解码后朝 \(-Z\) 转，除了检查顺序，还要核对数据存的是夹爪到基座的变换，还是其逆变换。

设 \(q\) 是按候选顺序读出的单位四元数，\(q_{\mathrm{ref}}\) 是同一帧的参考单位四元数。先统一分量顺序、参考坐标系和变换方向，再用下面的最短转角衡量两者的差异。绝对值让 \(q\) 和 \(-q\) 得到同样的结果。\(\operatorname{clip}(a,0,1)=\min(1,\max(0,a))\) 防止浮点误差把反余弦的输入推到范围之外。

\[
\delta=2\arccos\!\left(
  \operatorname{clip}(\lvert q\cdot q_{\mathrm{ref}}\rvert,0,1)
\right).
\]

用多帧、不同旋转轴的样本比较候选顺序。数据如果只有单位旋转或始终绕同一根轴，几个候选可能一直打平，这时需要更多参考姿态或回到写入接口确认。 [Solà，四元数与相对旋转](https://arxiv.org/abs/1711.02508)


### 单条轨迹能判断四元数的分量顺序吗？

只有四元数序列和时间戳时，**范数、帧间转角和角速度大小都区分不了分量顺序**。设 \(P\) 是把所有帧按同一规则重排的排列矩阵。重排只是搬动各项的位置，既不改变范数，也不改变任意两帧的点积。

\[
(Pq_i)^{\mathsf T}(Pq_j)=q_i^{\mathsf T}q_j.
\]

上一节的转角公式只依赖这个点积的绝对值，所以两种读法会给出一样的帧间最短转角。具体看下面三帧，原始数值已四舍五入。

| 帧 | 原始四个数 | 按 `wxyz` 解码 | 按 `xyzw` 解码 |
|---|---|---|---|
| 0 | `[1, 0, 0, 0]` | 单位旋转 | 绕 \(+X\) 转 \(180^\circ\) |
| 1 | `[0.9962, 0, 0, 0.0872]` | 绕 \(+Z\) 转 \(10^\circ\) | 绕 \(+X\) 转 \(170^\circ\) |
| 2 | `[0.9848, 0, 0, 0.1736]` | 绕 \(+Z\) 转 \(20^\circ\) | 绕 \(+X\) 转 \(160^\circ\) |

两种读法相邻帧都相差约 \(10^\circ\)。按 `wxyz` 读，帧间旋转绕基座 \(+Z\)。按 `xyzw` 读，帧间旋转绕基座 \(-X\)。单帧相对单位姿态的最短转角 \(2\arccos\lvert w\rvert\) 则取决于哪一项被读作 \(w\)。只要独立确认第 0 帧的夹爪三轴与基座对齐，这个例子就能确定是 `wxyz`。第 0 帧静止只说明速度为零，任何朝向都可以静止。

### 用视频叠轴核对顺序

如果有同步视频，可以把手腕上的三根轴画到画面里，直接看哪套轴能跟着手一起转。先按[数据集的坐标系约定](#数据集的全局坐标系与-eef-局部坐标系)确认四元数的参考系、局部轴和变换方向，再比较分量顺序。

1. **用两种顺序解码同一帧。** 分别按 `wxyz` 和 `xyzw` 转成旋转矩阵。给两套三轴用同一个手腕位置作原点，箭头长度也取一样。
2. **用同一套相机参数投影。** 把原点和三根轴的端点变换到相机坐标系，再投影到视频帧。两套结果用同一个相机外参、同一套手部坐标轴定义，并对准同一时间的画面。
3. **用多个可见方向核对。** 比如同时看夹爪向前的方向、两指张开的方向。正确的解码会让箭头与这些可见方向保持固定关系。只看手腕位置或夹爪朝前的方向，会漏掉夹爪绕自身轴的转动。

优先挑夹爪清楚可见、且绕不同轴转动的片段。静止、单轴转动、遮挡或夹爪外形对称时，两套箭头可能都看起来合理。如果两套结果都对不上，先查视频和动作的时间对齐、相机外参，以及数据存的是手到基座的变换还是其逆变换。

## 6D：只存前两列，第三列算出来

按 Zhou 等论文的列约定，6D 标签就是把矩阵的第一列和第二列连起来。本例约为 **`(0.5846, 0.6269, 0.5150, −0.8105, 0.4806, 0.3349)`**。前三个数是夹爪 x 轴的方向，后三个数是 y 轴的方向。用未舍入的两列做叉积，就能还原矩阵的第三列 `(−0.0376, −0.6132, 0.7890)`。

[![6D 表示保存第一列和第二列，第三列由前两列的叉积恢复。](six-d.svg)](six-d.svg)

模型直接预测的两个向量 \(\mathbf a_1,\mathbf a_2\) 可能长度不为 1，也可能不垂直。只要两向量线性独立，就可以按以下三步还原旋转矩阵。

1. 把 \(\mathbf a_1\) 除以它的长度，得到第一列 \(\mathbf b_1\)。
2. 从 \(\mathbf a_2\) 减去沿 \(\mathbf b_1\) 的分量，再把剩下的向量缩放到单位长度，得到第二列 \(\mathbf b_2\)。
3. 计算 \(\mathbf b_3=\mathbf b_1\times\mathbf b_2\)，把三根轴组成矩阵。

前两步叫 **Gram–Schmidt 正交化**。如果第一向量为零，第一步会除以零。如果第二向量平行于第一向量，或第二向量本身为零，第二步减完投影后也会除以零。标签按有效矩阵的前两列生成，因此每个姿态只有一套标签。解码器可以把多组原始预测变成同一个矩阵，例如把两个输入向量都乘以 2，正交化的结果相同。读写 6D 数据时，还要确认取的是矩阵的行还是列，以及六个数的排列顺序。 [Zhou 等，第 4 节](https://arxiv.org/html/1812.07035)

### 两个向量几乎平行时，误差有多大？

让第一个向量指向 X 轴，取 `(1, 0, 0)`。第二个向量是 `(1, 0.0001, 0)`。减掉沿 X 轴的投影，只剩 `(0, 0.0001, 0)`，归一化后指向 Y 轴。

现在把第二个向量的末尾从 0 改成 0.0001。剩下的向量变成 `(0, 0.0001, 0.0001)`，方向已经偏了 **45°**。这时两个输入依然线性独立，计算也不会报除零错误。

训练时可以同时记录第一个向量的长度和第二个向量去掉投影后的长度，抽查数值很小的样本。给分母加下限可以避免除零，丢失的方向信息仍要靠检查原始预测来定位。

## 几种旋转表示怎么互相转换？

用旋转矩阵 \(R\) 作中间表示，只需知道每种表示怎样转成矩阵、怎样从矩阵还原。每个有效的旋转对应一个 \(R\)。例如两组等价欧拉角会算出同一个矩阵。从这个矩阵再转成欧拉角时，仍要按约定选角度范围，并处理万向锁处的多解。

[![旋转表示的转换图。旋转矩阵居中，分别与欧拉角、轴角和旋转向量、6D、单位四元数双向连接。](rotation-conversions.svg)](rotation-conversions.svg)

例如把 6D 转成四元数，可以沿图从 6D 还原 \(R\)，再用矩阵求四元数。下文的矩阵转四元数步骤先求轴角，再代入半角公式。公式沿用固定基座轴和列向量约定，三角函数用弧度计算。

### 欧拉角和旋转矩阵

给定滚转 \(\phi\)、俯仰 \(\theta\)、偏航 \(\psi\)，分别写出绕基座 X、Y、Z 的矩阵。记 \(c_\phi=\cos\phi\)、\(s_\phi=\sin\phi\)，其余下标同理。

\[
R_x(\phi)=
\begin{bmatrix}
1&0&0\\0&c_\phi&-s_\phi\\0&s_\phi&c_\phi
\end{bmatrix}.
\]

\[
R_y(\theta)=
\begin{bmatrix}
c_\theta&0&s_\theta\\0&1&0\\-s_\theta&0&c_\theta
\end{bmatrix}.
\]

\[
R_z(\psi)=
\begin{bmatrix}
c_\psi&-s_\psi&0\\s_\psi&c_\psi&0\\0&0&1
\end{bmatrix}.
\]

按 \(R_z(\psi)R_y(\theta)R_x(\phi)\) 相乘。反过来，从矩阵求俯仰时看第一列，也就是夹爪 x 轴在基座里的方向。第一列的 Z 分量是 \(R_{31}=-\sin\theta\)，在基座 XY 平面内的投影长度是 \(\sqrt{R_{11}^2+R_{21}^2}=\cos\theta\)（这里选 \(\theta\in[-\pi/2,\pi/2]\)）。正俯仰会把夹爪 x 轴压向基座 \(-Z\)，所以把 \(-R_{31}\) 作为 \(\operatorname{atan2}\) 的第一个参数。

\[
\theta=\operatorname{atan2}\left(-R_{31},\sqrt{R_{11}^2+R_{21}^2}\right).
\]

本例第一列约为 \((0.5846,0.6269,0.5150)^{\mathsf T}\)。代入得到 \(\operatorname{atan2}(-0.5150,0.8572)\approx-0.5410\) 弧度，换成度数约为 \(-31^\circ\)。俯仰未到 \(\pm90^\circ\) 时，\(\cos\theta>0\)，可分别用 \((R_{32},R_{33})=\cos\theta(\sin\phi,\cos\phi)\) 和 \((R_{21},R_{11})=\cos\theta(\sin\psi,\cos\psi)\) 求滚转和偏航。

\[
\phi=\operatorname{atan2}(R_{32},R_{33}).
\]

\[
\psi=\operatorname{atan2}(R_{21},R_{11}).
\]

计算结果如果是 \(+\pi\)，就把它记成 \(-\pi\)，以符合正文的 \([-\pi,\pi)\) 约定。到万向锁时，上述滚转和偏航公式的输入都成为 \((0,0)\)。可选定 \(\phi=0\)，再取 \(\psi=\operatorname{atan2}(-R_{12},R_{22})\)，并按相同范围处理端点。前面的两组万向锁示例用这项约定都会得到 \((0^\circ,90^\circ,0^\circ)\)。 [Schuck 等，万向锁](https://arxiv.org/html/2510.11103v3#S2.SS3)

### 轴角、旋转向量和旋转矩阵

从旋转向量到矩阵，用前面的 [Rodrigues 公式](#旋转向量怎么算成旋转矩阵)。反过来，先用矩阵的迹求最短转角 \(\alpha\in[0,\pi]\)。迹 \(\operatorname{tr}R\) 是对角线上三个元素的和。

\[
\alpha=\arccos\left(\frac{\operatorname{tr}R-1}{2}\right).
\]

当 \(0<\alpha<\pi\) 时，从对角线两侧对应元素的差求旋转轴。

\[
\mathbf u=\frac{1}{2\sin\alpha}
\begin{bmatrix}
R_{32}-R_{23}\\
R_{13}-R_{31}\\
R_{21}-R_{12}
\end{bmatrix}.
\]

求出的单位轴乘以转角，就得到旋转向量。

\[
\mathbf r=\alpha\mathbf u.
\]

数值计算时，先把传给反余弦的数限制在 \([-1,1]\)。如果 \(R=I\)，旋转向量为零，轴可以任取。如果转角恰为 \(\pi\)，可从 \(R\mathbf u=\mathbf u\) 求单位轴，正反两个方向都有效。接近这两个端点时，直接除以 \(\sin\alpha\) 会放大误差，软件实现通常会分支处理。 [Modern Robotics，旋转矩阵和指数坐标互转](https://modernrobotics.northwestern.edu/nu-gm-book-resource/3-2-3-exponential-coordinates-of-rotation-part-2-of-2/)

### 四元数和旋转矩阵

给定单位四元数 \(q=(w,\mathbf b)\)，把前面叉积矩阵中的 \(\mathbf u\) 换成 \(\mathbf b\)，得到 \([\mathbf b]_\times\)。这里直接使用四元数的向量部分，长度可以小于 1。

\[
R=I+2w[\mathbf b]_\times+2[\mathbf b]_\times^2.
\]

从 \(R\) 转到四元数，可以先求轴角，再代入半角公式。本文把单位矩阵编码为 \(q=(1,0,0,0)\)。若要从四元数直接求最短旋转向量，先检查标量 \(w\)。如果 \(w<0\)，把四个分量一起取负。若 \(\mathbf b=\mathbf 0\)，旋转向量为零。其余情况用

\[
\alpha=2\operatorname{atan2}(\lVert\mathbf b\rVert,w).
\]

\[
\mathbf r=\alpha\frac{\mathbf b}{\lVert\mathbf b\rVert}.
\]

若 \(w=0\)，两个符号都满足约定，对应 180° 的两个等价轴方向。 [Solà，四元数与旋转矩阵](https://arxiv.org/abs/1711.02508)

### 6D 和旋转矩阵

从 \(R\) 到 6D，按顺序取矩阵前两列。从网络输出的两个向量 \(\mathbf a_1,\mathbf a_2\) 还原时，把前面讲的正交化写成公式。

\[
\mathbf b_1=\frac{\mathbf a_1}{\lVert\mathbf a_1\rVert}.
\]

\[
\mathbf v_2=\mathbf a_2-(\mathbf b_1^{\mathsf T}\mathbf a_2)\mathbf b_1.
\]

\[
\mathbf b_2=\frac{\mathbf v_2}{\lVert\mathbf v_2\rVert}.
\]

\[
R=\begin{bmatrix}\mathbf b_1&\mathbf b_2&\mathbf b_1\times\mathbf b_2\end{bmatrix}.
\]

本例把 \(23^\circ,-31^\circ,47^\circ\) 代入欧拉角公式，得到前面的 \(R\)。再从这个 \(R\) 求轴角、算四元数或提取前两列，就能得到图中的数值。正交化要求输入的两个向量线性独立。 [Zhou 等，第 4 节](https://arxiv.org/html/1812.07035)


## 跳变和多套写法分别从哪儿来？

夹爪绕基座 +Z 从 \(179^\circ\) 转到 \(181^\circ\)，实际只转了 \(2^\circ\)。如果把欧拉角的偏航限制在 \([-180^\circ,180^\circ)\)，标签就会从 \(+179^\circ\) 跳到 \(-179^\circ\)，数值相差 \(358^\circ\)。下图把同一过程延长到连续转过 \(150^\circ\) 到 \(210^\circ\) 的区间。用最短转角计算旋转向量时，Z 分量也会在半圈处从接近 \(+\pi\) 跳到接近 \(-\pi\)。四元数如果逐帧强制选 \(w\geq0\)，经过这个位置时，Z 分量会从接近 +1 变到接近 −1。

[![跨越 180° 的角度图。真实朝向从 179° 转到 181°，限制在 ±180° 内的标签从 +179° 跳到 −179°。](angle-wrap.svg)](angle-wrap.svg)

保留四元数轨迹时，可以从第二帧起，把当前帧和上一帧已选定的四元数做点积。点积为负就翻转当前帧的符号，相邻帧便会选到更接近的写法。这个办法依赖帧间转动足够小。两帧的相对转角恰好为 \(180^\circ\) 时，两种符号离上一帧一样远。

### 全局连续的旋转编码至少需要 5 个实数

> **如果要覆盖整个 SO(3)，每个姿态都必须对应一套唯一、可还原的编码，而且姿态连续变化时编码也连续，那么至少需要 5 个实数。** Zhou 等给出了 5D 和 6D 的构造。 [Zhou 等，第 3–4 节](https://arxiv.org/html/1812.07035#S3)

可以用四元数理解这三个条件为什么难以兼顾。从不转的四元数 \((1,0,0,0)\) 开始，绕固定轴平滑地转一整圈。沿途让四元数连续，转到 \(360^\circ\) 时会得到 \((-1,0,0,0)\)。四元数的起点和终点不同，实际姿态却已回到原处。逐帧选最近符号可以把这条轨迹接顺，但结果依赖从哪一帧出发。若规定同一姿态每次都用同一个四元数，沿这圈转动就必须在某处切换符号。

对于覆盖大范围的绝对姿态标签，6D 和旋转矩阵都能让编码全局连续且唯一。对于只预测小步动作的策略，任务可以限定在每一步的转角都小于 \(180^\circ\)。这时三维旋转向量就能连续、唯一地编码这些增量。每一步的参考姿态跟着夹爪更新，许多小步仍可以合成一整圈。 [Schuck 等，局部旋转增量](https://arxiv.org/html/2510.11103v3#S2.SS2)

## 旋转表示的训练对照

绝对姿态行覆盖所有朝向。增量行统一假设每步转角严格小于 \(180^\circ\)，以便在相同的动作范围内比较。表里的编码数针对训练标签，最后一列说明怎样将模型未经约束的输出解码为有效旋转。 [Schuck 等，表 1](https://arxiv.org/html/2510.11103v3#S2) · [Zhou 等，第 4 节](https://arxiv.org/html/1812.07035#S4)

| 旋转表示 | 分量数 | 同一旋转的编码数 | 标签跳变 | 万向锁 | 分量误差与姿态角误差不同 | 原始输出如何修正 |
|---|---:|---|---|---|---|---|
| 欧拉角 · 绝对姿态 | 3 | 非万向锁时 1 组，万向锁处无穷多组 | 有，跨角度折返边界 | 有 | 有 | 无需投影 |
| 欧拉角 · 增量 | 3 | 非万向锁时 1 组，万向锁处无穷多组 | 有，跨角度折返边界 | 有，俯仰增量达到 \(\pm90^\circ\) 时 | 有 | 无需投影 |
| 旋转矩阵 · 绝对姿态 | 9 | 1 组 | 无 | 无 | 有，分量 MSE 随姿态角误差单调增加 | 投影到有效旋转矩阵 |
| 旋转矩阵 · 增量 | 9 | 1 组 | 无 | 无 | 有，分量 MSE 随姿态角误差单调增加 | 投影到有效旋转矩阵 |
| 旋转向量 · 绝对姿态 | 3 | 取最短转角，小于 \(180^\circ\) 时 1 组，等于时 2 组 | 有，跨过 \(180^\circ\) 时 | 无 | 有 | 无需投影 |
| 旋转向量 · 增量 | 3 | 取最短转角时 1 组 | 无 | 无 | 有 | 无需投影，可约束向量长度来限制转角 |
| 单位四元数 · 绝对姿态 | 4 | 2 组，即 \(q\) 与 \(-q\) | 有，逐帧采用固定半球约定时 | 无 | 有 | 非零输出除以范数 |
| 单位四元数 · 增量 | 4 | 2 组，约定 \(w>0\) 后 1 组 | 无，选 \(w>0\) 时 | 无 | 有 | 非零输出除以范数 |
| 6D · 绝对姿态 | 6 | 1 组 | 无 | 无 | 有 | 对两个预测向量做正交化 |
| 6D · 增量 | 6 | 1 组 | 无 | 无 | 有 | 对两个预测向量做正交化 |

表中欧拉角使用正文约定的 X、Y、Z 轴顺序和角度范围。如果欧拉角增量也按 Schuck 等的建议严格限制到 \(90^\circ\) 以下，就达不到俯仰为 \(\pm90^\circ\) 的万向锁位置。6D 的两行都要求两个预测向量线性独立，输入接近零或共线时，正交化会变得不稳定。

### 分量误差与姿态角误差

设预测编码和目标编码分别为 \(\hat{\mathbf a}\) 和 \(\mathbf a\)，各有 \(d\) 个分量。逐分量均方误差（MSE）把各分量差的平方取平均。

\[
\mathrm{MSE}=\frac{1}{d}\sum_{i=1}^{d}(\hat a_i-a_i)^2.
\]

姿态角误差衡量从预测姿态最少转多少就能到达目标姿态。同样的姿态角误差，可能随表示和转轴的不同得到不同的 MSE。

以 6D 为例，目标是三轴对齐的单位姿态。两次预测分别绕基座 X 和 Z 转 \(60^\circ\)，所以姿态角误差都是 \(60^\circ\)。绕 X 转时，前两列中只有第二列改变。绕 Z 转时，两列都改变。每根改变的单位轴和原方向相差 \(60^\circ\)，两个箭头端点的距离都是 1。因此，两次预测在六个分量上的 MSE 分别是 \(1/6\) 和 \(2/6\)。即使标签已经连续、唯一，同样的姿态角误差也可能对应不同的分量损失。

评估时可以把预测和目标都解码为有效矩阵 \(R_{\mathrm{pred}}\) 和 \(R_{\mathrm{target}}\)。令 \(D=R_{\mathrm{pred}}^{\mathsf T}R_{\mathrm{target}}\)，即从预测到目标的相对旋转。把 \(D\) 代入前面的矩阵转角公式，得到弧度误差

\[
\delta=\arccos\!\left(
\min\!\left(1,\max\!\left(-1,\frac{\operatorname{tr}D-1}{2}\right)\right)
\right).
\]

这里比较的是解码后的旋转。同一对预测和目标姿态用哪种表示写，算出的 \(\delta\) 都一样。 [Modern Robotics，旋转矩阵与最短转角](https://modernrobotics.northwestern.edu/nu-gm-book-resource/3-2-3-exponential-coordinates-of-rotation-part-2-of-2/)

### 让初始输出接近单位旋转

如果希望策略初始动作集中在「不转」附近，零旋转向量可以直接作输出中心。矩阵增量的不转标签是 \(I\)，四元数增量的不转标签可以取 \((1,0,0,0)\)。例如，任意正数 \(\varepsilon\) 对应的四元数原始输出 \((0,\varepsilon,0,0)\)，无论多接近零，归一化后仍表示绕 X 转 \(180^\circ\)。Schuck 等比较过以单位旋转的编码为输出中心再解码的做法。论文也区分了策略对原始分量的采样分布，以及这些样本经归一化或投影后在实际旋转空间形成的分布。 [Schuck 等，第 2.4 节](https://arxiv.org/html/2510.11103v3#S2.SS4) · [附录 A.3](https://arxiv.org/html/2510.11103v3#A1.SS3)

## 动作字段里，先写清目标还是增量

如果控制器收的是**绝对姿态**，标签直接给出夹爪相对于固定参考系的目标朝向。以基座为参考系时，标签编码的是 \(R_{\mathrm{target}}\)。

如果控制器收的是**每一步的旋转增量**，标签需要指定旋转轴写在哪个坐标系里。设 \(R_{\mathrm{now}}\) 为当前姿态，两份矩阵都把夹爪坐标映到基座。

- 在当前夹爪坐标系表达增量时，\(\Delta R_{\mathrm{local}}=R_{\mathrm{now}}^{\mathsf T}R_{\mathrm{target}}\)。执行时右乘，\(R_{\mathrm{target}}=R_{\mathrm{now}}\Delta R_{\mathrm{local}}\)。
- 在固定基座坐标系表达增量时，\(\Delta R_{\mathrm{base}}=R_{\mathrm{target}}R_{\mathrm{now}}^{\mathsf T}\)。执行时左乘，\(R_{\mathrm{target}}=\Delta R_{\mathrm{base}}R_{\mathrm{now}}\)。

如果在当前夹爪坐标系中用四元数写同一个增量，公式是 \(\Delta q=q_{\mathrm{now}}^{-1}\otimes q_{\mathrm{target}}\)，其中 \(\otimes\) 表示四元数乘法。 [Schuck 等，第 2.2 节](https://arxiv.org/html/2510.11103v3#S2.SS2)

如果动作接口接收旋转向量，对相应的增量矩阵应用 \(\operatorname{Log}\) 生成标签，执行时再用 \(\operatorname{Exp}\) 还原矩阵。

策略一次预测多个目标时，动作接口需要指定每个目标相对于哪个姿态。用同一个起始姿态作参考，就比较每个目标与起始姿态的转角。用上一个目标作参考，就比较相邻两个目标的转角。LeRobot 的 `RelativeActionsProcessorStep` 对选中的维度逐分量做 `action - state`。若训练标签要求表示两个朝向之间的旋转，应按上面的矩阵公式生成旋转分量。改动标签或参考姿态后，用新标签重算归一化统计量。 [LeRobot 动作表示文档](https://github.com/huggingface/lerobot/blob/main/docs/source/action_representations.mdx) · [LeRobot 相对动作处理器](https://github.com/huggingface/lerobot/blob/main/src/lerobot/processor/relative_action_processor.py)

若 LeRobot 策略把四元数动作分量设为逐维标准化（模式为 \(\mathrm{MEAN\_STD}\)），各分量分别减去均值、除以各自的标准差，结果通常不再有单位长度。模型输出应先用训练时的统计量反标准化，再把恢复出的非零四元数除以其范数，最后解码。标准化方式由策略配置决定。 [LeRobot 归一化处理器](https://github.com/huggingface/lerobot/blob/main/src/lerobot/processor/normalize_processor.py) · [LeRobot 策略接入文档](https://github.com/huggingface/lerobot/blob/main/docs/source/bring_your_own_policies.mdx)

从 179° 到 181°，如果这一步是绕同一根 +Z 轴转动，增量就是 +2°。旋转向量的长度就是转角，所以要限制单步转角，只需在 `Exp` 之前把过长的向量等比例缩短。比如最多转 5°，长度超过 \(5\pi/180\) 的向量就缩到这个长度，轴的方向照旧。控制器收绝对姿态时，也可以先算当前到目标的相对旋转，再限制沿这个方向走多远。 [Schuck 等，第 2.5 节](https://arxiv.org/html/2510.11103v3#S2.SS5)

单步转角严格小于 \(180^\circ\) 时，最短旋转向量唯一，且不会跨过 \(180^\circ\) 处的切换边界。Schuck 等在 PPO、SAC 和 TD3 的实验中比较了局部旋转增量与其他表示，并建议把单步转角限制在 \(\pi/2\) 弧度以下。 [Schuck 等，第 3.4 节](https://arxiv.org/html/2510.11103v3#S3.SS4)

## 附录

### atan2 的分段公式

本文取 \(\operatorname{atan2}\) 的值域为 \((-\pi,\pi]\)，\(\arctan\) 的主值在 \((-\pi/2,\pi/2)\)。

\[
\operatorname{atan2}(y,x)=
\begin{cases}
\arctan(y/x), & x>0,\\
\arctan(y/x)+\pi, & x<0,\ y\ge 0,\\
\arctan(y/x)-\pi, & x<0,\ y<0,\\
+\pi/2, & x=0,\ y>0,\\
-\pi/2, & x=0,\ y<0.
\end{cases}
\]

例如 \(\operatorname{atan2}(1,-1)=3\pi/4=135^\circ\)。只算 \(\arctan(1/(-1))\) 会得到 \(-\pi/4\)，落在另一个象限。原点 \((0,0)\) 没有方向，以上几何定义在原点无定义。 [Python 数学库的 atan2 说明](https://docs.python.org/3/library/math.html#math.atan2)
