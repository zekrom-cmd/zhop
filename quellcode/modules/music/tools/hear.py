# Misst und zeichnet, was man sonst hören würde: python -I hear.py <bild.png> [--yam] a.wav b.wav ...
# Pro Datei: Lautheit (LUFS), Spitze, Bänder, Breite, Tonhöhe. --yam fragt zusätzlich das Hörmodell YAMNet, wonach es klingt
# (Modell: storage.googleapis.com/mediapipe-models/audio_classifier/yamnet/float32/1/yamnet.tflite nach /tmp/yamnet.tflite, dazu pip install ai-edge-litert).
import sys, os, zipfile, numpy as np
from scipy.io import wavfile
from scipy import signal
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
args = sys.argv[1:]; yam = '--yam' in args; args = [a for a in args if a != '--yam']; out, files = args[0], args[1:]
BANDS = [(20, 60, 'sub'), (60, 120, 'bass'), (120, 250, 'tiefm'), (250, 500, 'bauch'), (500, 1000, 'mitte'), (1000, 2000, 'nase'), (2000, 4000, 'präs'), (4000, 8000, 'höhe'), (8000, 16000, 'luft')]
def kw(x):
    b = signal.lfilter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585], x, axis=0)
    return signal.lfilter([1, -2, 1], [1, -1.99004745483398, 0.99007225036621], b, axis=0)
def loud(d, sr):
    e = (kw(d) ** 2).sum(1); w = int(.4 * sr); h = int(.1 * sr)
    if len(e) < w: return -0.691 + 10 * np.log10(e.mean() + 1e-12), -0.691 + 10 * np.log10(e.mean() + 1e-12)
    c = np.concatenate([[0], np.cumsum(e)]); b = np.array([(c[i + w] - c[i]) / w for i in range(0, len(e) - w + 1, h)]); L = -0.691 + 10 * np.log10(b + 1e-12)
    g = b[L > -70]; r = -0.691 + 10 * np.log10(g.mean() + 1e-12) - 10 if len(g) else -70; g = b[L > r]
    return (-0.691 + 10 * np.log10(g.mean() + 1e-12) if len(g) else -70), L.max()
ear = None
if yam:
    from ai_edge_litert.interpreter import Interpreter
    z = zipfile.ZipFile('/tmp/yamnet.tflite'); names = z.read(z.namelist()[0]).decode().split('\n'); ear = Interpreter('/tmp/yamnet.tflite'); ear.allocate_tensors(); I = ear.get_input_details()[0]['index']; O = ear.get_output_details()[0]['index']
def listen(m, sr):
    x = signal.resample_poly(m, 160, 441) if sr == 44100 else signal.resample(m, int(len(m) * 16000 / sr)); x = x / (np.abs(x).max() + 1e-9) * .7; n = 15600; x = np.pad(x, (0, max(0, n - len(x)))); S = []
    for i in range(0, len(x) - n + 1, n // 2): ear.set_tensor(I, x[i:i + n].astype(np.float32)); ear.invoke(); S.append(ear.get_tensor(O)[0])
    s = np.mean(S, 0); return ', '.join(f'{names[k]} {s[k]:.2f}' for k in s.argsort()[::-1][:9] if s[k] > .02)
n = len(files); cols = min(3, n); rows = -(-n // cols)
fig, ax = plt.subplots(rows * 2, cols, figsize=(7.2 * cols if n > 1 else 16, 4.6 * rows), squeeze=False, gridspec_kw={'height_ratios': [1, 2.6] * rows})
print(f"{'datei':14s} {'dauer':>6s} {'spitze':>6s} {'LUFS':>6s} {'max':>6s} {'crest':>5s} {'breite':>6s} {'ton Hz':>7s}  " + ' '.join(f'{b[2]:>5s}' for b in BANDS) + '  (dB, Summe = 0)')
for i, f in enumerate(files):
    sr, d = wavfile.read(f); d = d.astype(float) if d.dtype.kind == 'f' else d / 32768.; d = d if d.ndim > 1 else np.stack([d, d], 1) / np.sqrt(2); m = d.mean(1)
    pk = np.abs(d).max(); L, M = loud(d, sr); rms = np.sqrt((d ** 2).mean() + 1e-12); s = (d[:, 0] - d[:, 1]) / 2; wide = np.sqrt((s ** 2).mean() / ((m ** 2).mean() + 1e-12))
    N = max(len(m), 16384); S = np.abs(np.fft.rfft(m * np.hanning(len(m)) if len(m) > 40000 else m, N)) ** 2; fr = np.fft.rfftfreq(N, 1 / sr); tot = S.sum() + 1e-12; bands = [10 * np.log10(S[(fr >= a) & (fr < b)].sum() / tot + 1e-9) for a, b, _ in BANDS]
    print(f"{os.path.basename(f)[:14]:14s} {len(m)/sr:6.2f} {pk:6.2f} {L:6.1f} {M:6.1f} {20*np.log10(pk/rms):5.1f} {wide:6.2f} {fr[S.argmax()]:7.1f}  " + ' '.join(f'{b:5.0f}' for b in bands))
    if ear: print('               klingt nach:', listen(m, sr))
    r, c = divmod(i, cols); a, b = ax[r * 2][c], ax[r * 2 + 1][c]; t = np.arange(len(m)) / sr; st = max(1, len(m) // 200000)
    a.plot(t[::st], m[::st], lw=.4, color='#2467a8'); a.set_ylim(-1.05, 1.05); a.set_xlim(0, t[-1]); a.set_title(os.path.basename(f), fontsize=9); a.tick_params(labelsize=6)
    w = 2048 if len(m) > 44100 else 1024 if len(m) > 8000 else 512; w = min(w, len(m)); ff, tt, Z = signal.spectrogram(m, sr, nperseg=w, noverlap=min(w - 1, max(w * 3 // 4, w - max(1, len(m) // 1200))), nfft=max(w, 4096), mode='magnitude')
    Z = 20 * np.log10(Z + 1e-8); k = ff >= 25; b.pcolormesh(tt, ff[k], Z[k], vmin=Z.max() - 80, vmax=Z.max(), cmap='magma', shading='auto', rasterized=True); b.set_yscale('log'); b.set_ylim(30, 18000); b.set_xlim(0, t[-1]); b.tick_params(labelsize=6)
for i in range(n, rows * cols): r, c = divmod(i, cols); ax[r * 2][c].axis('off'); ax[r * 2 + 1][c].axis('off')
plt.tight_layout(); plt.savefig(out, dpi=75); print('Bild:', out)
