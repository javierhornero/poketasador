"""Compara modelos de huella con recortes simulados de 151 y Obsidianas (sin entrenar nada)."""
import sys, time
import cv2, numpy as np, timm, torch
import comun as c, sintetico as s

torch.set_num_threads(3)
W, H = 160, 224


def tensor(ims, m, d):
    x = torch.from_numpy(np.stack(ims)[..., ::-1].copy()).permute(0, 3, 1, 2).float() / 255
    return (x - torch.tensor(m).view(1, 3, 1, 1)) / torch.tensor(d).view(1, 3, 1, 1)


@torch.no_grad()
def huellas(red, ims, m, d):
    return np.concatenate([torch.nn.functional.normalize(red(tensor(ims[i:i + 32], m, d)), dim=1).numpy() for i in range(0, len(ims), 32)])


def datos(n=360):
    rng = np.random.default_rng(5)
    occ, ja = c.cartas('es', c.INDICE_OCC), c.cartas('ja', c.INDICE_JA)
    lee = lambda x: c.leer(c.ruta_imagen(x['lang'], x['id']))
    refs = [cv2.resize(lee(x), (W, H), interpolation=cv2.INTER_AREA) for x in occ + ja]
    q, y, a = [], [], []
    for k in rng.integers(0, len(refs), n):
        x = dict((occ + ja)[k])
        if k < len(occ) and rng.random() < .5 and c.ruta_imagen('en', x['id']).exists():
            x['lang'] = 'en'
        ancho = rng.choice([110, 180, 280, 400])
        q.append(cv2.resize(s.recorte(rng, lee(x), ancho), (W, H), interpolation=cv2.INTER_AREA)); y.append(k); a.append(ancho)
    return refs, q, np.array(y), np.array(a), len(occ)


if __name__ == '__main__':
    refs, q, y, a, no = datos()
    for nombre in ['mobilenetv3_small_100', 'mobilenetv3_large_100', 'mobilenetv4_conv_small.e2400_r224_in1k', 'vit_small_patch14_dinov2.lvd142m']:
        k = dict(img_size=(224, 168)) if 'dino' in nombre else {}
        red = timm.create_model(nombre, pretrained=True, num_classes=0, **k).eval()
        cfg = timm.data.resolve_model_data_config(red)
        g = (lambda z: [cv2.resize(i, (168, 224)) for i in z]) if k else (lambda z: z)
        R = huellas(red, g(refs), cfg['mean'], cfg['std']); t = time.time(); Q = huellas(red, g(q), cfg['mean'], cfg['std']); t = (time.time() - t) / len(q)
        S = Q @ R.T
        S[(y < no)[:, None] != (np.arange(len(refs)) < no)[None]] = -1
        ok = S.argmax(1) == y
        t4 = (np.argsort(-S, 1)[:, :4] == y[:, None]).any(1)
        print(f"{nombre:42s} top1 {ok.mean():.1%} top4 {t4.mean():.1%} por ancho {[f'{w}:{ok[a==w].mean():.0%}' for w in (110,180,280,400)]} {t*1000:.0f} ms/carta (PC cargado) dim {R.shape[1]}", flush=True)
