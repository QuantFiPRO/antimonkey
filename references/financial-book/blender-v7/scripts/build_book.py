"""V7 research binder: V6's construction re-authored for the V7 page allocation.

The leather covers, signature stacks, print surfaces, 32-pose turn, three-ring
mechanism and corner guards are V5/V6's. V7 changes only what the page list
owns: the chapter tabs (one per shareholder-letter year; Institutions joins as
VI, Analyst Coverage becomes VII) and every tab's sheet attachment, which
follows the spreads including the edition's 13F register. The runtime closes the front cover itself.

blender --background --factory-startup --python-exit-code 1 --python build_book.py
All geometry, morphs and PBR maps are original. Preview-only page textures stay
local; they are stripped before GLB export. Never reads or changes Foundry assets.
"""
import bpy, math, json, sys, hashlib
from pathlib import Path
from mathutils import Vector, Matrix

ROOT=Path(__file__).resolve().parents[1]
TEX=ROOT/'textures'; OUT=ROOT/'analysis'; OUT.mkdir(parents=True,exist_ok=True)
layout=json.loads((TEX/'model-layout.json').read_text())
geometry=layout['geometry']
W,H,GAP=geometry['pageWidth'],geometry['pageHeight'],.016
THICK=geometry['sheetThickness']; FLOOR=geometry['stackFloor']
LEFT,RIGHT=geometry['initialLeftSheets'],geometry['initialRightSheets']
BASE=FLOOR+RIGHT*THICK+.0018
N,M,POSES=80,24,geometry['morphPoseCount']
FPS,DURATION=geometry['fps'],geometry['durationSeconds']
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.name='PageTurn'
scene.unit_settings.system='METRIC'
scene['prototype']='Antimonkey Financial Book V7 — research binder'
scene['total_sheets']=LEFT+RIGHT; scene['sheet_thickness']=THICK
scene['page_width']=W; scene['page_height']=H
scene.render.fps=FPS; scene.frame_start=1; scene.frame_end=1+round(DURATION*FPS)

def material(name,color,rough=.7,metal=0,base=None,norm=None,orm=None):
    m=bpy.data.materials.new(name); m.use_nodes=True
    nodes=m.node_tree.nodes; links=m.node_tree.links
    p=next(n for n in nodes if n.type=='BSDF_PRINCIPLED')
    p.inputs['Base Color'].default_value=(*color,1); p.inputs['Roughness'].default_value=rough
    p.inputs['Metallic'].default_value=metal
    p.inputs['Specular IOR Level'].default_value=.24 if metal==0 else .5
    def image(name):
        n=nodes.new('ShaderNodeTexImage'); n.image=bpy.data.images.load(str(TEX/name),check_existing=True)
        return n
    if base: links.new(image(base).outputs['Color'],p.inputs['Base Color'])
    if norm:
        t=image(norm); t.image.colorspace_settings.name='Non-Color'; normal=nodes.new('ShaderNodeNormalMap')
        normal.inputs['Strength'].default_value=.24; links.new(t.outputs['Color'],normal.inputs['Color'])
        links.new(normal.outputs['Normal'],p.inputs['Normal'])
    if orm:
        t=image(orm); t.image.colorspace_settings.name='Non-Color'; split=nodes.new('ShaderNodeSeparateColor')
        links.new(t.outputs['Color'],split.inputs['Color']); links.new(split.outputs['Green'],p.inputs['Roughness'])
        links.new(split.outputs['Blue'],p.inputs['Metallic'])
    return m

desk=material('Publication_Near_Black_Desk',(.003,.003,.003),rough=.97)
leather=material('Charcoal_Leather_Original_PBR',(.02,.02,.02),base='leather-charcoal.jpg',norm='leather-normal.png',orm='leather-orm.png')
paper=material('Warm_Ivory_Paper',(.91,.87,.78),base='paper-ivory.jpg',norm='paper-normal.png')
edge=material('Paper_Edge',(.59,.51,.39),.92)
thread=material('Binding_Linen',(.48,.34,.20),.9)
seam=material('Cover_Stitch',(.10,.075,.045),.92)
gold=material('Restrained_Brass_Foil',(.54,.36,.15),.32,.72)
black=material('Gutter_Shadow',(.008,.006,.004),.95)
tabivory=material('Tab_Ivory',(.87,.80,.66),.82,norm='paper-normal.png')
tableather=material('Tab_Charcoal',(.014,.013,.012),.77,norm='leather-normal.png',orm='leather-orm.png')
# Binder hardware: dark polished gunmetal rings and rail, brushed guards.
gunmetal=material('Binder_Gunmetal',(.26,.265,.27),.24,1.0)
guardmetal=material('Binder_Corner_Guard',(.085,.085,.09),.52,1.0)

def mesh(name,verts,faces,mat,uvs=None):
    data=bpy.data.meshes.new(name); data.from_pydata(verts,[],faces); data.update()
    obj=bpy.data.objects.new(name,data); scene.collection.objects.link(obj); data.materials.append(mat)
    if uvs:
        uv=data.uv_layers.new(name='Page_UV')
        for poly in data.polygons:
            for li in poly.loop_indices: uv.data[li].uv=uvs[data.loops[li].vertex_index]
    for p in data.polygons: p.use_smooth=True
    return obj

def box(name,loc,size,mat,bevel=0):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc); o=bpy.context.object; o.name=name
    o.dimensions=size; bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    o.data.materials.append(mat)
    if bevel:
        mod=o.modifiers.new('Soft_Physical_Edges','BEVEL'); mod.width=bevel; mod.segments=3
        bpy.context.view_layer.objects.active=o; bpy.ops.object.modifier_apply(modifier=mod.name)
        mod=o.modifiers.new('Weighted_Normals','WEIGHTED_NORMAL'); bpy.ops.object.modifier_apply(modifier=mod.name)
    return o

def curve(name,points,radius,mat):
    d=bpy.data.curves.new(name,'CURVE'); d.dimensions='3D'; d.bevel_depth=radius; d.bevel_resolution=2
    s=d.splines.new('POLY'); s.points.add(len(points)-1)
    for p,co in zip(s.points,points): p.co=(*co,1)
    o=bpy.data.objects.new(name,d); scene.collection.objects.link(o); d.materials.append(mat)
    bpy.context.view_layer.objects.active=o; o.select_set(True); bpy.ops.object.convert(target='MESH'); o.select_set(False)
    return o

deskobj=box('Desk_Walnut',(0,0,-.09),(15,12,.16),desk,.035)
# Primitive cube UVs devote only a quarter of the map to the desktop face.
# Planar 6 x 4 m mapping preserves fine wood grain within the close book camera.
for polygon in deskobj.data.polygons:
    if polygon.normal.z>.95:
        for loop_index in polygon.loop_indices:
            co=deskobj.data.vertices[deskobj.data.loops[loop_index].vertex_index].co
            deskobj.data.uv_layers.active.data[loop_index].uv=(co.x/6+.5,co.y/4+.5)
box('Cover_Front',(-1.43,0,.023),(2.82,3.90,.047),leather,.016)
box('Cover_Rear',(1.43,0,.023),(2.82,3.90,.047),leather,.016)
box('Spine', (0,0,.032),(.23,3.94,.072),leather,.025)
for side in [-1,1]:
    curve('Cover_Edge_Stitch_'+str(side),[(side*.13,-1.9,.048),(side*2.79,-1.9,.048),(side*2.79,1.9,.048),(side*.13,1.9,.048)],.001,seam)

def profile(u):
    x=u*W
    # Book signatures open into a shallow, broad shoulder, rather than V1's sharp ridge.
    return .024*math.exp(-x/.17)+.055*(x/.23)*math.exp(1-x/.23)+.013*math.sin(math.pi*u)

def stack(side):
    # Real separately layered shell rims, with curved signature shoulders and quiet
    # cutting/alignment variation. Joined per stack so logical mass remains scalable.
    verts=[]; faces=[]; uvs=[]; half=LEFT if side<0 else RIGHT; segments=24
    for k in range(half):
        # The print and signature rim share the same head/foot trim. V3's
        # 4% gutter-only print contraction exposed these entire ivory rims.
        outer=W+GAP+.012*(1-k/half)+.0006*math.sin(k*2.399)
        yn=H/2-.0015+.003*(1-k/half)+.00035*math.sin(k*1.313)
        at=len(verts)
        for top in [0,1]:
            for end in [-1,1]:
                for i in range(segments+1):
                    u=i/segments; x=GAP+.0008+(outer-GAP-.0008)*u
                    z=(k+top*.91)/half + profile((x-GAP)/W)*((k+top*.91)/half)**.7/(half*THICK)
                    verts.append((side*x,end*yn,z)); uvs.append((u,(k+top*.91)/half))
        row=segments+1
        for i in range(segments):
            faces += [(at+i,at+i+1,at+row+i+1,at+row+i),
                      (at+2*row+i,at+3*row+i,at+3*row+i+1,at+2*row+i+1),
                      (at+i,at+2*row+i,at+2*row+i+1,at+i+1),
                      (at+row+i,at+row+i+1,at+3*row+i+1,at+3*row+i)]
        faces += [(at,at+row,at+3*row,at+2*row),
                  (at+segments,at+2*row+segments,at+3*row+segments,at+row+segments)]
    if side>0: faces=[tuple(reversed(f)) for f in faces]
    obj=mesh('Stack_Left' if side<0 else 'Stack_Right',verts,faces,paper,uvs)
    obj.location.z=FLOOR; obj.scale.z=half*THICK
    obj['base_sheets']=half; obj['unit_height']=1; obj['floor']=FLOOR; obj['stack_profile_encoding']='layer-from-uv-v'
    for poly in obj.data.polygons: poly.use_smooth=False
    return obj
stack(-1); stack(1)

def static_page(side,name):
    v=[]; uv=[]
    for j in range(M+1):
        y=-H/2+H*j/M
        for i in range(N+1):
            u=i/N; page_y=y*(1-.0015/(H/2))
            v.append((side*(GAP+W*u),page_y,BASE+profile(u)+.0007*math.sin(y*2.7)*u*u+.0006*math.sin(y*4.1)*u**5))
            uv.append((u if side>0 else 1-u,j/M))
    f=[]
    for j in range(M):
        for i in range(N):
            at=j*(N+1)+i; q=(at,at+1,at+N+2,at+N+1)
            f.append(q if side>0 else tuple(reversed(q)))
    return mesh(name,v,f,paper,uv)
left=static_page(-1,'Page_Surface_Left'); right=static_page(1,'Page_Surface_Right')
left.location.z=(LEFT-RIGHT)*THICK

def turning_positions(p,offset):
    # Arc-length integration along each paper row preserves cross-page dimensions.
    # A diagonal lead gives the top fore-edge a small natural head start. The curl
    # migrates along the leaf as it rises; twist vanishes exactly at both endpoints.
    theta=math.pi*p; envelope=math.sin(math.pi*p); vertices=[]
    for j in range(M+1):
        y=-H/2+H*j/M; row=y/(H/2)
        xs=[GAP*(1-2*p)]; zs=[0]; angles=[]
        for i in range(N):
            u=(i+.5)/N
            curl=.86*envelope*math.sin(math.pi*u)+.14*math.sin(2*math.pi*p)*u*u
            twist=.13*envelope*row*(.18+.82*u)
            a=theta+curl+twist; angles.append(a)
            xs.append(xs[-1]+W/N*math.cos(a)); zs.append(zs[-1]+W/N*math.sin(a))
        for i in range(N+1):
            u=i/N; a=angles[min(N-1,i)]
            # Crosswise flex is subtle; no rubbery broad paper stretch.
            page_y=y*(1-.0015/(H/2))+.006*envelope*math.sin(math.pi*u)*math.sin(y*math.pi/H)
            settle_profile=profile(u)+.0007*math.sin(y*2.7)*u*u+.0006*math.sin(y*4.1)*u**5
            vertices.append((xs[i]-math.sin(a)*offset,page_y,BASE+settle_profile+zs[i]+math.cos(a)*offset))
    return vertices

def animate(obj,coords):
    obj.shape_key_add(name='Basis')
    targets=[]
    for k in range(1,POSES+1):
        key=obj.shape_key_add(name=f'Turn_{k:02d}')
        for vertex,co in zip(key.data,coords(k/POSES)): vertex.co=co
        targets.append(key)
    # Sampled one-hot absolute poses expressed as relative shape keys; glTF weights are portable.
    for k in range(POSES+1):
        frame=1+k*(DURATION*FPS)/POSES
        for i,key in enumerate(targets):
            key.value=1.0 if i==k-1 else 0.0; key.keyframe_insert('value',frame=frame)
    action=obj.data.shape_keys.animation_data.action; action.name='PageTurn'
    for slot in action.slots:
        for layer in action.layers:
            for strip in layer.strips:
                channel=strip.channelbag(slot)
                if channel:
                    for f in channel.fcurves:
                        for point in f.keyframe_points: point.interpolation='LINEAR'
    obj['turn_duration_seconds']=DURATION; obj['replace_page_texture']=True; obj['grid_columns']=N+1; obj['grid_rows']=M+1

faces=[]; uv=[]
for j in range(M+1):
    for i in range(N+1): uv.append((i/N,j/M))
for j in range(M):
    for i in range(N):
        at=j*(N+1)+i; faces.append((at,at+1,at+N+2,at+N+1))
front=mesh('Turning_Sheet_Front',turning_positions(0,THICK/2),faces,paper,uv)
back=mesh('Turning_Sheet_Back',turning_positions(0,-THICK/2),[tuple(reversed(f)) for f in faces],paper,[(1-u,v) for u,v in uv])
animate(front,lambda p:turning_positions(p,THICK/2)); animate(back,lambda p:turning_positions(p,-THICK/2))
# Three exposed edges make the turning sheet a physical object, not double-sided planes.
boundary=list(range(N+1))+[j*(N+1)+N for j in range(1,M+1)]+[M*(N+1)+i for i in range(N-1,-1,-1)]
def edgecoords(p):
    a=turning_positions(p,THICK/2); b=turning_positions(p,-THICK/2)
    return [a[i] for i in boundary]+[b[i] for i in boundary]
L=len(boundary); ef=[(i,i+1,i+1+L,i+L) for i in range(L-1)]
turnedge=mesh('Turning_Sheet_Edge',edgecoords(0),ef,edge); animate(turnedge,edgecoords)

# Concealed three-ring mechanism. A ring centred on the turn pivot, at the
# print height of its punched hole, keeps the hole on the wire through every
# sampled pose (validated in validate-glb.mjs against the exported morphs).
binding=layout['binding']
hole_u=binding['holeInset']/W
ring_z=BASE+profile(hole_u)
ring_radius=binding['ringRadius']; wire=binding['wireRadius']
rings=[]
for depth in binding['ringDepths']:
    bpy.ops.mesh.primitive_torus_add(major_radius=ring_radius,minor_radius=wire,major_segments=72,minor_segments=10,location=(0,depth,ring_z),rotation=(math.pi/2,0,0))
    ring=bpy.context.object; ring.name=f'Binder_Ring_{len(rings)+1}'
    bpy.ops.object.transform_apply(location=False,rotation=True,scale=True)
    for uv_layer in list(ring.data.uv_layers): ring.data.uv_layers.remove(uv_layer)
    ring.data.materials.append(gunmetal)
    for polygon in ring.data.polygons: polygon.use_smooth=True
    ring['ring_radius']=ring_radius; ring['wire_radius']=wire; ring['centre_z']=ring_z; ring['depth']=depth
    rings.append(ring)
# The rail sits in the gutter between the signature stacks, carrying the rings.
rail_top=ring_z-ring_radius+wire*.4
rail=box('Binder_Rail',(0,0,(FLOOR+rail_top)/2),(.03,H-.32,rail_top-FLOOR),gunmetal,.008)
for uv_layer in list(rail.data.uv_layers): rail.data.uv_layers.remove(uv_layer)
rail['mechanism']='concealed-three-ring'

def corner_guard(name,cx,cy,sx,sy):
    """Folded metal cap over an outer cover corner: a triangular prism whose two
    outer faces sit just proud of the cover edges."""
    leg=.12; lip=.0032; top=.047+.0035; bottom=-.0035
    ox,oy=cx+sx*lip,cy+sy*lip
    corners=[(ox,oy),(ox-sx*(leg+lip),oy),(ox,oy-sy*(leg+lip))]
    verts=[(x,y,top) for x,y in corners]+[(x,y,bottom) for x,y in corners]
    faces=[(0,1,2),(3,5,4),(0,3,4,1),(1,4,5,2),(2,5,3,0)]
    if sx*sy<0: faces=[tuple(reversed(face)) for face in faces]
    obj=mesh(name,verts,faces,guardmetal)
    for uv_layer in list(obj.data.uv_layers): obj.data.uv_layers.remove(uv_layer)
    mod=obj.modifiers.new('Soft_Metal_Edges','BEVEL'); mod.width=.0016; mod.segments=2; mod.limit_method='ANGLE'
    bpy.context.view_layer.objects.active=obj; bpy.ops.object.modifier_apply(modifier=mod.name)
    for polygon in obj.data.polygons: polygon.use_smooth=False
    return obj
for sx in (-1,1):
    for sy in (-1,1):
        corner_guard(f"Cover_Corner_Guard_{'L' if sx<0 else 'R'}{'F' if sy<0 else 'H'}",sx*2.84,sy*1.95,sx,sy)

chapters=layout['chapters']
fontpath=Path('C:/Windows/Fonts/georgia.ttf')
font=bpy.data.fonts.load(str(fontpath)) if fontpath.exists() else None
for k,c in enumerate(chapters):
    if c.get('status')=='planned': continue
    ident=c['id']; y=H/2-H*c.get('tabY',.10+k*.13)
    mat=tabivory if k==0 else tableather
    tabheight=H*c.get('tabHeight',.164)
    tab=box('Tab_'+ident,(W+GAP+.09,y,BASE+.001-c['sheetIndex']*THICK+.0007*math.sin(y*2.7)+.0006*math.sin(y*4.1)),(.235,tabheight,.009),mat,.003)
    # Bevel interpolation collapses primitive-cube UVs on thin corners. Project
    # each polygon in its own dominant-normal plane, including the edge facets,
    # so the normal-mapped glTF tangent basis has nonzero UV area everywhere.
    for polygon in tab.data.polygons:
        axis=max(range(3),key=lambda i:abs(polygon.normal[i]))
        a,b=(axis+1)%3,(axis+2)%3
        dims=(.235,tabheight,.009)
        for li in polygon.loop_indices:
            co=tab.data.vertices[tab.data.loops[li].vertex_index].co
            tab.data.uv_layers.active.data[li].uv=(co[a]/dims[a]+.5,co[b]/dims[b]+.5)
    tab['chapter_id']=ident; tab['start_spread']=c['startSpread']; tab['attached_sheet']=RIGHT+c['sheetIndex']
    d=bpy.data.curves.new('Tab_Label','FONT'); d.body=f"{'' if c.get('section') else c['roman']}  {c.get('tabLabel',c['label']).upper()}".strip()
    if font: d.font=font
    d.resolution_u=3  # V6/V7: the chapter labels stay inside the 8 MiB transfer budget
    # A section's yearly tabs share one numeral, so they leave it off and set the year larger.
    # The foil is printed flat: a .0004 extrusion was never visible, and its hidden walls and
    # backs were most of each label's triangles. Every added letter year needs that room.
    d.size=min(.059,tabheight/max(8,len(d.body))/.55); d.align_x='CENTER'; d.align_y='CENTER'; d.extrude=0
    o=bpy.data.objects.new('Tab_Label_'+ident,d); scene.collection.objects.link(o)
    o.location=(tab.location.x,tab.location.y,tab.location.z+.0049); o.rotation_euler.z=-math.pi/2
    d.materials.append(black if k==0 else gold)
    bpy.context.view_layer.objects.active=o; o.select_set(True); bpy.ops.object.convert(target='MESH'); o.select_set(False)
    o.parent=tab; o.matrix_parent_inverse=tab.matrix_world.inverted()
    # A turned tab must still identify its chapter from the reverse face.
    reverse=o.copy(); reverse.name='Tab_Label_'+ident+'_Back'; scene.collection.objects.link(reverse)
    reverse.parent=tab; reverse.matrix_parent_inverse=Matrix.Identity(4)
    reverse.location=(0,0,-.0049); reverse.rotation_euler=(math.pi,0,math.pi/2)

world=bpy.data.worlds.new('Studio_World'); scene.world=world; world.use_nodes=True
world.node_tree.nodes.get('Background').inputs['Color'].default_value=(.003,.003,.003,1)
world.node_tree.nodes.get('Background').inputs['Strength'].default_value=.12
def area(name,loc,energy,size,color):
    d=bpy.data.lights.new(name,'AREA'); d.energy=energy; d.shape='DISK'; d.size=size; d.color=color
    o=bpy.data.objects.new(name,d); scene.collection.objects.link(o); o.location=loc
    o.rotation_euler=(Vector((0,0,.1))-o.location).to_track_quat('-Z','Y').to_euler()
area('Softbox_Key',(-3.8,2.2,5.2),1000,3.1,(1,.94,.84))
area('Softbox_Fill',(3,-2,5),170,3.8,(.85,.91,1))
area('Edge_Softbox',(1.4,3.2,2.4),135,2.0,(1,.83,.62))

d=bpy.data.cameras.new('Book_Camera'); camera=bpy.data.objects.new('Book_Camera',d); scene.collection.objects.link(camera)
camera.location=(0,-2.8,14.0); camera.rotation_euler=(Vector((0,0,.13))-camera.location).to_track_quat('-Z','Y').to_euler()
d.type='PERSP'; d.lens=84; d.sensor_width=36; d.clip_start=.1; d.clip_end=100; scene.camera=camera
scene.render.resolution_x=2560; scene.render.resolution_y=1920; scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG'
scene.render.engine='CYCLES'; scene.cycles.samples=128; scene.cycles.max_bounces=8; scene.cycles.diffuse_bounces=4; scene.cycles.glossy_bounces=4; scene.cycles.use_denoising=True
try:
    pref=bpy.context.preferences.addons['cycles'].preferences
    for backend in ['OPTIX','CUDA','HIP','ONEAPI']:
        try:
            pref.compute_device_type=backend; pref.get_devices()
            for dev in pref.devices: dev.use=dev.type!='CPU'
            if any(dev.use for dev in pref.devices): scene.cycles.device='GPU'; break
        except Exception: continue
    print('CYCLES_DEVICE',scene.cycles.device,[(dev.name,dev.type,dev.use) for dev in pref.devices])
except Exception: pass
if scene.cycles.device=='GPU': scene.cycles.denoiser='OPTIX'
scene.view_settings.view_transform='AgX'; scene.view_settings.look='AgX - Medium High Contrast'; scene.view_settings.exposure=.2

scene.frame_set(1)
for img in bpy.data.images:
    if img.source=='FILE': img.pack()
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'financial-book-v7.blend'),compress=True)

# Export only clean paper/physical PBR; no financial content/photo pixels.
bpy.ops.object.select_all(action='DESELECT')
for o in scene.objects:
    if o.type=='MESH': o.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(ROOT/'financial-book-v7.glb'),export_format='GLB',use_selection=True,
    export_yup=True,export_extras=True,export_cameras=False,export_lights=False,export_animations=True,
    export_animation_mode='SCENE',export_anim_scene_split_object=False,export_anim_slide_to_zero=True,export_frame_range=True,export_frame_step=1,
    export_morph=True,export_morph_normal=True,export_normals=True,export_tangents=True,export_apply=False)

report={'blender':bpy.app.version_string,'dimensions':{'page_width':W,'page_height':H,'stack_floor':FLOOR,'sheet_thickness':THICK,'base_sheets_left':LEFT,'base_sheets_right':RIGHT},
 'animation':{'name':'PageTurn','duration_seconds':DURATION,'targets_per_surface':POSES,'samples':POSES+1,'method':'arc-length integrated asymmetric curl and twist; relative morphs, runtime quintic phase easing'},
 'objects':len(scene.objects),'mesh_objects':sum(o.type=='MESH' for o in scene.objects),
 'binding_correction':{'print_head_foot_trim':.0015,'stack_hinge_inset':.0008,'removed_v3_gutter_contraction':.04,'symmetric_front_back_winding':True},
 'binder_mechanism':{'rings':len(rings),'ring_radius':ring_radius,'wire_radius':wire,'ring_centre_z':ring_z,'hole_inset':binding['holeInset'],'hole_radius':binding['holeRadius'],'ring_depths':binding['ringDepths'],'rail_top':rail_top,'corner_guards':4,'removed':['Binding_Central','Stitched_Headbands']},
 'blend_sha256':hashlib.sha256((ROOT/'financial-book-v7.blend').read_bytes()).hexdigest(),
 'glb_sha256':hashlib.sha256((ROOT/'financial-book-v7.glb').read_bytes()).hexdigest(),
 'content_free_export':True,'third_party_pixels_exported':False}
(OUT/'build-report.json').write_text(json.dumps(report,indent=2)+'\n')
print('FINANCIAL_BOOK_BUILD_OK',json.dumps(report))
