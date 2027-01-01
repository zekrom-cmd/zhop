# Zeichnet Wellenform und Spektrogramm und misst, was man sonst hören würde.
import sys, os, numpy as np
from scipy.io import wavfile
from scipy import signal
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
out, files = sys.argv[1], sys.argv[2:]
BANDS = [(20, 80, 'sub'), (80, 250, 'bass'), (250, 1000, 'mitte'), (1000, 4000, 'präsenz'), (4000, 10000, 'höhe'), (10000, 20000, 'luft')]
def kw(x, sr):  # K-Bewertung (BS.1770)
    b = signal.lfilter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585], x)
    return signal.lfilter([1, -2, 1], [1, -1.99004745483398, 0.99007225036621], b)
n = len(files); cols = min(4, n); rows = -(-n // cols)
fig, ax = plt.subplots(rows * 2, cols, figsize=(4.6 * cols, 3.9 * rows), squeeze=False, gridspec_kw={'height_ratios': [1, 2.2] * rows})
print(f"{'klang':26s} {'dauer':>6s} {'peak':>5s} {'LUFS-M':>7s} {'crest':>5s} {'-20dB':>6s} {'-40dB':>6s} {'schwer':>6s}  " + ' '.join(f'{b[2]:>7s}' for b in BANDS) + '  (Anteil dB)')
for i, f in enumerate(files):
    sr, d = wavfile.read(f); d = d.astype(float) / 32768; st = d.ndim > 1; m = d.mean(1) if st else d
    name = os.path.basename(f)[:-4]; pk = np.abs(d).max() or 1e-9
    ch = [d[:, 0], d[:, 1]] if st else [d]
    w = int(sr * 0.1); en = sum(np.convolve(np.pad(kw(c, sr) ** 2, (0, w)), np.ones(w) / w, 'valid') for c in ch) / len(ch) * (2 if st else 1)
    lufs = -0.691 + 10 * np.log10(en.max() + 1e-12)
    e = np.abs(signal.hilbert(m)); k = max(1, int(sr * 0.004)); e = np.convolve(e, np.ones(k) / k, 'same'); p = e.argmax()
    def until(db): q = np.where(e > e.max() * 10 ** (db / 20))[0]; return (q[-1] - p) / sr if len(q) else 0
    S = np.abs(np.fft.rfft(m * 1.0, max(len(m), 8192))) ** 2; fr = np.fft.rfftfreq(max(len(m), 8192), 1 / sr); tot = S.sum() + 1e-12
    cen = (S * fr).sum() / tot; bands = [10 * np.log10(S[(fr >= a) & (fr < b)].sum() / tot + 1e-9) for a, b, _ in BANDS]
    rms = np.sqrt((m[max(0, p - 200):p + int(sr * 0.05)] ** 2).mean() + 1e-12)
    print(f"{name:26s} {len(m)/sr:6.2f} {pk:5.2f} {lufs:7.1f} {20*np.log10(pk/rms):5.1f} {until(-20):6.3f} {until(-40):6.3f} {cen:6.0f}  " + ' '.join(f'{b:7.1f}' for b in bands) + ('  stereo' if st else ''))
    r, c = divmod(i, cols); a, b = ax[r * 2][c], ax[r * 2 + 1][c]; t = np.arange(len(m)) / sr
    a.plot(t, m, lw=.4, color='#2467a8'); a.set_ylim(-1.05, 1.05); a.set_xlim(0, t[-1]); a.set_title(name, fontsize=9); a.tick_params(labelsize=6)
    ff, tt, Z = signal.spectrogram(m, sr, nperseg=min(1024, max(64, len(m) // 4)), noverlap=min(1024, max(64, len(m) // 4)) * 7 // 8, mode='magnitude')
    Z = 20 * np.log10(Z + 1e-7); b.pcolormesh(tt, ff + 20, Z, vmin=Z.max() - 75, vmax=Z.max(), cmap='magma', shading='auto'); b.set_yscale('log'); b.set_ylim(40, 20000); b.set_xlim(0, t[-1]); b.tick_params(labelsize=6)
for i in range(n, rows * cols): r, c = divmod(i, cols); ax[r * 2][c].axis('off'); ax[r * 2 + 1][c].axis('off')
plt.tight_layout(); plt.savefig(out, dpi=80); print('Bild:', out)
