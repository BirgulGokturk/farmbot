"""Açılış filmi "İlk Işık" — deneme kareleri.

Robot `robot.json`dan geliyor (robot_aktar.js, yani panelin kendi modeli).
Bitki, toprak ve arazi burada üretiliyor; dışarıdan hazır model ya da doku
indirilmiyor, lisans sorusu doğmasın diye.

Kullanım:
  blender -b --factory-startup -P sahne.py -- --kare 2 --olcek 50 --ornek 96 --cikti kareler/x.png
Eksenler: Blender Z yukarı, güneş +Y'de, toprak yüzeyi z=0, zemin z=-0.21.
"""
import argparse, json, math, os, random, sys, time
import bpy, bmesh
from mathutils import Matrix, Vector, noise

ap = argparse.ArgumentParser()
ap.add_argument("--kare", type=int, default=2)
ap.add_argument("--olcek", type=int, default=50)
ap.add_argument("--ornek", type=int, default=96)
ap.add_argument("--cikti", default="kareler/deneme.png")
ap.add_argument("--kaydet", default="")
ap.add_argument("--giris", default="", help="yatay | dikey: giriş ekranının arka planı")
ap.add_argument("--dikey", action="store_true", help="telefon için 9:16 çekim")
ap.add_argument("--film", default="", help="ilk-son kare, orn. 0-45; verilirse hareketli")
A = ap.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
BURASI = os.path.dirname(os.path.abspath(__file__))
ZEMIN = -0.21
R = random.Random(7)
t0 = time.time()
sys.path.insert(0, BURASI)
import kafa
import bahce

bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene
KOL = S.collection


def nesne(ad, mesh, ata=None):
    o = bpy.data.objects.new(ad, mesh)
    KOL.objects.link(o)
    if ata:
        o.parent = ata
    return o


# --------------------------------------------------------------- malzeme
def mal(ad):
    m = bpy.data.materials.new(ad)
    n = m.node_tree.nodes
    n.clear()
    cik = n.new("ShaderNodeOutputMaterial")
    p = n.new("ShaderNodeBsdfPrincipled")
    m.node_tree.links.new(p.outputs[0], cik.inputs[0])
    return m, m.node_tree, p, cik


def ayar(p, **k):
    for a, v in k.items():
        p.inputs[a.replace("_", " ")].default_value = v


def renk4(c):
    return (c[0], c[1], c[2], 1.0)


_robot_mal = {}


def robot_mal(q):
    anahtar = (tuple(round(v, 3) for v in q["renk"]), q["metal"], q["puruz"], q["opaklik"])
    if anahtar in _robot_mal:
        return _robot_mal[anahtar]
    m, nt, p, _ = mal("robot")
    ayar(p, Base_Color=renk4(q["renk"]), Metallic=q["metal"], Roughness=q["puruz"])
    if q["opaklik"] < 1:                       # saklama kabı: buzlu plastik
        ayar(p, Base_Color=(.62, .68, .72, 1), Transmission_Weight=.75, Roughness=.32, IOR=1.2)
    else:                                      # kusursuz yüzey plastik durur
        g = nt.nodes.new("ShaderNodeTexNoise"); g.inputs["Scale"].default_value = 90
        k = nt.nodes.new("ShaderNodeTexCoord")
        e = nt.nodes.new("ShaderNodeMapRange")
        e.inputs["To Min"].default_value = max(.05, q["puruz"] - .1)
        e.inputs["To Max"].default_value = min(1, q["puruz"] + .12)
        nt.links.new(k.outputs["Object"], g.inputs["Vector"])
        nt.links.new(g.outputs[0], e.inputs[0])
        nt.links.new(e.outputs[0], p.inputs["Roughness"])
    _robot_mal[anahtar] = m
    return m


def yaprak_mal(ad, koyu, acik, isik, damar=16, gecir=.42):
    m, nt, p, cik = mal(ad)
    N, L = nt.nodes, nt.links
    uv = N.new("ShaderNodeUVMap")
    ayr = N.new("ShaderNodeSeparateXYZ"); L.new(uv.outputs[0], ayr.inputs[0])

    def hesap(op, a, b=None):
        h = N.new("ShaderNodeMath"); h.operation = op
        for i, v in enumerate((a, b)):
            if v is None: continue
            if isinstance(v, (int, float)): h.inputs[i].default_value = v
            else: L.new(v, h.inputs[i])
        return h.outputs[0]
    u = hesap("ABSOLUTE", hesap("SUBTRACT", ayr.outputs[0], .5))
    egik = hesap("SUBTRACT", ayr.outputs[1], hesap("MULTIPLY", u, .55))
    yan = hesap("POWER", hesap("ABSOLUTE", hesap("COSINE", hesap("MULTIPLY", egik, damar))), 14)
    orta = hesap("POWER", hesap("SUBTRACT", 1, hesap("MULTIPLY", u, 2)), 26)
    dmr = hesap("MAXIMUM", hesap("MULTIPLY", yan, .55), orta)
    g = N.new("ShaderNodeTexNoise"); g.inputs["Scale"].default_value = 7
    rnd = N.new("ShaderNodeObjectInfo")
    top = hesap("ADD", hesap("MULTIPLY", g.outputs[0], .55), hesap("MULTIPLY", rnd.outputs["Random"], .4))
    L.new(uv.outputs[0], g.inputs["Vector"])
    kar = N.new("ShaderNodeMix"); kar.data_type = "RGBA"
    L.new(top, kar.inputs[0]); kar.inputs[6].default_value = renk4(koyu); kar.inputs[7].default_value = renk4(acik)
    kar2 = N.new("ShaderNodeMix"); kar2.data_type = "RGBA"
    L.new(hesap("MULTIPLY", dmr, .55), kar2.inputs[0]); L.new(kar.outputs[2], kar2.inputs[6])
    kar2.inputs[7].default_value = renk4([min(1, v * 2.2 + .03) for v in acik])
    L.new(kar2.outputs[2], p.inputs["Base Color"])
    ayar(p, Roughness=.42, Coat_Weight=.15, Coat_Roughness=.25)
    kab = N.new("ShaderNodeBump"); kab.inputs["Strength"].default_value = .35
    kab.inputs["Distance"].default_value = .0006; kab.invert = True
    L.new(dmr, kab.inputs["Height"]); L.new(kab.outputs[0], p.inputs["Normal"])
    # Ters ışıkta yaprağın içinden geçen ışık — sahnenin bütün canlılığı burada.
    t = N.new("ShaderNodeBsdfTranslucent")
    kar3 = N.new("ShaderNodeMix"); kar3.data_type = "RGBA"
    L.new(hesap("MULTIPLY", dmr, .6), kar3.inputs[0])
    kar3.inputs[6].default_value = renk4(isik); kar3.inputs[7].default_value = renk4(koyu)
    L.new(kar3.outputs[2], t.inputs[0])
    kx = N.new("ShaderNodeMixShader"); kx.inputs[0].default_value = gecir
    L.new(p.outputs[0], kx.inputs[1]); L.new(t.outputs[0], kx.inputs[2]); L.new(kx.outputs[0], cik.inputs[0])
    return m


LAZER_N = []
LAZER_YER = (-.105, -.010)                 # modülün kafaya göre yeri: videoda kafanın sol yanında


def toprak_mal(kat=1., ton=(1, 1, 1)):
    m, nt, p, _ = mal("toprak")
    N, L = nt.nodes, nt.links
    k = N.new("ShaderNodeTexCoord")
    g = N.new("ShaderNodeTexNoise"); g.inputs["Scale"].default_value = 60; g.inputs["Detail"].default_value = 9
    L.new(k.outputs["Object"], g.inputs["Vector"])
    r = N.new("ShaderNodeValToRGB")
    r.color_ramp.elements[0].color = (.012 * kat * ton[0], .007 * kat * ton[1], .004 * kat * ton[2], 1); r.color_ramp.elements[0].position = .3
    r.color_ramp.elements[1].color = (.115 * kat * ton[0], .058 * kat * ton[1], .030 * kat * ton[2], 1); r.color_ramp.elements[1].position = .72
    L.new(g.outputs[0], r.inputs[0]); L.new(r.outputs[0], p.inputs["Base Color"])
    b = N.new("ShaderNodeBump"); b.inputs["Strength"].default_value = .8; b.inputs["Distance"].default_value = .003
    L.new(g.outputs[0], b.inputs["Height"]); L.new(b.outputs[0], p.inputs["Normal"])
    ayar(p, Roughness=.82)
    # Lazer artısı: kolları kabın kenarlarına (makinenin X ve Y'sine) paralel
    def hesap(op, a, b=0.):
        q = N.new("ShaderNodeMath"); q.operation = op
        for i, v in enumerate((a, b)):
            if isinstance(v, (int, float)): q.inputs[i].default_value = v
            else: L.new(v, q.inputs[i])
        return q.outputs[0]
    yer = N.new("ShaderNodeNewGeometry"); ay = N.new("ShaderNodeSeparateXYZ"); L.new(yer.outputs["Position"], ay.inputs[0])
    dg = {a: N.new("ShaderNodeValue") for a in "xyg"}; LAZER_N.append(dg)
    dx = hesap("ABSOLUTE", hesap("SUBTRACT", ay.outputs[0], dg["x"].outputs[0]))
    dy = hesap("ABSOLUTE", hesap("SUBTRACT", ay.outputs[1], dg["y"].outputs[0]))
    kol = lambda ince, uzun: hesap("MULTIPLY", hesap("LESS_THAN", ince, .0008), hesap("LESS_THAN", uzun, .056))
    ben = N.new("ShaderNodeTexNoise"); ben.inputs["Scale"].default_value = 700; L.new(yer.outputs["Position"], ben.inputs["Vector"])
    hale = hesap("MULTIPLY", hesap("LESS_THAN", hesap("MAXIMUM", dx, dy), .056), hesap("LESS_THAN", hesap("MINIMUM", dx, dy), .0030))
    top = hesap("ADD", hesap("MULTIPLY", hesap("MAXIMUM", kol(dx, dy), kol(dy, dx)), hesap("MULTIPLY", ben.outputs[0], 1.6)), hesap("MULTIPLY", hale, .05))
    L.new(hesap("MULTIPLY", hesap("MULTIPLY", top, dg["g"].outputs[0]), hesap("GREATER_THAN", ay.outputs[2], -.03)), p.inputs["Emission Strength"])
    ayar(p, Emission_Color=(1, .008, .03, 1))
    return m


def su_mal():
    m, nt, p, _ = mal("su")
    ayar(p, Base_Color=(1, 1, 1, 1), Transmission_Weight=1, Roughness=0, IOR=1.333)
    return m


M_FIDE = yaprak_mal("fide", (.045, .17, .014), (.12, .34, .03), (.50, .88, .07), gecir=.52)
M_CIM = yaprak_mal("cim", (.035, .12, .014), (.085, .22, .03), (.34, .60, .07), damar=0, gecir=.45)
M_TOPRAK = toprak_mal()
M_SU = su_mal()


# ----------------------------------------------------------------- robot
def sigma_kesit(a, b):
    """20'lik sigma kesiti; a ya da b 40 ise yüz başına iki kanal."""
    def yuz(boy):
        n = max(1, round(boy / .02)); out = []
        for i in range(n):
            c = -boy / 2 + boy * (i + .5) / n
            out += [(c - .0031, 0), (c - .0031, .0018), (c - .0056, .0018), (c - .003, .0062),
                    (c + .003, .0062), (c + .0056, .0018), (c + .0031, .0018), (c + .0031, 0)]
        return out
    r = .0012; pts = []
    for (boy, yon, uz) in ((a, 0, b), (b, 1, a), (a, 2, b), (b, 3, a)):
        kenar = [(-boy / 2 + r, 0)] + yuz(boy) + [(boy / 2 - r, 0)]
        for t, d in kenar:
            x, y = t, -uz / 2 + d
            for _ in range(yon):
                x, y = -y, x
            pts.append((x, y))
    return pts


def parca_mesh(q):
    bm = bmesh.new(); o = q["olcu"]; pah = 0
    if q["tur"] == "BoxGeometry":
        b = [o["width"], o["height"], o["depth"]]
        if abs(q["metal"] - .84) < 1e-6:
            uz = b.index(max(b)); i, j = [k for k in range(3) if k != uz]
            kes = sigma_kesit(b[i], b[j]); halka = []
            for s in (-.5, .5):
                h = []
                for x, y in kes:
                    v = [0, 0, 0]; v[i] = x; v[j] = y; v[uz] = s * b[uz]
                    h.append(bm.verts.new(v))
                halka.append(h)
            n = len(kes)
            for k in range(n):
                bm.faces.new((halka[0][k], halka[0][(k + 1) % n], halka[1][(k + 1) % n], halka[1][k]))
            bm.faces.new(halka[0]); bm.faces.new(halka[1])
        else:
            bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Diagonal((*b, 1)))
            pah = min(.0016, min(b) * .2)
    else:
        koni = q["tur"] == "ConeGeometry"
        r1 = o["radius"] if koni else o["radiusBottom"]
        # Sivri uçta matematiksel nokta yok: gerçek uçta 0,6 mm'lik ağız var.
        r2 = .0006 if koni else o["radiusTop"]
        bmesh.ops.create_cone(bm, cap_ends=True, segments=48, radius1=r1, radius2=r2, depth=o["height"],
                              matrix=Matrix.Rotation(-math.pi / 2, 4, "X"))
        pah = min(.0006, r1 * .15)
    e = q["matris"]
    three = Matrix([[e[c * 4 + r] for c in range(4)] for r in range(4)])
    bm.transform(Matrix.Rotation(math.pi / 2, 4, "X") @ three)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if pah:
        kes = [k for k in bm.edges if len(k.link_faces) == 2 and k.calc_face_angle() > .6]
        bmesh.ops.bevel(bm, geom=kes, offset=pah, segments=3, affect="EDGES", profile=.5)
    me = bpy.data.meshes.new("parca"); bm.to_mesh(me); bm.free()
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    me.set_sharp_from_angle(angle=math.radians(35))
    me.materials.append(robot_mal(q))
    return me


def ayir(q, V):
    """Üst üste binen profilleri kısaltır; aynı düzlemdeki iki yüz render'da
    dama gibi titreşiyordu. Panelde görünmüyor çünkü orada kesit düz kutu."""
    if abs(q["metal"] - .84) > 1e-6: return q
    q = json.loads(json.dumps(q)); o = q["olcu"]
    if o["height"] > .1 and q["bolum"] in ("sabit", "portal"):
        k = .0102 if q["bolum"] == "sabit" else .0202
        o["height"] -= k; q["matris"][13] -= k / 2
    elif q["bolum"] == "sabit" and o["width"] > .1:
        o["width"] = V["w"] - .0402
    return q


def robot_poz(bos, rayY, kopru_y, kizak_x, uc_z):
    ust = uc_z + kafa.TEPE + .05
    boy = max(.05, rayY + .10 - ust)          # Z profili kirişin üstüne taşıyor (videodaki gibi)
    bos["portal"].location.y = kopru_y
    bos["kizak"].location.x = kizak_x
    bos["ucKafa"].location.z = uc_z
    bos["sutun"].scale.z = boy
    bos["sutun"].location = (0, .028, ust + boy / 2)


def robot(kopru_y, kizak_x, uc_z):
    """Konumlar metre; uc_z su ağzının toprak yüzeyinden yüksekliği."""
    V = json.load(open(os.path.join(BURASI, "robot.json"), encoding="utf-8"))
    bos = {}
    for ad, ata in (("sabit", None), ("portal", None), ("kizak", "portal"),
                    ("sutun", "kizak"), ("ucKafa", "kizak")):
        bos[ad] = nesne(ad, None, bos.get(ata))
    robot_poz(bos, V["rayY"], kopru_y, kizak_x, uc_z)
    for q in V["parcalar"]:
        # Kanal şeridi yalnız panelin boyası; kap, toprak gövdesi ve uç kafası gerçeğinden kuruluyor.
        if abs(q["metal"] - .7) < 1e-6 or q["opaklik"] < 1 or q["bolum"] == "ucKafa": continue
        if q["bolum"] == "sabit" and q["metal"] == 0: continue
        nesne("r_" + q["bolum"], parca_mesh(ayir(q, V)), bos[q["bolum"]])
    K = kafa.kur(bos["ucKafa"], nesne)
    kutu = K["kutu"]; rY = V["rayY"]; w = V["w"]

    def as_(o, ata):
        o.parent = bos[ata]
    # Step motorların parlak uç plakaları ve kiriş uç kapakları
    for z in (-.0235, .0235):
        as_(kutu((.043, .004, .043), (-w / 2 - .044, z, rY), K["NIKEL"], .001), "portal")
    for x in (-w / 2 - .0212, w / 2 + .0212):
        as_(kutu((.0024, .021, .041), (x, 0, rY), K["SIYAH"], .0006), "portal")
    # Kablo kanalı: arabadan yukarı çıkıp kirişe dönen baklalı zincir
    n = 46
    for i in range(n):
        t = i / (n - 1); a = math.pi * t
        p = Vector((.075 - .075 * math.cos(a), .052, rY + .02 + .15 * math.sin(a)))
        a2 = math.atan2(.15 * math.cos(a), .075 * math.sin(a))
        as_(kutu((.0125, .020, .014), p, K["SIYAH"], .0015, Matrix.Rotation(-a2, 4, "Y")), "kizak")
    return bos, V["rayY"]


# ----------------------------------------------------------------- bitki
def yaprak(bm, uvk, kok, yon, yan, boy, en, bukum=.5, kat=.25, dalga=0., nx=8, ny=14, sivri=.75):
    """kok'ten yon'e uzanan, aşağı kıvrılan yaprak. Yüzey noktalarını döndürür."""
    yon = yon.normalized(); yan = yan.normalized(); dik = yan.cross(yon).normalized()
    if dik.z < 0: dik = -dik
    faz = R.random() * 6; iz = []
    satir = []; p = kok.copy(); aci = 0
    for j in range(ny + 1):
        t = j / ny
        gen = en * .5 * max(0, math.sin(math.pi * min(1, t ** sivri))) ** .8 + en * .02 * (1 - t)
        ileri = yon * math.cos(aci) - dik * math.sin(aci)
        ust = dik * math.cos(aci) + yon * math.sin(aci)
        s = []
        for i in range(nx + 1):
            u = i / nx * 2 - 1
            q = p + yan * (u * gen) + ust * (abs(u) ** 1.4 * gen * kat
                                              + dalga * en * abs(u) ** 2 * math.sin(t * 15 + faz + u * 2))
            v = bm.verts.new(q); s.append(v)
            iz.append((q, ust, t, u))
        satir.append(s)
        p = p + ileri * (boy / ny); aci += bukum / ny
    for j in range(ny):
        for i in range(nx):
            f = bm.faces.new((satir[j][i], satir[j][i + 1], satir[j + 1][i + 1], satir[j + 1][i]))
            f.smooth = True
            for l, (a, b) in zip(f.loops, ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))):
                l[uvk].uv = (a / nx, b / ny)
    return iz


def sap(bm, uvk, noktalar, r0, r1, n=10):
    onceki = None
    for k, p in enumerate(noktalar):
        t = k / (len(noktalar) - 1); r = r0 + (r1 - r0) * t
        h = [bm.verts.new(p + Vector((math.cos(a) * r, math.sin(a) * r, 0)))
             for a in [2 * math.pi * i / n for i in range(n)]]
        if onceki:
            for i in range(n):
                f = bm.faces.new((onceki[i], onceki[(i + 1) % n], h[(i + 1) % n], h[i])); f.smooth = True
                for l in f.loops: l[uvk].uv = (.25, t)
        onceki = h


def bitir(bm, ad, malz):
    me = bpy.data.meshes.new(ad); bm.to_mesh(me); bm.free(); me.materials.append(malz)
    return me


def fide(boy=.04, cift=2, ince=False):
    """Fesleğen fidesi: karşılıklı yaprak çiftleri, her çift 90° dönük."""
    bm = bmesh.new(); uvk = bm.loops.layers.uv.new("UVMap"); iz = []
    egim = Vector((R.uniform(-.12, .12), R.uniform(-.12, .12), 1))
    nok = [Vector((egim.x * boy * t * t, egim.y * boy * t * t, boy * t - .002)) for t in [i / 8 for i in range(9)]]
    sap(bm, uvk, nok, boy * .028, boy * .017)
    ac0 = R.random() * 3
    for c in range(cift):
        t = 1 if cift == 1 else .68 + .32 * c / (cift - 1)
        kok = nok[min(8, round(t * 8))]
        b = boy * (.60 if c < cift - 1 else .56) * R.uniform(.9, 1.1)
        for s in (0, math.pi):
            a = ac0 + c * math.pi / 2 + s + R.uniform(-.15, .15)
            y = Vector((math.cos(a), math.sin(a), .45 + .7 * c / cift))
            iz += yaprak(bm, uvk, kok, y, Vector((-math.sin(a), math.cos(a), 0)), b, b * .68,
                         bukum=R.uniform(.7, 1.1), kat=.28, dalga=.03,
                         nx=16 if ince else 8, ny=28 if ince else 12)
    return bitir(bm, "fide", M_FIDE), iz


def filiz(boy=.07):
    """Fotoğraftaki roka/marul filizi: uzun ince sap, dilimsiz oval yapraklar."""
    bm = bmesh.new(); uvk = bm.loops.layers.uv.new("UVMap"); a = R.random() * 6.28; e = R.uniform(.1, .5)
    nok = [Vector((math.cos(a) * e * boy * t * t, math.sin(a) * e * boy * t * t, boy * t * (1 - .12 * e * t) - .002)) for t in [i / 8 for i in range(9)]]
    sap(bm, uvk, nok, .0010, .0006, 7)
    for i in range(R.choice((3, 4, 5))):
        b = i * 2.4 + R.random(); k = nok[R.choice((5, 6, 7, 8))] if i > 1 else nok[8]
        y = Vector((math.cos(b), math.sin(b), R.uniform(.5, 1.3)))
        u = k + y.normalized() * boy * R.uniform(.1, .22)
        sap(bm, uvk, [k.lerp(u, q / 3) for q in range(4)], .0006, .0005, 5)
        g = boy * R.uniform(.22, .36)
        yaprak(bm, uvk, u, y, Vector((-math.sin(b), math.cos(b), 0)), g, g * R.uniform(.48, .7),
               bukum=R.uniform(.5, 1.2), kat=.25, dalga=.03, nx=6, ny=10, sivri=1.2)
    return bitir(bm, "filiz", M_FIDE)


def koy(me, x, y, z, olc=1.):
    o = nesne("k", me); o.location = (x, y, z)
    o.rotation_euler = (R.uniform(-.09, .09), R.uniform(-.09, .09), R.random() * 6.28)
    o.scale = (olc,) * 3
    return o


def ag(ad, x0, x1, y0, y1, adim, f, malz):
    nx = int((x1 - x0) / adim); ny = int((y1 - y0) / adim)
    v = [(x0 + i * adim, y0 + j * adim, 0) for j in range(ny + 1) for i in range(nx + 1)]
    v = [(x, y, f(x, y)) for x, y, _ in v]; w = nx + 1
    fc = [(j * w + i, j * w + i + 1, (j + 1) * w + i + 1, (j + 1) * w + i) for j in range(ny) for i in range(nx)]
    me = bpy.data.meshes.new(ad); me.from_pydata(v, [], fc)
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons)); me.materials.append(malz)
    return nesne(ad, me)


# --------------------------------------------------------------- toprak kabı
KAPLAR = ((0, -.153), (0, .153))          # iki ayrı saklama kabı
KAP_EN, KAP_BOY = .455, .272               # toprak yüzeyinin ölçüsü


def yuvarlak(en, boy, r, n=10):
    out = []
    for cx, cy, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for i in range(n + 1):
            a = math.radians(a0 + 90 * i / n)
            out.append((cx * (en / 2 - r) + r * math.cos(a), cy * (boy / 2 - r) + r * math.sin(a)))
    return out


def kesit_kabuk(ad, katlar, malz, kapak=False):
    """katlar: (genişleme, z) — yuvarlak köşeli dikdörtgeni yukarı doğru süpürür."""
    bm = bmesh.new(); once = None
    for g, z in katlar:
        h = [bm.verts.new((x, y, z)) for x, y in yuvarlak(KAP_EN + 2 * g, KAP_BOY + 2 * g, .035 + g)]
        n = len(h)
        if once:
            for k in range(n): bm.faces.new((once[k], once[(k + 1) % n], h[(k + 1) % n], h[k])).smooth = True
        elif kapak: bm.faces.new(h)
        once = h
    return bitir(bm, ad, malz)


FIDELER = []


def kap_topragi(bos=None):
    ince = .002 if A.kare == 3 else .0035

    def h(x, y):
        # Lazerin düştüğü yer elle düzeltilmiş gibi: iri kabartı artıyı okunmaz kılıyordu
        duz = 1 - .65 * math.exp(-(((x + .085) / .075) ** 2 + ((y + .14) / .075) ** 2) ** 2) if A.kare == 4 else 1
        return -.005 + .011 * duz * noise.fractal(Vector((x * 24, y * 24, 0)), .9, 2.1, 5) * .6
    # Buzlu şeffaf polipropilen: fotoğraftaki kap, dudağı dışa kıvrık.
    # Kırılmalı cam yerine Transparent: kostik kapalıyken cam kabuk ışığı
    # kesiyor, içteki toprak simsiyah kalıyordu.
    M_KAP, nt, p, c = mal("kap"); N, L = nt.nodes, nt.links; N.remove(p)
    say = N.new("ShaderNodeBsdfTransparent"); say.inputs[0].default_value = (.95, .97, .98, 1)
    sut = N.new("ShaderNodeBsdfTranslucent"); sut.inputs[0].default_value = (.85, .88, .90, 1)
    par = N.new("ShaderNodeBsdfGlossy"); par.inputs["Roughness"].default_value = .12
    k1 = N.new("ShaderNodeMixShader"); k1.inputs[0].default_value = .10
    k2 = N.new("ShaderNodeMixShader"); fr = N.new("ShaderNodeFresnel"); fr.inputs[0].default_value = 1.25
    L.new(say.outputs[0], k1.inputs[1]); L.new(sut.outputs[0], k1.inputs[2])
    L.new(fr.outputs[0], k2.inputs[0]); L.new(k1.outputs[0], k2.inputs[1]); L.new(par.outputs[0], k2.inputs[2]); L.new(k2.outputs[0], c.inputs[0])
    kabuk = kesit_kabuk("kap", [(-.018, ZEMIN + .004), (-.012, ZEMIN + .001), (-.004, -.08), (.003, .020), (.004, .026),
                                (.011, .029), (.013, .027), (.013, .012)], M_KAP, True)
    ic = kesit_kabuk("toprak_ic", [(-.020, ZEMIN + .006), (-.006, -.08), (-.0005, -.006)], toprak_mal(2.4, (1.25, .95, .72)), True)
    for kx, ky in KAPLAR:
        nesne("kap", kabuk).location = (kx, ky, 0); nesne("toprak_ic", ic).location = (kx, ky, 0)
        ag("toprak", kx - KAP_EN / 2 + .003, kx + KAP_EN / 2 - .003, ky - KAP_BOY / 2 + .003, ky + KAP_BOY / 2 - .003, ince, h, M_TOPRAK)
    kesek = []
    for i in range(8):
        bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1)
        for v in bm.verts:
            v.co *= 1 + .5 * noise.fractal(v.co * 1.3 + Vector((i * 9, 0, 0)), 1, 2, 4)
        for f in bm.faces: f.smooth = True
        kesek.append(bitir(bm, "kesek", M_TOPRAK))
    cesit = [filiz(R.uniform(.05, .10)) for _ in range(9)]
    for kx, ky in KAPLAR:
        for _ in range(4200):
            x, y = kx + R.uniform(-.5, .5) * (KAP_EN - .02), ky + R.uniform(-.5, .5) * (KAP_BOY - .02)
            enb = .0022 if A.kare == 4 and math.hypot(x + .085, y + .14) < .075 else .0075
            koy(R.choice(kesek), x, y, h(x, y), min(enb, .0011 * (1 / max(.05, R.random())) ** .85))
        for _ in range(70):
            x, y = kx + R.gauss(0, .11), ky + R.gauss(0, .065)
            if abs(x - kx) > KAP_EN / 2 - .03 or abs(y - ky) > KAP_BOY / 2 - .03: continue
            # Kahraman filizle kamera arasındaki fideler başlığın önünü kapatıyordu.
            if bos and ((Vector((x, y)) - Vector(bos)).length < .09 or (abs(x) < .15 and y < bos[1] + .03) or (0 < x < .13 and y < bos[1] + .16)): continue
            # Yakın planda uç kafasının önü ve lazerin çevresi açık kalsın
            if A.kare == 4 and (math.hypot(x - .02, y + .13) < .085 or (-.24 < x < .06 and y < -.03)): continue
            FIDELER.append(koy(R.choice(cesit), x, y, h(x, y) - .001, R.uniform(.7, 1.15)))
    return h


def lazer_poz(x, y, guc):
    """Lazer artısının merkezi (dünya, m). Işık toprağın malzemesinde: kesek
    nereye denk gelirse çizgi orada kırılıyor ve kafa yürüyünce artı da yürüyor."""
    for n in LAZER_N: n["x"].outputs[0].default_value = x; n["y"].outputs[0].default_value = y; n["g"].outputs[0].default_value = guc


def bahceyi_kur():
    bahce.kur(nesne, mal, ayar, M_TOPRAK, M_CIM, ZEMIN, yaprak_mal)


# --------------------------------------------------------------- ışık, sis
def isik(yukselti, donus=0., guc=.12, sis=.012, sis_boy=5.):
    w = bpy.data.worlds.new("gok"); S.world = w
    nt = w.node_tree; nt.nodes.clear()
    g = nt.nodes.new("ShaderNodeTexSky"); g.sky_type = "MULTIPLE_SCATTERING"
    g.sun_elevation = math.radians(yukselti); g.sun_rotation = math.radians(donus)
    g.sun_size = math.radians(1.1); g.sun_intensity = .55
    g.air_density = 1.2; g.aerosol_density = 1.6; g.ozone_density = 2
    b = nt.nodes.new("ShaderNodeBackground"); b.inputs[1].default_value = guc
    c = nt.nodes.new("ShaderNodeOutputWorld")
    # Tül bulut: tertemiz gökyüzü bilgisayar çizimi gibi duruyor
    k = nt.nodes.new("ShaderNodeTexCoord"); h = nt.nodes.new("ShaderNodeMapping"); h.inputs["Scale"].default_value = (2.2, 2.2, 11)
    h.inputs["Rotation"].default_value = (0, .10, 0)
    q = nt.nodes.new("ShaderNodeTexNoise"); q.inputs["Scale"].default_value = 1.7; q.inputs["Detail"].default_value = 10; q.inputs["Distortion"].default_value = .5
    r = nt.nodes.new("ShaderNodeMapRange"); r.inputs["From Min"].default_value = .47; r.inputs["From Max"].default_value = .75
    r.inputs["To Min"].default_value = 1; r.inputs["To Max"].default_value = 1.5
    x = nt.nodes.new("ShaderNodeVectorMath"); x.operation = "SCALE"
    nt.links.new(k.outputs["Generated"], h.inputs[0]); nt.links.new(h.outputs[0], q.inputs["Vector"]); nt.links.new(q.outputs[0], r.inputs[0])
    nt.links.new(g.outputs[0], x.inputs[0]); nt.links.new(r.outputs[0], x.inputs["Scale"])
    nt.links.new(x.outputs[0], b.inputs[0]); nt.links.new(b.outputs[0], c.inputs[0])
    if sis:
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
        m = bpy.data.materials.new("sis"); n = m.node_tree; n.nodes.clear()
        v = n.nodes.new("ShaderNodeVolumeScatter"); v.inputs["Density"].default_value = sis
        v.inputs["Anisotropy"].default_value = .72; v.inputs["Color"].default_value = (.93, .96, 1, 1)
        o = n.nodes.new("ShaderNodeOutputMaterial"); n.links.new(v.outputs[0], o.inputs["Volume"])
        k = nesne("sis", bitir(bm, "sis", m)); k.scale = (260, 170, sis_boy)
        k.location = (0, 70, sis_boy / 2 - .4)


def kamera(yer, hedef, mm, f, odak, poz):
    c = bpy.data.cameras.new("kam"); c.lens = mm; c.sensor_width = 36
    c.clip_start = .005; c.clip_end = 2000
    c.dof.use_dof = True; c.dof.aperture_fstop = f; c.dof.focus_distance = odak; c.dof.aperture_blades = 0
    o = nesne("kam", c); S.camera = o; S.view_settings.exposure = poz
    kam_poz(yer, hedef, odak)


def kam_poz(yer, hedef, odak):
    o = S.camera; o.location = yer; o.data.dof.focus_distance = odak
    o.rotation_euler = (Vector(hedef) - Vector(yer)).to_track_quat("-Z", "Y").to_euler()


def damlalar(o, iz, adet, rmin, rmax, r_=R):
    """Çiy: yaprağın yüzeyine basık oturan damlalar."""
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=4, radius=1)
    for f in bm.faces: f.smooth = True
    me = bitir(bm, "damla", M_SU); bpy.context.view_layer.update()
    uygun = [q for q in iz if .12 < q[2] < .95 and abs(q[3]) < .92]
    for q, n, *_ in r_.sample(uygun, adet):
        r = rmin + (rmax - rmin) * r_.random() ** 2.6
        d = nesne("damla", me)
        d.parent = o; d.location = q + n * r * .6
        d.rotation_euler = n.to_track_quat("Z", "Y").to_euler(); d.scale = (r, r, r * .72)


def asili_damla(x, y, z, r):
    """Başlığın ağzında asılı su damlası — dönel yüzey."""
    prof = []
    for i in range(33):
        a = math.pi * i / 32                                  # 0 = alt
        ustt = (1 - math.cos(a)) / 2
        prof.append((r * math.sin(a) * (1 - .55 * ustt ** 2), r * (1 - math.cos(a)) * (1 + .35 * ustt)))
    bm = bmesh.new(); once = None; tepe = prof[-1][1]
    for pr, pz in prof:
        h = [bm.verts.new((x + math.cos(t) * max(pr, 1e-6), y + math.sin(t) * max(pr, 1e-6), z - tepe + pz + r * .25))
             for t in [2 * math.pi * k / 48 for k in range(48)]]
        if once:
            for k in range(48):
                bm.faces.new((once[k], once[(k + 1) % 48], h[(k + 1) % 48], h[k])).smooth = True
        once = h
    return nesne("asili", bitir(bm, "asili", M_SU))


# ----------------------------------------------------------------- kareler
if A.kare == 1:
    kap_topragi()
    ROBOT = robot(-.10, .04, .10)
    bahceyi_kur()
    isik(9, 0, guc=.12, sis=.0022, sis_boy=4)
    kamera((-1.05, -2.15, .27), (-.20, 0, .23), 32, 3.5, 2.2, .4)
elif A.kare == 2:
    h = kap_topragi()
    ROBOT = robot(-.10, .04, .075)
    lazer_poz(.04 + LAZER_YER[0], -.10 + LAZER_YER[1], 8)
    bahceyi_kur()
    isik(9, 0, guc=.12, sis=.0022, sis_boy=4)
    kamera((-.60, -1.45, .22), (-.17, 0, .25), 34, 2.8, 1.38, .35)
elif A.kare == 4:
    h = kap_topragi()
    ROBOT = robot(-.13, .02, .060)
    lazer_poz(.02 + LAZER_YER[0], -.13 + LAZER_YER[1], 8)
    bahceyi_kur()
    isik(9, 0, guc=.12, sis=.002, sis_boy=4)
    kamera((-.36, -.74, .275), (-.060, -.13, .125), 40, 5.6, .63, .25)
else:
    HX, HY = .0, -.085
    kap_topragi(bos=(HX, HY))
    me, iz = fide(.036, 2, ince=True)
    o = nesne("kahraman", me); o.location = (HX, HY, -.002); o.rotation_euler = (0, 0, .9)
    damlalar(o, iz, 46, .00022, .0010)
    KAHRAMAN = o; SICRAMA = []
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1)
    for f in bm.faces: f.smooth = True
    me_s = bitir(bm, "sicrama", M_SU)
    if A.film:
        for i in range(22):
            a = i * 2.399; q = R.uniform(.012, .040)
            SICRAMA.append((nesne("sicrama", me_s), Vector((math.cos(a) * q, math.sin(a) * q, R.uniform(.035, .085))), R.uniform(.00018, .0007)))
    ROBOT = robot(HY, HX, .055)
    # Merkezi ağızda kuruluyor ki büyürken ağza tutunsun
    DAMLA = asili_damla(0, 0, 0, .0025); DAMLA.location = (HX, HY, .055)
    bahceyi_kur()
    isik(11, 0, guc=.12, sis=.002, sis_boy=4)
    kamera((HX + .035, HY - .185, .050), (HX + .021, HY, .046), 58, 6.3, .185, .2)


if A.giris == "yatay":            # robot solda; giriş kartı sağdaki koyu cama biniyor
    kam_poz((-.52, -1.42, .24), (.20, 0, .27), 1.35)
elif A.giris == "dikey":          # telefonda robot üstte, form altta
    S.camera.data.lens = 25; kam_poz((-.62, -1.75, .30), (.03, 0, -.02), 1.75)


def dolgu(yer, hedef, boy, guc, renk):
    """Yansıtıcı: ters ışıkta makinenin kameraya bakan yüzü simsiyah kalmasın."""
    l = bpy.data.lights.new("dolgu", "AREA"); l.size = boy; l.energy = guc; l.color = renk
    o = nesne("dolgu", l); o.location = yer; o.visible_camera = False
    o.rotation_euler = (Vector(hedef) - Vector(yer)).to_track_quat("-Z", "Y").to_euler()


if A.kare == 2:
    dolgu((-2.0, -2.4, 1.0), (0, 0, .1), 1.6, 40, (.80, .90, 1))
elif A.kare == 3:
    dolgu((-.35, -.55, .30), (0, -.15, .05), .25, .09, (.85, .93, 1))
elif A.kare == 4:
    dolgu((-.2, -1.5, .8), (0, -.13, .15), .8, 7, (.85, .93, 1))


def parlama():
    """Güneşin çevresindeki yumuşak ışıma — merceğin yaptığı."""
    g = bpy.data.node_groups.new("son", "CompositorNodeTree")
    g.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    r = g.nodes.new("CompositorNodeRLayers"); p = g.nodes.new("CompositorNodeGlare")
    c = g.nodes.new("NodeGroupOutput")
    p.inputs["Type"].default_value = "Bloom"
    p.inputs["Threshold"].default_value = 1.2
    p.inputs["Strength"].default_value = .07
    p.inputs["Size"].default_value = .75
    g.links.new(r.outputs["Image"], p.inputs["Image"]); g.links.new(p.outputs["Image"], c.inputs[0])
    S.compositing_node_group = g


parlama()

# ------------------------------------------------------------------ hareket
def ara(a, b, t):
    return a + (b - a) * t if not isinstance(a, tuple) else tuple(x + (y - x) * t for x, y in zip(a, b))


def yum(t, a=0., b=1.):
    t = max(0., min(1., (t - a) / (b - a))); return t * t * (3 - 2 * t)


def anahtar(o, f, *yollar):
    for y in yollar: o.keyframe_insert(y, frame=f)


def canlandir(n, pay=0):
    """Çekimin n karesine anahtar yazar. Kamera kesmede durağan başlamıyor:
    reklam kurgusunda hareket kesmenin içinden akıyor, onun için doğrusal."""
    for f in range(-1, n + pay + 1):
        t = f / (n - 1)
        if A.kare == 2:
            # Bahçeden robota tek kesintisiz süzülüş. İki ayrı çekim eriyerek
            # bağlanınca aynı robot bir an çift görünüyordu.
            u = f / (n + pay - 1); u = .45 * u + .55 * yum(u)
            kam_poz(ara((-1.42, -2.75, .40), (-.52, -1.32, .235), u), ara((-.10, 0, .30), (-.15, 0, .262), u), ara(2.95, 1.23, u))
            S.camera.data.lens = ara(31., 34., u); anahtar(S.camera.data, f, "lens")
            r = (ara(.14, -.10, yum(t, .05, .95)), ara(.12, .03, yum(t, .15, 1)), ara(.125, .10, yum(t, .7, 1)))
        elif A.kare == 4:
            kam_poz(ara((-.42, -.79, .30), (-.31, -.68, .235), t), ara((-.055, -.13, .15), (-.045, -.13, .115), t), ara(.70, .56, t))
            r = (ara(-.10, -.13, yum(t, 0, .5)), ara(.03, .02, yum(t, 0, .5)), ara(.10, .050, yum(t, .2, .95)))
        else:
            kam_poz(ara((HX + .052, HY - .205, .053), (HX + .030, HY - .170, .049), yum(t, -.25, 1)), ara((HX + .026, HY, .047), (HX + .019, HY, .045), t), ara(.211, .172, yum(t, -.25, 1)))
            r = (HY, HX, .055)
        if A.dikey:
            # Telefonlar 9:16'dan da dar (9:19,5): kenarlardan ~%18 kırpılıyor,
            # özne ortada ve iki yanda boşlukla tutuluyor. Lazer, ışık ve robot
            # hareketi yatayla aynı; yalnız kamera değişiyor.
            if A.kare == 2:
                kam_poz(ara((-1.02, -2.32, .40), (-.55, -1.40, .26), u), ara((.03, 0, .27), (.0, 0, .21), u), ara(2.45, 1.34, u))
                S.camera.data.lens = ara(27., 29., u); anahtar(S.camera.data, f, "lens")
            elif A.kare == 4:
                kam_poz(ara((-.42, -.86, .33), (-.33, -.76, .27), t), ara((.0, -.10, .12), (.0, -.10, .095), t), ara(.78, .67, t))
            else:                                       # filiz üst yarıda: yazı altına geliyor
                kam_poz(ara((HX + .030, HY - .222, .050), (HX + .014, HY - .188, .046), yum(t, -.25, 1)), ara((HX + .002, HY, .021), (HX, HY, .017), t), ara(.222, .187, yum(t, -.25, 1)))
        anahtar(S.camera, f, "location", "rotation_euler"); anahtar(S.camera.data, f, "dof.focus_distance")
        robot_poz(*ROBOT, *r)
        for ad, y in (("portal", "location"), ("kizak", "location"), ("ucKafa", "location"), ("sutun", "location"), ("sutun", "scale")):
            anahtar(ROBOT[0][ad], f, y)
        for i, o in enumerate(FIDELER):               # hafif sabah esintisi
            if f == -1: o["x0"], o["y0"] = o.rotation_euler.x, o.rotation_euler.y
            z = f / 24
            o.rotation_euler.x = o["x0"] + .035 * math.sin(z * 2.6 + o.location.x * 9 + i * .4)
            o.rotation_euler.y = o["y0"] + .045 * math.sin(z * 2.1 + o.location.y * 9 + i * .3)
            anahtar(o, f, "rotation_euler")
        # Lazer kafayla yürüyor; yakın planda kısa bir kırpışmayla yanıyor
        yanik = A.kare == 2 or (A.kare == 4 and f >= 13 and f != 16)
        lazer_poz(r[1] + LAZER_YER[0], r[0] + LAZER_YER[1], 8 if yanik else 0)
        for q in LAZER_N:
            for v in q.values(): v.outputs[0].keyframe_insert("default_value", frame=f)
        if A.kare == 3:
            BIRAK, VUR = 16, 24                         # ağır çekim: gerçekte düşüş 60 ms sürüyor
            k = .55 + .45 * yum(f, -2, BIRAK)
            dz = 0 if f <= BIRAK else .0150 * ((f - BIRAK) / (VUR - BIRAK)) ** 1.7
            DAMLA.scale = (k, k, k) if f <= BIRAK else (1.0, 1.0, .82)
            DAMLA.location.z = .055 - dz
            DAMLA.hide_render = f >= VUR
            anahtar(DAMLA, f, "location", "scale", "hide_render")
            u = max(0, f - VUR) / 24
            s_ = math.exp(-3.2 * u) * math.sin(u * 17) if u else 0
            KAHRAMAN.rotation_euler = (.16 * s_, -.10 * s_, .9); KAHRAMAN.scale = (1, 1, 1 - .11 * s_)
            anahtar(KAHRAMAN, f, "rotation_euler", "scale")
            for o, hiz, r0 in SICRAMA:
                v = max(0, f - VUR) / 24 * 1.15
                o.location = Vector((HX, HY, .0365)) + hiz * v + Vector((0, 0, -.32 * v * v))
                o.hide_render = f < VUR or o.location.z < .004; o.scale = (r0,) * 3
                anahtar(o, f, "location", "hide_render")


# ------------------------------------------------------------------ çizim
p = bpy.context.preferences
import addon_utils
addon_utils.enable("cycles")
cp = p.addons["cycles"].preferences
# OptiX bu makinede derlenmiyor (OPTIX_ERROR_INTERNAL_COMPILER_ERROR), CUDA calisiyor.
cp.compute_device_type = "CUDA"; cp.get_devices()
for d in cp.devices: d.use = d.type == "CUDA"
S.render.engine = "CYCLES"; C = S.cycles
C.device = "GPU"; C.samples = A.ornek; C.use_adaptive_sampling = True; C.adaptive_threshold = .02
C.use_denoising = True; C.denoiser = "OPENIMAGEDENOISE"
C.max_bounces = 10; C.transmission_bounces = 8; C.volume_bounces = 0
C.sample_clamp_indirect = 6; C.caustics_refractive = False; C.caustics_reflective = False
S.render.resolution_x, S.render.resolution_y = 1920, 1080
if A.dikey or A.giris == "dikey": S.render.resolution_x, S.render.resolution_y = 1080, 1920
S.render.resolution_percentage = A.olcek
S.view_settings.view_transform = "AgX"
S.view_settings.use_white_balance = True          # gün doğumu sıcaklığı
S.view_settings.white_balance_temperature = 7300
S.view_settings.look = "AgX - Medium High Contrast"
S.render.image_settings.file_format = "PNG"
S.render.filepath = os.path.join(BURASI, A.cikti)
if A.kaydet:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(BURASI, A.kaydet))
C.denoising_use_gpu = True
t1 = time.time()
if A.film:
    UZUNLUK = {2: 86, 4: 34, 3: 48}[A.kare]
    PAY = 0 if A.kare == 3 else 14                 # sonraki çekimle eriyerek geçiş payı
    canlandir(UZUNLUK, PAY)
    S.render.fps = 24; S.render.use_persistent_data = True
    S.render.use_motion_blur = True; S.render.motion_blur_shutter = .5
    b, e = (int(v) for v in A.film.split("-"))
    S.render.use_overwrite = not A.cikti.startswith("final")        # final yarıda kesilirse kaldığı yerden sürsün
    S.frame_start, S.frame_end = b, min(e, UZUNLUK + PAY - 1)
    bpy.ops.render.render(animation=True)
else:
    bpy.ops.render.render(write_still=True)
print(f"OLCUM kare={A.kare} nesne={len(bpy.data.objects)} kurulum={t1 - t0:.1f}s render={time.time() - t1:.1f}s", flush=True)
