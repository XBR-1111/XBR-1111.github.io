"""Run with Python 3, numpy and opencv-python. All observations are synthetic."""
import numpy as np
import cv2 as cv

K = np.array([[600., 0, 479.5], [0, 600., 319.5], [0, 0, 1.]])
B = 0.057  # metres
X = np.array([0.095, 0.05, 0.57])
I = np.eye(3)
A = K @ np.c_[I, np.zeros(3)]

def pixel(M, X):
    h = M @ np.r_[X, 1.]
    return h / h[2]

for deg in [0, 15]:
    R = cv.Rodrigues(np.array([0., 0., np.deg2rad(deg)]))[0]
    t = -R @ np.array([B, 0., 0.])
    a, b, c = t
    E = np.array([[0, -c, b], [c, 0, -a], [-b, a, 0]]) @ R
    Ki = np.linalg.inv(K)
    F = Ki.T @ E @ Ki
    M = K @ np.c_[R, t]
    p, q = pixel(A, X), pixel(M, X)
    line = F @ p
    line /= np.linalg.norm(line[:2])
    print(deg, 'deg: pixels', p[:2], q[:2], 'line', line)
    assert abs(q @ line) < 1e-9
    h = cv.triangulatePoints(A, M, p[:2,None], q[:2,None])[:,0]
    assert np.allclose(h[:3] / h[3], X)
    if deg == 0:
        for dx, dy in [(0,0), (0,5), (20,0)]:
            test = q + [dx, dy, 0]
            print('offset', dx, dy, 'epipolar error (px)', round(abs(test @ line), 3),
                  'depth (m)', round(600 * B / (p[0] - test[0]), 3))

# Unknown relative pose. Use non-coplanar synthetic correspondences, some mismatched.
rng = np.random.default_rng(12)
points = rng.uniform([-.18,-.13,.55],[.18,.13,1.25],size=(100,3))
left, right = [np.array([pixel(P, x)[:2] for x in points]) for P in (A, M)]
right[:15] = np.roll(right[:15], 1, axis=0)
cv.setRNGSeed(12)
Ee, mask = cv.findEssentialMat(left, right, K, method=cv.RANSAC, prob=.999, threshold=.5)
assert Ee is not None and Ee.shape == (3,3)
n, Re, direction, good = cv.recoverPose(Ee, left, right, K, mask=mask)
print('inliers after cheirality test:', n, 'translation direction:', direction.ravel())
assert n >= 80 and np.allclose(Re,R,atol=1e-4) and np.allclose(direction.ravel(), t/B, atol=1e-4)
