"""dampforgel.py: Kalliope aus Dampfpfeifen fuer das Showzelt, denn in den freien Klaengen steckt keine brauchbare"""

import numpy as np
from scipy.signal import butter, sosfilt

SR = 48000
HZ = lambda p: 440 * 2 ** ((p - 69) / 12)


def dampforgel(ob=((1, 1.0), (2, 0.22), (3, 0.30), (4, 0.06), (5, 0.10), (7, 0.04)), hauch=0.10, anblasen=0.55, versch=9, leier=(1.1, 0.03)):
    """Kalliope: gedackte Dampfpfeifen, kraeftig angeblasen, leicht verstimmt, mit Hauch"""

    def f(E, N, s):
        out = np.zeros((N + SR, 2))
        r = np.random.default_rng(6)
        vst = {}
        for t, d, p, v, bg, vb in E:
            ce = vst.setdefault(p, r.normal(0, versch))
            f0 = HZ(p + ce / 100)
            n = int((d + 0.09) * SR)
            u = np.arange(n) / SR
            w = (v / 100) ** 0.8
            an = 0.018 + 0.012 * np.random.default_rng(p).random()
            e = (1 - np.exp(-u / an)) * np.where(u < d, 1, np.exp(-(u - d) / 0.022))
            g = 1 + leier[1] * 0.06 * np.sin(2 * np.pi * leier[0] * (t + u)) - 0.018 * np.exp(-u / 0.020)
            ph = 2 * np.pi * np.cumsum(f0 * g) / SR
            x = np.zeros(n)
            for m, a in ob:
                if f0 * m < 14000:
                    x += a * np.sin(m * ph + m * 0.7) * (1 + (0.8 if m > 1 else 0) * anblasen * np.exp(-u / 0.03))
            b = r.normal(0, 1, n)
            lo, hi = min(f0 * 0.9, 9000), min(f0 * 3.4, 16000)
            b = sosfilt(butter(1, [lo, hi], 'band', fs=SR, output='sos'), b)
            b /= np.std(b) + 1e-9
            x = x * e + b * e * hauch * (1 + 3 * anblasen * np.exp(-u / 0.025))
            x *= w * (1 + 0.05 * np.sin(2 * np.pi * 7.3 * (t + u)))
            i = int(t * SR)
            pn = 0.5 + 0.2 * np.sin(p * 1.3)
            m = min(n, len(out) - i)
            out[i : i + m, 0] += x[:m] * np.cos(pn * np.pi / 2)
            out[i : i + m, 1] += x[:m] * np.sin(pn * np.pi / 2)
        return out[:N]

    return f
