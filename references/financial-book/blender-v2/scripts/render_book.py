"""Local reference previews, distinct from the clean runtime GLB.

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
bpy.ops.wm.open_mainfile(filepath=str(ROOT/'financial-book-v2.blend'))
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
    p.inputs['Roughness'].default_value=.93 if 'index' not in ident and 'editorial' not in ident else .84
    p.inputs['Specular IOR Level'].default_value=.018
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

def attach(ident,me,world):
    a=attachments[ident]; co,tangent,along,normal,basis=frame_basis(me,world,a['index'])
    position=co+tangent*a['offset']+along*a['depth']+normal*a['normal']
    rotation=basis@a['basis_inverse']@a['rotation']
    return position,rotation.to_euler()

scene.frame_set(scene.frame_end); deps=bpy.context.evaluated_depsgraph_get(); evaluated=turn.evaluated_get(deps); landed=evaluated.to_mesh()
for c in chapters:
    pos,rot=attach(c['id'],landed,evaluated.matrix_world); pos.z+=(c['sheetIndex']+.5)*THICK
    attachments[c['id']]['left_position']=pos; attachments[c['id']]['left_rotation']=rot
    bpy.data.objects['Tab_'+c['id']]['attachment_vertex']=attachments[c['id']]['index']
evaluated.to_mesh_clear(); scene.frame_set(1)

def tab_appearance(selected):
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

prov={'blend_sha256':hashlib.sha256((ROOT/'financial-book-v2.blend').read_bytes()).hexdigest(),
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

def render(name):
    scene.render.filepath=str(PRE/name); bpy.ops.render.render(write_still=True)
    prov['outputs']=[entry for entry in prov['outputs'] if entry['file']!=name]
    prov['outputs'].append({'file':name,'sha256':hashlib.sha256((PRE/name).read_bytes()).hexdigest()})
    (ROOT/'analysis/render-provenance.json').write_text(json.dumps(prov,indent=2)+'\n')
if '--draft' in args:
    scene.render.resolution_percentage=50; scene.cycles.samples=32
spread(0)
assign('Turning_Sheet_Front',layout['spreads'][0]['rightPageId']); assign('Turning_Sheet_Back',layout['spreads'][1]['leftPageId'])
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'financial-book-v2-layout.blend'),compress=True)
if '--animation-only' not in args:
    for entry in layout['spreads']:
        spread(entry['index']); render(entry['id']+'.png')
        if '--opening-only' in args:
            (ROOT/'analysis/render-provenance.json').write_text(json.dumps(prov,indent=2)+'\n'); print('OPENING_PREVIEW_OK'); sys.exit(0)
    if '--spreads-only' in args:
        (ROOT/'analysis/render-provenance.json').write_text(json.dumps(prov,indent=2)+'\n'); print('SPREAD_PREVIEWS_OK'); sys.exit(0)
spread(0)
assign('Page_Surface_Right',layout['spreads'][1]['rightPageId']); assign('Turning_Sheet_Front',layout['spreads'][0]['rightPageId']); assign('Turning_Sheet_Back',layout['spreads'][1]['leftPageId'])
bpy.data.objects['Page_Surface_Right'].location.z=-THICK; visible_turn(True)
turn=bpy.data.objects['Turning_Sheet_Front']; columns=turn['grid_columns']; rows=turn['grid_rows']
# One constant motion framing keeps the entire raised sheet and its tab in view.
scene.camera.data.lens=70
from mathutils import Vector,Matrix

def pose(p,low=0):
    spread(low); visible_turn(True)
    assign('Page_Surface_Right',layout['spreads'][low+1]['rightPageId'])
    assign('Turning_Sheet_Front',layout['spreads'][low]['rightPageId']); assign('Turning_Sheet_Back',layout['spreads'][low+1]['leftPageId'])
    bpy.data.objects['Page_Surface_Right'].location.z=-(low+1)*THICK
    frame=scene.frame_start+p*(scene.frame_end-scene.frame_start); scene.frame_set(int(frame),subframe=frame%1)
    for name in ['Turning_Sheet_Front','Turning_Sheet_Back','Turning_Sheet_Edge']:
        bpy.data.objects[name].location.z=THICK*(-low*(1-p)+(low+1)*p-.5)
    set_stack('Left',LBASE+low+(1 if p==1 else 0))
    set_stack('Right',RBASE-low-(1 if p>0 else 0))
    tab_appearance(low+1 if p==1 else low)
    ident=layout['spreads'][low]['chapterId']; tab=bpy.data.objects['Tab_'+ident]
    deps=bpy.context.evaluated_depsgraph_get(); evaluated=turn.evaluated_get(deps); me=evaluated.to_mesh()
    pos,rot=attach(ident,me,evaluated.matrix_world); tab.location=pos; tab.rotation_euler=rot
    evaluated.to_mesh_clear()

if '--animation-only' not in args:
    scene.render.resolution_x=1600; scene.render.resolution_y=1200; scene.render.resolution_percentage=100; scene.cycles.samples=64
    for i,p in enumerate([0,.12,.30,.50,.70,.88,1]):
        pose(p); render(f'turn-{i:02d}.png')
    pose(.5); render('mid-turn-curvature.png')
    for entry in layout['spreads']:
        spread(entry['index']); render(f"tab-progression-{entry['index']:02d}.png")
    # Honest close-ups reveal binding, fore-edge layering and attachment geometry.
    spread(0); cam=scene.camera; original=cam.matrix_world.copy(); lens=cam.data.lens
    cam.location=(.04,-3.2,1.9); cam.rotation_euler=(Vector((0,-1.78,.14))-cam.location).to_track_quat('-Z','Y').to_euler(); cam.data.lens=85
    render('binding-closeup.png'); cam.matrix_world=original; cam.data.lens=lens
    cam.location=(4.1,-1.2,1.45); cam.rotation_euler=(Vector((2.65,-.2,.13))-cam.location).to_track_quat('-Z','Y').to_euler(); cam.data.lens=90
    render('page-edges-tabs-closeup.png'); cam.matrix_world=original; cam.data.lens=lens
if '--animation' in args or '--animation-only' in args:
    scene.render.resolution_x=1920; scene.render.resolution_y=1440; scene.render.resolution_percentage=100; scene.cycles.samples=48
    duration=geometry['durationSeconds']; count=round(duration*60)+1
    # Real 60fps samples, no repeated frames or interpolation from a 30fps video.
    for i in range(count):
        p=i/(count-1); p=p*p*p*(p*(p*6-15)+10); pose(p); render(f'animation-{i:03d}.png')
(ROOT/'analysis/render-provenance.json').write_text(json.dumps(prov,indent=2)+'\n')
print('FINANCIAL_BOOK_RENDER_OK',len(prov['outputs']))
