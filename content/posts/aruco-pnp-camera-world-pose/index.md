+++
title = '一张 ArUco 的四个角，怎么求出相机在世界中的位姿？'
date = 2026-12-08T00:00:00+08:00
draft = false
tags = ['embodied-intelligence', 'robotics', 'camera-calibration']
description = '用一张 10 cm 的 ArUco 标记解释 PnP 的输入、变换方向和平面歧义，再比较单标记、多标记板与 ChArUco。'
+++

把一张边长 10 cm 的 ArUco 方形标记贴在桌上，拿着装有相机的 UMI 夹爪拍一张照片。标记在照片里偏右，相机就在它右边吗？

**只看左右位置还不够，相机也可能转了一个角度。** 我们知道这四个角在桌上围成多大的正方形，也知道它们在照片里变成了什么四边形。再给出相机内参，包括焦距和主点，就可以求出一组能解释这张照片的位置和朝向。这一步叫 PnP。

[移动相机，看四角投影](#experiment) · [检查 tvec 的方向](#pnp-求的是哪一个方向) · [复现带噪声的实验](#角点抖动半个像素相机位置会差多少)

黑白编码让检测器认出标记的编号和方向。标准检测结果给出四个外角。内部方格要参与计算，还得在两张坐标表里各有一个能稳定对应的位置。单个平面标记也可能对应难以区分的姿态，后面会解释怎么检查。 [OpenCV 的 PnP 文档](https://docs.opencv.org/4.x/d5/d1f/calib3d_solvePnP.html) · [IPPE 作者说明](https://github.com/tobycollins/IPPE)

## 世界坐标系从哪来？

世界坐标系由固定参照物和你选定的轴定义。本文把标记中心定为原点。正对标记、且标记方向摆正时，世界 \(+X\) 向右、\(+Y\) 向上、\(+Z\) 指出标记正面。这样，相机每移动一次，只要还能拍到标记，就能重新估计它相对于同一套世界轴的位置和朝向。移动的是相机，固定的是标记和它定义的坐标系。

记 \(\mathbf p_W\) 为某个角点在世界系 \(W\) 中的坐标，单位是米。四个角依照 OpenCV 的正方形求解器顺序排列。这里的「左上」按照标记自身的编码方向理解。标记在照片里旋转后，仍沿用检测器返回的对应顺序。 [OpenCV ArUco 检测](https://docs.opencv.org/4.x/d5/dae/tutorial_aruco_detection.html) · [IPPE_SQUARE 角点顺序](https://docs.opencv.org/4.x/d5/d1f/calib3d_solvePnP.html)

| 标记上的角 | 世界坐标 \((X_W,Y_W,Z_W)\)，米 | 合成示例的图像坐标 \((u,v)\)，像素 |
| --- | --- | --- |
| 左上 | \((-0.05,\ 0.05,\ 0)\) | \((678.30,\ 302.55)\) |
| 右上 | \((0.05,\ 0.05,\ 0)\) | \((809.81,\ 309.06)\) |
| 右下 | \((0.05,\ -0.05,\ 0)\) | \((809.81,\ 478.87)\) |
| 左下 | \((-0.05,\ -0.05,\ 0)\) | \((678.30,\ 494.04)\) |

三个坐标轴和角点定义好以后，拍照只需要找像素坐标。标记的边长要量黑色外框的实际边长，纸张外缘和留白不算。物点坐标用米，估出的平移也用米。角点对应错了，或把打印缩放后的 9 cm 按 10 cm 输入，就会把误差带进位姿。

[![同一标记的四个世界角点和四个像素点按 P1 对 p1 至 P4 对 p4 一一匹配。右图使用正文的合成像素。](aruco-pnp-figures/pnp-corner-correspondence.svg)](aruco-pnp-figures/pnp-corner-correspondence.svg)

## PnP 求的是哪一个方向？

想象相机正对标记，镜头离桌面半米。从相机看，标记中心在前方半米。从桌面看，相机在标记上方半米。两句话都对，但「前」沿相机的轴，「上」沿桌面的轴。把相机倾斜后，两个坐标系里的三个数字就更难直接比较了。

PnP（Perspective-\(n\)-Point，透视 \(n\) 点）用已知 3D 点及其在照片里的 2D 位置，估计相机与物体之间的刚体变换。OpenCV 相机系 \(C\) 的 \(+X\) 向图像右、\(+Y\) 向图像下、\(+Z\) 向相机前方。正向投影分两步。

\[
\mathbf p_C=R_{CW}\mathbf p_W+\mathbf t_{CW},\qquad
Z_C
\begin{bmatrix}u\\v\\1\end{bmatrix}
=K\mathbf p_C.
\]

第二式采用无畸变的针孔模型。\(Z_C\) 是点沿相机光轴的深度，\(K\) 是用像素表示焦距和主点的内参矩阵。真实图像若带畸变，需要用匹配的畸变模型投影。PnP 反过来搜索能把已知角点投到观测像素附近的 \(R_{CW}\) 和 \(\mathbf t_{CW}\)。投影点与检测点的像素距离叫**重投影误差**。 [OpenCV 投影模型和 PnP](https://docs.opencv.org/4.x/d5/d1f/calib3d_solvePnP.html)

`solvePnP` 给出的 `rvec` 和 `tvec` 把世界点变换到相机系。因此 `tvec` 表示**世界原点在相机系中的坐标**。要报告相机在世界中的位置，要反转变换方向。

\[
R_{WC}=R_{CW}^{\mathsf T},\qquad
\mathbf p_{\mathrm{camera},W}=-R_{CW}^{\mathsf T}\mathbf t_{CW}.
\]

例如，表里的像素点用 \(f_x=f_y=900\) px、主点 \((640,360)\) px 和一个已知倾斜姿态合成。世界原点在相机系中的坐标为 \((0.060,\ 0.020,\ 0.500)\) m，相机中心在世界系中则为 \((-0.348,\ 0.020,\ 0.364)\) m。两个向量的轴和原点都不同。直接拿 `tvec` 做轨迹会把变换用反。

[![世界 XZ 平面中的相机中心和标记原点。tvec 从相机中心指向标记原点，用相机轴表示。相机世界位置从标记原点指向相机中心，用世界轴表示。](aruco-pnp-figures/pnp-transform-direction.svg)](aruco-pnp-figures/pnp-transform-direction.svg)

## 三个点能算，为什么 ArUco 用四个？

**已知内参时，经典 P3P 用三个非共线的 3D–2D 对应点产生候选位姿，一般情形下可能有多解，最多四组。** 每个点给出两个像素约束。三个点提供六个约束，但透视方程是非线性的，约束数量够了仍可能不止一个解。第四个点可以用来比较候选解。OpenCV 的 `solveP3P` 接受三点，`solvePnP` 里的 `SOLVEPNP_P3P` 和 `SOLVEPNP_AP3P` 则要求四点。 [OpenCV P3P 接口说明](https://docs.opencv.org/4.x/d5/d1f/calib3d_solvePnP.html)

单个 ArUco 本来就有四个定义明确的外角。OpenCV 检测器用内部黑白编码确定标记身份和方向，给下游位姿求解的标准角点是外部四角。内部网格要成为额外对应点，需要另外定义每个点的 3D 位置，并能在图像里稳定识别它。相邻区域颜色一致时，许多几何交点没有可检测的图像特征。 [OpenCV ArUco 标记与检测输出](https://docs.opencv.org/4.x/d5/dae/tutorial_aruco_detection.html)

四个平面点可以估计三维位姿，四点共面也会带来条件限制。标记在画面里很小、距离较远或接近正视时，不同的平面姿态可能投出几乎一样的角点。用 `solvePnPGeneric(..., flags=cv2.SOLVEPNP_IPPE_SQUARE)` 拿到候选之后，先排除角点落在相机后方的候选，再比较像素残差。如果两组残差接近，可用已知朝向、更多视角或非共面参照物辅助判别。 [IPPE 的平面位姿歧义](https://github.com/tobycollins/IPPE) · [OpenCV 多解接口](https://docs.opencv.org/4.x/d5/d1f/calib3d_solvePnP.html)

## 点多什么时候更准？

| 标定目标 | 一帧最多能提供什么 | 适合用来做什么 |
| --- | --- | --- |
| 单个 ArUco | 4 个外角 | 空间有限时验证坐标方向和求解流程 |
| 刚性板上的 6 个 ArUco | 24 个外角，全部可见时 | 提高画面覆盖，减轻部分遮挡对可用性的影响 |
| 5 × 7 方格的 ChArUco | 24 个内部棋盘格交点，均被检测到时 | 利用棋盘格做更精细的角点定位 |

多标记板能一起求解，前提是每块标记的角点都用**同一块板的坐标系**来表示。ChArUco 用编码确定位置，再定位棋盘格交点。若在同一张小标签挤入更多点，或镜头畸变、尺寸输入和板的平整度有误，点数增加也不能消除这些系统误差。覆盖画面较大且方向分布好的点，通常能更好地约束姿态。 [OpenCV ArUco Board](https://docs.opencv.org/4.x/db/da9/tutorial_aruco_board_detection.html) · [OpenCV ChArUco](https://docs.opencv.org/4.x/df/d4a/tutorial_charuco_detection.html)

[![三种板上的有效角点位置。单个 ArUco 有四个外角，六标记板最多有二十四个外角，五乘七方格 ChArUco 最多有二十四个内部棋盘格交点。](aruco-pnp-figures/pnp-board-feature-layout.svg)](aruco-pnp-figures/pnp-board-feature-layout.svg)

## 标记在画面里有多大？

让相机始终对准标记中心，沿世界 XZ 平面内的一段圆弧移动。相机从世界 +Z 一侧朝 −X 一侧偏转，图像向右对应世界 X 轴在成像平面上的投影。使用 1280 × 720 图像，两个方向的焦距都是 900 像素，主点在图像中心，忽略畸变。下方实验独立于文首那张倾斜照片。

{{< lab "pnp" "移动相机，观察四个角的投影" "先看 50 cm，再把距离加倍。下方测距误差按正视计算，与上方的斜视投影分开。" >}}

上图画理想投影。下方误差算例只取同距离的**正视**情形。设标记边长为 \(L\)，焦距为 \(f\) 像素，投影边长为 \(w\) 像素。由相似三角形，距离 \(Z=fL/w\)。左右边各向外偏 \(e\) 像素，测得宽度就变成 \(w+2e\)。上下边同理。

例如 10 cm 的标记离相机 50 cm 时，正视投影宽 180 像素。左右各多量 0.5 像素，推算距离约为 49.72 cm，少了 2.76 mm。把距离调到 100 cm，宽度只剩 90 像素，同样的偏差会让距离少约 11 mm。

四个角一起向外偏，正好可以由一台更近的相机解释。即使重投影完全吻合，估计距离也可能有偏差。这个算例隔离了尺寸误差，没有求解斜视时的多组 PnP 候选。实际测量时可以把相机放在几个已知位置，分别检查估计的距离和朝向。

## 在 UMI 上怎么做？

1. **把标记贴牢并量尺寸。** 定好世界系的原点和轴，记录标记 ID、字典和边长。若需要机器人基座系，另行测量标记系相对基座的刚体变换。
2. **加载与拍摄模式匹配的内参。** 分辨率、裁切或去畸变变了，要确认新的像素坐标与 \(K\) 匹配。对超广角图像，可用对应的鱼眼模型，或先去畸变再使用针孔 PnP。若把图像点去畸变到新内参 \(K'\) 的像素坐标，后续用 \(K'\) 和零畸变系数。 [OpenCV 鱼眼模型](https://docs.opencv.org/4.x/db/d58/group__calib3d__fisheye.html)
3. **检测、配对并求逆。** 用 `ArucoDetector.detectMarkers` 取指定 ID 的四角，按序对应上表的 3D 坐标。单个正方形可用 `IPPE_SQUARE`。最后将世界到相机的变换求逆，再记录想要的相机世界位姿。
4. **在已知位置和角度复查。** 用相同模型把四个 3D 点投回图像，画出坐标轴并比较像素残差。再改变距离和视角，和独立量得的相机位置、标记距离或朝向对照。只用同一批角点比较重投影，无法独立验证绝对位姿。

这里给出表中合成数据的复算代码。像素点由理想针孔相机生成，代码用 OpenCV 的迭代法复算位姿。真机上需要用前面检测到的角点和实测标定参数替换它们。

~~~python
import cv2
import numpy as np

world = np.array([
    [-.05,  .05, 0], [ .05,  .05, 0],
    [ .05, -.05, 0], [-.05, -.05, 0],
])
K = np.array([[900., 0, 640], [0, 900, 360], [0, 0, 1]])
R_true = np.array([[.8, 0, .6], [0, -1, 0], [.6, 0, -.8]])
t_true = np.array([.06, .02, .50])
camera_points = world @ R_true.T + t_true
pixels_h = camera_points @ K.T
pixels = pixels_h[:, :2] / pixels_h[:, 2:]

ok, rvec, tvec = cv2.solvePnP(
    world, pixels, K, None, flags=cv2.SOLVEPNP_ITERATIVE
)
if not ok:
    raise RuntimeError("PnP failed")
R, _ = cv2.Rodrigues(rvec)
camera_world = -R.T @ tvec.ravel()
print(np.round(camera_world, 3))  # [-0.348  0.020  0.364] m
~~~

## 角点抖动半个像素，相机位置会差多少？

上面的正视算例让四条边整齐地向外偏。这次保留代码里的斜视姿态，让每个角的横、纵坐标各自随机抖动。每个坐标的误差独立地取自均值为 0、标准差为 0.5 像素的正态分布。0.5 是标准差，个别点会偏得更多。

固定旋转和横向平移，只改变标记中心沿相机光轴的深度。每个深度重新生成 1,000 组角点，用上面的迭代求解器估计相机中心，计算它与已知中心的三维直线距离。

| 光轴深度 | 位置误差中位数 | 位置误差第 95 百分位 |
|---|---:|---:|
| 0.5 m | 3.21 mm | 6.13 mm |
| 1.0 m | 13.63 mm | 27.72 mm |
| 1.5 m | 32.51 mm | 64.90 mm |

以 1 m 这行为例。约一半试次的位置误差在 13.63 mm 以内。若任务要求 95% 的试次不超过 20 mm，这组模拟没有通过。只看中位数会漏掉这个问题。

这是 **OpenCV 4.11.0、NumPy 2.0.2 的合成实验**。相机内参和标记尺寸完全已知，未模拟镜头畸变、遮挡和图像模糊。这里测的是相机中心的三维误差，不能直接拿来当真机深度精度。把下面的代码接在前一个 Python 代码块后运行。

~~~python
rng = np.random.default_rng(42)
for z in (0.5, 1.0, 1.5):
    t = np.array([.06, .02, z])
    proj = (world @ R_true.T + t) @ K.T
    uv = proj[:, :2] / proj[:, 2:]
    errors = []
    for _ in range(1000):
        noisy = uv + rng.normal(0, 0.5, uv.shape)
        ok, r, p = cv2.solvePnP(world, noisy, K, None, flags=cv2.SOLVEPNP_ITERATIVE)
        assert ok
        R_est = cv2.Rodrigues(r)[0]
        delta = -R_est.T @ p.ravel() + R_true.T @ t
        errors.append(1000 * np.linalg.norm(delta))
    print(z, np.percentile(errors, [50, 95]))
~~~

{{< check "打印后边长只有 9 cm，却按 10 cm 求解，距离会偏大还是偏小？" >}}
会偏大。保持相同像素投影，把所有物点坐标放大到 10/9 倍，平移也按同一比例放大。真实距离 45 cm，在理想条件下会算成 **50 cm**。即使四角重投影吻合，比例也可能错。
{{< /check >}}

## 标记离开画面以后怎么办？

外部固定相机可以在安装后求一次位姿，移动后再标定。手持 UMI 的相机一直在移动，所以每一帧的世界位姿都可能不同。某一帧看不到已知标记，也没有其他已知世界点时，单靠这张图不能继续用上述 PnP 得到世界位姿。

连续轨迹可以另加视觉惯性里程计或 SLAM。原版 UMI 将这些工具估出的相机地图位姿，与相近时刻的标记观测组合，建立固定标记和地图之间的变换。之后，相机可以借助同一张地图表达位姿，标记无需每帧可见。若还要输出机器人基座系中的夹爪轨迹，需要额外知道标记到基座的变换，以及相机和夹爪之间的刚体变换。 [UMI 的地图与标记对齐实现](https://github.com/real-stanford/universal_manipulation_interface/blob/main/scripts/calibrate_slam_tag.py)
