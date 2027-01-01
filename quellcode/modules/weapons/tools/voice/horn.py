# Macht aus der sauberen Stimme einen Trichterlautsprecher am Kai: python -I horn.py <ordner>
# Der Ordner enthält jobs.json [{ name }] und je Aufnahme <name>.in (float32, 16 kHz, aber zum Abspielen mit 13760 Hz gesprochen). Heraus kommt <name>.out (float32, 11025 Hz).
# Knacken, Rauschen und Echo rechnet voice.js zur Laufzeit dazu, das spart Platz.
# Die Werte sind gemessen, nicht geraten: alle Sätze mit Hafenhall in rosa Rauschen, eine Spracherkennung als Zuhörer.
import json, sys
import numpy as np
from scipy import signal

IN, SR, OUT = 13760, 44100, 11025     # langsamer abgespielt wird aus Picos Frauenstimme ein Mann vom Kai, build.mjs gleicht Tempo und Tonhöhe aus
db = lambda x: 10 ** (np.asarray(x, float) / 20)
butter = lambda n, f, kind: signal.butter(n, f, kind, fs=SR, output='sos')
run = signal.sosfilt


def follow(x, up, down):
    """Hüllkurve: steigt in up Sekunden, fällt in down Sekunden."""
    a, r, e, g = np.exp(-1 / (up * SR)), np.exp(-1 / (down * SR)), 0.0, np.empty(len(x))
    for i, v in enumerate(np.abs(x)):
        e = v + (e - v) * (a if v > e else r); g[i] = e
    return g


def cut(x, head=-54, tail=-26):
    """Ränder. Vorn sehr empfindlich: Pico haucht ein F am Wortanfang 45 dB leiser als den Selbstlaut danach.
    Hinten grob: Der Mann am Mikrofon lässt die Taste los, bevor der letzte Laut verklungen ist."""
    w = int(IN * .004); n = len(x) // w
    e = 20 * np.log10(np.sqrt((np.append(x[0], x[1:] - .6 * x[:-1])[:n * w].reshape(n, w) ** 2).mean(1)) + 1e-9); e -= e.max()
    y = x[np.where(e > head)[0][0] * w:(np.where(e > tail)[0][-1] + 5) * w].copy()
    n = int(IN * .02); y[-n:] *= np.linspace(1, 0, n)
    return y


def ride(x):
    """Halbiert den Pegelumfang, damit auch leise Mitlaute im Gefecht ankommen. Ab -28 dB hebt er nur noch gleichmäßig, sonst wird aus F ein S."""
    l = 20 * np.log10(follow(x, .002, .025) + 1e-9)
    return x * db(np.minimum(l.max() - l, 28) / 2)


def bell(x, f, q, g):
    A, w = 10 ** (g / 40), 2 * np.pi * f / SR; al = np.sin(w) / (2 * q)
    return signal.lfilter([1 + al * A, -2 * np.cos(w), 1 - al * A], [1 + al / A, -2 * np.cos(w), 1 - al / A], x)


def horn(x):
    x = signal.resample_poly(cut(x), 2205, 688)
    x = run(butter(4, 3900, 'lp'), run(butter(2, 340, 'hp'), run(butter(2, 120, 'hp'), x)))
    x = x + 2 * run(butter(1, 1800, 'hp'), x)     # Höhen, dort sitzen die Mitlaute
    x = ride(x / np.percentile(np.abs(x), 99.5)); x /= np.percentile(np.abs(x), 99.5)

    # Kleiner Verstärker am Anschlag: ungleich gebogen, deshalb auch gerade Obertöne
    x = np.tanh(1.6 * x + .18) - np.tanh(.18)

    # Trichter: schmales Band, Buckel vom Horn, dazu Blech, das ein paar Millisekunden nachschwingt
    x = run(butter(2, 480, 'hp'), x)
    for f, q, g in ((620, 1.6, -3), (1080, 3.2, 5.5), (1480, 4, -3), (1920, 3.6, 5), (2750, 3, 3.5)): x = bell(x, f, q, g)
    t = np.arange(int(SR * .03)) / SR
    ring = sum(a * np.sin(2 * np.pi * f * t) * np.exp(-t / tau) for f, tau, a in ((930, .0050, 1), (1390, .0042, -.8), (2130, .0034, .7), (3060, .0026, -.6)))
    x = x + signal.fftconvolve(x, ring / np.sqrt((ring ** 2).sum()))[:len(x)] * .3
    x = run(butter(4, 3900, 'lp'), x)

    x = np.tanh(x / np.percentile(np.abs(x), 99.7) * 1.5)     # am Ende noch einmal dicht, alle Aufnahmen gleich laut
    y = signal.resample_poly(x, OUT, SR, window=('kaiser', 9))
    return (y / np.abs(y).max() * .97).astype(np.float32)


if __name__ == '__main__':
    d = sys.argv[1]
    for j in json.load(open(f'{d}/jobs.json')): horn(np.fromfile(f"{d}/{j['name']}.in", np.float32).astype(float)).tofile(f"{d}/{j['name']}.out")
