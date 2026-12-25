"""Gerçek uç kafası — kullanıcının fotoğrafı ve videosundan.

ÖLÇÜLER TAHMİNİ: kumpasla ölçülmedi, fotoğraftaki kaba oranlandı. Yalnız
film içindir; panelin `makine.js` modeline buradan sayı taşınmasın.

Kafa yereli: z=0 su ağzı, (0,0) makinenin (X,Y) koordinatı.
"""
import math, random
import bpy, bmesh
from mathutils import Matrix, Vector

ALT, UST = .016, .150            # kırmızı panellerin altı ve üstü
DR, YARIM = .064, .025           # panelin merkeze uzaklığı, yarı eni
ACILAR = [math.radians(a) for a in (-90, 30, 150)]
TEPE = UST + .006
SENSOR_UST = .245


def mal(ad, renk, metal=0., puruz=.45, katman=0., **ek):
    m = bpy.data.materials.new(ad); nt = m.node_tree; N, L = nt.nodes, nt.links; N.clear()
    c = N.new("ShaderNodeOutputMaterial"); p = N.new("ShaderNodeBsdfPrincipled"); L.new(p.outputs[0], c.inputs[0])
    p.inputs["Base Color"].default_value = (*renk, 1)
    p.inputs["Metallic"].default_value = metal; p.inputs["Roughness"].default_value = puruz
    for k, v in ek.items(): p.inputs[k.replace("_", " ")].default_value = v
    if katman:                   # 3B baskının katman izi ya da vida dişi
        k = N.new("ShaderNodeTexCoord"); w = N.new("ShaderNodeTexWave"); b = N.new("ShaderNodeBump")
        w.bands_direction = "Z"; w.inputs["Scale"].default_value = .314 / katman
        w.inputs["Distortion"].default_value = 0
        b.inputs["Strength"].default_value = .25 if katman < .0008 else .9
        b.inputs["Distance"].default_value = katman * .3
        L.new(k.outputs["Object"], w.inputs["Vector"]); L.new(w.outputs[1], b.inputs["Height"])
        L.new(b.outputs[0], p.inputs["Normal"])
    return m


def kur(ata, nesne):
    KIRMIZI = mal("kirmizi", (.50, .038, .018), puruz=.42, katman=.0004)
    FILDISI = mal("fildisi", (.80, .66, .44), puruz=.48, katman=.0004, Subsurface_Weight=.25, Subsurface_Scale=.003)
    BEYAZ = mal("beyaz", (.82, .81, .77), puruz=.45, katman=.0004)
    SIYAH = mal("siyah", (.012, .012, .013), puruz=.4, katman=.0004)
    NIKEL = mal("nikel", (.72, .69, .63), 1, .22)
    DIS = mal("dis", (.72, .69, .63), 1, .25, katman=.001)
    TURUNCU = mal("turuncu", (.85, .22, .01), puruz=.35)
    LED = mal("led", (.9, .02, .01), Emission_Color=(1, .03, .01, 1), Emission_Strength=9)
    GRI = mal("gri", (.16, .16, .17), puruz=.5)
    MAVI = mal("mavi", (.01, .13, .42), puruz=.35)
    YESIL = mal("yesil", (.01, .28, .20), puruz=.35)
    SEFFAF = mal("seffaf", (.93, .96, .97), puruz=.12, Transmission_Weight=.9, IOR=1.4)

    def ekle(bm, m, pah=0., mat=None):
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        if pah:
            bmesh.ops.bevel(bm, geom=[k for k in bm.edges if len(k.link_faces) == 2 and k.calc_face_angle() > .5],
                            offset=pah, segments=3, affect="EDGES", profile=.5)
        me = bpy.data.meshes.new("kafa"); bm.to_mesh(me); bm.free()
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
        me.set_sharp_from_angle(angle=math.radians(35)); me.materials.append(m)
        o = nesne("kafa", me, ata)
        if mat is not None: o.matrix_local = mat
        return o

    def kutu(b, yer, m, pah=.0008, don=None):
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Diagonal((*b, 1)))
        return ekle(bm, m, min(pah, min(b) * .3), Matrix.Translation(yer) @ (don or Matrix()))

    def silindir(r, boy, yer, m, r2=None, don=None, n=40, pah=.0004):
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=n, radius1=r, radius2=r if r2 is None else r2, depth=boy)
        return ekle(bm, m, pah, Matrix.Translation(yer) @ (don or Matrix()))

    def levha(nok, z0, z1, m, pah=.001, ic=None):
        """Çokgen levha; `ic` verilirse halka."""
        bm = bmesh.new()
        def h(p, z): return [bm.verts.new((x, y, z)) for x, y in p]
        a, b = h(nok, z0), h(nok, z1); n = len(nok)
        for i in range(n): bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
        if ic is None: bm.faces.new(a); bm.faces.new(b)
        else:
            c, d = h(ic, z0), h(ic, z1)
            for i in range(n):
                j = (i + 1) % n
                bm.faces.new((c[i], c[j], d[j], d[i])); bm.faces.new((a[i], a[j], c[j], c[i])); bm.faces.new((b[i], b[j], d[j], d[i]))
        return ekle(bm, m, pah)

    def altigen(pay):
        out = []
        for a in ACILAR:
            n = Vector((math.cos(a), math.sin(a))); t = Vector((-n.y, n.x)); y = YARIM + pay * .577
            out += [n * (DR + pay) - t * y, n * (DR + pay) + t * y]
        return out

    def kablo(nok, r, m):
        c = bpy.data.curves.new("kablo", "CURVE"); c.dimensions = "3D"; c.bevel_depth = r; c.bevel_resolution = 4; c.resolution_u = 16
        s = c.splines.new("BEZIER"); s.bezier_points.add(len(nok) - 1)
        for b, p in zip(s.bezier_points, nok):
            b.co = p; b.handle_left_type = b.handle_right_type = "AUTO"
        c.materials.append(m); nesne("kablo", c, ata)

    def civata(yer, a, r=.0042):
        d = Matrix.Rotation(a, 4, "Z") @ Matrix.Rotation(math.pi / 2, 4, "Y")
        n = Vector((math.cos(a), math.sin(a), 0)); y = Vector(yer)
        silindir(r * 1.45, .0012, y + n * .0006, NIKEL, don=d)
        silindir(r, .0036, y + n * .003, NIKEL, don=d @ Matrix.Rotation(.3, 4, "Z"), n=6)
        silindir(r * .5, .0022, y + n * .0055, DIS, don=d, n=20)

    # --- üst levha: iki kat siyah, köşeleri kesik üçgen
    levha(altigen(.007), UST, TEPE, SIYAH, .0012)
    levha(altigen(-.018), TEPE, TEPE + .005, SIYAH, .001)
    for p in altigen(.001): silindir(.0024, .0016, (p[0], p[1], TEPE + .0008), NIKEL)

    # --- kırmızı paneller: iki derin dikey kanal
    for a in ACILAR:
        d = Matrix.Rotation(a + math.pi / 2, 4, "Z"); bm = bmesh.new()
        # Kesit (x teğet, y dışa negatif): kanallar gerçek oyuk
        k = [(-YARIM, .012), (-YARIM, 0)]
        for c in (-.0105, .0105): k += [(c - .0034, 0), (c - .0034, .0055), (c + .0034, .0055), (c + .0034, 0)]
        k += [(YARIM, 0), (YARIM, .012)]
        a0 = [bm.verts.new((x, y - DR, ALT)) for x, y in k]; b0 = [bm.verts.new((x, y - DR, UST)) for x, y in k]
        for i in range(len(k)):
            j = (i + 1) % len(k); bm.faces.new((a0[i], a0[j], b0[j], b0[i]))
        bm.faces.new(a0); bm.faces.new(b0)
        ekle(bm, KIRMIZI, .0009, d)
        for z in (ALT + .030, UST - .030):
            for s in (-.0105, .0105): silindir(.0019, .003, d @ Vector((s, -DR + .005, z - .013)), NIKEL, don=d @ Matrix.Rotation(math.pi / 2, 4, "X"))

    # --- fildişi bantlar
    for z in (ALT + .022, UST - .036):
        levha(altigen(.0062), z, z + .0145, FILDISI, .0012, ic=altigen(.0003))
        for a in ACILAR: civata((math.cos(a) * (DR + .0062), math.sin(a) * (DR + .0062), z + .0072), a)
        p = altigen(.0063)                       # uzun yüzlerdeki ayar delikleri
        for i in (1, 3, 5):
            u, v = p[i], p[(i + 1) % 6]; o = (v - u).normalized(); n = Vector((o.y, -o.x))
            don = Matrix.Rotation(math.atan2(n.y, n.x), 4, "Z") @ Matrix.Rotation(math.pi / 2, 4, "Y")
            for t in (.3, .43, .57, .7):
                q = u.lerp(v, t); silindir(.0013, .0004, (q.x, q.y, z + .0072), SIYAH, don=don, n=20, pah=0)

    # --- içerideki üç taşıyıcı (dinlenen uçlar yukarıda)
    for i, a in enumerate(ACILAR):
        d = Matrix.Rotation(a + math.pi / 2, 4, "Z")
        def y(x, yy, z): return d @ Vector((x, yy - DR, z))
        kutu((.026, .012, .055), y(0, .020, .088), BEYAZ, .002, d)
        kutu((.016, .018, .030), y(.004, .031, .072), BEYAZ, .002, d)
        kutu((.030, .010, .026), y(0, .027, .128), SIYAH, .001, d)
        silindir(.0016, .125, y(-.014, .024, .086), NIKEL)
        silindir(.0016, .125, y(.014, .024, .086), NIKEL)
        if i == 1: silindir(.0055, .022, y(.004, .031, .050), SIYAH); silindir(.0012, .02, y(.004, .031, .030), NIKEL)
        if i == 2:                                # nem probu: iki çatal
            for s in (-.004, .004): kutu((.004, .0014, .030), y(s, .031, .042), NIKEL, .0004, d)

    # --- su ağzı: siyah başlık + saydam meme, şeffaf hortum
    kutu((.020, .020, .034), (0, 0, .062), BEYAZ, .002)
    silindir(.0085, .020, (0, 0, .036), SIYAH, pah=.0012)
    silindir(.0066, .005, (0, 0, .0235), SIYAH, r2=.0085)
    silindir(.0022, .021, (0, 0, .0105), SEFFAF, r2=.0040, pah=.0002)
    kablo([(.004, 0, .078), (.012, -.012, .10), (.022, .004, .128), (.012, .018, .156), (.010, .040, .20)], .0024, SEFFAF)

    # --- endüktif sensörler
    for i, a in enumerate(ACILAR):
        b = a + math.radians(38); x, yy = math.cos(b) * .044, math.sin(b) * .044
        silindir(.0032, .022, (x, yy, TEPE + .010), NIKEL)
        silindir(.0058, .009, (x, yy, TEPE + .0255), TURUNCU)
        silindir(.0060, .052, (x, yy, TEPE + .056), DIS)
        for dz in (.034, .043): silindir(.0098, .004, (x, yy, TEPE + dz), NIKEL if dz < .04 else SIYAH, n=6)
        silindir(.0052, .005, (x, yy, TEPE + .0845), LED)
        silindir(.0036, .006, (x, yy, TEPE + .089), GRI)
        r = Vector((x, yy, 0)).normalized()
        kablo([(x, yy, TEPE + .090), (x + r.x * .006, yy + r.y * .006, TEPE + .112), (x * .7, yy * .7 + .02, TEPE + .122),
               (.012, .045, TEPE + .10), (.014, .046, TEPE + .05)], .0017, GRI)
        # kolu taşıyan siyah köprü
        dd = Matrix.Rotation(b, 4, "Z")
        kutu((.036, .013, .005), (x * .62, yy * .62, TEPE + .037), SIYAH, .001, dd)

    # --- kafayı Z arabasına bağlayan siyah gövde + kart ve kablo demeti
    kutu((.040, .030, .085), (0, .004, TEPE + .045), SIYAH, .002)
    kutu((.050, .006, .060), (0, .058, TEPE + .035), SIYAH, .001)
    R = random.Random(3)
    for i in range(12):
        m = (MAVI, YESIL, SIYAH)[i % 3]; x = -.02 + i * .0035
        kablo([(x, .060, TEPE + .02), (x - .02 + R.uniform(-.008, .008), .072 + R.uniform(0, .012), TEPE - .01 + R.uniform(-.02, .02)),
               (-.045 + R.uniform(-.008, .008), .050, TEPE - .05 + R.uniform(-.02, .02)), (-.022, .030, TEPE - .06)], .0008, m)
    # --- lazer modülü: kafanın sol yanında, dik aşağı bakıyor
    lx, ly = -.105, -.010
    kutu((.060, .010, .005), (lx * .72, ly * .5, .118), SIYAH, .001)
    kutu((.020, .022, .012), (lx, ly, .118), SIYAH, .0015)
    silindir(.0062, .036, (lx, ly, .100), SIYAH)
    silindir(.0066, .006, (lx, ly, .083), NIKEL)
    silindir(.0026, .0012, (lx, ly, .0796), LED, pah=0)
    kablo([(lx, ly, .124), (lx - .012, ly + .010, .140), (lx + .02, .040, .150), (-.024, .052, TEPE + .01)], .0011, TURUNCU)
    return dict(SIYAH=SIYAH, NIKEL=NIKEL, MAVI=MAVI, kutu=kutu, silindir=silindir, kablo=kablo)
