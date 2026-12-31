"""V7 offline binder previews, distinct from the clean runtime GLB.

Spreads render through the application's fixed orthographic camera at the
actual Financials panel sizes of 1280 x 800 and 1440 x 900 desktop windows.

Replaces page images non-destructively. Source photographs are never copied to
public/. Saves an editable local layout variant with packed dynamic page images.
--draft reduces preview resolution; --animation renders every authored frame at 60 fps.
"""
import bpy, sys, math, json, hashlib, datetime
from pathlib import Path
from mathutils import Vector,Matrix
ROOT=Path(__file__).resolve().parents[1]; TEX=ROOT/'textures'; PRE=ROOT/'previews'
PRE.mkdir(parents=True,exist_ok=True)
args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
bpy.ops.wm.open_mainfile(filepath=str(ROOT/'financial-book-v7.blend'))
scene=bpy.context.scene
try:
    pref=bpy.context.preferences.addons['cycles'].preferences
    for backend in ['OPTIX','CUDA','HIP','ONEAPI']:
        try:
            pref.compute_device_type=backend; pref.get_devices()
            for device in pref.devices: device.use=device.type!='CPU'
            if any(device.use for device in pref.devices): scene.cycles.device='GPU'; break
        except Exception: continue
    print('RENDER_DEVICE',scene.cycles.device,[(device.name,device.type,device.use) for device in pref.devices],flush=True)
except Exception: pass
# Offline film denoising/1.5px reconstruction blurred thin glyphs into beige.
# Printed pages require crisp reconstruction; retain actual lighting and PBR.
scene.cycles.use_denoising=False; scene.cycles.pixel_filter_type='BOX'; scene.cycles.filter_width=.5
layout=json.loads((TEX/'book-layout.json').read_text()); geometry=layout['geometry']
snapshot_path=ROOT.parents[2]/'src/data/financial-book/uamy.v1.json'
snapshot_bytes=snapshot_path.read_bytes(); snapshot=json.loads(snapshot_bytes)
if layout['snapshotVersion']!=snapshot['snapshotVersion'] or layout.get('snapshotSha256')!=hashlib.sha256(snapshot_bytes).hexdigest():
    raise ValueError('Page textures do not match the current financial snapshot. Regenerate with financial-book:pages before rendering.')
for source,expected in layout['pageSourceHashes'].items():
    if hashlib.sha256((ROOT.parents[2]/source).read_bytes()).hexdigest()!=expected:
        raise ValueError(f'Page generation source changed. Regenerate page textures before rendering: {source}')
for entry in layout['files']:
    path=TEX/entry['png']
    if hashlib.sha256(path.read_bytes()).hexdigest()!=entry['pngSha256']:
        raise ValueError(f'Page texture hash does not match the generation manifest: {path.name}')
LBASE,RBASE,THICK=geometry['initialLeftSheets'],geometry['initialRightSheets'],geometry['sheetThickness']
page_mats={}
for ident in [page for spread in layout['spreads'] for page in [spread['leftPageId'],spread['rightPageId']]]:
    path=TEX/(ident+'.png')
    if not path.exists(): raise FileNotFoundError(f'Generate snapshot-driven page textures first: {path}')
    m=bpy.data.materials.new('Dynamic_Page_'+ident); m.use_nodes=True
    m.use_fake_user=True
    nodes=m.node_tree.nodes; links=m.node_tree.links
    p=next(n for n in nodes if n.type=='BSDF_PRINCIPLED')
    p.inputs['Roughness'].default_value=.98
    p.inputs['Specular IOR Level'].default_value=0
    t=nodes.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(str(path),check_existing=True); t.image.pack()
    links.new(t.outputs['Color'],p.inputs['Base Color'])
    links.new(t.outputs['Color'],p.inputs['Emission Color']); p.inputs['Emission Strength'].default_value=.025
    n=nodes.new('ShaderNodeTexImage'); n.image=bpy.data.images.load(str(TEX/'paper-normal.png'),check_existing=True)
    n.image.colorspace_settings.name='Non-Color'; bump=nodes.new('ShaderNodeNormalMap'); bump.inputs['Strength'].default_value=.22
    links.new(n.outputs['Color'],bump.inputs['Color']); links.new(bump.outputs['Normal'],p.inputs['Normal'])
    page_mats[ident]=m

def assign(name,ident):
    o=bpy.data.objects[name]; o.data.materials.clear(); o.data.materials.append(page_mats[ident])
def visible_turn(state):
    for n in ['Turning_Sheet_Front','Turning_Sheet_Back','Turning_Sheet_Edge']:
        obj=bpy.data.objects[n]; obj.hide_render=not state; obj.hide_set(not state)
# Separate normalized layer mass from the authored signature curvature. A stack
# can gain sheets without scaling its shoulder into the printed surface.
stack_sources={}
for side in ['Left','Right']:
    obj=bpy.data.objects['Stack_'+side]; layers=[None]*len(obj.data.vertices)
    for loop in obj.data.loops: layers[loop.vertex_index]=obj.data.uv_layers.active.data[loop.index].uv.y
    stack_sources[side]={'positions':[v.co.z for v in obj.data.vertices],'layers':layers,'count':None}

def set_stack(side,count):
    source=stack_sources[side]; obj=bpy.data.objects['Stack_'+side]
    if source['count']==count:return
    ratio=count/obj['base_sheets']
    for vertex,original,layer in zip(obj.data.vertices,source['positions'],source['layers']):
        vertex.co.z=layer+(original-layer)/ratio
    obj.scale.z=count*THICK; obj.data.update(); source['count']=count

chapters=[c for c in layout['chapters'] if c.get('status')=='available']
tab_rest={c['id']:bpy.data.objects['Tab_'+c['id']].matrix_world.copy() for c in chapters}
turn=bpy.data.objects['Turning_Sheet_Front']; columns=turn['grid_columns']; rows=turn['grid_rows']
attachments={}

def frame_basis(me,world,index):
    co=world@me.vertices[index].co; inner=world@me.vertices[index-2].co
    neighbor=index+columns if index//columns<rows-1 else index-columns
    along=world@me.vertices[neighbor].co-co
    if neighbor<index: along=-along
    tangent=(co-inner).normalized(); along=(along-tangent*along.dot(tangent)).normalized()
    normal=tangent.cross(along).normalized()
    basis=Matrix((tangent,along,normal)).transposed()
    return co,tangent,along,normal,basis

scene.frame_set(1); deps=bpy.context.evaluated_depsgraph_get(); evaluated=turn.evaluated_get(deps); source=evaluated.to_mesh()
for c in chapters:
    ident=c['id']; tab=bpy.data.objects['Tab_'+ident]; original=tab_rest[ident]
    idx=min((j*columns+columns-1 for j in range(rows)),key=lambda i:abs(source.vertices[i].co.y-original.translation.y))
    co,tangent,along,normal,basis=frame_basis(source,evaluated.matrix_world,idx)
    displacement=original.translation-co; displacement.z+=(c['sheetIndex']+.5)*THICK
    attachments[ident]={'index':idx,'offset':displacement.dot(tangent),'depth':displacement.dot(along),'normal':displacement.dot(normal),'basis_inverse':basis.inverted(),'rotation':original.to_3x3()}
evaluated.to_mesh_clear()

def attach(ident,me,world,packet_depth=0):
    a=attachments[ident]; co,tangent,along,normal,basis=frame_basis(me,world,a['index'])
    position=co+tangent*a['offset']+along*a['depth']+normal*(a['normal']+packet_depth)
    rotation=basis@a['basis_inverse']@a['rotation']
    return position,rotation.to_euler()

scene.frame_set(scene.frame_end); deps=bpy.context.evaluated_depsgraph_get(); evaluated=turn.evaluated_get(deps); landed=evaluated.to_mesh()
for c in chapters:
    pos,rot=attach(c['id'],landed,evaluated.matrix_world); pos.z+=(c['sheetIndex']+.5)*THICK
    attachments[c['id']]['left_position']=pos; attachments[c['id']]['left_rotation']=rot
    bpy.data.objects['Tab_'+c['id']]['attachment_vertex']=attachments[c['id']]['index']
evaluated.to_mesh_clear(); scene.frame_set(1)

def tab_appearance(selected):
    selected=max(c['sheetIndex'] for c in chapters if c['sheetIndex']<=selected)
    for c in chapters:
        ident=c['id']; current=c['sheetIndex']==selected
        bpy.data.objects['Tab_'+ident].data.materials[0]=bpy.data.materials['Tab_Ivory' if current else 'Tab_Charcoal']
        bpy.data.objects['Tab_Label_'+ident].data.materials[0]=bpy.data.materials['Gutter_Shadow' if current else 'Restrained_Brass_Foil']

def spread(s):
    scene.frame_set(1); visible_turn(False)
    entry=layout['spreads'][s]
    assign('Page_Surface_Left',entry['leftPageId']); assign('Page_Surface_Right',entry['rightPageId'])
    set_stack('Left',LBASE+s); set_stack('Right',RBASE-s)
    bpy.data.objects['Page_Surface_Left'].location.z=(LBASE-RBASE+s)*THICK; bpy.data.objects['Page_Surface_Right'].location.z=-s*THICK
    tab_appearance(s)
    for c in chapters:
        ident=c['id']; tab=bpy.data.objects['Tab_'+ident]; tab.matrix_world=tab_rest[ident].copy()
        if s>c['sheetIndex']:
            tab.location=attachments[ident]['left_position']; tab.rotation_euler=attachments[ident]['left_rotation']

prov={'blend_sha256':hashlib.sha256((ROOT/'financial-book-v7.blend').read_bytes()).hexdigest(),
      'snapshot_sha256':hashlib.sha256(snapshot_bytes).hexdigest(),
      'page_generation_manifest_sha256':hashlib.sha256((TEX/'book-layout.json').read_bytes()).hexdigest(),
      'rendered_at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'outputs':[]}
prov['scripts_sha256']={name:hashlib.sha256((ROOT/'scripts'/name).read_bytes()).hexdigest() for name in ['build_book.py','render_book.py','make_materials.py']}
previous_path=ROOT/'analysis/render-provenance.json'
if previous_path.exists():
    try:
        previous=json.loads(previous_path.read_text())
        if all(previous.get(key)==prov[key] for key in ['blend_sha256','snapshot_sha256','page_generation_manifest_sha256','scripts_sha256']):
            prov['outputs']=[entry for entry in previous['outputs'] if (PRE/entry['file']).exists() and hashlib.sha256((PRE/entry['file']).read_bytes()).hexdigest()==entry['sha256']]
    except (ValueError,KeyError): pass

# The application camera: orthographic, fixed at (0, 14, 0.9) in glTF space,
# vertical half-field max(2.06, 3.02 / aspect). Panels are the Financials view
# with the sidebar open and the checklist rail collapsed.
PANELS={'1280x800':(990,743),'1440x900':(1150,843)}
def app_camera(panel,scale=1):
    width,height=PANELS[panel]; aspect=width/height
    cam=scene.camera; cam.data.type='ORTHO'; cam.data.sensor_fit='VERTICAL'
    cam.data.ortho_scale=2*max(2.06,3.02/aspect)
    cam.location=(0,-.9,14); cam.rotation_euler=(Vector((0,0,.13))-cam.location).to_track_quat('-Z','Y').to_euler()
    scene.render.resolution_x=round(width*scale); scene.render.resolution_y=round(height*scale); scene.render.resolution_percentage=100

def render(name):
    scene.render.filepath=str(PRE/name); bpy.ops.render.render(write_still=True)
    prov['outputs']=[entry for entry in prov['outputs'] if entry['file']!=name]
    prov['outputs'].append({'file':name,'sha256':hashlib.sha256((PRE/name).read_bytes()).hexdigest()})
    (ROOT/'analysis/render-provenance.json').write_text(json.dumps(prov,indent=2)+'\n')
if '--draft' in args:
    scene.cycles.samples=64
spread(0)
assign('Turning_Sheet_Front',layout['spreads'][0]['rightPageId']); assign('Turning_Sheet_Back',layout['spreads'][1]['leftPageId'])
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'financial-book-v7-layout.blend'),compress=True)
only=[value for value in args if value.startswith('--only=')]
only=only[0].split('=',1)[1].split(',') if only else None
def wanted(name): return only is None or name in only
if '--animation-only' not in args:
    scene.cycles.samples=min(scene.cycles.samples,128)
    for entry in layout['spreads']:
        name=f"spread-{entry['index']:02d}-{entry['id']}.png"
        if not wanted('spreads') and not wanted(name): continue
        spread(entry['index']); app_camera('1440x900',2); render(name)
    # Application-size readability: the panel at one CSS pixel per pixel.
    for panel in PANELS:
        for index in [0,1,4,5,6,8,9,11]:
            name=f"app-{panel}-spread-{index:02d}.png"
            if not wanted('app') and not wanted(name): continue
            spread(index); app_camera(panel,1); render(name)
spread(0)
assign('Page_Surface_Right',layout['spreads'][1]['rightPageId']); assign('Turning_Sheet_Front',layout['spreads'][0]['rightPageId']); assign('Turning_Sheet_Back',layout['spreads'][1]['leftPageId'])
bpy.data.objects['Page_Surface_Right'].location.z=-THICK; visible_turn(True)
turn=bpy.data.objects['Turning_Sheet_Front']; columns=turn['grid_columns']; rows=turn['grid_rows']
# Keep that same camera projection throughout turn previews.
from mathutils import Vector,Matrix

packet_sources={name:[[v.co.copy() for v in key.data] for key in bpy.data.objects[name].data.shape_keys.key_blocks]
                for name in ['Turning_Sheet_Front','Turning_Sheet_Back','Turning_Sheet_Edge']}
packet_count=1
front_basis=packet_sources['Turning_Sheet_Front'][0]; back_basis=packet_sources['Turning_Sheet_Back'][0]
edge_matches=[]
position_key=lambda co:tuple(round(value,7) for value in co)
surface_map={position_key(co):(name,i) for name,coords in [('Turning_Sheet_Front',front_basis),('Turning_Sheet_Back',back_basis)] for i,co in enumerate(coords)}
for co in packet_sources['Turning_Sheet_Edge'][0]: edge_matches.append(surface_map[position_key(co)])

def set_packet(count):
    global packet_count
    if count==packet_count:return
    for k in range(len(packet_sources['Turning_Sheet_Front'])):
        front=packet_sources['Turning_Sheet_Front'][k]; back=packet_sources['Turning_Sheet_Back'][k]
        updated={name:[] for name in ['Turning_Sheet_Front','Turning_Sheet_Back']}
        for f,b in zip(front,back):
            centre=(f+b)*.5; half=(f-b)*count*.5
            updated['Turning_Sheet_Front'].append(centre+half); updated['Turning_Sheet_Back'].append(centre-half)
        for name in updated:
            for vertex,co in zip(bpy.data.objects[name].data.shape_keys.key_blocks[k].data,updated[name]):vertex.co=co
        for vertex,(name,index) in zip(bpy.data.objects['Turning_Sheet_Edge'].data.shape_keys.key_blocks[k].data,edge_matches):vertex.co=updated[name][index]
    packet_count=count

def pose(p,low=0,high=None):
    high=low+1 if high is None else high; count=high-low
    spread(low); visible_turn(True)
    set_packet(count)
    assign('Page_Surface_Right',layout['spreads'][high]['rightPageId'])
    assign('Turning_Sheet_Front',layout['spreads'][low]['rightPageId']); assign('Turning_Sheet_Back',layout['spreads'][high]['leftPageId'])
    bpy.data.objects['Page_Surface_Right'].location.z=-high*THICK
    frame=scene.frame_start+p*(scene.frame_end-scene.frame_start); scene.frame_set(int(frame),subframe=frame%1)
    for name in ['Turning_Sheet_Front','Turning_Sheet_Back','Turning_Sheet_Edge']:
        bpy.data.objects[name].location.z=THICK*(-low*(1-p)+high*p-count/2)
    set_stack('Left',LBASE+low)
    set_stack('Right',RBASE-high)
    tab_appearance(high if p==1 else low)
    deps=bpy.context.evaluated_depsgraph_get(); evaluated=turn.evaluated_get(deps); me=evaluated.to_mesh()
    for c in chapters:
        if low<=c['sheetIndex']<high:
            ident=c['id']; tab=bpy.data.objects['Tab_'+ident]
            pos,rot=attach(ident,me,evaluated.matrix_world,-(c['sheetIndex']-low)*THICK); tab.location=pos; tab.rotation_euler=rot
    evaluated.to_mesh_clear()


if '--animation-only' not in args and wanted('turns'):
    app_camera('1440x900',1.4)
    for i,p in enumerate([.22,.5,.78]):
        pose(p,5,6); render(f'turn-adjacent-{i:02d}.png')
    for i,p in enumerate([.3,.5,.7]):
        pose(p,0,5); render(f'turn-direct-index-to-income-{i:02d}.png')
    for i,p in enumerate([.35,.6]):
        pose(p,1,11); render(f'turn-packet-letter-to-market-{i:02d}.png')
if '--animation-only' not in args:
    cam=scene.camera; cam.data.type='PERSP'; cam.data.sensor_fit='AUTO'
    scene.render.resolution_x=2000; scene.render.resolution_y=1250
    def look(name,location,target,lens):
        if not (wanted('closeups') or wanted(name)): return
        cam.location=location; cam.rotation_euler=(Vector(target)-cam.location).to_track_quat('-Z','Y').to_euler(); cam.data.lens=lens; render(name)
    spread(5)
    look('closeup-rings-gutter.png',(.0,-1.15,1.25),(0,.05,.2),62)
    look('closeup-ring-hole.png',(.22,-.35,.62),(0,.02,.22),95)
    look('closeup-binding-foot.png',(.04,-3.15,1.1),(0,-1.8,.12),70)
    look('closeup-page-corner-next.png',(2.2,-2.35,1.6),(2.25,-1.62,.2),88)
    spread(6)
    look('closeup-page-corner-previous.png',(-2.2,-2.35,1.6),(-2.25,-1.62,.2),88)
    spread(1)
    look('closeup-letter-holes.png',(-.42,.25,1.15),(-.25,.05,.2),75)
    spread(0)
    look('closeup-corner-guard-tabs.png',(3.75,2.95,1.05),(2.76,1.72,.1),62)
    cam.data.type='ORTHO'
if '--animation' in args or '--animation-only' in args:
    # Real 60 fps samples from the authored morph and the runtime quintic easing:
    # adjacent forward, the same turn reversed, and two direct chapter packets.
    scene.render.engine='BLENDER_EEVEE_NEXT'
    try:
        scene.eevee.taa_render_samples=48; scene.eevee.use_shadows=True; scene.eevee.use_raytracing=False
    except AttributeError: pass
    app_camera('1440x900',1.25)
    duration=geometry['durationSeconds']; count=round(duration*60)+1
    segments=[('forward',5,6,False),('reverse',5,6,True),('direct-index-to-income',0,5,False),('direct-market-to-letter',1,11,True)]
    frame_index=0; timeline=[]
    for label,low,high,reverse in segments:
        for i in range(count):
            t=i/(count-1); t=1-t if reverse else t; eased=t*t*t*(t*(t*6-15)+10)
            pose(eased,low,high); render(f'animation-{frame_index:04d}.png'); frame_index+=1
        timeline.append({'segment':label,'low':low,'high':high,'reverse':reverse,'frames':count})
        # Hold the landed spread for a quarter second between segments.
        for _ in range(15):
            render(f'animation-{frame_index:04d}.png'); frame_index+=1
    (ROOT/'analysis/animation-timeline.json').write_text(json.dumps({'fps':60,'frames':frame_index,'segments':timeline},indent=2)+'\n')
(ROOT/'analysis/render-provenance.json').write_text(json.dumps(prov,indent=2)+'\n')
print('FINANCIAL_BOOK_RENDER_OK',len(prov['outputs']))
