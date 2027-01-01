# Lautheit und Klangfarbe von WAVs messen, damit man Spuren vergleichen kann.
#   python loud.py a.wav b.wav ...                          Tabelle: LUFS über alles, LUFS der lautesten Schläge (100 ms), dB je Frequenzband
#   python loud.py --bild ziel.png a.wav [von bis] ["10:Runde,50:Tod"]   Verlauf über die Zeit: Welle, Lautheit, Spektrogramm
import sys, numpy as np, soundfile as sf
from scipy.signal import lfilter, butter, sosfilt
def kweight(x, sr):
    f0, G, Q = 1681.974450955533, 3.999843853973347, 0.7071752369554196
    K = np.tan(np.pi * f0 / sr); Vh = 10 ** (G / 20); Vb = Vh ** 0.4996667741545416; a0 = 1 + K / Q + K * K
    x = lfilter([(Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0], [1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0], x, axis=0)
    f0, Q = 38.13547087602444, 0.5003270373238773; K = np.tan(np.pi * f0 / sr); a0 = 1 + K / Q + K * K
    return lfilter([1, -2, 1], [1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0], x, axis=0)
def windows(x, sr, sec, hop):
    y = kweight(x, sr); n = int(sec * sr); h = int(hop * sr); c = np.cumsum(np.vstack([np.zeros((1, y.shape[1])), y ** 2]), 0)
    return ((c[n::h] - c[:-n:h][:len(c[n::h])]) / n).sum(1)
db = lambda p: -0.691 + 10 * np.log10(p + 1e-12)
def lufs(x, sr):
    p = windows(x, sr, .4, .1); L = db(p); g = p[L > -70]
    if not len(g): return -99
    g = p[(L > -70) & (L > db(g.mean()) - 10)]; return db(g.mean())
punch = lambda x, sr: db(np.percentile(windows(x, sr, .1, .025), 97))
BANDS = [(30, 80), (80, 200), (200, 500), (500, 1000), (1000, 2000), (2000, 4000), (4000, 8000), (8000, 16000)]
def table(files):
    print('%-26s %6s %6s |' % ('Datei', 'LUFS', 'Schlag'), ' '.join('%6s' % (f'{a}' if a < 1000 else f'{a//1000}k') for a, b in BANDS))
    for f in files:
        x, sr = sf.read(f, always_2d=True)
        S = [10 * np.log10((sosfilt(butter(4, [a, min(b, sr * .49)], 'band', fs=sr, output='sos'), x, axis=0) ** 2).mean() + 1e-12) for a, b in BANDS]
        print('%-26s %6.1f %6.1f |' % (f.split('/')[-1], lufs(x, sr), punch(x, sr)), ' '.join('%6.1f' % v for v in S))
def picture(png, f, a=0, b=None, marks=''):
    import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
    x, sr = sf.read(f, always_2d=True); b = b or len(x) / sr; x = x[int(a * sr):int(b * sr)]; l = db(windows(x, sr, .4, .05)); t = np.arange(len(x)) / sr + a
    fig, ax = plt.subplots(3, 1, figsize=(16, 9), gridspec_kw={'height_ratios': [1, 1.2, 3.4]}, sharex=True)
    ax[0].plot(t[::20], x[::20].mean(1), lw=.3); ax[0].set_ylim(-1, 1); ax[1].plot(np.arange(len(l)) * .05 + a + .2, l); ax[1].set_ylim(-50, -5); ax[1].grid(alpha=.3); ax[1].set_ylabel('Lautheit 0,4 s')
    m = x.mean(1); N = 4096; H = max(256, len(m) // 2400); w = np.hanning(N); S = 20 * np.log10(np.array([np.abs(np.fft.rfft(m[i:i + N] * w)) for i in range(0, len(m) - N, H)]).T + 1e-6)
    ax[2].pcolormesh(np.arange(S.shape[1]) * H / sr + a + N / 2 / sr, np.fft.rfftfreq(N, 1 / sr)[1:], S[1:], vmin=S.max() - 85, vmax=S.max(), cmap='magma', shading='auto'); ax[2].set_yscale('log'); ax[2].set_ylim(30, 20000)
    for k in filter(None, marks.split(',')):
        s, n = k.split(':'); [q.axvline(float(s), color='c', lw=.8) for q in ax]; ax[0].text(float(s), 1.05, n, fontsize=8, rotation=20)
    plt.tight_layout(); plt.savefig(png, dpi=75)
if __name__ == '__main__':
    A = sys.argv[1:]
    if A[0] == '--bild': r = A[3:]; picture(A[1], A[2], *(map(float, r[:2]) if len(r) > 1 else ()), **({'marks': r[-1]} if r and ':' in r[-1] else {}))
    else: table(A)
