#!/usr/bin/env python3
"""Ferrofluid spike model: critical wavelength, threshold field, and spike count in variable gravity.

Plain Python, nothing to install. The interactive page runs a JavaScript copy of this model.

    python3 ferrofluid_spikes.py                                 one prediction, Pope vial, magnet, 1 g
    python3 ferrofluid_spikes.py --g 1.8 --gap 5                 change gravity and magnet-to-floor gap (mm)
    python3 ferrofluid_spikes.py --source uniform --B 30         uniform vertical field of 30 mT
    python3 ferrofluid_spikes.py --sweep g 0.01 1.8 10           table over gravity (also: gap, depth, B, sigma, chi0 ...)
    python3 ferrofluid_spikes.py --sweep gap 2 20 10 --csv out.csv
    python3 ferrofluid_spikes.py --check                         compare with published experiments

STANDARD THEORY
  Threshold and spacing   Cowley & Rosensweig (1967), with nonlinear magnetization and finite layer depth.
  Gradient as gravity     a field that weakens upward pulls the fluid down like extra weight:
                          G = (rho - rho_above) g - M dB/dz   (cf. Vieu & Walter, arXiv:1711.09942)
APPROXIMATIONS (labelled again where they are used)
  A1 The field is the magnet's own vertical field; the fluid does not distort it. Sideways field is ignored.
  A2 The stability rule for a flat, infinite layer is applied point by point across the vial, but only where
     both the surface and the field are within 45 degrees of level and vertical. Elsewhere no spikes are counted.
  A3 Spikes sit on a hexagonal grid centred on the axis, at least half a spacing from the wall.
  A4 Spike height uses a curve fitted to one other fluid (Gollwitzer et al. 2007), scaled by the wavelength.
  A5 The walls are taken as neutral (90 degree contact angle). No motion, only the final shape.
"""
import argparse, csv, math, sys

MU0 = 4e-7 * math.pi
G0 = 9.81
J1ZERO = 3.8317                      # first zero of J0': the longest wave that peaks on a round vial's axis
B1, B2 = 0.0889, 0.0873              # height fit, Gollwitzer et al. (2007), doi via arXiv:nlin/0604009

DEFAULTS = dict(
    source="magnet",                 # "magnet" or "uniform"
    B=30.0,                          # mT, used when source is "uniform"
    g=1.0,                           # multiples of Earth gravity
    gap=4.0,                         # mm, magnet face to the bottom of the fluid.          ASSUMED
    depth=6.0,                       # mm, resting depth of the ferrofluid.                 ASSUMED
    radius=12.0,                     # mm, vial 2.4 cm across.                              Pope's block diagram
    mag_radius=4.5, mag_len=3.0,     # mm, disc 9 mm x 3 mm.                                Pope's magnet sheet
    mag_surface=320.0,               # mT at the centre of the bare disc's face.            Pope's magnet sheet
    yoke=False,                      # True: disc stuck to an ideal steel plate (upper bound)
    Bsat=30.0,                       # mT, TC3030W at 25 C.                                 Nagaoka paper
    rho=1340.0,                      # kg/m3, TC3030W.                                      Nagaoka paper
    chi0=1.0,                        # initial susceptibility.                              ASSUMED
    sigma=40.0,                      # mN/m, surface tension.                               ASSUMED
    rho_above=0.0,                   # kg/m3 of what lies on top: 0 air, about 965 silicone oil
    sudden=False,                    # True: spacing of the fastest-growing ripple
)

# ---------------------------------------------------------------- fluid

def langevin(x):
    return x / 3 - x ** 3 / 45 if x < 1e-2 else 1 / math.tanh(x) - 1 / x

def langevin_slope(x):
    if x < 1e-2: return 1 / 3 - x * x / 15
    s = math.sinh(x) if x < 300 else math.inf
    return 1 / (x * x) - 1 / (s * s)

def fluid_state(B, p):
    """For a flat surface crossed by a vertical field B (tesla): H and M inside, permeability ratio, pull."""
    Ms = p["Bsat"] * 1e-3 / MU0
    a = 3 * p["chi0"] / Ms
    lo, hi = 0.0, B / MU0
    for _ in range(50):
        H = (lo + hi) / 2
        if H + Ms * langevin(a * H) > B / MU0: hi = H
        else: lo = H
    H = max((lo + hi) / 2, 1e-9)
    x = a * H
    M = Ms * langevin(x)
    r = math.sqrt((1 + M / H) * (1 + Ms * a * langevin_slope(x)))
    lnsinhc = x * x / 6 if x < 1e-2 else (math.log(math.sinh(x) / x) if x < 300 else x - math.log(2 * x))
    pull = MU0 * Ms / a * lnsinhc + MU0 * M * M / 2
    return H, M, r, pull

# ---------------------------------------------------------------- magnet

def cel(kc, p, c, s):
    """Bulirsch's complete elliptic integral (used by Derby & Olbert 2010 for a cylinder magnet)."""
    if kc == 0: kc = 1e-12
    k = abs(kc); pp = p; cc = c; ss = s; em = 1.0
    if p > 0:
        pp = math.sqrt(p); ss = s / pp
    else:
        f = kc * kc; q = 1 - f; g = 1 - pp; f -= pp; q *= ss - c * pp
        pp = math.sqrt(f / g); cc = (c - ss) / g; ss = -q / (g * g * pp) + cc * pp
    f = cc; cc += ss / pp; g = k / pp; ss = 2 * (ss + f * g); pp += g
    g = em; em += k; kk = k
    while abs(g - k) > g * 1e-8:
        k = 2 * math.sqrt(kk); kk = k * em
        f = cc; cc += ss / pp; g = kk / pp; ss = 2 * (ss + f * g); pp += g
        g = em; em += k
    return math.pi / 2 * (ss + cc * em) / (em * (em + pp))

def magnet_Bz(r, z, p):
    """Vertical field (T) of the disc at radius r and height z above its face (metres)."""
    a, L = p["mag_radius"] * 1e-3, p["mag_len"] * 1e-3
    Br = 2 * p["mag_surface"] * 1e-3 * math.hypot(a, L) / L
    if p["yoke"]: L *= 2                       # ideal steel plate mirrors the disc
    b = L / 2; zc = z + b
    gam = (a - r) / (a + r)
    out = 0.0
    for zz, sign in ((zc + b, 1), (zc - b, -1)):
        den = math.hypot(zz, r + a)
        k = math.hypot(zz, a - r) / den
        out += sign * zz / den * cel(k, gam * gam, 1, gam)
    return Br / math.pi * a / (a + r) * out

def magnet_Br(r, z, p):
    """Sideways field (T) of the disc, used only to see where the field is mostly vertical."""
    a, L = p["mag_radius"] * 1e-3, p["mag_len"] * 1e-3
    Br = 2 * p["mag_surface"] * 1e-3 * math.hypot(a, L) / L
    if p["yoke"]: L *= 2
    out = 0.0
    for zz, sign in ((z + L, 1), (z, -1)):
        den = math.hypot(zz, r + a)
        out += sign * a / den * cel(math.hypot(zz, a - r) / den, 1, 1, -1)
    return Br / math.pi * out

def field(r, z, p):
    """|Bz| and dBz/dz at (r, z)."""
    if p["source"] == "uniform": return p["B"] * 1e-3, 0.0
    e = 2e-5
    up, dn = magnet_Bz(r, z + e, p), magnet_Bz(r, z - e, p)
    B = (up + dn) / 2
    s = 1 if B >= 0 else -1
    return max(abs(B), 1e-9), s * (up - dn) / (2 * e)

# ---------------------------------------------------------------- resting shape: the fluid heaps up over the magnet

def rest_shape(p, n=48):
    """Height h(r) of the smooth surface above the resting level: weight, surface tension and magnetic pull in balance."""
    R, d, gap = p["radius"] * 1e-3, p["depth"] * 1e-3, p["gap"] * 1e-3
    dr = R / n
    r = [(i + 0.5) * dr for i in range(n)]
    h = [0.0] * n
    if p["source"] == "uniform": return r, h, True
    sig, w = p["sigma"] * 1e-3, (p["rho"] - p["rho_above"]) * G0 * p["g"]
    t0 = min(2e-4, d / 5); wall = 200 * t0 ** 3          # keeps a thin film on the floor instead of a dry patch
    lam, ok = 0.0, False
    for turn in range(260):
        lo, di, up, rhs = [0.0] * n, [0.0] * n, [0.0] * n, [0.0] * n
        c = []
        for i in range(n - 1):
            s = (h[i + 1] - h[i]) / dr
            c.append(sig * (i + 1) * dr / math.sqrt(1 + s * s) / dr)
        for i in range(n):
            t = d + h[i]
            B, dB = field(r[i], gap + t, p)
            _, M, _, pull = fluid_state(B, p)
            v = r[i] * dr
            res = v * (w * h[i] - pull - wall / t ** 3)
            di[i] = v * (w - M * dB + 3 * wall / t ** 4)
            if di[i] < v * 1.0: di[i] = v * 1.0
            if i > 0: res += c[i - 1] * (h[i] - h[i - 1]); lo[i] = -c[i - 1]; di[i] += c[i - 1]
            if i < n - 1: res -= c[i] * (h[i + 1] - h[i]); up[i] = -c[i]; di[i] += c[i]
            rhs[i] = -res
        # two tridiagonal solves: the second carries the fixed-volume condition
        x, y = tridiag(lo, di, up, rhs), tridiag(lo, di, up, [ri * dr for ri in r])
        vol = sum(ri * hi for ri, hi in zip(r, h))
        lam = -(vol + sum(ri * xi for ri, xi in zip(r, x))) / sum(ri * yi for ri, yi in zip(r, y))
        step = [xi + lam * yi for xi, yi in zip(x, y)]
        big = max(abs(s) for s in step)
        f = min(1.0 if turn < 60 else 0.4 if turn < 140 else 0.15, 2e-3 / max(big, 1e-12))   # smaller steps if it swings
        for hi, s in zip(h, step):
            if s < 0: f = min(f, 0.6 * (d + hi) / -s)
        h = [hi + f * s for hi, s in zip(h, step)]
        if big < 1e-8: ok = True; break
    return r, h, ok

def tridiag(a, b, c, d):
    n = len(b); cp = [0.0] * n; dp = [0.0] * n
    cp[0] = c[0] / b[0]; dp[0] = d[0] / b[0]
    for i in range(1, n):
        m = b[i] - a[i] * cp[i - 1]
        cp[i] = c[i] / m; dp[i] = (d[i] - a[i] * dp[i - 1]) / m
    for i in range(n - 2, -1, -1): dp[i] -= cp[i] * dp[i + 1]
    return dp

# ---------------------------------------------------------------- is a flat surface stable?

def stability(B, dB, thick, p):
    """Point-by-point rule. S > 1 means spikes grow. Returns S, wavenumber k, effective weight G, growth rate."""
    _, M, r, _ = fluid_state(B, p)
    G = max((p["rho"] - p["rho_above"]) * G0 * p["g"] - M * dB, 1e-3)
    sig, P = p["sigma"] * 1e-3, MU0 * M * M
    kmin = J1ZERO / (p["radius"] * 1e-3)
    def lift(k):                                          # magnetic term, including the layer's finite depth
        t = math.tanh(min(k * thick, 50))
        T = (r * t + 1) / (r + t)
        return P * k * r * T / (1 + r * T)
    def score(k): return lift(k) / (G + sig * k * k)
    def rate2(k): return (lift(k) - G - sig * k * k) * k * math.tanh(min(k * thick, 50)) / (p["rho"] + p["rho_above"])
    kc = math.sqrt(G / sig)
    k = golden(score, max(kmin, kc / 3), max(kmin * 1.0001, kc * 3))
    S = score(k)
    kf = k
    if S > 1:                                             # fastest-growing ripple
        kf = golden(rate2, k, max(k * 1.001, P / sig))
        kf = max(kf, kmin)
    return S, (kf if p["sudden"] else k), G, math.sqrt(max(rate2(kf), 0))

def golden(f, a, b):
    q = (math.sqrt(5) - 1) / 2
    c, d = b - q * (b - a), a + q * (b - a)
    fc, fd = f(c), f(d)
    for _ in range(40):
        if fc > fd: b, d, fd = d, c, fc; c = b - q * (b - a); fc = f(c)
        else: a, c, fc = c, d, fd; d = a + q * (b - a); fd = f(d)
    return (a + b) / 2

def threshold_B(p, thick=None):
    """Uniform field (mT) at which spikes first appear for this fluid, vial, depth and gravity; None if never."""
    u = dict(p, source="uniform", sudden=False)
    thick = p["depth"] * 1e-3 if thick is None else thick
    lo, hi = 0.0, 1000.0
    if stability(hi * 1e-3, 0, thick, u)[0] < 1: return None
    for _ in range(45):
        m = (lo + hi) / 2
        if stability(m * 1e-3, 0, thick, u)[0] > 1: hi = m
        else: lo = m
    return hi

def wavelength_free(p):
    """Textbook critical wavelength (mm) with no walls and no field gradient: 2 pi sqrt(sigma / (drho g))."""
    w = (p["rho"] - p["rho_above"]) * G0 * p["g"]
    return 2e3 * math.pi * math.sqrt(p["sigma"] * 1e-3 / w) if w > 0 else math.inf

# ---------------------------------------------------------------- prediction

def spike_height(eps, k):
    """A4: crest height (m) above the smooth surface."""
    e = max(eps, 0)
    return (B2 * (1 + e) + math.sqrt((B2 * (1 + e)) ** 2 + 4 * e * B1)) / (2 * B1) / k

def predict(**kw):
    p = dict(DEFAULTS, **kw)
    d, gap, R = p["depth"] * 1e-3, p["gap"] * 1e-3, p["radius"] * 1e-3
    r, h, ok = rest_shape(p)
    n, dr = len(r), R / len(r)
    prof = []
    for i in range(n):
        B, dB = field(r[i], gap + d + h[i], p)
        S, k, G, s = stability(B, dB, d + h[i], p)
        slope = (h[min(i + 1, n - 1)] - h[max(i - 1, 0)]) / dr / (2 if 0 < i < n - 1 else 1)
        level = abs(slope) < 1 and (p["source"] == "uniform" or abs(magnet_Br(r[i], gap + d + h[i], p)) < B)       # A2
        prof.append(dict(r=r[i], h=h[i], B=B, S=S, k=k, G=G, rate=s, level=level))
    film = max(2 * min(2e-4, d / 5), 3e-4 if d > 1.5e-3 else 0)
    def usable(q): return q["level"] and d + q["h"] > film
    hot = [q for q in prof if q["S"] > 1 and usable(q)]
    at = max([q for q in prof if usable(q)] or prof[:1], key=lambda q: q["S"])
    out = dict(params=p, profile=prof, converged=ok, spikes=[], count=0, height=0.0,
               B_surface=prof[0]["B"] * 1e3, S=at["S"], G_eff=prof[0]["G"] / ((p["rho"] - p["rho_above"]) * G0),
               wavelength=2e3 * math.pi / prof[0]["k"], spacing=None, density=None, grow_time=None, hot_radius=0.0,
               capped=False, extrapolated=False, dry=min(d + v for v in h) < film)
    if not hot: return out
    area = sum(q["r"] * dr for q in hot)
    dens = sum(q["r"] * dr * math.sqrt(3) / 2 * (q["k"] / (2 * math.pi)) ** 2 for q in hot) / area
    a = math.sqrt(2 / (math.sqrt(3) * dens))                               # neighbour distance on a hexagonal grid
    def near(rr): return prof[min(int(rr / dr), n - 1)]
    def is_hot(rr): q = near(rr); return q["S"] > 1 and usable(q)
    pts, m = [], int(2 * R / a) + 2
    for i in range(-m, m + 1):
        for j in range(-m, m + 1):
            x, y = a * (i + j / 2), a * j * math.sqrt(3) / 2
            rr = math.hypot(x, y)
            if (rr <= R - a / 2 + 1e-9 or rr < 1e-12) and is_hot(rr): pts.append((x, y))   # A3
    if not pts:                                                            # unstable ring only
        q = max(hot, key=lambda q: q["S"]); m = max(1, int(2 * math.pi * q["r"] / a))
        pts = [(q["r"] * math.cos(2 * math.pi * i / m), q["r"] * math.sin(2 * math.pi * i / m)) for i in range(m)]
    for x, y in pts:
        q = near(math.hypot(x, y))
        A = spike_height(q["S"] - 1, q["k"]); cap = 2 * (d + q["h"])       # troughs cannot go below the floor
        if A > cap: A = cap; out["capped"] = True
        if q["S"] > 1.45: out["extrapolated"] = True                       # past the fitted field range
        out["spikes"].append((x * 1e3, y * 1e3, A * 1e3))
    out.update(count=len(pts), height=max(s[2] for s in out["spikes"]), spacing=a * 1e3, wavelength=a * 1e3 * math.sqrt(3) / 2,
               density=dens * 1e-4, grow_time=1 / max(q["rate"] for q in hot) if max(q["rate"] for q in hot) > 0 else None,
               hot_radius=max(q["r"] for q in hot) * 1e3)
    return out

# ---------------------------------------------------------------- comparison with experiments

APG = dict(source="uniform", Bsat=MU0 * 14590 * 1e3, chi0=1.172, rho=1236.0, sigma=30.57, rho_above=0.0)

def check():
    p = dict(DEFAULTS, **APG, radius=65.0, depth=10.0, g=1.0)
    print("1. Wide dish, uniform field (Gollwitzer et al. 2007, arXiv:nlin/0604009)")
    print(f"   threshold  model {threshold_B(p):.2f} mT   measured 16.75 mT   their linear theory 17.22 mT")
    print(f"   wavelength model {2e3*math.pi/stability(threshold_B(p)*1e-3,0,.01,p)[1]:.2f} mm   theirs 9.98 mm")
    q = dict(p, radius=14.85, depth=9.22)
    t = threshold_B(q)
    print("2. 29.7 mm vessel, uniform field (Gollwitzer et al. 2009, arXiv:0904.3864)")
    print(f"   threshold  model {t:.2f} mT   measured about 16 mT")
    print(f"   spikes     model {predict(**dict(q, B=t*1.03))['count']}   measured 1")
    print("3. Parabolic flight, 1 cm3 magnet 8 mm below 0.1 ml of W40 (Chong et al. 2012, AIP Advances 2, 012138)")
    print("   cube treated as an equal-area cylinder, 4 cm square cell as an equal-area circle; Br 1.2 T and chi0 1 assumed")
    a, L = 5.64, 10.0
    c = dict(source="magnet", mag_radius=a, mag_len=L, mag_surface=600 * L / math.hypot(a, L), gap=8.0, depth=1e2 / 1600,
             radius=22.57, Bsat=38.0, rho=1400.0, sigma=28.0, chi0=1.0)
    for g, seen in ((0.01, "29 and 25"), (1.0, "28 and 19"), (1.8, "25 and 17")):
        o = predict(**dict(c, g=g)); print(f"   {g:>4} g   model {o['count']:>3} spikes   counted {seen}")

# ---------------------------------------------------------------- command line

COLS = ("count", "density", "spacing", "wavelength", "height", "B_surface", "S", "G_eff", "grow_time")
HEAD = ("spikes", "per_cm2", "spacing_mm", "wavelength_mm", "height_mm", "B_mT", "S", "g_eff", "grow_s")

def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    for k, v in DEFAULTS.items():
        if isinstance(v, bool): ap.add_argument("--" + k, action="store_true")
        elif k == "source": ap.add_argument("--source", choices=("magnet", "uniform"), default=v)
        else: ap.add_argument("--" + k, type=float, default=v)
    ap.add_argument("--sweep", nargs=4, metavar=("NAME", "FROM", "TO", "STEPS"))
    ap.add_argument("--csv", metavar="FILE")
    ap.add_argument("--check", action="store_true")
    a = vars(ap.parse_args())
    sweep, out, chk = a.pop("sweep"), a.pop("csv"), a.pop("check")
    if chk: return check()
    if not sweep:
        o = predict(**a); t = threshold_B(a)
        print(f"Spikes predicted      {o['count']}")
        if o["count"]:
            print(f"Spike spacing         {o['spacing']:.1f} mm (critical wavelength {o['wavelength']:.1f} mm)")
            print(f"Density where they form {o['density']:.2f} per cm2")
            print(f"Tallest spike         about {o['height']:.1f} mm{'  (limited by the fluid depth)' if o['capped'] else ''}")
        print(f"Field at the surface  {o['B_surface']:.1f} mT on the axis")
        print(f"Threshold, uniform    {'none' if t is None else format(t, '.1f') + ' mT'}")
        print(f"Drive / threshold S   {o['S']:.2f}  (spikes need more than 1)")
        print(f"Effective gravity     {o['G_eff']:.2f} g at the surface, with the magnet's pull")
        if not o["converged"]: print("Warning: the resting shape did not converge")
        return
    name, lo, hi, n = sweep[0], float(sweep[1]), float(sweep[2]), int(sweep[3])
    if name not in DEFAULTS or isinstance(DEFAULTS[name], (str, bool)): sys.exit(f"Cannot sweep {name!r}")
    rows = []
    for i in range(n):
        v = lo + (hi - lo) * i / max(n - 1, 1)
        o = predict(**dict(a, **{name: v}))
        rows.append([round(v, 4)] + ["" if o[c] is None else round(o[c], 4) for c in COLS])
    print("  ".join(f"{h:>13}" for h in (name,) + HEAD))
    for r in rows: print("  ".join(f"{c:>13}" for c in r))
    if out:
        with open(out, "w", newline="") as f: csv.writer(f).writerows([(name,) + HEAD] + rows)
        print("saved", out)

if __name__ == "__main__": main()
