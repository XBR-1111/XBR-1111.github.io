"""Python 3.9+. Run python3 cup.py beside arm.urdf. No hardware connection."""
from math import acos, atan2, cos, degrees, dist, hypot, pi, radians, sin
from pathlib import Path
import xml.etree.ElementTree as ET

# Read only the +x link offsets of the bundled planar teaching model.
robot = ET.parse(Path(__file__).with_name("arm.urdf"))
def offset(name):
    origin = robot.find(f"./joint[@name='{name}']/origin")
    return float(origin.attrib["xyz"].split()[0]) * 100  # m to cm

L1, L2 = offset("elbow"), offset("tool")

def points(q):
    a, b = q  # radians
    ex, ey = L1*cos(a), L1*sin(a)
    return [(0., 0.), (ex, ey), (ex + L2*cos(a+b), ey + L2*sin(a+b))]

def ik(x, y):
    c = (x*x + y*y - L1*L1 - L2*L2) / (2*L1*L2)
    if abs(c) > 1 + 1e-12:
        return []
    b = acos(max(-1., min(1., c)))
    return [(atan2(y, x) - atan2(L2*sin(j), L1 + L2*cos(j)), j)
            for j in ([b] if b in (0., pi) else [b, -b])]

def gap(q, post):
    """Minimum surface clearance, capsule radius 1.5 cm, post radius 3 cm."""
    p = points(q)
    distances = []
    for (x, y), (u, v) in zip(p, p[1:]):
        dx, dy = u-x, v-y
        t = ((post[0]-x)*dx + (post[1]-y)*dy) / (dx*dx + dy*dy)
        t = min(1., max(0., t))
        distances.append(dist(post, (x+t*dx, y+t*dy)))
    return min(distances) - 4.5

def solve(q, target=(45., 0.), damping=2.):
    # Damped least squares. Solve the 2x2 normal equations for the joint step.
    for i in range(31):
        _, (ex, ey), (x, y) = points(q)
        rx, ry = target[0]-x, target[1]-y
        error = hypot(rx, ry)
        if error < 0.01 or i == 30:
            break
        a, b, c, d = -y, ey-y, x, x-ex
        m, n, h = a*a+c*c+damping**2, a*b+c*d, b*b+d*d+damping**2
        g, k = a*rx+c*ry, b*rx+d*ry
        det = m*h - n*n
        u, v = (h*g-n*k)/det, (m*k-n*g)/det
        norm = hypot(u, v)
        if norm < 1e-10:
            break
        step = min(1., 0.2/norm)
        q = (q[0]+step*u, q[1]+step*v)
    return i, q, error

def correct(shift=1):
    """Local position IK, always starting at pose A. Distances in cm."""
    goal = (30. + shift, 20.)
    q = (0., pi/2)
    for i in range(1, 9):
        _, (ex, ey), (x, y) = points(q)
        dx, dy = goal[0]-x, goal[1]-y
        # Rotate each vector to the TCP by +90 degrees to get a column.
        a, c = -y, x
        b, d = ey-y, x-ex
        det = a*d - b*c
        if abs(det) < 1e-10:
            raise ArithmeticError("Singular Jacobian")
        # Solve J dq = (dx, dy) with two equations in two unknowns.
        dq1, dq2 = (d*dx-b*dy)/det, (a*dy-c*dx)/det
        q = (q[0]+dq1, q[1]+dq2)
        p = points(q)[2]
        residual = dist(p, goal)
        print(f"{i}: delta xy = ({dx:.7f}, {dy:.7f}) cm")
        print(f"   J = [[{a:.6f}, {b:.6f}], [{c:.6f}, {d:.6f}]] cm/rad")
        print(f"   delta q = ({dq1:.7f}, {dq2:.7f}) rad")
        print(f"   FK = ({p[0]:.8f}, {p[1]:.8f}) cm, error = {residual:.9f} cm")
        if residual < 0.0001:
            return q
    raise RuntimeError("No convergence in eight updates")

def angles(q):
    return tuple(round(degrees(v), 3) for v in q)

if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description="Planar cup IK demonstration")
    parser.add_argument("shift", type=int, choices=(1, 5, 10), default=1, nargs="?")
    correct(parser.parse_args().shift)
    goal = (30, 20)
    A, B = ik(*goal)
    previous = (55, -90)  # degrees
    for name, q in zip("AB", [A, B]):
        assert dist(points(q)[2], goal) < 1e-9
        cost = sum((degrees(qi)-start)**2 for qi, start in zip(q, previous))
        print(name, angles(q), "cost", round(cost, 2), "gap cm", round(gap(q, (10,24)), 3))
    post = (36,24)
    mid = tuple((a+b)/2 for a, b in zip(A, B))
    assert gap(A, post) > 0 and gap(B, post) > 0 and gap(mid, post) < 0
    print("midpoint", points(mid)[2], "offset cm", dist(points(mid)[2], goal))
    for elbow in (0., 5., -5.):
        steps, q, error = solve((0., radians(elbow)))
        print("seed", elbow, "steps", steps, "final", angles(q), "error cm", round(error, 6))
