"""synth.py: eigene Synthesizer fuer die Neon-Nacht (Saegezahn/Puls mit Leiterfilter, FM-Glocken, Theremin, Trommeln mit abgeschnittenem Hall)"""

from werk import *
from numba import njit
from scipy.signal import butter, sosfilt, fftconvolve


@njit(cache=True, fastmath=True)
def _stimme(f, det, gew, phs, wsaw, wpul, pw, sub, cut, res, sr):  # f, cut je Abtastwert; det Verstimmung als Faktor
    n = len(f)
    y = np.zeros(n)
    ph = phs.copy()
    sp = 0.0
    a = b = c = d = 0.0
    for i in range(n):
        x = 0.0
        for k in range(len(det)):
            dt = f[i] * det[k] / sr
            p = ph[k]
            v = 0.0
            w = 2 * p - 1  # Saegezahn mit PolyBLEP
            if p < dt:
                t = p / dt
                w -= t + t - t * t - 1
            elif p > 1 - dt:
                t = (p - 1) / dt
                w -= t * t + t + t + 1
            v += wsaw * w
            if wpul > 0:
                q = 1.0 if p < pw else -1.0
                u = p + 1 - pw
                u -= int(u)
                if p < dt:
                    t = p / dt
                    q += t + t - t * t - 1
                elif p > 1 - dt:
                    t = (p - 1) / dt
                    q += t * t + t + t + 1
                if u < dt:
                    t = u / dt
                    q -= t + t - t * t - 1
                elif u > 1 - dt:
                    t = (u - 1) / dt
                    q -= t * t + t + t + 1
                v += wpul * q
            x += gew[k] * v
            p += dt
            ph[k] = p - int(p)
        if sub > 0:
            x += sub * np.sin(2 * np.pi * sp)
            sp += f[i] * 0.5 / sr
            sp -= int(sp)
        g = 1 - np.exp(-2 * np.pi * min(cut[i], sr * 0.42) / sr)
        e = np.tanh((x - res * 3.6 * d) * 0.7) / 0.7
        a += g * (e - a)
        b += g * (a - b)
        c += g * (b - c)
        d += g * (c - d)
        y[i] = d
    return y


def klang(
    a=0.004,
    d=0.15,
    su=0.6,
    r=0.08,
    cut=(300, 2500, 0.12),
    res=0.25,
    ver=(-0.07, 0, 0.07),
    puls=0,
    saw=1,
    pw=0.5,
    sub=0,
    gleit=0,
    vib=(0, 0, 0.25),
    anschlag=0.5,
    lfo=(0, 0),
    seed=1,
):
    def f(E, N, s):
        out = np.zeros((N, 2))
        rg = np.random.default_rng(seed)
        vor = None
        ver_ = np.array(ver, float)
        for t, du, p, v, bg, vb in E:
            i = int(t * SR)
            n = int((du + r * 5) * SR)
            m = min(n, N - i)
            if m <= 0:
                continue
            u = np.arange(m) / SR
            pit = np.full(m, float(p))
            if gleit and vor is not None and t - vor[1] < 0.12:
                pit += (vor[0] - p) * np.exp(-u / gleit)
            if bg:
                pit += np.interp(u / s.tk, [x[0] for x in bg], [x[1] for x in bg])
            if vib[0]:
                pit += vib[1] * np.sin(2 * np.pi * vib[0] * u) * np.clip((u - vib[2]) / 0.3, 0, 1)
            vor = (p, t + du)
            hz = 440 * 2 ** ((pit - 69) / 12)
            w = (v / 100) ** 1.2
            en = np.minimum(1, u / max(a, 1e-4)) * (su + (1 - su) * np.exp(-np.maximum(0, u - a) / d))
            en = en * np.where(u < du, 1, np.exp(-(u - du) / r))
            en *= w
            c = cut[0] + cut[1] * np.exp(-u / cut[2]) * (1 - anschlag + anschlag * w)
            if lfo[0]:
                c = c * (1 + lfo[1] * np.sin(2 * np.pi * lfo[0] * (t + u)))
            for ch in (0, 1):
                dv = 2 ** ((ver_ * (1 if ch == 0 else -1) + rg.normal(0, 0.006, len(ver_))) / 12)
                out[i : i + m, ch] += (
                    _stimme(hz, dv, np.ones(len(ver_)) / len(ver_) ** 0.6, rg.random(len(ver_)), float(saw), float(puls), pw, float(sub), c, res, float(SR))
                    * en
                )
        return out

    return f


def fm(ver=3.5, ind=2.2, ab=1.1, mab=0.35, zusatz=0.3):  # Glocke/Zupfer
    def f(E, N, s):
        out = np.zeros((N, 2))
        rg = np.random.default_rng(4)
        for t, du, p, v, bg, vb in E:
            i = int(t * SR)
            m = min(int((ab * 4) * SR), N - i)
            if m <= 0:
                continue
            u = np.arange(m) / SR
            hz = 440 * 2 ** ((p - 69) / 12)
            w = v / 100
            e = np.exp(-u / ab) * np.minimum(1, u / 0.002) * np.minimum(1, (ab * 4 - u) / 0.05)
            q = np.sin(2 * np.pi * hz * u + ind * w * np.exp(-u / mab) * np.sin(2 * np.pi * hz * ver * u)) + zusatz * np.sin(
                2 * np.pi * hz * 2.003 * u
            ) * np.exp(-u / (ab * 0.5))
            x = 0.5 + 0.32 * np.sin(p * 1.7)
            out[i : i + m, 0] += q * e * w * np.cos(x * np.pi / 2)
            out[i : i + m, 1] += q * e * w * np.sin(x * np.pi / 2)
        return out

    return f


def theremin(E, N, s):
    T = N // 480 + 2
    f = np.zeros(T)
    a = np.zeros(T)
    vor = None
    for t, d, p, v, bg, vb in E:
        i, j = int(t * 100), min(T, int((t + d) * 100))
        k = np.arange(j - i) / 100
        pit = np.full(j - i, float(p))
        if vor is not None and t - vor[1] < 0.2:
            pit += (vor[0] - p) * np.exp(-((k / 0.09) ** 1.3))
        f[i:j] = pit
        a[i:j] = v / 100 * np.minimum(1, (k + 0.02) / 0.12) * np.minimum(1, (len(k) / 100 - k) / 0.10 + 0.35)
        vor = (p, t + d)
    idx = np.maximum.accumulate(np.where(f > 0, np.arange(T), 0))
    f = f[idx]
    f[f == 0] = 76
    a = uniform_filter1d(a, 9)
    f = uniform_filter1d(f, 5)
    x = np.arange(N) / 480
    F = np.interp(x, np.arange(T), f)
    A = np.interp(x, np.arange(T), a)
    tt = np.arange(N) / SR
    F = F + 0.15 * np.sin(2 * np.pi * 5.3 * tt)
    ph = 2 * np.pi * np.cumsum(440 * 2 ** ((F - 69) / 12)) / SR
    y = A * (np.sin(ph) + 0.22 * np.sin(2 * ph) + 0.10 * np.sin(3 * ph) + 0.04 * np.sin(4 * ph))
    return np.stack([y, y], 1)


def _hits(E, N, mach):
    out = np.zeros((N, 2))
    C = {}
    for t, d, p, v, *_ in E:
        if p not in C:
            C[p] = mach(p)
        x = C[p]
        i = int(t * SR)
        m = min(len(x), N - i)
        if m > 0:
            out[i : i + m] += x[:m] * (v / 100) ** 1.4
    return out


def kick(E, N, s):
    def m(p):
        u = np.arange(int(0.42 * SR)) / SR
        f = 46 + 120 * np.exp(-u / 0.028)
        x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-u / 0.16) * np.minimum(1, (0.42 - u) / 0.03)
        k = np.random.default_rng(1).normal(0, 1, len(u)) * np.exp(-u / 0.0025) * 0.35
        x = np.tanh((x * 1.5 + k) * 1.3)
        return np.stack([x, x], 1)

    return _hits(E, N, m)


def _tor(x, laenge, seed):  # 80er-Hall: laut, dann abrupt zu
    r = np.random.default_rng(seed)
    n = int(laenge * SR)
    u = np.arange(n) / SR
    h = (
        np.stack([sosfilt(butter(2, [350, 7500], 'band', fs=SR, output='sos'), r.normal(0, 1, n)) for _ in (0, 1)], 1)
        * (np.exp(-u / 0.5) * np.minimum(1, (laenge - u) / 0.012))[:, None]
    )
    h /= np.sqrt((h**2).sum(0))
    return np.stack([fftconvolve(x[:, c], h[:, c]) for c in (0, 1)], 1)


def snare(E, N, s):
    def m(p):
        r = np.random.default_rng(p)
        u = np.arange(int(0.30 * SR)) / SR
        k = np.sin(2 * np.pi * np.cumsum(185 + 90 * np.exp(-u / 0.012)) / SR) * np.exp(-u / 0.075)
        ra = sosfilt(butter(2, 1300, 'high', fs=SR, output='sos'), r.normal(0, 1, len(u))) * np.exp(-u / 0.10)
        x = np.tanh(k * 1.1 + ra * 0.75)
        x = np.stack([x, x], 1)
        if p == 39:
            ra = sosfilt(butter(2, [900, 4500], 'band', fs=SR, output='sos'), r.normal(0, 1, len(u)))
            e = sum(np.where(u >= o, np.exp(-(u - o) / (0.008 if o < 0.03 else 0.09)), 0) for o in (0, 0.011, 0.022, 0.033))
            x = np.stack([ra * e, ra * e], 1)
        g = _tor(x, 0.24, p)
        y = np.zeros((max(len(x), len(g)), 2))
        y[: len(x)] += x
        y[: len(g)] += g * 0.55
        return y / abs(y).max()

    return _hits(E, N, m)


def hats(E, N, s):
    def m(p):
        r = np.random.default_rng(p)
        la = 0.05 if p in (42, 44) else 0.28
        u = np.arange(int(la * 4 * SR)) / SR
        x = sum(np.sign(np.sin(2 * np.pi * f * u + q)) for q, f in enumerate((2370, 3110, 4370, 5430, 6570, 8010))) * 0.12 + r.normal(0, 0.6, len(u))
        x = sosfilt(butter(4, 7200, 'high', fs=SR, output='sos'), x) * np.exp(-u / la)
        return np.stack([x, x], 1)

    if any(e[2] == 49 for e in E):
        pass
    return _hits(E, N, m)


def becken(E, N, s):
    def m(p):
        r = np.random.default_rng(p)
        u = np.arange(int(2.2 * SR)) / SR
        o = [
            sosfilt(
                butter(2, 3000, 'high', fs=SR, output='sos'),
                sum(np.sign(np.sin(2 * np.pi * f * u + q + c)) for q, f in enumerate((1870, 2610, 3370, 4430, 5570, 7010))) * 0.1 + r.normal(0, 0.7, len(u)),
            )
            * np.exp(-u / 0.5)
            for c in (0, 1)
        ]
        return np.stack(o, 1) * np.minimum(1, (2.2 - u) / 0.2)[:, None]

    return _hits(E, N, m)


def toms(E, N, s):
    def m(p):
        u = np.arange(int(0.5 * SR)) / SR
        f0 = 440 * 2 ** ((p - 69) / 12)
        x = np.sin(2 * np.pi * np.cumsum(f0 * (1 + 0.9 * np.exp(-u / 0.03))) / SR) * np.exp(-u / 0.17) + np.random.default_rng(p).normal(
            0, 0.25, len(u)
        ) * np.exp(-u / 0.02)
        x = np.stack([x, x], 1)
        g = _tor(x, 0.26, p)
        y = np.zeros((len(g), 2))
        y[: len(x)] += x
        y += g * 0.5
        w = np.clip((p - 47) / 14, -0.6, 0.6)
        return y / abs(y).max() * np.array([1 - w * 0.6, 1 + w * 0.6])

    return _hits(E, N, m)


def rauschen(E, N, s):  # Anstieg/Abfall aus gefiltertem Rauschen; p>=60 steigend
    out = np.zeros((N, 2))
    r = np.random.default_rng(8)
    for t, d, p, v, *_ in E:
        n = int(d * SR)
        i = int(t * SR)
        u = np.arange(n) / n
        h = u if p >= 60 else 1 - u
        c = 300 * 2 ** (4.6 * h)
        for ch in (0, 1):
            z = r.normal(0, 1, n)
            m = min(n, N - i)
            out[i : i + m, ch] += (_filt(z, c, 0.55, float(SR)) * (h**1.6) * np.minimum(1, (1 - u) * n / SR / 0.02) * v / 100)[:m]
    return out


@njit(cache=True, fastmath=True)
def _filt(x, cut, res, sr):
    a = b = 0.0
    y = np.zeros(len(x))
    for i in range(len(x)):
        f = 2 * np.sin(np.pi * min(cut[i], 9000) / sr)
        h = x[i] - a - (1 - res) * 1.6 * b
        b += f * h
        a += f * b
        y[i] = b
    return y


def laser(E, N, s):  # kurze "Piu"-Laute
    out = np.zeros((N, 2))
    for t, d, p, v, *_ in E:
        n = int(d * SR)
        i = int(t * SR)
        u = np.arange(n) / SR
        f = 440 * 2 ** ((p - 69) / 12) * (1 + 5 * np.exp(-u / (d * 0.22)))
        y = np.sign(np.sin(2 * np.pi * np.cumsum(f) / SR)) * 0.5 * np.exp(-u / (d * 0.4)) * v / 100
        m = min(n, N - i)
        out[i : i + m] += y[:m, None]
    return out


def dazu(s, name, fn, v):
    s.S[name] = dict(sf='', bank=0, prog=0, n=[], synth=(fn, v))
    return s.S[name]['n']
