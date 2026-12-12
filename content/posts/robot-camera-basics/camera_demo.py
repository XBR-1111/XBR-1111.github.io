"""自包含的合成投影实验。运行 python3 camera_demo.py，生成鱼眼图、三种透视图和双目角点对照图。"""
from pathlib import Path
import cv2
import numpy as np

out = Path(__file__).resolve().parent
W, H = 960, 640
K = np.array([[355., 0., 479.5], [0., 355., 319.5], [0., 0., 1.]])
D = np.zeros((4, 1))  # 等距鱼眼，零系数仍采用角度投影


def scene(x, y, z, eye=0.):
    """计算每条射线在合成场景中最先遇到的表面。长度单位为米。"""
    def rgb(code):
        return np.array(list(bytes.fromhex(code)), np.float32)

    # 同一相机坐标系，x 向右，y 向下，z 向前。
    depth = np.full_like(x, np.inf)
    color = np.full((*x.shape, 3), 22., np.float32)

    def paint(t, mask, shade):
        ok = (t > 0) & (t < depth) & mask
        depth[ok] = t[ok]
        color[ok] = shade if shade.ndim == 1 else shade[ok]

    # 标定墙与工作台上的网格间距分别为 10 cm 和 5 cm。
    t = 1.15 / z
    u, v = eye + x * t, y * t
    grid = (np.abs(u * 10 - np.round(u * 10)) < .016) | (np.abs(v * 10 - np.round(v * 10)) < .016)
    wall = np.where(grid[..., None], rgb('7796ab'), rgb('dce9ed'))
    paint(t, True, wall)
    for sign in (-1, 1):
        paint((sign * .90 - eye) / x, True, rgb('9cbac6'))
    t = .24 / y
    u, v = eye + x * t, z * t
    grid = (np.abs(u * 20 - np.round(u * 20)) < .021) | (np.abs(v * 20 - np.round(v * 20)) < .021)
    floor = np.where(grid[..., None], rgb('88a8a8'), rgb('e4e8dd'))
    boxes = []

    def box(a, b, code, shadow=False):
        boxes.append((a, b, rgb(code)))
        if shadow:
            dx = np.maximum(0., np.maximum(a[0] - u + .015, u - b[0] - .015))
            dz = np.maximum(0., np.maximum(a[2] - v - .015, v - b[2] + .015))
            floor[:] *= (1 - .34 * np.exp(-(dx*dx + dz*dz)/.0012))[..., None]

    box((-.9, -.49, 1.1), (.9, -.465, 1.15), '127575')
    box((-.9, .207, 1.1), (.9, .24, 1.15), '315471')
    for u0 in (-.88, .855):
        box((u0, -.94, 1.09), (u0+.025, .24, 1.15), '315471')
    # 后墙棋盘，用来观察靠近边缘的直线。
    for i in range(7):
        for j in range(5):
            a, b = -.77 + i*.07, -.36 + j*.07
            box((a, b, 1.075), (a+.07, b+.07, 1.08), '153449' if (i+j)%2 else 'ffffff')
    box((-.095, .05, .57), (.095, .24, .76), 'f47835', True)
    box((-.53, .09, .59), (-.38, .24, .74), '137b82', True)
    box((.47, .06, .53), (.65, .24, .71), '3672ca', True)
    box((.28, .14, .77), (.38, .24, .87), 'f5bb39', True)
    box((-.05, -.95, .615), (.05, -.26, .715), '43617b')
    box((-.18,-.26,.595),(.18,-.16,.735),'23374d')
    box((-.085,-.245,.58),(.085,-.17,.595),'75c5b3')
    for a in (-.165,.12):
        box((a,-.16,.625),(a+.045,.095,.705),'4b6073')
        box((a,.018,.62),(a+.045,.095,.71),'21354c')
    paint(t, True, floor)
    for low, high, pigment in boxes:
        near = np.full_like(x,-np.inf)
        far = np.full_like(x,np.inf)
        gain = np.ones_like(x)
        for axis,(d,lo,hi) in enumerate(zip((x,y,z),low,high)):
            if axis == 0:
                lo, hi = lo - eye, hi - eye
            p,q = lo/d,hi/d
            start = np.minimum(p,q)
            gain = np.where(start > near, (.72,1.15,.94)[axis],gain)
            near = np.maximum(near,start)
            far = np.minimum(far,np.maximum(p,q))
        mask = (near <= far) & (near > 0) & (near < depth)
        depth[mask] = near[mask]
        color[mask] = gain[mask,None] * pigment
    return np.clip(color,0,255).astype(np.uint8)


def render(eye=0.):
    # 每像素 2 × 2 采样，按行分块以限制内存占用。
    u = (np.arange(W*2, dtype=np.float32)/2 - .25 - K[0,2])/K[0,0]
    rows = []
    for start in range(0,H*2,80):
        v = (np.arange(start,start+80,dtype=np.float32)/2-.25-K[1,2])/K[1,1]
        x, y = np.meshgrid(u,v)
        theta = np.hypot(x,y)
        s = np.sin(theta)/theta
        img = scene(x*s,y*s,np.cos(theta),eye)
        img[theta >= np.pi/2] = 23
        rows.append(cv2.resize(img,(W,40),interpolation=cv2.INTER_AREA))
    return np.vstack(rows)[:,:,::-1].copy()


def rectify(src, f):
    P = K.copy()
    P[0,0] = P[1,1] = f
    mx,my = cv2.fisheye.initUndistortRectifyMap(
        K,D,np.eye(3),P,(W,H),cv2.CV_32FC1)
    return cv2.remap(src,mx,my,cv2.INTER_LINEAR,borderMode=cv2.BORDER_CONSTANT)


if __name__ == '__main__':
    raw = render()
    assert cv2.imwrite(str(out/'fisheye.png'),raw)
    for f in (400,600,880):
        result = rectify(raw,f)
        assert cv2.imwrite(str(out/f'view-{f}.png'),result)
        print(f, np.degrees(2*np.arctan(W/(2*f))))


    # 两台相机平行放置，右侧光心向右平移 57 mm。标注取自场景真值。
    left = rectify(raw, 600)
    right = rectify(render(.057), 600)
    panels = []
    for name, img, eye in [('L', left, 0.), ('R', right, .057)]:
        u = 479.5 + 600 * (.095 - eye) / .57
        v = 319.5 + 600 * .05 / .57
        print(name, u, v)
        # 两幅图裁出相同的局部区域，数字仍是原图坐标。
        panel = img[240:515,160:800].copy()
        x, y = round(u-160), round(v-240)
        for color, width in [((20, 39, 45), 5), ((255, 255, 255), 2)]:
            cv2.line(panel, (x, 56), (x, y-12), color, width, cv2.LINE_AA)
            cv2.circle(panel, (x, y), 12, color, width, cv2.LINE_AA)
        cv2.rectangle(panel, (x-62,8), (x+62,55), (48,43,27), -1)
        cv2.putText(panel, f'{u:.1f}', (x-47,42), cv2.FONT_HERSHEY_SIMPLEX, 1, (255,255,255), 2, cv2.LINE_AA)
        cv2.rectangle(panel,(10,10),(59,58),(48,43,27),-1)
        cv2.putText(panel, name,(23,46),cv2.FONT_HERSHEY_SIMPLEX,1,(255,255,255),2,cv2.LINE_AA)
        panels.append(panel)
    gap = np.full((8,640,3),255,np.uint8)
    assert cv2.imwrite(str(out/'stereo.png'),np.vstack([panels[0],gap,panels[1]]))
