"""Küçük bir villa bahçesi — filmin geçtiği yer. Yaklaşık 6 x 10 m; odak robot.

Bütünüyle burada üretiliyor, gerçek bir mülkün kopyası değil. Güneş +Y'de
(robotun arkasında); villa sağ arkada duruyor ki ışığı kesmesin.
"""
import math, random
import numpy as np
import bpy, bmesh
from mathutils import Matrix, Vector, noise

R = random.Random(21)


def kur(nesne, mal, ayar, M_TOPRAK, M_CIM, ZEMIN, yaprak_mal):
    G = np.random.default_rng(5)

    def duz(ad, renk, puruz=.5, metal=0., gurultu=0., olcek=8., isima=0., kabartma=0.):
        """Tek renk yüzey bilgisayar çizimi gibi duruyor: leke, pürüz farkı ve
        parçadan parçaya ton değişimi aynı düğümden geliyor."""
        m, nt, p, _ = mal(ad); N, L = nt.nodes, nt.links
        ayar(p, Base_Color=(*renk, 1), Roughness=puruz, Metallic=metal)
        if isima: ayar(p, Emission_Color=(*renk, 1), Emission_Strength=isima)
        if gurultu:
            k = N.new("ShaderNodeTexCoord"); g = N.new("ShaderNodeTexNoise")
            g.inputs["Scale"].default_value = olcek; g.inputs["Detail"].default_value = 12; g.inputs["Roughness"].default_value = .68
            o = N.new("ShaderNodeObjectInfo"); ek = N.new("ShaderNodeVectorMath"); ek.operation = "ADD"
            L.new(k.outputs["Object"], ek.inputs[0]); L.new(o.outputs["Location"], ek.inputs[1]); L.new(ek.outputs[0], g.inputs["Vector"])
            a = N.new("ShaderNodeMath"); a.operation = "MULTIPLY_ADD"
            L.new(o.outputs["Random"], a.inputs[0]); a.inputs[1].default_value = .35; L.new(g.outputs[0], a.inputs[2])
            b = N.new("ShaderNodeMath"); b.operation = "SUBTRACT"; L.new(a.outputs[0], b.inputs[0]); b.inputs[1].default_value = .175
            r = N.new("ShaderNodeValToRGB"); r.color_ramp.elements[0].position = .3; r.color_ramp.elements[1].position = .7
            r.color_ramp.elements[0].color = (*[c * (1 - gurultu) for c in renk], 1)
            r.color_ramp.elements[1].color = (*[min(1, c * (1 + gurultu)) for c in renk], 1)
            L.new(b.outputs[0], r.inputs[0]); L.new(r.outputs[0], p.inputs["Base Color"])
            q = N.new("ShaderNodeMapRange"); q.inputs["From Min"].default_value = .3; q.inputs["From Max"].default_value = .7
            q.inputs["To Min"].default_value = max(.05, puruz - .22); q.inputs["To Max"].default_value = min(1, puruz + .15)
            L.new(g.outputs[0], q.inputs[0]); L.new(q.outputs[0], p.inputs["Roughness"])
            if kabartma:
                e = N.new("ShaderNodeBump"); e.inputs["Strength"].default_value = .7; e.inputs["Distance"].default_value = kabartma
                L.new(g.outputs[0], e.inputs["Height"]); L.new(e.outputs[0], p.inputs["Normal"])
        return m

    SIVA = duz("siva", (.80, .77, .71), .78, gurultu=.10, olcek=3, kabartma=.004)
    TAS = duz("tas", (.27, .245, .215), .62, gurultu=.42, olcek=9, kabartma=.004)
    SAKSI = duz("saksi", (.42, .165, .085), .8, gurultu=.35, olcek=14, kabartma=.002)
    KOYU = duz("dograma", (.02, .02, .022), .35, .5)
    IC = duz("ic", (.50, .42, .34), .85, gurultu=.12, olcek=2)
    MOBILYA = duz("mobilya", (.30, .24, .19), .8)
    LAMBA = duz("lamba", (1., .62, .28), isima=7)
    GOVDE = duz("govde", (.10, .070, .048), .9, gurultu=.4, olcek=20)
    MOR = duz("lavanta", (.20, .15, .34), .8, gurultu=.4, olcek=40)
    M_CIT = yaprak_mal("cit", (.016, .062, .012), (.05, .15, .02), (.22, .42, .05), gecir=.4)
    M_SELVI = yaprak_mal("selvi", (.010, .036, .012), (.026, .075, .02), (.10, .20, .04), gecir=.3)
    M_ZEYTIN = yaprak_mal("zeytin", (.055, .095, .045), (.15, .21, .10), (.34, .46, .16), gecir=.42)
    AHSAP, nt, p, _ = mal("ahsap")
    k = nt.nodes.new("ShaderNodeTexCoord"); h = nt.nodes.new("ShaderNodeMapping"); h.inputs["Scale"].default_value = (14, 14, .8)
    g = nt.nodes.new("ShaderNodeTexNoise"); g.inputs["Detail"].default_value = 6; r = nt.nodes.new("ShaderNodeValToRGB")
    r.color_ramp.elements[0].color = (.12, .055, .024, 1); r.color_ramp.elements[1].color = (.36, .19, .09, 1)
    nt.links.new(k.outputs["Object"], h.inputs[0]); nt.links.new(h.outputs[0], g.inputs["Vector"])
    nt.links.new(g.outputs[0], r.inputs[0]); nt.links.new(r.outputs[0], p.inputs["Base Color"]); ayar(p, Roughness=.5)
    TUL, nt, p, c = mal("tul"); ayar(p, Base_Color=(.75, .70, .62, 1), Roughness=.9)
    t = nt.nodes.new("ShaderNodeBsdfTranslucent"); t.inputs[0].default_value = (.8, .72, .6, 1)
    kx = nt.nodes.new("ShaderNodeMixShader"); kx.inputs[0].default_value = .55
    nt.links.new(p.outputs[0], kx.inputs[1]); nt.links.new(t.outputs[0], kx.inputs[2]); nt.links.new(kx.outputs[0], c.inputs[0])
    CAM, nt, p, _ = mal("cam")
    ayar(p, Base_Color=(.93, .97, .96, 1), Transmission_Weight=1, Roughness=0, IOR=1.45)
    p.inputs["Thin Wall"].default_value = True if isinstance(p.inputs["Thin Wall"].default_value, bool) else 1
    OT = [0., 0.]                 # villa kendi koordinatında kuruluyor, bahçeye ötelenerek konuyor

    def kutu(x0, x1, y0, y1, z0, z1, m, pah=.012):
        """Köşe koordinatlarıyla kutu; z zeminden ölçülüyor."""
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Diagonal((x1 - x0, y1 - y0, z1 - z0, 1)))
        if pah: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(pah, min(x1 - x0, y1 - y0, z1 - z0) * .3), segments=2, affect="EDGES", profile=.5)
        me = bpy.data.meshes.new("yapi"); bm.to_mesh(me); bm.free(); me.materials.append(m)
        x0 += OT[0]; x1 += OT[0]; y0 += OT[1]; y1 += OT[1]
        o = nesne("yapi", me); o.location = ((x0 + x1) / 2, (y0 + y1) / 2, ZEMIN + (z0 + z1) / 2)
        return o

    def yapraklar(ad, P, boy, m, dik=.0):
        """Her noktaya ortadan katlı tek yaprak — 4 üçgen. P: (n,3)."""
        n = len(P); a = G.uniform(0, 2 * np.pi, n); e = G.uniform(-.6, 1.1, n) + dik
        y = np.stack([np.cos(a) * np.cos(e), np.sin(a) * np.cos(e), np.sin(e)], 1)
        s = np.stack([-np.sin(a), np.cos(a), G.uniform(-.5, .5, n)], 1)
        b = (boy * G.uniform(.6, 1.3, n))[:, None]
        V = np.stack([P, P + y * b * .5 + s * b * .22 + [0, 0, .04 * boy], P + y * b, P + y * b * .5 - s * b * .22 + [0, 0, .04 * boy]], 1).reshape(-1, 3)
        i = np.arange(n)[:, None] * 4
        F = np.concatenate([i + [0, 1, 2], i + [0, 2, 3]])
        me = bpy.data.meshes.new(ad); me.from_pydata(V.tolist(), [], F.tolist()); me.materials.append(m)
        return me

    def koy(me, x, y, z=0., olc=1., don=None):
        o = nesne("b", me); o.location = (x, y, ZEMIN + z); o.scale = (olc,) * 3 if isinstance(olc, (int, float)) else olc
        o.rotation_euler = (0, 0, R.random() * 6.28 if don is None else don); return o

    # ------------------------------------------------------------ çim
    def zemin(x0, x1, y0, y1, z, m):
        me = bpy.data.meshes.new("z"); me.from_pydata([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], [], [(0, 1, 2, 3)])
        me.materials.append(m); nesne("zemin", me)
    zemin(-120, 120, -30, 400, ZEMIN - .02, duz("cimalti", (.030, .060, .012), .95, gurultu=.4, olcek=3))
    CIM2 = yaprak_mal("cim2", (.060, .095, .022), (.16, .20, .055), (.42, .48, .12), damar=0, gecir=.4)
    KURU = duz("kuru", (.30, .22, .10), .9, gurultu=.3, olcek=60)
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1)
    for v in bm.verts: v.co *= 1 + .5 * noise.fractal(v.co * 1.3, 1, 2, 4)
    KESEK = bpy.data.meshes.new("kesek"); bm.to_mesh(KESEK); bm.free(); KESEK.materials.append(M_TOPRAK)
    DUSEN = yapraklar("dusen", np.zeros((1, 3)), .035, KURU, -.25)
    PAD = .92                                        # robotun oturduğu taş zeminin yarı eni
    adim = [(.15 + 1.9 * (i / 5) ** 1.4, 1.35 + i * .58) for i in range(6)]      # basamak taşları
    ENGEL = [(-PAD, PAD, -PAD, PAD), (1.5, 12, 4.4, 40)] + [(x - .33, x + .33, y - .19, y + .19) for x, y in adim]

    def cim_parca(k, cx=None, cy=None):
        """Çim kümesi. Merkez verilirse taşın üstüne düşen saplar atılıyor;
        ortak küme taşın kenarına konunca otlar taşın içinden çıkıyordu."""
        n = 2100; x = G.uniform(-.27, .27, n); y = G.uniform(-.27, .27, n)
        if cx is not None:
            tut = np.ones(n, bool)
            for a0, a1, b0, b1 in ENGEL: tut &= ~((x + cx > a0) & (x + cx < a1) & (y + cy > b0) & (y + cy < b1))
            x, y = x[tut], y[tut]; n = len(x)
            if not n: return None
        a = G.uniform(0, 2 * np.pi, n)
        # Biçilmiş ama düzgün olmayan çim: boy yer yer değişiyor
        b = G.uniform(.016, .046, n) * (1 + .35 * np.sin(x * 19 + k) * np.cos(y * 17 - k)); e = G.uniform(.1, .95, n); V = []
        dx, dy = np.cos(a), np.sin(a)
        for t, w in ((0, .0013), (.5, .0011), (1, .0002)):
            for s in (-1, 1):
                V.append(np.stack([x + dx * e * b * t * t - dy * w * s, y + dy * e * b * t * t + dx * w * s, b * t * (1 - .3 * e * t) - .01], 1))
        V = np.stack(V, 1).reshape(-1, 3); i = np.arange(n)[:, None] * 6
        F = np.stack([i + [0, 1, 3, 2], i + [2, 3, 5, 4]], 1).reshape(-1, 4)
        me = bpy.data.meshes.new("cim"); me.from_pydata(V.tolist(), [], F.tolist())
        for m in (M_CIM, CIM2, KURU): me.materials.append(m)
        me.polygons.foreach_set("material_index", np.repeat(G.choice(3, n, p=(.60, .33, .07)), 2).tolist())
        return me
    parca = [cim_parca(k) for k in range(7)]
    for j in range(-9, 24):
        for i in range(-9, 26):
            x, y = i * .45, j * .45
            if x > 5 and y < 0: continue
            if any(a0 - .36 < x < a1 + .36 and b0 - .36 < y < b1 + .36 for a0, a1, b0, b1 in ENGEL):
                me = cim_parca(i + j, x, y)
                if me: koy(me, x, y, -.004, 1., 0)
                continue
            koy(R.choice(parca), x + R.uniform(-.05, .05), y + R.uniform(-.05, .05), -.006 + .008 * noise.noise(Vector((x, y, 0))), R.uniform(.85, 1.15))
    zemin(-PAD, PAD, -PAD, PAD, ZEMIN - .004, M_TOPRAK)
    n = 4; b = 2 * PAD / n                            # robotun altındaki eski taş döşeme
    for i in range(n):
        for j in range(n):
            x, y = -PAD + i * b, -PAD + j * b
            o = kutu(x + .006, x + b - .006, y + .006, y + b - .006, -.05, .012 + R.uniform(-.003, .003), TAS, .006)
            o.rotation_euler = (R.uniform(-.006, .006), R.uniform(-.006, .006), R.uniform(-.008, .008))
    for _ in range(420):                              # derzlerden çıkan ot
        c_ = R.randint(0, n) * b - PAD; u = R.uniform(-PAD, PAD); x, y = (c_, u) if R.random() < .5 else (u, c_)
        if noise.noise(Vector((x * 2.2, y * 2.2, 3))) < -.05: continue
        o = koy(parca[0], x, y, .004, (.05, .05, .55)); o.scale = (.06, .06, .6)
    for _ in range(700):                              # dökülmüş toprak
        a = R.random() * 6.28; r = .34 + abs(R.gauss(0, .13)); bm = None
        koy(KESEK, math.cos(a) * r, math.sin(a) * r, .013, R.uniform(.0006, .0035))
    for _ in range(110):                              # düşmüş yapraklar
        o = koy(DUSEN, R.uniform(-3, 2.5), R.uniform(-2.5, 4.5), .016, R.uniform(.7, 1.3)); o.rotation_euler.x = R.uniform(-.4, .4)

    # Terasa giden basamak taşları
    for i in range(6):
        o = kutu(-.33, .33, -.19, .19, -.05, .014, TAS, .008)
        o.location.x, o.location.y = adim[i]; o.rotation_euler.z = R.uniform(-.05, .05)

    # -------------------------------------------------------------- teras
    for i in range(16):
        for j in range(5):
            x, y = 1.5 + i * .6, 4.4 + j * .6
            kutu(x + .003, x + .597, y + .003, y + .597, -.05, .05 + R.uniform(-.002, .002), TAS, .005)

    # -------------------------------------------------------------- villa
    OT[:] = [-1.7, -8.6]
    X0, X1, Y0, Y1 = 4.2, 15.5, 16.0, 22.5
    kutu(X0, X1 + .3, Y0, Y1, .0, .14, TAS)
    kutu(X0, X1, Y1 - .25, Y1, .1, 3.1, IC); kutu(X1 - .25, X1, Y0, Y1, .1, 3.1, SIVA)
    kutu(X0 - 1.0, X1 + .4, Y0 - 1.7, Y1 + .2, 3.1, 3.42, SIVA, .02)        # saçak
    kutu(X0 - .9, X1 + .3, Y0 - 1.6, Y1, 3.06, 3.10, AHSAP, 0)              # ahşap saçak altı
    kutu(X0, X0 + .25, Y0 + 3, Y1, .1, 3.1, SIVA)
    kutu(12.2, 15.5, Y0 - .06, Y0 + .25, .1, 3.1, AHSAP, 0)
    for i in range(33): kutu(12.2 + i * .1, 12.26 + i * .1, Y0 - .10, Y0 - .05, .1, 3.1, AHSAP, .004)
    def cephe(x0, x1, y, z0, z1, n):
        kutu(x0, x1, y - .008, y + .008, z0, z1, CAM, 0)
        for i in range(n + 1):
            x = x0 + (x1 - x0) * i / n; kutu(x - .03, x + .03, y - .05, y + .05, z0, z1, KOYU, .004)
        for z in (z0, z1): kutu(x0, x1, y - .05, y + .05, z - .035, z + .035, KOYU, .004)
    cephe(X0, 12.2, Y0, .14, 3.06, 5)
    # üst kat: öne taşan beyaz kütle
    A0, A1, B0, B1 = 6.4, 14.6, 15.2, 21.6
    for a in ((A0, A1, B0, B1, 6.2, 6.5), (A0, A1, B0, B1, 3.42, 3.6), (A0, A0 + .3, B0, B1, 3.6, 6.2), (A1 - .3, A1, B0, B1, 3.6, 6.2)): kutu(*a, SIVA, .02)
    kutu(A0, A1, 19.6, 19.8, 3.6, 6.2, IC)
    cephe(A0 + .3, 11.2, B0 + 1.1, 3.62, 6.18, 3); kutu(11.2, A1 - .3, B0 + .5, B0 + 1.1, 3.6, 6.2, AHSAP, 0)
    kutu(A0 + .3, A1 - .3, B0 + .06, B0 + .075, 3.6, 4.55, CAM, 0)          # cam korkuluk
    # iç: mobilya, perde, sıcak ışık
    kutu(5.4, 8.0, 19.6, 20.5, .14, .60, MOBILYA, .06); kutu(5.4, 8.0, 20.3, 20.6, .5, .95, MOBILYA, .06)
    kutu(9.2, 11.4, 18.8, 19.7, .82, .88, AHSAP); kutu(9.4, 9.5, 18.9, 19.6, .1, .82, KOYU); kutu(11.1, 11.2, 18.9, 19.6, .1, .82, KOYU)
    def perde(x0, x1, y):                     # tül: dalgalı kumaş
        n = 90; V = []; F = []
        for i in range(n + 1):
            x = x0 + (x1 - x0) * i / n; yy = y + .035 * math.sin(i * .9) + .012 * math.sin(i * 2.3)
            V += [(x + OT[0], yy + OT[1], ZEMIN + .16), (x + OT[0], yy + OT[1], ZEMIN + 3.03)]
            if i: F.append((2 * i - 2, 2 * i, 2 * i + 1, 2 * i - 1))
        me = bpy.data.meshes.new("perde"); me.from_pydata(V, [], F); me.polygons.foreach_set("use_smooth", [True] * len(F))
        me.materials.append(TUL); nesne("perde", me)
    perde(4.3, 5.5, Y0 + .3); perde(10.7, 12.1, Y0 + .3)
    for x in (9.7, 10.3, 10.9): kutu(x - .1, x + .1, 19.15, 19.35, 1.85, 2.02, LAMBA, .03)
    def isik(x, y, z, bx, by, w):
        l = bpy.data.lights.new("ic", "AREA"); l.shape = "RECTANGLE"; l.size = bx; l.size_y = by; l.energy = w; l.color = (1, .60, .30)
        o = nesne("ic", l); o.location = (x + OT[0], y + OT[1], ZEMIN + z); o.visible_camera = o.visible_transmission = o.visible_glossy = False
    isik(8, 19.2, 2.95, 5, 2, 150); isik(9, 18, 6.1, 3, 1.5, 45)
    for i in range(6): isik(4.6 + i * 1.6, 15.2, 3.04, .12, .12, 14); kutu(4.55 + i * 1.6, 4.65 + i * 1.6, 15.15, 15.25, 3.045, 3.062, LAMBA, 0)
    OT[:] = [0., 0.]
    for x, y in ((-1.9, 2.3), (.9, 3.9)):                                  # yol aydınlatması
        kutu(x - .03, x + .03, y - .03, y + .03, 0, .34, KOYU); kutu(x - .025, x + .025, y - .025, y + .025, .29, .32, LAMBA, 0); isik(x, y, .28, .1, .1, .8)

    # ----------------------------------------------------------- bitkiler
    def cit(uz, en, yuk, n):
        u = G.uniform(-.5, .5, (n, 3)); f = G.integers(0, 5, n)
        for e, s in ((0, -.5), (1, .5)): u[f == e, 0] = s
        for e, s in ((2, -.5), (3, .5)): u[f == e, 1] = s
        u[f == 4, 2] = .5
        P = u * [uz, en, yuk] + [0, 0, yuk / 2] + G.normal(0, .018, (n, 3))
        return yapraklar("cit", P, .055, M_CIT)
    cekirdek = duz("citic", (.008, .02, .006), 1)
    c = cit(2, .7, 1.7, 15000)
    def cit_hatti(x0, y0, dik, adet):
        for i in range(adet):
            x, y = (x0, y0 + i * 2) if dik else (x0 + i * 2, y0)
            koy(c, x, y, 0, 1., (math.pi / 2 if dik else 0) + (math.pi if R.random() < .5 else 0))
            b = (.31, .98) if dik else (.98, .31); kutu(x - b[0], x + b[0], y - b[1], y + b[1], 0, 1.64, cekirdek, 0)
    cit_hatti(-3.7, -1.5, True, 6)
    alcak = cit(1.2, .5, 1.05, 9000)                 # arka çit alçak: güneş robota ulaşsın
    for i in range(6): koy(alcak, -3.1 + i * 1.18, 10.0, 0, 1., 0); kutu(-3.7 + i * 1.18, -2.5 + i * 1.18, 9.8, 10.2, 0, 1.0, cekirdek, 0)

    def selvi():
        n = 15000; t = G.random(n) ** 1.25; a = G.uniform(0, 6.283, n)
        r = .55 * np.sin(np.pi * np.clip(t * .93 + .07, 0, 1)) ** .7 * (1 - .45 * t) * G.uniform(.75, 1.08, n)
        return yapraklar("selvi", np.stack([np.cos(a) * r, np.sin(a) * r, .1 + t * 5.4], 1), .13, M_SELVI, .9)
    S = [selvi() for _ in range(2)]
    for x, y, o in ((-3.5, 10.9, .72), (-2.6, 11.1, .8), (1.7, 10.9, .7)): koy(R.choice(S), x, y, 0, o)

    def agac(yuk, cap, n):
        """Gövde + dallanan taç; yapraklar küme küme, arası gökyüzüne açık."""
        bm = bmesh.new(); uc = []
        def dal(p, y, b, r, kat):
            q = p + y * b
            d = y.to_track_quat("Z", "Y").to_matrix().to_4x4()
            bmesh.ops.create_cone(bm, segments=9, radius1=r, radius2=r * .68, depth=b * 1.04, matrix=Matrix.Translation((p + q) / 2) @ d)
            if kat == 0: uc.append(q); return
            if kat < 3: uc.append(q)
            for _ in range(3):
                yy = (y * .75 + Vector((R.gauss(0, .6), R.gauss(0, .6), R.uniform(0, .55)))).normalized()
                dal(q, yy, b * R.uniform(.62, .85), r * .6, kat - 1)
        dal(Vector((0, 0, 0)), Vector((.06, .03, 1)).normalized(), yuk * .33, .11, 4)
        g = bpy.data.meshes.new("govde"); bm.to_mesh(g); bm.free(); g.materials.append(GOVDE)
        U = np.array(uc)[G.integers(0, len(uc), n)] + G.normal(0, cap, (n, 3))
        return g, yapraklar("tac", U, .085, M_ZEYTIN)
    zey = [agac(3.4, .17, 26000) for _ in range(2)]
    for i, (x, y, o) in enumerate(((-2.55, 5.6, .78),)):
        d = R.random() * 6
        for me in zey[i % 2]: koy(me, x, y, 0, o, d)

    def lavanta():
        n = 170; a = G.uniform(0, 6.283, n); e = G.uniform(0, .75, n); b = G.uniform(.26, .44, n)
        u = np.stack([np.cos(a) * np.sin(e) * b, np.sin(a) * np.sin(e) * b, np.cos(e) * b], 1)
        t = np.repeat(np.linspace(.72, 1.05, 12), n); P = np.tile(u, (12, 1)) * t[:, None]
        alt = u[G.integers(0, n, 1700)] * G.uniform(.05, .72, (1700, 1))
        return yapraklar("lav_ust", P + G.normal(0, .003, P.shape), .017, MOR, .6), yapraklar("lav_alt", alt, .05, M_ZEYTIN, .9)
    L = [lavanta() for _ in range(3)]
    yer = [(-3.0 + R.uniform(-.2, .2), -.8 + i * .55) for i in range(16)] + [(-2.6 + i * .5, 9.3) for i in range(8)] + [(-1.32, -.55), (-1.45, -.15), (-1.38, .30)]
    for x, y in yer:
        d = R.random() * 6; o = R.uniform(.8, 1.15); l = R.choice(L)
        for me in l: koy(me, x + R.uniform(-.06, .06), y, 0, o, d)

    # Saksılar: el değmiş bir bahçe
    def saksi(x, y, r, bitki):
        bm = bmesh.new(); once = None
        for q, z in ((.70, 0), (.74, .02), (.95, 1.45), (1.05, 1.47), (1.06, 1.72), (.97, 1.73), (.93, 1.5), (0.001, 1.48)):
            h = [bm.verts.new((r * q * math.cos(t), r * q * math.sin(t), r * z)) for t in [6.2832 * i / 48 for i in range(48)]]
            if once:
                for i in range(48): bm.faces.new((once[i], once[(i + 1) % 48], h[(i + 1) % 48], h[i])).smooth = True
            once = h
        me = bpy.data.meshes.new("saksi"); bm.to_mesh(me); bm.free(); me.set_sharp_from_angle(angle=.7); me.materials.append(SAKSI)
        koy(me, x, y, .012)
        for me in bitki: koy(me, x, y, r * 1.45, r * 5.2)
    saksi(.80, .62, .105, L[0]); saksi(1.02, .36, .075, L[1]); saksi(1.75, 4.8, .19, L[2])

    # Mülkün dışındaki ağaçlar ve tepeler: sabah pusunda silik
    T = duz("tepe", (.035, .07, .03), 1)
    for _ in range(26):
        x = R.uniform(-38, 34)
        if -5 < x < 4: continue                 # güneşin robota gelen yolu açık kalsın
        o = R.uniform(1.5, 2.4); m = R.choice(zey)
        for me in m: koy(me, x, R.uniform(24, 48), -.5, o)
    for uz, yuk, th in ((230, 13, 8), (360, 32, 15)):
        n = 160; V = []; F = []
        for i in range(n + 1):
            x = (i / n - .5) * uz * 2.4; z = yuk * (.45 + .5 * noise.noise(Vector((x / uz * 2.6, th, 0))) + .05 * noise.noise(Vector((x / uz * 11, th, 3))))
            V += [(x, uz, -2), (x, uz + 5, max(.5, z))]
            if i: F.append((2 * i - 2, 2 * i, 2 * i + 1, 2 * i - 1))
        me = bpy.data.meshes.new("tepe"); me.from_pydata(V, [], F); me.materials.append(T); nesne("tepe", me)
