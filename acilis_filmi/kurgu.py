"""Çekimleri sıraya dizer, yazıyı ve kararmayı ekler, H.264 yazar.

  1) python kurgu.py hazirla   -> kurgu/0000.png ...
  2) blender -b --factory-startup -P kurgu.py -- kodla

SITE=1 ortam değişkeniyle yazısız ve kararmasız sürüm çıkar: sitede onları
giris.css çiziyor ki yazı her ekranda net kalsın, slogan render istemesin.
KAYNAK (taslak | final) ve CIKTI (dosya adı) da ortamdan geliyor.
"""
import os, sys
B = os.path.dirname(os.path.abspath(__file__))
SIRA = ((2, 86), (4, 34), (3, 48))
PAY = 14                          # erime süresi (kare): ~0,6 sn
SITE = os.environ.get("SITE") == "1"
KAYNAK = os.environ.get("KAYNAK", "taslak"); CIKTI = os.environ.get("CIKTI", "taslak.mp4")
SLOGAN = os.environ.get("SLOGAN", "Bahçeniz kendine bakar.")
if "kodla" in sys.argv:
    import bpy
    S = bpy.context.scene; ad = sorted(os.listdir(os.path.join(B, "kurgu")))
    im = bpy.data.images.load(os.path.join(B, "kurgu", ad[0])); S.render.resolution_x, S.render.resolution_y = im.size
    S.render.resolution_percentage = 100; S.render.fps = 24; S.frame_start, S.frame_end = 1, len(ad)
    q = S.sequence_editor_create(); k = q.strips.new_image("film", os.path.join(B, "kurgu", ad[0]), 1, 1)
    for a in ad[1:]: k.elements.append(a)
    k.frame_final_duration = len(ad)
    S.view_settings.view_transform = "Standard"
    i = S.render.image_settings
    if hasattr(i, "media_type"): i.media_type = "VIDEO"
    i.file_format = "FFMPEG"; f = S.render.ffmpeg
    f.format = "MPEG4"; f.codec = "H264"; f.constant_rate_factor = os.environ.get("KALITE", "HIGH"); f.gopsize = 24
    S.render.use_file_extension = False; S.render.filepath = os.path.join(B, CIKTI)
    bpy.ops.render.render(animation=True)
    # Dizin (moov) dosyanın sonunda kalıyor ve tarayıcı bütün dosya inmeden
    # oynatamıyordu; başa alınıyor, içindeki konumlar da o kadar kaydırılıyor.
    import struct
    y = S.render.filepath; b = open(y, "rb").read(); k = []; i = 0
    while i < len(b):
        u = struct.unpack(">I", b[i:i + 4])[0]; t = b[i + 4:i + 8]
        if u == 1: u = struct.unpack(">Q", b[i + 8:i + 16])[0]
        k.append((t, b[i:i + (u or len(b) - i)])); i += u or len(b)
    m = bytearray(dict(k)[b"moov"])
    if [t for t, _ in k].index(b"moov") > [t for t, _ in k].index(b"mdat"):
        for ad, bic, en in ((b"stco", ">I", 4), (b"co64", ">Q", 8)):
            p = m.find(ad)
            while p >= 0:
                for q in range(struct.unpack(">I", m[p + 8:p + 12])[0]):
                    o = p + 12 + q * en; m[o:o + en] = struct.pack(bic, struct.unpack(bic, m[o:o + en])[0] + len(m))
                p = m.find(ad, p + 4)
        open(y, "wb").write(k[0][1] + bytes(m) + b"".join(v for t, v in k[1:] if t != b"moov"))
else:
    from PIL import Image, ImageDraw, ImageFilter, ImageFont
    import numpy as np
    os.makedirs(os.path.join(B, "kurgu"), exist_ok=True)
    yum = lambda t, a, b: (lambda x: x * x * (3 - 2 * x))(max(0., min(1., (t - a) / (b - a))))
    n = 0; G = np.random.default_rng(1)
    oku = lambda c, f: Image.open(os.path.join(B, KAYNAK, f"c{c}_{f:04d}.png")).convert("RGB")
    for s, (c, u) in enumerate(SIRA):
        for f in range(u):
            im = oku(c, f); w, h = im.size
            if s and f < PAY:                          # önceki çekim yürümeye devam ederken eriyor
                es, eu = SIRA[s - 1]; e = (np.asarray(oku(es, eu + f)) / 255.) ** 2.2; y_ = (np.asarray(im) / 255.) ** 2.2
                t = yum(f, -1, PAY); im = Image.fromarray((((e * (1 - t) + y_ * t) ** (1 / 2.2)) * 255).astype(np.uint8))
            if c == 3 and not SITE:
                k = yum(f, 32, 47)                     # son kare giriş ekranının zemini
                if k: im = Image.blend(im.filter(ImageFilter.GaussianBlur(k * h / 45)), Image.new("RGB", (w, h), (16, 17, 16)), .58 * k)
            a = np.asarray(im).astype(np.float32)
            y, x = np.mgrid[-1:1:h * 1j, -1:1:w * 1j]; a *= (1 - .20 * np.clip(x * x * .6 + y * y * .5, 0, 1) ** 1.5)[..., None]
            a += G.normal(0, 2.2, (h, w, 1))           # ince film greni
            im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
            if n < 14: im = Image.blend(Image.new("RGB", (w, h), (16, 17, 16)), im, yum(n, -1, 14))
            if c == 3 and f >= 21 and not SITE:
                kat = Image.new("RGBA", (w, h)); d = ImageDraw.Draw(kat); p = yum(f, 21, 34)
                F1 = ImageFont.truetype("C:/Windows/Fonts/segoeuisl.ttf", int(h * .125)); F2 = ImageFont.truetype("C:/Windows/Fonts/segoeui.ttf", int(h * .046))
                X = int(w * .50); ar = h * (.030 - .012 * p)     # harfler otururken aralığı daralıyor
                for q in "FİLİZ":
                    d.text((X, h * .40), q, font=F1, fill=(255, 255, 255, int(255 * p))); X += d.textlength(q, font=F1) + ar
                d.text((w * .503, h * .585), SLOGAN, font=F2, fill=(255, 255, 255, int(225 * yum(f, 27, 39))))
                golge = Image.new("RGBA", (w, h), (0, 0, 0, 0)); golge.putalpha(kat.getchannel("A").filter(ImageFilter.GaussianBlur(h / 40)).point(lambda v: int(v * .6)))
                im = Image.alpha_composite(Image.alpha_composite(im.convert("RGBA"), golge), kat).convert("RGB")
            im.save(os.path.join(B, "kurgu", f"{n:04d}.png")); n += 1
    print(n, "kare")
